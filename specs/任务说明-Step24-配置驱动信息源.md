# Step 24 任务说明：配置驱动信息源（地基）

> 分工：本 AI 出方案与验收，Trae 写代码。红 → 绿分离，人工放行后才做绿阶段。
> 本步**只做地基**：把「信息源」从代码常量变成可读写的数据 + 通用解析器 + 试跑闸门。
> **不接 AI、不做网页交互面板**——那是 Step 25。
> 零新增第三方依赖。

---

## 1. 背景与目标

### 现状

`api/src/modules/beacon/registry.ts` 里信息源是写死的数组：

```ts
export const beaconSources: BeaconSource[] = [createHackerNewsSource(), createStzbSource()]
```

增加一个源要改代码、写解析器、写测试、改 registry——对不碰源码的人是黑盒。Step 25 要实现「网页丢个网址就能加源」，前提是先把源变成**数据**，让 AI 生成的是一份配置而不是一段代码。

### 本步目标

1. 定义一份**源配置格式**（JSON），能描述一个网页列表源怎么抓。
2. 写一个**通用解析器**，读配置抓列表，输出统一的 `Beacon[]`。
3. 把现有三个源（HackerNews、率土公告、率土新闻）**迁成配置**，验证通用解析器能取代手写解析器。
4. 加一个**试跑闸门**纯函数：给定配置 + 抓到的原始列表，判定这份配置是否可用（防 Step 25 的 AI 幻觉）。
5. 配置从 `api/data/sources.json` 读写（原子写、启动缺文件则用内置默认配置）。

### 关键约束

- **不删**现有的 `sources/hackernews.ts`、`sources/stzb.ts`——Step 25 之前保留它们作为回归对照，本步只是新增配置路径。
- **不改** `registry.ts` 的默认行为：默认仍用现有手写源，配置源通过新的函数进入，避免本步引入回归。
- 配置文件路径 `api/data/sources.json`，已被 `.gitignore` 的 `api/data/*.json` 覆盖，不要改 `.gitignore`。
- 零新增 npm 依赖。

---

## 2. 源配置格式（定死，别自创）

文件 `api/src/modules/beacon/source-config.ts`，导出类型与默认值：

```ts
export type SourceKind = 'json-api' | 'html-list'

export interface SourceConfig {
  id: string              // 稳定唯一 id，如 'stzb-news'
  name: string            // 展示名
  kind: SourceKind
  url: string             // 抓取地址
  enabled: boolean
  encoding?: 'utf-8' | 'gbk'   // html-list 用，默认 utf-8
  // json-api 专用：把接口返回的数组字段映射成 Beacon
  jsonPath?: string       // 如 'stories'，空表示根就是数组
  fieldMap?: {
    id: string            // 原始字段名，如 'id'
    title: string
    url: string
    score?: string        // 可缺省，缺省 score=0
    publishedAt?: string // 原始字段名；也可配合 dateFormat
  }
  idPrefix?: string       // Beacon.id 前缀，如 'hn-'，避免不同源 id 撞车
  sourceName?: string     // 写进 Beacon.source 的值，缺省用 id
  // html-list 专用：列表页解析
  itemSelector?: string   // CSS 选择器，如 'li.item'（见 §5 选择器子集）
  titleAttr?: string      // 标题从哪个属性取，如 'title'；不填或该条缺此属性时退化取 `<a>` 的 textContent
  urlAttr?: string        // 链接从哪个属性取，默认 'href'
  datePattern?: string    // 从 url 或 text 里提日期的正则（含一个捕获组）
  dateSource?: 'url' | 'text' | 'none'  // 默认 'none' → 用抓取时刻
  maxItems?: number       // 默认 10
  timeoutMs?: number      // 默认 8000
}
```

内置默认配置 `DEFAULT_SOURCE_CONFIGS: SourceConfig[]`，内容等价于现有三个源：

1. **hackernews**：kind `json-api`，url `https://hacker-news.firebaseio.com/v0/newstories.json` + 详情……（注意：HN 现实现是「列表 id → 逐条取详情」，不是单次 JSON 数组。**如果配置格式表达不了这个两阶段抓取，就如实说明并跳过 HN 迁移，只迁两个 html 源**，不要硬凑。见 §6 验收判定。）
2. **stzb-notice**：kind `html-list`，url `https://stzb.163.com/notice/index.html`，encoding `gbk`，itemSelector `li.item`，titleAttr `title`，dateSource `url`，datePattern `m(\\d{8})`，idPrefix `stzb-`，sourceName `stzb`。
3. **stzb-news**：kind `html-list`，url `https://stzb.163.com/news/index.html`，其余同 stzb-notice，idPrefix `stzb-news-`、sourceName `news`（两页文章都挂在 `stbj.163.com/timeline/`，共用 `stzb-` 前缀会让同一篇文章在两个源里生成相同 id，必须带 `news` 区分）。

> **重要**：默认配置必须让两个 html 源抓出的结果与现有 `sources/stzb.ts` **逐条一致**（id / title / url / publishedAt 四项全等）；比对方式是「同一份实时页面 HTML 同时喂给 `parseNoticeHtml` 与 `createGenericSource`」，而不是写死条数或写死某天的标题（页面滚动后那种快照式标准必然过期）。验收时另确认：stzb-news 能抓到页面当日最新头条（验收时为 12-15「鉴宝主题服预告」两条、12-14「冬日庆典系列活动预告」三条）。这是本步最硬的验收点。

---

## 3. 要改动的文件

| 文件 | 动作 |
|---|---|
| `api/src/modules/beacon/source-config.ts` | **新增**：类型定义 + `DEFAULT_SOURCE_CONFIGS` + 配置校验函数 |
| `api/src/modules/beacon/generic-source.ts` | **新增**：`createGenericSource(config): BeaconSource`，按 kind 分派 json-api / html-list |
| `api/src/modules/beacon/source-store.ts` | **新增**：`loadSourceConfigs()` / `saveSourceConfigs()`，读写 `api/data/sources.json`，原子写，缺文件回默认 |
| `api/src/modules/beacon/validation.ts` | **新增**：试跑判定纯函数（见 §4） |
| `api/tests/source-config.test.ts` | **新增测试**：配置校验 |
| `api/tests/generic-source.test.ts` | **新增测试**：通用解析器（注入假 fetch，离线） |
| `api/tests/source-store.test.ts` | **新增测试**：读写、原子写、缺文件回默认（临时目录） |
| `api/tests/source-validation.test.ts` | **新增测试**：试跑闸门 |

不碰：`registry.ts`、现有 `sources/*.ts`、任何既有测试文件。

---

## 4. 试跑闸门（纯函数，Step 25 会直接用）

`api/src/modules/beacon/validation.ts` 导出：

```ts
export interface ProbeVerdict {
  ok: boolean
  reasons: string[]
}

export function judgeProbeResult(config: SourceConfig, beacons: Beacon[]): ProbeVerdict
```

判定规则（全部要有测试）：

1. `beacons.length === 0` → `ok: false`，reason 说明「一条都没抓到」。
2. 任一 beacon 的 `title` 为空 → `ok: false`。
3. 任一 beacon 的 `url` 为空或不是合法 URL（`new URL()` 能解析） → `ok: false`。
4. 任一 beacon 的 `id` 为空 → `ok: false`。
5. `beacons.length > (config.maxItems ?? 10)` → `ok: false`。
6. 全部通过 → `ok: true`，reasons 为空数组。

> 这是纯函数，不 fetch、不读文件。Step 25 的 AI 生成配置会先真抓一次，把结果丢给它判定，失败就不存配置。

---

## 5. HTML 列表解析的选择器子集（别实现完整 CSS）

`itemSelector` 只需要支持一个**极小的子集**，够覆盖真实列表页即可，别引入 cheerio / jsdom（零依赖硬约束）：

- 单个简单选择器：`<tag>`、`.<class>`、`<tag>.<class>`、`<tag>#<id>`
- 例：`li.item` 匹配 `<li class="item ...">`；`.item` 匹配任意带 item 类的元素
- 不支持：后代、子选择器、属性选择器、逗号分组、伪类

解析流程（正则实现，参考现有 `parseNoticeHtml`）：

1. 用 `itemSelector` 编译出匹配开标签的正则，配对取到每个元素的完整块（处理嵌套同标签：简单计数即可，或限定块内不出现同名开标签）。
2. 块内找第一个 `<a>`：`href` 取 `urlAttr`（默认 href），协议相对 `//` 补 `https:`，相对路径补源站域名。
3. `title`：配置了 `titleAttr` 就取该属性并解码 HTML 实体（`&amp;` `&quot;` `&#39;` `&lt;` `&gt;`）；该条缺这个属性（或未配置 `titleAttr`）时退化为取 `<a>` 的 textContent 去标签。
4. 日期：`dateSource === 'url'` 从 url 里跑 `datePattern`；`=== 'text'` 从块的 textContent 跑；捕获到 `YYYYMMDD` 或 `YYYY-MM-DD` 转成 ISO；`=== 'none'` 或缺捕获 → 用抓取时刻 `new Date().toISOString()`。
5. id：`idPrefix` + 从 url 提取的稳定片段（复用现有 `extractStzbId` 的思路：timeline 的 `m(...)` 串 / notice 路径的文件名 / 兜底 url 去非字母数字）。
6. 最多取 `maxItems`（默认 10）条。

> 这段是**确定性代码**，不含 AI。它必须能用离线 HTML fixture 测试，不许在测试里真发网络请求。

---

## 6. 红阶段（只加测试 + 占位，跑出红）

### 6.1 占位文件（内容恒返回，让测试红在断言上）

- `source-config.ts`：`validateSourceConfig` 恒返回 `true`；`DEFAULT_SOURCE_CONFIGS` 导出空数组 `[]`。
- `generic-source.ts`：`createGenericSource` 返回一个 `collect()` 恒返回 `[]` 的对象。
- `source-store.ts`：`loadSourceConfigs()` 恒返回 `[]`；`saveSourceConfigs()` 空函数。
- `validation.ts`：`judgeProbeResult()` 恒返回 `{ ok: true, reasons: [] }`。

占位必须让测试红在 `ERR_ASSERTION`，**不能** `ERR_MODULE_NOT_FOUND` / `TypeError`。缺字段就补齐占位。

### 6.2 测试清单

**source-config.test.ts**
1. 合法 html-list 配置 → `validateSourceConfig` 返回 true。
2. `kind` 非法 → false。
3. `html-list` 缺 `url` → false。
4. `html-list` 缺 `itemSelector` → false。
5. `json-api` 缺 `jsonPath` 或 `fieldMap` → false。
6. `DEFAULT_SOURCE_CONFIGS` 非空且至少含 id 为 `stzb-notice`、`stzb-news` 的两项。

**generic-source.test.ts**（注入假 fetch，全部离线）
7. `json-api`：根是数组 + fieldMap → 映射出正确 Beacon（id 带前缀、source 正确、score 缺省 0）。
8. `json-api`：`jsonPath` 指定 nested 字段 → 从该字段取数组。
9. `html-list`：注入与官网公告页同结构的 gb2312-decoded HTML fixture → 抓出 ≥1 条，标题/URL/日期正确，标题实体已解码。
10. `html-list`：协议相对 `//` URL 补成 `https:`。
11. `html-list`：超过 `maxItems` 的只保留前 N 条。
12. `html-list`：某条缺 title 属性、改用 a 的 textContent → 标题不为空。
13. `html-list`：`dateSource: 'none'` → publishedAt 约等于抓取时刻（断言在测试前后时间区间内）。
14. `html-list`：`gbk` 配置走注入的 decode 回调（可断言回调被调用）。
15. 假 fetch reject → `collect()` 不抛，返回 `[]`（与现有 allSettled 语义一致）。

**source-store.test.ts**（临时目录，绝不碰真实 api/data）
16. 目录里没有 sources.json → `loadSourceConfigs()` 返回 `DEFAULT_SOURCE_CONFIGS`。
17. 写入后再读 → 内容一致。
18. 写入用「临时文件 + rename」，不直接覆盖目标文件（可断言临时文件被清理）。
19. JSON 损坏 → 返回默认配置，不抛。

**source-validation.test.ts**
20. 空数组 → `ok:false`。
21. title 为空 → `ok:false`。
22. url 为空 / 非法 → `ok:false`。
23. id 为空 → `ok:false`。
24. 超过 maxItems → `ok:false`。
25. 全部合法 → `ok:true` 且 reasons 为 `[]`。

**合计 25 条新测试。** 红因全部必须 `ERR_ASSERTION`。

### 6.3 回归基线

- api 现有 **145 条**全绿，一条不许改（含 fixture）。
- web **120 条**、skill **40 条**不受影响（本步不碰这两端）。

---

## 7. 绿阶段（人工放行后）

按 §3 文件表逐个实现，每完成一块跑一次对应测试文件。硬约束：

1. **不许改任何既有测试**（断言、fixture 都不许动）；新实现要满足既有断言。
2. `registry.ts` 保持原样，本步不接线到默认巡检流程——配置源通过 `createGenericSource()` 显式构造，`registry` 的既有导出与行为一字不改。
3. 配置文件读写用 node:fs/promises，`mkdir` 递归建目录；原子写 = 写 `sources.json.tmp` → `rename`。
4. 时间戳、日期解析不许出现「编造具体时刻」：UTC 时分秒全 0 的日期按日期精度处理（沿用 Step 22 skill 的口径）。
5. 不许真发网络请求的测试；`generic-source` 必须支持注入 `fetchFn` 与 `decodeFn`（参考现有 `createStzbSource` 的写法）。

---

## 8. 交付回报格式（绿阶段完成后贴这些）

1. api / web / skill 三端 `npm test` 的 pass/fail 数字（api 应为 145+25=170 全绿）。
2. 新增 4 个测试文件的用例名清单（25 条）。
3. `source-config.ts` 与 `generic-source.ts` 的完整源码。
4. 用真实默认配置跑 `createGenericSource(stzb-notice)` 的 `collect()` 结果（贴前 3 条标题 + 条数），以及 stzb-news 的结果（确认含 12-14 / 12-15 标题）。
5. `api/data/sources.json` 的首次生成内容（确认已被 gitignore）。
6. 明确说明：HN 两阶段抓取是否成功迁成 json-api 配置；若否，说明卡在哪、现如何保留手写源。

**不许提交、不许推送**，等人工验收。

---

## 9. 人工验收（我这边会做）

- 亲手跑 api 全量测试，确认 170/170。
- 读 diff，重点看：原子写实现、日期精度、选择器正则是否越界实现成完整 CSS、HN 迁移是否硬凑。
- 真抓一次两个 html 源，与现有 `sources/stzb.ts` 的输出比对标题集合。
- 确认 `api/data/sources.json` 不会进 git。

验收通过才放行 Step 25（AI 配置生成 + 网页交互面板）。

---

## 10. 绿阶段验收记录（2026-12-15，已放行）

验收结果：api `170/170` 全绿，`tsc --noEmit` 通过；`git status` 确认 `registry.ts`、`sources/*.ts` 未改；`git check-ignore` 确认 `api/data/sources.json` 不进 git。真抓对照由验收人亲手复跑：同一份公告页 HTML 喂给 `parseNoticeHtml` 与 `createGenericSource(stzb-notice)`，10 条 id/title/url/publishedAt/source/score 逐条 SAME；stzb-news 真抓 10 条，含 12-15 鉴宝主题服两条、12-14 冬日庆典三条。

对绿阶段披露问题的裁决：

1. `stzb-news` 用 `idPrefix: 'stzb-news-'`（非字面 `stzb-`）：**保留**。两页文章同在 `stbj.163.com/timeline/`，id 撞车会导致两个源产出同一 Beacon.id。
2. 原 §2「公告 10 条、停在 12 月 09 日」快照标准作废：已改为「与手写源同时抓取逐条一致」。**2026-12-21 补记**：当日实抓最新已到 12-17，站点持续更新，这条"停在 12-09"的旧描述彻底不成立，可销（快照式标准本就会过期，这正是 Step 24 改判的理由）。
3. 新闻页 2 条旧格式链接（`/news/YYYY/MM/DD/....html`，URL 里没有 `m<日期>`）`datePattern` 捕获不到，日期落到抓取时刻、id 落到兜底串：**暂不扩格式**，记为已知限制（id 仍稳定）。接线到默认巡检前（Step 25）再决定是否给 `datePattern` 加第二条路径日期规则。
   - **2026-12-21 回访 + 勘误（Step 34）**：① 格式勘误——实抓证实旧格式是 `/news/YYYYMMDD/…`（8 位无斜杠），本条原文写的 `/news/YYYY/MM/DD/` 是笔误；② 伏笔已落地——Step 34 给 `datePattern` 加第二条捕获组 `m(\d{8})|news/(\d{8})`，`resolvePublishedAt` 遍历所有捕获组取首个能转日期的，2 条老格式链接日期从抓取时刻修正为 11-25 / 11-19，8 条 timeline 不受影响；③ id 退化为超长兜底串仍维持"已知限制、不改"（Step 34 非目标）。
4. `validateSourceConfig` 从严（`name` 非空、`enabled` 必须 boolean、`maxItems`/`timeoutMs` 给出时为正数、`encoding`/`dateSource` 限枚举）：**保留**；Step 25 的 AI 生成器必须显式产出 `name`、`enabled`，不得依赖默认补齐。
5. §5 标题规则措辞：已改为「配置了 `titleAttr` 取属性，缺该属性时退化取 textContent」。
6. 相对路径 href 只补源站 origin（未按源站路径解析）：已知限制，当前两个默认源不涉及；Step 25 接入任意站点时需留意。
