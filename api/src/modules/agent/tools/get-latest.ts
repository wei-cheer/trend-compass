import type { SweepSnapshot } from '../../sweep/types.js'
import { readLatestSnapshot } from '../snapshot.js'
import type { AgentTool } from '../types.js'

// 摘要上限：只给 LLM 看标题与命中词，完整快照不进上下文（省 token）
const MAX_TITLES = 10
const MAX_TOP_MATCHES = 10

export function createGetLatestTool(readSnapshot: () => SweepSnapshot | null = readLatestSnapshot): AgentTool {
  return {
    name: 'get_latest',
    description:
      '读取最近一份巡检快照的摘要（巡检时间、总条数、前 10 条标题、前 10 个命中词）。想知道“现在有什么热点”时先调它，不必重复触发巡检。',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    async execute(): Promise<unknown> {
      const snapshot = readSnapshot()
      if (!snapshot) {
        return { sweptAt: '', beaconCount: 0, titles: [], topMatches: [] }
      }

      const titles = snapshot.beacons.slice(0, MAX_TITLES).map((beacon) => beacon.title)
      const topMatches = [...new Set(snapshot.matches.flatMap((match) => match.matchedTerms))]
        .slice(0, MAX_TOP_MATCHES)

      return {
        sweptAt: snapshot.sweptAt,
        beaconCount: snapshot.beacons.length,
        titles,
        topMatches,
      }
    },
  }
}
