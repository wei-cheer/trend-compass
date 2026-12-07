// 硬约束：relativeTime 内部不许出现 Date.now()，nowMs 一律走参数
// 规则表见 specs/任务说明-Step18 §2.1
export function relativeTime(iso: string, nowMs: number): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return '时间未知'
  const d = nowMs - then
  // d < 0（未来，时钟偏差）和 d < 60s 都归 "刚刚"
  if (d < 60_000) return '刚刚'
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} 分钟前`
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} 小时前`
  if (d < 30 * 86_400_000) return `${Math.floor(d / 86_400_000)} 天前`
  return `${Math.floor(d / (30 * 86_400_000))} 个月前`
}

export function formatAbsolute(iso: string): string {
  if (Number.isNaN(Date.parse(iso))) return '-'
  return new Date(iso).toLocaleString('zh-CN')
}
