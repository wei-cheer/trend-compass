# Step 25 任务说明：Agent 核心闭环（工具层 + ReAct 循环 + 网页对话）

> 分工：本 AI 出方案与验收，Trae 写代码。红 → 绿分离，人工放行后才做绿阶段。
> **前置依赖：Step 24 必须已完成并验收**（源配置化 + 试跑闸门），本步的 `add_source` 工具直接消费 Step 24 的配置格式与 `judgeProbeResult()`。
> 零新增第三方依赖——不引 LangChain / OpenAI SDK，只用原生 `fetch`。

---

## 1. 目标与边界

### 要做什么

把项目从「人点按钮的工具」变成「Agent」：网页上有个聊天框，你说一句「看看今天有什么热点，挑重要的」，Agent 自己决定调哪个工具、跑几轮、最后给你答案。

### 本步范围（核心四件工具）

| 工具 | 能力 | 依赖 |
|---|---|---|
| `add_source` | 给一个网址，抓页面 → AI 生成源配置 → 试跑闸门 → 保存 | Step 24 配置 + `judgeProbeResult` |
| `run_sweep` | 触发一轮巡检 | 现有 `POST /api/sweep/run` 逻辑 |
| `get_latest` | 读最近一份巡检快照 | 现有 sweep store |
| `make_report` | 把快照渲染成中文 Markdown 简报 | 复用 skill 的 `format.mjs` 逻辑（抽成共享纯函数） |

### 不做

- 不做记忆/偏好学习（后续步骤）
- 不做定时自主巡检（后续步骤）
- 不做全量工具化（关键词管理、AI 审核等暂不包进来）
- 不引任何 agent 框架
- 不改口令体系：对话接口是写操作，沿用 `x-admin-token`

---

## 2. 架构分层

```
网页聊天框
   │ POST /api/agent/chat（SSE 流式）
   ▼
Agent 循环层（agent/loop.ts）
   │ 每轮：组装 messages → 调 LLM（带 tools 定义）→ 解析 tool_calls
   │      → 执行工具 → 把结果塞回 messages → 下一轮
   ▼
工具层（agent/tools/*.ts）
   ├── add_source    → Step 24 generic-source + validation + source-store
   ├── run_sweep     → 现有 sweep runner
   ├── get_latest    → 现有 sweep store
   └── make_report   → 抽出的 report 纯函数
```

**关键**：循环层只认「工具注册表」，不认识具体业务模块。加新工具 = 往注册表塞一项，循环代码不动。

---

## 3. 新增文件清单

| 文件 | 作用 |
|---|---|
| `api/src/modules/agent/types.ts` | `AgentTool`、`ToolCall`、`AgentStep`、`LlmMessage`、`LlmTurn` 等类型 |
| `api/src/modules/agent/tools/registry.ts` | 工具注册表：`getTools()`、`getToolDefinitions()`（给 LLM 的 JSON schema）、`executeTool(name, args)` |
| `api/src/modules/agent/tools/add-source.ts` | 工具 1（工厂 `createAddSourceTool`） |
| `api/src/modules/agent/tools/run-sweep.ts` | 工具 2（工厂 `createRunSweepTool`） |
| `api/src/modules/agent/tools/get-latest.ts` | 工具 3（工厂 `createGetLatestTool`） |
| `api/src/modules/agent/tools/make-report.ts` | 工具 4（工厂 `createMakeReportTool`） |
| `api/src/modules/agent/config-generator.ts` | 抓页面 HTML → 调 AI → 产出 `SourceConfig`（add_source 内部用） |
| `api/src/modules/agent/llm-client.ts` | 真实 LLM 客户端（OpenAI 兼容 chat/completions，带 tools 定义；函数内读 env） |
| `api/src/modules/agent/report.ts` | Markdown 简报纯函数（与 `skills/trend-compass/scripts/format.mjs` 同口径的 API 侧实现） |
| `api/src/modules/agent/snapshot.ts` | `readLatestSnapshot()`：按当前 sweep 模式读最近快照（与 `/api/sweep/latest` 同逻辑） |
| `api/src/modules/agent/loop.ts` | ReAct 循环核心（可注入 LLM 客户端与工具执行器） |
| `api/src/modules/agent/router.ts` | `POST /api/agent/chat`，SSE 流式返回每一步 |
| `web/src/AgentChat.tsx` | 网页聊天框组件 |
| `web/src/agent-chat.ts` | 对话状态机纯函数（消息列表、步骤展开） |
| `web/src/styles/agent.css` | 聊天框样式（在 `web/src/index.css` 的 `responsive.css` 之前补一行 `@import`） |

测试文件（新增，共 24 条：api 20 + web 4）：

- `api/tests/agent-loop.test.ts`（6 条）
- `api/tests/agent-router.test.ts`（3 条）
- `api/tests/agent-tools.test.ts`（6 条）
- `api/tests/agent-config-generator.test.ts`（5 条）
- `web/tests/agent-chat.test.ts`（4 条）

> 修正记录（2026-12-17）：Step 28 增加了 `app-shell.test.tsx`（+3），Step 29 增加了 `step29-layout.test.tsx`（+3），web 现有基线是 **126** 不是 123；本步测试条数全部补全（原文档漏了 tools 与 config-generator 的用例、以及聊天框挂载的钩子测试）。

---

## 4. 工具层规格

### 4.1 类型（types.ts）

```ts
export interface AgentTool {
  name: string
  description: string          // 给 LLM 看，写清楚什么时候该调
  inputSchema: {               // JSON Schema（OpenAI function calling 格式）
    type: 'object'
    properties: Record<string, { type: string; description: string; enum?: string[] }>
    required: string[]
  }
  execute(args: Record<string, unknown>): Promise<unknown>
}

export interface ToolCall {
  id: string
  name: string
  arguments: Record<string, unknown>
}

export interface AgentStep {
  kind: 'thinking' | 'tool-call' | 'tool-result' | 'answer'
  text: string
  toolName?: string
}

// 循环层与 LLM 客户端之间的消息形状（测试里假 LLM 也按这个组装/返回）
export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content?: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string }

export interface LlmTurn {
  content?: string        // 可选文字
  toolCalls?: ToolCall[]  // 本轮要调的 0..N 个工具
  finalAnswer?: string    // 给了即结束循环
}
```

### 4.2 四个工具的 schema 与行为

**`add_source`**
- 入参：`{ url: string, hint?: string }`
- 行为：调 `config-generator` 抓页面 + AI 生成配置 → 用生成的配置真抓一次 → 丢给 Step 24 的 `judgeProbeResult()` → `ok` 才写入 source-store，否则返回失败原因（**不写配置**）
- 约束（Step 24 验收裁决带入）：① 生成的配置必须显式含 `name`、`enabled: true`（`validateSourceConfig` 从严，不补默认值）；② 写入前检查 `id` 在现有配置中唯一，重复直接返回失败原因；③ Step 24 的 `loadSourceConfigs()` 不做校验，非法配置只能靠 `add_source` 闸门拦住。
- 返回：`{ saved: boolean, config?: SourceConfig, sample?: Beacon[], reasons?: string[] }`

**`run_sweep`**
- 入参：`{}`（或可选 `force`）
- 行为：调现有 sweep runner 跑一轮；若已有巡检在跑，返回 `busy: true` 而不是报错
- 返回：`{ ok: boolean, beacons: number, matches: number, busy?: boolean }`

**`get_latest`**
- 入参：`{}`
- 行为：读最近快照，返回摘要（条数、时间、前 N 条标题），不要把整个快照塞给 LLM 浪费 token
- 返回：`{ sweptAt: string, beaconCount: number, titles: string[], topMatches: string[] }`

**`make_report`**
- 入参：`{ limit?: number }`
- 行为：读快照 → 调共享 report 纯函数 → 返回 Markdown
- 返回：`{ markdown: string }`

> `make_report` 的报告渲染：**不改 `skills/trend-compass/scripts/format.mjs`**——api 的 `tsconfig.json` 设了 `rootDir: "src"`，跨目录 import 会破坏 `npm run build`。做法是在 `api/src/modules/agent/report.ts` 放一份与 skill `formatReport` **输出逐字一致**的纯函数（标题、生成时间格式、日期精度规则、数据来源、命中、AI 判定、结尾统计全部照抄），skill 文件与它的 40 条测试一字不动。字段口径与 skill 完全一致（不编造数据）；`make_report` 构造的输入固定为 `{ mode: 'api', fetchedAt: snapshot.sweptAt, beacons, matches, audits, model: snapshot.model, status: snapshot.status }`。

### 4.3 导出签名锁定（红阶段按此建占位与测试，名字/参数/返回形状不许改）

```ts
// tools/add-source.ts
export interface AddSourceDeps {
  generate?: (url: string, hint?: string) => Promise<{ config: SourceConfig | null; reasons: string[] }>
  collect?: (config: SourceConfig) => Promise<Beacon[]>
  loadConfigs?: () => Promise<SourceConfig[]>
  saveConfigs?: (configs: SourceConfig[]) => Promise<void>
}
export function createAddSourceTool(deps?: AddSourceDeps): AgentTool

// tools/run-sweep.ts
export function createRunSweepTool(getRunner?: () => SweepRunner | null): AgentTool

// tools/get-latest.ts
export function createGetLatestTool(readSnapshot?: () => SweepSnapshot | null): AgentTool

// tools/make-report.ts
export function createMakeReportTool(readSnapshot?: () => SweepSnapshot | null): AgentTool

// tools/registry.ts
export function getTools(): AgentTool[]                 // 顺序固定：add_source、run_sweep、get_latest、make_report
export function getToolDefinitions(): Array<Pick<AgentTool, 'name' | 'description' | 'inputSchema'>>
export async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown>

// snapshot.ts
export function readLatestSnapshot(): SweepSnapshot | null

// config-generator.ts
export interface GenerateConfigOptions {
  fetchFn?: typeof fetch
  llm?: (system: string, user: string) => Promise<string>   // 注入假 AI；默认走 OpenAI 兼容 chat/completions（函数内读 env）
}
export async function generateSourceConfig(url: string, options?: GenerateConfigOptions): Promise<{ config: SourceConfig | null; reasons: string[] }>

// llm-client.ts
export interface LlmConfig { apiKey: string; baseUrl: string; model: string }
export function readLlmConfigFromEnv(): LlmConfig
export function createLlmClient(options?: { fetchFn?: typeof fetch; getConfig?: () => LlmConfig }):
  (messages: LlmMessage[], tools: AgentTool[]) => Promise<LlmTurn>

// report.ts
export function formatReport(result: unknown): string

// loop.ts
export interface LoopOptions {
  llm: (messages: LlmMessage[], tools: AgentTool[]) => Promise<LlmTurn>
  tools: AgentTool[]
  maxRounds?: number
  onStep?: (step: AgentStep) => void
}
export async function runAgentLoop(goal: string, options: LoopOptions): Promise<string>

// router.ts
export type AgentLoopRunner = (goal: string, onStep: (step: AgentStep) => void) => Promise<string>
export function createAgentRouter(runner?: AgentLoopRunner): Router   // 不传 = 真实实现（真实 llm-client + getTools()）
export const agentRouter: Router
```

工具返回形状：

- `add_source`：`{ saved: boolean, config?: SourceConfig, sample?: Beacon[], reasons?: string[] }`；生成失败/校验未过/probe 未过/id 重复均 `saved: false` + 非空 `reasons`，且**不调用 saveConfigs**。`sample` 为实际抓到的前 3 条。
- `run_sweep`：`{ ok: boolean, beacons: number, matches: number, busy?: boolean, reasons?: string[] }`；runner 不存在或 `isRunning()` 为 true 时返回 `ok:false`（后者带 `busy:true`），不抛异常。
- `get_latest`：`{ sweptAt: string, beaconCount: number, titles: string[], topMatches: string[] }`；无快照为 `{ sweptAt: '', beaconCount: 0, titles: [], topMatches: [] }`；`titles` 取快照顺序前 10 条标题，`topMatches` 取去重命中词前 10 个；**不返回完整 beacons/matches/audits**。
- `make_report`：`{ markdown: string }`；无快照 `markdown` 为空串；入参 `limit` 给定时只带前 N 条（按快照顺序）及其对应的 match/audit。
- `executeTool` 未知名：返回 `{ error: 'unknown tool: <name>' }`，不抛异常。

### 4.4 config-generator（AI 生成源配置）

复用 `beaconaudit/client.ts` 的 fetch 模式（注入 `fetchFn` / `getConfig`，函数内读 env，超时 30 秒，非 2xx 降级）。

流程：
1. `fetch(url)` → `arrayBuffer()` → 依次尝试 `utf-8` / `gbk` 解码，取「可打印字符比例高」的那个
2. 截取前 20000 字符给 AI（防止 token 爆炸）
3. system prompt 要求：只输出 JSON，符合 Step 24 的 `SourceConfig` 字段，字段不许臆造——HTML 里看不到就留空；`kind` 只能是 `html-list`；必须给出 `itemSelector`（限定 Step 24 §5 的选择器子集）
4. `parseSourceConfigResponse()` 解析：纯 JSON 或 ```json 包裹（` ``` ` 围栏要去掉）；字段校验复用 Step 24 的 `validateSourceConfig`，并额外要求 `kind === 'html-list'`
5. 解析失败 / 校验失败 / 抓取失败（非 2xx、网络错、超时）→ 返回 `{ config: null, reasons: [...非空...] }`，**不抛异常**
6. 默认 `llm`（未注入时）：OpenAI 兼容 `chat/completions`，函数内读 `SILICONFLOW_API_KEY` / `AI_BASE_URL` / `AI_MODEL`（与 `beaconaudit/client.ts` 同一套 env、同一个 30 秒超时）；没配 key 不发请求，直接走第 5 条返回失败原因
7. 生成的配置若缺少 `id`，按 `url` 主机名生成一个稳定 id；`name` / `enabled: true` 必须由 AI 显式产出，**解析层不替 AI 补 `name`/`enabled`**（Step 24 裁决：校验从严）

> 测试全部注入假 fetch（假 HTML）与假 `llm`（假 AI 响应），零网络、零 key。

---

## 5. ReAct 循环（loop.ts）—— 本项目技术核心

### 5.1 签名（必须可注入，方便离线测试）

```ts
export interface LoopOptions {
  llm: (messages: LlmMessage[], tools: AgentTool[]) => Promise<LlmTurn>
  tools: AgentTool[]
  maxRounds?: number       // 默认 5
  onStep?: (step: AgentStep) => void   // SSE 逐帧推送用
}

export async function runAgentLoop(goal: string, options: LoopOptions): Promise<string>
```

### 5.2 循环逻辑

```
messages = [system(带工具使用说明), user(goal)]
for round in 1..maxRounds:
    turn = await llm(messages, tools)
    if turn.finalAnswer:  onStep(answer); return finalAnswer
    for call of turn.toolCalls:
        onStep(tool-call)
        result = await tools[call.name].execute(call.arguments)   // 单个失败不中断
        onStep(tool-result)
        messages.push(assistant 的 tool_call + tool 的 result)
messages.push(提示「轮数用尽，请总结」)
再调一次 llm，拿 finalAnswer
```

### 5.3 硬性要求

1. **单工具失败不中断循环**：`execute` 抛错就把它变成 `{ error: message }` 塞回 messages，Agent 自己决定重试还是换路
2. **轮数上限**：默认 5，防止死循环烧钱
3. **工具白名单**：只执行注册表中的工具。LLM 编造的工具名 → 返回 `unknown tool` 错误塞回，**绝不执行任意代码**
4. **纯逻辑可测**：`llm` 与 `tools` 全注入，测试里用假 LLM + 假工具，零网络零 key
5. `onStep` 每步都调，SSE 靠它推流

### 5.4 测试清单（agent-loop.test.ts）

1. 假 LLM 第一轮就给 finalAnswer → 循环只跑 1 轮，返回答案
2. 假 LLM 第一轮调 `get_latest`、第二轮给答案 → 工具被执行一次，onStep 收到 tool-call + tool-result + answer
3. 工具抛错 → 循环不中断，错误进 messages，第二轮照常给答案
4. LLM 编造工具名 → 不执行，返回 unknown tool 错误，循环能收敛
5. 达到 maxRounds 仍无答案 → 触发「总结」兜底，返回非空字符串
6. 连续多轮工具调用（3 轮）→ 顺序正确，onStep 帧数 = 调用数 × 2 + 1

---

## 6. API 与网页

### 6.1 `POST /api/agent/chat`

- 入参：`{ message: string }`；缺失或空串在写 SSE 头之前返回 `400 { error: 'message required' }`
- 走 `createTokenGuard`（写操作要口令）。**守卫由 `main.ts` 全局挂载**，`router.ts` 自己不挂守卫；测试里用 `express()` + `express.json()` + `createTokenGuard('test-token')` + `createAgentRouter(fakeRunner)` 拼一个 app 来验 401/200
- 响应：`text/event-stream`，每行一个 `AgentStep` 的 JSON（`data: {...}\n\n`），结束时 `data: [DONE]\n\n`
- 复用 flare 的 SSE 写法（setHeader + flushHeaders），**不动 flare 本身**；`runner` 抛错时写一帧 `{"kind":"answer","text":"Agent 执行失败：<原因>"}` 再发 `[DONE]`，不让连接挂起
- 默认（不传 `runner`）在请求到来时才构造真实依赖：`runAgentLoop(message, { llm: createLlmClient(), tools: getTools(), onStep })`；env 必须延迟到调用时读（`main.ts` 的 `dotenv.config()` 在模块体之后才执行）

测试（agent-router.test.ts，注入假 loop）：
7. 无 header → 401
8. 有 header → 200，Content-Type 为 text/event-stream
9. 假 loop 调 onStep 三次 → 响应里有三帧 + `[DONE]`

### 6.2 网页聊天框

- `web/src/agent-chat.ts`（纯函数状态机，红阶段先建）：
  ```ts
  export type AgentStepKind = 'thinking' | 'tool-call' | 'tool-result' | 'answer'
  export interface AgentStep { kind: AgentStepKind; text: string; toolName?: string }
  export interface AgentChatEntry { role: 'user' | 'agent'; kind?: AgentStepKind; text: string; toolName?: string }
  export interface AgentChatState { running: boolean; entries: AgentChatEntry[] }
  export function createAgentChatState(): AgentChatState            // { running: false, entries: [] }
  export function appendUserMessage(state: AgentChatState, text: string): AgentChatState  // 追加 role:'user' 一项，running 置 true
  export function appendStep(state: AgentChatState, step: AgentStep): AgentChatState      // 追加 role:'agent' 一项；step.kind === 'answer' 时 running 置 false
  export function isRunning(state: AgentChatState): boolean
  ```
  全部返回新对象，不改入参（纯函数）。
- `web/src/AgentChat.tsx`：独立组件，根元素 `class="agent-chat"`；输入框 + 发送按钮 + 条目列表；Agent 每一步用小标签展示（`思考` / `调用 <toolName>` / `工具返回` / `最终答案`），最终答案用 `<pre>` 原样显示（**不引 markdown 库**）。提交时用 `apiFetch('/api/agent/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) })`（复用 `api-token.ts`，401 自动走口令重试），读 `res.body` 的流按 `\n\n` 切帧、剥 `data: ` 前缀、遇到 `[DONE]` 结束；非 200 或流读失败时追加一条 `role:'agent'` 的错误文字，别静默。**SSR 渲染（renderToString）时不许发请求**（只在 submit 事件里 fetch）。
- 挂载（绿阶段）：`App.tsx` 内容区新增一个 `div.compass__section` `id="section-agent"` 包 `<AgentChat />`（放在 `section-terms` 之后），侧栏 `nav.compass__nav` 在三个旧锚点后追加一个 `<a className="compass__nav-item" href="#section-agent">Agent 对话</a>`；原有类名、hooks、传参不动。样式写 `web/src/styles/agent.css`，在 `web/src/index.css` 的 `responsive.css` 之前补 `@import './styles/agent.css';`；全部使用现有令牌，闸门最终仍要未定义 0 / 未引用 0。

测试（web/tests/agent-chat.test.ts，4 条）：
10. `createAgentChatState()` 出来 `isRunning` 为 false、`entries` 为空数组
11. `appendStep` 后 `entries` 多一项，且入参 state 没被改动（纯函数）
12. `appendUserMessage(state, '...')` 后 `isRunning` 为 true；再 `appendStep(state, { kind: 'answer', text: '...' })` 后 `isRunning` 为 false
13. `renderToString(<App />)` 含 `class="agent-chat"`、`href="#section-agent"` 与 `id="section-agent"`（红阶段 App 尚未挂载，此条应为红；绿阶段挂上转绿）

### 6.3 工具层与生成器测试清单

**agent-tools.test.ts（6 条，编号接上）**

14. `getToolDefinitions()` 返回 4 个工具，`name` 依次为 `add_source` / `run_sweep` / `get_latest` / `make_report`；每个都有非空 `description`、`inputSchema.type === 'object'`、`Array.isArray(inputSchema.required)`；`add_source` 的 `required` 含 `'url'`，且定义里没有 `execute` 字段（工具定义不发给 LLM 函数）
15. `executeTool('not_a_tool', {})` 返回 `{ error: ... }` 且 `error` 文本包含 `unknown tool`（不能只断言 truthy，否则占位阶段会假绿），不抛异常
16. `get_latest`：注入假快照（2 条 beacon、1 条 match）→ `beaconCount === 2`、`titles` 是两条标题、`topMatches` 含命中词；返回值里**没有** `beacons` / `matches` / `audits` 完整数组字段
17. `make_report`：注入同一假快照 → `markdown` 含 `# 烽火 · 热点罗盘报告`、`共 2 条热点`、`数据来源：后端快照`
18. `add_source` 成功路径：假 generate 返回通过校验的 config（id 唯一）、假 collect 返回 2 条合法 beacon、假 loadConfigs 返回 `[]`、假 saveConfigs 记录入参 → `saved === true`、`config` 回传、`saveConfigs` 恰好调用 1 次且入参里包含新 config
19. `add_source` 失败路径（三种情况各断言一次）：① 假 collect 返回空数组 → `saved === false`、`reasons` 非空、`saveConfigs` 未被调用；② 假 generate 返回 `{ config: null, reasons: ['...'] }` → 同上；③ 假 loadConfigs 返回已有同 id 配置 → `saved === false`、`reasons` 非空、`saveConfigs` 未被调用

**agent-config-generator.test.ts（5 条）**

20. 假 fetch 返回 UTF-8 的 HTML、假 `llm` 返回纯 JSON 配置 → `config` 非空且 `validateSourceConfig(config)` 为 true、`config.kind === 'html-list'`、`config.name` 非空、`config.enabled === true`
21. 假 `llm` 返回用 ```` ```json ... ``` ```` 包裹的配置 → 同样能解析成功
22. 假 `llm` 返回非 JSON 文本 → `{ config: null, reasons }` 且 `reasons.length > 0`，不抛异常
23. 假 `llm` 返回合法 JSON 但缺 `itemSelector`（或 `kind: 'json-api'`）→ 校验不过 → `config === null`、`reasons` 非空
24. 假 fetch 返回 `{ ok: false, status: 500 }` → `{ config: null, reasons }` 且 `reasons.length > 0`，不抛异常

---

## 7. 红阶段

### 7.1 占位文件（恒返回，测试红在断言；**文件路径与导出名严格照 §4.3**）

- `types.ts`：类型只有定义，无运行时值
- `tools/registry.ts`：`getTools()` 返回 `[]`，`getToolDefinitions()` 返回 `[]`，`executeTool()` 返回 `{ error: 'not implemented' }`
- 四个工具文件：工厂函数返回一个 `AgentTool`，`execute()` 返回 `{}`（`get_latest` 返回 `{}` 即可，测试断言会红在字段缺失）
- `snapshot.ts`：`readLatestSnapshot()` 返回 `null`
- `config-generator.ts`：`generateSourceConfig()` 返回 `{ config: null, reasons: [] }`（`reasons` 为空 → 失败类测试红在断言）
- `llm-client.ts`：`createLlmClient()` 返回 `async () => ({ finalAnswer: '' })`；`readLlmConfigFromEnv()` 返回 `{ apiKey: '', baseUrl: '', model: '' }`
- `report.ts`：`formatReport()` 返回 `''`
- `loop.ts`：`runAgentLoop()` 返回空字符串，**不调 onStep**
- `router.ts`：`createAgentRouter()` 返回一个空 `Router()`；`agentRouter = createAgentRouter()`
- `web/src/agent-chat.ts`：`createAgentChatState()` 返回 `{ running: false, entries: [] }`；`appendUserMessage` / `appendStep` 原样返回入参；`isRunning` 返回 `false`
- `web/src/AgentChat.tsx`：默认导出渲染 `null` 的组件（先不挂到 `App.tsx`）
- 红阶段**不动** `App.tsx`、`main.ts`、`index.css`、api/web 任何既有文件

占位要保证测试红在 `ERR_ASSERTION`，不能 `ERR_MODULE_NOT_FOUND` / `TypeError`。特别注意第 19 条（add_source 失败路径）：占位若返回 `{ saved: false }` 但 `saveConfigs` 断言可能因为 `saved === false` 就通过——所以第 19 条必须先断言「拿到了 reasons 非空」并「假 generate/collect 被调用过」，确保占位阶段确实是红的；第 18 条（成功路径）在占位阶段必红。第 10 条（初始状态）在占位阶段本来就绿，**允许**（与 §7.2 的预期红数核对应为 20 api 红，其中 `agent-tools` 的 14~19 全红、`config-generator` 20~24 全红、`loop` 1~6 全红、`router` 7~9 全红；web 10~13 中 10、11、12 全红？—— 见下）。

> **红数口径（预期，对不上就停手回报）**
> - api 新增 20 条：**红 19 / 绿 1**。唯一的绿是 router 第 7 条（401）——它由测试自己挂的 `createTokenGuard` 返回，占位阶段就成立；第 8、9 条因空 Router 返回 404 应为红。loop 6 条、tools 6 条、config-generator 5 条全红。
> - web 新增 4 条：**红 3 / 绿 1**。绿的是第 10 条（`createAgentChatState()` 的初值本来就是占位返回的形状）；第 11、12 条因占位原样返回入参而红，第 13 条因 App 未挂载而红。
> - 合计：api 190 条里 19 fail / 171 pass；web 130 条里 3 fail / 127 pass（web 跑前要先起 3001、等端口、跑完停掉）。实际数字以运行输出为准；与上述口径不一致就停下核对，别改测试去迁就占位。

### 7.2 基线

- api：现有 **170** + 本步 **20** 条 = **190**（loop 6 + router 3 + tools 6 + config-generator 5）
- web：现有 **126** + 本步 **4** 条 = **130**
- skill：40 条不受影响（本步不改 `skills/` 任何文件）

---

## 8. 绿阶段硬约束

1. **不许改任何既有测试**（断言 + fixture）；新实现要满足既有断言
2. 零新增 npm 依赖——不许引 LangChain / OpenAI SDK / markdown 渲染库 / cheerio
3. 测试全部离线：假 fetch、假 LLM、假工具；不许真调 AI、不许真发网络请求
4. `loop.ts` 的 `llm` 与 `tools` 必须可注入——这是整个设计可测的前提，别写成直接 import 真实 client
5. AI 生成配置必须过 Step 24 的 `judgeProbeResult()` 闸门才准保存
6. 工具白名单严格：LLM 返回的工具名不在注册表里 → 拒绝执行
7. SSE 帧格式统一：`data: <JSON>\n\n`，结束帧 `data: [DONE]\n\n`
8. `main.ts` 挂载 `/api/agent`，但**不改**任何既有路由与中间件（CORS、口令守卫、静态托管都不许动）
9. **绿阶段允许改动的既有文件仅限三个**（其余既有源码、既有测试、`skills/` 一律不动）：
   - `api/src/main.ts`：只加 `import { agentRouter } from './modules/agent/router.js'` 和一行 `app.use('/api/agent', agentRouter)`，放在既有路由挂载同一区段，既有中间件与路由一行不动
   - `web/src/App.tsx`：只做 §6.2 的挂载（`import AgentChat`、侧栏 `nav.compass__nav` 末尾追加 `href="#section-agent"` 的 `a.compass__nav-item`、内容区 `section-terms` 之后追加 `div.compass__section#section-agent` 包 `<AgentChat />`）；hooks、解构、传参、既有 DOM 不动
   - `web/src/index.css`：只在 `responsive.css` 之前补一行 `@import './styles/agent.css';`
   新建文件允许：`web/src/styles/agent.css`、`specs/Step25-说明.md`（以及 §3 清单里尚未建的文件）
10. `add_source` 内部顺序固定：`generate` → `collect` 试抓 → `judgeProbeResult()` 闸门 → `id` 查重 → `saveConfigs`；测试第 19 条③会断言「id 重复时 `collect` 已被调用 1 次」，所以查重必须在试抓之后，不要提前返回

---

## 9. 交付回报格式

1. api / web / skill 三端测试 pass/fail 数字
2. 新增测试文件的用例名清单
3. `loop.ts` 完整源码（这是核心，我要逐行读）
4. `registry.ts` 的工具定义原文（四个工具的 schema）
5. `main.ts` 的 diff（只允许新增 `import { agentRouter } from './modules/agent/router.js'` 和一行 `app.use('/api/agent', agentRouter)`，既有中间件与路由一行不动）
6. 一次真实的 Agent 对话记录：你用假 LLM 或真实 key 跑一句「看看今天有什么热点」，贴出每一步 onStep 的输出
7. 确认：没有引入任何新 npm 依赖（贴 package.json 的 dependencies 段）

**不许提交、不许推送**，等人工验收。

---

## 10. 人工验收（我这边会做）

- 亲手跑三端全量测试
- 逐行读 `loop.ts`：重点看工具失败处理、白名单、轮数上限、上下文拼接
- 起服务，浏览器真发一句对话，看 SSE 每帧是否正常、最终答案是否合理
- 实测 `add_source` 工具：给一个真实网址，看 AI 生成的配置能不能过闸门、存进去的源能不能真抓到东西
- 确认零新依赖、既有测试一字未改

验收通过 → 写 `specs/Step25-说明.md` → 更新路线锚点 → 等你发话提交。记忆/调度等能力另开任务说明（步骤号以当时路线为准，Step 26 已用于 App 解耦）。
