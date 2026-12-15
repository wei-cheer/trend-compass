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
import BeaconCard from './BeaconCard'
import { toggleExpand, nextExpandAll } from './beacon-expand'
import { relativeTime, formatAbsolute } from './relative-time'
import { mergeVariants } from './key-expand'
import { decideAddResult, mergeAliases } from './watchterm-save'
import AliasConflictBar from './AliasConflictBar'
import SweepFilteredHint from './SweepFilteredHint'
import {
  PROBE_URL,
  KEY_EXPAND_URL,
  WATCH_TERMS_URL,
  SWEEP_URL,
  FLARE_URL,
} from './api-config'
import { apiFetch, getAdminToken, setAdminToken } from './api-token'

const CUSTOM_MODEL = '__custom__'
const MODEL_PRESETS = [
  { value: 'Qwen/Qwen2.5-7B-Instruct', label: 'Qwen2.5-7B（免费）' },
  { value: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek-V3' },
  { value: 'zai-org/GLM-4.6', label: 'GLM-4.6（免费）' },
]

type FlareFrame =
  | { type: 'ready' }
  | { type: 'recent'; events: FlareEvent[] }
  | { type: 'flare'; event: FlareEvent }

interface FlareEvent {
  at: string
  sweptAt: string
  beaconId: string
  title: string
  url: string
  matchedTerms: string[]
  verdict: { isReal: boolean; reason: string; degraded: boolean } | null
}

type ProbeState = 'loading' | 'online' | 'unreachable'

type SweepMode = 'memory' | 'file' | 'both'

interface SweepSnapshot {
  sweptAt: string
  beacons: Beacon[]
  matches: Array<{ beaconId: string; matchedTerms: string[] }>
  audits: BeaconAudit[]
  model: string
  status: 'ok' | 'degraded'
  filtered?: number
}

interface Beacon {
  id: string
  title: string
  url: string
  source: string
  score: number
  publishedAt: string
}

type WatchCategory = 'official' | 'other-game' | 'outside'

interface WatchTerm {
  id: string
  text: string
  category: WatchCategory
  isActive: boolean
  createdAt: string
  aliases?: string[]
}

interface BeaconAudit {
  beaconId: string
  matchedTerms: string[]
  isReal: boolean
  reason: string
  degraded: boolean
  importance?: 'urgent' | 'high' | 'medium' | 'low'
  relevance?: number
}

const CATEGORY_LABELS: Record<WatchCategory, string> = {
  official: '官方更新',
  'other-game': '其他游戏',
  outside: '圈外热点',
}

export default function App() {
  const [probe, setProbe] = useState<ProbeState>('loading')
  const [beacons, setBeacons] = useState<Beacon[] | null>(null)
  const [snapshotFailed, setSnapshotFailed] = useState(false)
  const [matchTags, setMatchTags] = useState<Record<string, string[]>>({})
  const [audits, setAudits] = useState<Record<string, BeaconAudit>>({})
  const [auditModel, setAuditModel] = useState('')
  const [selectedModel, setSelectedModel] = useState(MODEL_PRESETS[0].value)
  const [customModel, setCustomModel] = useState('')
  const [sweepMode, setSweepMode] = useState<SweepMode>('memory')
  const [lastSweptAt, setLastSweptAt] = useState('')
  const [historyCount, setHistoryCount] = useState(0)
  const [sweeping, setSweeping] = useState(false)
  const [filteredCount, setFilteredCount] = useState(0)
  const [flareEvents, setFlareEvents] = useState<FlareEvent[]>([])
  const [latestFlare, setLatestFlare] = useState<FlareEvent | null>(null)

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

  useEffect(() => {
    let cancelled = false

    apiFetch(PROBE_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: { state?: string }) => {
        if (cancelled) return
        setProbe(data.state === 'online' ? 'online' : 'unreachable')
      })
      .catch(() => {
        if (cancelled) return
        setProbe('unreachable')
      })

    return () => {
      cancelled = true
    }
  }, [])

  // 单一数据源：只读巡检快照（抓取/匹配/审核由后端定时跑好）
  async function loadSweep() {
    try {
      const res = await apiFetch(`${SWEEP_URL}/latest`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as {
        mode?: SweepMode
        latest?: SweepSnapshot | null
        history?: SweepSnapshot[]
      }

      setSweepMode(data.mode ?? 'memory')
      setHistoryCount(Array.isArray(data.history) ? data.history.length : 0)
      setSnapshotFailed(false)

      const latest = data.latest ?? null
      if (!latest) {
        setBeacons([])
        setMatchTags({})
        setAudits({})
        setAuditModel('')
        setLastSweptAt('')
        return
      }

      setBeacons(Array.isArray(latest.beacons) ? latest.beacons : [])

      const tags: Record<string, string[]> = {}
      for (const match of latest.matches ?? []) {
        if (match.matchedTerms.length > 0) tags[match.beaconId] = match.matchedTerms
      }
      setMatchTags(tags)

      const auditMap: Record<string, BeaconAudit> = {}
      for (const audit of latest.audits ?? []) auditMap[audit.beaconId] = audit
      setAudits(auditMap)
      setAuditModel(latest.model ?? '')
      setLastSweptAt(latest.sweptAt ?? '')
      // Step 21: 相关度滤除计数；老快照没有 filtered 字段按 0 处理
      setFilteredCount(typeof latest.filtered === 'number' ? latest.filtered : 0)
    } catch {
      setSnapshotFailed(true)
      setBeacons([])
    }
  }

  useEffect(() => {
    void loadSweep()
  }, [])

  // 站内实时急报：SSE 长连接，组件卸载时关闭
  useEffect(() => {
    const source = new EventSource(`${FLARE_URL}/stream`)

    source.onmessage = (raw) => {
      let frame: FlareFrame
      try {
        frame = JSON.parse(raw.data) as FlareFrame
      } catch {
        return
      }

      if (frame.type === 'recent') {
        setFlareEvents(frame.events)
        // 刷新页面后仍有最近一条急报可看
        if (frame.events.length > 0) setLatestFlare(frame.events[0])
        return
      }

      if (frame.type === 'flare') {
        setLatestFlare(frame.event)
        setFlareEvents((prev) => [frame.event, ...prev].slice(0, 10))
      }
    }

    return () => {
      source.close()
    }
  }, [])

  // 手动巡检 / 换模型重巡：跑完统一回读快照；409 表示正在跑，静默
  async function runSweep(model?: string) {
    setSweeping(true)
    try {
      const res = await apiFetch(`${SWEEP_URL}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(model ? { model } : {}),
      })
      if (res.status !== 409 && !res.ok) throw new Error(`HTTP ${res.status}`)
    } catch {
      // 失败静默，保留上一份快照
    } finally {
      setSweeping(false)
      await loadSweep()
    }
  }

  // 热切换存储模式：切换后按新模式回读
  async function handleModeChange(mode: SweepMode) {
    setSweepMode(mode)
    try {
      const res = await apiFetch(`${SWEEP_URL}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch {
      // 失败静默
    }
    await loadSweep()
  }

  function currentModelArg(): string | undefined {
    return selectedModel === CUSTOM_MODEL ? customModel.trim() || undefined : selectedModel
  }

  function handleModelChange(value: string) {
    setSelectedModel(value)
    if (value !== CUSTOM_MODEL) void runSweep(value)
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

  function handleAdminToken() {
    const current = getAdminToken()
    const next = window.prompt('设置访问口令（留空表示不发送）', current)
    if (next !== null) setAdminToken(next.trim())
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
      <section className="flare-alert">
        <h2 className="flare-alert__title">烽火急报</h2>
        {latestFlare ? (
          <div className="flare-alert__latest">
            <a className="flare-alert__link" href={latestFlare.url} target="_blank" rel="noreferrer">
              {latestFlare.title}
            </a>
            <p className="flare-alert__terms">命中：{latestFlare.matchedTerms.join('、')}</p>
            {latestFlare.verdict && (
              <p
                className={
                  latestFlare.verdict.degraded || !latestFlare.verdict.isReal
                    ? 'flare-alert__verdict flare-alert__verdict--warn'
                    : 'flare-alert__verdict'
                }
              >
                {latestFlare.verdict.degraded
                  ? 'AI 未判定'
                  : latestFlare.verdict.isReal
                    ? '真实'
                    : '存疑'}
                ：{latestFlare.verdict.reason}
              </p>
            )}
          </div>
        ) : (
          <p className="flare-alert__empty">暂无急报，巡检发现新命中会立刻出现在这里</p>
        )}
        {flareEvents.length > 1 && (
          <ul className="flare-alert__list">
            {flareEvents.slice(1).map((event) => (
              <li className="flare-alert__item" key={`${event.beaconId}-${event.at}`}>
                <time className="flare-alert__time">
                  {new Date(event.at).toLocaleTimeString('zh-CN')}
                </time>
                <a href={event.url} target="_blank" rel="noreferrer">
                  {event.title}
                </a>
                <span className="flare-alert__item-terms">{event.matchedTerms.join('、')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={`probe-card probe-card--${probe}`}>
        <span className="probe-card__dot" aria-hidden="true" />
        <p>
          {probe === 'loading' && '探针状态：加载中'}
          {probe === 'online' && '探针状态：online'}
          {probe === 'unreachable' && '探针不可达'}
        </p>
      </section>
      <section className="beacon-board">
        <h2 className="beacon-board__title">烽火 · 热点列表</h2>
        <div className="sweep-panel">
          <label className="sweep-panel__label" htmlFor="sweep-mode">
            巡检存储
          </label>
          <select
            id="sweep-mode"
            className="sweep-panel__select"
            value={sweepMode}
            onChange={(event) => void handleModeChange(event.target.value as SweepMode)}
          >
            <option value="memory">仅内存</option>
            <option value="file">仅文件</option>
            <option value="both">双开</option>
          </select>
          <button
            className="sweep-panel__button"
            type="button"
            disabled={sweeping}
            onClick={() => void runSweep(currentModelArg())}
          >
            {sweeping ? '巡检中…' : '立即巡检'}
          </button>
          {lastSweptAt && (
            <span className="sweep-panel__time">
              上次巡检：
              <time dateTime={lastSweptAt} title={formatAbsolute(lastSweptAt)}>
                {relativeTime(lastSweptAt, nowMs)}
              </time>
            </span>
          )}
          {sweepMode !== 'memory' && (
            <span className="sweep-panel__history">历史快照：{historyCount} 条</span>
          )}
          {/* Step 21: 相关度滤除提示 —— 独立组件，SSR 友好 */}
          <SweepFilteredHint filtered={filteredCount} />
        </div>
        {/* Step 17: 筛选排序工具栏 —— 常驻渲染（SSR 锁 className） */}
        <div className="beacon-toolbar">
          <div className="beacon-toolbar__sorts">
            {(
              [
                ['default', '默认'],
                ['publishedAt', '最新发布'],
                ['score', '热度'],
                ['importance', '重要程度'],
                ['relevance', '相关性'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`beacon-toolbar__sort${sortKey === k ? ' beacon-toolbar__sort--active' : ''}`}
                aria-pressed={sortKey === k}
                onClick={() => setSortKey(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="beacon-toolbar__filters">
            <div className="beacon-toolbar__filter--source">
              <select
                className="beacon-toolbar__select"
                value={filter.source}
                onChange={(e) => setFilter({ ...filter, source: e.target.value })}
              >
                <option value="">全部来源</option>
                {beacons && [...new Set(beacons.map((b) => b.source))].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="beacon-toolbar__filter--term">
              <input
                className="beacon-toolbar__select"
                type="text"
                placeholder="关键词"
                value={filter.term}
                onChange={(e) => setFilter({ ...filter, term: e.target.value })}
              />
            </div>
            <div className="beacon-toolbar__filter--range">
              <select
                className="beacon-toolbar__select"
                value={filter.range}
                onChange={(e) =>
                  setFilter({ ...filter, range: e.target.value as FilterCriteria['range'] })
                }
              >
                <option value="all">全部时间</option>
                <option value="24h">近 24 小时</option>
                <option value="7d">近 7 天</option>
                <option value="30d">近 30 天</option>
              </select>
            </div>
            <div className="beacon-toolbar__filter--importance">
              <select
                className="beacon-toolbar__select"
                value={filter.importance}
                onChange={(e) =>
                  setFilter({
                    ...filter,
                    importance: e.target.value as FilterCriteria['importance'],
                  })
                }
              >
                <option value="">全部重要性</option>
                <option value="urgent">紧急</option>
                <option value="high">高</option>
                <option value="medium">中</option>
                <option value="low">低</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            className="beacon-toolbar__reset"
            onClick={() => {
              setFilter({ source: '', term: '', range: 'all', importance: '' })
              setSortKey('default')
            }}
          >
            重置
          </button>
        </div>
        {/* Step 18: 一键展开/折叠当前可见的理由 */}
        <div className="beacon-board__actions">
          <button
            type="button"
            className="beacon-board__expand-all"
            disabled={!hasReason}
            onClick={handleExpandAll}
          >
            {allExpanded ? '折叠全部理由' : '展开全部理由'}
          </button>
        </div>
        <div className="audit-panel">
          <label className="audit-panel__label" htmlFor="audit-model">
            审核模型
          </label>
          <select
            id="audit-model"
            className="audit-panel__select"
            value={selectedModel}
            onChange={(event) => handleModelChange(event.target.value)}
          >
            {MODEL_PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
            <option value={CUSTOM_MODEL}>自定义模型 ID</option>
          </select>
          {selectedModel === CUSTOM_MODEL && (
            <>
              <input
                className="audit-panel__input"
                type="text"
                value={customModel}
                placeholder="粘贴完整模型 ID"
                onChange={(event) => setCustomModel(event.target.value)}
              />
              <button
                className="audit-panel__button"
                type="button"
                onClick={() => void runSweep(currentModelArg())}
              >
                审核
              </button>
            </>
          )}
          {auditModel && <span className="audit-panel__current">本次模型：{auditModel}</span>}
          <p className="audit-panel__hint">完整模型名称从硅基流动模型广场复制</p>
        </div>
        {beacons === null && <p className="beacon-board__hint">热点加载中…</p>}
        {beacons !== null && snapshotFailed && <p className="beacon-board__hint">巡检数据拉取失败</p>}
        {beacons !== null && !snapshotFailed && beacons.length === 0 && (
          <p className="beacon-board__hint">暂无快照，点「立即巡检」生成一份</p>
        )}
        {beacons !== null &&
          !snapshotFailed &&
          beacons.length > 0 &&
          sortedViews !== null &&
          sortedViews.length === 0 && (
            <p className="beacon-board__hint">当前筛选无匹配</p>
          )}
        {sortedViews?.map((view) => (
          <BeaconCard
            key={view.id}
            view={view}
            audit={audits[view.id]}
            auditModel={auditModel}
            expanded={expandedIds.has(view.id)}
            onToggle={(id) => setExpandedIds((prev) => toggleExpand(prev, id))}
            nowMs={nowMs}
          />
        ))}
      </section>
      <section className="watchterm-board">
        <h2 className="watchterm-board__title">关键词 · 监控清单</h2>
        <form className="watchterm-form" onSubmit={handleAdd}>
          <input
            className="watchterm-form__input"
            type="text"
            value={newText}
            placeholder="输入要盯的关键词"
            onChange={(event) => setNewText(event.target.value)}
          />
          <input
            className="watchterm-form__aliases"
            type="text"
            value={newAliases}
            placeholder="别名（可选，逗号分隔）"
            onChange={(event) => setNewAliases(event.target.value)}
          />
          {/* Step 19: AI 生成别名按钮 —— type="button" 防 form submit */}
          <button
            type="button"
            className="watchterm-form__expand"
            onClick={() => void handleExpand()}
            disabled={expanding}
          >
            {expanding ? '生成中…' : 'AI 生成别名'}
          </button>
          <select
            className="watchterm-form__select"
            value={newCategory}
            onChange={(event) => setNewCategory(event.target.value as WatchCategory)}
          >
            <option value="official">官方更新</option>
            <option value="other-game">其他游戏</option>
            <option value="outside">圈外热点</option>
          </select>
          <button className="watchterm-form__submit" type="submit">
            添加
          </button>
        </form>
        {formError && <p className="watchterm-board__error">{formError}</p>}
        {/* Step 20: 冲突处理条 —— 与 formError 互斥 */}
        {conflictTermId && (() => {
          const conflictTerm = terms.find((t) => t.id === conflictTermId)
          // 与 handleUpdateAliases 里 PATCH 的 aliases 同源，保证"显示几个"就是"写入几个"
          const merged = mergeAliases(conflictTerm?.aliases ?? [], newAliases)
          return (
            <AliasConflictBar
              aliasCount={merged.length}
              onConfirm={() => void handleUpdateAliases()}
              onCancel={handleCancelConflict}
            />
          )
        })()}
        {expandError && <p className="watchterm-board__error">{expandError}</p>}
        {termsFailed && <p className="beacon-board__hint">关键词拉取失败</p>}
        {!termsFailed && terms.length === 0 && (
          <p className="beacon-board__hint">暂无关键词，先添加一个吧</p>
        )}
        {terms.map((term) => (
          <article key={term.id} className={`watchterm-item${term.isActive ? '' : ' watchterm-item--off'}`}>
            <div className="watchterm-item__main">
              <span className="watchterm-item__text">{term.text}</span>
              {term.aliases && term.aliases.length > 0 && (
                <span className="watchterm-item__aliases">别名：{term.aliases.join('、')}</span>
              )}
              <span className="watchterm-item__category">{CATEGORY_LABELS[term.category]}</span>
            </div>
            <div className="watchterm-item__actions">
              <button
                className="watchterm-item__toggle"
                type="button"
                onClick={() => void handleToggle(term.id)}
              >
                {term.isActive ? '停用' : '启用'}
              </button>
              <button
                className="watchterm-item__remove"
                type="button"
                onClick={() => void handleRemove(term.id)}
              >
                删除
              </button>
            </div>
          </article>
        ))}
      </section>
    </main>
  )
}
