import type { AgentTool, LlmMessage, LlmTurn, ToolCall } from './types.js'

export interface LlmConfig {
  apiKey: string
  baseUrl: string
  model: string
}

const TIMEOUT_MS = 30_000
const DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1'
const DEFAULT_MODEL = 'Qwen/Qwen2.5-7B-Instruct'

// 必须在函数内读 env：main.ts 的 dotenv.config() 在模块体执行，子模块顶层先跑完会拿到 undefined
export function readLlmConfigFromEnv(): LlmConfig {
  return {
    apiKey: process.env.SILICONFLOW_API_KEY?.trim() ?? '',
    baseUrl: (process.env.AI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/, ''),
    model: process.env.AI_MODEL?.trim() || DEFAULT_MODEL,
  }
}

interface ChatToolCall {
  id?: string
  type?: string
  function?: { name?: string; arguments?: string }
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string
  tool_calls?: ChatToolCall[]
  tool_call_id?: string
  name?: string
}

interface ChatResponse {
  choices?: Array<{ message?: { content?: unknown; tool_calls?: ChatToolCall[] } }>
}

// 内部 LlmMessage → OpenAI chat/completions 的 messages
function toChatMessages(messages: LlmMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (message.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: message.toolCallId,
        name: message.name,
        content: message.content,
      }
    }

    if (message.role === 'assistant') {
      const chat: ChatMessage = { role: 'assistant', content: message.content ?? '' }
      if (message.toolCalls && message.toolCalls.length > 0) {
        chat.tool_calls = message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        }))
      }
      return chat
    }

    return { role: message.role, content: message.content }
  })
}

function toChatTools(tools: AgentTool[]) {
  return tools.map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }))
}

// 模型偶尔会返回坏 JSON 的 arguments：当空对象，让工具自己报参数错误
function parseArguments(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {}

  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return {}
  } catch {
    return {}
  }
}

export function createLlmClient(options?: {
  fetchFn?: typeof fetch
  getConfig?: () => LlmConfig
}): (messages: LlmMessage[], tools: AgentTool[]) => Promise<LlmTurn> {
  const fetchFn = options?.fetchFn ?? fetch
  const getConfig = options?.getConfig ?? readLlmConfigFromEnv

  return async (messages, tools) => {
    const config = getConfig()
    // 没配 key 直接抛：router 会把它变成一帧“Agent 执行失败”，不会静默空转
    if (!config.apiKey) throw new Error('未配置 SILICONFLOW_API_KEY，无法调用 AI')

    const response = await fetchFn(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: toChatMessages(messages),
        tools: toChatTools(tools),
        tool_choice: 'auto',
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) throw new Error(`AI 调用失败：HTTP ${response.status}`)

    const data = (await response.json()) as ChatResponse
    const message = data.choices?.[0]?.message
    const content = typeof message?.content === 'string' ? message.content : ''

    const toolCalls: ToolCall[] = (message?.tool_calls ?? []).flatMap((call, index) => {
      const name = call.function?.name
      if (!name) return []
      return [
        {
          id: call.id ?? `call-${index}`,
          name,
          arguments: parseArguments(call.function?.arguments),
        },
      ]
    })

    // 这一轮要调工具：把 content 一起带回去，循环层会拼进 assistant 消息
    if (toolCalls.length > 0) return { content, toolCalls }

    return { finalAnswer: content }
  }
}
