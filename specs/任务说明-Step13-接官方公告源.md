# 任务说明 Step 13：接《率土之滨》官方公告源

> 出给人：代码 AI（Trae） · 出方案：方案 AI · 日期：2026-11-29 · 路线第 13 步（12 步全通后的第一个扩展步）
> 前置：Step 12 已验收、四个提交已推送（`d0597b6`）。本步**不推翻任何既有设计**，只是往 `beaconSources` 数组里加第二个真实源。

## 0. 一句话目标

让用户打开页面就能在热点列表里看到**《率土之滨》官方公告**（时代版/青春版/爽玩版更新预告等），跟 HackerNews 并列——"多源聚合"从此名副其实。

## 1. 为什么能零依赖做（方案 AI 已联网探源，证据在这里）

这一步**不需要安装任何包**。方案 AI 于 2026-11-29 实测确认：

| 探源项 | 实测结论 | 证据 |
| --- | --- | --- |
| 源地址 | `https://stzb.163.com/notice/index.html`（官网公告首页） | HTTP 200，33315 bytes |
| 渲染方式 | **服务端渲染**，公告列表直接写在 HTML 里，10 条 | `<li class="item">` 出现 10 次，`<p class="p-tit">` 10 条 |
| 编码 | **gb2312**（`<meta charset="gb2312">`） | `fetch().arrayBuffer()` + `TextDecoder('gbk')` 实测解出中文标题 |
| 列表结构 | `<li class="item"><div class="item-inner"><a href title><span class="category">…</span><p class="p-tit">…</p><p class="p-mess">…</p></a></div></li>` | 见下方真实样本 |
| 日期 | `<p class="p-tit">` 里是 `MM-DD 标题`，**没有年份** | 年份必须从 URL 取（见 §3） |
| 前端 | 列表全量渲染、已显示 `source` / `score` | `web/src/App.tsx` 第 434/456/457 行 | 

**真实 HTML 样本**（首页前两条，测试直接照抄这段造假数据，不要联网）：

```html
<li class="item">
  <div class="item-inner">
    <a href="https://stbj.163.com/timeline/m2026112415585801668898601NR" target="_blank" title="时代版11月25日例行更新预告">
      <span class="category">公告</span>
      <p class="p-tit">11-24 时代版11月25日例行更新预告</p>
      <p class="p-mess">感谢各位主公对《率土之滨》的支持……</p>
    </a>
  </div>
</li>
<li class="item">
  <div class="item-inner">
    <a href="//stzb.163.com/notice/2019/12/17/20399_854825.html" target="_blank" title="《率土之滨》12月18日例行更新预告">
      <span class="category">公告</span>
      <p class="p-tit">12-17 《率土之滨》12月18日例行更新预告</p>
      <p class="p-mess">感谢各位主公对《率土之滨》的支持……</p>
    </a>
  </div>
</li>
```

注意第二条是**老格式 URL**（协议相对 `//stzb.163.com/notice/2019/12/17/…`），年份在路径里。两种 URL 格式都要支持——这是本步最大的坑。

## 2. 架构：跟 HackerNews 源完全对齐

现有 `BeaconSource` 抽象就是 `{ name: string; collect(): Promise<Beacon[]> }`（`api/src/modules/beacon/types.ts`），`collectBeacons()` 已用 `allSettled`（Step 10 修过），**一个源挂了不会拖垮另一个**。新源照抄 HN 的分层范式：

```
createStzbSource(fetchFn?)      ← 负责 fetch + gb2312 解码，跟 HN 的 createHackerNewsSource 同位
  └─ parseNoticeHtml(html)      ← 纯函数：HTML 字符串 → Beacon[]，可离线测
       ├─ extractStzbId(href)   ← 纯函数：URL → 稳定 id
       └─ parseStzbDate(href, pTit) ← 纯函数：URL + 显示日期 → ISO 字符串
```

**解码器也要可注入**：`decodeFn: (buf: ArrayBuffer) => string = 默认 gb2312 解码`。原因：测试没法用 Node 内置 API 造 gb2312 字节（`Buffer.from(str, 'gbk')` 不支持），假 fetch 返回 UTF-8 字节 + 注入 UTF-8 解码器即可；默认解码器另用硬编码字节单测。

## 3. 归一化规则（照抄，别自己发明）

`Beacon` 六个字段（`api/src/modules/beacon/types.ts`）：

| 字段 | 值 | 说明 |
| --- | --- | --- |
| `id` | `stzb-${稳定片段}` | 新格式取 `timeline/m(2026112415585801668898601NR)` 里的整串；老格式取 `notice/2019/12/17/(20399_854825).html` 里的 `20399_854825`。兜底：href 去掉非字母数字后的串 |
| `title` | `<a>` 的 `title` 属性 | **不要**用 `p-tit`（它带 `11-24 ` 日期前缀）。要解 HTML 实体：`&amp;`→`&`、`&quot;`→`"`、`&#39;`→`'`、`&lt;`→`<`、`&gt;`→`>` |
| `url` | href 补全协议 | `//stzb.163.com/...` → `https://stzb.163.com/...`；已是 `https://` 的原样保留 |
| `source` | 固定 `'stzb'` | 前端会显示这个标识 |
| `score` | `0` | 官方公告没有热度分。会排在 HN 后面，但前端全量渲染、能看到 |
| `publishedAt` | ISO 字符串 | 见下方日期规则 |

**日期解析规则**（`parseStzbDate`，按优先级）：

1. 新格式 URL 含 `timeline/m(\d{8})…` → 取前 8 位 `YYYYMMDD`，转成 `YYYY-MM-DDT00:00:00.000Z`
2. 老格式 URL 含 `/notice/(\d{4})/(\d{2})/(\d{2})/` → 取年月日
3. 都取不到 → 从 `p-tit` 的 `(\d{2})-(\d{2})` 取月日 + 当前年（`new Date().getUTCFullYear()`）
4. 仍失败 → `new Date(0).toISOString()`（不能是 `Invalid Date`）

**解析用正则，不用 cheerio**。只抓 `<li class="item">` 内的第一个 `<a …>`，最多取 10 条。

## 4. 硬性约束（踩过的坑，逐条遵守）

1. **零新增依赖**：不 `npm install`，不用 cheerio / jsdom / iconv-lite。只用 Node 内置 `fetch` / `TextDecoder` / `AbortSignal.timeout` / 正则
2. **gb2312 必须显式解码**：`await res.arrayBuffer()` → `new TextDecoder('gbk').decode(buf)`。**绝对不要 `res.text()`**（UTF-8 解 gb2312 会乱码，标题全变问号/乱码方块）
3. **fetch 带超时**：`fetchFn(url, { signal: AbortSignal.timeout(8000) })`。官方站慢，Step 10 定时器会反复调，别挂死。假 fetch 测试可忽略第二参数
4. **测试全离线**：3 个测试文件都不碰外网。假 fetch 用 `arrayBuffer()` 返回 UTF-8 字节 + 注入 UTF-8 `decodeFn`；默认 gb2312 解码器用硬编码字节单测（下面给样本）
5. **`decodeFn` 和 `fetchFn` 都是可选依赖**，默认值走真实环境；不传时行为跟生产一致
6. **只改 `api/`**：`web/` 一行不改（前端已能显示任意 source 和 score）。`main.ts` 不动——`registry.ts` 的 `beaconSources` 数组加一个源即可，所有既有接口自动拿到新数据
7. **既有 32 条 API 测试 + 10 条 web 测试必须继续全绿**——新源注册进数组后，注入假源的既有测试不受影响（各测试文件独立进程），但要复跑证明
8. **不碰匹配层**：官方标题如"时代版11月25日例行更新预告"**不含"率土之滨"四字**，现有关键词"率土之滨"匹配不到。这是匹配层缺口，方案 AI 已知并单列，**本步严禁**加查询扩展/语义匹配/关键词别名去"修"它——那会扩范围，留到后续单独切片
9. **本步不做**：不做中文源分页抓取（只首页 10 条）、不做公告详情页正文、不改排序规则、不做源开关 UI、不碰 SSE/巡检设置
10. **真调才需要代理**：自动化测试全离线；curl 真调若要做，用 nvm Node 24 + 现场实测代理端口（`--ssl-no-revoke` 保留），默认 Node 22 不认 `NODE_USE_ENV_PROXY`

## 5. 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容 |
| --- | --- | --- | --- |
| `api/src/modules/beacon/sources/stzb.ts` | 新增 | 红（占位）→绿 | 导出 `parseNoticeHtml` / `extractStzbId` / `parseStzbDate` / `createStzbSource` / 默认解码器；红阶段占位让测试能 import，红因必须是断言失败不是模块加载错 |
| `api/src/modules/beacon/registry.ts` | 修改 | 绿 | `beaconSources` 数组加 `createStzbSource()`，放在 HN 之后；不改 `collectBeacons` 签名和 `allSettled` 逻辑 |
| `api/tests/stzb-source.test.ts` | 新增 | 红 | 纯函数：HTML 解析、id/日期两种 URL 格式、实体解码、URL 补协议、最多 10 条、不改入参 |
| `api/tests/stzb-source-contract.test.ts` | 新增 | 红 | `createStzbSource` 注入假 fetch + UTF-8 decodeFn：调用 URL 正确、超时参数存在、返回 Beacon 字段齐全 |
| `api/tests/stzb-decode.test.ts` | 新增 | 红 | 默认 gb2312 解码器：硬编码字节解出中文（见下） |

gb2312 字节样本（"率土之滨"前两字，Node 内置 `TextDecoder('gbk')` 实测可解）：

```ts
// ⚠️ 2026-11-29 勘误：初版写成 [0xC2,0xCA,0xCB,0xF7]，实测解出「率索」不是「率土」
// 正确字节是 0xC2 0xCA 0xCD 0xC1；方案 AI 已用 TextDecoder('gbk') 复验
const GB2312_LV_TU = new Uint8Array([0xC2, 0xCA, 0xCD, 0xC1]) // 率土
assert.equal(decodeFn(GB2312_LV_TU.buffer), '率土')
```

## 6. 验收四要素

| 命令 | 期望 | 正确值来源 | 失败长什么样 |
| --- | --- | --- | --- |
| `cd api && npm test` | 红阶段：pass 32 / fail 6~10（全 `ERR_ASSERTION`）；绿阶段：全绿（32 + 新增条数） | 既有基线 32 条 | 出现加载错 = 占位没建齐；假 fetch 挂死 = 没设超时 |
| `cd api && npm run build` | 退出 0 | `tsc` | 类型错 → 看 `Beacon` 六字段是否齐全 |
| `cd web && npm test` + `npm run build` | 10/10 全绿、构建退出 0 | web 一行没改 | 变红说明污染了既有契约 |
| 真调 curl（可选，需 Node24 + 代理） | `GET /api/beacons` 返回里含 `source:"stzb"` 的官方公告，`title` 是中文不乱码 | 官方站实时数据 | 标题乱码 = 用了 `res.text()`；0 条 = 正则没匹配上或编码没解 |
| 浏览器截图 | 热点列表里出现官方公告卡片，来源显示 `stzb`，中文标题正常，水墨风格未破 | 现场页面 | 只有 HN = 没注册进 registry |

## 7. 红阶段（先做，贴输出等放行）

只写 3 个测试文件 + `stzb.ts` 占位（`export function … { throw new Error('not implemented') }` 级别），**不改 `registry.ts` / `main.ts` / `web/`**。跑 `cd api && npm test`，期望 pass 32 基线不动、fail 6~10 且全是断言红。把失败输出贴回来，等方案 AI 放行再写实现。

## 8. 绿阶段（放行后做）

1. 填 `stzb.ts` 实现，严格按 §3 归一化规则
2. `registry.ts` 加一行 `createStzbSource()` 注册
3. 复跑 api 32+ 条、web 10/10、两边 build
4. 真调验证（可选但推荐）：现场测代理端口 → nvm Node 24 + `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY=http://127.0.0.1:<实测端口>` 起 api → `curl -s --ssl-no-revoke http://localhost:3001/api/beacons`，确认有 `source:"stzb"` 且中文不乱码
5. 截图落盘 `specs/验收截图-Step13.jpg`（**不要 add**）
6. 只提交不推送。`git add` 只加 `api/src api/tests`（本步 `web/` 没改），不要 add `specs/`、`api/.env`、`api/data/*.json`

## 9. 交付回报（六项，缺一不可）

1. 红阶段失败数 + pass 基线
2. 绿阶段全量测试数 + 两个 build 退出码
3. 真调证据（curl 输出里官方公告的标题/来源/日期），或如实说明"未真调、原因"
4. 截图路径
5. `git status --short` + 提交 hash
6. 偏差清单（哪几条跟任务说明不一样、为什么）

**本步做完就停**，不要开始匹配层扩展 / 源开关 UI / 分页。等我验收后再定下一步。
