// v4 招聘规则参考实现（oracle，纯函数）。
//
// 定位与 scripts/check-handover-cases.mjs 相同：这不是游戏运行时，而是规则样本。
// M2/M3 的 C++ 领域实现必须给出与本模块一致的结论；若规则要改，先改用例与
// M0_CONTRACT_FREEZE §14.7，再改实现。
//
// 契约依据：M0_CONTRACT_FREEZE §14.7（#53 裁决）、DECISION_LOG §17 Q3、DEC-STAFF-006/007。
// 目标 Staff 形状 = signing_fee + weekly_salary（PR #94 后的 v4 契约）；
// M1 model.hpp 仍含 project_fee 属已知缺口（M0 §14.3），本模块不以其为目标。
//
// 全部数值为 [PLACEHOLDER]（见 DEFAULT_PARAMS），由 #59/#58 标定；
// 职业→能力映射是 DEC-STAFF-006 留给员工模块的提案，未冻结。
//
// 随机：逐位镜像 packages/game-core/src/v4/kernel.cpp 的 draw/splitmix64/hash_text，
// 坐标 (seed, week, stream, purpose, index)，无计数器、无调用顺序依赖。
// purpose 坐标：hash_text('recruit')（常规生成）、hash_text('recruit_regular')（轮换选槽）、
// hash_text('recruit_scout')（scout 生成）。候选内部用 index*16+k 展开子坐标（k=0..15）。

import { Stream, hashText, draw, drawBelow } from './coordinate-random.mjs'

export { Stream, hashText, draw, drawBelow }

export const ABILITIES = Object.freeze([
  'planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination',
])

// DEC-STAFF-006 八职业。主能力映射为提案（最终映射表由员工/制作模块细化）。
export const PROFESSIONS = Object.freeze([
  '作画', '演出', '脚本', '摄影', '监督', '音乐', '声优', '美术',
])
export const STAFF_SURNAMES = Object.freeze([
  '林', '陈', '许', '周', '沈', '苏', '陆', '顾', '江', '叶', '程', '秦', '唐', '宋', '温', '白',
  '夏', '洛', '云', '韩', '楚', '谢', '裴', '季', '姜', '梁', '杜', '卢', '薛', '严', '段', '柯',
])
export const STAFF_GIVEN_NAMES = Object.freeze([
  '清和', '望舒', '星野', '春树', '夏目', '秋澄', '冬司', '千寻', '结月', '铃音', '澪', '莲',
  '椿', '杏', '柚', '凪', '悠真', '直树', '和彦', '修司', '明坂', '惠子', '美咲', '纱织',
  '千夏', '奈绪', '里奈', '菜穗', '由纪', '智也', '健太', '翔太', '莲司', '昴', '凉介', '瞬',
  '海斗', '阳菜', '结衣', '凛',
])
export const PROFESSION_ABILITY = Object.freeze({
  '作画': 'original_art',
  '演出': 'direction',
  '脚本': 'planning',
  '摄影': 'photography',
  '监督': 'direction',
  '音乐': 'sound',
  '声优': 'sound',
  '美术': 'original_art',
})

// DEC-STAFF-007 八个特性原型（标签占位，效果不在本模块范围）。
export const TALENT_ARCHETYPES = Object.freeze([
  'burst_drain', 'steady_floor', 'mentor_boost', 'team_smooth',
  'fast_push', 'deadline_calm', 'slow_polish', 'genre_specialist',
])

export const DEFAULT_PARAMS = Object.freeze({
  scout_fee: 50000,            // [PLACEHOLDER]
  scout_count: 1,              // [PLACEHOLDER] 每次 scout 生成候选数
  scout_window_weeks: 2,       // [PLACEHOLDER] 讨论范围 1–2 周
  pool_cap: 6,                 // [PLACEHOLDER] 常规池上限（scout 候选另计）
  reappear_cooldown_weeks: 12, // [M7_TEMP] 被换下后回自由池的冷却周数（2→12：原值让人才市场成为约 10 人封闭循环）
  free_pool_cap: 8,            // [PLACEHOLDER] 自由池上限，超出丢最旧
  rotate_count: 2,             // [PLACEHOLDER] 每周部分轮换的常规候选数
  ssr_rate: 30,                // [PLACEHOLDER] 千分比
  sr_rate: 150,                // [PLACEHOLDER] 千分比
  pity_sr: 10,                 // [PLACEHOLDER] 讨论值，未冻结
  pity_ssr: 50,                // [PLACEHOLDER] 讨论值，未冻结
  signing_fee_per_ability: 1000,   // [PLACEHOLDER]
  salary_base: 20000,              // [PLACEHOLDER]
  salary_per_primary: 300,         // [PLACEHOLDER]
  content_pool_cap: 2,             // [M7_TEMP] 内容候选同屏上限（议题 #234，独立供给源）
  content_window_weeks: 3,         // [M7_TEMP] 内容候选签约窗口（周）
})

// 声望 Tier 边界与 runtime.cpp 的 reputation_tier 保持一致（T0–T7）。
export function reputationTier(reputation) {
  if (reputation < 100) return 0
  if (reputation < 250) return 1
  if (reputation < 600) return 2
  if (reputation < 2000) return 3
  if (reputation < 10000) return 4
  if (reputation < 60000) return 5
  if (reputation < 300000) return 6
  return 7
}

// ---- 坐标式随机（共享 kernel.cpp 参考实现）----

export const PURPOSE = Object.freeze({
  recruit: hashText('recruit'),
  recruit_regular: hashText('recruit_regular'),
  recruit_scout: hashText('recruit_scout'),
  recruit_content: hashText('recruit_content'),
})

// ---- 候选生成 ----

function tierOf(roll, pity, params) {
  if (roll < params.ssr_rate || pity.since_ssr >= params.pity_ssr) return 'ssr'
  if (roll < params.sr_rate || pity.since_sr >= params.pity_sr) return 'sr'
  return 'n'
}

// 保底计数推进：抽出 sr/ssr 重置对应计数；语义为提案，阈值 [PLACEHOLDER]。
export function advancePity(pity, tier) {
  return {
    since_sr: tier === 'n' ? pity.since_sr + 1 : 0,
    since_ssr: tier === 'ssr' ? 0 : pity.since_ssr + 1,
  }
}

export function generateCandidate(seed, week, index, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const pity = opts.pity ?? { since_sr: 0, since_ssr: 0 }
  const purpose = opts.purpose ?? PURPOSE.recruit
  const sub = (k) => draw(seed, week, Stream.staff, purpose, index * 16 + k)
  const subBelow = (k, bound) => sub(k) % bound

  const profession = opts.profession ?? PROFESSIONS[subBelow(1, PROFESSIONS.length)]
  const primaryAbility = PROFESSION_ABILITY[profession]
  const tier = tierOf(subBelow(0, 1000), pity, params)

  const primaryRange = { n: [20, 31], sr: [45, 31], ssr: [65, 36] }[tier]
  const primary = primaryRange[0] + subBelow(2, primaryRange[1])

  const abilityValues = ABILITIES.map((ability, i) =>
    ability === primaryAbility ? primary : 5 + subBelow(3 + i, 41))
  // #54：主能力与非主能力的潜力分别使用稳定子坐标 k=11 / k=12；
  // 旧实现共用 k=9 且与第 7 维能力抽样重叠，两路分布无法独立标定。
  const potentialValues = abilityValues.map((value, i) =>
    Math.min(100, value + (ABILITIES[i] === primaryAbility ? 10 + subBelow(11, 31) : subBelow(12, 41))))
  const abilitySum = abilityValues.reduce((sum, value) => sum + value, 0)
  const toAbilityObject = (values) => Object.fromEntries(ABILITIES.map((ability, i) => [ability, values[i]]))

  // 候选姓名取独立子坐标 k=10（姓）/ k=13（名），与能力、潜力的 k=0..12、15 不重叠，
  // 因此不影响既有数值分布；口径与 packages/game-core/src/v4/runtime.cpp 一致。
  const name = STAFF_SURNAMES[subBelow(10, STAFF_SURNAMES.length)]
    + STAFF_GIVEN_NAMES[subBelow(13, STAFF_GIVEN_NAMES.length)]
  const staff = {
    id: `cand_${purpose.toString(16)}_${week}_${index}`,
    name,
    role: profession,
    employment: 'core',
    abilities: toAbilityObject(abilityValues),
    experience: toAbilityObject(ABILITIES.map(() => 0)),
    potential: toAbilityObject(potentialValues),
    revealed_potential: toAbilityObject(ABILITIES.map(() => false)),
    talent_type: TALENT_ARCHETYPES[subBelow(15, TALENT_ARCHETYPES.length)],
    signing_fee: abilitySum * params.signing_fee_per_ability,
    weekly_salary: params.salary_base + primary * params.salary_per_primary,
    fatigue: 0,
    morale: 60,
    release_after_week: null,
    departure_warning: false,
    forced_rest_weeks: 0,
    assignment_work_id: null,
    last_participation: null,
    temporary_contract: null,
  }
  return { staff, tier }
}

// ---- scout 守卫（M0 §5 行 6 / §14.7）----

export function scoutGuard(ctx) {
  const hasRole = ctx.role != null
  const hasFocus = ctx.focus_ability != null
  if (hasRole && hasFocus) return { error: 'INVALID_INPUT' }
  if (hasRole && !PROFESSIONS.includes(ctx.role)) return { error: 'INVALID_INPUT' }
  if (hasFocus && (!ABILITIES.includes(ctx.focus_ability) ||
      !PROFESSIONS.some((profession) => PROFESSION_ABILITY[profession] === ctx.focus_ability))) {
    return { error: 'INVALID_INPUT' }
  }
  if (ctx.company_status !== 'running') return { error: 'INVALID_PHASE' }
  if ((ctx.pending_count ?? 0) > 0) return { error: 'INVALID_PHASE' }
  if (ctx.last_scout_week === ctx.week) return { error: 'INVALID_PHASE' }
  if (ctx.balance < (ctx.fee ?? DEFAULT_PARAMS.scout_fee)) return { error: 'INSUFFICIENT_FUNDS' }
  return { error: null }
}

// scout 结果：新候选 + 推进后的保底计数 + last_scout_week。
// 费用扣款在真实命令中走 Finance 流水；oracle 只报告 fee，不记账。
export function scout(ctx, pool, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const fee = ctx.fee ?? params.scout_fee
  const guard = scoutGuard({ ...ctx, fee })
  if (guard.error) return { error: guard.error }

  let pity = ctx.pity ?? { since_sr: 0, since_ssr: 0 }
  const added = []
  for (let i = 0; i < params.scout_count; i++) {
    const forced = ctx.role ?? (ctx.focus_ability
      ? PROFESSIONS.find((p) => PROFESSION_ABILITY[p] === ctx.focus_ability)
      : undefined)
    const { staff, tier } = generateCandidate(ctx.seed, ctx.week, i, {
      purpose: PURPOSE.recruit_scout,
      profession: forced,
      pity,
      params,
    })
    pity = advancePity(pity, tier)
    added.push({ staff, expires_week: ctx.week + params.scout_window_weeks, origin: 'scout' })
  }
  return {
    error: null,
    pool: [...pool, ...added],
    added_ids: added.map((c) => c.staff.id),
    pity,
    last_scout_week: ctx.week,
    fee,
  }
}

// ---- 窗口到期与部分轮换（周结算固定阶段调用）----

// 窗口语义：expires_week 是首个不可签约周；week >= expires_week 时移除。
export function expireCandidates(pool, week) {
  return pool.filter((c) => !(c.origin === 'scout' && c.expires_week != null && week >= c.expires_week))
}

// 常规池部分轮换：先到期清理，再确定性选 rotate_count 个常规槽替换；
// 未选中的常规候选逐字段不变；scout 候选不参与常规轮换。
// pool_cap 只约束常规候选数量（提案）。
// ---- 项目临时用工（DEC-STAFF-009）----
// 独立于 6 个常规槽：每周刷新一张，被签走或过期后补位。
// 能力档按声望 Tier：T0–T1 42–52、T2–T4 56–65、T5–T7 66–74；
// 只有主能力落在档位内，其余五维压到档位下限（单点补位，不当通才）。
export function temporaryAbilityBand(reputation) {
  if (reputation >= 10000) return [66, 74]
  if (reputation >= 250) return [56, 65]
  return [42, 52]
}

export function generateTemporary(seed, week, index, reputation = 100, opts = {}) {
  const { staff } = generateCandidate(seed, week, index, { ...opts, purpose: PURPOSE.recruit })
  const [low, high] = temporaryAbilityBand(reputation)
  const span = Math.max(1, high - low + 1)
  const primaryAbility = PROFESSION_ABILITY[staff.role]
  const primary = low + (staff.abilities[primaryAbility] % span)
  const abilities = Object.fromEntries(ABILITIES.map((ability) => [ability, ability === primaryAbility ? primary : low]))
  const salary = Math.floor((20000 + primary * 300) * 120 / 100)
  return {
    staff: {
      ...staff,
      employment: 'temporary',
      abilities,
      experience: Object.fromEntries(ABILITIES.map((ability) => [ability, 0])),
      potential: { ...abilities },
      revealed_potential: Object.fromEntries(ABILITIES.map((ability) => [ability, false])),
      weekly_salary: salary,
      signing_fee: salary * 2,
      assignment_work_id: null,
      last_participation: null,
      temporary_contract: null,
    },
    tier: 'temporary',
  }
}

export function refreshTemporary(pool, seed, week, reputation = 100, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const kept = pool.filter((c) => c.origin !== 'temporary')
  const { staff } = generateTemporary(seed, week, params.pool_cap, reputation, opts)
  return [...kept, { staff, origin: 'temporary', expires_week: null }]
}

// ---- 内容候选供给源（议题 #234 / 裁决一）：content/staff 人物卡 ----
// 与临时用工同属独立供给源：不占 6 个常规槽、不参与 rotatePool、不推进保底。
// 窗口语义同 scout：expires_week 为首个不可签约周；到期即移除，下周起该卡可重新被抽到。
// cards 为 staff-card-catalog 的 cards（已按 staff.id 定序）；hiredIds 由调用方从名册取。
export function refreshContentCandidates(pool, seed, week, cards, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const hired = new Set(opts.hiredIds ?? [])
  const next = pool.filter((c) => !(c.expires_week != null && week >= c.expires_week))
  while (next.length < params.content_pool_cap) {
    const available = cards.filter((card) => !hired.has(card.staff.id)
      && !next.some((c) => c.staff.id === card.staff.id))
    if (available.length === 0) break
    const roll = draw(seed, week, Stream.staff, PURPOSE.recruit_content, next.length)
    const card = available[roll % available.length]
    next.push({
      staff: structuredClone(card.staff),
      origin: 'content',
      expires_week: week + params.content_window_weeks,
    })
  }
  return next
}

export function rotatePool(pool, seed, week, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const alive = expireCandidates(pool, week)
  const regulars = alive.filter((c) => c.origin === 'regular')
  const scouts = alive.filter((c) => c.origin === 'scout')

  const available = regulars.map((_, index) => index)
  const slots = []
  for (let i = 0; i < Math.min(params.rotate_count, regulars.length); i++) {
    const roll = drawBelow(seed, week, Stream.staff, PURPOSE.recruit_regular, i, available.length)
    slots.push(available.splice(roll, 1)[0])
  }
  const kept = regulars.filter((_, i) => !slots.includes(i))
  // 被换下的候选回自由池并进入冷却（DEC-STAFF-009 / M0 §14.13）
  const freePool = [...(opts.freePool ?? [])]
  for (const slot of slots.sort((a, b) => a - b)) {
    freePool.push({ ...regulars[slot], expires_week: week + params.reappear_cooldown_weeks })
  }
  const added = []
  for (const slot of slots) {
    const readyIndex = freePool.findIndex((c) => c.expires_week !== null && c.expires_week <= week)
    if (readyIndex >= 0) {
      const [returning] = freePool.splice(readyIndex, 1)
      added.push({ ...returning, expires_week: null })
      continue
    }
    const { staff } = generateCandidate(seed, week, slot, { purpose: PURPOSE.recruit, params })
    added.push({ staff, expires_week: null, origin: 'regular' })
  }
  // 保留最接近解冻的候选（与 Runtime 一致：冷却期内不能被满池挤掉）
  if (freePool.length > params.free_pool_cap) {
    freePool.sort((lhs, rhs) => (lhs.expires_week ?? Infinity) - (rhs.expires_week ?? Infinity))
    freePool.length = params.free_pool_cap
  }
  const regularPool = [...kept, ...added].slice(0, params.pool_cap)
  return {
    pool: [...regularPool, ...scouts],
    freePool,
    added_ids: added.map((c) => c.staff.id)
  }
}

// ---- hire 解包：包装字段不得残留名册 ----

export function unpackOnHire(candidate) {
  return { ...candidate.staff }
}
// ---- 基于通用简历模板的七维坐标生成（Issue #186）----

export function generateCandidateFromTemplate(seed, week, index, template, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const purpose = opts.purpose ?? PURPOSE.recruit
  const sub = (k) => draw(seed, week, Stream.staff, purpose, index * 16 + k)
  const subBelow = (k, bound) => (bound <= 0 ? 0 : sub(k) % bound)

  const profession = template.profession
  const primaryAbility = template.primary_ability ?? PROFESSION_ABILITY[profession]

  const abilityValues = ABILITIES.map((ability, i) => {
    const [minV, maxV] = template.ability_ranges?.[ability] ?? [10, 34]
    const span = Math.max(1, maxV - minV + 1)
    return minV + subBelow(2 + i, span)
  })
  const potentialValues = ABILITIES.map((ability, i) => {
    const [bMin, bMax] = template.potential_bonus_ranges?.[ability] ?? [8, 28]
    const span = Math.max(1, bMax - bMin + 1)
    return Math.min(100, abilityValues[i] + bMin + subBelow(9 + (i % 4), span))
  })
  const toAbilityObject = (values) => Object.fromEntries(ABILITIES.map((ability, i) => [ability, values[i]]))
  const abilityObj = toAbilityObject(abilityValues)
  const primary = abilityObj[primaryAbility]
  const abilitySum = abilityValues.reduce((sum, value) => sum + value, 0)

  const takenNames = opts.takenNames ?? new Set()
  const surnameRoll = sub(10)
  const givenRoll = sub(11)
  let name = ''
  for (let attempt = 0; attempt < STAFF_SURNAMES.length * STAFF_GIVEN_NAMES.length; attempt++) {
    name = STAFF_SURNAMES[(surnameRoll + attempt) % STAFF_SURNAMES.length]
      + STAFF_GIVEN_NAMES[(givenRoll + Math.floor(attempt / STAFF_SURNAMES.length)) % STAFF_GIVEN_NAMES.length]
    if (!takenNames.has(name)) break
  }
  if (takenNames.has(name)) name += `·${sub(12).toString(16)}`

  const variants = template.career_variants ?? []
  const careerSummary = variants.length > 0 ? variants[subBelow(13, variants.length)] : template.title
  const clues = template.clue_pool ?? []
  const clue = clues.length > 0 ? clues[subBelow(14, clues.length)] : ''

  const staff = {
    id: `cand_${purpose.toString(16)}_${week}_${index}`,
    name,
    role: profession,
    employment: 'core',
    abilities: abilityObj,
    experience: toAbilityObject(ABILITIES.map(() => 0)),
    potential: toAbilityObject(potentialValues),
    revealed_potential: toAbilityObject(ABILITIES.map(() => false)),
    talent_type: template.talent_archetype ?? TALENT_ARCHETYPES[subBelow(15, TALENT_ARCHETYPES.length)],
    signing_fee: abilitySum * params.signing_fee_per_ability,
    weekly_salary: params.salary_base + primary * params.salary_per_primary,
    fatigue: 0,
    morale: 60,
    departure_warning: false,
    forced_rest_weeks: 0,
    assignment_work_id: null,
    last_participation: null,
    temporary_contract: null,
    release_after_week: null,
  }
  return {
    staff,
    tier: template.tier_bias ?? 'n',
    template_id: template.template_id,
    career_summary: careerSummary,
    clue,
  }
}
