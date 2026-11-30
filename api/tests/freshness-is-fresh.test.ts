import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_FRESH_DAYS,
  isFresh,
  resolveFreshWindowMs,
} from '../src/modules/freshness/is-fresh.js'

const DAY_MS = 86_400_000
const NOW = Date.parse('2026-11-30T00:00:00.000Z')
const WINDOW_7D = 7 * DAY_MS

function daysAgo(days: number): string {
  return new Date(NOW - days * DAY_MS).toISOString()
}

test('isFresh：7 天内放行、超期拦截，边界正好 7 天算新鲜', () => {
  assert.equal(isFresh(daysAgo(1), NOW, WINDOW_7D), true, '1 天前应送审')
  assert.equal(isFresh(daysAgo(6.9), NOW, WINDOW_7D), true, '6.9 天前应送审')
  assert.equal(isFresh(daysAgo(7), NOW, WINDOW_7D), true, '正好 7 天算新鲜（只有超过阈值才算过期）')
  assert.equal(
    isFresh(new Date(NOW - WINDOW_7D - 1).toISOString(), NOW, WINDOW_7D),
    false,
    '超过阈值 1ms 即过期'
  )
  assert.equal(isFresh(daysAgo(30), NOW, WINDOW_7D), false, '30 天前应被过滤')
  assert.equal(isFresh(daysAgo(7.01), NOW, WINDOW_7D), false, '7.01 天前应被过滤')
})

test('isFresh：无效日期 / 未来时间保守放行，但不影响正常过期判定', () => {
  assert.equal(isFresh('not-a-date', NOW, WINDOW_7D), true, '解析不出日期时应保守放行')
  assert.equal(isFresh('', NOW, WINDOW_7D), true, '空字符串应保守放行')
  assert.equal(isFresh(daysAgo(-1), NOW, WINDOW_7D), true, '未来时间（负 age）应放行')
  assert.equal(isFresh(daysAgo(90), NOW, WINDOW_7D), false, '无效日期放行不能把过期项也放过')
})

test('resolveFreshWindowMs：默认 7 天、可配天数（含小数）、非法回退默认', () => {
  const defaultMs = DEFAULT_FRESH_DAYS * DAY_MS

  assert.equal(resolveFreshWindowMs(undefined), defaultMs, '不传应回退 7 天')
  assert.equal(resolveFreshWindowMs(''), defaultMs, '空串应回退 7 天')
  assert.equal(resolveFreshWindowMs('abc'), defaultMs, '非数字应回退 7 天')
  assert.equal(resolveFreshWindowMs('-1'), defaultMs, '负数应回退 7 天')
  assert.equal(resolveFreshWindowMs('0'), defaultMs, '0 应回退 7 天')

  assert.equal(resolveFreshWindowMs('3'), 3 * DAY_MS, '配 3 天应得 3×24h')
  assert.equal(resolveFreshWindowMs('0.5'), 12 * 60 * 60 * 1000, '允许小数天（0.5 = 12h）')
})
