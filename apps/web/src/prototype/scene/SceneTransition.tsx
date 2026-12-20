/**
 * 简单转场（#369）。
 *
 * 背景/人物切换时的淡入淡出。用 key 触发 CSS 动画，不引入动画库。
 * 转场纯表现，不延迟、不拦截任何经营操作。
 */
import { useEffect, useState } from 'react'

export function SceneTransition({ sceneKey, children }: { sceneKey: string; children: React.ReactNode }) {
  const [shown, setShown] = useState(sceneKey)
  const [fading, setFading] = useState(false)

  useEffect(() => {
    if (sceneKey === shown) return
    setFading(true)
    const timer = window.setTimeout(() => {
      setShown(sceneKey)
      setFading(false)
    }, 140)
    return () => window.clearTimeout(timer)
  }, [sceneKey, shown])

  return <div className={`scene-transition${fading ? ' is-fading' : ''}`}>{children}</div>
}
