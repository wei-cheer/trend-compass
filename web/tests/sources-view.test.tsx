import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import SourceBoard from '../src/components/SourceBoard.tsx'
import { resolveView, viewHref } from '../src/views.ts'
import type { SourceConfig, SourceTestResult } from '../src/types.ts'

const noop = () => {}

const SOURCES: SourceConfig[] = [
  { id: 'stzb-notice', name: '率土公告', kind: 'html-list', url: 'https://stzb.163.com/notice/index.html', enabled: true },
  { id: 'demo-api', name: '演示接口', kind: 'json-api', url: 'https://example.test/api.json', enabled: false },
]

function renderBoard(overrides: Record<string, unknown> = {}): string {
  return renderToString(
    React.createElement(SourceBoard, {
      sources: SOURCES,
      sourcesFailed: false,
      testResults: {},
      testingId: null,
      handleToggle: noop,
      handleRemove: noop,
      handleTest: noop,
      ...overrides,
    } as React.ComponentProps<typeof SourceBoard>)
  )
}

test('1. 路由：sources 是合法视图，#/sources 与 viewHref 对应', () => {
  assert.equal(resolveView('#/sources'), 'sources', `'#/sources' 应解析为 sources，实际：${resolveView('#/sources')}`)
  assert.equal(resolveView('#/sources/'), 'sources', `'#/sources/' 应解析为 sources，实际：${resolveView('#/sources/')}`)
  assert.equal(viewHref('sources'), '#/sources', `viewHref('sources') 应为 '#/sources'，实际：${viewHref('sources')}`)
})

test('2. 源列表：名称 / id / url / 类型 / 启停态 / 操作按钮齐全，停用项带 --off', () => {
  const html = renderBoard()

  assert.match(html, /class="source-board"/, `应有 class="source-board"，实际输出：${html}`)
  assert.ok(html.includes('信息源 · 采集清单'), `标题应为「信息源 · 采集清单」，实际输出：${html}`)

  for (const text of [
    '率土公告',
    'stzb-notice',
    'https://stzb.163.com/notice/index.html',
    '演示接口',
    'demo-api',
    'https://example.test/api.json',
    'HTML 列表',
    'JSON API',
    '已启用',
    '已停用',
  ]) {
    assert.ok(html.includes(text), `应显示「${text}」，实际输出：${html}`)
  }

  const offCount = (html.match(/source-item--off/g) ?? []).length
  assert.equal(offCount, 1, `应只有停用的 1 条带 source-item--off，实际 ${offCount} 个`)

  assert.match(html, /<button[^>]*class="source-item__test"[^>]*>试抓<\/button>/, `应有「试抓」按钮，实际输出：${html}`)
  assert.match(html, /<button[^>]*class="source-item__toggle"[^>]*>停用<\/button>/, `启用的源应有「停用」按钮，实际输出：${html}`)
  assert.match(html, /<button[^>]*class="source-item__toggle"[^>]*>启用<\/button>/, `停用的源应有「启用」按钮，实际输出：${html}`)
  assert.match(html, /<button[^>]*class="source-item__remove"[^>]*>删除<\/button>/, `应有「删除」按钮，实际输出：${html}`)
})

test('3. 空列表显示空态提示；拉取失败显示失败提示且不显示空态', () => {
  const empty = renderBoard({ sources: [] })
  assert.ok(empty.includes('暂无信息源'), `空列表应显示空态文案，实际输出：${empty}`)

  const failed = renderBoard({ sources: [], sourcesFailed: true })
  assert.ok(failed.includes('信息源拉取失败'), `拉取失败应显示失败文案，实际输出：${failed}`)
  assert.ok(!failed.includes('暂无信息源'), `拉取失败时不应同时出现空态文案，实际输出：${failed}`)
})

test('4. 试抓结果渲染：成功显示 count 与前 3 条样例；失败显示原因；试抓中按钮禁用', () => {
  const results: Record<string, SourceTestResult> = {
    'stzb-notice': {
      ok: true,
      count: 2,
      sample: [
        { title: '样例甲', url: 'https://a/1' },
        { title: '样例乙', url: 'https://a/2' },
      ],
      reasons: [],
    },
    'demo-api': { ok: false, count: 0, sample: [], reasons: ['一条都没抓到：列表为空'] },
  }

  const html = renderBoard({ testResults: results })
  assert.ok(html.includes('抓到 2 条'), `成功结果应显示「抓到 2 条」，实际输出：${html}`)
  assert.ok(html.includes('样例甲') && html.includes('样例乙'), `成功结果应显示样例标题，实际输出：${html}`)
  assert.ok(html.includes('试抓未通过'), `失败结果应显示「试抓未通过」，实际输出：${html}`)
  assert.ok(html.includes('一条都没抓到：列表为空'), `失败结果应显示原因，实际输出：${html}`)

  const testing = renderBoard({ testingId: 'stzb-notice' })
  assert.match(
    testing,
    /<button(?=[^>]*class="source-item__test")(?=[^>]*disabled="")[^>]*>试抓中…<\/button>/,
    `试抓中的按钮应禁用并显示「试抓中…」，实际输出：${testing}`
  )
})
