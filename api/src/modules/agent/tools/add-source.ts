import { createGenericSource } from '../../beacon/generic-source.js'
import { loadSourceConfigs, saveSourceConfigs } from '../../beacon/source-store.js'
import type { SourceConfig } from '../../beacon/source-config.js'
import type { Beacon } from '../../beacon/types.js'
import { judgeProbeResult } from '../../beacon/validation.js'
import { generateSourceConfig } from '../config-generator.js'
import type { AgentTool } from '../types.js'

export interface AddSourceDeps {
  generate?: (url: string, hint?: string) => Promise<{ config: SourceConfig | null; reasons: string[] }>
  collect?: (config: SourceConfig) => Promise<Beacon[]>
  loadConfigs?: () => Promise<SourceConfig[]>
  saveConfigs?: (configs: SourceConfig[]) => Promise<void>
}

// 回给 LLM 的样例只取前 3 条：完整列表进快照就够了，不必塞进对话上下文
const SAMPLE_SIZE = 3

function toReasons(reasons: string[], fallback: string): string[] {
  return reasons.length > 0 ? reasons : [fallback]
}

// 顺序固定：generate → collect 试抓 → judgeProbeResult 闸门 → id 查重 → saveConfigs
export function createAddSourceTool(deps: AddSourceDeps = {}): AgentTool {
  const generate = deps.generate ?? generateSourceConfig
  const collect = deps.collect ?? ((config: SourceConfig) => createGenericSource(config).collect())
  const loadConfigs = deps.loadConfigs ?? (() => loadSourceConfigs())
  const saveConfigs = deps.saveConfigs ?? ((configs: SourceConfig[]) => saveSourceConfigs(configs))

  return {
    name: 'add_source',
    description:
      '给一个列表页网址：抓取页面让 AI 生成源配置，真抓一次并通过试跑闸门后保存为新数据源。用户要求新增/接入某个网站的热点时调用。',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '要添加的数据源列表页地址（完整 URL）' },
        hint: { type: 'string', description: '可选提示，例如列表项的 CSS 选择器或栏目说明' },
      },
      required: ['url'],
    },
    async execute(args: Record<string, unknown>): Promise<unknown> {
      const url = typeof args.url === 'string' ? args.url.trim() : ''
      const hint = typeof args.hint === 'string' && args.hint.trim() !== '' ? args.hint.trim() : undefined

      if (!url) return { saved: false, reasons: ['缺少 url 参数'] }

      const generated = await generate(url, hint)
      if (!generated.config) {
        return {
          saved: false,
          reasons: toReasons(generated.reasons, 'AI 未能生成可用的源配置'),
        }
      }

      const config = generated.config

      // 用生成的配置真抓一次：抓不到东西就不许保存
      const collected = await collect(config)
      const sample = collected.slice(0, SAMPLE_SIZE)
      const verdict = judgeProbeResult(config, collected)
      if (!verdict.ok) {
        return { saved: false, config, sample, reasons: toReasons(verdict.reasons, '试跑未通过') }
      }

      // 查重必须在试抓之后：别让重复 id 提前返回，白丢一次验证机会
      const existing = await loadConfigs()
      if (existing.some((item) => item.id === config.id)) {
        return { saved: false, config, sample, reasons: [`源 id 已存在：${config.id}`] }
      }

      await saveConfigs([...existing, config])
      return { saved: true, config, sample }
    },
  }
}
