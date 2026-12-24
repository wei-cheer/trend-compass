import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import AgentChat from '../src/AgentChat.tsx'

const chatHtml = () => renderToString(React.createElement(AgentChat))

test('1. 会话标题栏存在：渲染出 agent-chat__session-bar，文案「热点聚合」', () => {
  const html = chatHtml()
  assert.ok(html.includes('agent-chat__session-bar'), `应有会话标题栏 agent-chat__session-bar，实际输出：${html}`)
  assert.ok(html.includes('热点聚合'), `标题栏文案应为「热点聚合」，实际输出：${html}`)
})

test('2. 标题栏在 hero 之前', () => {
  const html = chatHtml()
  const bar = html.indexOf('agent-chat__session-bar')
  const hero = html.indexOf('agent-chat__hero')
  assert.ok(bar !== -1, `应有会话标题栏，实际输出：${html}`)
  assert.ok(hero !== -1, `应有 hero，实际输出：${html}`)
  assert.ok(bar < hero, `标题栏应在 hero 之前，实际 bar=${bar} hero=${hero}`)
})
