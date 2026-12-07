/* WP10 静态原型：只描述界面要承载的信息，不代表已确认的规则与数值。
   依据 docs/CORE_GAMEPLAY_REBUILD_FRAMEWORK.md 第 5/11/12 节、docs/DECISION_LOG.md 与 docs/blueprints/tv_standard.blueprint.json。 */

export type EpisodeStage = 'content_design' | 'storyboard_key_animation' | 'animation' | 'art_visual' | 'photography_editing' | 'sound_delivery'
export type Role = 'director' | 'scriptwriter' | 'animation_director' | 'key_animator' | 'animator' | 'production_manager' | 'postproduction'
/* 能力键与核心一致（M0 §14.20 七维）：作画=original_art、统筹=coordination，旧的后期一维拆成摄影与声音。 */
export type Ability = 'planning' | 'direction' | 'original_art' | 'animation' | 'photography' | 'sound' | 'coordination'
export type Source = 'manga' | 'light_novel' | 'game' | 'original' | 'publisher' | 'studio' | 'market'
export type Scale = 'ova' | 'short' | 'tv' | 'movie'
export type Mode = 'contract' | 'committee'
/* 接企划时玩家在市场里选定的合作参数，必须原样带到立项命令。 */
export interface StartOptions {
  mode: Mode
  percent: number
  partners: string[]
}
export type Channel = 'bd' | 'publisher' | 'toy' | 'music' | 'tv_broadcast' | 'domestic_streaming' | 'overseas' | 'merchandise' | 'bd_dvd' | 'tv' | 'streaming' | 'publishing'
export type Effort = 'conservative' | 'standard' | 'focused'
export type Priority = 'quality' | 'progress' | 'cost' | 'schedule'
export type OutsourcePolicy = 'off' | 'gap' | 'active' | 'gap_fill' | 'aggressive' | 'none'
export type RiskLevel = 'low' | 'medium' | 'high'
export type Mark = 'confirmed' | 'proposal' | 'pending' | 'sample'

/* DEC-PROD-002：六阶段属于单集制作，名称与顺序已由负责人冻结；它不是整部作品共用的一条阶段进度。
   玩家可见的阶段名在 src/copy/labels.ts。 */
export const EPISODE_STAGES: EpisodeStage[] = ['content_design', 'storyboard_key_animation', 'animation', 'art_visual', 'photography_editing', 'sound_delivery']
export const ABILITIES: Ability[] = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination']


export interface Company {
  name: string
  week: number
  totalWeeks: number
  cash: number
  /* 下周刚性支出合计：核心 preview_next_week 的 cash.due_next_week，界面不自己加总。 */
  committedNextWeek: number | null
  /* 付不出时的差额；够付就是 0，算不出来是 null。 */
  cashShortfall: number | null
  /* 压力来源，最多三条，已由核心按占比筛过。 */
  cashDrivers: string[]
  runwayBand: 'no_burn' | 'under_one' | 'one_to_three' | 'three_to_eight' | 'over_eight' | null
  reputation: number
  headline: string
}

/* DEC-STAFF-010：成长四层（能力/经验/潜力/天赋）来自核心存档，前端只做呈现。 */
export interface StaffTrace {
  workId: string
  itemId: string
  week: number
}

export interface TemporaryContract {
  workId: string
  startWeek: number
  endWeek: number
}

export interface Staff {
  id: string
  name: string
  role: Role
  employment: 'core' | 'temporary'
  abilities: Record<Ability, number>
  specialty: Ability
  fatigue: number
  morale: number
  weeklySalary: number
  projectFee: number
  departureWarning: boolean
  statusNote: string
  experience?: Record<Ability, number>
  potential?: Record<Ability, number>
  revealedPotential?: Record<Ability, boolean>
  talentType?: string
  lastParticipation?: StaffTrace | null
  temporaryContract?: TemporaryContract | null
  signingFee?: number
  /* 请假/放归：第几周之后算离组，null 表示没请。 */
  releaseAfterWeek?: number | null
}

/* 临时借调候选：核心只在有候选时才列出来，界面不做第二套来源。 */
export interface TemporaryCandidate {
  id: string
  name: string
  role: Role
  specialty: Ability
  primary: number
  signingFee: number
}

/* 员工原创提案：由核心按周抽取，提案人一定是名册里的核心社员。
   采纳后不是直接开工，而是转成一份原创草稿（占草稿槽），这一点界面要写明白。 */
export interface StaffProposal {
  id: string
  name: string
  scale: Scale
  genre: string
  logline: string
  proposerId: string
  proposerName: string
  proposerRole: Role | null
  expiresWeek: number
}

/* 人物卡内容候选：核心的独立供给源，与常规招聘池物理分开；
   签约走同一条 hire_core，所以这里只做展示，不另造一套入册流程。 */
export interface ContentCandidate {
  id: string
  name: string
  role: Role
  talentType: string
  specialty: Ability
  primary: number
  signingFee: number
  expiresWeek: number | null
}

/* 场地编制：Lv.0 起算，首作交付赠送 Lv.1；数字全部来自核心的等级表。 */
export interface FacilityExpansion {
  level: number
  maxLevel: number
  capacity: number
  maintenance: number
  nextCost: number | null
}

/* DEC-STAFF-001 / D1：核心员工每周严格归属一个项目，不存在同周支援、借调或拆分工时。 */
export interface Allocation {
  staffId: string
  projectId: string | null
  previousProjectId: string | null
  focus: Ability
}

export interface Supplier {
  id: string
  name: string
  specialty: Ability
  weeklyCapacity: number
  reserved: number
  unitPrice: number
  reliability: number
  note: string
}

export interface OutsourceTask {
  id: string
  supplierId: string
  projectId: string
  episodeIndex: number | null
  stage: EpisodeStage | null
  itemKey: string
  ability: Ability
  workTotal: number
  workDone: number
  rush: boolean
  feePaid: number
  dueWeek: number
  status: 'active' | 'delivered' | 'at_risk'
}

/* 工作项是唯一的生产原子（DEC-PROD-003）。口径与 docs/BLUEPRINT_SPEC.md 一致：
   当前 v0.5 runtime 为 70 工作点/人周；deliverAt 是占 workTotal 的千分比门槛；
   delivered ⇔ workDone × 1000 ≥ deliverAt × workTotal。 */
export type WorkState = 'blocked' | 'ready' | 'active' | 'delivered' | 'completed'
export interface WorkSummary {
  done: number
  total: number
  percent: number
}

export interface WorkItem {
  key: string
  name: string
  stage: EpisodeStage | null
  ability: Ability
  workTotal: number
  workDone: number
  deliverAt: number
  deliverPoints: number
  isGate: boolean
  deps: string[]
  state: WorkState
}

/* 每集固定六阶段；status 只描述该集整体：
   min_delivered = 门槛工作项均达最低交付、可由玩家主动交付（DEC-PROD-004）；delivered = 已执行交付。 */
export interface Episode {
  index: number
  title: string
  status: 'not_started' | 'producing' | 'min_delivered' | 'delivered'
  targetWeek: number
  isFocus: boolean
  workItems: WorkItem[]
  work: WorkSummary
  stages: Record<EpisodeStage, WorkSummary>
  note: string
}

export const sumWork = (items: WorkItem[]): WorkSummary => {
  const done = items.reduce((sum, item) => sum + item.workDone, 0)
  const total = items.reduce((sum, item) => sum + item.workTotal, 0)
  return { done, total, percent: total === 0 ? 0 : Math.round(done / total * 100) }
}
export const itemsByStage = (items: WorkItem[], stage: EpisodeStage) => items.filter((item) => item.stage === stage)

export interface PlanSetting {
  effort: Effort
  priority: Priority
  outsource: OutsourcePolicy
  rush: 'off' | 'conditional'
  sinceWeek: number
}

export interface PlanGap {
  label: string
  planned: string
  actual: string
  reason: string
}

export interface CommitteeMember {
  id: string
  name: string
  channel: Channel
  investPercent: number | null
  since: number
}

export interface ProjectAccount {
  contractBudget: number
  received: number
  investmentTotal: number
  companyInvestPercent: number
  productionCost: number
  outsourcingCost: number
  projectedCommercial: string
  balance: number
}

export interface RiskSignal {
  level: RiskLevel
  label: string
  signal: string
  sinceWeek: number
}

export interface Project {
  id: string
  title: string
  source: Source
  scale: Scale
  mode: Mode
  status: 'producing' | 'ready_to_deliver' | 'wrapping'
  startWeek: number
  deadlineWeek: number
  episodeCount: number
  deliveredEpisodeCount: number
  work: WorkSummary
  commonWork: WorkSummary
  completion: number
  commonItems: WorkItem[]
  episodes: Episode[]
  focusLabel: string | null
  plannedCompletion: number | null
  quality: number
  audienceExpectation: number | null
  commercialPotential: number
  plan: PlanSetting
  planGaps: PlanGap[]
  teamIds: string[]
  conflicts: string[]
  risks: RiskSignal[]
  committee: CommitteeMember[]
  account: ProjectAccount
  series: { parentTitle: string; relation: string; carried: string } | null
  marks: Mark[]
}

export type LedgerCategory = 'contract' | 'investment' | 'commercial' | 'salary' | 'operations' | 'production' | 'temporary' | 'outsourcing' | 'overtime' | 'polish' | 'event' | 'extension' | 'penalty' | 'development' | 'distribution'

export interface LedgerEntry {
  id: string
  week: number
  scope: 'company' | 'project'
  projectId: string | null
  category: LedgerCategory
  label: string
  amount: number
}

export interface ProjectWeekLine {
  projectId: string
  title: string
  episodeIndex: number | null
  stage: EpisodeStage | null
  itemKey: string | null
  itemId?: string
  workDelta: number
  qualityDelta: number
  detail: string
  reason: string
}

export interface StaffWeekLine {
  staffId: string
  name: string
  fatigueDelta: number
  moraleDelta: number
  note: string
}

/* DEC-PLAY-002 / D2：只有这几类才允许打断玩家；持续方针与既有资源计划自动执行。 */
export type DecisionKind = 'reassign' | 'new_outsource' | 'new_commitment' | 'delivery' | 'other'
export interface DecisionItem {
  id: string
  projectId: string | null
  kind: DecisionKind
  label: string
  detail: string
  options: string[]
}

export interface EventOption {
  id: string
  label: string
  cost: number
  gain: string
  risk: RiskLevel
  riskNote: string
  fits: string
}

export interface EventCard {
  id: string
  scope: 'project' | 'company'
  projectId: string | null
  tier: 'normal' | 'major'
  title: string
  description: string
  signals: string[]
  options: EventOption[]
  outcomes: Record<string, string>
  deadlineWeek: number | null
  viewed: boolean
}

/* 正常、事件待处理、周结算回滚与关闭中的操作差异必须可辨认。 */
export type WeekState = 'normal' | 'event_pending' | 'settlement_rejected' | 'closing'
export interface CompanyClosing {
  reason: 'bankrupt' | 'voluntary'
  cash: number
  pendingProjectIds: string[]
  allowedActions: string[]
  blockedActions: string[]
}

export interface RejectedSettlement {
  cash: number
  requiredNextWeek: number
  shortfall: number
  reason: string
}

export interface WeeklyReceipt {
  week: number
  state: WeekState
  stateNote: string
  rejected: RejectedSettlement | null
  closing: CompanyClosing | null
  headline: string
  cashDelta: number
  costLines: { category: LedgerCategory; label: string; amount: number }[]
  projectLines: ProjectWeekLine[]
  staffLines: StaffWeekLine[]
  mustDecide: DecisionItem[]
  autoExecuted: string[]
  reportOnly: string[]
  nextFocus: string[]
  event: EventCard | null
  eventOutcomes?: string[]
  settlements?: string[]
  /* 外包交付结果与自动签约（#170）：只解释这一周外面那几家干了什么。 */
  outsourcingLines?: string[]
  /* 同一批结果的结构化形态（#170 收尾）：供合同列表把「本周交付/延误」挂回对应外包件。 */
  outsourcingResults?: { id: string; result: 'delivered' | 'delay' | 'rework'; points: number }[]
}

export interface MarketOffer {
  id: string
  title: string
  source: Source
  scale: Scale
  origin: 'market' | 'ip_incoming' | 'self_original' | 'staff_proposal'
  budget: number
  durationWeeks: number
  minReputation: number
  /* 企划真正的制作负担：总工作量与其中必须自己做的部分。 */
  totalWork: number
  nonOutsourceableWork: number
  targetQuality: number
  heat: 'cold' | 'warm' | 'hot'
  hook: string
  blockedBy: string | null
  allowedModes: Mode[]
  committeeCandidates: string[]
  expiresWeek?: number
  lockedUntil?: number | null
  lockUsed?: boolean
  depositPaid?: number
  depositBasis?: number
  offerSourceType?: string
}

export interface PartnerRelationship {
  id: string
  name: string
  kind: Channel | 'studio'
  since: number
  strength: number
  lastProject: string
  note: string
}

export interface WorkRecord {
  id: string
  title: string
  source: Source
  scale: Scale
  endWeek: number
  quality: number
  commercial: number
  profit: number
  rating: 'S' | 'A' | 'B' | 'C' | 'D'
  note: string
}

export interface Facility {
  id: string
  name: string
  kind: 'workspace' | 'editing' | 'meeting' | 'archive' | 'reception' | 'training'
  status: 'available' | 'occupied' | 'maintenance' | 'locked'
  statusLabel: string
  detail: string
  note: string
  actionLabel: string | null
  lockedReason?: string
}

export interface PrototypeData {
  company: Company
  facilities: Facility[]
  staff: Staff[]
  allocations: Allocation[]
  suppliers: Supplier[]
  outsourcing: OutsourceTask[]
  projects: Project[]
  receipts: WeeklyReceipt[]
  ledger: LedgerEntry[]
  marketOffers: MarketOffer[]
  relationships: PartnerRelationship[]
  history: WorkRecord[]
  pendingEvents: EventCard[]
  temporaryCandidates: TemporaryCandidate[]
  contentCandidates: ContentCandidate[]
  /* 员工原创提案：核心 market.staff_proposal 的原样搬运，null 表示本周没有。 */
  staffProposal: StaffProposal | null
  facilityExpansion: FacilityExpansion
}
