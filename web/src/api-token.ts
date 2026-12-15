const STORAGE_KEY = 'trend-compass.admin-token'

export class AdminTokenError extends Error {
  constructor(message = '访问口令不正确') {
    super(message)
    this.name = 'AdminTokenError'
  }
}

export function getAdminToken(): string {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setAdminToken(value: string): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, value)
  } catch {
    // SSR / node:test 下没有 localStorage，静默
  }
}

export async function apiFetch(
  input: string,
  init?: RequestInit,
  retry = false
): Promise<Response> {
  // 用 Headers 合并，绝不覆盖调用方已有的 header（Content-Type 等）
  const headers = new Headers(init?.headers)
  const token = getAdminToken()
  if (token) headers.set('x-admin-token', token)

  const res = await fetch(input, { ...init, headers })
  if (res.status !== 401) return res

  if (!retry) {
    const next = globalThis.window?.prompt?.('访问口令不正确，请重新输入', '')
    if (next && next.trim()) {
      setAdminToken(next.trim())
      return apiFetch(input, init, true)
    }
  }
  throw new AdminTokenError()
}
