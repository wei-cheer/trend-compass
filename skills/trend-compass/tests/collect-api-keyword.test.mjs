import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, matchesKeyword } from '../scripts/collect.mjs'

const NOW = '2026-11-26T15:00:00.000Z'
const now = () => NOW

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function apiFetch({ beacons, matches = [] }) {
  return async (url) => {
    const target = String(url)
    if (target.includes('/api/probe/status')) return jsonResponse({ state: 'online' })
    if (target.includes('/api/sweep/latest')) {
      return jsonResponse({
        mode: 'memory',
        latest: { sweptAt: NOW, beacons, matches, audits: [], model: 'Qwen/Qwen2.5-7B-Instruct', status: 'ok' },
        history: [],
      })
    }
    throw new Error(`unexpected url ${url}`)
  }
}

const stzbBeacon = {
  id: 'beacon-1',
  title: 'STZB 新赛季公告',
  url: 'https://example.com/1',
  source: 'stzb',
  score: 0,
  publishedAt: NOW,
}

test('核心回归：别名命中（title 无原词）的项应被保留', async () => {
  const result = await collect({
    fetchFn: apiFetch({
      beacons: [stzbBeacon],
      matches: [{ beaconId: 'beacon-1', matchedTerms: ['率土之滨'] }],
    }),
    now,
    keyword: '率土之滨',
  })

  assert.equal(result.mode, 'api')
  assert.equal(result.beacons.length, 1, 'matchedTerms 含关键词即应保留，不能只看 title')
  assert.equal(result.beacons[0]?.id, 'beacon-1')
})

test('传别名本身：title 字面兜底应保留', async () => {
  const result = await collect({
    fetchFn: apiFetch({
      beacons: [stzbBeacon],
      matches: [{ beaconId: 'beacon-1', matchedTerms: ['率土之滨'] }],
    }),
    now,
    keyword: 'STZB',
  })

  assert.equal(result.beacons.length, 1, 'keyword 是别名时应靠 title 字面保留')
})

test('keyword 为空：全部保留', async () => {
  const other = { ...stzbBeacon, id: 'beacon-2', title: 'Other news' }
  const result = await collect({
    fetchFn: apiFetch({ beacons: [stzbBeacon, other], matches: [] }),
    now,
    keyword: '',
  })

  assert.equal(result.beacons.length, 2, '空关键词不应筛选')
})

test('matchedTerms 不命中且 title 不含：剔除', async () => {
  const result = await collect({
    fetchFn: apiFetch({
      beacons: [stzbBeacon],
      matches: [{ beaconId: 'beacon-1', matchedTerms: ['其他词'] }],
    }),
    now,
    keyword: '率土之滨',
  })

  assert.equal(result.beacons.length, 0, '两级都不命中应剔除')
})

test('matchesKeyword 大小写不敏感', () => {
  assert.equal(matchesKeyword({ id: 'beacon-1', title: '' }, ['STZB'], 'stzb'), true)
})

test('matchesKeyword 双向子串：关键词是命中词的前缀应命中', () => {
  assert.equal(matchesKeyword({ title: 'STZB 赛季更新' }, ['率土之滨'], '率土'), true)
})

test('matchesKeyword 双向子串：不互相包含且 title 也不含应剔除', () => {
  assert.equal(matchesKeyword({ title: 'STZB 赛季更新' }, ['其他词'], '率土'), false)
})
