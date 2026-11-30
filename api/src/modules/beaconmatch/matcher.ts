import type { Beacon } from '../beacon/types.js'
import type { WatchTerm } from '../watchterm/types.js'
import type { BeaconMatch } from './types.js'

// 纯函数：只取启用词，大小写不敏感子串匹配（text + aliases 一起找）
// matchedTerms 只放原词 term.text：命中别名不返回别名，一个词命中多个别名也只记一次
export function matchBeacons(beacons: Beacon[], terms: WatchTerm[]): BeaconMatch[] {
  const activeTerms = terms.filter((term) => term.isActive)

  return beacons.map((beacon) => {
    const title = beacon.title.toLowerCase()
    const matchedTerms = activeTerms
      .filter((term) => {
        const needles = [term.text, ...(term.aliases ?? [])]
        return needles.some((needle) => needle && title.includes(needle.toLowerCase()))
      })
      .map((term) => term.text)

    return { beaconId: beacon.id, matchedTerms }
  })
}
