import { createRequire } from 'node:module'
import { beforeEach, expect, it, vi } from 'vitest'
import type { V4GameState } from '../prototype/v4Types'

const require = createRequire(import.meta.url)
const createV4 = require('../../../../build/v4/v4.mjs').default as (options?: Record<string, unknown>) => Promise<Record<string, (input: string) => string>>
const core = await createV4()
const initialized = JSON.parse(core.initialize_game(JSON.stringify({ seed: 7 }))) as { state: V4GameState }
const moduleUrl = new URL('/wasm/v4.mjs', window.location.href).href

beforeEach(() => {
  vi.resetModules()
  vi.doUnmock(moduleUrl)
  vi.doMock(moduleUrl, () => ({ default: async () => createV4() }))
})

const brokeState = (): V4GameState => {
  const state = structuredClone(initialized.state)
  state.finance.balance = 1
  state.finance.opening_funds = 1 - state.finance.entries.reduce((sum, entry) => sum + (entry.amount as number), 0)
  return state
}

const startCommittee = async () => {
  const api = await import('./gameCoreV4')
  return api.callV4Core('start_work', {
    state: brokeState(), offer_id: 'offer_01', mode: 'committee', percent: 50, committee_partner_ids: ['partner_stream']
  }).then(() => null, (caught: unknown) => caught as InstanceType<typeof api.V4GameCoreError>)
}

it('callV4Core 把带 gap 的 INSUFFICIENT_FUNDS 当合法错误信封并保留缺口（#225）', async () => {
  const error = await startCommittee()
  expect(error?.name).toBe('V4GameCoreError')
  expect(error?.code).toBe('CORE_ERROR')
  expect(error?.coreCode).toBe('INSUFFICIENT_FUNDS')
  expect(typeof error?.gap).toBe('number')
  expect(error!.gap!).toBeGreaterThan(0)
  expect(error?.message).toContain('缺口')
  expect(error?.message).not.toContain('不符合 v4 契约')
})

it('lock_offer 定金不足同样返回缺口金额', async () => {
  const api = await import('./gameCoreV4')
  const error = await api.callV4Core('lock_offer', { state: brokeState(), offer_id: 'offer_01' })
    .then(() => null, (caught: unknown) => caught as InstanceType<typeof api.V4GameCoreError>)
  expect(error?.coreCode).toBe('INSUFFICIENT_FUNDS')
  expect(error!.gap!).toBeGreaterThan(0)
})

it('错误体带未登记键时仍按契约违规失败关闭', async () => {
  const stub: Record<string, (input: string) => string> = Object.fromEntries(Object.entries(core))
  stub.start_work = () => JSON.stringify({ error: { code: 'INSUFFICIENT_FUNDS', message: '现金不足以支付投资额', gap: 1, reason: 'legacy' } })
  vi.doUnmock(moduleUrl)
  vi.doMock(moduleUrl, () => ({ default: async () => createV4().then((real) => ({ ...real, ...stub })) }))
  const api = await import('./gameCoreV4')
  const error = await api.callV4Core('start_work', { state: initialized.state, offer_id: 'offer_01', mode: 'contract' })
    .then(() => null, (caught: unknown) => caught as InstanceType<typeof api.V4GameCoreError>)
  expect(error?.code).toBe('INVALID_RESPONSE')
})
