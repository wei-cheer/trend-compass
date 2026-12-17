import { Router } from 'express'
import { createLlmClient } from './llm-client.js'
import { runAgentLoop } from './loop.js'
import { getTools } from './tools/registry.js'
import type { AgentStep } from './types.js'

export type AgentLoopRunner = (goal: string, onStep: (step: AgentStep) => void) => Promise<string>

// 每个请求自己构造真实依赖：env 必须延迟到调用时读（main.ts 的 dotenv.config() 在模块体之后）
function realRunner(goal: string, onStep: (step: AgentStep) => void): Promise<string> {
  return runAgentLoop(goal, { llm: createLlmClient(), tools: getTools(), onStep })
}

// 守卫由 main.ts 全局挂载，这个 router 自己不挂
export function createAgentRouter(runner?: AgentLoopRunner): Router {
  const router = Router()

  router.post('/chat', async (req, res) => {
    const message = (req.body as { message?: unknown } | undefined)?.message
    // 校验必须在写 SSE 头之前：一旦下发 text/event-stream 就没法再改状态码
    if (typeof message !== 'string' || message.trim() === '') {
      res.status(400).json({ error: 'message required' })
      return
    }

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders?.()

    const write = (step: AgentStep) => {
      res.write(`data: ${JSON.stringify(step)}\n\n`)
    }

    try {
      await (runner ?? realRunner)(message.trim(), write)
    } catch (error) {
      // runner 抛错也要收尾：写一帧失败答案再发 [DONE]，不让连接挂起
      write({
        kind: 'answer',
        text: `Agent 执行失败：${error instanceof Error ? error.message : String(error)}`,
      })
    } finally {
      res.write('data: [DONE]\n\n')
      res.end()
    }
  })

  return router
}

export const agentRouter: Router = createAgentRouter()
