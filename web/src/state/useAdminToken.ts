import { getAdminToken, setAdminToken } from '../api-token'

export function useAdminToken() {
  function handleAdminToken() {
    const current = getAdminToken()
    const next = window.prompt('设置访问口令（留空表示不发送）', current)
    if (next !== null) setAdminToken(next.trim())
  }

  return { handleAdminToken }
}
