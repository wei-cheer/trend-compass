import test from 'node:test'
import assert from 'node:assert/strict'
import { findNewMatches } from '../src/modules/flare/events.js'
import type { SweepSnapshot } from '../src/modules/sweep/types.js'

function makeSnapshot(overrides: Partial<SweepSnapshot> = {}): SweepSnapshot {
  return {
    sweptAt: '2026-11-26T10:00:00.000Z',
    beacons: [
      {
        id: 'hn-1',
        title: 'AI news',
        url: 'https://example.com/1',
        source: 'fake',
        score: 10,
        publishedAt: '2026-11-26T09:00:00.000Z',
      },
      {
        id: 'hn-3',
        title: 'Another story',
        url: 'https://example.com/3',
        source: 'fake',
        score: 5,
        publishedAt: '2026-11-26T09:10:00.000Z',
      },
    ],
    matches: [
      { beaconId: 'hn-1', matchedTerms: ['AI', 'LLM'] },
      { beaconId: 'hn-2', matchedTerms: [] },
    ],
    audits: [],
    model: 'fake-model',
    status: 'ok',
    ...overrides,
  }
}

test('已见键不重复；新增命中词会被检出，且不修改入参 Set', () => {
  const seen = new Set(['hn-1|AI'])

  const fresh = findNewMatches(makeSnapshot(), seen)

  assert.deepEqual(
    fresh,
    [{ beaconId: 'hn-1', matchedTerms: ['LLM'] }],
    '只应返回本次新增的词'
  )
  assert.equal(seen.size, 1, '不应修改入参 Set')
  assert.equal(seen.has('hn-1|LLM'), false, '新增键应由调用方决定是否累加')
})

test('同一 beacon 多个新词聚合成一条；空命中词忽略；组合键按 beaconId + 词 判定', () => {
  const seen = new Set(['hn-1|AI', 'hn-1|LLM', 'hn-2|x'])

  const snapshot = makeSnapshot({
    matches: [
      { beaconId: 'hn-1', matchedTerms: ['AI', 'LLM'] },
      { beaconId: 'hn-2', matchedTerms: [] },
      { beaconId: 'hn-3', matchedTerms: ['X', 'Y'] },
    ],
  })

  const fresh = findNewMatches(snapshot, seen)

  assert.deepEqual(
    fresh,
    [{ beaconId: 'hn-3', matchedTerms: ['X', 'Y'] }],
    '一个 beacon 的多个新词应合成一条事件，空数组不产生条目'
  )
})
