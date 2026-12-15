import { timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'

export function createTokenGuard(token: string | undefined): RequestHandler {
  return (req, res, next) => {
    // 未配置口令：全放行（本机开发）
    if (!token) return next()
    // 非 /api 路径（静态文件）不拦
    if (!req.path.startsWith('/api')) return next()
    // 读接口与预检不拦（SSE 的 EventSource 带不了 header）
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()

    const actual = req.get('x-admin-token')
    if (!actual) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }

    const actualBuf = Buffer.from(actual)
    const tokenBuf = Buffer.from(token)
    // timingSafeEqual 不等长会抛，必须先比长度
    if (actualBuf.length !== tokenBuf.length || !timingSafeEqual(actualBuf, tokenBuf)) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }

    next()
  }
}
