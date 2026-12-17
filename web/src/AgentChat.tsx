import { useState } from 'react'
import type { FormEvent } from 'react'
import { AdminTokenError, apiFetch } from './api-token'
import { appendStep, appendUserMessage, createAgentChatState, isRunning } from './agent-chat'
import type { AgentChatEntry, AgentChatState, AgentStep } from './agent-chat'

const CHAT_URL = '/api/agent/chat'

const STEP_LABELS: Record<AgentStep['kind'], string> = {
  thinking: '思考',
  'tool-call': '调用',
  'tool-result': '工具返回',
  answer: '最终答案',
}

function stepLabel(entry: AgentChatEntry): string {
  if (!entry.kind) return 'Agent'
  if (entry.kind === 'tool-call' && entry.toolName) return `调用 ${entry.toolName}`
  return STEP_LABELS[entry.kind]
}

export default function AgentChat() {
  const [state, setState] = useState<AgentChatState>(createAgentChatState)
  const [input, setInput] = useState('')
  const running = isRunning(state)

  // 错误也走 answer 步骤：追加一条可见文字并把 running 收回 false，别静默
  function appendError(text: string) {
    setState((prev) => appendStep(prev, { kind: 'answer', text }))
  }

  // 读 SSE：按空行切帧。TCP 会分片，绝不能假设一次 read 就是一帧
  async function consume(body: ReadableStream<Uint8Array>): Promise<boolean> {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let sawAnswer = false

    const flushFrame = (frame: string) => {
      const line = frame.trim()
      if (!line.startsWith('data: ')) return

      const payload = line.slice('data: '.length).trim()
      if (payload === '' || payload === '[DONE]') return

      try {
        const step = JSON.parse(payload) as AgentStep
        if (step.kind === 'answer') sawAnswer = true
        setState((prev) => appendStep(prev, step))
      } catch {
        // 坏帧跳过，不影响后续帧
      }
    }

    for (;;) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      let boundary = buffer.indexOf('\n\n')
      while (boundary >= 0) {
        flushFrame(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + 2)
        boundary = buffer.indexOf('\n\n')
      }
    }

    buffer += decoder.decode()
    if (buffer.trim() !== '') flushFrame(buffer)

    return sawAnswer
  }

  // SSR 不会走到这里：只有 submit 事件才 fetch
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const text = input.trim()
    if (text === '' || running) return

    setState((prev) => appendUserMessage(prev, text))
    setInput('')

    try {
      const res = await apiFetch(CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })

      if (!res.ok || !res.body) {
        appendError(`对话请求失败：HTTP ${res.status}`)
        return
      }

      const sawAnswer = await consume(res.body)
      if (!sawAnswer) appendError('对话连接已结束，但没有收到最终答案')
    } catch (error) {
      if (error instanceof AdminTokenError) {
        appendError('访问口令未通过，请先用侧栏「访问口令」设置后重试')
        return
      }
      appendError(`对话失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return (
    <section className="agent-chat">
      <h2 className="agent-chat__title">Agent 对话</h2>
      <p className="agent-chat__hint">说一句需求，Agent 自己决定看快照、跑巡检、出简报还是接新数据源。</p>
      <div className="agent-chat__entries">
        {state.entries.map((entry, index) => (
          <article
            key={`${entry.role}-${index}`}
            className={`agent-chat__entry agent-chat__entry--${entry.role}`}
          >
            {entry.role === 'agent' && <span className="agent-chat__tag">{stepLabel(entry)}</span>}
            {entry.kind === 'answer' ? (
              <pre className="agent-chat__answer">{entry.text}</pre>
            ) : (
              <span className="agent-chat__text">{entry.text}</span>
            )}
          </article>
        ))}
      </div>
      <form className="agent-chat__form" onSubmit={handleSubmit}>
        <input
          className="agent-chat__input"
          type="text"
          value={input}
          placeholder="例如：看看今天有什么热点，挑重要的"
          onChange={(event) => setInput(event.target.value)}
          disabled={running}
        />
        <button className="agent-chat__submit" type="submit" disabled={running}>
          {running ? '思考中…' : '发送'}
        </button>
      </form>
    </section>
  )
}
