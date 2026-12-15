import test from 'node:test'
import assert from 'node:assert/strict'
import type { Request, Response } from 'express'
import { createTokenGuard } from '../src/modules/auth/token-guard.js'

type Context = {
  req: Request
  res: Response
  next: () => void
  state: {
    nextCalled: boolean
    statusCode: number | null
    body: unknown
  }
}

function makeContext(path: string, method: string, tokenHeader?: string): Context {
  const headers: Record<string, string | undefined> = {
    'x-admin-token': tokenHeader,
  }
  const req = {
    path,
    method,
    get: (key: string) => headers[key.toLowerCase()],
  } as unknown as Request

  const state: Context['state'] = {
    nextCalled: false,
    statusCode: null,
    body: undefined,
  }

  const res = {
    status(code: number) {
      state.statusCode = code
      return {
        json(body: unknown) {
          state.body = body
        },
      }
    },
  } as unknown as Response

  const next = () => {
    state.nextCalled = true
  }

  return { req, res, next, state }
}

test('createTokenGuard(undefined) + POST 无 header → 放行', () => {
  const guard = createTokenGuard(undefined)
  const { req, res, next, state } = makeContext('/api/watch-terms', 'POST')
  guard(req, res, next)
  assert.equal(state.nextCalled, true, '未配置口令时应直接 next()')
})

test("createTokenGuard('') + POST 无 header → 放行", () => {
  const guard = createTokenGuard('')
  const { req, res, next, state } = makeContext('/api/watch-terms', 'POST')
  guard(req, res, next)
  assert.equal(state.nextCalled, true, '口令为空串时应直接 next()')
})

test('createTokenGuard(secret) + GET /api/probe/status → 放行', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/probe/status', 'GET')
  guard(req, res, next)
  assert.equal(state.nextCalled, true, 'GET 读接口不应被口令拦截')
})

test('createTokenGuard(secret) + POST 无 header → 401 { error: unauthorized }', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms', 'POST')
  guard(req, res, next)
  assert.equal(state.nextCalled, false, '缺 header 时不应放行')
  assert.equal(state.statusCode, 401, '缺 header 时应返回 401')
  assert.deepEqual(state.body, { error: 'unauthorized' }, '返回体应为 { error: unauthorized }')
})

test('createTokenGuard(secret) + POST header wrong → 401', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms', 'POST', 'wrong')
  guard(req, res, next)
  assert.equal(state.nextCalled, false, '口令不正确时不应放行')
  assert.equal(state.statusCode, 401, '口令不正确时应返回 401')
})

test("createTokenGuard(secret) + POST header 'secreT'（等长但错）→ 401 且 next 未调用", () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms', 'POST', 'secreT')
  guard(req, res, next)
  assert.equal(state.nextCalled, false, '等长但错误的口令不应放行')
  assert.equal(state.statusCode, 401, '等长但错误的口令应返回 401')
})

test('createTokenGuard(secret) + POST header secret → 放行', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms', 'POST', 'secret')
  guard(req, res, next)
  assert.equal(state.nextCalled, true, '口令正确时应 next()')
})

test('createTokenGuard(secret) + POST /assets/index.js（非 api 路径）→ 放行', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/assets/index.js', 'POST')
  guard(req, res, next)
  assert.equal(state.nextCalled, true, '非 /api 路径不应被口令拦截')
})

test('createTokenGuard(secret) + OPTIONS /api/watch-terms → 放行', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms', 'OPTIONS')
  guard(req, res, next)
  assert.equal(state.nextCalled, true, 'OPTIONS 预检不应被口令拦截')
})

test('createTokenGuard(secret) + PATCH /api/watch-terms/:id → 401', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms/abc', 'PATCH')
  guard(req, res, next)
  assert.equal(state.nextCalled, false, 'PATCH 写接口不应放行')
  assert.equal(state.statusCode, 401, 'PATCH 缺 header 应返回 401')
})

test('createTokenGuard(secret) + DELETE /api/watch-terms/:id → 401', () => {
  const guard = createTokenGuard('secret')
  const { req, res, next, state } = makeContext('/api/watch-terms/abc', 'DELETE')
  guard(req, res, next)
  assert.equal(state.nextCalled, false, 'DELETE 写接口不应放行')
  assert.equal(state.statusCode, 401, 'DELETE 缺 header 应返回 401')
})
