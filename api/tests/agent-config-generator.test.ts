import test from 'node:test'
import assert from 'node:assert/strict'
import { generateSourceConfig } from '../src/modules/agent/config-generator.js'
import { validateSourceConfig } from '../src/modules/beacon/source-config.js'

const SAMPLE_HTML = [
  '<html><head><title>演示列表</title></head><body>',
  '<ul class="news">',
  '<li class="item"><a href="/a/1.html" title="公告一">公告一</a></li>',
  '<li class="item"><a href="/a/2.html" title="公告二">公告二</a></li>',
  '</ul></body></html>',
].join('\n')

const SAMPLE_CONFIG_JSON = JSON.stringify({
  id: 'demo-list',
  name: '演示列表',
  kind: 'html-list',
  url: 'https://example.com/list',
  enabled: true,
  itemSelector: 'li.item',
  titleAttr: 'title',
  urlAttr: 'href',
  maxItems: 10,
})

function htmlFetch(body: string): typeof fetch {
  return (async () =>
    new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })) as unknown as typeof fetch
}

function failingFetch(status: number): typeof fetch {
  return (async () =>
    new Response('upstream error', { status, statusText: 'Server Error' })) as unknown as typeof fetch
}

test('20. 假 HTML + 纯 JSON 配置 → 生成结果通过校验，kind 为 html-list、name 非空、enabled 为 true', async () => {
  const result = await generateSourceConfig('https://example.com/list', {
    fetchFn: htmlFetch(SAMPLE_HTML),
    llm: async () => SAMPLE_CONFIG_JSON,
  })

  assert.ok(result.config, `应生成配置，实际 reasons：${JSON.stringify(result.reasons)}`)
  const config = result.config
  assert.equal(validateSourceConfig(config), true, `生成的配置应通过 validateSourceConfig，实际：${JSON.stringify(config)}`)
  assert.equal(config.kind, 'html-list', `kind 应为 html-list，实际：${config.kind}`)
  assert.ok(config.name.trim().length > 0, `name 不应为空，实际：${JSON.stringify(config.name)}`)
  assert.equal(config.enabled, true, `enabled 应显式为 true，实际：${JSON.stringify(config.enabled)}`)
})

test('21. 假 AI 返回 ```json 围栏包裹的配置 → 同样能解析成功', async () => {
  const fenced = ['```json', SAMPLE_CONFIG_JSON, '```'].join('\n')

  const result = await generateSourceConfig('https://example.com/list', {
    fetchFn: htmlFetch(SAMPLE_HTML),
    llm: async () => fenced,
  })

  assert.ok(result.config, `围栏包裹的 JSON 也应解析成功，实际 reasons：${JSON.stringify(result.reasons)}`)
  assert.equal(validateSourceConfig(result.config), true, `解析结果应通过校验，实际：${JSON.stringify(result.config)}`)
})

test('22. 假 AI 返回非 JSON 文本 → config 为 null 且 reasons 非空，不抛异常', async () => {
  const result = await generateSourceConfig('https://example.com/list', {
    fetchFn: htmlFetch(SAMPLE_HTML),
    llm: async () => '抱歉，这个页面我看不出列表结构。',
  })

  assert.equal(result.config, null, `非 JSON 应返回 config:null，实际：${JSON.stringify(result.config)}`)
  assert.ok(
    Array.isArray(result.reasons) && result.reasons.length > 0,
    `reasons 应非空，实际：${JSON.stringify(result.reasons)}`
  )
})

test('23. 假 AI 返回缺 itemSelector 的配置 → 校验不过，config 为 null 且 reasons 非空', async () => {
  const missingSelector = JSON.stringify({
    id: 'demo-list',
    name: '演示列表',
    kind: 'html-list',
    url: 'https://example.com/list',
    enabled: true,
  })

  const result = await generateSourceConfig('https://example.com/list', {
    fetchFn: htmlFetch(SAMPLE_HTML),
    llm: async () => missingSelector,
  })

  assert.equal(result.config, null, `缺 itemSelector 应返回 config:null，实际：${JSON.stringify(result.config)}`)
  assert.ok(
    Array.isArray(result.reasons) && result.reasons.length > 0,
    `reasons 应非空，实际：${JSON.stringify(result.reasons)}`
  )
})

test('24. 假 fetch 返回 500 → config 为 null 且 reasons 非空，不抛异常', async () => {
  const result = await generateSourceConfig('https://example.com/list', {
    fetchFn: failingFetch(500),
    llm: async () => SAMPLE_CONFIG_JSON,
  })

  assert.equal(result.config, null, `抓取失败应返回 config:null，实际：${JSON.stringify(result.config)}`)
  assert.ok(
    Array.isArray(result.reasons) && result.reasons.length > 0,
    `reasons 应非空，实际：${JSON.stringify(result.reasons)}`
  )
})
