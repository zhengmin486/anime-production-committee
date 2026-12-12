// 议题 #63「[数值标定][工期] 工期领域首版关键参数标定」的双运行时回归。
//
// 跑法：先 `node scripts/build-v4.mjs`（或 npm run build:v4）产出 build/v4/v4.mjs，再
//   node --test scripts/production-calibration.test.mjs
// 本文件对**真实 WASM Runtime** 逐位比对 scripts/lib/production-oracle.mjs，覆盖 #63 要求但
// 此前没有机器证据的四类口径：工作量锚点、整数定点精度与舍入顺序、监督占用、接手磨合、
// 外包实际完成点数。只读校验与有界逐周推进，不启动 520 周模拟、不据结果调参（M7 停止线）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import * as P from './lib/production-oracle.mjs'

const factory = (await import('../build/v4/v4.mjs')).default
const core = await factory()

const SEED = 20261207
const call = (name, payload) => JSON.parse(core[name](JSON.stringify(payload)))
const ok = (name, payload) => {
  const result = call(name, payload)
  if (result.error) throw new Error(`${name} 失败: ${result.error.code} ${result.error.message}`)
  return result
}
const itemsOf = (work) => work.common.items.concat(
  work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)))
const findItem = (work, itemId) => itemsOf(work).find((item) => item.id === itemId)
const unlocked = (work) => {
  const byId = new Map(itemsOf(work).map((item) => [item.id, item]))
  return itemsOf(work).filter((item) => !P.isComplete(item) &&
    item.deps.every((dep) => byId.get(dep) && P.isDelivered(byId.get(dep))))
}

// 开局名册 + 一个可推进的企划。ova_large：3 集、公共 1,000 点、单集 2,100 点，工作项足够多。
function openingProject({ cell = 'ova_large', seed = SEED, plan = {} } = {}) {
  let state = ok('initialize', { seed }).state
  const offer = state.market.slots.find((entry) => entry.matrix_cell === cell)
  assert.ok(offer, `开局目录缺少 ${cell}`)
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  const started = ok('start_work', { state, offer_id: offer.id, mode: 'contract' })
  state = started.state
  for (const member of state.staff.filter((s) => s.assignment_work_id !== started.work_id)) {
    state = ok('assign_staff', { state, staff_id: member.id, work_id: started.work_id }).state
  }
  // 产能读数必须与"自动外包补缺"分开，否则把外包交付算进社内产能。
  state = ok('set_work_plan', {
    state, work_id: started.work_id, plan: { outsourcing: 'none', ...plan },
  }).state
  return { state, workId: started.work_id, offer }
}
const currentWork = (state, workId) => state.works.find((work) => work.id === workId)

// M0 §14.1：未查看事件会整周挡住 advance_week。标定用例关心的是产能与账目，
// 事件本身由 scripts/v4.test.mjs 的事件契约覆盖，这里统一"先看后按第一个分支处理"。
// 开局名册的裸周产能合计（监督五折已计入）——#63 的"产能常数"唯一可对账读数。
function openingTeamRawPoints(roster, supervisorId) {
  return roster.reduce((total, member) => total +
    P.weeklyBudget(member, { isSupervisor: member.id === supervisorId }), 0)
}

function clearPendingEvents(input) {  let state = input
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

// 把一名核心员工的七维抹平成同一个 S，用来逐个采样产能曲线。
// 潜力一并抬到 100，避免 INV-01「潜力必须不低于当前能力」挡路。
function flattenAbilities(state, staffId, value) {
  const next = structuredClone(state)
  const member = next.staff.find((entry) => entry.id === staffId)
  for (const ability of P.ABILITIES) member.abilities[ability] = value
  if (Array.isArray(member.potential)) member.potential = member.potential.map(() => 100)
  else for (const ability of P.ABILITIES) member.potential[ability] = 100
  assert.deepEqual(ok('validate_state', { state: next }), { valid: true }, `抹平到 S=${value} 后状态非法`)
  return next
}

// 关掉自动流转、把每名员工单独锁到一个"剩余量足够吃掉整周预算"的未解锁项上，
// 于是 preview_next_week 的分派点数就是该员工在该工序上的裸产能 —— 产能曲线的唯一无歧义读数。
function isolatedAssignments(state, workId, { staffIds, targetItem } = {}) {
  let next = structuredClone(state)
  next = ok('set_work_plan', { state: next, work_id: workId, plan: { auto_flow: false } }).state
  const work = currentWork(next, workId)
  const pool = unlocked(work)
    .filter((item) => item.work_total >= 120 && (targetItem ? item.id === targetItem : true))
    .sort((a, b) => b.work_total - a.work_total)
  const chosen = staffIds ?? next.staff.filter((s) => s.employment === 'core').map((s) => s.id)
  assert.ok(pool.length >= chosen.length, `未解锁工作项不足：${pool.length} < ${chosen.length}`)
  // 先清掉不在本用例名单里的员工的旧指派锁：auto_flow 关闭后，残留锁会让上一轮的员工继续投同一项。
  for (const member of next.staff.filter((s) => s.employment === 'core' && !chosen.includes(s.id))) {
    const cleared = call('assign_work_item', { state: next, staff_id: member.id, item_id: null })
    assert.ok(!cleared.error, `清空 ${member.id} 的指派锁失败: ${JSON.stringify(cleared.error)}`)
    next = cleared.state
  }
  chosen.forEach((staffId, index) => {
    const item = pool[index % pool.length]
    const locked = call('assign_work_item', { state: next, staff_id: staffId, item_id: item.id })
    assert.ok(!locked.error, `指派 ${staffId} → ${item.id} 失败: ${JSON.stringify(locked.error)}`)
    next = locked.state
  })
  // 预览必须建立在"没有待处理事件"的状态上：advance_week 与 preview_next_week 才会同源可比。
  next = clearPendingEvents(next)
  const preview = ok('preview_next_week', { state: next }).works.find((entry) => entry.work_id === workId)
  const lockedItems = new Map(preview.item_locks.map((line) => [line.staff_id, findItem(currentWork(next, workId), line.item_id)]))
  return { state: next, preview, lockedItems }
}

test('#63 工作量锚点：标准 TV 的 4,800 / 2,100 / 580 / 1,520 由蓝图重算复现', () => {
  const tv10 = P.blueprintMetrics('tv_standard')
  assert.equal(tv10.common_work, P.TV_STANDARD_ANCHORS.common_work, '标准 TV 公共制作必须 4,800 点')
  assert.equal(tv10.episode_work, P.TV_STANDARD_ANCHORS.episode_work, '单集必须 2,100 点')
  assert.equal(tv10.episode_core_work, P.TV_STANDARD_ANCHORS.episode_core_work, '单集不可外包必须 580 点')
  assert.equal(tv10.episode_outsourceable_work, P.TV_STANDARD_ANCHORS.episode_outsourceable_work, '单集可外包必须 1,520 点')
  assert.equal(tv10.total_work, P.TV_STANDARD_ANCHORS.total_work_10ep, '10 集标准 TV 总量必须 25,800 点')
  assert.equal(tv10.non_outsourceable_work, P.TV_STANDARD_ANCHORS.non_outsourceable_work_10ep, '10 集不可外包核心量必须 10,600 点')

  const tv12 = P.blueprintMetrics('tv_medium')
  assert.equal(tv12.episode_count, 12)
  assert.equal(tv12.common_work, 4800, '公共制作不得按集重复计算')
  assert.equal(tv12.total_work, P.TV_STANDARD_ANCHORS.total_work_12ep, '12 集标准 TV 总量必须 30,000 点')
  assert.equal(tv12.non_outsourceable_work, P.TV_STANDARD_ANCHORS.non_outsourceable_work_12ep, '12 集核心量必须 11,760 点')
})

test('#63 全部已注册蓝图：单集拆分自洽，且 Runtime 实例化后的总量与蓝图一致', () => {
  const { state, workId, offer } = openingProject({ cell: 'ova_large' })
  const work = currentWork(state, workId)
  const metrics = P.blueprintMetrics(offer.blueprint_id)
  const runtimeTotal = itemsOf(work).reduce((sum, item) => sum + item.work_total, 0)
  const runtimeCore = itemsOf(work).filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_total, 0)
  assert.equal(runtimeTotal, metrics.total_work, 'Runtime 实例化总量必须等于蓝图重算值')
  assert.equal(runtimeCore, metrics.non_outsourceable_work, 'Runtime 不可外包总量必须等于蓝图重算值')
  // 企划落盘字段与蓝图同口径（DEC-MARKET-003 的 total_work / non_outsourceable_work）
  assert.equal(offer.total_work, metrics.total_work)
  assert.equal(offer.non_outsourceable_work, metrics.non_outsourceable_work)

  // 逐份蓝图：单集拆分无缺口，公共制作不被集数重复放大。
  for (const name of readdirSync('docs/blueprints').filter((entry) => entry.endsWith('.blueprint.json'))) {
    const id = name.replace(/\.blueprint\.json$/, '')
    const m = P.blueprintMetrics(id)
    assert.equal(m.episode_core_work + m.episode_outsourceable_work, m.episode_work, `${id} 单集拆分不自洽`)
    assert.equal(m.total_work, m.common_work + m.episode_count * m.episode_work, `${id} 总量口径不符`)
    assert.ok(m.non_outsourceable_work >= m.common_core_work, `${id} 不可外包量小于公共部分，口径异常`)
  }
})

test('#63 产能曲线：DEC-STAFF-008 两档定点倍率与 70 点/人周在 Runtime 与 Oracle 同值', () => {
  // 整点锚：S_eff 30/60/100 → 650‰/1000‰/1300‰ → 45/70/91 点（与 v4.test.mjs 的锚点表同值）。
  assert.deepEqual([30, 60, 100].map((s) => [P.capacityPermilleFromSEff(s), P.pointsFromCapacity(P.capacityPermilleFromSEff(s))]),
    [[650, 45], [1000, 70], [1300, 91]])
  const { state, workId } = openingProject()
  const probe = ['staff_ka', 'staff_anim', 'staff_post']
  const seen = new Map()
  for (const s of [0, 11, 30, 45, 60, 75, 90, 100]) {
    let flat = state
    for (const staffId of probe) flat = flattenAbilities(flat, staffId, s)
    const { preview, lockedItems } = isolatedAssignments(flat, workId, { staffIds: probe })
    assert.equal(preview.team_capacity_permille, 1000, '本用例不得引入监督切换')
    assert.equal(preview.assignments.length, probe.length, `${s} 分时每名探针员工应恰有一条分派`)
    for (const line of preview.assignments) {
      const item = lockedItems.get(line.staff_id)
      const staff = flat.staff.find((entry) => entry.id === line.staff_id)
      const budget = P.pointsFromCapacity(P.capacityPermille(staff, P.staffSpecialty(staff)))
      const cap = P.weeklyItemCap(staff, item)
      assert.equal(line.points, Math.min(budget, cap),
        `S=${s} staff=${line.staff_id} item=${line.item_id}：Runtime ${line.points} ≠ Oracle min(${budget},${cap})`)
      // 七维抹平时预算与单项上限必须重合，否则说明两处取整口径分了家。
      assert.equal(budget, cap, `S=${s} 时专精预算与工序上限不应分叉`)
      assert.equal(line.points, P.pointsFromCapacity(P.capacityPermilleFromSEff(s)))
    }
    seen.set(s, preview.assignments[0].points)
  }
  assert.deepEqual([...seen.entries()], [[0, 21], [11, 30], [30, 45], [45, 57], [60, 70], [75, 77], [90, 85], [100, 91]])
})

test('#63 定点精度与舍入顺序：C++ 整除向零截断，S_eff<30 外推若改用向下取整会在 S=11 少 1 点', () => {
  // kernel.cpp:161-163 明确写"线性外推是临时行为，缺口登记在 #55"。
  // 这里不改规则，只把外推分支的取整语义钉成可回归的事实：
  // 同一 S_eff，(eff-30)*350/30 在 C++ 里向零截断，JS Math.floor 会多截掉 1。
  const trunc = 650 + Math.trunc((11 - 30) * 350 / 30)
  const floored = 650 + Math.floor((11 - 30) * 350 / 30)
  assert.equal(trunc, 429)
  assert.equal(floored, 428)
  assert.equal(Math.floor(trunc * P.POINTS_PER_STAFF_WEEK / 1000), 30)
  assert.equal(Math.floor(floored * P.POINTS_PER_STAFF_WEEK / 1000), 29)
  assert.equal(P.capacityPermilleFromSEff(11), trunc, 'Oracle 必须与 C++ 截断方向一致')
  assert.ok(P.capacityPermilleFromSEff(0) >= 0, 'S_eff 下限外推不得产出负倍率')

  // 主辅 80/20 与无辅 85/15 的整点口径，与质量账本的百分之一分口径不是 ×100 关系。
  const staff = { role: '作画', abilities: { planning: 45, direction: 55, original_art: 85, animation: 60, photography: 45, sound: 45, coordination: 40 } }
  assert.equal(P.effectiveAbilityPoints(staff, 'original_art'), 79)
  assert.equal(P.effectiveAbilityCenti(staff, 'original_art'), 7945)
  assert.notEqual(P.effectiveAbilityCenti(staff, 'original_art'), P.effectiveAbilityPoints(staff, 'original_art') * 100,
    '整点 S_eff 与百分之一分 S_eff 取整次数不同，不得互相换算')
  assert.equal(P.effectiveAbilityPoints(staff, 'original_art', 'animation'), 80)
  assert.equal(P.capacityPermille(staff, 'original_art', 'animation'), 1150)
})

test('#63 监督占用：在任监督执行预算五折，且与团队系数独立叠乘', () => {
  const { state, workId } = openingProject()
  const supervisor = currentWork(state, workId).supervisor_staff_id
  assert.ok(supervisor, '开局企划应有在任监督')
  const others = state.staff.filter((s) => s.employment === 'core' && s.id !== supervisor).map((s) => s.id)
  const { preview, lockedItems } = isolatedAssignments(state, workId, { staffIds: [supervisor, ...others] })
  const team = preview.team_capacity_permille
  for (const line of preview.assignments) {
    const staff = state.staff.find((entry) => entry.id === line.staff_id)
    const item = lockedItems.get(line.staff_id)
    const raw = P.weeklyBudget(staff, { teamPermille: team, isSupervisor: line.staff_id === supervisor })
    const cap = P.weeklyItemCap(staff, item)
    assert.equal(line.points, Math.min(raw, cap), `${line.staff_id} 预算口径不符`)
    if (line.staff_id === supervisor) {
      const full = P.weeklyBudget(staff, { teamPermille: team, isSupervisor: false })
      assert.equal(raw, Math.floor(full / 2), '监督必须是普通预算整除 2')
      assert.ok(raw < full, '监督占用必须真实扣减产能')
    }
  }
  // M0：监督五折与"换项目团队系数 900‰"是两条独立乘子，不得合并成一次扣减。
  const staff = state.staff.find((entry) => entry.id === supervisor)
  const halfThenTeam = Math.floor(Math.floor(P.pointsFromCapacity(P.capacityPermille(staff, P.staffSpecialty(staff))) * 900 / 1000) / 2)
  assert.equal(P.weeklyBudget(staff, { teamPermille: 900, isSupervisor: true }), halfThenTeam)
  assert.notEqual(halfThenTeam, P.weeklyBudget(staff, { teamPermille: 1000, isSupervisor: true }))
})

test('#63 接手磨合：新参与者当周产出扣 250‰，默契最多抵到 200‰', () => {
  assert.equal(P.handoverLossPermille(0), 250)
  assert.equal(P.handoverLossPermille(P.synergyPermille(2)), 225)   // 2 部共同交付 → +10% 默契
  assert.equal(P.synergyPermille(99), 200, '默契必须封顶 200‰')
  assert.equal(P.handoverLossPermille(999), 200, '封顶后接手损失最低 200‰')
  assert.equal(P.producedPoints({ points: 79, handsOver: true, lossPermille: 250 }), 59)

  const { state, workId } = openingProject({ plan: { polish: false } })
  const staffIds = state.staff.filter((s) => s.employment === 'core').map((s) => s.id)
  const nonSupervisor = currentWork(state, workId).supervisor_staff_id
  const swap = staffIds.filter((id) => id !== nonSupervisor)
  // 第 1 周：A 独占某个工作项；第 2 周把同一项换给 B —— B 属"周初已开工且本人未参与"，必须吃接手扣减。
  const first = isolatedAssignments(state, workId, { staffIds: [swap[0]] })
  const target = first.preview.assignments[0].item_id
  let weekState = ok('advance_week', { state: first.state }).state
  const aPoints = itemsOf(currentWork(weekState, workId)).find((i) => i.id === target).work_done
  assert.ok(aPoints > 0, '第一周必须真实产出')
  const second = isolatedAssignments(weekState, workId, { staffIds: [swap[1]], targetItem: target })
  const gross = second.preview.assignments.find((line) => line.staff_id === swap[1]).points
  const loss = P.handoverLossPermille(second.preview.synergy_permille)
  const handover = ok('advance_week', { state: second.state }).report.works
    .flatMap((w) => w.items ?? []).find((line) => line.item_id === target)
  assert.equal(loss, 250, '无履历时接手损失必须是 250‰')
  assert.equal(handover.points, P.producedPoints({ points: gross, handsOver: true, lossPermille: loss }),
    '接手周必须按 250‰（减默契）扣减后再落账')
  assert.ok(handover.points < gross, `接手周 ${handover.points} 必须低于毛产能 ${gross}`)
  // 同一人继续做同一项时不得再吃接手扣减（对照组，防止把扣减误读成恒定折扣）。
  const third = isolatedAssignments(weekState, workId, { staffIds: [swap[0]], targetItem: target })
  const carried = ok('advance_week', { state: third.state }).report.works
    .flatMap((w) => w.items ?? []).find((line) => line.item_id === target)
  assert.equal(carried.points, third.preview.assignments.find((line) => line.staff_id === swap[0]).points,
    '原参与者继续本职不得吃接手扣减')
})

test('#63 依赖解锁与交付门槛：未达 deliver_at 的下游项不得分派', () => {
  const { state, workId } = openingProject()
  const work = currentWork(state, workId)
  const all = itemsOf(work)
  const byId = new Map(all.map((item) => [item.id, item]))
  for (const item of all) {
    assert.equal(P.isDelivered(item), item.work_done * 1000 >= item.deliver_at * item.work_total,
      `${item.id} 门槛判定必须与 Runtime 同式`)
    assert.ok(item.deliver_at > 0 && item.deliver_at <= 1000, `${item.id} deliver_at 必须在 (0,1000]`)
  }
  const notUnlocked = all.filter((item) => !P.isComplete(item) &&
    !item.deps.every((dep) => byId.get(dep) && P.isDelivered(byId.get(dep))))
  assert.ok(notUnlocked.length > 0, '蓝图必须存在依赖未满足的下游项，否则本用例没有覆盖面')
  let next = ok('set_work_plan', { state, work_id: workId, plan: { auto_flow: false } }).state
  const victim = notUnlocked[0]
  const rejected = call('assign_work_item', { state: next, staff_id: 'staff_ka', item_id: victim.id })
  assert.ok(rejected.error, `未解锁项 ${victim.id} 不应允许人工指派`)
  next = ok('set_work_plan', { state: next, work_id: workId, plan: { auto_flow: true } }).state
  const preview = ok('preview_next_week', { state: next }).works.find((entry) => entry.work_id === workId)
  const assignedIds = new Set(preview.assignments.map((line) => line.item_id))
  for (const item of notUnlocked) assert.ok(!assignedIds.has(item.id), `未解锁项 ${item.id} 不得进入分派`)
})

test('#63 外包实际完成点数：签约周全额预付，逐周交付受 weekly_cap 上限且返工不产生现金流', () => {
  const { state, workId } = openingProject({ plan: { outsourcing: 'none' } })
  // 开局只有公共制作解锁，先把项目推进到出现"可外包且已解锁"的单集项为止（有界 10 周）。
  let cursor = state
  let target = null
  for (let step = 0; step < 10 && !target; step++) {
    target = unlocked(currentWork(cursor, workId))
      .find((item) => item.outsourceable && !item.is_gate && item.work_total > 0)
    if (target) break
    cursor = ok('advance_week', { state: clearPendingEvents(cursor) }).state
  }
  assert.ok(target, '推进 10 周后仍没有可外包的已解锁工作项，用例前提失效')
  const supplier = cursor.suppliers.find((entry) => entry.specialties.includes(target.ability))
  assert.ok(supplier, `没有覆盖 ${target.ability} 的供应商`)
  const requested = Math.min(target.work_total, supplier.capacity_per_week * 3)
  const signed = ok('sign_outsourcing', {
    state: cursor, work_id: workId, item_id: target.id, supplier_id: supplier.id, work_total: requested, mode: 'normal',
  })
  const contract = signed.state.contracts.find((entry) => entry.id === signed.contract_id)
  // 与 scripts/lib/supplier-oracle.mjs 同式：weekly_cap 与合同总价在签约周一次定死。
  assert.equal(contract.weekly_cap,
    Math.min(supplier.capacity_per_week, requested,
      Math.max(1, Math.floor(supplier.capacity_per_week * supplier.speed / 100))),
    'weekly_cap 口径必须与 supplier-oracle 一致')
  const fee = signed.fee_total ?? contract.fee_total
  assert.equal(fee, Math.floor(requested * supplier.price_per_unit * 100 / 100), '外包总价必须按签约量一次算清')
  const prepaid = signed.state.finance.entries.filter((e) => e.category === 'outsourcing')
  assert.equal(prepaid.length, 1, '外包必须只在签约周记一条预付流水')
  assert.equal(prepaid[0].amount, -fee, '预付流水必须是负数现金流出')
  let weekState = signed.state
  let delivered = 0
  for (let week = 0; week < 3; week++) {
    const advanced = ok('advance_week', { state: clearPendingEvents(weekState) })
    weekState = advanced.state
    const line = (advanced.report.outsourcing ?? []).find((entry) => entry.contract_id === signed.contract_id)
    delivered += Math.max(0, line?.points ?? 0)
    assert.equal(weekState.finance.entries.filter((e) => e.category === 'outsourcing').length, prepaid.length,
      '外包周交付不得再产生现金流（返工只回退 work_done）')
  }
  assert.ok(delivered <= contract.weekly_cap * 3, `累计交付 ${delivered} 不得超过 3 周 weekly_cap 上限 ${contract.weekly_cap * 3}`)
  const item = findItem(currentWork(weekState, workId), target.id)
  assert.equal(item.external_points, delivered, `工作项 external_points 必须等于逐周实际交付 ${delivered}`)
})

test('#63 依赖结构：不可外包核心项有一部分卡在可外包上游之后', () => {
  // #63 归档口径把 10,600 点当作"开局四人 52 周可达但余量有限"的核心量。
  // 真实蓝图的依赖链否掉了这个读法：单集 580 点核心量里，
  // composite(80) 依赖 coloring + background、sound_mix(20) 依赖 editing、delivery_master(20) 依赖 sound_control，
  // 这四个上游全部是可外包项 —— 不做任何可外包工作，就永远拿不到这 120 点/集。
  const doc = P.blueprintDoc('tv_standard')
  const byKey = new Map(doc.episode.map((item) => [item.key, item]))
  const blocked = doc.episode.filter((item) => !item.outsourceable &&
    (item.deps ?? []).some((dep) => {
      if (dep.startsWith('common:')) return false
      const upstream = byKey.get(dep)
      return upstream && upstream.outsourceable
    }))
  assert.deepEqual(blocked.map((item) => [item.key, item.work_total]).sort(),
    [['composite', 80], ['delivery_master', 20], ['sound_mix', 20]])
  assert.equal(blocked.reduce((sum, item) => sum + item.work_total, 0), 120)
  assert.equal(120 * doc.episode_count, 1200, '10 集 TV 有 1,200 点核心量位于可外包项下游')
  // 纯社内只啃核心项时的真实上界：公共 4,800 + 每集不被上游卡住的 460 点。
  const reachableAlone = doc.episode
    .filter((item) => !item.outsourceable && !(item.deps ?? []).some((dep) =>
      !dep.startsWith('common:') && byKey.get(dep) && byKey.get(dep).outsourceable))
    .reduce((sum, item) => sum + item.work_total, 0)
  assert.equal(reachableAlone, 460)
  assert.equal(4800 + 10 * 460, 9400, '核心量 10,600 中只有 9,400 点可在完全不外包时排产')
})

test('#63 有效核心产能：真实 advance_week 的逐周产出必须逐工作项等于同状态预览', () => {
  // #63 明确要求"用真实 advance_week 逐周验证，不用手算总产能代替实际排产"。
  // 这里做有界的 12 周读数（M7 停止线：prep_run_weeks=12），只验证模型正确性，不做平衡结论。
  const { state, workId } = openingProject({ plan: { auto_flow: false } })
  let current = state
  let previousDone = 0
  const rows = []
  for (let step = 0; step < 12; step++) {
    const work = currentWork(current, workId)
    const coreItems = unlocked(work)
      .filter((item) => !item.outsourceable && item.work_total - item.work_done > 0)
      .sort((a, b) => b.work_total - b.work_done - (a.work_total - a.work_done) || a.id.localeCompare(b.id))
    const staffIds = current.staff.filter((s) => s.employment === 'core').map((s) => s.id)
    for (const staffId of staffIds) {
      const cleared = call('assign_work_item', { state: current, staff_id: staffId, item_id: null })
      if (!cleared.error) current = cleared.state
    }
    staffIds.forEach((staffId, index) => {
      const pick = coreItems[index % Math.max(1, coreItems.length)]
      if (!pick) return
      const locked = call('assign_work_item', { state: current, staff_id: staffId, item_id: pick.id })
      if (!locked.error) current = locked.state
    })
    current = clearPendingEvents(current)
    const preview = ok('preview_next_week', { state: current }).works.find((entry) => entry.work_id === workId)
    const preItems = new Map(itemsOf(currentWork(current, workId)).map((item) => [item.id, item]))
    const preStaff = new Map(current.staff.map((member) => [member.id, member]))
    const advanced = ok('advance_week', { state: current })
    current = advanced.state
    const produced = itemsOf(currentWork(current, workId)).filter((i) => !i.outsourceable)
      .reduce((sum, i) => sum + i.work_done, 0)
    // 预览给的是毛分派；结算还要过一遍接手扣减与"不超过剩余量"的钳制，两者必须逐项对得上。
    const expected = new Map()
    for (const line of preview.assignments) {
      const before = preItems.get(line.item_id)
      const staff = preStaff.get(line.staff_id)
      const handsOver = P.handsOverItem({
        priorWorkDone: before.work_done,
        workTotal: before.work_total,
        priorContributed: (before.contributors ?? []).includes(line.staff_id),
        role: staff.role,
      })
      const gross = P.producedPoints({
        points: line.points, handsOver, lossPermille: P.handoverLossPermille(preview.synergy_permille),
      })
      const gain = Math.min(Math.max(gross, 0), before.work_total - before.work_done)
      expected.set(line.item_id, (expected.get(line.item_id) ?? 0) + gain)
    }
    const actual = new Map()
    for (const line of (advanced.report.works ?? []).filter((w) => w.work_id === workId)
      .flatMap((w) => w.items ?? [])) {
      actual.set(line.item_id, (actual.get(line.item_id) ?? 0) + line.points)
    }
    assert.deepEqual(actual, expected, `第 ${current.company.week} 周结算与同状态预览（含接手扣减）不一致`)
    const sum = (map) => [...map.values()].reduce((total, value) => total + value, 0)
    // 事件效果可直接推进工作项工作量（赶工/加急类选项，如 schedule_slip 的 crunch），
    // 这部分不进周报表，因此状态增量是报表增量的上界；逐项一致由上一行断言锁定。
    assert.ok(sum(actual) <= produced - previousDone, `第 ${current.company.week} 周报表增量超过状态增量`)
    rows.push({ week: current.company.week, points: sum(actual), ceiling: sum(expected), blocked: coreItems.length === 0 })
    previousDone = produced
    if (current.company.status !== 'running') break
  }
  // 裸产能上限：以开局名册为准（观测窗内能力会随经验成长，不能用末期读数）。
  const supervisorId = currentWork(state, workId).supervisor_staff_id
  const bare = openingTeamRawPoints(state.staff.filter((s) => s.employment === 'core'), supervisorId)
  // 实测结论（seed 20261207，12 周观测窗，外包关闭、只啃不可外包核心项）：
  // 逐周读数在 47–241 点之间摆动，从来打不满裸产能上限，因为单项周上限按"工序能力"另算一次。
  assert.equal(bare, 270, '开局四人裸周产能必须等于 Oracle 曲线在定制名册能力下的读数')
  // 逐周全等：这才是 #63 验收要的"同一输入下 Runtime 与 Oracle 结果一致"，
  // 不是把产能曲线抄一遍就算数。
  assert.ok(rows.every((r) => r.points === r.ceiling),
    `存在逐周不吻合的周次：${JSON.stringify(rows)}`)
  const producedTotal = rows.reduce((total, r) => total + r.points, 0)
  assert.equal(producedTotal, 1722, '12 周核心项排产读数漂移（固定 seed，必须逐点可复现）')
  // 有效产能低于裸产能上限：单项周上限按工序能力另算一次，加上轮转指派带来的接手扣减。
  // 这条否定了"团队周产能 = 常数 × 周数"的标定写法。[M7_TEMP]
  const average = producedTotal / rows.length
  assert.ok(average < bare, `实测周均 ${average.toFixed(2)} 必须低于裸产能上限 ${bare}，否则单项上限与接手扣减不成立`)
  assert.ok(average / bare > 0.4, `实测/裸=${(average / bare).toFixed(2)} 过低，说明用例排产本身失效`)
  assert.ok(average > 92.01, `实测周均 ${average.toFixed(2)} 必须仍高于 market-oracle 的 92.01 点/周参考值`)
})
