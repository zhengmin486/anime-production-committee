// 员工系统七维迁移参考实现（oracle，纯函数）。
//
// 依据：M0_CONTRACT_FREEZE §14.20（2026-12-02）、DEC-STAFF-011、
// docs/canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md §2–3。
// 这是规则样本，不是游戏运行时；C++ Runtime / TS 类型 / 内容迁移必须与此一致。
// 只处理 §14.20 明确冻结的确定性迁移与 INV-31；未冻结的数值/公式不在此处补值。

export const OLD_ABILITIES = Object.freeze([
  'planning', 'direction', 'drawing', 'animation', 'management', 'postproduction',
])
export const ABILITIES = Object.freeze([
  'planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination',
])

// §14.20：旧能力 → 新能力。postproduction 对摄影/声音同值复制（中性兼容值）。
export const ABILITY_MAP = Object.freeze({
  planning: ['planning'],
  direction: ['direction'],
  drawing: ['original_art'],
  animation: ['animation'],
  management: ['coordination'],
  postproduction: ['photography', 'sound'],
})

// 工作项主能力迁移。postproduction 按 key/阶段拆分；无法可靠拆分时摄影为主、声音为辅。
const SOUND_KEYS = /dubbing|voice|music|sound|mix|audio|seiyuu|配音|音乐|音响|混音/
const PHOTO_KEYS = /composite|photography|editing|effect|cut|上色|摄影|剪辑|特效/
const MIXED_KEYS = /op_ed|opening|ending|master|母版|终审/

// §14.20 + 设计基线 §3：只对语义明确的工作项补辅能力；无法可靠判断者留 null。
const SECONDARY_MAP = Object.freeze({
  series_comp: 'direction',
  script: 'direction',
  episode_direction_plan: 'coordination',
  storyboard: 'planning',
  layout: 'animation',
  key_animation: 'animation',
  inbetween: 'original_art',
  animation_check: 'original_art',
  background: 'coordination',
  art_check: 'planning',
  color_design: 'coordination',
  composite: 'direction',
  editing: 'direction',
  dubbing: 'direction',
  sound_mix: 'direction',
  delivery_master: 'photography',
  music: 'direction',
})

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const hasSeven = (obj) => isObject(obj) && ABILITIES.every((key) => Object.prototype.hasOwnProperty.call(obj, key))

/** 迁移 abilities / potential / revealed_potential；七键输入原样返回（幂等）。 */
function migrateAbilityMap(source, kind) {
  if (!isObject(source)) return null
  const inputKeys = Object.keys(source)
  const isExperience = kind.endsWith('experience')
  const isRevealedPotential = kind.endsWith('revealed_potential')
  const isSevenShape = ABILITIES.every((key) => inputKeys.includes(key)) && inputKeys.length === ABILITIES.length
  const isLegacyShape = OLD_ABILITIES.every((key) => inputKeys.includes(key)) && inputKeys.length === OLD_ABILITIES.length
  if (!isSevenShape && !isLegacyShape) {
    const unknown = inputKeys.filter((key) => !OLD_ABILITIES.includes(key) && !ABILITIES.includes(key))
    const missing = (isSevenShape ? ABILITIES : OLD_ABILITIES).filter((key) => !inputKeys.includes(key))
    throw new Error(`${kind} 能力键集合非法: ${[...unknown, ...missing].join(',') || inputKeys.join(',')}`)
  }
  if (isSevenShape) {
    for (const key of ABILITIES) {
      const entry = source[key]
      const valid = isRevealedPotential
        ? typeof entry === 'boolean'
        : Number.isInteger(entry) && entry >= 0
          && (isExperience ? entry <= 2_147_483_647 : entry <= 100)
      if (!valid) throw new Error(`${kind}.${key} 类型或数值非法`)
    }
    return Object.fromEntries(ABILITIES.map((key) => [key, source[key]]))
  }

  const converted = {}
  for (const key of OLD_ABILITIES) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) throw new Error(`旧${kind}缺能力键: ${key}`)
    const entry = source[key]
    const valid = isRevealedPotential
      ? typeof entry === 'boolean'
      : Number.isInteger(entry) && entry >= 0
        && (isExperience ? entry <= 2_147_483_647 : entry <= 100)
    if (!valid) throw new Error(`旧${kind}.${key} 类型或数值非法`)
    for (const target of ABILITY_MAP[key]) converted[target] = entry
  }
  const missing = ABILITIES.filter((key) => !Object.prototype.hasOwnProperty.call(converted, key))
  if (missing.length > 0) throw new Error(`旧${kind}缺能力键: ${missing.join(',')}`)
  // 固定输出顺序与 §14.20 七维枚举一致，保证 hash/replay 稳定。
  return Object.fromEntries(ABILITIES.map((key) => [key, converted[key]]))
}

function migrateStaffCard(staff) {
  if (!isObject(staff)) return staff
  return {
    ...staff,
    abilities: migrateAbilityMap(staff.abilities, 'abilities'),
    experience: migrateAbilityMap(staff.experience, 'experience'),
    potential: migrateAbilityMap(staff.potential, 'potential'),
    revealed_potential: migrateAbilityMap(staff.revealed_potential, 'revealed_potential'),
    release_after_week: Object.prototype.hasOwnProperty.call(staff, 'release_after_week') ? staff.release_after_week : null,
  }
}

/** 工作项主辅能力迁移；新增 polish 字段初始化为 0。 */
export function migrateWorkItem(item) {
  if (!isObject(item)) return item
  const oldAbility = item.ability
  if (!OLD_ABILITIES.includes(oldAbility) && !ABILITIES.includes(oldAbility)) {
    throw new Error(`工作项 ${item.id ?? '?'} 能力键非法: ${oldAbility}`)
  }
  let ability = oldAbility
  let secondary = Object.prototype.hasOwnProperty.call(item, 'secondary_ability') ? item.secondary_ability : undefined

  if (OLD_ABILITIES.includes(oldAbility)) {
    if (oldAbility === 'postproduction') {
      const key = String(item.key ?? '')
      if (SOUND_KEYS.test(key) && !PHOTO_KEYS.test(key)) ability = 'sound'
      else if (PHOTO_KEYS.test(key) && !SOUND_KEYS.test(key)) ability = 'photography'
      else if (MIXED_KEYS.test(key)) {
        ability = 'photography'
        if (secondary === undefined) secondary = 'sound'
      } else {
        ability = 'photography'
        if (secondary === undefined) secondary = 'sound'
      }
    } else {
      ability = ABILITY_MAP[oldAbility][0]
    }
  }
  if (secondary === undefined) secondary = SECONDARY_MAP[String(item.key ?? '')] ?? null
  if (secondary !== null && !ABILITIES.includes(secondary)) throw new Error(`工作项 ${item.id ?? '?'} 辅能力非法: ${secondary}`)
  if (secondary === ability) secondary = null

  return {
    ...item,
    ability,
    secondary_ability: secondary,
    polish_work_done: Object.prototype.hasOwnProperty.call(item, 'polish_work_done') ? item.polish_work_done : 0,
    polish_weeks: Object.prototype.hasOwnProperty.call(item, 'polish_weeks') ? item.polish_weeks : 0,
  }
}

const migrateItems = (items) => (Array.isArray(items) ? items.map(migrateWorkItem) : items)
const migrateWork = (work) => {
  if (!isObject(work)) return work
  return {
    ...work,
    common: isObject(work.common) ? { ...work.common, items: migrateItems(work.common.items) } : work.common,
    episodes: Array.isArray(work.episodes)
      ? work.episodes.map((episode) => isObject(episode)
        ? { ...episode, stages: Array.isArray(episode.stages)
          ? episode.stages.map((stage) => isObject(stage) ? { ...stage, items: migrateItems(stage.items) } : stage)
          : episode.stages }
        : episode)
      : work.episodes,
    contributor_snapshots: Array.isArray(work.contributor_snapshots)
      ? work.contributor_snapshots.map((snapshot) => isObject(snapshot) && isObject(snapshot.abilities)
        ? { ...snapshot, abilities: migrateAbilityMap(snapshot.abilities, '快照 abilities') }
        : snapshot)
      : work.contributor_snapshots,
  }
}

function migrateAbilityList(values, kind) {
  if (!Array.isArray(values)) return values
  const mapped = new Set()
  for (const value of values) {
    if (ABILITIES.includes(value)) mapped.add(value)
    else if (value === 'drawing') mapped.add('original_art')
    else if (value === 'management') mapped.add('coordination')
    else if (value === 'postproduction') {
      mapped.add('photography')
      mapped.add('sound')
    } else if (OLD_ABILITIES.includes(value)) mapped.add(value)
    else throw new Error(`${kind} 含未知能力键: ${value}`)
  }
  return ABILITIES.filter((ability) => mapped.has(ability))
}

function migrateCompanyResult(result) {
  if (!isObject(result)) return result
  const next = { ...result }
  if (isObject(result.team) && Array.isArray(result.team.core_members)) {
    next.team = {
      ...result.team,
      core_members: result.team.core_members.map((member) => isObject(member) ? {
        ...member,
        abilities: migrateAbilityMap(member.abilities, 'company_result abilities'),
        experience: migrateAbilityMap(member.experience, 'company_result experience'),
        revealed_potential: migrateAbilityMap(member.revealed_potential, 'company_result revealed_potential'),
        maxed_dimensions: migrateAbilityList(member.maxed_dimensions, 'company_result maxed_dimensions'),
      } : member),
    }
  }
  if (isObject(result.best_work) && Array.isArray(result.best_work.team)) {
    next.best_work = {
      ...result.best_work,
      team: result.best_work.team.map((member) => isObject(member) && isObject(member.abilities)
        ? { ...member, abilities: migrateAbilityMap(member.abilities, 'company_result best_work abilities') }
        : member),
    }
  }
  return next
}

/**
 * 旧 v4 → 七维 v4 迁移。输入不被修改；仅 version=4 可迁移.
 * 覆盖 Staff、招聘池、临时候选、在制项目工作项、交付团队快照与 Archive 团队快照。
 */
export function migrateGameState(state) {
  if (!isObject(state)) throw new Error('存档必须是对象')
  if (state.version !== 4) throw new Error(`不支持的存档版本: ${state.version}`)
  const next = structuredClone(state)
  next.staff = Array.isArray(next.staff) ? next.staff.map(migrateStaffCard) : next.staff
  for (const poolKey of ['pool', 'free_pool']) {
    if (isObject(next.recruitment) && Array.isArray(next.recruitment[poolKey])) {
      next.recruitment[poolKey] = next.recruitment[poolKey].map((entry) =>
        isObject(entry) && isObject(entry.staff) ? { ...entry, staff: migrateStaffCard(entry.staff) } : entry)
    }
  }
  if (Array.isArray(next.temporary_candidates)) {
    next.temporary_candidates = next.temporary_candidates.map((entry) =>
      isObject(entry) && isObject(entry.staff) ? { ...entry, staff: migrateStaffCard(entry.staff) } : entry)
  }
  next.works = Array.isArray(next.works) ? next.works.map(migrateWork) : next.works
  if (isObject(next.archive)) {
    if (Array.isArray(next.archive.works)) {
      next.archive.works = next.archive.works.map((record) => isObject(record) && Array.isArray(record.team)
        ? {
          ...record,
          team: record.team.map((member) => isObject(member) && isObject(member.abilities)
            ? { ...member, abilities: migrateAbilityMap(member.abilities, 'Archive abilities') }
            : member),
        }
        : record)
    }
    if (isObject(next.archive.company_result)) {
      next.archive.company_result = migrateCompanyResult(next.archive.company_result)
    }
  }
  return next
}

/** INV-31：目标七维形状校验；返回错误字符串数组（空数组表示通过）。 */
export function validateSevenDimensionState(state) {
  const errors = []
  if (!isObject(state)) return ['存档必须是对象']
  const checkAbilityMap = (value, where) => {
    if (!isObject(value)) { errors.push(`${where}: 能力对象缺失`); return }
    const keys = Object.keys(value)
    const extra = keys.filter((key) => !ABILITIES.includes(key))
    const missing = ABILITIES.filter((key) => !keys.includes(key))
    if (extra.length) errors.push(`${where}: 非法能力键 ${extra.join(',')}`)
    if (missing.length) errors.push(`${where}: 缺能力键 ${missing.join(',')}`)
    for (const key of ABILITIES) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) continue
      if (!Number.isInteger(value[key]) || value[key] < 0 || value[key] > 100) errors.push(`${where}.${key}: 必须为 0–100 整数`)
    }
  }
  const checkStaff = (staff, where) => {
    if (!isObject(staff)) return
    checkAbilityMap(staff.abilities, `${where}.abilities`)
    checkAbilityMap(staff.potential, `${where}.potential`)
    const experience = staff.experience
    if (!isObject(experience)) {
      errors.push(`${where}.experience: 必须为七维非负整数`)
    } else {
      const keys = Object.keys(experience)
      const extra = keys.filter((key) => !ABILITIES.includes(key))
      const missing = ABILITIES.filter((key) => !keys.includes(key))
      if (extra.length) errors.push(`${where}.experience: 非法能力键 ${extra.join(',')}`)
      if (missing.length) errors.push(`${where}.experience: 缺能力键 ${missing.join(',')}`)
      for (const key of ABILITIES) {
        if (Object.prototype.hasOwnProperty.call(experience, key)
          && (!Number.isInteger(experience[key]) || experience[key] < 0 || experience[key] > 2_147_483_647)) {
          errors.push(`${where}.experience.${key}: 必须为 0–2147483647 整数`)
        }
      }
    }
    if (isObject(staff.abilities) && isObject(staff.potential)) {
      for (const key of ABILITIES) {
        if (Number.isInteger(staff.abilities[key]) && Number.isInteger(staff.potential[key]) && staff.potential[key] < staff.abilities[key]) {
          errors.push(`${where}: potential.${key} < abilities.${key}`)
        }
      }
    }
    const revealed = staff.revealed_potential
    if (!isObject(revealed)) {
      errors.push(`${where}.revealed_potential: 必须为七维布尔值`)
    } else {
      const revealedKeys = Object.keys(revealed)
      const extra = revealedKeys.filter((key) => !ABILITIES.includes(key))
      const missing = ABILITIES.filter((key) => !revealedKeys.includes(key))
      if (extra.length) errors.push(`${where}.revealed_potential: 非法能力键 ${extra.join(',')}`)
      if (missing.length) errors.push(`${where}.revealed_potential: 缺能力键 ${missing.join(',')}`)
      for (const key of ABILITIES) {
        if (typeof revealed[key] !== 'boolean') errors.push(`${where}.revealed_potential.${key}: 必须为布尔值`)
      }
    }
    if (!Object.prototype.hasOwnProperty.call(staff, 'release_after_week')) errors.push(`${where}: 缺 release_after_week`)
    const release = staff.release_after_week
    if (release !== null) {
      if (staff.employment !== 'core') errors.push(`${where}: 非核心员工不得设置 release_after_week`)
      if (!Number.isInteger(release) || release !== state.company?.week) errors.push(`${where}: release_after_week 必须等于当前周`)
      if (staff.assignment_work_id == null) errors.push(`${where}: release_after_week 非空时必须有项目归属`)
    }
  }

  if (Array.isArray(state.staff)) state.staff.forEach((staff, index) => checkStaff(staff, `staff[${index}]`))
  for (const poolKey of ['pool', 'free_pool']) {
    if (Array.isArray(state.recruitment?.[poolKey])) {
      state.recruitment[poolKey].forEach((entry, index) => {
        if (isObject(entry)) checkStaff(entry.staff, `recruitment.${poolKey}[${index}].staff`)
      })
    }
  }
  if (Array.isArray(state.temporary_candidates)) {
    state.temporary_candidates.forEach((entry, index) => {
      if (isObject(entry)) checkStaff(entry.staff, `temporary_candidates[${index}].staff`)
    })
  }
  const checkItem = (item, where) => {
    if (!isObject(item)) return
    if (!ABILITIES.includes(item.ability)) errors.push(`${where}.ability: 非法主能力 ${item.ability}`)
    if (item.secondary_ability !== null && (!ABILITIES.includes(item.secondary_ability) || item.secondary_ability === item.ability)) {
      errors.push(`${where}.secondary_ability: 必须为合法且不同于主能力的七维能力或 null`)
    }
    for (const key of ['polish_work_done', 'polish_weeks']) {
      if (!Number.isInteger(item[key]) || item[key] < 0) errors.push(`${where}.${key}: 必须为非负整数`)
    }
    if (Number.isInteger(item.work_done) && Number.isInteger(item.work_total) && item.work_done < item.work_total) {
      if (item.polish_work_done !== 0 || item.polish_weeks !== 0) errors.push(`${where}: 未完成工作时 polish 字段必须为 0`)
    }
  }
  const checkSnapshot = (snapshot, where) => {
    if (!isObject(snapshot)) {
      errors.push(`${where}: 快照必须是对象`)
      return
    }
    if (Object.prototype.hasOwnProperty.call(snapshot, 'abilities')) {
      checkAbilityMap(snapshot.abilities, `${where}.abilities`)
    }
  }

  const works = Array.isArray(state.works) ? state.works : []
  works.forEach((work, workIndex) => {
    work.common?.items?.forEach((item, index) => checkItem(item, `works[${workIndex}].common.items[${index}]`))
    work.episodes?.forEach((episode, epIndex) => {
      episode.stages?.forEach((stage, stageIndex) => {
        stage.items?.forEach((item, index) => checkItem(item, `works[${workIndex}].episodes[${epIndex}].stages[${stageIndex}].items[${index}]`))
      })
    })
    work.contributor_snapshots?.forEach((snapshot, index) =>
      checkSnapshot(snapshot, `works[${workIndex}].contributor_snapshots[${index}]`))
  })
  state.archive?.works?.forEach((record, recordIndex) => {
    record.team?.forEach((member, memberIndex) =>
      checkSnapshot(member, `archive.works[${recordIndex}].team[${memberIndex}]`))
  })
  const companyResult = state.archive?.company_result
  if (isObject(companyResult)) {
    companyResult.team?.core_members?.forEach((member, index) => {
      const where = `archive.company_result.team.core_members[${index}]`
      if (!isObject(member)) {
        errors.push(`${where}: 必须为对象`)
        return
      }
      checkAbilityMap(member.abilities, `${where}.abilities`)
      checkAbilityMap(member.experience, `${where}.experience`)
      const flags = member.revealed_potential
      if (!isObject(flags) || Object.keys(flags).length !== ABILITIES.length
        || ABILITIES.some((ability) => typeof flags[ability] !== 'boolean')) {
        errors.push(`${where}.revealed_potential: 必须为七维布尔值`)
      }
      if (!Array.isArray(member.maxed_dimensions)
        || member.maxed_dimensions.some((ability) => !ABILITIES.includes(ability))) {
        errors.push(`${where}.maxed_dimensions: 必须只包含七维能力`)
      }
    })
    companyResult.best_work?.team?.forEach((member, index) => {
      if (isObject(member) && Object.prototype.hasOwnProperty.call(member, 'abilities')) {
        checkAbilityMap(member.abilities, `archive.company_result.best_work.team[${index}].abilities`)
      }
    })
  }
  return errors
}

export function migrateAndValidate(state) {
  const migrated = migrateGameState(state)
  return { state: migrated, errors: validateSevenDimensionState(migrated) }
}
