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

- 不做记忆/偏好学习（Step 26）
- 不做定时自主巡检（Step 26）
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
| `api/src/modules/agent/types.ts` | `AgentTool`、`ToolCall`、`AgentStep` 等类型 |
| `api/src/modules/agent/tools/registry.ts` | 工具注册表：`getToolDefinitions()`（给 LLM 的 JSON schema）+ `executeTool(name, args)` |
| `api/src/modules/agent/tools/add-source.ts` | 工具 1 |
| `api/src/modules/agent/tools/run-sweep.ts` | 工具 2 |
| `api/src/modules/agent/tools/get-latest.ts` | 工具 3 |
| `api/src/modules/agent/tools/make-report.ts` | 工具 4 |
| `api/src/modules/agent/config-generator.ts` | 抓页面 HTML → 调 AI → 产出 `SourceConfig`（add_source 内部用） |
| `api/src/modules/agent/loop.ts` | ReAct 循环核心（可注入 LLM 客户端与工具执行器） |
| `api/src/modules/agent/router.ts` | `POST /api/agent/chat`，SSE 流式返回每一步 |
| `web/src/AgentChat.tsx` | 网页聊天框组件 |
| `web/src/agent-chat.ts` | 对话状态机纯函数（消息列表、步骤展开） |

测试文件（新增）：

- `api/tests/agent-loop.test.ts`
- `api/tests/agent-tools.test.ts`
- `api/tests/agent-config-generator.test.ts`
- `api/tests/agent-router.test.ts`
- `web/tests/agent-chat.test.ts`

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

> `make_report` 需要把 `skills/trend-compass/scripts/format.mjs` 的报告渲染逻辑抽成共享纯函数。**约束**：不许改动 skill 现有行为，抽函数后 skill 测试 40 条必须仍全绿；共享模块的字段口径与 skill 完全一致（不编造数据、日期精度规则照旧）。若抽取风险太大，可在 agent 内写一个精简版 report，但要在回报里说明差异。

### 4.3 config-generator（AI 生成源配置）

复用 `beaconaudit/client.ts` 的 fetch 模式（注入 `fetchFn` / `getConfig`，函数内读 env，超时 30 秒，非 2xx 降级）。

流程：
1. `fetch(url)` → `arrayBuffer()` → 依次尝试 `utf-8` / `gbk` 解码，取「可打印字符比例高」的那个
2. 截取前 20000 字符给 AI（防止 token 爆炸）
3. system prompt 要求：只输出 JSON，符合 Step 24 的 `SourceConfig` 字段，字段不许臆造——HTML 里看不到就留空；`kind` 只能是 `html-list`；必须给出 `itemSelector`（限定 Step 24 §5 的选择器子集）
4. `parseSourceConfigResponse()` 解析：纯 JSON 或 ```json 包裹；字段校验复用 Step 24 的 `validateSourceConfig`
5. 解析失败 / 校验失败 → 返回 `null` + 原因，**不抛异常**

> 测试全部注入假 fetch（假 HTML + 假 AI 响应），零网络、零 key。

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

- 入参：`{ message: string }`
- 走 `createTokenGuard`（写操作要口令）
- 响应：`text/event-stream`，每行一个 `AgentStep` 的 JSON（`data: {...}\n\n`），结束时 `data: [DONE]\n\n`
- 复用 flare 的 SSE 写法（setHeader + flushHeaders），**不动 flare 本身**

测试（agent-router.test.ts，注入假 loop）：
7. 无 header → 401
8. 有 header → 200，Content-Type 为 text/event-stream
9. 假 loop 调 onStep 三次 → 响应里有三帧 + `[DONE]`

### 6.2 网页聊天框

- `web/src/AgentChat.tsx`：独立组件，挂到 `App.tsx` 页面上（位置你定，建议底部或侧边）
- 输入框 + 发送按钮 + 消息列表；Agent 的每一步以小标签展示（`思考中` / `调用 add_source` / `工具返回` / `最终答案`）
- `web/src/agent-chat.ts`：纯函数状态机——`appendStep(state, step)`、`isRunning(state)`；测试打这里
- **不引 markdown 渲染库**：最终答案的 Markdown 用 `<pre>` 原样显示（或最简单的行内解析），别为了好看破零依赖

测试（web/tests/agent-chat.test.ts）：
10. 初始状态 isRunning=false
11. appendStep 后消息列表多一项
12. 收到 answer 步骤后 isRunning=false

---

## 7. 红阶段

### 7.1 占位文件（恒返回，测试红在断言）

- `registry.ts`：`getToolDefinitions()` 返回 `[]`，`executeTool()` 返回 `{ error: 'not implemented' }`
- 各工具文件：`execute()` 返回 `{}` 或 `null`
- `config-generator.ts`：`generateSourceConfig()` 返回 `null`
- `loop.ts`：`runAgentLoop()` 返回空字符串，**不调 onStep**
- `router.ts`：`agentRouter` 是个空 Router
- `AgentChat.tsx` / `agent-chat.ts`：状态机恒返回初始值，组件渲染空

占位要保证测试红在 `ERR_ASSERTION`，不能 `ERR_MODULE_NOT_FOUND` / `TypeError`。

### 7.2 基线

- api：Step 24 完成后的数量（应为 170）+ 本步 12 条 = 182
- web：120 + 3 条 = 123
- skill：40 条不受影响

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

---

## 9. 交付回报格式

1. api / web / skill 三端测试 pass/fail 数字
2. 新增测试文件的用例名清单
3. `loop.ts` 完整源码（这是核心，我要逐行读）
4. `registry.ts` 的工具定义原文（四个工具的 schema）
5. `main.ts` 的 diff（确认只加了一行 `app.use`）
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

验收通过 → 写 `specs/Step25-说明.md` → 更新路线锚点 → 等你发话提交。Step 26（记忆 + 自主巡检）另开任务说明。
