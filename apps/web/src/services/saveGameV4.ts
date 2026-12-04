import { validateStateV4 } from './gameV4'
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
const DERIVED_SAVE_FIELDS = new Set([
  'risk', 'preview', 'company_overview', 'week_receipt', 'target_effective',
])

function assertNoDerivedSaveFields(value: unknown, path = 'state', ancestors = new WeakSet<object>()): void {
  if (Array.isArray(value)) {
    if (ancestors.has(value)) throw new V4SaveError('SAVE_CORRUPT', '存档包含循环引用。')
    ancestors.add(value)
    value.forEach((entry, index) => assertNoDerivedSaveFields(entry, `${path}[${index}]`, ancestors))
    ancestors.delete(value)
    return
  }
  if (!isRecord(value)) return
  if (ancestors.has(value)) throw new V4SaveError('SAVE_CORRUPT', '存档包含循环引用。')
  ancestors.add(value)
  for (const [key, child] of Object.entries(value)) {
    if (DERIVED_SAVE_FIELDS.has(key)) {
      throw new V4SaveError('SAVE_CORRUPT', `存档不得包含派生字段 ${path}.${key}。`)
    }
    assertNoDerivedSaveFields(child, `${path}.${key}`, ancestors)
  }
  ancestors.delete(value)
}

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
  return {
    ...value,
    recruitment: { ...value.recruitment, pool },
    temporary_candidates: temporaryCandidates,
  }
}


const STAFF_ABILITY_KEYS = [
  'planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination',
] as const
const LEGACY_STAFF_ABILITY_KEYS = [
  'planning', 'direction', 'drawing', 'animation', 'management', 'postproduction',
] as const

// 完整旧六维 → 完整新七维。异常、混合或未知字段原样保留，交给严格 Schema 拒绝，
// 不能用 0/false 静默填充损坏存档。
function migrateAbilityRecord(value: unknown): unknown {
  if (!isRecord(value)) return value
  const isCurrent = exactFields(value, STAFF_ABILITY_KEYS)
  if (isCurrent) return value
  const isLegacy = exactFields(value, LEGACY_STAFF_ABILITY_KEYS)
  if (!isLegacy) return value
  return {
    planning: value.planning,
    direction: value.direction,
    original_art: value.drawing,
    animation: value.animation,
    photography: value.postproduction,
    sound: value.postproduction,
    coordination: value.management,
  }
}

const SOUND_WORK_ITEM_KEYS = new Set(['music', 'sound_mix', 'sound_control'])
const PHOTO_WORK_ITEM_KEYS = new Set(['composite', 'editing'])
const COORDINATION_WORK_ITEM_KEYS = new Set(['delivery_master'])
const DIRECTION_WORK_ITEM_KEYS = new Set(['op_ed'])

function migrateWorkItemAbility(value: unknown): unknown {
  if (!isRecord(value) || typeof value.key !== 'string' || typeof value.ability !== 'string') return value
  let ability = value.ability
  if (SOUND_WORK_ITEM_KEYS.has(value.key) && ability === 'postproduction') ability = 'sound'
  else if (PHOTO_WORK_ITEM_KEYS.has(value.key) && (ability === 'postproduction' || ability === 'direction')) ability = 'photography'
  else if (COORDINATION_WORK_ITEM_KEYS.has(value.key) && ability === 'postproduction') ability = 'coordination'
  else if (DIRECTION_WORK_ITEM_KEYS.has(value.key) && ability === 'postproduction') ability = 'direction'
  else if (ability === 'drawing') ability = 'original_art'
  else if (ability === 'management') ability = 'coordination'
  else if (ability === 'postproduction') ability = 'photography'
  return ability === value.ability ? value : { ...value, ability }
}

function migrateSevenDimensionStaffState(value: unknown): unknown {
  if (!isRecord(value)) return value

  const migrateStaff = (staff: unknown) => {
    if (!isRecord(staff)) return staff
    const legacyRoles: Record<string, string> = {
      director: '监督',
      animation_director: '监督',
      production_manager: '监督',
      scriptwriter: '脚本',
      key_animator: '作画',
      animator: '作画',
      postproduction: '摄影',
    }
    const role = typeof staff.role === 'string' ? (legacyRoles[staff.role] ?? staff.role) : staff.role
    return {
      ...staff,
      role,
      abilities: migrateAbilityRecord(staff.abilities),
      experience: migrateAbilityRecord(staff.experience),
      potential: migrateAbilityRecord(staff.potential),
      revealed_potential: migrateAbilityRecord(staff.revealed_potential),
      release_after_week: Object.hasOwn(staff, 'release_after_week') ? staff.release_after_week : null,
    }
  }
  const migrateCandidate = (candidate: unknown) => isRecord(candidate) && Object.hasOwn(candidate, 'staff')
    ? { ...candidate, staff: migrateStaff(candidate.staff) }
    : candidate
  const migrateSnapshot = (snapshot: unknown) => isRecord(snapshot) && isRecord(snapshot.abilities)
    ? { ...snapshot, abilities: migrateAbilityRecord(snapshot.abilities) }
    : snapshot
  const migrateMember = (member: unknown) => {
    if (!isRecord(member)) return member
    const next: Record<string, unknown> = isRecord(member.abilities)
      ? { ...member, abilities: migrateAbilityRecord(member.abilities) }
      : { ...member }
    if (isRecord(member.experience)) next.experience = migrateAbilityRecord(member.experience)
    if (isRecord(member.revealed_potential)) next.revealed_potential = migrateAbilityRecord(member.revealed_potential)
    if (Array.isArray(member.maxed_dimensions)) {
      next.maxed_dimensions = member.maxed_dimensions.flatMap((ability) => {
        if (ability === 'drawing') return ['original_art']
        if (ability === 'management') return ['coordination']
        if (ability === 'postproduction') return ['photography', 'sound']
        return [ability]
      }).filter((ability, index, values) => values.indexOf(ability) === index)
    }
    return next
  }

  const next: Record<string, unknown> = {
    ...value,
    staff: Array.isArray(value.staff) ? value.staff.map(migrateStaff) : value.staff,
  }
  if (isRecord(value.recruitment)) {
    next.recruitment = {
      ...value.recruitment,
      pool: Array.isArray(value.recruitment.pool) ? value.recruitment.pool.map(migrateCandidate) : value.recruitment.pool,
      free_pool: Array.isArray(value.recruitment.free_pool) ? value.recruitment.free_pool.map(migrateCandidate) : value.recruitment.free_pool,
    }
  }
  if (Array.isArray(value.temporary_candidates)) next.temporary_candidates = value.temporary_candidates.map(migrateCandidate)
  if (Array.isArray(value.suppliers)) {
    next.suppliers = value.suppliers.map((supplier) => {
      if (!isRecord(supplier) || !Array.isArray(supplier.specialties)) return supplier
      const id = typeof supplier.id === 'string' ? supplier.id : ''
      const specialties: unknown[] = []
      for (const specialty of supplier.specialties) {
        if (specialty === 'drawing') specialties.push('original_art')
        else if (specialty === 'management') specialties.push('coordination')
        else if (specialty === 'postproduction') {
          if (id === 'supplier_sound') specialties.push('sound')
          else specialties.push('photography', 'sound')
        } else if (specialty === 'direction' && id === 'supplier_edit') specialties.push('photography')
        else specialties.push(specialty)
      }
      return { ...supplier, specialties }
    })
  }

  if (Array.isArray(value.works)) {
    next.works = value.works.map((work) => {
      if (!isRecord(work)) return work
      const migrateItems = (items: unknown) => Array.isArray(items) ? items.map(migrateWorkItemAbility) : items
      return {
        ...work,
        contributor_snapshots: Array.isArray(work.contributor_snapshots)
          ? work.contributor_snapshots.map(migrateSnapshot)
          : work.contributor_snapshots,
        common: isRecord(work.common) ? { ...work.common, items: migrateItems(work.common.items) } : work.common,
        episodes: Array.isArray(work.episodes) ? work.episodes.map((episode) => {
          if (!isRecord(episode) || !Array.isArray(episode.stages)) return episode
          return {
            ...episode,
            stages: episode.stages.map((stage) => isRecord(stage)
              ? { ...stage, items: migrateItems(stage.items) }
              : stage),
          }
        }) : work.episodes,
      }
    })
  }

  if (isRecord(value.archive)) {
    const archive: Record<string, unknown> = { ...value.archive }
    if (Array.isArray(value.archive.works)) {
      archive.works = value.archive.works.map((record) => isRecord(record) && Array.isArray(record.team)
        ? { ...record, team: record.team.map(migrateMember) }
        : record)
    }
    if (isRecord(value.archive.company_result)) {
      const result = value.archive.company_result
      const companyResult: Record<string, unknown> = { ...result }
      if (isRecord(result.team) && Array.isArray(result.team.core_members)) {
        const members = result.team.core_members.map(migrateMember)
        const sum = (field: 'abilities' | 'experience', member: unknown) => {
          if (!isRecord(member)) return 0
          const record = member[field]
          if (!isRecord(record)) return 0
          return STAFF_ABILITY_KEYS.reduce<number>((total, ability) => {
            const amount = record[ability]
            return total + (typeof amount === 'number' && Number.isSafeInteger(amount) ? amount : 0)
          }, 0)
        }
        const abilityTotal = members.reduce<number>((total, member) => total + sum('abilities', member), 0)
        const experienceTotal = members.reduce<number>((total, member) => total + sum('experience', member), 0)
        const revealedTotal = members.reduce<number>((total, member) => {
          if (!isRecord(member)) return total
          const revealed = member.revealed_potential
          if (!isRecord(revealed)) return total
          return total + STAFF_ABILITY_KEYS.filter((ability) => revealed[ability] === true).length
        }, 0)
        const maxedTotal = members.reduce<number>((total, member) => total
          + (isRecord(member) && Array.isArray(member.maxed_dimensions) ? member.maxed_dimensions.length : 0), 0)
        companyResult.team = {
          ...result.team,
          core_members: members,
          average_ability: members.length === 0 ? 0 : Math.floor(abilityTotal / (members.length * STAFF_ABILITY_KEYS.length)),
          current_experience: experienceTotal,
          revealed_potential_dimensions: revealedTotal,
          maxed_dimensions: maxedTotal,
        }
      }
      if (isRecord(result.best_work) && Array.isArray(result.best_work.team)) {
        companyResult.best_work = { ...result.best_work, team: result.best_work.team.map(migrateMember) }
      }
      archive.company_result = companyResult
    }
    next.archive = archive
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
  assertNoDerivedSaveFields(value.state)
  const state = migrateSevenDimensionStaffState(migrateLegacyTemporaryCandidates(value.state))
  if (!isV4GameState(state)) {
    throw new V4SaveError('SAVE_CORRUPT', '存档损坏或版本不受支持。')
  }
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

export async function loadGameV4(): Promise<{ state: V4GameState; rulesVersion: string } | null> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    try {
      const transaction = database.transaction(storeName, 'readonly')
      const request = transaction.objectStore(storeName).get(saveKey)
      transaction.oncomplete = () => {
        database.close()
        try {
          const decoded = decodeV4SaveRecord(request.result)
          if (!decoded) {
            resolve(null)
            return
          }
          validateStateV4(decoded.state).then(
            () => resolve({ state: decoded.state, rulesVersion: decoded.rules_version }),
            (cause) => reject(new V4SaveError('SAVE_CORRUPT', '核心拒绝此存档，当前经营状态与存档均未改变。', { cause })),
          )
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
  })
}

/* 标题页只想知道「有没有档、停在第几周」：读原始记录就够了，
   不做迁移也不叫核心校验，免得开局前先把整份状态搬进内存。 */
export async function peekSave(): Promise<{ week: number; savedAt: string } | null> {
  const database = await openDatabase()
  return new Promise<{ week: number; savedAt: string } | null>((resolve, reject) => {
    try {
      const transaction = database.transaction(storeName, 'readonly')
      const request = transaction.objectStore(storeName).get(saveKey)
      transaction.oncomplete = () => {
        database.close()
        const value = request.result
        if (value === undefined) { resolve(null); return }
        if (!isRecord(value) || value.version !== 4 || typeof value.savedAt !== 'string'
          || !isRecord(value.state) || !isRecord(value.state.company) || !Number.isSafeInteger(value.state.company.week)) {
          /* 版本不对或形状不对，就当没有可读的档；读档本身会给出具体原因。 */
          resolve(null)
          return
        }
        resolve({ week: value.state.company.week as number, savedAt: value.savedAt })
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
  })
}

export async function saveGameV4(state: unknown, overwrite = false): Promise<'saved' | 'occupied'> {
  assertNoDerivedSaveFields(state)
  if (!isV4GameState(state)) throw new V4SaveError('SAVE_CORRUPT', '经营数据无效，已有存档未被覆盖。')
  try {
    await validateStateV4(state)
  } catch (cause) {
    throw new V4SaveError('SAVE_CORRUPT', '核心拒绝此经营状态，已有存档未被覆盖。', { cause })
  }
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
