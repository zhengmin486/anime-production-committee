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
