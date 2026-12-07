import { describe, expect, it } from 'vitest'
import { recommendOffer } from './offerRecommendation'
import type { V4GameState, V4Offer } from './v4Types'

const offer = (over: Partial<V4Offer> = {}): V4Offer => ({
  id: 'offer_1', name: '山海食堂', source: 'market', scale: 'tv_small',
  contract_budget: 170000000, duration_weeks: 52, episode_count: 10,
  allowed_modes: ['contract'], committee_candidates: [], min_reputation: 0, required_works: [],
  origin: 'market', genre: 'drama', target_quality: 65, total_work: 25800,
  non_outsourceable_work: 10600, audience_base: 100, commercial_potential: 100,
  ...over,
} as V4Offer)

const stateOf = (slots: V4Offer[], over: Record<string, unknown> = {}) => ({
  company: { week: 3, reputation: 0 },
  market: { slots },
  ...over,
} as unknown as V4GameState)

describe('推荐企划', () => {
  it('挑每周必须自己做的活最轻的一份，而不是预算最大的', () => {
    const light = offer({ id: 'light', name: '轻活', non_outsourceable_work: 5200 })
    const heavy = offer({ id: 'heavy', name: '重活', non_outsourceable_work: 11760 })
    expect(recommendOffer(stateOf([heavy, light]))).toMatchObject({ offerId: 'light', weeklyCore: 100 })
  })

  it('声望不够、有前置作品要求、已被锁的企划都不进推荐', () => {
    const good = offer({ id: 'good' })
    const lowRep = offer({ id: 'low_rep', min_reputation: 50 })
    const gated = offer({ id: 'gated', required_works: ['prev'] })
    const locked = offer({ id: 'locked', locked_until: 9 })
    expect(recommendOffer(stateOf([lowRep, gated, locked, good]))).toMatchObject({ offerId: 'good' })
  })

  it('压力相同时挑目标质量更低的，再同按 id 稳定排序', () => {
    const a = offer({ id: 'b_offer', target_quality: 65 })
    const b = offer({ id: 'a_offer', target_quality: 65 })
    const low = offer({ id: 'c_offer', target_quality: 60 })
    expect(recommendOffer(stateOf([a, b, low]))).toMatchObject({ offerId: 'c_offer' })
    expect(recommendOffer(stateOf([a, b]))).toMatchObject({ offerId: 'a_offer' })
  })

  it('没有可选企划时返回空，不硬推一份', () => {
    expect(recommendOffer(stateOf([]))).toBeNull()
    expect(recommendOffer(stateOf([offer({ id: 'locked', locked_until: 99 })]))).toBeNull()
  })
})
