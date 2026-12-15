export type FlareFrame =
  | { type: 'ready' }
  | { type: 'recent'; events: FlareEvent[] }
  | { type: 'flare'; event: FlareEvent }

export interface FlareEvent {
  at: string
  sweptAt: string
  beaconId: string
  title: string
  url: string
  matchedTerms: string[]
  verdict: { isReal: boolean; reason: string; degraded: boolean } | null
}

export type ProbeState = 'loading' | 'online' | 'unreachable'

export type SweepMode = 'memory' | 'file' | 'both'

export interface SweepSnapshot {
  sweptAt: string
  beacons: Beacon[]
  matches: Array<{ beaconId: string; matchedTerms: string[] }>
  audits: BeaconAudit[]
  model: string
  status: 'ok' | 'degraded'
  filtered?: number
}

export interface Beacon {
  id: string
  title: string
  url: string
  source: string
  score: number
  publishedAt: string
}

export type WatchCategory = 'official' | 'other-game' | 'outside'

export interface WatchTerm {
  id: string
  text: string
  category: WatchCategory
  isActive: boolean
  createdAt: string
  aliases?: string[]
}

export interface BeaconAudit {
  beaconId: string
  matchedTerms: string[]
  isReal: boolean
  reason: string
  degraded: boolean
  importance?: 'urgent' | 'high' | 'medium' | 'low'
  relevance?: number
}
