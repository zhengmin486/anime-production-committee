// SEP 指标层：口径唯一来源。全部从周事实 + 终局状态读取，不在分析脚本里重算规则。

import { isBankruptcyEndReason } from './end-reasons.mjs'

const RATING_ORDER = ['S', 'A', 'B', 'C', 'D']

function emptyRating() {
  return Object.fromEntries(RATING_ORDER.map((key) => [key, 0]))
}

export function createAccumulator() {
  return {
    weeks: 0,
    minCash: Number.POSITIVE_INFINITY,
    minCoverage: Number.POSITIVE_INFINITY,
    totalCost: 0,
    costMix: { salary: 0, temporary: 0, operations: 0, production: 0, overtime: 0, polish: 0 },
    produced: 0,
    staffWeeks: 0,
    idleStaffWeeks: 0,
    overtimeWeeks: 0,
    eventBacklogWeeks: 0,
    eventsDrawn: 0,
    eventsExpired: 0,
    offersSeen: 0,
    offersStarted: 0,
    offersSkipped: 0,
    skipReasons: {},
    externalPoints: 0,
    inhousePoints: 0,
    reworkPoints: 0,
    outsourceRows: 0,
    settlements: 0,
    deliveryOutcomes: { completed: 0, deadline: 0, company_closed: 0, aborted: 0 },
    issues: [],
    factRows: 0,
    corePeak: 0,
    tempPeak: 0
  }
}

export function ingest(acc, fact) {
  acc.factRows += 1
  acc.weeks = Math.max(acc.weeks, fact.week)
  acc.minCash = Math.min(acc.minCash, fact.funds.balance)
  const weeklyCost = Object.values(fact.funds.costs ?? {}).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0)
  acc.totalCost += weeklyCost
  for (const [key, value] of Object.entries(fact.funds.costs ?? {})) {
    if (key in acc.costMix) acc.costMix[key] += Number.isFinite(value) ? value : 0
  }
  if (weeklyCost > 0) acc.minCoverage = Math.min(acc.minCoverage, fact.funds.balance / weeklyCost)
  if ((fact.funds.costs?.overtime ?? 0) > 0) acc.overtimeWeeks += 1
  if ((fact.events?.drawn ?? 0) > 0) acc.eventsDrawn += fact.events.drawn
  acc.eventsExpired += (fact.events?.expired ?? []).length
  for (const member of fact.staff ?? []) {
    acc.staffWeeks += 1
    acc.produced += member.produced ?? 0
    if (!member.produced) acc.idleStaffWeeks += 1
    if (member.employment === 'core') acc.corePeak = Math.max(acc.corePeak, 0)
  }
  for (const item of fact.item_changes ?? []) {
    acc.inhousePoints += item.inhouse_points
    acc.externalPoints += item.external_points
  }
  for (const contract of fact.outsourcing ?? []) {
    acc.outsourceRows += 1
    if (contract.result === 'rework') acc.reworkPoints += Math.abs(contract.points ?? 0)
  }
  const cores = (fact.staff ?? []).filter((member) => member.employment === 'core').length
  const temps = (fact.staff ?? []).filter((member) => member.employment === 'temporary').length
  acc.corePeak = Math.max(acc.corePeak, cores)
  acc.tempPeak = Math.max(acc.tempPeak, temps)
  acc.settlements += (fact.settlements ?? []).length
  for (const settlement of fact.settlements ?? []) {
    if (settlement.end_reason in acc.deliveryOutcomes) acc.deliveryOutcomes[settlement.end_reason] += 1
  }
  for (const offer of fact.offers ?? []) {
    acc.offersSeen += 1
    if (offer.fate === 'started') acc.offersStarted += 1
    else {
      acc.offersSkipped += 1
      acc.skipReasons[offer.reason ?? 'unknown'] = (acc.skipReasons[offer.reason ?? 'unknown'] ?? 0) + 1
    }
  }
  for (const issue of fact.issues ?? []) acc.issues.push({ week: fact.week, issue })
}

export function finalMetrics(acc, state, manifest) {
  const works = state.archive?.works ?? []
  const qualities = works.map((work) => work.quality_score)
  const rating = emptyRating()
  for (const work of works) if (work.rating in rating) rating[work.rating] += 1
  const reputationLog = state.company?.reputation_log ?? []
  const profits = works.map((work) => work.finance_summary?.profit ?? 0)
  const outsourcedSpend = sum(works.map((work) => work.finance_summary?.costs?.outsourcing ?? 0))
  const pointTotal = acc.inhousePoints + acc.externalPoints
  const revenue = works.reduce((sum, work) => {
    const f = work.finance_summary ?? {}
    return {
      contract: sum.contract + (f.contract_received ?? 0) - (f.contract_refund ?? 0),
      bd: sum.bd + (f.bd_revenue ?? 0),
      commercial: sum.commercial + (f.commercial_share ?? 0),
      reward: sum.reward + (f.success_reward ?? 0),
      penalty: sum.penalty + (f.penalty ?? 0)
    }
  }, { contract: 0, bd: 0, commercial: 0, reward: 0, penalty: 0 })
  const revenueTotal = revenue.contract + revenue.bd + revenue.commercial + revenue.reward

  return {
    // 生存
    opening_funds: state.finance?.opening_funds ?? 0,
    final_cash: state.finance?.balance ?? 0,
    min_cash: Math.min(Number.isFinite(acc.minCash) ? acc.minCash : Number.POSITIVE_INFINITY, state.finance?.balance ?? Number.POSITIVE_INFINITY),
    cash_coverage_weeks_min: Number.isFinite(acc.minCoverage) ? Number(acc.minCoverage.toFixed(2)) : null,
    closed_by_insolvency: isBankruptcyEndReason(state.company?.end_reason),
    terminal_reason: state.company?.end_reason ?? state.company?.status ?? 'unknown',
    weeks_used: state.company?.week ?? 0,
    // 项目
    started_projects: manifest.counts?.works_started ?? 0,
    delivered_projects: works.filter((work) => work.status === 'DELIVERED').length,
    aborted_projects: works.filter((work) => work.status === 'ABORTED').length,
    delivery_outcomes: acc.deliveryOutcomes,
    forced_deliveries: reputationLog.filter((entry) => String(entry.reason).includes('强制交付')).length,
    delayed_deliveries: reputationLog.filter((entry) => String(entry.reason).includes('延期')).length,
    // 质量
    avg_quality: qualities.length ? Number((sum(qualities) / qualities.length).toFixed(2)) : 0,
    max_quality: qualities.length ? Math.max(...qualities) : 0,
    low_quality_deliveries: qualities.filter((value) => value < 50).length,
    quality_ceiling_hits: qualities.filter((value) => value >= 100).length,
    rating_distribution: rating,
    // 声望
    final_reputation: state.company?.reputation ?? 0,
    peak_reputation: Math.max(state.company?.reputation ?? 0, ...reputationLog.map((entry) => entry.after ?? 0), 0),
    reputation_gain_total: reputationLog.filter((entry) => entry.delta > 0).reduce((total, entry) => total + entry.delta, 0),
    reputation_loss_total: -reputationLog.filter((entry) => entry.delta < 0).reduce((total, entry) => total + entry.delta, 0),
    reputation_reasons: tallyReputation(reputationLog),
    // 经济
    // 口径修正：周回执的 funds.costs 只有 6 类，事件、罚金、发行、开发费都不在里面。
    // 成本和现金必须以账本为准（finance.entries 是唯一现金权威），否则会低估支出。
    total_cost: ledgerSpend(state) || acc.totalCost,
    cost_mix: ledgerMix(state, acc.costMix),
    profit_total: sum(profits),
    // 收入结构：制作费 / BD / 委员会分成 / 成功奖励。四者混在一起看不出"靠什么挣钱"。
    revenue_mix: {
      contract: revenue.contract,
      bd: revenue.bd,
      commercial: revenue.commercial,
      reward: revenue.reward
    },
    revenue_total: revenueTotal,
    revenue_shares: revenueTotal > 0 ? {
      contract: Number((revenue.contract / revenueTotal).toFixed(3)),
      bd: Number((revenue.bd / revenueTotal).toFixed(3)),
      commercial: Number((revenue.commercial / revenueTotal).toFixed(3)),
      reward: Number((revenue.reward / revenueTotal).toFixed(3))
    } : null,
    penalty_to_revenue: revenueTotal > 0 ? Number((revenue.penalty / revenueTotal).toFixed(3)) : null,
    success_reward_works: works.filter((work) => (work.finance_summary?.success_reward ?? 0) > 0).length,
    committee_works: works.filter((work) => work.mode === 'committee').length,
    contract_works: works.filter((work) => work.mode === 'contract').length,
    profit_per_work: works.length ? Number((sum(profits) / works.length).toFixed(0)) : 0,
    outsourced_spend: outsourcedSpend,
    capital_invested: ledgerCapital(state),
    outsourced_point_share: pointTotal > 0 ? Number((acc.externalPoints / pointTotal).toFixed(3)) : 0,
    // 产能
    capacity_utilization: acc.staffWeeks > 0 ? Number((acc.produced / (acc.staffWeeks * 70)).toFixed(3)) : 0,
    idle_staff_weeks: acc.idleStaffWeeks,
    overtime_weeks: acc.overtimeWeeks,
    outsource_contracts: acc.outsourceRows,
    outsource_rework_points: acc.reworkPoints,
    // 内容与事件
    events_drawn: acc.eventsDrawn,
    events_expired: acc.eventsExpired,
    event_backlog_weeks: acc.eventBacklogWeeks,
    facility_level: state.company?.facility_expansion_level ?? 0,
    core_staff_final: state.staff?.filter((member) => member.employment === 'core').length ?? 0,
    core_staff_peak: acc.corePeak,
    temp_staff_peak: acc.tempPeak,
    offers_seen: acc.offersSeen,
    offers_started: acc.offersStarted,
    offer_conversion: acc.offersSeen > 0 ? Number((acc.offersStarted / acc.offersSeen).toFixed(3)) : 0,
    offer_skip_reasons: acc.skipReasons,
    // 健康
    invariant_issues: acc.issues.length,
    invariant_samples: acc.issues.slice(0, 5)
  }
}

// 委员会投资是资产性支出（换来分成权），不能算进成本，否则利润率会被系统性低估。
const CAPITAL_CATEGORIES = new Set(['investment_paid'])

function ledgerSpend(state) {
  const entries = state.finance?.entries ?? []
  return entries.filter((entry) => entry.amount < 0 && !CAPITAL_CATEGORIES.has(entry.category))
    .reduce((sum, entry) => sum + -entry.amount, 0)
}

export function ledgerCapital(state) {
  const entries = state.finance?.entries ?? []
  return entries.filter((entry) => entry.amount < 0 && CAPITAL_CATEGORIES.has(entry.category))
    .reduce((sum, entry) => sum + -entry.amount, 0)
}

function ledgerMix(state, fallback) {
  const entries = state.finance?.entries ?? []
  if (entries.length === 0) return fallback
  const mix = { ...fallback }
  for (const entry of entries) {
    if (entry.amount >= 0) continue
    if (CAPITAL_CATEGORIES.has(entry.category)) continue
    const key = entry.category ?? 'other'
    mix[key] = (mix[key] ?? 0) - entry.amount
  }
  return mix
}

function tallyReputation(log) {
  const out = {}
  for (const entry of log) {
    const key = String(entry.reason ?? 'unknown')
    out[key] = (out[key] ?? 0) + (entry.delta ?? 0)
  }
  return out
}

function sum(values) {
  return values.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
}
