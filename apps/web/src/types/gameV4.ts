export const V4_DIMENSIONS = ['story', 'direction', 'drawing', 'animation', 'art', 'sound'] as const
export const V4_WINDOWS = ['domestic_streaming', 'overseas', 'merchandise', 'music', 'tv', 'bd_dvd'] as const
export const V4_PARTNERSHIP_CHANNELS = [...V4_WINDOWS, 'publishing'] as const
export const V4_WORK_COST_CATEGORIES = ['salary', 'production', 'temporary', 'outsourcing', 'events', 'extension', 'distribution', 'penalty', 'development'] as const
export const V4_RECRUIT_PROFESSIONS = ['作画', '演出', '脚本', '摄影', '监督', '音乐', '声优', '美术'] as const
export const V4_STAFF_ROLES = ['director', 'scriptwriter', 'animation_director', 'key_animator', 'animator', 'production_manager', 'postproduction',
  ...V4_RECRUIT_PROFESSIONS] as const

export type V4Dimension = typeof V4_DIMENSIONS[number]
export type V4Window = typeof V4_WINDOWS[number]
export type V4PartnershipChannel = typeof V4_PARTNERSHIP_CHANNELS[number]
export type V4WorkCostCategory = typeof V4_WORK_COST_CATEGORIES[number]
export type V4WorkRating = 'S' | 'A' | 'B' | 'C' | 'D'
export type V4CompanyEndReason = 'time_limit' | 'bankrupt' | 'voluntary'
export type V4DeliveryReason = 'completed' | 'deadline' | 'company_closed' | 'aborted'
export const V4_WORK_SOURCES = ['publisher', 'studio', 'manga', 'light_novel', 'game', 'original', 'market'] as const
export type V4WorkSource = typeof V4_WORK_SOURCES[number]
export type V4Scale = 'ova' | 'short' | 'tv' | 'movie'
export type V4CooperationMode = 'contract' | 'committee'
export type V4StaffRole = typeof V4_STAFF_ROLES[number]
export type V4AbilityScores = Record<'planning' | 'direction' | 'original_art' | 'animation' | 'photography' | 'sound' | 'coordination', number>

export interface V4Quality {
  dims: Record<V4Dimension, number>
  mean: number
}

export interface V4CommercialAllocation {
  participant_id: string
  share_bps: number
  amount: number
}

export interface V4ChannelRevenue {
  window: V4Window
  potential: number
  quality_factor: number
  heat_factor: number
  reputation_factor: number
  tv_multiplier: number
  agency_fee_permille: number
  series_factor?: number
  channel_fee_permille?: number
  channel_fee?: number
  gross: number
  net: number
  revenue: number
  company_received: number
  owner: 'company' | 'committee_pool'
}

export interface V4FinanceSummary {
  contract_received: number
  contract_refund: number
  investment_paid: number
  commercial_share: number
  bd_revenue: number
  success_reward: number
  penalty: number
  costs: Partial<Record<V4WorkCostCategory, number>>
  total_costs: number
  profit: number
}

export interface V4EpisodeRecord {
  id: string
  quality: V4Quality
  // DEC-Q10-001：单集外包覆盖标注，仅在该集确有外部交付点数时出现（可选）。
  external_coverage_permille?: number
  grade_cap?: 'B'
}

export interface V4TeamMember {
  id: string
  name: string
  role: V4StaffRole
  employment?: 'core' | 'temporary'
  abilities?: V4AbilityScores
  is_supervisor?: boolean
}

export interface V4OutsourcingSummary {
  contracts: number
  failed: number
  points: number
  spend: number
}

export interface V4WorkRecord {
  id: string
  ip_id: string | null
  offer_id: string
  name: string
  source: V4WorkSource
  genre: string
  scale: V4Scale
  mode: V4CooperationMode
  investment_percent: number
  start_week: number
  end_week: number
  end_reason: V4DeliveryReason
  status: 'DELIVERED' | 'ABORTED'
  forced: boolean
  gate_completion_permille: number
  aborted_week: number | null
  penalty_paid: number
  quality: V4Quality
  quality_score: number
  rating: V4WorkRating
  commercial_revenue: number
  bd_gross: number
  bd_revenue: number
  committee_pool: number
  investor_share: number
  company_received: number
  finance_summary: V4FinanceSummary
  channel_breakdown: V4ChannelRevenue[]
  commercial_allocations?: V4CommercialAllocation[]
  fixed_prelaunch_cost?: number
  fixed_prelaunch_cost_paid?: number
  fixed_prelaunch_cost_waived?: number
  episodes: V4EpisodeRecord[]
  team: V4TeamMember[]
  outsourcing_summary: V4OutsourcingSummary
  rules_status: 'placeholder'
}

const V4_COMPANY_ABILITIES = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination'] as const
export type V4CompanyAbilityScores = V4AbilityScores
export type V4CompanyAbilityFlags = Record<typeof V4_COMPANY_ABILITIES[number], boolean>
export type V4CompanyEvaluationCode = 'masterpiece' | 'quality_portfolio' | 'commercial_success' | 'sustainable_profit'
  | 'industry_influence' | 'team_growth' | 'productive_company' | 'bankruptcy' | 'cash_burn' | 'unfinished_works'
  | 'no_deliveries' | 'project_losses'

export interface V4CompanyOverall {
  score: number
  max_score: number
  quality: number
  finance: number
  influence: number
  team: number
  base_ending: V4WorkRating
  achievement_promotions: number
  ending: V4WorkRating
  evaluation_model: { id: 'm5_company_v1', status: 'candidate' }
}

export interface V4CompanyCommercial {
  completed_projects: number
  unfinished_projects: number
  gross_revenue: number
  company_revenue: number
  project_profit: number
}

export interface V4CommercialRecord {
  work_id: string
  name: string
  mode: V4CooperationMode
  start_week: number
  end_week: number
  end_reason: V4DeliveryReason
  forced: boolean
  completed: boolean
  gross_revenue: number
  company_revenue: number
  project_profit: number
  cumulative_gross_revenue: number
  cumulative_company_revenue: number
  cumulative_project_profit: number
}

export interface V4CommercialTotals {
  total_projects: number
  completed_projects: number
  unfinished_projects: number
  gross_revenue: number
  company_revenue: number
  project_profit: number
}

export interface V4CommercialRecords {
  as_of_week: number
  records: V4CommercialRecord[]
  totals: V4CommercialTotals
  net_cash_change: number
}

export interface V4WeekPreviewAssignment {
  staff_id: string
  staff_name: string
  item_id: string
  item_key: string
  episode_id: string
  episode_index: number
  stage: string
  ability: string
  points: number
  locked: boolean
  // §10.3：该行是否为专项打磨投入，以及核心给的只读收益预估（不合格时为 null）。
  polish: boolean
  polish_preview: V4WeekPreviewPolish | null
  reason: string
  priority: string
}

// 设计基线 §10.2/§10.3 打磨预估：修复段与拔高段分列，玩家看得见"这周打磨换来什么"。
export interface V4WeekPreviewPolish {
  eligibility_permille: number
  points: number
  recovery_milli: number
  uplift_milli: number
  recovered: boolean
}

export interface V4WeekPreviewOutsourceItem {
  item_id: string
  item_key: string
  episode_id: string
  episode_index: number
  stage: string
  ability: string
  remaining: number
  inhouse_points: number
  committed_per_week: number
  demand_per_week: number
  gap: number
}

export interface V4WeekPreviewOutsourcing {
  strategy: string
  remaining_weeks: number
  staffed: boolean
  gap_total: number
  items: V4WeekPreviewOutsourceItem[]
}

// 设计基线 §11.2：工作项级人工指派锁，预览与状态共用同一份事实。
export interface V4WeekPreviewItemLock {
  staff_id: string
  item_id: string
  item_key: string
}

export interface V4WeekPreviewWork {
  work_id: string
  title: string
  overtime: boolean
  auto_flow: boolean
  // §10.3 项目级专项打磨开关；releasable 是 §11.1 第 3 档「本职已完结，可申请撤回」名单。
  polish: boolean
  item_locks: V4WeekPreviewItemLock[]
  releasable: V4WeekPreviewReleasable[]
  supervisor_switch: boolean
  team_capacity_permille: number
  synergy_permille: number
  outsourcing: V4WeekPreviewOutsourcing
  assignments: V4WeekPreviewAssignment[]
}

export interface V4WeekPreviewReleasable {
  staff_id: string
  staff_name: string
  reason: string
}

// #170 D-2：现金续航只回答「够不够、大概能撑多久、压力主要来自哪」，全部由核心按刚性支出口径算出。
export interface V4WeekPreviewCashDriver {
  category: 'salary' | 'temporary' | 'operations' | 'production' | 'overtime' | 'polish'
  share: 'dominant' | 'notable'
}

export interface V4WeekPreviewCash {
  balance: number
  due_next_week: number
  sufficient: boolean
  shortfall: number
  runway_band: 'no_burn' | 'under_one' | 'one_to_three' | 'three_to_eight' | 'over_eight'
  drivers: V4WeekPreviewCashDriver[]
}

// DEC-TIME-003：只读预演给出每名员工的预计疲劳变化区间与休养状态，min=max 表示无随机波动。
export interface V4WeekPreviewStaffFatigue {
  staff_id: string
  staff_name: string
  fatigue: number
  fatigue_delta_min: number
  fatigue_delta_max: number
  fatigue_after_min: number
  fatigue_after_max: number
  status: 'work' | 'idle' | 'forced_rest'
  forced_rest_weeks: number
  forced_rest_weeks_next: number
}

export interface V4WeekPreview {
  week: number
  next_week: number
  basis: string
  cash: V4WeekPreviewCash
  staff_fatigue: V4WeekPreviewStaffFatigue[]
  works: V4WeekPreviewWork[]
}

export interface V4CompanyCoreMember {
  id: string
  name: string
  role: V4StaffRole
  abilities: V4CompanyAbilityScores
  experience: V4CompanyAbilityScores
  revealed_potential: V4CompanyAbilityFlags
  maxed_dimensions: typeof V4_COMPANY_ABILITIES[number][]
  representative_work_id: string | null
  works: string[]
}

export interface V4CompanyTeam {
  core_staff_count: number
  temporary_staff_count: number
  average_ability: number
  current_experience: number
  revealed_potential_dimensions: number
  maxed_dimensions: number
  core_members: V4CompanyCoreMember[]
}

export interface V4CompanyBestWork {
  id: string
  name: string
  rating: V4WorkRating
  quality_score: number
  team: V4TeamMember[]
}

export interface V4CompanyEvaluation {
  code: V4CompanyEvaluationCode
  label: string
  polarity: 'positive' | 'negative'
}

export interface V4CompanyResult {
  reason: V4CompanyEndReason
  weeks: number
  final_funds: number
  net_cash_change: number
  total_projects: number
  best_work_id: string | null
  rating: V4WorkRating
  overall: V4CompanyOverall
  commercial: V4CompanyCommercial
  reputation: number
  team: V4CompanyTeam
  best_work: V4CompanyBestWork | null
  evaluations: V4CompanyEvaluation[]
  highlights: string[]
  negatives: string[]
}

export interface V4ReputationProfile {
  tier: number
  tier_label: string
  industry_position: string
  range: { min: number; max: number | null }
  next_tier: { tier: number; min_reputation: number } | null
  temporary_ability_range: { min: number; max: number }
  flexible_staff_capacity: number
}

export interface V4Series {
  ip_id: string
  title: string
  works: string[]
  last_week: number
}

export interface V4Archive {
  works: V4WorkRecord[]
  series: V4Series[]
  company_result: V4CompanyResult | null
}

export interface V4CompanyResultState {
  company: { status: 'running' | 'closing' | 'ended'; week: number; reputation: number; end_reason: V4CompanyEndReason | null }
  finance: { opening_funds: number; balance: number }
  staff: {
    id: string
    name: string
    role: string
    employment: 'core' | 'temporary'
    abilities: V4CompanyAbilityScores
    experience: V4CompanyAbilityScores
    potential: V4CompanyAbilityScores
    revealed_potential: V4CompanyAbilityFlags
  }[]
}

export type CompanyResult = V4CompanyResult
export type WorkRecord = V4WorkRecord
export type Archive = V4Archive

const maxInteger = Number.MAX_SAFE_INTEGER
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const integer = (value: unknown, min = 0, max = maxInteger): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
const signed = (value: unknown): value is number => integer(value, -maxInteger)
const score = (value: unknown): value is number => integer(value, 0, 105)
const week = (value: unknown): value is number => integer(value, 0, 520)
const choice = <T extends string>(value: unknown, values: readonly T[]): value is T => typeof value === 'string' && values.includes(value as T)
const nullableText = (value: unknown): value is string | null => value === null || isText(value)
const unique = (values: readonly string[]) => new Set(values).size === values.length
const exactFields = (value: unknown, fields: readonly string[]): value is Record<string, unknown> => isRecord(value)
  && Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field))
const exactFieldsWithOptional = (value: unknown, required: readonly string[], optional: readonly string[]): value is Record<string, unknown> => {
  if (!isRecord(value) || !required.every((field) => Object.hasOwn(value, field))) return false
  const allowed = new Set([...required, ...optional])
  return Object.keys(value).every((field) => allowed.has(field))
}
const arrayOf = <T>(value: unknown, guard: (item: unknown) => item is T): value is T[] => Array.isArray(value) && value.every(guard)
const largestRemainder = (weights: readonly number[], total: number): bigint[] => {
  const weightSum = weights.reduce((sum, weight) => sum + BigInt(weight), 0n)
  const shares = weights.map(() => 0n)
  const pool = BigInt(total)
  if (pool === 0n || weightSum === 0n) return shares
  const remainders = weights.map((weight, index) => {
    const numerator = BigInt(weight) * pool
    shares[index] = numerator / weightSum
    return { remainder: numerator % weightSum, index }
  })
  const assigned = shares.reduce((sum, share) => sum + share, 0n)
  remainders.sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1)
  for (let i = 0; i < Number(pool - assigned); i++) shares[remainders[i].index] += 1n
  return shares
}
const safeIntegerFromBigInt = (value: bigint): number | null => value >= BigInt(-maxInteger) && value <= BigInt(maxInteger) ? Number(value) : null
const sumSafeIntegers = (values: readonly number[]): number | null => safeIntegerFromBigInt(values.reduce((sum, value) => sum + BigInt(value), 0n))

const ratingOf = (score: number): V4WorkRating => score >= 85 ? 'S' : score >= 75 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : 'D'

export const isV4Quality = (value: unknown): value is V4Quality => {
  if (!exactFields(value, ['dims', 'mean'])) return false
  const dims = value.dims
  return exactFields(dims, V4_DIMENSIONS) && V4_DIMENSIONS.every((dimension) => score(dims[dimension]))
    && score(value.mean) && value.mean === Math.round(V4_DIMENSIONS.reduce((sum, dimension) => sum + (dims[dimension] as number), 0) / 6)
}

const isV4ChannelRevenue = (value: unknown): value is V4ChannelRevenue => {
  if (!exactFieldsWithOptional(value,
    ['window', 'potential', 'quality_factor', 'heat_factor', 'reputation_factor', 'tv_multiplier', 'agency_fee_permille', 'gross', 'net', 'revenue', 'company_received', 'owner'],
    ['channel_fee_permille', 'channel_fee', 'series_factor'])) return false
  const hasFeeRate = Object.hasOwn(value, 'channel_fee_permille')
  const hasFee = Object.hasOwn(value, 'channel_fee')
  return hasFeeRate === hasFee
    && choice(value.window, V4_WINDOWS) && integer(value.potential)
    && integer(value.quality_factor, 0, 1040) && integer(value.heat_factor, 0, 2000)
    && integer(value.reputation_factor, 0, 2000) && integer(value.tv_multiplier, 0, 2000)
    && (!Object.hasOwn(value, 'series_factor') || integer(value.series_factor, 0, 2000))
    && integer(value.agency_fee_permille, 0, 1000) && integer(value.gross) && integer(value.net, 0, value.gross as number)
    && integer(value.revenue) && value.revenue === value.gross && integer(value.company_received, 0, value.net as number)
    && (value.window === 'bd_dvd' ? value.owner === 'company' : value.owner === 'committee_pool')
    && (!hasFeeRate || (integer(value.channel_fee_permille, 0, 10000)
      && integer(value.channel_fee, 0, value.gross as number)
      && (value.window === 'bd_dvd'
        ? value.channel_fee_permille === 0 && value.channel_fee === 0
        : value.window !== 'tv' || value.agency_fee_permille > 0
          || (value.channel_fee_permille === 0 && value.channel_fee === 0))
      && BigInt(value.channel_fee) === BigInt(value.gross) * BigInt(value.channel_fee_permille) / 10000n
      && (value.agency_fee_permille === 0 || value.channel_fee_permille === value.agency_fee_permille * 10)))
}

const isV4CommercialAllocation = (value: unknown): value is V4CommercialAllocation => exactFields(value,
  ['participant_id', 'share_bps', 'amount']) && isText(value.participant_id)
  && integer(value.share_bps, 0, 10000) && integer(value.amount, 0)

const isV4FinanceSummary = (value: unknown): value is V4FinanceSummary => exactFields(value,
  ['contract_received', 'contract_refund', 'investment_paid', 'commercial_share', 'bd_revenue', 'success_reward', 'penalty', 'costs', 'total_costs', 'profit'])
  && integer(value.contract_received) && integer(value.contract_refund) && integer(value.investment_paid) && integer(value.commercial_share)
  && integer(value.bd_revenue, 0, value.commercial_share as number) && integer(value.success_reward) && integer(value.penalty)
  && isRecord(value.costs) && Object.entries(value.costs).every(([category, amount]) => choice(category, V4_WORK_COST_CATEGORIES) && integer(amount))
  && integer(value.total_costs) && value.total_costs === Object.values(value.costs).reduce<number>((sum, amount) => sum + (amount as number), 0)
  && signed(value.profit) && value.profit === safeIntegerFromBigInt(BigInt(value.contract_received) - BigInt(value.contract_refund)
    + BigInt(value.commercial_share) + BigInt(value.success_reward) - BigInt(value.investment_paid) - BigInt(value.total_costs))

const isV4EpisodeRecord = (value: unknown): value is V4EpisodeRecord => {
  if (!isRecord(value) || !isText(value.id) || !isV4Quality(value.quality)) return false
  const keys = Object.keys(value)
  if (keys.every((key) => key === 'id' || key === 'quality')) return true
  // DEC-Q10-001：允许可选外包覆盖标注，其余键仍严格拒绝。
  if (!keys.every((key) => key === 'id' || key === 'quality' || key === 'external_coverage_permille' || key === 'grade_cap')) return false
  if ('external_coverage_permille' in value && !(integer(value.external_coverage_permille) && value.external_coverage_permille >= 0 && value.external_coverage_permille <= 1000)) return false
  if ('grade_cap' in value && value.grade_cap !== 'B') return false
  return true
}
const isV4TeamMember = (value: unknown): value is V4TeamMember => {
  if (!isRecord(value) || !isText(value.id) || !isText(value.name) || !choice(value.role, V4_STAFF_ROLES)) return false
  const keys = Object.keys(value)
  if (keys.length === 3) return true
  if (!exactFields(value, ['id', 'name', 'role', 'employment', 'abilities', 'is_supervisor'])
    || !choice(value.employment, ['core', 'temporary']) || typeof value.is_supervisor !== 'boolean'
    || !companyAbilityScores(value.abilities)) return false
  return true
}

export const isV4WorkRecord = (value: unknown): value is V4WorkRecord => {
  if (!exactFieldsWithOptional(value, ['id', 'ip_id', 'offer_id', 'name', 'source', 'genre', 'scale', 'mode', 'investment_percent',
    'start_week', 'end_week', 'end_reason', 'status', 'forced',
    'gate_completion_permille', 'aborted_week', 'penalty_paid', 'quality', 'quality_score', 'rating',
    'commercial_revenue', 'bd_gross', 'bd_revenue', 'committee_pool', 'investor_share', 'company_received', 'finance_summary',
    'channel_breakdown', 'episodes', 'team', 'outsourcing_summary', 'rules_status'],
  ['commercial_allocations', 'fixed_prelaunch_cost', 'fixed_prelaunch_cost_paid', 'fixed_prelaunch_cost_waived'])) return false
  const outsourcing = value.outsourcing_summary as unknown as V4OutsourcingSummary
  if (!isText(value.id) || !nullableText(value.ip_id) || !isText(value.offer_id) || !isText(value.name)
    || !choice(value.source, V4_WORK_SOURCES) || !isText(value.genre)
    || !choice(value.scale, ['ova', 'short', 'tv', 'movie']) || !choice(value.mode, ['contract', 'committee'])
    || !integer(value.investment_percent, 0, 100) || (value.mode === 'contract' ? value.investment_percent !== 0 : value.investment_percent < 10 || value.investment_percent % 10 !== 0)
    || !week(value.start_week) || !week(value.end_week) || value.end_week < value.start_week
    || !choice(value.end_reason, ['completed', 'deadline', 'company_closed', 'aborted'])
    || !choice(value.status, ['DELIVERED', 'ABORTED']) || typeof value.forced !== 'boolean'
    || !integer(value.gate_completion_permille, 0, 1000)
    || !(value.end_reason === 'aborted'
      ? value.status === 'ABORTED' && week(value.aborted_week) && value.aborted_week === value.end_week && integer(value.penalty_paid)
      : value.status === 'DELIVERED' && value.aborted_week === null) || !isV4Quality(value.quality) || !integer(value.quality_score, 0, 105)
    || !choice(value.rating, ['S', 'A', 'B', 'C', 'D']) || value.rating !== ratingOf(value.quality_score)
    || !integer(value.commercial_revenue) || !integer(value.bd_gross) || !integer(value.bd_revenue)
    || !integer(value.committee_pool) || !integer(value.investor_share) || !integer(value.company_received)
    || !isV4FinanceSummary(value.finance_summary) || !arrayOf(value.channel_breakdown, isV4ChannelRevenue)
    || !arrayOf(value.episodes, isV4EpisodeRecord) || value.episodes.length === 0
    || !unique(value.episodes.map(({ id }) => id)) || !arrayOf(value.team, isV4TeamMember)
    || !unique(value.team.map(({ id }) => id))
    || !exactFields(value.outsourcing_summary, ['contracts', 'failed', 'points', 'spend'])
    || !integer(outsourcing.contracts, 0)
    || !integer(outsourcing.failed, 0)
    || !integer(outsourcing.points, 0)
    || !integer(outsourcing.spend, 0)
    || outsourcing.failed > outsourcing.contracts
    || value.rules_status !== 'placeholder') return false
  const m4Fields = ['commercial_allocations', 'fixed_prelaunch_cost', 'fixed_prelaunch_cost_paid', 'fixed_prelaunch_cost_waived']
  const m4Count = m4Fields.filter((field) => Object.hasOwn(value, field)).length
  if (m4Count !== 0 && m4Count !== m4Fields.length) return false
  if (value.finance_summary.penalty !== value.penalty_paid || value.finance_summary.bd_revenue !== value.bd_revenue) return false
  if ((value.finance_summary.costs.outsourcing ?? 0) !== outsourcing.spend) return false
  if (value.end_reason === 'completed' && (value.forced || value.gate_completion_permille !== 1000)) return false
  if (!unique(value.channel_breakdown.map(({ window }) => window))) return false
  if (value.channel_breakdown.reduce((sum, line) => sum + line.revenue, 0) !== value.commercial_revenue) return false
  if (value.channel_breakdown.reduce((sum, line) => sum + line.company_received, 0) !== value.finance_summary.commercial_share) return false
  if (value.channel_breakdown.filter(({ window }) => window === 'bd_dvd').reduce((sum, line) => sum + line.gross, 0) !== value.bd_gross) return false
  if (value.channel_breakdown.filter(({ window }) => window === 'bd_dvd').reduce((sum, line) => sum + line.net, 0) !== value.bd_revenue) return false
  const committeePool = value.channel_breakdown.filter(({ window }) => window !== 'bd_dvd').reduce((sum, line) => sum + line.net, 0)
  if (committeePool !== value.committee_pool) return false
  if (value.investor_share !== committeePool - (value.finance_summary.commercial_share - value.bd_revenue)) return false
  if (value.finance_summary.commercial_share + value.finance_summary.success_reward !== value.company_received) return false
  if (m4Count === 0) return value.channel_breakdown.every((line) =>
    !Object.hasOwn(line, 'channel_fee_permille') && !Object.hasOwn(line, 'channel_fee'))
  if (!integer(value.fixed_prelaunch_cost) || !integer(value.fixed_prelaunch_cost_paid, 0, value.fixed_prelaunch_cost)
    || !integer(value.fixed_prelaunch_cost_waived)
    || value.fixed_prelaunch_cost_paid + value.fixed_prelaunch_cost_waived !== value.fixed_prelaunch_cost
    || !arrayOf(value.commercial_allocations, isV4CommercialAllocation)) return false
  const allocations = value.commercial_allocations
  if (!unique(allocations.map(({ participant_id }) => participant_id))
    || allocations.some((entry, index) => index > 0 && entry.participant_id <= allocations[index - 1].participant_id)) return false
  const allocationSum = allocations.reduce((sum, entry) => sum + entry.amount, 0)
  const shareSum = allocations.reduce((sum, entry) => sum + entry.share_bps, 0)
  if (!Number.isSafeInteger(allocationSum) || !Number.isSafeInteger(shareSum) || allocationSum !== value.committee_pool) return false
  if (value.mode === 'contract' ? allocations.length !== 0 : shareSum !== 10000) return false
  const expectedAllocations = largestRemainder(allocations.map((entry) => entry.share_bps), value.committee_pool)
  if (expectedAllocations.some((amount, index) => amount !== BigInt(allocations[index].amount))) return false
  const companyAmount = value.finance_summary.commercial_share - value.bd_revenue
  if (value.mode === 'committee' && !allocations.some((entry) =>
    entry.share_bps === Number(value.investment_percent) * 100 && entry.amount === companyAmount)) return false
  if ((value.finance_summary.costs.distribution ?? 0) < value.fixed_prelaunch_cost_paid) return false
  if (!value.channel_breakdown.every((line) => Object.hasOwn(line, 'channel_fee_permille') && Object.hasOwn(line, 'channel_fee'))) return false
  const fixedDeduction = value.channel_breakdown.filter(({ window }) => window !== 'bd_dvd')
    .reduce((sum, line) => sum + line.gross - (line.channel_fee ?? 0) - line.net, 0)
  const availableForFixed = value.channel_breakdown.filter(({ window }) => window !== 'bd_dvd')
    .reduce((sum, line) => sum + line.gross - (line.channel_fee ?? 0), 0)
  return fixedDeduction === Math.min(value.fixed_prelaunch_cost_paid, availableForFixed)
}

const V4_COMPANY_ENDINGS = ['D', 'C', 'B', 'A', 'S'] as const
const V4_COMPANY_POSITIVE_EVALUATIONS = ['masterpiece', 'quality_portfolio', 'commercial_success', 'sustainable_profit',
  'industry_influence', 'team_growth', 'productive_company'] as const
const V4_COMPANY_NEGATIVE_EVALUATIONS = ['bankruptcy', 'cash_burn', 'unfinished_works', 'no_deliveries', 'project_losses'] as const
const maxCompanyExperience = 2_147_483_647

const companyAbilityScores = (value: unknown, maximum = 100): value is V4CompanyAbilityScores => exactFields(value, V4_COMPANY_ABILITIES)
  && V4_COMPANY_ABILITIES.every((ability) => integer(value[ability], 0, maximum))
const companyAbilityFlags = (value: unknown): value is V4CompanyAbilityFlags => exactFields(value, V4_COMPANY_ABILITIES)
  && V4_COMPANY_ABILITIES.every((ability) => typeof value[ability] === 'boolean')
const companyBaseEnding = (score: number): V4WorkRating => score >= 56 ? 'S' : score >= 48 ? 'A' : score >= 36 ? 'B' : score >= 24 ? 'C' : 'D'

const isV4CompanyOverall = (value: unknown, reason: V4CompanyEndReason): value is V4CompanyOverall => {
  if (!exactFields(value, ['score', 'max_score', 'quality', 'finance', 'influence', 'team', 'base_ending',
    'achievement_promotions', 'ending', 'evaluation_model'])) return false
  if (!integer(value.score, 0, 70) || value.max_score !== 70 || !integer(value.quality, 0, 20)
    || !integer(value.finance, 0, 20) || !integer(value.influence, 0, 15) || !integer(value.team, 0, 15)
    || value.score !== (value.quality as number) + (value.finance as number) + (value.influence as number) + (value.team as number)
    || !choice(value.base_ending, V4_COMPANY_ENDINGS) || !integer(value.achievement_promotions, 0, 5)
    || !choice(value.ending, V4_COMPANY_ENDINGS)
    || !exactFields(value.evaluation_model, ['id', 'status']) || value.evaluation_model.id !== 'm5_company_v1'
    || value.evaluation_model.status !== 'candidate') return false
  const base = reason === 'bankrupt' ? 'D' : companyBaseEnding(value.score)
  if (value.base_ending !== base) return false
  const ending = reason === 'bankrupt' ? 'D'
    : V4_COMPANY_ENDINGS[Math.min(4, V4_COMPANY_ENDINGS.indexOf(value.base_ending) + (value.achievement_promotions as number))]
  return value.ending === ending
}

const isV4CompanyCommercial = (value: unknown): value is V4CompanyCommercial => exactFields(value,
  ['completed_projects', 'unfinished_projects', 'gross_revenue', 'company_revenue', 'project_profit'])
  && integer(value.completed_projects) && integer(value.unfinished_projects)
  && integer(value.gross_revenue) && integer(value.company_revenue) && signed(value.project_profit)

const isV4CommercialRecord = (value: unknown): value is V4CommercialRecord => exactFields(value,
  ['work_id', 'name', 'mode', 'start_week', 'end_week', 'end_reason', 'forced', 'completed',
    'gross_revenue', 'company_revenue', 'project_profit', 'cumulative_gross_revenue', 'cumulative_company_revenue', 'cumulative_project_profit'])
  && isText(value.work_id) && isText(value.name) && choice(value.mode, ['contract', 'committee'])
  && week(value.start_week) && week(value.end_week) && value.end_week >= value.start_week
  && choice(value.end_reason, ['completed', 'deadline', 'company_closed', 'aborted']) && typeof value.forced === 'boolean'
  && typeof value.completed === 'boolean' && value.completed === (value.end_reason !== 'aborted' && !value.forced)
  && integer(value.gross_revenue) && integer(value.company_revenue) && signed(value.project_profit)
  && integer(value.cumulative_gross_revenue) && integer(value.cumulative_company_revenue) && signed(value.cumulative_project_profit)

export const isV4CommercialRecords = (value: unknown): value is V4CommercialRecords => {
  if (!exactFields(value, ['as_of_week', 'records', 'totals', 'net_cash_change']) || !week(value.as_of_week)
    || !signed(value.net_cash_change) || !arrayOf(value.records, isV4CommercialRecord)) return false
  const totals = value.totals
  if (!exactFields(totals, ['total_projects', 'completed_projects', 'unfinished_projects', 'gross_revenue', 'company_revenue', 'project_profit'])
    || !integer(totals.total_projects) || !integer(totals.completed_projects) || !integer(totals.unfinished_projects)
    || !integer(totals.gross_revenue) || !integer(totals.company_revenue) || !signed(totals.project_profit)
    || totals.total_projects !== value.records.length
    || totals.completed_projects !== value.records.filter((record) => record.completed).length
    || totals.unfinished_projects !== value.records.filter((record) => !record.completed).length
    || !unique(value.records.map((record) => record.work_id))) return false
  let gross = 0
  let company = 0
  let profit = 0
  for (const record of value.records) {
    const nextGross = safeIntegerFromBigInt(BigInt(gross) + BigInt(record.gross_revenue))
    const nextCompany = safeIntegerFromBigInt(BigInt(company) + BigInt(record.company_revenue))
    const nextProfit = safeIntegerFromBigInt(BigInt(profit) + BigInt(record.project_profit))
    if (nextGross === null || nextCompany === null || nextProfit === null) return false
    gross = nextGross
    company = nextCompany
    profit = nextProfit
    if (record.cumulative_gross_revenue !== gross || record.cumulative_company_revenue !== company || record.cumulative_project_profit !== profit) return false
  }
  return totals.gross_revenue === gross && totals.company_revenue === company && totals.project_profit === profit
}

const previewReasons = ['人工指派', '首次投入', '转入本项目', '继续本职', '补位', '跨集同岗', '同阶段补位', '下游协力', '回补上游', '专项打磨'] as const
const previewPriorities = ['定向目标', '未达门槛', '阶段推进'] as const
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isV4WeekPreviewAssignment = (value: unknown): value is V4WeekPreviewAssignment => {
  if (!exactFields(value, ['staff_id', 'staff_name', 'item_id', 'item_key', 'episode_id', 'episode_index', 'stage', 'ability', 'points', 'locked', 'polish', 'polish_preview', 'reason', 'priority'])) return false
  return nonEmpty(value.staff_id) && nonEmpty(value.staff_name) && nonEmpty(value.item_id) && nonEmpty(value.item_key)
    && typeof value.episode_id === 'string' && integer(value.episode_index) && integer(value.points)
    && typeof value.stage === 'string' && nonEmpty(value.ability) && typeof value.locked === 'boolean'
    && typeof value.polish === 'boolean'
    && (value.polish_preview === null || isV4WeekPreviewPolish(value.polish_preview))
    && choice(value.reason, previewReasons) && choice(value.priority, previewPriorities)
}

const isV4WeekPreviewPolish = (value: unknown): value is V4WeekPreviewPolish => {
  if (!exactFields(value, ['eligibility_permille', 'points', 'recovery_milli', 'uplift_milli', 'recovered'])) return false
  return integer(value.eligibility_permille, 0, 1000) && integer(value.points, 0)
    && integer(value.recovery_milli, 0) && integer(value.uplift_milli, 0) && typeof value.recovered === 'boolean'
}

const isV4WeekPreviewOutsourceItem = (value: unknown): value is V4WeekPreviewOutsourceItem => {
  if (!exactFields(value, ['item_id', 'item_key', 'episode_id', 'episode_index', 'stage', 'ability',
    'remaining', 'inhouse_points', 'committed_per_week', 'demand_per_week', 'gap'])) return false
  return nonEmpty(value.item_id) && nonEmpty(value.item_key) && typeof value.episode_id === 'string'
    && integer(value.episode_index, 0) && typeof value.stage === 'string' && nonEmpty(value.ability)
    && integer(value.remaining, 0) && integer(value.inhouse_points, 0)
    && integer(value.committed_per_week, 0) && integer(value.demand_per_week, 0) && integer(value.gap, 0)
}

const isV4WeekPreviewOutsourcing = (value: unknown): value is V4WeekPreviewOutsourcing => {
  if (!exactFields(value, ['strategy', 'remaining_weeks', 'staffed', 'gap_total', 'items'])) return false
  return choice(value.strategy, ['none', 'gap_fill', 'aggressive']) && integer(value.remaining_weeks, 0)
    && typeof value.staffed === 'boolean' && integer(value.gap_total, 0)
    && arrayOf(value.items, isV4WeekPreviewOutsourceItem)
}

const isV4WeekPreviewItemLock = (value: unknown): value is V4WeekPreviewItemLock =>
  exactFields(value, ['staff_id', 'item_id', 'item_key']) && nonEmpty(value.staff_id) && nonEmpty(value.item_id)
  && typeof value.item_key === 'string'

const isV4WeekPreviewReleasable = (value: unknown): value is V4WeekPreviewReleasable =>
  exactFields(value, ['staff_id', 'staff_name', 'reason']) && nonEmpty(value.staff_id) && nonEmpty(value.staff_name)
  && nonEmpty(value.reason)

const isV4WeekPreviewWork = (value: unknown): value is V4WeekPreviewWork => {
  if (!exactFields(value, ['work_id', 'title', 'overtime', 'auto_flow', 'polish', 'item_locks', 'releasable', 'supervisor_switch', 'team_capacity_permille', 'synergy_permille', 'outsourcing', 'assignments'])) return false
  return nonEmpty(value.work_id) && nonEmpty(value.title) && typeof value.overtime === 'boolean'
    && typeof value.auto_flow === 'boolean' && typeof value.polish === 'boolean'
    && arrayOf(value.item_locks, isV4WeekPreviewItemLock)
    && arrayOf(value.releasable, isV4WeekPreviewReleasable)
    && typeof value.supervisor_switch === 'boolean' && integer(value.team_capacity_permille, 0, 10000)
    && integer(value.synergy_permille, 0, 1000)
    && isV4WeekPreviewOutsourcing(value.outsourcing)
    && arrayOf(value.assignments, isV4WeekPreviewAssignment)
}

const isV4WeekPreviewCashDriver = (value: unknown): value is V4WeekPreviewCashDriver => {
  if (!exactFields(value, ['category', 'share'])) return false
  return choice(value.category, ['salary', 'temporary', 'operations', 'production', 'overtime', 'polish'])
    && choice(value.share, ['dominant', 'notable'])
}

const isV4WeekPreviewCash = (value: unknown): value is V4WeekPreviewCash => {
  if (!exactFields(value, ['balance', 'due_next_week', 'sufficient', 'shortfall', 'runway_band', 'drivers'])) return false
  return integer(value.balance) && integer(value.due_next_week, 0) && typeof value.sufficient === 'boolean'
    && integer(value.shortfall, 0)
    && choice(value.runway_band, ['no_burn', 'under_one', 'one_to_three', 'three_to_eight', 'over_eight'])
    && arrayOf(value.drivers, isV4WeekPreviewCashDriver)
}

const isV4WeekPreviewStaffFatigue = (value: unknown): value is V4WeekPreviewStaffFatigue =>
  exactFields(value, ['staff_id', 'staff_name', 'fatigue', 'fatigue_delta_min', 'fatigue_delta_max',
    'fatigue_after_min', 'fatigue_after_max', 'status', 'forced_rest_weeks', 'forced_rest_weeks_next'])
  && nonEmpty(value.staff_id) && nonEmpty(value.staff_name) && integer(value.fatigue, 0, 100)
  && integer(value.fatigue_delta_min, -100, 100) && integer(value.fatigue_delta_max, -100, 100)
  && integer(value.fatigue_after_min, 0, 100) && integer(value.fatigue_after_max, 0, 100)
  && choice(value.status, ['work', 'idle', 'forced_rest'])
  && integer(value.forced_rest_weeks, 0, 2) && integer(value.forced_rest_weeks_next, 0, 2)

export const isV4WeekPreview = (value: unknown): value is V4WeekPreview => {
  if (!exactFields(value, ['week', 'next_week', 'basis', 'cash', 'staff_fatigue', 'works']) || !week(value.week) || !week(value.next_week)) return false
  return nonEmpty(value.basis) && isV4WeekPreviewCash(value.cash)
    && arrayOf(value.staff_fatigue, isV4WeekPreviewStaffFatigue)
    && arrayOf(value.works, isV4WeekPreviewWork)
}

const isV4CompanyCoreMember = (value: unknown): value is V4CompanyCoreMember => {
  if (!exactFields(value, ['id', 'name', 'role', 'abilities', 'experience', 'revealed_potential', 'maxed_dimensions',
    'representative_work_id', 'works']) || !isText(value.id) || !isText(value.name) || !choice(value.role, V4_STAFF_ROLES)
    || !companyAbilityScores(value.abilities) || !companyAbilityScores(value.experience, maxCompanyExperience)
    || !companyAbilityFlags(value.revealed_potential) || !arrayOf(value.maxed_dimensions, (ability) => choice(ability, V4_COMPANY_ABILITIES))
    || !unique(value.maxed_dimensions) || !nullableText(value.representative_work_id)
    || !arrayOf(value.works, isText) || !unique(value.works)) return false
  return value.representative_work_id === null ? value.works.length === 0 : value.works.includes(value.representative_work_id)
}

const isV4CompanyTeam = (value: unknown): value is V4CompanyTeam => {
  if (!exactFields(value, ['core_staff_count', 'temporary_staff_count', 'average_ability', 'current_experience',
    'revealed_potential_dimensions', 'maxed_dimensions', 'core_members']) || !integer(value.core_staff_count)
    || !integer(value.temporary_staff_count) || !integer(value.average_ability, 0, 100)
    || !integer(value.current_experience, 0, maxInteger) || !integer(value.revealed_potential_dimensions)
    || !integer(value.maxed_dimensions) || !arrayOf(value.core_members, isV4CompanyCoreMember)
    || !unique(value.core_members.map(({ id }) => id)) || value.core_staff_count !== value.core_members.length) return false
  const abilities = value.core_members.reduce((sum, member) => sum
    + V4_COMPANY_ABILITIES.reduce((total, ability) => total + member.abilities[ability], 0), 0)
  const average = value.core_members.length === 0 ? 0 : Math.floor(abilities / (value.core_members.length * 7))
  const experience = value.core_members.reduce((sum, member) => sum
    + V4_COMPANY_ABILITIES.reduce((total, ability) => total + member.experience[ability], 0), 0)
  const revealed = value.core_members.reduce((sum, member) => sum
    + V4_COMPANY_ABILITIES.filter((ability) => member.revealed_potential[ability]).length, 0)
  const maxed = value.core_members.reduce((sum, member) => sum + member.maxed_dimensions.length, 0)
  return value.average_ability === average && value.current_experience === experience
    && value.revealed_potential_dimensions === revealed && value.maxed_dimensions === maxed
}

const isV4CompanyBestWork = (value: unknown): value is V4CompanyBestWork => exactFields(value,
  ['id', 'name', 'rating', 'quality_score', 'team']) && isText(value.id) && isText(value.name)
  && integer(value.quality_score, 0, 105) && choice(value.rating, ['S', 'A', 'B', 'C', 'D'])
  && value.rating === ratingOf(value.quality_score) && arrayOf(value.team, isV4TeamMember)
  && unique(value.team.map(({ id }) => id))

const isV4CompanyEvaluation = (value: unknown): value is V4CompanyEvaluation => exactFields(value, ['code', 'label', 'polarity'])
  && isText(value.label) && (choice(value.code, V4_COMPANY_POSITIVE_EVALUATIONS) && value.polarity === 'positive'
    || choice(value.code, V4_COMPANY_NEGATIVE_EVALUATIONS) && value.polarity === 'negative')

export const isV4CompanyResult = (value: unknown): value is V4CompanyResult => {
  if (!exactFields(value, ['reason', 'weeks', 'final_funds', 'net_cash_change', 'total_projects', 'best_work_id', 'rating',
    'overall', 'commercial', 'reputation', 'team', 'best_work', 'evaluations', 'highlights', 'negatives'])
    || !choice(value.reason, ['time_limit', 'bankrupt', 'voluntary']) || !week(value.weeks)
    || (value.reason === 'time_limit' && value.weeks !== 520)
    || (value.reason === 'bankrupt' ? !signed(value.final_funds) : !integer(value.final_funds)) || !signed(value.net_cash_change)
    || !integer(value.total_projects) || !nullableText(value.best_work_id) || !choice(value.rating, ['S', 'A', 'B', 'C', 'D'])
    || !isV4CompanyOverall(value.overall, value.reason) || !isV4CompanyCommercial(value.commercial)
    || !integer(value.reputation) || !isV4CompanyTeam(value.team)
    || !(value.best_work === null || isV4CompanyBestWork(value.best_work))
    || !arrayOf(value.evaluations, isV4CompanyEvaluation) || !unique(value.evaluations.map(({ code }) => code))
    || !arrayOf(value.highlights, isText) || !arrayOf(value.negatives, isText)) return false
  if (value.commercial.completed_projects + value.commercial.unfinished_projects !== value.total_projects) return false
  if (value.best_work_id === null) return value.best_work === null
  return value.best_work !== null && value.best_work.id === value.best_work_id
}

const isV4Series = (value: unknown): value is V4Series => exactFields(value, ['ip_id', 'title', 'works', 'last_week'])
  && isText(value.ip_id) && isText(value.title) && arrayOf(value.works, isText) && value.works.length > 0
  && unique(value.works) && week(value.last_week)

const companyScaledRatio = (value: number, divisor: number, maximum: number): number => {
  if (divisor <= 0) return value >= 0 ? maximum : 0
  if (value <= 0) return 0
  const whole = Math.floor(value / divisor)
  if (whole >= maximum) return maximum
  const remainder = value % divisor
  let accumulated = 0
  let fraction = 0
  for (let step = 0; step < maximum && remainder > 0; step++) {
    if (accumulated >= divisor - remainder) {
      accumulated -= divisor - remainder
      fraction++
    } else {
      accumulated += remainder
    }
  }
  return Math.min(maximum, whole * maximum + fraction)
}

const reputationTiers = [
  { min: 0, max: 99, position: '信用受损 / 边缘作坊' },
  { min: 100, max: 249, position: '初创工作室' },
  { min: 250, max: 599, position: '新锐工作室' },
  { min: 600, max: 1_999, position: '稳健制作公司' },
  { min: 2_000, max: 9_999, position: '知名实力厂牌' },
  { min: 10_000, max: 59_999, position: '一线头部大厂' },
  { min: 60_000, max: 299_999, position: '超一线行业巨头' },
  { min: 300_000, max: null, position: '国民级 / 殿堂级传奇' },
] as const

export const companyReputationProfile = (reputation: number): V4ReputationProfile => {
  let tier = 0
  for (let index = 1; index < reputationTiers.length; index++) {
    if (reputation < reputationTiers[index].min) break
    tier = index
  }
  const definition = reputationTiers[tier]
  const next = reputationTiers[tier + 1]
  return {
    tier,
    tier_label: `T${tier}`,
    industry_position: definition.position,
    range: { min: definition.min, max: definition.max },
    next_tier: next ? { tier: tier + 1, min_reputation: next.min } : null,
    temporary_ability_range: tier <= 1 ? { min: 42, max: 52 } : tier <= 4 ? { min: 56, max: 65 } : { min: 66, max: 74 },
    flexible_staff_capacity: tier <= 1 ? 1 : tier <= 3 ? 2 : tier <= 5 ? 3 : 4,
  }
}

const companyReputationTier = (reputation: number): number => companyReputationProfile(reputation).tier

const sameStrings = (left: readonly string[], right: readonly string[]) => left.length === right.length
  && left.every((entry, index) => entry === right[index])
const sameCompanyAbilities = (left: V4CompanyAbilityScores, right: V4CompanyAbilityScores) => V4_COMPANY_ABILITIES
  .every((ability) => left[ability] === right[ability])
const sameCompanyFlags = (left: V4CompanyAbilityFlags, right: V4CompanyAbilityFlags) => V4_COMPANY_ABILITIES
  .every((ability) => left[ability] === right[ability])

const companyTeamFromState = (state: V4CompanyResultState, archive: V4Archive): V4CompanyTeam | null => {
  const core = state.staff.filter((member) => member.employment === 'core')
  const records = new Map(archive.works.map((work) => [work.id, work]))
  const memberWorks = new Map<string, string[]>()
  for (const work of archive.works) {
    for (const member of work.team) {
      const works = memberWorks.get(member.id) ?? []
      works.push(work.id)
      memberWorks.set(member.id, works)
    }
  }
  let abilityTotal = 0n
  let experienceTotal = 0n
  const coreMembers = core.map((member) => {
    for (const ability of V4_COMPANY_ABILITIES) {
      abilityTotal += BigInt(member.abilities[ability])
      experienceTotal += BigInt(member.experience[ability])
    }
    const works = memberWorks.get(member.id) ?? []
    let representative: string | null = null
    let representativeScore = -1
    for (const id of works) {
      const score = records.get(id)!.quality_score
      if (score > representativeScore) {
        representative = id
        representativeScore = score
      }
    }
    return {
      id: member.id,
      name: member.name,
      role: member.role as V4StaffRole,
      abilities: member.abilities,
      experience: member.experience,
      revealed_potential: member.revealed_potential,
      maxed_dimensions: V4_COMPANY_ABILITIES.filter((ability) => member.abilities[ability] >= member.potential[ability]),
      representative_work_id: representative,
      works,
    }
  })
  const currentExperience = safeIntegerFromBigInt(experienceTotal)
  if (currentExperience === null) return null
  return {
    core_staff_count: core.length,
    temporary_staff_count: state.staff.length - core.length,
    average_ability: core.length === 0 ? 0 : Number(abilityTotal / BigInt(core.length * V4_COMPANY_ABILITIES.length)),
    current_experience: currentExperience,
    revealed_potential_dimensions: coreMembers.reduce((sum, member) => sum
      + V4_COMPANY_ABILITIES.filter((ability) => member.revealed_potential[ability]).length, 0),
    maxed_dimensions: coreMembers.reduce((sum, member) => sum + member.maxed_dimensions.length, 0),
    core_members: coreMembers,
  }
}

const sameCompanyTeam = (left: V4CompanyTeam, right: V4CompanyTeam): boolean => left.core_staff_count === right.core_staff_count
  && left.temporary_staff_count === right.temporary_staff_count && left.average_ability === right.average_ability
  && left.current_experience === right.current_experience && left.revealed_potential_dimensions === right.revealed_potential_dimensions
  && left.maxed_dimensions === right.maxed_dimensions && left.core_members.length === right.core_members.length
  && left.core_members.every((member, index) => {
    const expected = right.core_members[index]
    return member.id === expected.id && member.name === expected.name && member.role === expected.role
      && sameCompanyAbilities(member.abilities, expected.abilities) && sameCompanyAbilities(member.experience, expected.experience)
      && sameCompanyFlags(member.revealed_potential, expected.revealed_potential)
      && sameStrings(member.maxed_dimensions, expected.maxed_dimensions)
      && member.representative_work_id === expected.representative_work_id && sameStrings(member.works, expected.works)
  })

const companyResultMatchesArchive = (archive: V4Archive, state?: V4CompanyResultState): boolean => {
  const result = archive.company_result
  if (result === null) return true
  let teamSummary = result.team
  let openingFunds = result.final_funds - result.net_cash_change
  if (state) {
    const netCashChange = state.finance.balance - state.finance.opening_funds
    const expectedTeam = companyTeamFromState(state, archive)
    if (state.company.status !== 'ended' || state.company.end_reason === null
      || !Number.isSafeInteger(netCashChange) || expectedTeam === null || !sameCompanyTeam(result.team, expectedTeam)
      || result.reason !== state.company.end_reason || result.weeks !== state.company.week
      || result.final_funds !== state.finance.balance || result.net_cash_change !== netCashChange
      || result.reputation !== state.company.reputation) return false
    teamSummary = expectedTeam
    openingFunds = state.finance.opening_funds
  }
  const completed = archive.works.filter((work) => work.end_reason !== 'aborted' && !work.forced)
  const unfinished = archive.works.length - completed.length
  const qualitySum = sumSafeIntegers(archive.works.map((work) => work.quality_score))
  const grossRevenue = sumSafeIntegers(archive.works.map((work) => work.commercial_revenue))
  const companyRevenue = sumSafeIntegers(archive.works.map((work) => work.finance_summary.commercial_share))
  const projectProfit = sumSafeIntegers(archive.works.map((work) => work.finance_summary.profit))
  if (qualitySum === null || grossRevenue === null || companyRevenue === null || projectProfit === null) return false
  if (result.commercial.completed_projects !== completed.length || result.commercial.unfinished_projects !== unfinished
    || result.commercial.gross_revenue !== grossRevenue || result.commercial.company_revenue !== companyRevenue
    || result.commercial.project_profit !== projectProfit) return false

  let best: V4WorkRecord | undefined
  let bestFinishedScore = -1
  for (const work of archive.works) {
    if (!best || work.quality_score > best.quality_score) best = work
    if (work.end_reason !== 'aborted' && !work.forced) bestFinishedScore = Math.max(bestFinishedScore, work.quality_score)
  }
  if (result.best_work_id !== (best?.id ?? null)) return false
  if (best === undefined) {
    if (result.best_work !== null) return false
  } else if (result.best_work === null || result.best_work.id !== best.id || result.best_work.name !== best.name
    || result.best_work.rating !== best.rating || result.best_work.quality_score !== best.quality_score
    || JSON.stringify(result.best_work.team) !== JSON.stringify(best.team)) return false

  for (const member of teamSummary.core_members) {
    const workIds = archive.works.filter((work) => work.team.some((entry) => entry.id === member.id)).map((work) => work.id)
    if (!sameStrings(member.works, workIds)) return false
    let representative: string | null = null
    let representativeScore = -1
    for (const id of workIds) {
      const work = archive.works.find((entry) => entry.id === id)!
      if (work.quality_score > representativeScore) {
        representative = id
        representativeScore = work.quality_score
      }
    }
    if (member.representative_work_id !== representative) return false
  }

  const average = archive.works.length === 0 ? 0 : Math.floor(qualitySum / archive.works.length)
  if (result.rating !== ratingOf(average)) return false
  const quality = Math.floor(average * 20 / 100)
  if (!Number.isSafeInteger(openingFunds) || openingFunds < 0) return false
  let finance = 10
  if (result.net_cash_change > 0) finance += companyScaledRatio(result.net_cash_change, openingFunds, 10)
  else if (result.net_cash_change < 0) finance = openingFunds <= 0 ? 0 : Math.max(0, 10 - companyScaledRatio(-result.net_cash_change, openingFunds, 10))
  const reputationTier = companyReputationTier(result.reputation)
  const influence = 5 + Math.min(5, reputationTier) + Math.min(5, Math.ceil(completed.length / 4))
  const averageExperience = teamSummary.core_staff_count === 0 ? 0 : Math.floor(teamSummary.current_experience / teamSummary.core_staff_count)
  const maturity = teamSummary.core_staff_count === 0 ? 0 : Math.min(5, Math.ceil(averageExperience / 200))
  const team = Math.floor(teamSummary.average_ability * 10 / 100) + maturity
  const score = quality + finance + influence + team
  const baseEnding: V4WorkRating = result.reason === 'bankrupt' ? 'D' : companyBaseEnding(score)

  const evaluations: V4CompanyEvaluation[] = []
  let promotions = 0
  const evaluate = (code: V4CompanyEvaluationCode, label: string, polarity: 'positive' | 'negative') => evaluations.push({ code, label, polarity })
  if (bestFinishedScore >= 90) {
    evaluate('masterpiece', '诞生 S 级代表作', 'positive')
    promotions += 2
  }
  if (archive.works.length > 0 && average >= 75) evaluate('quality_portfolio', '作品平均质量达到 A 档', 'positive')
  if (companyRevenue > 0 && Math.floor(companyRevenue / 5) >= openingFunds) {
    evaluate('commercial_success', '累计公司商业收入超过初始资金 5 倍', 'positive')
    promotions++
  }
  if (projectProfit > 0 && Math.floor(projectProfit / 2) >= openingFunds) {
    evaluate('sustainable_profit', '累计项目利润超过初始资金 2 倍', 'positive')
    promotions++
  }
  if (reputationTier >= 5) {
    evaluate('industry_influence', '声望达到 T5 及以上', 'positive')
    promotions++
  }
  if (teamSummary.current_experience > 0 || teamSummary.revealed_potential_dimensions > 0 || teamSummary.maxed_dimensions > 0) {
    evaluate('team_growth', '核心团队仍有成长积累', 'positive')
  }
  if (completed.length >= 5) evaluate('productive_company', '正常完成至少 5 部作品', 'positive')
  if (result.reason === 'bankrupt') evaluate('bankruptcy', '资金链断裂，公司破产清算', 'negative')
  if (result.net_cash_change < 0) evaluate('cash_burn', '公司现金净流出', 'negative')
  if (unfinished > 0) evaluate('unfinished_works', '存在未正常完成的作品', 'negative')
  if (archive.works.length === 0) evaluate('no_deliveries', '没有形成作品归档', 'negative')
  if (projectProfit < 0) evaluate('project_losses', '累计项目利润为负', 'negative')
  promotions = Math.min(5, promotions)
  const ending = result.reason === 'bankrupt' ? 'D'
    : V4_COMPANY_ENDINGS[Math.min(4, V4_COMPANY_ENDINGS.indexOf(baseEnding) + promotions)]

  const overall = result.overall
  if (overall.score !== score || overall.quality !== quality || overall.finance !== finance || overall.influence !== influence
    || overall.team !== team || overall.base_ending !== baseEnding || overall.achievement_promotions !== promotions || overall.ending !== ending) return false
  if (JSON.stringify(result.evaluations) !== JSON.stringify(evaluations)) return false
  const highlights: string[] = []
  const negatives: string[] = []
  if (best) highlights.push(`最佳作品：${best.name}（${ratingOf(best.quality_score)}）`)
  if (archive.works.length > 0 && average >= 75) highlights.push('作品平均质量达到 A 档')
  if (result.reason === 'bankrupt') negatives.push('资金链断裂，公司破产清算')
  if (unfinished > 0) negatives.push(`${unfinished} 部作品未正常完成`)
  return sameStrings(result.highlights, highlights) && sameStrings(result.negatives, negatives)
}

export const companyResultMatchesState = (archive: V4Archive, state: V4CompanyResultState): boolean => companyResultMatchesArchive(archive, state)

// 续作商业基础继承：与 C++ Runtime 的 series_factor 同一公式（M7_TEMP，待 #65 IP 标定）。
// 每部前作按只受质量影响的 BD 兑现程度（bd_dvd 渠道的 quality_factor）区间换算固定积累值，
// 不用毛收入除以潜力，以免题材热度/公司声望/前作系数被复利进续作（GAME_RULES 前作积累条目）；
// 最近三部固定比例加权后映射为 -1/0/1/2/3 五档；
// 更换主要题材降一档且不低于 -1，作品形式变化不影响，差评不清零积累，无市场疲劳。
const SERIES_NEUTRAL_FACTOR = 1000
const SERIES_TIER_PERMILLE = [880, 1000, 1080, 1180, 1300]
const SERIES_ACC_WEIGHTS = [600, 300, 100]
const SERIES_BAND_RATIO_PERMILLE = [300, 550, 750, 900]
const SERIES_TIER_BOUNDARIES = [800, 1600, 2400, 3200]

export const seriesAccumulation = (work: V4WorkRecord): number => {
  const realization = work.channel_breakdown.find((line) => line.window === 'bd_dvd')?.quality_factor ?? 0
  if (realization <= 0) return 0
  return SERIES_BAND_RATIO_PERMILLE.filter((threshold) => realization >= threshold).length
}

// priorWorks 按交付先后给出同系列已完成作品，最后一项是最近一部；genre 是本部主要题材。
export const seriesBaseFactor = (priorWorks: V4WorkRecord[], genre: string): number => {
  if (priorWorks.length === 0) return SERIES_NEUTRAL_FACTOR
  let weighted = 0
  let weightSum = 0
  for (let offset = 0; offset < priorWorks.length && offset < SERIES_ACC_WEIGHTS.length; ++offset) {
    weighted += seriesAccumulation(priorWorks[priorWorks.length - 1 - offset]) * SERIES_ACC_WEIGHTS[offset]
    weightSum += SERIES_ACC_WEIGHTS[offset]
  }
  const averageMilli = Math.floor((weighted * 1000 + Math.floor(weightSum / 2)) / weightSum)
  let tier = -1
  for (const boundary of SERIES_TIER_BOUNDARIES) if (averageMilli >= boundary) ++tier
  const priorGenre = priorWorks[priorWorks.length - 1].genre
  if (priorGenre && genre && priorGenre !== genre) tier = Math.max(-1, tier - 1)
  return SERIES_TIER_PERMILLE[tier + 1]
}

export const isV4Archive = (value: unknown): value is V4Archive => {
  if (!exactFields(value, ['works', 'series', 'company_result']) || !arrayOf(value.works, isV4WorkRecord)
    || !unique(value.works.map(({ id }) => id)) || !arrayOf(value.series, isV4Series)
    || !unique(value.series.map(({ ip_id }) => ip_id)) || !(value.company_result === null || isV4CompanyResult(value.company_result))) return false
  const works = new Map(value.works.map((work) => [work.id, work]))
  const seriesByIp = new Map(value.series.map((series) => [series.ip_id, series]))
  let previousEndWeek = 0
  for (const work of value.works) {
    if (work.end_week < previousEndWeek) return false
    previousEndWeek = work.end_week
    const series = work.ip_id === null ? undefined : seriesByIp.get(work.ip_id)
    if (work.end_reason !== 'aborted' && work.ip_id !== null && (!series || !series.works.includes(work.id))) return false
  }
  const listedWorks = new Set<string>()
  for (const series of value.series) {
    let latestWeek = 0
    for (const id of series.works) {
      const work = works.get(id)
      if (!work || work.end_reason === 'aborted' || work.ip_id !== series.ip_id || listedWorks.has(id) || work.end_week < latestWeek) return false
      listedWorks.add(id)
      latestWeek = work.end_week
    }
    if (series.last_week !== latestWeek) return false
  }
  for (const work of value.works) {
    if (work.end_reason !== 'aborted' && work.ip_id !== null && !listedWorks.has(work.id)) return false
  }
  for (const work of value.works) {
    const withFactor = work.channel_breakdown.filter((line) => Object.hasOwn(line, 'series_factor'))
    if (withFactor.length === 0) continue
    if (withFactor.length !== work.channel_breakdown.length) return false
    const priorWorks: V4WorkRecord[] = []
    for (const id of seriesByIp.get(work.ip_id ?? '')?.works ?? []) {
      if (id === work.id) break
      const prior = works.get(id)
      if (prior) priorWorks.push(prior)
    }
    const expected = seriesBaseFactor(priorWorks, work.genre)
    if (withFactor.some((line) => line.series_factor !== expected)) return false
  }
  if (value.company_result === null) return true
  return companyResultMatchesArchive(value as unknown as V4Archive)
}

export const isCompanyResult = isV4CompanyResult
export const isWorkRecord = isV4WorkRecord
export const isArchive = isV4Archive
