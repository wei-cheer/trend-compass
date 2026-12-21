export type CompassView = 'chat' | 'flare' | 'beacons' | 'terms' | 'sources'

export const DEFAULT_VIEW: CompassView = 'chat'
export const VIEW_KEYS: readonly CompassView[] = ['chat', 'flare', 'beacons', 'terms', 'sources']

// '#/beacons' → 'beacons'；'#/beacons/' 也认；空串 / 未知 / 旧锚点 '#section-flare' → 'chat'
export function resolveView(hash: string): CompassView {
  const key = hash.replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '')

  return VIEW_KEYS.includes(key as CompassView) ? (key as CompassView) : DEFAULT_VIEW
}

export function viewHref(view: CompassView): string {
  return `#/${view}`
}
