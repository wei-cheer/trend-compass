import { useEffect, useState } from 'react'
import { FLARE_URL } from '../api-config'
import type { FlareEvent, FlareFrame } from '../types'

export function useFlare() {
  const [flareEvents, setFlareEvents] = useState<FlareEvent[]>([])
  const [latestFlare, setLatestFlare] = useState<FlareEvent | null>(null)

  // 站内实时急报：SSE 长连接，组件卸载时关闭
  useEffect(() => {
    const source = new EventSource(`${FLARE_URL}/stream`)

    source.onmessage = (raw) => {
      let frame: FlareFrame
      try {
        frame = JSON.parse(raw.data) as FlareFrame
      } catch {
        return
      }

      if (frame.type === 'recent') {
        setFlareEvents(frame.events)
        // 刷新页面后仍有最近一条急报可看
        if (frame.events.length > 0) setLatestFlare(frame.events[0])
        return
      }

      if (frame.type === 'flare') {
        setLatestFlare(frame.event)
        setFlareEvents((prev) => [frame.event, ...prev].slice(0, 10))
      }
    }

    return () => {
      source.close()
    }
  }, [])

  return { latestFlare, flareEvents }
}
