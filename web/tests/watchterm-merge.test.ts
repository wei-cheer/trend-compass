import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeAliases } from '../src/watchterm-save.js'

test('mergeAliases：空 existing + "A，B"（全角逗号）→ ["A","B"]', () => {
  assert.deepEqual(mergeAliases([], 'A，B'), ['A', 'B'])
})

test('mergeAliases：existing ["X"] + "Y,Z"（半角逗号）→ ["X","Y","Z"]', () => {
  assert.deepEqual(mergeAliases(['X'], 'Y,Z'), ['X', 'Y', 'Z'])
})

test('mergeAliases：重复去重 — existing ["X"] + "x,Y" → ["X","Y"]（大小写不敏感，保留首次写法）', () => {
  assert.deepEqual(mergeAliases(['X'], 'x,Y'), ['X', 'Y'])
  // 多重叠
  assert.deepEqual(mergeAliases(['Apple'], 'apple,APPLE,banana'), ['Apple', 'banana'])
})

test('mergeAliases：existing 自身有重复 + input 去重 — seen 自然覆盖', () => {
  // seen 循环自然对 existing 也去重（大小写不敏感）
  assert.deepEqual(mergeAliases(['A', 'A'], 'A,B'), ['A', 'B'])
  assert.deepEqual(mergeAliases(['Apple', 'apple'], 'APPLE,banana'), ['Apple', 'banana'])
})

test('mergeAliases：空串 / 空格 / 纯逗号 → 返回 existing 的副本（新数组）', () => {
  const base = ['X', 'Y']
  const r1 = mergeAliases(base, '')
  const r2 = mergeAliases(base, '   ')
  const r3 = mergeAliases(base, ',')
  const r4 = mergeAliases(base, '，')

  assert.deepEqual(r1, base)
  assert.deepEqual(r2, base)
  assert.deepEqual(r3, base)
  assert.deepEqual(r4, base)
  // 必须是新数组（副本），不能是原引用
  assert.notStrictEqual(r1, base, '空串输入应返回数组副本，不许返回原引用')
  assert.notStrictEqual(r3, base, '纯逗号输入应返回数组副本')
})

test('mergeAliases：不改入参 — 调用后 existing 原数组长度不变', () => {
  const existing = ['A', 'B']
  const existingLenBefore = existing.length
  const result = mergeAliases(existing, 'C,D,E')

  assert.equal(existing.length, existingLenBefore, 'existing 长度不应变化')
  assert.deepEqual(existing, ['A', 'B'], 'existing 元素不应变化')
  assert.deepEqual(result, ['A', 'B', 'C', 'D', 'E'])

  // 反写也不能改 — 把 input 里的重复项加进去，existing 仍原样
  const dupExisting = ['keep', 'keep']
  mergeAliases(dupExisting, 'keep,new')
  assert.deepEqual(dupExisting, ['keep', 'keep'], 'existing 有重复的项应原样保留')
})

test('mergeAliases：带空格输入会自动 trim', () => {
  assert.deepEqual(mergeAliases([], '  A  ,  B，C  '), ['A', 'B', 'C'])
})
