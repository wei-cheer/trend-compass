import test from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { watchTermRouter } from '../src/modules/watchterm/router.js'
import { createWatchTermStore, setWatchTermStore } from '../src/modules/watchterm/store.js'

test('PATCH /api/watch-terms/:id：正常路径 200 + term 返回', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-contract-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  const created = store.add('率土之滨', 'official', ['STZB'])
  setWatchTermStore(store)

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/watch-terms/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliases: [' 网易率土 ', '率土新赛季', ''] }),
  })

  assert.equal(res.status, 200, `期望 200，实际 ${res.status}`)
  const body = (await res.json()) as { term: { aliases: string[]; id: string; text: string } }
  assert.deepEqual(body.term.aliases, ['网易率土', '率土新赛季'], '归一化生效')
  assert.equal(body.term.id, created.id)
  assert.equal(body.term.text, '率土之滨')
})

test('PATCH /api/watch-terms/:id：aliases 缺失 → 400（不是清空）', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-contract-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  const created = store.add('X', 'official', ['A'])
  setWatchTermStore(store)

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/watch-terms/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}), // aliases 缺失
  })

  assert.equal(res.status, 400, `aliases 缺失应 400，实际 ${res.status}`)
  const body = (await res.json()) as { error: string }
  assert.match(body.error, /aliases/)

  // 文件里 aliases 应仍为 ['A']（没被清空）
  const after = store.list().find((t) => t.id === created.id)!
  assert.deepEqual(after.aliases, ['A'], '失败时 aliases 不应被清空')
})

test('PATCH /api/watch-terms/:id：aliases 不是 string[] → 400', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-contract-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  const created = store.add('X', 'official', [])
  setWatchTermStore(store)

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))

  const { port } = server.address() as AddressInfo
  const r1 = await fetch(`http://127.0.0.1:${port}/api/watch-terms/${created.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliases: 'not-array' }),
  })
  assert.equal(r1.status, 400, 'aliases 是字符串应 400')

  const r2 = await fetch(`http://127.0.0.1:${port}/api/watch-terms/${created.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliases: [1, 2, 3] }),
  })
  assert.equal(r2.status, 400, 'aliases 元素不是 string 应 400')
})

test('PATCH /api/watch-terms/:id：id 不存在 → 404', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-contract-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  store.add('exists', 'official', [])
  setWatchTermStore(store)

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))

  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api/watch-terms/does-not-exist`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliases: ['X'] }),
  })

  assert.equal(res.status, 404)
  const body = (await res.json()) as { error: string }
  assert.match(body.error, /不存在/)
})

test('PATCH /api/watch-terms/:id：归一化生效 + 持久化', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-contract-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  const created = store.add('X', 'official', ['旧'])
  setWatchTermStore(store)

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))

  const { port } = server.address() as AddressInfo
  await fetch(`http://127.0.0.1:${port}/api/watch-terms/${created.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliases: [' 新1 ', '', '新2'] }),
  })

  // 同 store 实例直接查
  const after = store.list().find((t) => t.id === created.id)!
  assert.deepEqual(after.aliases, ['新1', '新2'], '持久化后归一化正确')
})

test('PATCH /api/watch-terms/:id：其它字段（id/text/category/isActive/createdAt）不动', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-contract-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  const created = store.add('测试', 'official', ['原'])
  setWatchTermStore(store)

  const app = express()
  app.use(express.json())
  app.use('/api/watch-terms', watchTermRouter)
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))

  const { port } = server.address() as AddressInfo
  await fetch(`http://127.0.0.1:${port}/api/watch-terms/${created.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliases: ['新'] }),
  })

  const after = store.list().find((t) => t.id === created.id)!
  assert.equal(after.id, created.id)
  assert.equal(after.text, created.text)
  assert.equal(after.category, created.category)
  assert.equal(after.isActive, created.isActive)
  assert.equal(after.createdAt, created.createdAt)
})
