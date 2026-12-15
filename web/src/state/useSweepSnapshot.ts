import { useEffect, useState } from 'react'
import { SWEEP_URL } from '../api-config'
import { apiFetch } from '../api-token'
import { CUSTOM_MODEL, MODEL_PRESETS } from '../constants'
import type { Beacon, BeaconAudit, SweepMode, SweepSnapshot } from '../types'

export function useSweepSnapshot() {
  const [beacons, setBeacons] = useState<Beacon[] | null>(null)
  const [snapshotFailed, setSnapshotFailed] = useState(false)
  const [matchTags, setMatchTags] = useState<Record<string, string[]>>({})
  const [audits, setAudits] = useState<Record<string, BeaconAudit>>({})
  const [auditModel, setAuditModel] = useState('')
  const [selectedModel, setSelectedModel] = useState(MODEL_PRESETS[0].value)
  const [customModel, setCustomModel] = useState('')
  const [sweepMode, setSweepMode] = useState<SweepMode>('memory')
  const [lastSweptAt, setLastSweptAt] = useState('')
  const [historyCount, setHistoryCount] = useState(0)
  const [sweeping, setSweeping] = useState(false)
  const [filteredCount, setFilteredCount] = useState(0)

  // 单一数据源：只读巡检快照（抓取/匹配/审核由后端定时跑好）
  async function loadSweep() {
    try {
      const res = await apiFetch(`${SWEEP_URL}/latest`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as {
        mode?: SweepMode
        latest?: SweepSnapshot | null
        history?: SweepSnapshot[]
      }

      setSweepMode(data.mode ?? 'memory')
      setHistoryCount(Array.isArray(data.history) ? data.history.length : 0)
      setSnapshotFailed(false)

      const latest = data.latest ?? null
      if (!latest) {
        setBeacons([])
        setMatchTags({})
        setAudits({})
        setAuditModel('')
        setLastSweptAt('')
        return
      }

      setBeacons(Array.isArray(latest.beacons) ? latest.beacons : [])

      const tags: Record<string, string[]> = {}
      for (const match of latest.matches ?? []) {
        if (match.matchedTerms.length > 0) tags[match.beaconId] = match.matchedTerms
      }
      setMatchTags(tags)

      const auditMap: Record<string, BeaconAudit> = {}
      for (const audit of latest.audits ?? []) auditMap[audit.beaconId] = audit
      setAudits(auditMap)
      setAuditModel(latest.model ?? '')
      setLastSweptAt(latest.sweptAt ?? '')
      // Step 21: 相关度滤除计数；老快照没有 filtered 字段按 0 处理
      setFilteredCount(typeof latest.filtered === 'number' ? latest.filtered : 0)
    } catch {
      setSnapshotFailed(true)
      setBeacons([])
    }
  }

  useEffect(() => {
    void loadSweep()
  }, [])

  // 手动巡检 / 换模型重巡：跑完统一回读快照；409 表示正在跑，静默
  async function runSweep(model?: string) {
    setSweeping(true)
    try {
      const res = await apiFetch(`${SWEEP_URL}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(model ? { model } : {}),
      })
      if (res.status !== 409 && !res.ok) throw new Error(`HTTP ${res.status}`)
    } catch {
      // 失败静默，保留上一份快照
    } finally {
      setSweeping(false)
      await loadSweep()
    }
  }

  // 热切换存储模式：切换后按新模式回读
  async function handleModeChange(mode: SweepMode) {
    setSweepMode(mode)
    try {
      const res = await apiFetch(`${SWEEP_URL}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch {
      // 失败静默
    }
    await loadSweep()
  }

  function currentModelArg(): string | undefined {
    return selectedModel === CUSTOM_MODEL ? customModel.trim() || undefined : selectedModel
  }

  function handleModelChange(value: string) {
    setSelectedModel(value)
    if (value !== CUSTOM_MODEL) void runSweep(value)
  }

  return {
    beacons,
    snapshotFailed,
    matchTags,
    audits,
    auditModel,
    sweepMode,
    lastSweptAt,
    historyCount,
    sweeping,
    filteredCount,
    selectedModel,
    customModel,
    setCustomModel,
    runSweep,
    handleModeChange,
    currentModelArg,
    handleModelChange,
  }
}
