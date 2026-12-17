import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// Step 29 批 1：外壳结构契约（头小字 / 侧栏分组标 / 巡检区顺序 / 单份面板）
test('页头小字与侧栏分组小标存在', () => {
  const html = renderToString(React.createElement(App))

  assert.ok(
    html.includes('class="compass__eyebrow"'),
    `页头应有 class="compass__eyebrow"，实际输出：${html}`
  )
  assert.ok(
    html.includes('TREND COMPASS · 三国热点聚合'),
    `页头小字文案应存在，实际输出：${html}`
  )
  assert.ok(
    html.includes('class="compass__nav-group"'),
    `侧栏应有 class="compass__nav-group"，实际输出：${html}`
  )
  assert.ok(html.includes('工作台'), `侧栏分组小标文案应为「工作台」，实际输出：${html}`)
})

test('巡检区 DOM 顺序：sweep-panel → audit-panel → beacon-toolbar', () => {
  const html = renderToString(React.createElement(App))

  const sweepIndex = html.indexOf('class="sweep-panel"')
  const auditIndex = html.indexOf('class="audit-panel"')
  const toolbarIndex = html.indexOf('class="beacon-toolbar"')

  assert.ok(
    sweepIndex !== -1 && auditIndex !== -1 && toolbarIndex !== -1,
    `三块面板都应存在，实际 sweep=${sweepIndex} audit=${auditIndex} toolbar=${toolbarIndex}`
  )
  assert.ok(
    sweepIndex < auditIndex,
    `sweep-panel 应在 audit-panel 之前，实际 sweep=${sweepIndex} audit=${auditIndex}`
  )
  assert.ok(
    auditIndex < toolbarIndex,
    `audit-panel 应在 beacon-toolbar 之前，实际 audit=${auditIndex} toolbar=${toolbarIndex}`
  )
})

test('audit-panel 与 sweep-panel 各只出现一次（移动不复制）', () => {
  const html = renderToString(React.createElement(App))

  assert.equal(
    html.split('class="audit-panel"').length - 1,
    1,
    `class="audit-panel" 应恰好出现 1 次，实际输出：${html}`
  )
  assert.equal(
    html.split('class="sweep-panel"').length - 1,
    1,
    `class="sweep-panel" 应恰好出现 1 次，实际输出：${html}`
  )
})
