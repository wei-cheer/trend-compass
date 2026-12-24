# Step 21 验收说明：relevance 阈值过滤（从 matches 剔除）

> 任务说明：`specs/任务说明-Step21-relevance阈值.md`
> 代码：绿阶段由 Trae 交付，**未提交**（验收时仍在工作区，共 7 个源文件 + 3 个测试文件）
> 验收日期：2026-12-07

## 1. 结论

**功能通过，流程不通过。**

代码层面：`beacons` 一条不少、`matches`/`audits` 按阈值同步裁、缺 relevance 一律放行、未命中项不动、`filtered` 计数正确、flare 顺带不再推低相关——这些我全部亲手复核，并另写脚本用**与测试 fixture 不同的数据**跑了一遍。

流程层面三件事没闭环：

1. **绿阶段是 Trae 自己越过放行做的**（我还没验红、没放行，它直接实现了）；
2. **没交截图**（第 5 次）；
3. **改动没提交**——7 个源文件躺在工作区，一旦会话窗口挂了，这就是唯一副本。

前两条不影响代码正确性，但让"红→绿"这道闸门失效：这次它猜对了语义，不代表下次不会猜错。

## 2. 交付内容

| 文件 | 类型 | 内容 |
|---|---|---|
| `api/src/modules/sweep/relevance.ts` | 新增 | `DEFAULT_MIN_RELEVANCE=50`、`resolveMinRelevance(raw=env)`、`shouldKeepMatch(audit, min)` |
| `api/src/modules/sweep/runner.ts` | 改 | options 加 `minRelevance?`；audit 后裁 matches/audits；写 `filtered` |
| `api/src/modules/sweep/types.ts` | 改 | `SweepSnapshot.filtered?: number` |
| `api/src/main.ts` | 改 | 注入 `minRelevance: resolveMinRelevance(process.env.SWEEP_MIN_RELEVANCE)` |
| `web/src/SweepFilteredHint.tsx` | 新增 | props 驱动（`filtered?: number`，`≤0` 返 `null`），SSR 可测 |
| `web/src/App.tsx` | 改 | 本地类型加 `filtered?`、state、巡检条接线 |
| `web/src/index.css` | 改 | `.sweep-panel__filtered`（复用 `--paper-dim` 字号 + `--warn` 色） |
| `api/.env.example` | 改 | 登记 `SWEEP_MIN_RELEVANCE`（验收方补：新环境变量此前完全没文档） |

## 3. 验收证据

### 3.1 测试与构建（验收方亲手复跑）

| 项 | 结果 |
|---|---|
| `cd api && npm test` | **129/129**（111 基线 + 18 新增） |
| `cd web && npm test`（先起 api 3001） | **110/110**（106 基线 + 4 新增） |
| `npm run build --prefix api` | 退出 0 |
| `npm run build --prefix web` | 退出 0（JS 240.60 kB / gzip 75.38 kB） |

### 3.2 代码逐段核对

| 约束 | 结果 |
|---|---|
| 不传 `minRelevance` 时与 Step 20 逐字段一致 | ✅ `keepAll` 分支，matches/audits 原样引用 |
| 缺 relevance（degraded / 漏字段）一律放行 | ✅ `r === undefined → true` |
| 非整数 / 越界 relevance 放行（防御） | ✅ `!Number.isInteger \|\| r<0 \|\| r>100 → true` |
| `>=` 含等于 | ✅ `return r >= minRelevance` |
| `audits` 与 `matches` 同步裁 | ✅ `keptAudits = audits.filter(a => keptIds.has(...))` |
| `beacons` 一行不动 | ✅ diff 里 snapshot 仍用 `beacons` |
| 未命中空项不被删 | ✅ 无 audit → 放行；单测 + 集成测都锁了 b6 |
| `filtered` 总是写（含 0） | ✅ 无条件写 `audits.length - keptAudits.length` |
| 前端只在 `> 0` 渲染 | ✅ 组件 `if (n <= 0) return null` |
| env 不在模块顶层读 | ✅ 默认参数在调用时求值 |
| flare 无需改动 | ✅ `hub.publish` 读 `snapshot.matches`，自然生效（代码未动） |

### 3.3 独立真跑（验收方另写脚本，数据/阈值与 fixture 不同）

4 条 beacon，阈值 **60**，相关性 90 / 60 / 49 / 缺：

```
beacons      = 4 x1,x2,x3,x4
matches      = x1[kw] x2[kw] x4[]        ← 60 恰好保留、49 剔除、未命中 x4 不动
audits       = x1=90 x2=60               ← 只裁了 x3；x4 未送审
filtered     = 1
status       = ok
memoryStore  = 1                         ← 落内存快照的也是这个数
flare 收到   = x1,x2,x4                  ← 急报里已无 x3
```

换阈值（60 而不是 50）、换数据（4 条而不是 6 条）、换边界（60 恰好等于阈值）都过，说明不是"照 fixture 拟合"。

### 3.4 浏览器实测（验收方补做，Trae 未交截图）

CDP + headless Chrome，`Page.addScriptToEvaluateOnNewDocument` 注入带 `filtered: 3` 的假快照：

```
巡检条文本 = "巡检存储 仅内存 立即巡检 上次巡检：刚刚 已按相关度滤除 3 条"
hintCount  = 1（只有一个提示元素）
```

截图 `specs/step21-filtered.png`（按 `.sweep-panel` 元素裁剪，2x）：文案为**警示色**，与"上次巡检：刚刚"同基线不挤压，无工具标注、无光标。

## 4. 过程问题

1. **绿阶段越权。** 红阶段被我退回修 3 处后，Trae 自行实现并宣布通过。这次语义猜对了，但闸门失效意味着"猜错也不会被拦住"。
2. **第 5 次没交截图。** Step 17/18/19/20/21 连续五步，都是验收方补做。它自己承认"没截图"算进步，但得改的是行为。
3. **改动未提交。** 它自己也点出了风险——工作区是唯一副本。
4. **红阶段测试质量（已修）：** 三条 web 测试原本全是 `renderToString(<App />)`，而 `filtered` 来自 `useEffect` 里的 fetch，SSR 拿不到 → 第一条**永远不可能变绿**，另两条渲染的 HTML 与第一条一字不差、纯属假通过。改成 props 驱动的 `SweepFilteredHint` 后，4 条都测真东西。另有 `shouldKeepMatch(51 > 50)` 实际传 `min=51`（测成"等于"）、`DEFAULT_MIN_RELEVANCE` 导入未断言、两条 test 名与断言矛盾——均已修。

## 5. 阈值决策：默认保留 50

- **结论：代码默认 50 不动**，用 `SWEEP_MIN_RELEVANCE` 覆盖（`.env.example` 已登记，含 0=不过滤说明）。
- **理由**：审核 prompt 只给模型「标题 + 命中词」且**没有评分锚点**，7B 模型对"标题里出现了关键词"通常给 70–90 分；50 的实际效果只砍掉"仅蹭词"的那批，不会误杀真命中。
- **可观测**：巡检条会显示「已按相关度滤除 N 条」，跑几轮就知道 50 是松是紧，不用靠猜。
- **想更宽**：`.env` 里 `SWEEP_MIN_RELEVANCE=30`（甚至 0 = 不过滤），重启 api 即可，**不需要改代码**。

> 这是**行为变更**（低于阈值的命中不再出现在快照与急报里），所以我在本文件里留档；若后续要改，改常量 + 3 条测试即可。

## 6. 诚实边界

- **没有跑真 AI 巡检。** 阈值在真实模型输出分布下的效果未验证：不知道 7B 模型实际给出的 relevance 分布是集中在 70+ 还是有大量 40 以下。`filtered` 计数就是为这件事准备的观测口。
- 真调只覆盖"注入 audit"的路径，`resolveMinRelevance` 从 env 到 main.ts 的链路只有单测（`'30' → 30` 等 7 条），未用真实进程加 env 验证。
- 浏览器实测用的是假快照，验的是"有 filtered=3 时怎么显示"，不是"真实巡检后显示多少"。

## 7. 遗留

| 事项 | 处理 |
|---|---|
| 真实 relevance 分布未观测 | 代理恢复后跑 1–2 轮真巡检，看 `filtered` 占比再决定是否调阈值 |
| 审核 prompt 缺 relevance 评分口径 | 可后续在 prompt 里加一句分档说明（如"完全无关 0-20 / 仅蹭词 20-50 / 相关 50-80 / 直接相关 80-100"），让阈值有锚点；属 prompt 步，不在本步 |
| `GET /api/sweep/settings` 未暴露当前阈值 | 现在只能看 env 反推；如需前端展示，加一个字段即可 |
| Step 21 代码未提交 | 待用户发话后提交（源 7 文件 + 测试 3 文件 + 本说明 + 路线锚点） |
