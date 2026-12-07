import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeVariants } from '../src/key-expand.js'

test('mergeVariants：variants 非空 + existing 空 → 直接拼 variants', () => {
  const r = mergeVariants('', ['率土', 'STZB', '网易率土'])
  assert.equal(r, '率土，STZB，网易率土', '应用中文逗号拼接')
})

test('mergeVariants：variants 非空 + existing 已有内容 → 追加去重', () => {
  const r = mergeVariants('STZB，率土之滨', ['率土', 'STZB', '网易率土'])
  // existing: ['STZB', '率土之滨']；variants: ['率土', 'STZB', '网易率土']
  // 'STZB' 大小写不敏感重复 → 丢；'率土' 大小写不敏感重复吗？'率土之滨'.toLowerCase() !== '率土'.toLowerCase() → 不重复，保留
  // 结果：STZB，率土之滨，率土，网易率土
  assert.equal(r, 'STZB，率土之滨，率土，网易率土')
})

test('mergeVariants：variants 为空 → 原样返回 existing（不清空用户内容）', () => {
  assert.equal(mergeVariants('STZB，网易率土', []), 'STZB，网易率土', 'variants 空时原样返回')
  assert.equal(mergeVariants('', []), '', '两者都空也应正常返回空串')
})

test('mergeVariants：variants 与 existing 大小写不敏感去重', () => {
  const r = mergeVariants('STZB', ['stzb', 'Stzb', '网易率土'])
  // 'stzb' 与 'STZB' 大小写不敏感重复 → 丢；'Stzb' 也重复 → 丢
  assert.equal(r, 'STZB，网易率土')
})

test('mergeVariants：双逗号 / 英文逗号都能分割 existing', () => {
  const r = mergeVariants('率土，STZB, 网易率土', ['率土手游'])
  assert.equal(r, '率土，STZB，网易率土，率土手游')
})

test('mergeVariants：variants 中 trim 后为空的丢弃', () => {
  const r = mergeVariants('A', ['  ', 'B', '', 'C'])
  assert.equal(r, 'A，B，C')
})
