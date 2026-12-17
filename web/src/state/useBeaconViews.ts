import { useEffect, useMemo, useState } from 'react'
import {
  buildViews,
  filterViews,
  sortViews,
  parseCriteria,
  buildQuery,
  buildHistoryUrl,
  type FilterCriteria,
  type SortKey,
} from '../beacon-filter'
import { nextExpandAll } from '../beacon-expand'
import type { Beacon, BeaconAudit } from '../types'

export function useBeaconViews(
  beacons: Beacon[] | null,
  matchTags: Record<string, string[]>,
  audits: Record<string, BeaconAudit>,
) {
  // Step 17: 筛选与排序状态，从 URL 初始化
  const initialParse =
    typeof window !== 'undefined' ? parseCriteria(window.location.search ?? '') : parseCriteria('')
  const [filter, setFilter] = useState<FilterCriteria>(initialParse.criteria)
  const [sortKey, setSortKey] = useState<SortKey>(initialParse.sortKey)

  // Step 18: nowMs 单一来源（BeaconCard / filterViews / 巡检条都用它）
  const [nowMs] = useState(() => Date.now())

  // Step 18: 展开状态用 beaconId 做 key，严格走 toggleExpand / nextExpandAll
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

  // URL 写回：filter / sortKey 变化时 replaceState
  useEffect(() => {
    if (typeof window === 'undefined') return
    const q = buildQuery(filter, sortKey)
    const newUrl = buildHistoryUrl(q, window.location.pathname, window.location.hash)
    window.history.replaceState(null, '', newUrl)
  }, [filter, sortKey])

  // Step 17: buildViews → filterViews → sortViews
  const sortedViews = useMemo(() => {
    if (!beacons) return null
    const snapshot = {
      beacons,
      matches: beacons.map((b) => ({
        beaconId: b.id,
        matchedTerms: matchTags[b.id] ?? [],
      })),
      audits: Object.values(audits).map((a) => ({
        beaconId: a.beaconId,
        importance: a.importance,
        relevance: a.relevance,
      })),
    }
    const all = buildViews(snapshot)
    const filtered = filterViews(all, filter, nowMs)
    return sortViews(filtered, sortKey)
  }, [beacons, matchTags, audits, filter, sortKey, nowMs])

  // Step 18: 一键展开 —— 只操作当前可见（筛选后）且有理由的项
  const visibleIdsWithReason = useMemo(() => {
    if (!sortedViews) return []
    return sortedViews
      .filter((v) => {
        const r = audits[v.id]?.reason
        return Boolean(r && r.length > 0)
      })
      .map((v) => v.id)
  }, [sortedViews, audits])
  const hasReason = visibleIdsWithReason.length > 0
  const allExpanded = hasReason && visibleIdsWithReason.every((id) => expandedIds.has(id))

  function handleExpandAll() {
    setExpandedIds((prev) => nextExpandAll(visibleIdsWithReason, prev))
  }

  return {
    filter,
    sortKey,
    setFilter,
    setSortKey,
    nowMs,
    expandedIds,
    setExpandedIds,
    sortedViews,
    hasReason,
    allExpanded,
    handleExpandAll,
  }
}
