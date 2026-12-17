import test from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { createTokenGuard } from '../src/modules/auth/token-guard.js'
import { createAgentRouter, type AgentLoopRunner } from '../src/modules/agent/router.js'
import type { AgentStep } from '../src/modules/agent/types.js'

const TOKEN = 'test-token'

// 守卫由 main.ts 全局挂载，router 自己不挂；这里按 main.ts 的顺序拼一个 app 来验 401/200
async function startApp(t: { after(fn: () => void): void }, runner?: AgentLoopRunner) {
  const app = express()
  app.use(express.json())
  app.use(createTokenGuard(TOKEN))
  app.use('/api/agent', createAgentRouter(runner))

  const server = app.listen(0)
  t.after(() => {
    // SSE 是长连接，close 会等它断开；直接销毁所有连接，避免测试挂死
    server.closeAllConnections()
    server.close()
  })
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

function postChat(base: string, headers: Record<string, string> = {}) {
  return fetch(`${base}/api/agent/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ message: '看看今天有什么热点' }),
  })
}

test('7. POST /api/agent/chat 无口令 header → 401', async (t) => {
  const base = await startApp(t, async () => '不会被调用')

  const res = await postChat(base)
  assert.equal(res.status, 401, `期望 401，实际 ${res.status}`)
  await res.text()
})

test('8. POST /api/agent/chat 带口令 header → 200 且 Content-Type 为 text/event-stream', async (t) => {
  const base = await startApp(t, async () => '没有调用工具，直接作答')

  const res = await postChat(base, { 'x-admin-token': TOKEN })
  assert.equal(res.status, 200, `期望 200，实际 ${res.status}`)
  assert.match(
    res.headers.get('content-type') ?? '',
    /text\/event-stream/,
    `应返回 text/event-stream，实际：${res.headers.get('content-type')}`
  )
  await res.text()
})

test('9. 假 loop 调 onStep 三次 → 响应里有三帧 + [DONE]', async (t) => {
  const runner: AgentLoopRunner = async (_goal, onStep: (step: AgentStep) => void) => {
    onStep({ kind: 'thinking', text: '先看看有没有最新快照' })
    onStep({ kind: 'tool-call', text: '调用 get_latest', toolName: 'get_latest' })
    onStep({ kind: 'answer', text: '今天没有特别重要的热点' })
    return '今天没有特别重要的热点'
  }
  const base = await startApp(t, runner)

  const res = await postChat(base, { 'x-admin-token': TOKEN })
  assert.equal(res.status, 200, `期望 200，实际 ${res.status}`)

  const text = await res.text()
  const frames = text
    .split('\n\n')
    .map((frame) => frame.trim())
    .filter((frame) => frame.startsWith('data: '))
  const dataFrames = frames.filter((frame) => frame !== 'data: [DONE]')

  assert.equal(dataFrames.length, 3, `应有 3 帧 step，实际 ${dataFrames.length} 帧：${text}`)
  assert.ok(
    frames.includes('data: [DONE]'),
    `结束帧应为 data: [DONE]，实际：${text}`
  )

  const kinds = dataFrames.map((frame) => (JSON.parse(frame.slice('data: '.length)) as AgentStep).kind)
  assert.deepEqual(kinds, ['thinking', 'tool-call', 'answer'], `帧顺序不对：${kinds.join(',')}`)
})
