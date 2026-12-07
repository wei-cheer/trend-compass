import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import AliasConflictBar from '../src/AliasConflictBar.tsx'

// SSR 锁冲突提示条的渲染契约。
// 红阶段组件 return null，3 条都应断言红（html 为空串）；绿阶段实现后全绿。

test('SSR：冲突条根元素 + aliasCount 文案（含"要把 N 个别名"或类似）', () => {
  const strip = (h: string) => h.replace(/<!--.*?-->/g, '')

  const html5 = renderToString(React.createElement(AliasConflictBar, {
    aliasCount: 5, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(html5.includes('watchterm-board__conflict'),
    '应有 .watchterm-board__conflict 根元素')
  const text5 = strip(html5)
  assert.ok(text5.includes('要把 5 个别名'),
    `应含"要把 5 个别名"，实际 text=${text5}`)

  // 数字必须来自 prop，不能写死 5
  const text1 = strip(renderToString(React.createElement(AliasConflictBar, {
    aliasCount: 1, onConfirm: () => {}, onCancel: () => {},
  })))
  assert.ok(text1.includes('要把 1 个别名'),
    `aliasCount 应随 prop 变，实际 text=${text1}`)
})

test('SSR：confirm 按钮存在 + type="button" + class="watchterm-board__conflict-confirm"', () => {
  const html = renderToString(React.createElement(AliasConflictBar, {
    aliasCount: 3, onConfirm: () => {}, onCancel: () => {},
  }))
  const confirmMatch = html.match(/<button[^>]*watchterm-board__conflict-confirm[^>]*>/)
  assert.ok(confirmMatch, '应存在 confirm 按钮')
  const tag = confirmMatch![0]
  assert.ok(/type="button"/.test(tag),
    `confirm 按钮必须是 type="button"，实际 tag: ${tag}`)
  assert.ok(html.includes('更新别名'),
    '按钮文案应为"更新别名"')
})

test('SSR：cancel 按钮存在 + type="button" + class="watchterm-board__conflict-cancel"', () => {
  const html = renderToString(React.createElement(AliasConflictBar, {
    aliasCount: 3, onConfirm: () => {}, onCancel: () => {},
  }))
  const cancelMatch = html.match(/<button[^>]*watchterm-board__conflict-cancel[^>]*>/)
  assert.ok(cancelMatch, '应存在 cancel 按钮')
  const tag = cancelMatch![0]
  assert.ok(/type="button"/.test(tag),
    `cancel 按钮必须是 type="button"，实际 tag: ${tag}`)
  assert.ok(html.includes('取消'),
    '按钮文案应为"取消"')
})
