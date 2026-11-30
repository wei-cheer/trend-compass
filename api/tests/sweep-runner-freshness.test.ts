import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSweepRunner } from '../src/modules/sweep/runner.js'
import { createFileSweepStore, createMemorySweepStore } from '../src/modules/sweep/store.js'
import type { Beacon } from '../src/modules/beacon/types.js'

const FRESH = '2026-11-29T00:00:00.000Z'
const OLD = '2026-10-01T00:00:00.000Z'

function beacon(id: string, publishedAt: string): Beacon {
  return {
    id,
    title: `${id} 的标题`,
    url: `https://example.com/${id}`,
    source: 'fake',
    score: 1,
    publishedAt,
  }
}

function makeFileStore(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'sweep-runner-fresh-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return createFileSweepStore(join(dir, 'sweep-history.json'))
}

// 每个用例都全命中，只靠注入的 isFresh 控制送审范围；不联网、不调 AI
function setup(t: TestContext, beacons: Beacon[], isFresh?: (publishedAt: string) => boolean) {
  const auditCalls: string[] = []
  const runner = createSweepRunner({
    collectBeacons: async () => beacons,
    matchBeacons: (input) => input.map((item) => ({ beaconId: item.id, matchedTerms: ['率土之滨'] })),
    audit: async (title) => {
      auditCalls.push(title)
      return { isReal: true, reason: '相关', degraded: false }
    },
    listTerms: () => [],
    resolveModel: (requested) => requested ?? 'default-model',
    getMode: () => 'memory',
    memoryStore: createMemorySweepStore(),
    fileStore: makeFileStore(t),
    isFresh,
  })

  return { runner, auditCalls }
}

test('注入 isFresh：旧命中不送审、新命中送审，beacons/matches 仍全量', async (t) => {
  const beacons = [beacon('fresh-a', FRESH), beacon('old-b', OLD), beacon('fresh-c', FRESH)]
  const { runner, auditCalls } = setup(t, beacons, (publishedAt) => publishedAt === FRESH)

  const snapshot = await runner.run()

  assert.equal(snapshot.beacons.length, 3, `快照应保留全部 3 条热点，实际 ${snapshot.beacons.length}`)
  assert.equal(snapshot.matches.length, 3, `matches 也应全量 3 条，实际 ${snapshot.matches.length}`)
  assert.equal(snapshot.audits.length, 2, `旧项不送审，应只有 2 条审核，实际 ${snapshot.audits.length}`)
  assert.deepEqual(
    auditCalls,
    ['fresh-a 的标题', 'fresh-c 的标题'],
    `只应审新鲜的两条，实际 ${JSON.stringify(auditCalls)}`
  )
  assert.ok(
    snapshot.audits.every((audit) => audit.beaconId !== 'old-b'),
    '过期热点不应出现在 audits 里'
  )
})

test('先过滤再取前 5：前 3 条过期时，仍能审到 5 条新鲜的', async (t) => {
  const beacons = [
    beacon('old-1', OLD),
    beacon('old-2', OLD),
    beacon('old-3', OLD),
    beacon('fresh-1', FRESH),
    beacon('fresh-2', FRESH),
    beacon('fresh-3', FRESH),
    beacon('fresh-4', FRESH),
    beacon('fresh-5', FRESH),
    beacon('fresh-6', FRESH),
  ]
  const { runner, auditCalls } = setup(t, beacons, (publishedAt) => publishedAt === FRESH)

  const snapshot = await runner.run()

  assert.equal(
    snapshot.audits.length,
    5,
    `过滤后仍有 6 条新鲜项，应审满 5 条，实际 ${snapshot.audits.length}`
  )
  assert.ok(
    auditCalls.every((title) => title.startsWith('fresh-')),
    `5 条审核应全是新鲜的，实际 ${JSON.stringify(auditCalls)}`
  )
  assert.equal(snapshot.beacons.length, 9, '快照仍应是 9 条全量')
})

test('不注入 isFresh 时不过滤（与 Step 14 一致），注入后才过滤', async (t) => {
  const beacons = [beacon('old-a', OLD), beacon('old-b', OLD), beacon('fresh-c', FRESH)]

  const withoutFilter = setup(t, beacons)
  const baseline = await withoutFilter.runner.run()
  assert.equal(baseline.audits.length, 3, `不注入时应审全部 3 条，实际 ${baseline.audits.length}`)
  assert.deepEqual(
    withoutFilter.auditCalls,
    ['old-a 的标题', 'old-b 的标题', 'fresh-c 的标题'],
    '不注入时行为应与 Step 14 完全一致'
  )

  const withFilter = setup(t, beacons, (publishedAt) => publishedAt === FRESH)
  const filtered = await withFilter.runner.run()
  assert.equal(filtered.audits.length, 1, `注入后只应审 1 条新鲜项，实际 ${filtered.audits.length}`)
  assert.deepEqual(withFilter.auditCalls, ['fresh-c 的标题'], '只审新鲜项')
})

test('命中项全部过期：不产生审核，快照仍全量且状态 ok', async (t) => {
  const beacons = [beacon('old-a', OLD), beacon('old-b', OLD)]
  const { runner, auditCalls } = setup(t, beacons, () => false)

  const snapshot = await runner.run()

  assert.equal(snapshot.audits.length, 0, `全部过期时不应有审核，实际 ${snapshot.audits.length}`)
  assert.equal(auditCalls.length, 0, '全部过期时不应调用 AI')
  assert.equal(snapshot.beacons.length, 2, '快照仍应是 2 条全量')
  assert.equal(snapshot.matches.length, 2, 'matches 仍应是 2 条全量')
  assert.equal(snapshot.status, 'ok', '没有审核失败，状态仍应是 ok')
})
