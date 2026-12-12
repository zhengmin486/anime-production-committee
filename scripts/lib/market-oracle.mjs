// v4 市场规则参考实现（oracle，纯函数）。
//
// 定位同 scripts/check-handover-cases.mjs / recruit-oracle.mjs：规则样本，不是运行时。
// C++ 领域实现必须给出与本模块一致的结论；改规则先改用例与 M0 §14.13，再改实现。
//
// 契约依据：M0_CONTRACT_FREEZE §14.13.2（#53 裁决，PR #97 合入）、DECISION_LOG §17 Q4、
// DATA_DICTIONARY_V4 §3.12、DESIGN_BACKLOG STATUS-49/51。
// DEC-MARKET-001：企划市场固定四槽，锁定期两周（W/W+1 有效，W+2 开局失效）、
// 终身一次锁定、普通 5%/IP 上门 10% × deposit_basis（生成时固定）、
// DEC-PROD-006：已注册 TV-小企划使用 170M/52 周/10 集/Q_min 65 与 5.5% 定金快照。
// 签约 100% 抵扣（仅锁定期内）、到期定金不退。每周只补空槽，存活企划不重抽。
// 危机机制已废除：守卫不含危机分支，CRISIS_COMMITMENT_BLOCKED 为废弃占位码。
//
// 坐标随机统一使用 scripts/lib/coordinate-random.mjs，与 kernel.cpp 同一算法。
// 坐标：Offer 数值使用 market/offer_gen 的 index*16+k；固定内容卡使用 market/market_project_card；通用卡实例与选用门控使用 misc/generic_content 的 index*64+slot。
// 通用卡身份生成不占用既有市场、经济或生产随机坐标；开局四个固定市场槽保持原样。

import { readFileSync, readdirSync } from 'node:fs'
import { Stream, hashText, draw, drawBelow } from './coordinate-random.mjs'
import { GENERIC_PURPOSE, GENERIC_STREAM, instantiate, validateInstance } from './generic-content.mjs'
import { loadMarketProjectCards } from './project-content.mjs'

export const PURPOSE = Object.freeze({
  offer_gen: hashText('offer_gen'),
  heat: hashText('heat'),
  proposal_gen: hashText('proposal_gen'),
  market_project_card: hashText('market_project_card'),
})

// [PLACEHOLDER] 内容样本与生成参数，不是标定结论。
export const GENRES = Object.freeze(['action', 'fantasy', 'scifi', 'daily', 'idol', 'sports'])
export const SCALES = Object.freeze(['short', 'ova', 'tv', 'movie'])
export const HEAT_LEVELS = Object.freeze(['low', 'mid', 'high', 'boom'])

const REGISTERED_BLUEPRINTS = new Set(
  readdirSync('docs/blueprints').filter((name) => name.endsWith('.blueprint.json'))
    .map((name) => name.replace(/\.blueprint\.json$/, '')))
const MARKET_PROJECT_LOAD = loadMarketProjectCards(REGISTERED_BLUEPRINTS)
if (MARKET_PROJECT_LOAD.issues.length > 0) {
  throw new Error(`正式市场企划卡目录无效: ${MARKET_PROJECT_LOAD.issues.join('; ')}`)
}
export const MARKET_PROJECT_CARDS = Object.freeze(MARKET_PROJECT_LOAD.cards)
const GENERIC_PROJECT_CARDS = JSON.parse(readFileSync('content/generic/project_cards.json', 'utf8')).cards ?? []
const GENERIC_MARKET_CARDS = Object.freeze(GENERIC_PROJECT_CARDS.filter((card) => card.kind === 'market')
  .slice().sort((a, b) => a.card_id.localeCompare(b.card_id)))

export function marketProjectCardById(id) {
  const card = MARKET_PROJECT_CARDS.find((entry) => entry.id === id)
  if (!card) throw new Error(`正式市场企划卡不存在: ${id}`)
  return card
}

export function marketProjectCardFor(seed, week, index, scale, tier) {
  const generated = GENERIC_MARKET_CARDS.map((card) => {
    const instance = instantiate(seed, week, index, card)
    const issues = validateInstance(instance)
    if (issues.length > 0) throw new Error(`通用市场企划实例非法：${issues.join('；')}`)
    return instance
  }).filter((instance) => instance.scale === scale && instance.tier === tier)
  // 通用卡只扩展内容身份池，不改变 Offer 数量、矩阵规格或既有市场数值坐标。
  // 独立 misc/generic_content 坐标决定是否采用通用实例；固定卡仍保留原 market_project_card 抽取路径。
  if (generated.length > 0 &&
      draw(seed, week, GENERIC_STREAM, GENERIC_PURPOSE, index * 64 + 63) % 2 === 0) {
    const pick = draw(seed, week, GENERIC_STREAM, GENERIC_PURPOSE, index * 64 + 62)
    return generated[pick % generated.length]
  }
  const eligible = MARKET_PROJECT_CARDS.filter((card) => card.scale === scale && card.tier === tier)
  if (eligible.length === 0) throw new Error(`正式市场企划卡缺少矩阵格内容: ${scale}_${tier}`)
  const pick = draw(seed, week, Stream.market, PURPOSE.market_project_card, index)
  return eligible[pick % eligible.length]
}

// C-17（2026-12-04 zm 裁决）：Offer 题材与 Market 热度是两套分类，只能经显式映射关联，
// 禁止字符串同名、默认值或隐式 fallback。热度只有四个维度；权重为 [M7_TEMP] 候选内容，
// 每组和 1000‰，逐位镜像 runtime.cpp 的 kGenreHeatWeights。
export const HEAT_DIMENSIONS = Object.freeze(['sf', 'drama', 'family', 'romance'])
export const GENRE_HEAT_WEIGHTS = Object.freeze({
  action: Object.freeze([['sf', 600], ['drama', 400]]),
  fantasy: Object.freeze([['family', 500], ['drama', 300], ['romance', 200]]),
  scifi: Object.freeze([['sf', 800], ['drama', 200]]),
  daily: Object.freeze([['family', 400], ['romance', 400], ['drama', 200]]),
  idol: Object.freeze([['romance', 600], ['drama', 200], ['family', 200]]),
  sports: Object.freeze([['drama', 600], ['family', 400]]),
})

// 档位 → 千分比；非法/缺失档位返回 0，表示该维度不参与加权（不补 mid）。
export function heatLevelPermille(level) {
  if (level === 'boom') return 1200
  if (level === 'high') return 1100
  if (level === 'mid') return 1000
  if (level === 'low') return 900
  return 0
}

// 题材热度因子：按映射权重加权四个维度；未映射题材或维度全缺失时中性 1000。
export function heatFactor(market, genre) {
  const heat = market?.heat
  if (heat == null || typeof heat !== 'object') return 1000
  const weights = GENRE_HEAT_WEIGHTS[genre]
  if (!weights) return 1000
  let weighted = 0
  let totalWeight = 0
  for (const [dimension, weight] of weights) {
    const entry = heat[dimension]
    if (entry == null || typeof entry !== 'object') continue
    const permille = heatLevelPermille(entry.level)
    if (permille === 0) continue
    weighted += permille * weight
    totalWeight += weight
  }
  if (totalWeight === 0) return 1000
  return Math.floor(weighted / totalWeight)
}

// 逐周热度快照：与 runtime.cpp weekly_market_step 同式同坐标；
// 档位未变的维度保留原 changed_week。
export function nextHeat(prevHeat, seed, week) {
  const heat = {}
  for (const dimension of HEAT_DIMENSIONS) {
    const level = heatLevel(seed, week, dimension)
    const previous = prevHeat?.[dimension]
    const unchanged = previous != null && previous.level === level
    heat[dimension] = { level, changed_week: unchanged ? previous.changed_week : week }
  }
  return heat
}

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
  ip_visit_chance_percent: 15,         // [M7_TEMP] IP 上门企划出现率，规则未冻结，待 M7 标定
  high_spec_chance_percent: 15,       // [M7_TEMP] 高规格候选出现率，待 M7 标定
  tv_small_budget: 170000000,
  tv_small_weeks: 52,
  tv_small_target_quality: 60,
})

// ---- DEC-PROD-006 矩阵行（与 runtime.cpp kScaleSpecs 同序同值）----
// 集数/工期/制作费/Q_min/定金档取自 DECISION_LOG 矩阵表；工作量口径由已注册蓝图推导，
// 不在本表重复。剧场版以一个特殊单集承载整片，现已注册小/中/大三档。
// [M7_TEMP] 候选行等概率抽取，规格权重由 M7 标定。
// [M7_TEMP] 2026-12-10 DEC-REP-003 同批把 Q_min 整体下调约一成（55/60/68/58/62/65/65/68 → 50/55/62/53/57/60/60/62）。
export const MATRIX_CELLS = Object.freeze([
  { cell: 'ova_small', scale: 'ova', size: 'small', episodes: 1, weeks: 14, budget: 28000000, target_quality: 50, deposit_rate_permille: 50, blueprint_id: 'ova_small', high_spec_blueprint_id: 'ova_small_high_spec' },
  { cell: 'ova_medium', scale: 'ova', size: 'medium', episodes: 2, weeks: 22, budget: 55000000, target_quality: 55, deposit_rate_permille: 50, blueprint_id: 'ova_medium', high_spec_blueprint_id: 'ova_medium_high_spec' },
  { cell: 'ova_large', scale: 'ova', size: 'large', episodes: 3, weeks: 30, budget: 84000000, target_quality: 62, deposit_rate_permille: 50, blueprint_id: 'ova_large', high_spec_blueprint_id: 'ova_large_high_spec' },
  { cell: 'short_small', scale: 'short', size: 'small', episodes: 4, weeks: 46, budget: 83000000, target_quality: 53, deposit_rate_permille: 60, blueprint_id: 'short_small', high_spec_blueprint_id: 'short_small_high_spec' },
  { cell: 'short_medium', scale: 'short', size: 'medium', episodes: 6, weeks: 50, budget: 121000000, target_quality: 57, deposit_rate_permille: 60, blueprint_id: 'short_medium', high_spec_blueprint_id: 'short_medium_high_spec' },
  { cell: 'short_large', scale: 'short', size: 'large', episodes: 8, weeks: 52, budget: 163000000, target_quality: 60, deposit_rate_permille: 70, blueprint_id: 'short_large', high_spec_blueprint_id: 'short_large_high_spec' },
  { cell: 'tv_small', scale: 'tv', size: 'small', episodes: 10, weeks: 52, budget: 170000000, target_quality: 60, deposit_rate_permille: 55, blueprint_id: 'tv_standard', high_spec_blueprint_id: 'tv_high_spec' },
  { cell: 'tv_medium', scale: 'tv', size: 'medium', episodes: 12, weeks: 52, budget: 200000000, target_quality: 62, deposit_rate_permille: 100, blueprint_id: 'tv_medium', high_spec_blueprint_id: 'tv_medium_high_spec' },
  // TV-大在 DEC-REP-003 下调批次之外注册，沿用 DEC-PROD-006 Q_min=70。
  { cell: 'tv_large', scale: 'tv', size: 'large', episodes: 16, weeks: 64, budget: 269000000, target_quality: 70, deposit_rate_permille: 120, blueprint_id: 'tv_large', high_spec_blueprint_id: 'tv_large_high_spec' },
  { cell: 'movie_small', scale: 'movie', size: 'small', episodes: 1, weeks: 36, budget: 140000000, target_quality: 76, deposit_rate_permille: 150, blueprint_id: 'movie_small', high_spec_blueprint_id: 'movie_small_high_spec' },
  { cell: 'movie_medium', scale: 'movie', size: 'medium', episodes: 1, weeks: 48, budget: 256000000, target_quality: 82, deposit_rate_permille: 150, blueprint_id: 'movie_medium', high_spec_blueprint_id: 'movie_medium_high_spec' },
  { cell: 'movie_large', scale: 'movie', size: 'large', episodes: 1, weeks: 64, budget: 444000000, target_quality: 88, deposit_rate_permille: 150, blueprint_id: 'movie_large', high_spec_blueprint_id: 'movie_large_high_spec' },
])

// ---- DEC-MARKET-003 坐标微扰与两项硬校验 ----
export const WORK_PCT_BOUND = 8                                 // 工作量 ±8%
export const BUDGET_PCT_BOUND = 10                              // 制作费 ±10%
export const WEEKS_DELTA_BOUND = 2                              // 工期 ±2 周
export const NON_OUTSOURCEABLE_PCT_BOUND = 5                    // [M7_TEMP] 不可外包比例 ±5%（DEC-MARKET-003）
export const SCALE_MIN_PERMILLE = 1000 - WORK_PCT_BOUND * 10     // 920
export const SCALE_MAX_PERMILLE = 1000 + WORK_PCT_BOUND * 10     // 1080
// [M7_TEMP] 阶段参考编制满载产能：开局 4 人参考编制 92.01 点/周
// （content/opening/starting_team.json estimated_team_capacity_per_week），按核心编制槽位线性放大；
// DEC-MARKET-003 禁止把开局值当作全游戏固定常数。
export const OPENING_CAPACITY_CENTI_PER_WEEK = 9201
export const OPENING_CORE_SLOTS = 4
export const CAPACITY_BUFFER_PERMILLE = 900                     // 0.90 可行性缓冲
export const COST_INTERNAL_YEN_PER_POINT = 3000                 // 0.30 万元/点（不可外包）
export const COST_OUTSOURCE_YEN_PER_POINT = 4600                // 0.46 万元/点（可外包）
export const GROSS_MARGIN_PERMILLE = 800                        // 毛利率 ≥20% ⇒ 制作费 ≥ 成本/0.8
export const BUDGET_ROUND_YEN = 10000                           // 制作费落到万元粒度

export function capacityCentiPerWeek(coreSlots) {
  return Math.floor(OPENING_CAPACITY_CENTI_PER_WEEK * coreSlots / OPENING_CORE_SLOTS)
}

// 工作量唯一事实源是已注册蓝图，避免矩阵汇总与工作项拆分漂移。
const blueprintMetricsCache = new Map()
export function blueprintMetrics(blueprintId) {
  if (blueprintMetricsCache.has(blueprintId)) return blueprintMetricsCache.get(blueprintId)
  const doc = JSON.parse(readFileSync(`docs/blueprints/${blueprintId}.blueprint.json`, 'utf8'))
  const common = doc.common.reduce((sum, item) => sum + item.work_total, 0)
  const episode = doc.episode.reduce((sum, item) => sum + item.work_total, 0)
  const core = doc.episode.filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_total, 0)
  const metrics = {
    common_work: common,
    total_work: common + doc.episode_count * episode,
    non_outsourceable_work: common + doc.episode_count * core,
  }
  blueprintMetricsCache.set(blueprintId, metrics)
  return metrics
}

// 产能可达校验：不可外包总量 ≤ 工期 × 阶段参考满载产能 × 0.90。
// 统一到厘点（1 点 = 100 厘点）做整数比较，C++ 侧同式同取整。
export function capacityLimitCenti(weeks, capacityCenti) {
  return Math.floor(weeks * capacityCenti * CAPACITY_BUFFER_PERMILLE / 1000)
}

export function isCapacityReachable(cell, scalePermille, weeks, capacityCenti, nonOutPct = 0) {
  // DEC-MARKET-003：可行性门必须用微扰后的不可外包量，与 C++ 同式。
  const baseNonOut = Math.floor(blueprintMetrics(cell.blueprint_id).non_outsourceable_work * scalePermille / 1000)
  const nonOut = Math.round(baseNonOut * (100 + nonOutPct) / 100)
  return nonOut * 100 <= capacityLimitCenti(weeks, capacityCenti)
}

// 保底利润校验：制作费 ≥（不可外包×3000 + 可外包×4600）÷0.80，向上取整到万元。
export function minProfitableBudget(totalWork, nonOutWork) {
  const cost = nonOutWork * COST_INTERNAL_YEN_PER_POINT + (totalWork - nonOutWork) * COST_OUTSOURCE_YEN_PER_POINT
  return Math.ceil(cost * 1000 / GROSS_MARGIN_PERMILLE / BUDGET_ROUND_YEN) * BUDGET_ROUND_YEN
}

// ---- 企划生成 ----

export function generateOffer(seed, week, index, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const sub = (k) => draw(seed, week, Stream.market, PURPOSE.offer_gen, index * 16 + k)
  const subBelow = (k, bound) => sub(k) % bound
  const signedDelta = (k, bound) => (sub(k) % (bound * 2 + 1)) - bound
  const nonOutPct = opts.nonOutPct ?? signedDelta(11, NON_OUTSOURCEABLE_PCT_BOUND)
  const capacityCenti = opts.capacityCentiPerWeek ??
    capacityCentiPerWeek(opts.coreStaffSlots ?? OPENING_CORE_SLOTS)

  const sourceType = opts.sourceType ??
    (subBelow(5, 100) < (opts.ipVisitChance ?? params.ip_visit_chance_percent) ? 'ip_visit' : 'market')
  const weekDelta = opts.weekDelta ?? signedDelta(4, WEEKS_DELTA_BOUND)
  const drawnScale = 1000 + 10 * (opts.workPct ?? signedDelta(2, WORK_PCT_BOUND))

  // DEC-MARKET-003 两项硬校验在写入市场前执行：先把工作量微扰钳到可行上界（不低于 -8% 下界），
  // 仍不可行则按不可外包总量升序回退到更小矩阵行，最后用工期 +2 周上界重试。
  // 只消费已抽取坐标、不重抽，保证同 (seed, week, index) 恒定产出且槽位数不受过滤影响。
  // 开局目录槽（DEC-MARKET-005 的 TV-小挑战路线）不是随机企划，可显式关闭产能过滤。
  const forced = opts.cell ? MATRIX_CELLS.find((cell) => cell.cell === opts.cell) : null
  if (opts.cell && !forced) throw new Error(`未知矩阵行 ${opts.cell}`)
  // 电影使用独立坐标，保持既有八格矩阵的历史随机序列。
  const legacyCells = MATRIX_CELLS.filter((cell) => cell.scale !== 'movie')
  const movieCells = MATRIX_CELLS.filter((cell) => cell.scale === 'movie')
  const movieRoll = subBelow(12, 100)
  const drawn = forced ?? (movieRoll >= 38 && movieRoll < 52
    ? movieCells[subBelow(13, movieCells.length)]
    : legacyCells[subBelow(1, legacyCells.length)])
  const highSpecRequested = opts.productionSpec === 'high_spec' ||
    (!opts.cell && subBelow(10, 100) < params.high_spec_chance_percent)
  const highSpecCandidate = highSpecRequested && drawn.high_spec_blueprint_id
    ? { ...drawn, blueprint_id: drawn.high_spec_blueprint_id,
      budget: Math.round(drawn.budget * 1.30 / 100000) * 100000,
      target_quality: Math.min(100, drawn.target_quality + 5) }
    : drawn
  const ladder = [highSpecCandidate, ...(highSpecCandidate === drawn ? [] : [drawn]),
    ...MATRIX_CELLS.filter((cell) => cell !== drawn).sort((a, b) =>
      blueprintMetrics(a.blueprint_id).non_outsourceable_work - blueprintMetrics(b.blueprint_id).non_outsourceable_work)]
  const applyCapacity = opts.applyCapacityFilter !== false
  const durationPasses = !applyCapacity || weekDelta >= WEEKS_DELTA_BOUND ? [weekDelta] : [weekDelta, WEEKS_DELTA_BOUND]
  let picked = null
  for (const durationDelta of durationPasses) {
    for (const cell of ladder) {
      const weeks = cell.weeks + durationDelta
      const top = Math.min(SCALE_MAX_PERMILLE, drawnScale)
      if (!applyCapacity) {
        picked = { cell, weeks, scale: top }
        break
      }
      for (let scale = top; scale >= SCALE_MIN_PERMILLE; scale -= 10) {
        if (isCapacityReachable(cell, scale, weeks, capacityCenti, nonOutPct)) {
          picked = { cell, weeks, scale }
          break
        }
      }
      if (picked) break
    }
    if (picked) break
  }
  const { cell, weeks, scale } = picked
  const contentCard = opts.fixedIdentity
    ? null
    : (opts.contentCardId != null
      ? marketProjectCardById(opts.contentCardId)
      : marketProjectCardFor(seed, week, index, cell.scale, cell.size))
  if (contentCard && (contentCard.scale !== cell.scale || contentCard.tier !== cell.size)) {
    throw new Error(`企划卡 ${contentCard.id} 与矩阵格 ${cell.cell} 不匹配`)
  }
  const genre = opts.fixedIdentity?.genre ?? contentCard.genre
  const metrics = blueprintMetrics(cell.blueprint_id)
  const totalWork = Math.floor(metrics.total_work * scale / 1000)
  // DEC-MARKET-003：不可外包比例用独立坐标 k=11 做 ±5% 微扰，与 C++ generate_offer 同式；
  // 钳到 [100, totalWork]，避免产生不可行企划。
  const baseNonOut = Math.floor(metrics.non_outsourceable_work * scale / 1000)
  const nonOutWork = Math.min(totalWork, Math.max(100, Math.round(baseNonOut * (100 + nonOutPct) / 100)))

  const budgetPct = opts.budgetPct ?? signedDelta(3, BUDGET_PCT_BOUND)
  const perturbed = Math.floor(cell.budget * (100 + budgetPct) / 100 / BUDGET_ROUND_YEN) * BUDGET_ROUND_YEN
  const budget = Math.max(perturbed, minProfitableBudget(totalWork, nonOutWork))
  const depositRate = sourceType === 'ip_visit'
    ? params.deposit_rate_ip_permille
    : cell.deposit_rate_permille
  const depositAmount = Math.floor(budget / 1000) * depositRate + Math.floor((budget % 1000) * depositRate / 1000)
  const minReputation = Math.min(subBelow(8, 120), opts.reputationCap ?? 120)
  const highSpec = cell.blueprint_id.endsWith('_high_spec')
  const potential = (permille) => Math.floor(budget * permille * (highSpec ? 1150 : 1000) / 1000000)

  return {
    id: `offer_${PURPOSE.offer_gen.toString(16)}_${week}_${index}`,
    name: opts.fixedIdentity?.name ?? contentCard.name,
    source: 'market',
    genre,
    scale: cell.scale,
    tier: cell.size,
    matrix_cell: cell.cell,
    contract_budget: budget,
    duration_weeks: weeks,
    target_quality: cell.target_quality,
    audience_base: 1000 + subBelow(6, 9000),
    commercial_potential: subBelow(7, 101),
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
    blueprint_id: cell.blueprint_id,
    episode_count: cell.episodes,
    workload_scale_permille: scale,
    total_work: totalWork,
    non_outsourceable_work: nonOutWork,
    origin: 'market',
    style: 'standard',
    offer_source_type: sourceType,
    // §14.13.2：定金基数在生成时固定，后续预算调整不得追溯改变定金。
    deposit_basis: budget,
    deposit_rate_permille: depositRate,
    deposit_amount: depositAmount,
    expires_week: week + params.expiry_min + subBelow(9, params.expiry_max - params.expiry_min + 1),
    locked_until: null,
    lock_used: false,
    deposit_paid: 0,
  }
}

// DEC-MARKET-005：开局四槽固定 1 短篇 + 2 OVA + 1 TV，槽序与 runtime.cpp initial_market
// 的命名目录一致（TV-小 / OVA-大 / OVA-小 / 短篇-小）；运行时目录内容仍待 #59 标定，
// 但矩阵行口径与本表一致，规格档位由 [M7_TEMP] 固定基线给出。
const OPENING_CELLS = Object.freeze(['tv_small', 'ova_large', 'ova_small', 'short_small'])
export function openingCells() {
  return [...OPENING_CELLS]
}
// 已注册蓝图的矩阵格集合（内容目录校验用，与 runtime.cpp kScaleSpecs 同表）。
export function registeredCells() {
  return MATRIX_CELLS.map((cell) => cell.cell)
}

export function initialMarket(seed, opts = {}) {
  const openingIdentity = [
    { name: '星海邮差', genre: 'scifi' },
    { name: '雨夜食堂', genre: 'daily' },
    { name: '机甲夏令营', genre: 'action' },
    { name: '无声的告白', genre: 'idol' },
  ]
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const reputation = opts.reputation ?? 100
  const slots = []
  for (let i = 0; i < params.initial_slots; i++) {
    slots.push(generateOffer(seed, 0, i, {
      params,
      cell: OPENING_CELLS[i % OPENING_CELLS.length],
      fixedIdentity: openingIdentity[i % openingIdentity.length],
      // 开局 TV-小是有意保留的挑战路线，不参与随机企划的产能过滤。
      applyCapacityFilter: false,
      sourceType: 'market',
      // 开局目录取矩阵基线值（与 runtime.cpp initial_market 一致），不做微扰。
      workPct: 0, budgetPct: 0, weekDelta: 0,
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

// ---- issue #6 A（R1）：市场竞争（机会挤压）----
// 竞品不进结算、不改预算/工期/工作量，只把同赛道企划的即时承接门槛 min_reputation 抬高，
// 并受 DEC-MARKET-001「至少两槽可立即承接」下限保护。概率与幅度全部 [M7_TEMP]，
// 逐位镜像 runtime.cpp 的 competitor_roster()/apply_competition()。
// 坐标：stream=market，purpose=hash('offer_gen')，index = market_cap*16 + seat*4 + field，
// 落在企划槽位索引域（0..market_cap*16-1）之外，因此不新增 purpose，也不会与企划坐标相撞。

export const COMPETITOR_PARAMS = Object.freeze({
  reputation_ceiling: 120,          // 随机企划门槛上界（与 generateOffer 的 reputationCap 同源）
  seats: 2,                         // 每轮最多 2 家竞品
  seat_chance_percent: 65,          // 单个席位本季出场概率
  pressure_base_permille: 200,      // 挤压强度基线
  pressure_step_permille: 100,      // 强度步长 → 200/300/400/500‰
  pressure_variants: 4,
  squeeze_divisor: 100,             // ‰ → 声望点（2..5 点/轮）
})

export const COMPETITOR_NAMES = Object.freeze([
  '夜航星工作室', '白栎动画工房', '南十字映像社', '赤松工作室', '石阶动画', '潮騒企画',
])

export function competitorRoster(seed, week, params = DEFAULT_PARAMS) {
  const cap = params.market_cap ?? COMPETITOR_PARAMS.market_cap
  const sub = (seat, field) => draw(seed, week, Stream.market, PURPOSE.offer_gen, cap * 16 + seat * 4 + field)
  const roster = []
  for (let seat = 0; seat < (params.competitor_seats ?? COMPETITOR_PARAMS.seats); seat++) {
    if (sub(seat, 0) % 100 >= (params.competitor_seat_chance_percent ?? COMPETITOR_PARAMS.seat_chance_percent)) continue
    roster.push({
      id: `competitor_${PURPOSE.offer_gen.toString(16)}_${week}_${seat}`,
      name: COMPETITOR_NAMES[sub(seat, 3) % COMPETITOR_NAMES.length],
      focus_genre: GENRES[sub(seat, 1) % GENRES.length],
      pressure_permille: (params.competitor_pressure_base_permille ?? COMPETITOR_PARAMS.pressure_base_permille) +
        (sub(seat, 2) % (params.competitor_pressure_variants ?? COMPETITOR_PARAMS.pressure_variants)) *
        (params.competitor_pressure_step_permille ?? COMPETITOR_PARAMS.pressure_step_permille),
    })
  }
  return roster
}

// 返回 { slots, competitors, last_competition_round }：只抬门槛，不改其它字段；
// 本轮无竞品时名册与轮次游标沿用上一轮（不清空），与 runtime 一致。
export function applyCompetition(slots, market, roster, week, reputation, params = DEFAULT_PARAMS) {
  const ceiling = params.reputation_ceiling ?? COMPETITOR_PARAMS.reputation_ceiling
  const divisor = params.squeeze_divisor ?? COMPETITOR_PARAMS.squeeze_divisor
  const minAcceptable = params.min_acceptable ?? 2
  const isInLock = (offer) => offer.locked_until != null && week < offer.locked_until
  let acceptable = slots.filter((offer) => (offer.min_reputation ?? 0) <= reputation).length
  const squeezed = slots.map((offer) => {
    if (isInLock(offer)) return offer
    const base = offer.min_reputation ?? 0
    if (base >= ceiling) return offer
    const pressure = roster
      .filter((rival) => rival.focus_genre === offer.genre)
      .reduce((max, rival) => Math.max(max, rival.pressure_permille), 0)
    if (pressure <= 0) return offer
    const bumped = Math.min(ceiling, base + Math.ceil(pressure / divisor))
    if (bumped <= base) return offer
    if (base <= reputation && bumped > reputation && acceptable - 1 < minAcceptable) return offer
    if (base <= reputation) acceptable--
    return { ...offer, min_reputation: bumped }
  })
  if (roster.length === 0) {
    return { slots: squeezed, competitors: market?.competitors ?? [], last_competition_round: market?.last_competition_round ?? 0 }
  }
  return { slots: squeezed, competitors: roster, last_competition_round: week }
}

export function topUpMarket(slots, seed, week, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const reputation = opts.reputation ?? 100
  const capacityCenti = opts.capacityCentiPerWeek ??
    capacityCentiPerWeek(opts.coreStaffSlots ?? OPENING_CORE_SLOTS)
  const alive = expireOffers(slots, week)
  const free = Math.max(0, params.market_cap - alive.length)
  let acceptable = alive.filter((o) => (o.min_reputation ?? 0) <= reputation).length
  const added = []
  for (let i = 0; i < free; i++) {
    const cap = acceptable < params.min_acceptable ? reputation : 120
    added.push(generateOffer(seed, week, i, {
      params,
      reputationCap: cap,
      capacityCentiPerWeek: capacityCenti,
      ipVisitChance: opts.ipVisitChance ?? params.ip_visit_chance_percent,
    }))
    if (cap <= reputation) acceptable++
  }
  const pooled = [...alive, ...added]
  const roster = competitorRoster(seed, week, params)
  const competition = applyCompetition(pooled, opts.competition ?? {}, roster, week, reputation, params)
  return {
    slots: competition.slots,
    added_ids: added.map((o) => o.id),
    competitors: competition.competitors,
    last_competition_round: competition.last_competition_round,
  }
}

// 周结算市场步：先释放到期锁定，再自然过期，最后补充。
export function weeklyMarketStep(slots, seed, week, opts = {}) {
  const released = releaseExpiredLocks(slots, week)
  return topUpMarket(released, seed, week, opts)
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

// C-17：genre 参数是热度维度名（sf/drama/family/romance），不是 Offer 题材。
// 题材经 GENRE_HEAT_WEIGHTS 映射到维度后再取平均。
export function heatLevel(seed, week, dimension) {
  return HEAT_LEVELS[drawBelow(seed, week, Stream.market, PURPOSE.heat, hashText(dimension), HEAT_LEVELS.length)]
}
// ---- 外部提案槽（#146，weekly_market_step 消费）----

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

// 提案/草稿的 scale → 矩阵代表行（与 C++ registered_spec_for_scale 同序）：
// 剧场版已注册小/中/大矩阵格，草稿与提案统一映射到中型整片基准。
export function registeredSpecForScale(scale) {
  const cell = { ova: 'ova_medium', short: 'short_small', tv: 'tv_small', movie: 'movie_medium' }[scale]
  return cell ? MATRIX_CELLS.find((row) => row.cell === cell) ?? null : null
}

// 提案每周生成概率 [PLACEHOLDER]；占用时保留既有提案（不重复堆叠）。
export const PROPOSAL_CHANCE_PERCENT = 40
const PROPOSAL_SCALES = Object.freeze(['ova', 'short', 'tv', 'movie'])
const PROPOSAL_SOURCES = Object.freeze(['manga', 'light_novel', 'game', 'original'])
const PROPOSAL_STYLES = Object.freeze(['normal', 'meme', 'ai'])

// 形状与 create_custom_offer 的原创草稿一致；候选复用 known 伙伴按渠道去重。
// 坐标：stream=market，purpose=hash('proposal_gen')，子坐标 k（k=0..4）。
export function generateProposal(seed, week, partners) {
  const sub = (k) => draw(seed, week, Stream.market, PURPOSE.proposal_gen, k)
  const genre = GENRES[sub(1) % GENRES.length]
  const scale = PROPOSAL_SCALES[sub(2) % PROPOSAL_SCALES.length]
  const spec = registeredSpecForScale(scale)
  const source = PROPOSAL_SOURCES[sub(3) % PROPOSAL_SOURCES.length]
  const style = PROPOSAL_STYLES[sub(4) % PROPOSAL_STYLES.length]
  const budget = draftBudget(scale)
  const weeks = draftWeeks(scale)
  const potential = (permille) => Math.floor(budget * permille / 1000)
  const candidates = []
  const channels = new Set()
  for (const partner of partners) {
    if (!partner || partner.status !== 'known') continue
    if (!Array.isArray(partner.channels) || partner.channels.length === 0) continue
    if (channels.has(partner.channels[0])) continue
    channels.add(partner.channels[0])
    candidates.push(partner.id)
  }
  return {
    id: `proposal_${PURPOSE.proposal_gen.toString(16)}_${week}`,
    name: `${genre}_proposal_${week}`,
    source,
    scale,
    tier: spec.size,
    matrix_cell: spec.cell,
    style,
    genre: 'original',
    origin: 'custom',
    draft_status: 'pending',
    created_week: week,
    contract_budget: budget,
    duration_weeks: weeks,
    target_quality: 70,
    audience_base: 0,
    commercial_potential: 0,
    blueprint_id: spec.blueprint_id,
    episode_count: spec.episodes,
    workload_scale_permille: 1000,
    total_work: blueprintMetrics(spec.blueprint_id).total_work,
    non_outsourceable_work: blueprintMetrics(spec.blueprint_id).non_outsourceable_work,
    deposit_basis: budget,
    deposit_rate_permille: DEFAULT_PARAMS.deposit_rate_regular_permille,
    deposit_amount: Math.floor(budget / 1000) * DEFAULT_PARAMS.deposit_rate_regular_permille +
      Math.floor((budget % 1000) * DEFAULT_PARAMS.deposit_rate_regular_permille / 1000),
    expires_week: 520,   // kMaxWeek：草稿/提案不受自然过期约束（与 create_custom_offer 一致）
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
    committee_candidates: candidates,
    min_reputation: 0,
    required_works: [],
    development_fee: 0,
    rules_status: 'placeholder',
  }
}

// 周结算提案步：占用时原样保留；空槽按坐标抽取，未命中显式落 null。
export function weeklyProposalSlot(proposal, seed, week, partners) {
  if (proposal != null && typeof proposal === 'object') return proposal
  const roll = draw(seed, week, Stream.market, PURPOSE.proposal_gen, 0)
  return roll % 100 < PROPOSAL_CHANCE_PERCENT ? generateProposal(seed, week, partners) : null
}

// ---- Issue #186：通用企划基准模板（仅内容校验/生成器用，不改变运行时 offer 生成）----

export const OFFER_TITLE_PREFIXES = Object.freeze([
  Object.freeze(['赤色', '钢铁', '灼热', '疾风', '暗夜', '零式', '极限', '雷霆', '破晓', '血翼', '白银', '黑曜']),
  Object.freeze(['精灵', '龙皇', '星辉', '苍穹', '魔法', '秘境', '圣剑', '幻兽', '王国', '深渊', '黎明', '白银']),
  Object.freeze(['星屑', '银河', '零号', '轨道', '量子', '霓虹', '深空', '机械', '时空', '宇宙', '平行', '终焉']),
  Object.freeze(['雨夜', '黄昏', '春日', '深夜', '海岸', '山间', '星期', '旧街', '午后', '雪国', '青空', '阳台']),
  Object.freeze(['闪耀', '恋色', '星光', '心跳', '夏日', '奇迹', '甜蜜', '梦幻', '旋律', '舞台', '樱花', '银河']),
  Object.freeze(['钻石', '王牌', '逆风', '青春', '热血', '巅峰', '闪电', '荣光', '决胜', '疾走', '星街', '夏日']),
])
export const OFFER_TITLE_SUBJECTS = Object.freeze([
  Object.freeze(['战线', '拳魂', '刃舞', '追击', '禁区', '突围', '战旗', '烈焰', '逆袭', '终局', '对决', '航线']),
  Object.freeze(['物语', '编年史', '契约', '远征', '王座', '迷宫', '传承', '咏叹调', '禁咒', '盟约', '黄昏', '奇迹']),
  Object.freeze(['邮差', '列车', '回声', '花园', '信标', '边境', '少女', '梦境', '协议', '黎明', '方舟', '纪元']),
  Object.freeze(['食堂', '喫茶店', '广播室', '花店', '公寓', '邮局', '书屋', '小站', '洗衣店', '面包房', '电影馆', '民宿']),
  Object.freeze(['计划', '物语', '旋律', '恋歌', '应援团', '青春', '灯光', '约定', '演出', '日记', '进行曲', '偶像祭']),
  Object.freeze(['投手丘', '射门线', '终点线', '更衣室', '应援席', '竞技场', '制胜局', '全垒打', '接力赛', '冠军路', '决胜球', '少年团']),
])
export function generateOfferFromMatrix(seed, week, index, template, opts = {}) {
  const params = { ...DEFAULT_PARAMS, ...(opts.params ?? {}) }
  const sub = (k) => draw(seed, week, Stream.market, PURPOSE.offer_gen, index * 16 + k)
  const subBelow = (k, bound) => (bound <= 0 ? 0 : sub(k) % bound)
  const signedDelta = (k, maxAbs) => (maxAbs <= 0 ? 0 : (sub(k) % (maxAbs * 2 + 1)) - maxAbs)

  const genrePool = template.genre_pool?.length ? template.genre_pool : GENRES
  const genre = genrePool[subBelow(0, genrePool.length)]
  const genreIndex = Math.max(0, GENRES.indexOf(genre))
  const sourcePool = template.source_pool?.length ? template.source_pool : ['manga', 'light_novel', 'game', 'original']
  const projectSource = sourcePool[subBelow(1, sourcePool.length)]

  const takenNames = opts.takenNames ?? new Set()
  const prefixRoll = sub(2)
  const subjectRoll = sub(3)
  let name = ''
  for (let attempt = 0; attempt < 144; attempt++) {
    name = OFFER_TITLE_PREFIXES[genreIndex][(prefixRoll + attempt) % OFFER_TITLE_PREFIXES[genreIndex].length]
      + OFFER_TITLE_SUBJECTS[genreIndex][(subjectRoll + Math.floor(attempt / OFFER_TITLE_PREFIXES[genreIndex].length))
        % OFFER_TITLE_SUBJECTS[genreIndex].length]
    if (!takenNames.has(name)) break
  }
  if (takenNames.has(name)) name += `·${sub(4).toString(16)}`

  const base = template.baseline
  const bounds = template.perturbation_bounds ?? {}
  const workPct = signedDelta(5, bounds.work_pct?.[1] ?? 8)
  const budgetPct = signedDelta(6, bounds.budget_pct?.[1] ?? 10)
  const weekDelta = signedDelta(7, bounds.duration_weeks_delta?.[1] ?? 2)
  const nonOutPct = signedDelta(8, bounds.non_outsourceable_pct?.[1] ?? 5)

  const totalWork = Math.max(100, Math.round(base.total_work * (100 + workPct) / 100))
  const nonOutWork = Math.min(totalWork, Math.max(100, Math.round(base.non_outsourceable_total * (100 + nonOutPct) / 100)))
  const budget = Math.max(1000000, Math.round((base.contract_budget * (100 + budgetPct) / 100) / 100000) * 100000)
  const durationWeeks = Math.max(4, base.duration_weeks + weekDelta)

  const sourceType = opts.sourceType ?? 'market'
  const depositRate = sourceType === 'ip_visit'
    ? params.deposit_rate_ip_permille
    : base.deposit_rate_permille
  const depositAmount = Math.floor(budget / 1000) * depositRate + Math.floor((budget % 1000) * depositRate / 1000)

  const minReputation = Math.min(subBelow(9, 100), opts.reputationCap ?? 100)
  const commercialPotential = subBelow(10, 101)
  const highSpec = template.blueprint_status === 'registered' && template.blueprint_id.endsWith('_high_spec')
  const potential = (permille) => Math.floor(budget * permille * (highSpec ? 1150 : 1000) / 1000000)

  // DEC-MARKET-003 保底利润校验（万元单位折算：1 点不可外包=3000元，可外包=4600元，毛利率>=20%）
  const outsourceableWork = Math.max(0, totalWork - nonOutWork)
  const minProfitableBudget = Math.ceil((nonOutWork * 3000 + outsourceableWork * 4600) / 0.80)

  return {
    id: `offer_${PURPOSE.offer_gen.toString(16)}_${week}_${index}`,
    template_id: template.template_id,
    matrix_cell: template.matrix_cell,
    name,
    source: 'market',
    project_source: projectSource,
    genre,
    scale: template.scale,
    tier: template.tier,
    blueprint_id: template.blueprint_id,
    episode_count: template.episode_count,
    contract_budget: budget,
    duration_weeks: durationWeeks,
    total_work: totalWork,
    non_outsourceable_work: nonOutWork,
    target_quality: base.target_quality,
    min_reputation: minReputation,
    commercial_potential: commercialPotential,
    potential_domestic_streaming: potential(220 + subBelow(11, 180)),
    potential_overseas: potential(120 + subBelow(12, 160)),
    potential_merchandise: potential(80 + subBelow(13, 140)),
    potential_music: potential(60 + subBelow(14, 120)),
    potential_tv: potential(180 + subBelow(15, 160)),
    potential_publishing: potential(80 + subBelow(4, 120)),
    expires_week: week + params.expiry_min + (sub(1) % (params.expiry_max - params.expiry_min + 1)),
    locked_until: null,
    lock_used: false,
    deposit_basis: budget,
    deposit_rate_permille: depositRate,
    deposit_amount: depositAmount,
    deposit_paid: 0,
    min_profitable_budget: minProfitableBudget,
  }
}
