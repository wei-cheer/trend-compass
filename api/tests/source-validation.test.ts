import test from 'node:test'
import assert from 'node:assert/strict'
import { judgeProbeResult } from '../src/modules/beacon/validation.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'
import type { Beacon } from '../src/modules/beacon/types.js'

// 纯函数：不 fetch、不读文件
const CONFIG: SourceConfig = {
  id: 'stzb-notice',
  name: '率土公告',
  kind: 'html-list',
  url: 'https://stzb.163.com/notice/index.html',
  enabled: true,
  itemSelector: 'li.item',
  maxItems: 3,
}

function beacon(overrides: Partial<Beacon> = {}): Beacon {
  return {
    id: 'stzb-1',
    title: '例行更新预告',
    url: 'https://stzb.163.com/notice/2026/12/09/1.html',
    source: 'stzb',
    score: 0,
    publishedAt: '2026-12-09T00:00:00.000Z',
    ...overrides,
  }
}

test('judgeProbeResult：空数组 → ok:false 并给出原因', () => {
  const verdict = judgeProbeResult(CONFIG, [])

  assert.equal(verdict.ok, false, '一条都没抓到应判不可用')
  assert.ok(verdict.reasons.length > 0, '判不可用时必须给出至少一条原因，否则界面没法提示用户')
})

test('judgeProbeResult：任一条 title 为空 → ok:false', () => {
  const verdict = judgeProbeResult(CONFIG, [beacon(), beacon({ id: 'stzb-2', title: '' })])

  assert.equal(verdict.ok, false, '有一条 title 为空应判不可用')
  assert.ok(verdict.reasons.length > 0, '判不可用时必须给出原因')
})

test('judgeProbeResult：url 为空或不是合法 URL → ok:false', () => {
  const emptyUrl = judgeProbeResult(CONFIG, [beacon(), beacon({ id: 'stzb-2', url: '' })])
  assert.equal(emptyUrl.ok, false, 'url 为空应判不可用')
  assert.ok(emptyUrl.reasons.length > 0, '判不可用时必须给出原因')

  const badUrl = judgeProbeResult(CONFIG, [beacon({ url: '不是合法 URL' })])
  assert.equal(badUrl.ok, false, 'new URL() 解不出来的 url 应判不可用')
  assert.ok(badUrl.reasons.length > 0, '判不可用时必须给出原因')
})

test('judgeProbeResult：任一条 id 为空 → ok:false', () => {
  const verdict = judgeProbeResult(CONFIG, [beacon(), beacon({ id: '' })])

  assert.equal(verdict.ok, false, '有一条 id 为空应判不可用（id 是去重与详情页跳转的锚点）')
  assert.ok(verdict.reasons.length > 0, '判不可用时必须给出原因')
})

test('judgeProbeResult：条数超过 config.maxItems → ok:false（未配时按默认 10 条）', () => {
  const overConfigured = judgeProbeResult(CONFIG, Array.from({ length: 4 }, (_, index) => beacon({ id: `stzb-${index}` })))
  assert.equal(overConfigured.ok, false, 'maxItems=3 却抓到 4 条应判不可用')
  assert.ok(overConfigured.reasons.length > 0, '判不可用时必须给出原因')

  const { maxItems: _omitted, ...withoutMaxItems } = CONFIG
  const overDefault = judgeProbeResult(
    withoutMaxItems,
    Array.from({ length: 11 }, (_, index) => beacon({ id: `stzb-${index}` }))
  )
  assert.equal(overDefault.ok, false, '未配 maxItems 时默认上限 10，抓到 11 条应判不可用')

  const exactlyDefault = judgeProbeResult(
    withoutMaxItems,
    Array.from({ length: 10 }, (_, index) => beacon({ id: `stzb-${index}` }))
  )
  assert.equal(exactlyDefault.ok, true, '正好等于默认上限 10 条不算越界')
})

test('judgeProbeResult：全部合法 → ok:true 且 reasons 为 []（对照：清空 title 必须翻 false）', () => {
  const legal = [beacon({ id: 'stzb-1' }), beacon({ id: 'stzb-2' }), beacon({ id: 'stzb-3' })]

  assert.deepEqual(judgeProbeResult(CONFIG, legal), { ok: true, reasons: [] }, '全部合法应判可用且不啰嗦原因')

  // 对照锚点：只断言「合法就 true」的话，恒返回 ok:true 的实现也能过，这条对照保证正例有判别力
  const broken = [legal[0], { ...legal[1], title: '' }, legal[2]]
  assert.equal(judgeProbeResult(CONFIG, broken).ok, false, '对照用例：把一条 title 清空后应翻成 false')
})
