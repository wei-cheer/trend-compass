import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditClient } from '../src/modules/beaconaudit/client.js'

function makeClient(fetchFn: typeof fetch) {
  return createAuditClient({
    fetchFn,
    getConfig: () => ({ apiKey: 'test-key', baseUrl: 'https://fake', model: 'fake-model' }),
  })
}

test('正常 AI 返回带 importance + relevance → audit() 结果透传且 degraded=false', async () => {
  const fakeFetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [
        {
          message: {
            content:
              '{"isReal":true,"reason":"与关键词直接相关","importance":"high","relevance":92}',
          },
        },
      ],
    }),
  })) as unknown as typeof fetch

  const client = makeClient(fakeFetch)
  const result = await client.audit('热点标题', ['关键词'])

  assert.equal(result.isReal, true)
  assert.equal(result.reason, '与关键词直接相关')
  assert.equal(result.importance, 'high', 'importance 应透传')
  assert.equal(result.relevance, 92, 'relevance 应透传')
  assert.equal(result.degraded, false)

  const keys = Object.keys(result)
  assert.ok(keys.includes('importance'), '返回对象必须真有 importance 键')
  assert.ok(keys.includes('relevance'), '返回对象必须真有 relevance 键')
})

test('AI 返回 importance 非法或 relevance 超范围 → audit() 结果不带这两个键，但不降级', async () => {
  const fakeFetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [
        {
          message: {
            content:
              '{"isReal":true,"reason":"相关","importance":"critical","relevance":150}',
          },
        },
      ],
    }),
  })) as unknown as typeof fetch

  const client = makeClient(fakeFetch)
  const result = await client.audit('热点标题', ['关键词'])

  assert.equal(result.degraded, false, '非法新字段不应导致整体降级')
  assert.ok(!('importance' in result), '非法 importance 不应出现在 result 上')
  assert.ok(!('relevance' in result), '超范围 relevance 不应出现在 result 上')
})

test('降级路径（无 key / 401 / fetch 抛错 / 非法 JSON）→ result 只有 3 字段，不带 importance / relevance', async () => {
  const degradedCalls: Array<Record<string, unknown>> = [
    {
      name: '无 key',
      client: createAuditClient({
        fetchFn: (async () => ({ ok: true, status: 200, json: async () => ({}) }) as unknown as Response) as unknown as typeof fetch,
        getConfig: () => ({ apiKey: '', baseUrl: 'https://fake', model: 'fake' }),
      }),
    },
    {
      name: '401',
      client: createAuditClient({
        fetchFn: (async () => ({ ok: false, status: 401, json: async () => ({}) }) as unknown as Response) as unknown as typeof fetch,
        getConfig: () => ({ apiKey: 'k', baseUrl: 'https://fake', model: 'fake' }),
      }),
    },
    {
      name: 'fetch 抛错',
      client: createAuditClient({
        fetchFn: (async () => {
          throw new Error('network')
        }) as unknown as typeof fetch,
        getConfig: () => ({ apiKey: 'k', baseUrl: 'https://fake', model: 'fake' }),
      }),
    },
    {
      name: '非法 JSON',
      client: createAuditClient({
        fetchFn: (async () => ({
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: 'not json' } }] }),
        }) as unknown as Response) as unknown as typeof fetch,
        getConfig: () => ({ apiKey: 'k', baseUrl: 'https://fake', model: 'fake' }),
      }),
    },
  ]

  for (const { name, client } of degradedCalls) {
    const result = await client.audit('t', ['k'])
    assert.equal(result.degraded, true, `${name} 应降级`)
    assert.equal(result.isReal, false, `${name} 降级时 isReal 应为 false`)
    assert.ok(!('importance' in result), `${name} 降级结果不应有 importance`)
    assert.ok(!('relevance' in result), `${name} 降级结果不应有 relevance`)
    assert.ok(result.reason.length > 0, `${name} 降级应带理由`)
  }
})

test('AI 只返回 isReal + reason（缺新字段）→ 仍视为正常调用，结果只有 3 字段', async () => {
  const fakeFetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [
        {
          message: { content: '{"isReal":false,"reason":"标题党"}' },
        },
      ],
    }),
  })) as unknown as typeof fetch

  const client = makeClient(fakeFetch)
  const result = await client.audit('热点标题', ['关键词'])

  assert.equal(result.degraded, false, '模型漏输出新字段不应整体降级')
  assert.equal(result.isReal, false)
  assert.equal(result.reason, '标题党')
  assert.ok(!('importance' in result), '缺 importance 不应出现')
  assert.ok(!('relevance' in result), '缺 relevance 不应出现')
})
