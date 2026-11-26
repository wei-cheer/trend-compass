export interface FlareEvent {
  at: string
  sweptAt: string
  beaconId: string
  title: string
  url: string
  matchedTerms: string[]
  verdict: { isReal: boolean; reason: string; degraded: boolean } | null
}

export type FlareFrame =
  | { type: 'ready' }
  | { type: 'recent'; events: FlareEvent[] }
  | { type: 'flare'; event: FlareEvent }
