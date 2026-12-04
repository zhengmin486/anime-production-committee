import { beforeEach, expect, it, vi } from 'vitest'
import type { V4GameState, V4Staff, V4WorkItem } from '../types/gameV4State'

const mocks = vi.hoisted(() => ({ validateStateV4: vi.fn() }))
vi.mock('./gameV4', () => ({ validateStateV4: mocks.validateStateV4 }))

import { loadGameV4, saveGameV4 } from './saveGameV4'

mocks.validateStateV4.mockImplementation(async (value: V4GameState) => {
  if (value.company.status !== 'running' && value.company.status !== 'closing' && value.company.status !== 'ended') {
    throw new Error('INV-01 company.status 非法')
  }
})

const state = (week: number): V4GameState => ({
  version: 4, seed: 3,
  company: { id: 'company_01', name: '测试公司', founded_week: 0, week, status: 'running', end_reason: null, reputation: 100, reputation_log: [] },
  staff: [], recruitment: { pool: [], free_pool: [], pity: { since_sr: 0, since_ssr: 0 }, last_scout_week: null },
  temporary_candidates: [],
  works: [], suppliers: [], contracts: [], partners: [], committees: [],
  market: { heat: {}, slots: [], custom_offer: null, proposal: null, refresh_week: null, last_competition_round: 0, competitors: [] },
  events: { pending: [], last_event_week: null, per_work: {} },
  finance: { opening_funds: 2_000_000, balance: 2_000_000, entries: [], loans: [], solvency: { state: 'normal', since_week: null, deadline_week: null, gap: 0 } },
  archive: { works: [], series: [], company_result: null },
})

const workItem = (): V4WorkItem => ({
  id: 'work_01.common.series_comp', key: 'series_comp', ability: 'planning', secondary_ability: null,
  polish_work_done: 0, polish_weeks: 0, work_total: 100, work_done: 0,
  deliver_at: 1000, deps: [], is_gate: false, outsourceable: false, quality_weight_permille: 200, core_aesthetic: false,
  in_house_points: 0, in_house_ability_centi_sum: 0, external_points: 0, external_quality_milli_sum: 0,
  external_min_quality: 0,
  quality: { story: 0, direction: 0, drawing: 0, animation: 0, art: 0, sound: 0 }, contributors: [],
})

const stateWithWorkItem = (): V4GameState => {
  const value = state(0)
  value.works.push({
    id: 'work_01',
    offer: {
      id: 'offer_01', name: '测试项目', source: 'original', genre: '测试', scale: 'short', contract_budget: 1000,
      duration_weeks: 26, target_quality: 80, audience_base: 100, commercial_potential: 100, channel_potentials: {},
      channels_baseline: [], allowed_modes: ['contract'], committee_candidates: [], min_reputation: 0, required_works: [],
      blueprint_id: 'test_tiny', episode_count: 1, workload_scale_permille: 1000, origin: '测试', style: '测试',
      offer_source_type: 'test', deposit_basis: 100, expires_week: 26, locked_until: null, lock_used: false, deposit_paid: 0,
    },
    mode: 'contract', investment: {}, channels: [], opened_week: 0, deadline_week: 26, extension: {}, status: 'producing',
    supervisor_staff_id: null, contributor_snapshots: [], ip_id: null, committee_id: null, tv_service: null,
    common: { id: 'work_01.common', items: [workItem()] }, episodes: [],
    plan: { intensity: 'normal', focus: 'quality', outsourcing: 'none', overtime: false, target: null }, delivery: null,
  })
  return value
}

const staff = (id: string): V4Staff => ({
  id, name: '测试候选', role: '作画', employment: 'core',
  abilities: { planning: 50, direction: 50, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 },
  experience: { planning: 0, direction: 0, original_art: 0, animation: 0, photography: 0, sound: 0, coordination: 0 },
  potential: { planning: 50, direction: 50, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 },
  revealed_potential: { planning: false, direction: false, original_art: false, animation: false, photography: false, sound: false, coordination: false },
  talent_type: 'specialist', weekly_salary: 100, signing_fee: 0, fatigue: 0, morale: 80, release_after_week: null, departure_warning: false,
  forced_rest_weeks: 0, assignment_work_id: null, last_participation: null, temporary_contract: null,
})

beforeEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('anime-production-committee')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
})

async function rawRecord() {
  return new Promise<unknown>((resolve, reject) => {
    const request = indexedDB.open('anime-production-committee', 1)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('saves', 'readonly')
      const entry = transaction.objectStore('saves').get('current')
      transaction.oncomplete = () => { database.close(); resolve(entry.result) }
      transaction.onerror = () => { database.close(); reject(transaction.error) }
    }
    request.onerror = () => reject(request.error)
  })
}

async function putRawRecord(value: unknown) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('anime-production-committee', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('saves')
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('saves', 'readwrite')
      transaction.objectStore('saves').put(value, 'current')
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onerror = () => { database.close(); reject(transaction.error) }
    }
    request.onerror = () => reject(request.error)
  })
}

it('首次保存与完整读取使用 v4 信封', async () => {
  expect(await loadGameV4()).toBeNull()
  expect(await saveGameV4(state(0))).toBe('saved')
  expect(await loadGameV4()).toEqual({ state: state(0), rulesVersion: 'v4' })
  expect(await rawRecord()).toEqual({ version: 4, savedAt: expect.any(String), rules_version: 'v4', state: state(0) })
})

it('设施等级兼容旧存档缺省、往返新值并拒绝越界或小数', async () => {
  const legacy = state(0)
  expect(await saveGameV4(legacy)).toBe('saved')
  expect((await rawRecord() as { state: V4GameState }).state.company.facility_expansion_level).toBeUndefined()
  expect(await loadGameV4()).toEqual({ state: legacy, rulesVersion: 'v4' })

  const upgraded = state(1)
  upgraded.company.facility_expansion_level = 3
  expect(await saveGameV4(upgraded, true)).toBe('saved')
  expect(await loadGameV4()).toEqual({ state: upgraded, rulesVersion: 'v4' })
  expect((await rawRecord() as { state: V4GameState }).state.company.facility_expansion_level).toBe(3)

  const before = await rawRecord()
  for (const level of [-1, 7, 1.5]) {
    const invalid = state(2)
    invalid.company.facility_expansion_level = level
    await expect(saveGameV4(invalid, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    expect(await rawRecord()).toEqual(before)
    await putRawRecord({ version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: invalid })
    await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    await putRawRecord(before)
  }
})

it('占用时默认不覆盖，确认覆盖后返回 saved 而非 occupied', async () => {
  await saveGameV4(state(1))
  const first = await rawRecord()
  expect(await saveGameV4(state(2))).toBe('occupied')
  expect(await rawRecord()).toEqual(first)
  expect(await saveGameV4(state(2), true)).toBe('saved')
  expect(await loadGameV4()).toEqual({ state: state(2), rulesVersion: 'v4' })
})

it('拒绝覆盖旧版存档并保留原记录', async () => {
  const legacy = { version: 3, savedAt: new Date().toISOString(), state: { version: 3 } }
  await putRawRecord(legacy)
  await expect(saveGameV4(state(2), true)).rejects.toMatchObject({ code: 'SAVE_VERSION_UNSUPPORTED' })
  expect(await rawRecord()).toEqual(legacy)
})

it('核心校验边界拒绝损坏账目与不变量并保留旧档，读取损坏存档也失败', async () => {
  await saveGameV4(state(1))
  const invalidBalance = state(2)
  invalidBalance.finance.balance += 1
  const invalidStatus = state(2)
  Object.assign(invalidStatus.company, { status: 'corrupt' })
  for (const invalid of [invalidBalance, invalidStatus]) {
    const before = await rawRecord()
    await expect(saveGameV4(invalid, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    expect(await rawRecord()).toEqual(before)

    const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: invalid }
    await putRawRecord(record)
    await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    expect(await rawRecord()).toEqual(record)
  }
})

it.each([
  'outsourceable', 'quality_weight_permille', 'core_aesthetic', 'in_house_points', 'in_house_ability_centi_sum',
  'external_points', 'external_quality_milli_sum', 'external_min_quality',
])('拒绝缺少 WorkItem 新必填字段 %s 的旧 v4 存档且不静默补默认', async (field) => {
  const legacy = stateWithWorkItem()
  delete (legacy.works[0].common.items[0] as unknown as Record<string, unknown>)[field]
  const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: legacy }
  await putRawRecord(record)
  await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  await expect(saveGameV4(legacy, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(record)
})

it('拒绝缺少 recruitment.free_pool 的旧 v4 存档且不静默补默认', async () => {
  const legacy = state(0)
  delete (legacy.recruitment as unknown as Record<string, unknown>).free_pool
  const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: legacy }
  await putRawRecord(record)
  await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  await expect(saveGameV4(legacy, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(record)
})

it('缺少 temporary_candidates 的旧存档迁移临时候选且保留核心候选与原记录', async () => {
  const legacy = state(0)
  const core = { staff: staff('core_01'), origin: 'regular', expires_week: null }
  const temporary = {
    staff: { ...staff('temporary_01'), employment: 'temporary' as const },
    origin: 'temporary', expires_week: null,
  }
  legacy.recruitment.pool = [core, temporary]
  delete (legacy as unknown as Record<string, unknown>).temporary_candidates
  const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: legacy }
  await putRawRecord(record)

  const loaded = await loadGameV4()
  expect(loaded?.state.recruitment.pool).toEqual([core])
  expect(loaded?.state.temporary_candidates).toEqual([temporary])
  expect(await rawRecord()).toEqual(record)
  await expect(saveGameV4(legacy, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(record)

  expect(await saveGameV4(loaded!.state, true)).toBe('saved')
  expect((await rawRecord() as { state: V4GameState }).state.temporary_candidates).toEqual([temporary])
})

it('旧存档按 origin 或 employment 识别临时项，但不静默修复或丢弃 malformed 候选', async () => {
  const malformedPools: unknown[] = [
    [{ staff: staff('bad_origin'), origin: 'temporary', expires_week: null }],
    [{ staff: { ...staff('bad_employment'), employment: 'temporary' }, origin: 'regular', expires_week: null }],
    [{ staff: { ...staff('bad_shape'), employment: 'temporary' }, origin: 'temporary' }],
    [null, { origin: 'temporary' }],
  ]
  for (const pool of malformedPools) {
    const legacy = state(0)
    legacy.recruitment.pool = pool as V4GameState['recruitment']['pool']
    delete (legacy as unknown as Record<string, unknown>).temporary_candidates
    const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: legacy }
    await putRawRecord(record)
    await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    expect(await rawRecord()).toEqual(record)
  }
})

it('旧六维员工、工作项与供应商在读取时迁移，且不改写原始存档', async () => {
  const legacy = stateWithWorkItem() as unknown as Record<string, any>
  legacy.staff = [{
    ...staff('legacy_staff'),
    abilities: { planning: 40, direction: 41, drawing: 42, animation: 43, management: 44, postproduction: 45 },
    experience: { planning: 0, direction: 1, drawing: 2, animation: 3, management: 4, postproduction: 5 },
    potential: { planning: 50, direction: 51, drawing: 52, animation: 53, management: 54, postproduction: 55 },
    revealed_potential: { planning: false, direction: true, drawing: false, animation: false, management: true, postproduction: false },
  }]
  legacy.suppliers = [
    { id: 'supplier_genga', name: '东云作画', specialties: ['drawing'], capacity_per_week: 600, quality: 72, speed: 30, price_per_unit: 4200, reliability: 90, unlocked_week: 0 },
    { id: 'supplier_sound', name: '音匠 Studio', specialties: ['postproduction'], capacity_per_week: 300, quality: 75, speed: 40, price_per_unit: 4600, reliability: 92, unlocked_week: 0 },
    { id: 'supplier_edit', name: '剪辑工房', specialties: ['direction'], capacity_per_week: 200, quality: 68, speed: 50, price_per_unit: 3800, reliability: 85, unlocked_week: 8 },
  ]
  legacy.works[0].common.items.push(
    { ...workItem(), id: 'work_01.music', key: 'music', ability: 'postproduction' },
    { ...workItem(), id: 'work_01.composite', key: 'composite', ability: 'postproduction' },
    { ...workItem(), id: 'work_01.op_ed', key: 'op_ed', ability: 'postproduction' },
    { ...workItem(), id: 'work_01.delivery', key: 'delivery_master', ability: 'postproduction' },
  )
  const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: legacy }
  await putRawRecord(record)

  const loaded = await loadGameV4()
  expect(loaded).not.toBeNull()
  expect(loaded!.state.staff[0].abilities).toEqual({
    planning: 40, direction: 41, original_art: 42, animation: 43,
    photography: 45, sound: 45, coordination: 44,
  })
  expect(loaded!.state.staff[0].experience).toEqual({
    planning: 0, direction: 1, original_art: 2, animation: 3,
    photography: 5, sound: 5, coordination: 4,
  })
  expect(loaded!.state.staff[0].release_after_week).toBeNull()
  expect(loaded!.state.suppliers.map((supplier) => [supplier.id, supplier.specialties])).toEqual([
    ['supplier_genga', ['original_art']],
    ['supplier_sound', ['sound']],
    ['supplier_edit', ['photography']],
  ])
  expect(loaded!.state.works[0].common.items.map((item) => [item.key, item.ability])).toEqual([
    ['series_comp', 'planning'],
    ['music', 'sound'],
    ['composite', 'photography'],
    ['op_ed', 'direction'],
    ['delivery_master', 'coordination'],
  ])
  expect(await rawRecord()).toEqual(record)
})

it('新存档严格拒绝核心池混放临时候选', async () => {
  const mixed = state(0)
  mixed.recruitment.pool.push({
    staff: { ...staff('temporary_01'), employment: 'temporary' }, origin: 'temporary', expires_week: null,
  })
  await expect(saveGameV4(mixed)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: mixed }
  await putRawRecord(record)
  await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(record)
})

it.each([
  ['risk', (value: Record<string, any>) => { value.risk = { score: 1 } }],
  ['preview', (value: Record<string, any>) => { value.archive.works.push({ id: 'old', preview: {} }) }],
  ['company_overview', (value: Record<string, any>) => { value.company.company_overview = {} }],
  ['week_receipt', (value: Record<string, any>) => { value.events.week_receipt = {} }],
  ['target_effective', (value: Record<string, any>) => { value.works[0].common.items[0].target_effective = 100 }],
])('保存与加载均拒绝任意嵌套位置的派生字段 %s', async (_field, inject) => {
  const invalid = stateWithWorkItem() as unknown as Record<string, any>
  inject(invalid)
  await expect(saveGameV4(invalid)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  const record = { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state: invalid }
  await putRawRecord(record)
  await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(record)
})

it('严格校验 WorkItem 数值边界与外包贡献账本', async () => {
  const invalidStates = [
    (value: V4GameState) => { value.works[0].common.items[0].work_total = 0 },
    (value: V4GameState) => { value.works[0].common.items[0].work_done = 101 },
    (value: V4GameState) => { value.works[0].common.items[0].deliver_at = 1001 },
    (value: V4GameState) => { value.works[0].common.items[0].quality_weight_permille = 1001 },
    (value: V4GameState) => { value.works[0].common.items[0].in_house_ability_centi_sum = -1 },
    (value: V4GameState) => { value.works[0].common.items[0].external_points = 1 },
  ]
  for (const invalidate of invalidStates) {
    const value = stateWithWorkItem()
    invalidate(value)
    await expect(saveGameV4(value)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  }
})

it('接受合法 free_pool，并拒绝候选形状、冷却周与归属非法', async () => {
  const valid = state(0)
  valid.recruitment.free_pool = [{ staff: staff('candidate_01'), expires_week: 2, origin: 'regular' }]
  expect(await saveGameV4(valid)).toBe('saved')
  expect(await loadGameV4()).toEqual({ state: valid, rulesVersion: 'v4' })

  const invalidStates = [
    (value: V4GameState) => { value.recruitment.free_pool![0].origin = 'scout' },
    (value: V4GameState) => { value.recruitment.free_pool![0].expires_week = null },
    (value: V4GameState) => { value.recruitment.free_pool![0].staff.employment = 'temporary' },
    (value: V4GameState) => { value.recruitment.free_pool![0].staff.assignment_work_id = 'work_01' },
    (value: V4GameState) => { value.recruitment.free_pool!.push({ staff: staff('candidate_01'), expires_week: 2, origin: 'regular' }) },
  ]
  for (const invalidate of invalidStates) {
    const value = state(0)
    value.recruitment.free_pool = [{ staff: staff('candidate_01'), expires_week: 2, origin: 'regular' }]
    invalidate(value)
    await expect(saveGameV4(value)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  }
})

it('保留并往返事件升级快照', async () => {
  const value = stateWithWorkItem()
  const abandon = { id: 'timeout', label: '放弃', kind: 'abandon', risk_hint: '超时', cost: 0, effects: [] }
  value.events.pending.push({
    event_id: 'schedule_slip', name: '进度滑坡', work_id: 'work_01', triggered_week: 0, expires_week: 1,
    cooldown_weeks: 0, once_per_project: false, viewed: true, options: [abandon], timeout_option_id: 'timeout',
    escalated: true,
    escalation: { description: '二次超时', expires_weeks: 2, triggered_week: 0, options: [abandon], timeout_option_id: 'timeout' },
  })
  expect(await saveGameV4(value)).toBe('saved')
  expect(await loadGameV4()).toEqual({ state: value, rulesVersion: 'v4' })
})

it('覆盖写入中断时拒绝并保留旧档', async () => {
  await saveGameV4(state(1))
  const before = await rawRecord()
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
    const request = put.call(this, value, key)
    this.transaction.abort()
    return request
  } as typeof IDBObjectStore.prototype.put
  try {
    await expect(saveGameV4(state(2), true)).rejects.toThrow('保存失败')
  } finally {
    IDBObjectStore.prototype.put = put
  }
  expect(await rawRecord()).toEqual(before)
})
