// 议题 #60 声望结算参考实现（DEC-REP-001 / DEC-REP-002）。
// 与 packages/game-core/src/v4/runtime.cpp 的 positive/negative_reputation_delta、
// classify_fulfillment 逐位一致；除四段阶段倍率外均为 [M7_TEMP] 候选值。
// 取整口径（#60 候选）：逐段整数截断，即 base × ScalePermille / 1000 × 修正 / 1000。

export const REPUTATION_RULE_SOURCE = 'DEC-REP-001 / DEC-REP-002；议题 #60 的 M7 前置候选值'

// T0–T7：0–99 / 100–249 / 250–599 / 600–1,999 / 2,000–9,999 /
// 10,000–59,999 / 60,000–299,999 / 300,000–1,000,000+
export const REPUTATION_TIER_BOUNDARIES = Object.freeze([100, 250, 600, 2000, 10000, 60000, 300000])

export const SCALE_PERMILLE = Object.freeze({ short: 350, ova: 650, tv: 1000, movie: 1600 })

// 标准 TV 正向基准；D 不提供正向（低于最低交付质量线由合同 Q_min 负面规则处理）
export const POSITIVE_BASE = Object.freeze({ S: 26000, A: 9000, B: 2400, C: 550, D: 0 })

export const FULFILLMENT_PERMILLE = Object.freeze({
  normal: 1000,
  slight_delay: 700,
  severe_delay_met: 0,
  forced: 0,
  aborted: 0
})

export const NEGATIVE_BASE = Object.freeze({ light: 1500, heavy: 12000, top: 35000 })
export const MODERATE_PENALTY_PERMILLE = 500
export const SLIGHT_DELAY_MAX_WEEKS = 2

// DEC-REP-001 四段式阶段倍率，按变更前声望档位判定。
// 早期 T0–T2 <600、中期 T3–T4 600–9,999、成熟期 T5 10,000–59,999、巨头期 T6–T7 ≥60,000。
export const STAGE_PERMILLE = Object.freeze({
  light: Object.freeze([30, 250, 750, 1500]),
  heavy: Object.freeze([80, 500, 1150, 2000]),
  top: Object.freeze([100, 700, 1400, 2200])
})

export function reputationTier(reputation) {
  let tier = 0
  for (const boundary of REPUTATION_TIER_BOUNDARIES) {
    if (reputation >= boundary) tier += 1
  }
  return tier
}

function stageBand(reputationBefore) {
  if (reputationBefore < 600) return 0
  if (reputationBefore < 10000) return 1
  if (reputationBefore < 60000) return 2
  return 3
}

export function reputationStagePermille(penalty, reputationBefore) {
  const band = stageBand(reputationBefore)
  if (penalty === 'light') return STAGE_PERMILLE.light[band]
  if (penalty === 'top') return STAGE_PERMILLE.top[band]
  return STAGE_PERMILLE.heavy[band] // heavy 与 moderate 共用重扣阶段倍率
}

export function positiveReputationDelta({ rating, scale = 'tv', fulfillment = 'normal' }) {
  const base = POSITIVE_BASE[rating] ?? 0
  const scaled = Math.trunc((base * (SCALE_PERMILLE[scale] ?? 1000)) / 1000)
  return Math.trunc((scaled * (FULFILLMENT_PERMILLE[fulfillment] ?? 0)) / 1000)
}

export function negativeReputationDelta({ penalty, scale = 'tv', reputationBefore = 0 }) {
  const base = penalty === 'moderate'
    ? Math.trunc((NEGATIVE_BASE.heavy * MODERATE_PENALTY_PERMILLE) / 1000)
    : NEGATIVE_BASE[penalty] ?? 0
  const scaled = Math.trunc((base * (SCALE_PERMILLE[scale] ?? 1000)) / 1000)
  return -Math.trunc((scaled * reputationStagePermille(penalty, reputationBefore)) / 1000)
}

// DEC-REP-002 互斥履约层级；extension.used 时原始截止 = deadline_week - extension.weeks。
export function classifyFulfillment({ forced = false, aborted = false, extension = null,
  deliveryWeek = 0, deadlineWeek = 0 }) {
  if (aborted) return 'aborted'
  if (forced) return 'forced'
  const originalDeadline = extension?.used ? deadlineWeek - (extension.weeks ?? 0) : deadlineWeek
  if (deliveryWeek <= originalDeadline) return 'normal'
  return deliveryWeek - originalDeadline <= SLIGHT_DELAY_MAX_WEEKS ? 'slight_delay' : 'severe_delay_met'
}

// 完整单作品声望结算。qualityMiss 表示低于合同最低交付质量线（Q_min）：
// 此时不计正向收益，负面由既有 Q_min 扣分独立处理（DEC-REP-001）。
export function settleReputation({ rating, scale = 'tv', reputationBefore = 0, forced = false, aborted = false,
  qualityMiss = false, extension = null, deliveryWeek = 0, deadlineWeek = 0 }) {
  const fulfillment = classifyFulfillment({ forced, aborted, extension, deliveryWeek, deadlineWeek })
  let positive = 0
  let negative = 0
  if (fulfillment === 'aborted') {
    negative = negativeReputationDelta({ penalty: 'top', scale, reputationBefore })
  } else if (fulfillment === 'forced') {
    negative = negativeReputationDelta({ penalty: 'heavy', scale, reputationBefore })
  } else if (fulfillment === 'severe_delay_met') {
    negative = negativeReputationDelta({ penalty: 'moderate', scale, reputationBefore })
  } else if (!qualityMiss) {
    positive = positiveReputationDelta({ rating, scale, fulfillment })
  }
  return {
    tierBefore: reputationTier(reputationBefore),
    fulfillment,
    positive,
    negative,
    delta: positive + negative,
    reputationAfter: Math.max(0, reputationBefore + positive + negative)
  }
}
