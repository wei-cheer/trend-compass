const DEFAULT_MODEL = 'Qwen/Qwen2.5-7B-Instruct'

export type Importance = 'urgent' | 'high' | 'medium' | 'low'
const VALID_IMPORTANCES: ReadonlySet<string> = new Set(['urgent', 'high', 'medium', 'low'])

// system 要 AI 带 importance + relevance；user 带标题 + 命中词
export function buildAuditPrompt(
  title: string,
  matchedTerms: string[]
): { system: string; user: string } {
  const system = [
    '你是内容审核助手。判断给出的热点是否真实、有价值，排除标题党、假信息和营销软文；并说明它与用户关注的关键词的关系。',
    '只输出 JSON，不要任何多余文字或代码块标记，格式：{"isReal": true, "reason": "一句话中文理由", "importance": "high", "relevance": 85}',
    'isReal 必须是布尔值；reason 为一句话，不超过 60 字；importance 只能取 urgent / high / medium / low 四档之一；relevance 是 0-100 的整数。',
  ].join('\n')

  const user = `热点标题：${title}\n命中关键词：${matchedTerms.join('、')}`

  return { system, user }
}

export interface ParsedAudit {
  isReal: boolean
  reason: string
  importance?: Importance
  relevance?: number
}

function isValidImportance(value: unknown): value is Importance {
  return typeof value === 'string' && VALID_IMPORTANCES.has(value)
}

function isValidRelevance(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100
  )
}

// 纯 JSON 或 ```json 包裹；仅 isReal 布尔为必填，importance/relevance 独立校验、缺或非法就不加键
// 只含 isReal + reason 的老 JSON 也能解析返回，不降级为 null
export function parseAuditResponse(raw: string): ParsedAudit | null {
  if (typeof raw !== 'string') return null

  let text = raw.trim()
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) text = fenced[1].trim()

  try {
    const parsed = JSON.parse(text) as {
      isReal?: unknown
      reason?: unknown
      importance?: unknown
      relevance?: unknown
    }
    if (typeof parsed?.isReal !== 'boolean') return null

    return {
      isReal: parsed.isReal,
      reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : '',
      ...(isValidImportance(parsed.importance) ? { importance: parsed.importance } : {}),
      ...(isValidRelevance(parsed.relevance) ? { relevance: parsed.relevance } : {}),
    }
  } catch {
    return null
  }
}

// 优先级：请求体传入（trim 非空）> 配置 > 硬编码默认
export function resolveAuditModel(
  requestedModel: string | undefined,
  configModel: string | undefined
): string {
  const requested = requestedModel?.trim()
  if (requested) return requested

  const configured = configModel?.trim()
  if (configured) return configured

  return DEFAULT_MODEL
}
