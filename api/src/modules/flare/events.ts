import type { SweepSnapshot } from '../sweep/types.js'

// 纯函数：不修改入参 Set，返回本次新增的命中（按 beaconId 聚合），由调用方决定是否累加
export function findNewMatches(
  snapshot: SweepSnapshot,
  seenKeys: Set<string>
): Array<{ beaconId: string; matchedTerms: string[] }> {
  const freshByBeacon = new Map<string, string[]>()

  for (const match of snapshot.matches) {
    const freshTerms = match.matchedTerms.filter(
      (term) => !seenKeys.has(`${match.beaconId}|${term}`)
    )

    if (freshTerms.length === 0) continue

    const existing = freshByBeacon.get(match.beaconId) ?? []
    freshByBeacon.set(match.beaconId, [...existing, ...freshTerms])
  }

  return [...freshByBeacon].map(([beaconId, matchedTerms]) => ({ beaconId, matchedTerms }))
}
