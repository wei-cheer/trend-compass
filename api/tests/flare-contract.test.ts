import test from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { flareRouter } from '../src/modules/flare/router.js'
import { setFlareHub } from '../src/modules/flare/store.js'
import type { FlareEvent } from '../src/modules/flare/types.js'

const sampleEvent: FlareEvent = {
  at: '2026-11-26T14:00:00.000Z',
  sweptAt: '2026-11-26T13:59:00.000Z',
  beaconId: 'hn-1',
  title: 'AI news',
  url: 'https://example.com/1',
  matchedTerms: ['AI'],
  verdict: null,
}

async function startApp(t: { after(fn: () => void): void }) {
  const app = express()
  app.use(express.json())
  app.use('/api/flare', flareRouter)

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

test('GET /api/flare/recent 返回最近急报数组', async (t) => {
  setFlareHub({
    publish() {},
    subscribe() {},
    recent: () => [sampleEvent],
    subscriberCount: () => 0,
  })
  const base = await startApp(t)

  const res = await fetch(`${base}/api/flare/recent`)
  assert.equal(res.status, 200, `期望 200，实际 ${res.status}`)
  const body = (await res.json()) as { events?: FlareEvent[] }
  assert.deepEqual(body.events, [sampleEvent], '应原样返回 hub 的最近急报')
})

test('GET /api/flare/stream 返回 text/event-stream 并透传帧', async (t) => {
  setFlareHub({
    publish() {},
    subscribe(res) {
      res.write(`data: ${JSON.stringify({ type: 'ready' })}\n\n`)
      res.write(`data: ${JSON.stringify({ type: 'recent', events: [] })}\n\n`)
    },
    recent: () => [],
    subscriberCount: () => 0,
  })
  const base = await startApp(t)

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  t.after(() => clearTimeout(timeout))

  const res = await fetch(`${base}/api/flare/stream`, { signal: controller.signal })
  assert.equal(res.status, 200, `期望 200，实际 ${res.status}`)
  assert.match(
    res.headers.get('content-type') ?? '',
    /text\/event-stream/,
    '应返回 text/event-stream'
  )

  const reader = res.body?.getReader()
  assert.ok(reader, '应有可读流')

  const { value } = await reader.read()
  const chunk = Buffer.from(value ?? new Uint8Array()).toString('utf8')
  assert.match(chunk, /^data: /, `首帧应以 data: 开头，实际：${chunk}`)
  assert.match(chunk, /"type":"ready"/, '首帧应为 ready')

  controller.abort()
})
