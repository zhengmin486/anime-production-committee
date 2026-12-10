import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  REPUTATION_TIER_BOUNDARIES, SCALE_PERMILLE, POSITIVE_BASE, NEGATIVE_BASE,
  FULFILLMENT_PERMILLE, STAGE_PERMILLE, MODERATE_PENALTY_PERMILLE, SLIGHT_DELAY_MAX_WEEKS,
  reputationTier, reputationStagePermille, positiveReputationDelta, negativeReputationDelta,
  classifyFulfillment, settleReputation, missReputationDelta
} from './lib/reputation-oracle.mjs'

// 议题 #60：DEC-REP-001 / DEC-REP-002 的参考实现与真实 v4 WASM 逐位对照。
// 依赖 build/v4/v4.mjs（npm run build:v4 生成）。

const factory = (await import('../build/v4/v4.mjs')).default
const core = await factory()

const call = (name, payload) => JSON.parse(core[name](JSON.stringify(payload)))
const ok = (name, payload) => {
  const result = call(name, payload)
  if (result.error) throw new Error(`${name} 失败: ${result.error.code} ${result.error.message}`)
  return result
}

const startWork = (payload) => ok('start_work', payload)
const assign = (state, staffId, workId = 'work_01') =>
  ok('assign_staff', { state, staff_id: staffId, work_id: workId }).state

function allItems(state, workId) {
  const work = state.works.find((entry) => entry.id === workId)
  const items = [...work.common.items]
  for (const episode of work.episodes) for (const stage of episode.stages) items.push(...stage.items)
  return items
}

function gatesOf(state, workId) {
  const work = state.works.find((entry) => entry.id === workId)
  const gates = []
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) if (item.is_gate) gates.push(item)
    }
  }
  return gates
}

function completeWork(state, workId, quality = 80) {
  const work = state.works.find((entry) => entry.id === workId)
  const setQuality = (item) => {
    for (const dim of Object.keys(item.quality)) item.quality[dim] = quality
    item.in_house_points = item.work_total
    item.in_house_ability_centi_sum = item.work_total * quality * 100
    item.external_points = 0
    item.external_quality_milli_sum = 0
    item.external_min_quality = 0
  }
  for (const item of work.common.items) setQuality(item)
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) {
        if (item.is_gate) item.work_done = item.work_total
        setQuality(item)
      }
    }
  }
  return state
}

function funded(state, extra = 400_000_000) {
  const copy = structuredClone(state)
  copy.finance.opening_funds += extra
  copy.finance.balance += extra
  return copy
}

function setProjectProgress(state, workId, done) {
  let remaining = done
  for (const item of allItems(state, workId)) {
    const amount = Math.min(item.work_total, remaining)
    item.work_done = amount
    remaining -= amount
  }
  return state
}

// ---------- 参考实现 ----------

test('#60 声望档位边界与阶段分档', () => {
  assert.deepEqual(REPUTATION_TIER_BOUNDARIES, [100, 250, 600, 2000, 10000, 60000, 300000])
  const expected = [
    [0, 0], [99, 0], [100, 1], [249, 1], [250, 2], [599, 2], [600, 3], [1999, 3],
    [2000, 4], [9999, 4], [10000, 5], [59999, 5], [60000, 6], [299999, 6], [300000, 7]
  ]
  for (const [reputation, tier] of expected) {
    assert.equal(reputationTier(reputation), tier, `声望 ${reputation} 应为 T${tier}`)
  }
  // 阶段倍率只分四档，边界是 600 / 10000 / 60000，与 T0–T7 的七条档位不同源。
  assert.equal(reputationStagePermille('light', 599), 30)
  assert.equal(reputationStagePermille('light', 600), 250)
  assert.equal(reputationStagePermille('light', 9999), 250)
  assert.equal(reputationStagePermille('light', 10000), 750)
  assert.equal(reputationStagePermille('light', 60000), 1500)
  assert.equal(reputationStagePermille('heavy', 600), 500)
  assert.equal(reputationStagePermille('top', 0), 100)
  assert.equal(reputationStagePermille('top', 100000), 2200)
})

test('#60 正向基准 × 规模 × 履约比例', () => {
  assert.deepEqual(POSITIVE_BASE, { S: 26000, A: 9000, B: 2400, C: 550, D: 0 })
  assert.deepEqual(SCALE_PERMILLE, { short: 350, ova: 650, tv: 1000, movie: 1600 })

  for (const [rating, base] of Object.entries(POSITIVE_BASE)) {
    for (const [scale, permille] of Object.entries(SCALE_PERMILLE)) {
      const scaled = Math.trunc((base * permille) / 1000)
      assert.equal(positiveReputationDelta({ rating, scale, fulfillment: 'normal' }), scaled,
        `${rating}/${scale} 标准交付`)
      for (const [fulfillment, ratio] of Object.entries(FULFILLMENT_PERMILLE)) {
        assert.equal(positiveReputationDelta({ rating, scale, fulfillment }),
          Math.trunc((scaled * ratio) / 1000), `${rating}/${scale}/${fulfillment}`)
      }
    }
  }

  // 已知锚点与逐段截断样例（不要改成一次性乘除：550×350×700 用另一种顺序会差 1）。
  assert.equal(positiveReputationDelta({ rating: 'S', scale: 'tv', fulfillment: 'normal' }), 26000)
  assert.equal(positiveReputationDelta({ rating: 'A', scale: 'movie', fulfillment: 'normal' }), 14400)
  assert.equal(positiveReputationDelta({ rating: 'B', scale: 'short', fulfillment: 'normal' }), 840)
  assert.equal(positiveReputationDelta({ rating: 'C', scale: 'short', fulfillment: 'slight_delay' }), 134)
  assert.equal(Math.trunc((550 * 350 * 700) / 1000 / 1000), 134)
  assert.equal(positiveReputationDelta({ rating: 'D', scale: 'movie', fulfillment: 'normal' }), 0)
  assert.equal(positiveReputationDelta({ rating: 'X', scale: 'tv', fulfillment: 'normal' }), 0)
})

test('#60 负向基准、阶段倍率与取整方向', () => {
  assert.deepEqual(NEGATIVE_BASE, { light: 1500, heavy: 12000, top: 35000 })
  assert.equal(MODERATE_PENALTY_PERMILLE, 500)

  // 基准 1,500 仍要乘阶段倍率：声誉 T0–T1 时轻罚只有 30‰。
  assert.equal(negativeReputationDelta({ penalty: 'light', scale: 'tv', reputationBefore: 0 }), -45)
  assert.equal(negativeReputationDelta({ penalty: 'light', scale: 'tv', reputationBefore: 600 }), -375)
  assert.equal(negativeReputationDelta({ penalty: 'light', scale: 'tv', reputationBefore: 100000 }), -2250)
  assert.equal(negativeReputationDelta({ penalty: 'heavy', scale: 'tv', reputationBefore: 1000 }), -6000)
  assert.equal(negativeReputationDelta({ penalty: 'top', scale: 'short', reputationBefore: 0 }), -1225)
  assert.equal(negativeReputationDelta({ penalty: 'top', scale: 'tv', reputationBefore: 300000 }), -77000)

  // 严重延期（moderate）按重罚基准的 50% 计，必须严格轻于强制交付的重罚。
  for (const reputationBefore of [0, 600, 10000, 60000]) {
    const moderate = negativeReputationDelta({ penalty: 'moderate', scale: 'tv', reputationBefore })
    const heavy = negativeReputationDelta({ penalty: 'heavy', scale: 'tv', reputationBefore })
    assert.equal(moderate, Math.trunc(heavy / 2))
    assert.ok(moderate > heavy, 'moderate 的负值必须比重罚更小')
  }

  // C++ 是向零截断，负数结果直接乘负号前不会出现 JS 向下取整多减 1 的方向。
  assert.equal(negativeReputationDelta({ penalty: 'light', scale: 'short', reputationBefore: 0 }),
    -Math.trunc(Math.trunc((1500 * 350) / 1000) * 30 / 1000))
})

test('#60 履约分类：正常 / 轻微 / 严重 / 强制 / 中止互斥', () => {
  assert.equal(SLIGHT_DELAY_MAX_WEEKS, 2)
  assert.equal(classifyFulfillment({ deliveryWeek: 52, deadlineWeek: 52 }), 'normal')
  assert.equal(classifyFulfillment({ deliveryWeek: 51, deadlineWeek: 52 }), 'normal')
  assert.deepEqual(STAGE_PERMILLE.light, [30, 250, 750, 1500])

  // 一次性延期 4 周：原始死线 = 当前死线 - 4；第 1–2 周轻微，第 3–4 周严重达标。
  const extension = { used: true, weeks: 4 }
  assert.equal(classifyFulfillment({ deliveryWeek: 52, deadlineWeek: 56, extension }), 'normal')
  assert.equal(classifyFulfillment({ deliveryWeek: 53, deadlineWeek: 56, extension }), 'slight_delay')
  assert.equal(classifyFulfillment({ deliveryWeek: 54, deadlineWeek: 56, extension }), 'slight_delay')
  assert.equal(classifyFulfillment({ deliveryWeek: 55, deadlineWeek: 56, extension }), 'severe_delay_met')
  assert.equal(classifyFulfillment({ deliveryWeek: 56, deadlineWeek: 56, extension }), 'severe_delay_met')

  assert.equal(classifyFulfillment({ forced: true, deliveryWeek: 56, deadlineWeek: 56, extension }), 'forced')
  assert.equal(classifyFulfillment({ aborted: true, forced: true, deliveryWeek: 60, deadlineWeek: 52 }), 'aborted')
})

test('#60 结算合并、质量未达线与归零', () => {
  const normal = settleReputation({ rating: 'B', scale: 'tv', reputationBefore: 100 })
  assert.equal(normal.fulfillment, 'normal')
  assert.equal(normal.delta, 2400)
  assert.equal(normal.reputationAfter, 2500)
  assert.equal(normal.tierBefore, 1)

  const slight = settleReputation({ rating: 'B', scale: 'tv', reputationBefore: 100, deliveryWeek: 54, deadlineWeek: 56,
    extension: { used: true, weeks: 4 } })
  assert.equal(slight.fulfillment, 'slight_delay')
  assert.equal(slight.delta, 1680)

  const severe = settleReputation({ rating: 'B', scale: 'tv', reputationBefore: 100, deliveryWeek: 55, deadlineWeek: 56,
    extension: { used: true, weeks: 4 } })
  assert.equal(severe.fulfillment, 'severe_delay_met')
  assert.equal(severe.positive, 0)
  assert.equal(severe.negative, negativeReputationDelta({ penalty: 'moderate', scale: 'tv', reputationBefore: 100 }))
  assert.ok(severe.delta > negativeReputationDelta({ penalty: 'heavy', scale: 'tv', reputationBefore: 100 }))

  const forced = settleReputation({ rating: 'B', scale: 'ova', reputationBefore: 100, forced: true })
  assert.equal(forced.fulfillment, 'forced')
  assert.equal(forced.delta, negativeReputationDelta({ penalty: 'heavy', scale: 'ova', reputationBefore: 100 }))
  assert.ok(forced.delta < 0)

  // DEC-REP-003：质量未达 Q_min 不再归零，按 MISS_PERMILLE 计入部分正向；Q_min 扣分仍由调用方另记。
  const miss = settleReputation({ rating: 'S', scale: 'movie', reputationBefore: 100, qualityMiss: true })
  assert.equal(miss.delta, missReputationDelta({ rating: 'S', scale: 'movie' }))
  assert.equal(miss.delta, 10400)
  assert.ok(miss.delta < positiveReputationDelta({ rating: 'S', scale: 'movie' }), '未达标必须明显低于达标')
  assert.equal(miss.reputationAfter, 100 + 10400)

  const aborted = settleReputation({ rating: 'S', scale: 'tv', reputationBefore: 100, aborted: true })
  assert.equal(aborted.fulfillment, 'aborted')
  assert.equal(aborted.delta, -3500)
  assert.equal(aborted.reputationAfter, 0)
})

// ---------- 真实 v4 WASM ----------

test('#60 Runtime 正常交付：B 级标准 TV +2,400', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  state = completeWork(state, 'work_01', 70)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.equal(delivered.report.rating, 'B')
  const log = delivered.state.company.reputation_log.at(-1)
  assert.match(log.reason, /作品交付 B$/)
  const expected = settleReputation({ rating: 'B', scale: 'tv', reputationBefore: 100 })
  assert.equal(log.delta, expected.delta)
  assert.equal(delivered.state.company.reputation, expected.reputationAfter)
})

test('#60 Runtime 规模系数：short 350‰ / ova 650‰', () => {
  for (const offerId of ['offer_04', 'offer_02']) {
    let state = ok('initialize', { seed: 7 }).state
    const offer = state.market.slots.find((slot) => slot.id === offerId)
    state = startWork({ state, offer_id: offerId, mode: 'contract' }).state
    state = assign(state, 'staff_dir')
    state = completeWork(state, 'work_01', 70)
    const delivered = ok('deliver_work', { state, work_id: 'work_01' })
    const log = delivered.state.company.reputation_log.at(-1)
    const expected = settleReputation({ rating: delivered.report.rating, scale: offer.scale, reputationBefore: 100 })
    assert.equal(log.delta, expected.delta, `${offerId} / ${offer.scale}`)
    assert.equal(delivered.state.company.reputation, expected.reputationAfter)
  }
})

function settlePendingEvents(state) {
  // 延期路径测试不验证随机事件内容；按 Runtime 的保守分支处理，避免事件悬挂阻断交付。
  // 仍通过真实 view_event / resolve_event 命令，不直接编辑 pending 或项目状态。
  while (state.events.pending.length > 0) {
    const pending = state.events.pending[0]
    if (!pending.viewed) {
      state = ok('view_event', {
        state, work_id: pending.work_id, event_id: pending.event_id
      }).state
    }
    const option = pending.options.find((entry) => entry.kind === 'abandon') ??
      pending.options.find((entry) => entry.kind === 'decline')
    if (!option) throw new Error(`事件 ${pending.event_id} 缺少保守处理选项`)
    state = ok('resolve_event', {
      state, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id
    }).state
  }
  return state
}

function advanceToWeek(state, targetWeek) {
  while (state.company.week < targetWeek) {
    state = ok('advance_week', { state }).state
    state = settlePendingEvents(state)
  }
  assert.equal(state.company.week, targetWeek)
  return state
}

function committeeWorkWithExtension({ complete = true } = {}) {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({
    state, offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_stream', 'partner_pub']
  }).state
  if (complete) state = assign(state, 'staff_dir')
  const originalDeadline = state.works[0].deadline_week
  state = ok('request_extension', { state, work_id: 'work_01' }).state
  assert.equal(state.works[0].deadline_week, originalDeadline + 4)
  assert.equal(state.works[0].extension.used, true)
  assert.equal(state.works[0].extension.weeks, 4)
  if (complete) state = completeWork(state, 'work_01', 70)
  return { state, originalDeadline }
}

test('#60 Runtime 真实周推进：原始截止日后第 1–2 周交付为轻微延期', () => {
  for (const delayWeeks of [1, 2]) {
    let { state, originalDeadline } = committeeWorkWithExtension()
    state = advanceToWeek(state, originalDeadline + delayWeeks)
    const delivered = ok('deliver_work', { state, work_id: 'work_01' })
    const log = delivered.state.company.reputation_log.find((entry) => /作品交付/.test(entry.reason))
    assert.match(log.reason, /轻微延期/)
    const expected = settleReputation({
      rating: delivered.report.rating, scale: 'tv', reputationBefore: 100, committee: true,
      deliveryWeek: originalDeadline + delayWeeks, deadlineWeek: originalDeadline + 4,
      extension: { used: true, weeks: 4 }
    })
    assert.equal(log.delta, expected.delta)
    assert.equal(log.delta, positiveReputationDelta({
      rating: delivered.report.rating, scale: 'tv', fulfillment: 'slight_delay', committee: true
    }))
  }
})

test('#60 Runtime 真实周推进：第 3 周完成交付为严重延期达标', () => {
  let { state, originalDeadline } = committeeWorkWithExtension()
  state = advanceToWeek(state, originalDeadline + 3)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const log = delivered.state.company.reputation_log.find((entry) => /作品交付/.test(entry.reason))
  assert.match(log.reason, /严重延期交付/)
  const expected = settleReputation({
    rating: delivered.report.rating, scale: 'tv', reputationBefore: 100, committee: true,
    deliveryWeek: originalDeadline + 3, deadlineWeek: originalDeadline + 4,
    extension: { used: true, weeks: 4 }
  })
  assert.equal(expected.fulfillment, 'severe_delay_met')
  assert.equal(log.delta, expected.delta)
  assert.equal(log.delta, negativeReputationDelta({ penalty: 'moderate', scale: 'tv', reputationBefore: 100,
    committee: true }))
})

test('#60 Runtime 延期窗口第 4 周自动结算：达标作品为严重延期，未达标作品为强制交付', () => {
  let { state, originalDeadline } = committeeWorkWithExtension()
  state = advanceToWeek(state, originalDeadline + 3)
  const completed = ok('advance_week', { state })
  assert.equal(completed.report.settlements[0].forced, false)
  const severeLog = completed.state.company.reputation_log.find((entry) => /严重延期交付/.test(entry.reason))
  assert.ok(severeLog)
  assert.equal(severeLog.delta, negativeReputationDelta({ penalty: 'moderate', scale: 'tv', reputationBefore: 100,
    committee: true }))

  let incomplete = committeeWorkWithExtension({ complete: false })
  const gates = gatesOf(incomplete.state, 'work_01')
  for (const item of gates) item.work_done = Math.floor(item.work_total * 4 / 10)
  incomplete.state = advanceToWeek(incomplete.state, incomplete.originalDeadline + 3)
  const forced = ok('advance_week', { state: incomplete.state })
  assert.equal(forced.report.settlements[0].forced, true)
  const forcedLog = forced.state.company.reputation_log.find((entry) => /强制交付/.test(entry.reason))
  assert.ok(forcedLog)
  assert.equal(forcedLog.delta, negativeReputationDelta({ penalty: 'heavy', scale: 'tv', reputationBefore: 100,
    committee: true }))
  assert.ok(severeLog.delta > forcedLog.delta, '严重延期达标必须优于到期强制交付')
})

test('#60 Runtime 到期强制交付：按重罚结算，质量扣分另记一条', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  state.company.week = 29
  state.works[0].deadline_week = 30
  for (const item of gatesOf(state, 'work_01')) item.work_done = Math.floor(item.work_total * 4 / 10)

  const result = ok('advance_week', { state })
  const settlement = result.report.settlements[0]
  assert.equal(settlement.forced, true)
  const forcedLog = result.state.company.reputation_log.find((entry) => /强制交付/.test(entry.reason))
  const expected = negativeReputationDelta({ penalty: 'heavy', scale: 'ova', reputationBefore: 100 })
  assert.equal(forcedLog.delta, expected)
  assert.ok(forcedLog.delta < 0)
  assert.ok(result.state.company.reputation_log.some((entry) => /质量未达 Q_min/.test(entry.reason)),
    '质量未达线必须另记一条 Q_min 扣分，不与交付负向合并')
})

test('#60 Runtime 项目中止：顶格负向并按 0 截断', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  const items = allItems(state, 'work_01')
  if (items.reduce((sum, item) => sum + item.work_total, 0) % 2 !== 0) items[0].work_total += 1
  const total = items.reduce((sum, item) => sum + item.work_total, 0)
  state = setProjectProgress(state, 'work_01', total / 2)

  const result = ok('abort_work', { state, work_id: 'work_01' })
  const log = result.state.company.reputation_log.find((entry) => entry.reason === '项目中止')
  assert.equal(log.delta, negativeReputationDelta({ penalty: 'top', scale: 'tv', reputationBefore: 100 }))
  assert.equal(result.state.company.reputation, 0)
})

test('#60 Runtime 质量未达 Q_min：按档计入部分正向，另记一条 Q_min 扣分', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  state = completeWork(state, 'work_01', 70)
  state.works[0].offer.target_quality = 100
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.equal(delivered.report.rating, 'B')
  // DEC-REP-003：交片本身有部分信用，理由里必须写明"未达 Q_min 按部分计入"，玩家才看得出差别。
  const deliveryLog = delivered.state.company.reputation_log.find((entry) => /^作品交付/.test(entry.reason))
  assert.ok(deliveryLog, '未达标也要记一条交付声望，只是按档打折')
  assert.match(deliveryLog.reason, /未达 Q_min 按部分计入/)
  assert.equal(deliveryLog.delta, missReputationDelta({ rating: 'B', scale: 'tv' }))
  const qMinLog = delivered.state.company.reputation_log.find((entry) => /质量未达 Q_min/.test(entry.reason))
  assert.ok(qMinLog)
  assert.ok(qMinLog.delta <= -5 && qMinLog.delta >= -10)
  assert.equal(delivered.state.company.reputation, 100 + deliveryLog.delta + qMinLog.delta)
  // 参考结算与 Runtime 同口径：未达标不是 0，而是 MISS_PERMILLE 折后的正向；Q_min 的 5–10 点另记。
  assert.equal(settleReputation({
    rating: delivered.report.rating, scale: 'tv', reputationBefore: 100, qualityMiss: true
  }).delta, missReputationDelta({ rating: delivered.report.rating, scale: 'tv' }))
})
