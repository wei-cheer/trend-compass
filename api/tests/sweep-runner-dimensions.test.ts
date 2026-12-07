import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSweepRunner } from '../src/modules/sweep/runner.js'
import { createFileSweepStore, createMemorySweepStore } from '../src/modules/sweep/store.js'
import type { Beacon } from '../src/modules/beacon/types.js'

function makeBeacon(id: string, title: string): Beacon {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    source: 'fake',
    score: 1,
    publishedAt: '2026-12-01T00:00:00.000Z',
  }
}

function makeFileStore(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'sweep-runner-dim-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return createFileSweepStore(join(dir, 'sweep-history.json'))
}

// 所有 beacon 都命中（matchedTerms 非空），不做新鲜度过滤，只靠假 audit 返回值控制
function setup(t: TestContext, auditFn: NonNullable<Parameters<typeof createSweepRunner>[0]['audit']>) {
  const beacons: Beacon[] = Array.from({ length: 3 }, (_, i) => makeBeacon(`ai-${i}`, `AI news ${i}`))
  const runner = createSweepRunner({
    collectBeacons: async () => beacons,
    matchBeacons: (input) => input.map((b) => ({ beaconId: b.id, matchedTerms: ['AI'] })),
    audit: auditFn,
    listTerms: () => [],
    resolveModel: (requested) => requested ?? 'default-model',
    getMode: () => 'memory',
    memoryStore: createMemorySweepStore(),
    fileStore: makeFileStore(t),
  })
  return runner
}

test('runner 正常路径：audit 返回带 importance + relevance → snapshot.audits 每条都带这两个键', async (t) => {
  const runner = setup(t, async () => ({
    isReal: true,
    reason: '相关',
    importance: 'medium',
    relevance: 60,
    degraded: false,
  }))

  const snapshot = await runner.run()
  assert.equal(snapshot.audits.length, 3, '3 条全命中应审 3 条')

  for (const audit of snapshot.audits) {
    assert.equal(audit.isReal, true)
    assert.equal(audit.importance, 'medium', 'runner 应透传 importance')
    assert.equal(audit.relevance, 60, 'runner 应透传 relevance')
    assert.equal(audit.degraded, false)
    assert.ok(Object.hasOwn(audit, 'importance'), '键必须真存在')
    assert.ok(Object.hasOwn(audit, 'relevance'), '键必须真存在')
  }
})

test('runner catch 分支：audit 抛错 → audits 那条只有 3 字段，不带新字段', async (t) => {
  let calls = 0
  const runner = setup(t, async () => {
    calls += 1
    throw new Error('boom')
  })

  const snapshot = await runner.run()
  assert.equal(snapshot.audits.length, 3)
  for (const audit of snapshot.audits) {
    assert.equal(audit.degraded, true)
    assert.equal(audit.isReal, false)
    assert.ok(!Object.hasOwn(audit, 'importance'), 'catch 分支不应带 importance')
    assert.ok(!Object.hasOwn(audit, 'relevance'), 'catch 分支不应带 relevance')
  }
  assert.equal(calls, 3, '每条都应尝试 audit')
})

test('向后兼容：audit 只返回 3 字段（不带 importance / relevance）→ 仍全绿，快照能创建', async (t) => {
  const runner = setup(t, async () => ({
    isReal: true,
    reason: '相关',
    degraded: false,
  }))

  const snapshot = await runner.run()
  assert.equal(snapshot.audits.length, 3, '只返回 3 字段不应导致 audit 丢失')
  assert.equal(snapshot.status, 'ok', '向后兼容场景状态仍应为 ok')
  for (const audit of snapshot.audits) {
    assert.equal(audit.isReal, true)
    assert.equal(audit.degraded, false)
    assert.ok(!Object.hasOwn(audit, 'importance'), 'audit 不传 importance → push 后也应不存在')
    assert.ok(!Object.hasOwn(audit, 'relevance'), 'audit 不传 relevance → push 后也应不存在')
  }
})
