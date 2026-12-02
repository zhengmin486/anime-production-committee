import { createRequire } from 'node:module'
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useV4Game } from './useV4Game'
import { loadGameV4, saveGameV4, V4SaveError } from '../services/saveGameV4'
import { adaptReceipt, adaptV4State } from './v4Adapter'
import { FinanceArchive } from './FinanceArchive'
import { ReleaseStatus } from './MarketBusiness'
import { WeeklyReceiptPreview, producingProjectCount } from './WeeklyOperations'
import { isV4State, type V4GameState, type V4Quality, type V4VendorReceipt, type V4WeekReport } from './v4Types'

const mocks = vi.hoisted(() => ({ initializeGameV4: vi.fn() }))

vi.mock('../services/gameV4', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/gameV4')>()
  return {
    ...actual,
    initializeGameV4: mocks.initializeGameV4,
    validateStateV4: async (state: V4GameState) => {
      const response = JSON.parse(core.validate_state(JSON.stringify({ state })))
      if (response.error) throw new actual.GameV4Error(response.error.code, response.error.message)
      if (response.valid !== true) throw new actual.GameV4Error('INVALID_RESPONSE', '规则核心未确认存档状态有效。')
    },
  }
})

const require = createRequire(import.meta.url)
const createV4 = require('../../../../build/v4/v4.mjs').default as (options?: Record<string, unknown>) => Promise<Record<string, (input: string) => string>>
const core = await createV4()
const invoke = (method: string, input: unknown) => JSON.parse(core[method](JSON.stringify(input))) as { state: V4GameState; work_id?: string; report?: V4WeekReport; vendor?: V4VendorReceipt; fee_total?: number; error?: { code: string; message: string } }
const initialState = invoke('initialize_game', { seed: 20261127 }).state
const completeGates = (state: V4GameState): V4GameState => {
  const value = structuredClone(state)
  const items = [...value.works[0].common.items, ...value.works[0].episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
  for (const item of items) if (item.is_gate) item.work_done = item.work_total
  return value
}
const projectState = (() => {
  const response = invoke('start_work', { state: initialState, offer_id: initialState.market.slots[0].id, mode: 'contract' })
  if (response.error) throw new Error(response.error.message)
  return response.state
})()
const settledState = (() => {
  const response = invoke('deliver_work', { state: completeGates(projectState), work_id: projectState.works[0].id })
  if (response.error) throw new Error(response.error.message)
  return response.state
})()
const committeeSettledState = (() => {
  const state = structuredClone(initialState)
  state.finance.opening_funds += 400_000_000
  state.finance.balance += 400_000_000
  const started = invoke('start_work', {
    state, offer_id: state.market.slots[0].id, mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream'],
  })
  if (started.error) throw new Error(started.error.message)
  const delivered = invoke('deliver_work', { state: completeGates(started.state), work_id: started.work_id })
  if (delivered.error) throw new Error(delivered.error.message)
  return delivered.state
})()
const bankruptResponse = (() => {
  const state = structuredClone(initialState)
  state.finance.entries.push({ id: 'test.bankrupt.adjustment', week: 0, work_id: null, category: 'operations', amount: -1_900_000, counterparty: null, memo: '测试现金调整' })
  state.finance.balance = 100_000
  state.finance.opening_funds = state.finance.balance - state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0)
  const response = invoke('advance_week', { state })
  if (response.error) throw new Error(response.error.message)
  return response
})()

beforeEach(async () => {
  mocks.initializeGameV4.mockReset()
  mocks.initializeGameV4.mockResolvedValue({ state: structuredClone(initialState) })
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('anime-production-committee')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => resolve()
  })
})

describe('useV4Game 状态边界', () => {
  it('核心失败时保留原状态并显示错误', async () => {
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())
    const before = result.current.state
    const { GameV4Error } = await import('../services/gameV4')
    let accepted = true
    await act(async () => {
      accepted = await result.current.execute(() => Promise.reject(new GameV4Error('GATE_UNMET', '门槛未达标')))
    })
    expect(accepted).toBe(false)
    expect(result.current.state).toBe(before)
    expect(result.current.data?.company.cash).toBe(14_000_000)
    expect(result.current.error).toBe('GATE_UNMET：门槛未达标')
    expect(result.current.busy).toBe(false)
  })

  it('读取核心校验失败的存档时保留当前状态与回执', async () => {
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())
    const beforeState = result.current.state
    const beforeReceipts = result.current.receipts
    const invalid = structuredClone(initialState)
    invalid.staff[0].last_participation = { work_id: 'fixture_work', item_id: 'fixture_item', week: 0 }
    expect(isV4State(invalid)).toBe(true)
    const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: invalid }
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('anime-production-committee', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('saves')
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction('saves', 'readwrite')
        transaction.objectStore('saves').put(record, 'current')
        transaction.oncomplete = () => { database.close(); resolve() }
        transaction.onerror = () => { database.close(); reject(transaction.error) }
      }
      request.onerror = () => reject(request.error)
    })

    let accepted = true
    await act(async () => { accepted = await result.current.load() })
    expect(accepted).toBe(false)
    expect(result.current.state).toBe(beforeState)
    expect(result.current.receipts).toBe(beforeReceipts)
    expect(result.current.error).toContain('核心拒绝此存档，当前经营状态与存档均未改变。')
    const rejection = await loadGameV4().catch((error: unknown) => error)
    expect(rejection).toBeInstanceOf(V4SaveError)
    expect((rejection as V4SaveError).code).toBe('SAVE_CORRUPT')
    expect(String((rejection as V4SaveError).cause)).toContain(
      `INV-11 last_participation.week 必须是上一周或 null: ${initialState.staff[0].id}`,
    )
    expect(result.current.rulesWarning).toBe(false)
    expect(result.current.busy).toBe(false)
  })

  it('读取核心校验通过的存档时替换当前状态与回执', async () => {
    expect(await saveGameV4(projectState)).toBe('saved')
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())
    const beforeState = result.current.state
    const beforeReceipts = result.current.receipts

    let accepted = false
    await act(async () => { accepted = await result.current.load() })
    expect(accepted).toBe(true)
    expect(result.current.state).toEqual(projectState)
    expect(result.current.state).not.toBe(beforeState)
    expect(result.current.receipts).toEqual([adaptReceipt(projectState)])
    expect(result.current.receipts).not.toBe(beforeReceipts)
    expect(result.current.error).toBeNull()
    expect(result.current.notice).toBe('已读取本地存档。')
    expect(result.current.rulesWarning).toBe(false)
    expect(result.current.busy).toBe(false)
  })

  it('M4 结算状态可保存读取并通过核心复核', async () => {
    expect(await saveGameV4(committeeSettledState)).toBe('saved')
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())

    let accepted = false
    await act(async () => { accepted = await result.current.load() })
    expect(accepted).toBe(true)
    expect(result.current.state).toEqual(committeeSettledState)
    expect(result.current.state?.archive.works[0].fixed_prelaunch_cost).toBeGreaterThan(0)
    expect(result.current.state?.archive.works[0].commercial_allocations).toHaveLength(3)
    expect(result.current.state?.committees[0].members.every((member) => member.share_bps !== undefined)).toBe(true)
  })

  it('M4 字段残缺或前置流水不符时拒绝覆盖旧档', async () => {
    expect(await saveGameV4(committeeSettledState)).toBe('saved')
    const before = await loadGameV4()
    const mutations: Array<(state: V4GameState) => void> = [
      (state) => { delete state.archive.works[0].commercial_allocations },
      (state) => { delete state.archive.works[0].fixed_prelaunch_cost },
      (state) => { delete state.archive.works[0].fixed_prelaunch_cost_paid },
      (state) => { delete state.archive.works[0].fixed_prelaunch_cost_waived },
      (state) => { delete state.committees[0].members[0].share_bps },
      (state) => {
        const entry = state.finance.entries.find((item) => item.id.endsWith('.prelaunch'))!
        entry.amount += 1
        state.finance.balance += 1
      },
    ]
    for (const mutate of mutations) {
      const invalid = structuredClone(committeeSettledState)
      mutate(invalid)
      await expect(saveGameV4(invalid, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
      expect(await loadGameV4()).toEqual(before)
    }
  })
  it('破产周报的回滚状态不会被公司关闭状态覆盖', async () => {
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())
    await act(async () => {
      await result.current.execute(() => Promise.resolve(bankruptResponse))
    })
    expect(result.current.receipts).toHaveLength(1)
    expect(result.current.receipts[0].state).toBe('settlement_rejected')
    expect(result.current.receipts[0].rejected?.shortfall).toBe(bankruptResponse.report?.gap)
    expect(result.current.receipts[0].closing?.reason).toBe('bankrupt')
  })

  it('交付/关闭动作报告不被误当作周报，状态仍成功提交', async () => {
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())
    let accepted = false
    await act(async () => {
      accepted = await result.current.execute(() => Promise.resolve({ state: structuredClone(settledState), report: { archived: true, work_id: 'work_01' } }))
    })
    expect(accepted).toBe(true)
    expect(result.current.state?.works).toHaveLength(0)
    expect(result.current.state?.archive.works).toHaveLength(1)
    expect(result.current.receipts).toHaveLength(1)
    expect(result.current.error).toBeNull()
  })

  it('命令未完成时拒绝重复提交，成功后只提交一次', async () => {
    const { result } = renderHook(() => useV4Game())
    await waitFor(() => expect(result.current.state).not.toBeNull())
    let finish!: (value: { state: V4GameState }) => void
    const pending = new Promise<{ state: V4GameState }>((resolve) => { finish = resolve })
    const command = vi.fn(() => pending)
    let first!: Promise<boolean>
    act(() => { first = result.current.execute(command) })
    expect(result.current.busy).toBe(true)
    let second = false
    await act(async () => { second = await result.current.execute(command) })
    expect(second).toBe(false)
    expect(command).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish({ state: structuredClone(projectState) })
      expect(await first).toBe(true)
    })
    expect(result.current.state?.works).toHaveLength(1)
    expect(result.current.state?.finance.balance).toBe(184_000_000)
    expect(result.current.busy).toBe(false)
  })
})

describe('招聘池分离', () => {
  it('初始化与立项保持临时供给独立，hire_temporary 只消费临时候选', () => {
    expect(isV4State(initialState)).toBe(true)
    expect(isV4State(projectState)).toBe(true)
    expect(projectState.recruitment.pool.every((candidate) =>
      (candidate.origin === 'regular' || candidate.origin === 'scout') && candidate.staff.employment === 'core')).toBe(true)
    expect(projectState.temporary_candidates).toHaveLength(1)
    const temporary = projectState.temporary_candidates[0]
    expect(temporary).toMatchObject({ origin: 'temporary', expires_week: null, staff: { employment: 'temporary' } })
    const mixed = structuredClone(projectState)
    mixed.recruitment.pool.push(...mixed.temporary_candidates.splice(0))
    expect(isV4State(mixed)).toBe(false)
    const missing = structuredClone(projectState)
    delete (missing as unknown as Record<string, unknown>).temporary_candidates
    expect(isV4State(missing)).toBe(false)
    const crowded = structuredClone(projectState)
    const extra = structuredClone(crowded.temporary_candidates[0])
    extra.staff.id = 'temporary_extra'
    crowded.temporary_candidates.push(extra)
    expect(isV4State(crowded)).toBe(false)
    const wrongFreePool = structuredClone(projectState)
    wrongFreePool.recruitment.free_pool = [{
      staff: structuredClone(temporary.staff), origin: 'scout', expires_week: projectState.company.week + 1,
    }]
    wrongFreePool.recruitment.free_pool[0].staff.employment = 'core'
    expect(isV4State(wrongFreePool)).toBe(false)

    const coreHire = invoke('hire_core', { state: projectState, staff_id: temporary.staff.id })
    expect(coreHire.error).toBeDefined()
    const temporaryHire = invoke('hire_temporary', {
      state: projectState, work_id: projectState.works[0].id, candidate_id: temporary.staff.id,
    })
    if (temporaryHire.error) throw new Error(temporaryHire.error.message)
    expect(temporaryHire.state.temporary_candidates).toEqual([])
    expect(temporaryHire.state.recruitment.pool.some((candidate) => candidate.staff.id === temporary.staff.id)).toBe(false)
    expect(temporaryHire.state.staff.find((member) => member.id === temporary.staff.id)).toMatchObject({
      employment: 'temporary', assignment_work_id: projectState.works[0].id,
      temporary_contract: { work_id: projectState.works[0].id, start_week: 0, end_week: projectState.works[0].deadline_week },
    })
  })
})

describe('v4Adapter 核心事实映射', () => {
  it('按千分比门槛公式映射达标状态，不把阶段顺序当作依赖', () => {
    const state = structuredClone(projectState)
    const project = state.works[0]
    const common = project.common.items[0]
    common.is_gate = true
    common.deps = []
    common.work_total = 1000
    common.deliver_at = 731
    common.work_done = 730
    let display = adaptV4State(state).projects[0]
    expect(display.commonItems.find((item) => item.key === common.key)?.state).toBe('active')
    common.work_done = 731
    display = adaptV4State(state).projects[0]
    expect(display.commonItems.find((item) => item.key === common.key)?.state).toBe('delivered')
    expect(display.deliveredEpisodeCount).toBe(0)
  })

  it('质量按核心阶段工作量、阶段等权、单集等权聚合，排除公共制作', () => {
    const state = structuredClone(projectState)
    for (const project of state.works) {
      for (const item of project.common.items) for (const dimension of Object.keys(item.quality) as Array<keyof V4Quality>) item.quality[dimension] = 100
      for (const episode of project.episodes) for (const stage of episode.stages) for (const item of stage.items) {
        for (const dimension of Object.keys(item.quality) as Array<keyof V4Quality>) item.quality[dimension] = 0
        item.work_total = 0
      }
      for (const episode of project.episodes) {
        const items = episode.stages[0].items
        items[0].work_total = 1
        items[1].work_total = 3
        for (const dimension of Object.keys(items[0].quality) as Array<keyof V4Quality>) {
          items[0].quality[dimension] = 12
          items[1].quality[dimension] = 24
        }
      }
    }
    expect(adaptV4State(state).projects[0].quality).toBe(4)
  })

  it('质量展示截顶 100，不把核心内部 105 上限画成超量条', () => {
    const active = structuredClone(projectState)
    for (const item of active.works[0].episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))) {
      for (const dimension of Object.keys(item.quality) as Array<keyof V4Quality>) item.quality[dimension] = 105
    }
    expect(adaptV4State(active).projects[0].quality).toBe(100)

    const archived = structuredClone(settledState)
    archived.archive.works[0].quality.mean = 105
    archived.archive.works[0].quality_score = 100
    expect(adaptV4State(archived).history[0].quality).toBe(100)
  })

  it('破产周报缺少 costs 时仍生成回滚与关闭回执', () => {
    expect(bankruptResponse.report?.funds.costs).toBeUndefined()
    const receipt = adaptReceipt(bankruptResponse.state, bankruptResponse.report)
    expect(receipt.closing?.reason).toBe('bankrupt')
    expect(receipt.rejected?.shortfall).toBe(bankruptResponse.report?.gap)
    expect(receipt.costLines).toEqual([])
    expect(receipt.state).toBe('settlement_rejected')
  })

  it('上游工作项未达标时递归标记依赖阻塞', () => {
    const state = structuredClone(projectState)
    const items = state.works[0].common.items
    const upstream = items[0]
    const downstream = items[1]
    upstream.deps = []
    upstream.work_total = 1000
    upstream.deliver_at = 1000
    upstream.work_done = 0
    downstream.deps = [upstream.id]
    downstream.work_done = 0
    const display = adaptV4State(state).projects[0]
    expect(display.commonItems.find((item) => item.key === upstream.key)?.state).toBe('ready')
    expect(display.commonItems.find((item) => item.key === downstream.key)?.state).toBe('blocked')
  })

  it('供应商与外包合同来自核心状态，事件保留应急外包请求', () => {
    const state = structuredClone(projectState)
    const items = [...state.works[0].common.items, ...state.works[0].episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
    const byId = new Map(items.map((entry) => [entry.id, entry]))
    const completeWithDeps = (entry: typeof items[number]) => {
      for (const id of entry.deps) completeWithDeps(byId.get(id)!)
      entry.work_done = entry.work_total
    }
    const item = items.find((entry) => entry.key === 'inbetween')!
    for (const id of item.deps) completeWithDeps(byId.get(id)!)
    const supplier = state.suppliers.find((entry) => entry.id === 'supplier_douga')!
    const response = invoke('sign_outsourcing', { state, work_id: state.works[0].id, item_id: item!.id, supplier_id: supplier.id, work_total: 1, mode: 'normal' })
    if (response.error) throw new Error(response.error.message)
    expect(response.fee_total).toBeGreaterThan(0)
    const display = adaptV4State(response.state)
    expect(display.suppliers).toHaveLength(response.state.suppliers.length)
    expect(display.outsourcing[0]).toMatchObject({ projectId: state.works[0].id, supplierId: supplier.id, workTotal: 1, workDone: 0 })

    response.state.events.pending.push({
      event_id: 'vendor_emergency', name: '应急外包', work_id: state.works[0].id, triggered_week: 0,
      expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false,
      options: [{ id: 'accept', label: '外包', kind: 'accept', risk_hint: '', cost: 0, effects: [], vendor_request: { item_id: item!.id, supplier_id: supplier.id, work_total: 1 } }],
      timeout_option_id: '', escalated: false, escalation: null,
    })
    expect(adaptV4State(response.state).pendingEvents[0].options[0].gain).toContain('应急外包 1 工作点')
  })

  it('招聘、签约与解雇走真实核心命令', () => {
    const vacant = invoke('dismiss_staff', { state: structuredClone(initialState), staff_id: 'staff_post' })
    if (vacant.error) throw new Error(vacant.error.message)
    const scouted = invoke('scout', { state: vacant.state })
    if (scouted.error) throw new Error(scouted.error.message)
    expect(scouted.state.recruitment.pool).toHaveLength(vacant.state.recruitment.pool.length + 1)
    const candidateId = scouted.state.recruitment.pool.at(-1)!.staff.id
    const hired = invoke('hire_core', { state: scouted.state, staff_id: candidateId })
    if (hired.error) throw new Error(hired.error.message)
    expect(hired.state.staff).toHaveLength(vacant.state.staff.length + 1)
    const dismissed = invoke('dismiss_staff', { state: hired.state, staff_id: candidateId })
    if (dismissed.error) throw new Error(dismissed.error.message)
    expect(dismissed.state.staff).toHaveLength(vacant.state.staff.length)
  })

  it('无期限事件保留 null，不把冷却时间伪装成截止周', () => {
    const state = structuredClone(projectState)
    state.events.pending.push({
      event_id: 'station_visit', name: '电视台探班', work_id: state.works[0].id, triggered_week: 6,
      expires_week: null, cooldown_weeks: 12, once_per_project: false, viewed: false,
      options: [{ id: 'decline', label: '婉拒', kind: 'decline', risk_hint: '', cost: 0, effects: [], vendor_request: null }],
      timeout_option_id: '', escalated: false, escalation: null,
    })
    expect(adaptV4State(state).pendingEvents[0].deadlineWeek).toBeNull()
  })
})

describe('周报项目计数', () => {
  it('同一作品的多个工作项只计为一部有产出项目', () => {
    let state = structuredClone(projectState)
    const items = [...state.works[0].common.items, ...state.works[0].episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
    const byId = new Map(items.map((entry) => [entry.id, entry]))
    const completeWithDeps = (entry: typeof items[number]) => {
      for (const id of entry.deps) completeWithDeps(byId.get(id)!)
      entry.work_done = entry.work_total
    }
    // 推进到 composite 的前置链，使公共项与单集项同周都有产出。
    completeWithDeps(items.find((entry) => entry.key === 'composite')!)
    for (const staffId of ['staff_ka', 'staff_anim', 'staff_post']) {
      const assigned = invoke('assign_staff', { state, staff_id: staffId, work_id: state.works[0].id })
      if (assigned.error) throw new Error(assigned.error.message)
      state = assigned.state
    }
    const response = invoke('advance_week', { state })
    if (response.error) throw new Error(response.error.message)
    const receipt = adaptReceipt(response.state, response.report)
    expect(response.report?.works).toHaveLength(1)
    expect(receipt.projectLines.length).toBeGreaterThan(1)
    expect(producingProjectCount(receipt)).toBe(1)
    render(<WeeklyReceiptPreview receipt={receipt} onOpen={vi.fn()} />)
    expect(screen.getByText(/有产出项目 1 部/)).toBeVisible()
  })
})

describe('归档与核心流水', () => {
  it('发行筛选从 Archive 展示已交付作品，不依赖已移除的在制项目', async () => {
    const user = userEvent.setup()
    render(<ReleaseStatus data={adaptV4State(settledState)} onOpen={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '已归档作品' }))
    expect(within(screen.getByRole('region', { name: '作品发行情况与观众反馈' })).getByRole('heading', { name: '星海邮差' })).toBeVisible()
    expect(screen.getByText(/已归档 · 评级/)).toBeVisible()
    expect(screen.queryByRole('button', { name: '查看作品详情' })).not.toBeInTheDocument()
  })

  it('归档作品的流水仍可归因到作品名', async () => {
    const user = userEvent.setup()
    render(<FinanceArchive data={adaptV4State(settledState)} />)
    const attribution = screen.getByRole('combobox', { name: '归因' })
    await user.selectOptions(attribution, settledState.archive.works[0].id)
    expect(screen.getByRole('table', { name: '公司现金流水' })).toHaveTextContent('星海邮差')
    expect(screen.getByRole('table', { name: '公司现金流水' })).not.toHaveTextContent('公司统一账目')
  })
})
