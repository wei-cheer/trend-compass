import type { SweepSnapshot } from '../sweep/types.js'
import { findNewMatches } from './events.js'
import type { FlareEvent, FlareFrame } from './types.js'

export interface FlareRes {
  write: (chunk: string) => boolean
  on: (event: 'close', cb: () => void) => void
}

export interface FlareHub {
  publish(snapshot: SweepSnapshot): void
  subscribe(res: FlareRes): void
  recent(): FlareEvent[]
  subscriberCount(): number
}

const MAX_RECENT = 10
const PING_INTERVAL_MS = 25_000

export function createFlareHub(options?: {
  setIntervalFn?: typeof setInterval
  clearIntervalFn?: typeof clearInterval
  now?: () => string
}): FlareHub {
  const setIntervalFn = options?.setIntervalFn ?? setInterval
  const clearIntervalFn = options?.clearIntervalFn ?? clearInterval
  const now = options?.now ?? (() => new Date().toISOString())

  // null = 还没建立基线；首次 publish 只建基线不推
  let seenKeys: Set<string> | null = null
  const recentEvents: FlareEvent[] = []
  const subscribers = new Set<{ res: FlareRes; timer: NodeJS.Timeout }>()

  function writeFrame(subscriber: { res: FlareRes }, frame: FlareFrame): void {
    subscriber.res.write(`data: ${JSON.stringify(frame)}\n\n`)
  }

  function dropSubscriber(subscriber: { res: FlareRes; timer: NodeJS.Timeout }): void {
    if (!subscribers.delete(subscriber)) return
    clearIntervalFn(subscriber.timer)
  }

  function broadcast(frame: FlareFrame): void {
    // 复制一份再遍历，避免写失败删除时影响迭代
    for (const subscriber of [...subscribers]) {
      try {
        writeFrame(subscriber, frame)
      } catch {
        // 单个连接写失败就移除，不影响其他连接
        dropSubscriber(subscriber)
      }
    }
  }

  function publish(snapshot: SweepSnapshot): void {
    const currentKeys = snapshot.matches
      .filter((match) => match.matchedTerms.length > 0)
      .flatMap((match) => match.matchedTerms.map((term) => `${match.beaconId}|${term}`))

    if (seenKeys === null) {
      // 首次：只建基线，不推
      seenKeys = new Set(currentKeys)
      return
    }

    const fresh = findNewMatches(snapshot, seenKeys)
    for (const key of currentKeys) seenKeys.add(key)

    if (fresh.length === 0) return

    const beaconById = new Map(snapshot.beacons.map((beacon) => [beacon.id, beacon]))
    const auditById = new Map(snapshot.audits.map((audit) => [audit.beaconId, audit]))

    for (const match of fresh) {
      const beacon = beaconById.get(match.beaconId)
      if (!beacon) continue

      const audit = auditById.get(match.beaconId)
      const event: FlareEvent = {
        at: now(),
        sweptAt: snapshot.sweptAt,
        beaconId: beacon.id,
        title: beacon.title,
        url: beacon.url,
        matchedTerms: match.matchedTerms,
        verdict: audit
          ? { isReal: audit.isReal, reason: audit.reason, degraded: audit.degraded }
          : null,
      }

      recentEvents.push(event)
      if (recentEvents.length > MAX_RECENT) recentEvents.shift()

      broadcast({ type: 'flare', event })
    }
  }

  function subscribe(res: FlareRes): void {
    const subscriber: { res: FlareRes; timer: NodeJS.Timeout } = {
      res,
      timer: setIntervalFn(() => {
        try {
          res.write(': ping\n\n')
        } catch {
          dropSubscriber(subscriber)
        }
      }, PING_INTERVAL_MS),
    }
    subscribers.add(subscriber)

    try {
      writeFrame(subscriber, { type: 'ready' })
      writeFrame(subscriber, { type: 'recent', events: [...recentEvents] })
    } catch {
      dropSubscriber(subscriber)
      return
    }

    res.on('close', () => dropSubscriber(subscriber))
  }

  return {
    publish,
    subscribe,
    recent: () => [...recentEvents],
    subscriberCount: () => subscribers.size,
  }
}
