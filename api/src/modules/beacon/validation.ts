import type { SourceConfig } from './source-config.js'
import type { Beacon } from './types.js'

export interface ProbeVerdict {
  ok: boolean
  reasons: string[]
}

const DEFAULT_MAX_ITEMS = 10

function isValidUrl(url: string): boolean {
  try {
    new URL(url)
    return true
  } catch {
    return false
  }
}

// 纯函数：不 fetch、不读文件。Step 25 的 AI 生成配置先真抓一次，把结果丢进来判定
export function judgeProbeResult(config: SourceConfig, beacons: Beacon[]): ProbeVerdict {
  if (beacons.length === 0) {
    return { ok: false, reasons: ['一条都没抓到：列表为空'] }
  }

  const reasons: string[] = []
  const maxItems = config.maxItems ?? DEFAULT_MAX_ITEMS

  if (beacons.length > maxItems) {
    reasons.push(`抓到 ${beacons.length} 条，超过上限 ${maxItems} 条`)
  }

  beacons.forEach((beacon, index) => {
    const label = `第 ${index + 1} 条`

    if (!beacon.title || beacon.title.trim() === '') {
      reasons.push(`${label}标题为空`)
    }

    if (!beacon.url || beacon.url.trim() === '') {
      reasons.push(`${label}URL 为空`)
    } else if (!isValidUrl(beacon.url)) {
      reasons.push(`${label}URL 不是合法地址：${beacon.url}`)
    }

    if (!beacon.id || beacon.id.trim() === '') {
      reasons.push(`${label}id 为空`)
    }
  })

  return { ok: reasons.length === 0, reasons }
}
