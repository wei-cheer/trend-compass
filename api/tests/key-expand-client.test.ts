import test from 'node:test'
import assert from 'node:assert/strict'
import { createExpandClient } from '../src/modules/keyexpand/client.js'

test('正常路径：fetch 200 + parseExpandResponse 成功（5 个变体），degraded=false', async () => {
  const fakeFetch = (async (_url: string, init?: { body?: string }) => {
    // 验证请求参数
    const parsed = JSON.parse(init?.body ?? '{}') as Record<string, unknown>
    assert.equal(parsed.temperature, 0.6, 'temperature 必须是 0.6')
    assert.equal(parsed.max_tokens, 400, 'max_tokens 应为 400')
    assert.ok(Array.isArray(parsed.messages), '应有 messages 数组')
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '["率土","STZB","网易率土","率土手游","率土新赛季"]' } }],
      }),
    } as unknown as Response
  }) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'fake-model' }),
  })

  const result = await client.expand('率土之滨')
  assert.equal(result.degraded, false, '正常调用不应降级')
  assert.equal(result.variants.length, 5, '应返回 5 个变体')
  assert.deepEqual(result.variants, ['率土', 'STZB', '网易率土', '率土手游', '率土新赛季'])
})

test('没配 apiKey：不发请求、直接返回 degraded=true', async () => {
  let called = 0
  const fakeFetch = (async () => {
    called += 1
    return { ok: true, status: 200, json: async () => ({}) } as unknown as Response
  }) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: '', baseUrl: 'https://fake', model: 'fake-model' }),
  })

  const result = await client.expand('test')
  assert.equal(result.degraded, true, '没配 key 应降级')
  assert.equal(result.variants.length, 0, '降级时 variants 应为空')
  assert.equal(called, 0, '没配 key 时不应发请求')
})

test('响应非 2xx（401）：降级', async () => {
  const fakeFetch = (async () => ({
    ok: false,
    status: 401,
    json: async () => ({}),
  }) as unknown as Response) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'fake-model' }),
  })

  const result = await client.expand('test')
  assert.equal(result.degraded, true, '401 应降级')
  assert.equal(result.variants.length, 0)
})

test('parseExpandResponse 返回 null（非法 JSON）：降级', async () => {
  const fakeFetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: '这不是 JSON' } }],
    }),
  }) as unknown as Response) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'fake-model' }),
  })

  const result = await client.expand('test')
  assert.equal(result.degraded, true, '解析失败应降级')
  assert.equal(result.variants.length, 0)
})

test('parseExpandResponse 返回 []（解析成功但无可用变体）：不降级', async () => {
  const fakeFetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: '["test"]' } }], // 只有原词，解析后全过滤
    }),
  }) as unknown as Response) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'fake-model' }),
  })

  // 注意：原词是 "test"，AI 返回的 ['test'] 会被 parseExpandResponse 过滤掉
  // 所以最终 variants=[]，但 degraded=false
  const result = await client.expand('test')
  assert.equal(result.degraded, false, '解析成功但无可用变体不应降级')
  assert.equal(result.variants.length, 0)
})

test('fetch 抛异常：降级', async () => {
  const fakeFetch = (async () => {
    throw new Error('network down')
  }) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'fake-model' }),
  })

  const result = await client.expand('test')
  assert.equal(result.degraded, true, 'fetch 抛错应降级')
  assert.equal(result.variants.length, 0)
})

test('传入 model 参数：应进入请求体（动态切换）', async () => {
  const bodies: Array<Record<string, unknown>> = []
  const fakeFetch = (async (_url: string, init?: { body?: string }) => {
    bodies.push(JSON.parse(init?.body ?? '{}') as Record<string, unknown>)
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '["A","B"]' } }],
      }),
    } as unknown as Response
  }) as unknown as typeof fetch

  const client = createExpandClient({
    fetchFn: fakeFetch,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'default-model' }),
  })

  await client.expand('test', 'custom-model-x')
  assert.equal(bodies[0]?.model, 'custom-model-x', '请求体 model 应为传入值')
})
