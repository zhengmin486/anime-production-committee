import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { V4CommercialRecords, V4CompanyResult, V4WorkRecord } from '../types/gameV4'
import type { V4GameState, V4Project, V4Staff, V4WeekReport } from '../types/gameV4State'
import V4Workbench from './V4Workbench'

const mocks = vi.hoisted(() => ({
  store: {
    game: null as V4GameState | null,
    lastReport: null as V4WeekReport | null,
    busy: false,
    error: null as string | null,
    notice: null as string | null,
    rulesWarning: false,
    saveConflict: false,
    start: vi.fn(),
    load: vi.fn(),
    save: vi.fn(),
    cancelOverwrite: vi.fn(),
    command: vi.fn(),
    clearMessage: vi.fn(),
  },
  commercialRecordsV4: vi.fn(),
  previewNextWeekV4: vi.fn(),
}))
vi.mock('../stores/gameStoreV4', () => ({ useGameStoreV4: () => mocks.store }))
vi.mock('../services/gameV4', () => ({ commercialRecordsV4: mocks.commercialRecordsV4, previewNextWeekV4: mocks.previewNextWeekV4 }))

const offer = {
  id: 'offer_01', name: '星海邮差', source: 'publisher' as const, origin: 'publisher', genre: '科幻', scale: 'tv',
  blueprint_id: 'tv_standard',
  contract_budget: 1200000, duration_weeks: 26, target_quality: 70, episode_count: 12,
  audience_base: 1000, channel_potentials: {}, channels_baseline: [], min_reputation: 0,
  required_works: [], workload_scale_permille: 1000, offer_source_type: 'market', deposit_basis: 1200000,
  locked_until: null, lock_used: false, deposit_paid: 0,
  commercial_potential: 600, allowed_modes: ['contract', 'committee'], expires_week: 6, style: '清爽',
  allowed_modes: ['contract', 'committee'] as ('contract' | 'committee')[],
  committee_candidates: ['partner_tv', 'partner_stream'],
}
const candidateStaff = (id: string, name: string, employment: V4Staff['employment'] = 'core'): V4Staff => ({
  id, name, role: 'director', employment,
  abilities: { planning: 50, direction: 50, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 },
  experience: { planning: 0, direction: 0, original_art: 0, animation: 0, photography: 0, sound: 0, coordination: 0 },
  potential: { planning: 50, direction: 50, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 },
  revealed_potential: { planning: false, direction: false, original_art: false, animation: false, photography: false, sound: false, coordination: false },
  talent_type: 'specialist', weekly_salary: 100, signing_fee: 0, fatigue: 0, morale: 80, release_after_week: null, departure_warning: false,
  forced_rest_weeks: 0, assignment_work_id: null, last_participation: null, temporary_contract: null,
})

const game = (): V4GameState => ({
  version: 4, seed: 3,
  company: { id: 'company_01', name: '第七帧社', founded_week: 0, week: 0, status: 'running', end_reason: null, reputation: 20, reputation_log: [] },
  staff: [], recruitment: { pool: [], free_pool: [], pity: { since_sr: 0, since_ssr: 0 }, last_scout_week: null }, temporary_candidates: [], works: [], suppliers: [], contracts: [],
  partners: [{ id: 'partner_tv', name: '东都电视台', channels: ['tv'], status: 'known' }, { id: 'partner_stream', name: '海流配信', channels: ['domestic_streaming'], status: 'known' }],
  committees: [],
  market: { heat: {}, slots: [offer], custom_offer: null, proposal: null, refresh_week: null, last_competition_round: 0, competitors: [] },
  events: { pending: [], last_event_week: null, per_work: {} },
  finance: { opening_funds: 2000000, balance: 2000000, entries: [], loans: [], solvency: { state: 'solvent', since_week: null, deadline_week: null, gap: 0 } },
  archive: { works: [], series: [], company_result: null },
}) as unknown as V4GameState

const staff = (): V4Staff => ({
  id: 'staff_01', name: '测试员工', role: 'director', employment: 'core',
  abilities: { planning: 30, direction: 40, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 },
  experience: { planning: 10, direction: 25, original_art: 0, animation: 0, photography: 0, sound: 0, coordination: 0 },
  potential: { planning: 50, direction: 60, original_art: 65, animation: 65, photography: 65, sound: 65, coordination: 65 },
  revealed_potential: { planning: false, direction: true, original_art: false, animation: false, photography: false, sound: false, coordination: false },
  talent_type: 'specialist', weekly_salary: 100, signing_fee: 0, fatigue: 8, morale: 78,
  release_after_week: null, departure_warning: false, forced_rest_weeks: 0, assignment_work_id: null, last_participation: null, temporary_contract: null,
})

const endedWork = (): V4WorkRecord => ({
  id: 'work_01', ip_id: null, offer_id: 'offer_01', name: '星海邮差', source: 'publisher', genre: 'sf', scale: 'tv',
  mode: 'contract', investment_percent: 0, start_week: 0, end_week: 26, end_reason: 'completed', status: 'DELIVERED', forced: false,
  gate_completion_permille: 1000, aborted_week: null, penalty_paid: 0,
  quality: { dims: { story: 70, direction: 70, drawing: 70, animation: 70, art: 70, sound: 70 }, mean: 70 },
  quality_score: 70, rating: 'B', commercial_revenue: 100, bd_gross: 100, bd_revenue: 100, committee_pool: 0,
  investor_share: 0, company_received: 100,
  finance_summary: {
    contract_received: 1000, contract_refund: 0, investment_paid: 0, commercial_share: 100, bd_revenue: 100, success_reward: 0,
    penalty: 0, costs: { production: 900 }, total_costs: 900, profit: 200,
  },
  channel_breakdown: [{
    window: 'bd_dvd', potential: 100, quality_factor: 760, heat_factor: 1100, reputation_factor: 800,
    tv_multiplier: 1000, agency_fee_permille: 0, gross: 100, net: 100, revenue: 100, company_received: 100, owner: 'company',
  }],
  episodes: [{ id: 'ep01', quality: { dims: { story: 70, direction: 70, drawing: 70, animation: 70, art: 70, sound: 70 }, mean: 70 } }],
  team: [{
    id: 'staff_01', name: '测试员工', role: 'director', employment: 'core', is_supervisor: true,
    abilities: { planning: 60, direction: 65, original_art: 55, animation: 50, photography: 45, sound: 45, coordination: 70 },
  }],
  outsourcing_summary: { contracts: 0, failed: 0, points: 0, spend: 0 },
  rules_status: 'placeholder',
})

const endedResult = (): V4CompanyResult => ({
  reason: 'voluntary', weeks: 26, final_funds: 1800000, net_cash_change: -200000, total_projects: 1,
  best_work_id: 'work_01', rating: 'B',
  overall: {
    score: 41, max_score: 70, quality: 14, finance: 9, influence: 11, team: 7,
    base_ending: 'B', achievement_promotions: 1, ending: 'A', evaluation_model: { id: 'm5_company_v1', status: 'candidate' },
  },
  commercial: { completed_projects: 1, unfinished_projects: 0, gross_revenue: 100, company_revenue: 100, project_profit: 200 },
  reputation: 10000,
  team: {
    core_staff_count: 1, temporary_staff_count: 0, average_ability: 60, current_experience: 40,
    revealed_potential_dimensions: 1, maxed_dimensions: 0,
    core_members: [{
      id: 'staff_01', name: '测试员工', role: 'director',
      abilities: { planning: 60, direction: 60, original_art: 60, animation: 60, photography: 60, sound: 60, coordination: 60 },
      experience: { planning: 0, direction: 40, original_art: 0, animation: 0, photography: 0, sound: 0, coordination: 0 },
      revealed_potential: { planning: false, direction: true, original_art: false, animation: false, photography: false, sound: false, coordination: false },
      maxed_dimensions: [], representative_work_id: 'work_01', works: ['work_01'],
    }],
  },
  best_work: { id: 'work_01', name: '星海邮差', rating: 'B', quality_score: 70, team: endedWork().team },
  evaluations: [
    { code: 'industry_influence', label: '声望达到 T5 及以上', polarity: 'positive' },
    { code: 'team_growth', label: '核心团队仍有成长积累', polarity: 'positive' },
    { code: 'cash_burn', label: '公司现金净流出', polarity: 'negative' },
  ],
  highlights: ['最佳作品：星海邮差（B）'], negatives: ['公司现金净流出'],
})

const commercialRecords = (): V4CommercialRecords => ({
  as_of_week: 26,
  records: [
    {
      work_id: 'work_01', name: '星海邮差', mode: 'contract', start_week: 0, end_week: 26,
      end_reason: 'completed', forced: false, completed: true, gross_revenue: 100, company_revenue: 50, project_profit: 200,
      cumulative_gross_revenue: 100, cumulative_company_revenue: 50, cumulative_project_profit: 200,
    },
    {
      work_id: 'work_02', name: '未完成企划', mode: 'committee', start_week: 7, end_week: 20,
      end_reason: 'deadline', forced: true, completed: false, gross_revenue: 20, company_revenue: 5, project_profit: -30,
      cumulative_gross_revenue: 120, cumulative_company_revenue: 55, cumulative_project_profit: 170,
    },
  ],
  totals: { total_projects: 2, completed_projects: 1, unfinished_projects: 1, gross_revenue: 120, company_revenue: 55, project_profit: 170 },
  net_cash_change: -200000,
})

beforeEach(() => {
  mocks.store.game = null
  mocks.store.lastReport = null
  mocks.store.busy = false
  mocks.store.error = null
  mocks.store.notice = null
  mocks.store.saveConflict = false
  mocks.store.command.mockReset().mockResolvedValue(true)
  mocks.store.save.mockReset().mockResolvedValue(undefined)
  mocks.store.load.mockReset().mockResolvedValue(undefined)
  mocks.previewNextWeekV4.mockReset().mockImplementation(async (state: V4GameState) => ({
    week: state.company.week, next_week: state.company.week + 1, basis: '按当前进度预演，实际以周结算为准',
    cash: { balance: state.finance.balance, due_next_week: 0, sufficient: true, shortfall: 0, runway_band: 'no_burn', drivers: [] },
    staff_fatigue: [],
    works: [],
  }))
  mocks.commercialRecordsV4.mockReset().mockImplementation(async (state: V4GameState) => ({
    as_of_week: state.company.week, records: [],
    totals: { total_projects: 0, completed_projects: 0, unfinished_projects: 0, gross_revenue: 0, company_revenue: 0, project_profit: 0 },
    net_cash_change: state.finance.balance - state.finance.opening_funds,
  }))
})

it('未开局不隐式初始化，显式新开与读取可用', async () => {
  const user = userEvent.setup()
  render(<V4Workbench />)
  expect(mocks.store.start).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '开始新经营' }))
  await user.click(screen.getByRole('button', { name: '读取本地存档' }))
  expect(mocks.store.start).toHaveBeenCalledOnce()
  expect(mocks.store.load).toHaveBeenCalledOnce()
})

it('普通市场企划以承制模式提交真实 start_work 参数', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  render(<V4Workbench />)
  await user.click(screen.getAllByRole('button', { name: '审阅企划' })[0])
  await user.click(screen.getByRole('button', { name: '确认立项' }))
  expect(mocks.store.command).toHaveBeenCalledWith('start_work', { offer_id: 'offer_01', mode: 'contract' })
  expect(screen.getByRole('heading', { name: '制作与外包' })).toBeInTheDocument()
})

it('声望卡展示档位、下一档、临时能力区间与弹性工位用量', () => {
  const state = game()
  state.company.reputation = 250
  state.staff = [1, 2].map((index) => ({
    ...staff(), id: `temp_0${index}`, role: 'animator', employment: 'temporary', assignment_work_id: null, temporary_contract: null,
  }))
  mocks.store.game = state
  const view = render(<V4Workbench />)
  expect(screen.getByText('T2 · 新锐工作室')).toBeInTheDocument()
  expect(screen.getByText('距 T3 350')).toBeInTheDocument()
  expect(screen.getByText('临时候选能力 56–65 · 弹性工位 2/2')).toBeInTheDocument()

  view.unmount()
  const peak = game()
  peak.company.reputation = 1_000_001
  mocks.store.game = peak
  render(<V4Workbench />)
  expect(screen.getByText('T7 · 国民级 / 殿堂级传奇')).toBeInTheDocument()
  expect(screen.getByText('1M 为巅峰标杆，仍可增长')).toBeInTheDocument()
  expect(screen.getByText('临时候选能力 66–74 · 弹性工位 0/4')).toBeInTheDocument()
})

it('委员会立项保留公司投资比例并提交去重后的成员', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  render(<V4Workbench />)
  await user.click(screen.getAllByRole('button', { name: '审阅企划' })[0])
  await user.selectOptions(screen.getByLabelText('合作模式'), 'committee')
  await user.selectOptions(screen.getByLabelText('公司投资比例'), '60')
  await user.click(screen.getByRole('checkbox', { name: /海流配信/ }))
  await user.click(screen.getByRole('button', { name: '确认立项' }))
  expect(mocks.store.command).toHaveBeenCalledWith('start_work', {
    offer_id: 'offer_01', mode: 'committee', percent: 60, committee_partner_ids: ['partner_tv'],
  })
})

it('切换企划恢复默认合作模式，不沿用上一次委员会投资选择', async () => {
  const user = userEvent.setup()
  const state = game()
  state.market.slots.push({ ...state.market.slots[0], id: 'offer_02', name: '第二份企划' })
  mocks.store.game = state
  render(<V4Workbench />)
  const reviews = screen.getAllByRole('button', { name: '审阅企划' })
  await user.click(reviews[0])
  await user.selectOptions(screen.getByLabelText('合作模式'), 'committee')
  await user.click(reviews[1])
  expect(screen.getByLabelText('合作模式')).toHaveValue('contract')
})

it('未查看事件阻塞推进且须先查看，覆盖存档必须显式确认', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  mocks.store.game.events.pending.push({
    event_id: 'schedule_slip', name: '进度滑坡', work_id: 'work_01', triggered_week: 0,
    expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false, options: [],
    timeout_option_id: '', escalated: false, escalation: null,
  })
  mocks.store.saveConflict = true
  mocks.store.notice = '此浏览器已有存档，覆盖后旧存档不可恢复。'
  const view = render(<V4Workbench />)
  expect(screen.getByTestId('advance-week')).toBeDisabled()
  await user.click(screen.getByRole('button', { name: '确认覆盖本地存档' }))
  expect(mocks.store.save).toHaveBeenCalledWith(true)
  view.unmount()
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '制作与外包' }))
  expect(screen.getByRole('heading', { name: '进度滑坡' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '查看事件' }))
  expect(mocks.store.command).toHaveBeenCalledWith('view_event', { work_id: 'work_01', event_id: 'schedule_slip' })
})

it('已查看事件不再阻塞推进，现金不足的选项不可点击', async () => {
  const user = userEvent.setup()
  const state = game()
  state.finance.balance = 100
  state.events.pending.push({
    event_id: 'supplier_dunning', name: '外包催款', work_id: 'work_01', triggered_week: 0,
    expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: true,
    options: [{ id: 'settle', label: '先结清尾款', kind: 'abandon', risk_hint: '现金更紧', cost: 300000, effects: [], vendor_request: null }],
    timeout_option_id: '', escalated: false, escalation: null,
  })
  mocks.store.game = state
  render(<V4Workbench />)
  expect(screen.getByTestId('advance-week')).toBeEnabled()
  await user.click(screen.getByRole('button', { name: '制作与外包' }))
  expect(screen.getByRole('button', { name: /先结清尾款/ })).toBeDisabled()
  expect(screen.getByText(/当前现金不足以支付任何选项/)).toBeInTheDocument()
})

it('读取存档替换当前进度前必须确认且可以取消', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '读取存档' }))
  expect(mocks.store.load).not.toHaveBeenCalled()
  expect(screen.getByText(/读取存档会替换当前经营进度/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '取消读取' }))
  expect(screen.queryByText(/读取存档会替换当前经营进度/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '读取存档' }))
  await user.click(screen.getByRole('button', { name: '确认读取并替换' }))
  expect(mocks.store.load).toHaveBeenCalledOnce()
})

it('核心与临时候选分区展示，并分别调用 hire_core 与 hire_temporary', async () => {
  const user = userEvent.setup()
  const state = game()
  state.works = [{
    id: 'work_01', status: 'producing', mode: 'contract', offer: { name: '星海邮差', blueprint_id: 'tv_standard' },
    opened_week: 0, deadline_week: 26, supervisor_staff_id: null,
    plan: { intensity: 'standard', focus: 'quality', outsourcing: 'none', overtime: false },
    common: { id: 'work_01.common', items: [] }, episodes: [],
  } as unknown as V4Project]
  state.recruitment.pool.push({ staff: candidateStaff('core_01', '核心候选'), origin: 'regular', expires_week: null })
  state.temporary_candidates.push({ staff: candidateStaff('temporary_01', '临时专员', 'temporary'), origin: 'temporary', expires_week: null })
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  const corePanel = screen.getByRole('region', { name: '核心招聘' })
  const temporaryPanel = screen.getByRole('region', { name: '临时候选' })
  expect(within(corePanel).getByText('核心候选')).toBeInTheDocument()
  expect(within(corePanel).queryByText('临时专员')).not.toBeInTheDocument()
  expect(within(temporaryPanel).getByText('临时专员')).toBeInTheDocument()
  expect(within(temporaryPanel).queryByText('核心候选')).not.toBeInTheDocument()

  await user.click(within(corePanel).getByRole('button', { name: '签约核心' }))
  expect(mocks.store.command).toHaveBeenCalledWith('hire_core', { staff_id: 'core_01' })
  await user.click(within(temporaryPanel).getByRole('button', { name: /签约临时/ }))
  expect(mocks.store.command).toHaveBeenCalledWith('hire_temporary', { work_id: 'work_01', candidate_id: 'temporary_01' })
})

it('临时候选独立空态，无在制项目时禁止签约', async () => {
  const user = userEvent.setup()
  const state = game()
  state.temporary_candidates.push({ staff: candidateStaff('temporary_01', '临时专员', 'temporary'), origin: 'temporary', expires_week: null })
  mocks.store.game = state
  const view = render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  const temporaryPanel = screen.getByRole('region', { name: '临时候选' })
  expect(within(temporaryPanel).getByRole('button', { name: /签约临时/ })).toBeDisabled()
  expect(within(temporaryPanel).getByText('需先在制项目')).toBeInTheDocument()

  state.temporary_candidates = []
  view.rerender(<V4Workbench />)
  expect(within(screen.getByRole('region', { name: '临时候选' })).getByText('暂无临时候选。核心会从独立供给源补充。')).toBeInTheDocument()
})

it('工作项展示参与员工，便于追溯主责与协力', async () => {
  const user = userEvent.setup()
  const state = game()
  state.staff = [staff()]
  state.works = [{
    id: 'work_01', status: 'producing', mode: 'contract', offer: { name: '星海邮差', blueprint_id: 'tv_standard' },
    opened_week: 0, deadline_week: 26, supervisor_staff_id: null,
    plan: { intensity: 'standard', focus: 'quality', outsourcing: 'none', overtime: false },
    common: {
      id: 'work_01.common',
      items: [{
        id: 'work_01.common.character_design', key: 'character_design', ability: 'original_art',
        work_total: 100, work_done: 40, deliver_at: 900, deps: [], is_gate: false, contributors: ['staff_01'],
      }],
    },
    episodes: [],
  } as unknown as V4Project]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  expect(screen.getByText(/参与：测试员工/)).toBeInTheDocument()
})

it('制作中项目可中止且必须二次确认', async () => {
  const user = userEvent.setup()
  const state = game()
  state.works = [{
    id: 'work_01', status: 'producing', mode: 'contract', offer: { name: '星海邮差', blueprint_id: 'tv_standard' },
    opened_week: 0, deadline_week: 26, supervisor_staff_id: null,
    plan: { intensity: 'standard', focus: 'quality', outsourcing: 'none', overtime: false },
    common: { id: 'work_01.common', items: [] }, episodes: [],
  } as unknown as V4Project]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  await user.click(screen.getByRole('button', { name: '中止项目' }))
  expect(mocks.store.command).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '取消中止' }))
  await user.click(screen.getByRole('button', { name: '中止项目' }))
  await user.click(screen.getByRole('button', { name: '确认中止' }))
  expect(mocks.store.command).toHaveBeenCalledWith('abort_work', { work_id: 'work_01' })
})

it('本周结算面板展示六类支出（含专项打磨）、制作点数与外包结果', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 1
  mocks.store.game = state
  mocks.store.lastReport = {
    week: 0,
    staff: [],
    funds: {
      delta: -1096000,
      balance: 8954000,
      costs: { salary: 786000, temporary: 120000, operations: 200000, production: 60000, overtime: 30000, polish: 50000 },
    },
    works: [{ work_id: 'work_01', total_points: 265, quality: { mean: 4 }, items: [] }],
    outsourcing: [{ id: 'outsource_01', result: 'delay', points: 0 }],
  }
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '公司账本' }))
  const receipt = screen.getByTestId('week-receipt')
  expect(within(receipt).getByRole('heading', { name: '本周结算' })).toBeInTheDocument()
  expect(within(receipt).getByText('-¥1,096,000')).toBeInTheDocument()
  expect(within(receipt).getByText('¥786,000')).toBeInTheDocument()
  expect(within(receipt).getByText('临时员工')).toBeInTheDocument()
  expect(within(receipt).getByText('¥120,000')).toBeInTheDocument()
  expect(within(receipt).getByText('¥30,000')).toBeInTheDocument()
  expect(within(receipt).getByText('专项打磨')).toBeInTheDocument()
  expect(within(receipt).getByText('¥50,000')).toBeInTheDocument()
  expect(within(receipt).getByText('265 点 · 质量 4')).toBeInTheDocument()
  expect(within(receipt).getByText(/延误/)).toBeInTheDocument()
})

it('员工成长面板展示经验、升级与潜力揭示，未揭示上限保持隐藏', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 1
  state.staff = [staff()]
  mocks.store.game = state
  mocks.store.lastReport = {
    week: 0,
    staff: [{
      staff_id: 'staff_01', produced: 80, fatigue: 8, morale: 78, overtime: false,
      growth: { experience_gain: { planning: 10 }, ability_gain: { planning: 1 }, potential_revealed: ['direction'] },
    }],
  }
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '员工成长' }))
  expect(screen.getByRole('heading', { name: '员工成长' })).toBeInTheDocument()
  expect(screen.getByText('最近推进回执 · 结算周 W000')).toBeInTheDocument()
  const card = screen.getByRole('heading', { name: '测试员工' }).closest('article')!
  expect(within(card).getByText('30')).toBeInTheDocument()
  expect(within(card).getByText(/经验 1/)).toBeInTheDocument()
  expect(within(card).getByText(/EXP \+1/)).toBeInTheDocument()
  expect(within(card).getByText(/能力 \+1/)).toBeInTheDocument()
  expect(within(card).getByText('潜力揭示')).toBeInTheDocument()
  expect(within(card).getByText(/40 \/ 60/)).toBeInTheDocument()
  expect(within(card).getByLabelText('测试员工 演出 潜力进度')).toBeInTheDocument()
  expect(within(card).queryByLabelText('测试员工 企划 潜力进度')).not.toBeInTheDocument()
  expect(within(card).getAllByText(/潜力未揭示/).length).toBeGreaterThan(0)
  expect(within(card).queryByText('30 / 50')).not.toBeInTheDocument()
})

it('经营总结区分综合结局与作品评级，并展示商业、评价和员工终局快照', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.status = 'ended'
  state.company.week = 26
  state.company.reputation = 10000
  state.finance.balance = 1800000
  const member = staff()
  for (const ability of Object.keys(member.abilities) as (keyof V4Staff['abilities'])[]) member.abilities[ability] = 60
  state.staff = [member]
  state.archive = { works: [endedWork()], series: [], company_result: endedResult() }
  const snapshot = state.archive.company_result!.team.core_members[0]
  snapshot.maxed_dimensions = ['planning', 'direction']
  state.archive.company_result!.team.maxed_dimensions = 2
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  const report = screen.getByRole('region', { name: '公司经营总结' })
  expect(within(report).getByTestId('company-ending')).toHaveTextContent('A')
  expect(within(report).getByTestId('portfolio-rating')).toHaveTextContent('B')
  expect(within(report).getByText('m5_company_v1 · candidate')).toBeInTheDocument()
  expect(within(report).getByText('质量 20＋财务 20＋影响 15＋团队 15，满分 70。权重、门槛与成就倍率尚未冻结，不代表经济平衡验收。')).toBeInTheDocument()
  expect(within(report).getByText(/仅成就评价按候选模型跨档，风险评价不直接降档/)).toBeInTheDocument()
  expect(within(report).getByText('¥1,800,000')).toBeInTheDocument()
  expect(within(report).getAllByText('¥100').length).toBeGreaterThanOrEqual(2)
  expect(within(report).getByText('¥200')).toBeInTheDocument()
  expect(within(report).getByText('当时团队')).toBeInTheDocument()
  const bestTeam = within(report).getByRole('table', { name: '星海邮差 · 最佳作品团队快照' })
  expect(within(bestTeam).getByText('核心')).toBeInTheDocument()
  expect(within(bestTeam).getByText('是')).toBeInTheDocument()
  expect(within(bestTeam).getByText('65')).toBeInTheDocument()
  expect(within(report).getByText('声望达到 T5 及以上')).toBeInTheDocument()
  expect(within(report).getByText('公司现金净流出')).toBeInTheDocument()
  expect(within(report).getByText('代表作：星海邮差')).toBeInTheDocument()
  expect(within(report).getByText('参与作品：星海邮差')).toBeInTheDocument()
  expect(within(report).getByText(/当前等级经验仅是升级阈值内的进度总和/)).toBeInTheDocument()
  expect(within(report).getByLabelText('测试员工 演出 终局能力')).toBeInTheDocument()
  expect(within(report).queryByLabelText('测试员工 企划 终局能力')).not.toBeInTheDocument()
  expect(within(report).getByText('触顶维度').nextElementSibling).toHaveTextContent('1')
  const card = within(report).getByRole('heading', { name: '测试员工' }).closest('article')!
  const hiddenRow = within(card).getByText('企划').closest<HTMLElement>('.v4-ability-row')!
  expect(hiddenRow).not.toHaveClass('is-maxed')
  expect(within(hiddenRow).queryByText('60 MAX')).not.toBeInTheDocument()
  expect(within(card).getAllByText('60 MAX')).toHaveLength(1)
})

it('长期商业记录空档查询只读展示，不新增玩家命令', async () => {
  const user = userEvent.setup()
  const state = game()
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  expect(await screen.findByText('尚无 Archive 记录；空档查询不会改变经营状态。')).toBeInTheDocument()
  expect(mocks.commercialRecordsV4).toHaveBeenCalledWith(state)
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('长期商业记录按 Archive 顺序展示逐作品与累计金额', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 26
  mocks.store.game = state
  mocks.commercialRecordsV4.mockResolvedValue(commercialRecords())
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  const table = await screen.findByTestId('commercial-records-timeline')
  const rows = within(table).getAllByRole('row')
  expect(rows).toHaveLength(3)
  expect(rows[1]).toHaveTextContent('星海邮差')
  expect(rows[1]).toHaveTextContent('¥100')
  expect(rows[2]).toHaveTextContent('未完成企划')
  expect(rows[2]).toHaveTextContent('强制')
  expect(rows[2]).toHaveTextContent('¥120')
  expect(screen.getByTestId('commercial-records-totals')).toHaveTextContent('累计公司商业所得')
  expect(screen.getByTestId('commercial-records-totals')).toHaveTextContent('¥55')
  expect(screen.getByTestId('commercial-records-totals')).toHaveTextContent('¥170')
  expect(screen.getByTestId('commercial-records-totals')).toHaveTextContent('¥-200,000')
  expect(screen.getByText(/公司所得不含成功奖励/)).toBeInTheDocument()
})

it('Archive 团队表展示交付能力与监督标记，并兼容旧档缺字段', async () => {
  const user = userEvent.setup()
  const state = game()
  const legacy = {
    ...endedWork(), id: 'work_legacy', name: '旧档作品',
    team: [{ id: 'staff_old', name: '旧档员工', role: 'animator' as const }],
  }
  state.archive = { works: [endedWork(), legacy], series: [], company_result: null }
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  const current = screen.getByRole('table', { name: '星海邮差 · 交付时团队快照' })
  expect(within(current).getByText('核心')).toBeInTheDocument()
  expect(within(current).getByText('是')).toBeInTheDocument()
  expect(within(current).getByText('65')).toBeInTheDocument()
  const old = screen.getByRole('table', { name: '旧档作品 · 交付时团队快照' })
  expect(within(old).getAllByText('旧档未记录')).toHaveLength(2)
  expect(within(old).getAllByText('—')).toHaveLength(7)
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('系列谱系空态只读展示，不新增玩家命令', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  expect(screen.getByTestId('series-panel')).toHaveTextContent('尚无已交付 IP 系列。无 IP 或已中止作品不会进入系列。')
  expect(screen.queryAllByTestId('series-card')).toHaveLength(0)
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('系列谱系按 IP 展示同系列作品、冻结标题与商业归因，不合并同名或中止作品', async () => {
  const user = userEvent.setup()
  const state = game()
  const first = { ...endedWork(), ip_id: 'ip_a' }
  const second = {
    ...endedWork(), id: 'work_02', ip_id: 'ip_a', name: '星海邮差 续篇', end_week: 52, rating: 'A' as const, quality_score: 80,
    finance_summary: { ...endedWork().finance_summary, commercial_share: 150, profit: 300 },
  }
  const otherIp = { ...endedWork(), id: 'work_03', ip_id: 'ip_b', end_week: 30 }
  const aborted = { ...endedWork(), id: 'work_04', ip_id: 'ip_a', name: '中止篇', end_week: 40, end_reason: 'aborted' as const, status: 'ABORTED' as const, aborted_week: 40 }
  state.archive = {
    works: [first, second, otherIp, aborted],
    series: [
      { ip_id: 'ip_a', title: '星海邮差', works: ['work_01', 'work_02'], last_week: 52 },
      { ip_id: 'ip_b', title: '星海邮差', works: ['work_03'], last_week: 30 },
    ],
    company_result: null,
  }
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  const cards = screen.getAllByTestId('series-card')
  expect(cards).toHaveLength(2)
  expect(cards[0]).toHaveTextContent('ip_a')
  expect(cards[0]).toHaveTextContent('2 部 · 最后交付 W52')
  expect(within(cards[0]).getAllByRole('row')).toHaveLength(3)
  expect(within(cards[0]).getAllByRole('row')[1]).toHaveTextContent('星海邮差')
  expect(within(cards[0]).getAllByRole('row')[1]).toHaveTextContent('W26')
  expect(within(cards[0]).getAllByRole('row')[1]).toHaveTextContent('¥100')
  expect(within(cards[0]).getAllByRole('row')[2]).toHaveTextContent('星海邮差 续篇')
  expect(within(cards[0]).getAllByRole('row')[2]).toHaveTextContent('W52')
  expect(within(cards[0]).getAllByRole('row')[2]).toHaveTextContent('A')
  expect(within(cards[0]).getAllByRole('row')[2]).toHaveTextContent('¥150')
  expect(cards[1]).toHaveTextContent('ip_b')
  expect(cards[1]).toHaveTextContent('1 部 · 最后交付 W30')
  expect(within(cards[1]).getAllByRole('row')).toHaveLength(2)
  expect(within(screen.getByTestId('series-panel')).queryByText('中止篇')).not.toBeInTheDocument()
  expect(screen.getByText(/不按标题猜测续作/)).toBeInTheDocument()
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('长期商业记录查询失败时显示独立错误且不写入状态', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  mocks.commercialRecordsV4.mockRejectedValue(new Error('规则核心返回了无效长期商业记录。'))
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('长期商业记录不可用：规则核心返回了无效长期商业记录。')
  expect(screen.queryByTestId('commercial-records-totals')).not.toBeInTheDocument()
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('员工成长面板说明临时员工不进入长期成长', async () => {
  const user = userEvent.setup()
  const state = game()
  const member = staff()
  member.employment = 'temporary'
  state.staff = [member]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '员工成长' }))
  expect(screen.getByText('尚无周结算回执')).toBeInTheDocument()
  expect(screen.getByText('临时员工不进入长期成长，结项后退出名册。')).toBeInTheDocument()
})

const producingWork = (): V4Project => ({
  id: 'work_01', status: 'producing', mode: 'contract', offer: { name: '星海邮差', blueprint_id: 'tv_standard' },
  opened_week: 0, deadline_week: 26, supervisor_staff_id: null,
  plan: { intensity: 'standard', focus: 'quality', outsourcing: 'gap_fill', overtime: false },
  common: {
    id: 'work_01.common',
    items: [{
      id: 'work_01.common.character_design', key: 'character_design', ability: 'original_art', outsourceable: true,
      work_total: 100, work_done: 40, deliver_at: 900, deps: [], is_gate: false, contributors: [],
    }],
  },
  episodes: [],
} as unknown as V4Project)

it('本周结算回执展示工作项明细、自动外包签约、交付结算与到期事件', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 1
  state.works = [producingWork()]
  state.suppliers = [{
    id: 'supplier_genga', name: '东云作画', specialties: ['original_art'], capacity_per_week: 600,
    speed: 30, quality: 72, reliability: 90, price_per_unit: 4200, unlocked_week: 0,
  }]
  mocks.store.game = state
  mocks.store.lastReport = {
    week: 0,
    staff: [{
      staff_id: 'staff_01', produced: 45, fatigue: 12, morale: 76, overtime: true,
      growth: { experience_gain: { original_art: 5 }, ability_gain: {}, potential_revealed: [] },
    }],
    funds: { delta: -252000, balance: 1748000, costs: { salary: 0, temporary: 0, operations: 0, production: 0, overtime: 0 } },
    works: [{ work_id: 'work_01', total_points: 45, quality: { mean: 5 }, items: [{ item_id: 'work_01.common.character_design', points: 45, quality_gain: 2 }] }],
    outsourcing: [],
    outsourcing_plan: [{
      work_id: 'work_01', item_id: 'work_01.common.character_design', strategy: 'gap_fill',
      supplier_id: 'supplier_genga', contract_id: 'contract_01', work_total: 60, weekly_cap: 20, fee_total: 252000,
    }],
    settlements: [{
      work_id: 'work_01', end_reason: 'deadline', forced: true, rating: 'C',
      commercial_revenue: 500000, penalty: 30000, net_received: 470000,
    }],
    events: { expired: [{ work_id: 'work_01', event_id: 'event_01', option_id: 'option_01', automatic: true }] },
  }
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '公司账本' }))
  const items = within(screen.getByTestId('week-receipt-items'))
  expect(items.getByText('公共制作')).toBeInTheDocument()
  expect(items.getByText('character_design')).toBeInTheDocument()
  expect(items.getByText('+45')).toBeInTheDocument()
  expect(items.getByText('+2')).toBeInTheDocument()
  const plan = within(screen.getByTestId('week-receipt-auto-outsourcing'))
  expect(plan.getByText('补缺')).toBeInTheDocument()
  expect(plan.getByText('东云作画')).toBeInTheDocument()
  expect(plan.getByText('¥252,000')).toBeInTheDocument()
  const staffLine = within(screen.getByTestId('week-receipt-staff'))
  expect(staffLine.getByText('45 点')).toBeInTheDocument()
  expect(staffLine.getByText('是')).toBeInTheDocument()
  expect(staffLine.getByText(/经验 \+0.5/)).toBeInTheDocument()
  const settlements = within(screen.getByTestId('week-receipt-settlements'))
  expect(settlements.getByText('到期强制交付 · 强制')).toBeInTheDocument()
  expect(settlements.getByText('¥30,000')).toBeInTheDocument()
  expect(settlements.getByText('¥470,000')).toBeInTheDocument()
  expect(within(screen.getByTestId('week-receipt-expired')).getByText('event_01')).toBeInTheDocument()
  expect(within(screen.getByTestId('week-receipt-expired')).getByText('option_01')).toBeInTheDocument()
})

it('破产预检失败的回执显式展示缺口，不伪装成普通周', async () => {
  const user = userEvent.setup()
  mocks.store.game = game()
  mocks.store.lastReport = {
    week: 0,
    staff: [],
    bankrupt: true,
    gap: 120000,
    funds: { delta: 0, balance: 30000, costs: { salary: 0, temporary: 0, operations: 0, production: 0, overtime: 0 } },
    works: [],
    outsourcing: [],
  }
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '公司账本' }))
  const gap = within(screen.getByTestId('week-receipt-gap'))
  expect(gap.getByText(/缺口 ¥120,000/)).toBeInTheDocument()
  expect(gap.getByText(/不记账、不生产/)).toBeInTheDocument()
})

it('外包签约展示供应商目录的速度、质量、可靠性与单价', async () => {
  const user = userEvent.setup()
  const state = game()
  state.works = [producingWork()]
  state.suppliers = [{
    id: 'supplier_genga', name: '东云作画', specialties: ['original_art'], capacity_per_week: 600,
    speed: 30, quality: 72, reliability: 90, price_per_unit: 4200, unlocked_week: 0,
  }]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  expect(screen.getByTestId('supplier-profile')).toHaveTextContent('速度 30 · 质量 72 · 可靠性 90 · 单价 ¥4,200/点')
})

it('交付结算使用 Archive 作品名，不因作品移出在制列表退化成 id', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 26
  state.archive.works = [endedWork()]
  mocks.store.game = state
  mocks.store.lastReport = {
    week: 26,
    staff: [],
    funds: { delta: 470000, balance: 2470000, costs: {} },
    works: [],
    outsourcing: [],
    settlements: [{
      work_id: 'work_01', end_reason: 'completed', forced: false, rating: 'B',
      commercial_revenue: 500000, penalty: 0, net_received: 470000,
    }],
  }
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '公司账本' }))
  const table = within(screen.getByTestId('week-receipt-settlements'))
  expect(table.getByText('星海邮差')).toBeInTheDocument()
  expect(table.queryByText('work_01')).not.toBeInTheDocument()
})


it('下周安排预览展示核心分派、点数与流转原因，且不发出命令', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 3
  state.works = [producingWork()]
  mocks.store.game = state
  mocks.previewNextWeekV4.mockResolvedValue({
    week: 3,
    next_week: 4,
    basis: '按当前进度预演，实际以周结算为准',
    cash: { balance: 2000000, due_next_week: 0, sufficient: true, shortfall: 0, runway_band: 'no_burn' as const, drivers: [] },
    staff_fatigue: [],
    works: [{
      work_id: 'work_01', title: '星海邮差', overtime: false, supervisor_switch: false, team_capacity_permille: 1000, synergy_permille: 150,
      outsourcing: {
        strategy: 'gap_fill', remaining_weeks: 7, staffed: true, gap_total: 30,
        items: [{ item_id: 'work_01.common.character_design', item_key: 'character_design', episode_id: '',
          episode_index: 0, stage: '', ability: 'original_art', remaining: 120, inhouse_points: 45,
          committed_per_week: 0, demand_per_week: 75, gap: 30 }],
      },
      assignments: [{
        staff_id: 'staff_01', staff_name: '测试员工', item_id: 'work_01.common.character_design',
        item_key: 'character_design', episode_id: '', episode_index: 0, stage: '', ability: 'original_art',
        points: 45, reason: '跨集同岗', priority: '未达门槛',
      }],
    }],
  })
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  const panel = screen.getByTestId('week-preview')
  expect(await within(panel).findByText('跨集同岗')).toBeInTheDocument()
  expect(within(panel).getByText('测试员工')).toBeInTheDocument()
  expect(within(within(panel).getByTestId('week-preview-table')).getByText('45')).toBeInTheDocument()
  expect(within(panel).getByText(/预演 W4/)).toBeInTheDocument()
  expect(within(panel).getByText(/团队默契 15%/)).toBeInTheDocument()
  const gap = within(panel).getByTestId('week-preview-gap')
  expect(within(gap).getByText(/外包方针 补缺 · 剩余 7 周/)).toBeInTheDocument()
  expect(within(gap).getByTestId('week-preview-impact')).toHaveTextContent('进度偏紧')
  expect(within(within(gap).getByTestId('week-preview-gap-detail')).getByText('75')).toBeInTheDocument()
  expect(within(within(gap).getByTestId('week-preview-gap-detail')).getByText('30')).toBeInTheDocument()
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('产能缺口在未启用外包时给出口径说明，不伪造缺口表', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 3
  state.works = [producingWork()]
  mocks.store.game = state
  mocks.previewNextWeekV4.mockResolvedValue({
    week: 3, next_week: 4, basis: '按当前进度预演，实际以周结算为准',
    cash: { balance: 2000000, due_next_week: 0, sufficient: true, shortfall: 0, runway_band: 'no_burn' as const, drivers: [] },
    staff_fatigue: [],
    works: [{
      work_id: 'work_01', title: '星海邮差', overtime: false, supervisor_switch: false,
      team_capacity_permille: 1000, synergy_permille: 0,
      outsourcing: { strategy: 'none', remaining_weeks: 7, staffed: true, gap_total: 0, items: [] },
      assignments: [],
    }],
  })
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  const gap = await screen.findByTestId('week-preview-gap')
  expect(within(gap).getByText(/外包方针为「不外包」/)).toBeInTheDocument()
  expect(within(gap).queryByTestId('week-preview-gap-table')).not.toBeInTheDocument()
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('下周就绪提示按影响排序，并把现金续航压缩成结论与压力来源', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 3
  state.works = [producingWork()]
  state.events.pending = [{
    event_id: 'ev_01', name: '延期诉求', work_id: 'work_01', triggered_week: 3, expires_week: null,
    cooldown_weeks: 0, once_per_project: false, viewed: false, options: [],
  }]
  mocks.store.game = state
  mocks.previewNextWeekV4.mockResolvedValue({
    week: 3, next_week: 4, basis: '按当前进度预演，实际以周结算为准',
    cash: {
      balance: 100000, due_next_week: 300000, sufficient: false, shortfall: 200000, runway_band: 'under_one',
      drivers: [{ category: 'salary', share: 'dominant' }, { category: 'production', share: 'notable' }],
    },
    staff_fatigue: [],
    works: [],
  })
  render(<V4Workbench />)
  const panel = await screen.findByTestId('readiness')
  const cash = within(panel).getByTestId('readiness-cash')
  expect(cash).toHaveTextContent('不足 1 周')
  expect(cash).toHaveTextContent('缺口 ¥200,000')
  expect(cash).toHaveTextContent('工资 · 制作费')
  const rows = within(within(panel).getByTestId('readiness-list')).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('硬阻塞')
  expect(rows[0]).toHaveTextContent('1 条事件未查看')
  expect(rows[1]).toHaveTextContent('停摆/延期')
  expect(rows[rows.length - 1]).toHaveTextContent('资金')
  expect(rows[rows.length - 1]).toHaveTextContent('下周刚性支出不足')
  await user.click(within(rows[0]).getByRole('button', { name: '前往处理' }))
  expect(screen.getByRole('heading', { name: '制作与外包' })).toBeInTheDocument()
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('外包质量上限按供应商档位与目标质量给出分级说明，不暴露内部封顶值', async () => {
  const user = userEvent.setup()
  const state = game()
  const work = producingWork()
  ;(work.offer as unknown as { target_quality: number }).target_quality = 80
  state.works = [work]
  state.suppliers = [{
    id: 'supplier_genga', name: '东云作画', specialties: ['original_art'], capacity_per_week: 600,
    speed: 30, quality: 72, reliability: 90, price_per_unit: 4200, unlocked_week: 0,
  }]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))
  expect(screen.getByTestId('supplier-quality-note')).toHaveTextContent('低于本作目标质量')
  expect(screen.getByTestId('supplier-quality-note')).not.toHaveTextContent('700')
})

it('电影企划与周回执以整片和前期准备展示，不显示第 1 集', async () => {
  const user = userEvent.setup()
  const state = game()
  state.market.slots = [{ ...offer, scale: 'movie', blueprint_id: 'movie_small', episode_count: 1 }]
  const work = producingWork()
  work.offer = { ...work.offer, scale: 'movie', blueprint_id: 'movie_small', episode_count: 1 }
  work.episodes = [{
    id: 'ep01', index: 1,
    stages: [{ key: 'content_design', items: [{ id: 'work_01.ep01.script', key: 'script' }] }],
  }] as unknown as V4Project['episodes']
  state.works = [work]
  mocks.store.game = state
  mocks.store.lastReport = {
    week: 0, staff: [],
    funds: { delta: 0, balance: 2000000, costs: {} },
    works: [{ work_id: 'work_01', total_points: 30, quality: { mean: 0 }, items: [
      { item_id: 'work_01.common.character_design', points: 10, quality_gain: 0 },
      { item_id: 'work_01.ep01.script', points: 20, quality_gain: 0 },
    ] }],
    outsourcing: [], outsourcing_plan: [], settlements: [], events: { expired: [] },
  } as unknown as V4WeekReport
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '企划市场' }))
  expect(screen.getByText('科幻 · 剧场版整片 · 26 周')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '公司账本' }))
  const items = within(screen.getByTestId('week-receipt-items'))
  expect(items.getByText('前期准备')).toBeInTheDocument()
  expect(items.getByText(/整片/)).toBeInTheDocument()
  expect(items.queryByText('第 1 集')).not.toBeInTheDocument()
})

it('Archive 作品标注外包覆盖封顶 B 的集数，并给出去向建议', async () => {
  const user = userEvent.setup()
  const state = game()
  const base = endedWork()
  state.archive = {
    works: [{ ...base, episodes: [{ id: 'ep01', quality: base.episodes[0].quality, external_coverage_permille: 820, grade_cap: 'B' }] }],
    series: [], company_result: null,
  }
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  expect(screen.getByTestId('archive-grade-cap')).toHaveTextContent('外包覆盖较高的集数封顶 B')
})

it('电影 Archive 的外包覆盖封顶提示使用整片口径', async () => {
  const user = userEvent.setup()
  const state = game()
  const base = endedWork()
  state.archive = {
    works: [{
      ...base, id: 'work_movie', name: '潮汐灯塔剧场版', scale: 'movie',
      episodes: [{ id: 'ep01', quality: base.episodes[0].quality, external_coverage_permille: 820, grade_cap: 'B' }],
    }],
    series: [], company_result: null,
  }
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  expect(screen.getByTestId('archive-grade-cap')).toHaveTextContent('外包覆盖较高的整片封顶 B')
})

it('员工行提供工作项指派与申请撤回入口，监督岗位不得直接撤空', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 3
  const work = producingWork()
  work.supervisor_staff_id = 'staff_dir'
  state.works = [work]
  state.staff = [
    { ...staff(), id: 'staff_dir', name: '监督甲', assignment_work_id: 'work_01' },
    { ...staff(), id: 'staff_draw', name: '作画乙', assignment_work_id: 'work_01' },
  ]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  const itemSelect = screen.getByLabelText('作画乙 工作项指派')
  expect(within(itemSelect).getByRole('option', { name: '自动流转' })).toHaveValue('')
  await user.selectOptions(itemSelect, 'work_01.common.character_design')
  expect(mocks.store.command).toHaveBeenCalledWith('assign_work_item', {
    staff_id: 'staff_draw', item_id: 'work_01.common.character_design',
  })
  await user.selectOptions(screen.getByLabelText('作画乙 工作项指派'), '')
  expect(mocks.store.command).toHaveBeenLastCalledWith('assign_work_item', { staff_id: 'staff_draw', item_id: null })

  const releaseButtons = screen.getAllByRole('button', { name: '申请撤回' })
  expect(releaseButtons[0]).toBeDisabled()
  expect(screen.getByText('监督岗位需先补位才能调离')).toBeInTheDocument()
  await user.click(releaseButtons[1])
  expect(mocks.store.command).toHaveBeenLastCalledWith('request_release', { staff_id: 'staff_draw' })
})

it('关闭自动流转只提交计划字段，并说明未指派员工本周闲置但工资照发', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 3
  const work = producingWork()
  state.works = [work]
  state.staff = [{ ...staff(), id: 'staff_draw', name: '作画乙', assignment_work_id: 'work_01' }]
  mocks.store.game = state
  mocks.previewNextWeekV4.mockResolvedValue({
    week: 3, next_week: 4, basis: '按当前进度预演，实际以周结算为准',
    cash: { balance: 2000000, due_next_week: 0, sufficient: true, shortfall: 0, runway_band: 'no_burn' as const, drivers: [] },
    staff_fatigue: [],
    works: [{
      work_id: 'work_01', title: '星海邮差', overtime: false, auto_flow: false, polish: false,
      item_locks: [{ staff_id: 'staff_draw', item_id: 'work_01.common.character_design', item_key: 'character_design' }],
      releasable: [],
      supervisor_switch: false, team_capacity_permille: 1000, synergy_permille: 0,
      outsourcing: { strategy: 'gap_fill', remaining_weeks: 7, staffed: true, gap_total: 0, items: [] },
      assignments: [{
        staff_id: 'staff_draw', staff_name: '作画乙', item_id: 'work_01.common.character_design',
        item_key: 'character_design', episode_id: '', episode_index: 0, stage: '', ability: 'original_art',
        points: 45, reason: '人工指派', locked: true, polish: false, polish_preview: null, priority: '未达门槛',
      }],
    }],
  })
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  const autoFlow = screen.getByRole('checkbox', { name: '自动流转' })
  expect(autoFlow).toBeChecked()
  await user.click(autoFlow)
  expect(mocks.store.command).toHaveBeenCalledWith('set_work_plan', {
    work_id: 'work_01',
    plan: { intensity: 'standard', focus: 'quality', outsourcing: 'gap_fill', overtime: false, auto_flow: false },
  })
  const panel = await screen.findByTestId('week-preview-locks')
  expect(panel).toHaveTextContent('人工指派 1 人')
  expect(panel).toHaveTextContent('自动流转已关闭')
  expect(await within(screen.getByTestId('week-preview-table')).findByText('人工指派')).toBeInTheDocument()
})

it('撤回登记与本作品已撤回台账在员工行可见，按钮随之禁用', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 3
  const work = producingWork()
  work.supervisor_staff_id = 'staff_dir'
  work.released_staff_ids = ['staff_third']
  state.works = [work]
  state.staff = [
    { ...staff(), id: 'staff_dir', name: '监督甲', assignment_work_id: 'work_01' },
    { ...staff(), id: 'staff_draw', name: '作画乙', assignment_work_id: 'work_01', release_after_week: 3 },
    { ...staff(), id: 'staff_third', name: '演出丙', assignment_work_id: 'work_01' },
  ]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  expect(screen.getByText('已登记撤回，W3 结算后回到公司空闲')).toBeInTheDocument()
  expect(screen.getByText('本作已撤回过一次，不可再次撤回')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: '申请撤回' }).every((button) => button.hasAttribute('disabled'))).toBe(true)
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('开启专项打磨只提交计划开关，并在预览里区分打磨行与待撤回名单', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 4
  const work = producingWork()
  state.works = [work]
  state.staff = [{ ...staff(), id: 'staff_draw', name: '作画乙', assignment_work_id: 'work_01' }]
  mocks.store.game = state
  mocks.previewNextWeekV4.mockResolvedValue({
    week: 4, next_week: 5, basis: '按当前进度预演，实际以周结算为准',
    cash: { balance: 2000000, due_next_week: 0, sufficient: true, shortfall: 0, runway_band: 'no_burn' as const, drivers: [] },
    staff_fatigue: [],
    works: [{
      work_id: 'work_01', title: '星海邮差', overtime: false, auto_flow: true, polish: true,
      item_locks: [], releasable: [{ staff_id: 'staff_third', staff_name: '演出丙', reason: '本职已完结，可申请撤回' }],
      supervisor_switch: false, team_capacity_permille: 1000, synergy_permille: 0,
      outsourcing: { strategy: 'none', remaining_weeks: 7, staffed: true, gap_total: 0, items: [] },
      assignments: [{
        staff_id: 'staff_draw', staff_name: '作画乙', item_id: 'work_01.common.character_design',
        item_key: 'character_design', episode_id: '', episode_index: 0, stage: '', ability: 'original_art',
        points: 62, reason: '专项打磨', locked: false, priority: '阶段推进', polish: true,
        polish_preview: { eligibility_permille: 1000, points: 62, recovery_milli: 4960, uplift_milli: 0, recovered: false },
      }],
    }],
  })
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  const polishBox = screen.getByRole('checkbox', { name: '专项打磨' })
  expect(polishBox).not.toBeChecked()
  await user.click(polishBox)
  expect(mocks.store.command).toHaveBeenCalledWith('set_work_plan', {
    work_id: 'work_01',
    plan: { intensity: 'standard', focus: 'quality', outsourcing: 'gap_fill', overtime: false, polish: true },
  })

  const table = await within(screen.getByTestId('week-preview-table')).findByText('专项打磨')
  expect(table).toBeInTheDocument()
  const polishRow = screen.getByRole('row', { name: /作画乙/ })
  expect(within(polishRow).getByText('打磨 62')).toBeInTheDocument()
  expect(within(polishRow).getByText(/修复 \+4\.96 分/)).toBeInTheDocument()
  expect(screen.getByTestId('week-preview-releasable')).toHaveTextContent('本职已完结，可申请撤回：演出丙')
})

it('打磨与自动流转同时关闭时给出冲突提示', async () => {
  const user = userEvent.setup()
  const state = game()
  const work = producingWork()
  work.plan.auto_flow = false
  work.plan.polish = true
  state.works = [work]
  state.staff = [{ ...staff(), id: 'staff_draw', name: '作画乙', assignment_work_id: 'work_01' }]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  expect(screen.getByTestId('plan-polish-conflict')).toHaveTextContent('专项打磨暂不会生效')
  expect(screen.getByTestId('plan-polish-note')).toHaveTextContent('真实额外工时')
  expect(mocks.store.command).not.toHaveBeenCalled()
})

it('已完结工作项显示专项打磨账本，监督行提供交接下拉并提交命令 28', async () => {
  const user = userEvent.setup()
  const state = game()
  state.company.week = 6
  const work = producingWork()
  work.supervisor_staff_id = 'staff_dir'
  const finished = work.common.items[0] as unknown as Record<string, unknown>
  finished.work_done = 100
  finished.polish_work_done = 240
  finished.polish_weeks = 4
  finished.polish_recovery_milli = 20000
  finished.polish_uplift_weeks = 2
  finished.polish_quality_milli = 2625
  state.works = [work]
  state.staff = [
    { ...staff(), id: 'staff_dir', name: '监督甲', assignment_work_id: 'work_01' },
    { ...candidateStaff('staff_free', '空闲丁'), assignment_work_id: null },
    { ...candidateStaff('staff_busy', '他组戊'), assignment_work_id: 'work_02' },
  ]
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: /^制作与外包/ }))

  expect(screen.getByTestId('item-polish')).toHaveTextContent('专项打磨 240 工时 · 4 周 · 质量 +22.63 分')

  const handover = screen.getByLabelText('监督甲 的监督交接对象')
  // 候选只列核心、非在任监督、归属本项目或公司空闲的员工；资格最终由核心判定。
  expect(within(handover).queryByRole('option', { name: /他组戊/ })).not.toBeInTheDocument()
  expect(within(handover).getByRole('option', { name: /空闲丁/ })).toBeInTheDocument()
  await user.selectOptions(handover, 'staff_free')
  expect(mocks.store.command).toHaveBeenCalledWith('appoint_supervisor', { work_id: 'work_01', staff_id: 'staff_free' })
  expect(screen.getByText('交接资格由核心按职业通道与项目 S 门槛判定')).toBeInTheDocument()
  expect(screen.queryByLabelText('他组戊 的监督交接对象')).not.toBeInTheDocument()
})
it('系列谱系与 Archive 卡展示续作继承系数，旧档缺字段按中性显示', async () => {
  const user = userEvent.setup()
  const state = game()
  const inherited = {
    ...endedWork(), id: 'work_01', ip_id: 'ip_a',
    channel_breakdown: [{ ...endedWork().channel_breakdown[0], series_factor: 1180 }],
  }
  const neutral = { ...endedWork(), id: 'work_02', ip_id: 'ip_a', end_week: 60 }
  state.archive = {
    works: [inherited, neutral],
    series: [{ ip_id: 'ip_a', title: '星海邮差', works: ['work_01', 'work_02'], last_week: 60 }],
    company_result: null,
  }
  mocks.store.game = state
  render(<V4Workbench />)
  await user.click(screen.getByRole('button', { name: '委员会与 Archive' }))
  const card = screen.getByTestId('series-card')
  const rows = within(card).getAllByRole('row')
  expect(rows[0]).toHaveTextContent('续作继承系数')
  expect(rows[1]).toHaveTextContent('继承 ×1.180')
  expect(rows[2]).toHaveTextContent('中性 ×1.000')
  expect(screen.getAllByText(/BD 质量兑现率 760‰ · 前作继承系数 1180‰/).length).toBeGreaterThan(0)
  expect(screen.getAllByText(/前作继承系数 1000‰/).length).toBeGreaterThan(0)
  expect(screen.getAllByText(/候选档位，正式标定留给 M7/).length).toBeGreaterThan(0)
})
