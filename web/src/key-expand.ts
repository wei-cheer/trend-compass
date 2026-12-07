// 把 AI 变体合并进现有的逗号分隔别名文本：去重（大小写不敏感）、去空、保留原顺序
// 不改 existing / variants 入参（纯函数）
export function mergeVariants(existing: string, variants: string[]): string {
  // variants 为空 → 原样返回 existing（不清空用户已填内容）
  if (!variants || variants.length === 0) return existing

  // 1) existing 按 , 或 ， 分割、trim、去空
  const existingItems = (existing ?? '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)

  const seen = new Set(existingItems.map((item) => item.toLowerCase()))
  const merged = [...existingItems]

  // 2) 逐条追加 variants：trim 空丢；与已有大小写不敏感重复丢
  for (const v of variants) {
    const item = (v ?? '').trim()
    if (!item) continue
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(item)
  }

  // 3) 用中文逗号 ， 拼回（两种输入都能读，但展示用中文逗号）
  return merged.join('，')
}
