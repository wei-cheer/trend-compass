# 任务说明 Step 22：补齐 skill 的三个缺口（stzb 离线源 / 判定口径 / api 筛选口径）

> 归入 Step 22。方案 A（离线兜底）已在 Step 12 落地过一半，本步不是重做，是**补缺**。
> 只动 `skills/trend-compass/` 和 `specs/`，**不改 api / web 任何代码**。

## 0. 一句话目标

让 `skills/trend-compass` 的三句话从"写了"变成"成立"：
1. 离线也能出结果 —— 对中文关键词真的成立（补 stzb 源）；
2. 降级时也有判定口径 —— 宿主 AI 手里有一份可执行的 `analysis-guide.md`；
3. api 模式不丢别名命中 —— 筛选口径与后端 `matchBeacons` 对齐。

## 1. 现状核实（我已逐行读过，别再猜）

`skills/trend-compass/` 在 Step 12（commit `df5fac2`）已建成，7 文件 708 行，形态是**双路径**：

| 文件 | 行数 | 现状 |
|---|---|---|
| `SKILL.md` | 81 | frontmatter 触发词齐全；边界写了"中文信息源暂只覆盖 HackerNews 英文标题" |
| `scripts/collect.mjs` | 195 | probe→`/api/sweep/latest`，失败降级抓 HN；`buildCollectResult()` 收口 |
| `scripts/format.mjs` | 78 | CollectResult→Markdown；fallback 文案写死"HackerNews" |
| `references/api-contract.md` | 59 | probe / latest / 存储三态 |
| `references/report-guide.md` | 22 | 取舍顺序 + 游戏博主偏好 |
| `tests/{collect,format}.test.mjs` | 273 | 11 条全离线，`node --test tests/*.test.mjs` 跑 |

现存三个缺口（都是 Step 14/19/21 之后才显形的，不是 Step 12 的疏忽）：

| # | 缺口 | 证据 |
|---|---|---|
| 1 | **fallback 只抓 HN** | `collect.mjs` 只有 `collectFromHackerNews`；`HN_TOP_URL` 是唯一自抓源。中文词离线基本空 |
| 2 | **无判定口径** | `references/` 只有接口契约和撰写规范；降级时宿主 AI 判真假/重要性/相关度全靠自由发挥 |
| 3 | **api 模式按 title 字面筛** | `collect.mjs:94` 用 `filterByKeyword(beacons, keyword)`，只看 `beacon.title`。而后端 `matchBeacons` 是 `text + aliases` 一起找，`matchedTerms` 只回**原词** → 别名命中的项（title 里只有别名）被 skill 自己筛掉了 |

第 3 条的机理必须记住（写测试就靠它）：
```
关键词「率土之滨」，aliases = ['STZB','网易率土']
标题「STZB 新赛季公告」→ 后端 matchedTerms = ['率土之滨']（别名命中）
skill 老逻辑：title 不含「率土之滨」→ 被 filterByKeyword 剔除   ← 漏了
新逻辑：matchedTerms 含「率土之滨」== keyword → 保留            ← 对
```

## 2. 核心契约（别自作主张改语义）

### 2.1 缺口 1：fallback 增加 stzb 源（`scripts/collect.mjs` + 新增 `scripts/stzb.mjs`）

**新建 `skills/trend-compass/scripts/stzb.mjs`**，从 `api/src/modules/beacon/sources/stzb.ts` 移植，零依赖。必须导出：

```js
export const STZB_NOTICE_URL = 'https://stzb.163.com/notice/index.html'
export const STZB_TIMEOUT_MS = 8000
export const STZB_MAX_ITEMS = 10

export function decodeGb2312(buffer)            // TextDecoder('gbk')，抛错回退 utf-8
export function decodeEntities(text)            // 5 个实体：&amp; &quot; &#39; &lt; &gt;
export function normalizeStzbUrl(href)          // '//x'→'https:x'；绝对原样；相对拼 https://stzb.163.com/
export function extractStzbId(href)             // timeline/m(XXX) → stzb-XXX；notice/Y/M/D/(n.html) → stzb-n；兜底去非字母数字
export function parseStzbDate(href, pTitle, currentYear)   // 见下：第 3 参可注入！
export function parseStzbHtml(html, currentYear) // 最多 STZB_MAX_ITEMS 条
export async function collectFromStzb({ fetchFn, keyword, limit, stzbUrl, decodeFn, now })
```

**硬要求（逐条对照，错了就是 bug）**：

1. **`parseStzbDate` 第三个参数必须可注入**，默认 `new Date().getUTCFullYear()`。
   原 TS 里是 `new Date().getUTCFullYear()` 直接写在函数里——**这会是时间炸弹**：p-tit 分支断言 `2026-11-24` 的测试到 2027 年自动红。所以 `.mjs` 版本把年份提成参数，`parseStzbHtml` 透传。
2. **日期优先级**（与 TS 完全一致）：URL 里 `timeline/m(\d{8})` → URL 里 `notice/(\d{4})/(\d{2})/(\d{2})/` → p-tit 的 `(\d{2})-(\d{2})` + currentYear → `new Date(0).toISOString()`。
   脏日期（月份 13、日期 32）必须落到 epoch，**不许抛**（`toUtcDate` 里 `Number.isNaN(Date.parse(iso))` 判断）。
3. **`decodeGb2312` 必须 try/catch**：`new TextDecoder('gbk')` 在小 icu 构建上会抛 `RangeError`，回退 `new TextDecoder('utf-8')`（会乱码但不崩）。skill 的铁律是**退出码恒 0、绝不因网络/环境崩**。
4. **解析只取 `<li class="item">` 里第一个 `<a>`**，要求该 `<a>` 同时有 `href` 和 `title` 属性，缺一个就跳过这条。
5. `score` 恒 `0`（官方公告没有热度），`source` 恒 `'stzb'`，`id` 带 `stzb-` 前缀（与 `hn-` 不冲突）。
6. **`collect(options)` 必须新增两个可注入选项并透传**：
   ```js
   const stzbUrl = options.stzbUrl ?? STZB_NOTICE_URL
   const decodeFn = options.decodeFn ?? decodeGb2312
   ```
   `decodeFn` 是测试的唯一入口（假 fetch 只能造 UTF-8 字节，真实 gbk 解码由 `decodeGb2312` 单测覆盖）；`stzbUrl` 让测试能断言「请求的是自定义地址」。这两个不接，集成测试就是自欺欺人。

**改 `collect()` 的降级分支**（现在的 `collectFromHackerNews` 单源）：

```js
// 两源并发，谁挂都不影响另一个
const settled = await Promise.allSettled([
  collectFromStzb({ fetchFn, keyword, limit, stzbUrl, decodeFn, now }),
  collectFromHackerNews({ fetchFn, keyword, limit, hnTopUrl, now }),
])
```

合并规则（顺序即优先级，**stzb 在前**，中文场景更相关）：

| 情况 | `sources` | beacons |
|---|---|---|
| 两源都 fulfilled | `['stzb','hackernews']` | stzb 的在前，HN 的在后 |
| 只有 stzb fulfilled | `['stzb']` | 只有 stzb |
| 只有 HN fulfilled | `['hackernews']` | 只有 HN |
| 两源都 rejected | `[]` | `[]`（走现有空结果分支，`stderr` 各写一行） |

- `sources` 的判定标准是**该源的 promise 有没有 reject**（源可达但解析出 0 条，仍算可用）。
- 合并后**统一 `filterByKeyword(merged, keyword)` 再一次 + `.slice(limit)`**。`limit` 是**总条数**上限，不是每源。
- 各源内部保持现有的 `filterByKeyword` 调用不变（幂等，别删）。

**`buildCollectResult` 增加 `sources` 字段**（它是字段一致性的唯一收口，新字段必须在这里补默认）：

```js
sources: mode === 'api'
  ? []                                                              // api 模式没有自抓源
  : (Array.isArray(input.sources) ? input.sources.filter((s) => s === 'stzb' || s === 'hackernews') : []),
```
白名单过滤是防脏值进报告，不是可选优化。

### 2.2 缺口 3：api 模式按 `matches` 筛选（`scripts/collect.mjs`）

新增纯函数（放在 `filterByKeyword` 旁边，**不要改 `filterByKeyword` 本身**，fallback 和 11 条旧测试都依赖它）：

```js
// api 模式的筛选口径：matchedTerms 双向子串命中 OR title 字面兜底
export function matchesKeyword(beacon, matchedTerms, keyword) {
  // keyword 空/非串 → true（不筛）
  // kw = keyword.trim().toLowerCase()
  // 1) matchedTerms 里任一项 t：norm(t).includes(kw) || kw.includes(norm(t)) → true
  // 2) String(beacon?.title ?? '').toLowerCase().includes(kw) → true（别名/未配置词兜底）
  // 否则 false
}
```

> **契约修订（红阶段复核后）**：原稿写的是「精确全等」，现改为**双向子串**。原因是 CLI 用户模糊输入是常态——搜「率土」必须能命中配置词「率土之滨」，否则体验上等于搜不到；而全等语义与同文件里 `filterByKeyword` 的 `includes` 语义不一致，维护者一定会困惑。双向的含义：`'率土之滨'.includes('率土')` 成立，`'率土之滨S2'.includes('率土之滨')` 也成立。

**为什么是这两级**（写代码前先想通，别凭感觉加第三级）：
- 第 1 级修的是「别名命中但 title 没有原词」——后端 `matchedTerms` 只回原词，所以拿原词比对就是正确口径；
- 第 2 级救的是「用户传的是别名本身」（如 `--keyword STZB`）——此时 `matchedTerms` 里只有「率土之滨」，只能靠 title 字面；
- **不要**去"遍历 aliases"——skill 手里没有 aliases，也拿不到，别造。

**改 `collectFromApi`**（替换现在的第 94–98 行）：

```js
const allBeacons = Array.isArray(snapshot.beacons) ? snapshot.beacons : []
const matchList = Array.isArray(snapshot.matches) ? snapshot.matches : []
const termsById = new Map(matchList.map((m) => [m.beaconId, m.matchedTerms ?? []]))
const kept = allBeacons
  .filter((beacon) => matchesKeyword(beacon, termsById.get(beacon.id), keyword))
  .slice(0, limit)
const keptIds = new Set(kept.map((b) => b.id))
```
后面 matches / audits 按 `keptIds` 过滤的逻辑**原样保留**（它已经是对的）。

### 2.3 缺口 1 收尾：`format.mjs` 数据来源按实际源动态生成

新增纯函数：

```js
export function describeFallbackSources(sources)
```

| `sources` | 返回 |
|---|---|
| `['stzb','hackernews']` | `本地直连 stzb 公告 + HackerNews（未接后端，无 AI 审核）` |
| `['stzb']` | `本地直连 stzb 公告（未接后端，无 AI 审核）` |
| `['hackernews']` | `本地直连 HackerNews（未接后端，无 AI 审核）` |
| `[]` / 非数组 / 未知值 | `本地直连（未接后端，无 AI 审核；本次自抓源均不可用）` |

`formatReport` 里把第 19–23 行那三元表达式改成：`isApi ? '后端快照（含 AI 审核）' : describeFallbackSources(data.sources)`。
**api 分支文案一个字都不许改**（旧测试断言它在）。

### 2.4 缺口 2：新增 `references/analysis-guide.md`

给降级模式的宿主 AI 一份**可执行**的判定口径（不是复述 prompt，是把 prompt 里那三句空话展开成判据）。结构固定 5 节：

1. **三条判定各回答什么**：`isReal`=真不真 / `importance`=值不值得马上看 / `relevance`=跟关键词多相关，三者**独立**，别互相替代。
2. **`isReal` 判据**：给"判 false 的四类"（标题党、同名不同事、营销软文、纯转载无信息）+ "判 true 的边界"（信息不完整但事件为真，仍算 true，理由里注明）。
3. **`importance` 四档锚点 + 每档一个《率土之滨》场景例子**：
   - `urgent` 停服/回档/紧急维护/重大平衡性改动
   - `high` 新赛季/新剧本/核心玩法调整
   - `medium` 常规活动/版本预告/赛事公告
   - `low` 社区讨论/攻略/周边/无关同名
4. **`relevance` 0–100 分档**（**必须与 Step 21 的默认阈值 50 对齐**）：
   - `80–100` 标题直接讲该主题
   - `50–79` 沾边且对玩家有用（**50 是保留线**）
   - `20–49` 仅字面出现该词（同名、列表提及、无关语境）——**默认会被过滤**
   - `0–19` 完全无关
   - 附一句：这是 `SWEEP_MIN_RELEVANCE=50` 的依据，改阈值前先读这节。
5. **不确定时怎么办**：宁可 `isReal: true` + 低 `relevance`，也不要为"显得严格"乱判 false；`reason` ≤60 字，写人话。

**同时改 `SKILL.md` 两处**：
- 「怎么解读结果」小节末尾加一行：判定口径见 [references/analysis-guide.md](references/analysis-guide.md)；
- 「边界」第 3 条改为：`离线路径覆盖 stzb 官方公告 + HackerNews；其他源（B站/搜狗/Twitter 等）需要后端在跑。`
- 第一步的结构示例 `{ mode, fetchedAt, keyword, beacons[], matches[], audits[], model, status }` 补成含 `sources[]`。

## 3. 硬性约束（踩过的坑，逐条对照）

| # | 约束 | 原因 |
|---|---|---|
| 1 | 零新增第三方依赖，仍 Node 18+ 内置 | skill 卖点是"复制文件夹就能用" |
| 2 | **任何失败退出码恒 0**，stdout 只一行 JSON，诊断走 stderr | Step 12 定的铁律，删了就破契约 |
| 3 | `filterByKeyword` 的行为一个字不许改 | fallback 和 3 条旧测试依赖 |
| 4 | 新字段一律在 `buildCollectResult` 里补默认 | 它是字段一致性的唯一收口 |
| 5 | **既有 11 条测试只允许改 1 条**：`buildCollectResult ... 字段集合完全一致` 里的 `EXPECTED_KEYS` 追加 `'sources'`（8→9 键）。其余 10 条一个字不许动 | 改测试绕过红阶段 = 白做 |
| 6 | api 模式不许调 stzb/HN 任何 URL | 后端在线就不该额外抓外部站 |
| 7 | `parseStzbDate` 年份必须可注入 | 否则测试是时间炸弹（2027 自动红） |
| 8 | 不许改 `api/` `web/` 任何文件 | 本步范围只在 skill |
| 9 | 不许动 `/api/sweep/run`、不写后端数据文件 | Step 12 边界，仍未变 |

## 4. 要改 / 新增的文件

### 新增（代码）
- `skills/trend-compass/scripts/stzb.mjs`（约 110 行）

### 修改（代码）
- `skills/trend-compass/scripts/collect.mjs`（`sources` 字段 + `matchesKeyword` + 双源 allSettled 合并 + `collectFromApi` 换筛选）
- `skills/trend-compass/scripts/format.mjs`（`describeFallbackSources` + 来源行动态）

### 新增（文档）
- `skills/trend-compass/references/analysis-guide.md`（5 节，见 §2.4）
- `specs/Step22-说明.md`（**绿阶段验收后**由我写，不用你写）

### 修改（文档）
- `skills/trend-compass/SKILL.md`（§2.4 那三处）

### 新增（测试）
- `skills/trend-compass/tests/stzb.test.mjs`
- `skills/trend-compass/tests/collect-sources.test.mjs`（双源合并 + sources 取值）
- `skills/trend-compass/tests/collect-api-keyword.test.mjs`（`matchesKeyword` + api 筛选）
- `skills/trend-compass/tests/format-sources.test.mjs`（`describeFallbackSources` + `formatReport` 接线）

### 修改（测试）
- `skills/trend-compass/tests/collect.test.mjs` —— **只改 `EXPECTED_KEYS` 那一行**

## 5. 测试清单（红阶段：新增用例该红的必须红；绿阶段：36 条全绿）

### `stzb.test.mjs`（8 条）
统一用这段 fixture（照抄，别自己另编，避免解析器和 fixture 一起错）：

```html
<ul>
  <li class="item"><a href="//stzb.163.com/timeline/m20261124001" title="11-24 新赛季开启公告"><p class="p-tit">11-24 新赛季开启公告</p></a></li>
  <li class="item"><a href="/notice/2026/11/20/abc_1.html" title="关于平衡性调整的说明"><p class="p-tit">11-20 关于平衡性调整的说明</p></a></li>
  <li class="item"><a href="/notice/2026/11/18/noid.html"><p class="p-tit">11-18 没有 title 属性</p></a></li>
  <li class="item"><a href="//stzb.163.com/timeline/m20261332002" title="脏日期"><p class="p-tit">13-32 脏日期</p></a></li>
</ul>
```

1. `parseStzbHtml` → 只出 **3 条**（无 title 的那条被跳过），首条 title/url/source 正确
2. `extractStzbId` 三种格式 + 兜底（4 个断言）
3. `parseStzbDate` 四种优先级，**currentYear 传 2026**：`m20261124` → `2026-11-24T00:00:00.000Z`；notice 路径 → `2026-11-20…`；p-tit `11-24` → `2026-11-24…`；无日期 → `1970-01-01T00:00:00.000Z`
4. 脏日期 `m20261332002` → epoch，**不抛**
5. `normalizeStzbUrl` 三种：`//x` → `https:x`、`https://…` 原样、`/notice/a.html` → `https://stzb.163.com/notice/a.html`
6. `decodeEntities` 五个实体 + 未知实体原样（`&nbsp;` 不变）
7. `decodeGb2312(Buffer.from([0xd6,0xd0,0xce,0xc4]))` → `'中文'`
8. `parseStzbHtml` 传 15 条 item → 只出 10 条（`STZB_MAX_ITEMS` 上限）

### `collect-sources.test.mjs`（6 条）
假 `fetchFn` 按 URL 分发（stzb 返回上面那段 HTML 的 ArrayBuffer 视图，HN 返回固定 id 列表）。

1. 两源都通 → `sources` 严格 `['stzb','hackernews']`，`beacons[0].source === 'stzb'`（**顺序断言**，不是只看长度）
2. stzb 抛错、HN 通 → `sources` 严格 `['hackernews']`，不抛、退出正常
3. 两源都抛 → `sources` 严格 `[]`，`beacons` 空，`status === 'degraded'`
4. 总条数上限：两源各返 10 条 + `--limit 3` → `beacons.length === 3`
5. api 模式（probe 通）→ `sources` 严格 `[]`，且**断言 stzb/HN 的 URL 一次都没被请求**（记录 fetchFn 收到的 url 列表）
6. **`stzbUrl` 真的被透传**：传 `stzbUrl: 'https://stzb.example/x'`，断言 `calls` 里出现过这个**自定义**地址（而不是默认的 `stzb.163.com`）。这条不写，第 1 条用假 fetch 也能过——假 fetch 的正则同时匹配两个域名，等于没验

### `collect-api-keyword.test.mjs`（7 条）
1. **核心回归**：keyword `率土之滨`，beacon title `STZB 新赛季公告`、matchedTerms `['率土之滨']` → 被保留
2. keyword `STZB`（传别名），title `STZB 新赛季公告`、matchedTerms `['率土之滨']` → 保留（title 兜底）
3. keyword 空 → 全部保留
4. keyword `率土之滨`，某 beacon matchedTerms `['其他词']` 且 title 不含 → 剔除
5. `matchesKeyword` 大小写不敏感：`matchesKeyword({title:''}, ['STZB'], 'stzb')` → true
6. **双向子串（正向）**：`matchesKeyword({title:'STZB 赛季更新'}, ['率土之滨'], '率土')` → true。keyword 是原词的前缀，不能靠 title（title 里没有「率土」），只能靠第 1 级子串
7. **双向子串（反向）**：`matchesKeyword({title:'STZB 赛季更新'}, ['其他词'], '率土')` → false。区分「子串命中」和「只要 non-empty 就放行」

> 第 6、7 条是**契约修订后新增的**。它们才能区分 `includes` 与 `===`、与「只判非空」三种实现——原稿 5 条在「精确全等」和「恒真」两种错误实现下都可能全绿。

### `format-sources.test.mjs`（4 条）
1. `describeFallbackSources(['stzb','hackernews'])` → 同时含 `stzb` 与 `HackerNews`
2. `describeFallbackSources(['hackernews'])` → 含 `HackerNews`、**不含** `stzb`
3. `describeFallbackSources([])` → 含 `均不可用`
4. **`formatReport` 接线**：`formatReport({ mode:'fallback', sources:['stzb'], beacons:[], fetchedAt:… })` → 输出文本含 `stzb`、**不含** `HackerNews`。这条锁住「函数写了但没接进 formatReport」这种最常见的漏接线

> 第 4 条是我出方案时漏写的，必须补 —— 否则绿阶段只加函数不改 `formatReport`，前 3 条也全绿（因为它们直接调函数），报告里却还是写死 HackerNews。

## 6. 验收四要素（我复核时会亲手做）

1. `cd skills/trend-compass && node --test tests/*.test.mjs` → 全绿（既有 11 + 新增 25 = **36 条**）；
2. **联网真跑 stzb**：直接抓 `https://stzb.163.com/notice/index.html`，确认解析出的是**真公告标题**（不是乱码、不是 0 条）——这条只能我本地验，你交日志不算；
3. **停掉 3001** 跑 `node scripts/collect.mjs --keyword 率土之滨` → `mode: 'fallback'`、`sources` 含 `stzb`、有中文结果；
4. **起 3001** 跑同一条命令 → `mode: 'api'`、别名命中的项在结果里；
5. `api npm test`（基线 **129**）与 `web npm test`（基线 **110**，须先起 3001）**零回归** —— skill 改动不该影响它们。

> 已知环境坑：**Node 的 `fetch` 不读 `HTTP_PROXY` 环境变量**（undici 行为）。stzb 国内直连通常可通；HN 可能要代理，超时属正常降级，**不是 bug**。验收时我不会因此判失败。

## 7. 红阶段（先做，贴输出等放行）

```
1. 新建 scripts/stzb.mjs，所有导出函数先写占位：
   - 常量给真值（URL / 8000 / 10）
   - decodeGb2312/decodeEntities/normalizeStzbUrl/extractStzbId/parseStzbDate 恒返 '' 或 epoch
   - parseStzbHtml 恒返 []
   - collectFromStzb 直接 throw new Error('not implemented')
2. collect.mjs 加 matchesKeyword（占位恒返 true）+ buildCollectResult 加 sources（占位恒返 []）
   + describeFallbackSources 放到 format.mjs（占位恒返固定空串）
3. 新增四个测试文件（stzb / collect-sources / collect-api-keyword / format-sources），按 §5 清单逐条写
   注意 §5 里标了「双向子串」的两条、和 format-sources 第 4 条「formatReport 接线」，一条都不能少
4. 改 collect.test.mjs 的 EXPECTED_KEYS 追加 'sources'（只改这一行）
5. 跑 node --test tests/*.test.mjs，红因必须全是 ERR_ASSERTION
6. 不许改 collectFromApi / collect 的降级分支 / formatReport —— 那是绿阶段的事
回报贴：pass/fail 数字、每条红的用例名 + 红因原文、占位恰好满足的负向用例逐条点名
```

## 8. 绿阶段（放行后做）

按 §2.1 → §2.2 → §2.3 → §2.4 顺序实现，每完成一块跑一次测试。**不要动 §5 的断言来迁就实现**，实现不符合断言就改实现。

## 9. 交付回报（六项，缺一项视为未交付）

1. `node --test tests/*.test.mjs` 的 pass/fail 数字
2. 四个新测试文件每条用例名 + 关键断言源码
3. `collect.mjs` / `format.mjs` 的 `git diff`（不是描述，是 diff）
4. 停 3001 后的真跑输出（`sources` 与 `mode` 字段实际值）
5. 起 3001 后的真跑输出
6. 本次改动**只**在 `skills/trend-compass/` 的证明（`git status --short` 原文）

## 附：本步 **不** 做的事

- 不重写采集框架，不引入 TypeScript 编译步骤，不共用 api 的 `sources/*.ts`
- 不加 Twitter / 搜狗 / B站 源（需要后端，离线兜底不承担这个）
- 不做离线去重 / 排序 / 分页
- 不改 `api/src/modules/beaconaudit/prompt.ts`（`analysis-guide.md` 是给人看+给宿主 AI 看的文档；把 prompt 也改成引用它，留到以后单独一步）
- 不做 `npx skills add` 发布（发布前得先有人真的用过）
