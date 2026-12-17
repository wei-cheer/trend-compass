import type { SweepSnapshot } from '../../sweep/types.js'
import { formatReport } from '../report.js'
import { readLatestSnapshot } from '../snapshot.js'
import type { AgentTool } from '../types.js'

function toLimit(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  return Math.floor(value)
}

export function createMakeReportTool(readSnapshot: () => SweepSnapshot | null = readLatestSnapshot): AgentTool {
  return {
    name: 'make_report',
    description:
      '把最近一份巡检快照渲染成中文 Markdown 简报。用户要求“出一份报告/简报/汇总”时调用；limit 可只取前 N 条。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: '可选：只取快照顺序的前 N 条热点（含对应的命中与审核）' },
      },
      required: [],
    },
    async execute(args: Record<string, unknown>): Promise<unknown> {
      const snapshot = readSnapshot()
      if (!snapshot) return { markdown: '' }

      const limit = toLimit(args.limit)
      const beacons = limit === null ? snapshot.beacons : snapshot.beacons.slice(0, limit)
      const keptIds = new Set(beacons.map((beacon) => beacon.id))
      const matches = limit === null
        ? snapshot.matches
        : snapshot.matches.filter((match) => keptIds.has(match.beaconId))
      const audits = limit === null
        ? snapshot.audits
        : snapshot.audits.filter((audit) => keptIds.has(audit.beaconId))

      return {
        markdown: formatReport({
          mode: 'api',
          fetchedAt: snapshot.sweptAt,
          beacons,
          matches,
          audits,
          model: snapshot.model,
          status: snapshot.status,
        }),
      }
    },
  }
}
