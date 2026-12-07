import test from 'node:test'
import assert from 'node:assert/strict'
import { describeFallbackSources, formatReport } from '../scripts/format.mjs'

test('describeFallbackSources：两源都在时同时含 stzb 与 HackerNews', () => {
  const text = describeFallbackSources(['stzb', 'hackernews'])

  assert.match(text, /stzb/, `应含 stzb，实际：${text}`)
  assert.match(text, /HackerNews/, `应含 HackerNews，实际：${text}`)
})

test('describeFallbackSources：只有 hackernews 时含 HackerNews、不含 stzb', () => {
  const text = describeFallbackSources(['hackernews'])

  assert.match(text, /HackerNews/, `应含 HackerNews，实际：${text}`)
  assert.doesNotMatch(text, /stzb/, `不应含 stzb，实际：${text}`)
})

test('describeFallbackSources：空数组时说明自抓源均不可用', () => {
  const text = describeFallbackSources([])

  assert.match(text, /均不可用/, `应说明均不可用，实际：${text}`)
})

test('formatReport fallback：数据来源行按 sources 接线，含 stzb 且不含 HackerNews', () => {
  const md = formatReport({
    mode: 'fallback',
    sources: ['stzb'],
    beacons: [],
    fetchedAt: '2026-11-26T15:00:00.000Z',
  })

  assert.match(md, /stzb/, `数据来源应含 stzb，实际：${md.slice(0, 120)}`)
  assert.doesNotMatch(md, /HackerNews/, `不应再写死 HackerNews，实际：${md.slice(0, 120)}`)
})

test('describeFallbackSources：sources 缺失时如实说不可用，不替调用方编造来源', () => {
  const text = describeFallbackSources(undefined)

  assert.match(text, /均不可用/, `未提供 sources 时应说不可用，实际：${text}`)
  assert.doesNotMatch(text, /HackerNews|stzb/, '不应凭空指定某个具体来源')
})
