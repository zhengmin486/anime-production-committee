import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  GENRES, SCALES, HEAT_LEVELS, DEFAULT_PARAMS, MATRIX_CELLS,
  generateOffer, initialMarket, expireOffers, releaseExpiredLocks,
  topUpMarket, weeklyMarketStep, lockOffer, depositBase, depositAmount, startWorkCash,
  isIdReuse, heatLevel, openingCells, blueprintMetrics, capacityCentiPerWeek, capacityLimitCenti,
  HEAT_DIMENSIONS, GENRE_HEAT_WEIGHTS, heatLevelPermille, heatFactor, nextHeat,
  OPENING_CORE_SLOTS,
  minProfitableBudget, WEEKS_DELTA_BOUND, SCALE_MIN_PERMILLE, SCALE_MAX_PERMILLE, BUDGET_ROUND_YEN,
  competitorRoster, applyCompetition, COMPETITOR_PARAMS, COMPETITOR_NAMES, PURPOSE,
  MARKET_PROJECT_CARDS, marketProjectCardFor,
} from './lib/market-oracle.mjs'
import { draw, Stream } from './lib/coordinate-random.mjs'

const PURPOSE_HEX = PURPOSE.offer_gen.toString(16)

// ---- 企划生成 ----

test('DEC-MARKET-003 不可外包比例 ±5% 微扰走独立坐标 k=11（#59）', () => {
  for (const seed of [42, 7, 20261127]) {
    for (const week of [0, 1, 2]) {
      for (const index of [0, 1]) {
        const offer = generateOffer(seed, week, index, {
          coreStaffSlots: 24, params: { high_spec_chance_percent: 0 },
        })
        const pct = (draw(seed, week, Stream.market, PURPOSE.offer_gen, index * 16 + 11) % 11) - 5
        const base = Math.floor(blueprintMetrics(offer.blueprint_id).non_outsourceable_work
          * offer.workload_scale_permille / 1000)
        const expected = Math.min(offer.total_work, Math.max(100, Math.round(base * (100 + pct) / 100)))
        assert.ok(pct >= -5 && pct <= 5)
        assert.equal(offer.non_outsourceable_work, expected, `${seed}/${week}/${index} 应与 C++ 同坐标同式`)
      }
    }
  }
})

test('正式改编企划卡按矩阵格进入市场，卡片选择与 seed/周/槽位坐标稳定', () => {
  assert.ok(MARKET_PROJECT_CARDS.length >= 8)
  assert.ok(MARKET_PROJECT_CARDS.every((card) => ['manga', 'light_novel', 'game'].includes(card.source_type)))
  const cells = [...MATRIX_CELLS]
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]
    const first = generateOffer(20261206, 3, i, {
      cell: cell.cell, applyCapacityFilter: false, workPct: 0, budgetPct: 0,
      weekDelta: 0, nonOutPct: 0, sourceType: 'market',
      params: { high_spec_chance_percent: 0 },
    })
    const repeated = generateOffer(20261206, 3, i, {
      cell: cell.cell, applyCapacityFilter: false, workPct: 0, budgetPct: 0,
      weekDelta: 0, nonOutPct: 0, sourceType: 'market',
      params: { high_spec_chance_percent: 0 },
    })
    const expected = marketProjectCardFor(20261206, 3, i, cell.scale, cell.size)
    assert.deepEqual(first, repeated)
    assert.equal(first.name, expected.name)
    assert.equal(first.genre, expected.genre)
    assert.equal(first.blueprint_id, cell.blueprint_id)
    assert.equal(first.scale, cell.scale)
    assert.equal(first.tier, cell.size)
  }
  const opening = initialMarket(42)
  assert.equal(opening.length, 4, '通用卡不得改变市场四槽数量')
  for (const [index, offer] of opening.entries()) {
    const expected = marketProjectCardFor(42, 0, index, offer.scale, offer.tier)
    assert.equal(offer.name, expected.name)
    assert.equal(offer.genre, expected.genre)
  }
})

test('通用市场卡与固定卡共存，且生成身份可复现并受矩阵格约束', () => {
  const kinds = new Set()
  for (const scaleTier of [['ova', 'small'], ['short', 'small']]) {
    for (let seed = 1; seed <= 600; seed++) {
      const [scale, tier] = scaleTier
      const card = marketProjectCardFor(seed, 5, 0, scale, tier)
      assert.equal(card.scale, scale)
      assert.equal(card.tier, tier)
      const repeated = marketProjectCardFor(seed, 5, 0, scale, tier)
      assert.deepEqual(card, repeated)
      kinds.add(card.generic_card_id ? 'generic' : 'fixed')
    }
  }
  assert.ok(kinds.has('generic'), '覆盖到通用随机卡')
  assert.ok(kinds.has('fixed'), '固定内容卡仍参与市场内容供给')
})

test('企划形状符合架构 §7.4 + §14.13 生命周期字段', () => {
  const offer = generateOffer(42, 3, 0)
  assert.ok(GENRES.includes(offer.genre))
  assert.ok(SCALES.includes(offer.scale))
  const cell = MATRIX_CELLS.find((row) => row.cell === offer.matrix_cell)
  assert.ok(cell, 'matrix_cell 必须是 DEC-PROD-006 已注册矩阵行')
  const highSpec = offer.blueprint_id === cell.high_spec_blueprint_id
  assert.equal(offer.blueprint_id, highSpec ? cell.high_spec_blueprint_id : cell.blueprint_id)
  assert.equal(offer.scale, cell.scale)
  assert.equal(offer.episode_count, cell.episodes)
  assert.ok(offer.episode_count > 0)
  const baselineBudget = cell.budget * (highSpec ? 1.30 : 1)
  assert.ok(offer.contract_budget >= baselineBudget * 90 / 100 - BUDGET_ROUND_YEN)
  assert.ok(offer.contract_budget <= baselineBudget * 110 / 100 + BUDGET_ROUND_YEN)
  assert.ok(offer.duration_weeks >= cell.weeks - WEEKS_DELTA_BOUND && offer.duration_weeks <= cell.weeks + WEEKS_DELTA_BOUND)
  assert.equal(offer.target_quality, cell.target_quality + (highSpec ? 5 : 0))
  assert.ok(offer.workload_scale_permille >= 920 && offer.workload_scale_permille <= 1080)
  assert.deepEqual(offer.allowed_modes, ['contract', 'committee'])
  assert.ok(offer.expires_week >= 3 + DEFAULT_PARAMS.expiry_min && offer.expires_week <= 3 + DEFAULT_PARAMS.expiry_max)
  assert.equal(offer.locked_until, null)
  assert.equal(offer.lock_used, false)
  assert.equal(offer.deposit_paid, 0)
  assert.equal(offer.deposit_basis, offer.contract_budget, '定金基数生成时固定')
  assert.equal(offer.deposit_rate_permille,
    offer.offer_source_type === 'ip_visit' ? DEFAULT_PARAMS.deposit_rate_ip_permille : cell.deposit_rate_permille)
})

test('DEC-PROD-006：每个矩阵行的 blueprint_id/集数/工作量与已注册蓝图一致', () => {
  // 期望值直接抄自 DECISION_LOG 的 4×3 矩阵表（总工作量 / 不可外包总量），
  // 蓝图工作项拆分若与矩阵漂移，本用例先红。
  const expected = {
    ova_small: [2700, 1180], ova_medium: [5000, 1960], ova_large: [7300, 2740],
    short_small: [9200, 3920], short_medium: [13200, 5280], short_large: [17200, 6640],
    tv_small: [25800, 10600], tv_medium: [30000, 11760], tv_large: [38400, 14080],
    movie_small: [10000, 5500], movie_medium: [16000, 9600], movie_large: [24000, 15600],
  }
  for (const cell of MATRIX_CELLS) {
    const doc = JSON.parse(readFileSync(`docs/blueprints/${cell.blueprint_id}.blueprint.json`, 'utf8'))
    assert.equal(doc.id, cell.blueprint_id)
    assert.equal(doc.episode_count, cell.episodes, `${cell.cell} 集数必须匹配 start_work 的 episode_count 门`)
    const metrics = blueprintMetrics(cell.blueprint_id)
    assert.deepEqual([metrics.total_work, metrics.non_outsourceable_work], expected[cell.cell],
      `${cell.cell} 工作量与 DEC-PROD-006 矩阵不符`)
  }
})

test('电影蓝图：特殊单集承载整片，三档工作项结构与全片权重分别成立', () => {
  const expected = {
    movie_small: { common: 4, episode: 14, commonWeight: 160, total: 10000, nonOut: 5500 },
    movie_medium: { common: 5, episode: 16, commonWeight: 150, total: 16000, nonOut: 9600 },
    movie_large: { common: 5, episode: 19, commonWeight: 140, total: 24000, nonOut: 15600 },
  }
  for (const [cell, spec] of Object.entries(expected)) {
    const doc = JSON.parse(readFileSync(`docs/blueprints/${cell}.blueprint.json`, 'utf8'))
    const weights = [...doc.common, ...doc.episode].reduce((sum, item) => sum + item.quality_weight_permille, 0)
    const commonWeight = doc.common.reduce((sum, item) => sum + item.quality_weight_permille, 0)
    const metrics = blueprintMetrics(cell)
    assert.equal(doc.scale, 'movie')
    assert.equal(doc.episode_count, 1)
    assert.equal(doc.common.length, spec.common)
    assert.equal(doc.episode.length, spec.episode)
    assert.equal(commonWeight, spec.commonWeight)
    assert.equal(weights, 1000, '电影全片质量权重必须全局合计 1000‰')
    assert.ok(doc.episode.some((item) => item.is_gate === true), '整片必须有交付门槛')
    assert.deepEqual([metrics.total_work, metrics.non_outsourceable_work], [spec.total, spec.nonOut])
  }
})

test('TV-大型市场矩阵：普通与高规格方案均使用已注册蓝图和矩阵基准', () => {
  const options = { cell: 'tv_large', coreStaffSlots: 24, workPct: 0, budgetPct: 0, weekDelta: 0, nonOutPct: 0, sourceType: 'market' }
  const standard = generateOffer(42, 3, 0, options)
  assert.equal(standard.blueprint_id, 'tv_large')
  assert.equal(standard.episode_count, 16)
  assert.equal(standard.duration_weeks, 64)
  assert.equal(standard.contract_budget, 269000000)
  assert.equal(standard.target_quality, 70)
  assert.equal(standard.total_work, 38400)
  assert.equal(standard.non_outsourceable_work, 14080)
  assert.equal(standard.deposit_rate_permille, 120)
  assert.equal(depositAmount(standard), 32280000)

  const high = generateOffer(42, 3, 0, { ...options, productionSpec: 'high_spec' })
  assert.equal(high.blueprint_id, 'tv_large_high_spec')
  assert.equal(high.contract_budget, 349700000)
  assert.equal(high.target_quality, 75)
  assert.equal(high.total_work, 48060)
  assert.equal(high.non_outsourceable_work, 30252)
  assert.equal(high.deposit_rate_permille, 120)
  assert.equal(depositAmount(high), 41964000)
})

test('DEC-PROD-007：高规格企划使用高规格蓝图、预算/Q_min/渠道回报杠杆；产能不足回落普通方案', () => {
  const high = generateOffer(42, 5, 0, {
    cell: 'ova_small', productionSpec: 'high_spec', coreStaffSlots: 30,
    workPct: 0, budgetPct: 0, weekDelta: 0, nonOutPct: 0, sourceType: 'market',
  })
  assert.equal(high.blueprint_id, 'ova_small_high_spec')
  assert.equal(high.contract_budget, 36400000)
  assert.equal(high.target_quality, 55)   // 矩阵 Q_min 50（DEC-REP-003 下调）+ 高规格 5
  assert.equal(high.total_work, blueprintMetrics('ova_small_high_spec').total_work)
  assert.equal(high.non_outsourceable_work, blueprintMetrics('ova_small_high_spec').non_outsourceable_work)
  assert.equal(high.channel_potentials.domestic_streaming,
    Math.floor(high.contract_budget * 2000 * 1150 / 1000000))
  const fallback = generateOffer(42, 5, 0, {
    cell: 'ova_small', productionSpec: 'high_spec', coreStaffSlots: 4,
    workPct: 0, budgetPct: 0, weekDelta: 0, nonOutPct: 0, sourceType: 'market',
  })
  assert.equal(fallback.blueprint_id, 'ova_small')
})

test('#182 出现率参数是唯一开关：0% 无高规格、100% 只在可达格切换、默认不越 15% 上限', () => {
  const coords = []
  for (let seed = 1; seed <= 40; seed++) for (let index = 0; index < 4; index++) coords.push([seed, 7, index])
  const cellOf = (offer) => MATRIX_CELLS.find((row) => row.cell === offer.matrix_cell)
  let offCount = 0
  let onCount = 0
  let defaultCount = 0
  for (const [seed, week, index] of coords) {
    const off = generateOffer(seed, week, index, { coreStaffSlots: 24, params: { high_spec_chance_percent: 0 } })
    const on = generateOffer(seed, week, index, { coreStaffSlots: 24, params: { high_spec_chance_percent: 100 } })
    const dflt = generateOffer(seed, week, index, { coreStaffSlots: 24 })
    for (const offer of [off, on, dflt]) {
      const cell = cellOf(offer)
      assert.ok(offer.blueprint_id === cell.blueprint_id || offer.blueprint_id === cell.high_spec_blueprint_id,
        `候选池蓝图泄漏: ${offer.blueprint_id} 不属于 ${offer.matrix_cell}`)
    }
    assert.equal(off.blueprint_id, cellOf(off).blueprint_id, '出现率 0% 时不得出现高规格')
    if (on.blueprint_id === cellOf(on).high_spec_blueprint_id) {
      onCount += 1
      assert.equal(on.matrix_cell, cellOf(off).cell, '高规格切换不得改变矩阵行')
      assert.equal(on.target_quality, Math.min(100, off.target_quality + 5), '合同验收线 Q_min +5')
      assert.equal(on.deposit_rate_permille, off.deposit_rate_permille, '定金档位沿用同格普通方案（含 IP 上门档）')
      assert.ok(on.non_outsourceable_work >
        Math.floor(blueprintMetrics(cellOf(on).blueprint_id).non_outsourceable_work * on.workload_scale_permille / 1000),
        '高规格内制量必须加厚')
      const baseline = Math.round(cellOf(on).budget * 1.30 / BUDGET_ROUND_YEN) * BUDGET_ROUND_YEN
      assert.ok(on.contract_budget >= Math.floor(baseline * 90 / 100 / BUDGET_ROUND_YEN) * BUDGET_ROUND_YEN &&
        on.contract_budget <= Math.floor(baseline * 110 / 100 / BUDGET_ROUND_YEN) * BUDGET_ROUND_YEN,
        `高规格制作费超出 ±10% 微扰带: ${on.contract_budget} vs 基准 ${baseline}`)
    }
    if (dflt.blueprint_id === cellOf(dflt).high_spec_blueprint_id) defaultCount += 1
    if (off.blueprint_id === cellOf(off).high_spec_blueprint_id) offCount += 1
  }
  assert.equal(offCount, 0)
  assert.ok(onCount > defaultCount, '100% 抽取应多于默认 15%')
  // k10 % 100 < chance 是硬上限：默认档下最多 15% 坐标能进入高规格候选
  assert.ok(defaultCount <= Math.floor(coords.length * DEFAULT_PARAMS.high_spec_chance_percent / 100),
    `默认高规格出现率越过参数上限: ${defaultCount}/${coords.length}`)
})

test('#182 跨编制不变式：市场里出现的每个高规格企划都通过 DEC-MARKET-003 可达门', () => {
  for (const slots of [4, 6, 8, 12, 16, 20, 24]) {
    const capacity = capacityCentiPerWeek(slots)
    let high = 0
    for (let seed = 1; seed <= 40; seed++) {
      for (let index = 0; index < 4; index++) {
        const offer = generateOffer(seed, 7, index, { coreStaffSlots: slots })
        const cell = MATRIX_CELLS.find((row) => row.cell === offer.matrix_cell)
        if (offer.blueprint_id !== cell.high_spec_blueprint_id) continue
        high += 1
        assert.ok(offer.non_outsourceable_work * 100 <= capacityLimitCenti(offer.duration_weeks, capacity),
          `slots=${slots} (${seed},7,${index}) 排不下去的高规格进入了市场: ${offer.non_outsourceable_work}/${offer.duration_weeks}`)
        assert.ok(offer.contract_budget >= minProfitableBudget(offer.total_work, offer.non_outsourceable_work),
          `slots=${slots} 高规格企划低于 80% 毛利保底制作费`)
      }
    }
    if (slots === OPENING_CORE_SLOTS) assert.equal(high, 0, '开局 4 人参考产能下高规格出现率应为 0')
  }
})

test('矩阵候选覆盖 OVA/短篇/TV/剧场版四类规模', () => {
  const scales = new Set()
  for (let seed = 1; seed < 40; seed++) {
    for (let i = 0; i < 4; i++) scales.add(generateOffer(seed, i, i, { coreStaffSlots: 24 }).scale)
  }
  assert.deepEqual([...scales].sort(), ['movie', 'ova', 'short', 'tv'])
})

test('DEC-MARKET-003 微扰边界：工作量 ±8%、制作费 ±10%、工期 ±2 周', () => {
  for (let seed = 1; seed < 60; seed++) {
    const o = generateOffer(seed, 7, seed % 4, { coreStaffSlots: 24, nonOutPct: 0 })
    const cell = MATRIX_CELLS.find((row) => row.cell === o.matrix_cell)
    assert.ok(o.workload_scale_permille >= SCALE_MIN_PERMILLE && o.workload_scale_permille <= SCALE_MAX_PERMILLE,
      `工作量微扰越界 ${o.workload_scale_permille}`)
    assert.ok(o.duration_weeks >= cell.weeks - WEEKS_DELTA_BOUND && o.duration_weeks <= cell.weeks + WEEKS_DELTA_BOUND,
      `工期微扰越界 ${o.duration_weeks}`)
    assert.ok(o.contract_budget >= minProfitableBudget(o.total_work, o.non_outsourceable_work),
      `制作费低于保底利润线 ${o.contract_budget}`)
    assert.equal(o.total_work, Math.floor(blueprintMetrics(o.blueprint_id).total_work * o.workload_scale_permille / 1000))
    assert.equal(o.non_outsourceable_work,
      Math.floor(blueprintMetrics(o.blueprint_id).non_outsourceable_work * o.workload_scale_permille / 1000))
  }
})

test('DEC-MARKET-003 产能可达硬校验：写入市场的随机企划不得超出阶段参考产能', () => {
  for (const coreSlots of [4, 8, 12]) {
    const capacity = capacityCentiPerWeek(coreSlots)
    for (let seed = 1; seed < 40; seed++) {
      const o = generateOffer(seed, 3, seed % 4, { coreStaffSlots: coreSlots })
      assert.ok(o.non_outsourceable_work * 100 <= capacityLimitCenti(o.duration_weeks, capacity),
        `coreSlots=${coreSlots} seed=${seed} ${o.matrix_cell} 超出产能可达线`)
    }
  }
  // 开局 4 人参考产能下不可能出现 TV-小随机企划（10,600 点不可外包 > 52 周产能 ×0.9）。
  for (let seed = 1; seed < 200; seed++) {
    assert.notEqual(generateOffer(seed, 6, 0, { coreStaffSlots: 4 }).matrix_cell, 'tv_small')
  }
})

test('DEC-MARKET-005：开局四槽为 1 短篇 + 2 OVA + 1 TV，与运行时目录同序', () => {
  assert.deepEqual(openingCells(), ['tv_small', 'ova_large', 'ova_small', 'short_small'])
  const slots = initialMarket(42)
  assert.deepEqual(slots.map((o) => o.scale), ['tv', 'ova', 'ova', 'short'])
  assert.deepEqual(slots.map((o) => o.episode_count), [10, 3, 1, 4])
  assert.deepEqual(slots.map((o) => o.blueprint_id), ['tv_standard', 'ova_large', 'ova_small', 'short_small'])
})

test('IP 上门企划进入候选并按 10% 档冻结定金', () => {
  let visits = 0
  for (let seed = 1; seed < 200; seed++) {
    const o = generateOffer(seed, 4, seed % 4, { coreStaffSlots: 12 })
    if (o.offer_source_type !== 'ip_visit') continue
    visits++
    assert.equal(o.deposit_rate_permille, 100)
    assert.equal(o.deposit_amount, Math.floor(o.contract_budget / 1000) * 100 + Math.floor(o.contract_budget % 1000) * 100 / 1000)
  }
  assert.ok(visits > 0 && visits < 200, `IP 上门应随机出现但不占满（当前 ${visits}/199）`)
  const forced = weeklyMarketStep([], 42, 4, { reputation: 100, coreStaffSlots: 12 })
  assert.equal(forced.slots.length, 4)
})

test('企划 id 坐标决定：同周同 index 同 id，跨周不同（终身唯一基础）', () => {
  const a = generateOffer(42, 3, 1)
  const b = generateOffer(42, 3, 1)
  const c = generateOffer(42, 4, 1)
  assert.equal(a.id, b.id)
  assert.notEqual(a.id, c.id)
})

test('初始市场 4 个，互不重复且至少两个可立即承接', () => {
  const slots = initialMarket(42)
  assert.equal(slots.length, 4)
  assert.equal(new Set(slots.map((o) => o.id)).size, 4)
  assert.ok(slots.filter((o) => o.min_reputation <= 100).length >= 2)
})

// ---- 自然补充与过期 ----

function offer(id, expires, lockedUntil = null, minReputation = 0) {
  return { id, expires_week: expires, locked_until: lockedUntil, lock_used: lockedUntil != null, deposit_paid: 0, min_reputation: minReputation }
}

test('自然补充保留存活企划逐字段不变，不清空重抽', () => {
  const slots = [offer('o0', 5), offer('o1', 6)]
  const snapshot = JSON.stringify(slots)
  const result = topUpMarket(slots, 42, 1)
  for (const o of result.slots.filter((x) => ['o0', 'o1'].includes(x.id))) {
    assert.equal(JSON.stringify(o), JSON.stringify(slots.find((b) => b.id === o.id)))
  }
  assert.equal(result.added_ids.length, 2)
  assert.equal(JSON.stringify(slots), snapshot, '入参不被修改')
})

test('补充受固定四槽约束；满员不补充', () => {
  const full = Array.from({ length: 4 }, (_, i) => offer('f' + i, 50))
  const result = topUpMarket(full, 42, 1)
  assert.equal(result.added_ids.length, 0)
  assert.equal(result.slots.length, 4)
  const three = full.slice(0, 3)
  const r2 = topUpMarket(three, 42, 1)
  assert.equal(r2.slots.length, 4)
})

test('补位优先保证至少两个可立即承接，不修改存活企划', () => {
  const slots = [offer('locked-a', 50, null, 500), offer('locked-b', 50, null, 500)]
  const result = topUpMarket(slots, 42, 1, { reputation: 100 })
  assert.deepEqual(result.slots.slice(0, 2), slots)
  assert.equal(result.added_ids.length, 2)
  assert.equal(result.slots.filter((o) => o.min_reputation <= 100).length, 2)
})

test('自然过期边界：expires_week 是失效周，该周开局移除', () => {
  const slots = [offer('e', 5)]
  assert.equal(expireOffers(slots, 4).length, 1)
  assert.equal(expireOffers(slots, 5).length, 0)
})

test('锁定保护：week < locked_until 期间自然过期不生效', () => {
  const slots = [offer('L', 4, 7)]
  assert.equal(expireOffers(slots, 6).length, 1)
  assert.equal(expireOffers(slots, 7).length, 0, 'W+2 开局锁定失效')
})

test('锁定到期未接单：W+2 开局释放槽位，即使自然有效期未到', () => {
  const slots = [offer('L', 20, 7), offer('N', 20)]
  assert.deepEqual(releaseExpiredLocks(slots, 6).map((o) => o.id), ['L', 'N'])
  assert.deepEqual(releaseExpiredLocks(slots, 7).map((o) => o.id), ['N'])
  assert.deepEqual(releaseExpiredLocks(slots, 8).map((o) => o.id), ['N'])
})

test('周结算市场步顺序：释放到期锁定 → 自然过期 → 补满空槽', () => {
  const slots = [offer('deadLock', 20, 4), offer('expired', 2), offer('alive', 30)]
  const result = weeklyMarketStep(slots, 42, 5)
  const ids = result.slots.map((o) => o.id)
  assert.ok(!ids.includes('deadLock'))
  assert.ok(!ids.includes('expired'))
  assert.ok(ids.includes('alive'))
  assert.equal(result.added_ids.length, 3)
  assert.equal(result.slots.length, 4)
})

// ---- 定金锁定 ----

test('lock_offer 成功语义：两周（Q4 确认）、终身标记、定金快照', () => {
  const o = offer('o', 8)
  const result = lockOffer(o, 5, 800000)
  assert.equal(result.error, null)
  assert.equal(result.offer.locked_until, 7)
  assert.equal(result.offer.lock_used, true)
  assert.equal(result.offer.deposit_paid, 800000)
  assert.equal(o.lock_used, false, '入参不被修改')
})

test('终身一次：lock_used=true 拒绝再锁，即使锁定已到期', () => {
  const o = { ...offer('o', 30), lock_used: true, locked_until: null, deposit_paid: 800000 }
  assert.equal(lockOffer(o, 10, 800000).error, 'INVALID_INPUT')
})

test('已过期企划不可锁定（expires_week 开局即不存在）', () => {
  assert.equal(lockOffer(offer('o', 8), 9, 100).error, 'NOT_FOUND')
  assert.equal(lockOffer(offer('o', 8), 8, 100).error, 'NOT_FOUND', '边界：失效周当周不可锁')
  assert.equal(lockOffer(offer('o', 8), 7, 100).error, null)
})

test('定金档位已冻结：矩阵行分档、TV-小 5.5%、旧普通企划 5%、IP 上门 10%', () => {
  const o = generateOffer(42, 3, 0)
  const cell = MATRIX_CELLS.find((row) => row.cell === o.matrix_cell)
  assert.equal(depositBase(o), o.deposit_basis)
  const expectedRate = o.offer_source_type === 'ip_visit' ? 100 : cell.deposit_rate_permille
  assert.equal(o.deposit_rate_permille, expectedRate)
  assert.equal(depositAmount(o), Math.floor(o.deposit_basis / 1000) * expectedRate +
    Math.floor(o.deposit_basis % 1000) * expectedRate / 1000)
  const tv = generateOffer(42, 3, 0, { cell: 'tv_small', workPct: 0, budgetPct: 0, weekDelta: 0, sourceType: 'market', coreStaffSlots: 24 })
  assert.equal(tv.contract_budget, 170000000)
  assert.equal(tv.workload_scale_permille, 1000)
  assert.equal(tv.total_work, blueprintMetrics('tv_standard').total_work)
  assert.equal(depositAmount(tv), 9350000)
  const ip = generateOffer(42, 3, 0, { cell: 'tv_small', workPct: 0, budgetPct: 0, weekDelta: 0, sourceType: 'ip_visit', coreStaffSlots: 24 })
  assert.equal(ip.offer_source_type, 'ip_visit')
  assert.equal(ip.deposit_rate_permille, 100)
  assert.equal(depositAmount(ip), 17000000)
  const regular = { ...o, offer_source_type: 'market', deposit_rate_permille: undefined, deposit_amount: undefined }
  assert.equal(depositAmount(regular), Math.floor(o.deposit_basis * 50 / 1000))
  const inflated = { ...o, contract_budget: o.contract_budget * 2 }
  assert.equal(depositAmount(inflated), depositAmount(o), '后续预算调整不追溯改变定金')
})

test('抵扣 100% 仅限锁定期内；锁定期外不抵扣', () => {
  const o = generateOffer(42, 3, 0)
  const locked = lockOffer(o, 3, 800000).offer
  assert.equal(locked.locked_until, 5)
  const inLock = startWorkCash(locked, 10000000, 3)
  assert.equal(inLock.deposit_applied, 800000)
  assert.equal(inLock.cash_due, 9200000)
  const lastWeek = startWorkCash(locked, 10000000, 4)
  assert.equal(lastWeek.deposit_applied, 800000, 'W+1 仍有效')
  const expired = startWorkCash(locked, 10000000, 5)
  assert.equal(expired.deposit_applied, 0, 'W+2 开局锁定失效，不抵扣')
  assert.equal(expired.cash_due, 10000000)
  const small = startWorkCash(locked, 500000, 3)
  assert.equal(small.cash_due, 0)
  assert.equal(small.deposit_applied, 500000)
})

test('历史 id 复用被拒（防删除再生成绕过锁定历史）', () => {
  const o = generateOffer(42, 3, 1)
  assert.equal(isIdReuse(o.id, [o.id]), true)
  assert.equal(isIdReuse(o.id, []), false)
})

// ---- 热度 ----

test('热度坐标恒等、取值合法、随周变化（维度坐标）', () => {
  const a = heatLevel(42, 3, 'sf')
  assert.equal(a, heatLevel(42, 3, 'sf'))
  assert.ok(HEAT_LEVELS.includes(a))
  const levels = new Set()
  for (let w = 0; w < 40; w++) levels.add(heatLevel(42, w, 'sf'))
  assert.ok(levels.size >= 2, '热度应随周变化')
})

// ---- C-17 题材 ↔ 热度显式映射 ----

test('C-17 六种题材全部映射，四个热度维度全部被覆盖，权重和为 1000', () => {
  assert.equal(GENRES.length, 6)
  assert.equal(HEAT_DIMENSIONS.length, 4)
  const referenced = new Set()
  for (const genre of GENRES) {
    const weights = GENRE_HEAT_WEIGHTS[genre]
    assert.ok(Array.isArray(weights) && weights.length > 0, `题材缺映射: ${genre}`)
    const sum = weights.reduce((acc, [, w]) => acc + w, 0)
    assert.equal(sum, 1000, `权重和应为 1000‰: ${genre}=${sum}`)
    for (const [dimension, weight] of weights) {
      assert.ok(HEAT_DIMENSIONS.includes(dimension), `非热度维度: ${genre}→${dimension}`)
      assert.ok(weight > 0, `权重必须为正: ${genre}→${dimension}`)
      referenced.add(dimension)
    }
  }
  assert.deepEqual([...referenced].sort(), [...HEAT_DIMENSIONS].sort(), '四个维度都必须被引用')
})

test('C-17 题材名不得直接当热度维度命中（禁止同名兜底）', () => {
  // 旧实现把 offer.genre 当 heat 的键查询：shape 相同的 heat 表下必然命中或落到 mid。
  const market = { heat: { sf: { level: 'boom', changed_week: 0 }, drama: { level: 'low', changed_week: 0 } } }
  // action：sf 600 + drama 400 → (1200*600 + 900*400)/1000 = 1080
  assert.equal(heatFactor(market, 'action'), 1080)
  // 未映射题材一律中性 1000，不因同名缺省而伪装成有效热度。
  assert.equal(heatFactor(market, 'drama'), 1000)
  assert.equal(heatFactor(market, 'unknown'), 1000)
  // 维度缺失时剔除该权重后归一化，不补 mid。
  assert.equal(heatFactor({ heat: { drama: { level: 'low', changed_week: 0 } } }, 'scifi'), 900)
  // 维度存在但档位非法：不参与加权。
  assert.equal(heatFactor({ heat: { drama: { level: 'bogus', changed_week: 0 } } }, 'sports'), 1000)
})

test('C-17 热度逐周刷新：四维度齐全、档位变化时更新 changed_week', () => {
  const first = nextHeat({}, 7, 1)
  assert.deepEqual(Object.keys(first).sort(), [...HEAT_DIMENSIONS].sort())
  for (const dimension of HEAT_DIMENSIONS) {
    assert.ok(HEAT_LEVELS.includes(first[dimension].level))
    assert.equal(first[dimension].changed_week, 1)
  }
  // 幂等：同 (seed, week) 重放一致。
  assert.deepEqual(nextHeat({}, 7, 1), first)
  // 档位未变时保留旧 changed_week；变化时记为本周。
  const constructed = Object.fromEntries(
    HEAT_DIMENSIONS.map((d) => [d, { level: first[d].level, changed_week: 0 }]),
  )
  const same = nextHeat(constructed, 7, 1)
  for (const dimension of HEAT_DIMENSIONS) assert.equal(same[dimension].changed_week, 0, dimension)
  const moved = nextHeat({ ...constructed, sf: { level: 'bogus', changed_week: 99 } }, 7, 1)
  assert.equal(moved.sf.changed_week, 1, '档位变化应记本周')
  assert.equal(moved.drama.changed_week, 0, '档位未变应保留原周')
  assert.equal(heatLevelPermille('boom'), 1200)
  assert.equal(heatLevelPermille('bogus'), 0)
})
// ---- issue #6 A（R1）：市场竞争只做机会挤压 ----

test('竞品名册坐标恒定、取值合法、席位可空可满', () => {
  const a = competitorRoster(42, 7)
  assert.deepEqual(a, competitorRoster(42, 7), '同 (seed, week) 必须逐字段重放一致')
  assert.ok(a.length <= COMPETITOR_PARAMS.seats)
  for (const rival of a) {
    assert.ok(GENRES.includes(rival.focus_genre), rival.focus_genre)
    assert.ok(COMPETITOR_NAMES.includes(rival.name), rival.name)
    assert.ok([200, 300, 400, 500].includes(rival.pressure_permille), String(rival.pressure_permille))
    assert.match(rival.id, new RegExp(`^competitor_${PURPOSE_HEX}_7_\\d$`))
  }
  const sizes = new Set()
  for (let week = 1; week <= 60; week++) sizes.add(competitorRoster(42, week).length)
  assert.ok(sizes.has(0) && sizes.has(COMPETITOR_PARAMS.seats), `席位出场分布应覆盖空/满：${[...sizes]}`)
  assert.ok(new Set(a.map((rival) => rival.id)).size === a.length, '竞品 id 不得重复')
})

test('挤压只抬门槛：除 min_reputation 外逐字段不变，且封顶不越过上界', () => {
  for (let week = 1; week <= 40; week++) {
    const { slots } = topUpMarket([], 42, week, { reputation: 100 })
    const roster = competitorRoster(42, week)
    const { slots: squeezed } = applyCompetition(slots, {}, roster, week, 100)
    assert.equal(squeezed.length, slots.length)
    squeezed.forEach((offer, index) => {
      const before = slots[index]
      assert.ok(offer.min_reputation >= before.min_reputation, `week ${week} ${offer.id} 门槛不得下降`)
      assert.ok(offer.min_reputation <= COMPETITOR_PARAMS.reputation_ceiling, `week ${week} 门槛越界`)
      assert.deepEqual({ ...offer, min_reputation: before.min_reputation }, before,
        `week ${week} ${offer.id} 只能改 min_reputation`)
    })
  }
})

test('挤压后仍守住 DEC-MARKET-001：至少两个企划可立即承接', () => {
  let touched = 0
  let slots = []
  for (let week = 1; week <= 120; week++) {
    const step = weeklyMarketStep(slots, 42, week, { reputation: 100 })
    slots = step.slots
    const acceptable = slots.filter((offer) => (offer.min_reputation ?? 0) <= 100).length
    assert.ok(acceptable >= DEFAULT_PARAMS.min_acceptable, `week ${week} 可承接数 ${acceptable} < 2`)
    touched += slots.filter((offer) => (offer.min_reputation ?? 0) > 0).length
  }
  assert.ok(touched > 0, '120 周内应至少发生一次门槛抬升')
})

test('锁定期内的企划不受竞品挤压', () => {
  const base = generateOffer(42, 7, 0)
  const roster = competitorRoster(42, 8)
  assert.ok(roster.length > 0, '需要一个有竞品的轮次')
  const locked = { ...base, locked_until: 10, lock_used: true, deposit_paid: 100000,
    genre: roster[0].focus_genre, min_reputation: 0 }
  const out = applyCompetition([locked, { ...base, genre: roster[0].focus_genre, min_reputation: 0 }],
    {}, roster, 8, 100)
  assert.equal(out.slots[0].min_reputation, 0, '锁定企划门槛不动')
  assert.ok(out.slots[1].min_reputation > 0, '同赛道未锁定企划应被抬门槛')
  assert.equal(out.last_competition_round, 8)
  assert.deepEqual(out.competitors, roster)
})

test('本轮无竞品时名册与轮次游标沿用上一轮，不清空', () => {
  const slots = [generateOffer(9, 3, 0)]
  const kept = applyCompetition(slots, { competitors: [{ id: 'x' }], last_competition_round: 2 }, [], 3, 100)
  assert.deepEqual(kept.competitors, [{ id: 'x' }])
  assert.equal(kept.last_competition_round, 2)
  assert.equal(kept.slots[0].min_reputation, slots[0].min_reputation, '无竞品不得改动门槛')
})
