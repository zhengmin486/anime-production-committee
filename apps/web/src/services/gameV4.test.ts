import { createRequire } from 'node:module'
import { beforeEach, expect, it, vi } from 'vitest'
import type { V4GameState } from '../prototype/v4Types'

const require = createRequire(import.meta.url)
const createV4 = require('../../../../build/v4/v4.mjs').default as (options?: Record<string, unknown>) => Promise<Record<string, (input: string) => string>>
const core = await createV4()
const initialized = JSON.parse(core.initialize_game(JSON.stringify({ seed: 42 }))) as { state: V4GameState }
const moduleUrl = new URL('/wasm/v4.mjs', window.location.href).href

beforeEach(() => {
  vi.resetModules()
  vi.doUnmock(moduleUrl)
  vi.doMock(moduleUrl, () => ({ default: async () => createV4() }))
})

it('validateStateV4 使用真实 WASM 接受合法状态并保留核心错误', async () => {
  const api = await import('./gameV4')
  await expect(api.validateStateV4(initialized.state)).resolves.toBeUndefined()

  const corrupt = structuredClone(initialized.state)
  delete (corrupt.staff[0] as unknown as Record<string, unknown>).fatigue
  await expect(api.validateStateV4(corrupt)).rejects.toMatchObject({ code: 'INVALID_INPUT' })

  const invalid = structuredClone(initialized.state)
  Object.assign(invalid.company, { status: 'corrupt' })
  await expect(api.validateStateV4(invalid)).rejects.toMatchObject({ code: 'INVALID_STATE', message: 'INV-01 company.status 非法' })
})

it.each(['not-json', 'null', '[]', '{}', '{"valid":false}', '{"valid":"true"}', '{"valid":1}'])('validateStateV4 对 malformed 响应 %s 失败关闭', async (response) => {
  const api = await import('./gameV4')
  const module = await api.loadGameV4()
  vi.spyOn(module, 'validate_state').mockReturnValue(response)
  await expect(api.validateStateV4(initialized.state)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})

it('加载 WASM 时要求 validate_state 导出', async () => {
  vi.doMock(moduleUrl, () => ({ default: async () => ({ ...core, validate_state: undefined }) }))
  const api = await import('./gameV4')
  await expect(api.loadGameV4()).rejects.toMatchObject({ code: 'LOAD_FAILED' })
})

it('upgradeFacilityExpansionV4 使用真实 WASM 返回原子升级回执', async () => {
  const api = await import('./gameV4')
  const state = structuredClone(initialized.state)
  state.company.facility_expansion_level = 1
  state.finance.opening_funds = 1_000_000_000
  state.finance.balance = 1_000_000_000
  state.finance.entries = []
  const response = await api.upgradeFacilityExpansionV4(state)
  expect(response.facility_expansion).toMatchObject({
    granted: false, previous_level: 1, facility_expansion_level: 2, core_staff_capacity: 12,
    cost: 24_000_000, weekly_maintenance: 550_000,
  })
  expect(response.state.company.facility_expansion_level).toBe(2)
  expect(response.state.finance.balance).toBe(976_000_000)
  expect(response.state.finance.entries.at(-1)).toMatchObject({ category: 'operations', amount: -24_000_000, memo: 'facility_expansion' })
  expect(state.company.facility_expansion_level).toBe(1)
  expect(state.finance.balance).toBe(1_000_000_000)
})

// #171 §10.3/§11.1 第 3 档：真实 WASM 的预览必须通过前端严格 Schema，并回显打磨与待撤回名单。
it('previewNextWeekV4 用真实 WASM 通过严格预览 Schema 并回显专项打磨', async () => {
  const api = await import('./gameV4')
  const started = await api.startWorkV4(structuredClone(initialized.state), 'offer_01', 'contract')
  let state = (await api.assignStaffV4(started.state, 'staff_ka', 'work_01')).state
  const work = state.works.find((entry) => entry.id === 'work_01')
  expect(work).toBeTruthy()
  const items = ([...(work?.common.items ?? []),
    ...(work?.episodes ?? []).flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
  ) as unknown as Array<{ work_total: number; work_done: number; contributors: string[];
    in_house_points: number; in_house_ability_centi_sum: number }>
  for (const item of items) {
    item.work_done = item.work_total
    item.contributors = ['staff_ka']
    item.in_house_points = item.work_total
    item.in_house_ability_centi_sum = item.work_total * 1000
  }
  const typed = <T,>(value: T) => value as unknown as Parameters<typeof api.previewNextWeekV4>[0]

  const off = await api.previewNextWeekV4(typed(state))
  const offLine = off.works.find((entry) => entry.work_id === 'work_01')
  expect(offLine?.polish).toBe(false)
  expect(offLine?.assignments).toHaveLength(0)
  expect(offLine?.releasable.map((entry) => entry.staff_id)).toContain('staff_ka')

  state = (await api.setWorkPlanV4(state, 'work_01', { polish: true })).state
  await expect(api.validateStateV4(state)).resolves.toBeUndefined()
  const on = await api.previewNextWeekV4(typed(state))
  const line = on.works.find((entry) => entry.work_id === 'work_01')
  expect(line?.polish).toBe(true)
  const polishRows = (line?.assignments ?? []).filter((row) => row.polish)
  expect(polishRows.length).toBeGreaterThan(0)
  const row = polishRows[0]
  expect(row.reason).toBe('专项打磨')
  expect(row.polish_preview).not.toBeNull()
  expect(row.polish_preview?.points).toBe(row.points)
  expect(row.polish_preview?.recovery_milli).toBeGreaterThan(0)
  expect(row.polish_preview?.uplift_milli).toBe(0)
  expect(line?.releasable.some((entry) => entry.staff_id === row.staff_id)).toBe(false)

  // 严格 Schema 不是装饰：少一个 polish 键就必须拒绝真实响应。
  const module = await api.loadGameV4()
  const original = module.preview_next_week
  vi.spyOn(module, 'preview_next_week').mockImplementation((input: string) => {
    const parsed = JSON.parse(original(input)) as { works: Record<string, unknown>[] }
    delete parsed.works[0].polish
    return JSON.stringify(parsed)
  })
  await expect(api.previewNextWeekV4(typed(state))).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  vi.spyOn(module, 'preview_next_week').mockImplementation(original)
})

// #171 §11.3 命令 28：真实 WASM 下的监督交接回执与守卫都要走前端错误通道。
it('appointSupervisorV4 用真实 WASM 完成原子交接并拒绝不合格替补', async () => {
  const api = await import('./gameV4')
  const started = await api.startWorkV4(structuredClone(initialized.state), 'offer_01', 'contract')
  const state = started.state
  const previous = state.works.find((entry) => entry.id === 'work_01')?.supervisor_staff_id
  expect(previous).toBeTruthy()

  await expect(api.appointSupervisorV4(state, 'work_01', 'staff_ka'))
    .rejects.toMatchObject({ code: 'INVALID_PHASE' })
  await expect(api.appointSupervisorV4(state, 'work_01', 'staff_ghost'))
    .rejects.toMatchObject({ code: 'NOT_FOUND' })

  // 现役名册里没有第二名合格监督，按真实资格判定把 staff_ka 转职为监督后再交接。
  const boosted = structuredClone(state)
  const candidate = boosted.staff.find((entry) => entry.id === 'staff_ka')
  expect(candidate).toBeTruthy()
  for (const ability of Object.keys(candidate?.abilities ?? {})) {
    (candidate?.abilities as Record<string, number>)[ability] = 95
    ;(candidate?.potential as Record<string, number>)[ability] = 100
  }
  const promoted = await api.changeStaffProfessionV4(boosted, String(candidate?.id), '监督')
  const handed = await api.appointSupervisorV4(promoted.state, 'work_01', String(candidate?.id))
  expect(handed.previous_supervisor_staff_id).toBe(previous)
  expect(handed.state.works.find((entry) => entry.id === 'work_01')?.supervisor_staff_id).toBe(candidate?.id)
  expect(handed.state.staff.find((entry) => entry.id === candidate?.id)?.assignment_work_id).toBe('work_01')
  await expect(api.validateStateV4(handed.state)).resolves.toBeUndefined()
})
