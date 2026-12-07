const DEFAULT_MODEL = 'Qwen/Qwen2.5-7B-Instruct'

// system 必须包含全部要素：身份、5~8 条、只出 JSON、排除原词、30 字上限、变体类型
export function buildExpandPrompt(text: string): { system: string; user: string } {
  const system = [
    '你是热点监控系统的关键词扩展助手。用户会给你一个监控关键词，你要生成 5~8 个语义相近的查询变体，用来扩大搜索召回。',
    '',
    '规则：',
    '1. 变体必须是「可能出现在热点标题里」的短词，不是解释、不是句子',
    '2. 覆盖这几类：简称、全称、英文名、常见错写、同义说法、关联主体',
    '3. 不要包含原词本身',
    '4. 每个变体不超过 30 个字符',
    '5. 只输出 JSON 字符串数组，不要任何解释文字',
    '',
    '示例：输入「率土之滨」→ 输出 ["率土","STZB","网易率土","率土之滨手游","率土新赛季"]',
  ].join('\n')

  const user = `关键词：${text}`

  return { system, user }
}

// 核心解析器：严格按 §2.3 的 6 步顺序
export function parseExpandResponse(content: string, text: string): string[] | null {
  if (typeof content !== 'string') return null

  // 1) 从 content 提取第一个 [ 到最后一个 ] 之间的子串，JSON.parse。找不到或失败 → null
  const openIdx = content.indexOf('[')
  const closeIdx = content.lastIndexOf(']')
  if (openIdx === -1 || closeIdx === -1 || closeIdx <= openIdx) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(content.slice(openIdx, closeIdx + 1))
  } catch {
    return null
  }

  // 2) 不是数组 → null
  if (!Array.isArray(parsed)) return null

  // 3) 逐个元素处理
  const results: string[] = []
  const seen = new Set<string>()
  const textLower = text.toLowerCase()

  for (const raw of parsed) {
    // 非 string → 丢
    if (typeof raw !== 'string') continue

    const item = raw.trim()
    // trim 后空 → 丢
    if (!item) continue

    // 长度 > 30 → 丢
    if (item.length > 30) continue

    // 与 text 大小写不敏感相等 → 丢（排除原词）
    if (item.toLowerCase() === textLower) continue

    // 大小写不敏感去重，保留首次出现的原始写法
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    results.push(item)

    // 5) 截断到最多 8 条
    if (results.length >= 8) break
  }

  // 4+5+6) 过滤完毕，返回结果（可以是空数组 []，表示解析成功但无可用变体）
  return results
}

// 优先级：requested.trim() > config.trim() > DEFAULT_MODEL
export function resolveExpandModel(
  requested: string | undefined,
  config: string | undefined,
): string {
  const req = requested?.trim()
  if (req) return req

  const cfg = config?.trim()
  if (cfg) return cfg

  return DEFAULT_MODEL
}
