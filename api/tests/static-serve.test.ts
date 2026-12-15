import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldServeSpa } from '../src/modules/static/serve.js'

test('GET / → true', () => {
  assert.equal(shouldServeSpa('GET', '/'), true, '根路径应走 SPA 兜底')
})

test('GET /any/deep/route → true', () => {
  assert.equal(shouldServeSpa('GET', '/any/deep/route'), true, '前端深层路由应走 SPA 兜底')
})

test('GET /api → false', () => {
  assert.equal(shouldServeSpa('GET', '/api'), false, '恰好 /api 不应被 SPA 兜底')
})

test('GET /api/probe/status → false', () => {
  assert.equal(shouldServeSpa('GET', '/api/probe/status'), false, 'API 路径不应被 SPA 兜底')
})

test('POST / → false', () => {
  assert.equal(shouldServeSpa('POST', '/'), false, '非 GET 请求不应被 SPA 兜底')
})
