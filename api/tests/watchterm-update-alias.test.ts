import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWatchTermStore } from '../src/modules/watchterm/store.js'
import type { WatchTerm } from '../src/modules/watchterm/types.js'

function freshStore(t: { after?: () => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-'))
  const store = createWatchTermStore(join(dir, 'watch-terms.json'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return store
}

test('updateAliases：成功更新 aliases，其它字段原样保留', (t) => {
  const store = freshStore(t)
  const created = store.add('率土之滨', 'official', ['STZB'])

  const updated = store.updateAliases(created.id, [' 网易率土 ', '率土新赛季', ''])

  assert.ok(updated !== null, '应返回更新后的对象')
  assert.notEqual(updated, created, '应返回新对象，不是原对象引用')
  // aliases 归一化
  assert.deepEqual(updated!.aliases, ['网易率土', '率土新赛季'])
  // 其它字段一个都不许动
  assert.equal(updated!.id, created.id)
  assert.equal(updated!.text, '率土之滨')
  assert.equal(updated!.category, 'official')
  assert.equal(updated!.isActive, true)
  assert.equal(updated!.createdAt, created.createdAt)
})

test('updateAliases：不 mutate 原对象（原对象 aliases 应保持 ["STZB"]）', (t) => {
  const store = freshStore(t)
  const created = store.add('测试', 'official', ['STZB'])
  const originalAliases = [...created.aliases]

  store.updateAliases(created.id, ['A', 'B'])

  assert.deepEqual(created.aliases, originalAliases, '原对象 aliases 不得被修改')
})

test('updateAliases：传 [] 是合法清空，不是"没给参数"', (t) => {
  const store = freshStore(t)
  const created = store.add('测试', 'official', ['STZB', '网易率土'])

  const updated = store.updateAliases(created.id, [])

  assert.ok(updated !== null)
  assert.deepEqual(updated!.aliases, [], '传 [] 应清空别名')
})

test('updateAliases：找不到 id → 返回 null，文件没动', (t) => {
  const store = freshStore(t)
  store.add('A', 'official', [])
  // 记下当前 terms
  const before: WatchTerm[] = JSON.parse(JSON.stringify(store.list()))

  const result = store.updateAliases('does-not-exist', ['X'])

  assert.equal(result, null, '找不到应返回 null')
  const after = store.list()
  assert.deepEqual(after.map((t) => ({ id: t.id, aliases: t.aliases })), before.map((t) => ({ id: t.id, aliases: t.aliases })),
    '找不到时文件不应被修改')
})

test('updateAliases：归一化规则与 add() 完全一致 — map(trim).filter(Boolean)', (t) => {
  const store = freshStore(t)
  const created = store.add('X', 'official', [])

  const updated = store.updateAliases(created.id, ['  带空格  ', '', '   ', '有效'])

  assert.ok(updated !== null)
  assert.deepEqual(updated!.aliases, ['带空格', '有效'], 'trim + filter(Boolean) 与 add() 同规则')
})

test('updateAliases：持久化 — 更新后新 store 读到同样的 aliases', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-update-alias-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const filePath = join(dir, 'watch-terms.json')

  const storeA = createWatchTermStore(filePath)
  const created = storeA.add('持久化测试', 'official', ['旧'])
  storeA.updateAliases(created.id, ['新1', '新2'])

  // 新开一个 store 实例从同文件读
  const storeB = createWatchTermStore(filePath)
  const loaded = storeB.list().find((t) => t.id === created.id)

  assert.ok(loaded, '应能读到这条')
  assert.deepEqual(loaded!.aliases, ['新1', '新2'], '持久化后 aliases 正确')
})

test('updateAliases：只改 aliases，不影响其它关键词的 aliases', (t) => {
  const store = freshStore(t)
  const a = store.add('词A', 'official', ['A1'])
  const b = store.add('词B', 'official', ['B1'])

  store.updateAliases(a.id, ['A2'])

  const bAfter = store.list().find((t) => t.id === b.id)!
  assert.deepEqual(bAfter.aliases, ['B1'], '只改 a，b 不应被碰')
})
