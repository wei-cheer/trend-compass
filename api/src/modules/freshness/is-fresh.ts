// 纯函数，不读 env / 不读全局时间（nowMs 由外部注入）
export const DEFAULT_FRESH_DAYS = 7
const DAY_MS = 86_400_000

export function resolveFreshWindowMs(raw: string | undefined = process.env.SWEEP_FRESH_DAYS): number {
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed * DAY_MS : DEFAULT_FRESH_DAYS * DAY_MS
}

export function isFresh(publishedAt: string, nowMs: number, maxAgeMs: number): boolean {
  const parsed = Date.parse(publishedAt)
  if (Number.isNaN(parsed)) return true // 无效日期保守放行，避免源给出异常时间时全部被过滤
  return nowMs - parsed <= maxAgeMs
}
