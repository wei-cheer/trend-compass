// Agent 工具层与循环层共用的类型（纯类型，无运行时值）

export interface AgentTool {
  name: string
  // 给 LLM 看，写清楚什么时候该调
  description: string
  // JSON Schema（OpenAI function calling 格式）
  inputSchema: {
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

// 循环层与 LLM 客户端之间的消息形状（测试里的假 LLM 也按这个组装/返回）
export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content?: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string }

export interface LlmTurn {
  // 可选文字
  content?: string
  // 本轮要调的 0..N 个工具
  toolCalls?: ToolCall[]
  // 给了即结束循环
  finalAnswer?: string
}
