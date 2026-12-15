import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SOURCE_CONFIGS, validateSourceConfig, type SourceConfig } from '../src/modules/beacon/source-config.js'

const HTML_CONFIG: SourceConfig = {
  id: 'stzb-notice',
  name: '率土公告',
  kind: 'html-list',
  url: 'https://stzb.163.com/notice/index.html',
  enabled: true,
  encoding: 'gbk',
  itemSelector: 'li.item',
  titleAttr: 'title',
  urlAttr: 'href',
  datePattern: 'm(\\d{8})',
  dateSource: 'url',
  idPrefix: 'stzb-',
  sourceName: 'stzb',
  maxItems: 10,
}

const JSON_CONFIG: SourceConfig = {
  id: 'demo-json',
  name: '演示 JSON 源',
  kind: 'json-api',
  url: 'https://example.test/v0/stories.json',
  enabled: true,
  jsonPath: '',
  fieldMap: { id: 'objectID', title: 'title', url: 'url', score: 'points', publishedAt: 'created_at' },
  idPrefix: 'demo-',
  sourceName: 'demo',
  maxItems: 10,
}

test('validateSourceConfig：合法 html-list 配置返回 true（对照：同一份删掉 itemSelector 必须翻 false）', () => {
  assert.equal(validateSourceConfig(HTML_CONFIG), true, '完整 html-list 配置应判定为合法')

  // 正例单独一条的话，恒返回 true 的实现也能通过；配一条必然为 false 的对照，正例才有判别力
  const { itemSelector: _omitted, ...withoutSelector } = HTML_CONFIG
  assert.equal(validateSourceConfig(withoutSelector), false, '对照用例：缺 itemSelector 应判为非法')
})

test('validateSourceConfig：kind 非法返回 false', () => {
  assert.equal(validateSourceConfig({ ...HTML_CONFIG, kind: 'rss' }), false, 'kind 不在 json-api / html-list 内应判非法')
  assert.equal(validateSourceConfig({ ...HTML_CONFIG, kind: '' }), false, 'kind 为空串应判非法')
  assert.equal(validateSourceConfig({ ...JSON_CONFIG, kind: 'json' }), false, 'json-api 写错成 json 也应判非法')
})

test('validateSourceConfig：html-list 缺 url 返回 false', () => {
  assert.equal(validateSourceConfig({ ...HTML_CONFIG, url: '' }), false, 'html-list 的 url 为空串应判非法')

  const { url: _omitted, ...withoutUrl } = HTML_CONFIG
  assert.equal(validateSourceConfig(withoutUrl), false, 'html-list 完全没有 url 应判非法')
})

test('validateSourceConfig：html-list 缺 itemSelector 返回 false', () => {
  assert.equal(validateSourceConfig({ ...HTML_CONFIG, itemSelector: '' }), false, 'itemSelector 为空串应判非法')

  const { itemSelector: _omitted, ...withoutSelector } = HTML_CONFIG
  assert.equal(validateSourceConfig(withoutSelector), false, 'html-list 完全没有 itemSelector 应判非法')
})

test('validateSourceConfig：json-api 缺 jsonPath 或 fieldMap 返回 false（jsonPath 空串表示根即数组，合法）', () => {
  assert.equal(validateSourceConfig(JSON_CONFIG), true, 'jsonPath 空串 + fieldMap 齐备应判合法')

  const { jsonPath: _omittedPath, ...withoutPath } = JSON_CONFIG
  assert.equal(validateSourceConfig(withoutPath), false, 'json-api 完全没有 jsonPath 字段应判非法')

  const { fieldMap: _omittedMap, ...withoutMap } = JSON_CONFIG
  assert.equal(validateSourceConfig(withoutMap), false, 'json-api 完全没有 fieldMap 应判非法')

  assert.equal(
    validateSourceConfig({ ...JSON_CONFIG, fieldMap: { title: 'title', url: 'url' } }),
    false,
    'fieldMap 缺 id / title / url 中的必填字段应判非法'
  )
})

test('DEFAULT_SOURCE_CONFIGS：非空，且至少含 stzb-notice 与 stzb-news 两个 html 源', () => {
  assert.ok(
    Array.isArray(DEFAULT_SOURCE_CONFIGS) && DEFAULT_SOURCE_CONFIGS.length > 0,
    `内置默认配置不应为空数组，实际 ${DEFAULT_SOURCE_CONFIGS.length} 条`
  )

  const ids = DEFAULT_SOURCE_CONFIGS.map((config) => config.id)
  assert.ok(ids.includes('stzb-notice'), `默认配置应含 stzb-notice，实际 ${ids.join(',')}`)
  assert.ok(ids.includes('stzb-news'), `默认配置应含 stzb-news，实际 ${ids.join(',')}`)

  // 两个默认 html 源必须自带解析所需字段，否则通用解析器抓不出与手写源一致的列表
  for (const id of ['stzb-notice', 'stzb-news']) {
    const config = DEFAULT_SOURCE_CONFIGS.find((item) => item.id === id)
    assert.ok(config, `${id} 应存在`)
    assert.equal(config.kind, 'html-list', `${id} 应为 html-list，实际 ${config.kind}`)
    assert.equal(config.encoding, 'gbk', `${id} 官方站是 gb2312，encoding 应为 gbk，实际 ${String(config.encoding)}`)
    assert.equal(config.itemSelector, 'li.item', `${id} 的 itemSelector 应为 li.item，实际 ${String(config.itemSelector)}`)
    assert.equal(config.titleAttr, 'title', `${id} 的 titleAttr 应为 title，实际 ${String(config.titleAttr)}`)
    assert.equal(config.dateSource, 'url', `${id} 的 dateSource 应为 url，实际 ${String(config.dateSource)}`)
  }
})
