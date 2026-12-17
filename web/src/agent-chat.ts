export type AgentStepKind = 'thinking' | 'tool-call' | 'tool-result' | 'answer'

export interface AgentStep {
  kind: AgentStepKind
  text: string
  toolName?: string
}

export interface AgentChatEntry {
  role: 'user' | 'agent'
  kind?: AgentStepKind
  text: string
  toolName?: string
}

export interface AgentChatState {
  running: boolean
  entries: AgentChatEntry[]
}

// 全部返回新对象，不改入参：React 里直接 setState 即可，也便于离线测试

export function createAgentChatState(): AgentChatState {
  return { running: false, entries: [] }
}

export function appendUserMessage(state: AgentChatState, text: string): AgentChatState {
  return {
    running: true,
    entries: [...state.entries, { role: 'user', text }],
  }
}

export function appendStep(state: AgentChatState, step: AgentStep): AgentChatState {
  const entry: AgentChatEntry = {
    role: 'agent',
    kind: step.kind,
    text: step.text,
    ...(step.toolName ? { toolName: step.toolName } : {}),
  }

  return {
    // 收到最终答案就收工；其它步骤不影响运行态
    running: step.kind === 'answer' ? false : state.running,
    entries: [...state.entries, entry],
  }
}

export function isRunning(state: AgentChatState): boolean {
  return state.running
}
