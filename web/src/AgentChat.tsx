import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AdminTokenError, apiFetch } from './api-token'
import {
  CHAT_CHIPS,
  CHAT_SUGGESTIONS,
  appendStep,
  appendUserMessage,
  createAgentChatState,
  isRunning,
} from './agent-chat'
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

interface AgentChatProps {
  initialEntries?: AgentChatEntry[]
}

export default function AgentChat({ initialEntries }: AgentChatProps = {}) {
  const [state, setState] = useState<AgentChatState>(() =>
    initialEntries && initialEntries.length > 0
      ? { ...createAgentChatState(), entries: initialEntries }
      : createAgentChatState()
  )
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const entriesRef = useRef<HTMLDivElement>(null)
  const running = isRunning(state)
  const started = state.entries.length > 0

  // 每追加一条 entry 就把消息区滚到底，让最新条目与输入框同屏
  useEffect(() => {
    if (state.entries.length === 0) return
    const el = entriesRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [state.entries.length])

  // chips 与建议行同款行为：只填输入框并聚焦，不自动发送
  function fillInput(text: string) {
    setInput(text)
    inputRef.current?.focus()
  }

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

  const composer = (
    <form className="agent-chat__composer" onSubmit={handleSubmit}>
      <input
        ref={inputRef}
        className="agent-chat__input"
        type="text"
        aria-label="对话输入"
        value={input}
        placeholder="今天帮你盯些什么？试试「把官网新闻页加进来」"
        onChange={(event) => setInput(event.target.value)}
        disabled={running}
      />
      <div className="agent-chat__row">
        <span className="agent-chat__model" aria-hidden="true">墨</span>
        <span className="agent-chat__depth">深度研判</span>
        <button
          className="agent-chat__submit"
          type="submit"
          aria-label={running ? '发送中' : '发送'}
          disabled={running}
        >
          {running ? '…' : '↑'}
        </button>
      </div>
    </form>
  )

  return (
    <section className={`agent-chat${started ? ' agent-chat--session' : ''}`} data-chat-state={started ? 'active' : 'idle'}>
      <header className="agent-chat__session-bar">
        <span className="agent-chat__session-title">热点聚合</span>
      </header>
      <header className={`agent-chat__hero${started ? ' agent-chat__hero--compact' : ''}`}>
        <div className="agent-chat__eyebrow">TREND COMPASS · AGENT</div>
        <h1 className="agent-chat__headline">热点罗盘，我帮你盯</h1>
        <p className="agent-chat__subtitle">说一句话，它自己去抓、去筛、去研判</p>
      </header>
      {started ? (
        <>
          <div className="agent-chat__entries" ref={entriesRef}>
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
          {composer}
        </>
      ) : (
        <>
          <div className="agent-chat__chips">
            {CHAT_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="agent-chat__chip"
                onClick={() => fillInput(chip.prompt)}
              >
                {chip.label}
              </button>
            ))}
          </div>
          {composer}
          <div className="agent-chat__suggest">
            <div className="agent-chat__suggest-title">你可以这样用</div>
            {CHAT_SUGGESTIONS.map((text) => (
              <button
                key={text}
                type="button"
                className="agent-chat__suggestion"
                onClick={() => fillInput(text)}
              >
                <span>{text}</span>
                <span className="agent-chat__suggestion-arrow" aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </>
      )}
      <p className="agent-chat__footnote">内容由 AI 生成，请核实重要信息</p>
    </section>
  )
}
