import { useEffect, useState } from 'react'
import { PROBE_URL } from '../api-config'
import { apiFetch } from '../api-token'
import type { ProbeState } from '../types'

export function useProbe() {
  const [probe, setProbe] = useState<ProbeState>('loading')

  useEffect(() => {
    let cancelled = false

    apiFetch(PROBE_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: { state?: string }) => {
        if (cancelled) return
        setProbe(data.state === 'online' ? 'online' : 'unreachable')
      })
      .catch(() => {
        if (cancelled) return
        setProbe('unreachable')
      })

    return () => {
      cancelled = true
    }
  }, [])

  return { probe }
}
