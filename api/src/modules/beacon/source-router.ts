import { Router } from 'express'
import { createGenericSource } from './generic-source.js'
import { loadSourceConfigs, saveSourceConfigs } from './source-store.js'
import { judgeProbeResult } from './validation.js'
import type { SourceConfig } from './source-config.js'
import type { Beacon } from './types.js'

export interface SourceRouterDeps {
  loadConfigs?: () => Promise<SourceConfig[]>
  saveConfigs?: (configs: SourceConfig[]) => Promise<void>
  collect?: (config: SourceConfig) => Promise<Beacon[]>
}

// 试抓只回前 3 条样例，避免前端一次渲染整列表
const SAMPLE_SIZE = 3

export function createSourceRouter(deps: SourceRouterDeps = {}): Router {
  const loadConfigs = deps.loadConfigs ?? (() => loadSourceConfigs())
  const saveConfigs = deps.saveConfigs ?? ((configs: SourceConfig[]) => saveSourceConfigs(configs))
  const collect = deps.collect ?? ((config: SourceConfig) => createGenericSource(config).collect())

  const router = Router()

  router.get('/', async (_req, res) => {
    res.json({ sources: await loadConfigs() })
  })

  // 先校验 body（400）再查 id（404）：坏 body 不该因 id 未知而变成 404
  router.patch('/:id', async (req, res) => {
    const body = req.body as { enabled?: unknown } | undefined
    if (typeof body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'enabled must be boolean' })
      return
    }

    const configs = await loadConfigs()
    const current = configs.find((config) => config.id === req.params.id)
    if (!current) {
      res.status(404).json({ error: 'source not found' })
      return
    }

    // 不改原对象：map 产出新数组再写回
    const updated: SourceConfig = { ...current, enabled: body.enabled }
    const next = configs.map((config) => (config.id === req.params.id ? updated : config))
    await saveConfigs(next)
    res.json({ source: updated })
  })

  // 试抓失败（网络炸了等）仍 200：这是「连线诊断」，不是服务端错误
  router.post('/:id/test', async (req, res) => {
    const configs = await loadConfigs()
    const config = configs.find((item) => item.id === req.params.id)
    if (!config) {
      res.status(404).json({ error: 'source not found' })
      return
    }

    let beacons: Beacon[]
    try {
      beacons = await collect(config)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      res.json({ ok: false, count: 0, sample: [], reasons: [`试抓失败：${message}`] })
      return
    }

    const verdict = judgeProbeResult(config, beacons)
    res.json({
      ok: verdict.ok,
      count: beacons.length,
      sample: beacons.slice(0, SAMPLE_SIZE),
      reasons: verdict.reasons,
    })
  })

  router.delete('/:id', async (req, res) => {
    const configs = await loadConfigs()
    if (!configs.some((config) => config.id === req.params.id)) {
      res.status(404).json({ error: 'source not found' })
      return
    }

    await saveConfigs(configs.filter((config) => config.id !== req.params.id))
    res.status(204).end()
  })

  return router
}

export const sourceRouter = createSourceRouter()
