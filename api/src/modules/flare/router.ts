import { Router } from 'express'
import { activeFlareHub } from './store.js'

export const flareRouter = Router()

// SSE 长连接：先 ready + 最近急报，再进入实时广播
flareRouter.get('/stream', (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  activeFlareHub.subscribe(res)
})

flareRouter.get('/recent', (_req, res) => {
  res.json({ events: activeFlareHub.recent() })
})
