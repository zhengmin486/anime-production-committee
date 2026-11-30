import { Stream, draw, drawBelow, hashText } from './coordinate-random.mjs'
import { draftBudget, draftWeeks } from './market-oracle.mjs'

export const STAFF_PROPOSAL_CHANCE_PERCENT = 25
export const COMMITTEE_APPEAL_CHANCES = Object.freeze([45, 60])
export const COMMITTEE_APPEAL_THRESHOLDS = Object.freeze([500, 800])
export const SPECIAL_COMMERCIAL_TERMS = Object.freeze([
  { type: 'brand', name: '品牌联名', quality_threshold: 62, tier: 1, heat_tier: 0, chance_permille: 350, roulette_weight: 30, upfront_cost: 3000000, revenue_min: 8000000, revenue_max: 14000000, work_points: 250, work_weeks: 4, heat_bonus_permille: 0 },
  { type: 'event', name: '活动演出', quality_threshold: 70, tier: 2, heat_tier: 1, chance_permille: 280, roulette_weight: 25, upfront_cost: 6000000, revenue_min: 15000000, revenue_max: 26000000, work_points: 400, work_weeks: 6, heat_bonus_permille: 0 },
  { type: 'screening', name: '先行上映', quality_threshold: 75, tier: 2, heat_tier: 2, chance_permille: 220, roulette_weight: 20, upfront_cost: 10000000, revenue_min: 22000000, revenue_max: 38000000, work_points: 600, work_weeks: 6, heat_bonus_permille: 100 },
  { type: 'game', name: '游戏联动', quality_threshold: 78, tier: 3, heat_tier: 2, chance_permille: 180, roulette_weight: 15, upfront_cost: 12000000, revenue_min: 30000000, revenue_max: 55000000, work_points: 800, work_weeks: 8, heat_bonus_permille: 0 },
  { type: 'pachinko', name: '弹珠机联动', quality_threshold: 80, tier: 4, heat_tier: 3, chance_permille: 120, roulette_weight: 10, upfront_cost: 15000000, revenue_min: 45000000, revenue_max: 85000000, work_points: 900, work_weeks: 10, heat_bonus_permille: 0 },
])
export const MEME_HIT_CHANCE_PERMILLE = 200

const episodeCount = (scale) => scale === 'short' || scale === 'movie' ? 1 : scale === 'ova' ? 2 : 10

export function episodeComplete(episode) {
  return episode.stages.length > 0 && episode.stages.every((stage) =>
    stage.items.every((item) => item.work_done >= item.work_total))
}

export function staffProposalHit(seed, week, workId, episodeId) {
  const purpose = hashText(`${workId}|staff_proposal|${episodeId}`)
  return drawBelow(seed, week, Stream.event, purpose, 0, 100) < STAFF_PROPOSAL_CHANCE_PERCENT
}

export function staffProposalCandidateIndex(seed, week, workId, episodeId, count) {
  const purpose = hashText(`${workId}|staff_proposal|${episodeId}`)
  return drawBelow(seed, week, Stream.event, purpose, 1, count)
}

export function generateStaffProposal(seed, week, work, episode, staff, partners) {
  const purpose = hashText(`${work.id}|staff_proposal|${episode.id}`)
  const sub = (k) => draw(seed, week, Stream.event, purpose, k)
  const styles = ['normal', 'meme', 'ai']
  const style = styles[sub(2) % styles.length]
  const scale = work.offer.scale ?? 'tv'
  const genre = work.offer.genre ?? 'original'
  const budget = draftBudget(scale)
  const weeks = draftWeeks(scale)
  const potential = (permille) => Math.floor(budget * permille / 1000)
  const channels = new Set()
  const committeeCandidates = []
  for (const partner of partners) {
    if (!partner || partner.status !== 'known' || !Array.isArray(partner.channels) || partner.channels.length === 0) continue
    if (channels.has(partner.channels[0])) continue
    channels.add(partner.channels[0])
    committeeCandidates.push(partner.id)
  }
  return {
    id: `proposal_staff_${purpose.toString(16)}`,
    name: `${staff.name}的原创提案·${genre}`,
    source: 'original',
    scale,
    style,
    genre: 'original',
    origin: 'custom',
    offer_source_type: 'staff_proposal',
    staff_id: staff.id,
    staff_name: staff.name,
    staff_role: staff.role,
    source_work_id: work.id,
    milestone_episode_id: episode.id,
    draft_status: 'pending',
    created_week: week,
    contract_budget: budget,
    duration_weeks: weeks,
    target_quality: 70,
    audience_base: 0,
    commercial_potential: 0,
    blueprint_id: 'tv_standard',
    episode_count: episodeCount(scale),
    workload_scale_permille: 1000,
    deposit_basis: budget,
    deposit_rate_permille: 50,
    deposit_amount: Math.floor(budget / 1000) * 50 + Math.floor((budget % 1000) * 50 / 1000),
    expires_week: week + 1,
    locked_until: null,
    lock_used: false,
    deposit_paid: 0,
    channel_potentials: {
      domestic_streaming: potential(2000),
      overseas: potential(1200),
      merchandise: potential(1000),
      music: potential(500),
      tv: potential(500),
      bd_dvd: potential(400),
    },
    channels_baseline: ['domestic_streaming'],
    allowed_modes: ['committee'],
    committee_candidates: committeeCandidates,
    min_reputation: 0,
    required_works: [],
    development_fee: 0,
    rules_status: 'placeholder',
  }
}

export function productionProgressPermille(work) {
  let total = 0
  let done = 0
  for (const item of work.common.items) {
    total += item.work_total
    done += item.work_done
  }
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) {
        total += item.work_total
        done += item.work_done
      }
    }
  }
  return total <= 0 ? 0 : Math.min(1000, Math.floor(done * 1000 / total))
}

export function specialCheckpointDue(work, checkpoint, week) {
  const scale = work.offer.scale ?? 'tv'
  const count = scale === 'ova' ? 1 : scale === 'short' || scale === 'movie' ? 2 : (work.offer.episode_count ?? 0) > 12 ? 4 : 3
  if (checkpoint >= count) return false
  if (scale === 'movie') {
    return checkpoint === 0 ? productionProgressPermille(work) >= 600 : week >= work.deadline_week - 1
  }
  const thresholds = scale === 'short' ? [400, 600, 750, 900] : [300, 450, 600, 750]
  return productionProgressPermille(work) >= thresholds[checkpoint]
}

export function specialCommercialHits(seed, week, work, checkpoint, quality, heat) {
  const hits = []
  for (const term of SPECIAL_COMMERCIAL_TERMS) {
    if (quality < term.quality_threshold || heat < term.heat_tier) continue
    if ((work.special_commercial_type_mask ?? 0) & (1 << SPECIAL_COMMERCIAL_TERMS.indexOf(term))) continue
    const purpose = hashText(`${work.id}|special_commercial|${checkpoint}|${term.type}`)
    if (drawBelow(seed, week, Stream.event, purpose, 0, 1000) < term.chance_permille) hits.push(term)
  }
  return hits
}

export function specialRouletteIndex(seed, week, workId, checkpoint, hits) {
  const purpose = hashText(`${workId}|special_commercial|${checkpoint}|opp_roulette`)
  const total = hits.reduce((sum, term) => sum + term.roulette_weight, 0)
  const ticket = drawBelow(seed, week, Stream.event, purpose, 0, total)
  let cumulative = 0
  for (let index = 0; index < hits.length; index += 1) {
    cumulative += hits[index].roulette_weight
    if (ticket < cumulative) return index
  }
  return hits.length - 1
}

export function generateSpecialCommercial(seed, week, work, checkpoint, term) {
  const purpose = hashText(`${work.id}|special_commercial|${checkpoint}|${term.type}`)
  return {
    id: `special_${purpose.toString(16)}`,
    type: term.type,
    name: term.name,
    quality_threshold: term.quality_threshold,
    tier: term.tier,
    heat_tier: term.heat_tier,
    chance_permille: term.chance_permille,
    upfront_cost: term.upfront_cost,
    revenue: term.revenue_min + drawBelow(seed, week, Stream.event, purpose, 0, term.revenue_max - term.revenue_min + 1),
    revenue_min: term.revenue_min,
    revenue_max: term.revenue_max,
    work_points: term.work_points,
    work_weeks: term.work_weeks,
    grace_weeks: 2,
    heat_bonus_permille: term.heat_bonus_permille,
    checkpoint,
    offered_week: week,
    expires_week: week + 1,
  }
}

export function memeHit(seed, week, workId) {
  return drawBelow(seed, week, Stream.event, hashText(`${workId}|meme_hit`), 0, 1000) < MEME_HIT_CHANCE_PERMILLE
}

export function committeeAppealHit(seed, week, workId, checkpoint) {
  const purpose = hashText(`${workId}|committee_appeal|${checkpoint}`)
  return drawBelow(seed, week, Stream.event, purpose, 0, 100) < COMMITTEE_APPEAL_CHANCES[checkpoint]
}

export function committeeAppealMemberIndex(seed, week, workId, checkpoint, count) {
  const purpose = hashText(`${workId}|committee_appeal|${checkpoint}`)
  return drawBelow(seed, week, Stream.event, purpose, 1, count)
}

export function generateCommitteeAppeal(seed, week, work, checkpoint, member, partnerName, balance) {
  const purpose = hashText(`${work.id}|committee_appeal|${checkpoint}`)
  const partnerId = member.partner_id
  const channel = member.channel ?? 'tv'
  const requestedCost = Math.max(1, Math.floor((work.offer.contract_budget ?? 0) / 100))
  const cost = Math.min(balance, requestedCost)
  const option = (id, label, kind, riskHint, optionCost, effects) => ({
    id, label, kind, risk_hint: riskHint, cost: optionCost, effects, vendor_request: null,
  })
  return {
    event_id: `committee_appeal_${purpose.toString(16)}`,
    name: `${partnerName}的中期诉求`,
    work_id: work.id,
    triggered_week: week,
    expires_week: week + 1,
    cooldown_weeks: 0,
    once_per_project: false,
    viewed: false,
    options: [
      option('compromise', '妥协并承担追加制作', 'accept', '消耗现金并略微拉低质量，但稳住委员会合作预期', cost,
        [{ scope: 'project', target: 'quality', stage: '', value: -2 }, { scope: 'instant', target: 'morale', stage: '', value: 6 }]),
      option('decline', '拒绝追加要求', 'decline', '保留创作方向，但项目团队士气下降', 0,
        [{ scope: 'instant', target: 'morale', stage: '', value: -6 }]),
      option('abandon', '搁置诉求', 'abandon', '不处理追加要求，委员会与团队关系继续恶化', 0,
        [{ scope: 'instant', target: 'morale', stage: '', value: -8 }]),
    ],
    timeout_option_id: 'decline',
    escalated: false,
    escalation: null,
  }
}
