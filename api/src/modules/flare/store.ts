import { createFlareHub } from './hub.js'
import type { FlareHub } from './hub.js'

// 与 watchterm/store.ts 同构：可替换实例，router 每次请求读 live binding
export let activeFlareHub: FlareHub = createFlareHub()

export function setFlareHub(hub: FlareHub): void {
  activeFlareHub = hub
}
