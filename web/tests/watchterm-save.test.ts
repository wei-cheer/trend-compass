import test from 'node:test'
import assert from 'node:assert/strict'
import { decideAddResult } from '../src/watchterm-save.js'

test('decideAddResult：201（或任意 2xx）→ created', () => {
  assert.deepEqual(decideAddResult(201, undefined), { type: 'created' })
  assert.deepEqual(decideAddResult(200, 'any'), { type: 'created' })
  assert.deepEqual(decideAddResult(204, ''), { type: 'created' })
})

test('decideAddResult：409 + existingTermId 有值 → conflict', () => {
  assert.deepEqual(
    decideAddResult(409, 'uuid-123'),
    { type: 'conflict', termId: 'uuid-123' }
  )
  assert.deepEqual(
    decideAddResult(409, 'abc'),
    { type: 'conflict', termId: 'abc' }
  )
})

test('decideAddResult：409 + existingTermId 空串 → error（特殊消息）', () => {
  const r = decideAddResult(409, '')
  assert.equal(r.type, 'error')
  assert.match(r.message, /已存在.*没找到/)
  assert.ok(!('termId' in r), 'error 分支不应带 termId 键')
})

test('decideAddResult：409 + existingTermId undefined → error（同特殊消息）', () => {
  const r = decideAddResult(409, undefined)
  assert.equal(r.type, 'error')
  assert.match(r.message, /已存在.*没找到/)
  assert.ok(!('termId' in r), 'error 分支不应带 termId 键')
})

test('decideAddResult：其它状态码（非 2xx / 非 409）→ error 含"添加失败"', () => {
  for (const s of [400, 422, 500, 502, 0]) {
    const r = decideAddResult(s, 'any')
    assert.equal(r.type, 'error', `状态码 ${s} 应走 error`)
    assert.match(r.message, /添加失败/)
  }
})

test('decideAddResult：先判 409 再判 2xx 边界 — 409 不在 2xx 区间内，顺序不影响结果但应正确处理', () => {
  // 这两条状态码不重叠，先判谁都不影响，但语义上 409 是独立分支
  assert.deepEqual(decideAddResult(409, 'id'), { type: 'conflict', termId: 'id' })
  assert.deepEqual(decideAddResult(201, 'id'), { type: 'created' })
})
