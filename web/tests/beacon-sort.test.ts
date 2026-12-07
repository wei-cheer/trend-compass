import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sortViews,
  type BeaconView,
  type SortKey,
} from '../src/beacon-filter.js'

const NOW = Date.parse('2026-12-07T00:00:00.000Z')
const DAY_MS = 86_400_000
function daysAgo(days: number): string { return new Date(NOW - days * DAY_MS).toISOString() }

function view(
  id: string,
  publishedAtDaysAgo: number,
  score: number,
  importance?: 'urgent' | 'high' | 'medium' | 'low',
  relevance?: number
): BeaconView {
  return {
    id,
    title: id,
    url: `https://example.com/${id}`,
    source: 'hn',
    score,
    publishedAt: daysAgo(publishedAtDaysAgo),
    matchedTerms: [],
    ...(importance !== undefined ? { importance } : {}),
    ...(relevance !== undefined ? { relevance } : {}),
  }
}

function order(views: BeaconView[]): string[] { return views.map((v) => v.id) }

// ---------- 必不改入参 ----------
test('sortViews：返回新数组，绝不改原数组顺序', () => {
  const original = [view('a', 1, 1), view('b', 2, 2), view('c', 3, 3)]
  const snapshot = order(original)
  sortViews(original, 'publishedAt')
  assert.deepEqual(order(original), snapshot, '原数组顺序必须不变')
})

// ---------- default ----------
test("sortViews: default 保持原顺序（也要返回新数组）", () => {
  const v = [view('a', 1, 10), view('b', 2, 5), view('c', 3, 20)]
  const sorted = sortViews(v, 'default')
  assert.deepEqual(order(sorted), ['a', 'b', 'c'])
  assert.notStrictEqual(sorted, v, '应是新数组')
})

// ---------- publishedAt ----------
test('sortViews: publishedAt 降序（新的在前）；NaN 排最后', () => {
  const v = [
    { ...view('old', 10, 1), publishedAt: daysAgo(10) },
    { ...view('bad', 1, 1), publishedAt: 'not-a-date' },
    { ...view('new', 1, 1), publishedAt: daysAgo(1) },
  ]
  const sorted = sortViews(v, 'publishedAt')
  assert.deepEqual(order(sorted), ['new', 'old', 'bad'])
})

// ---------- score ----------
test('sortViews: score 降序；并列按 publishedAt 降序', () => {
  const v = [
    view('low-score', 1, 5),
    view('tie-old', 5, 10),
    view('tie-new', 1, 10),
    view('high-score', 1, 20),
  ]
  const sorted = sortViews(v, 'score')
  assert.deepEqual(order(sorted), ['high-score', 'tie-new', 'tie-old', 'low-score'])
})

// ---------- importance ----------
test('sortViews: importance 档位顺序 urgent(4) > high(3) > medium(2) > low(1) > 缺席(0)', () => {
  const v = [
    view('low', 1, 1, 'low'),
    view('absent', 1, 1), // 缺席
    view('urgent', 1, 1, 'urgent'),
    view('medium', 1, 1, 'medium'),
    view('high', 1, 1, 'high'),
  ]
  const sorted = sortViews(v, 'importance')
  assert.deepEqual(order(sorted), ['urgent', 'high', 'medium', 'low', 'absent'])
})

test('sortViews: importance 并列按 publishedAt 降序', () => {
  const v = [
    view('urgent-old', 5, 1, 'urgent'),
    view('urgent-new', 1, 1, 'urgent'),
  ]
  const sorted = sortViews(v, 'importance')
  assert.deepEqual(order(sorted), ['urgent-new', 'urgent-old'])
})

// ---------- relevance ----------
test('sortViews: relevance 降序；缺席排最后；并列按 publishedAt 降序', () => {
  const v = [
    { ...view('no-rel', 1, 1), relevance: undefined }, // 缺席
    { ...view('low-rel', 1, 1), relevance: 40 },
    { ...view('high-rel', 1, 1), relevance: 90 },
  ]
  const sorted = sortViews(v, 'relevance')
  assert.deepEqual(order(sorted), ['high-rel', 'low-rel', 'no-rel'])
})

test('sortViews: relevance 并列按 publishedAt 降序', () => {
  const v = [
    { ...view('tied-old', 5, 1), relevance: 70 },
    { ...view('tied-new', 1, 1), relevance: 70 },
  ]
  const sorted = sortViews(v, 'relevance')
  assert.deepEqual(order(sorted), ['tied-new', 'tied-old'])
})

// ---------- 五种 sortKey 都能处理空数组 ----------
test('sortViews: 空数组五种 sortKey 都返回 [] 且不改入参', () => {
  for (const key of ['default', 'publishedAt', 'score', 'importance', 'relevance'] as SortKey[]) {
    const arr: BeaconView[] = []
    const result = sortViews(arr, key)
    assert.deepEqual(result, [], `${key} 空数组应返回 []`)
    assert.notStrictEqual(result, arr, `${key} 应是新数组`)
  }
})
