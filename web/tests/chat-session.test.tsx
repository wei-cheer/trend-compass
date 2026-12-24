import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import AgentChat from '../src/AgentChat.tsx'
import type { AgentChatEntry } from '../src/agent-chat.ts'

const entries: AgentChatEntry[] = [
  { role: 'user', text: '你是谁' },
  { role: 'agent', kind: 'answer', text: '我是热点罗盘的情报 Agent。' },
]
const html = () => renderToString(React.createElement(AgentChat, { initialEntries: entries }))

test('1. 有消息态根节点标记 active + hero 收起为 compact', () => {
  const out = html()
  assert.ok(out.includes('data-chat-state="active"'), `有消息态应有 data-chat-state="active"，实际：${out}`)
  assert.ok(out.includes('agent-chat--session'), `应有 agent-chat--session 类，实际：${out}`)
  assert.ok(out.includes('agent-chat__hero--compact'), `hero 应收起为 compact，实际：${out}`)
})

test('2. 有消息态：消息容器在前、composer 在后、无 chips/建议', () => {
  const out = html()
  const list = out.indexOf('class="agent-chat__entries"')
  const composer = out.indexOf('class="agent-chat__composer"')
  assert.ok(list !== -1 && composer !== -1 && list < composer, `消息容器应在 composer 之前，实际 list=${list} composer=${composer}`)
  assert.ok(!out.includes('agent-chat__chip'), `有消息态不应渲染 chips，实际：${out}`)
  assert.ok(!out.includes('agent-chat__suggest'), `有消息态不应渲染建议区，实际：${out}`)
  assert.ok(out.includes('内容由 AI 生成，请核实重要信息'), `底部提示应保留，实际：${out}`)
})
