import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildExpandPrompt,
  parseExpandResponse,
  resolveExpandModel,
} from '../src/modules/keyexpand/prompt.js'

// ===== buildExpandPrompt =====
test('buildExpandPrompt：system 必须包含 prompt 全部 6 条要素；user 包含关键词', () => {
  const p = buildExpandPrompt('率土之滨')
  assert.match(p.system, /热点监控系统|关键词扩展/, 'system 应说明身份')
  assert.match(p.system, /5\s*[~\-到]\s*8|5-8|5~8|5 到 8/, 'system 应指定 5~8 条')
  assert.match(p.system, /JSON/, 'system 应要求 JSON 输出')
  assert.match(p.system, /原词|包含.*原词|不要.*原词/, 'system 应要求排除原词')
  assert.match(p.system, /30|字符|长度/, 'system 应限制长度')
  assert.match(p.system, /变体|同义|简称|全称|英文/, 'system 应说明覆盖类型')
  assert.match(p.user, /率土之滨/, 'user 应包含关键词')
})

test('buildExpandPrompt：空串或特殊字符也能返回有效 prompt（不 crash）', () => {
  const p = buildExpandPrompt('')
  assert.ok(p.system.length > 0, '空串关键词也应有 system')
  assert.ok(p.user.length > 0, '空串关键词也应有 user')
})

// ===== resolveExpandModel =====
test('resolveExpandModel：优先级 requested > config > 默认；空白回落', () => {
  assert.equal(
    resolveExpandModel('deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-7B-Instruct'),
    'deepseek-ai/DeepSeek-V3',
    '传了 requested 应优先'
  )
  assert.equal(
    resolveExpandModel(undefined, 'zai-org/GLM-4.6'),
    'zai-org/GLM-4.6',
    '未传应回落 config'
  )
  assert.equal(
    resolveExpandModel(undefined, undefined),
    'Qwen/Qwen2.5-7B-Instruct',
    '两者都无应回落硬编码默认'
  )
  assert.equal(
    resolveExpandModel('   ', 'zai-org/GLM-4.6'),
    'zai-org/GLM-4.6',
    'requested 空白应回落'
  )
})

// ===== parseExpandResponse =====
test('parseExpandResponse：纯 JSON 数组直接解析', () => {
  const r = parseExpandResponse('["率土","STZB","网易率土"]', '率土之滨')
  assert.deepEqual(r, ['率土', 'STZB', '网易率土'])
})

test('parseExpandResponse：带 ```json 代码块包裹也能解析', () => {
  const r = parseExpandResponse('```json\n["率土","STZB"]\n```', '率土之滨')
  assert.deepEqual(r, ['率土', 'STZB'])
})

test('parseExpandResponse：从 content 中提取第一个 [ 到最后一个 ] 之间的子串解析', () => {
  const r = parseExpandResponse('AI 建议：\n["率土","STZB"]\n解释一下', '率土之滨')
  assert.deepEqual(r, ['率土', 'STZB'])
})

test('parseExpandResponse：非法 JSON 返回 null', () => {
  assert.equal(parseExpandResponse('这不是 JSON', 'text'), null)
  assert.equal(parseExpandResponse('', 'text'), null)
})

test('parseExpandResponse：解析成功但全被过滤 → 返回 []（不是 null）', () => {
  // 所有元素都是原词或长度 > 30 或 trim 后为空
  const r = parseExpandResponse('["率土之滨", "  ", "一个超过三十个字符的超长变体abcdefghijklmnopqrstuvwxyz"]', '率土之滨')
  assert.deepEqual(r, [], '解析成功但全过滤 → []')
})

test('parseExpandResponse：[ 与 ] 不存在 → 返回 null', () => {
  assert.equal(parseExpandResponse('no brackets here', 'text'), null)
})

test('parseExpandResponse：解析结果不是数组 → null', () => {
  assert.equal(parseExpandResponse('{"foo":"bar"}', 'text'), null)
  assert.equal(parseExpandResponse('"just a string"', 'text'), null)
})

test('parseExpandResponse：逐个元素过滤规则', () => {
  // 非 string → 丢弃；trim 空 → 丢弃；长度 > 30 → 丢弃；等于原词（大小写不敏感）→ 丢弃
  const content = JSON.stringify([
    '合法变体',
    123,                    // 非 string → 丢
    null,                   // 非 string → 丢
    '   ',                  // trim 空 → 丢
    '率土之滨',             // 等于原词 → 丢
    '率土之滨XYZ',          // 不等于原词，保留
    'abcdefghijklmnopqrstuvwxyz012345', // 31 字符 → 丢
    'STZB',                 // 合法
  ])
  const r = parseExpandResponse(content, '率土之滨')
  assert.deepEqual(r, ['合法变体', '率土之滨XYZ', 'STZB'])
})

test('parseExpandResponse：去重大小写不敏感，保留首次原始写法', () => {
  const content = JSON.stringify(['STZB', 'stzb', '率土', 'STZB'])
  const r = parseExpandResponse(content, '率土之滨')
  // 去重后只保留第一次出现
  assert.deepEqual(r, ['STZB', '率土'])
})

test('parseExpandResponse：截断到最多 8 条', () => {
  const arr = Array.from({ length: 12 }, (_, i) => `变体${i}`)
  const content = JSON.stringify(arr)
  const r = parseExpandResponse(content, '原词')
  assert.equal(r?.length, 8, '超过 8 条应截断')
})

test('parseExpandResponse：排除原词大小写不敏感（拉丁字母真测）', () => {
  // 原词是拉丁字母 STZB，变体里 stzb / Stzb / STZB 各种大小写都应被排除
  const r = parseExpandResponse('["stzb","Stzb","STZB","网易率土"]', 'STZB')
  assert.deepEqual(r, ['网易率土'], 'stzb / Stzb / STZB 都应被排除，只剩网易率土')
})

test('parseExpandResponse：排除原词大小写不敏感（中文场景）', () => {
  const content = JSON.stringify(['STZB', '率土之滨', '率土之滨（手游）'])
  const r = parseExpandResponse(content, '率土之滨')
  // '率土之滨' 被排除；'率土之滨（手游）' 包含原词但不等于原词，保留
  assert.deepEqual(r, ['STZB', '率土之滨（手游）'])
})
