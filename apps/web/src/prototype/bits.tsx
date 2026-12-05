import { Children, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { buttons, fmt, markNames, riskNames } from '../copy'
import type { Mark, RiskLevel } from './model'

/* 长名单先摆前几条，剩下的折起来。列表高度是可预期的，卡片不用再整页滚。
   手机上一屏只装得下两三行，所以窄屏另给一个更小的口子。 */
export function FoldList({ initial, children }: { initial: number; children: ReactNode }) {
  const items = Children.toArray(children)
  const [open, setOpen] = useState(false)
  const narrow = useNarrow()
  const limit = narrow ? Math.min(initial, 2) : initial
  if (items.length <= limit) return <>{items}</>
  return <>
    {open ? items : items.slice(0, limit)}
    <li className="fold-toggle"><button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? buttons.less : fmt(buttons.more, { count: items.length - limit })}</button></li>
  </>
}

/* 窄屏判定：和 CSS 的 900 断点对齐，避免样式与折叠条数各说各话。 */
function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 900px)').matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 900px)')
    const onChange = () => setNarrow(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return narrow
}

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
  const visible = marks.filter((mark) => mark !== 'confirmed')
  return <span className="proto-marks">{visible.map((mark) => <span key={mark} className={`mark mark-${mark}`}>{markNames[mark]}</span>)}</span>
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
