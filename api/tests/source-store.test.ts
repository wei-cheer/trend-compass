import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSourceConfigs, saveSourceConfigs } from '../src/modules/beacon/source-store.js'
import { DEFAULT_SOURCE_CONFIGS, type SourceConfig } from '../src/modules/beacon/source-config.js'

// 每个用例独立临时目录，全程不碰真实 api/data
function tempDir(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'beacon-source-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const SAMPLE_CONFIGS: SourceConfig[] = [
  {
    id: 'stzb-notice',
    name: '率土公告',
    kind: 'html-list',
    url: 'https://stzb.163.com/notice/index.html',
    enabled: true,
    encoding: 'gbk',
    itemSelector: 'li.item',
    titleAttr: 'title',
    dateSource: 'url',
    datePattern: 'm(\\d{8})',
    idPrefix: 'stzb-',
    sourceName: 'stzb',
    maxItems: 10,
  },
  {
    id: 'demo-json',
    name: '演示 JSON 源',
    kind: 'json-api',
    url: 'https://example.test/v0/stories.json',
    enabled: false,
    jsonPath: 'stories',
    fieldMap: { id: 'id', title: 'title', url: 'url', score: 'score' },
    idPrefix: 'demo-',
  },
]

test('loadSourceConfigs：目录里没有 sources.json → 回内置默认配置', async (t) => {
  const filePath = join(tempDir(t), 'sources.json')

  const configs = await loadSourceConfigs(filePath)

  assert.deepEqual(configs, DEFAULT_SOURCE_CONFIGS, '缺文件时应原样返回 DEFAULT_SOURCE_CONFIGS')
  assert.ok(
    configs.length >= 2,
    `内置默认配置不应为空（至少含 stzb-notice / stzb-news 两个 html 源），实际 ${configs.length} 条`
  )
  assert.equal(existsSync(filePath), false, '只读不应顺手把文件建出来')
})

test('saveSourceConfigs / loadSourceConfigs：写入后再读，内容一致', async (t) => {
  const filePath = join(tempDir(t), 'sources.json')

  await saveSourceConfigs(SAMPLE_CONFIGS, filePath)
  const configs = await loadSourceConfigs(filePath)

  assert.deepEqual(configs, SAMPLE_CONFIGS, '写进去什么，读出来就该是什么（含 enabled=false 与可选字段）')
})

test('saveSourceConfigs：走「临时文件 + rename」，上一次残留的 .tmp 不留在目录里', async (t) => {
  const dir = tempDir(t)
  const filePath = join(dir, 'sources.json')
  const tmpPath = `${filePath}.tmp`

  // 目标文件先放旧内容、临时文件先放脏内容：只有真走「写 tmp → rename」才会把脏 tmp 冲掉
  writeFileSync(filePath, JSON.stringify({ version: 0, configs: [] }), 'utf8')
  writeFileSync(tmpPath, '上一次原子写崩掉留下的脏临时文件', 'utf8')

  await saveSourceConfigs(SAMPLE_CONFIGS, filePath)

  const configs = await loadSourceConfigs(filePath)
  assert.deepEqual(configs, SAMPLE_CONFIGS, '覆盖写后应读到新配置')
  assert.equal(existsSync(tmpPath), false, '临时文件应被 rename 走，不能残留在目录里')
  assert.deepEqual(
    readdirSync(dir),
    ['sources.json'],
    `目录里应只剩 sources.json，实际 ${readdirSync(dir).join(' / ')}`
  )
})

test('loadSourceConfigs：JSON 损坏 → 回默认配置，不抛', async (t) => {
  const filePath = join(tempDir(t), 'sources.json')
  writeFileSync(filePath, '{ not json', 'utf8')

  const configs = await loadSourceConfigs(filePath)

  assert.deepEqual(configs, DEFAULT_SOURCE_CONFIGS, '坏文件应兜底返回 DEFAULT_SOURCE_CONFIGS')
  assert.ok(configs.length >= 2, `兜底应是可用的默认配置而不是空数组，实际 ${configs.length} 条`)
  assert.equal(readFileSync(filePath, 'utf8'), '{ not json', '坏文件不应被删除或改写，留给人工核对')
})
