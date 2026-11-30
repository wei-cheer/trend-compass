import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { watchTermRouter } from '../src/modules/watchterm/router.js'
import { createWatchTermStore, setWatchTermStore } from '../src/modules/watchterm/store.js'
import type { WatchTerm } from '../src/modules/watchterm/types.js'

// 注入临时 store + 随机端口，全程离线
async function startApp(t: TestContext): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-alias-contract-'))
  setWatchTermStore(createWatchTermStore(join(dir, 'watch-terms.json')))

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)

  const server = app.listen(0)
  t.after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => server.once('listening', resolve))

  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

function postTerm(base: string, body: unknown) {
  return fetch(`${base}/api/watch-terms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('POST 带 aliases：201 且 GET 能读到，别名已归一化', async (t) => {
  const base = await startApp(t)

  const created = await postTerm(base, {
    text: '率土之滨',
    category: 'official',
    aliases: [' 时代版 ', '', '青春版'],
  })
  assert.equal(created.status, 201, `带合法 aliases 期望 201，实际 ${created.status}`)

  const { term } = (await created.json()) as { term?: WatchTerm }
  assert.deepEqual(
    term?.aliases,
    ['时代版', '青春版'],
    `响应 term.aliases 应 trim 并过滤空串，实际 ${JSON.stringify(term?.aliases)}`
  )

  const list = await fetch(`${base}/api/watch-terms`)
  assert.equal(list.status, 200, `GET 期望 200，实际 ${list.status}`)
  const body = (await list.json()) as { terms?: WatchTerm[] }
  assert.equal(body.terms?.length, 1, `GET 应返回 1 条，实际 ${body.terms?.length}`)
  assert.deepEqual(
    body.terms?.[0].aliases,
    ['时代版', '青春版'],
    `GET 返回的 aliases 应与写入一致，实际 ${JSON.stringify(body.terms?.[0].aliases)}`
  )
})

test('POST 不传 aliases：201 且 aliases 为空数组', async (t) => {
  const base = await startApp(t)

  const created = await postTerm(base, { text: '率土之滨', category: 'official' })
  assert.equal(created.status, 201, `不传 aliases 期望 201，实际 ${created.status}`)

  const { term } = (await created.json()) as { term?: WatchTerm }
  assert.deepEqual(
    term?.aliases,
    [],
    `不传 aliases 应返回空数组，实际 ${JSON.stringify(term?.aliases)}`
  )
})

test('非法 aliases 400；重复词仍 409', async (t) => {
  const base = await startApp(t)

  const notArray = await postTerm(base, { text: '率土之滨', category: 'official', aliases: '时代版' })
  assert.equal(notArray.status, 400, `aliases 是字符串期望 400，实际 ${notArray.status}`)

  const badItem = await postTerm(base, {
    text: '率土之滨',
    category: 'official',
    aliases: ['时代版', 123],
  })
  assert.equal(badItem.status, 400, `aliases 含非字符串期望 400，实际 ${badItem.status}`)

  const ok = await postTerm(base, { text: '率土之滨', category: 'official', aliases: ['时代版'] })
  assert.equal(ok.status, 201, `合法提交期望 201，实际 ${ok.status}`)

  const duplicate = await postTerm(base, {
    text: ' 率土之滨 ',
    category: 'official',
    aliases: ['青春版'],
  })
  assert.equal(duplicate.status, 409, `重复词期望 409，实际 ${duplicate.status}`)
})
