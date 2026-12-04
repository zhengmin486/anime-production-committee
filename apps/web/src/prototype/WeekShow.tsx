import { useEffect, useState } from 'react'
import { fmt, shell } from '../copy'

export type WeekDiff = { cash: number; reputation: number }

/**
 * 场记板：动画工作室的「时间锚点」。
 * 从上方落下 → 合上 → 周数像滚轮一样翻过一格。
 * 只动 transform / opacity，不触发重排。
 */
export function WeekSlate({ active, from, to }: { active: boolean; from: number; to: number }) {
  if (!active) return null
  return <div className="week-slate" role="status" aria-label={fmt(shell.weekShow.aria, { from, to })}>
    <svg className="week-slate-mark" viewBox="0 0 56 40" aria-hidden="true">
      <rect x="1" y="1" width="54" height="38" fill="var(--px-ink)" />
      <g className="week-slate-stick">
        <path d="M1 10 L55 10 L55 15 L1 15 Z" fill="var(--px-paper-hi)" />
        <g fill="var(--px-ink)">
          <path d="M6 10 L13 10 L10 15 L3 15 Z" />
          <path d="M20 10 L27 10 L24 15 L17 15 Z" />
          <path d="M34 10 L41 10 L38 15 L31 15 Z" />
          <path d="M48 10 L55 10 L52 15 L45 15 Z" />
        </g>
      </g>
      <rect x="1" y="15" width="54" height="24" fill="none" stroke="var(--px-paper-hi)" strokeWidth="1.4" opacity="0.55" />
      <text x="28" y="32" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--px-paper-hi)" letterSpacing="1">TAKE 1</text>
    </svg>
    <div className="week-slate-copy">
      <span className="week-slate-label">{shell.weekShow.slate}</span>
      <div className="week-slate-odo">
        <span className="odo-old">{fmt(shell.weekShow.weekNo, { no: String(from).padStart(2, '0') })}</span>
        <span className="odo-new">{fmt(shell.weekShow.weekNo, { no: String(to).padStart(2, '0') })}</span>
      </div>
    </div>
  </div>
}

/** 差值飘字：只挂在 HUD 的现金与声望下面，让玩家不用翻回执就知道这周是赚是亏。 */
export function DeltaFloat({ value, kind, run }: { value: number; kind: 'cash' | 'reputation'; run: number }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (value === 0) { setVisible(false); return }
    setVisible(true)
    const timer = window.setTimeout(() => setVisible(false), 1500)
    return () => window.clearTimeout(timer)
  }, [value, run])
  if (!visible || value === 0) return null
  const rising = value > 0
  return <span className={`delta-float${rising ? ' is-up' : ' is-down'}`} aria-hidden="true">
    {kind === 'cash'
      ? `${rising ? '+' : '−'}${formatShort(Math.abs(value))}`
      : `${rising ? '+' : '−'}${Math.abs(value)}`}
  </span>
}

function formatShort(value: number): string {
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 1000000 ? 0 : 1)}万`
  return String(Math.round(value))
}

/**
 * 演出期间铺一层透明捕获层：点任意位置或按空格立即快进到终态。
 * 这同时满足「防止连点跳两周」——演出期间按钮本身是禁用的。
 */
export function WeekShowSkipLayer({ active, onSkip }: { active: boolean; onSkip: () => void }) {
  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Space' || event.key === ' ') { event.preventDefault(); onSkip() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onSkip])
  if (!active) return null
  return <button className="week-skip-layer" onClick={onSkip} aria-label={shell.weekShow.skip} tabIndex={-1}>
    <span className="week-skip-hint">{shell.weekShow.skip}</span>
  </button>
}
