import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'
import AgentChat from '../src/AgentChat.tsx'

const chatHtml = () => renderToString(React.createElement(AgentChat))

test('1. 首屏 hero 三段：eyebrow → 大标题 → 副标题，顺序与文案固定', () => {
  const html = chatHtml()
  const eyebrow = html.indexOf('class="agent-chat__eyebrow"')
  const headline = html.indexOf('class="agent-chat__headline"')
  const subtitle = html.indexOf('class="agent-chat__subtitle"')
  assert.ok(eyebrow !== -1, `应有 hero eyebrow，实际输出：${html}`)
  assert.ok(headline !== -1, `应有 hero 大标题，实际输出：${html}`)
  assert.ok(subtitle !== -1, `应有 hero 副标题，实际输出：${html}`)
  assert.ok(eyebrow < headline && headline < subtitle, `hero 顺序应为 eyebrow → headline → subtitle，实际 ${eyebrow}/${headline}/${subtitle}`)
  assert.ok(html.includes('TREND COMPASS · AGENT'), `eyebrow 文案应为 TREND COMPASS · AGENT，实际输出：${html}`)
  assert.ok(html.includes('>热点罗盘，我帮你盯<'), `大标题文案应为「热点罗盘，我帮你盯」，实际输出：${html}`)
  assert.ok(html.includes('>说一句话，它自己去抓、去筛、去研判<'), `副标文案不对，实际输出：${html}`)
})

test('2. 4 个快捷 chips：都是 button、文案按序固定，且位于 composer 之前', () => {
  const html = chatHtml()
  const labels = ['今日简报', '盯新源', '查热点', '跑巡检']
  let prev = -1
  for (const label of labels) {
    const re = new RegExp(`<button[^>]*class="agent-chat__chip"[^>]*>${label}</button>`)
    assert.match(html, re, `应有 chip 按钮「${label}」，实际输出：${html}`)
    const idx = html.indexOf(`>${label}</button>`)
    assert.ok(idx > prev, `chip 顺序应为 今日简报→盯新源→查热点→跑巡检，实际 ${label}=${idx} prev=${prev}`)
    prev = idx
  }
  const count = (html.match(/class="agent-chat__chip"/g) ?? []).length
  assert.equal(count, 4, `agent-chat__chip 应恰好 4 个，实际 ${count} 个`)
  const chips = html.indexOf('class="agent-chat__chips"')
  const composer = html.indexOf('class="agent-chat__composer"')
  assert.ok(chips !== -1 && composer !== -1 && chips < composer, `chips 应在 composer 之前，实际 chips=${chips} composer=${composer}`)
})

test('3. 建议区：标题「你可以这样用」+ 4 条建议按序可点', () => {
  const html = chatHtml()
  assert.ok(html.includes('class="agent-chat__suggest-title"'), `应有建议区标题，实际输出：${html}`)
  assert.ok(html.includes('你可以这样用'), `建议区标题文案应为「你可以这样用」，实际输出：${html}`)
  const items = [
    '汇总今日各源热点做成一份简报',
    '把官网新闻页加为信息源',
    '最近三天有哪些高相关的真热点',
    '跑一轮巡检，有新命中就推给我',
  ]
  let prev = -1
  for (const text of items) {
    const idx = html.indexOf(text)
    assert.ok(idx !== -1, `应有建议「${text}」，实际输出：${html}`)
    assert.ok(idx > prev, `建议顺序不对：${text} 在 ${idx}，上一条在 ${prev}`)
    prev = idx
  }
  const count = (html.match(/class="agent-chat__suggestion"/g) ?? []).length
  assert.equal(count, 4, `agent-chat__suggestion 应恰好 4 个，实际 ${count} 个`)
})

test('4. 输入区 composer：input + 模型/深度元信息 + 圆形发送按钮，位于 chips 与建议之间', () => {
  const html = chatHtml()
  assert.match(html, /<form[^>]*class="agent-chat__composer"/, `应有 composer 表单，实际输出：${html}`)
  const inputTag = html.match(/<input[^>]*class="agent-chat__input"[^>]*>/)?.[0] ?? ''
  assert.ok(inputTag !== '', `应有 input.agent-chat__input，实际输出：${html}`)
  assert.ok(inputTag.includes('aria-label="对话输入"'), `输入框 aria-label 应为「对话输入」，实际：${inputTag}`)
  assert.ok(
    inputTag.includes('placeholder="今天帮你盯些什么？试试「把官网新闻页加进来」"'),
    `placeholder 文案不对，实际：${inputTag}`
  )
  assert.ok(html.includes('class="agent-chat__model"'), `应有模型元信息，实际输出：${html}`)
  assert.ok(html.includes('>墨<'), `应有模型字「墨」，实际输出：${html}`)
  assert.ok(html.includes('class="agent-chat__depth"') && html.includes('>深度研判<'), `应有「深度研判」，实际输出：${html}`)
  const submitTag = html.match(/<button[^>]*class="agent-chat__submit"[^>]*>/)?.[0] ?? ''
  assert.ok(submitTag !== '', `应有发送按钮，实际输出：${html}`)
  assert.ok(submitTag.includes('type="submit"'), `发送按钮应为 submit，实际：${submitTag}`)
  assert.ok(submitTag.includes('aria-label="发送"'), `发送按钮 aria-label 应为「发送」，实际：${submitTag}`)
  const chips = html.indexOf('class="agent-chat__chips"')
  const composer = html.indexOf('class="agent-chat__composer"')
  const suggest = html.indexOf('class="agent-chat__suggest"')
  assert.ok(chips < composer && composer < suggest, `首屏顺序应为 chips → composer → suggest，实际 ${chips}/${composer}/${suggest}`)
})

test('5. 底部提示文案在建议区之后', () => {
  const html = chatHtml()
  const foot = html.indexOf('class="agent-chat__footnote"')
  assert.ok(foot !== -1, `应有底部提示，实际输出：${html}`)
  assert.ok(html.includes('内容由 AI 生成，请核实重要信息'), `底部提示文案不对，实际输出：${html}`)
  assert.ok(foot > html.indexOf('class="agent-chat__suggest"'), `底部提示应在建议区之后，实际 foot=${foot}`)
})

test('6. 旧对话章节标/提示已移除；初始态不渲染消息列表', () => {
  const html = chatHtml()
  assert.ok(!html.includes('agent-chat__title'), `旧类名 agent-chat__title 应删除，实际输出：${html}`)
  assert.ok(!html.includes('agent-chat__hint'), `旧类名 agent-chat__hint 应删除，实际输出：${html}`)
  assert.ok(!html.includes('agent-chat__entries'), `初始态不应渲染消息列表，实际输出：${html}`)
  assert.ok(html.includes('class="agent-chat"'), `根节点 class="agent-chat" 应保留，实际输出：${html}`)
})

test('7. App 默认对话视图隐藏旧页头（header hidden），hero 正常渲染', () => {
  const html = renderToString(React.createElement(App))
  assert.match(html, /<header class="compass__header" hidden=""/, `默认 chat 视图下页头应带 hidden，实际输出：${html}`)
  assert.ok(html.includes('class="agent-chat__headline"'), `App 对话视图应包含 hero 大标题，实际输出：${html}`)
})
