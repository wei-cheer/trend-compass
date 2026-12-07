import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import SweepFilteredHint from '../src/SweepFilteredHint.tsx'

/** strip React 19 在文本节点间插的空 HTML 注释，同 Step 20 做法 */
function stripReactComments(html: string): string {
  return html.replace(/<!--\s*-->/g, '')
}

test('filtered={3} → 应渲染「已按相关度滤除 3 条」', () => {
  const raw = renderToString(React.createElement(SweepFilteredHint, { filtered: 3 }))
  const html = stripReactComments(raw)

  assert.match(html, /已按相关度滤除\s*3\s*条/, `filtered=3 时应出现提示，实际：${raw}`)
})

test('filtered={1} → 应渲染「已按相关度滤除 1 条」（数字来自 prop，不是写死 3）', () => {
  const raw = renderToString(React.createElement(SweepFilteredHint, { filtered: 1 }))
  const html = stripReactComments(raw)

  assert.match(html, /已按相关度滤除\s*1\s*条/, `filtered=1 时应出现「1 条」，实际：${raw}`)
  assert.doesNotMatch(html, /3\s*条/, `filtered=1 时不应出现「3 条」，实际：${raw}`)
})

test('filtered={0} → 不应渲染任何 filtered 提示', () => {
  const raw = renderToString(React.createElement(SweepFilteredHint, { filtered: 0 }))
  const html = stripReactComments(raw)

  assert.doesNotMatch(html, /已按相关度滤除/, `filtered=0 时不应出现提示，实际：${raw}`)
})

test('filtered={undefined} → 不应渲染任何 filtered 提示', () => {
  const raw = renderToString(React.createElement(SweepFilteredHint, {}))
  const html = stripReactComments(raw)

  assert.doesNotMatch(html, /已按相关度滤除/, `filtered=undefined 时不应出现提示，实际：${raw}`)
})
