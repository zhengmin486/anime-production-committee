import {
  V4_DIMENSIONS,
  V4_PARTNERSHIP_CHANNELS,
  V4_RECRUIT_PROFESSIONS,
  V4_WINDOWS,
  companyResultMatchesState,
  V4_WORK_SOURCES,
  isV4Archive,
  type V4Archive,
  type V4CompanyEndReason,
  type V4CooperationMode,
  type V4Dimension,
  type V4PartnershipChannel,
  type V4Scale,
  type V4Window,
  type V4WorkSource,
} from './gameV4'

export const V4_ABILITIES = ['planning', 'direction', 'drawing', 'animation', 'management', 'postproduction'] as const
export const V4_STAGES = ['content_design', 'storyboard_key_animation', 'animation', 'art_visual', 'photography_editing', 'sound_delivery'] as const
export const V4_FACILITY_EXPANSION_MAX_LEVEL = 6
export const V4_FACILITY_EXPANSION_CAPACITIES = [4, 8, 12, 16, 20, 24, 30] as const
export const V4_FACILITY_EXPANSION_MAINTENANCE = [200000, 350000, 550000, 850000, 1250000, 1750000, 2450000] as const
export const V4_FACILITY_EXPANSION_UPGRADE_COSTS = [0, 24000000, 48000000, 85000000, 135000000, 210000000, 0] as const

export type V4Ability = typeof V4_ABILITIES[number]
export type V4Stage = typeof V4_STAGES[number]
export type V4AbilityScores = Record<V4Ability, number>
export type V4AbilityFlags = Record<V4Ability, boolean>
export type V4QualityDimensions = Record<V4Dimension, number>

export interface V4JsonObject {
  [key: string]: unknown
}

export type V4SpecialCommercialType = 'brand' | 'event' | 'screening' | 'game' | 'pachinko'
export type V4SpecialCommercialWindow = `special_${V4SpecialCommercialType}`
export type V4CommercialWindow = V4Window | V4SpecialCommercialWindow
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

export interface V4ReputationLog {
  week: number
  reason: string
  delta: number
  after: number
}

export interface V4Company {
  id: string
  name: string
  founded_week: number
  week: number
  status: 'running' | 'closing' | 'ended'
  end_reason: V4CompanyEndReason | null
  reputation: number
  reputation_log: V4ReputationLog[]
  facility_expansion_level?: number
}

export const facilityExpansionLevel = (company: Pick<V4Company, 'facility_expansion_level'>) =>
  company.facility_expansion_level ?? 0

export interface V4Participation {
  work_id: string
  item_id: string
  week: number
}

export interface V4TemporaryContract {
  work_id: string
  start_week: number
  end_week: number
}

export interface V4Staff {
  id: string
  name: string
  role: string
  employment: 'core' | 'temporary'
  abilities: V4AbilityScores
  experience: V4AbilityScores
  potential: V4AbilityScores
  revealed_potential: V4AbilityFlags
  talent_type: string
  weekly_salary: number
  signing_fee: number
  fatigue: number
  morale: number
  departure_warning: boolean
  assignment_work_id: string | null
  last_participation: V4Participation | null
  temporary_contract: V4TemporaryContract | null
}

export interface V4StaffGrowth {
  experience_gain: Partial<Record<V4Ability, number>>
  ability_gain: Partial<Record<V4Ability, number>>
  potential_revealed: V4Ability[]
}

export interface V4StaffWeekReport {
  staff_id: string
  produced: number
  fatigue: number
  morale: number
  overtime: boolean
  growth: V4StaffGrowth
}

export interface V4WeekAssignment {
  staff_id: string
  item_id: string
  planned_points: number
  allocated_points: number
  applied_points: number
  workload_permille: number
}

export interface V4WeekQuality {
  dims: V4QualityDimensions
  mean: number
}

export interface V4WeekWorkReport {
  work_id: string
  total_points: number
  quality: V4WeekQuality
  items: { item_id: string; points: number; quality_gain: number }[]
  assignments?: V4WeekAssignment[]
}

export type V4ProjectTrigger =
  | { kind: 'staff_proposal'; work_id: string; episode_id: string; staff_id: string; proposal_id: string }
  | { kind: 'committee_appeal'; work_id: string; event_id: string; partner_id: string; channel: string; checkpoint: number }
  | { kind: 'special_commercial'; work_id: string; offer: V4SpecialCommercialOffer }

export interface V4WeekReport {
  week: number
  staff: V4StaffWeekReport[]
  works?: V4WeekWorkReport[]
  project_triggers?: V4ProjectTrigger[]
  [key: string]: unknown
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
  outsourceable?: boolean
  quality_weight_permille?: number
  core_aesthetic?: boolean
  in_house_points?: number
  in_house_ability_centi_sum?: number
  external_points?: number
  external_quality_milli_sum?: number
  external_min_quality?: number
  quality: V4QualityDimensions
  contributors: string[]
}

export type V4PersistedWorkItem = V4WorkItem & Required<Pick<V4WorkItem,
  'outsourceable' | 'quality_weight_permille' | 'core_aesthetic' | 'in_house_points' | 'in_house_ability_centi_sum'
  | 'external_points' | 'external_quality_milli_sum' | 'external_min_quality'>>

export interface V4EpisodeStage {
  key: V4Stage
  items: V4WorkItem[]
}

export interface V4Episode {
  id: string
  index: number
  stages: V4EpisodeStage[]
}

export interface V4CommonProduction {
  id: string
  items: V4WorkItem[]
}

export interface V4WorkPlan {
  intensity: string
  focus: string
  outsourcing: string
  overtime: boolean
  target: { kind: string; id: string } | null
}

export interface V4Offer {
  id: string
  name: string
  source: V4WorkSource
  genre: string
  scale: V4Scale
  contract_budget: number
  duration_weeks: number
  target_quality: number
  audience_base: number
  commercial_potential: number
  channel_potentials: Partial<Record<V4Window, number>>
  channels_baseline: V4Window[]
  allowed_modes: V4CooperationMode[]
  committee_candidates: string[]
  min_reputation: number
  required_works: string[]
  blueprint_id: string
  episode_count: number
  workload_scale_permille: number
  origin: string
  style: string
  offer_source_type: string
  staff_id?: string
  staff_name?: string
  staff_role?: string
  source_work_id?: string
  milestone_episode_id?: string
  ip_id?: string | null
  deposit_basis: number
  deposit_rate_permille?: number
  deposit_amount?: number
  expires_week: number
  locked_until: number | null
  lock_used: boolean
  deposit_paid: number
  development_fee?: number
  fixed_prelaunch_cost?: number
  channel_overhead_bps?: Partial<Record<V4Window, number>>
  rules_status?: 'placeholder'
  [key: string]: unknown
}

export interface V4ContributorSnapshot {
  id: string
  name: string
  role: string
  employment?: 'core' | 'temporary'
  abilities?: V4AbilityScores
  is_supervisor?: boolean
}

export interface V4Project {
  id: string
  offer: V4Offer
  mode: V4CooperationMode
  investment: V4JsonObject
  channels: V4PartnershipChannel[]
  opened_week: number
  deadline_week: number
  extension: V4JsonObject
  status: string
  supervisor_staff_id: string | null
  contributor_snapshots: V4ContributorSnapshot[]
  ip_id: string | null
  committee_id: string | null
  tv_service: V4JsonObject | null
  common: V4CommonProduction
  episodes: V4Episode[]
  plan: V4WorkPlan
  staff_proposal_checkpoint_mask?: number
  committee_appeal_checkpoint_mask?: number
  committee_appeal_count?: number
  special_commercial_checkpoint_mask?: number
  special_commercial_type_mask?: number
  special_commercial_offer?: V4SpecialCommercialOffer
  special_commercial_contracts?: V4SpecialCommercialContract[]
  delivery: V4JsonObject | null
}

export interface V4CommitteeMember {
  partner_id: string
  channel: V4PartnershipChannel
  share_bps?: number
}

export interface V4Committee {
  id: string
  work_id: string
  members: V4CommitteeMember[]
  formed_week: number
  status: 'active' | 'closed'
  closed_week: number | null
}

export interface V4PoolCandidate {
  staff: V4Staff
  expires_week: number | null
  origin: string
}

export interface V4Recruitment {
  pool: V4PoolCandidate[]
  free_pool?: V4PoolCandidate[]
  pity: { since_sr: number; since_ssr: number }
  last_scout_week: number | null
}

export type V4PersistedRecruitment = V4Recruitment & { free_pool: V4PoolCandidate[] }

export interface V4LedgerEntry {
  id: string
  week: number
  work_id: string | null
  category: string
  amount: number
  counterparty: string | null
  memo: string
}

export interface V4Solvency {
  state: string
  since_week: number | null
  deadline_week: number | null
  gap: number
}

export interface V4Finance {
  opening_funds: number
  balance: number
  entries: V4LedgerEntry[]
  loans: V4JsonObject[]
  solvency: V4Solvency
}

export interface V4EventEffect {
  scope: string
  target: string
  stage: string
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
  effects: V4EventEffect[]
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
  timeout_option_id?: string
  escalated?: boolean
  escalation?: V4EventEscalation | null
}

export interface V4WorkEventState {
  cooldowns: Record<string, number>
  major_seen: string[]
}

export interface V4EventState {
  pending: V4PendingEvent[]
  last_event_week: number | null
  per_work: Record<string, V4WorkEventState>
}

export interface V4MarketHeat {
  level: 'boom' | 'high' | 'mid' | 'low'
  changed_week: number
}

export interface V4Market {
  heat: Record<string, V4MarketHeat>
  slots: V4Offer[]
  custom_offer: V4Offer | null
  proposal: V4Offer | null
  refresh_week: number | null
  last_competition_round: number
  competitors: V4JsonObject[]
}

export interface V4GameState {
  version: 4
  seed: number
  company: V4Company
  staff: V4Staff[]
  recruitment: V4Recruitment
  temporary_candidates: V4PoolCandidate[]
  works: V4Project[]
  suppliers: V4JsonObject[]
  contracts: V4JsonObject[]
  partners: V4JsonObject[]
  committees: V4Committee[]
  market: V4Market
  events: V4EventState
  finance: V4Finance
  archive: V4Archive
}

export interface V4CommandError {
  code: string
  message: string
}

export interface V4CommandResponse {
  state: V4GameState
  [key: string]: unknown
}

export interface V4CommandErrorResponse {
  error: V4CommandError
}

export type V4CommandResult = V4CommandResponse | V4CommandErrorResponse

const maxInteger = Number.MAX_SAFE_INTEGER
const maxCoreInteger = 2_147_483_647
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const integer = (value: unknown, min = 0, max = maxInteger): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
const signed = (value: unknown): value is number => integer(value, -maxInteger)
const nullableInteger = (value: unknown, min = 0, max = maxInteger): value is number | null => value === null || integer(value, min, max)
const nullableText = (value: unknown): value is string | null => value === null || isText(value)
const choice = <T extends string>(value: unknown, values: readonly T[]): value is T => typeof value === 'string' && values.includes(value as T)
const exactFields = (value: unknown, fields: readonly string[]): value is Record<string, unknown> => isRecord(value)
  && Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field))
const exactFieldsWithOptional = (value: unknown, required: readonly string[], optional: readonly string[]): value is Record<string, unknown> => {
  if (!isRecord(value) || !required.every((field) => Object.hasOwn(value, field))) return false
  const allowed = new Set([...required, ...optional])
  return Object.keys(value).every((field) => allowed.has(field))
}
const arrayOf = <T>(value: unknown, guard: (item: unknown) => item is T): value is T[] => Array.isArray(value) && value.every(guard)
const unique = <T>(values: readonly T[]): boolean => new Set(values).size === values.length
const isObjectArray = (value: unknown): value is V4JsonObject[] => Array.isArray(value) && value.every(isRecord)
const scores = (value: unknown): value is V4AbilityScores => exactFields(value, V4_ABILITIES)
  && V4_ABILITIES.every((ability) => integer(value[ability]))
const experienceScores = (value: unknown): value is V4AbilityScores => exactFields(value, V4_ABILITIES)
  && V4_ABILITIES.every((ability) => integer(value[ability], 0, maxCoreInteger))
const flags = (value: unknown): value is V4AbilityFlags => exactFields(value, V4_ABILITIES)
  && V4_ABILITIES.every((ability) => typeof value[ability] === 'boolean')
const dimensions = (value: unknown): value is V4QualityDimensions => exactFields(value, V4_DIMENSIONS)
  && V4_DIMENSIONS.every((dimension) => integer(value[dimension], 0, 105))
const nullableObject = (value: unknown): value is V4JsonObject | null => value === null || isRecord(value)
const windows = (value: unknown): value is V4Window[] => arrayOf(value, (item) => choice(item, V4_WINDOWS))
const optionalRulesStatus = (value: Record<string, unknown>): boolean => !Object.hasOwn(value, 'rules_status') || value.rules_status === 'placeholder'
const validCommercialInputs = (value: Record<string, unknown>): boolean => {
  const hasFixed = Object.hasOwn(value, 'fixed_prelaunch_cost')
  const hasOverhead = Object.hasOwn(value, 'channel_overhead_bps')
  if (hasFixed !== hasOverhead) return false
  if (!hasFixed) return true
  const overhead = value.channel_overhead_bps
  return integer(value.fixed_prelaunch_cost, 0) && isRecord(overhead)
    && Object.keys(overhead).length === V4_WINDOWS.length
    && V4_WINDOWS.every((window) => integer(overhead[window], 0, 10000))
    && overhead.tv === 0 && overhead.bd_dvd === 0
}

export const isV4Offer = (value: unknown): value is V4Offer => {
  if (!isRecord(value)) return false
  if (!isText(value.id) || !isText(value.name)
    || !choice(value.source, V4_WORK_SOURCES) || !isText(value.genre) || !choice(value.scale, ['ova', 'short', 'tv', 'movie'])
    || !integer(value.contract_budget) || !integer(value.duration_weeks) || !integer(value.target_quality, 0, 100)
    || !integer(value.audience_base) || !integer(value.commercial_potential, 0, 1000)
    || !isRecord(value.channel_potentials) || !Object.entries(value.channel_potentials).every(([window, potential]) => choice(window, V4_WINDOWS) && integer(potential))
    || !windows(value.channels_baseline) || !arrayOf(value.allowed_modes, (mode) => choice(mode, ['contract', 'committee']))
    || !arrayOf(value.committee_candidates, isText) || Object.hasOwn(value, 'previous_work_id')
    || !integer(value.min_reputation) || !arrayOf(value.required_works, isText)
    || !isText(value.blueprint_id) || !integer(value.episode_count, 1)
    || !integer(value.workload_scale_permille) || !isText(value.origin) || !isText(value.style)
    || !isText(value.offer_source_type) || !integer(value.deposit_basis) || !integer(value.expires_week)
    || (Object.hasOwn(value, 'ip_id') && !nullableText(value.ip_id))
    || !nullableInteger(value.locked_until) || typeof value.lock_used !== 'boolean' || !integer(value.deposit_paid)
    || (Object.hasOwn(value, 'development_fee') && !integer(value.development_fee)) || !validCommercialInputs(value)
    || !optionalRulesStatus(value)) return false
  return true
}

const isV4ReputationLog = (value: unknown): value is V4ReputationLog => exactFields(value, ['week', 'reason', 'delta', 'after'])
  && integer(value.week, 0, 520) && isText(value.reason) && signed(value.delta) && integer(value.after)

export const isV4Company = (value: unknown): value is V4Company => {
  if (!exactFieldsWithOptional(value,
    ['id', 'name', 'founded_week', 'week', 'status', 'end_reason', 'reputation', 'reputation_log'],
    ['facility_expansion_level'])) return false
  if (!isText(value.id) || !isText(value.name)
    || !integer(value.founded_week, 0, 520) || !integer(value.week, 0, 520)) return false
  const foundedWeek = value.founded_week
  const week = value.week
  const reputation = value.reputation
  const reputationLog = value.reputation_log
  if (foundedWeek > week || !choice(value.status, ['running', 'closing', 'ended'])
    || (value.status === 'running' && week >= 520)
    || !(value.end_reason === null || choice(value.end_reason, ['voluntary', 'time_limit', 'bankrupt']))
    || (value.status === 'running' ? value.end_reason !== null : value.end_reason === null)
    || (value.end_reason === 'time_limit' && week !== 520) || !integer(reputation)
    || !arrayOf(reputationLog, isV4ReputationLog)) return false
  return reputationLog.every((entry) => entry.week <= week)
    && (reputationLog.length === 0 || reputationLog.at(-1)?.after === reputation)
    && (!Object.hasOwn(value, 'facility_expansion_level') || integer(value.facility_expansion_level, 0, V4_FACILITY_EXPANSION_MAX_LEVEL))
}

const isV4Participation = (value: unknown): value is V4Participation => exactFields(value, ['work_id', 'item_id', 'week'])
  && isText(value.work_id) && isText(value.item_id) && integer(value.week)

const isV4TemporaryContract = (value: unknown): value is V4TemporaryContract => exactFields(value, ['work_id', 'start_week', 'end_week'])
  && isText(value.work_id) && integer(value.start_week, 0, 520) && integer(value.end_week, 1)

export const isV4Staff = (value: unknown): value is V4Staff => {
  if (!exactFields(value,
    ['id', 'name', 'role', 'employment', 'abilities', 'experience', 'potential', 'revealed_potential', 'talent_type',
      'weekly_salary', 'signing_fee', 'fatigue', 'morale', 'departure_warning', 'assignment_work_id', 'last_participation', 'temporary_contract'])
    || !isText(value.id) || !isText(value.name) || !isText(value.role) || !choice(value.employment, ['core', 'temporary'])
    || !scores(value.abilities) || !experienceScores(value.experience) || !scores(value.potential) || !flags(value.revealed_potential)
    || !isText(value.talent_type) || !integer(value.weekly_salary, 1) || !integer(value.signing_fee)
    || !integer(value.fatigue, 0, 100) || !integer(value.morale, 0, 100) || typeof value.departure_warning !== 'boolean'
    || !nullableText(value.assignment_work_id) || (value.last_participation !== null && !isV4Participation(value.last_participation))
    || (value.temporary_contract !== null && !isV4TemporaryContract(value.temporary_contract))) return false
  const staff = value as unknown as V4Staff
  return V4_ABILITIES.every((ability) => staff.abilities[ability] <= 100
    && staff.potential[ability] <= 100 && staff.potential[ability] >= staff.abilities[ability])
}

const growthGains = (value: unknown): value is Partial<Record<V4Ability, number>> => isRecord(value)
  && Object.entries(value).every(([ability, gain]) => choice(ability, V4_ABILITIES) && integer(gain, 1))

const isV4StaffGrowth = (value: unknown): value is V4StaffGrowth => exactFields(value, ['experience_gain', 'ability_gain', 'potential_revealed'])
  && growthGains(value.experience_gain) && growthGains(value.ability_gain)
  && arrayOf(value.potential_revealed, (ability) => choice(ability, V4_ABILITIES))
  && new Set(value.potential_revealed).size === value.potential_revealed.length

const isV4StaffWeekReport = (value: unknown): value is V4StaffWeekReport => exactFields(value, ['staff_id', 'produced', 'fatigue', 'morale', 'overtime', 'growth'])
  && isText(value.staff_id) && integer(value.produced) && integer(value.fatigue, 0, 100)
  && integer(value.morale, 0, 100) && typeof value.overtime === 'boolean' && isV4StaffGrowth(value.growth)

const isV4WeekAssignment = (value: unknown): value is V4WeekAssignment => exactFields(value,
  ['staff_id', 'item_id', 'planned_points', 'allocated_points', 'applied_points', 'workload_permille'])
  && isText(value.staff_id) && isText(value.item_id) && integer(value.planned_points, 0)
  && integer(value.allocated_points, 0) && integer(value.applied_points, 0) && integer(value.workload_permille, 900, 1100)

const isV4WeekQuality = (value: unknown): value is V4WeekQuality => exactFields(value, ['dims', 'mean'])
  && integer(value.mean, 0, 105) && dimensions(value.dims)

const isV4WeekWorkReport = (value: unknown): value is V4WeekWorkReport => exactFieldsWithOptional(value,
  ['work_id', 'total_points', 'quality', 'items'], ['assignments'])
  && isText(value.work_id) && integer(value.total_points, 0) && isV4WeekQuality(value.quality)
  && Array.isArray(value.items) && value.items.every((item) => exactFields(item, ['item_id', 'points', 'quality_gain'])
    && isText(item.item_id) && integer(item.points, 0) && signed(item.quality_gain))
  && (value.assignments === undefined || arrayOf(value.assignments, isV4WeekAssignment))

const isV4ProjectTrigger = (value: unknown): value is V4ProjectTrigger => {
  if (!isRecord(value) || !isText(value.kind) || !isText(value.work_id)) return false
  if (value.kind === 'staff_proposal') return exactFields(value, ['kind', 'work_id', 'episode_id', 'staff_id', 'proposal_id'])
    && isText(value.episode_id) && isText(value.staff_id) && isText(value.proposal_id)
  if (value.kind === 'committee_appeal') return exactFields(value, ['kind', 'work_id', 'event_id', 'partner_id', 'channel', 'checkpoint'])
    && isText(value.event_id) && isText(value.partner_id) && isText(value.channel) && integer(value.checkpoint, 0, 1)
  return value.kind === 'special_commercial' && exactFields(value, ['kind', 'work_id', 'offer'])
    && isV4SpecialCommercialOffer(value.offer)
}

export const isV4WeekReport = (value: unknown): value is V4WeekReport => isRecord(value)
  && integer(value.week, 0, 520) && arrayOf(value.staff, isV4StaffWeekReport)
  && (value.works === undefined || arrayOf(value.works, isV4WeekWorkReport))
  && (value.project_triggers === undefined || arrayOf(value.project_triggers, isV4ProjectTrigger))

const isV4WorkItem = (value: unknown): value is V4PersistedWorkItem => exactFields(value,
  ['id', 'key', 'ability', 'work_total', 'work_done', 'deliver_at', 'deps', 'is_gate', 'outsourceable',
    'quality_weight_permille', 'core_aesthetic', 'in_house_points', 'in_house_ability_centi_sum', 'external_points',
    'external_quality_milli_sum', 'external_min_quality', 'quality', 'contributors'])
  && isText(value.id) && isText(value.key) && choice(value.ability, V4_ABILITIES)
  && integer(value.work_total, 1) && integer(value.work_done, 0, value.work_total as number) && integer(value.deliver_at, 1, 1000)
  && arrayOf(value.deps, isText) && typeof value.is_gate === 'boolean' && typeof value.outsourceable === 'boolean'
  && integer(value.quality_weight_permille, 0, 1000) && typeof value.core_aesthetic === 'boolean'
  && integer(value.in_house_points) && integer(value.in_house_ability_centi_sum) && integer(value.external_points)
  && integer(value.external_quality_milli_sum) && integer(value.external_min_quality, 0, 100)
  && ((value.external_points as number) === 0 || (value.external_min_quality as number) > 0)
  && dimensions(value.quality) && arrayOf(value.contributors, isText)

const isV4EpisodeStage = (value: unknown): value is V4EpisodeStage => exactFields(value, ['key', 'items'])
  && choice(value.key, V4_STAGES) && arrayOf(value.items, isV4WorkItem)

const isV4Episode = (value: unknown): value is V4Episode => exactFields(value, ['id', 'index', 'stages'])
  && isText(value.id) && integer(value.index) && arrayOf(value.stages, isV4EpisodeStage)

const isV4WorkPlan = (value: unknown): value is V4WorkPlan => {
  if (!exactFields(value, ['intensity', 'focus', 'outsourcing', 'overtime', 'target'])) return false
  if (!isText(value.intensity) || !isText(value.focus) || !isText(value.outsourcing) || typeof value.overtime !== 'boolean') return false
  return value.target === null || (exactFields(value.target, ['kind', 'id']) && isText(value.target.kind) && isText(value.target.id))
}

const isV4SpecialCommercialOffer = (value: unknown): value is V4SpecialCommercialOffer => exactFields(value,
  ['id', 'type', 'name', 'quality_threshold', 'tier', 'heat_tier', 'chance_permille', 'upfront_cost', 'revenue',
    'revenue_min', 'revenue_max', 'work_points', 'work_weeks', 'grace_weeks', 'heat_bonus_permille', 'checkpoint',
    'offered_week', 'expires_week'])
  && isText(value.id) && choice(value.type, ['brand', 'event', 'screening', 'game', 'pachinko']) && isText(value.name)
  && integer(value.quality_threshold, 0, 100) && integer(value.tier, 1, 4) && integer(value.heat_tier, 0, 3)
  && integer(value.chance_permille, 1, 1000) && integer(value.upfront_cost) && integer(value.revenue)
  && integer(value.revenue_min, 1) && integer(value.revenue_max, value.revenue_min as number)
  && integer(value.revenue, value.revenue_min as number, value.revenue_max as number)
  && integer(value.work_points, 1) && integer(value.work_weeks, 1) && integer(value.grace_weeks)
  && integer(value.heat_bonus_permille) && integer(value.checkpoint, 0, 3)
  && integer(value.offered_week) && integer(value.expires_week)

const isV4SpecialCommercialContract = (value: unknown): value is V4SpecialCommercialContract => exactFields(value,
  ['offer', 'accepted_week', 'item_id', 'prepay_paid', 'status'])
  && isV4SpecialCommercialOffer(value.offer) && integer(value.accepted_week) && isText(value.item_id)
  && integer(value.prepay_paid) && value.prepay_paid === value.offer.upfront_cost && value.status === 'active'

const isV4ContributorSnapshot = (value: unknown): value is V4ContributorSnapshot => {
  if (!exactFieldsWithOptional(value, ['id', 'name', 'role'], ['employment', 'abilities', 'is_supervisor'])
    || !isText(value.id) || !isText(value.name) || !isText(value.role)) return false
  if (Object.keys(value).length === 3) return true
  return exactFields(value, ['id', 'name', 'role', 'employment', 'abilities', 'is_supervisor'])
    && choice(value.employment, ['core', 'temporary']) && scores(value.abilities)
    && V4_ABILITIES.every((ability) => (value.abilities as V4AbilityScores)[ability] <= 100)
    && typeof value.is_supervisor === 'boolean'
}

export const isV4Project = (value: unknown): value is V4Project => {
  if (!exactFieldsWithOptional(value,
    ['id', 'offer', 'mode', 'investment', 'channels', 'opened_week', 'deadline_week', 'extension',
      'status', 'supervisor_staff_id', 'contributor_snapshots', 'ip_id', 'committee_id', 'tv_service', 'common', 'episodes', 'plan', 'delivery'],
    ['staff_proposal_checkpoint_mask', 'committee_appeal_checkpoint_mask', 'committee_appeal_count',
      'special_commercial_checkpoint_mask', 'special_commercial_type_mask', 'special_commercial_offer', 'special_commercial_contracts'])) return false
  return isText(value.id) && isV4Offer(value.offer) && choice(value.mode, ['contract', 'committee'])
    && isRecord(value.investment) && arrayOf(value.channels, (channel) => choice(channel, V4_PARTNERSHIP_CHANNELS))
    && integer(value.opened_week) && integer(value.deadline_week)
    && isRecord(value.extension) && isText(value.status) && nullableText(value.supervisor_staff_id)
    && arrayOf(value.contributor_snapshots, isV4ContributorSnapshot)
    && nullableText(value.ip_id) && nullableText(value.committee_id) && nullableObject(value.tv_service)
    && exactFields(value.common, ['id', 'items']) && isText(value.common.id) && arrayOf(value.common.items, isV4WorkItem)
    && arrayOf(value.episodes, isV4Episode) && isV4WorkPlan(value.plan) && nullableObject(value.delivery)
    && (value.staff_proposal_checkpoint_mask === undefined || integer(value.staff_proposal_checkpoint_mask, 0, 0xffffffff))
    && (value.committee_appeal_checkpoint_mask === undefined || integer(value.committee_appeal_checkpoint_mask, 0, 3))
    && (value.committee_appeal_count === undefined || integer(value.committee_appeal_count, 0, 2))
    && (value.special_commercial_checkpoint_mask === undefined || integer(value.special_commercial_checkpoint_mask, 0, 15))
    && (value.special_commercial_type_mask === undefined || integer(value.special_commercial_type_mask, 0, 31))
    && (value.special_commercial_offer === undefined || isV4SpecialCommercialOffer(value.special_commercial_offer))
    && (value.special_commercial_contracts === undefined
      || (arrayOf(value.special_commercial_contracts, isV4SpecialCommercialContract)
        && value.special_commercial_contracts.length <= 5
        && unique(value.special_commercial_contracts.map((contract) => contract.offer.type))))
}

const isV4PoolCandidate = (value: unknown): value is V4PoolCandidate => exactFields(value, ['staff', 'expires_week', 'origin'])
  && isV4Staff(value.staff) && choice(value.staff.role, V4_RECRUIT_PROFESSIONS)
  && nullableInteger(value.expires_week) && choice(value.origin, ['regular', 'scout', 'temporary'])

const isV4CorePoolCandidate = (value: unknown): value is V4PoolCandidate => isV4PoolCandidate(value)
  && choice(value.origin, ['regular', 'scout']) && value.staff.employment === 'core'
  && value.staff.assignment_work_id === null && value.staff.temporary_contract === null

const isV4TemporaryPoolCandidate = (value: unknown): value is V4PoolCandidate => isV4PoolCandidate(value)
  && value.origin === 'temporary' && value.staff.employment === 'temporary' && value.expires_week === null
  && value.staff.assignment_work_id === null && value.staff.temporary_contract === null

const isV4Recruitment = (value: unknown): value is V4PersistedRecruitment => {
  if (!exactFields(value, ['pool', 'free_pool', 'pity', 'last_scout_week'])
    || !arrayOf(value.pool, isV4CorePoolCandidate) || !arrayOf(value.free_pool, isV4CorePoolCandidate)
    || !exactFields(value.pity, ['since_sr', 'since_ssr'])
    || !integer(value.pity.since_sr) || !integer(value.pity.since_ssr) || !nullableInteger(value.last_scout_week)) return false
  if (!value.pool.every((candidate) => (candidate.origin !== 'regular' || candidate.expires_week === null)
    && (candidate.origin !== 'scout' || candidate.expires_week !== null))) return false
  return value.free_pool.length <= 24 && value.free_pool.every((candidate) => candidate.origin === 'regular'
    && candidate.expires_week !== null)
}

const isV4LedgerEntry = (value: unknown): value is V4LedgerEntry => exactFields(value,
  ['id', 'week', 'work_id', 'category', 'amount', 'counterparty', 'memo'])
  && isText(value.id) && integer(value.week) && nullableText(value.work_id) && isText(value.category)
  && signed(value.amount) && nullableText(value.counterparty) && typeof value.memo === 'string'

const isV4Solvency = (value: unknown): value is V4Solvency => exactFields(value, ['state', 'since_week', 'deadline_week', 'gap'])
  && isText(value.state) && nullableInteger(value.since_week) && nullableInteger(value.deadline_week) && signed(value.gap)

const isV4Finance = (value: unknown): value is V4Finance => exactFields(value, ['opening_funds', 'balance', 'entries', 'loans', 'solvency'])
  && integer(value.opening_funds) && signed(value.balance) && arrayOf(value.entries, isV4LedgerEntry)
  && isObjectArray(value.loans) && isV4Solvency(value.solvency)

const isV4EventEffect = (value: unknown): value is V4EventEffect => exactFields(value, ['scope', 'target', 'stage', 'value'])
  && isText(value.scope) && isText(value.target) && typeof value.stage === 'string' && signed(value.value)

const isV4VendorRequest = (value: unknown): value is V4VendorRequest => exactFields(value, ['item_id', 'supplier_id', 'work_total'])
  && isText(value.item_id) && isText(value.supplier_id) && integer(value.work_total, 1)

const isV4EventOption = (value: unknown): value is V4EventOption => exactFieldsWithOptional(value,
  ['id', 'label', 'kind', 'risk_hint', 'cost', 'effects'], ['vendor_request'])
  && isText(value.id) && isText(value.label) && isText(value.kind) && typeof value.risk_hint === 'string'
  && signed(value.cost) && arrayOf(value.effects, isV4EventEffect)
  && (value.vendor_request === undefined || value.vendor_request === null || isV4VendorRequest(value.vendor_request))

const isV4EventEscalation = (value: unknown): value is V4EventEscalation => exactFields(value,
  ['description', 'expires_weeks', 'triggered_week', 'options', 'timeout_option_id'])
  && isText(value.description) && integer(value.expires_weeks) && value.expires_weeks === 2 && integer(value.triggered_week)
  && arrayOf(value.options, isV4EventOption) && value.options.length > 0 && typeof value.timeout_option_id === 'string'
  && value.options.some((option) => option.kind === 'abandon')
  && value.options.some((option) => option.id === value.timeout_option_id && (option.kind === 'abandon' || option.kind === 'decline'))

const isV4PendingEvent = (value: unknown): value is V4PendingEvent => {
  if (!exactFieldsWithOptional(value,
    ['event_id', 'name', 'work_id', 'triggered_week', 'expires_week', 'cooldown_weeks', 'once_per_project', 'viewed', 'options'],
    ['timeout_option_id', 'escalated', 'escalation'])) return false
  if (!isText(value.event_id) || !isText(value.name) || !isText(value.work_id) || !integer(value.triggered_week)
    || !nullableInteger(value.expires_week) || !integer(value.cooldown_weeks) || typeof value.once_per_project !== 'boolean'
    || typeof value.viewed !== 'boolean' || !arrayOf(value.options, isV4EventOption) || value.options.length === 0) return false
  if (Object.hasOwn(value, 'timeout_option_id') && typeof value.timeout_option_id !== 'string') return false
  if (Object.hasOwn(value, 'escalated') && typeof value.escalated !== 'boolean') return false
  if (value.escalation !== undefined && value.escalation !== null && !isV4EventEscalation(value.escalation)) return false
  if (value.escalated === true && (value.escalation === undefined || value.escalation === null)) return false
  return value.expires_week === null || value.options.some((option) => option.kind === 'abandon')
}

const isV4WorkEventState = (value: unknown): value is V4WorkEventState => exactFields(value, ['cooldowns', 'major_seen'])
  && isRecord(value.cooldowns) && Object.values(value.cooldowns).every((entry) => integer(entry)) && arrayOf(value.major_seen, isText)

const isV4EventState = (value: unknown): value is V4EventState => exactFields(value, ['pending', 'last_event_week', 'per_work'])
  && arrayOf(value.pending, isV4PendingEvent) && nullableInteger(value.last_event_week) && isRecord(value.per_work)
  && Object.values(value.per_work).every(isV4WorkEventState)

export const isV4Market = (value: unknown): value is V4Market => exactFields(value,
  ['heat', 'slots', 'custom_offer', 'proposal', 'refresh_week', 'last_competition_round', 'competitors'])
  && isRecord(value.heat) && Object.values(value.heat).every((entry) => exactFields(entry, ['level', 'changed_week'])
    && choice(entry.level, ['boom', 'high', 'mid', 'low']) && integer(entry.changed_week, 0, 520))
  && arrayOf(value.slots, isV4Offer) && (value.custom_offer === null || isV4Offer(value.custom_offer))
  && (value.proposal === null || isV4Offer(value.proposal))
  && nullableInteger(value.refresh_week) && integer(value.last_competition_round) && isObjectArray(value.competitors)

export const isV4Committee = (value: unknown): value is V4Committee => exactFields(value,
  ['id', 'work_id', 'members', 'formed_week', 'status', 'closed_week'])
  && isText(value.id) && isText(value.work_id) && integer(value.formed_week)
  && choice(value.status, ['active', 'closed'])
  && (value.status === 'active' ? value.closed_week === null : integer(value.closed_week, value.formed_week))
  && Array.isArray(value.members) && value.members.every((member) => exactFieldsWithOptional(member,
    ['partner_id', 'channel'], ['share_bps']) && isText(member.partner_id)
    && choice(member.channel, V4_PARTNERSHIP_CHANNELS)
    && (!Object.hasOwn(member, 'share_bps') || integer(member.share_bps, 0, 10000)))

export const isV4GameState = (value: unknown): value is V4GameState => {
  if (!exactFields(value,
    ['version', 'seed', 'company', 'staff', 'recruitment', 'temporary_candidates', 'works', 'suppliers', 'contracts', 'partners', 'committees', 'market', 'events', 'finance', 'archive'])
    || value.version !== 4 || !integer(value.seed, 0, 0xffffffff) || !isV4Company(value.company)
    || !arrayOf(value.staff, isV4Staff) || !isV4Recruitment(value.recruitment)
    || !arrayOf(value.temporary_candidates, isV4TemporaryPoolCandidate) || value.temporary_candidates.length > 1 || !arrayOf(value.works, isV4Project)
    || !isObjectArray(value.suppliers) || !isObjectArray(value.contracts) || !isObjectArray(value.partners) || !arrayOf(value.committees, isV4Committee)
    || !isV4Market(value.market) || !isV4EventState(value.events) || !isV4Finance(value.finance) || !isV4Archive(value.archive)
    || (value.archive.company_result !== null && value.company.status !== 'ended')) return false

  const state = value as unknown as V4GameState
  const ledgerTotal = state.finance.entries.reduce((sum, entry) => sum + BigInt(entry.amount), 0n)
  const expectedBalance = BigInt(state.finance.opening_funds) + ledgerTotal
  const maximum = BigInt(Number.MAX_SAFE_INTEGER)
  if (ledgerTotal < -maximum || ledgerTotal > maximum || expectedBalance < -maximum || expectedBalance > maximum
    || Number(expectedBalance) !== state.finance.balance) return false

  const worksById = new Map(state.works.map((work) => [work.id, work]))
  const staffIds = new Set<string>()
  for (const member of state.staff) {
    if (staffIds.has(member.id)) return false
    staffIds.add(member.id)
    if (member.assignment_work_id !== null) {
      const assigned = worksById.get(member.assignment_work_id)
      const closingHandoff = member.employment === 'temporary' && state.company.status === 'closing'
        && assigned?.status === 'delivering'
      if (assigned?.status !== 'producing' && !closingHandoff) return false
    }
    if (member.employment === 'core' && member.temporary_contract !== null) return false
    if (member.employment === 'temporary') {
      const contract = member.temporary_contract
      if (contract === null || contract.start_week > state.company.week || member.assignment_work_id !== contract.work_id) return false
      const owner = worksById.get(contract.work_id)
      const closingHandoff = state.company.status === 'closing' && owner?.status === 'delivering'
      if (!owner || (owner.status !== 'producing' && !closingHandoff) || contract.end_week !== owner.deadline_week) return false
    }
  }

  const workIds = new Set<string>()
  const validContributors = (item: V4WorkItem): boolean => {
    const contributors = new Set<string>()
    for (const id of item.contributors) {
      if (!id || contributors.has(id)) return false
      contributors.add(id)
    }
    return item.work_done > 0 || contributors.size === 0
  }
  for (const work of state.works) {
    if (workIds.has(work.id) || state.archive.works.some((record) => record.id === work.id)) return false
    workIds.add(work.id)
    if (work.supervisor_staff_id !== null && !staffIds.has(work.supervisor_staff_id)) return false
    if (!work.common.items.every(validContributors)
      || !work.episodes.every((episode) => episode.stages.every((stage) => stage.items.every(validContributors)))) return false
  }
  const knownWorkIds = new Set([...workIds, ...state.archive.works.map((record) => record.id)])

  const candidateIds = new Set<string>()
  const recruitment = state.recruitment as V4PersistedRecruitment
  if (recruitment.last_scout_week !== null && recruitment.last_scout_week > state.company.week) return false
  for (const candidate of [...recruitment.pool, ...recruitment.free_pool, ...state.temporary_candidates]) {
    if (candidateIds.has(candidate.staff.id) || staffIds.has(candidate.staff.id)
      || candidate.staff.assignment_work_id !== null || candidate.staff.temporary_contract !== null) return false
    candidateIds.add(candidate.staff.id)
  }

  const supplierIds = new Set<string>()
  for (const supplier of state.suppliers) {
    if (!isText(supplier.id) || supplierIds.has(supplier.id)) return false
    supplierIds.add(supplier.id)
  }
  const partnerById = new Map(state.partners.map((partner) => [partner.id as string, partner]))
  const recordsById = new Map(state.archive.works.map((record) => [record.id, record]))
  const committeeIds = new Set<string>()
  const committeeWorks = new Set<string>()
  for (const committee of state.committees) {
    if (!knownWorkIds.has(committee.work_id) || committeeIds.has(committee.id) || committeeWorks.has(committee.work_id)
      || committee.formed_week > state.company.week
      || (committee.closed_week !== null && committee.closed_week > state.company.week)) return false
    committeeIds.add(committee.id)
    committeeWorks.add(committee.work_id)
    const work = worksById.get(committee.work_id)
    const record = recordsById.get(committee.work_id)
    const m4Project = work !== undefined && Object.hasOwn(work.offer, 'fixed_prelaunch_cost')
      || record !== undefined && Object.hasOwn(record, 'fixed_prelaunch_cost')
    const companyPercent = work?.investment.percent ?? record?.investment_percent
    const shareShape = committee.members.map((member) => Object.hasOwn(member, 'share_bps'))
    if (shareShape.some(Boolean) && !shareShape.every(Boolean)) return false
    const hasShares = shareShape.length === 0 ? m4Project : shareShape[0] === true
    if (hasShares !== m4Project) return false
    if (committee.members.length === 0) {
      if (!m4Project || companyPercent !== 100) return false
    } else {
      const partnerIds = new Set<string>()
      const channels = new Set<string>()
      let shareSum = 0
      for (const member of committee.members) {
        const partner = partnerById.get(member.partner_id)
        if (!partner || !Array.isArray(partner.channels) || !partner.channels.includes(member.channel)
          || partnerIds.has(member.partner_id) || channels.has(member.channel)) return false
        partnerIds.add(member.partner_id)
        channels.add(member.channel)
        if (hasShares) shareSum += member.share_bps!
      }
      if (hasShares && (!integer(companyPercent, 0, 100) || shareSum + companyPercent * 100 !== 10000)) return false
    }
    if (committee.status === 'active') {
      if (!work || work.mode !== 'committee' || work.committee_id !== committee.id
        || !['producing', 'delivering'].includes(work.status) || work.opened_week !== committee.formed_week) return false
    } else if (!record || record.mode !== 'committee' || record.start_week !== committee.formed_week
      || record.end_week !== committee.closed_week || work !== undefined) return false
  }
  for (const contract of state.contracts) {
    if (!isText(contract.id) || !isText(contract.work_id) || !knownWorkIds.has(contract.work_id)
      || !isText(contract.supplier_id) || !supplierIds.has(contract.supplier_id)) return false
  }
  for (const work of state.works) {
    if (work.committee_id !== null) {
      const committee = state.committees.find((entry) => entry.id === work.committee_id)
      if (!committee || committee.work_id !== work.id || committee.status !== 'active') return false
    }
  }

  const validVendorOptions = (options: V4GameState['events']['pending'][number]['options'], work: V4Project | undefined): boolean => {
    if (!work) return false
    const itemIds = new Set([...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))].map((item) => item.id))
    return options.every((option) => option.vendor_request == null
      || (supplierIds.has(option.vendor_request.supplier_id) && itemIds.has(option.vendor_request.item_id)))
  }
  const pendingWorks = new Set<string>()
  for (const event of state.events.pending) {
    const work = worksById.get(event.work_id)
    if (!work || pendingWorks.has(event.work_id) || !validVendorOptions(event.options, work)
      || (event.escalation != null && !validVendorOptions(event.escalation.options, work))) return false
    pendingWorks.add(event.work_id)
  }
  const distributionCosts = new Map<string, number>()
  const prelaunchCosts = new Map<string, number>()
  const prelaunchCounts = new Map<string, number>()
  for (const entry of state.finance.entries) {
    if (entry.work_id !== null && !knownWorkIds.has(entry.work_id)) return false
    if (entry.work_id === null || entry.category !== 'distribution') continue
    distributionCosts.set(entry.work_id, (distributionCosts.get(entry.work_id) ?? 0) - entry.amount)
    if (entry.id.endsWith(`.distribution.${entry.work_id}.prelaunch`)) {
      prelaunchCosts.set(entry.work_id, (prelaunchCosts.get(entry.work_id) ?? 0) - entry.amount)
      prelaunchCounts.set(entry.work_id, (prelaunchCounts.get(entry.work_id) ?? 0) + 1)
    }
  }
  for (const record of state.archive.works) {
    if ((record.finance_summary.costs.distribution ?? 0) !== (distributionCosts.get(record.id) ?? 0)) return false
    const paid = record.fixed_prelaunch_cost_paid ?? 0
    if ((prelaunchCounts.get(record.id) ?? 0) !== (Object.hasOwn(record, 'fixed_prelaunch_cost') && paid > 0 ? 1 : 0)
      || (prelaunchCosts.get(record.id) ?? 0) !== paid) return false
  }
  return companyResultMatchesState(state.archive, state)
}

export const isV4CommandError = (value: unknown): value is V4CommandError => exactFields(value, ['code', 'message'])
  && isText(value.code) && typeof value.message === 'string'

export const isV4CommandErrorResponse = (value: unknown): value is V4CommandErrorResponse => isRecord(value)
  && Object.keys(value).length === 1 && isV4CommandError(value.error)

export const isV4CommandResponse = (value: unknown): value is V4CommandResponse => isRecord(value)
  && isV4GameState(value.state)
