import type { ReactElement } from 'react'
import type { ProbeState } from '../types'

export interface ProbeCardProps {
  probe: ProbeState
}

export default function ProbeCard(props: ProbeCardProps): ReactElement {
  const { probe } = props
  return (
    <section className={`probe-card probe-card--${probe}`}>
      <span className="probe-card__dot" aria-hidden="true" />
      <p>
        {probe === 'loading' && '探针状态：加载中'}
        {probe === 'online' && '探针状态：online'}
        {probe === 'unreachable' && '探针不可达'}
      </p>
    </section>
  )
}
