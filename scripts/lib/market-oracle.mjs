// v4 市场规则参考实现（oracle，纯函数）。
//
// 定位同 scripts/check-handover-cases.mjs / recruit-oracle.mjs：规则样本，不是运行时。
// C++ 领域实现必须给出与本模块一致的结论；改规则先改用例与 M0 §14.13，再改实现。
//
// 契约依据：M0_CONTRACT_FREEZE §14.13.2（#53 裁决，PR #97 合入）、DECISION_LOG §17 Q4、
// DATA_DICTIONARY_V4 §3.12、DESIGN_BACKLOG STATUS-49/51。
// DEC-MARKET-001：企划市场固定四槽，锁定期两周（W/W+1 有效，W+2 开局失效）、
// 终身一次锁定、普通 5%/IP 上门 10% × deposit_basis（生成时固定）、
// DEC-PROD-006：TV-小基准 170M/52 周/10 集/Q_min 65 与 5.5% 定金快照，
// 新生成企划按制作费 ±10%、工期 ±2 周、工作量 ±8% 做坐标式个体微扰。
// 签约 100% 抵扣（仅锁定期内）、到期定金不退。每周只补空槽，存活企划不重抽。
// 危机机制已废除：守卫不含危机分支，CRISIS_COMMITMENT_BLOCKED 为废弃占位码。
//
// 坐标随机统一使用 scripts/lib/coordinate-random.mjs，与 kernel.cpp 同一算法。
// 坐标：stream=market(4)，purpose=hash('offer_gen') / hash('heat')，
// 候选内 index*16+k 子坐标（k=0..15）。同 (seed,week,index) 的企划 id 终身唯一。

import { Stream, hashText, draw, drawBelow } from './coordinate-random.mjs'

export const PURPOSE = Object.freeze({
  offer_gen: hashText('offer_gen'),
  heat: hashText('heat'),
  heat_update: hashText('heat_update'),
  ip_visit: hashText('ip_visit'),
  ip_theme: hashText('ip_theme'),
})

// [PLACEHOLDER] 内容样本与生成参数，不是标定结论。
export const GENRES = Object.freeze([
  'action', 'fantasy', 'scifi', 'daily', 'idol', 'sports',
  'drama', 'family', 'romance',
])
export const SCALES = Object.freeze(['short', 'ova', 'tv', 'movie'])
// 非 TV 蓝图尚未注册，生成器暂只产出可立项的 TV 企划；SCALES 保留完整规模词表。
const GENERATED_SCALES = Object.freeze(['tv'])
export const HEAT_LEVELS = Object.freeze(['low', 'mid', 'high', 'boom'])

export const DEFAULT_PARAMS = Object.freeze({
  market_cap: 4,         // DEC-MARKET-001：企划市场固定四槽
  initial_slots: 4,      // DEC-MARKET-001：初始生成四个
  min_acceptable: 2,     // DEC-MARKET-001：至少两个可立即承接
  expiry_min: 1,         // [PLACEHOLDER] 有效期范围 1–3 周（STATUS-49 确认范围）
  expiry_max: 3,
  lock_weeks: 2,         // Q4 已确认：锁定期两周，非待标定参数
  deposit_rate_regular_permille: 50,   // §14.13.2 已冻结：非矩阵普通企划 5%
  deposit_rate_ip_permille: 100,       // §14.13.2 已冻结：IP 上门企划 10%
  deposit_rate_tv_small_permille: 55,  // DEC-PROD-006：TV-小 5.5%
  tv_small_budget: 170000000,
  tv_small_weeks: 52,
  tv_small_target_quality: 65,
  offer_budget_min_permille: 900,
  offer_budget_max_permille: 1100,
  offer_duration_delta_weeks: 2,
  offer_workload_min_permille: 920,
  offer_workload_max_permille: 1080,
  heat_update_period_weeks: 4,
  heat_change_chance_percent: 30,
  heat_completed_work_bonus_percent: 2,
  heat_change_chance_max_percent: 50,
  ip_visit_base_chance_permille: 50,
  ip_visit_completed_work_bonus_permille: 10,
  ip_visit_max_chance_permille: 150,
  ip_audience_bonus_permille: 1500,
  ip_commercial_bonus_permille: 1500,
})

// ---- 企划生成 ----

const HEAT_LEVELS_BY_INDEX = Object.freeze(['low', 'mid', 'high', 'boom'])
const HEAT_SUPPLY_WEIGHTS = Object.freeze([650, 1000, 1450, 2100])

function heatLevelIndex(heat, genre) {
  const level = heat?.[genre]?.level ?? 'mid'
  return HEAT_LEVELS_BY_INDEX.indexOf(level)
}

function weightedGenre(roll, heat) {
  const weights = GENRES.map((genre) => HEAT_SUPPLY_WEIGHTS[heatLevelIndex(heat, genre)] ?? 1000)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let cursor = roll % total
  for (let i = 0; i < GENRES.length; i++) {
    if (cursor < weights[i]) return GENRES[i]
    cursor -= weights[i]
  }
  return GENRES[GENRES.length - 1]
}

export function generateOffer(seed, week, index, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const sub = (k) => draw(seed, week, Stream.market, PURPOSE.offer_gen, index * 16 + k)
  const subBelow = (k, bound) => sub(k) % bound

  const genre = weightedGenre(sub(0), opts.heat)
  const scale = GENERATED_SCALES[0]
  const episodeCount = { short: 1, ova: 2, tv: 10, movie: 1 }[scale]
  const budgetPermille = params.offer_budget_min_permille
    + subBelow(1, params.offer_budget_max_permille - params.offer_budget_min_permille + 1)
  const budget = Math.floor((params.tv_small_budget * budgetPermille + 500) / 1000)
  const durationWeeks = params.tv_small_weeks + subBelow(2, params.offer_duration_delta_weeks * 2 + 1) - params.offer_duration_delta_weeks
  const workloadScalePermille = params.offer_workload_min_permille
    + subBelow(3, params.offer_workload_max_permille - params.offer_workload_min_permille + 1)
  const sourceType = opts.sourceType ?? 'market'
  const isIp = sourceType === 'ip_visit'
  const depositRate = isIp
    ? params.deposit_rate_ip_permille
    : params.deposit_rate_tv_small_permille
  const depositAmount = Math.floor(budget / 1000) * depositRate + Math.floor((budget % 1000) * depositRate / 1000)
  const minReputation = Math.min(subBelow(7, 120), opts.reputationCap ?? 120)
  const commercialPotential = subBelow(6, 101)
  const ipThemes = Object.freeze(['Anime', 'Game', 'Novel'])
  const ipTheme = ipThemes[sub(9) % ipThemes.length]
  const ipId = isIp ? `ip_${PURPOSE.ip_theme.toString(16)}_${week}_${index}` : null
  const audienceBonus = isIp ? params.ip_audience_bonus_permille : 1000
  const commercialBonus = isIp ? params.ip_commercial_bonus_permille : 1000
  const potential = (permille) => Math.floor(Math.floor(budget * permille / 1000) * audienceBonus / 1000)

  return {
    id: `offer_${PURPOSE.offer_gen.toString(16)}_${week}_${index}`,
    name: `${isIp ? `${ipTheme}_` : ''}${genre}_${scale}_${week}_${index}`,
    source: 'market',
    genre,
    scale,
    contract_budget: budget,
    duration_weeks: durationWeeks,
    target_quality: params.tv_small_target_quality,
    audience_base: Math.floor((1000 + subBelow(5, 9000)) * audienceBonus / 1000),
    commercial_potential: Math.min(100, Math.floor(commercialPotential * commercialBonus / 1000)),
    channel_potentials: {
      domestic_streaming: potential(2000),
      overseas: potential(1200),
      merchandise: potential(1000),
      music: potential(500),
      tv: potential(500),
      bd_dvd: potential(400),
    },
    channels_baseline: ['bd_dvd'],
    allowed_modes: ['contract', 'committee'],
    committee_candidates: ['partner_tv', 'partner_stream', 'partner_pub'],
    min_reputation: minReputation,
    required_works: [],
    blueprint_id: 'tv_standard',
    episode_count: episodeCount,
    workload_scale_permille: workloadScalePermille,
    origin: 'market',
    style: 'standard',
    offer_source_type: sourceType,
    ip_id: ipId,
    // §14.13.2：定金基数在生成时固定，后续预算调整不得追溯改变定金。
    deposit_basis: budget,
    deposit_rate_permille: depositRate,
    deposit_amount: depositAmount,
    expires_week: week + params.expiry_min + subBelow(8, params.expiry_max - params.expiry_min + 1),
    locked_until: null,
    lock_used: false,
    deposit_paid: 0,
  }
}

export function initialHeat() {
  return Object.fromEntries(GENRES.map((genre) => [genre, {
    level: genre === 'scifi' ? 'high' : genre === 'romance' ? 'low' : 'mid',
    changed_week: 0,
  }]))
}

export function initialMarket(seed, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const reputation = opts.reputation ?? 100
  const slots = []
  for (let i = 0; i < params.initial_slots; i++) {
    slots.push(generateOffer(seed, 0, i, {
      params,
      reputationCap: i < params.min_acceptable ? reputation : 120,
    }))
  }
  return slots
}

// ---- 自然过期与锁定保护 ----

// 自然过期（§14.13.2）：expires_week 是自然失效周，到达该周开局槽位释放（week < expires_week 存活）；
// 锁定保护：week < locked_until 期间不受自然过期影响（STATUS-49/51）。
export function expireOffers(slots, week) {
  return slots.filter((o) => week < o.expires_week || (o.locked_until != null && week < o.locked_until))
}

// 锁定到期未接单：第 W 周锁定覆盖 W/W+1，W+2 周开局（week >= locked_until）失效、
// 释放市场槽位、定金不退（Q4）。退款与否是 Finance 语义；oracle 不产生任何退款流水。
export function releaseExpiredLocks(slots, week) {
  return slots.filter((o) => !(o.locked_until != null && week >= o.locked_until))
}

// ---- 每周自然补充（不是清空重抽）----

export function topUpMarket(slots, seed, week, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const reputation = opts.reputation ?? 100
  const alive = expireOffers(slots, week)
  const free = Math.max(0, params.market_cap - alive.length)
  let acceptable = alive.filter((o) => (o.min_reputation ?? 0) <= reputation).length
  const completedWorks = opts.completedWorks ?? 0
  const ipChance = Math.min(
    params.ip_visit_max_chance_permille,
    params.ip_visit_base_chance_permille + completedWorks * params.ip_visit_completed_work_bonus_permille,
  )
  const added = []
  for (let i = 0; i < free; i++) {
    const cap = acceptable < params.min_acceptable ? reputation : 120
    const ipVisit = opts.enableIpVisits === true && drawBelow(
      seed, week, Stream.market, PURPOSE.ip_visit, i, 1000,
    ) < ipChance
    added.push(generateOffer(seed, week, i, {
      params,
      reputationCap: cap,
      sourceType: ipVisit ? 'ip_visit' : 'market',
      heat: opts.heat,
    }))
    if (cap <= reputation) acceptable++
  }
  return { slots: [...alive, ...added], added_ids: added.map((o) => o.id) }
}

// 周结算市场步：先更新热度，再释放到期锁定、自然过期、补充空槽。
export function weeklyMarketStep(slots, seed, week, opts = {}) {
  const heat = updateMarketHeat(opts.market ?? {}, seed, week, opts.completedWorks ?? 0)
  const released = releaseExpiredLocks(slots, week)
  return {
    ...topUpMarket(released, seed, week, { ...opts, heat, enableIpVisits: true }),
    heat,
  }
}

// ---- 定金锁定（lock_offer 的企划侧效果；现金走 Finance，不在 oracle）----
// 命令级守卫（running ∧ pending 空 ∧ 现金 ≥ 定金）在运行时；此处覆盖企划侧：
// 终身一次（lock_used）与自然失效（week >= expires_week 的企划已不存在）。

export function lockOffer(offer, week, deposit) {
  if (offer.lock_used) return { error: 'INVALID_INPUT' }
  if (week >= offer.expires_week) return { error: 'NOT_FOUND' }
  return {
    error: null,
    offer: { ...offer, locked_until: week + DEFAULT_PARAMS.lock_weeks, lock_used: true, deposit_paid: deposit },
  }
}

// 定金基数（§14.13.2 已冻结）：企划生成时固定的 deposit_basis，不随后续预算调整变化。
export function depositBase(offer) {
  return offer.deposit_basis
}

// 定金档位：普通 5%、IP 上门 10%，矩阵企划使用生成时冻结的档位与金额快照。
// 整数千分比向下取整；旧 fixture 未带快照时由来源档位和 deposit_basis 推导。
export function depositAmount(offer, params = DEFAULT_PARAMS) {
  if (Number.isInteger(offer.deposit_amount) && offer.deposit_amount >= 0) return offer.deposit_amount
  const rate = offer.deposit_rate_permille ?? (offer.offer_source_type === 'ip_visit'
    ? params.deposit_rate_ip_permille
    : params.deposit_rate_regular_permille)
  const basis = depositBase(offer)
  return Math.floor(basis / 1000) * rate + Math.floor((basis % 1000) * rate / 1000)
}

// 正式接单抵扣：仅锁定期内（week < locked_until）定金 100% 抵扣（预付款），
// 现金守卫按差额；不得重复计成本。锁定期外不抵扣。
export function startWorkCash(offer, totalPayable, week) {
  const inLock = offer.locked_until != null && week < offer.locked_until
  const applied = inLock ? Math.min(offer.deposit_paid, totalPayable) : 0
  return { cash_due: totalPayable - applied, deposit_applied: applied }
}

// ---- 终身唯一防绕过（INV-24）----

export function isIdReuse(id, historyIds) {
  return historyIds.includes(id)
}

// ---- 市场热度 ----

// [PLACEHOLDER] 每 4 周检查一次，每个题材至多移动一档；交付越多，变化概率越高。
export function updateMarketHeat(market, seed, week, completedWorks = 0, params = DEFAULT_PARAMS) {
  const heat = { ...(market.heat ?? {}) }
  const chance = Math.min(
    params.heat_change_chance_max_percent,
    params.heat_change_chance_percent + completedWorks * params.heat_completed_work_bonus_percent,
  )
  for (const genre of GENRES) {
    const entry = { level: 'mid', changed_week: 0, ...(heat[genre] ?? {}) }
    if (week % params.heat_update_period_weeks === 0 &&
        week >= entry.changed_week + params.heat_update_period_weeks) {
      const purpose = hashText(`${genre}|heat_update`)
      const changes = drawBelow(seed, week, Stream.market, purpose, 0, 100) < chance
      if (changes) {
        const current = HEAT_LEVELS_BY_INDEX.indexOf(entry.level)
        const direction = drawBelow(seed, week, Stream.market, purpose, 1, 2)
        let next = current
        if (direction === 0 && current > 0) next--
        if (direction === 1 && current < HEAT_LEVELS_BY_INDEX.length - 1) next++
        if (next !== current) {
          entry.level = HEAT_LEVELS_BY_INDEX[next]
          entry.changed_week = week
        }
      }
    }
    heat[genre] = entry
  }
  return heat
}
// 原创草稿基线（与 runtime.cpp draft_budget/draft_weeks 一致，[PLACEHOLDER] 待 #59 标定）。
export function draftBudget(scale) {
  if (scale === 'ova') return 600000
  if (scale === 'short') return 900000
  if (scale === 'movie') return 3000000
  return 1200000
}
export function draftWeeks(scale) {
  if (scale === 'ova') return 12
  if (scale === 'short') return 20
  if (scale === 'movie') return 32
  return 26
}
