# Step 25 说明：Agent 核心闭环

> 任务说明：`specs/任务说明-Step25-Agent核心闭环.md`（§4.3 签名锁定、§5 ReAct、§6 API/网页、§8 绿阶段硬约束）。
> 本文件为验收记录；验证数字均为验收人亲手复跑。

## 1. 落地内容

**api（`api/src/modules/agent/`，12 文件）**

| 文件 | 内容 |
|---|---|
| `types.ts` | `AgentTool` / `ToolCall` / `AgentStep` / `LlmMessage` / `LlmTurn` |
| `loop.ts` | ReAct 循环：白名单（只按注入的 `tools` 名匹配）、单工具抛错转 `{error}` 不中断、`maxRounds` 默认 5、用尽后追加「轮数用尽，请总结」再调一次 llm（总调用 `maxRounds + 1`） |
| `llm-client.ts` | OpenAI 兼容 `chat/completions`；`SILICONFLOW_API_KEY` / `AI_BASE_URL` / `AI_MODEL` **函数内读 env**；30 秒超时；没 key 直接抛错由 router 收成失败帧 |
| `snapshot.ts` | `readLatestSnapshot()` 与 `/api/sweep/latest` 同逻辑（memory / file / both 均取 memory 最新） |
| `report.ts` | 与 `skills/trend-compass/scripts/format.mjs` 的 `formatReport` 逐字同口径（api 的 tsconfig `rootDir: "src"`，不能跨目录 import skill） |
| `config-generator.ts` | 抓页面 → utf-8/gbk 取可打印比例高者 → 截前 20000 字符 → AI 只出 JSON → 去 ```json 围栏 → `validateSourceConfig` + `kind === 'html-list'`；**不替 AI 补 `name` / `enabled`**，只补缺省 `id`（按主机名）；任何失败返回非空 `reasons`，不抛异常 |
| `tools/add-source.ts` | 顺序固定：`generate` → `collect` 试抓 → `judgeProbeResult` 闸门 → `id` 查重 → `saveConfigs`；失败一律 `saved:false` + 非空 `reasons` 且不写库；`sample` 取前 3 条 |
| `tools/run-sweep.ts` | 延迟读 `activeSweepRunner`；无 runner → `ok:false`；`isRunning()` → `ok:false, busy:true`；否则 `await runner.run()` 返回条数 |
| `tools/get-latest.ts` | 摘要：`sweptAt` / `beaconCount` / `titles` 前 10 / `topMatches` 去重前 10；不返回完整数组 |
| `tools/make-report.ts` | 读快照 → `formatReport({ mode:'api', fetchedAt: sweptAt, beacons, matches, audits, model, status })`；`limit` 只取前 N 条及对应 match/audit |
| `tools/registry.ts` | 固定顺序 `add_source、run_sweep、get_latest、make_report`；`getToolDefinitions()` 剥离 `execute`；`executeTool` 未知名 → `{ error: 'unknown tool: <name>' }` |
| `router.ts` | `POST /api/agent/chat`：空 message 在写 SSE 头之前返回 `400 { error: 'message required' }`；`text/event-stream` + `flushHeaders`；帧 `data: <JSON>\n\n`，结束 `data: [DONE]\n\n`；runner 抛错写一帧 `answer`「Agent 执行失败：<原因>」再 `[DONE]`；不传 runner 时请求到来才构造真实依赖 |

**既有文件（只改 3 个，均为允许清单内）**

- `api/src/main.ts` **+2 行**：`import { agentRouter }`、`app.use('/api/agent', agentRouter)`，既有中间件与路由未动。
- `web/src/App.tsx` **+7 行**：侧栏 nav 末尾追加 `Agent 对话` 锚点（`#section-agent`）；`section-terms` 后新增 `div.compass__section#section-agent` 包 `<AgentChat />`；hooks / 传参 / 既有结构未动。
- `web/src/index.css` **+1 行**：`responsive.css` 之前 `@import './styles/agent.css'`。

**web 新增**

- `web/src/agent-chat.ts`：纯函数状态机（四函数均返回新对象不改入参；`appendUserMessage` 置 `running:true`；`appendStep` 收到 `answer` 置 `false`）。
- `web/src/AgentChat.tsx`：根 `class="agent-chat"`；输入框 + 发送按钮 + 条目列表（标签 `思考` / `调用 <toolName>` / `工具返回` / `最终答案`，答案 `<pre>` 原样显示）；提交走 `apiFetch`；读流按 `\n\n` 缓冲切帧（处理 TCP 分片）、剥 `data: `、`[DONE]` 结束；非 200 / 流断 / `AdminTokenError` 都追加可见错误条；**SSR 不发请求**。
- `web/src/styles/agent.css`：全部用现有令牌（未新增变量，闸门 0/0）。

**测试（24 条，编号接 Step 25 文档 §6）**：`api/tests/agent-{loop,router,tools,config-generator}.test.ts` 20 条 + `web/tests/agent-chat.test.ts` 4 条。全部离线（假 fetch / 假 llm / 假工具 / 假快照）。24 条用例在红阶段一条未改、全部由红转绿。

## 2. 验收复核（2026-12-17，亲手复跑）

| 闸门 | 结果 |
|---|---|
| `cd api && npm test` | **190 / 190**（既有 170 + 新增 20） |
| `cd web`（起 3001 等就绪后）`npm test` | **130 / 130**（既有 126 + 新增 4） |
| `cd api && npx tsc --noEmit` | exit 0 |
| `cd web && node src/styles/check-css-vars.mjs` | 未定义 0 / 未引用 0（扫描 13 文件） |
| `cd web && npm run build` | exit 0，CSS 18.98 kB / JS 247.16 kB |
| `cd skills/trend-compass && node --test tests/*.test.mjs` | 40 / 40（该目录无 `package.json`，规则本来如此） |

补充实测：

- **report 逐字一致**：手写脚本把 3 组样例（正常快照含 audit/命中、空 beacons、fallback 带 keyword）同时喂 `api report.ts` 与 `skill format.mjs`，输出 3/3 完全相等。
- **真机路由**：空 body → `400`（`{"error":"message required"}`）；带 message → `200 text/event-stream`，失败帧 `{"kind":"answer","text":"Agent 执行失败：AI 调用失败：HTTP 401"}` + `data: [DONE]`（`.env` 的 `SILICONFLOW_API_KEY` 无效，降级路径正确）。
- **页面**：CDP 真实视口 1280 / 390 下 `hasChat / hasAnchor / hasSection` 均 true，`scrollWidth === clientWidth`、超宽元素 0；截图核对侧栏新增「Agent 对话」、区块标题、输入条样式与其它板块一致。
- **改动边界**：`git status` / `git diff --stat` 确认既有文件只有 `main.ts`(+2)、`App.tsx`(+7)、`index.css`(+1) 与任务说明，既有测试、`skills/`、`package.json` 未动，零新依赖。

## 3. 偏差与拍板

| 事项 | 拍板 |
|---|---|
| skill 测试用 `node --test tests/*.test.mjs` 而非 `npm test` | **认可**。`skills/trend-compass/` 历来没有 `package.json`，口径如此 |
| 红阶段 `agent-tools` 第 19 条③「id 重复时 `collect` 已调用 1 次」隐含「查重必须在试抓之后」 | 已写入任务说明 §8 第 10 条，绿阶段按此实现 |
| 绿阶段允许改 `main.ts` / `App.tsx` / `index.css` | 已写入任务说明 §8 第 9 条（仅此三个既有文件 + 可新建清单） |
| 真实对话返回失败帧（key 无效） | 不算缺陷：失败路径按设计收尾。**真实 LLM 对话与 `add_source` 真实抓站仍未验证**，需换有效 key 后补 |

## 4. 遗留

- **真实对话未验**：`.env` 里 `SILICONFLOW_API_KEY` 当前无效（HTTP 401）。换有效 key 后建议真发一句「看看今天有什么热点」，观察多轮工具调用与最终答案是否合理；`add_source` 也应拿一个真实列表页跑一次闸门。
- `run_sweep` 的 `execute` 行为（无 runner / busy / 正常）没有单测覆盖（文档 §6.3 未要求，红绿阶段都没测到）；逻辑只走读核对过。
- `loop.ts` 判断 `typeof turn.finalAnswer === 'string'`：模型返回空串 `finalAnswer` 时会直接以空答案结束（`llm-client` 在无 content 无工具时正是返回 `{ finalAnswer: '' }`）。目前只是空答案而不是死循环，可接受，记一笔。
- 前端 `AgentChat` 的流式渲染只做「按帧追加」，没有自动滚动到底部；条目多时体验一般（后续 UI 迭代再说）。
