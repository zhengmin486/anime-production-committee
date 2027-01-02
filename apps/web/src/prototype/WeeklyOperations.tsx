import { useEffect, useState } from 'react'
import { PixelIcon } from './PixelIcons'
import { amount, buttons, episodeStageShortNames, fmt, ledgerNames, notices, panels, pick, rejectReason, riskNames, shell, signedMoney, signedPoint, ui, weekStateNames } from '../copy'
import type { PrototypeData, WeeklyReceipt } from './model'
import { FoldList, Panel, RiskTag, Stat } from './bits'
import type { V4GameState } from './v4Types'
import type { V4WeekPreview } from '../types/gameV4'
import { StaffRestPreview } from './StaffRestPreview'
import { WeekSpendPreview } from './WeekSpendPreview'
import { portraitFor } from './scene/portraits'
import { resolveEventV4, viewEventV4, workActionV4 } from '../services/gameV4'

const stateTones = { normal: 'state-normal', event_pending: 'state-event', settlement_rejected: 'state-rejected', closing: 'state-closing' } as const

export type WeekFocus = 'receipt' | 'production' | 'decisions' | 'event'

export const producingProjectCount = (receipt: WeeklyReceipt) => new Set(receipt.projectLines.map((line) => line.projectId)).size

type Execute = (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>

export function WeeklyReceiptPreview({ receipt, onOpen }: { receipt: WeeklyReceipt; onOpen: () => void }) {
  return <div className="receipt-preview">
    <div><strong>{receipt.headline}</strong><p>{fmt(panels.weeklyReport.previewLine, { delta: signedMoney(receipt.cashDelta), count: producingProjectCount(receipt), pending: receipt.event ? 1 : 0 })}</p></div>
    <button className="button secondary" onClick={onOpen}>{panels.weeklyReport.openReceipt}</button>
  </div>
}

export function WeeklyOperations({ data, state, preview, onOpenProject, initialWeek, onWeekChange, focus, busy, error, execute, onAdvance }: {
  data: PrototypeData
  state: V4GameState
  preview: V4WeekPreview | null
  onOpenProject: (projectId: string) => void
  initialWeek?: number
  onWeekChange?: (week: number) => void
  focus: WeekFocus
  busy: boolean
  error: string | null
  execute: Execute
  /* 推进必须走 PrototypeApp 那条处理器：场记板、周数滚轮、现金飘字与音效都挂在那里。 */
  onAdvance: () => void
}) {
  const [week, setWeek] = useState(initialWeek ?? data.company.week)
  const [eventId, setEventId] = useState(data.pendingEvents[0]?.id ?? '')
  const [selectedOption, setSelectedOption] = useState('')
  const [confirmClose, setConfirmClose] = useState(false)
  const receipt = data.receipts.find((item) => item.week === week) ?? data.receipts.at(-1)!
  const producedProjects = producingProjectCount(receipt)
  const event = data.pendingEvents.find((item) => item.id === eventId) ?? data.pendingEvents[0]
  const staffName = (staffId: string) => data.staff.find((person) => person.id === staffId)?.name ?? ui.unknown
  const itemOf = (projectId: string, key: string | null) => {
    const project = data.projects.find((item) => item.id === projectId)
    if (!project || !key) return undefined
    return [...project.commonItems, ...project.episodes.flatMap((episode) => episode.workItems)].find((item) => item.key === key)
  }
  const selectWeek = (next: number) => { setWeek(next); setConfirmClose(false); onWeekChange?.(next) }
  const unviewed = data.pendingEvents.filter((item) => !item.viewed).length
  const closed = state.company.status !== 'running'

  useEffect(() => {
    setWeek(data.company.week)
    setConfirmClose(false)
    onWeekChange?.(data.company.week)
  }, [data.company.week, onWeekChange])

  useEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-week-focus="${focus}"]`)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start' })
  }, [focus, week])

  useEffect(() => {
    if (!data.pendingEvents.some((item) => item.id === eventId)) setEventId(data.pendingEvents[0]?.id ?? '')
    setSelectedOption('')
  }, [data.pendingEvents, eventId])

  const advance = () => onAdvance()
  const viewEvent = () => event ? execute(() => viewEventV4(state, event.projectId!, event.id)) : Promise.resolve(false)
  const resolveEvent = () => event ? execute(() => resolveEventV4(state, event.projectId!, event.id, selectedOption)) : Promise.resolve(false)
  const closingAction = (workId?: string) => execute(() => workActionV4(state.company.status === 'ended' ? 'finalize_company' : 'finalize_delivery', state, workId))

  return <div className="proto-screen">
    <div className="week-tabs" role="group" aria-label={panels.weeklyReport.tabsAria}>
      {data.receipts.map((item) => <button key={item.week} className={`week-tab${item.week === week ? ' is-active' : ''}`} onClick={() => selectWeek(item.week)} aria-pressed={item.week === week}>
        <span>{fmt(panels.financeFlow.values.weekOption, { week: item.week })}</span><span className={`tab-state tab-${item.state}`}>{pick(weekStateNames, item.state)}</span>{item.event && <PixelIcon name="flag" size={16} />}
      </button>)}
      <span className="week-note">{notices.transaction.historyNote}</span>
    </div>

    {focus === 'receipt' && <section className="proto-focus-target" data-week-focus="receipt" tabIndex={-1} aria-label={panels.weeklyReport.focusAria}>
      <div className={`state-banner ${stateTones[receipt.state]}`} role="status">
        <p className="state-name">{pick(weekStateNames, receipt.state)}</p>
        <p className="state-note">{receipt.stateNote}</p>
        {unviewed > 0 && !closed && <p className="disabled-reason">{ui.unavailablePrefix}{fmt(notices.weekControl.blocked, { count: unviewed })}</p>}
        {error && <p className="disabled-reason" role="alert">{rejectReason(error)}</p>}
        {receipt.rejected && <dl className="crisis-facts">
          <div><dt>{notices.crisis.facts.before}</dt><dd>{amount(receipt.rejected.cash)}</dd></div>
          <div><dt>{notices.crisis.facts.nextWeek}</dt><dd>{amount(receipt.rejected.requiredNextWeek)}</dd></div>
          <div><dt>{notices.crisis.facts.shortfall}</dt><dd className="cell-behind">{amount(receipt.rejected.shortfall)}</dd></div>
          <div><dt>{notices.crisis.facts.verdict}</dt><dd>{notices.crisis.verdictValue}</dd></div>
        </dl>}
      </div>
      <div className="closing-actions">
        <button className="button primary" data-guide="advance-week" disabled={busy || closed || unviewed > 0} onClick={advance}>{busy ? ui.coreBusy : buttons.advanceWeek}</button>
        <span>{closed ? panels.weeklyReport.blocked.closed : unviewed > 0 ? fmt(panels.weeklyReport.blocked.unviewed, { count: unviewed }) : panels.weeklyReport.advanceHint}</span>
      </div>
      {!closed && <WeekSpendPreview preview={preview} />}
      {!closed && <StaffRestPreview preview={preview} />}
      {!closed && preview && <p className="proto-footnote">{shell.weekShow.previewUnmodeled}</p>}
    </section>}

    {focus === 'receipt' && receipt.closing && <Panel eyebrow={panels.closing.kicker} title={panels.closing.title} marks={['confirmed']}
      note={state.company.end_reason === 'bankrupt' ? panels.closing.notes.bankrupt : panels.closing.notes.voluntary}>
      <dl className="proto-stats proto-stats-tight">
        <Stat strong label={panels.closing.fields.cash} value={amount(state.finance.balance)} hint={panels.closing.hints.cash} />
        <Stat label={panels.closing.fields.pending} value={fmt(panels.closing.values.pendingCount, { count: state.works.length })} hint={panels.closing.hints.pending} />
        <Stat label={panels.closing.fields.week} value={panels.closing.values.stopped} hint={panels.closing.hints.week} />
      </dl>
      <div className="closing-actions">
        <button disabled>{buttons.advanceWeek}</button><span>{ui.unavailablePrefix}{panels.weeklyReport.blocked.closed}</span>
        <button className="button secondary" disabled={busy || state.company.status !== 'running' || !confirmClose} onClick={() => setConfirmClose(true)}>{confirmClose ? buttons.endCompanyConfirm : buttons.endCompany}</button>
        <button className="button secondary" disabled={busy || !confirmClose || state.company.status !== 'running'} onClick={() => execute(() => workActionV4('end_company', state))}>{panels.closing.confirmEnd}</button>
      </div>
      <div className="proto-two-col">
        <ul className="quiet-list">{receipt.closing.allowedActions.map((line) => <li key={line}>{panels.closing.allowed}：{line}</li>)}</ul>
        <ul className="quiet-list">{receipt.closing.blockedActions.map((line) => <li key={line}>{panels.closing.blocked}：{line}</li>)}</ul>
      </div>
      {state.works.map((project) => <div className="closing-preview" key={project.id} role="region" aria-label={fmt(panels.closing.workAria, { name: project.offer.name })}>
        <h3 className="sub-heading">{project.offer.name}</h3>
        <p>{panels.closing.values.gateVerdict}</p>
        <button className="button secondary" disabled={busy} onClick={() => closingAction(project.id)}>{buttons.finalizeDelivery}</button>
      </div>)}
      {state.company.status === 'ended' && <div className="closing-preview"><h3 className="sub-heading">{panels.closing.summaryTitle}</h3><button className="button secondary" disabled={busy || state.archive.company_result !== null} onClick={() => closingAction()}>{buttons.finalizeCompany}</button></div>}
    </Panel>}

    {focus === 'production' && <Panel eyebrow={fmt(panels.weeklyReport.weekKicker, { week: receipt.week })} title={receipt.headline} marks={['confirmed']}>
      <dl className="proto-stats">
        <Stat strong label={panels.weeklyReport.fields.cashDelta} value={signedMoney(receipt.cashDelta)} hint={panels.weeklyReport.hints.cashDelta} />
        <Stat label={panels.weeklyReport.fields.producedProjects} value={fmt(ui.units.works, { count: producedProjects })} hint={fmt(panels.weeklyReport.hints.producedProjects, { count: data.projects.length })} />
        <Stat label={panels.weeklyReport.fields.events} value={fmt(ui.units.items, { count: data.pendingEvents.length })} hint={panels.weeklyReport.hints.events} />
        <Stat label={panels.weeklyReport.fields.staffChanges} value={fmt(ui.units.people, { count: receipt.staffLines.length })} hint={panels.weeklyReport.hints.staffChanges} />
      </dl>
      {receipt.costLines.length > 0 && <ul className="cost-lines">{receipt.costLines.map((line) => <li key={line.category}>
        <span className="cost-cat">{pick(ledgerNames, line.category)}</span><span className="cost-label">{line.label}</span><span className={line.amount < 0 ? 'cost-out' : 'cost-in'}>{signedMoney(line.amount)}</span>
      </li>)}</ul>}
      {receipt.costLines.length > 0 && <p className="proto-inline-note" data-testid="cost-scope-note">{panels.weeklyReport.costNote}</p>}
    </Panel>}

    {focus === 'production' && ((receipt.eventOutcomes?.length ?? 0) > 0 || (receipt.settlements?.length ?? 0) > 0 || (receipt.outsourcingLines?.length ?? 0) > 0) && <Panel eyebrow={panels.weeklyOutcome.kicker} title={panels.weeklyOutcome.title} marks={['confirmed']}
      note={panels.weeklyOutcome.note}>
      {(receipt.eventOutcomes?.length ?? 0) > 0 && <><h3 className="sub-heading">{panels.weeklyOutcome.sections.expired}</h3><ul className="quiet-list">{receipt.eventOutcomes?.map((line) => <li key={line}>{line}</li>)}</ul></>}
      {(receipt.settlements?.length ?? 0) > 0 && <><h3 className="sub-heading">{panels.weeklyOutcome.sections.settlements}</h3><ul className="quiet-list">{receipt.settlements?.map((line) => <li key={line}>{line}</li>)}</ul></>}
      {(receipt.outsourcingLines?.length ?? 0) > 0 && <><h3 className="sub-heading">{panels.weeklyOutcome.sections.outsourcing}</h3><ul className="quiet-list">{receipt.outsourcingLines?.map((line) => <li key={line}>{line}</li>)}</ul></>}
    </Panel>}

    {focus === 'production' && <Panel eyebrow={panels.weeklyProduction.kicker} title={panels.weeklyProduction.title} marks={['confirmed']}
      note={panels.weeklyProduction.note}>
      {receipt.projectLines.length === 0 ? <p className="proto-inline-note">{panels.weeklyProduction.empty}</p> :
        <ul className="week-projects">{receipt.projectLines.map((line) => {
          const item = itemOf(line.projectId, line.itemKey)
          return <li key={line.itemId ?? `${line.projectId}-${line.episodeIndex ?? 'common'}-${line.stage ?? 'none'}-${line.itemKey}`}>
            <div className="week-project-head"><button className="link-button" onClick={() => onOpenProject(line.projectId)}>{line.title}</button><span className="chip">{line.episodeIndex === null ? panels.commonWork.kicker : fmt(panels.episodeList.noLabel, { no: line.episodeIndex })}</span>{line.stage && <span className="chip">{pick(episodeStageShortNames, line.stage)}</span>}{item && <span className="chip chip-item">{item.name}</span>}</div>
            <p className="week-deltas">{panels.weeklyProduction.labels.workload} <strong>{signedPoint(line.workDelta)}</strong> · {panels.weeklyProduction.labels.quality} <strong>{signedPoint(line.qualityDelta)}</strong></p><p className="week-detail">{line.detail}</p><p className="week-reason">{panels.weeklyProduction.labels.reason}：{line.reason}</p>
          </li>
        })}</ul>}
      {receipt.staffLines.length > 0 && <ul className="people-list staff-changes">{receipt.staffLines.map((line) => {
        const spec = portraitFor(line.staffId)
        return <li key={line.staffId}>
          <div className="people-head"><span className="people-head-id"><span className="staff-block staff-block-sm" aria-hidden="true">{spec
            ? <img className="staff-block-art" src={spec.src} alt="" />
            : <PixelIcon name="person" size={16} />}</span><strong>{staffName(line.staffId)}</strong></span><span>{panels.people.fields.fatigue} {signedPoint(line.fatigueDelta)} · {panels.people.fields.morale} {signedPoint(line.moraleDelta)}</span></div><p className="people-note">{line.note}</p>
        </li>
      })}</ul>}
    </Panel>}

    {focus === 'decisions' && <div className="proto-stack">
      <div className="proto-stack">
        <section className="proto-focus-target" data-week-focus="decisions" tabIndex={-1} aria-label={panels.weeklyDecide.title}>
          <Panel eyebrow={panels.weeklyDecide.kicker} title={panels.weeklyDecide.title} marks={['confirmed']}
            note={panels.weeklyDecide.note}>
            <ul className="quiet-list"><FoldList initial={2}>{Object.values(panels.weeklyDecide.paths).map((line) => <li key={line}>{line}</li>)}</FoldList></ul>
          </Panel>
        </section>
        <Panel eyebrow={panels.weeklyAuto.kicker} title={panels.weeklyAuto.title} marks={['confirmed']}>
          <h3 className="sub-heading">{panels.weeklyAuto.sections.auto}</h3><ul className="quiet-list"><FoldList initial={2}>{receipt.autoExecuted.map((line) => <li key={line}>{line}</li>)}</FoldList></ul>
          <h3 className="sub-heading">{panels.weeklyAuto.sections.report}</h3><ul className="quiet-list"><FoldList initial={2}>{receipt.reportOnly.map((line) => <li key={line}>{line}</li>)}</FoldList></ul>
          <section className="proto-focus-target" data-week-focus="next" tabIndex={-1} aria-label={panels.weeklyNext.title}>
            <h3 className="sub-heading">{panels.weeklyNext.title}</h3><ol className="focus-list"><FoldList initial={2}>{receipt.nextFocus.map((line) => <li key={line}>{line}</li>)}</FoldList></ol>
          </section>
        </Panel>
      </div>
    </div>}

    {focus === 'event' && <section className="proto-focus-target" data-week-focus="event" tabIndex={-1} aria-label={panels.event.kicker}>
      {data.pendingEvents.length > 0 && event ? <Panel eyebrow={panels.event.kicker} title={event.title} marks={['confirmed']}
        aside={<p className="proto-since">{event.scope === 'company' ? panels.event.fields.scope : panels.event.fields.belongs}：{event.scope === 'company' ? panels.event.scopeValues.company : data.projects.find((project) => project.id === event.projectId)?.title ?? ui.unknown} · {event.deadlineWeek === null ? panels.event.values.noDeadline : fmt(panels.event.values.deadlineBy, { week: event.deadlineWeek })}</p>}
        note={event.description}>
        {data.pendingEvents.length > 1 && <div className="filter-chips" role="group" aria-label={panels.event.fields.options}>{data.pendingEvents.map((item) => <button key={item.id} className={item.id === event.id ? 'is-active' : ''} onClick={() => setEventId(item.id)}>{item.title}</button>)}</div>}
        <ul className="signal-list">{event.signals.map((signal, index) => <li key={`${signal}-${index}`}>{signal}</li>)}</ul>
        <div className="proto-table-wrap"><table className="proto-table event-options">
          <thead><tr><th>{panels.event.fields.pick}</th><th>{panels.event.fields.options}</th><th>{panels.event.fields.cost}</th><th>{panels.event.fields.effect}</th><th>{panels.event.fields.risk}</th><th>{panels.event.fields.kind}</th></tr></thead>
          <tbody>{event.options.map((option) => <tr key={option.id} className={selectedOption === option.id ? 'is-selected' : undefined}>
            <td><input type="radio" name={`event-${event.id}`} value={option.id} checked={selectedOption === option.id} disabled={!event.viewed || busy} onChange={() => setSelectedOption(option.id)} aria-label={fmt(panels.event.values.pickLabel, { label: option.label })} /></td>
            <th scope="row">{option.label}</th><td>{option.cost === 0 ? panels.event.values.noCost : amount(option.cost)}</td><td>{option.gain}</td>
            <td><RiskTag level={option.risk} label={pick(riskNames, option.risk)} /><span className="cell-sub">{option.riskNote}</span></td><td>{option.fits}</td>
          </tr>)}</tbody>
        </table></div>
        {!event.viewed ? <div className="event-confirm"><p>{panels.event.hints.viewFirst}</p><button className="button secondary" disabled={busy} onClick={viewEvent}>{buttons.viewEvent}</button></div> :
          <div className="event-confirm"><p>{panels.event.selected}<strong>{event.options.find((option) => option.id === selectedOption)?.label ?? panels.event.values.noOption}</strong></p><button className="button primary" disabled={busy || selectedOption === ''} onClick={resolveEvent}>{buttons.resolveEvent}</button></div>}
        <p className="proto-footnote">{panels.event.hints.viewed}</p>
      </Panel> : <Panel eyebrow={panels.event.kicker} title={panels.event.emptyTitle} marks={['confirmed']}><p className="proto-inline-note">{panels.event.emptyBody}</p></Panel>}
    </section>}
    <p className="proto-legend">{notices.weeklyLegend}</p>
  </div>
}
