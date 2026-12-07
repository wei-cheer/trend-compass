#!/usr/bin/env node
// stzb 官方公告离线源：从 api/src/modules/beacon/sources/stzb.ts 移植，零依赖

export const STZB_NOTICE_URL = 'https://stzb.163.com/notice/index.html'
export const STZB_TIMEOUT_MS = 8000
export const STZB_MAX_ITEMS = 10

// 官方站是 gb2312，必须按字节解码；小 icu 构建没有 'gbk' 时回退 utf-8（会乱码但不崩）
export function decodeGb2312(buffer) {
  try {
    return new TextDecoder('gbk').decode(buffer)
  } catch {
    return new TextDecoder('utf-8').decode(buffer)
  }
}

const ENTITIES = {
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
}

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity] ?? entity)
}

// href 补全：协议相对 // → https://，绝对地址原样，站内相对拼 https://stzb.163.com/
export function normalizeStzbUrl(href) {
  const value = String(href ?? '')
  if (value.startsWith('//')) return `https:${value}`
  if (/^https?:\/\//i.test(value)) return value
  return `https://stzb.163.com/${value.replace(/^\/+/, '')}`
}

// 稳定 id：timeline/m(…) 取整串，notice/年/月/日/(xxxx.html) 取文件名，兜底去非字母数字
export function extractStzbId(href) {
  const value = String(href ?? '')
  const timeline = value.match(/timeline\/m([0-9A-Za-z]+)/)
  if (timeline) return `stzb-${timeline[1]}`

  const notice = value.match(/notice\/\d{4}\/\d{2}\/\d{2}\/([0-9A-Za-z_]+)\.html/)
  if (notice) return `stzb-${notice[1]}`

  return `stzb-${value.replace(/[^A-Za-z0-9]/g, '')}`
}

function toUtcDate(year, month, day) {
  const iso = `${year}-${month}-${day}T00:00:00.000Z`
  // 月份 13、日期 32 这类脏数据会得到 Invalid Date，统一兜底 epoch
  return Number.isNaN(Date.parse(iso)) ? new Date(0).toISOString() : iso
}

// 日期优先级：URL 的 YYYYMMDD → URL 路径年/月/日 → p-tit 月日 + currentYear（可注入）→ epoch
export function parseStzbDate(href, pTitle, currentYear = new Date().getUTCFullYear()) {
  const value = String(href ?? '')

  const timeline = value.match(/timeline\/m(\d{4})(\d{2})(\d{2})/)
  if (timeline) return toUtcDate(timeline[1], timeline[2], timeline[3])

  const notice = value.match(/notice\/(\d{4})\/(\d{2})\/(\d{2})\//)
  if (notice) return toUtcDate(notice[1], notice[2], notice[3])

  const monthDay = String(pTitle ?? '').match(/(\d{2})-(\d{2})/)
  if (monthDay) return toUtcDate(String(currentYear), monthDay[1], monthDay[2])

  return new Date(0).toISOString()
}

// 服务端渲染列表：每个 <li class="item"> 里只取第一个 <a>，且有 href + title 才收，最多 10 条
export function parseStzbHtml(html, currentYear = new Date().getUTCFullYear()) {
  const beacons = []
  const source = String(html ?? '')
  const itemPattern = /<li\b[^>]*class="[^"]*\bitem\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi

  let item = itemPattern.exec(source)
  while (item && beacons.length < STZB_MAX_ITEMS) {
    const anchor = item[1].match(/<a\b[^>]*>/i)?.[0]
    const href = anchor?.match(/\bhref="([^"]*)"/i)?.[1]
    const rawTitle = anchor?.match(/\btitle="([^"]*)"/i)?.[1]

    if (href && rawTitle) {
      // 显示日期只在 p-tit 里（"11-24 标题"），URL 里没有日期时才用它
      const pTitle = item[1].match(/<p\b[^>]*class="[^"]*p-tit[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? ''

      beacons.push({
        id: extractStzbId(href),
        title: decodeEntities(rawTitle),
        url: normalizeStzbUrl(href),
        source: 'stzb',
        score: 0,
        publishedAt: parseStzbDate(href, decodeEntities(pTitle), currentYear),
      })
    }

    item = itemPattern.exec(source)
  }

  return beacons
}

function filterByKeyword(beacons, keyword) {
  if (typeof keyword !== 'string' || keyword.trim() === '') return beacons
  const needle = keyword.trim().toLowerCase()
  return beacons.filter((beacon) => String(beacon.title ?? '').toLowerCase().includes(needle))
}

// fetchFn / decodeFn / stzbUrl / now 均可注入：离线测试传假 fetch + UTF-8 解码器
export async function collectFromStzb({ fetchFn, keyword, limit, stzbUrl, decodeFn, now } = {}) {
  const doFetch = fetchFn ?? fetch
  const url = stzbUrl ?? STZB_NOTICE_URL
  const decode = decodeFn ?? decodeGb2312
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), STZB_TIMEOUT_MS)

  let html
  try {
    const response = await doFetch(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`stzb 公告页返回 ${response.status}`)
    html = decode(await response.arrayBuffer())
  } finally {
    clearTimeout(timer)
  }

  const nowValue = typeof now === 'function' ? now() : new Date().toISOString()
  const currentYear = new Date(nowValue).getUTCFullYear()
  const capped = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : STZB_MAX_ITEMS

  return filterByKeyword(parseStzbHtml(html, currentYear), keyword).slice(0, capped)
}
