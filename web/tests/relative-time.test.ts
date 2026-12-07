import test from 'node:test'
import assert from 'node:assert/strict'
import { relativeTime, formatAbsolute } from '../src/relative-time.js'

// 固定 nowMs：2026-12-07 12:00:00Z
const NOW = Date.parse('2026-12-07T12:00:00.000Z')

function minutesAgo(n: number, nowMs = NOW): string {
  return new Date(nowMs - n * 60_000).toISOString()
}
function hoursAgo(n: number, nowMs = NOW): string {
  return new Date(nowMs - n * 3_600_000).toISOString()
}
function daysAgo(n: number, nowMs = NOW): string {
  return new Date(nowMs - n * 86_400_000).toISOString()
}
function monthsAgo(n: number, nowMs = NOW): string {
  return new Date(nowMs - n * 30 * 86_400_000).toISOString()
}

// ---------- 秒级 ----------
test('relativeTime：30 秒前 / 59 秒前 → 刚刚；60 秒前 → 1 分钟前', () => {
  assert.equal(relativeTime(minutesAgo(0.5), NOW), '刚刚')
  assert.equal(relativeTime(minutesAgo(59 / 60), NOW), '刚刚')
  assert.equal(relativeTime(minutesAgo(1), NOW), '1 分钟前')
})

// ---------- 分钟级 ----------
test('relativeTime：1 分钟前 / 59 分钟前 → 各自分钟数', () => {
  assert.equal(relativeTime(minutesAgo(1), NOW), '1 分钟前')
  assert.equal(relativeTime(minutesAgo(59), NOW), '59 分钟前')
})

// ---------- 小时级 ----------
test('relativeTime：60 分钟前 → 1 小时前；23 小时前 → 23 小时前', () => {
  assert.equal(relativeTime(hoursAgo(1), NOW), '1 小时前')
  assert.equal(relativeTime(hoursAgo(23), NOW), '23 小时前')
})

// ---------- 天级 ----------
test('relativeTime：25 小时前 → 1 天前；3 天前 → 3 天前；27 天前 → 27 天前', () => {
  assert.equal(relativeTime(hoursAgo(25), NOW), '1 天前')
  assert.equal(relativeTime(daysAgo(3), NOW), '3 天前')
  assert.equal(relativeTime(daysAgo(27), NOW), '27 天前')
})

// ---------- 月级 ----------
test('relativeTime：45 天前 → 1 个月前（> 30 天阈值）', () => {
  assert.equal(relativeTime(daysAgo(45), NOW), '1 个月前')
})

// ---------- 边界跨档 ----------
test('relativeTime：跨档边界严格（59 分钟 / 60 分钟 / 23.999h / 24h / 29d / 30d）', () => {
  assert.equal(relativeTime(minutesAgo(59), NOW), '59 分钟前')
  assert.equal(relativeTime(minutesAgo(60), NOW), '1 小时前')
  // 23.999 小时 ≈ 23 小时 59 分 31 秒
  assert.equal(relativeTime(hoursAgo(23.999), NOW), '23 小时前')
  assert.equal(relativeTime(hoursAgo(24), NOW), '1 天前')
  assert.equal(relativeTime(daysAgo(29.999), NOW), '29 天前')
  assert.equal(relativeTime(daysAgo(30), NOW), '1 个月前')
})

// ---------- 未来 ----------
test('relativeTime：未来 5 分钟（时钟偏差容忍）→ 刚刚', () => {
  const future = new Date(NOW + 5 * 60_000).toISOString()
  assert.equal(relativeTime(future, NOW), '刚刚')
})

// ---------- 非法日期 ----------
test("relativeTime：非法字符串（'not-a-date'）→ 时间未知", () => {
  assert.equal(relativeTime('not-a-date', NOW), '时间未知')
  assert.equal(relativeTime('', NOW), '时间未知')
})

// ---------- 严格不调 Date.now() ----------
test('relativeTime：nowMs 参数决定结果，内部绝不偷偷调 Date.now（通过传极端值验证）', () => {
  const iso = hoursAgo(1)
  const futureNow = NOW + 30 * 60_000 // nowMs 往后拨 30 分钟 → 那 1 小时前变成 1.5 小时前
  // nowMs 前移 30 分钟 → 1 小时前变成 30 分钟前
  const pastNow = NOW - 30 * 60_000

  const withFuture = relativeTime(iso, futureNow)
  const withPast = relativeTime(iso, pastNow)

  assert.notEqual(withFuture, withPast, '不同 nowMs 必须给出不同结果')
  assert.match(withFuture, /(小时|分钟)前/)
  assert.match(withPast, /(小时|分钟)前/)
})

// ---------- 不同 nowMs ----------
test('relativeTime：换不同 nowMs，同一 iso 给出不同结果（纯函数，无 Date.now）', () => {
  const iso = daysAgo(1)
  const soonNow = NOW + 30 * 60_000
  const farNow = NOW + 48 * 3_600_000
  const soon = relativeTime(iso, soonNow)
  const far = relativeTime(iso, farNow)
  assert.notEqual(soon, far, 'nowMs 差异足够大，结果应不同')
})

// ---------- formatAbsolute ----------
test('formatAbsolute("2026-12-07T04:00:00.000Z") 含 2026 且非空', () => {
  const s = formatAbsolute('2026-12-07T04:00:00.000Z')
  assert.ok(s.length > 0)
  assert.ok(s.includes('2026'), `应含 2026 年，实际 "${s}"`)
})

test('formatAbsolute("bad") → "-"', () => {
  assert.equal(formatAbsolute('bad'), '-')
  assert.equal(formatAbsolute(''), '-')
})

// ---------- 完整组合快照：同一 nowMs 下多 ISO 序列 ----------
test('relativeTime：同一 nowMs 下多 ISO 序列（秒/分/时/天/月/未来/非法）', () => {
  const got = [
    relativeTime(minutesAgo(0.5), NOW),
    relativeTime(minutesAgo(60), NOW),
    relativeTime(hoursAgo(23), NOW),
    relativeTime(daysAgo(27), NOW),
    relativeTime(daysAgo(45), NOW),
    relativeTime(new Date(NOW + 300_000).toISOString(), NOW),
    relativeTime('xxx', NOW),
  ]
  assert.deepEqual(got, [
    '刚刚',
    '1 小时前',
    '23 小时前',
    '27 天前',
    '1 个月前',
    '刚刚',
    '时间未知',
  ])
})
