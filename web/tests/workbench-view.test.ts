import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_VIEW, resolveView, viewHref } from '../src/views.ts'

// Step 30 批 1：视图路由纯函数契约（无 DOM）
test('1. 合法 hash 解析为对应视图 key', () => {
  assert.equal(resolveView('#/chat'), 'chat', `'#/chat' 应解析为 chat，实际：${resolveView('#/chat')}`)
  assert.equal(resolveView('#/flare'), 'flare', `'#/flare' 应解析为 flare，实际：${resolveView('#/flare')}`)
  assert.equal(
    resolveView('#/beacons'),
    'beacons',
    `'#/beacons' 应解析为 beacons，实际：${resolveView('#/beacons')}`
  )
  assert.equal(resolveView('#/terms'), 'terms', `'#/terms' 应解析为 terms，实际：${resolveView('#/terms')}`)
  assert.equal(
    resolveView('#/beacons/'),
    'beacons',
    `'#/beacons/' 末尾斜杠也应解析为 beacons，实际：${resolveView('#/beacons/')}`
  )
})

test('2. 空串 / 未知 / 旧锚点一律回退默认视图，viewHref 生成标准 href', () => {
  assert.equal(resolveView(''), 'chat', `空串应回退 chat，实际：${resolveView('')}`)
  assert.equal(resolveView('#/'), 'chat', `'#/' 应回退 chat，实际：${resolveView('#/')}`)
  assert.equal(resolveView('#/nope'), 'chat', `未知路由应回退 chat，实际：${resolveView('#/nope')}`)
  assert.equal(
    resolveView('#section-flare'),
    'chat',
    `旧锚点 '#section-flare' 应回退 chat，实际：${resolveView('#section-flare')}`
  )
  assert.equal(DEFAULT_VIEW, 'chat', `默认视图应为 chat，实际：${DEFAULT_VIEW}`)
  assert.equal(viewHref('beacons'), '#/beacons', `viewHref('beacons') 应为 '#/beacons'，实际：${viewHref('beacons')}`)
})
