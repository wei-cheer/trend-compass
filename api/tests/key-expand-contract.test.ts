import test from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { keyExpandRouter } from '../src/modules/keyexpand/router.js'
import { setExpandClient } from '../src/modules/keyexpand/store.js'
import type { ExpandClient } from '../src/modules/keyexpand/client.js'

test('POST /api/key-expand：正常路径返回 200 + variants + model + degraded=false', async (t) => {
  const fakeClient: ExpandClient = {
    async expand(_text: string, model?: string) {
      assert.ok(model, '应传 model 参数')
      return { variants: ['率土', 'STZB', '网易率土'], degraded: false }
    },
  }
  setExpandClient(fakeClient)

  const app = express()
  app.use(express.json())
  app.use('/api/key-expand', keyExpandRouter)

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '率土之滨', model: 'custom-model-x' }),
  })

  assert.equal(res.status, 200, `期望 200，实际 ${res.status}`)
  const body = (await res.json()) as {
    variants: string[]
    model: string
    degraded: boolean
  }
  assert.deepEqual(body.variants, ['率土', 'STZB', '网易率土'])
  assert.equal(body.model, 'custom-model-x')
  assert.equal(body.degraded, false)
})

test('POST /api/key-expand：text 为空或非字符串 → 400', async (t) => {
  const fakeClient: ExpandClient = {
    async expand() {
      return { variants: [], degraded: false }
    },
  }
  setExpandClient(fakeClient)

  const app = express()
  app.use(express.json())
  app.use('/api/key-expand', keyExpandRouter)

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))

  const { port } = server.address() as AddressInfo

  const r1 = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '' }),
  })
  assert.equal(r1.status, 400, '空 text 应 400')

  const r2 = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 123 }),
  })
  assert.equal(r2.status, 400, '非 string text 应 400')

  const r3 = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
  assert.equal(r3.status, 400, '缺 text 应 400')
})

test('POST /api/key-expand：model 非字符串 → 忽略（不 400）', async (t) => {
  const fakeClient: ExpandClient = {
    async expand() {
      return { variants: ['A', 'B'], degraded: false }
    },
  }
  setExpandClient(fakeClient)

  const app = express()
  app.use(express.json())
  app.use('/api/key-expand', keyExpandRouter)

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'test', model: 123 }),
  })
  assert.equal(res.status, 200, 'model 非 string 应忽略，不 400')
})

test('POST /api/key-expand：client 降级 → 仍 200 + degraded=true（不 5xx）', async (t) => {
  const fakeClient: ExpandClient = {
    async expand() {
      return { variants: [], degraded: true }
    },
  }
  setExpandClient(fakeClient)

  const app = express()
  app.use(express.json())
  app.use('/api/key-expand', keyExpandRouter)

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'test' }),
  })
  assert.equal(res.status, 200, '降级时应仍返回 200，不 5xx')
  const body = (await res.json()) as { degraded: boolean; variants: string[] }
  assert.equal(body.degraded, true)
  assert.equal(body.variants.length, 0)
})

test('POST /api/key-expand：client 抛异常 → 仍 200 + degraded=true', async (t) => {
  const fakeClient: ExpandClient = {
    async expand() {
      throw new Error('unexpected error')
    },
  }
  setExpandClient(fakeClient)

  const app = express()
  app.use(express.json())
  app.use('/api/key-expand', keyExpandRouter)

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/key-expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'test' }),
  })
  assert.equal(res.status, 200, '异常时应仍返回 200，不 5xx')
  const body = (await res.json()) as { degraded: boolean }
  assert.equal(body.degraded, true)
})
