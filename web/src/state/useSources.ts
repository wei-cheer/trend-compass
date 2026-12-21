import { useEffect, useState } from 'react'
import { SOURCES_URL } from '../api-config'
import { apiFetch } from '../api-token'
import type { SourceConfig, SourceTestResult } from '../types'

export function useSources() {
  const [sources, setSources] = useState<SourceConfig[]>([])
  const [sourcesFailed, setSourcesFailed] = useState(false)
  const [testResults, setTestResults] = useState<Record<string, SourceTestResult>>({})
  const [testingId, setTestingId] = useState<string | null>(null)

  async function loadSources() {
    try {
      const res = await apiFetch(SOURCES_URL)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { sources?: SourceConfig[] }
      setSources(Array.isArray(data.sources) ? data.sources : [])
      setSourcesFailed(false)
    } catch {
      setSourcesFailed(true)
    }
  }

  useEffect(() => {
    void loadSources()
  }, [])

  async function handleToggle(id: string) {
    const current = sources.find((source) => source.id === id)
    if (!current) return

    await apiFetch(`${SOURCES_URL}/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !current.enabled }),
    })
    await loadSources()
  }

  async function handleRemove(id: string) {
    await apiFetch(`${SOURCES_URL}/${id}`, { method: 'DELETE' })
    setTestResults((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    await loadSources()
  }

  // 试抓：请求失败也落一条失败结果，让列表能显示原因而不是静默
  async function handleTest(id: string) {
    setTestingId(id)
    try {
      const res = await apiFetch(`${SOURCES_URL}/${id}/test`, { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as SourceTestResult
      setTestResults((prev) => ({ ...prev, [id]: data }))
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: false, count: 0, sample: [], reasons: ['试抓请求失败'] },
      }))
    } finally {
      setTestingId(null)
    }
  }

  return { sources, sourcesFailed, testResults, testingId, handleToggle, handleRemove, handleTest }
}
