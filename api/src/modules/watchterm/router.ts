import { Router } from 'express'
import { activeStore, DUPLICATE_CODE } from './store.js'
import type { WatchCategory } from './types.js'

const CATEGORIES: WatchCategory[] = ['official', 'other-game', 'outside']

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

export const watchTermRouter = Router()

watchTermRouter.get('/', (_req, res) => {
  // 每次请求读 live binding，测试可替换 activeStore
  res.json({ terms: activeStore.list() })
})

watchTermRouter.post('/', (req, res) => {
  const body = req.body as { text?: unknown; category?: unknown; aliases?: unknown } | undefined
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  const category = body?.category
  const rawAliases = body?.aliases

  if (!text || !CATEGORIES.includes(category as WatchCategory)) {
    res.status(400).json({ error: 'text 不能为空，category 必须是 official / other-game / outside' })
    return
  }

  // aliases 可选；给了就必须是字符串数组
  if (rawAliases !== undefined && !isStringArray(rawAliases)) {
    res.status(400).json({ error: 'aliases 必须是字符串数组' })
    return
  }

  try {
    const term = activeStore.add(text, category as WatchCategory, rawAliases ?? [])
    res.status(201).json({ term })
  } catch (error) {
    if ((error as { code?: string; term?: { id: string } }).code === DUPLICATE_CODE) {
      const existingId = (error as { term?: { id: string } }).term?.id
      res.status(409).json({ error: '该关键词已存在', termId: existingId })
      return
    }
    throw error
  }
})

watchTermRouter.delete('/:id', (req, res) => {
  if (!activeStore.remove(req.params.id)) {
    res.status(404).json({ error: '关键词不存在' })
    return
  }
  res.status(204).end()
})

watchTermRouter.patch('/:id/toggle', (req, res) => {
  const term = activeStore.toggle(req.params.id)
  if (!term) {
    res.status(404).json({ error: '关键词不存在' })
    return
  }
  res.json({ term })
})

watchTermRouter.patch('/:id', (req, res) => {
  const body = req.body as { aliases?: unknown } | undefined

  // aliases 缺失按 400，不是清空
  if (body?.aliases === undefined) {
    res.status(400).json({ error: 'aliases 必须提供（传 [] 是合法清空）' })
    return
  }
  if (!isStringArray(body.aliases)) {
    res.status(400).json({ error: 'aliases 必须是字符串数组' })
    return
  }

  const term = activeStore.updateAliases(req.params.id, body.aliases)
  if (!term) {
    res.status(404).json({ error: '关键词不存在' })
    return
  }
  res.json({ term })
})
