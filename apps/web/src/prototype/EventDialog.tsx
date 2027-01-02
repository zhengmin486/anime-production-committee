import { useEffect, useState } from 'react'
import { PixelIcon } from './PixelIcons'
import { amount, buttons, fmt, narration, panels, shell } from '../copy'
import type { EventCard } from './model'
import { DialogueLayer, type DialogueLine } from './scene/DialogueLayer'
import './scene/scene-presentation.css'

// 事件弹窗只负责把已冻结的选项摆到玩家面前：钱、效果、风险都来自读模型，
// 这里不推断成功率、不改规则；关掉弹窗不会解除推进阻塞。
// 台词来自 content/events 的冻结叙事文案，仅做说话人 + 短台词呈现，不锁选项。
export function EventDialog({ event, projectTitle, busy, lines = [], onClose, onView, onResolve }: {
  event: EventCard
  projectTitle: string
  busy: boolean
  lines?: readonly DialogueLine[]
  onClose: () => void
  onView: () => void
  onResolve: (optionId: string) => void
}) {
  const [selected, setSelected] = useState('')

  useEffect(() => { setSelected('') }, [event.id])
  useEffect(() => {
    const onKeyDown = (keyboard: KeyboardEvent) => { if (keyboard.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return <div className="event-dialog-layer">
    <div className="event-dialog-backdrop" onClick={onClose} aria-hidden="true" />
    <section className="event-dialog" role="dialog" aria-modal="true" aria-label={shell.eventDialog.aria}>
      <header className="event-dialog-head">
        <div>
          <p className="eyebrow">{panels.event.kicker}</p>
          <h2>{event.title}</h2>
          <p className="event-dialog-meta">
            {event.scope === 'company' ? shell.eventDialog.scopeCompany : fmt(shell.eventDialog.belongs, { title: projectTitle })}
            <span> · </span>
            {event.deadlineWeek === null ? shell.eventDialog.noDeadline : fmt(shell.eventDialog.deadline, { week: event.deadlineWeek })}
          </p>
        </div>
        <button className="event-dialog-close" onClick={onClose} aria-label={shell.drawer.close}><PixelIcon name="close" size={16} /></button>
      </header>

      {lines.length > 0
        ? <div className="event-dialog-scene"><DialogueLayer lines={lines} controls={narration.dialogue} /></div>
        : <p className="event-dialog-body">{event.description}</p>}

      <div className="event-option-list" role="group" aria-label={shell.eventDialog.pickHint}>
        {event.options.map((option) => <button
          key={option.id}
          type="button"
          aria-pressed={selected === option.id}
          className={`event-option${selected === option.id ? ' is-selected' : ''}`}
          disabled={!event.viewed || busy}
          onClick={() => setSelected(option.id)}
        >
          <span className="event-option-mark" aria-hidden="true" />
          <span className="event-option-main">
            <strong>{option.label}</strong>
            <span className="event-option-line">
              {option.cost === 0 ? <>{shell.eventDialog.free}</> : <><i>{shell.eventDialog.cost}</i>{amount(option.cost)}</>}
              <i>{shell.eventDialog.effect}</i>{option.gain}
            </span>
            <span className="event-option-line">
              <i>{shell.eventDialog.risk}</i><b className={`risk-dot risk-${option.risk}`} aria-hidden="true" />{option.riskNote}
            </span>
          </span>
        </button>)}
      </div>

      <footer className="event-dialog-foot">
        <span className="event-dialog-hint">{event.viewed ? shell.eventDialog.pickHint : shell.eventDialog.viewHint}</span>
        <div>
          <button className="button secondary" onClick={onClose}>{shell.eventDialog.later}</button>
          {event.viewed
            ? <button className="button primary" disabled={busy || selected === ''} onClick={() => onResolve(selected)}>{buttons.resolveEvent}</button>
            : <button className="button primary" disabled={busy} onClick={onView}>{buttons.viewEvent}</button>}
        </div>
      </footer>
    </section>
  </div>
}
