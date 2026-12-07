# 任务说明 Step 16：AI 审核维度扩展（importance + relevance）

> 出给人：代码 AI（Trae） · 出方案：方案 AI · 日期：2026-12-05 · 路线第 16 步
> 前置：Step 15 已验收推送（`372e5a5`）。本步来自第 5 节学习笔记的功能层缺口：教程的 4 筛选 5 排序里，「重要性」和「相关性」两个维度要用的 `importance` / `relevance` 字段，我们项目**根本没有**。
> 方案拍板：用户选 **2 = 补数据后做全量**。拆两步走——**本步（16）只补 AI 审核的数据字段**，Step 17 再用这些字段做完整筛选排序。本步不动任何前端展示。

## 0. 一句话目标

让 AI 审核在原有 `isReal` / `reason` 之外，多输出两个结构化字段：**重要性 `importance`（urgent/high/medium/low）** 和 **相关性 `relevance`（0-100 数字）**，全链路透传进快照 `audits`。这样 Step 17 的「重要性筛选 / 重要程度排序 / 相关性排序」才有数据可用。

## 1. 为什么这样定（方案 AI 已核对现有代码）

教程第 5 节的 4 筛选 5 排序，对照我们现有数据（`Beacon`: id/title/url/source/score/publishedAt，`BeaconAudit`: isReal/reason/degraded）：

| 教程维度 | 我们数据是 | 谁负责 |
| --- | --- | --- |
| 筛选·来源 / 关键词 / 时间范围 | ✅ 已有（source / matchedTerms / publishedAt） | Step 17 直接用 |
| 筛选·重要性 | ❌ 缺 `importance` | **本步补** |
| 排序·最新发布 / 热度 | ✅ 已有（publishedAt / score） | Step 17 直接用 |
| 排序·重要程度 / 相关性 | ❌ 缺 `importance` / `relevance` | **本步补** |
| 排序·最新发现 `createdAt` | ⚠️ 半缺：快照有 `sweptAt`（整批同一时刻），`Beacon` 无独立发现时间 | Step 17 用 `sweptAt` 兜底，本步不补 |
| 排序·综合热度 `hotScore` | ❌ 教程基于 Twitter 点赞/转发/浏览多维，我们只有单一 `score` | Step 17 用 `score` 代替，**不照抄 log10 多维算法**（笔记 §7 已论证源不同不能抄权重） |

现有代码核对结论（都读过了，别再猜）：

| 现状 | 文件 | 影响 |
| --- | --- | --- |
| `BeaconAudit` 只有 5 个字段，无 importance/relevance | `api/src/modules/beaconaudit/types.ts` | 要加 2 个**可选**字段 |
| prompt 只要求 `isReal`/`reason`，解析只认这两个 | `api/src/modules/beaconaudit/prompt.ts` 第 8-37 行 | 改 prompt 措辞 + 解析新字段，**但解析器必须容错**（见 §2 第 5、6 条） |
| `AuditResult` 与 `degraded()` 是 3 字段 | `api/src/modules/beaconaudit/client.ts` 第 9-24 行 | 新字段要加到 `AuditResult`；`degraded()` **不带**新字段 |
| **两处**消费 audit 结果并 push 到 `audits` 数组 | `api/src/modules/beaconaudit/router.ts` 第 35-51 行 + `api/src/modules/sweep/runner.ts` 第 89-108 行 | **两处都要透传新字段**，漏一处契约就不一致 |
| `flare/hub.ts` 的 verdict 是精简版（只取 isReal/reason/degraded） | `api/src/modules/flare/hub.ts` 第 86-88 行 | 本步**不改** flare，急报区用不到新字段 |
| 既有 prompt 测试用 `deepEqual` 断言 3 字段解析结果 | `api/tests/beacon-audit-prompt.test.ts` 第 18-22 行 | ⚠️ 解析器若无条件多加两个键，这条会红——见 §2 第 5 条，这是本步最大的坑 |
| 既有 runner/client/contract 测试的假 audit 只返回 3 字段 | 多个测试文件 | 新字段必须**可选**，否则这些回归锁全红 |
| Step 15 后基线：api 57 条、web 11 条全绿 | 上一次验收记录 | 本步不新增 web 测试 |

## 2. 核心契约（最重要，别自作主张改语义）

1. **新字段是可选的**：`BeaconAudit` 加 `importance?: Importance` 和 `relevance?: number`（`Importance = 'urgent' | 'high' | 'medium' | 'low'`）。**不加必填、不迁移老数据、不改 version**——和 Step 14 `aliases?` 一个套路。老快照读回来没这两个字段是合法的。

2. **AI 真实输出优先，降级时缺席**：AI 正常返回时带上新字段；`degraded()`（无 key / 调用失败 / 解析失败）**只返回 3 字段，不带新字段**。前端和 Step 17 排序必须能处理字段缺席——这是设计的一部分，不是 bug。

3. **prompt 要明说格式**：system 里的 JSON 格式示例扩展为 `{"isReal": true, "reason": "…", "importance": "high", "relevance": 85}`，并写清 `importance` 只能取 `urgent/high/medium/low` 四档、`relevance` 是 0-100 的整数。措辞改动要能被测试断言到（测试断言 system 含 `importance` 和 `relevance` 字样）。

4. **两处 push 都要透传**：`beaconaudit/router.ts` 和 `sweep/runner.ts` 的 `audits.push(...)` 都要把 `result.importance` / `result.relevance` 带进去。**只改一处 = 契约不一致**，方案 AI 会逐处核对。catch 降级分支保持 3 字段。

5. **解析器容错到「缺字段就不加键」**（本步最大的坑）：`parseAuditResponse` 解析 JSON 后，`importance` 只有在值恰好是四档之一时才加键；`relevance` 只有在是 0-100 的**整数**（用 `Number.isInteger`）时才加键，超范围 / 负数 / 小数一律不加；**否则不添加这个键**（不是加 `undefined`！）。这样既有的 `deepEqual(parse(...3字段JSON), {isReal, reason})` 断言才不会被多出来的键搞红。推荐用条件展开 `...(cond ? { importance: x } : {})`。

6. **旧 JSON 照样能解析**：只有 `isReal` / `reason` 的 AI 返回（模型漏输出新字段）仍视为有效审核结果，返回 3 键对象——不能因为缺 importance/relevance 就判 null 走降级。教程的 7B 模型可能不稳定，这是预期行为。

7. **不碰抓取源和快照结构**：`hackernews.ts` / `stzb.ts` / `registry.ts` / `sweep/types.ts` 一行不改。`SweepSnapshot` 字段不变，`beacons`/`matches` 语义不变。

8. **不改 web**：前端不显示这两个字段，`web/` 一行不改。Step 17 才会用它们做工具栏和排序。

## 3. 硬性约束（踩过的坑）

1. **零新增依赖**：不装包。
2. **既有测试一个都不改**（回归锁）：包括 `beacon-audit-prompt.test.ts` 的 `deepEqual`、`sweep-runner.test.ts` 的固定日期 beacons、Step 15 的新鲜度测试。新字段可选 + 条件展开就是为了不让它们红。
3. **红阶段无需新建占位文件**（Step 14 勘误）：改的都是已存在的函数，测试能直接 import，红因必须是**断言失败**，不是模块加载错。不要 `throw new Error`，不要造空壳。
4. **测试全离线**：prompt 测试喂固定字符串；client 测试注入假 `fetchFn` + 假 `getConfig`；contract 测试注入假 audit client；runner 测试注入假 audit。不联网、不调真 AI、不花 token、不碰 `api/data/*.json`。
5. **两种消费路径都要测**：直接审核接口（`POST /api/beacon-audit`）和定时巡检（`sweep/runner`）是新字段的两条落库路径，都要有测试证明新字段透传成功。
6. **类型扩展要连带 `AuditResult`**：`client.ts` 的 `AuditResult` 不加新字段，router/runner 从 `result` 上取就是 undefined——编译过但功能没生效。
7. **本步不做**：不做前端工具栏、不做筛选排序 UI、不做 URL 同步、不做 createdAt/hotScore 补数据（理由见 §1）、不改 flare verdict、不改 SSE、不改 docs。这些是 Step 17 或更后的活。
8. **真调才需要 Node 24 + 代理**：自动化测试全离线。真调用 nvm Node 24（`/c/Users/86176/AppData/Local/nvm/v24.19.0/node.exe`）+ `NODE_USE_ENV_PROXY=1` + 现场测代理端口，别写死端口。
9. **截图豁免（同 Step 15）**：本步纯后端数据层改动，前端展示零变化（审核标签仍只显示判定和理由），截图提供不了新信息。改以真调 curl 证据为准。
10. **git add 只加代码**：`git add api/src api/tests`，**不要 add `specs/`**（第 5 节学习笔记和本任务说明都是方案 AI 的文档，它自己提交）、不要 add `.env`、`api/data/*.json`、`web/`。只提交不推送，做完就停。

## 4. 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容 |
| --- | --- | --- | --- |
| `api/src/modules/beaconaudit/types.ts` | 修改 | 绿 | 加 `Importance` 联合类型 + `BeaconAudit` 两个可选字段 |
| `api/src/modules/beaconaudit/prompt.ts` | 修改 | 绿 | system 格式示例扩展 + 字段取值约束；`parseAuditResponse` 条件展开解析新字段（容错见 §2 第 5、6 条）；返回类型加可选字段 |
| `api/src/modules/beaconaudit/client.ts` | 修改 | 绿 | `AuditResult` 加两个可选字段；`degraded()` 保持 3 字段；正常路径 `{...parsed, degraded: false}` 已能自动透传，确认类型对即可 |
| `api/src/modules/beaconaudit/router.ts` | 修改 | 绿 | `audits.push` 两处（正常/catch）中的正常处条件透传新字段；catch 保持 3 字段 |
| `api/src/modules/sweep/runner.ts` | 修改 | 绿 | `audit` 注入签名返回类型加可选字段（或复用 `AuditResult`）；push 时条件透传；catch 保持 3 字段 |
| `api/tests/beacon-audit-dimensions.test.ts` | 新增 | 红 | prompt 含 importance/relevance 约束；解析正常四档+边界（0/100）、非法值忽略、缺字段返回 3 键、旧格式不降级 |
| `api/tests/beacon-audit-client-dimensions.test.ts` | 新增 | 红 | 假 fetchFn 返回带新字段 → `audit()` 结果透传；降级（无 key / HTTP 非 2xx / 非法 JSON）结果不带新字段 |
| `api/tests/beacon-audit-dimensions-contract.test.ts` | 新增 | 红 | `POST /api/beacon-audit` 注入假 client 返回带新字段 → 响应 `audits` 带新字段；catch/降级路径不带 |
| `api/tests/sweep-runner-dimensions.test.ts` | 新增 | 红 | 注入假 audit 返回带新字段 → `snapshot.audits` 带新字段；假 audit 只返回 3 字段时**仍全绿**（向后兼容） |

## 5. 验收四要素

| 命令 | 期望 | 正确值来源 | 失败长什么样 |
| --- | --- | --- | --- |
| `cd api && npm test` | 红阶段 pass 57 基线不动 / fail 6~12；绿阶段全绿（57+新增） | 既有 57 条基线 | 既有 3 字段 `deepEqual` 红 = 解析器多加了键；runner 固定测试红 = 新字段写成必填 |
| `cd api && npm run build` | 退出 0 | `tsc` | `AuditResult` 漏字段 / runner 注入签名没改，导致 router 取不到值 |
| 起 api 3001 后 `cd web && npm test` | 11/11 全绿（本步不改 web，纯回归） | 既有 11 条基线 | 不起 api 会探针契约假红（Step 4 遗留）；web 红 = 误改了前端 |
| `cd web && npm run build` | 退出 0 | vite | 本步不该动 web，红了就是误改 |
| 真调 curl（推荐） | `curl -X POST http://localhost:3001/api/beacon-audit -H "Content-Type: application/json" -d '{}'` → 响应 `audits` 中至少一条出现 `importance` / `relevance` | 现场数据 | 全都没出现但 `reason` 有内容 = 模型漏输出（解析容错允许，不算失败）；全都没出现且 `degraded:true` = key/网络问题 |
| 浏览器截图 | 本步**豁免**（纯后端、展示零变化），不要为此卡截图工具 | — | 若前端样式真的变了，说明越界改了 web |

## 6. 红阶段（先做，贴输出等放行）

写 4 个新测试文件（§4 中标「红」的），**不改既有 57 条测试**。跑 `cd api && npm test`，期望 pass 57 基线不动、fail 6~12 全断言红。贴输出等方案 AI 放行。

⚠️ 如果 fail 里出现**模块加载错 / import 找不到**，说明你误建了占位或改错了导入路径——这不是合格红因，修到断言红再贴。

## 7. 绿阶段（放行后做）

1. 按 §2 契约 + §4 文件清单填实现，重点核对「两处 push 都透传」和「解析器条件加键」
2. 复跑 api 57+ 条、web 11 条、两边 build，全绿
3. 真调验证（推荐）：现场测代理端口 → nvm Node 24 + `NODE_USE_ENV_PROXY=1` + 代理起 api → POST 审核接口 → 看 `audits` 里新字段是否出现（模型可能漏输出，以解析器容错为准）
4. **不落截图**（理由见 §3 第 9 条）
5. `git add api/src api/tests` → 只提交不推送
6. 做完就停，等方案 AI 验收后再定 Step 17

## 8. 交付回报（六项）

1. 红阶段失败数 + pass 基线（必须是 57）
2. 绿阶段全量测试数 + 两个 build 退出码
3. 真调证据：POST 响应里 `audits` 的新字段截图/贴文（或说明未真调及原因）
4. 截图：本步豁免，写明"按任务说明 §3 第 9 条未落截图"
5. `git status --short` + 提交 hash
6. 偏差清单（尤其：两处 push 是否都改了、解析器是否做到"缺字段不加键"）

**本步做完就停**，不要开始 Step 17 的筛选排序。等我验收后再放行。
