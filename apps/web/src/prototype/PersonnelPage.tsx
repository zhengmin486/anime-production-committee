import { useEffect, useState } from 'react'
import { abilityNames, amount, buttons, employmentNames, fmt, panels, pick, roleNames, shell, shortTalentNames, ui } from '../copy'
import type { Facility, PrototypeData, RiskLevel, Staff } from './model'
import { Bar, FoldList, Panel, RiskTag, Stat } from './bits'
import { PixelIcon } from './PixelIcons'
import type { V4GameState } from './v4Types'
import { assignStaffV4, dismissStaffV4, hireCoreV4, hireTemporaryV4, scoutV4, upgradeFacilityExpansionV4 } from '../services/gameV4'
import type { CompanySelection } from './CompanyOverview'

export type PeopleFocus = 'roster' | 'hiring' | 'content' | 'temp' | 'facilities'

const riskOrder: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 }

/* 简历摘要的主项：岗种与主项撞名时不再重复一遍（「演出 · 专长 演出 40」）。 */
function mainAbilityText(roleLabel: string, abilityLabel: string, value: number) {
  return abilityLabel === roleLabel
    ? `${panels.recruit.mainAbility} ${value}`
    : `${panels.recruit.mainAbility} ${abilityLabel} ${value}`
}

// 人事独立页：人员负荷、招聘、场地各占一屏，按 focus 真分页，不再全量堆在 DOM 里。 和公司页共用选中状态，所以从列表点进档案再退回来，选中项还留着。
export function PersonnelPage({ data, state, busy, execute, selection, onSelect, onOpenProfile, focus }: {
  data: PrototypeData
  state: V4GameState
  busy: boolean
  execute: (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>
  selection: CompanySelection
  onSelect: (selection: CompanySelection) => void
  onOpenProfile: (staffId: string) => void
  focus: PeopleFocus
}) {
  const { company, projects, staff, allocations, temporaryCandidates, contentCandidates, facilityExpansion } = data
  const [confirmDismiss, setConfirmDismiss] = useState(false)
  const [tempTargets, setTempTargets] = useState<Record<string, string>>({})
  const coreStaffCount = state.staff.filter((person) => person.employment === 'core').length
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
  }, [selection?.kind, selection?.id])

  if (focus === 'roster') return <div className="proto-screen">
    <Panel eyebrow={panels.people.kicker} title={panels.people.title} marks={['confirmed']} note={panels.people.note}>
      <div className="staff-load"><FoldList initial={4}>{staff.map((person) => {
        const allocation = allocationOf(person.id)
        const isSwitched = (allocation?.previousProjectId ?? null) !== null && allocation?.previousProjectId !== allocation?.projectId
        return <button type="button" className={`staff-load-row${selection?.kind === 'staff' && selection.id === person.id ? ' is-selected' : ''}`} key={person.id} onClick={() => onSelect({ kind: 'staff', id: person.id })} aria-pressed={selection?.kind === 'staff' && selection.id === person.id} aria-label={`${panels.people.viewAction} ${person.name}`}>
          <span className="staff-block staff-block-sm" aria-hidden="true"><PixelIcon name="person" size={16} /></span>
          <span className="staff-load-id"><strong>{person.name}</strong><span>{pick(roleNames, person.role, person.role)}{person.employment === 'temporary' ? ` · ${employmentNames.temporary}` : ''}</span></span>
          <span className="staff-load-where"><strong>{titleOf(allocation?.projectId ?? null)}</strong>
            <span className="prev-tag">{panels.people.fields.previous}：{allocation?.previousProjectId ? titleOf(allocation.previousProjectId) : panels.people.values.noRecord}</span>
            {isSwitched && <span className="switch-tag">{panels.people.values.switched}</span>}
          </span>
          <span className="staff-load-meter"><label>{panels.people.fields.fatigue} <b>{person.fatigue}</b></label><Bar value={person.fatigue} tone={person.fatigue >= 70 ? 'behind' : 'neutral'} /></span>
          <span className="staff-load-meter"><label>{panels.people.fields.morale} <b>{person.morale}</b></label><Bar value={person.morale} tone={person.morale <= 60 ? 'behind' : 'lead'} /></span>
          {person.departureWarning && <span className="warn-tag">{panels.people.values.leaving}</span>}
        </button>
      })}</FoldList></div>
      {selectedStaff && <div className="selection-detail" role="region" aria-label={`${selectedStaff.name} ${panels.people.detailKicker}`}>
        <div className="selection-detail-head"><div><p className="eyebrow">{panels.people.detailKicker}</p><h3>{selectedStaff.name} · {pick(roleNames, selectedStaff.role, selectedStaff.role)}</h3></div><div className="selection-detail-actions"><button className="button secondary" onClick={() => onOpenProfile(selectedStaff.id)}>{shell.staffProfile.open}</button><button className="text-button" onClick={() => onSelect(null)}>{ui.collapse}</button></div></div>
        <dl className="portfolio-facts">
          <div><dt>{panels.people.fields.belongs}</dt><dd><select aria-label={`${selectedStaff.name} ${panels.people.fields.belongs}`} value={allocationOf(selectedStaff.id)?.projectId ?? ''} disabled={busy || state.company.status !== 'running'} onChange={(event) => execute(() => assignStaffV4(state, selectedStaff.id, event.target.value || null))}><option value="">{panels.people.values.idle}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></dd></div>
          <div><dt>{panels.people.fields.specialty}</dt><dd>{pick(abilityNames, selectedStaff.specialty)}</dd></div>
          <div><dt>{panels.people.fields.fatigue} / {panels.people.fields.morale}</dt><dd>{selectedStaff.fatigue} / {selectedStaff.morale}</dd></div>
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
    </Panel>

    {risks.length === 0 && <p className="proto-inline-note">{panels.risk.empty}</p>}
    {risks.length > 0 && <Panel eyebrow={panels.risk.kicker} title={panels.risk.title} marks={['confirmed']} note={panels.risk.note}>
      <ul className="risk-list"><FoldList initial={1}>{risks.map((risk) => <li key={`${risk.project}-${risk.label}`}>
        <RiskTag level={risk.level} />
        <div><strong>{risk.label}</strong><p>{risk.signal}</p><span className="risk-meta">{risk.project} · {fmt(panels.risk.sinceNote, { week: risk.sinceWeek })}</span></div>
      </li>)}</FoldList></ul>
    </Panel>}
  </div>

  if (focus === 'hiring') return <div className="proto-screen">
    <Panel eyebrow={panels.recruit.kicker} title={panels.recruit.title} marks={['confirmed']}
      aside={<button className="button secondary" disabled={busy || scoutBlocked !== null || state.company.status !== 'running'} onClick={() => execute(() => scoutV4(state))}>{busy ? ui.coreBusy : buttons.scout}</button>}
      note={panels.recruit.note}>
      {scoutBlocked && <p className="disabled-reason">{scoutBlocked}</p>}
      {staffFull && <p className="disabled-reason">{panels.recruit.staffFull}</p>}
      {state.recruitment.pool.length === 0 ? <p className="proto-inline-note">{panels.recruit.empty}</p> : <ul className="candidate-list"><FoldList initial={3}>{state.recruitment.pool.map((candidate) => {
        const expired = candidate.expires_week !== null && company.week >= candidate.expires_week
        const bestAbility = Object.entries(candidate.staff.abilities).sort((a, b) => b[1] - a[1])[0]
        return <li key={candidate.staff.id}>
          <div><strong>{candidate.staff.name}</strong><span>{pick(roleNames, candidate.staff.role, candidate.staff.role)} · {mainAbilityText(pick(roleNames, candidate.staff.role, candidate.staff.role), bestAbility ? pick(abilityNames, bestAbility[0]) : ui.unknown, bestAbility?.[1] ?? 0)}</span><small>{fmt(panels.recruit.signNote, { amount: amount(candidate.staff.signing_fee) })}{candidate.expires_week === null ? '' : ` · ${fmt(panels.recruit.expiresNote, { week: candidate.expires_week })}`}</small></div>
          <button className="button secondary" disabled={busy || expired || staffFull || state.company.status !== 'running'} onClick={() => execute(() => hireCoreV4(state, candidate.staff.id))}>{buttons.hireCore}</button>
          {expired && <span className="disabled-reason">{panels.recruit.expiredLabel}</span>}
        </li>
      })}</FoldList></ul>}
    </Panel>
  </div>

  if (focus === 'content') return <div className="proto-screen">
    <Panel eyebrow={panels.recruit.contentKicker} title={panels.recruit.contentTitle} marks={['confirmed']} note={panels.recruit.contentNote}>
      {staffFull && <p className="disabled-reason">{panels.recruit.staffFull}</p>}
      {contentCandidates.length === 0
          ? <p className="proto-inline-note">{panels.recruit.contentEmpty}</p>
          : <ul className="candidate-list">{contentCandidates.map((candidate) => {
            const expired = candidate.expiresWeek !== null && company.week >= candidate.expiresWeek
            return <li key={candidate.id}>
              <div><strong>{candidate.name}</strong><span>{pick(roleNames, candidate.role, candidate.role)} · {pick(shortTalentNames, candidate.talentType, ui.unknown)} · {mainAbilityText(pick(roleNames, candidate.role, candidate.role), pick(abilityNames, candidate.specialty), candidate.primary)}</span><small>{fmt(panels.recruit.signNote, { amount: amount(candidate.signingFee) })}{candidate.expiresWeek === null ? '' : ` · ${fmt(panels.recruit.expiresNote, { week: candidate.expiresWeek })}`}</small></div>
              <button className="button secondary" disabled={busy || expired || staffFull || state.company.status !== 'running'} onClick={() => execute(() => hireCoreV4(state, candidate.id))}>{buttons.hireCore}</button>
              {expired && <span className="disabled-reason">{panels.recruit.expiredLabel}</span>}
            </li>
          })}</ul>}
    </Panel>
  </div>

  if (focus === 'temp') return <div className="proto-screen">
    <Panel eyebrow={panels.recruit.tempKicker} title={panels.recruit.tempTitle} marks={['confirmed']} note={panels.recruit.tempNote}>
      {temporaryCandidates.length === 0
        ? <p className="proto-inline-note">{panels.recruit.tempEmpty}</p>
        : <ul className="candidate-list">{temporaryCandidates.map((candidate) => {
          const target = tempTargets[candidate.id] ?? projects[0]?.id ?? ''
          return <li key={candidate.id}>
            <div><strong>{candidate.name}</strong><span>{pick(roleNames, candidate.role, candidate.role)} · {mainAbilityText(pick(roleNames, candidate.role, candidate.role), pick(abilityNames, candidate.specialty), candidate.primary)}</span><small>{fmt(panels.recruit.tempFee, { amount: amount(candidate.signingFee) })}</small></div>
            <select aria-label={`${candidate.name} ${panels.recruit.tempTarget}`} value={target} disabled={busy || projects.length === 0} onChange={(event) => setTempTargets((current) => ({ ...current, [candidate.id]: event.target.value }))}>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
            </select>
            <button className="button secondary" disabled={busy || !target || state.company.status !== 'running'} onClick={() => execute(() => hireTemporaryV4(state, target, candidate.id))}>{panels.recruit.tempAction}</button>
          </li>
        })}</ul>}
      {projects.length === 0 && <p className="disabled-reason">{panels.recruit.tempNoProject}</p>}
    </Panel>
  </div>

  return <div className="proto-screen">
    <Panel eyebrow={panels.facilities.kicker} title={panels.facilities.title} marks={['confirmed']} note={panels.facilities.note}>
      <div className="facility-expansion">
        <dl className="proto-stats proto-stats-tight">
          <Stat label={panels.facilities.expansion.levelLabel} value={fmt(panels.facilities.expansion.level, { level: facilityExpansion.level, max: facilityExpansion.maxLevel })} />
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
      </div>}
    </Panel>

      <h3 className="sub-heading">{panels.capacity.title}</h3>
      <dl className="proto-stats proto-stats-tight">
        <Stat label={panels.capacity.fields.projects} value={`${fmt(ui.units.works, { count: projects.length })} · ${fmt(panels.capacity.values.episodeSuffix, { count: projects.reduce((sum, project) => sum + project.episodeCount, 0) })}`} />
        <Stat label={panels.capacity.fields.switches} value={fmt(panels.capacity.values.switched, { count: switched.length })} />
        <Stat label={panels.capacity.fields.suppliers} value={fmt(panels.capacity.values.suppliers, { count: data.suppliers.length, active: data.outsourcing.filter((task) => task.status === 'active').length })} />
      </dl>
  </div>
}
