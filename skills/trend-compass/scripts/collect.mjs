#!/usr/bin/env node
// 双路径采集：本地 API 优先，探测失败静默降级为自抓 HackerNews
// 约定：stdout 只输出 JSON，诊断写 stderr；任何失败都输出空结果并退出码 0

const DEFAULT_PROBE_URL = 'http://localhost:3001/api/probe/status'
const DEFAULT_LATEST_URL = 'http://localhost:3001/api/sweep/latest'
const DEFAULT_HN_TOP_URL = 'https://hacker-news.firebaseio.com/v0/topstories.json'
const HN_ITEM_URL = (id) => `https://hacker-news.firebaseio.com/v0/item/${id}.json`

const PROBE_TIMEOUT_MS = 2000
const API_TIMEOUT_MS = 3000
const HN_TIMEOUT_MS = 5000
const HN_CONCURRENCY = 5
const DEFAULT_LIMIT = 10

export function normalizeHnStory(item) {
  const id = `hn-${item.id}`
  const seconds = Number(item.time) || 0

  return {
    id,
    title: typeof item.title === 'string' ? item.title : '',
    // HN 的 Ask/Show 帖没有外链，回退到讨论页
    url: typeof item.url === 'string' && item.url ? item.url : `https://news.ycombinator.com/item?id=${item.id}`,
    source: 'hackernews',
    score: Number(item.score) || 0,
    publishedAt: new Date(seconds * 1000).toISOString(),
  }
}

export function filterByKeyword(beacons, keyword) {
  if (typeof keyword !== 'string' || keyword.trim() === '') return beacons
  const needle = keyword.trim().toLowerCase()
  return beacons.filter((beacon) => String(beacon.title ?? '').toLowerCase().includes(needle))
}

// 两条路径字段一致性的唯一收口：所有缺省值都在这里补
export function buildCollectResult(input = {}) {
  const mode = input.mode === 'api' ? 'api' : 'fallback'

  return {
    mode,
    fetchedAt:
      typeof input.fetchedAt === 'string' && input.fetchedAt ? input.fetchedAt : new Date().toISOString(),
    keyword: typeof input.keyword === 'string' ? input.keyword : '',
    beacons: Array.isArray(input.beacons) ? input.beacons : [],
    matches: Array.isArray(input.matches) ? input.matches : [],
    // 降级路径没有 AI 审核
    audits: mode === 'api' && Array.isArray(input.audits) ? input.audits : [],
    model: mode === 'api' ? (typeof input.model === 'string' ? input.model : null) : null,
    status: mode === 'api' && input.status !== 'degraded' ? 'ok' : 'degraded',
  }
}

async function fetchJson(url, fetchFn, timeoutMs) {
  // 用显式 setTimeout + AbortController：AbortSignal.timeout 的定时器是 unref 的，
  // 在极端情况下不会阻止进程提前退出，这里要保证超时一定会真正触发
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs)

  try {
    const response = await fetchFn(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0

  async function run() {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index], index)
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

async function collectFromApi({ fetchFn, keyword, limit, latestUrl, now }) {
  const snapshotResponse = await fetchJson(latestUrl, fetchFn, API_TIMEOUT_MS)
  const snapshot = snapshotResponse?.latest ?? null

  if (!snapshot) {
    return buildCollectResult({ mode: 'api', fetchedAt: now(), keyword })
  }

  const beacons = filterByKeyword(
    Array.isArray(snapshot.beacons) ? snapshot.beacons : [],
    keyword
  ).slice(0, limit)
  const keptIds = new Set(beacons.map((beacon) => beacon.id))

  return buildCollectResult({
    mode: 'api',
    fetchedAt: now(),
    keyword,
    beacons,
    matches: (Array.isArray(snapshot.matches) ? snapshot.matches : []).filter((match) =>
      keptIds.has(match.beaconId)
    ),
    audits: (Array.isArray(snapshot.audits) ? snapshot.audits : []).filter((audit) =>
      keptIds.has(audit.beaconId)
    ),
    model: snapshot.model,
    status: snapshot.status,
  })
}

async function collectFromHackerNews({ fetchFn, keyword, limit, hnTopUrl, now }) {
  const ids = await fetchJson(hnTopUrl, fetchFn, HN_TIMEOUT_MS)
  if (!Array.isArray(ids)) throw new Error('topstories 返回结构异常')

  const wanted = ids.slice(0, limit)
  const items = await mapWithConcurrency(wanted, HN_CONCURRENCY, async (id) => {
    try {
      return await fetchJson(HN_ITEM_URL(id), fetchFn, HN_TIMEOUT_MS)
    } catch {
      // 单条失败不影响其余
      return null
    }
  })

  const beacons = items
    .filter((item) => item && item.title)
    .map((item) => normalizeHnStory(item))

  return buildCollectResult({
    mode: 'fallback',
    fetchedAt: now(),
    keyword,
    beacons: filterByKeyword(beacons, keyword).slice(0, limit),
  })
}

export async function collect(options = {}) {
  const fetchFn = options.fetchFn ?? fetch
  const keyword = typeof options.keyword === 'string' ? options.keyword.trim() : ''
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.floor(options.limit) : DEFAULT_LIMIT
  const probeUrl = options.probeUrl ?? DEFAULT_PROBE_URL
  const latestUrl = options.latestUrl ?? DEFAULT_LATEST_URL
  const hnTopUrl = options.hnTopUrl ?? DEFAULT_HN_TOP_URL
  const now = options.now ?? (() => new Date().toISOString())

  let apiOnline = false
  try {
    const probe = await fetchJson(probeUrl, fetchFn, PROBE_TIMEOUT_MS)
    apiOnline = probe?.state === 'online'
  } catch {
    apiOnline = false
  }

  if (apiOnline) {
    try {
      return await collectFromApi({ fetchFn, keyword, limit, latestUrl, now })
    } catch (error) {
      process.stderr.write(`collect: 后端不可用，降级自抓（${error.message}）\n`)
    }
  }

  try {
    return await collectFromHackerNews({ fetchFn, keyword, limit, hnTopUrl, now })
  } catch (error) {
    process.stderr.write(`collect: HackerNews 也不可用，返回空结果（${error.message}）\n`)
    return buildCollectResult({ mode: 'fallback', fetchedAt: now(), keyword })
  }
}

function parseArgs(argv) {
  const options = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--keyword') {
      options.keyword = argv[i + 1]
      i += 1
    } else if (arg === '--limit') {
      options.limit = Number(argv[i + 1])
      i += 1
    }
  }
  return options
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href) {
  const result = await collect(parseArgs(process.argv.slice(2)))
  process.stdout.write(`${JSON.stringify(result)}\n`)
  // 技能不能让调用方因网络崩而失败
  process.exitCode = 0
}
