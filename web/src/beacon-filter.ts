// Step 17 纯函数层：把前端持有的 beacon + match + audit join 成 BeaconView，
// 再进行筛选 / 排序 / URL 同步。所有函数都不读全局时间、不改入参数组。

export type Importance = 'urgent' | 'high' | 'medium' | 'low'

export interface BeaconView {
  id: string
  title: string
  url: string
  source: string
  score: number
  publishedAt: string
  matchedTerms: string[]
  importance?: Importance
  relevance?: number
}

export type TimeRange = 'all' | '24h' | '7d' | '30d'
export interface FilterCriteria {
  source: string
  term: string
  range: TimeRange
  importance: '' | Importance
}
export type SortKey = 'default' | 'publishedAt' | 'score' | 'importance' | 'relevance'

const VALID_RANGES = new Set<TimeRange>(['all', '24h', '7d', '30d'])
const VALID_IMPORTANCE = new Set<Importance>(['urgent', 'high', 'medium', 'low'])
const VALID_SORT_KEYS = new Set<SortKey>(['default', 'publishedAt', 'score', 'importance', 'relevance'])

const RANGE_MS: Record<TimeRange, number> = {
  all: Number.POSITIVE_INFINITY,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

const IMPORTANCE_WEIGHT: Record<Importance, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

// ---------- buildViews ----------
export function buildViews(snapshot: {
  beacons: Array<{ id: string; title: string; url: string; source: string; score: number; publishedAt: string }>
  matches: Array<{ beaconId: string; matchedTerms: string[] }>
  audits: Array<{ beaconId: string; importance?: Importance; relevance?: number }>
}): BeaconView[] {
  // matches：每个 beaconId 取 matchedTerms（无则 []）
  const matchMap = new Map<string, string[]>()
  for (const m of snapshot.matches ?? []) matchMap.set(m.beaconId, m.matchedTerms ?? [])

  // audits：每个 beaconId 取第一条（若有）
  const auditMap = new Map<string, { importance?: Importance; relevance?: number }>()
  for (const a of snapshot.audits ?? []) {
    if (!auditMap.has(a.beaconId)) auditMap.set(a.beaconId, a)
  }

  const views: BeaconView[] = []
  for (const b of snapshot.beacons ?? []) {
    const view: BeaconView = {
      id: b.id,
      title: b.title,
      url: b.url,
      source: b.source,
      score: b.score,
      publishedAt: b.publishedAt,
      matchedTerms: matchMap.get(b.id) ?? [],
    }

    const audit = auditMap.get(b.id)
    if (audit) {
      if (VALID_IMPORTANCE.has(audit.importance as Importance)) {
        view.importance = audit.importance
      }
      // relevance：必须是有效整数 0-100 才加键
      const r = audit.relevance
      if (typeof r === 'number' && Number.isFinite(r) && Number.isInteger(r) && r >= 0 && r <= 100) {
        view.relevance = r
      }
    }

    views.push(view)
  }
  return views
}

// ---------- filterViews ----------
export function filterViews(views: BeaconView[], criteria: FilterCriteria, nowMs: number): BeaconView[] {
  const { source, term, range, importance } = criteria
  const rangeMs = RANGE_MS[range] ?? Number.POSITIVE_INFINITY

  return views.filter((v) => {
    // 1. source 精确匹配
    if (source !== '' && v.source !== source) return false
    // 2. term 必须被 matchedTerms 包含
    if (term !== '' && !v.matchedTerms.includes(term)) return false
    // 3. 时间范围：非 all 时算 nowMs - Date.parse(publishedAt) <= rangeMs
    if (range !== 'all') {
      const t = Date.parse(v.publishedAt)
      if (Number.isNaN(t)) return false // NaN 一律排除
      if (nowMs - t > rangeMs) return false
    }
    // 4. importance：非空时精确匹配；缺席的项 Object.hasOwn 为 false
    if (importance !== '' && (!Object.hasOwn(v, 'importance') || v.importance !== importance)) return false
    return true
  })
}

// ---------- sortViews ----------
function parseAtDesc(a: BeaconView, b: BeaconView): number {
  // Date.parse NaN 视为 -Infinity，因此真实日期 > NaN，NaN 排最后
  const ta = Date.parse(a.publishedAt)
  const tb = Date.parse(b.publishedAt)
  const va = Number.isNaN(ta) ? Number.NEGATIVE_INFINITY : ta
  const vb = Number.isNaN(tb) ? Number.NEGATIVE_INFINITY : tb
  return vb - va // 降序
}

export function sortViews(views: BeaconView[], sortKey: SortKey): BeaconView[] {
  const out = [...views]

  switch (sortKey) {
    case 'default': {
      // 保持原顺序（已是 [...views] 的新数组）
      return out
    }
    case 'publishedAt': {
      out.sort((a, b) => parseAtDesc(a, b))
      return out
    }
    case 'score': {
      out.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score
        return parseAtDesc(a, b)
      })
      return out
    }
    case 'importance': {
      out.sort((a, b) => {
        const wa = typeof a.importance === 'string' ? IMPORTANCE_WEIGHT[a.importance] : 0
        const wb = typeof b.importance === 'string' ? IMPORTANCE_WEIGHT[b.importance] : 0
        if (wb !== wa) return wb - wa
        return parseAtDesc(a, b)
      })
      return out
    }
    case 'relevance': {
      // 缺席排最后（用 -1），可用的 relevance 数值参与降序
      out.sort((a, b) => {
        const ra = typeof a.relevance === 'number' ? a.relevance : -1
        const rb = typeof b.relevance === 'number' ? b.relevance : -1
        if (rb !== ra) return rb - ra
        return parseAtDesc(a, b)
      })
      return out
    }
    default: {
      return out
    }
  }
}

// ---------- parseCriteria ----------
export function parseCriteria(search: string): { criteria: FilterCriteria; sortKey: SortKey } {
  const raw = search.startsWith('?') ? search.slice(1) : search
  const sp = new URLSearchParams(raw)

  const source = sp.get('source') ?? ''
  const term = sp.get('term') ?? ''
  const rawRange = sp.get('range') ?? 'all'
  const rawImportance = sp.get('importance') ?? ''
  const rawSort = sp.get('sort') ?? 'default'

  const range = VALID_RANGES.has(rawRange as TimeRange) ? (rawRange as TimeRange) : 'all'
  const importance = VALID_IMPORTANCE.has(rawImportance as Importance) ? rawImportance : ''
  const sortKey = VALID_SORT_KEYS.has(rawSort as SortKey) ? (rawSort as SortKey) : 'default'

  return {
    criteria: { source, term, range, importance: importance as '' | Importance },
    sortKey,
  }
}

// ---------- buildQuery ----------
export function buildQuery(criteria: FilterCriteria, sortKey: SortKey): string {
  const sp = new URLSearchParams()

  if (criteria.source !== '') sp.set('source', criteria.source)
  if (criteria.term !== '') sp.set('term', criteria.term)
  if (criteria.range !== 'all') sp.set('range', criteria.range)
  if (criteria.importance !== '') sp.set('importance', criteria.importance)
  if (sortKey !== 'default') sp.set('sort', sortKey)

  const str = sp.toString()
  return str === '' ? '' : '?' + str
}

// Step 30 回归锁：筛选/排序写回 URL 时必须保留 hash 路由（无 hash 时也不追加尾部 #）
export function buildHistoryUrl(q: string, pathname: string, hash: string): string {
  return (q || pathname) + hash
}
