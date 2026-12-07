# 任务说明 Step 21：relevance 阈值过滤（从 matches 剔除）

> 前置：Step 19（QE 提召回）、Step 20（别名更新）已验收推送（`b6a4eb3`）。
> 用户已拍板：**方案 1 —— 从 matches 剔除**，不做「整条消失」，不做「前端开关」。
> 来源：`specs/学习笔记-第7节-优化AI分析准确度.md` 的四层根因 → 四对策里的「阈值」那一层。

## 0. 一句话目标

巡检时，**AI 判定相关度低于阈值的那条命中，不再进快照的 `matches`/`audits`**——列表里那条卡片不再声称"命中你的关键词"，急报也不再推它。

## 1. 为什么做这步，以及一个必须先讲清的事实

Step 19 让召回变宽了（变体都进 aliases），但没有闸门：一条只沾边的公告也会被标成「命中：率土之滨」并进急报。**召回和阈值必须成对**，否则一个是"漏"，一个是"吵"。

**必须先讲清的事实（我核过代码，会影响你判断实现效果）**：

```
web/src/beacon-filter.ts  buildViews() 遍历的是 snapshot.beacons（全量）
                          matches 只是按 beaconId 叠加上去的「命中标签」
web/src/App.tsx           sortedViews.map 渲染全部视图
```

也就是说 **`beacons` 才是"卡片在不在"的唯一依据**。所以本步「从 matches 剔除」的**可见效果**是：

| 会变 | 不会变 |
|---|---|
| 卡片的「命中：xxx」标签消失 | 卡片本身**仍在列表里**（它是一条官方公告/新闻，采集事实不变） |
| AI 徽章（判定/重要性/相关度）+ 理由消失 | `snapshot.beacons` 一个不少 |
| 急报（flare）不再推这条 | 历史快照里已存的旧数据不动 |

**这是用户要的语义**：不删采集事实，只收回"它跟你有关"的声称。实现时**不要自作主张去删 `beacons`**（那是方案 2，用户没选）。

## 2. 核心契约（别自作主张改语义）

### 2.1 新增纯函数：阈值解析（新增 `api/src/modules/sweep/relevance.ts`）

```ts
export const DEFAULT_MIN_RELEVANCE = 50

// 默认参数取 env，写法与 resolveSweepIntervalMs / resolveFreshWindowMs 一致
// （默认值在调用时求值，避开 dotenv 时序坑）
export function resolveMinRelevance(
  raw: string | undefined = process.env.SWEEP_MIN_RELEVANCE
): number
```

规则（与 `resolveSweepIntervalMs` 同款"坏值回默认"，别另造风格）：

| 输入 | 返回 | 说明 |
|---|---|---|
| `undefined` / `''` / `'abc'` | `50` | 未配置或非数字 → 默认 |
| `'30'` | `30` | 正常 |
| `'0'` | `0` | **0 = 关闭过滤**（任何合法 relevance 都 ≥ 0），不要另造 `SWEEP_MIN_RELEVANCE_OFF` |
| `'-1'` / `'101'` | `50` | 越界 → 默认 |
| `'50.5'` | `50` | 非整数 → 默认（relevance 是 0–100 整数，阈值也整数） |

### 2.2 新增纯函数：该不该留下（同文件）

```ts
export function shouldKeepMatch(audit: BeaconAudit | undefined, minRelevance: number): boolean
```

| 情况 | 返回 | 理由 |
|---|---|---|
| `audit === undefined`（这条没被审过） | `true` | 未命中项本来就没有 audit；删了会破坏 `matchBeacons` 的"未命中保留空数组"契约 |
| `audit.relevance === undefined` | `true` | **degraded / 模型漏字段时必须放行**，同 Step 15「NaN 放行」原则：一次模型抽风不能把整批清空 |
| `relevance >= minRelevance` | `true` | **含等于**（50 分阈值下 50 分要留） |
| `relevance < minRelevance` | `false` | 剔除 |
| relevance 非整数 / 越界（不该出现） | `true` | 防御性放行，别让脏数据变成"删光" |

> 一句话记忆：**只删"AI 明确说了不相关"的，绝不删"AI 没说"的。**

### 2.3 runner 接线（改 `api/src/modules/sweep/runner.ts`）

`createSweepRunner` 的 options 增加一个**可选**参数（与 `isFresh` 同款可选钩子）：

```ts
minRelevance?: number   // 不传 = 不过滤（Step 10 / 15 既有测试一行都不许改）
```

在 **audit 循环结束之后、构建 snapshot 之前**插入：

```ts
// Step 21: 相关度阈值 —— 只裁 matches/audits，beacons 一个不动
const auditByBeacon = new Map(audits.map((a) => [a.beaconId, a]))
const keptMatches = options.minRelevance === undefined
  ? matches
  : matches.filter((m) => shouldKeepMatch(auditByBeacon.get(m.beaconId), options.minRelevance!))
const keptIds = new Set(keptMatches.map((m) => m.beaconId))
const keptAudits = options.minRelevance === undefined
  ? audits
  : audits.filter((a) => keptIds.has(a.beaconId))
const filtered = audits.length - keptAudits.length
```

然后 snapshot 用 `matches: keptMatches, audits: keptAudits`。

三条硬要求：

1. **`audits` 必须跟着 `matches` 一起裁**，保持 `audits` 的 beaconId 一定在 `matches` 里（否则前端 `buildViews` 会给一张没有命中标签的卡片叠上 AI 徽章，自相矛盾）；
2. **`beacons` 一行不改**；
3. **过滤在 audit 之后**——relevance 只有审完才知道，别试图挪到 `slice(0, MAX_AUDITS)` 之前。

### 2.4 计数：`filtered`（避免"全被滤掉"看起来像"没命中"）

`api/src/modules/sweep/types.ts` 的 `SweepSnapshot` 加**可选**字段：

```ts
filtered?: number   // 本批被相关度阈值剔除的条数；老快照没有这个键
```

- runner **总是写**这个数字（`0` 也写，`0` 是有意义的值，不是"缺数据"）；
- 前端 `web/src/App.tsx` 的 `SweepSnapshot` 本地类型同步加 `filtered?: number`；
- 巡检条（`sweep-panel__history` 那一段旁边）在 `filtered > 0` 时显示一行：`已按相关度滤除 3 条`，为 `0` 或老快照无字段时**不渲染**（`?? 0`）。

> 为什么加这个：不然"抓了 10 条、命中 0 条"和"命中 5 条全被滤掉"在界面上长得一模一样，下次一定有人怀疑抓取挂了。这是诊断信息，不是新功能。

### 2.5 一条会"自动变好"的事（不用你改）

`api/src/modules/flare/hub.ts` 的 `publish()` 是从 `snapshot.matches` 推急报的。matches 被裁掉后，**低相关的命中自然不再推急报**，flare 一行不用改。请在回报里确认这一点你做的是"顺带成立"，而不是"改了什么"。

## 3. 硬性约束（踩过的坑，逐条对照）

| # | 约束 | 违反后果 |
|---|---|---|
| 1 | 不传 `minRelevance` 时行为**与 Step 20 完全一致** | 打爆 111 条 api 测试里的老用例 |
| 2 | 缺 `relevance` **一律放行**（含 degraded） | 模型抽风一次 = 整批热点消失 |
| 3 | `>=` 不是 `>` | 阈值 50 时 50 分的被误杀，且测试要能抓到 |
| 4 | **不许删 `beacons`**、不许改 `matchBeacons` 的"未命中保留空数组" | 违反用户拍板的方案 1，且破坏 Step 4/6 契约 |
| 5 | 不许改 `parseAuditResponse`（解析器保持"缺字段不加键"） | Step 16 的三重守卫白做 |
| 6 | 不许把过滤放前端 | flare/SSE/历史快照三处口径分裂 |
| 7 | 不许改 `status` 语义（被滤掉不算 degraded） | 巡检条会莫名报"降级" |
| 8 | 不许动 `MAX_AUDITS = 5` | 超出本步范围 |
| 9 | env 不许在模块顶层读，用默认参数（调用时求值） | dotenv 时序坑（Step 9 踩过）：`import` 先于 `dotenv.config()` 会让阈值永远读到 undefined |

## 4. 要改 / 新增的文件

### 新增（代码）

| 文件 | 内容 |
|---|---|
| `api/src/modules/sweep/relevance.ts` | `DEFAULT_MIN_RELEVANCE` / `resolveMinRelevance` / `shouldKeepMatch` |

### 修改（代码）

| 文件 | 改什么 |
|---|---|
| `api/src/modules/sweep/types.ts` | `SweepSnapshot` 加 `filtered?: number` |
| `api/src/modules/sweep/runner.ts` | options 加 `minRelevance?`；audit 后裁 matches/audits；snapshot 写 `filtered` |
| `api/src/main.ts` | 装配处加 `minRelevance: resolveMinRelevance(process.env.SWEEP_MIN_RELEVANCE)` |
| `web/src/App.tsx` | 本地 `SweepSnapshot` 类型加 `filtered?`；state + 巡检条 span |
| `web/src/index.css` | `.sweep-panel__filtered`（一行，复用既有变量与字号） |

### 新增（测试）

| 文件 | 至少覆盖 |
|---|---|
| `api/tests/sweep-relevance.test.ts` | `resolveMinRelevance` 6 条（undefined / '30' / '0' / 'abc' / '-1' / '50.5'）+ `shouldKeepMatch` 6 条（无 audit / 无 relevance / 49 / 50 / 51 / degraded 无 relevance） |
| `api/tests/sweep-relevance-contract.test.ts` | runner 集成 5 条：① 阈值 50、5 条候选（相关度 90/60/50/20/无）→ matches 只少那 1 条 20 分、audits 同步少 1 条、**beacons 仍是 5 条**；② `filtered` = 1；③ 全低相关 → matches 回到"只剩未命中空项"、beacons 不变；④ 不传 `minRelevance` → 与旧行为逐字段一致；⑤ `relevance` 缺席（degraded）→ 保留 |
| `web/tests/sweep-filtered-ui.test.tsx` | SSR 3 条：`filtered=3` 时出现「已按相关度滤除 3 条」；`filtered=0` 时**不出现**；老快照（无该字段）不出现 |

## 5. 验收四要素（我复核时会亲手做）

1. **测试**：api 111 + 17 ≈ 128、web 106 + 3 ≈ 109（数字只作预估，以实际为准）；两端 `npm run build` 退出 0。
2. **逐段读 diff**：`relevance.ts` 的放行分支、runner 的插入位置与裁 audits、`filtered` 写入、main.ts 的注入、前端 span 的 `> 0` 判断。
3. **真调**：用注入的假 audit 跑一次 runner（不进 AI），核对快照四字段；再起 3001 + 起前端，看巡检条那行字（**默认就是 `memory` 模式，不落盘**；模式切换走 `POST /api/sweep/settings`，没有 `SWEEP_MODE` 这个环境变量，别自己造）。
4. **截图**：一张带「已按相关度滤除 N 条」的巡检条，**必须是干净截图**（不含 `#NN Scroll "into view"` 之类工具标注，不许带鼠标悬停浮层）。

## 6. 红阶段（先做，贴输出等放行）

按既定流程：

1. 只加 **`relevance.ts` 的空实现 + 测试**，不改 `runner.ts` / `main.ts` / `App.tsx` / `types.ts`：

```ts
export const DEFAULT_MIN_RELEVANCE: number = 0          // 占位
export function resolveMinRelevance(_raw?: string): number { return 0 }
export function shouldKeepMatch(_audit: unknown, _min: number): boolean { return true }
```

2. 跑两端测试，**红因必须是 `ERR_ASSERTION`**（不是 TypeError、不是 import 失败）。
3. 回报要贴：两端 `pass / fail` 数字、**红因原文**、每条新增测试的断言源码（我上一轮点过名：只报数字不贴断言，等于没给证据）。
4. 占位恰好满足的负向用例（比如 `shouldKeepMatch` 恒 true 会让"保留"那几条绿）允许存在，但**必须在回报里逐条点名是哪些**。

## 7. 绿阶段（放行后做）

1. 实现 `relevance.ts` → 改 `types.ts` / `runner.ts` / `main.ts` → 改 `App.tsx` / `index.css`；
2. 老测试一条不许改（除了新增的 `filtered` 字段导致的**深比较**必要调整——如果有，必须在回报里单独列出改了哪条、为什么）；
3. 两端全绿 + build 退出 0；
4. 截图 1 张（干净）。

## 8. 交付回报（六项，缺一项视为未交付）

1. commit hash + 文件数 / 增删行数；
2. 两端测试最终数字 + 新增测试条数拆分；
3. **断言源码**（至少：`resolveMinRelevance('0')`、`shouldKeepMatch(undefined, 50)`、runner 里"beacons 不变、matches 少一条"那三条）；
4. 截图落盘路径（说出是哪个元素、用什么方式截的）；
5. 偏差清单：**如实写**（没做就说没做，别写"无"——上一轮就是写"无"但截图带工具标注）；
6. flare 是否顺带生效的确认（§2.5），一句话。

## 附：本步 **不** 做的事

| 不做 | 为什么 |
|---|---|
| 删 `beacons`（方案 2） | 用户没选；采集事实要保留，只收回"命中"声称 |
| 前端阈值开关（方案 3） | 快照层是单一数据源，前端开关会和 flare/历史口径分裂 |
| 阈值自动校准 / Precision 评估 | 需要人工标注 ground truth，无数据 |
| `keywordMentioned` 字段 | 第 7 节笔记里属 QE 配套的下一步，不在本步 |
| 改 `MAX_AUDITS`、改审核 prompt | 与本步无关，动了两头都得重验 |
| 给 `filtered` 做筛选/排序 | 它是诊断计数，不是列表维度 |
