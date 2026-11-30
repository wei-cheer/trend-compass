import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWatchTermStore } from '../src/modules/watchterm/store.js'

function tempFilePath(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'watchterm-alias-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'watch-terms.json')
}

test('add 带 aliases：trim + 过滤空串后写入，重新读库仍在', (t) => {
  const filePath = tempFilePath(t)
  const store = createWatchTermStore(filePath)

  const created = store.add('率土之滨', 'official', [' 时代版 ', '', '青春版', '   '])

  assert.deepEqual(
    created.aliases,
    ['时代版', '青春版'],
    `aliases 应 trim 并过滤空串，实际 ${JSON.stringify(created.aliases)}`
  )

  // 重新建 store 读同一个文件，验证真的落盘了
  const reopened = createWatchTermStore(filePath).list()
  assert.equal(reopened.length, 1, `重新读库应有 1 条，实际 ${reopened.length}`)
  assert.deepEqual(
    reopened[0].aliases,
    ['时代版', '青春版'],
    `重新读库 aliases 应保持，实际 ${JSON.stringify(reopened[0].aliases)}`
  )
})

test('add 不传 aliases：向后兼容，落成空数组', (t) => {
  const store = createWatchTermStore(tempFilePath(t))

  const created = store.add('率土之滨', 'official')

  assert.deepEqual(
    created.aliases,
    [],
    `不传 aliases 应落成空数组，实际 ${JSON.stringify(created.aliases)}`
  )
})

test('老 JSON 没有 aliases 字段：读进来补 []，词不丢、version 仍是 1', (t) => {
  const filePath = tempFilePath(t)
  const legacy = {
    version: 1,
    terms: [
      {
        id: 'legacy-1',
        text: '率土之滨',
        category: 'official',
        isActive: true,
        createdAt: '2026-11-20T00:00:00.000Z',
      },
    ],
  }
  writeFileSync(filePath, JSON.stringify(legacy, null, 2), 'utf8')

  const terms = createWatchTermStore(filePath).list()

  assert.equal(terms.length, 1, `老数据不应丢词，实际 ${terms.length} 条`)
  assert.equal(terms[0].text, '率土之滨', `老数据 text 应保留，实际 ${terms[0].text}`)
  assert.deepEqual(
    terms[0].aliases,
    [],
    `老数据缺 aliases 应兜底为空数组，实际 ${JSON.stringify(terms[0].aliases)}`
  )

  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as { version?: number }
  assert.equal(parsed.version, 1, `读老数据不应改 version，实际 ${parsed.version}`)
})
