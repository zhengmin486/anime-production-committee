/* Assistant page: lost-and-found, not a second task system (plan §4.2/§4.3).
   Class A: viewed-but-unresolved events; clicking one reopens its event card.
   Class B: unplaceable, non-blocking, actionable items (empty for now, structure in place).
   Max 5 per class, then fold. No KPIs, no blockers, no decisions.
   Also holds the two things that belong to nobody else: this week's summary and the studio name. */
import { useState } from 'react'
import { amount, fmt, shell } from '../copy'
import { PixelIcon } from './PixelIcons'
import type { EventCard, PrototypeData } from './model'

const FOLD_AT = 5

export function AssistantPage({ data, studioName, onOpenEvent, onOpenWeek, onClose }: {
  data: PrototypeData
  studioName: string
  onOpenEvent: (event: EventCard) => void
  onOpenWeek: () => void
  onClose: () => void
}) {
  const [seenFolded, setSeenFolded] = useState(true)
  const [otherFolded, setOtherFolded] = useState(true)
  const seen = data.pendingEvents.filter((event) => event.viewed)
  /* B 类首批为空：读模型里还没有「无处安放」这一类事项。结构保留，接入时只需替换这里。 */
  const other: Array<{ id: string; title: string; note: string }> = []
  const projectTitle = (event: EventCard) => event.projectId
    ? data.projects.find((item) => item.id === event.projectId)?.title ?? ''
    : ''
  const shownSeen = seenFolded ? seen.slice(0, FOLD_AT) : seen
  const shownOther = otherFolded ? other.slice(0, FOLD_AT) : other
  const receipt = data.receipts.find((item) => item.week === data.company.week) ?? data.receipts.at(-1)

  return <div className="assistant-page">
    <header className="assistant-page-head">
      <p className="eyebrow">{shell.assistant.page.kicker}</p>
      <h2>{shell.assistant.page.title}</h2>
      <button className="drawer-close" onClick={onClose} aria-label={shell.assistant.page.close}><PixelIcon name="close" size={16} /></button>
    </header>

    <section className="assistant-page-section" aria-label={shell.assistant.page.weekTitle}>
      <h3>{shell.assistant.page.weekTitle}</h3>
      {receipt
        ? <button className="assistant-week" onClick={onOpenWeek}>
            <span className="assistant-week-no">W{receipt.week}</span>
            <span className="assistant-week-copy">
              <strong>{receipt.headline}</strong>
              <small>{fmt(shell.assistant.page.weekCash, { amount: amount(receipt.cashDelta) })}</small>
            </span>
            <span className="assistant-week-go">{shell.assistant.page.weekOpen}</span>
          </button>
        : <p className="proto-inline-note">{fmt(shell.assistant.page.weekEmpty, { week: data.company.week })}</p>}
    </section>

    <section className="assistant-page-section" aria-label={shell.assistant.page.seenTitle}>
      <h3>{shell.assistant.page.seenTitle}</h3>
      {seen.length === 0
        ? <p className="proto-inline-note">{shell.assistant.page.seenEmpty}</p>
        : <>
            <ul className="assistant-event-list">
              {shownSeen.map((event) => {
                const belongs = projectTitle(event)
                return <li key={event.id}>
                  <div className="assistant-event-copy">
                    <strong>{event.title}</strong>
                    {belongs && <span>{fmt(shell.assistant.page.belongs, { title: belongs })}</span>}
                    <small>{event.deadlineWeek === null ? shell.assistant.page.noDeadline : fmt(shell.assistant.page.deadline, { week: event.deadlineWeek })}</small>
                  </div>
                  <button className="button secondary" onClick={() => onOpenEvent(event)}>{shell.assistant.page.openEvent}</button>
                </li>
              })}
            </ul>
            {seen.length > FOLD_AT && <button className="link-button assistant-fold" onClick={() => setSeenFolded((v) => !v)}>
              {seenFolded ? fmt(shell.assistant.page.seenMore, { count: seen.length - FOLD_AT }) : shell.assistant.page.seenLess}
            </button>}
          </>}
    </section>

    <section className="assistant-page-section" aria-label={shell.assistant.page.otherTitle}>
      <h3>{shell.assistant.page.otherTitle}</h3>
      {other.length === 0
        ? <p className="proto-inline-note">{shell.assistant.page.otherEmpty}</p>
        : <>
            <ul className="assistant-event-list">
              {shownOther.map((item) => <li key={item.id}>
                <div className="assistant-event-copy"><strong>{item.title}</strong><small>{item.note}</small></div>
              </li>)}
            </ul>
            {other.length > FOLD_AT && <button className="link-button assistant-fold" onClick={() => setOtherFolded((v) => !v)}>
              {otherFolded ? fmt(shell.assistant.page.otherMore, { count: other.length - FOLD_AT }) : shell.assistant.page.otherLess}
            </button>}
          </>}
    </section>

    <section className="assistant-page-section" aria-label={fmt(shell.assistant.page.studioTitle, { org: shell.orgForm })}>
      <h3>{fmt(shell.assistant.page.studioTitle, { org: shell.orgForm })}</h3>
      <p className="proto-inline-note">{shell.assistant.page.studioNote}</p>
      <p className="assistant-name-static">{studioName}</p>
    </section>
  </div>
}
