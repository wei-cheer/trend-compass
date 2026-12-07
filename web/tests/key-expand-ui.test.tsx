import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// SSR 锁 watchterm-form 中 AI 生成别名按钮存在性与位置
// 红阶段 App 没接线，3 条全断言红；绿阶段接线后应全绿（结构性红是允许的）

test('SSR：AI 生成别名按钮存在且文案正确', () => {
  const html = renderToString(React.createElement(App))
  const tagMatch = html.match(/<button[^>]*watchterm-form__expand[^>]*>/)
  assert.ok(tagMatch, '应存在 class=watchterm-form__expand 的 button 标签')
  assert.ok(html.includes('AI 生成别名'), '按钮文案应为"AI 生成别名"')
})

test('SSR：AI 生成别名按钮 type="button"（在 form 里不能漏，漏写会触发整表 submit）', () => {
  const html = renderToString(React.createElement(App))
  const tagMatch = html.match(/<button[^>]*watchterm-form__expand[^>]*>/)
  assert.ok(tagMatch, '应存在 expand 按钮')
  const tag = tagMatch[0]
  assert.ok(/type="button"/.test(tag), `expand 按钮必须是 type="button"，实际 tag：${tag}`)
})

test('SSR：expand 按钮位置锁 — 在别名输入框之后、提交按钮之前', () => {
  const html = renderToString(React.createElement(App))
  const iAliases = html.indexOf('watchterm-form__aliases')
  const iExpand = html.indexOf('watchterm-form__expand')
  const iSubmit = html.indexOf('watchterm-form__submit')
  assert.ok(iAliases > 0, '应有 aliases 输入框')
  assert.ok(iExpand > 0, '应有 expand 按钮')
  assert.ok(iSubmit > 0, '应有 submit 按钮')
  assert.ok(
    iAliases < iExpand && iExpand < iSubmit,
    `位置应是 aliases(${iAliases}) < expand(${iExpand}) < submit(${iSubmit})，实际顺序不对`
  )
})
