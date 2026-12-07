import { EPISODE_STAGES, sumWork } from './model'
import type { Ability, CompanyClosing, EpisodeStage, Facility, LedgerCategory, LedgerEntry, MarketOffer, Mode, PartnerRelationship, Project, ProjectWeekLine, PrototypeData, RiskSignal, Role, Scale, StaffWeekLine, WeeklyReceipt, WorkItem, WorkRecord, WorkState } from './model'
import type { V4GameState, V4LedgerEntry, V4OutsourcingContract, V4PendingEvent, V4Project, V4WeekReport, V4WorkItem, V4WorkPlan } from './v4Types'
import { HORIZON_WEEKS } from './v4Types'
import type { V4WeekPreview } from '../types/gameV4'
import { V4_FACILITY_EXPANSION_CAPACITIES, V4_FACILITY_EXPANSION_MAINTENANCE, V4_FACILITY_EXPANSION_MAX_LEVEL, V4_FACILITY_EXPANSION_UPGRADE_COSTS } from '../types/gameV4State'
import { cashCategoryNames, companyStatusNames, deliveryOutcomeNames, endReasonNames, episodeStageNames, episodeStageShortNames, eventEffectNames, eventNames, eventOptionKindNames, fmt, genreNames, ledgerNames, money, narration, panels, partnerStatusNames, pick, riskLevel, studioText, ui, workItemNames } from '../copy'
import { genreHeatTone } from '../services/genreHeat'

const itemName = (key: string) => workItemNames[key] ?? ui.unknownItem
const ledgerCategory = (category: string): LedgerCategory => ({
  contract_received: 'contract', investment_paid: 'investment', commercial_share_received: 'commercial', success_reward_received: 'commercial',
  salary: 'salary', operations: 'operations', production: 'production', temporary: 'temporary', outsourcing: 'outsourcing',
  events: 'event', extension: 'extension', penalty: 'penalty', development: 'development', distribution: 'distribution',
} as Record<string, LedgerCategory>)[category] ?? 'development'
/* 流水事由：核心只在部分条目上写了人话，其余是内部标识，一律回落到账目类别名 */
const ledgerLabel = (state: V4GameState, entry: V4LedgerEntry): string => {
  const base = cashCategoryNames[entry.category] ?? ledgerNames[entry.category] ?? ui.unknown
  const member = state.staff.find((staff) => staff.id === entry.memo)
  if (member) return `${base} · ${member.name}`
  if (/[\u3400-\u9fff]/.test(entry.memo)) return studioText(entry.memo)
  const title = state.works.find((candidate) => candidate.id === entry.work_id)?.offer.name
    ?? state.archive.works.find((candidate) => candidate.id === entry.work_id)?.name
  return title ? `${base} · 《${title}》` : base
}

function itemState(item: V4WorkItem, allItems: V4WorkItem[]): WorkState {
  const byId = new Map(allItems.map((candidate) => [candidate.id, candidate]))
  const reached = (candidate: V4WorkItem) => BigInt(candidate.work_done) * 1000n >= BigInt(candidate.deliver_at) * BigInt(candidate.work_total)
  const blocked = (candidate: V4WorkItem, seen = new Set<string>()): boolean => candidate.deps.some((id) => {
    if (seen.has(id)) return true
    const dep = byId.get(id)
    return dep !== undefined && (!reached(dep) || blocked(dep, new Set([...seen, id])))
  })
  if (blocked(item)) return 'blocked'
  if (reached(item)) return item.work_done >= item.work_total ? 'completed' : 'delivered'
  return item.work_done > 0 ? 'active' : 'ready'
}

function adaptItem(item: V4WorkItem, stage: EpisodeStage | null, allItems: V4WorkItem[]): WorkItem {
  return {
    key: item.key, name: itemName(item.key), stage, ability: item.ability as Ability,
    workTotal: item.work_total, workDone: item.work_done, deliverAt: item.deliver_at,
    deliverPoints: Math.ceil(item.work_total * item.deliver_at / 1000), isGate: item.is_gate,
    deps: item.deps.map((id) => byIdName(allItems, id)), state: itemState(item, allItems),
  }
}

const byIdName = (items: V4WorkItem[], id: string) => items.find((item) => item.id === id)?.key ?? ui.unknownItem
const allProjectItems = (project: V4Project) => [...project.common.items, ...project.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
const participationNote = (state: V4GameState, workId: string, itemId: string, week: number) => {
  const project = state.works.find((work) => work.id === workId)
  const item = project ? allProjectItems(project).find((candidate) => candidate.id === itemId) : undefined
  return fmt(narration.staffRecent, { week, work: project?.offer.name ?? narration.settlement.unknownWork, item: item ? itemName(item.key) : ui.unknown })
}
const qualityDimensions = ['story', 'direction', 'drawing', 'animation', 'art', 'sound'] as const
const displayQuality = (value: number) => Math.min(100, Math.max(0, value))
const roundedMean = (values: number[]) => values.length === 0 ? 0 : Math.floor((values.reduce((sum, value) => sum + value, 0) + Math.floor(values.length / 2)) / values.length)
const qualityMean = (project: V4Project) => {
  const episodes = project.episodes.map((episode) => {
    const stages = episode.stages.map((stage) => {
      const weightTotal = stage.items.reduce((sum, item) => sum + Math.max(item.work_total, 0), 0)
      return qualityDimensions.map((dimension) => weightTotal === 0 ? 0 : Math.floor((stage.items.reduce((sum, item) => sum + item.quality[dimension] * Math.max(item.work_total, 0), 0) + Math.floor(weightTotal / 2)) / weightTotal))
    })
    return qualityDimensions.map((_, dimension) => roundedMean(stages.map((stage) => stage[dimension])))
  })
  return roundedMean(qualityDimensions.map((_, dimension) => roundedMean(episodes.map((episode) => episode[dimension]))))
}
const plan = (source: V4WorkPlan, sinceWeek: number) => ({
  effort: ({ low: 'conservative', standard: 'standard', high: 'focused' } as const)[source.intensity],
  priority: source.focus,
  outsource: ({ none: 'off', gap_fill: 'gap', aggressive: 'active' } as const)[source.outsourcing],
  rush: source.overtime ? 'conditional' as const : 'off' as const,
  sinceWeek,
})
const focusLabel = (source: V4WorkPlan, project: V4Project) => {
  if (!source.target) return null
  if (source.target.kind === 'stage') return pick(episodeStageNames, source.target.id, ui.unknownItem)
  return fmt(narration.focusEpisode, { no: project.episodes.find((episode) => episode.id === source.target?.id)?.index ?? '—' })
}

function adaptProject(source: V4Project, state: V4GameState): Project {
  const allItems = allProjectItems(source)
  const episodes = source.episodes.map((episode) => {
    const workItems = episode.stages.flatMap((stage) => stage.items.map((item) => adaptItem(item, stage.key, allItems)))
    const stages = Object.fromEntries(EPISODE_STAGES.map((stage) => [stage, sumWork(workItems.filter((item) => item.stage === stage))])) as Project['episodes'][number]['stages']
    return {
      index: episode.index, title: fmt(narration.focusEpisode, { no: episode.index }), status: workItems.some((item) => item.workDone > 0) ? 'producing' as const : 'not_started' as const,
      targetWeek: source.deadline_week, isFocus: source.plan.target?.kind === 'episode' && source.plan.target.id === episode.id,
      workItems, work: sumWork(workItems), stages, note: narration.episodeNote,
    }
  })
  const workItems = [...source.common.items.map((item) => adaptItem(item, null, allItems)), ...episodes.flatMap((episode) => episode.workItems)]
  /* 单集算不算交出去：这一集的每件活都过了最低交付线，和 itemState 用同一把尺子。 */
  const deliveredEpisodeCount = episodes.filter((episode) => episode.workItems.length > 0
    && episode.workItems.every((item) => item.state === 'delivered' || item.state === 'completed')).length
  const entries = state.finance.entries.filter((entry) => entry.work_id === source.id)
  const amount = (category: string) => entries.filter((entry) => entry.category === category).reduce((sum, entry) => sum + entry.amount, 0)
  const committee = source.committee_id ? state.committees.find((item) => item.id === source.committee_id) : undefined
  return {
    id: source.id, title: source.offer.name, source: source.offer.source, scale: source.offer.scale, mode: source.mode,
    status: source.status === 'delivering' ? 'wrapping' : 'producing', startWeek: source.opened_week, deadlineWeek: source.deadline_week,
    episodeCount: episodes.length, deliveredEpisodeCount, work: sumWork(workItems), commonWork: sumWork(source.common.items.map((item) => adaptItem(item, null, allItems))),
    completion: sumWork(workItems).percent, commonItems: source.common.items.map((item) => adaptItem(item, null, allItems)), episodes,
    focusLabel: focusLabel(source.plan, source), plannedCompletion: null, quality: displayQuality(qualityMean(source)), audienceExpectation: null,
    commercialPotential: source.offer.commercial_potential, plan: plan(source.plan, source.opened_week), planGaps: [],
    teamIds: state.staff.filter((staff) => staff.assignment_work_id === source.id).map((staff) => staff.id), conflicts: [],
    risks: [] as RiskSignal[],
    committee: committee?.members.map((member) => ({
      id: member.partner_id, name: state.partners.find((partner) => partner.id === member.partner_id)?.name ?? ui.unknown,
      channel: member.channel, investPercent: null, since: committee.formed_week,
    })) ?? [],
    account: {
      contractBudget: source.offer.contract_budget, received: amount('contract_received'), investmentTotal: source.investment.total,
      companyInvestPercent: source.investment.percent, productionCost: -amount('production'), outsourcingCost: -amount('outsourcing'),
      projectedCommercial: panels.projectAccount.values.unsettled, balance: entries.reduce((sum, entry) => sum + entry.amount, 0),
    },
    series: null, marks: ['confirmed'],
  }
}

function adaptEvent(event: V4PendingEvent) {
  const title = pick(eventNames, event.event_id, studioText(event.name))
  const effectText = (effect: { target: string; stage: string; value: number }) =>
    `${pick(eventEffectNames, effect.target, ui.unknown)}${effect.stage ? `（${pick(episodeStageShortNames, effect.stage, ui.unknown)}）` : ''} ${effect.value >= 0 ? '+' : ''}${effect.value}`
  return {
    /* 作用范围由核心的快照键决定：缺失即项目级（与核心解码同一口径），不按事件名猜。 */
    id: event.event_id, scope: event.scope === 'company' ? 'company' as const : 'project' as const, projectId: event.work_id, tier: 'normal' as const,
    title, description: fmt(narration.eventDescription, { week: event.triggered_week, count: event.options.length }),
    signals: event.options.map((option) => studioText(option.risk_hint)).filter(Boolean),
    options: event.options.map((option) => ({
      id: option.id, label: studioText(option.label), cost: option.cost,
      gain: [option.effects.map(effectText).join('、'), option.vendor_request ? fmt(narration.emergencyOutsource, { points: option.vendor_request.work_total }) : ''].filter(Boolean).join('、') || narration.noEffect,
      risk: riskLevel(option.risk_hint),
      riskNote: studioText(option.risk_hint || panels.event.values.noRisk), fits: pick(eventOptionKindNames, option.kind, panels.event.values.kindUnknown),
    })),
    outcomes: Object.fromEntries(event.options.map((option) => [option.id, fmt(narration.eventOutcome, { title, option: studioText(option.label) })])),
    deadlineWeek: event.expires_week,
    viewed: event.viewed,
  }
}

export function refreshReceipt(state: V4GameState, receipt: WeeklyReceipt): WeeklyReceipt {
  const current = adaptReceipt(state)
  return { ...receipt, state: current.state, stateNote: current.stateNote, closing: current.closing, rejected: receipt.rejected, event: current.event, nextFocus: current.nextFocus }
}

function adaptReceipt(state: V4GameState, report?: V4WeekReport): WeeklyReceipt {
  const previous = report ? { ...state, finance: { ...state.finance, balance: state.finance.balance - report.funds.delta } } : state
  const event = state.events.pending[0] ? adaptEvent(state.events.pending[0]) : null
  const closing = state.company.status !== 'running'
  const projectLines: ProjectWeekLine[] = report?.works.flatMap((work) => work.items.map((item) => {
    const project = state.works.find((candidate) => candidate.id === work.work_id)
    const allItems = project ? allProjectItems(project) : []
    const source = allItems.find((candidate) => candidate.id === item.item_id)
    const episode = project?.episodes.find((candidate) => candidate.stages.some((stage) => stage.items.some((entry) => entry.id === item.item_id)))
    return {
      projectId: work.work_id, title: project?.offer.name ?? narration.settlement.unknownWork, episodeIndex: episode?.index ?? null,
      stage: project?.episodes.flatMap((entry) => entry.stages).find((entry) => entry.items.some((candidate) => candidate.id === item.item_id))?.key ?? null,
      itemKey: source?.key ?? ui.unknownItem, itemId: item.item_id, workDelta: item.points, qualityDelta: item.quality_gain,
      detail: fmt(narration.workDoneLine, { points: item.points }), reason: narration.workReason,
    }
  })) ?? []
  const staffLines: StaffWeekLine[] = report?.staff.map((line) => {
    const staff = state.staff.find((candidate) => candidate.id === line.staff_id)
    return { staffId: line.staff_id, name: staff?.name ?? ui.unknown, fatigueDelta: line.fatigue - (previous.staff.find((candidate) => candidate.id === line.staff_id)?.fatigue ?? line.fatigue), moraleDelta: line.morale - (previous.staff.find((candidate) => candidate.id === line.staff_id)?.morale ?? line.morale), note: line.produced > 0 ? fmt(narration.staffProduced, { points: line.produced }) : narration.staffRest }
  }) ?? []
  const companyClosing: CompanyClosing | null = closing ? {
    reason: state.company.end_reason === 'bankrupt' ? 'bankrupt' : 'voluntary', cash: state.finance.balance,
    pendingProjectIds: state.works.map((work) => work.id), allowedActions: state.company.status === 'ended' ? [narration.closingAllowed.finalize] : [narration.closingAllowed.settleWorks],
    blockedActions: narration.closingBlocked,
  } : null
  const eventOutcomes = report?.events.expired?.map(() => narration.expiredEvent) ?? []
  const dash = '—'
  const settlementLines = report?.settlements.map((entry) => {
    const workId = typeof entry.work_id === 'string' ? entry.work_id : narration.settlement.unknownWork
    const archived = state.archive.works.find((work) => work.id === entry.work_id)
    const raw = typeof entry.status === 'string' ? entry.status : typeof entry.end_reason === 'string' ? entry.end_reason : null
    const status = raw === null ? narration.settlement.settled : pick(deliveryOutcomeNames, raw, pick(endReasonNames, raw, narration.settlement.settled))
    const rating = typeof entry.rating === 'string' ? `${narration.settlement.rating} ${entry.rating}` : `${narration.settlement.rating} ${dash}`
    const revenue = typeof entry.commercial_revenue === 'number' ? `${narration.settlement.revenue} ${money(entry.commercial_revenue)}` : `${narration.settlement.revenue} ${dash}`
    const net = typeof entry.net_received === 'number' ? `${narration.settlement.net} ${money(entry.net_received)}` : `${narration.settlement.net} ${dash}`
    return `${archived?.name ?? workId}：${status} · ${rating} · ${revenue} · ${net}。`
  }) ?? []
  return {
    week: state.company.week, state: closing ? 'closing' : event ? 'event_pending' : 'normal',
    stateNote: closing ? `${pick(companyStatusNames, state.company.status)}${state.company.end_reason ? ` · ${pick(endReasonNames, state.company.end_reason)}` : ''}` : event ? narration.stateNote.event : narration.stateNote.normal,
    rejected: report?.bankrupt ? { cash: report.funds.balance, requiredNextWeek: report.funds.balance + (report.gap ?? 0), shortfall: report.gap ?? 0, reason: narration.rejectedReason } : null,
    closing: companyClosing, headline: report ? fmt(narration.headline.settled, { week: report.week }) : state.company.week > 0 ? fmt(narration.headline.resumed, { week: state.company.week }) : narration.headline.beforeStart, cashDelta: report?.funds.delta ?? 0,
    costLines: report ? ([
      { category: 'salary', label: ledgerNames.salary, amount: -(report.funds.costs?.salary ?? 0) }, { category: 'temporary', label: ledgerNames.temporary, amount: -(report.funds.costs?.temporary ?? 0) },
      { category: 'operations', label: ledgerNames.operations, amount: -(report.funds.costs?.operations ?? 0) },
      { category: 'production', label: ledgerNames.production, amount: -(report.funds.costs?.production ?? 0) },
      { category: 'overtime', label: ledgerNames.overtime, amount: -(report.funds.costs?.overtime ?? 0) },
      { category: 'polish', label: ledgerNames.polish, amount: -(report.funds.costs?.polish ?? 0) },
    ] satisfies WeeklyReceipt['costLines']).filter((line) => line.amount !== 0) : [],
    projectLines, staffLines, mustDecide: [], autoExecuted: narration.autoExecuted,
    reportOnly: narration.reportOnly, nextFocus: [closing ? narration.nextFocus.closing : report?.settlements.length ? narration.nextFocus.settled : event ? narration.nextFocus.event : narration.nextFocus.normal], event, eventOutcomes, settlements: settlementLines,
    outsourcingLines: outsourcingLines(state, report),
    outsourcingResults: outsourcingResults(report),
  }
}

/* 外包交付与自动签约：合同可能在周中就被清掉，所以名字都从存档里按 id 找，找不到就照实写 id。 */
function outsourcingLines(state: V4GameState, report: V4WeekReport | undefined): string[] {
  if (!report) return []
  const supplierName = (id: string) => state.suppliers.find((supplier) => supplier.id === id)?.name ?? id
  const itemLabel = (itemId: string) => itemName(itemId.split('.').pop() ?? itemId)
  return [
    ...(report.outsourcing ?? []).map((entry) => {
      const contract = state.contracts.find((candidate) => candidate.id === entry.id)
      const points = entry.points ?? 0
      return fmt(narration.outsourceResult, {
        supplier: supplierName(contract?.supplier_id ?? ui.unknown),
        item: itemLabel(contract?.item_id ?? ui.unknown),
        result: pick(narration.outsourceResults, entry.result ?? '', ui.unknown),
        points: `${points > 0 ? '+' : ''}${points}`,
      })
    }),
    ...(report.outsourcing_plan ?? []).map((entry) => fmt(narration.outsourceAutoSigned, {
      strategy: entry.strategy, supplier: supplierName(entry.supplier_id), item: itemLabel(entry.item_id),
      total: entry.work_total, cap: entry.weekly_cap, fee: money(entry.fee_total),
    })),
  ]
}

/* 同一批周结果的结构化形态（#170）：让合同列表能把「本周交付/延误」挂回对应外包件。 */
function outsourcingResults(report: V4WeekReport | undefined): NonNullable<WeeklyReceipt['outsourcingResults']> {
  return (report?.outsourcing ?? []).map((entry) => ({
    id: entry.id,
    result: (entry.result ?? 'delivered') as 'delivered' | 'delay' | 'rework',
    points: entry.points ?? 0,
  }))
}

function adaptOutsourcing(state: V4GameState): PrototypeData['outsourcing'] {
  return state.contracts.map((contract: V4OutsourcingContract) => {
    const project = state.works.find((work) => work.id === contract.work_id)
    const episode = project?.episodes.find((entry) => entry.id === contract.episode_id)
    const stage = episode?.stages.find((entry) => entry.items.some((item) => item.id === contract.item_id))
    const item = project ? allProjectItems(project).find((entry) => entry.id === contract.item_id) : undefined
    return {
      id: contract.id, supplierId: contract.supplier_id, projectId: contract.work_id,
      episodeIndex: episode?.index ?? null, stage: stage?.key ?? null,
      itemKey: item?.key ?? ui.unknownItem, ability: contract.ability,
      workTotal: contract.work_total, workDone: contract.work_done,
      rush: contract.mode === 'emergency', feePaid: contract.fee_paid, dueWeek: contract.due_week,
      status: contract.status === 'delivered' ? 'delivered' : 'active',
    }
  })
}

export function adaptV4State(state: V4GameState, receipts: WeeklyReceipt[] = [], preview: V4WeekPreview | null = null): PrototypeData {
  const facilityEntries = panels.facilities.entries
  const facilities: Facility[] = [
    { id: 'workspace', name: facilityEntries.workspace.name, kind: 'workspace', status: 'available', statusLabel: panels.facilities.statusLabel, detail: facilityEntries.workspace.detail, note: panels.facilities.note, actionLabel: facilityEntries.workspace.action },
    { id: 'meeting', name: facilityEntries.meeting.name, kind: 'meeting', status: 'available', statusLabel: panels.facilities.statusLabel, detail: facilityEntries.meeting.detail, note: panels.facilities.note, actionLabel: facilityEntries.meeting.action },
    { id: 'reception', name: facilityEntries.reception.name, kind: 'reception', status: 'available', statusLabel: panels.facilities.statusLabel, detail: facilityEntries.reception.detail, note: panels.facilities.note, actionLabel: facilityEntries.reception.action },
    { id: 'archive', name: facilityEntries.archive.name, kind: 'archive', status: 'available', statusLabel: panels.facilities.statusLabel, detail: facilityEntries.archive.detail, note: panels.facilities.note, actionLabel: facilityEntries.archive.action },
  ]
  const marketOffers: MarketOffer[] = [...state.market.slots, ...(state.market.custom_offer ? [state.market.custom_offer] : [])].map((offer) => ({
    id: offer.id, title: offer.name, source: offer.source, scale: offer.scale,
    origin: offer.origin === 'custom' ? 'self_original' : offer.origin === 'studio' ? 'staff_proposal' : 'market',
    budget: offer.contract_budget, durationWeeks: offer.duration_weeks, minReputation: offer.min_reputation,
    totalWork: offer.total_work ?? 0, nonOutsourceableWork: offer.non_outsourceable_work ?? 0, targetQuality: offer.target_quality,
    // C-17：题材经显式映射加权到热度维度，不再用 market.heat[offer.genre] 直接同名取值。
    heat: genreHeatTone(state.market.heat, offer.genre),
    hook: fmt(narration.offerHook, { genre: pick(genreNames, offer.genre, ui.unknown), quality: offer.target_quality, count: offer.episode_count }), blockedBy: state.company.reputation < offer.min_reputation ? fmt(narration.offerBlocked, { min: offer.min_reputation }) : null,
    allowedModes: offer.allowed_modes as Mode[], committeeCandidates: offer.committee_candidates,
    expiresWeek: offer.expires_week, lockedUntil: offer.locked_until ?? null, lockUsed: offer.lock_used ?? false,
    depositPaid: offer.deposit_paid ?? 0, depositBasis: offer.deposit_basis ?? 0, offerSourceType: offer.offer_source_type ?? 'market',
  }))
  const history: WorkRecord[] = state.archive.works.map((work) => ({
    id: work.id, title: work.name, source: work.source, scale: work.scale, endWeek: work.end_week, quality: work.quality_score,
    commercial: work.commercial_revenue, profit: work.finance_summary.profit, rating: work.rating,
    note: fmt(narration.archiveNote, { week: work.end_week, reason: pick(deliveryOutcomeNames, work.end_reason, pick(endReasonNames, work.end_reason)), quality: work.quality_score }),
  }))
  const ledger: LedgerEntry[] = state.finance.entries.map((entry) => ({ id: entry.id, week: entry.week, scope: entry.work_id ? 'project' : 'company', projectId: entry.work_id, category: ledgerCategory(entry.category), label: ledgerLabel(state, entry), amount: entry.amount }))
  return {
    company: {
      name: state.company.name, week: state.company.week, totalWeeks: HORIZON_WEEKS, cash: state.finance.balance,
      /* 下周要付多少、够不够、压力来自哪，全取核心的 preview_next_week；预览没算出来就不装作知道。 */
      committedNextWeek: preview ? preview.cash.due_next_week : null,
      cashShortfall: preview ? preview.cash.shortfall : null,
      cashDrivers: preview ? preview.cash.drivers.map((driver) => cashCategoryNames[driver.category] ?? ledgerNames[driver.category] ?? ui.unknown) : [],
      runwayBand: preview ? preview.cash.runway_band : null,
      reputation: state.company.reputation,
      headline: state.company.status === 'running' ? narration.companyHeadline : `${pick(companyStatusNames, state.company.status)}。`,
    },
    facilities,
    staff: state.staff.map((staff) => ({
      id: staff.id, name: staff.name, role: staff.role as PrototypeData['staff'][number]['role'], employment: staff.employment,
      abilities: staff.abilities, specialty: Object.entries(staff.abilities).sort((a, b) => b[1] - a[1])[0][0] as Ability,
      fatigue: staff.fatigue, morale: staff.morale, weeklySalary: staff.weekly_salary, projectFee: staff.signing_fee,
      departureWarning: staff.departure_warning,
      statusNote: staff.last_participation ? participationNote(state, staff.last_participation.work_id, staff.last_participation.item_id, staff.last_participation.week) : narration.staffNoRecord,
      experience: staff.experience, potential: staff.potential, revealedPotential: staff.revealed_potential,
      talentType: staff.talent_type, signingFee: staff.signing_fee,
      lastParticipation: staff.last_participation ? { workId: staff.last_participation.work_id, itemId: staff.last_participation.item_id, week: staff.last_participation.week } : null,
      temporaryContract: staff.temporary_contract ? { workId: staff.temporary_contract.work_id, startWeek: staff.temporary_contract.start_week, endWeek: staff.temporary_contract.end_week } : null,
      releaseAfterWeek: staff.release_after_week ?? null,
    })),
    allocations: state.staff.map((staff) => ({ staffId: staff.id, projectId: staff.assignment_work_id, previousProjectId: staff.last_participation?.work_id ?? null, focus: Object.entries(staff.abilities).sort((a, b) => b[1] - a[1])[0][0] as Ability })),
    suppliers: state.suppliers.map((supplier) => ({
      id: supplier.id, name: supplier.name, specialty: supplier.specialties[0],
      weeklyCapacity: supplier.capacity_per_week,
      reserved: state.contracts.filter((contract) => contract.supplier_id === supplier.id && contract.status === 'active').reduce((sum, contract) => sum + contract.weekly_cap, 0),
      unitPrice: supplier.price_per_unit, reliability: supplier.reliability,
      note: fmt(narration.supplierNote, { speed: supplier.speed, quality: supplier.quality, week: supplier.unlocked_week }),
    })),
    outsourcing: adaptOutsourcing(state), projects: state.works.map((work) => adaptProject(work, state)),
    receipts: receipts.length > 0 ? receipts : [adaptReceipt(state)], ledger, marketOffers,
    relationships: state.partners.map((partner) => ({
      id: partner.id, name: partner.name, kind: partner.channels[0] as PartnerRelationship['kind'], since: partner.history.at(-1)?.week ?? 0,
      strength: partner.relationship, lastProject: partner.history.at(-1)?.reason ?? narration.partnerNoHistory, note: fmt(narration.partnerNote, { status: pick(partnerStatusNames, partner.status), prestige: partner.prestige }),
    })),
    history,
    pendingEvents: state.events.pending.map(adaptEvent),
    temporaryCandidates: (state.temporary_candidates ?? []).map((candidate) => {
      const best = Object.entries(candidate.staff.abilities).sort((a, b) => b[1] - a[1])[0]
      return {
        id: candidate.staff.id, name: candidate.staff.name,
        role: candidate.staff.role as PrototypeData['staff'][number]['role'],
        specialty: (best?.[0] ?? 'planning') as Ability,
        primary: best?.[1] ?? 0,
        signingFee: candidate.staff.signing_fee,
      }
    }),
    /* 人物卡候选：核心单独供的一批人，字段照搬，不并进常规池。 */
    contentCandidates: (state.recruitment.content_candidates ?? []).map((candidate) => {
      const best = Object.entries(candidate.staff.abilities).sort((a, b) => b[1] - a[1])[0]
      return {
        id: candidate.staff.id, name: candidate.staff.name,
        role: candidate.staff.role as Role,
        talentType: candidate.staff.talent_type,
        specialty: (best?.[0] ?? 'planning') as Ability,
        primary: best?.[1] ?? 0,
        signingFee: candidate.staff.signing_fee,
        expiresWeek: candidate.expires_week,
      }
    }),
    staffProposal: adaptStaffProposal(state),
    facilityExpansion: expansionOf(state),
  }
}

/* 员工原创提案：提案人名与职位从名册里查，查不到就照实写未知，不猜。 */
function adaptStaffProposal(state: V4GameState): PrototypeData['staffProposal'] {
  const proposal = state.market.staff_proposal
  if (!proposal) return null
  const proposer = state.staff.find((member) => member.id === proposal.proposed_by)
  return {
    id: proposal.id,
    name: proposal.name,
    scale: proposal.scale as Scale,
    genre: proposal.genre,
    logline: proposal.logline,
    proposerId: proposal.proposed_by,
    proposerName: proposer?.name ?? ui.unknown,
    proposerRole: proposer ? (proposer.role as Role) : null,
    expiresWeek: proposal.expires_week,
  }
}

/* 场地等级表在核心 kernel 里，前端只按当前等级取同一张表的同一行。 */
function expansionOf(state: V4GameState): PrototypeData['facilityExpansion'] {
  const raw = state.company.facility_expansion_level ?? 0
  const level = Math.min(Math.max(raw, 0), V4_FACILITY_EXPANSION_MAX_LEVEL)
  return {
    level, maxLevel: V4_FACILITY_EXPANSION_MAX_LEVEL,
    capacity: V4_FACILITY_EXPANSION_CAPACITIES[level],
    maintenance: V4_FACILITY_EXPANSION_MAINTENANCE[level],
    /* Lv.0 靠首作赠送，Lv.6 已封顶，两者都没有价码。 */
    nextCost: level === 0 || level >= V4_FACILITY_EXPANSION_MAX_LEVEL ? null : V4_FACILITY_EXPANSION_UPGRADE_COSTS[level],
  }
}

export { adaptReceipt }
