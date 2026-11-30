import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// SSR 不执行 useEffect，关键词列表为空，测不到「词条里显示别名」那一段（交给浏览器截图验收）
// 这里只锁静态结构：别名输入框必须出现，且原有关键词表单容器没被破坏
test('关键词表单出现别名输入框，原 watchterm-form 结构保留', () => {
  const html = renderToString(React.createElement(App))

  assert.match(html, /class="watchterm-form"/, `应保留关键词表单容器，实际输出：${html}`)
  assert.match(
    html,
    /placeholder="[^"]*别名[^"]*"/,
    `应渲染 placeholder 含「别名」的输入框，实际输出：${html}`
  )
})
