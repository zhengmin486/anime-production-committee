import { useLayoutEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { fmt, shell, ui } from '../copy'
import type { TutorialStepKey } from './tutorial'

type Rect = { top: number; left: number; width: number; height: number }

/* 只指一个目标：聚光挖空目标、箭头气泡贴着它；找不到目标就退回屏幕中央。 */
export function TutorialCoach({ step, index, total, targets, primary, onNext, onSkip, onDismiss, suggestion }: {
  step: TutorialStepKey
  index: number
  total: number
  targets: string[]
  primary: 'next' | 'acknowledge' | 'dismiss' | null
  onNext: () => void
  onSkip: () => void
  onDismiss: () => void
  /* #263 轻松开始：给一条可直接采用的推荐安排；玩家点「采用」才真正调用核心命令。 */
  suggestion?: { names: string; detail: string; onAccept: () => void } | null
}) {
  const selectorKey = targets.join('|')
  const [rect, setRect] = useState<Rect | null>(null)
  const [viewport, setViewport] = useState({ width: 1024, height: 768 })

  useLayoutEffect(() => {
    let frame = 0
    let attempts = 0
    const measure = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight })
      let element: Element | null = null
      for (const selector of selectorKey ? selectorKey.split('|') : []) {
        element = document.querySelector(selector)
        if (element) break
      }
      if (!element) { setRect(null); return false }
      const box = element.getBoundingClientRect()
      if (box.width === 0 && box.height === 0) { setRect(null); return false }
      setRect({ top: box.top, left: box.left, width: box.width, height: box.height })
      return true
    }
    const tick = () => {
      if (measure() || attempts >= 40) return
      attempts += 1
      frame = requestAnimationFrame(tick)
    }
    tick()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [selectorKey])

  const copy = shell.tutorial.steps[step]
  const width = 336
  const below = rect ? rect.top + rect.height + 16 + 190 < viewport.height : false
  const left = rect ? Math.min(Math.max(rect.left + rect.width / 2 - width / 2, 12), Math.max(12, viewport.width - width - 12)) : 0
  const bubbleStyle: CSSProperties = rect
    ? { left, top: below ? rect.top + rect.height + 14 : rect.top - 14, transform: below ? undefined : 'translateY(-100%)' }
    : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  const arrowX = rect ? Math.min(Math.max(rect.left + rect.width / 2 - left, 24), width - 24) : 0
  const canSkip = step !== 'deliver' && step !== 'result'

  return createPortal(<div className="tutorial-layer" role="region" aria-label={shell.tutorial.aria}>
    {rect && <div className="tutorial-spot" style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 }} />}
    <section className={`tutorial-coach${rect ? below ? ' is-below' : ' is-above' : ' is-centered'}`} style={{ width, ...bubbleStyle }}>
      {rect && <span className="tutorial-arrow" style={{ left: arrowX }} />}
      <header className="tutorial-head">
        <span>{shell.tutorial.kicker}</span>
        <b>{fmt(shell.tutorial.progress, { done: Math.min(index + 1, total), total })}</b>
      </header>
      <h3>{copy.title}</h3>
      <p>{copy.body}</p>
      {suggestion && <div className="tutorial-recommend">
        <p>{fmt(shell.tutorial.recommendLead, { names: suggestion.names })}</p>
        <p className="tutorial-recommend-note">{suggestion.detail}</p>
      </div>}
      <div className="tutorial-actions">
        {suggestion && <button className="button" onClick={suggestion.onAccept}>{shell.tutorial.recommendApply}</button>}
        {canSkip && <button className="text-button" onClick={onSkip}>{shell.tutorial.skip}</button>}
        {primary === 'next' && <button className="button primary" onClick={onNext}>{step === 'project' ? shell.tutorial.startAnyway : shell.tutorial.next}</button>}
        {primary === 'acknowledge' && <button className="button primary" onClick={onNext}>{ui.closeTip}</button>}
        {primary === 'dismiss' && <button className="button primary" onClick={onDismiss}>{ui.closeTip}</button>}
      </div>
    </section>
  </div>, document.body)
}
