// 议题 #64「[数值标定][经济] 经济领域首版关键参数标定」的双运行时回归。
//
// 跑法：先 `node scripts/build-v4.mjs`（或 npm run build:v4）产出 build/v4/v4.mjs，再
//   node --test scripts/economy-calibration.test.mjs
// 对真实 WASM Runtime 逐条比对 scripts/lib/economy-oracle.mjs：周刚性支出的单位/频率、
// 流水归因、立项与定金的分开记账、失败路径原子性。
// M7 停止线：只用有界周数复现路径，不跑 520 周、不据结果调参。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as E from './lib/economy-oracle.mjs'

const factory = (await import('../build/v4/v4.mjs')).default
const core = await factory()

const SEED = 20261207
const call = (name, payload) => JSON.parse(core[name](JSON.stringify(payload)))
const ok = (name, payload) => {
  const result = call(name, payload)
  if (result.error) throw new Error(`${name} 失败: ${result.error.code} ${result.error.message}`)
  return result
}
const currentWork = (state, workId) => state.works.find((work) => work.id === workId)
const financeLedgerBalance = (state) => state.finance.entries
  .reduce((sum, entry) => sum + entry.amount, state.finance.opening_funds)

function clearPendingEvents(input) {
  let state = input
  for (const pending of [...state.events.pending]) {
    const viewed = call('view_event', { state, work_id: pending.work_id, event_id: pending.event_id })
    if (viewed.state) state = viewed.state
    const option = pending.options?.[0]?.id
    if (!option) continue
    const resolved = call('resolve_event', {
      state, work_id: pending.work_id, event_id: pending.event_id, option_id: option,
    })
    if (!resolved.error) state = resolved.state
  }
  return state
}

// 把余额整体加厚/削减而不破坏 INV-16：期初资金与余额同步移动。
function shiftBalance(state, delta) {
  const next = structuredClone(state)
  next.finance.opening_funds += delta
  next.finance.balance = financeLedgerBalance(next)
  assert.deepEqual(ok('validate_state', { state: next }), { valid: true }, '移动余额后状态非法')
  return next
}

function openingProject({ cell = 'ova_large', mode = 'contract', plan = {}, seed = SEED } = {}) {
  let state = ok('initialize', { seed }).state
  const offer = state.market.slots.find((entry) => entry.matrix_cell === cell)
  assert.ok(offer, `开局目录缺少 ${cell}`)
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  const payload = { state, offer_id: offer.id, mode }
  if (mode === 'committee') {
    payload.percent = 10
    payload.committee_partner_ids = (offer.committee_candidates ?? []).slice(0, 1)
  }
  const started = ok('start_work', payload)
  state = started.state
  for (const member of state.staff.filter((s) => s.assignment_work_id !== started.work_id)) {
    state = ok('assign_staff', { state, staff_id: member.id, work_id: started.work_id }).state
  }
  state = ok('set_work_plan', { state, work_id: started.work_id, plan: { outsourcing: 'none', ...plan } }).state
  return { state, workId: started.work_id, offer, started }
}

test('#64 开局现金流：开局现金与四人算法薪资和 Runtime initialize 逐条一致', () => {
  const state = ok('initialize', { seed: SEED }).state
  assert.equal(state.finance.opening_funds, E.OPENING_FUNDS)
  assert.equal(state.finance.balance, E.OPENING_FUNDS)
  assert.equal(state.company.facility_expansion_level, 0)
  assert.equal(E.CORE_STAFF_CAPACITY_BY_LEVEL[0], state.staff.filter((s) => s.employment === 'core').length,
    'Lv.0 核心编制必须正好容纳开局四人')
  for (const member of state.staff) {
    assert.equal(member.weekly_salary, E.M0_OPENING_SALARY[member.id],
      `${member.id} 的周薪必须等于 M0_CONTRACT_FREEZE §14.19 的开局输入`)
  }
  const payroll = state.staff.reduce((sum, member) => sum + member.weekly_salary, 0)
  assert.equal(payroll, E.M0_OPENING_PAYROLL_TOTAL, '开局四人周薪合计必须等于四人算法值之和（177,200 元/周）')
  assert.equal(payroll, 177200, '开局四人周薪按 20,000 + 主能力 × 300 计算，不另立手写档位')
})

test('#64 开局名册：Runtime initialize 与正式开局内容资产是同一份配置', () => {
  /* 2026-12-07 #263 裁决第 3 条：Runtime 与 content/opening/starting_team.json 必须读同一份
     四人配置与财务初值。本用例只做对照，不改任何规则；同 seed 重放证明快照可复现。 */
  const doc = JSON.parse(readFileSync('content/opening/starting_team.json', 'utf8'))
  const snapshotOf = (state) => ({
    funds: { opening_funds: state.finance.opening_funds, balance: state.finance.balance },
    facility: state.company.facility_expansion_level,
    staff: [...state.staff]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((member) => ({ id: member.id, name: member.name, role: member.role,
        salary: member.weekly_salary, employment: member.employment })),
  })
  const snapshot = snapshotOf(ok('initialize', { seed: SEED }).state)

  assert.equal(snapshot.funds.opening_funds, doc.initial_company_state.opening_funds,
    '期初资金必须与正式开局内容资产同值')
  assert.equal(snapshot.funds.balance, doc.initial_company_state.opening_funds)
  assert.equal(snapshot.facility, doc.initial_company_state.facility_level)
  assert.equal(snapshot.staff.length, doc.members.length, '开局名册人数必须与内容卡一致')

  /* Runtime 沿用槽位 id（staff_dir / staff_ka / staff_anim / staff_post），内容卡用人物 id
     （staff_lu_zhiyuan 等），两套 id 本就不同源；按职业对照，并要求职业在名册内唯一。 */
  const roles = doc.members.map((member) => member.role)
  assert.equal(new Set(roles).size, roles.length, '内容卡职业必须唯一，否则无法按职业对照')
  const cards = new Map(doc.members.map((member) => [member.role, member]))
  for (const member of snapshot.staff) {
    const card = cards.get(member.role)
    assert.ok(card, `内容卡缺少职业 ${member.role}：Runtime 与内容资产不是同一份名册`)
    assert.equal(member.employment, 'core')
    assert.equal(member.name, card.name)
    assert.equal(member.salary, card.weekly_salary_m7_temp)
  }
  assert.equal(snapshot.staff.filter((member) => member.role === '监督').length, 1,
    '开局名册必须恰好一名监督')

  const replay = snapshotOf(ok('initialize', { seed: SEED }).state)
  assert.deepEqual(replay, snapshot, '同 seed 的开局快照必须可复现')
})

test('#64 周刚性支出：阶段 2 预检合计、阶段 3 流水与 Oracle 逐条一致', () => {
  const { state, workId } = openingProject()
  let cursor = state
  for (let step = 0; step < 6; step++) {
    const before = cursor
    const week = before.company.week
    const expected = E.weeklyRigidCosts(before)
    const expectedEntries = E.expectedWeeklyEntries(before, week)
    cursor = clearPendingEvents(cursor)
    const advanced = ok('advance_week', { state: cursor })
    cursor = advanced.state
    // 六桶逐项对账
    for (const bucket of E.REPORTED_COST_BUCKETS) {
      assert.equal(advanced.report.funds.costs[bucket], expected[bucket],
        `第 ${week} 周回执桶 ${bucket} 与 Oracle 不符`)
    }
    assert.equal(Object.keys(advanced.report.funds.costs).length, E.REPORTED_COST_BUCKETS.length,
      'report.funds.costs 必须恰好是 DATA_DICTIONARY §3.6 冻结的六桶')
    // 阶段 3 的刚性流水必须逐条同 id、同类目、同金额、同归属。
    // 注意定金流水也叫 w{week}.production.{offer_id}.deposit 且 category=production，
    // 所以只能按 Oracle 生成的精确 id 集合比对，不能按类目筛。
    const rigidIds = new Set(expectedEntries.map((row) => row.id))
    const actual = cursor.finance.entries.filter((entry) => rigidIds.has(entry.id))
    assert.deepEqual(actual.map((entry) => [entry.id, entry.category, entry.amount, entry.work_id ?? null]),
      expectedEntries.map((row) => [row.id, row.category, row.amount, row.work_id]),
      `第 ${week} 周刚性流水与 Oracle 不吻合`)
    assert.equal(cursor.finance.entries.filter((entry) => rigidIds.has(entry.id)).length,
      expectedEntries.length, '第 3 阶段不得漏记或多记刚性流水')
    // 单位：现金必须是整数元，不存在万元折算
    for (const entry of actual) assert.ok(Number.isInteger(entry.amount), `流水 ${entry.id} 不是整数元`)
    // 归因：分配到项目的周薪进项目账，闲置员工工资留在公司级（DEC-ECON-001）
    const salaryEntry = actual.find((entry) => entry.category === 'salary')
    assert.equal(salaryEntry.work_id, workId, '在制项目成员的周薪必须归项目直接成本')
    assert.equal(cursor.finance.balance, financeLedgerBalance(cursor), 'INV-16 余额恒等式必须逐周成立')
  }
  // 归因边界（登记，不改数）：lock_offer 的定金借用 production 类目且 work_id 为 null，
  // 于是 report.funds.costs.production（只含周制作费）与账本 category=production 之和不同口径。
  const locked = ok('initialize', { seed: SEED }).state
  const offer = locked.market.slots.find((entry) => entry.matrix_cell === 'ova_large')
  const afterLock = ok('lock_offer', { state: locked, offer_id: offer.id }).state
  const depositEntry = afterLock.finance.entries.at(-1)
  assert.equal(depositEntry.category, 'production', '定金当前记在 production 类目下')
  assert.equal(depositEntry.work_id ?? null, null, '定金流水不带项目归属')
  assert.match(depositEntry.id, /\.production\..*\.deposit$/)
  assert.equal(-depositEntry.amount, E.depositAmount(offer.contract_budget, offer.deposit_rate_permille))
  // Lv.0 的周固定支出锚点：177,200 + 200,000 + 60,000 = 437,200 元/周。
  const anchor = E.weeklyRigidCosts(openingProject().state)
  assert.deepEqual([anchor.salary, anchor.operations, anchor.production], [177200, 200000, 60000])
  assert.equal(anchor.reportedTotal, 437200)
})

test('#64 专项打磨是第六项刚性支出，且已有对应回执桶（#170 已修复）', () => {
  // #170 前 report.funds.costs 固定五桶，开打磨的周按回执求和做现金规划会少算 制作费×300‰；
  // #170 起 Runtime 补入 polish 桶，预检合计与回执求和恢复恒等。
  const { state, workId } = openingProject({ plan: { polish: true, auto_flow: true } })
  const costs = E.weeklyRigidCosts(state)
  assert.ok(costs.polish > 0, '前提：开打磨必须产生额外刚性支出')
  assert.equal(costs.polish, E.polishCost(currentWork(state, workId).plan.intensity))
  assert.equal(costs.precheckTotal, costs.reportedTotal, '预检合计必须等于六桶回执求和')
  const week = state.company.week
  const advanced = ok('advance_week', { state: clearPendingEvents(state) })
  assert.equal(advanced.report.funds.costs.polish, costs.polish, '回执必须单列打磨支出')
  const reportedSum = E.REPORTED_COST_BUCKETS.reduce((sum, bucket) => sum + advanced.report.funds.costs[bucket], 0)
  const rigidIds = new Set(E.expectedWeeklyEntries(state, week).map((row) => row.id))
  const charged = advanced.state.finance.entries
    .filter((entry) => rigidIds.has(entry.id))
    .reduce((sum, entry) => sum - entry.amount, 0)
  assert.equal(charged, costs.precheckTotal, '阶段 3 实际扣款必须等于阶段 2 的六项预检合计')
  assert.equal(charged, reportedSum, '六桶回执求和必须等于阶段 3 实际扣款')
})

test('#64 定金、合同款、投资额分开记账：承制不抵扣、委员会锁定期内抵扣且不重复入账', () => {
  // 承制（contract）：lock_offer 付定金 → start_work 全额入账合同预算，定金既不退款也不抵扣。
  const contract = openingProject({ cell: 'tv_small', mode: 'contract' })
  const opening = ok('initialize', { seed: SEED }).state
  const offer = opening.market.slots.find((entry) => entry.matrix_cell === 'tv_small')
  assert.equal(contract.offer.deposit_amount, E.depositAmount(contract.offer.contract_budget, contract.offer.deposit_rate_permille),
    '定金必须按 Runtime 的分段整除口径')
  const deposits = contract.state.finance.entries.filter((entry) => /\.deposit$/.test(entry.id))
  const received = contract.state.finance.entries.filter((entry) => entry.amount > 0)
  assert.equal(received.length, 1, '立项只允许一笔合同款流入')
  assert.equal(received[0].amount, contract.offer.contract_budget)
  assert.equal(received[0].category, 'contract_received')
  assert.equal(deposits.length, 1, '定金只在锁定周记一次')
  assert.equal(-deposits[0].amount, contract.offer.deposit_amount)
  assert.equal(contract.state.finance.balance,
    contract.state.finance.opening_funds +
    contract.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0))

  // 委员会（committee）：应付 = 制作费 ×2×percent/100，锁定期内定金全额抵扣，只付差额。
  const comm = openingProject({ cell: 'ova_small', mode: 'committee' })
  const due = E.committeeInvestment(comm.offer.contract_budget, 10)
  const paid = comm.state.finance.entries.filter((entry) => entry.category === 'investment_paid')
    .reduce((sum, entry) => sum - entry.amount, 0)
  assert.ok(paid > 0, '委员会模式立项必须产生投资流出')
  assert.equal(due, 5600000, 'ova_small × 10% 的应付投资必须是 制作费 ×2×percent/100')
  assert.equal(paid, due - comm.offer.deposit_amount,
    '锁定期内投资必须抵扣定金，且定金不得再单独退付（§14.13.2）')
  assert.ok(!comm.state.finance.entries.some((entry) => entry.category === 'contract_refund'),
    '抵扣过的定金不得出现退款流水')
})

test('#64 C-13 定金留在公司级、周制作费按项目归因，二者不重复进项目成本', () => {
  const { state, workId, offer } = openingProject({ cell: 'ova_large', mode: 'contract' })
  const deposit = state.finance.entries.find((entry) => /\.deposit$/.test(entry.id))
  assert.ok(deposit, '锁单必须留下定金流水')
  assert.equal(deposit.category, 'production')
  assert.equal(deposit.work_id ?? null, null, '定金是公司级预付款，不属于任何项目直接成本')
  assert.equal(deposit.counterparty, offer.id, '定金的 Offer 归因走 counterparty=offer_id，不伪造 work_id')
  const week = state.company.week
  const advanced = ok('advance_week', { state: clearPendingEvents(state) })
  const cursor = advanced.state
  const weekly = cursor.finance.entries.find((entry) => entry.id === `w${week}.production.${workId}`)
  assert.ok(weekly, '有成员在制的项目必须产生周制作费流水')
  assert.equal(weekly.amount, -E.weeklyProductionCost(currentWork(cursor, workId).plan.intensity))
  assert.equal(weekly.work_id, workId, '周制作费必须归入项目直接成本')
  const projectProduction = cursor.finance.entries
    .filter((entry) => entry.work_id === workId && entry.category === 'production')
    .reduce((sum, entry) => sum - entry.amount, 0)
  assert.equal(projectProduction, Math.abs(weekly.amount), '项目 production 只含周制作费及附加，不含定金')
  const companyProduction = cursor.finance.entries
    .filter((entry) => (entry.work_id ?? null) === null && entry.category === 'production')
    .reduce((sum, entry) => sum - entry.amount, 0)
  assert.equal(companyProduction, Math.abs(deposit.amount), '定金只记一次且留在公司级')
  assert.equal(advanced.report.funds.costs.production, Math.abs(weekly.amount),
    '回执 production 桶只含项目周制作消耗，不含定金（D-13 口径边界）')
  assert.equal(cursor.finance.balance, financeLedgerBalance(cursor), 'INV-16 余额恒等式必须成立')
})

test('#64 破产预检原子性：刚性支出不足时整周不扣款、不推进、直接终局', () => {
  const { state, workId } = openingProject()
  // 先清掉 pending（事件处理本身会动现金），再把余额削到刚好差 1 元付不起本周刚性支出。
  const cleaned = clearPendingEvents(state)
  const costs = E.weeklyRigidCosts(cleaned)
  const poor = shiftBalance(cleaned, -(cleaned.finance.balance - (costs.precheckTotal - 1)))
  assert.equal(poor.finance.balance, costs.precheckTotal - 1)
  const advanced = ok('advance_week', { state: poor })
  assert.equal(advanced.report.mode, 'bankrupt')
  assert.equal(advanced.report.skipped, true)
  assert.equal(advanced.report.gap, 1)
  assert.equal(advanced.report.funds.delta, 0, '破产周不得有现金变动')
  assert.equal(advanced.state.company.week, poor.company.week, '破产周不得推进周次')
  // 原子性：失败那一周不得留下任何新的刚性流水。
  assert.equal(advanced.state.finance.entries.length, poor.finance.entries.length,
    '预检失败不得留下部分扣款')
  assert.equal(advanced.state.finance.balance, poor.finance.balance)
  assert.equal(advanced.state.company.status, 'closing')
  assert.equal(advanced.state.company.end_reason, 'bankrupt',
    '周结算当场只落 closing/bankrupt，finalize_company 之后才是 bankruptcy 终局原因')
  assert.ok(workId)
})

test('#64 截止周强制交付沿用可支付额封顶，公司不再卡死（DEC-FINANCE-002）', () => {
  // 到期强制交付此前只在 !aborted && !forced_terminal 时原子拒绝，#120 的可支付额封顶
  // 又只管 bankrupt / time_limit，两条规则拼起来会让公司永久停在同一周。
  // DEC-FINANCE-002 把封顶扩到 deadline 强制交付：固定前置成本与扣罚都只收可支付部分，
  // 超出部分记 *_waived，公司按真实周推进。
  const { state, workId } = openingProject({ cell: 'ova_large' })
  // 抽走立项当周的合同款，只留 3M 现金：现实中对应"钱已花在别处"的常态。
  const received = state.finance.entries.find((entry) => entry.category === 'contract_received').amount
  let cursor = shiftBalance(state, -(received - 12000000))
  currentWork(cursor, workId).deadline_week = cursor.company.week + 2
  const budget = currentWork(cursor, workId).offer.contract_budget
  assert.deepEqual(ok('validate_state', { state: cursor }), { valid: true }, '构造前提后状态非法')
  cursor = clearPendingEvents(cursor)
  cursor = ok('advance_week', { state: cursor }).state
  assert.ok(cursor.finance.balance > 1000000, '死锁前提：余额不足以覆盖名义扣罚')
  cursor = clearPendingEvents(cursor)
  const advanced = ok('advance_week', { state: cursor })
  cursor = advanced.state
  const settlement = advanced.report.settlements.find((entry) => entry.work_id === workId)
  assert.ok(settlement, '到期周必须产生交付结算')
  assert.equal(settlement.end_reason, 'deadline')
  const forcedNominal = Math.floor(Math.floor(budget * (1000 - settlement.gate_completion_permille) / 1000) * 300 / 1000)
  const nominal = forcedNominal + settlement.quality_penalty
  assert.equal(settlement.penalty + settlement.penalty_waived, nominal,
    '名义扣罚 = 实付 + 豁免，不得改变扣罚公式')
  assert.ok(settlement.penalty > 0, '有可支付额时必须至少收走该部分')
  assert.ok(settlement.penalty_waived > 0, '超出可支付额的部分记 penalty_waived')
  assert.equal(cursor.finance.balance, 0, '封顶后现金归零且不得为负')
  assert.equal(cursor.company.status, 'running', '结算周本身必须推进，公司不进入 closing')
  assert.equal(cursor.works.length, 0, '到期项目必须完成归档并移出在制列表')
  const penaltyEntries = cursor.finance.entries.filter((entry) => entry.category === 'penalty')
  assert.equal(penaltyEntries.length, 1)
  assert.equal(penaltyEntries[0].amount, -settlement.penalty, '账本只记实付扣罚')
  // 下一周按常规预检推进：现金为 0 会走破产终局，但绝不能再返回同一个 INSUFFICIENT_FUNDS。
  cursor = clearPendingEvents(cursor)
  const next = call('advance_week', { state: cursor })
  assert.equal(next.error, undefined, `下一周不得再被到期结算挡住：${next.error?.code ?? ''}`)
  assert.equal(next.report.bankrupt, true, '零现金的下一周按 §14.7 破产终局，而不是卡死')
  assert.ok(['closing', 'ended'].includes(next.state.company.status),
    `破产终局应进入 closing/ended，实际 ${next.state.company.status}`)
})

test('#64 到期周已达门槛项目自动交付时同样封顶，不再因前置成本卡死（DEC-FINANCE-002）', () => {
  // 玩家提前做完但没点 deliver_work 时，项目会在到期周被自动交付；
  // 这条路径同样不能因为固定前置成本付不起而把公司锁死。
  // 直接置满工作项来构造"已达门槛"，贡献账本留空 → 质量扣罚必然触发，顺带覆盖两条封顶。
  const { state, workId } = openingProject({ cell: 'ova_large' })
  let cursor = state
  // 只留 2M 现金：够付本周刚性支出，但远不够 84M 预算的 10% 前置成本。
  cursor = shiftBalance(cursor, -(cursor.finance.balance - 2000000))
  const work = currentWork(cursor, workId)
  for (const item of work.common.items) item.work_done = item.work_total
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) item.work_done = item.work_total
    }
  }
  work.deadline_week = cursor.company.week + 1
  assert.deepEqual(ok('validate_state', { state: cursor }), { valid: true }, '构造完成态后状态非法')
  cursor = clearPendingEvents(cursor)
  const advanced = ok('advance_week', { state: cursor })
  cursor = advanced.state
  const settlement = advanced.report.settlements.find((entry) => entry.work_id === workId)
  assert.ok(settlement, '到期周必须产生结算')
  assert.equal(settlement.end_reason, 'completed')
  assert.ok(settlement.fixed_prelaunch_cost > 0)
  assert.ok(settlement.fixed_prelaunch_cost_waived > 0, '现金不足时前置成本按可支付额封顶')
  assert.equal(settlement.fixed_prelaunch_cost_paid + settlement.fixed_prelaunch_cost_waived,
    settlement.fixed_prelaunch_cost, '名义前置成本 = 实付 + 豁免')
  assert.equal(cursor.finance.balance, 0, '封顶后现金归零且不得为负')
  assert.equal(cursor.works.length, 0, '到期自动交付必须完成归档并移出在制列表')
})

test('#64 外包单价与企划过滤单价是两个不同常量，不得合并', async () => {
  const state = ok('initialize', { seed: SEED }).state
  const prices = state.suppliers.map((entry) => entry.price_per_unit)
  // #64 正文的"外包报价候选 0.40 万元/点"是 supplier_douga_hi 的档位，不是目录最低价。
  const dougaHi = state.suppliers.find((entry) => entry.id === 'supplier_douga_hi')
  assert.equal(dougaHi.price_per_unit, 4000)
  assert.equal(Math.min(...prices), 3200, '目录最低外包单价 0.32 万元/点')
  const legacyPrices = state.suppliers.filter((entry) => !entry.id.endsWith('_elite')).map((entry) => entry.price_per_unit)
  assert.equal(Math.max(...legacyPrices), 4600, '既有供应商最高单价保持 0.46 万元/点')
  assert.equal(Math.max(...prices), 7500, '新增 A 档供应商最高报价 0.75 万元/点')
  // 0.46 万元/点同时是企划生成的保守成本校验单价（runtime.cpp:1181 / market-oracle）。
  const market = await import('./lib/market-oracle.mjs')
  assert.equal(market.COST_OUTSOURCE_YEN_PER_POINT, 4600)
  assert.equal(market.COST_INTERNAL_YEN_PER_POINT, 3000)
  assert.notEqual(market.COST_OUTSOURCE_YEN_PER_POINT, dougaHi.price_per_unit,
    '过滤保守单价与 0.40 档外包单价必须保持两个常量（M0:853）')
  const totalWork = 25800
  const nonOut = 10600
  const directCost = nonOut * 3000 + (totalWork - nonOut) * 4600
  const minBudget = market.minProfitableBudget(totalWork, nonOut)
  assert.equal(minBudget, Math.ceil(directCost * 1000 / 800 / 10000) * 10000,
    '保底制作费必须是直接成本 ÷0.80 后向上取整到万元')
  assert.ok(minBudget > directCost, '÷0.80 必须抬高于直接成本')
  // 按真实最低单价（3200）算，同一企划的实际可外包成本更低：过滤口径刻意保守。
  const actualCost = nonOut * 3000 + (totalWork - nonOut) * 3200
  assert.ok(actualCost < directCost, '保守过滤价必须高于最低真实报价')
})

test('#64 内容侧开局配置的现金流不再自称来自 Runtime 现值', () => {
  const doc = JSON.parse(readFileSync('content/opening/starting_team.json', 'utf8'))
  const basis = doc.first_project_verification.runtime_cost_basis
  const contentPayroll = doc.members.reduce((sum, m) => sum + m.weekly_salary_m7_temp, 0)
  assert.equal(contentPayroll, doc.first_project_verification.cashflow_inputs.weekly_core_payroll)
  assert.equal(contentPayroll, doc.first_project_verification.weekly_core_payroll,
    '首作现金流验证摘要与成员卡、现金流输入必须使用同一份四人周薪')
  // 2026-12-07 裁决：内容侧开局名册、Runtime 与 M7 正式输入统一为 177,200 元/周。
  // 旧的双口径（内容 880,000 / M0 786,000）已作废，这里守的是"两处不得再漂移"。
  assert.equal(contentPayroll, E.M0_OPENING_PAYROLL_TOTAL, '内容侧与运行时开局周薪必须同一套数')
  assert.equal(contentPayroll, 177200)
  assert.equal(doc.initial_company_state.opening_funds, E.OPENING_FUNDS, '内容侧期初现金必须与运行时一致')
  assert.match(basis.note, /M7_TEMP/, '内容侧现金流结论必须仍标 M7_TEMP')
  assert.ok(!/全部来自 Runtime 现值/.test(JSON.stringify(doc)),
    'starting_team.json 不得再声称周薪等常量全部来自 Runtime 现值')
  // 与 kernel.cpp 三张表对齐的部分仍由 validate-content-assets.mjs 复核，这里补运行时名册一条。
  const kernel = readFileSync('packages/game-core/src/v4/kernel.cpp', 'utf8')
  const maintenance = kernel.match(/constexpr int64_t maintenance\[\] = \{([^}]*)\}/)
  const costs = maintenance[1].split(',').map((value) => Number(value.trim()))
  assert.deepEqual(costs, [...E.WEEKLY_OPERATIONS_COST_BY_LEVEL], 'Oracle 的运营维护表必须与 kernel.cpp 同表同序')
  const capacities = kernel.match(/constexpr int capacities\[\] = \{([^}]*)\}/)
  assert.deepEqual(capacities[1].split(',').map((v) => Number(v.trim())), [...E.CORE_STAFF_CAPACITY_BY_LEVEL])
})

test('#61 公司编制三张表在 kernel、Oracle、前端类型层逐值一致（防第二权威源漂移）', () => {
  // 前端 gameV4State.ts 复制了编制/扩建费/维护费三张表。它不是新权威源：
  // 本用例只做一致性守卫，任何一侧改数都必须三处同改，否则先在这里失败。
  const kernel = readFileSync('packages/game-core/src/v4/kernel.cpp', 'utf8')
  const kernelArray = (name) => {
    const match = kernel.match(new RegExp(`constexpr (?:int|int64_t) ${name}\\[\\] = \\{([^}]*)\\}`))
    assert.ok(match, `kernel.cpp 缺少 ${name}`)
    return match[1].split(',').map((value) => Number(value.trim()))
  }
  assert.deepEqual(kernelArray('capacities'), [...E.CORE_STAFF_CAPACITY_BY_LEVEL])
  assert.deepEqual(kernelArray('costs'), [...E.FACILITY_UPGRADE_COST_BY_LEVEL])
  assert.deepEqual(kernelArray('maintenance'), [...E.WEEKLY_OPERATIONS_COST_BY_LEVEL])

  const ts = readFileSync('apps/web/src/types/gameV4State.ts', 'utf8')
  const tsArray = (name) => {
    const match = ts.match(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`))
    assert.ok(match, `gameV4State.ts 缺少 ${name}`)
    return match[1].split(',').map((value) => Number(value.trim()))
  }
  assert.deepEqual(tsArray('V4_FACILITY_EXPANSION_CAPACITIES'), [...E.CORE_STAFF_CAPACITY_BY_LEVEL])
  assert.deepEqual(tsArray('V4_FACILITY_EXPANSION_UPGRADE_COSTS'), [...E.FACILITY_UPGRADE_COST_BY_LEVEL])
  assert.deepEqual(tsArray('V4_FACILITY_EXPANSION_MAINTENANCE'), [...E.WEEKLY_OPERATIONS_COST_BY_LEVEL])
})
