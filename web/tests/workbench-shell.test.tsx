import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// Step 30 批 1 / Step 32：工作台外壳（视图切换）结构契约，用 renderToString，不依赖浏览器
test('1. 默认视图为对话：chat 容器无 hidden，其余四个视图带 hidden', () => {
  const html = renderToString(React.createElement(App))

  assert.ok(
    html.includes('<div class="compass__view" data-view="chat">'),
    `chat 视图应默认可见且无 hidden 属性，实际输出：${html}`
  )
  for (const key of ['flare', 'beacons', 'terms', 'sources']) {
    assert.ok(
      html.includes(`<div class="compass__view" data-view="${key}" hidden="">`),
      `${key} 视图默认应带 hidden=""，实际输出：${html}`
    )
  }
})

test('2. 视图容器恰好 5 个，其中 4 个默认隐藏', () => {
  const html = renderToString(React.createElement(App))

  const total = html.split('class="compass__view"').length - 1
  assert.equal(total, 5, `class="compass__view" 应恰好 5 个，实际 ${total} 个，输出：${html}`)

  const hiddenCount = (html.match(/<div class="compass__view"[^>]*hidden=""/g) ?? []).length
  assert.equal(hiddenCount, 4, `带 hidden="" 的视图容器应恰好 4 个，实际 ${hiddenCount} 个，输出：${html}`)
})

test('3. 五板块仍全量挂载且都在视图容器内（不是条件渲染）', () => {
  const html = renderToString(React.createElement(App))

  const firstView = html.indexOf('class="compass__view"')
  assert.ok(firstView !== -1, `应有 class="compass__view" 的视图容器，实际输出：${html}`)

  const hooks = [
    'class="agent-chat"',
    'class="flare-alert"',
    'class="beacon-board"',
    'class="watchterm-board"',
    'class="source-board"',
    'class="probe-card',
  ]

  for (const hook of hooks) {
    const index = html.indexOf(hook)
    assert.ok(index > firstView, `隐藏视图也应挂载 ${hook} 且位于视图容器之内，实际 index=${index}，firstView=${firstView}`)
  }
})

test('4. 侧栏两组导航：工作台在前、治理在后，五项 hash 顺序固定', () => {
  const html = renderToString(React.createElement(App))

  const groupCount = html.split('class="compass__nav-group"').length - 1
  assert.equal(groupCount, 2, `compass__nav-group 应出现 2 次，实际 ${groupCount} 次，输出：${html}`)

  const workIndex = html.indexOf('工作台')
  const governIndex = html.indexOf('治理')
  assert.ok(workIndex !== -1, `应有分组标「工作台」，实际输出：${html}`)
  assert.ok(governIndex !== -1, `应有分组标「治理」，实际输出：${html}`)
  assert.ok(workIndex < governIndex, `「工作台」应在「治理」之前，实际 ${workIndex} vs ${governIndex}`)

  const chatIndex = html.indexOf('href="#/chat"')
  const flareIndex = html.indexOf('href="#/flare"')
  const beaconsIndex = html.indexOf('href="#/beacons"')
  const termsIndex = html.indexOf('href="#/terms"')
  const sourcesIndex = html.indexOf('href="#/sources"')

  assert.ok(
    chatIndex !== -1 && flareIndex !== -1 && beaconsIndex !== -1 && termsIndex !== -1 && sourcesIndex !== -1,
    `五项导航都应存在，实际 chat=${chatIndex} flare=${flareIndex} beacons=${beaconsIndex} terms=${termsIndex} sources=${sourcesIndex}`
  )
  assert.ok(
    chatIndex < flareIndex && flareIndex < beaconsIndex && beaconsIndex < termsIndex && termsIndex < sourcesIndex,
    `导航顺序应为 chat → flare → beacons → terms → sources，实际 chat=${chatIndex} flare=${flareIndex} beacons=${beaconsIndex} terms=${termsIndex} sources=${sourcesIndex}`
  )
})
