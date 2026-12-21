import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { createTokenGuard } from '../src/modules/auth/token-guard.js'
import { createSourceRouter, type SourceRouterDeps } from '../src/modules/beacon/source-router.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'
import type { Beacon } from '../src/modules/beacon/types.js'

const TOKEN = 'test-token'

const BASE_CONFIGS: SourceConfig[] = [
  {
    id: 'alpha',
    name: '阿尔法源',
    kind: 'html-list',
    url: 'https://example.test/alpha.html',
    enabled: true,
    itemSelector: 'li.item',
    maxItems: 5,
  },
  {
    id: 'beta',
    name: '贝塔源',
    kind: 'html-list',
    url: 'https://example.test/beta.html',
    enabled: false,
    itemSelector: 'li.item',
    maxItems: 3,
  },
]

function makeBeacon(index: number): Beacon {
  return {
    id: `b-${index}`,
    title: `标题 ${index}`,
    url: `https://example.test/${index}.html`,
    source: 'alpha',
    score: 0,
    publishedAt: '2026-12-17T00:00:00.000Z',
  }
}

interface Harness {
  base: string
  saved: () => SourceConfig[][]
}

async function startApp(
  t: TestContext,
  options: { deps?: SourceRouterDeps; token?: string } = {}
): Promise<Harness> {
  let current: SourceConfig[] = structuredClone(BASE_CONFIGS)
  const saved: SourceConfig[][] = []

  const deps: SourceRouterDeps = {
    loadConfigs: async () => structuredClone(current),
    saveConfigs: async (next) => {
      saved.push(structuredClone(next))
      current = structuredClone(next)
    },
    collect: async () => [makeBeacon(1), makeBeacon(2), makeBeacon(3), makeBeacon(4)],
    ...options.deps,
  }

  const app = express()
  app.use(express.json())
  app.use(createTokenGuard(options.token))
  app.use('/api/sources', createSourceRouter(deps))

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address() as AddressInfo

  return { base: `http://127.0.0.1:${port}`, saved: () => saved }
}

const jsonHeaders = { 'Content-Type': 'application/json' }

test('1. GET /api/sources：返回 { sources }，顺序与字段原样，不需要口令', async (t) => {
  const { base } = await startApp(t, { token: TOKEN })

  const res = await fetch(`${base}/api/sources`)
  assert.equal(res.status, 200, `GET 期望 200，实际 ${res.status}`)

  const body = (await res.json()) as { sources?: SourceConfig[] }
  assert.ok(Array.isArray(body.sources), `sources 应为数组，实际：${JSON.stringify(body)}`)
  assert.deepEqual(
    body.sources?.map((source) => source.id),
    ['alpha', 'beta'],
    `应按文件顺序返回 [alpha, beta]，实际 ${JSON.stringify(body.sources?.map((source) => source.id))}`
  )
  assert.deepEqual(body.sources, BASE_CONFIGS, '返回的配置应与存储内容一致（字段不丢）')
})

test('2. PATCH /api/sources/:id：切换 enabled 并持久化；非法 body 400、未知 id 404', async (t) => {
  const { base, saved } = await startApp(t)

  const res = await fetch(`${base}/api/sources/alpha`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ enabled: false }),
  })
  assert.equal(res.status, 200, `PATCH 期望 200，实际 ${res.status}`)
  await res.text()

  const body = (await (
    await fetch(`${base}/api/sources`)
  ).json()) as { sources: SourceConfig[] }
  assert.equal(body.sources[0]?.enabled, false, '再次 GET 应看到已持久化的 enabled:false')
  assert.equal(body.sources[0]?.name, '阿尔法源', '其他字段应原样保留')
  assert.equal(body.sources[1]?.enabled, false, '另一条配置不应受影响')
  assert.equal(saved().length, 1, 'PATCH 应写回一次存储')

  for (const bad of [{}, { enabled: 'yes' }, { enabled: 1 }, { enabled: null }]) {
    const failed = await fetch(`${base}/api/sources/alpha`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify(bad),
    })
    assert.equal(failed.status, 400, `body=${JSON.stringify(bad)} 应返回 400，实际 ${failed.status}`)
    await failed.text()
  }

  const missing = await fetch(`${base}/api/sources/nope`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ enabled: true }),
  })
  assert.equal(missing.status, 404, `未知 id 应返回 404，实际 ${missing.status}`)
  await missing.text()
  assert.equal(saved().length, 1, '400 / 404 都不应写存储')
})

test('3. POST /api/sources/:id/test：通过返回 ok/count/sample(≤3)；空列表不通过；抛错仍 200；未知 id 404', async (t) => {
  const { base } = await startApp(t)

  const okRes = await fetch(`${base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(okRes.status, 200, `试抓期望 200，实际 ${okRes.status}`)
  const okBody = (await okRes.json()) as { ok: boolean; count: number; sample: Beacon[]; reasons: string[] }
  assert.equal(okBody.ok, true, '4 条（未超 maxItems 5）应判定通过')
  assert.equal(okBody.count, 4, `count 应为 4，实际 ${okBody.count}`)
  assert.equal(okBody.sample.length, 3, `sample 应截到 3 条，实际 ${okBody.sample.length}`)
  assert.deepEqual(okBody.reasons, [], '通过时 reasons 应为空数组')

  const emptyApp = await startApp(t, { deps: { collect: async () => [] } })
  const emptyRes = await fetch(`${emptyApp.base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(emptyRes.status, 200, `空结果也应 200，实际 ${emptyRes.status}`)
  const emptyBody = (await emptyRes.json()) as { ok: boolean; count: number; sample: Beacon[]; reasons: string[] }
  assert.equal(emptyBody.ok, false, '一条都没抓到应判定不通过')
  assert.equal(emptyBody.count, 0, '空结果 count 应为 0')
  assert.ok(
    emptyBody.reasons.includes('一条都没抓到：列表为空'),
    `原因应包含「一条都没抓到：列表为空」，实际 ${JSON.stringify(emptyBody.reasons)}`
  )

  const throwApp = await startApp(t, {
    deps: {
      collect: async () => {
        throw new Error('网络炸了')
      },
    },
  })
  const throwRes = await fetch(`${throwApp.base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(throwRes.status, 200, `collect 抛错不应 5xx，实际 ${throwRes.status}`)
  const throwBody = (await throwRes.json()) as { ok: boolean; reasons: string[] }
  assert.equal(throwBody.ok, false, '抛错时应判不通过')
  assert.ok(
    throwBody.reasons.some((reason) => reason.includes('网络炸了')),
    `原因应包含异常信息，实际 ${JSON.stringify(throwBody.reasons)}`
  )

  const missing = await fetch(`${base}/api/sources/nope/test`, { method: 'POST' })
  assert.equal(missing.status, 404, `未知 id 应 404，实际 ${missing.status}`)
  await missing.text()
})

test('4. DELETE /api/sources/:id：删除写回并返回 204 空体；未知 id 404', async (t) => {
  const { base, saved } = await startApp(t)

  const res = await fetch(`${base}/api/sources/beta`, { method: 'DELETE' })
  assert.equal(res.status, 204, `DELETE 期望 204，实际 ${res.status}`)
  assert.equal(await res.text(), '', '204 不应有响应体')

  const after = (await (await fetch(`${base}/api/sources`)).json()) as { sources: SourceConfig[] }
  assert.deepEqual(
    after.sources.map((source) => source.id),
    ['alpha'],
    `删除后应只剩 alpha，实际 ${JSON.stringify(after.sources.map((source) => source.id))}`
  )
  assert.equal(saved().length, 1, 'DELETE 应写回一次存储')

  const again = await fetch(`${base}/api/sources/beta`, { method: 'DELETE' })
  assert.equal(again.status, 404, `重复 DELETE 应 404，实际 ${again.status}`)
  await again.text()
  assert.equal(saved().length, 1, '404 不应写存储')
})

test('5. 口令守卫：GET 免口令；PATCH/POST test/DELETE 无 x-admin-token 401、带口令放行', async (t) => {
  const { base } = await startApp(t, { token: TOKEN })

  const read = await fetch(`${base}/api/sources`)
  assert.equal(read.status, 200, `GET 应免口令返回 200，实际 ${read.status}`)
  await read.text()

  const noTokenPatch = await fetch(`${base}/api/sources/alpha`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ enabled: false }),
  })
  assert.equal(noTokenPatch.status, 401, `无口令 PATCH 应 401，实际 ${noTokenPatch.status}`)
  await noTokenPatch.text()

  const noTokenTest = await fetch(`${base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(noTokenTest.status, 401, `无口令试抓应 401，实际 ${noTokenTest.status}`)
  await noTokenTest.text()

  const noTokenDelete = await fetch(`${base}/api/sources/beta`, { method: 'DELETE' })
  assert.equal(noTokenDelete.status, 401, `无口令 DELETE 应 401，实际 ${noTokenDelete.status}`)
  await noTokenDelete.text()

  const withToken = await fetch(`${base}/api/sources/alpha`, {
    method: 'PATCH',
    headers: { ...jsonHeaders, 'x-admin-token': TOKEN },
    body: JSON.stringify({ enabled: false }),
  })
  assert.equal(withToken.status, 200, `带口令 PATCH 应放行，实际 ${withToken.status}`)
  await withToken.text()
})
