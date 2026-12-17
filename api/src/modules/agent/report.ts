import type { BeaconAudit } from '../beaconaudit/types.js'
import type { Beacon } from '../beacon/types.js'
import type { SweepMatch } from '../sweep/types.js'

// 与 skills/trend-compass/scripts/format.mjs 的 formatReport 同口径的 API 侧实现（输出逐字一致）
// 不能直接跨目录 import skill 文件：api 的 tsconfig 设了 rootDir: "src"，会破坏 npm run build

// 输出本机本地时间 + 显式时区偏移（如 `2026-12-07 20:31:32 +08:00`）。
// 不用 toISOString()：那是 UTC，北京时间会显示成 8 小时前且不带时区，读报告的人会误判。
function formatTime(iso: unknown): string {
  const date = new Date(iso as string | number)
  if (Number.isNaN(date.getTime())) return String(iso ?? '')

  const pad = (value: number) => String(value).padStart(2, '0')

  // 只有日期精度的数据（如 stzb 公告）统一用 UTC 零点表示，这种只显示日期。
  // 否则会被换算成本地 08:00，让人误以为公告是早上八点发的。
  if (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  ) {
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
  }

  const offsetMinutes = -date.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const absMinutes = Math.abs(offsetMinutes)
  const offset = `${sign}${pad(Math.floor(absMinutes / 60))}:${pad(absMinutes % 60)}`

  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${offset}`
  )
}

// 降级模式实际用到的自抓源 → 数据来源说明
function describeFallbackSources(sources: unknown): string {
  const list = Array.isArray(sources) ? (sources as string[]) : []
  const hasStzb = list.includes('stzb')
  const hasHackerNews = list.includes('hackernews')

  if (hasStzb && hasHackerNews) return '本地直连 stzb 公告 + HackerNews（未接后端，无 AI 审核）'
  if (hasStzb) return '本地直连 stzb 公告（未接后端，无 AI 审核）'
  if (hasHackerNews) return '本地直连 HackerNews（未接后端，无 AI 审核）'
  return '本地直连（未接后端，无 AI 审核；本次自抓源均不可用）'
}

interface ReportInput {
  mode?: unknown
  fetchedAt?: unknown
  beacons?: unknown
  matches?: unknown
  audits?: unknown
  sources?: unknown
  keyword?: unknown
  model?: unknown
}

export function formatReport(result: unknown): string {
  const data = (result ?? {}) as ReportInput
  const beacons = Array.isArray(data.beacons) ? (data.beacons as Beacon[]) : []
  const matches = Array.isArray(data.matches) ? (data.matches as SweepMatch[]) : []
  const audits = Array.isArray(data.audits) ? (data.audits as BeaconAudit[]) : []
  const isApi = data.mode === 'api'

  const lines = ['# 烽火 · 热点罗盘报告', '']
  lines.push(`生成时间：${formatTime(data.fetchedAt)}`)

  // sources 缺失就是"不知道"，如实说"源不可用"，不替调用方编一个具体来源
  lines.push(`数据来源：${isApi ? '后端快照（含 AI 审核）' : describeFallbackSources(data.sources)}`)
  if (typeof data.keyword === 'string' && data.keyword) {
    lines.push(`筛选关键词：${data.keyword}`)
  }
  if (isApi && data.model) {
    lines.push(`本次模型：${data.model}`)
  }
  lines.push('')

  if (beacons.length === 0) {
    lines.push('暂无热点数据。')
    return `${lines.join('\n')}\n`
  }

  const termsByBeacon = new Map(matches.map((match) => [match.beaconId, match.matchedTerms ?? []]))
  const auditByBeacon = new Map(audits.map((audit) => [audit.beaconId, audit]))

  for (const beacon of beacons) {
    lines.push(`## ${beacon.title ?? '(无标题)'}`)
    lines.push(
      `- 来源：${beacon.source ?? 'unknown'} · 热度：${beacon.score ?? 0} · 时间：${formatTime(beacon.publishedAt)}`
    )
    if (beacon.url) lines.push(`- 链接：${beacon.url}`)

    const terms = termsByBeacon.get(beacon.id) ?? []
    if (terms.length > 0) lines.push(`- 命中：${terms.join('、')}`)

    const audit = auditByBeacon.get(beacon.id)
    if (audit) {
      const verdict = audit.degraded ? '未判定' : audit.isReal ? '真实' : '存疑'
      lines.push(`- AI 判定：${verdict} — ${audit.reason ?? ''}`)
    }
    lines.push('')
  }

  const hitCount = beacons.filter((beacon) => (termsByBeacon.get(beacon.id) ?? []).length > 0).length
  lines.push('---')
  lines.push(`共 ${beacons.length} 条热点，命中 ${hitCount} 条。`)
  return `${lines.join('\n')}\n`
}
