import type { ReactElement } from 'react'
import type { FlareEvent } from '../types'

export interface FlareAlertProps {
  latestFlare: FlareEvent | null
  flareEvents: FlareEvent[]
}

export default function FlareAlert(props: FlareAlertProps): ReactElement {
  const { latestFlare, flareEvents } = props
  return (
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
  )
}
