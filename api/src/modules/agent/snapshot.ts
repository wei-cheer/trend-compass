import { activeFileStore, activeMemoryStore, getSweepMode } from '../sweep/store.js'
import type { SweepSnapshot } from '../sweep/types.js'

// 与 /api/sweep/latest 同逻辑：切换模式不迁移数据，看到的是当前模式对应的那一份
export function readLatestSnapshot(): SweepSnapshot | null {
  const mode = getSweepMode()

  if (mode === 'memory') return activeMemoryStore.getLatest()

  if (mode === 'file') {
    const history = activeFileStore.list()
    return history[history.length - 1] ?? null
  }

  return activeMemoryStore.getLatest()
}
