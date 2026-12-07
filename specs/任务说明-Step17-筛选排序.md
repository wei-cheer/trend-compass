# 任务说明 Step 17：热点快照的筛选与排序（工具栏 + URL 同步）

> 出给人：代码 AI（Trae） · 出方案：方案 AI · 日期：2026-12-07 · 路线第 17 步
> 前置：Step 16 已验收提交（`f7c25cb`）。本步把第 5 节学到的「筛选做减法、排序换顺序」真正落到界面上——数据已经齐了（Step 16 补了 `importance` / `relevance`）。
> 方案拍板：用户选「补数据后做全量」。Step 16 补完数据，本步做完整 UI。

## 0. 一句话目标

在热点列表上方加一个**筛选 + 排序工具栏**：筛选 4 维（来源 / 关键词 / 时间范围 / 重要性），排序 5 种（默认 / 最新发布 / 热度 / 重要程度 / 相关性），筛选排序状态**同步进 URL**，刷新和分享链接都能还原。逻辑抽成**纯函数**离线测试，前端 `App.tsx` 负责接线。

## 1. 为什么这样定（方案 AI 已核对现有代码）

| 现状 | 核对结果 | 本步影响 |
| --- | --- | --- |
| 快照 `/api/sweep/latest` 一次返回**全量** `beacons` / `matches` / `audits` | `web/src/App.tsx` 第 124-165 行 `loadSweep()` | 前端已持有全量数据，**本地 filter/sort 即可，后端一行不改**（笔记 §3 对齐表第 ⑥ 行：不用 Prisma，在数组上做纯函数） |
| `matchTags` / `audits` 已按 `beaconId` 建成 map | `App.tsx` 第 150-158 行 | 直接复用这个 join 结果，不用重复建 |
| `Beacon` 六字段 + `BeaconAudit` 的 `importance?` / `relevance?` | `web/src/App.tsx` 第 35-70 行 interface | 前端 interface 要同步补这两个可选字段（后端已返回） |
| 列表当前直接 `beacons?.map(...)` 全量渲染，无任何控件 | `App.tsx` 第 442-471 行 | 渲染源改成「filter → sort 后的视图数组」 |
| web 现有 11 条测试，SSR `renderToString` 锁 className，不跑 useEffect | `web/tests/*.test.tsx` | 结构用 SSR 测，**交互逻辑靠纯函数单测 + 浏览器截图**，SSR 测不到 state |
| 水墨风靠 CSS 变量（`--ink-surface` / `--cinnabar` / `--gold` 等） | `web/src/index.css` 第 1-41 行 | 工具栏用现有变量，不引新色、不改整体版式 |

## 2. 核心契约（最重要，别自作主张改语义）

### 2.1 纯函数层（新文件 `web/src/beacon-filter.ts`，本步的可测核心）

定义统一视图对象，把 beacon / 命中词 / AI 维度 join 到一起：

```ts
export type Importance = 'urgent' | 'high' | 'medium' | 'low'

export interface BeaconView {
  id: string
  title: string
  url: string
  source: string
  score: number
  publishedAt: string
  matchedTerms: string[]        // 无命中 = []
  importance?: Importance       // 缺席合法（降级/漏输出/老快照）
  relevance?: number            // 同上
}

export type TimeRange = 'all' | '24h' | '7d' | '30d'
export interface FilterCriteria {
  source: string                // '' = 全部
  term: string                  // '' = 全部
  range: TimeRange
  importance: '' | Importance   // '' = 全部
}
export type SortKey = 'default' | 'publishedAt' | 'score' | 'importance' | 'relevance'

export function buildViews(snapshot: {
  beacons: Array<{ id: string; title: string; url: string; source: string; score: number; publishedAt: string }>
  matches: Array<{ beaconId: string; matchedTerms: string[] }>
  audits: Array<{ beaconId: string; importance?: Importance; relevance?: number }>
}): BeaconView[]

export function filterViews(views: BeaconView[], criteria: FilterCriteria, nowMs: number): BeaconView[]

export function sortViews(views: BeaconView[], sortKey: SortKey): BeaconView[]

export function parseCriteria(search: string): { criteria: FilterCriteria; sortKey: SortKey }

export function buildQuery(criteria: FilterCriteria, sortKey: SortKey): string
```

**筛选规则（AND 关系，全部满足才保留）**：
1. `source`：非空时 `view.source === criteria.source`
2. `term`：非空时 `view.matchedTerms.includes(criteria.term)`
3. `range`：`'all'` 全通过；`'24h'/'7d'/'30d'` 时算 `nowMs - Date.parse(publishedAt) <= 对应毫秒`。**`Date.parse` 为 `NaN` 或不满足时一律排除**（与 Step 15 `isFresh` 的"NaN 放行"不同：那边是保守送审，这边是用户主动缩小范围，展示要精确——契约写死，别照搬 is-fresh）
4. `importance`：非空时 `view.importance === criteria.importance`；**`importance` 缺席的项在具体档位筛选下被排除**（不能因为没有字段就当 urgent）

**排序规则（全部返回**新数组**，`sort` 前先 `[...views]`，绝不改入参）**：
| sortKey | 规则 | 缺字段/并列兜底 |
| --- | --- | --- |
| `default` | 保持原顺序（也要返回新数组） | — |
| `publishedAt` | 降序（新的在前） | `Date.parse` 为 NaN 的排最后 |
| `score` | 降序（热度高在前） | 并列按 `publishedAt` 降序 |
| `importance` | `urgent(4) > high(3) > medium(2) > low(1) > 缺席(0)` 降序 | 并列按 `publishedAt` 降序 |
| `relevance` | 降序（相关度高在前） | 缺席排最后；并列按 `publishedAt` 降序 |

**URL 规则**：
- `parseCriteria(search)`：接受 `?source=stzb&term=率土之滨&range=7d&importance=high&sort=relevance`，用 `URLSearchParams` 解析（浏览器/Node 都有，零依赖）。**非法值兜底**：`range` 不在四值 → `'all'`；`importance` 不在四档 → `''`；`sort` 非法 → `'default'`；缺省也走默认值。
- `buildQuery(criteria, sortKey)`：**默认值不写进 URL**（`source=''`、`term=''`、`range='all'`、`importance=''`、`sort='default'` 都省略），返回 `''` 或 `'?a=b&c=d'`（带前导 `?`）。`parseCriteria` 与 `buildQuery` 必须**往返一致**（parse(build(x)) === x）。
- 中文词要正确编码（`URLSearchParams` 自动 encodeURIComponent，别手拼字符串）。

### 2.2 UI 层（改 `web/src/App.tsx` + `web/src/index.css`）

1. **工具栏常驻渲染**（放在 `sweep-panel` 之后、列表之前），即使 `beacons === null` 也渲染——这样 SSR 能锁到 className。钩子固定：
   - 容器 `.beacon-toolbar`
   - 排序标签组 `.beacon-toolbar__sorts` + 每个标签 `.beacon-toolbar__sort`，选中态加 `.beacon-toolbar__sort--active`
   - 四个下拉框都挂 `.beacon-toolbar__select`，容器分别 `.beacon-toolbar__filter--source` / `--term` / `--range` / `--importance`
   - 重置按钮 `.beacon-toolbar__reset`
2. **排序标签文案**：默认 / 最新发布 / 热度 / 重要程度 / 相关性。**筛选下拉文案**：全部（默认项）、来源按 `source` 动态去重、关键词按快照里实际出现的 `matchedTerms` 去重、时间 24 小时/7 天/30 天、重要性 紧急/高/中/低。
3. **状态来源**：`filter` 与 `sortKey` 用 `useState`，**初始化时从 `window.location.search` 读**：
   ```ts
   const initial = useState(() => parseCriteria(typeof window !== 'undefined' ? window.location.search : ''))
   ```
   ⚠️ **SSR 必须守卫 `typeof window !== 'undefined'`**，否则 `renderToString` 直接 ReferenceError，红因会变成运行时崩而不是断言红。
4. **变更时写回 URL**：用 `history.replaceState(null, '', path + buildQuery(...))`（**不要 pushState**，避免每次调筛选都堆历史）。写成 `useEffect` 监听 filter/sortKey 变化即可。
5. **渲染源**：`beacons` → `buildViews(snapshot)` → `filterViews` → `sortViews` → `map` 渲染。视图为空但原始有数据时，显示「当前筛选无匹配」，与「暂无快照」区分开（两个不同提示）。
6. **筛选排序不影响**：命中标记、AI 判定、SSE 急报区、关键词管理区。只改热点列表这一段。

## 3. 硬性约束（踩过的坑）

1. **零新增依赖**：不装任何 URL/状态库，`URLSearchParams` + `history` 原生够用。
2. **后端一行不改**：`api/` 不碰。数据已全量返回，前端本地算。
3. **不改快照结构**：`SweepSnapshot` 及 `/api/sweep/latest` 响应不变。
4. **纯函数不读全局时间**：`filterViews` 的 `nowMs` 由调用方注入，测试喂固定时间戳，不依赖真实时钟。
5. **绝不改入参数组**：`sort` 前必须 `[...views]`，测试会断言「调用后原数组顺序不变」。
6. **缺字段是合法的**：`importance` / `relevance` 缺席来自降级、模型漏输出、Step 16 之前的老快照——排序兜底、筛选排除，**不能崩、不能当 0 或当 urgent**。
7. **SSR 测试必须能跑**：`window` / `history` 访问要有守卫；`renderToString` 时无 `useEffect`，所以工具栏结构要在初始 render 就有。
8. **既有 11 条 web 测试全绿**：`app-render` / `style-contract` / `beacon-list` 等一条不改。
9. **红阶段要建 `beacon-filter.ts` 占位**（导出签名、返回中性值如原样返回 `views`），让测试 import 得到、红因是断言失败；**不要 `throw`、不要空文件**。App.tsx 的工具栏断言红是本步唯一「结构性红」，允许。
10. **不改 api 既有测试、不碰 `api/data/*.json`、不碰 `.env`**。
11. **真调不需要代理**：纯前端本地逻辑，`npm run dev` 起前端 + api 即可；截图验收必须做（这是本步主要交付物）。
12. **git add 只加 `web/src web/tests`**，不 add `specs/`、`api/`、`.env`、`data/`。只提交不推送，做完就停。

## 4. 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容 |
| --- | --- | --- | --- |
| `web/src/beacon-filter.ts` | 新增 | 红（占位）→绿 | `BeaconView` / `FilterCriteria` / `SortKey` 类型 + `buildViews` / `filterViews` / `sortViews` / `parseCriteria` / `buildQuery` 五个纯函数 |
| `web/src/App.tsx` | 修改 | 绿 | interface 补 `importance?` / `relevance?`；`filter` / `sortKey` state（URL 初始化）；`useEffect` 写回 URL；工具栏 JSX；渲染源改为 filter→sort 后的视图；空结果提示区分 |
| `web/src/index.css` | 修改 | 绿 | `.beacon-toolbar` 系列样式，用现有 CSS 变量，水墨风 |
| `web/tests/beacon-filter.test.ts` | 新增 | 红 | 四个筛选维度各测（含 `importance` 缺席被排除、时间 NaN 排除）、边界、AND 组合 |
| `web/tests/beacon-sort.test.ts` | 新增 | 红 | 五种排序、逐对断言相邻元素、`importance` 四档顺序、`relevance` 缺席排最后、并列按 publishedAt、不改原数组 |
| `web/tests/beacon-url.test.ts` | 新增 | 红 | `parseCriteria` 解析 + 非法值兜底；`buildQuery` 默认值省略 + 中文编码；parse/build 往返一致 |
| `web/tests/beacon-toolbar.test.tsx` | 新增 | 红 | SSR 锁工具栏容器/排序标签/四个下拉/重置按钮的 className 钩子存在 |

## 5. 验收四要素

| 命令 | 期望 | 正确值来源 | 失败长什么样 |
| --- | --- | --- | --- |
| `cd web && npm test` | 红阶段 pass 11 基线不动 / fail 12~20；绿阶段全绿 | 既有 11 条基线 | 既有 11 条红 = 误改了 App 既有结构；`ReferenceError: window` = SSR 守卫漏了 |
| `cd web && npm run build` | 退出 0 | `tsc -b && vite build` | 类型漏 `importance?` / 纯函数签名对不上 |
| `cd api && npm test` | 71/71 全绿（本步后端零改动，纯回归） | Step 16 基线 | 红了 = 误改后端 |
| 起 api 3001 + `cd web && npm run dev` 浏览器实测 | 工具栏出现；切换排序列表顺序变化；选来源/关键词/时间/重要性列表收窄；URL 随操作变化；刷新后筛选还原；清空筛选回全量 | 现场页面 | URL 不变化 = 没写 replaceState；刷新不回原状态 = 初始化没读 search |
| 截图 | 工具栏 + 筛选后的列表各一张，`specs/验收截图-Step17-1.jpg` / `-2.jpg`（**不要 add**） | 现场页面 | 水墨风格破（引了非变量色）或工具栏被遮挡 |

## 6. 红阶段（先做，贴输出等放行）

1. 建 `web/src/beacon-filter.ts` 占位：导出上述五个函数签名与类型，函数体返回中性值（`filterViews` 原样返回、`sortViews` 原样返回、`buildViews` 返回空数组、`parseCriteria` 返回全默认、`buildQuery` 返回 `''`），**不要 throw**。
2. 写 4 个新测试文件（§4 标「红」的），**不改既有 11 条**。
3. 跑 `cd web && npm test`，期望 pass 11 基线不动、fail 12~20 全是断言红。贴输出等方案 AI 放行。

⚠️ `beacon-toolbar.test.tsx` 会因为 App.tsx 还没加工具栏而红——这是合格的结构性红，允许。但如果**既有 11 条**里出现在 SSR 阶段崩（ReferenceError），那是占位或 App 改动引入的问题，修到只有断言红再贴。

## 7. 绿阶段（放行后做）

1. 按 §2 契约填实现：纯函数五个 → App.tsx 接线（URL 初始化 + replaceState + 工具栏 + 渲染源切换）→ CSS。
2. 复跑 `cd web && npm test`（11 + 新增全绿）、`cd web && npm run build` 退出 0、`cd api && npm test` 71/71。
3. 浏览器实测：起 api 3001 + `npm run dev`，按 §5 那行逐条点一遍（排序顺序变、筛选收窄、URL 变、刷新还原、清空回全量）。
4. 截图两张落 `specs/`（不要 add）。
5. `git add web/src web/tests` → 只提交不推送，做完就停。

## 8. 交付回报（六项）

1. 红阶段失败数 + pass 基线（必须是 11）
2. 绿阶段 web 全量测试数 + web/api 两个 build 退出码
3. 浏览器实测记录：排序切换、四个筛选、URL 变化、刷新还原、清空——逐条说明点到了什么、看到什么
4. 两张截图路径
5. `git status --short` + 提交 hash
6. 偏差清单（尤其：纯函数是否改了入参、SSR 是否守卫 window、importance/relevance 缺席是否兜底）

**本步做完就停**，不要开始别的扩展。等我验收后再定下一步。
