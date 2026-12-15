import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { KEY_EXPAND_URL, WATCH_TERMS_URL } from '../api-config'
import { apiFetch } from '../api-token'
import { mergeVariants } from '../key-expand'
import { decideAddResult, mergeAliases } from '../watchterm-save'
import type { WatchCategory, WatchTerm } from '../types'

export function useWatchTerms() {
  const [terms, setTerms] = useState<WatchTerm[]>([])
  const [termsFailed, setTermsFailed] = useState(false)
  const [newText, setNewText] = useState('')
  const [newAliases, setNewAliases] = useState('')
  const [newCategory, setNewCategory] = useState<WatchCategory>('official')
  const [formError, setFormError] = useState('')

  // Step 19: AI 生成别名独立的 state（不复用 formError）
  const [expanding, setExpanding] = useState(false)
  const [expandError, setExpandError] = useState('')

  // Step 20: 冲突处理 —— 与 formError 互斥
  const [conflictTermId, setConflictTermId] = useState<string | null>(null)

  async function loadTerms() {
    try {
      const res = await apiFetch(WATCH_TERMS_URL)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { terms?: WatchTerm[] }
      setTerms(Array.isArray(data.terms) ? data.terms : [])
      setTermsFailed(false)
    } catch {
      setTermsFailed(true)
    }
  }

  useEffect(() => {
    void loadTerms()
  }, [])

  // 关键词管理：命中标记与 AI 判定由 sweep 快照提供，本 hook 不再单独请求

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = newText.trim()
    if (!text) {
      setFormError('关键词不能为空')
      setConflictTermId(null)
      return
    }

    const aliases = newAliases
      .split(/[,，]/)
      .map((alias) => alias.trim())
      .filter(Boolean)

    try {
      const res = await apiFetch(WATCH_TERMS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, category: newCategory, aliases }),
      })

      // 读 body —— 2xx 可能有 termId、409 一定有 existingTermId
      let rawBody: Record<string, unknown> | null = null
      try {
        if (res.ok || res.status === 409) {
          rawBody = (await res.json()) as Record<string, unknown>
        }
      } catch {
        rawBody = null
      }
      const body = rawBody as { termId?: unknown; existingTermId?: unknown } | null
      const rawTermId = (typeof body?.termId === 'string' ? body.termId : undefined)
        ?? (typeof body?.existingTermId === 'string' ? body.existingTermId : undefined)
      const existingTermId: string | undefined = rawTermId

      const decision = decideAddResult(res.status, existingTermId)

      switch (decision.type) {
        case 'created':
          setNewText('')
          setNewAliases('')
          setFormError('')
          setConflictTermId(null)
          await loadTerms()
          break
        case 'conflict':
          // 冲突条与 formError 互斥；不清空输入框，让用户选"更新别名"或"取消"
          setConflictTermId(decision.termId)
          setFormError('')
          break
        case 'error':
          setConflictTermId(null)
          setFormError(decision.message)
          break
      }
    } catch {
      setConflictTermId(null)
      setFormError('后端不可达')
    }
  }

  function handleCancelConflict() {
    setConflictTermId(null)
  }

  async function handleUpdateAliases() {
    if (!conflictTermId) return

    // 从当前 terms 找已存在的 term 拿它的现有 aliases
    const existing = terms.find((t) => t.id === conflictTermId)
    if (!existing) {
      setConflictTermId(null)
      setFormError('关键词不存在，请刷新页面')
      return
    }

    // 与渲染 aliasCount 用同一个函数，保证显示数字 = 写入数字
    const aliases = mergeAliases(existing.aliases ?? [], newAliases)

    try {
      const res = await apiFetch(`${WATCH_TERMS_URL}/${conflictTermId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aliases }),
      })
      if (!res.ok) {
        setFormError('更新别名失败')
        return
      }
      setConflictTermId(null)
      setNewText('')
      setNewAliases('')
      setFormError('')
      await loadTerms()
    } catch {
      setFormError('后端不可达')
    }
  }

  async function handleToggle(id: string) {
    await apiFetch(`${WATCH_TERMS_URL}/${id}/toggle`, { method: 'PATCH' })
    await loadTerms()
  }

  async function handleRemove(id: string) {
    await apiFetch(`${WATCH_TERMS_URL}/${id}`, { method: 'DELETE' })
    await loadTerms()
  }

  // Step 19: AI 生成别名 —— 结果填进 newAliases 输入框（不自动保存）
  async function handleExpand() {
    const text = newText.trim()
    if (!text) {
      setFormError('先填关键词，再生成别名')
      return
    }
    setExpanding(true)
    setExpandError('')
    try {
      const res = await apiFetch(KEY_EXPAND_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      if (!res.ok) {
        setExpandError('生成失败')
        return
      }
      const data = (await res.json()) as { variants?: string[]; degraded?: boolean }
      if (data.degraded) {
        setExpandError('AI 未配置或调用失败')
        return
      }
      setNewAliases((prev) => mergeVariants(prev, data.variants ?? []))
    } catch {
      setExpandError('后端不可达')
    } finally {
      setExpanding(false)
    }
  }

  return {
    terms,
    termsFailed,
    newText,
    newAliases,
    newCategory,
    formError,
    expanding,
    expandError,
    conflictTermId,
    handleAdd,
    handleCancelConflict,
    handleUpdateAliases,
    handleToggle,
    handleRemove,
    handleExpand,
    setNewText,
    setNewAliases,
    setNewCategory,
  }
}
