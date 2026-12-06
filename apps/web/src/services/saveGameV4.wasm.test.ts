import { createRequire } from 'node:module'
import { beforeEach, expect, it, vi } from 'vitest'
import type { V4GameState } from '../types/gameV4State'

// 议题 #8 缺口 1：M0 §8.2 的三套存档形状此前只在 saveGameV4.test.ts 里用 mock 的
// validateStateV4 验过，等于只证明了前端自身的 Schema 判断。本文件把前端存档服务接到
// 真实 v4 WASM（与 gameV4.test.ts 同一套 doMock 手法），分别记录「前端拦下」与
// 「核心拦下」两层结论，并证明读档后继续推进与连续运行逐字段一致。
const require = createRequire(import.meta.url)
/* 每个用例都要真起 WASM 并跑多周推进；CI 的 runner 比本机慢一截，5s 默认值会假红。 */
vi.setConfig({ testTimeout: 20_000 })
type CoreModule = Record<string, (input: string) => string>
const createV4 = require('../../../../build/v4/v4.mjs').default as () => Promise<CoreModule>
const core = await createV4()
const call = <T>(name: string, payload: unknown): T => JSON.parse(core[name](JSON.stringify(payload))) as T
const moduleUrl = new URL('/wasm/v4.mjs', window.location.href).href

type Loose = Record<string, any>
const SEVEN = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination']
const LEGACY = ['planning', 'direction', 'drawing', 'animation', 'management', 'postproduction']

beforeEach(() => {
  vi.resetModules()
  vi.doUnmock(moduleUrl)
  vi.doMock(moduleUrl, () => ({ default: async () => createV4() }))
})

const openDb = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('anime-production-committee', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('saves')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

const rawRecord = async () => {
  const database = await openDb()
  return new Promise<unknown>((resolve, reject) => {
    const transaction = database.transaction('saves', 'readonly')
    const entry = transaction.objectStore('saves').get('current')
    transaction.oncomplete = () => { database.close(); resolve(entry.result) }
    transaction.onerror = () => { database.close(); reject(transaction.error) }
  })
}

const putRawRecord = async (value: unknown) => {
  const database = await openDb()
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction('saves', 'readwrite')
    transaction.objectStore('saves').put(value, 'current')
    transaction.oncomplete = () => { database.close(); resolve() }
    transaction.onerror = () => { database.close(); reject(transaction.error) }
  })
}

const envelope = (state: unknown, version = 4) => ({
  version, savedAt: new Date().toISOString(), rules_version: 'v4', state,
})

async function freshStorage() {
  const api = await import('./saveGameV4')
  await putRawRecord(undefined)
  expect(await api.loadGameV4()).toBeNull()
  return api
}

type Loaded = { state: V4GameState; rulesVersion: string }
const mustLoad = async (load: () => Promise<Loaded | null>): Promise<Loaded> => {
  const loaded = await load()
  expect(loaded).not.toBeNull()
  return loaded as Loaded
}

// 用真实命令推进若干周：先按 §14.1 查看再处理 pending 事件，让存档带真实的周数、
// 流水与在制项目，而不是手写的静态状态。
function advanceWeeks(input: V4GameState, weeks: number): V4GameState {
  let state = input
  for (let index = 0; index < weeks; index++) {
    for (const pending of state.events.pending.filter((entry) => !entry.viewed)) {
      state = call<{ state: V4GameState }>('view_event', {
        state, work_id: pending.work_id, event_id: pending.event_id,
      }).state
    }
    for (const pending of [...state.events.pending]) {
      state = call<{ state: V4GameState }>('resolve_event', {
        state, work_id: pending.work_id, event_id: pending.event_id, option_id: pending.options[0].id,
      }).state
    }
    state = call<{ state: V4GameState }>('advance_week', { state }).state
  }
  return state
}

function liveState(): V4GameState {
  const initialized = call<{ state: V4GameState }>('initialize_game', { seed: 7 }).state
  const offer = initialized.market.slots.find((entry) => entry.allowed_modes.includes('contract'))
  if (!offer) throw new Error('seed 7 的开局市场应提供可承制企划')
  const started = call<{ state: V4GameState }>('start_work', { state: initialized, offer_id: offer.id, mode: 'contract' })
  return advanceWeeks(started.state, 3)
}

// #58：带真实在制项目 + 员工归属 + 加班开关的状态，用来验证疲劳/加班链跨存档复现。
function overtimeState(): V4GameState {
  const initialized = call<{ state: V4GameState }>('initialize_game', { seed: 7 }).state
  const offer = initialized.market.slots.find((entry) => entry.allowed_modes.includes('contract'))
  if (!offer) throw new Error('seed 7 的开局市场应提供可承制企划')
  let state = call<{ state: V4GameState }>('start_work', { state: initialized, offer_id: offer.id, mode: 'contract' }).state
  const work = state.works.find((entry) => entry.status === 'producing')
  if (!work) throw new Error('开局承制企划应进入在制状态')
  for (const member of state.staff.slice(0, 3)) {
    state = call<{ state: V4GameState }>('assign_staff', { state, staff_id: member.id, work_id: work.id }).state
  }
  state = call<{ state: V4GameState }>('set_plan', { state, work_id: work.id, plan: { overtime: true } }).state
  return state
}

const staffMembers = (state: Loose) => [
  ...state.staff,
  ...state.recruitment.pool.map((entry: Loose) => entry.staff),
  ...state.recruitment.free_pool.map((entry: Loose) => entry.staff),
  ...(state.temporary_candidates ?? []).map((entry: Loose) => entry.staff),
]

const coreRejection = (state: unknown) => call<{ error?: { code: string; message: string } }>('validate_state', { state }).error

it('真实核心接受合法 v4 信封，读档后继续推进与连续运行逐字段一致', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = liveState()
  expect(state.company.week).toBe(3)
  expect(state.finance.entries.length).toBeGreaterThan(0)
  expect(await saveGameV4(state)).toBe('saved')

  const loaded = await mustLoad(loadGameV4)
  expect(loaded.rulesVersion).toBe('v4')
  expect(loaded.state).toEqual(state)

  const continuous = call<{ report: unknown; state: V4GameState }>('advance_week', { state })
  const fromSave = call<{ report: unknown; state: V4GameState }>('advance_week', { state: loaded.state })
  expect(fromSave.report).toEqual(continuous.report)
  expect(call<{ hash: string }>('hash_state', { state: fromSave.state }).hash)
    .toEqual(call<{ hash: string }>('hash_state', { state: continuous.state }).hash)
})

it('真实写盘→读档→继续推进多周：seed、周数与加班疲劳链逐字段复现（#58）', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = overtimeState()
  expect(state.works.some((entry) => entry.plan.overtime)).toBe(true)
  const fatigueBefore = new Map(state.staff.map((member) => [member.id, member.fatigue]))

  expect(await saveGameV4(state)).toBe('saved')
  const loaded = await mustLoad(loadGameV4)
  expect(loaded.state).toEqual(state)
  expect(loaded.state.works.some((entry) => entry.plan.overtime)).toBe(true)

  const continuous = advanceWeeks(state, 3)
  const fromSave = advanceWeeks(loaded.state, 3)
  expect(fromSave).toEqual(continuous)
  expect(call<{ hash: string }>('hash_state', { state: fromSave }).hash)
    .toEqual(call<{ hash: string }>('hash_state', { state: continuous }).hash)
  expect(continuous.company.week).toBe(state.company.week + 3)
  // 加班链确实在推进中产生疲劳变化，而不是只比对了静态信封。
  expect(continuous.staff.some((member) => member.fatigue !== fatigueBefore.get(member.id))).toBe(true)
})

it('同一批损坏形状：真实核心与前端严格 Schema 给出一致结论，原档不被改写', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = liveState()
  expect(await saveGameV4(state)).toBe('saved')
  const good = await rawRecord()

  // 旧版用例只用 mock 的 validateStateV4，等于没有跟核心对过口径。这里把三类损坏形状
  // 同时过一遍真实核心与前端服务：核心给出具体 INV 结论，服务层必须拒绝且不改写槽位。
  const cases: Array<[string, (value: Loose) => void, RegExp]> = [
    ['INV-16 余额恒等式', (value) => { value.finance.balance += 12345 }, /INV-16 余额不等于期初加流水合计/],
    ['INV-02 员工 id 重复', (value) => { value.staff.push(structuredClone(value.staff[0])) }, /INV-02 id 全局重复/],
    ['INV-09 归属悬空', (value) => { value.staff[1].assignment_work_id = 'work_missing' }, /INV-09 assignment_work_id 指向不存在的项目/],
  ]
  for (const [label, mutate] of cases) {
    const broken = structuredClone(state) as Loose
    mutate(broken)
    const rejection = coreRejection(broken)
    expect(rejection?.message, label).toMatch(cases.find((entry) => entry[0] === label)![2])
    await expect(saveGameV4(broken, true), label).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    expect(await rawRecord()).toEqual(good)
    const corrupt = envelope(broken)
    await putRawRecord(corrupt)
    await expect(loadGameV4(), label).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    expect(await rawRecord()).toEqual(corrupt)
    await putRawRecord(good)
    expect((await mustLoad(loadGameV4)).state).toEqual(state)
  }

  await putRawRecord(good)
  expect((await mustLoad(loadGameV4)).state).toEqual(state)
})

it('rules_version 不一致仍允许加载，核心照旧接受状态（M0 §8.3-3）', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = liveState()
  expect(await saveGameV4(state)).toBe('saved')
  await putRawRecord({ ...envelope(state), rules_version: 'v4-before-calibration' })
  const loaded = await mustLoad(loadGameV4)
  expect(loaded.rulesVersion).toBe('v4-before-calibration')
  expect(loaded.state).toEqual(state)
  expect(call<{ valid?: boolean }>('validate_state', { state: loaded.state }).valid).toBe(true)
})

it('含派生字段或循环引用的信封在解码阶段即拒绝，且不落到核心', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = liveState()
  expect(await saveGameV4(state)).toBe('saved')
  const good = await rawRecord()

  const withDerived = structuredClone(state) as Loose
  withDerived.risk = { level: 'high' }
  const looping = structuredClone(state) as Loose
  looping.market = { ...looping.market, self: looping }

  await expect(saveGameV4(withDerived, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  await expect(saveGameV4(looping, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(good)

  for (const broken of [withDerived, looping]) {
    const corrupt = envelope(broken)
    await putRawRecord(corrupt)
    await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
    // §8.3-2 失败不破坏：读取失败后槽位里的记录必须原样保留（就是刚写入的这份）。
    expect(await rawRecord()).toEqual(corrupt)
  }
  await putRawRecord(good)
  expect((await mustLoad(loadGameV4)).state).toEqual(state)
})

it('v1/v2/v3 与未知高版本一律 SAVE_VERSION_UNSUPPORTED，覆盖写入也不得改写旧档', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = liveState()

  for (const version of [1, 2, 3, 5, 99]) {
    const stored = envelope(state, version)
    await putRawRecord(stored)
    await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_VERSION_UNSUPPORTED' })
    expect(await rawRecord()).toEqual(stored)
  }

  const legacySlot = envelope(state, 3)
  await putRawRecord(legacySlot)
  await expect(saveGameV4(state, true)).rejects.toMatchObject({ code: 'SAVE_VERSION_UNSUPPORTED' })
  expect(await rawRecord()).toEqual(legacySlot)
})

it('旧 v4 缺 temporary_candidates 与六维员工形状经迁移后被真实核心接受', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const modern = liveState()
  // 先把摄影/声音对齐，使「七维 → 旧六维 → 七维」是无损的等价前提；
  // 迁移结果是否合规由 loadGameV4 内部的真实 validate_state 判定，不由前端自证。
  const aligned = structuredClone(modern)
  for (const member of staffMembers(aligned as Loose)) {
    for (const record of [member.abilities, member.experience, member.potential]) {
      record.sound = record.photography
    }
  }
  expect(await saveGameV4(aligned)).toBe('saved')
  const reloaded = await mustLoad(loadGameV4)

  const legacy = structuredClone(reloaded.state) as Loose
  const toLegacy = (record: Loose) => LEGACY.reduce<Loose>((acc, key) => {
    acc[key] = key === 'drawing' ? record.original_art
      : key === 'management' ? record.coordination
        : key === 'postproduction' ? record.photography
          : record[key]
    return acc
  }, {})
  // saveGameV4 的旧职业名映射里 演出 不在表内（保留特别监督通道），因此反向也不得改写它。
  const legacyRoles: Record<string, string> = { 监督: 'director', 脚本: 'scriptwriter', 作画: 'key_animator', 摄影: 'postproduction' }
  for (const member of staffMembers(legacy)) {
    member.abilities = toLegacy(member.abilities)
    member.experience = toLegacy(member.experience)
    member.potential = toLegacy(member.potential)
    member.revealed_potential = toLegacy(member.revealed_potential)
    if (legacyRoles[member.role]) member.role = legacyRoles[member.role]
    delete member.release_after_week
  }
  const temps: Loose[] = legacy.temporary_candidates
  legacy.recruitment.pool = [...legacy.recruitment.pool, ...temps]
  delete legacy.temporary_candidates
  await putRawRecord(envelope(legacy))

  const migrated = await mustLoad(loadGameV4)
  expect(migrated.state.temporary_candidates).toHaveLength(temps.length)
  expect(migrated.state.recruitment.pool.every((entry) => entry.staff.employment !== 'temporary')).toBe(true)
  for (const member of migrated.state.staff) {
    expect(Object.keys(member.abilities).sort()).toEqual([...SEVEN].sort())
    expect(Object.keys(member.revealed_potential).sort()).toEqual([...SEVEN].sort())
    expect(['监督', '演出', '作画', '脚本', '摄影']).toContain(member.role)
    expect(member.release_after_week).toBeNull()
  }
  // 迁移后的档必须还能被核心真实驱动，并与未迁移的原档同周结果一致。
  const fromLegacy = advanceWeeks(migrated.state, 1)
  const baseline = advanceWeeks(structuredClone(reloaded.state), 1)
  expect(fromLegacy.company.week).toBe(baseline.company.week)
  expect(call<{ hash: string }>('hash_state', { state: fromLegacy }).hash)
    .toEqual(call<{ hash: string }>('hash_state', { state: baseline }).hash)
})

it('带正数 contract_refund 流水的旧存档两层都拒绝（#231 的旧档影响）', async () => {
  const { loadGameV4, saveGameV4 } = await freshStorage()
  const state = liveState()
  expect(await saveGameV4(state)).toBe('saved')
  const good = await rawRecord()

  const legacyRefund = structuredClone(state) as Loose
  legacyRefund.finance.entries.push({
    id: 'offer_01.refund', week: legacyRefund.company.week, category: 'contract_refund',
    amount: 500000, note: '旧口径：退款记成正数流入',
  })
  legacyRefund.finance.balance += 500000
  // 核心按 #231 的 DEC-FINANCE-001 方向口径拒绝；前端严格 Schema 也会先拦下同一形状。
  expect(coreRejection(legacyRefund)?.message).toMatch(/INV-17 流水方向与类目不符: contract_refund/)
  await expect(saveGameV4(legacyRefund, true)).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(good)

  const corrupt = envelope(legacyRefund)
  await putRawRecord(corrupt)
  await expect(loadGameV4()).rejects.toMatchObject({ code: 'SAVE_CORRUPT' })
  expect(await rawRecord()).toEqual(corrupt)
  await putRawRecord(good)
  expect((await mustLoad(loadGameV4)).state).toEqual(state)
})
