import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCollectResult,
  collect,
  filterByKeyword,
  normalizeHnStory,
} from '../scripts/collect.mjs'

const NOW = '2026-11-26T15:00:00.000Z'
const now = () => NOW

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

// 永不返回，但尊重 AbortSignal（模拟后端半死不活）
function hangingResponse(init) {
  return new Promise((_resolve, reject) => {
    const signal = init?.signal
    if (!signal) return
    if (signal.aborted) {
      reject(signal.reason ?? new Error('aborted'))
      return
    }
    signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')))
  })
}

const apiSnapshot = {
  mode: 'memory',
  latest: {
    sweptAt: '2026-11-26T14:59:00.000Z',
    beacons: [
      { id: 'hn-1', title: 'AI news', url: 'https://example.com/1', source: 'hackernews', score: 9, publishedAt: '2026-11-26T14:00:00.000Z' },
    ],
    matches: [{ beaconId: 'hn-1', matchedTerms: ['AI'] }],
    audits: [{ beaconId: 'hn-1', matchedTerms: ['AI'], isReal: true, reason: '相关', degraded: false }],
    model: 'Qwen/Qwen2.5-7B-Instruct',
    status: 'ok',
  },
  history: [],
}

const EXPECTED_KEYS = [
  'mode',
  'fetchedAt',
  'keyword',
  'beacons',
  'matches',
  'audits',
  'model',
  'status',
  'sources',
]

test('probe 通：走 API 路径，快照里的 audits / model / status 原样带入', async () => {
  const calls = []
  const fetchFn = async (url) => {
    calls.push(String(url))
    if (String(url).includes('/api/probe/status')) return jsonResponse({ state: 'online' })
    if (String(url).includes('/api/sweep/latest')) return jsonResponse(apiSnapshot)
    throw new Error(`unexpected url ${url}`)
  }

  const result = await collect({ fetchFn, now })

  assert.equal(result.mode, 'api', 'probe 通时应走 API 路径')
  assert.equal(result.fetchedAt, NOW, 'fetchedAt 应使用注入的时钟')
  assert.equal(result.beacons.length, 1)
  assert.deepEqual(result.matches, [{ beaconId: 'hn-1', matchedTerms: ['AI'] }], '应带快照里的命中')
  assert.equal(result.audits.length, 1, 'API 路径应带真实 AI 审核')
  assert.equal(result.audits[0]?.isReal, true)
  assert.equal(result.model, 'Qwen/Qwen2.5-7B-Instruct', '应透传快照模型')
  assert.equal(result.status, 'ok', '应透传快照状态')
  assert.deepEqual(Object.keys(result), EXPECTED_KEYS, '字段集合应与契约完全一致')
  assert.ok(calls.some((url) => url.includes('/api/probe/status')), '应先探测 probe')
})

test('probe 不通：静默降级抓 HN，并发不超过 5，audits 为空、model 为 null', async () => {
  let inFlight = 0
  let maxInFlight = 0
  const fetchFn = async (url) => {
    const target = String(url)
    if (target.includes('/api/probe/status')) return jsonResponse({ error: 'x' }, 503)
    if (target.includes('topstories')) return jsonResponse(Array.from({ length: 12 }, (_, i) => i + 1))
    if (target.includes('/v0/item/')) {
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 10))
      inFlight -= 1
      const id = Number(target.match(/item\/(\d+)/)?.[1])
      return jsonResponse({ id, title: `Story ${id}`, score: id, time: 1_700_000_000, url: `https://example.com/${id}` })
    }
    throw new Error(`unexpected url ${url}`)
  }

  const result = await collect({ fetchFn, now, limit: 4 })

  assert.equal(result.mode, 'fallback', 'probe 失败应降级')
  assert.equal(result.beacons.length, 4, '应按 limit 截断')
  assert.equal(result.beacons[0]?.id, 'hn-1', 'HN id 应归一化带 hn- 前缀')
  assert.deepEqual(result.audits, [], 'fallback 不应有 AI 审核')
  assert.equal(result.model, null, 'fallback 模型应为 null')
  assert.equal(result.status, 'degraded', 'fallback 状态应为 degraded')
  assert.ok(maxInFlight <= 5, `抓 item 并发应 ≤5，实际 ${maxInFlight}`)
  assert.deepEqual(Object.keys(result), EXPECTED_KEYS, '两条路径字段集合必须一致')
})

test('API 超时：3 秒内不返回也降级，不挂死调用方', async () => {
  const fetchFn = async (url, init) => {
    const target = String(url)
    if (target.includes('/api/probe/status')) return jsonResponse({ state: 'online' })
    if (target.includes('/api/sweep/latest')) return hangingResponse(init)
    if (target.includes('topstories')) return jsonResponse([1])
    return jsonResponse({ id: 1, title: 'Story 1', score: 1, time: 1_700_000_000 })
  }

  const result = await collect({ fetchFn, now })

  assert.equal(result.mode, 'fallback', 'API 超时应降级到 fallback')
  assert.equal(result.audits.length, 0)
  assert.equal(result.status, 'degraded')
})

test('API 非 200：同样降级', async () => {
  const fetchFn = async (url) => {
    const target = String(url)
    if (target.includes('/api/probe/status')) return jsonResponse({ state: 'online' })
    if (target.includes('/api/sweep/latest')) return jsonResponse({ error: 'boom' }, 500)
    if (target.includes('topstories')) return jsonResponse([1])
    return jsonResponse({ id: 1, title: 'Story 1', score: 1, time: 1_700_000_000 })
  }

  const result = await collect({ fetchFn, now })
  assert.equal(result.mode, 'fallback', 'API 非 200 应降级')
  assert.equal(result.beacons.length, 1)
})

test('HN 也挂：返回空结果且不抛错，字段依旧齐全', async () => {
  const fetchFn = async (url) => {
    const target = String(url)
    if (target.includes('/api/probe/status')) return jsonResponse({ error: 'down' }, 503)
    if (target.includes('topstories')) throw new Error('network down')
    throw new Error(`unexpected url ${url}`)
  }

  const result = await collect({ fetchFn, now })
  assert.equal(result.mode, 'fallback')
  assert.deepEqual(result.beacons, [], '双挂时应有空数组而不是抛错')
  assert.deepEqual(result.audits, [])
  assert.equal(result.model, null)
  assert.equal(result.status, 'degraded')
  assert.deepEqual(Object.keys(result), EXPECTED_KEYS)
})

test('keyword 过滤大小写不敏感；normalizeHnStory 字段映射与 URL 回退', () => {
  const beacons = [
    { title: 'AI news', url: 'https://a' },
    { title: 'ai tools', url: 'https://b' },
    { title: 'Rust weekly', url: 'https://c' },
  ]
  assert.deepEqual(filterByKeyword(beacons, 'Ai').map((b) => b.title), ['AI news', 'ai tools'])
  assert.equal(filterByKeyword(beacons, '').length, 3, '空关键词应原样返回')
  assert.equal(filterByKeyword(beacons, undefined).length, 3)

  const mapped = normalizeHnStory({ id: 7, title: 'Mapped', score: 42, time: 1_700_000_000 })
  assert.equal(mapped.id, 'hn-7', 'id 应带 hn- 前缀')
  assert.equal(mapped.title, 'Mapped')
  assert.equal(mapped.source, 'hackernews')
  assert.equal(mapped.score, 42)
  assert.equal(mapped.publishedAt, new Date(1_700_000_000 * 1000).toISOString(), 'time 应换算毫秒')
  assert.match(mapped.url, /item\?id=7$/, '缺 url 时应回退 HN item 链接')
})

test('buildCollectResult 统一补缺省字段，api / fallback 两种输入字段集合完全一致', () => {
  const api = buildCollectResult({ mode: 'api', fetchedAt: NOW, keyword: '', ...apiSnapshot.latest })
  const fallback = buildCollectResult({ mode: 'fallback' })

  assert.deepEqual(Object.keys(api), EXPECTED_KEYS, 'API 结果字段应与契约一致')
  assert.deepEqual(Object.keys(fallback), EXPECTED_KEYS, 'fallback 结果字段应与契约一致')

  assert.equal(fallback.keyword, '', 'keyword 缺省应为空串')
  assert.ok(!Number.isNaN(Date.parse(fallback.fetchedAt)), 'fetchedAt 缺省应为可解析的 ISO')
  assert.deepEqual(fallback.beacons, [])
  assert.deepEqual(fallback.matches, [])
  assert.deepEqual(fallback.audits, [], 'audits 缺省应补空数组')
  assert.equal(fallback.model, null, 'model 缺省应补 null')
  assert.equal(fallback.status, 'degraded', 'fallback 缺省状态应是 degraded')
})
