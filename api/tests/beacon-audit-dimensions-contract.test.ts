import test from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { beaconAuditRouter } from '../src/modules/beaconaudit/router.js'
import { setAuditClient } from '../src/modules/beaconaudit/store.js'
import { beaconSources } from '../src/modules/beacon/registry.js'
import { createWatchTermStore, setWatchTermStore } from '../src/modules/watchterm/store.js'
import type { Beacon } from '../src/modules/beacon/types.js'

// contract 测试注入假 client，验证 router 两处 push 都透传新字段
test('POST /api/beacon-audit：正常路径 audits 每条带 importance + relevance', async (t) => {
  const fakeBeacons: Beacon[] = [
    {
      id: 'hn-ai',
      title: 'OpenAI ships a new AI model',
      url: 'https://example.com/ai',
      source: 'fake',
      score: 10,
      publishedAt: '2026-12-01T00:00:00.000Z',
    },
  ]
  beaconSources.length = 0
  beaconSources.push({ name: 'fake', async collect() { return fakeBeacons } })

  const dir = mkdtempSync(join(tmpdir(), 'beacon-audit-dim-contract-'))
  setWatchTermStore(createWatchTermStore(join(dir, 'watch-terms.json')))
  // 得先加词，不然 activeStore.list() 为空、matchBeacons 无匹配
  const store = (() => {
    const s = createWatchTermStore(join(dir, 'watch-terms.json'))
    s.add('AI', 'outside')
    return s
  })()
  setWatchTermStore(store)

  setAuditClient({
    async audit() {
      return {
        isReal: true,
        reason: '与关键词 AI 直接相关',
        importance: 'high',
        relevance: 88,
        degraded: false,
      }
    },
  })

  const app = express()
  app.use(express.json())
  app.use('/api/beacon-audit', beaconAuditRouter)
  const server = app.listen(0)
  t.after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address() as AddressInfo

  const res = await fetch(`http://127.0.0.1:${port}/api/beacon-audit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'custom-model' }),
  })

  assert.equal(res.status, 200)
  const body = (await res.json()) as {
    audits: Array<Record<string, unknown>>
    model?: string
  }
  assert.equal(body.audits.length, 1, '应审 1 条')

  const audit = body.audits[0]!
  assert.equal(audit.beaconId, 'hn-ai')
  assert.equal(audit.isReal, true)
  assert.equal(audit.importance, 'high', '响应应带 importance')
  assert.equal(audit.relevance, 88, '响应应带 relevance')
  assert.equal(audit.degraded, false)
  assert.ok(Object.hasOwn(audit, 'importance'), '键必须真存在')
  assert.ok(Object.hasOwn(audit, 'relevance'), '键必须真存在')
})

test('POST /api/beacon-audit：audit 抛错 catch 分支返回 3 字段，不带 importance / relevance', async (t) => {
  const fakeBeacons: Beacon[] = [
    {
      id: 'hn-ai',
      title: 'OpenAI ships a new AI model',
      url: 'https://example.com/ai',
      source: 'fake',
      score: 10,
      publishedAt: '2026-12-01T00:00:00.000Z',
    },
  ]
  beaconSources.length = 0
  beaconSources.push({ name: 'fake', async collect() { return fakeBeacons } })

  const dir = mkdtempSync(join(tmpdir(), 'beacon-audit-dim-catch-'))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  store.add('AI', 'outside')
  setWatchTermStore(store)

  setAuditClient({
    async audit() {
      throw new Error('boom')
    },
  })

  const app = express()
  app.use(express.json())
  app.use('/api/beacon-audit', beaconAuditRouter)
  const server = app.listen(0)
  t.after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address() as AddressInfo

  const res = await fetch(`http://127.0.0.1:${port}/api/beacon-audit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })

  assert.equal(res.status, 200)
  const body = (await res.json()) as { audits: Array<Record<string, unknown>> }
  assert.equal(body.audits.length, 1, 'catch 后仍应回传一条')
  const audit = body.audits[0]!
  assert.equal(audit.degraded, true)
  assert.equal(audit.isReal, false)
  assert.ok(!Object.hasOwn(audit, 'importance'), 'catch 分支不应带 importance')
  assert.ok(!Object.hasOwn(audit, 'relevance'), 'catch 分支不应带 relevance')
})
