import type { AgentStep, AgentTool, LlmMessage, LlmTurn, ToolCall } from './types.js'

export interface LoopOptions {
  llm: (messages: LlmMessage[], tools: AgentTool[]) => Promise<LlmTurn>
  tools: AgentTool[]
  // 默认 5，防止死循环烧钱
  maxRounds?: number
  // SSE 逐帧推送用
  onStep?: (step: AgentStep) => void
}

const DEFAULT_MAX_ROUNDS = 5
// 工具结果回填给 LLM 与 SSE 帧的截断长度，防止一份长报告把上下文与首屏撑爆
const RESULT_TEXT_LIMIT = 500

const SYSTEM_PROMPT = [
  '你是「热点罗盘」的情报 Agent，负责三国圈热点（率土之滨官方更新、其他游戏、圈外热点）的采集与汇报。',
  '规则：',
  '1. 需要事实时先调用工具，不要凭记忆编造数据；一轮可以调多个工具。',
  '2. 工具返回 error 时，自己判断是重试、换工具还是直接向用户说明失败原因，不要假装成功。',
  '3. 已经有足够信息时直接给出中文最终答案，不要再调用工具。',
  '4. 最终答案要简明，不要输出 JSON 或代码块标记。',
].join('\n')

function summarize(result: unknown): string {
  const text = typeof result === 'string' ? result : JSON.stringify(result ?? null)
  const flat = text ?? ''
  return flat.length > RESULT_TEXT_LIMIT ? `${flat.slice(0, RESULT_TEXT_LIMIT)}…` : flat
}

// 工具白名单：只执行 options.tools 里的工具，未知名与执行异常都变成 error 结果
async function executeCall(call: ToolCall, tools: AgentTool[]): Promise<unknown> {
  const tool = tools.find((candidate) => candidate.name === call.name)
  if (!tool) return { error: `unknown tool: ${call.name}` }

  try {
    return await tool.execute(call.arguments)
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

// ReAct 循环：llm 与 tools 全注入，纯逻辑可测（零网络零 key）
export async function runAgentLoop(goal: string, options: LoopOptions): Promise<string> {
  const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS
  const messages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: goal },
  ]

  for (let round = 1; round <= maxRounds; round += 1) {
    const turn = await options.llm(messages, options.tools)

    // 给了最终答案就结束循环；空答案（含纯空格）不算答案，落到工具/文字分支继续
    if (typeof turn.finalAnswer === 'string' && turn.finalAnswer.trim() !== '') {
      options.onStep?.({ kind: 'answer', text: turn.finalAnswer })
      return turn.finalAnswer
    }

    const toolCalls = turn.toolCalls ?? []

    // 没有工具调用也没给最终答案：把这一轮的文字当答案，避免空转烧钱
    if (toolCalls.length === 0) {
      const answer = turn.content?.trim() ?? ''
      if (answer) {
        options.onStep?.({ kind: 'answer', text: answer })
        return answer
      }
      continue
    }

    // assistant 的 tool_calls 必须先进 messages，否则后面的 tool 结果对不上 tool_call_id
    messages.push({ role: 'assistant', content: turn.content, toolCalls })

    for (const call of toolCalls) {
      options.onStep?.({ kind: 'tool-call', text: `调用 ${call.name}`, toolName: call.name })
      // 单个工具失败不中断循环：错误进 messages，Agent 自己决定下一步
      const result = await executeCall(call, options.tools)
      options.onStep?.({ kind: 'tool-result', text: summarize(result), toolName: call.name })
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: JSON.stringify(result ?? null),
      })
    }
  }

  // 轮数用尽：追加一条提示再要一次总结，不再执行任何工具
  messages.push({ role: 'user', content: '轮数用尽，请基于以上结果直接总结，不要再调用工具。' })
  const finalTurn = await options.llm(messages, options.tools)
  const answer = finalTurn.finalAnswer ?? finalTurn.content ?? ''
  options.onStep?.({ kind: 'answer', text: answer })
  return answer
}
