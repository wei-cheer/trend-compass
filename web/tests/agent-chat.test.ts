import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'
import {
  appendStep,
  appendUserMessage,
  createAgentChatState,
  isRunning,
} from '../src/agent-chat.ts'

test('10. 初始状态：isRunning 为 false、entries 为空数组', () => {
  const state = createAgentChatState()

  assert.equal(isRunning(state), false, `初始不应处于运行中，实际：${JSON.stringify(state)}`)
  assert.deepEqual(state.entries, [], `初始 entries 应为空数组，实际：${JSON.stringify(state.entries)}`)
})

test('11. appendStep 追加一项且不改入参（纯函数）', () => {
  const state = createAgentChatState()

  const next = appendStep(state, { kind: 'thinking', text: '先看看有没有最新快照' })

  assert.equal(
    next.entries.length,
    state.entries.length + 1,
    `应追加 1 条，实际 ${state.entries.length} → ${next.entries.length}`
  )
  assert.equal(next.entries[next.entries.length - 1].text, '先看看有没有最新快照', `追加内容不对：${JSON.stringify(next.entries)}`)
  assert.notEqual(next, state, '应返回新对象而不是入参本身')
  assert.deepEqual(state.entries, [], `入参 state 不应被改动，实际：${JSON.stringify(state.entries)}`)
})

test('12. appendUserMessage 置 running 为 true，追加 answer 后置回 false', () => {
  const idle = createAgentChatState()

  const running = appendUserMessage(idle, '看看今天有什么热点')
  assert.equal(isRunning(running), true, `发消息后应处于运行中，实际：${JSON.stringify(running)}`)
  assert.equal(running.entries.length, 1, `用户消息应追加 1 条，实际 ${running.entries.length} 条`)

  const finished = appendStep(running, { kind: 'answer', text: '今天没有特别重要的热点' })
  assert.equal(isRunning(finished), false, `收到 answer 后应结束运行，实际：${JSON.stringify(finished)}`)
  assert.equal(finished.entries.length, 2, `答案应追加为第 2 条，实际 ${finished.entries.length} 条`)
})

test('13. App 渲染结果含聊天框根元素、侧栏锚点与挂载点', () => {
  const html = renderToString(React.createElement(App))

  assert.ok(html.includes('class="agent-chat"'), `应有 class="agent-chat" 的聊天框，实际输出：${html}`)
  assert.ok(html.includes('href="#section-agent"'), `侧栏应有指向 #section-agent 的锚点，实际输出：${html}`)
  assert.ok(html.includes('id="section-agent"'), `应有 id="section-agent" 的挂载点，实际输出：${html}`)
})
