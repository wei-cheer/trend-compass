import { Router } from 'express'
import { activeExpandClient } from './store.js'
import { resolveExpandModel } from './prompt.js'

// 红阶段是空 router（404）。绿阶段挂 handler，入参校验 + client 调用 + 不 5xx 降级。
export const keyExpandRouter = Router()

keyExpandRouter.post('/', async (req, res) => {
  const body = req.body as { text?: unknown; model?: unknown } | undefined

  // text 校验：必须是 string 且 trim 后非空
  if (typeof body?.text !== 'string' || !body.text.trim()) {
    res.status(400).json({ error: 'text 不能为空' })
    return
  }
  const text = body.text.trim()

  // model 非 string → 忽略（不 400）
  const requestedModel = typeof body?.model === 'string' ? body.model : undefined
  const model = resolveExpandModel(requestedModel, process.env.AI_MODEL)

  try {
    const result = await activeExpandClient.expand(text, requestedModel)
    res.json({ variants: result.variants, model, degraded: result.degraded })
  } catch {
    // client 意外抛异常：仍 200 + degraded=true（不 5xx）
    res.json({ variants: [], model, degraded: true })
  }
})
