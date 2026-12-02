import { describe, expect, it } from 'vitest'
import type { V4CompanyResult } from './gameV4'
import { V4_RECRUIT_PROFESSIONS } from './gameV4'
import { V4_FACILITY_EXPANSION_MAX_LEVEL, facilityExpansionLevel, isV4Company, isV4GameState, isV4Staff, isV4WeekReport, type V4GameState, type V4PersistedWorkItem, type V4PoolCandidate, type V4Project, type V4Staff, type V4WeekReport } from './gameV4State'

const scores = () => ({ planning: 50, direction: 50, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 })
const flags = () => ({ planning: false, direction: false, original_art: false, animation: false, photography: false, sound: false, coordination: false })

const staff = (id = 'staff_01'): V4Staff => ({
  id,
  name: '测试员工',
  role: 'director',
  employment: 'core',
  abilities: scores(),
  experience: scores(),
  potential: scores(),
  revealed_potential: flags(),
  talent_type: 'specialist',
  weekly_salary: 100,
  signing_fee: 0,
  fatigue: 0,
  morale: 80,
  rest_until_week: 0,
  dispatch_until_week: 0,
  dispatch_ability: '',
  departure_warning: false,
  assignment_work_id: null,
  last_participation: null,
  temporary_contract: null,
  release_after_week: null,
})

const candidate = (id: string, origin = 'regular', employment: V4Staff['employment'] = 'core', expiresWeek: number | null = null): V4PoolCandidate => ({
  staff: { ...staff(id), role: '监督', employment }, expires_week: expiresWeek, origin,
})

const state = (): V4GameState => ({
  version: 4,
  seed: 3,
  company: {
    id: 'company_01', name: '测试公司', founded_week: 0, week: 0, status: 'running', end_reason: null,
    reputation: 100, reputation_log: [],
  },
  staff: [staff()],
  recruitment: { pool: [], free_pool: [], pity: { since_sr: 0, since_ssr: 0 }, last_scout_week: null },
  temporary_candidates: [],
  works: [],
  suppliers: [],
  contracts: [],
  partners: [],
  committees: [],
  market: { heat: {}, slots: [], custom_offer: null, proposal: null, refresh_week: null, last_competition_round: 0, competitors: [] },
  events: { pending: [], last_event_week: null, per_work: {} },
  finance: {
    opening_funds: 1000,
    balance: 900,
    entries: [{ id: 'w0.operations', week: 0, work_id: null, category: 'operations', amount: -100, counterparty: null, memo: '测试支出' }],
    loans: [],
    solvency: { state: 'normal', since_week: null, deadline_week: null, gap: 0 },
  },
  archive: { works: [], series: [], company_result: null },
})

const endedState = (): V4GameState => {
  const value = state()
  value.company.week = 26
  value.company.status = 'ended'
  value.company.end_reason = 'voluntary'
  const member = value.staff[0]
  const result: V4CompanyResult = {
    reason: 'voluntary', weeks: 26, final_funds: 900, net_cash_change: -100, total_projects: 0,
    best_work_id: null, rating: 'D', reputation: 100,
    overall: {
      score: 22, max_score: 70, quality: 0, finance: 9, influence: 6, team: 7,
      base_ending: 'D', achievement_promotions: 0, ending: 'D', evaluation_model: { id: 'm5_company_v1', status: 'candidate' },
    },
    commercial: { completed_projects: 0, unfinished_projects: 0, gross_revenue: 0, company_revenue: 0, project_profit: 0 },
    team: {
      core_staff_count: 1, temporary_staff_count: 0, average_ability: 50, current_experience: 350,
      revealed_potential_dimensions: 0, maxed_dimensions: 7,
      core_members: [{
        id: member.id, name: member.name, role: 'director', abilities: structuredClone(member.abilities), experience: structuredClone(member.experience),
        revealed_potential: structuredClone(member.revealed_potential),
        maxed_dimensions: ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination'],
        representative_work_id: null, works: [],
      }],
    },
    best_work: null,
    evaluations: [
      { code: 'team_growth', label: '核心团队仍有成长积累', polarity: 'positive' },
      { code: 'cash_burn', label: '公司现金净流出', polarity: 'negative' },
      { code: 'no_deliveries', label: '没有形成作品归档', polarity: 'negative' },
    ],
    highlights: [], negatives: [],
  }
  value.archive.company_result = result
  return value
}

const workItem = (): V4PersistedWorkItem => ({
  id: 'work_01.common.series_comp',
  key: 'series_comp',
  ability: 'planning',
  secondary_ability: null,
  polish_work_done: 0,
  polish_weeks: 0,
  work_total: 100,
  work_done: 0,
  deliver_at: 1000,
  deps: [],
  is_gate: false,
  outsourceable: false,
  quality_weight_permille: 1000,
  core_aesthetic: false,
  in_house_points: 0,
  in_house_ability_centi_sum: 0,
  external_points: 0,
  external_quality_milli_sum: 0,
  external_min_quality: 0,
  quality: { story: 0, direction: 0, drawing: 0, animation: 0, art: 0, sound: 0 },
  contributors: [],
})

const project = (): V4Project => ({
  id: 'work_01',
  offer: {
    id: 'offer_01', name: '测试项目', source: 'original', genre: '测试', scale: 'short',
    contract_budget: 1000, duration_weeks: 26, target_quality: 80, audience_base: 100,
    commercial_potential: 100, channel_potentials: {}, channels_baseline: [], allowed_modes: ['contract'],
    committee_candidates: [], min_reputation: 0, required_works: [], blueprint_id: 'test_tiny',
    episode_count: 1, workload_scale_permille: 1000, origin: '测试', style: '测试', offer_source_type: 'test',
    deposit_basis: 100, expires_week: 26, locked_until: null, lock_used: false, deposit_paid: 0,
  },
  mode: 'contract',
  investment: {},
  channels: [],
  opened_week: 0,
  deadline_week: 26,
  extension: {},
  status: 'producing',
  supervisor_staff_id: null,
  contributor_snapshots: [],
  ip_id: null,
  committee_id: null,
  tv_service: null,
  common: { id: 'work_01.common', items: [workItem()] },
  episodes: [],
  plan: { intensity: 'normal', focus: 'quality', outsourcing: 'none', overtime: false, target: null },
  delivery: null,
})

const withProject = (): V4GameState => {
  const value = state()
  value.works.push(project())
  return value
}

const temporaryState = (): V4GameState => {
  const value = withProject()
  value.staff[0].employment = 'temporary'
  value.staff[0].assignment_work_id = 'work_01'
  value.staff[0].temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
  return value
}

describe('v4 GameState 关键不变式', () => {
  it('接受现金恒等式一致且引用完整的状态', () => {
    expect(isV4GameState(state())).toBe(true)
    expect(isV4GameState(JSON.parse(JSON.stringify(state())))).toBe(true)
  })

  it('接受委员会诉求来源与每部计数，拒绝残缺来源、非法渠道和超限计数', () => {
    const value = withProject()
    value.events.per_work.work_01 = { cooldowns: {}, major_seen: [], committee_demands: 1 }
    value.events.pending.push({
      event_id: 'committee_tv_promo_demand', name: '电视台要求追加宣传特别篇', work_id: 'work_01',
      triggered_week: 4, expires_week: 5, cooldown_weeks: 3, once_per_project: false, viewed: false,
      options: [{ id: 'refuse', label: '拒绝', kind: 'abandon', risk_hint: '成员失望', cost: 0, effects: [] }],
      source_partner_id: 'partner_tv', source_partner_name: '东都电视台', source_channel: 'tv',
    })
    expect(isV4GameState(value)).toBe(true)
    expect(isV4GameState(JSON.parse(JSON.stringify(value)))).toBe(true)

    const missingSource = structuredClone(value)
    delete missingSource.events.pending[0].source_partner_name
    expect(isV4GameState(missingSource)).toBe(false)
    const badChannel = structuredClone(value)
    badChannel.events.pending[0].source_channel = 'bd_dvd' as 'tv'
    expect(isV4GameState(badChannel)).toBe(false)
    const tooMany = structuredClone(value)
    tooMany.events.per_work.work_01.committee_demands = 3
    expect(isV4GameState(tooMany)).toBe(false)
  })

  it('设施等级缺省为 Lv.0，只接受 0..6 整数且拒绝未知字段', () => {
    const value = state()
    expect(isV4Company(value.company)).toBe(true)
    expect(facilityExpansionLevel(value.company)).toBe(0)
    for (let level = 0; level <= V4_FACILITY_EXPANSION_MAX_LEVEL; level += 1) {
      value.company.facility_expansion_level = level
      expect(isV4Company(value.company)).toBe(true)
      expect(isV4GameState(value)).toBe(true)
    }
    for (const level of [-1, 7, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
      Object.assign(value.company, { facility_expansion_level: level })
      expect(isV4Company(value.company)).toBe(false)
      expect(isV4GameState(value)).toBe(false)
    }
    Object.assign(value.company, { facility_expansion_level: 0, unknown_facility_field: true })
    expect(isV4Company(value.company)).toBe(false)
  })

  it('Company 与声望日志要求完整字段、合法周和最终余额一致', () => {
    const value = state()
    value.company.week = 3
    value.company.reputation = 110
    value.company.reputation_log = [{ week: 3, reason: '交付奖励', delta: 10, after: 110 }]
    expect(isV4Company(value.company)).toBe(true)
    expect(isV4GameState(value)).toBe(true)

    for (const key of ['id', 'name', 'founded_week', 'week', 'status', 'end_reason', 'reputation', 'reputation_log']) {
      const invalid = structuredClone(value.company) as unknown as Record<string, unknown>
      delete invalid[key]
      expect(isV4Company(invalid)).toBe(false)
    }

    const invalidCompanies = [
      { ...value.company, unknown_company_field: true },
      { ...value.company, founded_week: 4 },
      { ...value.company, reputation_log: [{ week: 4, reason: '交付奖励', delta: 10, after: 110 }] },
      { ...value.company, reputation_log: [{ week: 3, reason: '交付奖励', delta: 10, after: 109 }] },
      { ...value.company, reputation_log: [{ week: 3, reason: '', delta: 10, after: 110 }] },
      { ...value.company, reputation_log: [{ week: 3, reason: '交付奖励', delta: 10, after: -1 }] },
      { ...value.company, reputation_log: [{ week: 3, reason: '交付奖励', delta: 10, after: 110, extra: true }] },
    ]
    for (const invalid of invalidCompanies) expect(isV4Company(invalid)).toBe(false)
  })

  it('接受核心池与独立临时候选供给源，并要求根字段存在', () => {
    const value = state()
    value.recruitment.pool = [candidate('core_01'), candidate('scout_01', 'scout', 'core', 2)]
    value.temporary_candidates = [candidate('temporary_01', 'temporary', 'temporary')]
    expect(isV4GameState(value)).toBe(true)

    delete (value as unknown as Record<string, unknown>).temporary_candidates
    expect(isV4GameState(value)).toBe(false)

    value.temporary_candidates = [
      candidate('temporary_01', 'temporary', 'temporary'),
      candidate('temporary_02', 'temporary', 'temporary'),
    ]
    expect(isV4GameState(value)).toBe(false)
  })

  it('拒绝核心池、自由池与临时候选之间任何混放', () => {
    const invalidStates = [
      (value: V4GameState) => { value.recruitment.pool.push(candidate('mixed_01', 'temporary', 'temporary')) },
      (value: V4GameState) => { value.recruitment.pool.push(candidate('mixed_01', 'regular', 'temporary')) },
      (value: V4GameState) => { value.recruitment.free_pool!.push(candidate('mixed_01', 'temporary', 'temporary')) },
      (value: V4GameState) => { value.temporary_candidates.push(candidate('mixed_01')) },
      (value: V4GameState) => { value.temporary_candidates.push(candidate('mixed_01', 'scout', 'temporary')) },
    ]
    for (const invalidate of invalidStates) {
      const value = state()
      invalidate(value)
      expect(isV4GameState(value)).toBe(false)
    }
  })

  it('临时候选必须无签约窗口、无归属且无合同', () => {
    const invalidStates = [
      (value: V4GameState) => { value.temporary_candidates[0].origin = 'regular' },
      (value: V4GameState) => { value.temporary_candidates[0].staff.employment = 'core' },
      (value: V4GameState) => { value.temporary_candidates[0].expires_week = 2 },
      (value: V4GameState) => { value.temporary_candidates[0].staff.assignment_work_id = 'work_01' },
      (value: V4GameState) => { value.temporary_candidates[0].staff.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 } },
      (value: V4GameState) => { Object.assign(value.temporary_candidates[0], { extra: true }) },
    ]
    for (const invalidate of invalidStates) {
      const value = state()
      value.temporary_candidates = [candidate('temporary_01', 'temporary', 'temporary')]
      invalidate(value)
      expect(isV4GameState(value)).toBe(false)
    }
  })

  it('全局人员 id 唯一性覆盖独立临时候选', () => {
    const value = state()
    value.temporary_candidates = [candidate('staff_01', 'temporary', 'temporary')]
    expect(isV4GameState(value)).toBe(false)

    value.temporary_candidates = [candidate('temporary_01', 'temporary', 'temporary')]
    value.recruitment.pool.push(candidate('temporary_01'))
    expect(isV4GameState(value)).toBe(false)

    value.recruitment.pool = []
    value.temporary_candidates.push(candidate('temporary_01', 'temporary', 'temporary'))
    expect(isV4GameState(value)).toBe(false)
  })

  it('不同项目可同时有待处理事件，但同一项目最多一个', () => {
    const value = withProject()
    const option = {
      id: 'accept', label: '接受', kind: 'accept', risk_hint: '无额外风险', cost: 0,
      effects: [{ scope: 'instant', target: 'morale', stage: '', value: 6 }], vendor_request: null,
    }
    value.events.pending.push(
      { event_id: 'animator_exhaustion', name: '疲劳', work_id: 'work_01', triggered_week: 4, expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false, options: [option], timeout_option_id: '', escalated: false, escalation: null },
      { event_id: 'station_visit', name: '探班', work_id: 'work_01', triggered_week: 4, expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false, options: [option], timeout_option_id: '', escalated: false, escalation: null },
    )
    expect(isV4GameState(value)).toBe(false)

    value.works.push(JSON.parse(JSON.stringify(project()).replaceAll('work_01', 'work_02')) as V4Project)
    value.events.pending[1].work_id = 'work_02'
    expect(isV4GameState(value)).toBe(true)
  })

  it('接受事件选项的应急外包请求、旧选项缺省与完整载荷校验', () => {
    const value = withProject()
    value.suppliers.push({ id: 'supplier_draw' })
    value.events.pending.push({
      event_id: 'vendor_emergency', name: '应急外包', work_id: 'work_01', triggered_week: 0,
      expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false,
      options: [{
        id: 'accept', label: '签约', kind: 'accept', risk_hint: '', cost: 0, effects: [],
        vendor_request: { item_id: 'work_01.common.series_comp', supplier_id: 'supplier_draw', work_total: 10 },
      }],
      timeout_option_id: '', escalated: false, escalation: null,
    })
    expect(isV4GameState(value)).toBe(true)

    value.events.pending[0].options[0].vendor_request!.work_total = 0
    expect(isV4GameState(value)).toBe(false)

    value.events.pending[0].options[0].vendor_request!.work_total = 10
    delete (value.events.pending[0].options[0] as Partial<V4GameState['events']['pending'][number]['options'][number]>).vendor_request
    expect(isV4GameState(value)).toBe(true)
  })

  it('接受缺少升级字段的旧 pending 快照', () => {
    const value = withProject()
    value.events.pending.push({
      event_id: 'schedule_slip', name: '进度滑坡', work_id: 'work_01', triggered_week: 0,
      expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false,
      options: [{ id: 'abandon', label: '放弃', kind: 'abandon', risk_hint: '', cost: 0, effects: [] }],
      timeout_option_id: '', escalated: false, escalation: null,
    })
    delete (value.events.pending[0] as Partial<V4GameState['events']['pending'][number]>).timeout_option_id
    delete (value.events.pending[0] as Partial<V4GameState['events']['pending'][number]>).escalated
    delete (value.events.pending[0] as Partial<V4GameState['events']['pending'][number]>).escalation
    expect(isV4GameState(value)).toBe(true)
  })

  it('拒绝期初资金、流水与余额不一致的存档', () => {
    const value = state()
    value.finance.balance = 901
    expect(isV4GameState(value)).toBe(false)
  })

  it('拒绝悬空的人员归属、监督与事件引用', () => {
    const assigned = state()
    assigned.staff[0].assignment_work_id = 'missing'
    expect(isV4GameState(assigned)).toBe(false)

    const event = state()
    event.events.pending.push({
      event_id: 'schedule_slip', name: '进度滑坡', work_id: 'missing', triggered_week: 0,
      expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false, options: [],
      timeout_option_id: '', escalated: false, escalation: null,
    })
    expect(isV4GameState(event)).toBe(false)
  })

  it('拒绝重复员工、候选人和未知项目账目引用', () => {
    const duplicateStaff = state()
    duplicateStaff.staff.push(staff())
    expect(isV4GameState(duplicateStaff)).toBe(false)

    const duplicateCandidate = state()
    const candidate = staff('candidate_01')
    candidate.role = '作画'
    duplicateCandidate.recruitment.pool.push({ staff: candidate, expires_week: null, origin: 'regular' })
    duplicateCandidate.recruitment.pool.push({ staff: candidate, expires_week: null, origin: 'regular' })
    expect(isV4GameState(duplicateCandidate)).toBe(false)

    const danglingLedger = state()
    danglingLedger.finance.entries[0].work_id = 'missing'
    expect(isV4GameState(danglingLedger)).toBe(false)
  })

  it('拒绝供应商或项目引用不存在的合同与委员会', () => {
    const contract = state()
    contract.contracts.push({ id: 'contract_01', work_id: 'missing', supplier_id: 'missing' })
    expect(isV4GameState(contract)).toBe(false)

    const committee = state()
    committee.committees.push({ id: 'committee_01', work_id: 'missing' })
    expect(isV4GameState(committee)).toBe(false)
  })

  it('拒绝非法 employment 或非正周薪', () => {
    const employment = state()
    Object.assign(employment.staff[0], { employment: 'intern' })
    expect(isV4GameState(employment)).toBe(false)

    const salary = state()
    salary.staff[0].weekly_salary = 0
    expect(isV4GameState(salary)).toBe(false)
  })

  it('招聘候选只接受八个职业标签', () => {
    for (const role of V4_RECRUIT_PROFESSIONS) {
      const value = state()
      const candidate = staff('candidate_01')
      candidate.role = role
      value.recruitment.pool.push({ staff: candidate, expires_week: null, origin: 'regular' })
      expect(isV4GameState(value), role).toBe(true)
      value.recruitment.pool = []
      value.recruitment.free_pool = [{ staff: candidate, expires_week: 2, origin: 'regular' }]
      expect(isV4GameState(value), `free_pool:${role}`).toBe(true)
    }
    for (const role of ['director', 'animation_director', 'unknown', '']) {
      const value = state()
      const candidate = staff('candidate_01')
      candidate.role = role
      value.recruitment.pool.push({ staff: candidate, expires_week: null, origin: 'regular' })
      expect(isV4GameState(value), role).toBe(false)
    }
  })

  it('拒绝带项目归属或临时合同的招聘候选', () => {
    const assigned = withProject()
    const assignedCandidate = staff('candidate_01')
    assignedCandidate.role = '作画'
    assignedCandidate.assignment_work_id = 'work_01'
    assigned.recruitment.pool.push({ staff: assignedCandidate, expires_week: null, origin: 'regular' })
    expect(isV4GameState(assigned)).toBe(false)

    const contracted = withProject()
    const contractedCandidate = staff('candidate_01')
    contractedCandidate.role = '作画'
    contractedCandidate.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
    contracted.recruitment.pool.push({ staff: contractedCandidate, expires_week: null, origin: 'regular' })
    expect(isV4GameState(contracted)).toBe(false)
  })

  it('员工归属只允许指向 producing 项目', () => {
    const producing = withProject()
    producing.staff[0].assignment_work_id = 'work_01'
    expect(isV4GameState(producing)).toBe(true)

    const planning = withProject()
    planning.works[0].status = 'planning'
    planning.staff[0].assignment_work_id = 'work_01'
    expect(isV4GameState(planning)).toBe(false)
  })

  it('接受合法临时合同并拒绝形状、期限或归属不一致', () => {
    expect(isV4GameState(temporaryState())).toBe(true)

    const extended = temporaryState()
    extended.works[0].deadline_week = 541
    extended.staff[0].temporary_contract!.end_week = 541
    expect(isV4GameState(extended)).toBe(true)

    const invalidStates = [
      (value: V4GameState) => { value.staff[0].employment = 'core' },
      (value: V4GameState) => { value.staff[0].temporary_contract = null },
      (value: V4GameState) => { Object.assign(value.staff[0].temporary_contract!, { extra: true }) },
      (value: V4GameState) => { value.staff[0].temporary_contract!.start_week = 1 },
      (value: V4GameState) => { value.staff[0].temporary_contract!.end_week = 27 },
      (value: V4GameState) => { value.staff[0].assignment_work_id = null },
      (value: V4GameState) => { value.staff[0].temporary_contract!.work_id = 'missing' },
      (value: V4GameState) => { value.works[0].status = 'planning' },
    ]
    for (const invalidate of invalidStates) {
      const value = temporaryState()
      invalidate(value)
      expect(isV4GameState(value)).toBe(false)
    }
  })

  it('接受公司关闭时临时员工向交付项目的合同交接', () => {
    const value = temporaryState()
    value.company.status = 'closing'
    value.company.end_reason = 'voluntary'
    value.works[0].status = 'delivering'
    expect(isV4GameState(value)).toBe(true)

    value.company.status = 'running'
    expect(isV4GameState(value)).toBe(false)
  })

  it('拒绝缺失 contributor_snapshots 的项目存档', () => {
    const value = withProject()
    delete (value.works[0] as unknown as Record<string, unknown>).contributor_snapshots
    expect(isV4GameState(value)).toBe(false)
  })

  it('contributor_snapshots 详情兼容旧三字段，并拒绝缺失键与越界能力', () => {
    const legacy = withProject()
    legacy.works[0].contributor_snapshots.push({ id: 'former_staff', name: '离岗员工', role: 'director' })
    expect(isV4GameState(legacy)).toBe(true)

    const value = withProject()
    value.works[0].contributor_snapshots.push({
      id: 'former_staff', name: '离岗员工', role: 'director', employment: 'temporary', is_supervisor: true,
      abilities: { planning: 40, direction: 60, original_art: 50, animation: 30, photography: 10, sound: 10, coordination: 20 },
    })
    expect(isV4GameState(value)).toBe(true)
    expect(isV4GameState(JSON.parse(JSON.stringify(value)))).toBe(true)

    const partial = structuredClone(value)
    delete partial.works[0].contributor_snapshots[0].is_supervisor
    expect(isV4GameState(partial)).toBe(false)

    const excessive = structuredClone(value)
    excessive.works[0].contributor_snapshots[0].abilities!.direction = 101
    expect(isV4GameState(excessive)).toBe(false)

    const missingAbility = structuredClone(value)
    delete (missingAbility.works[0].contributor_snapshots[0].abilities as unknown as Record<string, unknown>).direction
    expect(isV4GameState(missingAbility)).toBe(false)

    const unknown = structuredClone(value)
    ;(unknown.works[0].contributor_snapshots[0] as unknown as Record<string, unknown>).extra = true
    expect(isV4GameState(unknown)).toBe(false)
  })

  it('拒绝缺失任一 WorkItem 持久化必填字段的存档', () => {
    const requiredFields = [
      'outsourceable', 'quality_weight_permille', 'core_aesthetic', 'in_house_points',
      'in_house_ability_centi_sum', 'external_points', 'external_quality_milli_sum', 'external_min_quality',
    ] as const
    for (const field of requiredFields) {
      const value = withProject()
      delete (value.works[0].common.items[0] as unknown as Record<string, unknown>)[field]
      expect(isV4GameState(value), field).toBe(false)
    }
  })

  it('拒绝缺失 recruitment.free_pool 的存档', () => {
    const value = state()
    delete (value.recruitment as unknown as Record<string, unknown>).free_pool
    expect(isV4GameState(value)).toBe(false)
  })

  it('contributors 可引用历史员工、不重复且未开工项不得有参与者', () => {
    const valid = withProject()
    const item = valid.works[0].common.items[0]
    item.work_done = 1
    item.contributors = ['staff_01', 'former_staff']
    expect(isV4GameState(valid)).toBe(true)

    const duplicate = structuredClone(valid)
    duplicate.works[0].common.items[0].contributors.push('former_staff')
    expect(isV4GameState(duplicate)).toBe(false)

    const empty = structuredClone(valid)
    empty.works[0].common.items[0].contributors = ['']
    expect(isV4GameState(empty)).toBe(false)

    const unstarted = structuredClone(valid)
    unstarted.works[0].common.items[0].work_done = 0
    expect(isV4GameState(unstarted)).toBe(false)
  })

  it('接受核心事件升级快照与空阶段效果', () => {
    const value = withProject()
    const option = {
      id: 'accept', label: '按现状推进', kind: 'abandon', risk_hint: '质量缺口留到成片', cost: 0,
      effects: [{ scope: 'instant', target: 'morale', stage: '', value: -3 }], vendor_request: null,
    }
    value.events.pending.push({
      event_id: 'key_cut_rework', name: '关键镜头返修', work_id: 'work_01', triggered_week: 1,
      expires_week: null, cooldown_weeks: 6, once_per_project: false, viewed: false, options: [option],
      timeout_option_id: '', escalated: false,
      escalation: { description: '返修升级', expires_weeks: 2, triggered_week: 2, options: [option], timeout_option_id: 'accept' },
    })
    expect(isV4GameState(value)).toBe(true)
  })

  it('质量维度接受 105 并拒绝 106', () => {
    const value = withProject()
    const quality = value.works[0].common.items[0].quality
    quality.story = 105
    expect(isV4GameState(value)).toBe(true)
    quality.story = 106
    expect(isV4GameState(value)).toBe(false)
  })
})

describe('v4 公司终局状态契约', () => {
  it('接受与当前公司、财务和员工快照精确一致的终局', () => {
    expect(isV4GameState(endedState())).toBe(true)
    expect(isV4GameState(JSON.parse(JSON.stringify(endedState())))).toBe(true)
  })

  it('拒绝非法状态、终局原因和错误十年期满周数', () => {
    const negativeReputation = endedState()
    negativeReputation.company.reputation = -1
    negativeReputation.archive.company_result = null
    expect(isV4Company(negativeReputation.company)).toBe(false)
    expect(isV4GameState(negativeReputation)).toBe(false)

    const invalidStates = [
      ['status', (value: V4GameState) => { Object.assign(value.company, { status: 'paused' }) }],
      ['reason', (value: V4GameState) => { Object.assign(value.company, { end_reason: 'retired' }) }],
      ['time_limit', (value: V4GameState) => { value.company.end_reason = 'time_limit' }],
      ['running_520', (value: V4GameState) => { value.company.status = 'running'; value.company.week = 520; value.company.end_reason = null }],
      ['running_reason', (value: V4GameState) => { value.company.status = 'running'; value.company.end_reason = 'voluntary' }],
      ['closing_null_reason', (value: V4GameState) => { value.company.status = 'closing'; value.company.end_reason = null; value.archive.company_result = null }],
      ['result_running', (value: V4GameState) => { value.company.status = 'running'; value.company.end_reason = null }],
    ] as const
    for (const [name, invalidate] of invalidStates) {
      const value = endedState()
      invalidate(value)
      expect(isV4GameState(value), name).toBe(false)
    }
    const timed = endedState()
    timed.company.end_reason = 'time_limit'
    timed.company.week = 520
    timed.archive.company_result!.reason = 'time_limit'
    timed.archive.company_result!.weeks = 520
    expect(isV4GameState(timed)).toBe(true)

    const awaitingFinalization = endedState()
    awaitingFinalization.archive.company_result = null
    expect(isV4GameState(awaitingFinalization)).toBe(true)
  })

  it('拒绝只篡改当前公司、财务或员工而保留旧终局快照', () => {
    const mutations = [
      ['week', (value: V4GameState) => { value.company.week++ }],
      ['reputation', (value: V4GameState) => { value.company.reputation++ }],
      ['reason', (value: V4GameState) => { value.company.end_reason = 'bankrupt' }],
      ['finance', (value: V4GameState) => { value.finance.opening_funds += 100; value.finance.balance += 100 }],
      ['name', (value: V4GameState) => { value.staff[0].name = '篡改员工' }],
      ['ability', (value: V4GameState) => { value.staff[0].abilities.direction = 51; value.staff[0].potential.direction = 51 }],
      ['staff', (value: V4GameState) => { value.staff = [] }],
    ] as const
    for (const [name, mutate] of mutations) {
      const value = endedState()
      mutate(value)
      expect(isV4GameState(value), name).toBe(false)
    }
  })
})

describe('v4 员工成长契约', () => {
  it('外派标记合法工种与未外派哨兵，拒绝非法组合', () => {
    expect(isV4Staff({ ...staff(), dispatch_until_week: 3, dispatch_ability: 'animation' })).toBe(true)
    expect(isV4Staff({ ...staff(), dispatch_until_week: 0, dispatch_ability: '' })).toBe(true)
    expect(isV4Staff({ ...staff(), dispatch_until_week: 3, dispatch_ability: '' })).toBe(false)
    expect(isV4Staff({ ...staff(), dispatch_until_week: 3, dispatch_ability: 'unknown' })).toBe(false)
    expect(isV4Staff({ ...staff(), dispatch_until_week: -1, dispatch_ability: '' })).toBe(false)
  })

  it('拒绝负经验、潜力低于能力或能力超过 100', () => {
    const negative = staff()
    negative.experience.planning = -1
    expect(isV4Staff(negative)).toBe(false)

    const capped = staff()
    capped.potential.planning = 49
    expect(isV4Staff(capped)).toBe(false)

    const excessive = staff()
    excessive.abilities.planning = 101
    excessive.potential.planning = 101
    expect(isV4Staff(excessive)).toBe(false)

    const overflowingExperience = staff()
    overflowingExperience.experience.planning = Number.MAX_SAFE_INTEGER
    expect(isV4Staff(overflowingExperience)).toBe(false)
    expect(isV4Staff({ ...staff(), experience: { ...staff().experience, planning: 2_147_483_647 } })).toBe(true)
  })

  it('接受六维成长回执并拒绝非法能力、重复揭示或负增长', () => {
    const report: V4WeekReport = {
      week: 0,
      staff: [{
        staff_id: 'staff_01', produced: 80, fatigue: 8, morale: 78,
        growth: { experience_gain: { planning: 10 }, ability_gain: { planning: 1 }, potential_revealed: ['direction'] },
      }],
    }
    expect(isV4WeekReport(report)).toBe(true)
    expect(isV4WeekReport({ ...report, week: 521 })).toBe(false)
    expect(isV4WeekReport({ ...report, staff: [{ ...report.staff[0], growth: { ...report.staff[0].growth, experience_gain: { unknown: 10 } } }] })).toBe(false)
    expect(isV4WeekReport({ ...report, staff: [{ ...report.staff[0], growth: { ...report.staff[0].growth, ability_gain: { planning: -1 } } }] })).toBe(false)
    expect(isV4WeekReport({ ...report, staff: [{ ...report.staff[0], growth: { ...report.staff[0].growth, potential_revealed: ['direction', 'direction'] } }] })).toBe(false)
  })
})
