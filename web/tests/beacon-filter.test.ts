import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildViews,
  filterViews,
  parseCriteria,
  type BeaconView,
  type FilterCriteria,
  type SortKey,
} from '../src/beacon-filter.js'

const NOW = Date.parse('2026-12-07T00:00:00.000Z')
const DAY_MS = 86_400_000

function buildView(
  id: string,
  source: string,
  matchedTerms: string[],
  publishedAtIso: string,
  importance?: 'urgent' | 'high' | 'medium' | 'low',
  relevance?: number
): BeaconView {
  return {
    id,
    title: `${id} title`,
    url: `https://example.com/${id}`,
    source,
    score: 1,
    publishedAt: publishedAtIso,
    matchedTerms,
    ...(importance !== undefined ? { importance } : {}),
    ...(relevance !== undefined ? { relevance } : {}),
  }
}

function daysAgo(days: number, nowMs = NOW): string {
  return new Date(nowMs - days * DAY_MS).toISOString()
}

const ALL_DEFAULT: FilterCriteria = { source: '', term: '', range: 'all', importance: '' }

// ---------- buildViews ----------
test('buildViews：按 beaconId 把 matches.matchedTerms 和 audits.importance/relevance join 到一起', () => {
  const views = buildViews({
    beacons: [
      { id: 'b1', title: 't1', url: 'u1', source: 'hn', score: 10, publishedAt: daysAgo(1) },
      { id: 'b2', title: 't2', url: 'u2', source: 'stzb', score: 0, publishedAt: daysAgo(5) },
      { id: 'b3', title: 't3', url: 'u3', source: 'hn', score: 5, publishedAt: daysAgo(10) },
    ],
    matches: [
      { beaconId: 'b1', matchedTerms: ['AI'] },
      { beaconId: 'b2', matchedTerms: ['率土之滨'] },
      { beaconId: 'b3', matchedTerms: [] },
    ],
    audits: [
      { beaconId: 'b1', importance: 'high', relevance: 90 },
      { beaconId: 'b2', importance: 'medium' },
      // b3 无 audit → 缺席 importance/relevance
    ],
  })

  assert.equal(views.length, 3, '应有 3 条视图')
  const b1 = views.find((v) => v.id === 'b1')!
  const b2 = views.find((v) => v.id === 'b2')!
  const b3 = views.find((v) => v.id === 'b3')!

  assert.deepEqual(b1.matchedTerms, ['AI'])
  assert.equal(b1.importance, 'high')
  assert.equal(b1.relevance, 90)

  assert.deepEqual(b2.matchedTerms, ['率土之滨'])
  assert.equal(b2.importance, 'medium')
  assert.equal(Object.hasOwn(b2, 'relevance'), false, 'b2 无 relevance 应缺席键')

  assert.deepEqual(b3.matchedTerms, [])
  assert.equal(Object.hasOwn(b3, 'importance'), false, 'b3 无 audit 应缺席 importance')
  assert.equal(Object.hasOwn(b3, 'relevance'), false, 'b3 无 audit 应缺席 relevance')
})

// ---------- filterViews: source ----------
test('filterViews：source 非空时精确匹配 source 字段', () => {
  const views = [
    buildView('v1', 'hn', ['AI'], daysAgo(1)),
    buildView('v2', 'stzb', ['率土之滨'], daysAgo(1)),
    buildView('v3', 'hn', ['AI'], daysAgo(1)),
  ]
  const filtered = filterViews(views, { ...ALL_DEFAULT, source: 'hn' }, NOW)
  assert.deepEqual(
    filtered.map((v) => v.id),
    ['v1', 'v3'],
    '应只保留 source=hn 的两条'
  )
})

// ---------- filterViews: term ----------
test('filterViews：term 非空时 matchedTerms.includes(term)', () => {
  const views = [
    buildView('v1', 'hn', ['AI', 'LLM'], daysAgo(1)),
    buildView('v2', 'stzb', ['率土之滨'], daysAgo(1)),
    buildView('v3', 'hn', [], daysAgo(1)),
  ]
  const filtered = filterViews(views, { ...ALL_DEFAULT, term: 'AI' }, NOW)
  assert.deepEqual(filtered.map((v) => v.id), ['v1'])
})

// ---------- filterViews: range ----------
test('filterViews：range=all 全通过；Date.parse NaN 一律排除（不是放行）', () => {
  const views = [
    buildView('fresh', 'hn', ['t'], daysAgo(1)),
    buildView('old', 'hn', ['t'], daysAgo(10)),
    buildView('malformed', 'hn', ['t'], 'not-a-date'),
  ]
  assert.equal(filterViews(views, { ...ALL_DEFAULT, range: 'all' }, NOW).length, 3)

  const filtered = filterViews(views, { ...ALL_DEFAULT, range: '7d' }, NOW)
  assert.equal(filtered.length, 1, '只有 fresh 在 7 天内')
  assert.equal(filtered[0]!.id, 'fresh')
})

test('filterViews：range=24h/7d/30d 边界精确', () => {
  const views = [
    buildView('fresh', 'hn', ['t'], daysAgo(1)),
    buildView('week', 'hn', ['t'], daysAgo(6.9)),
    buildView('just-late', 'hn', ['t'], daysAgo(7.01)),
  ]
  const filtered = filterViews(views, { ...ALL_DEFAULT, range: '7d' }, NOW)
  assert.deepEqual(filtered.map((v) => v.id), ['fresh', 'week'])
})

// ---------- filterViews: importance ----------
test('filterViews：importance 非空时精确匹配；缺席 importance 的项在具体档位下被排除', () => {
  const views = [
    buildView('urgent', 'hn', ['t'], daysAgo(1), 'urgent', 80),
    buildView('medium', 'hn', ['t'], daysAgo(1), 'medium', 50),
    buildView('missing', 'hn', ['t'], daysAgo(1)), // importance 缺席
  ]
  const filtered = filterViews(views, { ...ALL_DEFAULT, importance: 'urgent' }, NOW)
  assert.deepEqual(filtered.map((v) => v.id), ['urgent'], '缺席 importance 的项在筛选下被排除')
  // 但全部时仍保留
  assert.equal(filterViews(views, ALL_DEFAULT, NOW).length, 3, 'importance="" 不筛')
})

// ---------- AND 组合 ----------
test('filterViews：四个维度 AND 关系，全部满足才保留', () => {
  const views = [
    buildView('a', 'hn', ['AI'], daysAgo(1), 'high'),
    buildView('b', 'hn', ['LLM'], daysAgo(1), 'high'),
    buildView('c', 'stzb', ['AI'], daysAgo(1), 'high'),
    buildView('d', 'hn', ['AI'], daysAgo(10), 'high'),
  ]
  const criteria: FilterCriteria = {
    source: 'hn',
    term: 'AI',
    range: '7d',
    importance: 'high',
  }
  const filtered = filterViews(views, criteria, NOW)
  assert.deepEqual(filtered.map((v) => v.id), ['a'], '只有 a 四条件全满足')
})

// ---------- parseCriteria 默认 ----------
test('parseCriteria：空字符串返回全默认值', () => {
  const { criteria, sortKey } = parseCriteria('')
  assert.deepEqual(criteria, ALL_DEFAULT)
  assert.equal(sortKey, 'default')
})

// ---------- sortViews 独立在 sort.test ----------
