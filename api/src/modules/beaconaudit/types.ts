export type Importance = 'urgent' | 'high' | 'medium' | 'low'

export interface BeaconAudit {
  beaconId: string
  matchedTerms: string[]
  isReal: boolean
  reason: string
  degraded: boolean
  // AI 真实输出时带；降级或缺字段时缺席——是可选的，不是 bug
  importance?: Importance
  relevance?: number
}
