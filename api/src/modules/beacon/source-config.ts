export type SourceKind = 'json-api' | 'html-list'

export interface SourceConfig {
  id: string
  name: string
  kind: SourceKind
  url: string
  enabled: boolean
  encoding?: 'utf-8' | 'gbk'
  // json-api 专用
  jsonPath?: string
  fieldMap?: {
    id: string
    title: string
    url: string
    score?: string
    publishedAt?: string
  }
  idPrefix?: string
  sourceName?: string
  // html-list 专用
  itemSelector?: string
  titleAttr?: string
  urlAttr?: string
  datePattern?: string
  dateSource?: 'url' | 'text' | 'none'
  maxItems?: number
  timeoutMs?: number
}

// 等价于现有手写源里的两个 html 列表（HN 是「列表 id → 逐条取详情」的两阶段抓取，本格式表达不了，见 §2 备注）
export const DEFAULT_SOURCE_CONFIGS: SourceConfig[] = [
  {
    id: 'stzb-notice',
    name: '率土公告',
    kind: 'html-list',
    url: 'https://stzb.163.com/notice/index.html',
    enabled: true,
    encoding: 'gbk',
    itemSelector: 'li.item',
    titleAttr: 'title',
    urlAttr: 'href',
    datePattern: 'm(\\d{8})',
    dateSource: 'url',
    idPrefix: 'stzb-',
    sourceName: 'stzb',
    maxItems: 10,
    timeoutMs: 8000,
  },
  {
    id: 'stzb-news',
    name: '率土新闻',
    kind: 'html-list',
    // 与公告页同构，只是栏目路径不同；idPrefix 带 news 以免两个列表的文章 id 撞车
    url: 'https://stzb.163.com/news/index.html',
    enabled: true,
    encoding: 'gbk',
    itemSelector: 'li.item',
    titleAttr: 'title',
    urlAttr: 'href',
    datePattern: 'm(\\d{8})|news/(\\d{8})',
    dateSource: 'url',
    idPrefix: 'stzb-news-',
    sourceName: 'news',
    maxItems: 10,
    timeoutMs: 8000,
  },
]

function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

function isOptionalPositiveNumber(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value) && value > 0)
}

// 入参按 unknown 收：配置来自 JSON 文件或 AI 生成，天然不可信；坏输入只返回 false，绝不抛
export function validateSourceConfig(config: unknown): boolean {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false

  const candidate = config as Partial<SourceConfig>
  if (!isNonEmptyString(candidate.id)) return false
  if (!isNonEmptyString(candidate.name)) return false
  if (!isNonEmptyString(candidate.url)) return false
  if (typeof candidate.enabled !== 'boolean') return false
  if (!isOptionalPositiveNumber(candidate.maxItems)) return false
  if (!isOptionalPositiveNumber(candidate.timeoutMs)) return false
  if (candidate.encoding !== undefined && candidate.encoding !== 'utf-8' && candidate.encoding !== 'gbk') return false
  if (
    candidate.dateSource !== undefined &&
    candidate.dateSource !== 'url' &&
    candidate.dateSource !== 'text' &&
    candidate.dateSource !== 'none'
  ) {
    return false
  }

  if (candidate.kind === 'json-api') {
    // jsonPath 允许空串（表示根就是数组），但必须显式给出
    if (typeof candidate.jsonPath !== 'string') return false

    const fieldMap = candidate.fieldMap
    if (!fieldMap || typeof fieldMap !== 'object') return false
    if (!isNonEmptyString(fieldMap.id)) return false
    if (!isNonEmptyString(fieldMap.title)) return false
    if (!isNonEmptyString(fieldMap.url)) return false
    if (fieldMap.score !== undefined && !isNonEmptyString(fieldMap.score)) return false
    if (fieldMap.publishedAt !== undefined && !isNonEmptyString(fieldMap.publishedAt)) return false
    return true
  }

  if (candidate.kind === 'html-list') {
    if (!isNonEmptyString(candidate.itemSelector)) return false
    if (candidate.titleAttr !== undefined && typeof candidate.titleAttr !== 'string') return false
    if (candidate.urlAttr !== undefined && typeof candidate.urlAttr !== 'string') return false
    return true
  }

  return false
}
