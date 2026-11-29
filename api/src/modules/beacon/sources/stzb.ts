import type { Beacon, BeaconSource } from '../types.js'

export const STZB_NOTICE_URL = 'https://stzb.163.com/notice/index.html'
export const STZB_MAX_ITEMS = 10
export const STZB_TIMEOUT_MS = 8000

export type StzbDecodeFn = (buffer: ArrayBuffer) => string

// 官方站是 gb2312，必须按字节解码；用 res.text() 会按 UTF-8 解，标题全乱码
export function decodeGb2312(buffer: ArrayBuffer): string {
  return new TextDecoder('gbk').decode(buffer)
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
}

function decodeEntities(text: string): string {
  return text.replace(/&(amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity] ?? entity)
}

// href 补全协议：协议相对 // → https://，已是绝对地址的原样保留
function normalizeUrl(href: string): string {
  if (href.startsWith('//')) return `https:${href}`
  if (/^https?:\/\//i.test(href)) return href
  return `https://stzb.163.com/${href.replace(/^\/+/, '')}`
}

// 稳定 id：新格式 timeline/m(…NR) 取整串，老格式 notice/年/月/日/(xxxx.html) 取文件名，兜底 href 去非字母数字
export function extractStzbId(href: string): string {
  const timeline = href.match(/timeline\/m([0-9A-Za-z]+)/)
  if (timeline) return `stzb-${timeline[1]}`

  const notice = href.match(/notice\/\d{4}\/\d{2}\/\d{2}\/([0-9A-Za-z_]+)\.html/)
  if (notice) return `stzb-${notice[1]}`

  return `stzb-${href.replace(/[^A-Za-z0-9]/g, '')}`
}

function toUtcDate(year: string, month: string, day: string): string {
  const iso = `${year}-${month}-${day}T00:00:00.000Z`
  // 月份 13、日期 32 这类脏数据会得到 Invalid Date，统一兜底 epoch
  return Number.isNaN(Date.parse(iso)) ? new Date(0).toISOString() : iso
}

// 日期优先级：URL 里的 YYYYMMDD → URL 路径的年/月/日 → p-tit 的月日 + 当前年 → epoch
export function parseStzbDate(href: string, pTitle: string): string {
  const timeline = href.match(/timeline\/m(\d{4})(\d{2})(\d{2})/)
  if (timeline) return toUtcDate(timeline[1], timeline[2], timeline[3])

  const notice = href.match(/notice\/(\d{4})\/(\d{2})\/(\d{2})\//)
  if (notice) return toUtcDate(notice[1], notice[2], notice[3])

  const monthDay = pTitle.match(/(\d{2})-(\d{2})/)
  if (monthDay) return toUtcDate(String(new Date().getUTCFullYear()), monthDay[1], monthDay[2])

  return new Date(0).toISOString()
}

// 服务端渲染的列表：每个 <li class="item"> 里只取第一个 <a>，最多 10 条
export function parseNoticeHtml(html: string): Beacon[] {
  const beacons: Beacon[] = []
  const itemPattern = /<li\b[^>]*class="[^"]*\bitem\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi

  let item: RegExpExecArray | null = itemPattern.exec(html)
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
        url: normalizeUrl(href),
        source: 'stzb',
        score: 0,
        publishedAt: parseStzbDate(href, decodeEntities(pTitle)),
      })
    }

    item = itemPattern.exec(html)
  }

  return beacons
}

// fetchFn / decodeFn 可注入：离线测试传假 fetch + UTF-8 解码器，生产走真实实现
export function createStzbSource(
  fetchFn: typeof fetch = globalThis.fetch,
  decodeFn: StzbDecodeFn = decodeGb2312
): BeaconSource {
  return {
    name: 'stzb',
    async collect() {
      const response = await fetchFn(STZB_NOTICE_URL, { signal: AbortSignal.timeout(STZB_TIMEOUT_MS) })
      if (!response.ok) throw new Error(`stzb 公告页返回 ${response.status}`)

      return parseNoticeHtml(decodeFn(await response.arrayBuffer()))
    },
  }
}
