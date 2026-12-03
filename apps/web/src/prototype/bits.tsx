import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { markNames, riskNames } from '../copy'
import type { Mark, RiskLevel } from './model'

/* 数值变化时短暂高亮：让「这一周真的变了」有可见的确认。首屏不闪。 */
export function Ticker({ value, children }: { value: number; children: ReactNode }) {
  const previous = useRef(value)
  const [ticked, setTicked] = useState(false)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    setTicked(true)
    const timer = window.setTimeout(() => setTicked(false), 700)
    return () => window.clearTimeout(timer)
  }, [value])
  return <span className={`ticker${ticked ? ' is-ticked' : ''}`}>{children}</span>
}

export function Marks({ marks }: { marks: Mark[] }) {
  return <span className="proto-marks">{marks.map((mark) => <span key={mark} className={`mark mark-${mark}`}>{markNames[mark]}</span>)}</span>
}

export function RiskTag({ level, label }: { level: RiskLevel; label?: string }) {
  return <span className={`risk risk-${level}`}>{label ?? riskNames[level]}</span>
}

export function Bar({ value, max = 100, tone }: { value: number; max?: number; tone?: 'lead' | 'behind' | 'neutral' }) {
  return <progress className={`proto-bar${tone ? ` proto-bar-${tone}` : ''}`} value={Math.round((value / max) * 100)} max={100} />
}

export function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return <div className="proto-stat"><dt>{label}</dt><dd className={strong ? 'stat-strong' : undefined}>{value}</dd>{hint && <p className="stat-hint">{hint}</p>}</div>
}

export function Panel({ eyebrow, title, note, marks, children, aside }: {
  eyebrow: string; title: string; note?: string; marks?: Mark[]; children: ReactNode; aside?: ReactNode
}) {
  return <section className="proto-panel" aria-label={title}>
    <header className="proto-panel-head">
      <div><p className="eyebrow">{eyebrow}</p><h2>{title}{marks && <Marks marks={marks} />}</h2></div>
      {aside}
    </header>
    {note && <p className="proto-panel-note" data-tip={note} tabIndex={0}>{note}</p>}
    {children}
  </section>
}
