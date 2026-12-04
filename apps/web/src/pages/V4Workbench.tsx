import { useEffect, useMemo, useState } from 'react'
import { useGameStoreV4 } from '../stores/gameStoreV4'
import { commercialRecordsV4, previewWeekV4 } from '../services/gameV4'
import { companyReputationProfile, type V4CommercialRecords, type V4CompanyResult, type V4CooperationMode, type V4TeamMember, type V4WorkRecord } from '../types/gameV4'
import { V4_ABILITIES, V4_STAGES, V4_FACILITY_EXPANSION_CAPACITIES, V4_FACILITY_EXPANSION_MAX_LEVEL, V4_FACILITY_EXPANSION_MAINTENANCE, V4_FACILITY_EXPANSION_UPGRADE_COSTS, facilityExpansionLevel, type V4GameState, type V4JsonObject, type V4Project, type V4Staff, type V4WeekReport, type V4WorkItem } from '../types/gameV4State'
import type { V4WeekPreview } from '../types/weekPreview'
import { abilityNames, bench, channelNames, committeeStatusNames, companyEndingNames, companyStatusNames, deliveryOutcomeNames, effortNames, endReasonNames, evalModelStatusNames, evaluationLabels, eventCardOf, eventCategoryNames, eventNames, eventPolarityNames, eventTierNames, experience, fmt, genreNames, heatLevelNames, ledgerNames, modeNames, money, offerOriginNames, outsourceModeNames, outsourcePolicyNames, pick, priorityNames, professionFitCounts, rejectReason, roleNames, scaleNames, signedMoney, shortTalentNames, sourceNames, studioText, styleNames, talentNames, thousandRate, workItemNames, workProgressStatusNames } from '../copy'
import './V4Workbench.css'

const number = (value: unknown) => Number(value ?? 0)
const text = (value: unknown, fallback = '—') => typeof value === 'string' && value ? value : fallback
const label = (map: Record<string, string>, value: unknown, fallback = text(value)) => pick(map, typeof value === 'string' ? value : null, fallback)
const potentialSummary = (member: V4Staff) => {
  const revealed = V4_ABILITIES.filter((ability) => member.revealed_potential[ability]).map((ability) => member.potential[ability])
  return revealed.length > 0 ? fmt(bench.growth.potentialShown, { min: Math.min(...revealed), max: Math.max(...revealed) }) : bench.growth.potentialHidden
}

function itemsOf(work: V4Project): V4WorkItem[] {
  return [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
}

function TeamSnapshotTable({ team, caption }: { team: V4TeamMember[]; caption: string }) {
  return <div className="v4-table-wrap v4-team-snapshot"><table>
    <caption>{caption}</caption>
    <thead><tr><th>{bench.snapshot.cols.member}</th><th>{bench.snapshot.cols.role}</th><th>{bench.snapshot.cols.employment}</th><th>{bench.snapshot.cols.supervisor}</th>{V4_ABILITIES.map((ability) => <th key={ability}>{pick(abilityNames, ability)}</th>)}</tr></thead>
    <tbody>{team.map((member) => <tr key={member.id}>
      <th>{member.name}</th><td>{label(roleNames, member.role)}</td>
      <td>{member.employment === 'core' ? bench.growth.sealCore : member.employment === 'temporary' ? bench.growth.sealTemp : bench.snapshot.unrecorded}</td>
      <td>{member.is_supervisor === undefined ? bench.snapshot.unrecorded : member.is_supervisor ? bench.snapshot.yes : bench.snapshot.no}</td>
      {V4_ABILITIES.map((ability) => <td key={ability}>{member.abilities?.[ability] ?? '—'}</td>)}
    </tr>)}</tbody>
  </table></div>
}

function progressOf(work: V4Project) {
  const items = itemsOf(work)
  const total = items.reduce((sum, item) => sum + item.work_total, 0)
  const done = items.reduce((sum, item) => sum + item.work_done, 0)
  return { total, done, percent: total ? Math.floor(done * 100 / total) : 0 }
}

function WeekPreviewPanel({ preview, workNames, staffNames }: {
  preview: V4WeekPreview | null
  workNames: Record<string, string>
  staffNames: Record<string, string>
}) {
  if (!preview) return null
  return <section className="v4-week-preview" aria-label={bench.preview.title}>
    <div className="v4-subheading"><h3>{bench.preview.title}</h3><span>{bench.preview.badge}</span></div>
    <p className="v4-fineprint">{bench.preview.hint}</p>
    <div className="v4-preview-summary">
      <span>{fmt(bench.preview.rigid, { value: money(preview.finance.rigid_total) })}</span>
      <span>{fmt(bench.preview.balanceAfter, { value: money(preview.finance.balance_after) })}</span>
      <span className={preview.finance.affordable ? '' : 'v4-error'}>{preview.finance.affordable
        ? bench.preview.affordable
        : fmt(bench.preview.shortfall, { value: money(preview.finance.gap) })}</span>
      <span className={preview.qualification.ok ? '' : 'v4-error'}>{preview.qualification.ok
        ? bench.preview.qualificationOk
        : fmt(bench.preview.qualificationIssue, { count: preview.qualification.issues.length })}</span>
    </div>
    {preview.projects.length > 0 && <div className="v4-preview-projects">{preview.projects.map((project) => {
      const eta = project.eta_week_best !== null && project.eta_week_worst !== null
        ? fmt(bench.preview.eta, { best: project.eta_week_best, worst: project.eta_week_worst })
        : bench.preview.noEstimate
      const margin = project.deadline_margin_weeks === null ? ''
        : project.deadline_margin_weeks >= 0
          ? fmt(bench.preview.marginSafe, { weeks: project.deadline_margin_weeks })
          : fmt(bench.preview.marginLate, { weeks: -project.deadline_margin_weeks })
      return <article className="v4-preview-project" key={project.work_id}>
        <header><strong>{workNames[project.work_id] ?? project.work_id}</strong><span>{eta}</span></header>
        <p>{fmt(bench.preview.output, { base: project.base_weekly_points, low: project.effective_weekly_points_low, high: project.effective_weekly_points_high })}</p>
        <p>{fmt(bench.preview.quality, { primary: project.quality_hint.in_house_points, external: project.quality_hint.external_points, ratio: project.quality_hint.external_ratio_permille })}</p>
        <p>{margin}{project.handover_loss_points > 0 ? ` · ${fmt(bench.preview.handover, { points: project.handover_loss_points })}` : ''}</p>
      </article>
    })}</div>}
    <details className="v4-preview-staff"><summary>{bench.preview.staffDetails}</summary>
      {preview.staff.map((member) => <p key={member.staff_id}><strong>{staffNames[member.staff_id] ?? member.staff_id}</strong>
        {fmt(bench.preview.staffFit, { primary: member.primary_items, support: member.support_items, handover: member.handover_items })}
        {' · '}{fmt(bench.preview.staffFatigue, { now: member.fatigue_now, low: member.fatigue_after_min, high: member.fatigue_after_max })}
        {member.resting ? ` · ${fmt(bench.preview.staffResting, { week: member.rest_until_week })}` : member.rest_triggered ? ` · ${bench.preview.staffRestNext}` : ''}</p>)}
    </details>
    <p className="v4-fineprint">{bench.preview.notModeledTitle}：{preview.not_modeled.map((item) => item.label).join('；')}</p>
  </section>
}

export default function V4Workbench() {
  const store = useGameStoreV4()
  const { game, lastReport, busy, error, notice, rulesWarning, saveConflict } = store
  const [tab, setTab] = useState<'market' | 'production' | 'staff' | 'committee' | 'ledger'>('market')
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null)
  const [mode, setMode] = useState<V4CooperationMode>('contract')
  const [percent, setPercent] = useState(50)
  const [partners, setPartners] = useState<string[]>([])
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [confirmLoad, setConfirmLoad] = useState(false)
  const [weekPreview, setWeekPreview] = useState<V4WeekPreview | null>(null)

  const selectedOffer = game?.market.slots.find((offer) => offer.id === selectedOfferId) ?? null
  const selectedWork = game?.works.find((work) => work.id === selectedWorkId) ?? game?.works[0] ?? null
  const candidatePartners = selectedOffer?.committee_candidates.filter((id): id is string => typeof id === 'string' && id.length > 0) ?? []

  useEffect(() => {
    if (!selectedWork && game?.works[0]) setSelectedWorkId(game.works[0].id)
    if (selectedWorkId && game && !game.works.some((work) => work.id === selectedWorkId)) setSelectedWorkId(game.works[0]?.id ?? null)
  }, [game, selectedWork, selectedWorkId])
  useEffect(() => {
    if (!selectedOffer) return
    setMode(selectedOffer.allowed_modes[0])
    setPartners(candidatePartners.slice(0, 2))
  }, [selectedOfferId])
  useEffect(() => {
    if (!game) {
      setWeekPreview(null)
      return
    }
    let active = true
    void previewWeekV4(game).then((result) => {
      if (active) setWeekPreview(result)
    }).catch(() => {
      if (active) setWeekPreview(null)
    })
    return () => { active = false }
  }, [game])

  const ledgerTotal = game?.finance.entries.reduce((sum, entry) => sum + entry.amount, 0) ?? 0
  const reconciled = game ? game.finance.opening_funds + ledgerTotal === game.finance.balance : false

  async function start() {
    if (!selectedOffer || partners.length === 0 && mode === 'committee') return
    const success = await store.command('start_work', {
      offer_id: selectedOffer.id, mode, ...(mode === 'committee' ? { percent, committee_partner_ids: partners } : {}),
    })
    if (success) {
      setSelectedOfferId(null)
      setTab('production')
    }
  }

  function requestLoad() {
    if (game) setConfirmLoad(true)
    else void store.load()
  }

  async function replaceFromSave() {
    setConfirmLoad(false)
    await store.load()
  }

  if (!game) {
    return <main className="v4-shell v4-welcome">
      <header className="v4-masthead"><div><span className="v4-kicker">{bench.brandKicker}</span><h1>{bench.title}</h1></div><span className="v4-seal">{bench.boot.sealIdle}</span></header>
      <section className="v4-welcome-grid" aria-labelledby="welcome-title">
        <div>
          <p className="v4-index">{bench.boot.index}</p>
          <h2 id="welcome-title">{bench.boot.line1}<br />{bench.boot.line2}</h2>
          <p className="v4-lead">{bench.boot.lead}</p>
          <div className="v4-welcome-actions">
            <button className="v4-button v4-primary" disabled={busy} onClick={() => store.start()}>{busy ? bench.boot.starting : bench.boot.start}</button>
            <button className="v4-button" disabled={busy} onClick={requestLoad}>{busy ? bench.boot.loading : bench.boot.load}</button>
          </div>
          <p className="v4-fineprint">{bench.boot.privacy}</p>
        </div>
        <ol className="v4-manifest">
          {bench.boot.points.map((item, index) => <li key={item.title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{item.title}</strong><p>{item.body}</p></div></li>)}
        </ol>
      </section>
      {(error || notice || rulesWarning) && <div className={`v4-feedback ${error ? 'v4-error' : ''}`} role={error ? 'alert' : 'status'}>{error ? rejectReason(error) : notice}{rulesWarning && !error ? bench.boot.rulesMismatch : ''}</div>}
    </main>
  }

  const activeWorks = game.works.filter((work) => work.status === 'producing')
  const unviewedEvents = game.events.pending.filter((event) => !event.viewed).length
  const reputationProfile = companyReputationProfile(game.company.reputation)
  const temporaryStaffCount = game.staff.filter((member) => member.employment === 'temporary').length
  const reserved: (V4JsonObject & { used: number })[] = game.suppliers.map((supplier) => ({
    ...supplier,
    used: game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === supplier.id)
      .reduce((sum, contract) => sum + number(contract.weekly_cap), 0),
  }))
  const previewWorkNames = Object.fromEntries(game.works.map((work) => [work.id, work.offer.name]))
  const previewStaffNames = Object.fromEntries(game.staff.map((member) => [member.id, member.name]))

  return <main className="v4-shell">
    <header className="v4-masthead v4-running-head">
      <div><span className="v4-kicker">{fmt(bench.head.kicker, { company: game.company.name, seed: game.seed })}</span><h1>{bench.title}</h1></div>
      <div className="v4-head-actions">
        <span className="v4-status" data-testid="company-status">{pick(companyStatusNames, game.company.status)}</span>
        <button className="v4-text-button" disabled={busy} onClick={requestLoad}>{bench.head.load}</button>
        <button className="v4-button" disabled={busy} onClick={() => store.save()}>{bench.head.save}</button>
      </div>
    </header>

    <section className="v4-dashboard" aria-label={bench.dash.aria}>
      <div className="v4-week"><span>{bench.dash.week}</span><strong data-testid="week">{String(game.company.week).padStart(3, '0')}</strong><small>{bench.dash.weekCap}</small></div>
      <div className="v4-metric"><span>{bench.dash.cash}</span><strong data-testid="balance">{money(game.finance.balance)}</strong><small className={reconciled ? '' : 'v4-error'}>{reconciled ? bench.dash.ledgerOk : bench.dash.ledgerBad}</small></div>
      <div className="v4-metric"><span>{bench.dash.works}</span><strong>{activeWorks.length}</strong><small>{fmt(bench.dash.worksHint, { count: game.archive.works.length })}</small></div>
      <div className="v4-metric v4-reputation"><span>{bench.dash.reputation}</span><strong>{game.company.reputation}</strong><div className="v4-reputation-profile">
        <small>{reputationProfile.tier_label} · {reputationProfile.industry_position}</small>
        <small>{reputationProfile.next_tier ? fmt(bench.dash.tierGap, { tier: `T${reputationProfile.next_tier.tier}`, points: (reputationProfile.next_tier.min_reputation - game.company.reputation).toLocaleString('zh-CN') }) : bench.dash.peak}</small>
        <small>{fmt(bench.dash.tempPool, { min: reputationProfile.temporary_ability_range.min, max: reputationProfile.temporary_ability_range.max, used: temporaryStaffCount, cap: reputationProfile.flexible_staff_capacity })}</small>
        <small>{fmt(bench.dash.heat, { levels: Object.values(game.market.heat).map((heat) => pick(heatLevelNames, heat.level)).join(' / ') || bench.dash.heatNone })}</small>
      </div></div>
      <div className="v4-week-control"><button className="v4-button v4-primary" data-testid="advance-week" disabled={busy || game.company.status !== 'running' || unviewedEvents > 0} onClick={() => store.command('advance_week')}>{bench.dash.advance} <span aria-hidden="true">→</span></button><small>{unviewedEvents ? bench.dash.advanceBlocked : game.events.pending.length ? bench.dash.advancePending : bench.dash.advanceHint}</small></div>
    </section>

    <WeekPreviewPanel preview={weekPreview} workNames={previewWorkNames} staffNames={previewStaffNames} />

    <nav className="v4-tabs" aria-label={bench.tabs.aria}>
      {([['market', bench.tabs.market], ['production', bench.tabs.production], ['staff', bench.tabs.staff], ['committee', bench.tabs.committee], ['ledger', bench.tabs.ledger]] as const).map(([id, tabLabel]) =>
        <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{tabLabel}{id === 'production' && activeWorks.length > 0 ? <span>{activeWorks.length}</span> : null}{id === 'committee' && game.committees.some((entry) => entry.status === 'active') ? <span>{bench.tabs.committeeBadge}</span> : null}</button>)}
    </nav>

    {(error || notice || saveConflict) && <div className={`v4-feedback ${error ? 'v4-error' : ''}`} role={error ? 'alert' : 'status'}>
      <span>{error ? rejectReason(error) : notice}</span>
      {saveConflict && !busy ? <div className="v4-feedback-actions">{!error && <button className="v4-button" onClick={() => store.save(true)}>{bench.feedback.overwrite}</button>}<button className="v4-text-button" onClick={store.cancelOverwrite}>{bench.feedback.overwriteCancel}</button></div> : null}
    </div>}
    {confirmLoad && <div className="v4-feedback" role="alert">
      <span>{bench.feedback.loadWarn}</span>
      <div className="v4-feedback-actions"><button className="v4-button" disabled={busy} onClick={replaceFromSave}>{bench.feedback.loadOk}</button><button className="v4-text-button" disabled={busy} onClick={() => setConfirmLoad(false)}>{bench.feedback.loadCancel}</button></div>
    </div>}

    {tab === 'market' && <section className="v4-section" aria-labelledby="market-title">
      <div className="v4-section-title"><div><p className="v4-index">{bench.market.index}</p><h2 id="market-title">{bench.market.title}</h2></div><p>{bench.market.note}</p></div>
      <div className="v4-offer-layout">
        <div className="v4-offer-list">{game.market.slots.length === 0 ? <p className="v4-empty">{bench.market.empty}</p> : game.market.slots.map((offer) =>
          <article className={`v4-offer ${selectedOfferId === offer.id ? 'is-selected' : ''}`} key={offer.id}>
            <div><span className="v4-tag">{offer.offer_source_type === 'market' || offer.source === 'market' ? bench.market.tagMarket : label(offerOriginNames, offer.offer_source_type, label(sourceNames, offer.origin))}</span><h3>{offer.name}</h3><p>{pick(scaleNames, offer.scale)} · {label(genreNames, offer.genre, bench.market.genreUnknown)} · {fmt(bench.episodeUnit, { count: offer.episode_count })} · {fmt(bench.weekUnit, { count: offer.duration_weeks })}</p></div>
            <dl><div><dt>{bench.market.budget}</dt><dd>{money(offer.contract_budget)}</dd></div><div><dt>{bench.market.target}</dt><dd>{offer.target_quality}</dd></div><div><dt>{bench.market.expires}</dt><dd>{fmt(bench.weekValue, { week: offer.expires_week })}</dd></div></dl>
            <button className="v4-button" disabled={game.company.status !== 'running'} onClick={() => setSelectedOfferId(offer.id)}>{bench.market.review}</button>
          </article>)}</div>
        <aside className="v4-intake-sheet" aria-label={bench.market.sheetAria}>
          {!selectedOffer ? <div className="v4-empty"><strong>{bench.market.sheetEmpty}</strong><p>{bench.market.sheetEmptyNote}</p></div> : <>
            <div className="v4-sheet-heading"><span>{bench.market.sheetKicker}</span><span className="v4-seal">{bench.market.seal}</span></div>
            <h3>{selectedOffer.name}</h3>
            <p>{label(styleNames, selectedOffer.style, bench.market.styleUnknown)} · {fmt(bench.market.potential, { percent: selectedOffer.commercial_potential / 10 })}%</p>
            <label>{bench.market.mode}<select value={mode} onChange={(event) => setMode(event.target.value as V4CooperationMode)}>{selectedOffer.allowed_modes.map((entry) => <option value={entry} key={entry}>{pick(modeNames, entry)}</option>)}</select></label>
            {mode === 'committee' ? <>
              <label>{bench.market.share}<select value={percent} onChange={(event) => setPercent(Number(event.target.value))}>{[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((value) => <option key={value} value={value}>{value}%</option>)}</select></label>
              <fieldset><legend>{bench.market.members}</legend>{game.partners.filter((partner) => candidatePartners.includes(text(partner.id))).map((partner) => <label className="v4-check" key={text(partner.id)}><input type="checkbox" checked={partners.includes(text(partner.id))} onChange={() => setPartners((current) => current.includes(text(partner.id)) ? current.filter((id) => id !== partner.id) : [...current, text(partner.id)])} />{text(partner.name)}<small>{Array.isArray(partner.channels) ? label(channelNames, partner.channels[0]) : '—'}</small></label>)}</fieldset>
              <p className="v4-fineprint">{fmt(bench.market.committeeNote, { amount: money(selectedOffer.contract_budget * 2 * percent / 100) })}</p>
            </> : <p className="v4-fineprint">{bench.market.contractNote}</p>}
            <button className="v4-button v4-primary v4-full" disabled={busy || mode === 'committee' && partners.length === 0} onClick={start}>{bench.market.confirm}</button>
            {mode === 'committee' && partners.length === 0 && <p className="v4-fineprint">{bench.market.needPartner}</p>}
          </>}
        </aside>
      </div>
    </section>}

    {tab === 'production' && <section className="v4-section" aria-labelledby="production-title">
      <div className="v4-section-title"><div><p className="v4-index">{bench.production.index}</p><h2 id="production-title">{bench.production.title}</h2></div><p>{bench.production.note}</p></div>
      {game.works.length === 0 ? <p className="v4-empty">{bench.production.empty}</p> : <div className="v4-work-tabs" role="tablist" aria-label={bench.production.tabsAria}>{game.works.map((work) => <button role="tab" aria-selected={selectedWork?.id === work.id} key={work.id} onClick={() => setSelectedWorkId(work.id)}>{work.offer.name}<small>{pick(workProgressStatusNames, work.status, bench.production.statusUnknown)}</small></button>)}</div>}
      <RecruitmentPanel game={game} busy={busy} run={store.command} />
      {selectedWork && <ProjectPanel game={game} work={selectedWork} busy={busy} run={store.command} />}
      <SupplierPanel game={game} work={selectedWork} busy={busy} run={store.command} />
      <section className="v4-subsection" aria-labelledby="event-title">
        <div className="v4-subheading"><h3 id="event-title">{bench.event.title}</h3><span>{fmt(bench.event.count, { count: game.events.pending.length })}</span></div>
        {game.events.pending.length === 0 ? <p className="v4-empty">{bench.event.empty}</p> : game.events.pending.map((event) => {
          const unaffordable = event.options.length > 0 && event.options.every((option) => option.cost > game.finance.balance)
          const card = eventCardOf(event.event_id)
          const description = event.escalated && event.escalation ? event.escalation.description : card?.description
          return <article className="v4-event" key={`${event.work_id}.${event.event_id}`}>
            <div>
              <span className="v4-tag">{game.works.find((work) => work.id === event.work_id)?.offer.name ?? bench.workUnknown}</span>
              <h4>{label(eventNames, event.event_id, studioText(event.name))}</h4>
              <p className="v4-event-meta">{fmt(bench.event.meta, {
                category: pick(eventCategoryNames, card?.category, bench.event.unknown),
                polarity: pick(eventPolarityNames, card?.polarity, bench.event.unknown),
                tier: pick(eventTierNames, card?.tier, bench.event.unknown),
              })}</p>
              {description && <p className="v4-event-desc">{studioText(description)}</p>}
              {event.viewed && card?.foreshadow && <p className="v4-event-foreshadow">{fmt(bench.event.foreshadow, { text: studioText(card.foreshadow) })}</p>}
              {event.source_partner_name && event.source_channel && <p className="v4-event-source">{fmt(bench.event.fromMember, { name: event.source_partner_name, channel: label(channelNames, event.source_channel) })}</p>}
              <p>{fmt(bench.event.triggerLine, { week: event.triggered_week, expires: event.expires_week !== null ? fmt(bench.event.expiresBefore, { week: event.expires_week }) : '', viewed: event.viewed ? bench.event.viewed : bench.event.unviewed })}</p>
              {!event.viewed && <button className="v4-button" disabled={busy || game.company.status !== 'running'} onClick={() => store.command('view_event', { work_id: event.work_id, event_id: event.event_id })}>{bench.event.view}</button>}
              {event.viewed && unaffordable && <p className="v4-fineprint">{bench.event.cashShort}</p>}
            </div>
            <div className="v4-event-options">{event.options.map((option) => {
              const insufficient = option.cost > game.finance.balance
              return <button className="v4-button" key={option.id} disabled={busy || insufficient} onClick={() => store.command('resolve_event', { work_id: event.work_id, event_id: event.event_id, option_id: option.id })}>{studioText(option.label)}<small>{insufficient ? bench.event.costShort : studioText(text(option.risk_hint, bench.event.noRiskNote))}{option.cost ? ` · ${money(option.cost)}` : ''}</small></button>
            })}</div>
          </article>
        })}
      </section>
      <ClosingPanel game={game} busy={busy} run={store.command} confirmClose={confirmClose} setConfirmClose={setConfirmClose} />
    </section>}

    {tab === 'staff' && <StaffGrowthPanel game={game} lastReport={lastReport} busy={busy} run={store.command} />}

    {tab === 'committee' && <section className="v4-section" aria-labelledby="archive-title">
      <div className="v4-section-title"><div><p className="v4-index">{bench.committee.index}</p><h2 id="archive-title">{bench.committee.title}</h2></div><p>{bench.committee.note}</p></div>
      <div className="v4-committee-grid">{game.committees.length === 0 ? <p className="v4-empty">{bench.committee.empty}</p> : game.committees.map((committee) => {
        const work = game.works.find((entry) => entry.id === committee.work_id) ?? game.archive.works.find((entry) => entry.id === committee.work_id)
        const members = Array.isArray(committee.members) ? committee.members as V4JsonObject[] : []
        return <article className="v4-committee" key={text(committee.id)}><div className="v4-subheading"><h3>{work ? ('offer' in work ? work.offer.name : work.name) : bench.workUnknown}</h3><span>{label(committeeStatusNames, committee.status)}</span></div><p>{fmt(bench.committee.formed, { week: number(committee.formed_week), closed: committee.closed_week === null || committee.closed_week === undefined ? bench.committee.notClosed : fmt(bench.weekValue, { week: number(committee.closed_week) }) })}</p><ul>{members.map((member) => <li key={text(member.partner_id)}>{text(game.partners.find((partner) => partner.id === member.partner_id)?.name, bench.committee.memberUnknown)}<span>{label(channelNames, member.channel)}</span></li>)}</ul></article>
      })}</div>
      <CommercialRecordsPanel game={game} />
      <SeriesPanel game={game} />
      {game.archive.company_result && <CompanyResultPanel result={game.archive.company_result} works={game.archive.works} />}
      <div className="v4-archive-list">{game.archive.works.length === 0 ? <p className="v4-empty">{bench.committee.archiveEmpty}</p> : [...game.archive.works].reverse().map((work) => <article className="v4-archive-card" key={work.id}>
        <header><div><span className="v4-tag">{pick(modeNames, work.mode)} · {label(sourceNames, work.source)}</span><h3>{work.name}</h3></div><div className="v4-rating"><span>{bench.committee.rating}</span><strong>{work.rating}</strong></div></header>
        <dl><div><dt>{bench.committee.fields.end}</dt><dd>{fmt(bench.weekValue, { week: work.end_week })} · {label(endReasonNames, work.end_reason)}</dd></div><div><dt>{bench.committee.fields.quality}</dt><dd>{work.quality_score}</dd></div><div><dt>{bench.committee.fields.bd}</dt><dd>{money(work.bd_revenue)}</dd></div><div><dt>{bench.committee.fields.pool}</dt><dd>{money(work.committee_pool)}</dd></div><div><dt>{bench.committee.fields.commercial}</dt><dd>{money(work.finance_summary.commercial_share)}</dd></div><div><dt>{bench.committee.fields.profit}</dt><dd>{signedMoney(work.finance_summary.profit)}</dd></div></dl>
        <div className="v4-table-wrap"><table><caption>{bench.committee.table.caption}</caption><thead><tr><th>{bench.committee.table.window}</th><th>{bench.committee.table.gross}</th><th>{bench.committee.table.net}</th><th>{bench.committee.table.owner}</th><th>{bench.committee.table.received}</th></tr></thead><tbody>{work.channel_breakdown.map((channel) => <tr key={channel.window}><th>{pick(channelNames, channel.window)}</th><td>{money(channel.gross)}</td><td>{money(channel.net)}</td><td>{channel.owner === 'company' ? bench.committee.table.company : bench.committee.table.poolCell}</td><td>{money(channel.company_received)}</td></tr>)}</tbody><tfoot><tr><th>{bench.committee.table.total}</th><td>{money(work.commercial_revenue)}</td><td>{money(work.committee_pool + work.bd_revenue)}</td><td>—</td><td>{money(work.finance_summary.commercial_share)}</td></tr></tfoot></table></div>
        <p className="v4-fineprint">{fmt(bench.committee.attribution, { team: work.team.map((member) => member.name).join('、') || bench.committee.noTeam })}</p>
        <TeamSnapshotTable team={work.team} caption={fmt(bench.committee.snapshotCaption, { name: work.name })} />
      </article>)}</div>
    </section>}

    {tab === 'ledger' && <section className="v4-section" aria-labelledby="ledger-title">
      <div className="v4-section-title"><div><p className="v4-index">{bench.ledger.index}</p><h2 id="ledger-title">{bench.ledger.title}</h2></div><p>{bench.ledger.note}</p></div>
      <div className="v4-ledger-summary"><div><span>{bench.ledger.opening}</span><strong>{money(game.finance.opening_funds)}</strong></div><span aria-hidden="true">＋</span><div><span>{bench.ledger.sum}</span><strong>{signedMoney(ledgerTotal)}</strong></div><span aria-hidden="true">＝</span><div><span>{bench.ledger.balance}</span><strong>{money(game.finance.balance)}</strong></div><b className={reconciled ? 'v4-ok' : 'v4-error'}>{reconciled ? bench.ledger.ok : bench.ledger.bad}</b></div>
      <div className="v4-supplier-strip">{reserved.map((supplier) => <div key={text(supplier.id)}><span>{text(supplier.name)}</span><strong>{supplier.used} / {number(supplier.capacity_per_week)}</strong><small>{bench.ledger.supplierUnit}</small></div>)}</div>
      <div className="v4-table-wrap"><table><caption>{bench.ledger.caption}</caption><thead><tr><th>{bench.ledger.cols.week}</th><th>{bench.ledger.cols.category}</th><th>{bench.ledger.cols.work}</th><th>{bench.ledger.cols.party}</th><th>{bench.ledger.cols.memo}</th><th>{bench.ledger.cols.amount}</th></tr></thead><tbody>{[...game.finance.entries].reverse().slice(0, 80).map((entry) => <tr key={entry.id}><th>{fmt(bench.weekValue, { week: entry.week })}</th><td>{label(ledgerNames, entry.category)}</td><td>{entry.work_id ? game.works.find((work) => work.id === entry.work_id)?.offer.name ?? game.archive.works.find((work) => work.id === entry.work_id)?.name ?? bench.workUnknown : bench.ledger.companyOnly}</td><td>{text(entry.counterparty, bench.ledger.noParty)}</td><td>{studioText(entry.memo)}</td><td className={entry.amount < 0 ? 'v4-negative' : 'v4-positive'}>{signedMoney(entry.amount)}</td></tr>)}</tbody></table>{game.finance.entries.length === 0 && <p className="v4-empty">{bench.ledger.empty}</p>}</div>
      <p className="v4-fineprint">{bench.ledger.footnote}</p>
    </section>}
    <footer className="v4-footer"><span>{bench.footer.left}</span><span>{bench.footer.right}</span></footer>
  </main>
}

type Run = (method: Parameters<ReturnType<typeof useGameStoreV4.getState>['command']>[0], input?: Record<string, unknown>) => Promise<boolean>

function SeriesPanel({ game }: { game: V4GameState }) {
  const works = new Map(game.archive.works.map((work) => [work.id, work]))
  return <section className="v4-subsection" aria-labelledby="series-title" data-testid="series-panel">
    <div className="v4-subheading"><h3 id="series-title">{bench.series.title}</h3><span>{fmt(bench.series.count, { count: game.archive.series.length })}</span></div>
    <p className="v4-fineprint">{bench.series.note}</p>
    {game.archive.series.length === 0 ? <p className="v4-empty">{bench.series.empty}</p> : <div className="v4-series-list">{game.archive.series.map((series) => <article className="v4-series-card" key={series.ip_id} data-testid="series-card">
      <header><div><span className="v4-tag">{bench.series.tag}</span><h4>{series.title}</h4></div><p>{fmt(bench.series.worksUnit, { count: series.works.length, week: series.last_week })}</p></header>
      <div className="v4-table-wrap"><table><caption>{bench.series.orderCaption}</caption><thead><tr><th>{bench.series.cols.work}</th><th>{bench.series.cols.endWeek}</th><th>{bench.series.cols.rating}</th><th>{bench.series.cols.quality}</th><th>{bench.series.cols.company}</th><th>{bench.series.cols.profit}</th></tr></thead><tbody>{series.works.map((id) => {
        const work = works.get(id)
        return work ? <tr key={id}><th>{work.name}</th><td>{fmt(bench.weekValue, { week: work.end_week })}</td><td>{work.rating}</td><td>{work.quality_score}</td><td>{money(work.finance_summary.commercial_share)}</td><td>{signedMoney(work.finance_summary.profit)}</td></tr> : null
      })}</tbody></table></div>
    </article>)}</div>}
  </section>
}

function CommercialRecordsPanel({ game }: { game: V4GameState }) {
  const [records, setRecords] = useState<V4CommercialRecords | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    setRecords(null)
    void commercialRecordsV4(game).then((result) => {
      if (active) setRecords(result)
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : bench.records.errorFallback)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [game])

  return <section className="v4-subsection" aria-labelledby="commercial-records-title">
    <div className="v4-subheading"><h3 id="commercial-records-title">{bench.records.title}</h3><span>{records ? fmt(bench.records.asOf, { week: records.as_of_week }) : bench.records.readonly}</span></div>
    <p className="v4-fineprint">{bench.records.note}</p>
    {loading && <p className="v4-empty">{bench.records.loading}</p>}
    {error && <p className="v4-error" role="alert">{fmt(bench.records.error, { message: rejectReason(error) })}</p>}
    {records && <>
      <div className="v4-ledger-summary" data-testid="commercial-records-totals">
        <div><span>{bench.records.totals.gross}</span><strong>{money(records.totals.gross_revenue)}</strong></div>
        <span aria-hidden="true">·</span>
        <div><span>{bench.records.totals.company}</span><strong>{money(records.totals.company_revenue)}</strong></div>
        <span aria-hidden="true">·</span>
        <div><span>{bench.records.totals.profit}</span><strong>{signedMoney(records.totals.project_profit)}</strong></div>
        <span aria-hidden="true">·</span>
        <div><span>{bench.records.totals.netCash}</span><strong>{signedMoney(records.net_cash_change)}</strong></div>
      </div>
      <div className="v4-table-wrap"><table data-testid="commercial-records-timeline">
        <caption>{fmt(bench.records.caption, { done: records.totals.completed_projects, unfinished: records.totals.unfinished_projects })}</caption>
        <thead><tr><th>{bench.records.cols.work}</th><th>{bench.records.cols.endWeek}</th><th>{bench.records.cols.outcome}</th><th>{bench.records.cols.gross}</th><th>{bench.records.cols.company}</th><th>{bench.records.cols.profit}</th><th>{bench.records.cols.cumGross}</th><th>{bench.records.cols.cumCompany}</th><th>{bench.records.cols.cumProfit}</th></tr></thead>
        <tbody>{records.records.map((record) => <tr key={record.work_id}>
          <th>{record.name}<small>{pick(modeNames, record.mode)}</small></th><td>{fmt(bench.weekValue, { week: record.end_week })}</td>
          <td>{record.completed ? pick(deliveryOutcomeNames, 'completed') : record.end_reason === 'aborted' ? pick(deliveryOutcomeNames, 'aborted') : bench.records.outcomeUnfinished}{record.forced ? bench.records.forcedTag : ''}</td>
          <td>{money(record.gross_revenue)}</td><td>{money(record.company_revenue)}</td><td>{signedMoney(record.project_profit)}</td>
          <td>{money(record.cumulative_gross_revenue)}</td><td>{money(record.cumulative_company_revenue)}</td><td>{signedMoney(record.cumulative_project_profit)}</td>
        </tr>)}</tbody>
      </table>{records.records.length === 0 && <p className="v4-empty">{bench.records.empty}</p>}</div>
    </>}
  </section>
}

function FacilityExpansionPanel({ game, busy, run }: { game: V4GameState; busy: boolean; run: Run }) {
  const [feedback, setFeedback] = useState<string | null>(null)
  const level = facilityExpansionLevel(game.company)
  const staffCount = game.staff.filter((member) => member.employment === 'core').length
  const capacity = V4_FACILITY_EXPANSION_CAPACITIES[level]
  const maintenance = V4_FACILITY_EXPANSION_MAINTENANCE[level]
  const maxed = level >= V4_FACILITY_EXPANSION_MAX_LEVEL
  const cost = maxed ? 0 : V4_FACILITY_EXPANSION_UPGRADE_COSTS[level]
  const insufficient = !maxed && level > 0 && game.finance.balance < cost
  const disabled = busy || game.company.status !== 'running' || level === 0 || maxed || insufficient
  const reason = game.company.status !== 'running' ? bench.facility.reasonStopped
    : level === 0 ? bench.facility.reasonFirst
      : maxed ? bench.facility.reasonMaxed
        : insufficient ? fmt(bench.facility.reasonShort, { cost: money(cost - game.finance.balance) }) : ''

  useEffect(() => setFeedback(null), [level])

  async function upgrade() {
    if (disabled) return
    const success = await run('upgrade_facility_expansion')
    setFeedback(success ? bench.facility.applied : null)
  }

  return <section className="v4-subsection v4-facility-panel" aria-labelledby="facility-title" data-testid="facility-expansion-panel">
    <div className="v4-subheading"><h3 id="facility-title">{bench.facility.title}</h3><span>{bench.facility.caption}</span></div>
    <div className="v4-facility-summary">
      <div><span>{bench.facility.level}</span><strong data-testid="facility-level">Lv.{level}</strong></div>
      <div><span>{bench.facility.coreCount}</span><strong data-testid="facility-core-count">{staffCount} / {capacity}</strong></div>
      <div><span>{bench.facility.maint}</span><strong>{money(maintenance)}</strong></div>
      <div><span>{bench.facility.nextCap}</span><strong>{maxed ? bench.facility.maxed : V4_FACILITY_EXPANSION_CAPACITIES[level + 1]}</strong></div>
    </div>
    <div className="v4-facility-next">
      <p>{level === 0 ? fmt(bench.facility.firstNote, { count: V4_FACILITY_EXPANSION_CAPACITIES[1] })
        : maxed ? bench.facility.allUnlocked
          : fmt(bench.facility.nextNote, { level: level + 1, cost: money(cost), maint: money(V4_FACILITY_EXPANSION_MAINTENANCE[level + 1]) })}</p>
      <button className="v4-button v4-primary" data-testid="facility-upgrade" disabled={disabled} onClick={() => void upgrade()}>{level === 0 ? bench.facility.waitFirst : maxed ? bench.facility.reachedMax : fmt(bench.facility.payUpgrade, { cost: money(cost) })}</button>
    </div>
    {(reason || feedback) && <p className="v4-fineprint" role="status">{feedback ?? reason}</p>}
    {staffCount > capacity && <p className="v4-error">{bench.facility.overCapacity}</p>}
    <p className="v4-fineprint">{bench.facility.note}</p>
  </section>
}

function StaffGrowthPanel({ game, lastReport, busy, run }: { game: V4GameState; lastReport: V4WeekReport | null; busy: boolean; run: Run }) {
  const reports = new Map(lastReport?.staff.map((entry) => [entry.staff_id, entry]) ?? [])
  const changedCount = lastReport?.staff.filter((entry) => Object.keys(entry.growth.experience_gain).length > 0
    || Object.keys(entry.growth.ability_gain).length > 0 || entry.growth.potential_revealed.length > 0).length ?? 0
  const activeDispatch = game.staff.filter((member) => member.dispatch_until_week === game.company.week + 1)
  return <section className="v4-section" aria-labelledby="staff-growth-title">
    <div className="v4-section-title"><div><p className="v4-index">{bench.growth.index}</p><h2 id="staff-growth-title">{bench.growth.title}</h2></div><p>{bench.growth.note}</p></div>
    <FacilityExpansionPanel game={game} busy={busy} run={run} />
    <div className="v4-dispatch-panel"><h3>{bench.growth.dispatchTitle}</h3><p>{bench.growth.dispatchNote}</p>
      <div className="v4-dispatch-grid">{game.staff.map((member) => {
        const resting = member.rest_until_week > 0 && member.rest_until_week >= game.company.week
        const dispatching = member.dispatch_until_week === game.company.week + 1
        const blocked = busy || resting || member.employment === 'temporary'
        return <label key={member.id}><span>{member.name}{dispatching ? ` · ${fmt(bench.growth.dispatchState, { ability: pick(abilityNames, member.dispatch_ability, member.dispatch_ability) })}` : ''}</span>
          <select aria-label={fmt(bench.growth.dispatchSelect, { name: member.name })} value={dispatching ? member.dispatch_ability : ''} disabled={blocked}
            onChange={(event) => run('assign_dispatch', { staff_id: member.id, ability: event.target.value })}>
            <option value="">{bench.growth.dispatchNone}</option>
            {V4_ABILITIES.map((ability) => <option value={ability} key={ability}>{fmt(bench.growth.dispatchOption, { ability: pick(abilityNames, ability) })}</option>)}
          </select>
          {blocked && !busy && <small className="v4-fineprint">{bench.growth.dispatchDisabled}</small>}
        </label>
      })}</div>
      {activeDispatch.length > 0 && <p className="v4-fineprint">{fmt(bench.growth.dispatchSummary, { count: activeDispatch.length })}</p>}
    </div>
    <div className="v4-growth-receipt" role="status" aria-live="polite">
      <strong>{lastReport ? fmt(bench.growth.receipt, { week: String(lastReport.week).padStart(3, '0') }) : bench.growth.receiptNone}</strong>
      <span>{lastReport ? ` · ${changedCount > 0 ? fmt(bench.growth.changed, { count: changedCount }) : bench.growth.unchanged}` : bench.growth.receiptHint}</span>
    </div>
    <div className="v4-growth-grid">{game.staff.map((member) => {
      const growth = reports.get(member.id)?.growth
      const project = game.works.find((work) => work.id === member.assignment_work_id)
      return <article className="v4-growth-card" key={member.id}>
        <header><div><span className="v4-tag">{member.employment === 'temporary' ? bench.growth.sealTemp : label(roleNames, member.role)}</span><h3>{member.name}</h3><p>{project?.offer.name ?? bench.growth.idle} · {fmt(bench.growth.status, { fatigue: member.fatigue, morale: member.morale })}</p></div><span className="v4-seal">{member.employment === 'temporary' ? bench.growth.sealTemp : bench.growth.sealCore}</span></header>
        {member.employment === 'temporary' && <p className="v4-fineprint">{bench.growth.tempNote}</p>}
        <div className="v4-ability-list">{V4_ABILITIES.map((ability) => {
          const current = member.abilities[ability]
          const revealed = member.revealed_potential[ability]
          const potential = member.potential[ability]
          const maxed = revealed && current >= potential
          const experienceGain = growth?.experience_gain[ability] ?? 0
          const abilityGain = growth?.ability_gain[ability] ?? 0
          const justRevealed = growth?.potential_revealed.includes(ability) ?? false
          return <div className={`v4-ability-row ${maxed ? 'is-maxed' : ''}`} key={ability}>
            <div className="v4-ability-heading"><span>{pick(abilityNames, ability)}</span><strong>{fmt(bench.growth.abilityValue, { current, cap: revealed ? fmt(bench.growth.abilityCap, { potential }) : '', maxed: maxed ? bench.growth.abilityMaxed : '' })}</strong></div>
            {revealed ? <progress max={100} value={current} aria-label={fmt(bench.growth.abilityAria, { name: member.name, ability: pick(abilityNames, ability) })} /> : <div className="v4-growth-hidden" aria-hidden="true" />}
            <small>{fmt(bench.growth.expLine, { value: experience(member.experience[ability]), note: revealed ? maxed ? bench.growth.expMaxed : '' : bench.growth.expHidden })}</small>
            {(experienceGain > 0 || abilityGain > 0 || justRevealed) && <div className="v4-growth-badges">
              {experienceGain > 0 && <span>{fmt(bench.growth.badgeExp, { value: experience(experienceGain) })}</span>}
              {abilityGain > 0 && <span>{fmt(bench.growth.badgeAbility, { value: abilityGain })}</span>}
              {justRevealed && <span>{bench.growth.badgePotential}</span>}
            </div>}
          </div>
        })}</div>
      </article>
    })}</div>
    {game.staff.length === 0 && <p className="v4-empty">{bench.growth.empty}</p>}
  </section>
}

function CompanyResultPanel({ result, works }: { result: V4CompanyResult; works: V4WorkRecord[] }) {
  const workNames = new Map(works.map((work) => [work.id, work.name]))
  const workName = (id: string | null) => id === null ? bench.result.repWorkNone : workNames.get(id) ?? bench.result.workUnknown
  const positive = result.evaluations.filter((entry) => entry.polarity === 'positive')
  const negative = result.evaluations.filter((entry) => entry.polarity === 'negative')
  const revealedMaxed = result.team.core_members.reduce((sum, member) => sum
    + member.maxed_dimensions.filter((ability) => member.revealed_potential[ability]).length, 0)
  const scores = [
    { label: bench.result.dims.quality[0], value: result.overall.quality, max: 20, note: bench.result.dims.quality[1] },
    { label: bench.result.dims.finance[0], value: result.overall.finance, max: 20, note: bench.result.dims.finance[1] },
    { label: bench.result.dims.influence[0], value: result.overall.influence, max: 15, note: bench.result.dims.influence[1] },
    { label: bench.result.dims.team[0], value: result.overall.team, max: 15, note: bench.result.dims.team[1] },
  ]
  return <section className="v4-company-result" aria-labelledby="company-result-title" data-testid="company-result">
    <header className="v4-final-heading">
      <div>
        <p className="v4-index">{bench.result.index}</p>
        <span className="v4-tag">{pick(endReasonNames, result.reason)}</span>
        <h2 id="company-result-title">{bench.result.title}</h2>
        <p>{fmt(bench.result.line, { weeks: result.weeks, count: result.total_projects, net: signedMoney(result.net_cash_change) })}</p>
      </div>
      <div className="v4-final-ending">
        <span>{bench.result.endingKicker}</span>
        <strong data-testid="company-ending">{pick(companyEndingNames, result.overall.ending)}</strong>
        <small>{fmt(bench.result.endingDetail, { base: pick(companyEndingNames, result.overall.base_ending), count: result.overall.achievement_promotions })}</small>
      </div>
    </header>

    <div className="v4-candidate-model">
      <div><strong>{bench.result.modelTitle}</strong><span>{fmt(bench.result.modelStatus, { status: label(evalModelStatusNames, result.overall.evaluation_model.status) })}</span></div>
      <p>{bench.result.modelNote}</p>
    </div>

    <dl className="v4-final-stats">
      <div><dt>{bench.result.stats.funds}</dt><dd>{money(result.final_funds)}</dd></div>
      <div><dt>{bench.result.stats.reputation}</dt><dd>{result.reputation}</dd></div>
      <div><dt>{bench.result.stats.completed}</dt><dd>{fmt(bench.result.unitWorks, { count: result.commercial.completed_projects })}</dd></div>
      <div><dt>{bench.result.stats.unfinished}</dt><dd>{fmt(bench.result.unitWorks, { count: result.commercial.unfinished_projects })}</dd></div>
      <div><dt>{bench.result.stats.gross}</dt><dd>{money(result.commercial.gross_revenue)}</dd></div>
      <div><dt>{bench.result.stats.company}</dt><dd>{money(result.commercial.company_revenue)}</dd></div>
      <div><dt>{bench.result.stats.profit}</dt><dd>{signedMoney(result.commercial.project_profit)}</dd></div>
      <div><dt>{bench.result.stats.archived}</dt><dd>{fmt(bench.result.unitWorks, { count: result.total_projects })}</dd></div>
    </dl>

    <section className="v4-final-section" aria-labelledby="company-score-title">
      <div className="v4-subheading"><h3 id="company-score-title">{bench.result.scoreTitle}</h3><span>{result.overall.score} / {result.overall.max_score}</span></div>
      <div className="v4-final-score-layout">
        <div className="v4-final-score-grid">{scores.map((item) => <article className="v4-final-score" key={item.label}>
          <div><span>{item.label}</span><strong>{item.value}<small> / {item.max}</small></strong></div>
          <progress max={item.max} value={item.value} aria-label={fmt(bench.result.scoreAria, { label: item.label })} />
          <p>{item.note}</p>
        </article>)}</div>
        <aside className="v4-portfolio-rating">
          <span>{bench.result.portfolioRating}</span>
          <strong data-testid="portfolio-rating">{result.rating}</strong>
          <p>{bench.result.portfolioNote}</p>
        </aside>
      </div>
    </section>

    <section className="v4-final-section" aria-labelledby="company-best-title">
      <div className="v4-subheading"><h3 id="company-best-title">{bench.result.bestTitle}</h3><span>{bench.result.bestHint}</span></div>
      {result.best_work ? <article className="v4-final-best">
        <div className="v4-rating"><span>{bench.result.bestRating}</span><strong>{result.best_work.rating}</strong></div>
        <div><h4>{result.best_work.name}</h4><p>{fmt(bench.result.bestMeta, { score: result.best_work.quality_score })}</p></div>
        <div className="v4-final-best-team"><span>{bench.result.bestTeam}</span><p>{result.best_work.team.map((member) => member.name).join('、') || bench.result.bestTeamEmpty}</p></div>
        <div className="v4-final-best-team-details"><TeamSnapshotTable team={result.best_work.team} caption={fmt(bench.committee.snapshotCaption, { name: result.best_work.name })} /></div>
      </article> : <p className="v4-empty">{bench.result.bestEmpty}</p>}
    </section>

    <section className="v4-final-section" aria-labelledby="company-evaluations-title">
      <div className="v4-subheading"><h3 id="company-evaluations-title">{bench.result.evalTitle}</h3><span>{bench.result.evalHint}</span></div>
      <div className="v4-final-evaluations">
        <article className="v4-final-evaluation is-positive"><h4>{bench.result.positive}</h4>{positive.length > 0 ? <ul>{positive.map((entry) => <li key={entry.code}>{pick(evaluationLabels, entry.code, studioText(entry.label))}</li>)}</ul> : <p>{bench.result.positiveEmpty}</p>}</article>
        <article className="v4-final-evaluation is-negative"><h4>{bench.result.negative}</h4>{negative.length > 0 ? <ul>{negative.map((entry) => <li key={entry.code}>{pick(evaluationLabels, entry.code, studioText(entry.label))}</li>)}</ul> : <p>{bench.result.negativeEmpty}</p>}</article>
      </div>
    </section>

    <section className="v4-final-section" aria-labelledby="company-team-title">
      <div className="v4-subheading"><h3 id="company-team-title">{bench.result.teamTitle}</h3><span>{bench.result.teamHint}</span></div>
      <dl className="v4-final-stats v4-final-staff-summary">
        <div><dt>{bench.result.teamStats.core}</dt><dd>{fmt(bench.result.unitPeople, { count: result.team.core_staff_count })}</dd></div>
        <div><dt>{bench.result.teamStats.temp}</dt><dd>{fmt(bench.result.unitPeople, { count: result.team.temporary_staff_count })}</dd></div>
        <div><dt>{bench.result.teamStats.avg}</dt><dd>{result.team.average_ability}</dd></div>
        <div><dt>{bench.result.teamStats.exp}</dt><dd>{experience(result.team.current_experience)}</dd></div>
        <div><dt>{bench.result.teamStats.revealed}</dt><dd>{result.team.revealed_potential_dimensions}</dd></div>
        <div><dt>{bench.result.teamStats.maxed}</dt><dd>{revealedMaxed}</dd></div>
      </dl>
      <p className="v4-fineprint">{bench.result.teamNote}</p>
      {result.team.core_members.length === 0 ? <p className="v4-empty">{bench.result.teamEmpty}</p> : <div className="v4-final-staff-grid">{result.team.core_members.map((member) => <article className="v4-final-staff-card" key={member.id}>
        <header><div><span className="v4-tag">{label(roleNames, member.role)}</span><h4>{member.name}</h4><p>{fmt(bench.result.repWork, { name: workName(member.representative_work_id) })}</p></div><span className="v4-seal">{bench.growth.sealCore}</span></header>
        <p className="v4-final-works">{fmt(bench.result.joinedWorks, { names: member.works.length > 0 ? member.works.map(workName).join('、') : bench.result.joinedWorksNone })}</p>
        <div className="v4-ability-list">{V4_ABILITIES.map((ability) => {
          const revealed = member.revealed_potential[ability]
          const maxed = revealed && member.maxed_dimensions.includes(ability)
          return <div className={`v4-ability-row ${maxed ? 'is-maxed' : ''}`} key={ability}>
            <div className="v4-ability-heading"><span>{pick(abilityNames, ability)}</span><strong>{member.abilities[ability]}{maxed ? bench.growth.abilityMaxed : ''}</strong></div>
            {revealed ? <progress max={100} value={member.abilities[ability]} aria-label={fmt(bench.result.finalAbilityAria, { name: member.name, ability: pick(abilityNames, ability) })} /> : <div className="v4-growth-hidden" aria-hidden="true" />}
            <small>{fmt(bench.result.memberExp, { value: experience(member.experience[ability]), state: revealed ? bench.result.revealedState : bench.result.hiddenState })}</small>
          </div>
        })}</div>
      </article>)}</div>}
      <p className="v4-fineprint">{bench.result.teamFootnote}</p>
    </section>
  </section>
}

function ProjectPanel({ game, work, busy, run }: { game: V4GameState; work: V4Project; busy: boolean; run: Run }) {
  const [confirmAbort, setConfirmAbort] = useState(false)
  const progress = progressOf(work)
  const gates = itemsOf(work).filter((item) => item.is_gate)
  const ready = gates.length > 0 && gates.every((item) => item.work_done * 1000 >= item.deliver_at * item.work_total)
  const changePlan = (patch: Partial<V4Project['plan']>) => run('set_work_plan', { work_id: work.id, plan: { ...work.plan, ...patch } })
  useEffect(() => setConfirmAbort(false), [work.id])
  return <article className="v4-project-panel">
    <header className="v4-project-heading"><div><span className="v4-tag">{pick(modeNames, work.mode)}</span><h3>{work.offer.name}</h3><p>{fmt(bench.project.opened, { opened: work.opened_week, deadline: work.deadline_week, supervisor: game.staff.find((member) => member.id === work.supervisor_staff_id)?.name ?? bench.project.supervisorVacant })}</p></div><div className="v4-progress"><strong>{progress.percent}%</strong><span>{fmt(bench.project.progressUnit, { done: progress.done, total: progress.total })}</span></div></header>
    <progress max={100} value={progress.percent} aria-label={fmt(bench.project.progressAria, { name: work.offer.name })} />
    <div className="v4-plan-grid"><label>{bench.project.planIntensity}<select value={work.plan.intensity} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ intensity: event.target.value })}>{(['low', 'standard', 'high'] as const).map((value) => <option value={value} key={value}>{pick(effortNames, value)}</option>)}</select></label><label>{bench.project.planFocus}<select value={work.plan.focus} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ focus: event.target.value })}>{(['quality', 'schedule', 'cost'] as const).map((value) => <option value={value} key={value}>{pick(priorityNames, value)}</option>)}</select></label><label>{bench.project.planOutsource}<select value={work.plan.outsourcing} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ outsourcing: event.target.value })}>{(['none', 'gap_fill', 'aggressive'] as const).map((value) => <option value={value} key={value}>{pick(outsourcePolicyNames, value)}</option>)}</select></label><label className="v4-check"><input type="checkbox" checked={work.plan.overtime} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ overtime: event.target.checked })} />{bench.project.planOvertime}</label></div>
    <div className="v4-project-columns"><section aria-labelledby={`staff-${work.id}`}><div className="v4-subheading"><h4 id={`staff-${work.id}`}>{bench.project.staffSection}</h4><span>{bench.project.staffSectionHint}</span></div>{game.staff.map((member) => {
      const supervisor = work.supervisor_staff_id === member.id
      const resting = member.rest_until_week > 0 && member.rest_until_week >= game.company.week
      const fit = professionFitCounts(itemsOf(work), member.role)
      return <label className="v4-staff-row" key={member.id}><span><strong>{member.name}</strong><small>{fmt(bench.project.staffRow, { role: label(roleNames, member.role), talent: label(shortTalentNames, member.talent_type), fatigue: member.fatigue, salary: money(member.weekly_salary) })}</small><small>{fmt(bench.project.staffFit, fit)}</small></span><select aria-label={fmt(bench.project.staffAria, { name: member.name })} value={member.assignment_work_id ?? ''} disabled={busy || supervisor || resting || work.status !== 'producing'} onChange={(event) => run('assign_staff', { staff_id: member.id, work_id: event.target.value || null })}><option value="">{bench.project.idleOption}</option>{game.works.filter((entry) => entry.status === 'producing').map((entry) => <option value={entry.id} key={entry.id}>{entry.offer.name}</option>)}</select>{resting && <small className="v4-fineprint">{fmt(bench.project.staffResting, { week: member.rest_until_week })}</small>}{supervisor && <small className="v4-fineprint">{bench.project.staffBlocked}</small>}</label>
    })}</section><section aria-labelledby={`items-${work.id}`}><div className="v4-subheading"><h4 id={`items-${work.id}`}>{bench.project.itemSection}</h4><span>{fmt(bench.project.gateCount, { done: gates.filter((item) => item.work_done * 1000 >= item.deliver_at * item.work_total).length, total: gates.length })}</span></div><div className="v4-item-list">{itemsOf(work).map((item) => <div key={item.id} className={item.is_gate ? 'is-gate' : ''}><span>{pick(workItemNames, item.key, bench.project.itemUnknown)}{item.is_gate ? bench.project.gateTag : ''}<small>{fmt(bench.project.itemMeta, { ability: pick(abilityNames, item.ability), rate: thousandRate(item.deliver_at) })}</small></span><strong>{item.work_done}/{item.work_total}</strong></div>)}</div></section></div>
    {work.status === 'producing' && <div className="v4-project-actions">
      <button className="v4-button v4-primary" disabled={busy || !ready || game.company.status !== 'running'} onClick={() => run('deliver_work', { work_id: work.id })}>{bench.project.deliver}<small>{ready ? bench.project.deliverReady : bench.project.deliverNotReady}</small></button>
      <button className="v4-button v4-abort" disabled={busy || game.company.status !== 'running' || game.company.week > work.deadline_week} onClick={() => setConfirmAbort(true)}>{bench.project.abort}</button>
    </div>}
    {confirmAbort && work.status === 'producing' && <div className="v4-danger v4-abort-confirm">
      <p>{bench.project.abortWarn}</p>
      <button className="v4-button" disabled={busy} onClick={async () => {
        const success = await run('abort_work', { work_id: work.id })
        if (success) setConfirmAbort(false)
      }}>{bench.project.abortConfirm}</button>
      <button className="v4-text-button" disabled={busy} onClick={() => setConfirmAbort(false)}>{bench.project.abortCancel}</button>
    </div>}
  </article>
}

function RecruitmentPanel({ game, busy, run }: { game: V4GameState; busy: boolean; run: Run }) {
  const temporaryWork = game.works.find((work) => work.status === 'producing')
  return <>
    <section className="v4-subsection" aria-labelledby="recruit-title"><div className="v4-subheading"><h3 id="recruit-title">{bench.recruit.coreTitle}</h3><button className="v4-text-button" disabled={busy || game.company.status !== 'running' || game.recruitment.last_scout_week === game.company.week} onClick={() => run('scout')}>{bench.recruit.weekly}</button></div>
      {game.recruitment.pool.length === 0 ? <p className="v4-empty">{bench.recruit.coreEmpty}</p> : <div className="v4-recruit-list">{game.recruitment.pool.map((candidate) => <article key={candidate.staff.id}><div><strong>{candidate.staff.name}</strong><span>{label(roleNames, candidate.staff.role)} · {label(talentNames, candidate.staff.talent_type)}</span><small>{fmt(bench.recruit.coreDetail, { max: Math.max(...Object.values(candidate.staff.abilities)), potential: potentialSummary(candidate.staff), fee: money(candidate.staff.signing_fee), expires: candidate.expires_week !== null ? fmt(bench.recruit.expiresAt, { week: candidate.expires_week }) : '' })}</small></div><button className="v4-button" disabled={busy || game.company.status !== 'running'} onClick={() => run('hire_core', { staff_id: candidate.staff.id })}>{bench.recruit.hireCore}</button></article>)}</div>}
      <p className="v4-fineprint">{bench.recruit.coreNote}</p>
    </section>
    <section className="v4-subsection" aria-labelledby="temporary-recruit-title"><div className="v4-subheading"><h3 id="temporary-recruit-title">{bench.recruit.tempTitle}</h3><span>{bench.recruit.tempHint}</span></div>
      {game.temporary_candidates.length === 0 ? <p className="v4-empty">{bench.recruit.tempEmpty}</p> : <div className="v4-recruit-list">{game.temporary_candidates.map((candidate) => <article key={candidate.staff.id}><div><strong>{candidate.staff.name}</strong><span>{label(roleNames, candidate.staff.role)} · {label(talentNames, candidate.staff.talent_type)}</span><small>{fmt(bench.recruit.tempDetail, { max: Math.max(...Object.values(candidate.staff.abilities)), fee: money(candidate.staff.signing_fee) })}</small></div><button className="v4-button" disabled={busy || !temporaryWork || game.company.status !== 'running'} onClick={() => { if (temporaryWork) void run('hire_temporary', { work_id: temporaryWork.id, candidate_id: candidate.staff.id }) }}>{bench.recruit.hireTemp}<small>{temporaryWork ? fmt(bench.recruit.hireTempJoin, { name: temporaryWork.offer.name }) : bench.recruit.hireTempNeed}</small></button></article>)}</div>}
      <p className="v4-fineprint">{bench.recruit.tempNote}</p>
    </section>
  </>
}

function SupplierPanel({ game, work, busy, run }: { game: V4GameState; work: V4Project | null; busy: boolean; run: Run }) {
  const items = useMemo(() => {
    if (!work) return []
    const all = new Map(itemsOf(work).map((item) => [item.id, item]))
    return [...all.values()].filter((item) => item.outsourceable && !item.is_gate && item.work_done < item.work_total && item.deps.every((id) => {
      const dependency = all.get(id)
      return dependency && dependency.work_done * 1000 >= dependency.deliver_at * dependency.work_total
    }))
  }, [work])
  const [itemId, setItemId] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [amount, setAmount] = useState(1)
  const [mode, setMode] = useState<'normal' | 'emergency'>('normal')
  const [packageEpisodeId, setPackageEpisodeId] = useState('')
  const [packageSupplierId, setPackageSupplierId] = useState('')
  const item = items.find((entry) => entry.id === itemId) ?? items[0]
  const suppliers = game.suppliers.filter((supplier) => number(supplier.unlocked_week) <= game.company.week)
  const matchingSuppliers = suppliers.filter((entry) => (entry.specialties as string[] ?? []).includes(item?.ability))
  const supplier = matchingSuppliers.find((entry) => entry.id === supplierId) ?? matchingSuppliers[0]
  const activeContracts = game.contracts.filter((contract) => contract.status === 'active')
  useEffect(() => {
    setItemId(items[0]?.id ?? '')
    setSupplierId('')
    setAmount(1)
  }, [work?.id])
  const reserved = game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === supplier?.id).reduce((sum, contract) => sum + number(contract.weekly_cap), 0)
  const room = item ? item.work_total - item.work_done - game.contracts.filter((contract) => contract.status === 'active' && contract.item_id === item.id).reduce((sum, contract) => sum + number(contract.work_total) - number(contract.work_done), 0) : 0
  const capacity = supplier ? number(supplier.capacity_per_week) - reserved : 0
  const fee = supplier && amount > 0 ? Math.floor(amount * number(supplier.price_per_unit) * (mode === 'emergency' ? 1.4 : 1)) : 0

  // DEC-Q10-001：整集打包的前端只读预筛选，真正的原子预检在规则核心。
  const packageEpisodes = useMemo(() => (work?.episodes ?? []).filter((episode) => episode.stages.some((stage) => {
    const order = V4_STAGES.indexOf(stage.key)
    return order >= 1 && order <= 4 && stage.items.some((item) => item.outsourceable && !item.is_gate && item.work_done < item.work_total)
  })), [work])
  const packageEpisode = packageEpisodes.find((episode) => episode.id === packageEpisodeId) ?? packageEpisodes[0]
  const packageItems = useMemo(() => (packageEpisode?.stages ?? []).flatMap((stage) => {
    const order = V4_STAGES.indexOf(stage.key)
    return order >= 1 && order <= 4 ? stage.items.filter((item) => item.outsourceable && !item.is_gate && item.work_done < item.work_total) : []
  }), [packageEpisode])
  const packageAbilities = useMemo(() => new Set(packageItems.map((item) => item.ability)), [packageItems])
  const packageSuppliers = suppliers.filter((entry) => number(entry.capacity_per_week) >= 40
    && [...packageAbilities].every((ability) => (entry.specialties as string[] ?? []).includes(ability)))
  const packageSupplier = packageSuppliers.find((entry) => entry.id === packageSupplierId) ?? packageSuppliers[0]
  const packageFee = packageSupplier ? Math.floor(packageItems.reduce((sum, item) => sum + (item.work_total - item.work_done) * number(packageSupplier.price_per_unit), 0) * 1.2) : 0
  const packageCapacity = packageSupplier ? Math.floor(number(packageSupplier.capacity_per_week) * number(packageSupplier.speed) / 100) : 0

  const itemKeys = useMemo(() => new Map(game.works.flatMap(itemsOf).map((item) => [item.id, item.key])), [game.works])
  const itemLabel = (id: unknown) => {
    const key = itemKeys.get(text(id))
    return key ? pick(workItemNames, key, bench.outsource.itemUnknown) : bench.outsource.itemUnknown
  }
  if (!work || work.status !== 'producing') return null
  return <section className="v4-subsection" aria-labelledby="outsource-title"><div className="v4-section-title"><div><p className="v4-index">{bench.outsource.index}</p><h3 id="outsource-title">{bench.outsource.title}</h3></div><p>{bench.outsource.note}</p></div>
    {items.length === 0 && <p className="v4-empty">{bench.outsource.noItems}</p>}
    {items.length > 0 && matchingSuppliers.length === 0 && <p className="v4-empty">{bench.outsource.noSuppliers}</p>}
    {items.length > 0 && matchingSuppliers.length > 0 && <form className="v4-outsource-form" onSubmit={(event) => { event.preventDefault(); if (item && supplier) run('sign_outsourcing', { work_id: work.id, item_id: item.id, supplier_id: supplier.id, work_total: amount, mode }) }}>
      <label>{bench.outsource.itemLabel}<select value={item?.id ?? ''} onChange={(event) => { setItemId(event.target.value); setSupplierId('') }}>{items.map((entry) => <option key={entry.id} value={entry.id}>{fmt(bench.outsource.itemOption, { name: pick(workItemNames, entry.key, bench.outsource.itemUnknown), ability: pick(abilityNames, entry.ability), left: entry.work_total - entry.work_done })}</option>)}</select></label>
      <label>{bench.outsource.supplierLabel}<select value={text(supplier?.id, '')} onChange={(event) => setSupplierId(event.target.value)}>{matchingSuppliers.map((entry) => <option key={text(entry.id)} value={text(entry.id)}>{fmt(bench.outsource.supplierOption, { name: text(entry.name), left: number(entry.capacity_per_week) - game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === entry.id).reduce((sum, contract) => sum + number(contract.weekly_cap), 0) })}</option>)}</select></label>
      <label>{bench.outsource.workloadLabel}<input type="number" min={1} max={Math.max(1, Math.min(room, capacity))} value={amount} onChange={(event) => setAmount(Number(event.target.value))} /></label>
      <label>{bench.outsource.modeLabel}<select value={mode} onChange={(event) => setMode(event.target.value as 'normal' | 'emergency')}><option value="normal">{pick(outsourceModeNames, 'normal')}</option><option value="emergency">{bench.outsource.rushRate}</option></select></label>
      <div className="v4-quote"><span>{bench.outsource.quote}</span><strong>{money(fee)}</strong><small>{fmt(bench.outsource.capacityHint, { value: capacity })}</small></div>
      <button className="v4-button v4-primary" disabled={busy || !item || !supplier || amount < 1 || amount > Math.min(room, capacity) || fee > game.finance.balance}>{bench.outsource.sign}</button>
    </form>}
    <div className="v4-dispatch-panel">
      <h3>{bench.outsource.packageTitle}</h3>
      <p>{bench.outsource.packageNote}</p>
      {packageEpisodes.length === 0 ? <p className="v4-empty">{bench.outsource.packageNoEligible}</p>
        : packageSuppliers.length === 0 ? <p className="v4-empty">{bench.outsource.packageNoSupplier}</p>
        : <form className="v4-outsource-form" onSubmit={(event) => { event.preventDefault(); if (packageEpisode && packageSupplier) run('package_episode', { work_id: work.id, episode_id: packageEpisode.id, supplier_id: packageSupplier.id }) }}>
          <label>{bench.outsource.packageEpisodeLabel}<select value={packageEpisode.id} onChange={(event) => { setPackageEpisodeId(event.target.value); setPackageSupplierId('') }}>{packageEpisodes.map((episode) => <option key={episode.id} value={episode.id}>{fmt(bench.outsource.packageEpisodeOption, { index: episode.index, id: episode.id })}</option>)}</select></label>
          <label>{bench.outsource.packageSupplierLabel}<select value={text(packageSupplier.id, '')} onChange={(event) => setPackageSupplierId(event.target.value)}>{packageSuppliers.map((entry) => <option key={text(entry.id)} value={text(entry.id)}>{fmt(bench.outsource.supplierOption, { name: text(entry.name), left: number(entry.capacity_per_week) - game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === entry.id).reduce((sum, contract) => sum + number(contract.weekly_cap), 0) })}</option>)}</select></label>
          <div className="v4-quote"><span>{fmt(bench.outsource.packageHint, { fee: money(packageFee), capacity: packageCapacity })}</span></div>
          <button className="v4-button v4-primary" disabled={busy || packageItems.length === 0 || packageFee > game.finance.balance}>{bench.outsource.packageAction}</button>
        </form>}
    </div>
    {activeContracts.length === 0 ? <p className="v4-empty">{bench.outsource.noContracts}</p> : <div className="v4-contract-list">{activeContracts.map((contract) => <div key={text(contract.id)}><strong>{text(game.suppliers.find((supplier) => supplier.id === contract.supplier_id)?.name)}</strong><span>{fmt(bench.outsource.contractMeta, { work: text(game.works.find((entry) => entry.id === contract.work_id)?.offer.name), item: itemLabel(contract.item_id) })}</span><span>{fmt(bench.outsource.contractProgress, { done: number(contract.work_done), total: number(contract.work_total), cap: number(contract.weekly_cap) })}</span></div>)}</div>}
  </section>
}

function ClosingPanel({ game, busy, run, confirmClose, setConfirmClose }: { game: V4GameState; busy: boolean; run: Run; confirmClose: boolean; setConfirmClose: (value: boolean) => void }) {
  return <section className="v4-subsection" aria-labelledby="closing-title"><div className="v4-subheading"><h3 id="closing-title">{bench.closing.title}</h3><span>{pick(companyStatusNames, game.company.status)}</span></div>
    {game.company.status === 'running' && (confirmClose ? <div className="v4-danger"><p>{bench.closing.confirmNote}</p><button className="v4-button" disabled={busy} onClick={() => { run('end_company'); setConfirmClose(false) }}>{bench.closing.confirmBtn}</button><button className="v4-text-button" onClick={() => setConfirmClose(false)}>{bench.closing.keepBtn}</button></div> : <button className="v4-text-button" disabled={busy || game.events.pending.length > 0} onClick={() => setConfirmClose(true)}>{bench.closing.endBtn}</button>)}
    {game.works.filter((work) => work.status === 'delivering').map((work) => <div className="v4-delivery-row" key={work.id}><span>{fmt(bench.closing.delivering, { name: work.offer.name })}</span><button className="v4-button" disabled={busy} onClick={() => run('finalize_delivery', { work_id: work.id })}>{bench.closing.finalize}</button></div>)}
    {game.company.status === 'ended' && !game.archive.company_result && <button className="v4-button v4-primary" disabled={busy} onClick={() => run('finalize_company')}>{bench.closing.summary}</button>}
  </section>
}
