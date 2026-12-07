import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// 工具栏是绿阶段才加的；SSR 锁结构钩子，红阶段全断言红是允许的结构性红
test('SSR 锁工具栏容器 .beacon-toolbar 存在', () => {
  const html = renderToString(React.createElement(App))
  assert.ok(
    html.includes('beacon-toolbar'),
    `SSR 应渲染 .beacon-toolbar 容器，实际输出：${html.substring(0, Math.min(500, html.length))}`
  )
})

test('SSR 锁排序标签组 .beacon-toolbar__sorts 与 .beacon-toolbar__sort 存在', () => {
  const html = renderToString(React.createElement(App))
  assert.match(
    html,
    /beacon-toolbar__sorts[\s\S]*?beacon-toolbar__sort/,
    `应渲染排序标签组 + 至少一个标签`
  )
})

test('SSR 锁四个下拉框容器：source / term / range / importance 全存在', () => {
  const html = renderToString(React.createElement(App))
  assert.ok(
    html.includes('beacon-toolbar__filter--source'),
    '应有 source 下拉容器'
  )
  assert.ok(
    html.includes('beacon-toolbar__filter--term'),
    '应有 term 下拉容器'
  )
  assert.ok(
    html.includes('beacon-toolbar__filter--range'),
    '应有 range 下拉容器'
  )
  assert.ok(
    html.includes('beacon-toolbar__filter--importance'),
    '应有 importance 下拉容器'
  )
})

test('SSR 锁重置按钮 .beacon-toolbar__reset 存在', () => {
  const html = renderToString(React.createElement(App))
  assert.ok(
    html.includes('beacon-toolbar__reset'),
    `应渲染重置按钮`
  )
})

test('SSR 不 ReferenceError：renderToString 能完成，不是运行时崩（结构性红只应是断言红）', () => {
  // 这条断言过了说明 App 没在 SSR 崩；上一条是结构性红
  let html = ''
  try {
    html = renderToString(React.createElement(App))
  } catch (err) {
    assert.fail(`SSR 阶段崩了: ${(err as Error).message}`)
  }
  assert.ok(html.length > 0, '应产出非空 HTML')
})
