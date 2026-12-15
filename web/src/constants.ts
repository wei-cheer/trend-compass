import type { WatchCategory } from './types'

export const CUSTOM_MODEL = '__custom__'

export const MODEL_PRESETS = [
  { value: 'Qwen/Qwen2.5-7B-Instruct', label: 'Qwen2.5-7B（免费）' },
  { value: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek-V3' },
  { value: 'zai-org/GLM-4.6', label: 'GLM-4.6（免费）' },
]

export const CATEGORY_LABELS: Record<WatchCategory, string> = {
  official: '官方更新',
  'other-game': '其他游戏',
  outside: '圈外热点',
}
