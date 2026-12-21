import type { SourceConfig } from './source-config.js'
import type { Beacon, BeaconSource } from './types.js'

export type SourceDecodeFn = (buffer: ArrayBuffer) => string

export interface GenericSourceOptions {
  fetchFn?: typeof fetch
  decodeFn?: SourceDecodeFn
}

const DEFAULT_MAX_ITEMS = 10
const DEFAULT_TIMEOUT_MS = 8000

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

// 去标签 + 折叠空白：标题与「从 text 提日期」都按纯文本处理
function toPlainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

// href 补全：协议相对 // → https://，绝对地址原样保留，相对路径补源站域名
function normalizeHref(href: string, sourceUrl: string): string {
  const trimmed = href.trim()
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `${new URL(sourceUrl).origin}/${trimmed.replace(/^\/+/, '')}`
}

interface SimpleSelector {
  tag: string | null
  className: string | null
  id: string | null
}

// §5 的极小选择器子集：tag / .class / tag.class / tag#id；后代、属性、伪类、逗号分组一律不支持
function parseSimpleSelector(selector: string): SimpleSelector | null {
  const matched = selector.trim().match(/^([a-zA-Z][a-zA-Z0-9-]*)?(?:\.([A-Za-z0-9_-]+))?(?:#([A-Za-z0-9_-]+))?$/)
  if (!matched) return null

  const [, tag, className, id] = matched
  if (!tag && !className && !id) return null

  return { tag: tag?.toLowerCase() ?? null, className: className ?? null, id: id ?? null }
}

function parseAttributes(attributeText: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g

  let matched: RegExpExecArray | null
  while ((matched = pattern.exec(attributeText))) {
    attributes[matched[1].toLowerCase()] = matched[2] ?? matched[3] ?? matched[4] ?? ''
  }

  return attributes
}

function hasClass(className: string | undefined, expected: string): boolean {
  if (!className) return false
  return className.split(/\s+/).includes(expected)
}

interface RawItem {
  href: string
  title: string
  text: string
}

interface ItemExtraction {
  selector: SimpleSelector
  urlAttr: string
  titleAttr: string | null
  maxItems: number
}

// 按开标签逐个配对取块，块内只认第一个 <a>；块内的同名开标签不再当候选（§5 的简化取舍）
function collectItems(html: string, extraction: ItemExtraction): RawItem[] {
  const { selector, urlAttr, titleAttr, maxItems } = extraction
  const items: RawItem[] = []
  const openPattern = /<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g

  let open: RegExpExecArray | null
  while (items.length < maxItems && (open = openPattern.exec(html))) {
    const [openTag, rawTag, attributeText] = open
    if (openTag.endsWith('/>')) continue

    const tag = rawTag.toLowerCase()
    if (selector.tag && tag !== selector.tag) continue

    const attributes = parseAttributes(attributeText)
    if (selector.className && !hasClass(attributes.class, selector.className)) continue
    if (selector.id && attributes.id !== selector.id) continue

    const innerStart = open.index + openTag.length
    const closeOffset = html.slice(innerStart).search(new RegExp(`</${tag}\\s*>`, 'i'))
    if (closeOffset < 0) continue

    const inner = html.slice(innerStart, innerStart + closeOffset)
    openPattern.lastIndex = innerStart + closeOffset

    const anchor = inner.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i)
    if (!anchor) continue

    const anchorAttributes = parseAttributes(anchor[1])
    const href = anchorAttributes[urlAttr]?.trim() ?? ''
    if (!href) continue

    // 有 titleAttr 就先取该属性（并解码实体），缺这个属性时退化为 a 的 textContent
    const rawTitle = titleAttr ? anchorAttributes[titleAttr] : undefined
    const title = rawTitle ? decodeEntities(rawTitle).trim() : toPlainText(anchor[2])
    if (!title) continue

    items.push({ href, title, text: toPlainText(inner) })
  }

  return items
}

// 只认 YYYYMMDD / YYYY-MM-DD 两种捕获结果；取不到就回抓取时刻，绝不编造具体时刻
function toDatePrecisionIso(year: string, month: string, day: string): string | null {
  const iso = `${year}-${month}-${day}T00:00:00.000Z`
  return Number.isNaN(Date.parse(iso)) ? null : iso
}

function toDateFromCapture(capture: string | undefined): string | null {
  if (!capture) return null

  const compact = capture.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (compact) return toDatePrecisionIso(compact[1], compact[2], compact[3])

  const dashed = capture.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (dashed) return toDatePrecisionIso(dashed[1], dashed[2], dashed[3])

  return null
}

function resolvePublishedAt(config: SourceConfig, url: string, text: string, fetchedAt: string): string {
  const dateSource = config.dateSource ?? 'none'
  if (dateSource === 'none' || !config.datePattern) return fetchedAt

  const haystack = dateSource === 'url' ? url : text

  try {
    const match = new RegExp(config.datePattern).exec(haystack)
    if (!match) return fetchedAt
    // 多捕获组：逐个试，第一个能转成 YYYY-MM-DD 的即为日期；全失败才回抓取时刻
    for (let i = 1; i < match.length; i += 1) {
      const date = toDateFromCapture(match[i])
      if (date) return date
    }
    return fetchedAt
  } catch {
    // 配置里的正则是坏的就当没配，不抛
    return fetchedAt
  }
}

// 稳定 id：timeline 的 m(...) 串 → notice/news 路径里的文件名 → 兜底 url 去非字母数字
function extractStableId(url: string, idPrefix: string): string {
  const timeline = url.match(/timeline\/m([0-9A-Za-z]+)/)
  if (timeline) return `${idPrefix}${timeline[1]}`

  const article = url.match(/\/(?:notice|news)\/\d{4}\/\d{2}\/\d{2}\/([0-9A-Za-z_]+)\.html/)
  if (article) return `${idPrefix}${article[1]}`

  return `${idPrefix}${url.replace(/[^A-Za-z0-9]/g, '')}`
}

function parseHtmlList(html: string, config: SourceConfig, fetchedAt: string): Beacon[] {
  const selector = parseSimpleSelector(config.itemSelector ?? '')
  if (!selector) return []

  const items = collectItems(html, {
    selector,
    urlAttr: (config.urlAttr ?? 'href').toLowerCase(),
    titleAttr: config.titleAttr ? config.titleAttr.toLowerCase() : null,
    maxItems: config.maxItems ?? DEFAULT_MAX_ITEMS,
  })

  const idPrefix = config.idPrefix ?? ''
  const sourceName = config.sourceName ?? config.id

  return items.map((item) => {
    const url = normalizeHref(item.href, config.url)
    return {
      id: extractStableId(url, idPrefix),
      title: item.title,
      url,
      source: sourceName,
      score: 0,
      publishedAt: resolvePublishedAt(config, url, item.text, fetchedAt),
    }
  })
}

function readJsonPath(payload: unknown, jsonPath: string | undefined): unknown[] {
  if (!jsonPath) return Array.isArray(payload) ? payload : []

  let current: unknown = payload
  for (const key of jsonPath.split('.')) {
    if (!current || typeof current !== 'object') return []
    current = (current as Record<string, unknown>)[key]
  }

  return Array.isArray(current) ? current : []
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function toScore(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return 0
}

// 数字按 Unix 秒（HN 口径），字符串按可解析时间；取不到兜底 epoch，与手写源一致
function toPublishedAt(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value * 1000).toISOString()
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return new Date(value).toISOString()
  return new Date(0).toISOString()
}

function mapJsonBeacons(payload: unknown, config: SourceConfig): Beacon[] {
  const fieldMap = config.fieldMap
  if (!fieldMap) return []

  const idPrefix = config.idPrefix ?? ''
  const sourceName = config.sourceName ?? config.id
  const maxItems = config.maxItems ?? DEFAULT_MAX_ITEMS

  return readJsonPath(payload, config.jsonPath)
    .slice(0, maxItems)
    .flatMap((raw) => {
      if (!raw || typeof raw !== 'object') return []

      const record = raw as Record<string, unknown>
      const title = toText(record[fieldMap.title]).trim()
      const url = toText(record[fieldMap.url]).trim()
      if (!title || !url) return []

      return [
        {
          id: `${idPrefix}${toText(record[fieldMap.id])}`,
          title,
          url,
          source: sourceName,
          score: fieldMap.score ? toScore(record[fieldMap.score]) : 0,
          publishedAt: fieldMap.publishedAt ? toPublishedAt(record[fieldMap.publishedAt]) : new Date(0).toISOString(),
        },
      ]
    })
}

const decodeGbk: SourceDecodeFn = (buffer) => new TextDecoder('gbk').decode(buffer)

async function readHtml(response: Response, config: SourceConfig, decodeFn?: SourceDecodeFn): Promise<string> {
  const decode = decodeFn ?? (config.encoding === 'gbk' ? decodeGbk : null)
  if (decode) return decode(await response.arrayBuffer())
  return response.text()
}

// fetchFn / decodeFn 可注入：离线测试传假 fetch + UTF-8 解码器，生产走真实实现
export function createGenericSource(config: SourceConfig, options: GenericSourceOptions = {}): BeaconSource {
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS

  return {
    name: config.sourceName ?? config.id,
    async collect(): Promise<Beacon[]> {
      try {
        const response = await fetchFn(config.url, { signal: AbortSignal.timeout(timeoutMs) })
        if (!response.ok) return []

        if (config.kind === 'json-api') {
          return mapJsonBeacons(await response.json(), config)
        }

        const html = await readHtml(response, config, options.decodeFn)
        // 抓取时刻在整份列表解析前取一次，保证同一批日期兜底值一致
        return parseHtmlList(html, config, new Date().toISOString())
      } catch {
        // 与 collectBeacons 的 allSettled 语义一致：单个源失败不外抛，返回空数组交给上层过滤
        return []
      }
    },
  }
}
