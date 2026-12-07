# 任务说明 Step 18：热点卡片"一眼值不值"展示优化（相对时间 + AI 维度 + 理由折叠）

> 来自教程第 6 节「优化热点信息展示」（`specs/学习笔记-第6节-优化热点信息展示.md`）
> 前序状态：Step 17 已验收（web 42/42、api 71/71，提交 `2ac33ec`）

## 0. 一句话目标

**不新增任何数据、不改后端，只把卡片上已有的信息换成"一眼值不值"的形态**：时间说相对（hover 给精确）、AI 的三个判定结果（真实/重要性/相关度）全部露出来并标清"这是 AI 判的"、长理由默认收起可一键全展开、没有热度的源别再显示"热度 0"。

## 1. 为什么这样定（方案 AI 已核对现有代码）

对照教程第 6 节的五维决策表，我们项目 **5 个维度里 3.5 个已有数据，缺的全是展示形态**：

| 维度 | 现有数据 | 现在卡片上的样子 | 本步要做 |
|---|---|---|---|
| 时效性 | `publishedAt`（必有）、快照 `sweptAt` | `2026/12/7 11:31:52`，满屏绝对时间，没法比较新旧 | 相对时间 + `title` 精确值；抓取时间在巡检条显示 |
| 热度 | `score`（HN 有值，stzb 硬编码 `0`） | 无条件渲染"热度 0" | `score > 0` 才渲染 |
| 可信度 | `audit.isReal` / `degraded` | 只有"真实/存疑/未判定"三个字 | 加"AI 判定："前缀，说清不是人工核的 |
| 相关性 | `importance`、`relevance`、`reason` | **前两个字段 Step 16 加了、Step 17 只用于筛选排序，卡片上一个字都没显示**；`reason` 全文常显 | 补徽章；理由默认折叠前 40 字 + 一键全展开 |
| 原文链接 | `url`（标题即链接） | 已有 | 不动 |

关键判断：**不动 api、不动 `beacon-filter.ts`、不改 `Beacon.score` 的类型**。教程那句"没有互动数据的源字段留空"在数据层意味着 `score?: number`，但那会牵动 `Beacon` 类型、两个抓取源、`sortViews` 的 score 分支和 71 条 api 测试。本步走二八法则（原文第 ⑩ 条），用展示层判断 `score > 0` 达到同样效果，把风险压在前端一个文件里。

## 2. 核心契约（最重要，别自作主张改语义）

### 2.1 纯函数层 A：`web/src/relative-time.ts`（新文件）

```ts
export function relativeTime(iso: string, nowMs: number): string
export function formatAbsolute(iso: string): string
```

**`relativeTime` 规则表**（`d = nowMs - Date.parse(iso)`，按毫秒）：

| 条件 | 返回 |
|---|---|
| `Date.parse` 为 `NaN` | `'时间未知'` |
| `d < 0`（未来，容忍时钟偏差） | `'刚刚'` |
| `0 <= d < 60_000` | `'刚刚'` |
| `60_000 <= d < 3_600_000` | `` `${Math.floor(d/60000)} 分钟前` `` |
| `3_600_000 <= d < 86_400_000` | `` `${Math.floor(d/3600000)} 小时前` `` |
| `86_400_000 <= d < 30*86_400_000` | `` `${Math.floor(d/86400000)} 天前` `` |
| `d >= 30*86_400_000` | `` `${Math.floor(d/(30*86400000))} 个月前` `` |

**硬要求：`nowMs` 必须是参数，函数体内不许出现 `Date.now()`**。这是可测的前提——测试传固定时间戳，函数返回值才确定。

`formatAbsolute`：返回 `new Date(iso).toLocaleString('zh-CN')`；非法日期返回 `'-'`。只用于 `title` 属性。

### 2.2 纯函数层 B：`web/src/beacon-expand.ts`（新文件）

```ts
export function toggleExpand(prev: Set<string>, id: string): Set<string>
export function nextExpandAll(visibleIds: string[], expanded: Set<string>): Set<string>
```

- `toggleExpand`：**永远返回新 `Set`，绝不修改 `prev`**（React 状态不可变，直接 `prev.add()` 不触发重渲染）。有则删、无则加。
- `nextExpandAll`：切换语义——
  - `visibleIds` 为空 → 返回 `new Set()`；
  - `visibleIds` **全部**已在 `expanded` 中 → 返回 `new Set()`（= 折叠全部）；
  - 否则 → 返回 `new Set(visibleIds)`（= 展开全部）。
- 只操作当前**可见**（筛选排序后）的 id，不碰被筛掉的。

### 2.3 组件层：`web/src/BeaconCard.tsx`（新文件，从 `App.tsx` 抽出来）

之所以抽组件：卡片是数据驱动的，`App` 的 SSR 测试渲不出数据行（`useEffect` 不执行），抽成 props 驱动的纯展示组件后，卡片逻辑才可单测。

```ts
interface BeaconCardProps {
  view: BeaconView                                  // 从 './beacon-filter' 导入
  audit?: { isReal: boolean; reason: string; degraded: boolean }
  auditModel: string
  expanded: boolean
  onToggle: (id: string) => void
  nowMs: number
}
```

渲染结构（className 必须一字不差，测试按它断言）：

```jsx
<article className="beacon-card" data-beacon-id={view.id}>
  <a className="beacon-card__title" href={view.url} target="_blank" rel="noreferrer">{view.title}</a>

  {/* 徽章行：三者皆无则整行不渲染 */}
  <p className="beacon-card__badges">
    {audit && (
      <span className={`beacon-card__verdict${audit.degraded ? ' beacon-card__verdict--degraded' : audit.isReal ? '' : ' beacon-card__verdict--warn'}`}>
        AI 判定：{audit.degraded ? '未判定' : audit.isReal ? '真实' : '存疑'}
      </span>
    )}
    {view.importance && (
      <span className={`beacon-badge beacon-badge--${view.importance}`}>重要：{IMPORTANCE_LABEL[view.importance]}</span>
    )}
    {typeof view.relevance === 'number' && (
      <span className="beacon-badge beacon-badge--relevance">相关度：{view.relevance}</span>
    )}
  </p>

  {view.matchedTerms.length > 0 && (
    <p className="beacon-card__tags"><span className="beacon-match-tag">命中：{view.matchedTerms.join('、')}</span></p>
  )}

  {audit && (
    <div className="beacon-card__audit">
      <p className="beacon-card__reason">{shownReason}</p>
      {audit.reason.length > REASON_PREVIEW_LEN && (
        <button type="button" className="beacon-card__toggle" aria-expanded={expanded} onClick={() => onToggle(view.id)}>
          {expanded ? '收起' : '展开'}
        </button>
      )}
      <span className="beacon-audit__model">本次模型：{auditModel}</span>
    </div>
  )}

  <p className="beacon-card__meta">
    <span className="beacon-card__source">{view.source}</span>
    {view.score > 0 && <span className="beacon-card__score">热度 {view.score}</span>}
    <time className="beacon-card__time" dateTime={view.publishedAt} title={formatAbsolute(view.publishedAt)}>
      {relativeTime(view.publishedAt, nowMs)}
    </time>
  </p>
</article>
```

配套常量（同文件导出）：

```ts
export const REASON_PREVIEW_LEN = 40
export const IMPORTANCE_LABEL = { urgent: '紧急', high: '高', medium: '中', low: '低' } as const
```

折叠文案规则：
- `expanded === false` 且 `reason.length > 40` → `reason.slice(0, 40) + '…'`
- `expanded === true` 或 `reason.length <= 40` → 原始 `reason`
- `reason` 为空字符串 → 整个 `.beacon-card__audit` 仍渲染（保留模型标记），理由段落不渲染空 `<p>`（可省略）

### 2.4 App 接线（改 `web/src/App.tsx`）

1. **`nowMs` 单一来源**：
   ```ts
   const [nowMs] = useState(() => Date.now())
   ```
   用它替掉现有的两处 `Date.now()`：`filterViews(all, filter, Date.now())` → `filterViews(all, filter, nowMs)`。不要在渲染里反复调 `Date.now()`。
2. **展开状态**：
   ```ts
   const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())
   ```
   严格按 `toggleExpand` / `nextExpandAll` 走，不许自己 `setExpandedIds(prev => prev.add(id))`。
3. **一键按钮**放在 `.beacon-toolbar` 之后、`.audit-panel` 之前，包一层 `<div className="beacon-board__actions">`：
   ```jsx
   <div className="beacon-board__actions">
     <button type="button" className="beacon-board__expand-all" disabled={!hasReason} onClick={handleExpandAll}>
       {allExpanded ? '折叠全部理由' : '展开全部理由'}
     </button>
   </div>
   ```
   - `hasReason`：`sortedViews` 里存在 `audits[v.id]?.reason` 非空的项；
   - `visibleIdsWithReason`：这些项的 `id` 列表；
   - `allExpanded`：`visibleIdsWithReason.length > 0 && visibleIdsWithReason.every(id => expandedIds.has(id))`；
   - `handleExpandAll`：`setExpandedIds(prev => nextExpandAll(visibleIdsWithReason, prev))`。
4. **列表改为渲染 BeaconCard**：
   ```jsx
   {sortedViews?.map((view) => (
     <BeaconCard
       key={view.id}
       view={view}
       audit={audits[view.id]}
       auditModel={auditModel}
       expanded={expandedIds.has(view.id)}
       onToggle={(id) => setExpandedIds((prev) => toggleExpand(prev, id))}
       nowMs={nowMs}
     />
   ))}
   ```
   `audits[view.id]` 的类型比 Props 要求的宽（多了 `beaconId/matchedTerms/importance/relevance`），结构兼容，直接传即可；如果 `tsc` 报错，用显式字段构造，不要 `as any`。
5. **巡检条时间相对化**：现有 `<span className="sweep-panel__time">上次巡检：{绝对时间}</span>` 改成
   ```jsx
   <span className="sweep-panel__time">
     上次巡检：<time dateTime={lastSweptAt} title={formatAbsolute(lastSweptAt)}>{relativeTime(lastSweptAt, nowMs)}</time>
   </span>
   ```
   教程要求"帖子发布时间 + 抓取时间"两维都在，但整批抓取时刻相同，逐张卡重复 20 遍是噪音——放在巡检条一处即可，这个取舍已由方案 AI 拍板，不要改成每张卡都写。

### 2.5 样式（改 `web/src/index.css`）

新增，**只用文件里已有的 CSS 变量**（`--gold` `--ink-surface` `--ink-line` `--paper-dim` `--paper` `--ink-bg` `--cinnabar` `--space-1..4` `--radius-sm` `--fs-caption` `--fw-bold`，用之前先 grep 确认存在）：

- `.beacon-card__badges`：flex + `flex-wrap` + `gap` + caption 字号
- `.beacon-card__verdict` / `--warn`（存疑用 `--cinnabar` 一类警示）/ `--degraded`（灰）
- `.beacon-badge` 及修饰 `--urgent` `--high` `--medium` `--low` `--relevance`
- `.beacon-card__audit`、`.beacon-card__reason`、`.beacon-card__toggle`（小号文字按钮，hover 有反馈）
- `.beacon-board__actions`、`.beacon-board__expand-all`（含 `:disabled` 态）

旧的 `.beacon-audit` / `.beacon-audit--degraded` 系列**保留不动**（`beacon-audit__model` 还在用），别顺手删。

## 3. 硬性约束（踩过的坑）

1. **`relativeTime` 不许内部读 `Date.now()`**，`nowMs` 一律走参数。理由：测不了。
2. **`toggleExpand` / `nextExpandAll` 不许改入参**，一律 `new Set(...)`。理由：React 不可变 + 测试会断言入参未变。
3. **展开状态用 `beaconId` 做 key，不用数组索引**。理由：筛选排序后索引会变，id 不会（与 Step 17 同一条教训）。
4. **缺 `importance` / `relevance` 就不渲染徽章**，不许显示"重要：—"或当 0；`score === 0` 不渲染热度。这和 Step 17「缺席不加键」是同一口径。
5. **"AI 判定"前缀不能省**。教程第 ④ 条的教训：用户会把 AI 判定误当人工核实，这是数据诚实性问题。
6. **不改 `api/`、不改 `beacon-filter.ts`、不改 `Beacon.score` 类型、不改既有 42 条 web 测试**。本步纯前端。
7. **`BeaconCard` 内部不许调 `Date.now()`**，`nowMs` 从 props 进。理由同上。
8. 文案里的数字与单位之间**保留空格**（`3 小时前`、`重要：紧急`），测试按这个断言。

## 4. 要改 / 新增的文件

| 文件 | 动作 | 红阶段 |
|---|---|---|
| `web/src/relative-time.ts` | 新增 | 先建占位（返回 `''`），导出两个函数签名 |
| `web/src/beacon-expand.ts` | 新增 | 先建占位（`toggleExpand` 返回 `prev`、`nextExpandAll` 返回 `expanded`） |
| `web/src/BeaconCard.tsx` | 新增 | 先建占位（只返回 `<article className="beacon-card" />`，同时导出 `REASON_PREVIEW_LEN` / `IMPORTANCE_LABEL` 和中性的 Props 类型） |
| `web/src/App.tsx` | 改 | 红阶段**不动** |
| `web/src/index.css` | 改 | 红阶段**不动** |
| `web/tests/relative-time.test.ts` | 新增 | 红 |
| `web/tests/beacon-expand.test.ts` | 新增 | 红 |
| `web/tests/beacon-card.test.tsx` | 新增 | 红 |

## 5. 验收四要素

1. **测试**：`cd web && npm test` → **65/65 全绿**（42 基线 + 23 新增）；`cd api && npm test` → 71/71（后端零改动纯回归）。
2. **构建**：`cd web && npm run build` 退出 0；`cd api && npm run build` 退出 0。
3. **浏览器实测**（起 api 3001 + `cd web && npm run dev`），逐条记录：
   - 卡片时间显示"X 小时前/X 天前"，hover 出精确时间；
   - HN 卡片有"热度 N"，stzb 卡片**没有**热度字样；
   - 有审核结果的卡片显示"AI 判定：…"，长理由默认截断在 40 字 + "展开"；
   - 点"展开"变全文、按钮变"收起"，再点回截断；
   - "展开全部理由"一键全开、文案变"折叠全部理由"，再点全收；
   - 巡检条"上次巡检"显示相对时间。
   - **截图两张**落 `specs/`：`step18-card-default.png`（折叠态）、`step18-card-expanded.png`（全展开态）。截图不入库（`.gitignore` 已有 `specs/*.png`）。
4. **偏差清单**：任何与本说明不一致处，逐条列出并说明原因。

> 说明：当前代理不通，`audits` 可能为空（快照 20 条无审核）。此时"AI 判定"徽章、理由折叠、一键展开都看不到实体效果——这是环境限制不是代码问题，用 23 条离线测试覆盖为主证据，浏览器实测照做能验多少验多少，在偏差清单里如实写明。

## 6. 红阶段（先做，贴输出等放行）

1. 按 §4 建 3 个占位文件（签名齐、导出齐、函数体返回中性值、组件返回空壳 `article`）。**不要 throw、不要留空文件**，否则测试红因会变成 `MODULE_NOT_FOUND` / 运行时异常而不是断言失败。
2. 只新增 §4 标「红」的 3 个测试文件。**不改既有 42 条，不动 `App.tsx` 和 `index.css`**。
3. 测试覆盖，至少这些（每条一个独立规则，别合并）：

   **`relative-time.test.ts`（约 13 条）**——固定 `nowMs = Date.parse('2026-12-07T12:00:00Z')`：
   - 30 秒前 / 59 秒前 → `刚刚`；60 秒前 → `1 分钟前`；59 分钟前 → `59 分钟前`
   - 60 分钟前 → `1 小时前`；23 小时前 → `23 小时前`
   - 25 小时前 → `1 天前`；3 天前 → `3 天前`；27 天前 → `27 天前`
   - 45 天前 → `1 个月前`
   - 未来 5 分钟 → `刚刚`
   - 非法字符串（如 `'not-a-date'`）→ `时间未知`
   - `formatAbsolute('2026-12-07T04:00:00.000Z')` 含 `2026` 且非空；`formatAbsolute('bad')` → `'-'`

   **`beacon-expand.test.ts`（约 5 条）**：
   - `toggleExpand` 未展开 → 加入；已展开 → 移除
   - `toggleExpand` 返回新 Set 且**入参 `prev` 不变**（用 `assert.notEqual(next, prev)` + `assert.equal(prev.size, 原值)`）
   - `nextExpandAll([a,b], new Set())` → `{a,b}`；`nextExpandAll([a,b], new Set(['a']))` → `{a,b}`
   - `nextExpandAll([a,b], new Set(['a','b']))` → 空集；`nextExpandAll([], x)` → 空集
   - 两次 `toggleExpand` 回到原状

   **`beacon-card.test.tsx`（约 11 条，用 `renderToString` 直接渲染 `BeaconCard` 传 props）**：
   - 构造两个 view：`urgent + relevance 85 + score 12` 的 HN 项、`无 importance/relevance + score 0` 的 stzb 项
   - 有 audit 且 `reason` 长 60 字 → 折叠态渲染前 40 字 + `…`，**不**渲染后半段；出现"展开"按钮
   - `expanded=true` → 渲染完整 60 字，出现"收起"
   - `reason` 长 20 字 → **不**出现 `.beacon-card__toggle`
   - `score=12` → 出现"热度 12"；`score=0` → **不**出现"热度"
   - `importance='urgent'` → 出现"重要：紧急"；无 importance 的项 → **不**出现"重要："
   - `relevance=85` → 出现"相关度：85"
   - `degraded=true` → 出现"AI 判定：未判定"；`isReal=true, degraded=false` → "AI 判定：真实"
   - 时间：出现相对时间文案（如"2 小时前"），且 `title` 属性含 `2026`

4. 跑 `cd web && npm test`，期望：**pass 42 基线一条不动**，**fail 约 23 条（允许 18~30）全是 `ERR_ASSERTION`**。若既有 42 条里出现 `ReferenceError`，是占位写错了，修到只剩断言红。
5. 做完就停：不进绿阶段、不改 `App.tsx` / `index.css` / 后端、不提交。

贴回 `npm test` 完整输出（pass/fail 数量 + 每条失败断言的具体信息）。

## 7. 绿阶段（放行后做）

按 §2 实现三个文件 → 按 §2.4 接线 `App.tsx` → 按 §2.5 加样式 → 跑 §5 全部验收 → 浏览器实测并截两张图。

最后：`git add web/src web/tests`（**不 add** `specs/`、`api/`、`.env`、`data/`、`*.png`），只提交不推送，做完就停。

## 8. 交付回报（六项）

1. `npm test` 两端的 pass/fail 数字；
2. 两个 `npm run build` 的退出码；
3. 浏览器实测六条逐条结果（含"代理不通导致 audits 为空"的实际影响）；
4. 两张截图路径 + 各自看到什么；
5. `git status` + 提交 hash + 提交文件数；
6. 偏差清单。
