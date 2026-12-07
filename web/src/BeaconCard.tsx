import type { BeaconView } from './beacon-filter.js'
import { relativeTime, formatAbsolute } from './relative-time.js'
import React from 'react'

export const REASON_PREVIEW_LEN = 40

export const IMPORTANCE_LABEL = {
  urgent: '紧急',
  high: '高',
  medium: '中',
  low: '低',
} as const

export interface BeaconCardProps {
  view: BeaconView
  audit?: {
    isReal: boolean
    reason: string
    degraded: boolean
    importance?: 'urgent' | 'high' | 'medium' | 'low'
    relevance?: number
  }
  auditModel: string
  expanded: boolean
  onToggle: (id: string) => void
  nowMs: number
}

// 硬约束：BeaconCard 内部不许调 Date.now()，nowMs 从 props 进
export default function BeaconCard(props: BeaconCardProps): React.ReactElement {
  const { view, audit, auditModel, expanded, onToggle, nowMs } = props

  // —— 徽章行（三者皆无则整行不渲染）——
  const importance = view.importance ?? audit?.importance
  const relevance = view.relevance ?? audit?.relevance
  const hasBadges = Boolean(audit) || Boolean(importance) || typeof relevance === 'number'

  // —— 理由展示 ——
  const reason = audit?.reason ?? ''
  const truncated = reason.length > REASON_PREVIEW_LEN
  const shownReason = !expanded && truncated ? reason.slice(0, REASON_PREVIEW_LEN) + '…' : reason

  // —— meta 行 ——
  const timeText = relativeTime(view.publishedAt, nowMs)
  const titleAttr = formatAbsolute(view.publishedAt)

  return (
    <article className="beacon-card" data-beacon-id={view.id}>
      <a className="beacon-card__title" href={view.url} target="_blank" rel="noreferrer">
        {view.title}
      </a>

      {hasBadges && (
        <p className="beacon-card__badges">
          {audit && (
            <span
              className={
                'beacon-card__verdict' +
                (audit.degraded
                  ? ' beacon-card__verdict--degraded'
                  : audit.isReal
                    ? ''
                    : ' beacon-card__verdict--warn')
              }
            >
              {'AI 判定：' + (audit.degraded ? '未判定' : audit.isReal ? '真实' : '存疑')}
            </span>
          )}
          {importance && (
            <span className={`beacon-badge beacon-badge--${importance}`}>
              {'重要：' + IMPORTANCE_LABEL[importance]}
            </span>
          )}
          {typeof relevance === 'number' && (
            <span className="beacon-badge beacon-badge--relevance">{'相关度：' + relevance}</span>
          )}
        </p>
      )}

      {view.matchedTerms.length > 0 && (
        <p className="beacon-card__tags">
          <span className="beacon-match-tag">{'命中：' + view.matchedTerms.join('、')}</span>
        </p>
      )}

      {audit && (
        <div className="beacon-card__audit">
          {reason.length > 0 && (
            <p className="beacon-card__reason">{shownReason}</p>
          )}
          {truncated && (
            <button
              type="button"
              className="beacon-card__toggle"
              aria-expanded={expanded}
              onClick={() => onToggle(view.id)}
            >
              {expanded ? '收起' : '展开'}
            </button>
          )}
          <span className="beacon-audit__model">{'本次模型：' + auditModel}</span>
        </div>
      )}

      <p className="beacon-card__meta">
        <span className="beacon-card__source">{view.source}</span>
        {view.score > 0 && <span className="beacon-card__score">{'热度 ' + view.score}</span>}
        <time
          className="beacon-card__time"
          dateTime={view.publishedAt}
          title={titleAttr}
        >
          {timeText}
        </time>
      </p>
    </article>
  )
}
