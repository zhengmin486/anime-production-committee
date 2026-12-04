import { isV4GameState, type V4GameState } from '../types/gameV4State'

export const V4_RULES_VERSION = 'v4'
const databaseName = 'anime-production-committee'
const storeName = 'saves'
const saveKey = 'current'

export interface V4SaveRecord {
  version: 4
  savedAt: string
  rules_version: string
  state: V4GameState
}

export type V4SaveErrorCode = 'SAVE_CORRUPT' | 'SAVE_VERSION_UNSUPPORTED' | 'SAVE_FAILED'

export class V4SaveError extends Error {
  constructor(public readonly code: V4SaveErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'V4SaveError'
  }
}

interface DatabaseLike {
  transaction(stores: string | string[], mode?: IDBTransactionMode): IDBTransaction
  close(): void
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const exactFields = (value: Record<string, unknown>, fields: readonly string[]) => Object.keys(value).length === fields.length
  && fields.every((field) => Object.hasOwn(value, field))

function migrateLegacyTemporaryCandidates(value: unknown): unknown {
  if (!isRecord(value) || Object.hasOwn(value, 'temporary_candidates')
    || !isRecord(value.recruitment) || !Array.isArray(value.recruitment.pool)) return value
  const temporaryCandidates: unknown[] = []
  const pool: unknown[] = []
  for (const candidate of value.recruitment.pool) {
    const temporary = isRecord(candidate) && (candidate.origin === 'temporary'
      || (isRecord(candidate.staff) && candidate.staff.employment === 'temporary'))
    if (temporary) temporaryCandidates.push(candidate)
    else pool.push(candidate)
  }
  return { ...value, recruitment: { ...value.recruitment, pool }, temporary_candidates: temporaryCandidates }
}

// DEC-STAFF-011 / DEC-Q2-001：旧档 Staff 没有休养与外派字段，读档时分别补 0 与未外派；
// 只改内存对象，不重写磁盘。
function migrateStaffRestField(value: unknown): unknown {
  if (!isRecord(value)) return value
  const migrate = (staff: unknown) => {
    if (!isRecord(staff)) return staff
    const withRest = !Object.hasOwn(staff, 'rest_until_week') ? { ...staff, rest_until_week: 0 } : staff
    const withDispatch = !Object.hasOwn(withRest, 'dispatch_until_week') || !Object.hasOwn(withRest, 'dispatch_ability')
      ? { ...withRest, dispatch_until_week: 0, dispatch_ability: '' }
      : withRest
    // M0 §14.20：撤回计划缺失按"不撤回"补 null（新档必须显式写 null）。
    return Object.hasOwn(withDispatch, 'release_after_week') ? withDispatch : { ...withDispatch, release_after_week: null }
  }
  const next: Record<string, unknown> = {
    ...value,
    staff: Array.isArray(value.staff) ? value.staff.map(migrate) : value.staff,
  }
  if (isRecord(value.recruitment) && Array.isArray(value.recruitment.pool)) {
    next.recruitment = {
      ...value.recruitment,
      pool: value.recruitment.pool.map((candidate) => isRecord(candidate) && Object.hasOwn(candidate, 'staff')
        ? { ...candidate, staff: migrate(candidate.staff) }
        : candidate),
    }
  }
  if (Array.isArray(value.temporary_candidates)) {
    next.temporary_candidates = value.temporary_candidates.map((candidate) =>
      isRecord(candidate) && Object.hasOwn(candidate, 'staff') ? { ...candidate, staff: migrate(candidate.staff) } : candidate)
  }
  return next
}

// 旧六维键 → 七维键（M0 §14.20）。postproduction 同时喂给摄影与声音，
// 因为旧数据无法区分两者强弱；此后两维独立成长。
const ABILITY_KEYS = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination'] as const
const LEGACY_ABILITY_SOURCE: Record<string, readonly string[]> = {
  original_art: ['original_art', 'drawing'],
  coordination: ['coordination', 'management'],
  photography: ['photography', 'postproduction'],
  sound: ['sound', 'postproduction'],
}

function migrateAbilityRecord(value: unknown, kind: 'number' | 'boolean'): unknown {
  if (!isRecord(value)) return value
  const fallback = kind === 'boolean' ? false : 0
  const out: Record<string, unknown> = {}
  for (const ability of ABILITY_KEYS) {
    const sources = LEGACY_ABILITY_SOURCE[ability] ?? [ability]
    let picked: unknown
    for (const source of sources) {
      if (Object.hasOwn(value, source) && typeof value[source] === kind) {
        picked = value[source]
        break
      }
    }
    out[ability] = picked ?? fallback
  }
  return out
}

// 旧工作项的单一 ability 按 key 补主辅能力（员工系统正式设计基线 §3）。
const SECONDARY_BY_ITEM_KEY: Record<string, string> = {
  series_composition: 'direction',
  script: 'direction',
  storyboard: 'planning',
  episode_direction_plan: 'coordination',
  editing: 'direction',
  layout: 'animation',
  key_animation: 'animation',
  animation: 'original_art',
  inbetween: 'original_art',
  character_design: 'planning',
  art_setting: 'planning',
  background: 'coordination',
  art: 'coordination',
  coloring: 'coordination',
  composite: 'direction',
  op_ed: 'direction',
  music: 'direction',
  sound_control: 'direction',
  sound_mix: 'direction',
  delivery_master: 'photography',
}
const LEGACY_ITEM_ABILITY: Record<string, string> = {
  drawing: 'original_art',
  management: 'coordination',
  postproduction: 'photography',
}

function migrateWorkItem(value: unknown): unknown {
  if (!isRecord(value)) return value
  const ability = typeof value.ability === 'string' ? (LEGACY_ITEM_ABILITY[value.ability] ?? value.ability) : value.ability
  let secondary: string | null = null
  if (Object.hasOwn(value, 'secondary_ability')) {
    secondary = typeof value.secondary_ability === 'string' ? value.secondary_ability : null
  } else if (typeof value.key === 'string') {
    const mapped = SECONDARY_BY_ITEM_KEY[value.key] ?? null
    secondary = mapped === ability ? null : mapped
  }
  return {
    ...value,
    ability,
    secondary_ability: secondary,
    polish_work_done: typeof value.polish_work_done === 'number' ? value.polish_work_done : 0,
    polish_weeks: typeof value.polish_weeks === 'number' ? value.polish_weeks : 0,
  }
}

// 七维能力迁移：名册、招聘池、临时候选、离岗快照与 Archive 团队履历都要走同一条映射。
function migrateSevenAbilities(value: unknown): unknown {
  if (!isRecord(value)) return value
  const migrateStaff = (staff: unknown) => {
    if (!isRecord(staff)) return staff
    return {
      ...staff,
      abilities: migrateAbilityRecord(staff.abilities, 'number'),
      experience: migrateAbilityRecord(staff.experience, 'number'),
      potential: migrateAbilityRecord(staff.potential, 'number'),
      revealed_potential: migrateAbilityRecord(staff.revealed_potential, 'boolean'),
    }
  }
  const migrateCandidate = (candidate: unknown) => isRecord(candidate) && Object.hasOwn(candidate, 'staff')
    ? { ...candidate, staff: migrateStaff(candidate.staff) }
    : candidate
  const next: Record<string, unknown> = {
    ...value,
    staff: Array.isArray(value.staff) ? value.staff.map(migrateStaff) : value.staff,
  }
  if (isRecord(value.recruitment)) {
    next.recruitment = {
      ...value.recruitment,
      pool: Array.isArray(value.recruitment.pool) ? value.recruitment.pool.map(migrateCandidate) : value.recruitment.pool,
      free_pool: Array.isArray(value.recruitment.free_pool)
        ? value.recruitment.free_pool.map(migrateCandidate)
        : value.recruitment.free_pool,
    }
  }
  if (Array.isArray(value.temporary_candidates)) next.temporary_candidates = value.temporary_candidates.map(migrateCandidate)
  if (Array.isArray(value.works)) {
    next.works = value.works.map((work) => {
      if (!isRecord(work)) return work
      const migrateItems = (items: unknown) => (Array.isArray(items) ? items.map(migrateWorkItem) : items)
      return {
        ...work,
        contributor_snapshots: Array.isArray(work.contributor_snapshots)
          ? work.contributor_snapshots.map((snapshot) => (isRecord(snapshot) && isRecord(snapshot.abilities)
            ? { ...snapshot, abilities: migrateAbilityRecord(snapshot.abilities, 'number') }
            : snapshot))
          : work.contributor_snapshots,
        common: isRecord(work.common) ? { ...work.common, items: migrateItems(work.common.items) } : work.common,
        episodes: Array.isArray(work.episodes)
          ? work.episodes.map((episode) => (isRecord(episode) && Array.isArray(episode.stages)
            ? {
                ...episode,
                stages: episode.stages.map((stage) => (isRecord(stage)
                  ? { ...stage, items: migrateItems(stage.items) }
                  : stage)),
              }
            : episode))
          : work.episodes,
      }
    })
  }
  if (isRecord(value.archive) && Array.isArray(value.archive.works)) {
    next.archive = {
      ...value.archive,
      works: value.archive.works.map((record) => (isRecord(record) && Array.isArray(record.team)
        ? {
            ...record,
            team: record.team.map((member) => (isRecord(member) && isRecord(member.abilities)
              ? { ...member, abilities: migrateAbilityRecord(member.abilities, 'number') }
              : member)),
          }
        : record)),
    }
  }
  return next
}

export function decodeV4SaveRecord(value: unknown): V4SaveRecord | null {
  if (value === undefined) return null
  if (!isRecord(value)) throw new V4SaveError('SAVE_CORRUPT', '存档损坏或版本不受支持。')
  if (!Number.isSafeInteger(value.version)) throw new V4SaveError('SAVE_CORRUPT', '存档损坏或版本不受支持。')
  if (value.version !== 4) {
    throw new V4SaveError('SAVE_VERSION_UNSUPPORTED', `v${String(value.version)} 存档不兼容周制经营 v4，请新开游戏；旧存档未被覆盖。`)
  }
  if (!exactFields(value, ['version', 'savedAt', 'rules_version', 'state']) || typeof value.savedAt !== 'string'
    || !Number.isFinite(Date.parse(value.savedAt)) || typeof value.rules_version !== 'string' || value.rules_version.trim().length === 0) {
    throw new V4SaveError('SAVE_CORRUPT', '存档损坏或版本不受支持。')
  }
  const state = migrateSevenAbilities(migrateStaffRestField(migrateLegacyTemporaryCandidates(value.state)))
  if (!isV4GameState(state)) throw new V4SaveError('SAVE_CORRUPT', '存档损坏或版本不受支持。')
  return { version: 4, savedAt: value.savedAt, rules_version: value.rules_version, state }
}

function openDatabase(): Promise<DatabaseLike> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/* 读一次当前槽位并解码。读档与「标题页看看有没有档」共用这一条路径，
   两边的校验、迁移与错误码因此不可能分叉。 */
function readRecord(): Promise<V4SaveRecord | null> {
  return openDatabase().then((database) => new Promise<V4SaveRecord | null>((resolve, reject) => {
    try {
      const transaction = database.transaction(storeName, 'readonly')
      const request = transaction.objectStore(storeName).get(saveKey)
      transaction.oncomplete = () => {
        database.close()
        try {
          resolve(decodeV4SaveRecord(request.result))
        } catch (error) {
          reject(error)
        }
      }
      transaction.onerror = () => {
        database.close()
        reject(new V4SaveError('SAVE_CORRUPT', '读取失败，存档记录未被改写。', { cause: transaction.error }))
      }
      transaction.onabort = () => {
        database.close()
        reject(new V4SaveError('SAVE_CORRUPT', '读取失败，存档记录未被改写。', { cause: transaction.error }))
      }
    } catch (cause) {
      database.close()
      reject(new V4SaveError('SAVE_CORRUPT', '读取失败，存档记录未被改写。', { cause }))
    }
  }))
}

export async function loadGameV4(): Promise<{ state: V4GameState; rulesVersion: string } | null> {
  const decoded = await readRecord()
  return decoded ? { state: decoded.state, rulesVersion: decoded.rules_version } : null
}

/* 标题页只要「有没有档、停在第几周」，不把整份状态搬进界面层。 */
export async function peekSave(): Promise<{ week: number; savedAt: string } | null> {
  const decoded = await readRecord()
  return decoded ? { week: decoded.state.company.week, savedAt: decoded.savedAt } : null
}

/* 入参只做运行时校验：界面侧用的是自己的读模型类型，字段是核心 JSON 的子集，
   类型上对不齐但磁盘上写进去的是同一份状态。isV4GameState 是唯一的准入门槛。 */
export async function saveGameV4(state: unknown, overwrite = false): Promise<'saved' | 'occupied'> {
  if (!isV4GameState(state)) throw new V4SaveError('SAVE_CORRUPT', '经营数据无效，已有存档未被覆盖。')
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    try {
      const transaction = database.transaction(storeName, 'readwrite')
      const store = transaction.objectStore(storeName)
      let occupied = false
      let written = false
      let unsupportedExistingVersion = false
      const existing = store.get(saveKey)
      existing.onsuccess = () => {
        occupied = existing.result !== undefined
        if (occupied && overwrite && (!isRecord(existing.result) || existing.result.version !== 4)) {
          unsupportedExistingVersion = true
          transaction.abort()
          return
        }
        if (!occupied || overwrite) {
          const record: V4SaveRecord = {
            version: 4,
            savedAt: new Date().toISOString(),
            rules_version: V4_RULES_VERSION,
            state,
          }
          store.put(record, saveKey)
          written = true
        }
      }
      transaction.oncomplete = () => {
        database.close()
        resolve(written ? 'saved' : 'occupied')
      }
      transaction.onerror = () => {
        database.close()
        reject(new V4SaveError('SAVE_FAILED', '保存失败，已有存档未被覆盖。', { cause: transaction.error }))
      }
      transaction.onabort = () => {
        database.close()
        reject(unsupportedExistingVersion
          ? new V4SaveError('SAVE_VERSION_UNSUPPORTED', '旧版存档不兼容多项目 v4，请新开游戏；原存档未被覆盖。')
          : new V4SaveError('SAVE_FAILED', '保存失败，已有存档未被覆盖。', { cause: transaction.error }))
      }
    } catch (cause) {
      database.close()
      reject(new V4SaveError('SAVE_FAILED', '保存失败，已有存档未被覆盖。', { cause }))
    }
  })
}
