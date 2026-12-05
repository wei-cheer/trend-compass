# 任务说明 Step 15：新鲜度过滤（省 AI 调用成本）

> 出给人：代码 AI（Trae） · 出方案：方案 AI · 日期：2026-11-30 · 路线第 15 步
> 前置：Step 14 已验收推送（`f2cdd9f`）。本步来自第 4 节学习笔记指出的最大缺口：教程实测"过滤旧内容能显著减少 AI 分析负担（省 API 调用成本）"，而我们的巡检每批把**全部命中项**送审，没有任何时间过滤。
> 方案拍板：用户选 **方案 1 = 审核前过滤**（只让近 N 天的命中项消耗 AI 额度；快照 `beacons`/`matches` 保持全量，展示不变），并要求"后续升级容易"——故锁死三条升级约束（见 §2）。

## 0. 一句话目标

巡检送审前，按热点发布时间 `publishedAt` 过滤掉过旧的命中项，只让新鲜内容消耗 AI 额度；阈值可配置（默认 7 天）、过滤逻辑独立成可复用纯函数、可选注入不传零影响。

## 1. 为什么这样定（方案 AI 已核对现有代码）

三选一拍板结果：**审核前过滤**（不是抓取后全局过滤、不是两层都做）。理由：教程收益点就在"少浪费 AI 调用"，本方案精确命中且最可逆——旧热点照常出现在快照和列表里（展示零变化），只是不送审、不产生审核理由。

现有代码核对结论（都读过了，别再猜）：

| 现状 | 文件 | 影响 |
| --- | --- | --- |
| `Beacon` 已有 `publishedAt: string`（ISO 字符串） | `api/src/modules/beacon/types.ts` 第 7 行 | **数据齐备，不用改抓取源**；HN 源 `time*1000`、stzb 源从 URL 取日期，两个源都有 |
| `runner.ts` 把命中项 `.slice(0, MAX_AUDITS=5)` 后逐条送审，无时间过滤 | `api/src/modules/sweep/runner.ts` 第 68-99 行 | 过滤点加在"算出 matched 之后、slice/送审之前" |
| `createSweepRunner` 全依赖注入、不传 `onSnapshot` 行为不变 | `runner.ts` 第 16-31 行 | 照这个模式加**可选注入**，不传零影响 |
| `resolveSweepIntervalMs` 是阈值解析的现成范式（环境变量 + 有限正数兜底） | `runner.ts` 第 10-13 行 | 阈值解析照抄这个风格 |
| 既有 runner 测试的 beacons 固定在 `2026-11-26T00:00Z` | `api/tests/sweep-runner.test.ts` 第 11-18 行 | ⚠️ 这是**固定日期**，将来会过期。所以过滤依赖必须可选注入、默认不启用；否则测试会随时间挂掉。详见 §3 第 6 条 |
| 教程实测：48h 太严会翻车（11 raw → 10 fresh → 0 热点），放宽到 7 天 | `specs/学习笔记-第4节-优化信息获取来源.md` 第 171-191 行 | 默认值定 **7 天**，别用 48h |

## 2. 核心契约（最重要，别自作主张改语义）

1. **过滤只作用于"送审候选"，不改快照语义**。`snapshot.beacons` 和 `snapshot.matches` 必须仍是**全量**（过滤前的数据），前端列表照常显示所有热点、照常标命中；只有 `snapshot.audits` 里没有被过滤掉的旧项（旧项不产生 AI 理由）
2. **判定用 `publishedAt` 与"当前时间"的差值**，超过阈值（默认 7×24 小时）即视为过期、不送审
3. **阈值可配置**：新增 `resolveFreshWindowMs(raw)`，解析环境变量 `SWEEP_FRESH_DAYS`（天数，字符串），转成毫秒；非有限正数/空/非法 → 回退默认 7 天。照 `resolveSweepIntervalMs` 的容错风格。这样以后调阈值不用改代码（升级约束①）
4. **过滤逻辑单独成纯函数文件**，不内联在 `runner.ts` 循环里（升级约束②）。导出 `isFresh(publishedAt: string, nowMs: number, maxAgeMs: number): boolean`——不读 env、不读全局时间（nowMs 由调用方注入，纯函数可精确测试）。以后想换到"抓取后全局过滤"，直接复用这个函数即可
5. **可选注入、不传零影响**（升级约束③）：`createSweepRunner` 新增可选字段 `isFresh?: (publishedAt: string) => boolean`。**没传时完全不按时间过滤**，行为与 Step 14 完全一致。既有 41 条 api 测试不传这个字段，必须全绿
6. **无效 `publishedAt` 视为新鲜（保守放行）**：`Date.parse` 得到 `NaN` 时不要误杀——返回 `true`（照常送审），避免源给出异常时间格式时把内容全过滤掉
7. **过滤在 `slice(MAX_AUDITS)` 之前**：先按新鲜度过滤候选，再取前 5 条送审。这样"新鲜的前 5 条"能被审到，而不是"先取 5 条再把其中旧的剔掉导致审核数变少"

## 3. 硬性约束（踩过的坑）

1. **零新增依赖**：不装包。日期比较用 `Date.parse` + 减法，够用
2. **不碰抓取源**：`hackernews.ts` / `stzb.ts` / `registry.ts` 一行不改——它们已经产出 `publishedAt`，本步只在消费端过滤（教程说"源头过滤更省"是未来升级方向，本步不做，见 §3 第 9 条）
3. **不改快照结构**：`SweepSnapshot` 字段不变（不加 `filteredCount` 之类）。快照仍带全量 `beacons`/`matches`，只是 `audits` 少了几条。这样前端、SSE、history 全都零改动
4. **可选注入默认值**：`isFresh` 不传时**不启用过滤**（不是"默认 7 天过滤"）。真实启用在 `main.ts` 注入——那里用 `resolveFreshWindowMs(process.env.SWEEP_FRESH_DAYS)` 算出阈值，再构造判定函数传进去。这样测试环境（不注入）和真实环境（注入）行为分开
5. **nowMs 由 runner 注入给纯函数**：runner 内部用 `Date.now()` 取当前时间传给 `isFresh(publishedAt, nowMs, maxAgeMs)`；测试要锁"哪些被过滤"时，通过注入的 `isFresh` 假函数精确控制，不依赖真实时钟
6. **既有测试固定日期的坑**：`sweep-runner.test.ts` 的 beacons 固定在 `2026-11-26`（现在 11-30，4 天前；将来会超过 7 天）。因为本步过滤是**可选注入、测试不注入**，这些测试永远走"不过滤"分支，不会随时间挂——**不要为了本步去改这些固定日期**，它们是回归锁
7. **既有 41 条 api 测试 + 11 条 web 测试必须继续全绿**——尤其 `sweep-runner.test.ts` 的"最多审 5 条"（第 26-55 行）必须照旧
8. **测试全离线**：判定函数喂固定时间戳、runner 喂假 beacon + 注入假 `isFresh`，不联网、不调 AI、不碰 `api/data/*.json`
9. **本步不做**：不做抓取后全局过滤、不做互动量阈值（点赞/转发/浏览）、不做源头 `since:` 参数（这些是第 4 节笔记里的其他缺口，未来另开步骤）；不改 `web/`；不改 `flare`/`watchterm`/`audit` 既有逻辑；不加快照统计字段
10. **真调才需要 Node 24 + 代理**：自动化测试全离线

## 4. 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容 |
| --- | --- | --- | --- |
| `api/src/modules/freshness/is-fresh.ts` | 新增 | 红（占位）→绿 | 纯函数 `isFresh(publishedAt, nowMs, maxAgeMs)` + `resolveFreshWindowMs(raw)` + 常量 `DEFAULT_FRESH_DAYS = 7`；无效日期返回 `true` |
| `api/src/modules/sweep/runner.ts` | 修改 | 绿 | `createSweepRunner` options 加可选 `isFresh?`；在 `matched` 计算处先用它过滤再 slice；不传时行为不变 |
| `api/src/main.ts` | 修改 | 绿 | 注入真实判定：`isFresh: (publishedAt) => isFresh(publishedAt, Date.now(), resolveFreshWindowMs(process.env.SWEEP_FRESH_DAYS))`。**只加这一行 + 两个 import**，别动 CORS/路由/定时器 |
| `api/tests/freshness-is-fresh.test.ts` | 新增 | 红 | 纯函数：7 天内 true / 超期 false / 边界值 / 无效日期 true；`resolveFreshWindowMs` 默认值、自定义、非法回退 |
| `api/tests/sweep-runner-freshness.test.ts` | 新增 | 红 | 注入假 `isFresh` 后：旧命中不送审、新命中送审、`audits` 条数正确、`beacons`/`matches` 仍全量；**不注入时行为与 Step 14 一致** |

## 5. 验收四要素

| 命令 | 期望 | 正确值来源 | 失败长什么样 |
| --- | --- | --- | --- |
| `cd api && npm test` | 红阶段 pass 41 基线不动 / fail 6~10；绿阶段全绿 | 既有 41 条基线 | 出现加载错 = 占位没建齐；既有 41 条崩 = 可选注入没做对（默认值写成了过滤） |
| `cd api && npm run build` | 退出 0 | `tsc` | options 类型漏 `isFresh?` 或 main.ts 漏 import |
| 起 api 3001 后 `cd web && npm test` | 11/11 全绿（本步不改 web，纯回归） | 既有 11 条基线 | 不起 api 会探针契约假红（Step 4 遗留）；web 红了 = 误改了前端或快照结构 |
| `cd web && npm run build` | 退出 0 | vite | 本步不该动 web，红了就是误改 |
| 真调 curl（推荐） | `SWEEP_FRESH_DAYS=0` 起服务 → 手动巡检 → 看 `audits` 数量与默认阈值时的差异；或注入日志看哪些被过滤 | 现场数据 | 无。本步属内部优化，真调非必须；自动化测试已覆盖过滤判定 |
| 浏览器截图 | 热点列表照常显示（含旧项）、命中标记照旧、水墨风格未破 | 现场页面 | 旧热点消失 = 误做了抓取后全局过滤（方案 2，越界） |

## 6. 红阶段（先做，贴输出等放行）

补 `is-fresh.ts` 占位（导出函数签名但返回中性值，让测试能 import；**不要 `throw new Error`**，红因必须是断言失败），写 2 个测试文件。**不改既有 41 条测试**。跑 `cd api && npm test`，期望 pass 41 基线不动、fail 6~10 全断言红。贴输出等方案 AI 放行。

## 7. 绿阶段（放行后做）

1. 按 §2 契约 + §4 文件清单填实现
2. 复跑 api 41+ 条、web 11 条、两边 build，全绿
3. 真调验证（可选，本步属内部优化）：现场测代理端口 → nvm Node 24 + `NODE_USE_ENV_PROXY=1` + 代理起 api → 对比默认与 `SWEEP_FRESH_DAYS=0` 的 `audits` 条数
4. 截图落盘 `specs/验收截图-Step15.jpg`（**不要 add**）
5. 只提交不推送。`git add` 只加 `api/src api/tests`，不要 add `specs/`、`.env`、`data/*.json`、任何 `web/` 文件
6. 只提交不推送。做完就停

## 8. 交付回报（六项）

1. 红阶段失败数 + pass 基线
2. 绿阶段全量测试数 + 两个 build 退出码
3. 真调证据（默认 vs `SWEEP_FRESH_DAYS=0` 的 `audits` 条数），或说明"未真调、原因"
4. 截图路径
5. `git status --short` + 提交 hash
6. 偏差清单

**本步做完就停**，不要开始别的扩展。等我验收后再定下一步。

---

## 附：三条升级约束的落地检查（方案 AI 验收时会逐条验）

| 升级约束 | 任务说明落点 | 验收怎么验 |
| --- | --- | --- |
| ① 阈值可配置 | §2 第 3 条 `resolveFreshWindowMs` + `SWEEP_FRESH_DAYS` | 改环境变量不用改代码；非法值回退 7 天 |
| ② 过滤逻辑独立纯函数 | §2 第 4 条 `is-fresh.ts` 单独文件 | 不内联 runner；以后换层复用同一函数 |
| ③ 可选注入不传零影响 | §2 第 5 条 + §3 第 6 条 | 既有 41 条不注入全绿；固定日期测试不随时间挂 |
