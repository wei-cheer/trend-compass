// Step 21：相关度阈值过滤纯函数
export const DEFAULT_MIN_RELEVANCE: number = 50

/**
 * 解析 SWEEP_MIN_RELEVANCE 环境变量。
 * 与 resolveSweepIntervalMs / resolveFreshWindowMs 同款"坏值回默认"风格：
 * undefined / 非数字 / 越界 (<0 或 >100) / 非整数 → 回 DEFAULT_MIN_RELEVANCE
 * 0 是合法值（关闭过滤）。
 */
export function resolveMinRelevance(
  raw: string | undefined = process.env.SWEEP_MIN_RELEVANCE
): number {
  if (raw === undefined || raw === '') return DEFAULT_MIN_RELEVANCE
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_MIN_RELEVANCE
  // 非整数 → 回默认
  if (!Number.isInteger(parsed)) return DEFAULT_MIN_RELEVANCE
  // 越界 → 回默认
  if (parsed < 0 || parsed > 100) return DEFAULT_MIN_RELEVANCE
  return parsed
}

/**
 * 判断这条 audit 是否应保留在 matches / audits 里。
 * 只删"AI 明确说了不相关"的（relevance 存在且 < minRelevance），
 * 绝不删"AI 没说"的（undefined / 非整数 / 越界 → 一律放行）。
 * 含等于（>= 不是 >）。
 */
export function shouldKeepMatch(audit: { relevance?: number } | undefined, minRelevance: number): boolean {
  if (audit === undefined) return true
  const r = audit.relevance
  if (r === undefined) return true
  // 防御：非整数 / 越界也放行（模型脏数据不能变成"删光"）
  if (!Number.isInteger(r)) return true
  if (r < 0 || r > 100) return true
  return r >= minRelevance
}
