import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildQuery,
  buildHistoryUrl,
  parseCriteria,
  type FilterCriteria,
  type SortKey,
} from '../src/beacon-filter.js'

const DEFAULT: FilterCriteria = { source: '', term: '', range: 'all', importance: '' }

// ---------- parseCriteria ----------
test('parseCriteria：空字符串/只有 ? 都返回全默认', () => {
  assert.deepEqual(parseCriteria(''), { criteria: DEFAULT, sortKey: 'default' })
  assert.deepEqual(parseCriteria('?'), { criteria: DEFAULT, sortKey: 'default' })
})

test('parseCriteria：完整 ?source=stzb&term=AI&range=7d&importance=high&sort=relevance', () => {
  const { criteria, sortKey } = parseCriteria(
    '?source=stzb&term=AI&range=7d&importance=high&sort=relevance'
  )
  assert.deepEqual(criteria, {
    source: 'stzb',
    term: 'AI',
    range: '7d',
    importance: 'high',
  })
  assert.equal(sortKey, 'relevance')
})

test('parseCriteria：非法值兜底为默认', () => {
  const { criteria, sortKey } = parseCriteria(
    '?range=99d&importance=critical&sort=weird'
  )
  assert.equal(criteria.range, 'all', '非法 range 回退 all')
  assert.equal(criteria.importance, '', '非法 importance 回退空')
  assert.equal(sortKey, 'default', '非法 sort 回退 default')
})

test('parseCriteria：缺省字段回退默认；多余字段忽略', () => {
  const { criteria, sortKey } = parseCriteria('?source=hn&foo=bar')
  assert.deepEqual(criteria, { ...DEFAULT, source: 'hn' })
  assert.equal(sortKey, 'default')
})

test('parseCriteria：+ / URL 编码正确解码', () => {
  const { criteria } = parseCriteria(
    '?term=%E7%8E%87%E5%9C%9F%E4%B9%8B%E6%BB%A8&source=%2Bhn'
  )
  assert.equal(criteria.term, '率土之滨', '中文应正确解码')
  assert.equal(criteria.source, '+hn', '%2B 应解码为 +')
})

// ---------- buildQuery ----------
test('buildQuery：全默认返回空字符串（不带 ?）', () => {
  assert.equal(buildQuery(DEFAULT, 'default'), '')
})

test('buildQuery：有非默认值返回带前导 ? 的查询串，默认值省略', () => {
  const q1 = buildQuery({ source: 'hn', term: '', range: 'all', importance: '' }, 'default')
  assert.equal(q1, '?source=hn')

  const q2 = buildQuery({ source: '', term: 'AI', range: 'all', importance: '' }, 'default')
  assert.equal(q2, '?term=AI')

  const q3 = buildQuery(DEFAULT, 'relevance')
  assert.equal(q3, '?sort=relevance')

  const q4 = buildQuery(
    { source: 'stzb', term: '率土之滨', range: '7d', importance: 'high' },
    'relevance'
  )
  // 顺序不硬锁，但必须全部包含
  assert.ok(q4.startsWith('?'), '应以 ? 开头')
  assert.ok(q4.includes('source=stzb'))
  assert.ok(q4.includes('sort=relevance'))
  // 中文应被编码
  assert.ok(q4.includes('%E7%8E%87%E5%9C%9F%E4%B9%8B%E6%BB%A8'), '中文应编码')
})

test('buildQuery / parseCriteria：往返一致（parse(build(x)) === x）', () => {
  const cases: Array<{ c: FilterCriteria; s: SortKey }> = [
    { c: DEFAULT, s: 'default' },
    { c: { ...DEFAULT, source: 'stzb' }, s: 'default' },
    { c: { ...DEFAULT, range: '24h', importance: 'urgent' }, s: 'score' },
    { c: { source: '', term: '率土之滨', range: '7d', importance: 'high' }, s: 'relevance' },
  ]
  for (const { c, s } of cases) {
    const q = buildQuery(c, s)
    const parsed = parseCriteria(q)
    assert.deepEqual(parsed.criteria, c, `往返 criteria 不一致: ${JSON.stringify(c)}`)
    assert.equal(parsed.sortKey, s, `往返 sortKey 不一致: ${s}`)
  }
})

// ---------- parseCriteria 处理 search 前导 ? 有无都行 ----------
test('parseCriteria：有 ? / 无 ? 都能解析', () => {
  const withQ = parseCriteria('?source=hn')
  const withoutQ = parseCriteria('source=hn')
  assert.deepEqual(withQ, withoutQ)
})

// ---------- Step 30 回归锁：筛选写回 URL 保留 hash 路由 ----------
test('buildHistoryUrl：写回 URL 保留 hash；无 hash 时不追加尾部 #', () => {
  assert.equal(buildHistoryUrl('?range=7d', '/', '#/beacons'), '?range=7d#/beacons')
  assert.equal(buildHistoryUrl('', '/', '#/beacons'), '/#/beacons')
  assert.equal(buildHistoryUrl('?range=7d', '/', ''), '?range=7d')
  assert.equal(buildHistoryUrl('', '/', ''), '/')
})
