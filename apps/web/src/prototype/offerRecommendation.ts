import type { V4GameState, V4Offer } from './v4Types'

/* 推荐企划只读核心状态：#263 要求依据当前开局状态、实际资格与工作量计算，不写死固定项目；这里只筛选与排序，不估算收入。 */
export interface OfferSuggestion {
  offerId: string
  name: string
  episodeCount: number
  durationWeeks: number
  targetQuality: number
  weeklyCore: number
}

const eligible = (offer: V4Offer, state: V4GameState): boolean => {
  const week = state.company.week
  if (typeof offer.locked_until === 'number' && offer.locked_until > week) return false
  if (offer.min_reputation > state.company.reputation) return false
  if ((offer.required_works ?? []).length > 0) return false
  return state.market.slots.some((slot) => slot.id === offer.id)
}

/* 每周要交出的「必须自己做的」工作量：用核心给的总量与工期算，不引入额外产能假设。 */
const weeklyCoreOfWork = (offer: V4Offer): number => {
  const core = offer.non_outsourceable_work ?? offer.total_work ?? 0
  const weeks = Math.max(1, offer.duration_weeks)
  return Math.ceil(core / weeks)
}

export function recommendOffer(state: V4GameState): OfferSuggestion | null {
  const pool = state.market.slots.filter((offer) => eligible(offer, state))
  if (pool.length === 0) return null
  const ranked = pool
    .map((offer) => ({
      offerId: offer.id,
      name: offer.name,
      episodeCount: offer.episode_count,
      durationWeeks: offer.duration_weeks,
      targetQuality: offer.target_quality,
      weeklyCore: weeklyCoreOfWork(offer),
    }))
    .sort((left, right) => left.weeklyCore - right.weeklyCore ||
      left.targetQuality - right.targetQuality ||
      left.offerId.localeCompare(right.offerId))
  return ranked[0]
}
