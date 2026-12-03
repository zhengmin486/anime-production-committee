// v4 工期/产能规则参考实现（oracle，纯函数）—— 议题 #63 的双运行时对拍基准。
//
// 定位同 scripts/lib/market-oracle.mjs / supplier-oracle.mjs：规则样本，不是运行时。
// 本模块解决的是 #63 的一个具体缺口：产能曲线（70 点/人周与 DEC-STAFF-008 定点倍率）
// 此前只存在于 packages/game-core/src/v4/kernel.cpp，JS 侧没有任何可独立复算的副本，
// 因此「同一输入下 Runtime 与 TS Oracle 结果一致」这条验收无法被机器检查。
//
// 逐位镜像出处（main@5129102）：
//   kernel.cpp:12   kPointsPerStaffWeek = 70
//   kernel.cpp:182-183 / 196-197  capacity_permille 两档定点倍率
//   kernel.cpp:200-201 points_from_capacity
//   kernel.cpp:21-26 主辅能力 80/20 与 85/15、接手磨合 250‰
//   kernel.cpp:23-24 默契 +5%/部、封顶 200‰
//   kernel.cpp:26    监督换项目团队级扣 100‰
//   kernel.cpp:405-409 周预算 = 专精产能 → 团队系数 → 监督五折
//   kernel.cpp:417-421 单项周上限按工序能力另算一次
//   kernel.cpp:697   接手扣减在 apply_production 内二次取整
//   kernel.cpp:812-822 监督准入矩阵 [M7_TEMP]
//   model.cpp:9      七维能力顺序
// 改规则先改本模块与 M0 / DATA_DICTIONARY，再改实现；任一处漂移由
// scripts/production-calibration.test.mjs 直接失败。

import { readFileSync } from 'node:fs'

// model.cpp:9 —— 能力维度的权威顺序，abilities 数组下标即此顺序。
export const ABILITIES = Object.freeze([
  'planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination',
])

// kernel.cpp:12（DEC-STAFF-008）：1 人周 = 70 工作点。单位：点/人周。
export const POINTS_PER_STAFF_WEEK = 70

// kernel.cpp:21-22：工作项声明辅能力时 S_eff = 80% 主 + 20% 辅。
export const PRIMARY_WITH_SECONDARY_PERMILLE = 800
export const SECONDARY_WEIGHT_PERMILLE = 200
// kernel.cpp:24-25：无辅能力时 S_eff = 85% 主 + 15% 其余六维均值。
export const PRIMARY_WITHOUT_SECONDARY_PERMILLE = 850
export const OTHER_MEAN_PERMILLE = 150
// kernel.cpp:17-18：DEC-STAFF-008 的两档定点倍率端点（S_eff=30 → 650‰、60 → 1000‰）。
export const CAPACITY_FLOOR_PERMILLE = 650
export const CAPACITY_FLOOR_ABILITY = 30
export const CAPACITY_KNEE_PERMILLE = 1000
export const CAPACITY_KNEE_ABILITY = 60
export const CAPACITY_SLOPE_LOW_PERMILLE = 350   // S_eff ∈ (30,60]：30 点跨度加 350‰
export const CAPACITY_SLOPE_HIGH_PERMILLE = 300  // S_eff ∈ (60,100]：40 点跨度加 300‰
// kernel.cpp:25-26：接手磨合与默契。
export const HANDOVER_LOSS_PERMILLE = 250
export const SYNERGY_PER_SHARED_DELIVERY_PERMILLE = 50
export const SYNERGY_CAP_PERMILLE = 200
export const SUPERVISOR_SWITCH_LOSS_PERMILLE = 100
// kernel.cpp:407-409：在任监督的执行预算五折（M0：与监督换项目的团队系数独立叠乘）。
export const SUPERVISOR_BUDGET_DIVISOR = 2

// model.hpp:185-189：企划外包策略缺省 gap_fill —— 玩家不签约也会自动外包并扣款。
// 这条同时影响 #63 的产能读数与 #64 的现金流读数，任何标定必须按开/关分流。
export const DEFAULT_OUTSOURCING_STRATEGY = 'gap_fill'

// DATA_DICTIONARY_V4 §3.6：交付门槛按千分比判定，与 Runtime 的 WorkItem::delivered() 同式。
export function isDelivered(item) {
  return item.work_done * 1000 >= item.deliver_at * item.work_total
}

export function isComplete(item) {
  return item.work_done >= item.work_total
}

// kernel.cpp:158-163 的能力别名归一（drawing/management/postproduction 是历史键名）。
const ABILITY_ALIASES = Object.freeze({
  drawing: 'original_art',
  management: 'coordination',
  postproduction: 'photography',
})

export function normalizeAbility(ability) {
  return ABILITY_ALIASES[ability] ?? ability
}

export function abilityIndex(ability) {
  return ABILITIES.indexOf(normalizeAbility(ability))
}

// model.cpp:87-91：七维数组可能是数字下标或字符串键；测试夹具两种都要能吃下。
export function abilityValue(staff, ability) {
  const index = abilityIndex(ability)
  if (index < 0) return 0
  if (Array.isArray(staff.abilities)) return staff.abilities[index] ?? 0
  return staff.abilities[ABILITIES[index]] ?? 0
}

// kernel.cpp:125-146：职业 → 专精工序。找不到职业时退回最高维。
const SPECIALTY_BY_ROLE = Object.freeze({
  director: 'direction',
  scriptwriter: 'planning',
  animation_director: 'direction',
  key_animator: 'original_art',
  animator: 'animation',
  production_manager: 'coordination',
  postproduction: 'photography',
  作画: 'original_art',
  演出: 'direction',
  脚本: 'planning',
  摄影: 'photography',
  监督: 'direction',
  音乐: 'sound',
  声优: 'sound',
  美术: 'original_art',
  后期: 'photography',
})

export function staffSpecialty(staff) {
  if (SPECIALTY_BY_ROLE[staff.role]) return SPECIALTY_BY_ROLE[staff.role]
  let best = -1
  let bestIndex = 0
  for (let i = 0; i < ABILITIES.length; i++) {
    if (abilityValue(staff, ABILITIES[i]) > best) {
      best = abilityValue(staff, ABILITIES[i])
      bestIndex = i
    }
  }
  return ABILITIES[bestIndex]
}

// kernel.cpp:191-198（capacity_permille 内联口径）：S_eff 取"整点"，两处整除都向下截断。
// 无辅能力：S_eff = (850×主 + 150×其余六维整除均值)/1000。
// 有辅能力：S_eff = (800×主 + 200×辅)/1000。
export function effectiveAbilityPoints(staff, ability, secondary = null) {
  const secondaryIndex = abilityIndex(secondary ?? '')
  const primaryIndex = abilityIndex(ability)
  if (secondaryIndex >= 0 && secondaryIndex !== primaryIndex) {
    return Math.floor((PRIMARY_WITH_SECONDARY_PERMILLE * abilityValue(staff, ability) +
      SECONDARY_WEIGHT_PERMILLE * abilityValue(staff, secondary)) / 1000)
  }
  let sum = 0
  let count = 0
  for (let i = 0; i < ABILITIES.length; i++) {
    if (i === primaryIndex) continue
    sum += abilityValue(staff, ABILITIES[i])
    count += 1
  }
  const otherMean = count === 0 ? 0 : Math.floor(sum / count)
  return Math.floor((PRIMARY_WITHOUT_SECONDARY_PERMILLE * abilityValue(staff, ability) +
    OTHER_MEAN_PERMILLE * otherMean) / 1000)
}

// kernel.cpp:900-930：质量账本用的是"百分之一分"口径，且**不是**上面整点值的 ×100——
// 85×主 + 15×整除均值 与先整除再放大相差最多 99 个最小单位，取整顺序在 #63 里必须显式冻结。
export function effectiveAbilityCenti(staff, ability, secondary = null) {
  const secondaryIndex = abilityIndex(secondary ?? '')
  const primaryIndex = abilityIndex(ability)
  if (primaryIndex < 0) return 0
  const primary = abilityValue(staff, ability) * 100
  if (secondaryIndex >= 0 && secondaryIndex !== primaryIndex) {
    return Math.floor((PRIMARY_WITH_SECONDARY_PERMILLE * primary +
      SECONDARY_WEIGHT_PERMILLE * abilityValue(staff, secondary) * 100) / 1000)
  }
  let sum = 0
  let count = 0
  for (let i = 0; i < ABILITIES.length; i++) {
    if (i === primaryIndex) continue
    sum += abilityValue(staff, ABILITIES[i])
    count += 1
  }
  const otherMean = count === 0 ? 0 : Math.floor(sum / count)
  return Math.floor((PRIMARY_WITHOUT_SECONDARY_PERMILLE * primary +
    OTHER_MEAN_PERMILLE * otherMean * 100) / 1000)
}

// kernel.cpp:182-183 / 196-197：S_eff → 产能千分比。
// 除法符号必须与 C++ 一致：整除向零截断（Math.trunc），不是 Math.floor。
// 正数区间两者等价；S_eff<30 的外推分支差 1，在 S_eff=11 时体现为 1 个工作点。
// kernel.cpp:161-163 注释明确"线性外推是临时行为，缺口登记在 #55"。
// 本模块刻意不复刻"越界即非法"的收口方案——那属于 #55 的裁决范围；
// 这里冻结的是 Runtime 现值，用于把外推行为变成可回归比对的显式事实。
export function capacityPermilleFromSEff(effective) {
  if (effective <= CAPACITY_KNEE_ABILITY) {
    return CAPACITY_FLOOR_PERMILLE +
      Math.trunc((effective - CAPACITY_FLOOR_ABILITY) * CAPACITY_SLOPE_LOW_PERMILLE / 30)
  }
  return CAPACITY_KNEE_PERMILLE +
    Math.trunc((effective - CAPACITY_KNEE_ABILITY) * CAPACITY_SLOPE_HIGH_PERMILLE / 40)
}

export function capacityPermille(staff, ability, secondary = null) {
  return capacityPermilleFromSEff(effectiveAbilityPoints(staff, ability, secondary))
}

// kernel.cpp:200-201：倍率 → 点数，整数向下截断。
export function pointsFromCapacity(permille) {
  return Math.floor(permille * POINTS_PER_STAFF_WEEK / 1000)
}

// kernel.cpp:405-409：本周可投入的总预算（专精工序口径）。
export function weeklyBudget(staff, { teamPermille = 1000, isSupervisor = false } = {}) {
  let budget = pointsFromCapacity(capacityPermille(staff, staffSpecialty(staff)))
  budget = Math.floor(budget * teamPermille / 1000)
  if (isSupervisor) budget = Math.floor(budget / SUPERVISOR_BUDGET_DIVISOR)
  return budget
}

// kernel.cpp:417-420：单个工序另有周上限，与预算口径不同（用工序能力，不用专精能力）。
export function weeklyItemCap(staff, item) {
  return pointsFromCapacity(capacityPermille(staff, item.ability, item.secondary_ability ?? null))
}

// kernel.cpp:421：本周实际投入 = min(剩余预算, 该项未分配量, 该项周上限)。
export function weeklyTake({ budget, available, staff, item }) {
  return Math.min(budget, available, weeklyItemCap(staff, item))
}

// kernel.cpp:865-873：默契只削减接手磨合损失，不直接加成产能。
export function synergyPermille(sharedDeliveries) {
  if (sharedDeliveries <= 0) return 0
  return Math.min(SYNERGY_CAP_PERMILLE, sharedDeliveries * SYNERGY_PER_SHARED_DELIVERY_PERMILLE)
}

export function handoverLossPermille(synergy) {
  const clamped = Math.max(0, Math.min(SYNERGY_CAP_PERMILLE, synergy))
  return Math.floor(HANDOVER_LOSS_PERMILLE * (1000 - clamped) / 1000)
}

// kernel.cpp:861-863：监督换项目是团队级系数，与监督五折叠乘。
export function teamCapacityPermille(supervisorSwitchedIn) {
  return supervisorSwitchedIn ? 1000 - SUPERVISOR_SWITCH_LOSS_PERMILLE : 1000
}

// kernel.cpp:697 + 844-850：接手扣减发生在工作量落账之前，且是二次整除。
// "周初进度 > 0 且本人周初未参与"才算接手；监督岗走团队级判定而非个人接手。
export const SUPERVISOR_ROLES = Object.freeze(['监督', 'director', 'animation_director', 'production_manager'])
export function isSupervisorRole(role) {
  return SUPERVISOR_ROLES.includes(role)
}

export function handsOverItem({ priorWorkDone, workTotal, priorContributed, role }) {
  if (isSupervisorRole(role)) return false
  if (priorWorkDone <= 0) return false
  if (priorWorkDone >= workTotal) return false
  return !priorContributed
}

export function producedPoints({ points, handsOver, lossPermille }) {
  if (!handsOver) return points
  return Math.floor(points * (1000 - Math.max(0, Math.min(1000, lossPermille))) / 1000)
}

// kernel.cpp:812-822 [M7_TEMP]：监督准入矩阵（下标 0=short/1=ova/2=tv/3=movie，列=规模桶）。
export const SUPERVISOR_THRESHOLD_MATRIX = Object.freeze([
  Object.freeze([25, 40, 50]),
  Object.freeze([0, 45, 55]),
  Object.freeze([45, 55, 65]),
  Object.freeze([50, 62, 72]),
])
export const SUPERVISOR_TRANSFER_THRESHOLD_CENTI = 60 * 100  // kernel.cpp:31 kSupervisorTransferS

export function projectSizeBucket(workloadScalePermille) {
  if (workloadScalePermille < 900) return 0
  if (workloadScalePermille <= 1100) return 1
  return 2
}

export function supervisorThresholdCenti(scale, workloadScalePermille) {
  const row = { short: 0, ova: 1, tv: 2, movie: 3 }[scale]
  if (row === undefined) throw new Error(`未知 scale：${scale}`)
  return SUPERVISOR_THRESHOLD_MATRIX[row][projectSizeBucket(workloadScalePermille)] * 100
}

// ---- 工作量锚点（唯一事实源仍是 docs/blueprints/*.blueprint.json）----
//
// #63 归档基线：标准 TV 公共制作 4,800 点、单集 2,100 点（不可外包 580 + 可外包 1,520）、
// 10 集 25,800 / 12 集 30,000。C++ 侧刻意不复制这些常量（避免与蓝图双份漂移），
// 因此这里做"从蓝图重算 == 归档锚点"的单向校验，锚点本身登记在本表。
export const TV_STANDARD_ANCHORS = Object.freeze({
  common_work: 4800,
  episode_work: 2100,
  episode_core_work: 580,
  episode_outsourceable_work: 1520,
  total_work_10ep: 25800,
  non_outsourceable_work_10ep: 10600,
  total_work_12ep: 30000,
  non_outsourceable_work_12ep: 11760,
})

const blueprintCache = new Map()

export function blueprintDoc(blueprintId) {
  return JSON.parse(readFileSync(`docs/blueprints/${blueprintId}.blueprint.json`, 'utf8'))
}

// 与 scripts/lib/market-oracle.mjs blueprintMetrics 同式，另补可外包/不可外包的单集口径。
export function blueprintMetrics(blueprintId) {
  if (blueprintCache.has(blueprintId)) return blueprintCache.get(blueprintId)
  const doc = blueprintDoc(blueprintId)
  const common = doc.common.reduce((sum, item) => sum + item.work_total, 0)
  const commonCore = doc.common.filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_total, 0)
  const episode = doc.episode.reduce((sum, item) => sum + item.work_total, 0)
  const episodeCore = doc.episode.filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_total, 0)
  const metrics = {
    blueprint_id: blueprintId,
    episode_count: doc.episode_count,
    stage_count: doc.episode.length,
    common_work: common,
    common_core_work: commonCore,
    episode_work: episode,
    episode_core_work: episodeCore,
    episode_outsourceable_work: episode - episodeCore,
    total_work: common + doc.episode_count * episode,
    non_outsourceable_work: commonCore + doc.episode_count * episodeCore,
  }
  blueprintCache.set(blueprintId, metrics)
  return metrics
}

// 开局四人（runtime.cpp:5407-5410 的冻结名册）按专精工序的裸产能合计，不含默契/疲劳/依赖阻塞。
// 用途只有一个：与真实 advance_week 的逐周读数对账，检验"团队参考产能"这类常数是否还是现值。
export function openingTeamRawPoints(openingStaff) {
  return openingStaff.reduce((sum, member) => sum + pointsFromCapacity(capacityPermille(member, staffSpecialty(member))), 0)
}
