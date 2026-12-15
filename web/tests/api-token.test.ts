import test from 'node:test'
import assert from 'node:assert/strict'
import { AdminTokenError, apiFetch, getAdminToken, setAdminToken } from '../src/api-token.js'

function installStorage(): Map<string, string> {
  const store = new Map<string, string>()
  ;(globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  }
  return store
}

test('setAdminToken/getAdminToken 往返', () => {
  installStorage()
  setAdminToken('abc')
  assert.equal(getAdminToken(), 'abc', 'set 后 get 应拿到同一个口令')
})

test('localStorage 缺失时 get/set 都不抛', () => {
  const original = (globalThis as any).localStorage
  delete (globalThis as any).localStorage
  try {
    assert.doesNotThrow(() => setAdminToken('x'), '无 localStorage 时 set 不应抛')
    assert.doesNotThrow(() => getAdminToken(), '无 localStorage 时 get 不应抛')
  } finally {
    ;(globalThis as any).localStorage = original
  }
})

test('apiFetch 请求头带上 x-admin-token', async () => {
  installStorage()
  setAdminToken('abc')

  const captured: { url: string; init?: RequestInit }[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(input), init })
    return new Response('ok', { status: 200 })
  }) as typeof fetch

  try {
    await apiFetch('/api/sweep/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(captured.length, 1, '应只发一次请求')
  assert.equal(captured[0].init?.method, 'POST', '应保留调用方的 method')
  const headers = new Headers(captured[0].init?.headers)
  assert.equal(headers.get('content-type'), 'application/json', '不应覆盖调用方已有的 Content-Type')
  assert.equal(headers.get('x-admin-token'), 'abc', '请求头应带当前口令')
})

test('401 后弹窗输入新口令并重试一次', async () => {
  installStorage()
  setAdminToken('abc')

  const sentTokens: (string | null)[] = []
  let call = 0
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    sentTokens.push(new Headers(init?.headers).get('x-admin-token'))
    call += 1
    return new Response('', { status: call === 1 ? 401 : 200 })
  }) as typeof fetch

  const originalWindow = (globalThis as any).window
  ;(globalThis as any).window = { prompt: () => 'newtoken' }

  try {
    const res = await apiFetch('/api/sweep/run', { method: 'POST' })
    assert.equal(res.status, 200, '重试成功后应返回 200')
  } finally {
    globalThis.fetch = originalFetch
    ;(globalThis as any).window = originalWindow
  }

  assert.equal(sentTokens.length, 2, '401 后应重试一次')
  assert.equal(sentTokens[1], 'newtoken', '重试请求应带弹窗输入的新口令')
})

test('两次 401 → 抛 AdminTokenError', async () => {
  installStorage()
  setAdminToken('abc')

  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => new Response('', { status: 401 })) as typeof fetch

  const originalWindow = (globalThis as any).window
  ;(globalThis as any).window = { prompt: () => 'stillwrong' }

  try {
    await assert.rejects(
      () => apiFetch('/api/sweep/run', { method: 'POST' }),
      (err: unknown) => err instanceof AdminTokenError,
      '重试仍 401 时应抛 AdminTokenError'
    )
  } finally {
    globalThis.fetch = originalFetch
    ;(globalThis as any).window = originalWindow
  }
})
