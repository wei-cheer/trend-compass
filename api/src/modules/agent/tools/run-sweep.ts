import { activeSweepRunner } from '../../sweep/store.js'
import type { SweepRunner } from '../../sweep/types.js'
import type { AgentTool } from '../types.js'

// 延迟读 activeSweepRunner：main.ts 里 runner 在模块体之后才 set，顶层快照会永远是 null
function defaultGetRunner(): SweepRunner | null {
  return activeSweepRunner
}

export function createRunSweepTool(getRunner: () => SweepRunner | null = defaultGetRunner): AgentTool {
  return {
    name: 'run_sweep',
    description:
      '立刻触发一轮热点巡检（抓全部源 + 命中关键词 + AI 审核）。用户要求“现在跑一次/刷新热点”时调用；已有巡检在跑时返回 busy，不要重复触发。',
    inputSchema: {
      type: 'object',
      properties: {
        force: { type: 'boolean', description: '可选：保留位，当前实现不打断进行中的巡检' },
      },
      required: [],
    },
    async execute(): Promise<unknown> {
      const runner = getRunner()
      if (!runner) {
        return { ok: false, reasons: ['巡检器未就绪：服务可能刚启动或本进程未启用定时巡检'] }
      }

      if (runner.isRunning()) {
        return { ok: false, busy: true, reasons: ['已有巡检正在运行，可稍后用 get_latest 读最新快照'] }
      }

      const snapshot = await runner.run()
      return { ok: true, beacons: snapshot.beacons.length, matches: snapshot.matches.length }
    },
  }
}
