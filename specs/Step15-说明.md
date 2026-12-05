# Step 15 验收说明：新鲜度过滤（省 AI 调用成本）

> 验收人：方案 AI · 日期：2026-12-05 · 代码提交：`7476f89`（只提交未推送）
> 来源：第 4 节学习笔记最大缺口——教程实测"过滤旧内容省 AI 成本"，我们巡检此前每批全量送审。

## 1. 结论

**验收通过**（截图一项豁免，理由见 §5）。代码 AI 的绿阶段交付逐项复核无误。

## 2. 测试与构建（方案 AI 亲自复跑）

| 项 | 结果 | 备注 |
| --- | --- | --- |
| api 测试（nvm Node 24） | **57/57 全绿** | 50 基线 + 新增 7；`node --import tsx --test tests/*.test.ts` |
| api build | `tsc` 退出 0 | |
| web 测试 | **11/11 全绿** | 起了 api 3001 后跑（避免探针契约假红，Step 4 遗留） |
| web build | `vite build` 退出 0 | web 一行未改，纯回归 |

> 本机默认 Node 22 不认 `NODE_USE_ENV_PROXY`，所有需联网的真调/测试均用 nvm Node 24（`C:\Users\86176\AppData\Local\nvm\v24.19.0\node.exe`）。自动化测试本身离线。

## 3. 核心契约逐段核对（git diff）

| 契约 | 实现 | 判定 |
| --- | --- | --- |
| ① 阈值可配置 | `is-fresh.ts` 的 `resolveFreshWindowMs(raw = process.env.SWEEP_FRESH_DAYS)`，`Number.isFinite && > 0` 否则回退 `DEFAULT_FRESH_DAYS=7`；照 `resolveSweepIntervalMs` 风格 | ✅ |
| ② 过滤独立纯函数 | `isFresh(publishedAt, nowMs, maxAgeMs)` 单独文件，不读 env、不读全局时间（nowMs 外部注入）；`Date.parse` 为 NaN 时返回 `true` 保守放行 | ✅ |
| ③ 可选注入零影响 | `createSweepRunner` 的 `isFresh?` 可选；`if (!options.isFresh) return true` 直接短路；未传时行为与 Step 14 完全一致 | ✅ |
| 过滤只作用送审候选 | `runner.ts` 在 `matchedCandidates` 处过滤，`snapshot.beacons`/`matches` 保持全量；先过滤再 `slice(MAX_AUDITS)` | ✅ |
| main.ts 注入 | 只加 2 个 import + 1 行 `isFresh: (publishedAt) => isFreshPure(publishedAt, Date.now(), resolveFreshWindowMs(process.env.SWEEP_FRESH_DAYS))`；未动 CORS/路由/定时器 | ✅ |

既有 50 条测试含固定日期 `2026-11-26` 的 beacons——因为测试不注入 `isFresh`，永远走"不过滤"分支，不会随时间挂掉。设计规避了 §1 里预判的雷。

## 4. 真调证据（方案 AI 亲自复测，含时间自然对照）

起 api 3001（nvm Node 24 + 默认阈值 7 天），`GET /api/sweep/latest`：

```
sweptAt: 2026-12-05T08:07:46.377Z
beacons: 20  (hackernews 10 + stzb 10)   ← 全量保留
matches: 20                              ← 全量保留
audits:  0                               ← 4 条命中全被过滤
```

4 条命中项的日期：

```
stzb 2026-11-17  《率土之滨》爽玩版11月18日例行更新预告
stzb 2026-11-17  《率土之滨》青春版11月18日例行更新预告
stzb 2026-11-10  《率土之滨》爽玩版11月11日例行更新预告
stzb 2026-11-10  《率土之滨》青春版11月11日例行更新预告
```

**时间自然对照**（这是比固定用例更硬的证据）：

- 代码 AI 11-30 实测：默认 7 天时 `audits=3`——当时 11-24 的 3 条 stzb 公告在 6 天内，新鲜、送审；阈值调到约 0.86 秒后 `audits=0`、零 AI 调用
- 方案 AI 12-05 复测：`audits=0`——同样这批数据，11-17/11-10 的公告距今天 18~25 天，超出 7 天，全被过滤

两个时间点、同一套逻辑、结果随当前时间变化 → 证明过滤按 `Date.now()` 动态生效，不是静态开关。两次均 `beacons`/`matches` 全量、契约①（展示零变化）成立，没做成方案 2。

## 5. 偏差清单

**截图未生成（`specs/验收截图-Step15.jpg` 不存在）——方案 AI 裁定豁免，不补。**

- 原因：代码 AI 报"自动截图需本地授权，卡片显示不出来"，按指示跳过
- 豁免理由：① 本步纯后端优化、展示零变化（web 一行没改、快照结构没动），页面与 Step 14 截图完全一样，补拍无新信息；② 核心契约已用真调数据 + 时间对照验证，比截图更硬；③ 截图工具有环境故障史（Step 13 Chrome 调试端口卡死），既定规矩是"卡住直接报备、停止重试"，不为无信息量的图再折腾
- 若日后需要页面现状图，随时可单独补拍，不阻塞本步验收

其余交付项（测试、build、真调、注入零影响、提交范围）全部符合，无其他偏差。

## 6. 提交与收尾

- 代码提交 `7476f89`：5 文件全在 `api/src` + `api/tests`，未混 `specs/`、`.env`、`data/*.json`、任何 `web/` 文件
- 工作区另有本步 3 项文档（任务说明 + 路线锚点 + 本说明），以及未跟踪的 `.trae/`（代码 AI 配置目录，提交时须挡住）
- 仓库 `ahead 1`（代码），未推送——按节奏等用户发话
- 我起的 API 进程已停

## 7. 下一步候选（文档留的缺口，均未做）

第 4 节对齐表还留着两条信息质量线未补：互动量阈值（点赞/转发/浏览）、源头过滤（`since:` 参数）。教程警告过"套娃过滤"，故暂不追加；要做需另开步骤并先跟用户拍板。
