import type { ExpandResult } from './types'
import { buildExpandPrompt, parseExpandResponse, resolveExpandModel } from './prompt.js'

export interface ExpandConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export interface ExpandClient {
  expand(text: string, model?: string): Promise<ExpandResult>
}

const TIMEOUT_MS = 30_000

// 必须在函数内读 env：main.ts 的 dotenv.config() 在模块体执行，子模块顶层先跑完会拿到 undefined
function readConfigFromEnv(): ExpandConfig {
  return {
    apiKey: process.env.SILICONFLOW_API_KEY?.trim() ?? '',
    baseUrl: (process.env.AI_BASE_URL?.trim() || 'https://api.siliconflow.cn/v1').replace(/\/$/, ''),
    model: process.env.AI_MODEL?.trim() || 'Qwen/Qwen2.5-7B-Instruct',
  }
}

// temp=0.6 故意跟审核的 0.2 区分——扩展求发散
export function createExpandClient(options?: {
  fetchFn?: typeof fetch
  getConfig?: () => ExpandConfig
}): ExpandClient {
  const fetchFn = options?.fetchFn ?? fetch
  const getConfig = options?.getConfig ?? readConfigFromEnv

  return {
    async expand(text: string, model?: string): Promise<ExpandResult> {
      const config = getConfig()
      const resolvedModel = resolveExpandModel(model, config.model)

      // 没配 key 直接降级，不发请求
      if (!config.apiKey) return { variants: [], degraded: true }

      const { system, user } = buildExpandPrompt(text)

      try {
        const response = await fetchFn(`${config.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: resolvedModel,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            temperature: 0.6,
            max_tokens: 400,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })

        // 401 / 403 / 429 / 5xx 全部走降级
        if (!response.ok) return { variants: [], degraded: true }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: unknown } }>
        }
        const content = data.choices?.[0]?.message?.content
        const variants = parseExpandResponse(typeof content === 'string' ? content : '', text)

        // null = 解析失败 → 降级
        if (variants === null) return { variants: [], degraded: true }

        // [] = 解析成功但无可用变体 → 不降级
        return { variants, degraded: false }
      } catch {
        return { variants: [], degraded: true }
      }
    },
  }
}
