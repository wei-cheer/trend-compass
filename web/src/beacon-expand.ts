// 硬约束：toggleExpand / nextExpandAll 一律 new Set，不许改入参 prev
// 规则表见 specs/任务说明-Step18 §2.2

export function toggleExpand(prev: Set<string>, id: string): Set<string> {
  const next = new Set(prev)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  return next
}

export function nextExpandAll(visibleIds: string[], expanded: Set<string>): Set<string> {
  if (visibleIds.length === 0) return new Set()
  // 全部可见项已展开 → 折叠全部
  const allVisibleExpanded = visibleIds.every((id) => expanded.has(id))
  if (allVisibleExpanded) return new Set()
  // 否则展开全部可见项
  return new Set(visibleIds)
}
