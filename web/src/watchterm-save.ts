export type AddDecision =
  | { type: 'created' }
  | { type: 'conflict'; termId: string }
  | { type: 'error'; message: string }

/**
 * 解析 POST /api/watch-terms 的返回，给前端决定下一步。
 * 先判 409 再判 2xx —— 409 不是成功创建，必须先处理冲突。
 */
/**
 * 合并已有关键词的 aliases 与用户输入的变体串。
 * - input 是逗号（半角 / 全角）分隔原始串，内部 split/trim/filter
 * - existing 全部保留在前，input 中未出现过的追加在后
 * - 大小写不敏感去重，保留首次出现的原始写法
 * - 不改入参，返回新数组
 */
export function mergeAliases(existing: string[], input: string): string[] {
  const inputAliases = input
    .split(/[,，]/)
    .map((a) => a.trim())
    .filter(Boolean)

  const seen = new Set<string>()
  const merged: string[] = []
  for (const a of [...existing, ...inputAliases]) {
    const key = a.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      merged.push(a)
    }
  }
  return merged
}

export function decideAddResult(
  status: number,
  existingTermId: string | undefined,
): AddDecision {
  // 409 永远先判 —— 冲突独立于创建成功，优先级更高
  if (status === 409) {
    if (existingTermId) {
      return { type: 'conflict', termId: existingTermId }
    }
    // 409 但没给 termId：后端应该给了，没拿到说明数据异常，用户手动刷新
    return { type: 'error', message: '该关键词已存在，但没找到它的记录，请刷新页面' }
  }

  if (status >= 200 && status < 300) {
    return { type: 'created' }
  }

  return { type: 'error', message: '添加失败' }
}
