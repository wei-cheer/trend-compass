import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// 回归锁：SSE 数据到达后才渲染内容，SSR 只锁容器与标题
test('实时急报区结构存在，水墨外壳未破', () => {
  const html = renderToString(React.createElement(App))

  assert.match(html, /class="flare-alert"/, `应渲染急报区容器，实际输出：${html}`)
  assert.match(html, /烽火急报/, `应有急报标题，实际输出：${html}`)
  assert.match(html, /class="compass"/, `水墨外壳应保留，实际输出：${html}`)
})
