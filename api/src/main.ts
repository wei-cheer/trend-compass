import express from 'express'
import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import probeRouter from './modules/probe/router.js'
import { beaconRouter } from './modules/beacon/router.js'
import { sourceRouter } from './modules/beacon/source-router.js'
import { watchTermRouter } from './modules/watchterm/router.js'
import { beaconMatchRouter } from './modules/beaconmatch/router.js'
import { beaconAuditRouter } from './modules/beaconaudit/router.js'
import { keyExpandRouter } from './modules/keyexpand/router.js'
import { sweepRouter } from './modules/sweep/router.js'
import { flareRouter } from './modules/flare/router.js'
import { agentRouter } from './modules/agent/router.js'
import { activeFlareHub, setFlareHub } from './modules/flare/store.js'
import { createFlareHub } from './modules/flare/hub.js'
import { createSweepRunner, resolveSweepIntervalMs, startSweepScheduler } from './modules/sweep/runner.js'
import { resolveMinRelevance } from './modules/sweep/relevance.js'
import {
  activeFileStore,
  activeMemoryStore,
  getSweepMode,
  setSweepRunner,
} from './modules/sweep/store.js'
import { collectBeacons, buildRuntimeSources } from './modules/beacon/registry.js'
import { matchBeacons } from './modules/beaconmatch/matcher.js'
import { activeStore } from './modules/watchterm/store.js'
import { activeAuditClient } from './modules/beaconaudit/store.js'
import { resolveAuditModel } from './modules/beaconaudit/prompt.js'
import { isFresh as isFreshPure, resolveFreshWindowMs } from './modules/freshness/is-fresh.js'
import { shouldServeSpa } from './modules/static/serve.js'
import { createTokenGuard } from './modules/auth/token-guard.js'

dotenv.config()

const app = express()
const port = process.env.PORT || 3001
// 开发时 src/ 与构建后 dist/ 都向上两级即可到项目根的 web/dist
const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url))

// 放行前端 dev server；零依赖手写，未引入 cors 包
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5173')
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.status(204).end()
    return
  }
  next()
})

app.use(express.json())
app.use(createTokenGuard(process.env.ADMIN_TOKEN))

app.use('/api/probe', probeRouter)
app.use('/api/beacons', beaconRouter)
app.use('/api/sources', sourceRouter)
app.use('/api/watch-terms', watchTermRouter)
app.use('/api/beacon-match', beaconMatchRouter)
app.use('/api/beacon-audit', beaconAuditRouter)
app.use('/api/key-expand', keyExpandRouter)
app.use('/api/sweep', sweepRouter)
app.use('/api/flare', flareRouter)
app.use('/api/agent', agentRouter)

// 同源静态托管：API 路由之后，先发静态文件，再 SPA 兜底
app.use(express.static(WEB_DIST))
app.use((req, res, next) => {
  if (!shouldServeSpa(req.method, req.path)) return next()
  res.sendFile(path.join(WEB_DIST, 'index.html'))
})

// 直接运行（tsx watch 等）时才监听 + 启动巡检；被测试 import 时不占端口、不联网
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.ADMIN_TOKEN) {
    console.warn('[warn] ADMIN_TOKEN is not set: write endpoints are OPEN')
  }

  setFlareHub(createFlareHub())

  const sweepRunner = createSweepRunner({
    collectBeacons: async () => collectBeacons(await buildRuntimeSources()),
    matchBeacons,
    audit: (title, terms, model) => activeAuditClient.audit(title, terms, model),
    listTerms: () => activeStore.list(),
    resolveModel: (requested) => resolveAuditModel(requested, process.env.AI_MODEL),
    getMode: getSweepMode,
    memoryStore: activeMemoryStore,
    fileStore: activeFileStore,
    onSnapshot: (snapshot) => activeFlareHub.publish(snapshot),
    isFresh: (publishedAt) =>
      isFreshPure(publishedAt, Date.now(), resolveFreshWindowMs(process.env.SWEEP_FRESH_DAYS)),
    minRelevance: resolveMinRelevance(process.env.SWEEP_MIN_RELEVANCE),
  })
  setSweepRunner(sweepRunner)

  app.listen(port, () => {
    console.log(`trend-compass api listening on ${port}`)
  })

  // 启动即跑一次（不 await，失败不阻塞启动）
  void sweepRunner.run()
  startSweepScheduler({ run: (model) => sweepRunner.run(model), intervalMs: resolveSweepIntervalMs() })
}

export default app
