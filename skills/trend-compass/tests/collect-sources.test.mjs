import test from 'node:test'
import assert from 'node:assert/strict'
import { collect } from '../scripts/collect.mjs'

const NOW = '2026-11-26T15:00:00.000Z'
const now = () => NOW
const STZB_URL = 'https://stzb.example/notice/index.html'
const HN_TOP_URL = 'https://hn.example/topstories.json'
const utf8Decode = (buffer) => new TextDecoder('utf-8').decode(buffer)

const FIXTURE = `
<ul>
  <li class="item"><a href="//stzb.163.com/timeline/m20261124001" title="11-24 新赛季开启公告"><p class="p-tit">11-24 新赛季开启公告</p></a></li>
  <li class="item"><a href="/notice/2026/11/20/abc_1.html" title="关于平衡性调整的说明"><p class="p-tit">11-20 关于平衡性调整的说明</p></a></li>
  <li class="item"><a href="/notice/2026/11/18/noid.html"><p class="p-tit">11-18 没有 title 属性</p></a></li>
  <li class="item"><a href="//stzb.163.com/timeline/m20261332002" title="脏日期"><p class="p-tit">13-32 脏日期</p></a></li>
</ul>
`

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function htmlResponse(html) {
  return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(html).buffer }
}

function makeManyItems(count) {
  const items = Array.from({ length: count }, (_, i) => {
    const day = String(i + 1).padStart(2, '0')
    return `<li class="item"><a href="/notice/2026/11/${day}/n${i}.html" title="公告${i}"><p class="p-tit">11-24 公告${i}</p></a></li>`
  }).join('')
  return `<ul>${items}</ul>`
}

const apiSnapshot = {
  mode: 'memory',
  latest: {
    sweptAt: NOW,
    beacons: [
      { id: 'hn-1', title: 'AI news', url: 'https://example.com/1', source: 'hackernews', score: 9, publishedAt: NOW },
    ],
    matches: [{ beaconId: 'hn-1', matchedTerms: ['AI'] }],
    audits: [],
    model: 'Qwen/Qwen2.5-7B-Instruct',
    status: 'ok',
  },
  history: [],
}

// 按 URL 分发：stzb / HN 顶帖 / HN 单条 / api probe / api latest
function makeFetch({
  stzbMode = 'ok',
  hnMode = 'ok',
  apiMode = 'down',
  stzbHtml = FIXTURE,
  hnIds = [1, 2, 3],
  calls = [],
} = {}) {
  return async (url) => {
    const target = String(url)
    calls.push(target)

    if (target.includes('/api/probe/status')) {
      return apiMode === 'ok' ? jsonResponse({ state: 'online' }) : jsonResponse({ error: 'down' }, 503)
    }
    if (target.includes('/api/sweep/latest')) return jsonResponse(apiSnapshot)
    if (/stzb\.(163\.com|example)/.test(target)) {
      if (stzbMode === 'throw') throw new Error('stzb down')
      return htmlResponse(stzbHtml)
    }
    if (target.includes('topstories') || target === HN_TOP_URL) {
      if (hnMode === 'throw') throw new Error('hn down')
      return jsonResponse(hnIds)
    }
    if (target.includes('/v0/item/')) {
      const id = Number(target.match(/item\/(\d+)/)?.[1])
      return jsonResponse({ id, title: `Story ${id}`, score: id, time: 1_700_000_000, url: `https://example.com/${id}` })
    }
    throw new Error(`unexpected url ${url}`)
  }
}

test('双源都通：sources 严格等于 [stzb, hackernews]，且 beacons[0].source 为 stzb', async () => {
  const result = await collect({
    fetchFn: makeFetch(),
    now,
    keyword: '',
    limit: 10,
    stzbUrl: STZB_URL,
    hnTopUrl: HN_TOP_URL,
    decodeFn: utf8Decode,
  })

  assert.deepEqual(result.sources, ['stzb', 'hackernews'], '顺序必须 stzb 在前')
  assert.equal(result.beacons[0]?.source, 'stzb', 'stzb 的结果应排在最前')
})

test('stzb 抛错、HN 通：sources 严格等于 [hackernews]，不抛', async () => {
  const result = await collect({
    fetchFn: makeFetch({ stzbMode: 'throw' }),
    now,
    keyword: '',
    limit: 10,
    stzbUrl: STZB_URL,
    hnTopUrl: HN_TOP_URL,
    decodeFn: utf8Decode,
  })

  assert.deepEqual(result.sources, ['hackernews'])
  assert.equal(result.mode, 'fallback')
})

test('两源都抛：sources 严格为空，beacons 空，status 为 degraded', async () => {
  const result = await collect({
    fetchFn: makeFetch({ stzbMode: 'throw', hnMode: 'throw' }),
    now,
    keyword: '',
    limit: 10,
    stzbUrl: STZB_URL,
    hnTopUrl: HN_TOP_URL,
    decodeFn: utf8Decode,
  })

  assert.deepEqual(result.sources, [])
  assert.deepEqual(result.beacons, [])
  assert.equal(result.status, 'degraded')
})

test('总条数上限：两源各 10 条 + limit 3 → beacons.length 为 3', async () => {
  const result = await collect({
    fetchFn: makeFetch({ stzbHtml: makeManyItems(10), hnIds: Array.from({ length: 10 }, (_, i) => i + 1) }),
    now,
    keyword: '',
    limit: 3,
    stzbUrl: STZB_URL,
    hnTopUrl: HN_TOP_URL,
    decodeFn: utf8Decode,
  })

  assert.equal(result.beacons.length, 3, 'limit 是总条数上限，不是每源')
})

test('api 模式：sources 严格为空，且一次都不请求 stzb / HN', async () => {
  const calls = []
  const result = await collect({
    fetchFn: makeFetch({ apiMode: 'ok', calls }),
    now,
    keyword: '',
    limit: 10,
    stzbUrl: STZB_URL,
    hnTopUrl: HN_TOP_URL,
    decodeFn: utf8Decode,
  })

  assert.equal(result.mode, 'api')
  assert.deepEqual(result.sources, [])
  assert.equal(calls.some((url) => /stzb\./.test(url)), false, 'api 模式不应请求 stzb')
  assert.equal(
    calls.some((url) => url.includes('topstories') || url.includes('hacker-news') || url.includes('hn.example')),
    false,
    'api 模式不应请求 HN'
  )
})

test('stzbUrl 透传：fetchFn 收到的 calls 里出现自定义 stzb 地址', async () => {
  const calls = []
  const customStzbUrl = 'https://stzb.example/x'

  await collect({
    fetchFn: makeFetch({ calls }),
    now,
    keyword: '',
    limit: 10,
    stzbUrl: customStzbUrl,
    hnTopUrl: HN_TOP_URL,
    decodeFn: utf8Decode,
  })

  assert.ok(calls.includes(customStzbUrl), `应请求自定义 stzb 地址，实际：${calls.join(', ')}`)
})
