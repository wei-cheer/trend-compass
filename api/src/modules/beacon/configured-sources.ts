import { createGenericSource } from './generic-source.js'
import type { SourceConfig } from './source-config.js'
import type { BeaconSource } from './types.js'

export interface ConfiguredSourceOptions {
  fetchFn?: typeof fetch
}

// 只为 enabled === true 的配置生成抓取源；保持配置原顺序；停用的不进入运行时
export function createConfiguredSources(
  configs: SourceConfig[],
  options: ConfiguredSourceOptions = {}
): BeaconSource[] {
  return configs
    .filter((config) => config.enabled === true)
    .map((config) => createGenericSource(config, { fetchFn: options.fetchFn }))
}
