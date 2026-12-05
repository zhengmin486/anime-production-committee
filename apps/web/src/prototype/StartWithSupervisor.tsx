import { useState } from 'react'
import { panels, pick, roleNames, ui } from '../copy'
import type { V4GameState, V4Offer, V4Staff } from './v4Types'
import { Panel } from './bits'

/* 接企划时先定监督：只列合格可交接的人。确认后由外层用 execute 执行立项 + 交接两步。 */
export function StartWithSupervisor({ offer, state, busy, candidates, onConfirm, onCancel }: {
  offer: V4Offer
  state: V4GameState
  busy: boolean
  candidates: V4Staff[]
  onConfirm: (supervisorId: string) => void
  onCancel: () => void
}) {
  const [supervisorId, setSupervisorId] = useState('')
  const chosen = supervisorId || candidates[0]?.id || ''
  const disabled = busy || candidates.length === 0 || state.company.status !== 'running'

  return <div className="proto-screen">
    <Panel eyebrow={panels.startWithSupervisor.kicker} title={offer.name} note={panels.startWithSupervisor.note}>
      <p className="eyebrow">{panels.startWithSupervisor.pickLabel}</p>
      {candidates.length === 0
        ? <p className="disabled-reason">{panels.startWithSupervisor.empty}</p>
        : <div className="supervisor-pick" role="group" aria-label={panels.startWithSupervisor.pickLabel}>
          {candidates.map((staff) => <button type="button" key={staff.id}
            className={`supervisor-option${chosen === staff.id ? ' is-selected' : ''}`}
            aria-pressed={chosen === staff.id}
            onClick={() => setSupervisorId(staff.id)}>
            <strong>{staff.name}</strong>
            <small>{pick(roleNames, staff.role, staff.role)} · {panels.startWithSupervisor.score} {compositeScore(staff.abilities)}</small>
          </button>)}
        </div>}
      <div className="closing-actions">
        <button className="button primary" disabled={disabled} onClick={() => onConfirm(chosen)}>{busy ? ui.coreBusy : panels.startWithSupervisor.action}</button>
        <button className="text-button" onClick={onCancel}>{panels.startWithSupervisor.cancel}</button>
      </div>
    </Panel>
  </div>
}

function compositeScore(abilities: Record<string, number>): number {
  const sorted = Object.values(abilities).sort((a, b) => b - a)
  const sum = (from: number, to: number) => sorted.slice(from, to).reduce((total, value) => total + value, 0)
  return Math.round((sum(0, 3) * 600 / 3 + sum(3, 5) * 240 / 2 + sum(5, 7) * 160 / 2) * 100 / 1000)
}
