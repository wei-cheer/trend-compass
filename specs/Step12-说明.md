# Step 12 说明：Agent Skills 技能包（双路径自动降级）

> 验收日期：2026-11-27 · 关联：`specs/任务说明-Step12-Agent-Skills.md`
> 「多源聚合」切片第七步、路线最后一步。把整条监控链封装成**跨 AI 工具可复用**的技能包——需求规格里"产品形态"的另一半。渠道架构经用户拍板选"两者都要 + 自动降级"。

## 1. 这一步做了什么

在仓库 `skills/trend-compass/` 产出标准 Agent Skills 技能包：一个 `SKILL.md`（YAML frontmatter + 工作流）+ 两个零依赖 `.mjs` 脚本（采集 + 报告）+ 两份参考文档 + 根目录 README 用法说明。

`collect.mjs` 先探 `GET /api/probe/status`（2s 超时），通就走 `/api/sweep/latest` 拿真实硅基流动 AI 审核快照；不通就用 Node 内置 `fetch` 自抓 HackerNews（并发上限 5），`audits: []`、`model: null`。两条路径输出**字段完全一致的 `CollectResult`**——调用方 AI 不用知道自己走的是哪条。双挂时输出空结果 + 退出码 0，技能不让调用方 AI 报错。

命名原创：`trend-compass` / `collect.mjs` / `format.mjs`，不沿用参考仓库的 `hot-monitor` / `search_web.py` / `generate_report.py`。

## 2. 改了 / 新增了哪些文件

代码 `df5fac2`，8 文件、+732/-10：

| 文件 | 动作 |
| --- | --- |
| `skills/trend-compass/SKILL.md` | 新增 · frontmatter（name + 中英文触发词）+ 三步工作流 + 双路径 mode 解读表 |
| `skills/trend-compass/scripts/collect.mjs` | 新增 · `collect()` 双路径 + probe/API/HN 三处超时 + 并发上限 5 + `buildCollectResult()` 统一字段 + CLI 解析 |
| `skills/trend-compass/scripts/format.mjs` | 新增 · `formatReport()` 纯函数 + stdin→stdout Markdown |
| `skills/trend-compass/references/api-contract.md` | 新增 · 后端接口契约（probe/latest 字段、mode 三态、SSE 地址） |
| `skills/trend-compass/references/report-guide.md` | 新增 · 报告撰写规范 + 率土之滨 blogger 输出偏好 |
| `skills/trend-compass/tests/{collect,format}.test.mjs` | 新增 · 11 条全离线：假 fetch 覆盖 API/降级/超时/双挂/关键词/字段一致性/并发上限；`now` 注入固定时钟 |
| `README.md` | 修改 · 加"Agent Skill 用法"：怎么装到别的 AI、两条路径区别、自然语言调用示例 |

## 3. 怎么验收的（方案 AI 逐项实跑）

**红阶段**：代码 AI 回报 11/11 全断言红、无加载/语法错。方案 AI 现场 `git status` 核实改动只有 `skills/`，api/web/README 未动、未提交。→ 放行绿阶段。测试设计对位三个重点：8 键 `EXPECTED_KEYS` 逐键对比、`init.signal.abort` 配合 `AbortSignal.timeout` 测超时、`inFlight` 峰值断言 ≤5。

**绿阶段自动化测试（方案 AI 亲自复跑）**：
- 技能 `node --test tests/*.test.mjs` → **11/11 全绿**
- `api npm test`（Node 24）→ **32/32 全绿**；`npm run build` → 退出码 0
- 起 API 3001 后 `web npm test` → **10/10 全绿**；`npm run build` → 退出码 0
- 两组既有测试没被技能污染

**双路径实测（方案 AI 亲自跑）**：
- A：`node collect.mjs --keyword 率土之滨` → `mode: api`，8 个顶层键顺序一致（`mode,fetchedAt,keyword,beacons,matches,audits,model,status`）
- C：probe/latest/HN 全指向 `127.0.0.1:9` → `mode: fallback`、`status: degraded`、`beacons: 0`、8 键完整、stderr 一行提示、不抛异常
- `format.mjs` 收到快照后输出可读 Markdown（`# 烽火 · 热点罗盘报告` + 生成时间 + 数据来源 + 模型 + 条目），不是 JSON 原文
- `SKILL.md` frontmatter 触发词齐全（查热点 / 率土之滨更新 / 生成热点报告 / monitor trending topics / what's trending on Hacker News / news digest）

**技能可用性自测（代码 AI 做）**：只读 `SKILL.md` 照抄两条命令，5.5 秒出 12 行 Markdown 报告，低于 3 分钟门槛。

**截图复核**：`specs/验收截图-Step12.jpg` 含 A 路径真实 JSON（含 HN 条目、`audits` 带模型）、B 路径 fallback 真实 HN 数据、C 双挂空结果、三处逐键对比、末尾注明文字渲染来源。

## 4. 踩到的坑 / 偏差

1. **截图不是屏幕抓图**：本机没有可用的终端截屏工具，代码 AI 用 `System.Drawing` 把真实终端输出原文按等宽字体渲染成图（文字未改），并在图末注明来源。**证据性质是"输出原文的可视化"，不是"屏幕实拍"**——要看现场效果得自己跑一遍（本说明 §3 我已亲自复跑三路径，结论一致）。
2. **本机时钟偏慢**：A 路径报告里 `publishedAt` 晚于 `fetchedAt`，代码 AI 用 curl 核对 HN 原文 `item/50654200` 的时间戳确认是本机时钟问题，不是日期换算 bug。方案 AI 复核时本机 UTC 比网络标准时间慢约 2 分钟（Windows 未同步时钟，偏差值会漂移）。**环境问题，不改代码**。
3. **fallback 真抓 HN 的前提没写进 SKILL.md**：Node 22 不认 `NODE_USE_ENV_PROXY`，本步 fallback 实测用了 Node 24 + 代理。代码 AI 认为这属已知边界（Step11-说明 §4 已记），技能文档里只说"Node 18+"。方案 AI 判定**不阻塞验收**——技能装到别的 AI 工具时用的是那个工具的环境，未必有本机代理问题；但本机复现 fallback 要按 Step11-说明 §4 走。
4. **web 测试首次 8/10**：代码 AI 首跑时没起 API 3001，探针/跨域契约两条红；起后端后 10/10。这是 Step 4 就记过的老坑（web 契约测试依赖 3001 在跑），非本步改动引起。

## 5. 下一步是什么

**路线 12 步全部完成并验收**。「多源聚合」切片七步全通：信息源 → 关键词 → 匹配 → AI 审核 → 定时巡检 → 站内实时提醒 → Agent Skills。需求规格里"Web 页面 + Agent Skills 技能包"两个产品形态都落地了。

**遗留事项（用户决定，不属本路线）**：
- 本地 `ahead 3` 未推：`bf17b12`（Step11 代码）+ `7b476c6`（Step11 文档）+ `df5fac2`（Step12 技能代码），加上本说明待提交。网络恢复后统一推。
- 技术债：Step 9 的 router/client 重复解析模型（仅在 `.env` 配 `AI_MODEL` 且前端传空白字符串时有风险），下次动审核模块时处理。
- 刻意取舍：三模式设置重启回默认、不持久化；通知只做站内 SSE，不做邮件/Webhook/桌面通知。
- 环境前提：本机真调须 nvm Node 24 + 代理（Step11-说明 §4）；时钟未同步（本说明 §4）。

## 6. Git 状态

代码 AI 已提交 `df5fac2`（只提交未推送）。方案 AI 本次追加本说明 + 更新路线锚点为全通。工作区未提交项：`specs/Step12-说明.md`、`specs/开发路线说明.md`、`specs/任务说明-Step12-Agent-Skills.md`、`specs/验收截图-Step12.jpg`。**待用户确认后统一提交推送。**

**验收结论：通过**（技能 11/11 + api 32/32 + web 10/10 全绿、双路径字段一致性亲自验证、双挂不崩、技能可用性自测达标、截图复核无误；四点偏差均属环境/证据形式/测试前置，不涉及功能缺陷）。
