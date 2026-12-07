import React from 'react'

/**
 * Step 21：相关度阈值滤除提示
 * 只在 filtered > 0 时渲染，避免"全被滤掉"看起来像"没命中"。
 */
export function SweepFilteredHint({ filtered }: { filtered?: number }) {
  const n = filtered ?? 0
  if (n <= 0) return null
  return (
    <span className="sweep-panel__filtered">已按相关度滤除 {n} 条</span>
  )
}

export default SweepFilteredHint
