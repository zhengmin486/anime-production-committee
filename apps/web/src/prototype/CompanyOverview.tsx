import { useEffect, useState } from 'react'
import { abilityNames, amount, buttons, channelNames, employmentNames, fmt, heatNames, markNames, modeNames, notices, offerOriginNames, panels, pick, points, roleNames, scaleNames, shell, shortTalentNames, sourceNames, ui } from '../copy'
import type { Facility, PrototypeData, RiskLevel, Staff } from './model'
import type { MainScene } from './AssetScenes'
import { Bar, Panel, RiskTag, Stat } from './bits'
import { PixelIcon } from './PixelIcons'
import { FinanceArchive } from './FinanceArchive'
import type { V4GameState } from './v4Types'
import { assignStaffV4, dismissStaffV4, hireCoreV4, hireTemporaryV4, scoutV4, upgradeFacilityExpansionV4 } from '../services/gameV4'

const riskOrder: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 }

export type CompanySelection = { kind: 'staff' | 'facility'; id: string } | null
export type CompanyFocus = 'company' | 'people' | 'facilities'

export function CompanyOverview({ data, state, busy, execute, onOpen, onOpenProfile, selection, onSelect, focus, onNavigate }: {
  data: PrototypeData
  state: V4GameState
  busy: boolean
  execute: (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>
  onOpen: (projectId: string) => void
  onOpenProfile: (staffId: string) => void
  selection: CompanySelection
  onSelect: (selection: CompanySelection) => void
  focus: CompanyFocus
  onNavigate: (scene: MainScene) => void
}) {
  const { company, projects, staff, allocations, marketOffers, relationships, temporaryCandidates, contentCandidates, facilityExpansion } = data
  const [confirmDismiss, setConfirmDismiss] = useState(false)
  const [tempTargets, setTempTargets] = useState<Record<string, string>>({})
  const coreStaffCount = state.staff.filter((person) => person.employment === 'core').length
  /* 编制口径与核心 core_staff_capacity 同一张表：满了就不让点，不让玩家点了才吃报错。 */
  const staffFull = coreStaffCount >= facilityExpansion.capacity
  const scoutBlocked = state.recruitment.last_scout_week === company.week ? panels.recruit.blocked.scouted : state.events.pending.length > 0 ? panels.recruit.blocked.events : null
  const allocationOf = (staffId: string) => allocations.find((item) => item.staffId === staffId)
  const titleOf = (projectId: string | null) => projectId ? projects.find((project) => project.id === projectId)?.title ?? data.history.find((work) => work.id === projectId)?.title ?? ui.unknown : panels.people.values.idle
  const risks = projects.flatMap((project) => project.risks.map((risk) => ({ ...risk, project: project.title }))).sort((a, b) => riskOrder[a.level] - riskOrder[b.level])
  const switched = staff.filter((person) => {
    const allocation = allocationOf(person.id)
    return allocation !== undefined && allocation.previousProjectId !== null && allocation.previousProjectId !== allocation.projectId
  })
  const selectedStaff: Staff | undefined = selection?.kind === 'staff' ? staff.find((person) => person.id === selection.id) : undefined
  const selectedFacility: Facility | undefined = selection?.kind === 'facility' ? data.facilities.find((facility) => facility.id === selection.id) : undefined

  useEffect(() => {
    setConfirmDismiss(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection?.kind, selection?.id])

  useEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-company-focus="${focus}"]`)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start' })
  }, [focus])

  return <div className="proto-screen">
    <section className="proto-focus-target" data-company-focus="company" tabIndex={-1} aria-label={panels.cash.title}>
    <Panel eyebrow={panels.cash.kicker} title={panels.cash.title} marks={['confirmed']}
      aside={<p className="proto-week">{ui.units.weekHead} <strong>{company.week}</strong> {fmt(ui.units.weekTail, { total: company.totalWeeks })}</p>}
      note={company.headline}>
      <dl className="proto-stats">
        <Stat strong label={panels.cash.fields.cash} value={amount(company.cash)} hint={panels.cash.hints.cash} />
        <Stat label={panels.cash.fields.committed} value={company.committedNextWeek === null ? panels.cash.hints.committedPending : amount(company.committedNextWeek)} hint={company.committedNextWeek === null ? panels.cash.hints.committedUnavailable : company.cashDrivers.length > 0 ? fmt(panels.cash.hints.committed, { drivers: company.cashDrivers.join('、') }) : panels.cash.hints.committedPlain} />
        <Stat label={panels.cash.fields.runway} value={company.runwayBand === null ? panels.cash.hints.runwayPending : pick(panels.cash.values.runwayBand, company.runwayBand)} hint={panels.cash.hints.runway} />
        <Stat label={panels.cash.fields.reputation} value={String(company.reputation)} hint={panels.cash.hints.reputation} />
      </dl>
      <p className="proto-footnote">{panels.cash.footnote} <a href="#finance-archive">{panels.cash.link}</a></p>
    </Panel>
    </section>

    <Panel eyebrow={panels.portfolio.kicker} title={panels.portfolio.title} marks={['confirmed']}
      note={panels.portfolio.note}>
      <div className="portfolio-grid">{projects.map((project) => {
        const completion = project.completion
        const people = staff.filter((person) => allocationOf(person.id)?.projectId === project.id)
        const weeksLeft = project.deadlineWeek - company.week
        const work = project.work
        return <article className="portfolio-card" key={project.id}>
          <p className="eyebrow">{pick(sourceNames, project.source)} · {pick(scaleNames, project.scale)} · {pick(modeNames, project.mode)}</p>
          <h3>{project.title}</h3>
          <div className="portfolio-stage"><span>{fmt(panels.portfolio.stageNote, { count: project.episodeCount })}</span><span>{fmt(panels.portfolio.deadlineNote, { week: project.deadlineWeek })}</span></div>
          <Bar value={completion} tone="lead" />
          <dl className="portfolio-facts">
            <div><dt>{panels.portfolio.fields.completion}</dt><dd>{completion}%</dd></div>
            <div><dt>{panels.portfolio.fields.workload}</dt><dd>{points(work.done, work.total)}</dd></div>
            <div><dt>{panels.portfolio.fields.deadline}</dt><dd>{fmt(ui.units.week, { count: weeksLeft })}</dd></div>
            <div><dt>{panels.portfolio.fields.quality}</dt><dd>{project.quality}</dd></div>
            <div><dt>{panels.portfolio.fields.people}</dt><dd>{fmt(ui.units.people, { count: people.length })}</dd></div>
            <div><dt>{panels.portfolio.fields.focus}</dt><dd>{project.focusLabel ?? panels.plan.values.noFocus}</dd></div>
          </dl>
          <p className="portfolio-risk">{project.risks.slice(0, 2).map((risk) => <RiskTag key={risk.label} level={risk.level} label={risk.label} />)}</p>
          <button className="button secondary" onClick={() => onOpen(project.id)}>{buttons.openWork}</button>
        </article>
      })}</div>
      {projects.length === 0 && <p className="proto-inline-note">{panels.portfolio.empty}</p>}
    </Panel>

    <div className="proto-two-col">
      <section className="proto-focus-target" data-company-focus="people" tabIndex={-1} aria-label={panels.people.title}>
      <Panel eyebrow={panels.people.kicker} title={panels.people.title} marks={['confirmed']}
        note={panels.people.note}>
        <div className="staff-load">{staff.map((person) => {
          const allocation = allocationOf(person.id)
          const isSwitched = (allocation?.previousProjectId ?? null) !== null && allocation?.previousProjectId !== allocation?.projectId
          return <button type="button" className={`staff-load-row${selection?.kind === 'staff' && selection.id === person.id ? ' is-selected' : ''}`} key={person.id} onClick={() => onSelect({ kind: 'staff', id: person.id })} aria-pressed={selection?.kind === 'staff' && selection.id === person.id} aria-label={`${panels.people.viewAction} ${person.name}`}>
            <span className="staff-block staff-block-sm" aria-hidden="true"><PixelIcon name="person" size={16} /></span>
            <span className="staff-load-id"><strong>{person.name}</strong><span>{pick(roleNames, person.role)}{person.employment === 'temporary' ? ` · ${employmentNames.temporary}` : ''}</span></span>
            <span className="staff-load-where"><strong>{titleOf(allocation?.projectId ?? null)}</strong>
              <span className="prev-tag">{panels.people.fields.previous}：{allocation?.previousProjectId ? titleOf(allocation.previousProjectId) : panels.people.values.noRecord}</span>
              {isSwitched && <span className="switch-tag">{panels.people.values.switched}</span>}
            </span>
            <span className="staff-load-meter"><label>{panels.people.fields.fatigue} <b>{person.fatigue}</b></label><Bar value={person.fatigue} tone={person.fatigue >= 70 ? 'behind' : 'neutral'} /></span>
            <span className="staff-load-meter"><label>{panels.people.fields.morale} <b>{person.morale}</b></label><Bar value={person.morale} tone={person.morale <= 60 ? 'behind' : 'lead'} /></span>
            {person.departureWarning && <span className="warn-tag">{panels.people.values.leaving}</span>}
          </button>
        })}</div>
        {selectedStaff && <div className="selection-detail" role="region" aria-label={`${selectedStaff.name} ${panels.people.detailKicker}`}>
          <div className="selection-detail-head"><div><p className="eyebrow">{panels.people.detailKicker}</p><h3>{selectedStaff.name} · {pick(roleNames, selectedStaff.role)}</h3></div><div className="selection-detail-actions"><button className="button secondary" onClick={() => onOpenProfile(selectedStaff.id)}>{shell.staffProfile.open}</button><button className="text-button" onClick={() => onSelect(null)}>{ui.collapse}</button></div></div>
          <dl className="portfolio-facts">
            <div><dt>{panels.people.fields.belongs}</dt><dd><select aria-label={`${selectedStaff.name} ${panels.people.fields.belongs}`} value={allocationOf(selectedStaff.id)?.projectId ?? ''} disabled={busy || state.company.status !== 'running'} onChange={(event) => execute(() => assignStaffV4(state, selectedStaff.id, event.target.value || null))}><option value="">{panels.people.values.idle}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></dd></div>
            <div><dt>{panels.people.fields.specialty}</dt><dd>{pick(abilityNames, selectedStaff.specialty)}</dd></div>            <div><dt>{panels.people.fields.fatigue} / {panels.people.fields.morale}</dt><dd>{selectedStaff.fatigue} / {selectedStaff.morale}</dd></div>
            <div><dt>{panels.people.fields.pay}</dt><dd>{selectedStaff.employment === 'temporary' ? `${panels.people.payLabels.project} ${amount(selectedStaff.projectFee)}` : `${panels.people.payLabels.weekly} ${amount(selectedStaff.weeklySalary)}`}</dd></div>
          </dl>
          <p>{selectedStaff.statusNote}</p>
          <p className="proto-footnote">{panels.people.hints.assign}</p>
          {selectedStaff.employment === 'core' && <div className="closing-actions">
            <button className="text-button" disabled={busy || coreStaffCount <= 1 || state.company.status !== 'running'} onClick={async () => {
              if (!confirmDismiss) { setConfirmDismiss(true); return }
              if (await execute(() => dismissStaffV4(state, selectedStaff.id))) onSelect(null)
            }}>{confirmDismiss ? buttons.dismissAgain : buttons.dismiss}</button>
            <span>{coreStaffCount <= 1 ? panels.people.hints.keepOne : confirmDismiss ? panels.people.hints.dismissArmed : panels.people.hints.dismiss}</span>
          </div>}
        </div>}
        <p className="proto-footnote">{panels.people.hints.idle}</p>
      </Panel>
      </section>

      <div className="proto-stack">
        <Panel eyebrow={panels.risk.kicker} title={panels.risk.title} marks={['confirmed']}
          note={panels.risk.note}>
          <ul className="risk-list">{risks.map((risk) => <li key={`${risk.project}-${risk.label}`}>
            <RiskTag level={risk.level} />
            <div><strong>{risk.label}</strong><p>{risk.signal}</p><span className="risk-meta">{risk.project} · {fmt(panels.risk.sinceNote, { week: risk.sinceWeek })}</span></div>
          </li>)}</ul>
          {risks.length === 0 && <p className="proto-inline-note">{panels.risk.empty}</p>}
        </Panel>

        <Panel eyebrow={panels.recruit.kicker} title={panels.recruit.title} marks={['confirmed']}
          aside={<button className="button secondary" disabled={busy || scoutBlocked !== null || state.company.status !== 'running'} onClick={() => execute(() => scoutV4(state))}>{busy ? ui.coreBusy : buttons.scout}</button>}
          note={panels.recruit.note}>
          <p className="proto-footnote">{scoutBlocked ? `${ui.unavailablePrefix}${scoutBlocked}。` : panels.recruit.feeHint}</p>
          {staffFull && <p className="disabled-reason">{panels.recruit.staffFull}</p>}
          {state.recruitment.pool.length === 0 ? <p className="proto-inline-note">{panels.recruit.empty}</p> : <ul className="candidate-list">{state.recruitment.pool.map((candidate) => {
            const expired = candidate.expires_week !== null && company.week >= candidate.expires_week
            const bestAbility = Object.entries(candidate.staff.abilities).sort((a, b) => b[1] - a[1])[0]
            return <li key={candidate.staff.id}>
              <div><strong>{candidate.staff.name}</strong><span>{pick(roleNames, candidate.staff.role)} · {panels.recruit.mainAbility} {bestAbility ? pick(abilityNames, bestAbility[0]) : ui.unknown} {bestAbility?.[1] ?? 0}</span><small>{fmt(panels.recruit.signNote, { amount: amount(candidate.staff.signing_fee) })}{candidate.expires_week === null ? '' : ` · ${fmt(panels.recruit.expiresNote, { week: candidate.expires_week })}`}</small></div>
              <button className="button secondary" disabled={busy || expired || staffFull || state.company.status !== 'running'} onClick={() => execute(() => hireCoreV4(state, candidate.staff.id))}>{buttons.hireCore}</button>
              {expired && <span className="disabled-reason">{panels.recruit.expiredLabel}</span>}
            </li>
          })}</ul>}
          <div className="temp-hire content-hire">
            <h4 className="sub-heading">{panels.recruit.contentTitle}</h4>
            <p className="proto-footnote">{panels.recruit.contentNote}</p>
            {contentCandidates.length === 0
              ? <p className="proto-inline-note">{panels.recruit.contentEmpty}</p>
              : <ul className="candidate-list">{contentCandidates.map((candidate) => {
                const expired = candidate.expiresWeek !== null && company.week >= candidate.expiresWeek
                return <li key={candidate.id}>
                  <div><strong>{candidate.name}</strong><span>{pick(roleNames, candidate.role)} · {pick(shortTalentNames, candidate.talentType, ui.unknown)} · {panels.recruit.mainAbility} {pick(abilityNames, candidate.specialty)} {candidate.primary}</span><small>{fmt(panels.recruit.signNote, { amount: amount(candidate.signingFee) })}{candidate.expiresWeek === null ? '' : ` · ${fmt(panels.recruit.expiresNote, { week: candidate.expiresWeek })}`}</small></div>
                  <button className="button secondary" disabled={busy || expired || staffFull || state.company.status !== 'running'} onClick={() => execute(() => hireCoreV4(state, candidate.id))}>{buttons.hireCore}</button>
                  {expired && <span className="disabled-reason">{panels.recruit.expiredLabel}</span>}
                </li>
              })}</ul>}
          </div>
          <div className="temp-hire">
            <h4 className="sub-heading">{panels.recruit.tempTitle}</h4>
            <p className="proto-footnote">{panels.recruit.tempNote}</p>
            {temporaryCandidates.length === 0
              ? <p className="proto-inline-note">{panels.recruit.tempEmpty}</p>
              : <ul className="candidate-list">{temporaryCandidates.map((candidate) => {
                const target = tempTargets[candidate.id] ?? projects[0]?.id ?? ''
                return <li key={candidate.id}>
                  <div><strong>{candidate.name}</strong><span>{pick(roleNames, candidate.role)} · {panels.recruit.mainAbility} {pick(abilityNames, candidate.specialty)}</span><small>{fmt(panels.recruit.tempFee, { amount: amount(candidate.signingFee) })}</small></div>
                  <select aria-label={`${candidate.name} ${panels.recruit.tempTarget}`} value={target} disabled={busy || projects.length === 0} onChange={(event) => setTempTargets((current) => ({ ...current, [candidate.id]: event.target.value }))}>
                    {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
                  </select>
                  <button className="button secondary" disabled={busy || !target || state.company.status !== 'running'} onClick={() => execute(() => hireTemporaryV4(state, target, candidate.id))}>{panels.recruit.tempAction}</button>
                </li>
              })}</ul>}
            {projects.length === 0 && <p className="disabled-reason">{panels.recruit.tempNoProject}</p>}
          </div>
        </Panel>

        <Panel eyebrow={panels.capacity.kicker} title={panels.capacity.title} marks={['confirmed']} note={panels.capacity.note}>
          <dl className="proto-stats proto-stats-tight">
            <Stat label={panels.capacity.fields.projects} value={`${fmt(ui.units.works, { count: projects.length })} · ${fmt(panels.capacity.values.episodeSuffix, { count: projects.reduce((sum, project) => sum + project.episodeCount, 0) })}`} hint={panels.capacity.hints.projects} />
            <Stat label={panels.capacity.fields.switches} value={fmt(panels.capacity.values.switched, { count: switched.length })} hint={panels.capacity.hints.switches} />
            <Stat label={panels.capacity.fields.suppliers} value={fmt(panels.capacity.values.suppliers, { count: data.suppliers.length, active: data.outsourcing.filter((task) => task.status === 'active').length })} hint={panels.capacity.hints.suppliers} />
          </dl>
          <ul className="conflict-list">{projects.flatMap((project) => project.conflicts.map((text) => <li key={`${project.id}-${text}`}><span>{project.title}</span>{text}</li>))}</ul>
        </Panel>
      </div>
    </div>

    <section className="proto-focus-target" data-company-focus="facilities" tabIndex={-1} aria-label={panels.facilities.title}>
      <Panel eyebrow={panels.facilities.kicker} title={panels.facilities.title} marks={['confirmed']}
        note={panels.facilities.note}>
        <div className="facility-expansion">
          <dl className="proto-stats proto-stats-tight">
            <Stat label={panels.facilities.expansion.levelLabel} value={fmt(panels.facilities.expansion.level, { level: facilityExpansion.level, max: facilityExpansion.maxLevel })} hint={panels.facilities.expansion.note} />
            <Stat label={panels.facilities.expansion.capacityLabel} value={fmt(panels.facilities.expansion.capacity, { count: facilityExpansion.capacity })} />
            <Stat label={panels.facilities.expansion.maintenanceLabel} value={amount(facilityExpansion.maintenance)} />
            <Stat label={panels.facilities.expansion.costLabel} value={facilityExpansion.level === 0 ? panels.facilities.expansion.costPending : facilityExpansion.nextCost === null ? panels.facilities.expansion.maxNote : amount(facilityExpansion.nextCost)} />
          </dl>
          <div className="closing-actions">
            <button className="button secondary" disabled={busy || state.company.status !== 'running' || facilityExpansion.nextCost === null || state.finance.balance < facilityExpansion.nextCost} onClick={() => execute(() => upgradeFacilityExpansionV4(state))}>{panels.facilities.expansion.action}</button>
            <span>{facilityExpansion.level === 0 ? panels.facilities.expansion.firstWork : facilityExpansion.nextCost === null ? panels.facilities.expansion.maxed : state.finance.balance < facilityExpansion.nextCost ? panels.facilities.expansion.shortCash : panels.facilities.expansion.ready}</span>
          </div>
        </div>
        <div className="facility-grid">{data.facilities.map((facility) => <button type="button" key={facility.id} className={`facility-card facility-${facility.status}${selection?.kind === 'facility' && selection.id === facility.id ? ' is-selected' : ''}`} onClick={() => onSelect({ kind: 'facility', id: facility.id })} aria-pressed={selection?.kind === 'facility' && selection.id === facility.id} aria-label={`${panels.facilities.viewAction} ${facility.name}`}>
          <span className="facility-card-head"><strong>{facility.name}</strong><span>{facility.statusLabel}</span></span>
          <span>{facility.detail}</span>
          <small>{facility.lockedReason ?? panels.facilities.clickHint}</small>
        </button>)}</div>
        {selectedFacility && <div className="selection-detail" role="region" aria-label={`${selectedFacility.name} ${panels.facilities.detailKicker}`}>
          <div className="selection-detail-head"><div><p className="eyebrow">{panels.facilities.detailKicker}</p><h3>{selectedFacility.name}</h3></div><span className={`chip facility-${selectedFacility.status}`}>{selectedFacility.statusLabel}</span></div>
          <p>{selectedFacility.note}</p>
          {selectedFacility.lockedReason && <p className="disabled-reason">{ui.unavailablePrefix}{selectedFacility.lockedReason}</p>}
          {selectedFacility.actionLabel && <button className="button secondary" onClick={() => {
            if (selectedFacility.kind === 'workspace') onNavigate('studio')
            else if (selectedFacility.kind === 'meeting') onNavigate('meeting')
            else if (selectedFacility.kind === 'reception') onNavigate('market')
            else if (selectedFacility.kind === 'archive') onNavigate('market')
          }}>{selectedFacility.actionLabel}</button>}
        </div>}
      </Panel>
    </section>

    <Panel eyebrow={panels.opportunity.kicker} title={panels.opportunity.title} marks={['confirmed']}
      note={panels.opportunity.note}>
      <div className="proto-two-col">
        <ul className="offer-list">{marketOffers.map((offer) => <li key={offer.id}>
          <div className="offer-head"><strong>{offer.title}</strong><span>{pick(offerOriginNames, offer.origin)} · {pick(scaleNames, offer.scale)} · {panels.opportunity.heatPrefix}{pick(heatNames, offer.heat)}</span></div>
          <p>{offer.hook}</p>
          <p className="offer-meta">{panels.opportunity.fields.budget} {amount(offer.budget)} · {fmt(ui.units.week, { count: offer.durationWeeks })} · {panels.opportunity.fields.gate} {offer.minReputation}{offer.blockedBy ? ` · ${fmt(panels.opportunity.blockedNote, { reason: offer.blockedBy })}` : ''}</p>
        </li>)}</ul>
        <ul className="relation-list">{relationships.map((item) => <li key={item.id}>
          <div className="relation-head"><strong>{item.name}</strong><span>{item.kind === 'studio' ? panels.relationships.values.studio : pick(channelNames, item.kind)} · {fmt(panels.relationships.values.since, { week: item.since })}</span></div>
          <Bar value={item.strength} tone={item.strength >= 60 ? 'lead' : 'neutral'} />
          <p>{item.note}</p>
        </li>)}</ul>
      </div>
      <p className="proto-footnote">{panels.opportunity.noteCommittee}</p>
    </Panel>

    <FinanceArchive data={data} />

    <p className="proto-legend">{notices.legend.title}：{(['confirmed', 'pending'] as const).map((mark) => <span key={mark} className={`mark mark-${mark}`}>{pick(markNames, mark)}</span>)}
      <span className="legend-note">{notices.legend.note}</span></p>
  </div>
}
