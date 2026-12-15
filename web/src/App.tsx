import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  buildViews,
  filterViews,
  sortViews,
  parseCriteria,
  buildQuery,
  type FilterCriteria,
  type SortKey,
} from './beacon-filter'
import { nextExpandAll } from './beacon-expand'
import { mergeVariants } from './key-expand'
import { decideAddResult, mergeAliases } from './watchterm-save'
import {
  KEY_EXPAND_URL,
  WATCH_TERMS_URL,
} from './api-config'
import { apiFetch } from './api-token'
import type {
  WatchCategory,
  WatchTerm,
} from './types'
import { useProbe } from './state/useProbe'
import { useSweepSnapshot } from './state/useSweepSnapshot'
import { useFlare } from './state/useFlare'
import { useAdminToken } from './state/useAdminToken'
import FlareAlert from './components/FlareAlert'
import ProbeCard from './components/ProbeCard'
import BeaconBoard from './components/BeaconBoard'
import WatchTermBoard from './components/WatchTermBoard'

export default function App() {
  const { probe } = useProbe()
  const { latestFlare, flareEvents } = useFlare()
  const { handleAdminToken } = useAdminToken()

  const {
    beacons,
    snapshotFailed,
    matchTags,
    audits,
    auditModel,
    sweepMode,
    lastSweptAt,
    historyCount,
    sweeping,
    filteredCount,
    selectedModel,
    customModel,
    setCustomModel,
    runSweep,
    handleModeChange,
    currentModelArg,
    handleModelChange,
  } = useSweepSnapshot()

  const [terms, setTerms] = useState<WatchTerm[]>([])
  const [termsFailed, setTermsFailed] = useState(false)
  const [newText, setNewText] = useState('')
  const [newAliases, setNewAliases] = useState('')
  const [newCategory, setNewCategory] = useState<WatchCategory>('official')
  const [formError, setFormError] = useState('')

  // Step 19: AI 生成别名独立的 state（不复用 formError）
  const [expanding, setExpanding] = useState(false)
  const [expandError, setExpandError] = useState('')

  // Step 20: 冲突处理 —— 与 formError 互斥
  const [conflictTermId, setConflictTermId] = useState<string | null>(null)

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
    const newUrl = q || window.location.pathname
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

  async function loadTerms() {
    try {
      const res = await apiFetch(WATCH_TERMS_URL)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { terms?: WatchTerm[] }
      setTerms(Array.isArray(data.terms) ? data.terms : [])
      setTermsFailed(false)
    } catch {
      setTermsFailed(true)
    }
  }

  useEffect(() => {
    void loadTerms()
  }, [])

  // 命中标记与 AI 判定都来自同一份快照，不再单独请求

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = newText.trim()
    if (!text) {
      setFormError('关键词不能为空')
      setConflictTermId(null)
      return
    }

    const aliases = newAliases
      .split(/[,，]/)
      .map((alias) => alias.trim())
      .filter(Boolean)

    try {
      const res = await apiFetch(WATCH_TERMS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, category: newCategory, aliases }),
      })

      // 读 body —— 2xx 可能有 termId、409 一定有 existingTermId
      let rawBody: Record<string, unknown> | null = null
      try {
        if (res.ok || res.status === 409) {
          rawBody = (await res.json()) as Record<string, unknown>
        }
      } catch {
        rawBody = null
      }
      const body = rawBody as { termId?: unknown; existingTermId?: unknown } | null
      const rawTermId = (typeof body?.termId === 'string' ? body.termId : undefined)
        ?? (typeof body?.existingTermId === 'string' ? body.existingTermId : undefined)
      const existingTermId: string | undefined = rawTermId

      const decision = decideAddResult(res.status, existingTermId)

      switch (decision.type) {
        case 'created':
          setNewText('')
          setNewAliases('')
          setFormError('')
          setConflictTermId(null)
          await loadTerms()
          break
        case 'conflict':
          // 冲突条与 formError 互斥；不清空输入框，让用户选"更新别名"或"取消"
          setConflictTermId(decision.termId)
          setFormError('')
          break
        case 'error':
          setConflictTermId(null)
          setFormError(decision.message)
          break
      }
    } catch {
      setConflictTermId(null)
      setFormError('后端不可达')
    }
  }

  function handleCancelConflict() {
    setConflictTermId(null)
  }

  async function handleUpdateAliases() {
    if (!conflictTermId) return

    // 从当前 terms 找已存在的 term 拿它的现有 aliases
    const existing = terms.find((t) => t.id === conflictTermId)
    if (!existing) {
      setConflictTermId(null)
      setFormError('关键词不存在，请刷新页面')
      return
    }

    // 与渲染 aliasCount 用同一个函数，保证显示数字 = 写入数字
    const aliases = mergeAliases(existing.aliases ?? [], newAliases)

    try {
      const res = await apiFetch(`${WATCH_TERMS_URL}/${conflictTermId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aliases }),
      })
      if (!res.ok) {
        setFormError('更新别名失败')
        return
      }
      setConflictTermId(null)
      setNewText('')
      setNewAliases('')
      setFormError('')
      await loadTerms()
    } catch {
      setFormError('后端不可达')
    }
  }

  async function handleToggle(id: string) {
    await apiFetch(`${WATCH_TERMS_URL}/${id}/toggle`, { method: 'PATCH' })
    await loadTerms()
  }

  async function handleRemove(id: string) {
    await apiFetch(`${WATCH_TERMS_URL}/${id}`, { method: 'DELETE' })
    await loadTerms()
  }

  // Step 19: AI 生成别名 —— 结果填进 newAliases 输入框（不自动保存）
  async function handleExpand() {
    const text = newText.trim()
    if (!text) {
      setFormError('先填关键词，再生成别名')
      return
    }
    setExpanding(true)
    setExpandError('')
    try {
      const res = await apiFetch(KEY_EXPAND_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      if (!res.ok) {
        setExpandError('生成失败')
        return
      }
      const data = (await res.json()) as { variants?: string[]; degraded?: boolean }
      if (data.degraded) {
        setExpandError('AI 未配置或调用失败')
        return
      }
      setNewAliases((prev) => mergeVariants(prev, data.variants ?? []))
    } catch {
      setExpandError('后端不可达')
    } finally {
      setExpanding(false)
    }
  }

  return (
    <main className="compass">
      <header className="compass__header">
        <h1 className="compass__title">热点罗盘</h1>
        <p className="compass__subtitle">多源热点聚合 · 作战沙盘</p>
        <button className="compass__token" type="button" onClick={handleAdminToken}>
          访问口令
        </button>
      </header>
      <FlareAlert latestFlare={latestFlare} flareEvents={flareEvents} />
      <ProbeCard probe={probe} />
      <BeaconBoard
        beacons={beacons}
        snapshotFailed={snapshotFailed}
        audits={audits}
        auditModel={auditModel}
        sweepMode={sweepMode}
        lastSweptAt={lastSweptAt}
        historyCount={historyCount}
        sweeping={sweeping}
        filteredCount={filteredCount}
        selectedModel={selectedModel}
        customModel={customModel}
        filter={filter}
        sortKey={sortKey}
        sortedViews={sortedViews}
        expandedIds={expandedIds}
        nowMs={nowMs}
        hasReason={hasReason}
        allExpanded={allExpanded}
        runSweep={runSweep}
        handleModeChange={handleModeChange}
        currentModelArg={currentModelArg}
        handleModelChange={handleModelChange}
        handleExpandAll={handleExpandAll}
        setFilter={setFilter}
        setSortKey={setSortKey}
        setCustomModel={setCustomModel}
        setExpandedIds={setExpandedIds}
      />
      <WatchTermBoard
        terms={terms}
        termsFailed={termsFailed}
        newText={newText}
        newAliases={newAliases}
        newCategory={newCategory}
        formError={formError}
        expanding={expanding}
        expandError={expandError}
        conflictTermId={conflictTermId}
        handleAdd={handleAdd}
        handleCancelConflict={handleCancelConflict}
        handleUpdateAliases={handleUpdateAliases}
        handleToggle={handleToggle}
        handleRemove={handleRemove}
        handleExpand={handleExpand}
        setNewText={setNewText}
        setNewAliases={setNewAliases}
        setNewCategory={setNewCategory}
      />
    </main>
  )
}
