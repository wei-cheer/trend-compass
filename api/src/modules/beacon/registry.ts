import { createConfiguredSources } from './configured-sources.js'
import { loadSourceConfigs } from './source-store.js'
import { createHackerNewsSource } from './sources/hackernews.js'
import { createStzbSource } from './sources/stzb.js'
import type { SourceConfig } from './source-config.js'
import type { Beacon, BeaconSource } from './types.js'

// 可变注册表：测试通过清空 + push 注入假源（各测试文件独立进程）
export const beaconSources: BeaconSource[] = [createHackerNewsSource(), createStzbSource()]

// 默认参数在每次调用时求值，引用数组本身，不在模块加载时快照
// 用 allSettled：单个信息源失败不影响其余来源（Step 6 技术债修复）
export async function collectBeacons(sources: BeaconSource[] = beaconSources): Promise<Beacon[]> {
  const results = await Promise.allSettled(sources.map((source) => source.collect()))
  return results
    .filter((result): result is PromiseFulfilledResult<Beacon[]> => result.status === 'fulfilled')
    .flatMap((result) => result.value)
    .sort((a, b) => b.score - a.score)
}

export interface RuntimeSourceOptions {
  loadConfigs?: () => Promise<SourceConfig[]>
  fetchFn?: typeof fetch
}

// 运行时采集源：sources.json 的 enabled 配置源在前 + HN 手写源（两阶段抓取无法配置化）固定在后
export async function buildRuntimeSources(options: RuntimeSourceOptions = {}): Promise<BeaconSource[]> {
  const loadConfigs = options.loadConfigs ?? (() => loadSourceConfigs())
  const configs = await loadConfigs()
  return [
    ...createConfiguredSources(configs, { fetchFn: options.fetchFn }),
    createHackerNewsSource(options.fetchFn),
  ]
}
