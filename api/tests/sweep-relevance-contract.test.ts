import test from 'node:test'
import assert from 'node:assert/strict'
import { createSweepRunner } from '../src/modules/sweep/runner.js'
import { createMemorySweepStore } from '../src/modules/sweep/store.js'
import type { Beacon } from '../src/modules/beacon/types.js'
import type { SweepMode } from '../src/modules/sweep/types.js'

/**
 * 构造 6 条 Beacon：
 *   b1→90, b2→60, b3→50, b4→20, b5→degraded 无 relevance
 *   b6→未命中（matchedTerms: []）—— 关键守卫：阈值过滤不许动未命中项
 *
 * 标题格式 = beaconId（'b1','b2'...），因为 runner.audit 只传 title，
 * mockAudit 要靠 title 知道"这是 b4，所以 relevance=20"。
 */
function buildBeacons(): Beacon[] {
  return [
    { id: 'b1', title: 'b1', url: 'https://a/1', source: 'fake', score: 10, publishedAt: '2026-12-01T00:00:00.000Z' },
    { id: 'b2', title: 'b2', url: 'https://a/2', source: 'fake', score: 9,  publishedAt: '2026-12-01T00:00:00.000Z' },
    { id: 'b3', title: 'b3', url: 'https://a/3', source: 'fake', score: 8,  publishedAt: '2026-12-01T00:00:00.000Z' },
    { id: 'b4', title: 'b4', url: 'https://a/4', source: 'fake', score: 7,  publishedAt: '2026-12-01T00:00:00.000Z' },
    { id: 'b5', title: 'b5', url: 'https://a/5', source: 'fake', score: 6,  publishedAt: '2026-12-01T00:00:00.000Z' },
    { id: 'b6', title: 'no-match', url: 'https://a/6', source: 'fake', score: 5, publishedAt: '2026-12-01T00:00:00.000Z' },
  ]
}

/** 按 beacon 标题（= beaconId）产出 audit 结果 */
function mockAudit(title: string) {
  switch (title) {
    case 'b1': return { isReal: true, reason: '高相关', degraded: false, relevance: 90 }
    case 'b2': return { isReal: true, reason: '中高相关', degraded: false, relevance: 60 }
    case 'b3': return { isReal: true, reason: '刚好阈值', degraded: false, relevance: 50 }
    case 'b4': return { isReal: true, reason: '低相关', degraded: false, relevance: 20 }
    case 'b5': return { isReal: false, reason: 'AI 抽风没返回', degraded: true } as { isReal: boolean; reason: string; degraded: boolean; relevance?: number }
    default:  return { isReal: true, reason: '', degraded: false, relevance: 99 }
  }
}

function makeRunner(minRelevance: number | undefined) {
  const beacons = buildBeacons()
  const terms: any[] = [{ id: 't1', term: 'b', aliases: [], createdAt: '2026-11-01', updatedAt: '2026-11-01' }]

  const options: any = {
    collectBeacons: async () => beacons,
    // b1-b5 标题以 'b' 开头 → 命中；b6 标题 'no-match' → 未命中
    matchBeacons: () => beacons.map((b) => ({
      beaconId: b.id,
      matchedTerms: b.title.startsWith('b') ? ['b'] : [],
    })),
    audit: async (title: string) => mockAudit(title),
    listTerms: () => terms,
    resolveModel: (requested: string | undefined) => requested ?? 'default',
    getMode: () => 'memory' as SweepMode,
    memoryStore: createMemorySweepStore(),
    fileStore: { append: () => {}, list: () => [] },
  }
  if (minRelevance !== undefined) {
    options.minRelevance = minRelevance
  }
  return createSweepRunner(options)
}

test('阈值 50、6 候选（90/60/50/20/none/未命中）→ drops 20 分那条，audits 同步，beacons 不变，未命中项不动', async () => {
  const runner = makeRunner(50)
  const snap = await runner.run()

  assert.equal(snap.beacons.length, 6, 'beacons 必须仍是 6 条（方案 1：采集事实不动）')

  // 绿阶段预期：b4（relevance=20 < 50）被剔除；b5 degraded 缺 relevance → 放行；b6 未命中 → 必须保留
  const matchedIds = snap.matches.map((m) => m.beaconId).sort()
  assert.deepEqual(
    matchedIds,
    ['b1', 'b2', 'b3', 'b5', 'b6'],
    '应剔除 b4（20 < 50），保留 b1/b2/b3/b5（缺 relevance 放行）+ b6（未命中项不许动）'
  )

  // audits 必须与 matches 同步裁
  const auditIds = snap.audits.map((a) => a.beaconId).sort()
  assert.deepEqual(auditIds, ['b1', 'b2', 'b3', 'b5'], 'audits 必须跟着 matches 一起裁；b6 未命中不送审所以 audits 里没有 b6')
})

test('snapshot.filtered 字段 = 被剔除的条数', async () => {
  const runner = makeRunner(50)
  const snap: any = await runner.run()

  assert.equal(snap.filtered, 1, '阈值 50 时只剔除 b4（20 分），filtered 应为 1')
})

test('阈值 95：b1/b2/b3/b4 全 < 95 被剔，b5(degraded 缺) 放行，b6 未命中不动 → matches 只剩 b5+b6，beacons 6 条', async () => {
  const runner = makeRunner(95)
  const snap = await runner.run()

  assert.equal(snap.beacons.length, 6, 'beacons 必须仍是 6 条')

  // b1=90 < 95, b2=60 < 95, b3=50 < 95, b4=20 < 95 → 全剔
  // b5 degraded 缺 relevance → 放行
  // b6 未命中 → 永远不动
  const matchedIds = snap.matches.map((m) => m.beaconId).sort()
  assert.deepEqual(matchedIds, ['b5', 'b6'], '阈值 95 时只剩 degraded b5（放行）+ 未命中 b6（不许动）')
})

test('不传 minRelevance → 行为与旧 runner 逐字段一致（回归锁）', async () => {
  const runner = makeRunner(undefined)
  const snap: any = await runner.run()

  // 不传时阈值为 undefined（keepAll=true），等同于不过滤
  assert.equal(snap.beacons.length, 6, 'beacons 6 条')
  assert.equal(snap.matches.length, 6, '所有 matches 都在（含 b6 未命中）')
  assert.equal(snap.audits.length, 5, '最多审 5 条 MAX_AUDITS')
  assert.equal(snap.filtered, 0, '不传 minRelevance → filtered 应为 0（绿阶段 runner 总会写这个数字）')
})

test('relevance 缺席（degraded）→ 不管阈值多少都保留', async () => {
  const runner = makeRunner(100) // 极端阈值 100
  const snap: any = await runner.run()

  // 绿阶段：b5 degraded 缺 relevance → 必须保留；b1/b2/b3/b4 全 < 100 → 剔除；b6 未命中 → 不动
  assert.ok(
    snap.matches.some((m) => m.beaconId === 'b5'),
    'degraded 的 b5（缺 relevance）必须放行，不能被阈值误杀'
  )
  assert.ok(
    snap.audits.some((a) => a.beaconId === 'b5'),
    'audits 里也必须有 b5'
  )
  assert.ok(
    snap.matches.some((m) => m.beaconId === 'b6'),
    '未命中的 b6 永远不能被阈值逻辑动（它本来就是空 matchedTerms）'
  )
})
