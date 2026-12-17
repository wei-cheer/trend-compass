import { useEffect, useState } from 'react'
import { DEFAULT_VIEW, resolveView } from '../views'
import type { CompassView } from '../views'

// 当前视图：URL hash 是唯一真源，组件不主动改写 URL
export function useActiveView(): CompassView {
  // SSR / node --test 没有 window，必须走默认视图
  const [view, setView] = useState<CompassView>(() =>
    typeof window === 'undefined' ? DEFAULT_VIEW : resolveView(window.location.hash)
  )

  useEffect(() => {
    const sync = () => setView(resolveView(window.location.hash))

    sync()
    window.addEventListener('hashchange', sync)

    return () => {
      window.removeEventListener('hashchange', sync)
    }
  }, [])

  // 切视图回到顶部，避免在长列表底部切到短视图时看到空白
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view])

  return view
}
