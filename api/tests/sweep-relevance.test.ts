import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_MIN_RELEVANCE, resolveMinRelevance, shouldKeepMatch } from '../src/modules/sweep/relevance.js'

// 常量守卫
test('DEFAULT_MIN_RELEVANCE 常量应为 50', () => {
  assert.equal(DEFAULT_MIN_RELEVANCE, 50)
})

// resolveMinRelevance —— 6 条
test('resolveMinRelevance: undefined → 默认 50', () => {
  assert.equal(resolveMinRelevance(undefined), 50, 'undefined 应回落默认 50')
})

test("resolveMinRelevance: '30' → 30", () => {
  assert.equal(resolveMinRelevance('30'), 30)
})

test("resolveMinRelevance: '0' → 0（关闭过滤）", () => {
  assert.equal(resolveMinRelevance('0'), 0)
})

test("resolveMinRelevance: 'abc'（非数字）→ 默认 50", () => {
  assert.equal(resolveMinRelevance('abc'), 50)
})

test("resolveMinRelevance: '-1'（越界 <0）→ 默认 50", () => {
  assert.equal(resolveMinRelevance('-1'), 50)
})

test("resolveMinRelevance: '50.5'（非整数）→ 默认 50", () => {
  assert.equal(resolveMinRelevance('50.5'), 50)
})

// shouldKeepMatch —— 6 条
test('shouldKeepMatch: audit undefined → 保留（未审过的一律放行）', () => {
  assert.equal(shouldKeepMatch(undefined, 50), true)
})

test('shouldKeepMatch: audit.relevance undefined（degraded 或缺字段）→ 保留', () => {
  const audit = { beaconId: 'b1', isReal: true, reason: 'x', degraded: true }
  assert.equal(shouldKeepMatch(audit, 50), true)
})

test('shouldKeepMatch: relevance=49 < min=50 → 剔除', () => {
  const audit = { beaconId: 'b1', isReal: true, reason: 'x', degraded: false, relevance: 49 }
  assert.equal(shouldKeepMatch(audit, 50), false)
})

test('shouldKeepMatch: relevance=50 ≥ min=50（含等于）→ 保留', () => {
  const audit = { beaconId: 'b1', isReal: true, reason: 'x', degraded: false, relevance: 50 }
  assert.equal(shouldKeepMatch(audit, 50), true)
})

test('shouldKeepMatch: relevance=51 > min=50 → 保留', () => {
  const audit = { beaconId: 'b1', isReal: true, reason: 'x', degraded: false, relevance: 51 }
  assert.equal(shouldKeepMatch(audit, 50), true)
})

test('shouldKeepMatch: degraded + 无 relevance → 保留（模型抽风不能清空）', () => {
  const audit = { beaconId: 'b1', isReal: false, reason: 'AI 挂了', degraded: true }
  assert.equal(shouldKeepMatch(audit, 50), true)
})
