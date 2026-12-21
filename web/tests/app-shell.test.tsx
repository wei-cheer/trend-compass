import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// Step 28 批 2：双栏外壳结构契约（用 renderToString，不依赖浏览器）
test('App 渲染出双栏外壳：侧栏品牌「罗」「热点罗盘」与内容区都在', () => {
  const html = renderToString(React.createElement(App))

  assert.match(
    html,
    /class="compass__sidebar"/,
    `侧栏应挂 class="compass__sidebar"，实际输出：${html}`
  )
  assert.match(
    html,
    /class="compass__seal"/,
    `印章应挂 class="compass__seal"，实际输出：${html}`
  )
  assert.match(
    html,
    /class="compass__content"/,
    `内容区应挂 class="compass__content"，实际输出：${html}`
  )
})

test('侧栏导航改为哈希路由视图链接，当前页 aria-current 唯一', () => {
  const html = renderToString(React.createElement(App))
  for (const href of ['#/chat', '#/flare', '#/beacons', '#/terms', '#/sources']) {
    assert.ok(html.includes(`href="${href}"`), `侧栏应有 href="${href}"，实际输出：${html}`)
  }
  assert.ok(
    /href="#\/chat"[^>]*aria-current="page"/.test(html),
    `默认当前项应为「对话」（href="#/chat" 带 aria-current="page"），实际输出：${html}`
  )
  assert.equal(
    html.split('aria-current="page"').length - 1,
    1,
    'aria-current="page" 应恰好出现 1 次'
  )
})

test('原有关键类名钩子未丢', () => {
  const html = renderToString(React.createElement(App))

  const hooks = [
    /class="compass"/,
    /class="compass__subtitle"/,
    /class="compass__token"/,
    /class="beacon-board"/,
    /class="watchterm-board"/,
    /class="flare-alert"/,
    /class="[^"]*\bprobe-card\b[^"]*"/,
  ]

  for (const hook of hooks) {
    assert.match(html, hook, `旧钩子 ${hook} 应仍在，实际输出：${html}`)
  }
})
