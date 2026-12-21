import test from 'node:test'
import assert from 'node:assert/strict'
import { createConfiguredSources } from '../src/modules/beacon/configured-sources.js'
import { buildRuntimeSources } from '../src/modules/beacon/registry.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'

const ENABLED_SOURCE: SourceConfig = {
  id: 'demo-html',
  name: '演示列表',
  kind: 'html-list',
  url: 'https://example.test/list.html',
  enabled: true,
  itemSelector: 'li.item',
  titleAttr: 'title',
  urlAttr: 'href',
  dateSource: 'none',
  idPrefix: 'demo-',
  sourceName: 'demo',
  maxItems: 5,
  timeoutMs: 3000,
}

const SECOND_SOURCE: SourceConfig = {
  id: 'second-html',
  name: '第二个列表',
  kind: 'html-list',
  url: 'https://example.test/second.html',
  enabled: true,
  itemSelector: 'li.item',
  maxItems: 5,
  timeoutMs: 3000,
}

const DISABLED_SOURCE: SourceConfig = {
  id: 'off-html',
  name: '停用列表',
  kind: 'html-list',
  url: 'https://example.test/off.html',
  enabled: false,
  itemSelector: 'li.item',
  timeoutMs: 3000,
}

test('1. createConfiguredSources：只取 enabled 的配置、保持原顺序，源名取 sourceName ?? id', () => {
  const sources = createConfiguredSources([ENABLED_SOURCE, DISABLED_SOURCE, SECOND_SOURCE])

  assert.equal(sources.length, 2, `应只为 2 条 enabled 配置生成源，实际 ${sources.length}`)
  assert.deepEqual(
    sources.map((source) => source.name),
    ['demo', 'second-html'],
    `源名顺序应为 [demo, second-html]（sourceName 优先，缺省用 id），实际 ${JSON.stringify(sources.map((source) => source.name))}`
  )
})

test('2. buildRuntimeSources：配置源在前、hackernews 固定在后；disabled 不生成源', async () => {
  const sources = await buildRuntimeSources({
    loadConfigs: async () => [ENABLED_SOURCE, DISABLED_SOURCE],
    fetchFn: (async () => {
      throw new Error('本测试不应触发网络抓取')
    }) as unknown as typeof fetch,
  })

  assert.deepEqual(
    sources.map((source) => source.name),
    ['demo', 'hackernews'],
    `运行时源应为 [demo, hackernews]，实际 ${JSON.stringify(sources.map((source) => source.name))}`
  )
})
