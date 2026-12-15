import { createExpandClient, type ExpandClient } from './client.js'

// §2.6 红阶段直接写完整（没有逻辑可占位）
export let activeExpandClient: ExpandClient = createExpandClient()

export function setExpandClient(client: ExpandClient): void {
  activeExpandClient = client
}
