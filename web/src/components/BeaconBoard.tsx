import type { Dispatch, ReactElement, SetStateAction } from 'react'
import BeaconCard from '../BeaconCard'
import SweepFilteredHint from '../SweepFilteredHint'
import { toggleExpand } from '../beacon-expand'
import { relativeTime, formatAbsolute } from '../relative-time'
import type { BeaconView, FilterCriteria, SortKey } from '../beacon-filter'
import { CUSTOM_MODEL, MODEL_PRESETS } from '../constants'
import type { Beacon, BeaconAudit, SweepMode } from '../types'

export interface BeaconBoardProps {
  beacons: Beacon[] | null
  snapshotFailed: boolean
  audits: Record<string, BeaconAudit>
  auditModel: string
  sweepMode: SweepMode
  lastSweptAt: string
  historyCount: number
  sweeping: boolean
  filteredCount: number
  selectedModel: string
  customModel: string
  filter: FilterCriteria
  sortKey: SortKey
  sortedViews: BeaconView[] | null
  expandedIds: Set<string>
  nowMs: number
  hasReason: boolean
  allExpanded: boolean
  runSweep: (model?: string) => Promise<void>
  handleModeChange: (mode: SweepMode) => Promise<void>
  currentModelArg: () => string | undefined
  handleModelChange: (value: string) => void
  handleExpandAll: () => void
  setFilter: Dispatch<SetStateAction<FilterCriteria>>
  setSortKey: Dispatch<SetStateAction<SortKey>>
  setCustomModel: Dispatch<SetStateAction<string>>
  setExpandedIds: Dispatch<SetStateAction<Set<string>>>
}

export default function BeaconBoard(props: BeaconBoardProps): ReactElement {
  const {
    beacons,
    snapshotFailed,
    audits,
    auditModel,
    sweepMode,
    lastSweptAt,
    historyCount,
    sweeping,
    filteredCount,
    selectedModel,
    customModel,
    filter,
    sortKey,
    sortedViews,
    expandedIds,
    nowMs,
    hasReason,
    allExpanded,
    runSweep,
    handleModeChange,
    currentModelArg,
    handleModelChange,
    handleExpandAll,
    setFilter,
    setSortKey,
    setCustomModel,
    setExpandedIds,
  } = props
  return (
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
  )
}
