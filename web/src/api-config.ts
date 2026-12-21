// 空串 = 跟随当前页面地址（相对路径）。dev 由 vite proxy 转发，prod 由 Express 同源提供。
export const API_BASE = ''
export const PROBE_URL = `${API_BASE}/api/probe/status`
export const KEY_EXPAND_URL = `${API_BASE}/api/key-expand`
export const WATCH_TERMS_URL = `${API_BASE}/api/watch-terms`
export const SWEEP_URL = `${API_BASE}/api/sweep`
export const FLARE_URL = `${API_BASE}/api/flare`
export const SOURCES_URL = `${API_BASE}/api/sources`
