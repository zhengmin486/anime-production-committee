export type V4Ability = 'planning' | 'direction' | 'drawing' | 'animation' | 'management' | 'postproduction'
export type V4Dimension = 'story' | 'direction' | 'drawing' | 'animation' | 'art' | 'sound'
export type V4Stage = 'content_design' | 'storyboard_key_animation' | 'animation' | 'art_visual' | 'photography_editing' | 'sound_delivery'
export type V4Mode = 'contract' | 'committee'
export type V4Source = 'manga' | 'light_novel' | 'game' | 'original' | 'publisher' | 'studio' | 'market'
export type V4Scale = 'ova' | 'short' | 'tv' | 'movie'
export type V4Channel = 'bd' | 'publisher' | 'toy' | 'music' | 'tv_broadcast' | 'domestic_streaming' | 'overseas' | 'merchandise' | 'bd_dvd' | 'tv' | 'streaming' | 'publishing'
export type V4SpecialCommercialType = 'brand' | 'event' | 'screening' | 'game' | 'pachinko'
export type V4SpecialCommercialWindow = `special_${V4SpecialCommercialType}`
export type V4CommercialWindow = V4Channel | V4SpecialCommercialWindow
export type V4SpecialFulfillment = 'fulfilled' | 'grace' | 'failed'

export interface V4SpecialCommercialOffer {
  id: string
  type: V4SpecialCommercialType
  name: string
  quality_threshold: number
  tier: number
  heat_tier: number
  chance_permille: number
  upfront_cost: number
  revenue: number
  revenue_min: number
  revenue_max: number
  work_points: number
  work_weeks: number
  grace_weeks: number
  heat_bonus_permille: number
  checkpoint: number
  offered_week: number
  expires_week: number
}

export interface V4SpecialCommercialContract {
  offer: V4SpecialCommercialOffer
  accepted_week: number
  item_id: string
  prepay_paid: number
  status: 'active'
}

export interface V4SpecialCommercialResult {
  offer_id: string
  type: V4SpecialCommercialType
  item_id: string
  fulfillment: V4SpecialFulfillment
  revenue: number
  prepay_paid: number
}

export interface V4Quality {
  story: number
  direction: number
  drawing: number
  animation: number
  art: number
  sound: number
}

export interface V4WorkItem {
  id: string
  key: string
  ability: V4Ability
  work_total: number
  work_done: number
  deliver_at: number
  deps: string[]
  is_gate: boolean
  outsourceable: boolean
  quality: V4Quality
  contributors: string[]
}

export interface V4EpisodeStage {
  key: V4Stage
  items: V4WorkItem[]
}

export interface V4Episode {
  id: string
  index: number
  stages: V4EpisodeStage[]
}

export interface V4WorkPlan {
  intensity: 'low' | 'standard' | 'high'
  focus: 'quality' | 'schedule' | 'cost'
  outsourcing: 'none' | 'gap_fill' | 'aggressive'
  overtime: boolean
  target: { kind: 'episode' | 'stage'; id: string } | null
}

export interface V4Offer {
  id: string
  name: string
  source: V4Source
  scale: V4Scale
  contract_budget: number
  duration_weeks: number
  workload_scale_permille?: number
  episode_count: number
  allowed_modes: V4Mode[]
  committee_candidates: string[]
  min_reputation: number
  required_works: string[]
  origin: string
  genre: string
  style?: string
  target_quality: number
  audience_base: number
  commercial_potential: number
  development_fee?: number
  fixed_prelaunch_cost?: number
  channel_overhead_bps?: Partial<Record<V4Channel, number>>
  draft_status?: string
  expires_week?: number
  locked_until?: number | null
  lock_used?: boolean
  deposit_paid?: number
  deposit_basis?: number
  deposit_rate_permille?: number
  deposit_amount?: number
  offer_source_type?: string
  staff_id?: string
  staff_name?: string
  staff_role?: string
  source_work_id?: string
  milestone_episode_id?: string
  ip_id?: string | null
}

export interface V4CommitteeMember {
  partner_id: string
  channel: V4Channel
  share_bps?: number
}

export interface V4Committee {
  id: string
  work_id: string
  members: V4CommitteeMember[]
  formed_week: number
  status: string
  closed_week: number | null
}

export interface V4Project {
  id: string
  offer: V4Offer
  mode: V4Mode
  investment: { percent: number; total: number; paid: number }
  channels: V4Channel[]
  opened_week: number
  deadline_week: number
  status: 'planning' | 'producing' | 'delivering' | 'settled'
  supervisor_staff_id: string | null
  contributor_snapshots: Array<{ id: string; name: string; role: string }>
  ip_id: string | null
  committee_id: string | null
  tv_service: { purchased: boolean; channel: V4Channel; paid_week: number; fee: number } | null
  common: { id: string; items: V4WorkItem[] }
  episodes: V4Episode[]
  plan: V4WorkPlan
  staff_proposal_checkpoint_mask?: number
  committee_appeal_checkpoint_mask?: number
  committee_appeal_count?: number
  special_commercial_checkpoint_mask?: number
  special_commercial_type_mask?: number
  special_commercial_offer?: V4SpecialCommercialOffer
  special_commercial_contracts?: V4SpecialCommercialContract[]
  extension: Record<string, unknown>
  delivery: Record<string, unknown> | null
}

export interface V4Staff {
  id: string
  name: string
  role: string
  employment: 'core' | 'temporary'
  abilities: Record<V4Ability, number>
  experience: Record<V4Ability, number>
  potential: Record<V4Ability, number>
  revealed_potential: Record<V4Ability, boolean>
  talent_type: string
  weekly_salary: number
  signing_fee: number
  fatigue: number
  morale: number
  departure_warning: boolean
  assignment_work_id: string | null
  last_participation: { work_id: string; item_id: string; week: number } | null
  temporary_contract: { work_id: string; start_week: number; end_week: number } | null
}

export interface V4LedgerEntry {
  id: string
  week: number
  work_id: string | null
  category: string
  amount: number
  counterparty: string | null
  memo: string
}

export interface V4Effect {
  scope: 'instant' | 'stage' | 'project'
  target: 'quality' | 'work_done' | 'fatigue' | 'morale' | 'funds'
  stage: V4Stage | ''
  value: number
}

export interface V4VendorRequest {
  item_id: string
  supplier_id: string
  work_total: number
}

export interface V4EventOption {
  id: string
  label: string
  kind: string
  risk_hint: string
  cost: number
  effects: V4Effect[]
  vendor_request?: V4VendorRequest | null
}

export interface V4EventEscalation {
  description: string
  expires_weeks: number
  triggered_week: number
  options: V4EventOption[]
  timeout_option_id: string
}

export interface V4PendingEvent {
  event_id: string
  name: string
  work_id: string
  triggered_week: number
  expires_week: number | null
  cooldown_weeks: number
  once_per_project: boolean
  viewed: boolean
  options: V4EventOption[]
  timeout_option_id: string
  escalated: boolean
  escalation: V4EventEscalation | null
}

export interface V4Partner {
  id: string
  name: string
  type: string
  channels: V4Channel[]
  prestige: number
  relationship: number
  history: { week: number; work_id: string; delta: number; reason: string }[]
  status: string
}

export interface V4FinanceSummary {
  contract_received: number
  contract_refund: number
  investment_paid: number
  commercial_share: number
  bd_revenue: number
  success_reward: number
  penalty: number
  costs: Record<string, number>
  total_costs: number
  profit: number
}

export interface V4CommercialAllocation {
  participant_id: string
  share_bps: number
  amount: number
}

export interface V4ChannelRevenue {
  window: V4CommercialWindow
  potential: number
  quality_factor: number
  heat_factor: number
  reputation_factor: number
  tv_multiplier: number
  agency_fee_permille: number
  channel_fee_permille?: number
  channel_fee?: number
  gross: number
  net: number
  revenue: number
  company_received: number
  owner: 'committee_pool' | 'company'
  meme_multiplier?: 1 | 5
  locked?: boolean
  fulfillment?: V4SpecialFulfillment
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
  source: V4Source
  genre: string
  scale: V4Scale
  mode: V4Mode
  investment_percent: number
  start_week: number
  end_week: number
  end_reason: string
  status: string
  forced: boolean
  gate_completion_permille: number
  aborted_week: number | null
  penalty_paid: number
  quality: V4Quality & { mean: number }
  quality_score: number
  rating: 'S' | 'A' | 'B' | 'C' | 'D'
  commercial_revenue: number
  bd_gross: number
  bd_revenue: number
  committee_pool: number
  investor_share: number
  company_received: number
  finance_summary: V4FinanceSummary
  channel_breakdown: V4ChannelRevenue[]
  episodes: { id: string; quality: V4Quality & { mean: number } }[]
  team: { id: string; name: string; role: string }[]
  outsourcing_summary: V4OutsourcingSummary
  rules_status: 'placeholder'
  commercial_allocations?: V4CommercialAllocation[]
  fixed_prelaunch_cost?: number
  fixed_prelaunch_cost_paid?: number
  fixed_prelaunch_cost_waived?: number
  meme_hit?: boolean
  meme_multiplier?: 1 | 5
  special_commercial_revenue?: number
  special_commercial?: V4SpecialCommercialResult[]
}

export interface V4Supplier {
  id: string
  name: string
  specialties: V4Ability[]
  capacity_per_week: number
  quality: number
  speed: number
  price_per_unit: number
  reliability: number
  unlocked_week: number
}

export interface V4OutsourcingContract {
  id: string
  supplier_id: string
  work_id: string
  episode_id: string | null
  item_id: string
  ability: V4Ability
  mode: 'normal' | 'emergency'
  work_total: number
  work_done: number
  weekly_cap: number
  fee_total: number
  fee_paid: number
  signed_week: number
  due_week: number
  status: 'active' | 'delivered' | 'failed'
}

export interface V4VendorReceipt {
  contract_id: string
  work_id: string
  item_id: string
  fee_total: number
  weekly_cap: number
  due_week: number
  finance: { category: 'outsourcing'; work_id: string; entry_id: string }
}

export interface V4PoolCandidate {
  staff: V4Staff
  expires_week: number | null
  origin: string
}

export interface V4GameState {
  version: 4
  seed: number
  company: {
    id: string
    name: string
    founded_week: number
    week: number
    status: 'running' | 'closing' | 'ended'
    end_reason: string | null
    reputation: number
    reputation_log: { week: number; reason: string; delta: number; after: number }[]
    facility_expansion_level?: number
  }
  staff: V4Staff[]
  recruitment: { pool: V4PoolCandidate[]; free_pool?: V4PoolCandidate[]; pity: { since_sr: number; since_ssr: number }; last_scout_week: number | null }
  temporary_candidates: V4PoolCandidate[]
  works: V4Project[]
  suppliers: V4Supplier[]
  contracts: V4OutsourcingContract[]
  partners: V4Partner[]
  committees: V4Committee[]
  market: { heat: Record<string, { level: string; changed_week: number }>; slots: V4Offer[]; custom_offer: V4Offer | null; proposal: V4Offer | null; refresh_week: number; [key: string]: unknown }
  events: { pending: V4PendingEvent[]; last_event_week: number | null; per_work: Record<string, unknown> }
  finance: {
    opening_funds: number
    balance: number
    entries: V4LedgerEntry[]
    loans: unknown[]
    solvency: { state: string; since_week: number | null; deadline_week: number | null; gap: number }
  }
  archive: { works: V4WorkRecord[]; series: unknown[]; company_result: unknown }
}

export interface V4WeekQuality {
  dims: V4Quality
  mean: number
}

export interface V4WeekGrowth {
  experience_gain: Partial<Record<V4Ability, number>>
  ability_gain: Partial<Record<V4Ability, number>>
  potential_revealed: V4Ability[]
}

export interface V4WeekAssignment {
  staff_id: string
  item_id: string
  planned_points: number
  allocated_points: number
  applied_points: number
  workload_permille: number
}

export type V4ProjectTrigger =
  | { kind: 'staff_proposal'; work_id: string; episode_id: string; staff_id: string; proposal_id: string }
  | { kind: 'committee_appeal'; work_id: string; event_id: string; partner_id: string; channel: V4Channel; checkpoint: 0 | 1 }
  | { kind: 'special_commercial'; work_id: string; offer: V4SpecialCommercialOffer }

export interface V4WeekReport {
  week: number
  mode?: 'bankrupt'
  bankrupt?: boolean
  skipped?: boolean
  gap?: number
  funds: {
    delta: number
    balance: number
    costs?: { salary: number; operations: number; production: number; temporary: number; overtime?: number }
  }
  works: {
    work_id: string
    total_points: number
    quality: V4WeekQuality
    items: { item_id: string; points: number; quality_gain: number }[]
    assignments?: V4WeekAssignment[]
  }[]
  staff: {
    staff_id: string
    produced: number
    fatigue: number
    morale: number
    overtime?: boolean
    growth?: V4WeekGrowth
  }[]
  outsourcing?: V4VendorReceipt[]
  outsourcing_plan?: unknown[]
  settlements: Record<string, unknown>[]
  project_triggers?: V4ProjectTrigger[]
  events: { drawn: number | boolean; reason?: string; events?: unknown[]; count?: number; expired?: { work_id: string; event_id: string; option_id: string; automatic: boolean }[] }
}

export interface V4StateResponse { state: V4GameState }
export interface V4WeekResponse { state: V4GameState; report: V4WeekReport }
export interface V4WorkActionResponse extends V4StateResponse { report?: Record<string, unknown>; work_id?: string; message?: string }

export const V4_METHODS = [
  'initialize_game', 'start_work', 'create_custom_offer', 'adopt_proposal', 'reject_proposal',
  'assign_staff', 'scout', 'hire_core', 'hire_temporary', 'dismiss_staff', 'sign_outsourcing', 'set_work_plan', 'deliver_work', 'abort_work', 'buy_tv_service', 'request_extension',
  'advance_week', 'view_event', 'resolve_event', 'lock_offer', 'upgrade_facility_expansion', 'end_company', 'finalize_delivery', 'finalize_company',
  'special_commercial_offers', 'respond_special_commercial',
] as const
export type V4Method = typeof V4_METHODS[number]

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')
const integer = (value: unknown, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
const abilityNames: readonly V4Ability[] = ['planning', 'direction', 'drawing', 'animation', 'management', 'postproduction']
const dimensionNames: readonly V4Dimension[] = ['story', 'direction', 'drawing', 'animation', 'art', 'sound']
const exactFields = (value: unknown, required: string[], optional: string[] = []): value is Record<string, unknown> => record(value)
  && required.every((key) => Object.hasOwn(value, key))
  && Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
const isV4SpecialCommercialType = (value: unknown): value is V4SpecialCommercialType => value === 'brand' || value === 'event' || value === 'screening' || value === 'game' || value === 'pachinko'
const isV4SpecialCommercialOffer = (value: unknown): value is V4SpecialCommercialOffer => exactFields(value,
  ['id', 'type', 'name', 'quality_threshold', 'tier', 'heat_tier', 'chance_permille', 'upfront_cost', 'revenue', 'revenue_min', 'revenue_max', 'work_points', 'work_weeks', 'grace_weeks', 'heat_bonus_permille', 'checkpoint', 'offered_week', 'expires_week'])
  && typeof value.id === 'string' && value.id.length > 0 && isV4SpecialCommercialType(value.type) && typeof value.name === 'string' && value.name.length > 0
  && integer(value.quality_threshold, 0, 105) && integer(value.tier, 0, 4) && integer(value.heat_tier, 0, 3)
  && integer(value.chance_permille, 0, 1000) && integer(value.upfront_cost, 0) && integer(value.revenue, 0)
  && integer(value.revenue_min, 0) && integer(value.revenue_max, value.revenue_min) && integer(value.work_points, 0)
  && integer(value.work_weeks, 0) && integer(value.grace_weeks, 0) && integer(value.heat_bonus_permille, 0)
  && integer(value.checkpoint, 0, 3) && integer(value.offered_week, 0) && integer(value.expires_week, value.offered_week)
const isV4SpecialCommercialContract = (value: unknown): value is V4SpecialCommercialContract => exactFields(value, ['offer', 'accepted_week', 'item_id', 'prepay_paid', 'status'])
  && isV4SpecialCommercialOffer(value.offer) && integer(value.accepted_week, 0) && typeof value.item_id === 'string' && value.item_id.length > 0
  && integer(value.prepay_paid, 0) && value.status === 'active'
const isV4SpecialCommercialResult = (value: unknown): value is V4SpecialCommercialResult => exactFields(value, ['offer_id', 'type', 'item_id', 'fulfillment', 'revenue', 'prepay_paid'])
  && typeof value.offer_id === 'string' && value.offer_id.length > 0 && isV4SpecialCommercialType(value.type)
  && typeof value.item_id === 'string' && value.item_id.length > 0 && (value.fulfillment === 'fulfilled' || value.fulfillment === 'grace' || value.fulfillment === 'failed')
  && integer(value.revenue, 0) && integer(value.prepay_paid, 0)
const isAbilityGains = (value: unknown): value is Partial<Record<V4Ability, number>> => record(value)
  && Object.entries(value).every(([ability, gain]) => (abilityNames as readonly string[]).includes(ability) && integer(gain, 0))
const isV4WeekGrowth = (value: unknown): value is V4WeekGrowth => exactFields(value, ['experience_gain', 'ability_gain', 'potential_revealed'])
  && isAbilityGains(value.experience_gain) && isAbilityGains(value.ability_gain)
  && Array.isArray(value.potential_revealed) && new Set(value.potential_revealed).size === value.potential_revealed.length
  && value.potential_revealed.every((ability) => (abilityNames as readonly string[]).includes(ability))
const isV4WeekQuality = (value: unknown): value is V4WeekQuality => {
  if (!exactFields(value, ['dims', 'mean']) || !integer(value.mean, 0, 105) || !record(value.dims)) return false
  const dims = value.dims as Record<string, unknown>
  return dimensionNames.every((dimension) => Object.hasOwn(dims, dimension) && integer(dims[dimension], 0, 105))
    && Object.keys(dims).every((key) => (dimensionNames as readonly string[]).includes(key))
}
const isV4WeekAssignment = (value: unknown): value is V4WeekAssignment => exactFields(value,
  ['staff_id', 'item_id', 'planned_points', 'allocated_points', 'applied_points', 'workload_permille'])
  && typeof value.staff_id === 'string' && value.staff_id.length > 0 && typeof value.item_id === 'string' && value.item_id.length > 0
  && integer(value.planned_points, 0) && integer(value.allocated_points, 0) && integer(value.applied_points, 0)
  && integer(value.workload_permille, 900, 1100)
const isV4WeekWorkReport = (value: unknown): value is V4WeekReport['works'][number] => exactFields(value,
  ['work_id', 'total_points', 'quality', 'items'], ['assignments'])
  && typeof value.work_id === 'string' && value.work_id.length > 0 && integer(value.total_points, 0)
  && isV4WeekQuality(value.quality)
  && Array.isArray(value.items) && value.items.every((item) => exactFields(item, ['item_id', 'points', 'quality_gain'])
    && typeof item.item_id === 'string' && item.item_id.length > 0 && integer(item.points) && integer(item.quality_gain))
  && (value.assignments === undefined || (Array.isArray(value.assignments) && value.assignments.every(isV4WeekAssignment)))
const isV4ProjectTrigger = (value: unknown): value is V4ProjectTrigger => {
  if (!record(value) || typeof value.kind !== 'string' || typeof value.work_id !== 'string' || value.work_id.length === 0) return false
  if (value.kind === 'staff_proposal') return exactFields(value, ['kind', 'work_id', 'episode_id', 'staff_id', 'proposal_id'])
    && typeof value.episode_id === 'string' && value.episode_id.length > 0 && typeof value.staff_id === 'string' && value.staff_id.length > 0
    && typeof value.proposal_id === 'string' && value.proposal_id.length > 0
  if (value.kind === 'committee_appeal') return exactFields(value, ['kind', 'work_id', 'event_id', 'partner_id', 'channel', 'checkpoint'])
    && typeof value.event_id === 'string' && value.event_id.length > 0 && typeof value.partner_id === 'string' && value.partner_id.length > 0
    && typeof value.channel === 'string' && value.channel.length > 0 && integer(value.checkpoint, 0, 1)
  return value.kind === 'special_commercial' && exactFields(value, ['kind', 'work_id', 'offer']) && isV4SpecialCommercialOffer(value.offer)
}
const isV4PoolCandidate = (value: unknown): value is V4PoolCandidate => record(value) && record(value.staff)
  && typeof value.staff.id === 'string' && typeof value.staff.name === 'string' && record(value.staff.abilities)
  && (value.staff.employment === 'core' || value.staff.employment === 'temporary')
  && value.staff.assignment_work_id === null && value.staff.temporary_contract === null
  && (value.expires_week === null || typeof value.expires_week === 'number')
  && (value.origin === 'regular' || value.origin === 'scout' || value.origin === 'temporary')
const isV4CorePoolCandidate = (value: unknown): value is V4PoolCandidate => isV4PoolCandidate(value)
  && value.staff.employment === 'core' && (value.origin === 'regular' || value.origin === 'scout')
const isV4TemporaryPoolCandidate = (value: unknown): value is V4PoolCandidate => isV4PoolCandidate(value)
  && value.staff.employment === 'temporary' && value.origin === 'temporary' && value.expires_week === null

export function isV4State(value: unknown): value is V4GameState {
  if (!record(value) || value.version !== 4 || typeof value.seed !== 'number' || !record(value.company) ||
    typeof value.company.week !== 'number' || typeof value.company.name !== 'string' || !Array.isArray(value.staff) ||
    (value.company.facility_expansion_level !== undefined && (typeof value.company.facility_expansion_level !== 'number'
      || !Number.isInteger(value.company.facility_expansion_level)
      || value.company.facility_expansion_level < 0 || value.company.facility_expansion_level > 6)) ||
    !Array.isArray(value.works) || !record(value.recruitment) || !Array.isArray(value.recruitment.pool)
    || !Array.isArray(value.temporary_candidates)
    || (value.recruitment.free_pool !== undefined && !Array.isArray(value.recruitment.free_pool))
    || !record(value.finance) || typeof value.finance.balance !== 'number' ||
    !Array.isArray(value.finance.entries) || !Array.isArray(value.suppliers) || !Array.isArray(value.contracts)
    || !record(value.market) || !Array.isArray(value.market.slots) ||
    !record(value.events) || !Array.isArray(value.events.pending) || !Array.isArray(value.partners) ||
    !Array.isArray(value.committees) || !record(value.archive) || !Array.isArray(value.archive.works)) return false
  const pool = value.recruitment.pool
  const freePool = value.recruitment.free_pool ?? []
  const temporaryCandidates = value.temporary_candidates
  if (!pool.every(isV4CorePoolCandidate)
    || !freePool.every((candidate) => isV4CorePoolCandidate(candidate) && candidate.origin === 'regular')
    || temporaryCandidates.length > 1 || !temporaryCandidates.every(isV4TemporaryPoolCandidate)) return false
  const staffIds = new Set<string>()
  for (const member of value.staff) {
    if (!record(member) || typeof member.id !== 'string' || staffIds.has(member.id)) return false
    staffIds.add(member.id)
  }
  for (const candidate of [...pool, ...freePool, ...temporaryCandidates]) {
    if (staffIds.has(candidate.staff.id)) return false
    staffIds.add(candidate.staff.id)
  }
  return value.staff.every((staff) => record(staff) && typeof staff.name === 'string' && record(staff.abilities)) &&
    value.works.every((work) => record(work) && typeof work.id === 'string' && record(work.offer) && Array.isArray(work.episodes) &&
      record(work.common) && Array.isArray(work.common.items) && record(work.plan) && stringArray(work.offer.allowed_modes) &&
      (work.staff_proposal_checkpoint_mask === undefined || (typeof work.staff_proposal_checkpoint_mask === 'number' && Number.isInteger(work.staff_proposal_checkpoint_mask) && work.staff_proposal_checkpoint_mask >= 0)) &&
      (work.committee_appeal_checkpoint_mask === undefined || (typeof work.committee_appeal_checkpoint_mask === 'number' && Number.isInteger(work.committee_appeal_checkpoint_mask) && work.committee_appeal_checkpoint_mask >= 0)) &&
      (work.committee_appeal_count === undefined || (typeof work.committee_appeal_count === 'number' && Number.isInteger(work.committee_appeal_count) && work.committee_appeal_count >= 0 && work.committee_appeal_count <= 2)) &&
      (work.special_commercial_checkpoint_mask === undefined || (typeof work.special_commercial_checkpoint_mask === 'number' && Number.isInteger(work.special_commercial_checkpoint_mask) && work.special_commercial_checkpoint_mask >= 0)) &&
      (work.special_commercial_type_mask === undefined || (typeof work.special_commercial_type_mask === 'number' && Number.isInteger(work.special_commercial_type_mask) && work.special_commercial_type_mask >= 0)) &&
      (work.special_commercial_offer === undefined || isV4SpecialCommercialOffer(work.special_commercial_offer)) &&
      (work.special_commercial_contracts === undefined || (Array.isArray(work.special_commercial_contracts) && work.special_commercial_contracts.every(isV4SpecialCommercialContract)))) &&
    value.archive.works.every((work) => record(work)
      && (work.meme_hit === undefined || typeof work.meme_hit === 'boolean')
      && (work.meme_multiplier === undefined || work.meme_multiplier === 1 || work.meme_multiplier === 5)
      && (work.special_commercial === undefined || (Array.isArray(work.special_commercial) && work.special_commercial.every(isV4SpecialCommercialResult)))) &&
    value.finance.entries.every((entry) => record(entry) && typeof entry.id === 'string' && typeof entry.amount === 'number')
}

const isV4WeekStaffReport = (value: unknown): value is V4WeekReport['staff'][number] => exactFields(value,
  ['staff_id', 'produced', 'fatigue', 'morale'], ['overtime', 'growth'])
  && typeof value.staff_id === 'string' && value.staff_id.length > 0
  && integer(value.produced, 0) && integer(value.fatigue, 0, 100) && integer(value.morale, 0, 100)
  && (value.overtime === undefined || typeof value.overtime === 'boolean')
  && (value.growth === undefined || isV4WeekGrowth(value.growth))

export function isV4WeekResponse(value: unknown): value is V4WeekResponse {
  if (!record(value) || !isV4State(value.state) || !record(value.report) || typeof value.report.week !== 'number' ||
    !record(value.report.funds) || typeof value.report.funds.delta !== 'number' || typeof value.report.funds.balance !== 'number' ||
    !Array.isArray(value.report.works) || !value.report.works.every(isV4WeekWorkReport) ||
    !Array.isArray(value.report.staff) || !value.report.staff.every(isV4WeekStaffReport) ||
    !Array.isArray(value.report.settlements) ||
    (value.report.project_triggers !== undefined && (!Array.isArray(value.report.project_triggers) || !value.report.project_triggers.every(isV4ProjectTrigger))) ||
    !record(value.report.events)) return false
  const costs = value.report.funds.costs
  return costs === undefined || (record(costs) && ['salary', 'operations', 'production', 'temporary'].every((key) => typeof costs[key] === 'number')
    && (costs.overtime === undefined || typeof costs.overtime === 'number'))
}
