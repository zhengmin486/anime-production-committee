// v4 全片质量参考实现（oracle，纯函数）。
//
// 定位与 recruit-oracle / market-oracle 相同：这不是运行时，而是规则样本。
// C++ 侧实现见 packages/game-core/src/v4/kernel.cpp（item_quality_milli / polished_item_quality_milli /
// final_quality_milli），两边必须逐位一致；若规则要改，先改 DECISION_LOG，再改这里与实现，最后补对照用例。
//
// 精度约定（DEC-STAFF-008）：
//   能力 / S_eff / S_sup：百分之一分（centi，1 分 = 100）
//   质量与奖励：千分之一分（milli，1 分 = 1000）
//   全部中间乘法在 Number 安全整数范围内（权重 ≤1000、质量 ≤105000、点数 ≤1e6），
//   除法一律向下取整；只有 Q_cap 的整数分部分按 half-up 处理。
//
// 输入形状与本仓库 state 一致：item 需带
//   quality_weight_permille / core_aesthetic / in_house_points（仅核心员工）/
//   in_house_ability_centi_sum / external_points / external_quality_milli_sum / external_min_quality /
//   polish_recovery_milli / polish_quality_milli

// model.cpp:9 —— 能力维度的权威顺序，abilities 数组下标即此顺序。
export const ABILITIES = Object.freeze([
  'planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination',
])

const ABILITY_ALIASES = Object.freeze({
  drawing: 'original_art',
  management: 'coordination',
  postproduction: 'photography',
})

const normalizeAbility = (ability) => ABILITY_ALIASES[ability] ?? ability
const floorDiv = (a, b) => Math.floor(a / b)

// kernel.cpp:158-163 的能力别名归一；未知能力返回 -1。
const abilityIndex = (ability) => ABILITIES.indexOf(normalizeAbility(ability))

// 工序有效能力 S_eff：有辅能力时 80/20；否则 85×主 + 3×Σ其余六维/100，输出 centi。
// 与 production-oracle.effectiveAbilityCenti 同式，保证两处对同一员工给出相同整数。
export function effectiveAbilityCenti(staff, ability, secondary = null) {
  const primaryIndex = abilityIndex(ability)
  if (primaryIndex < 0) return 0
  const primary = (staff.abilities[ABILITIES[primaryIndex]] ?? 0) * 100
  const secondaryIndex = abilityIndex(secondary ?? '')
  if (secondaryIndex >= 0 && secondaryIndex !== primaryIndex) {
    const secondaryValue = (staff.abilities[ABILITIES[secondaryIndex]] ?? 0) * 100
    return floorDiv(800 * primary + 200 * secondaryValue, 1000)
  }
  let sum = 0
  let count = 0
  for (let i = 0; i < ABILITIES.length; i++) {
    if (i === primaryIndex) continue
    sum += (staff.abilities[ABILITIES[i]] ?? 0) * 100
    count += 1
  }
  const otherMean = count === 0 ? 0 : floorDiv(sum, count)
  return floorDiv(850 * primary + 150 * otherMean, 1000)
}

// 监督 S_sup：kernel.cpp:977-987，Top3 60% / 第 4–5 维 24% / 最弱两维 16%，输出 centi。
export function supervisorAbilityCenti(staff) {
  const sorted = ABILITIES.map((name) => staff.abilities[name] ?? 0).sort((a, b) => b - a)
  const top3 = sorted[0] + sorted[1] + sorted[2]
  const middle = sorted[3] + sorted[4]
  const tail = sorted[5] + sorted[6]
  return top3 * 20 + middle * 12 + tail * 8
}

// 工作项质量上限（milli）：Q_cap 与 Q_ext_cap 取小；与 kernel::item_quality_ceiling_milli 同式。
export function itemQualityCeilingMilli(item, supervisorMilli) {
  const total = (item.in_house_points ?? 0) + (item.external_points ?? 0)
  if (total <= 0) return 0

  const inHouseMilliSum = (item.in_house_ability_centi_sum ?? 0) * 10
  const baseSum = inHouseMilliSum + (item.external_quality_milli_sum ?? 0)
  const qBase = floorDiv(baseSum, total)
  const qInhouse = (item.in_house_points ?? 0) > 0 ? floorDiv(inHouseMilliSum, item.in_house_points) : qBase
  const capInner = 60 * Math.max(qInhouse, supervisorMilli) + 40 * qInhouse + 50000
  let ceiling = Math.min(100000, 1000 * floorDiv(capInner, 100000) + 8000)

  const externalPoints = item.external_points ?? 0
  const externalMin = item.external_min_quality ?? 0
  if (externalPoints > 0 && externalMin > 0) {
    const extMinMilli = externalMin * 1000
    const rExtBp = floorDiv(10000 * externalPoints, total)
    const extCap = extMinMilli + floorDiv(25 * Math.max(0, supervisorMilli - extMinMilli), 100)
      + floorDiv((10000 - rExtBp) * 12000, 10000)
    ceiling = Math.min(ceiling, extCap)
  }
  return Math.max(0, Math.min(100000, ceiling))
}

// 工作项基础质量 Q_item（milli）：Q_base → Q_sup → 上限，取最小。
export function itemQualityMilli(item, supervisorMilli) {
  const total = (item.in_house_points ?? 0) + (item.external_points ?? 0)
  if (total <= 0) return 0
  const inHouseMilliSum = (item.in_house_ability_centi_sum ?? 0) * 10
  const baseSum = inHouseMilliSum + (item.external_quality_milli_sum ?? 0)
  const qBase = floorDiv(baseSum, total)
  // M7 V1（DEC-FACILITY-001 / 数值体系 V1 §2）：分段监督修型，强监督（S≥70）抬 50%，其余 35%。
  const supervisorTransfer = supervisorMilli >= 70000 ? 50 : 35
  const qSup = qBase + floorDiv(supervisorTransfer * Math.max(0, supervisorMilli - qBase), 100)
  return Math.max(0, Math.min(100000, Math.min(qSup, itemQualityCeilingMilli(item, supervisorMilli))))
}

// C-2：打磨后质量同样受工作项上限约束；105 只保留给全片终评。
export function polishedItemQualityMilli(item, supervisorMilli) {
  const polished = itemQualityMilli(item, supervisorMilli) +
    (item.polish_recovery_milli ?? 0) + (item.polish_quality_milli ?? 0)
  return Math.max(0, Math.min(Math.min(itemQualityCeilingMilli(item, supervisorMilli), 105000), polished))
}

const itemsOf = (work) => {
  const items = [...work.common.items]
  for (const episode of work.episodes) {
    for (const stage of episode.stages) items.push(...stage.items)
  }
  return items
}

// M7 V1 核心审美奖励：阈值 70→60、系数 5→6、除数 30→45（Q=105 封顶 6 分），仍需强监督在场。
const bonusMilli = (item, supervisorMilli) => {
  if (!item.core_aesthetic) return null
  const qItem = polishedItemQualityMilli(item, supervisorMilli)
  if (supervisorMilli <= 60000 || qItem <= 60000) return 0
  const limit = Math.min(supervisorMilli, qItem)
  return floorDiv(6 * (limit - 60000), 45)
}

// 全片最终质量 Q_final（milli）：分层加权基础分 + 核心审美权重加权平均奖励，上限 105000。
export function finalQualityMilli(work, supervisor) {
  const supervisorMilli = supervisor ? supervisorAbilityCenti(supervisor) * 10 : 0
  const items = itemsOf(work)

  const layer = (predicate) => {
    let weighted = 0
    let weight = 0
    for (const item of items.filter(predicate)) {
      const w = Math.max(item.quality_weight_permille ?? 0, 0)
      if (w === 0) continue
      weighted += w * polishedItemQualityMilli(item, supervisorMilli)
      weight += w
    }
    return { average: weight > 0 ? floorDiv(weighted, weight) : 0, weight }
  }

  const common = layer((item) => work.common.items.includes(item))
  const episodes = layer((item) => !work.common.items.includes(item))
  const episodeLayerWeight = work.episodes.length > 0
    ? Math.floor(episodes.weight / work.episodes.length)
    : 0
  const weightSum = common.weight + episodeLayerWeight
  if (weightSum <= 0) return 0
  const base = floorDiv(common.average * common.weight + episodes.average * episodeLayerWeight, weightSum)

  let bonusNum = 0
  let bonusWeight = 0
  for (const item of items) {
    if (!item.core_aesthetic) continue
    const w = Math.max(item.quality_weight_permille ?? 0, 0)
    if (w === 0) continue
    bonusWeight += w
    bonusNum += w * bonusMilli(item, supervisorMilli)
  }
  const bonus = bonusWeight > 0 ? floorDiv(bonusNum, bonusWeight) : 0
  return Math.max(0, Math.min(105000, base + bonus))
}
