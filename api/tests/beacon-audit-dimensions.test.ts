import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAuditPrompt,
  parseAuditResponse,
} from '../src/modules/beaconaudit/prompt.js'

const IMPORTANCE_VALUES = ['urgent', 'high', 'medium', 'low'] as const

test('buildAuditPrompt system 要明确给出 importance 四档 + relevance 0-100 的约束', () => {
  const { system } = buildAuditPrompt('OpenAI 新模型', ['AI'])

  assert.match(system, /importance/, 'system 应提到 importance 字段')
  assert.match(system, /urgent|high|medium|low/, 'system 应说明 importance 四档')
  assert.match(system, /relevance/, 'system 应提到 relevance 字段')
  assert.match(system, /0[^\n]*100|0-100/, 'system 应说明 relevance 是 0-100 的数字')
})

test('parseAuditResponse：importance 四档全接受，返回对象必须带 importance 键（不是 undefined）', () => {
  for (const level of IMPORTANCE_VALUES) {
    const parsed = parseAuditResponse(
      `{"isReal":true,"reason":"相关","importance":"${level}","relevance":85}`
    )
    assert.ok(parsed, `${level} 应能被解析`)
    assert.equal(parsed!.importance, level, `${level} 应精确透传`)
    assert.equal(parsed!.relevance, 85, 'relevance 应精确透传')
    assert.ok(Object.hasOwn(parsed!, 'importance'), '返回对象必须真的有 importance 键，不是 undefined')
    assert.ok(Object.hasOwn(parsed!, 'relevance'), '返回对象必须真的有 relevance 键，不是 undefined')
  }
})

test('parseAuditResponse：relevance 边界 0 / 100 接受；超范围或非整数忽略', () => {
  assert.equal(
    parseAuditResponse('{"isReal":true,"reason":"","importance":"high","relevance":0}')?.relevance,
    0,
    '0 应被接受'
  )
  assert.equal(
    parseAuditResponse('{"isReal":true,"reason":"","importance":"high","relevance":100}')?.relevance,
    100,
    '100 应被接受'
  )

  // relevance 非法 → 不加键
  const outOfRange = parseAuditResponse(
    '{"isReal":true,"reason":"","importance":"high","relevance":101}'
  )!
  assert.equal(Object.hasOwn(outOfRange, 'relevance'), false, '超范围 relevance 不应加键')
  assert.equal(outOfRange.importance, 'high', '同对象里合法的 importance 仍应加')

  const negative = parseAuditResponse(
    '{"isReal":true,"reason":"","importance":"medium","relevance":-1}'
  )!
  assert.equal(Object.hasOwn(negative, 'relevance'), false, '负数 relevance 不应加键')

  const nonInt = parseAuditResponse(
    '{"isReal":true,"reason":"","importance":"medium","relevance":85.5}'
  )!
  // 85.5 不是整数 → 不加键（用 Number.isInteger 或类似）
  assert.equal(Object.hasOwn(nonInt, 'relevance'), false, '非整数 relevance 不应加键')
})

test('parseAuditResponse：importance 非法值忽略（只接受四档之一）', () => {
  const bogus = parseAuditResponse(
    '{"isReal":true,"reason":"","importance":"critical","relevance":70}'
  )!
  assert.equal(Object.hasOwn(bogus, 'importance'), false, '"critical" 不在四档里不应加键')
  assert.equal(bogus.relevance, 70, '同对象里合法的 relevance 仍应加')

  const num = parseAuditResponse(
    '{"isReal":true,"reason":"","importance":3}'
  )!
  assert.equal(Object.hasOwn(num, 'importance'), false, 'importance 不是字符串不应加键')
})

test('parseAuditResponse：缺 importance / relevance 就不加键，只返回 3 键；旧格式不降级为 null', () => {
  const oldOnly = parseAuditResponse('{"isReal":true,"reason":"相关"}')
  assert.ok(oldOnly, '只含 isReal/reason 不应返回 null')
  assert.deepEqual(
    oldOnly,
    { isReal: true, reason: '相关' },
    '缺新字段时返回对象应只有 isReal/reason 两个键，没 undefined 占位'
  )
  assert.equal(Object.keys(oldOnly!).length, 2, '键数应严格等于 2')

  const partial = parseAuditResponse(
    '{"isReal":false,"reason":"标题党","relevance":40}'
  )!
  assert.equal(partial.relevance, 40, '只带 relevance 仍应加')
  assert.equal(Object.hasOwn(partial, 'importance'), false, '没 importance 就不加键')
  assert.equal(Object.keys(partial).length, 3, 'isReal/reason/relevance 共 3 键')
})
