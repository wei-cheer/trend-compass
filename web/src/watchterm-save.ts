export type AddDecision =
  | { type: 'created' }
  | { type: 'conflict'; termId: string }
  | { type: 'error'; message: string }

/**
 * 解析 POST /api/watch-terms 的返回，给前端决定下一步。
 * 先判 409 再判 2xx —— 409 不是成功创建，必须先处理冲突。
 */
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
