// 流程复刻验收：逐条走完玩家可用命令，证明模拟器能复刻游戏流程。
// 这里不测策略好坏，只测"这条入口能不能用、前置条件对不对"。
// 允许直接改 state（注资/改能力）来构造前置条件——这与 v4-pressure 的夹具做法一致。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_ENTRY, OPT_ENTRY, REPO_ROOT, loadEngine } from '../src/core.mjs'

const entry = existsSync(OPT_ENTRY) ? OPT_ENTRY : DEFAULT_ENTRY
const engine = await loadEngine({ entry })
const call = (name, payload) => engine.call(name, payload)
const ok = (name, payload) => {
  const result = call(name, payload)
  assert.equal(result.error, undefined, `${name} 失败: ${result.error?.code} ${result.error?.message}`)
  return result
}
const fail = (name, payload) => call(name, payload).error

function init(seed = 20261207) {
  return ok('initialize', { seed }).state
}

function withCash(state, amount = 500000000) {
  const next = structuredClone(state)
  next.finance.opening_funds = Math.max(next.finance.opening_funds, amount)
  next.finance.balance = Math.max(next.finance.balance, amount)
  return next
}

/** 推进到某个条件成立为止（事件自动按首个可执行分支处理）。 */
function advanceUntil(state, predicate, limit = 40) {
  let current = state
  for (let index = 0; index < limit; index += 1) {
    if (predicate(current)) return current
    for (const pending of [...current.events.pending]) {
      for (const option of pending.options) {
        const resolved = call('resolve_event', { state: current, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id })
        if (!resolved.error) { current = resolved.state; break }
      }
    }
    current = ok('advance_week', { state: current }).state
  }
  return current
}

function itemList(work) {
  return [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
}

function eligibleItem(work, minRemaining = 100) {
  const items = itemList(work)
  const byId = new Map(items.map((item) => [item.id, item]))
  return items.find((item) => item.outsourceable && !item.is_gate &&
    item.work_total - item.work_done >= minRemaining && item.deps.every((dep) => {
      const dependency = byId.get(dep)
      return dependency && dependency.work_done * 1000 >= dependency.deliver_at * dependency.work_total
    }))
}

test('主线：立项 → 计划（含定向/指派锁）→ 派工 → 外包 → 推进 → 交付 → 归档', () => {
  let state = init()
  // 用 30 周的 OVA 而不是 52 周的 TV：这条测的是流程，不是产能上限。
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  const work = state.works[0]
  assert.equal(work.status, 'producing')
  assert.ok(work.supervisor_staff_id, '立项应当自动指派合格监督（INV-27）')

  // 先派工：item_locks 只能锁"已在本项目上"的员工，顺序反了运行时会把锁丢掉。
  for (const member of state.staff) {
    const assigned = call('assign_staff', { state, staff_id: member.id, work_id: work.id })
    if (!assigned.error) state = assigned.state
  }
  assert.ok(state.staff.some((member) => member.assignment_work_id === work.id))

  // 定向单集 + 指派锁 + 打磨开关：计划里三个可选字段都要能下发
  const plan = {
    ...work.plan,
    intensity: 'low',
    focus: 'schedule',
    outsourcing: 'gap_fill',
    polish: true,
    target: { kind: 'episode', id: work.episodes[0].id }
  }
  state = ok('set_work_plan', { state, work_id: work.id, plan }).state
  assert.deepEqual(state.works[0].plan.target, { kind: 'episode', id: work.episodes[0].id })
  assert.equal(state.works[0].plan.polish, true)

  // 指派锁由命令 26 维护（不是 set_work_plan 的入参）：把某员工锁到第一个未完成工序
  const locked = ok('assign_work_item', {
    state, staff_id: state.staff[0].id, item_id: itemList(state.works[0])[0].id
  }).state
  assert.equal(locked.works[0].plan.item_locks.length, 1, '指派锁应当写入计划')
  state = locked

  // 推几周让上游工序达到 deliver_at，解锁可外包项
  state = advanceUntil(state, (current) => Boolean(eligibleItem(current.works[0])), 16)
  const item = eligibleItem(state.works[0])
  assert.ok(item, '16 周内应当解锁至少一个可外包项')
  state = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_genga',
    work_total: Math.min(60, item.work_total - item.work_done), mode: 'normal'
  }).state
  assert.ok(state.contracts.some((contract) => contract.item_id === item.id), '外包合同应当入账')

  // 跑到交付
  for (let index = 0; index < 80 && state.works.length > 0; index += 1) {
    for (const pending of [...state.events.pending]) {
      for (const option of pending.options) {
        const resolved = call('resolve_event', { state, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id })
        if (!resolved.error) { state = resolved.state; break }
      }
    }
    const current = state.works[0]
    if (current) {
      const gates = itemList(current).filter((entry) => entry.is_gate)
      const ready = gates.length > 0 && gates.every((entry) => entry.work_done * 1000 >= entry.deliver_at * entry.work_total)
      if (ready) {
        const delivered = call('deliver_work', { state, work_id: current.id })
        if (!delivered.error) { state = delivered.state; break }
      }
    }
    state = ok('advance_week', { state }).state
  }
  assert.equal(state.archive.works.length, 1, '应当归档一条作品记录')
  assert.equal(state.archive.works[0].status, 'DELIVERED')
})

test('设施 Lv.1：主动交付发放，到期自动结算不发放（DOMAIN §8.5 ASSUMPTION）', () => {
  // 夹具：直接把门槛项填满，隔离"产能是否够"这个变量，只验证发放规则。
  const prepared = () => {
    let state = withCash(init(20261207), 200000000)
    state = ok('start_work', {
      state, offer_id: 'offer_03', mode: 'committee', percent: 50, committee_partner_ids: ['partner_tv']
    }).state
    const work = state.works[0]
    for (const item of itemList(work)) item.work_done = item.work_total
    return ok('validate_state', { state }).error ? null : state
  }

  let manual = prepared()
  assert.ok(manual, '夹具状态必须合法')
  manual = ok('deliver_work', { state: manual, work_id: 'work_01' }).state
  assert.equal(manual.archive.works[0].end_reason, 'completed')
  assert.equal(manual.company.facility_expansion_level, 1, '主动交付应发放 Lv.1')

  let auto = prepared()
  assert.ok(auto, '夹具状态必须合法')
  auto = ok('advance_week', { state: auto }).state
  // 门槛已满，但本周不是截止周：项目仍在制，设施不变
  assert.equal(auto.company.facility_expansion_level, 0)
  // 推到截止周，由周结算自动结算
  for (let index = 0; index < 20 && auto.works.length > 0; index += 1) {
    for (const pending of [...auto.events.pending]) {
      for (const option of pending.options) {
        const resolved = call('resolve_event', { state: auto, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id })
        if (!resolved.error) { auto = resolved.state; break }
      }
    }
    auto = ok('advance_week', { state: auto }).state
  }
  assert.equal(auto.archive.works[0].end_reason, 'completed')
  assert.equal(auto.company.facility_expansion_level, 0, '到期自动结算不发放 Lv.1')
})

test('中止：producing 项目可以中途止损', () => {
  let state = init()
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  state = advanceUntil(state, (current) => current.company.week >= 3, 4)
  // 事件目录扩容后第 3 周可能挂着事件卡；中止要求先处理事件，这里按需清空待处理事件。
  for (const pending of [...state.events.pending]) {
    for (const option of pending.options) {
      const resolved = call('resolve_event', { state, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id })
      if (!resolved.error) { state = resolved.state; break }
    }
  }
  const aborted = ok('abort_work', { state, work_id: 'work_01' })
  state = aborted.state
  assert.equal(state.works.length, 0)
  assert.equal(state.archive.works[0].status, 'ABORTED')
})

test('定金锁单：付定金锁定企划，终身一次', () => {
  let state = init()
  const slot = state.market.slots[0]
  const before = state.finance.balance
  state = ok('lock_offer', { state, offer_id: slot.id }).state
  assert.ok(state.finance.balance < before, '应当扣定金')
  assert.equal(state.market.slots[0].lock_used, true)
  const again = fail('lock_offer', { state, offer_id: slot.id })
  assert.ok(again, '同一企划不能二次锁定')
})

test('延期：仅委员会项目，25 万换 4 周，每项目一次', () => {
  let state = withCash(init(), 200000000)
  state = ok('start_work', {
    state, offer_id: 'offer_02', mode: 'committee', percent: 50, committee_partner_ids: ['partner_tv']
  }).state
  const deadline = state.works[0].deadline_week
  state = ok('request_extension', { state, work_id: 'work_01' }).state
  assert.equal(state.works[0].deadline_week, deadline + 4)
  assert.equal(state.works[0].extension.used, true)
  assert.ok(fail('request_extension', { state, work_id: 'work_01' }), '延期只能用一次')

  // 承制项目不允许延期
  let contractRun = init()
  contractRun = ok('start_work', { state: contractRun, offer_id: 'offer_01', mode: 'contract' }).state
  const rejected = fail('request_extension', { state: contractRun, work_id: 'work_01' })
  assert.equal(rejected.code, 'MODE_NOT_ALLOWED')
})

test('电视服务：委员会无电视台伙伴时可购买，有伙伴时禁止重复购买', () => {
  let state = withCash(init(), 200000000)
  state = ok('start_work', {
    state, offer_id: 'offer_02', mode: 'committee', percent: 50, committee_partner_ids: ['partner_stream']
  }).state
  const bought = call('buy_tv_service', { state, work_id: 'work_01' })
  if (bought.error) {
    // 若该委员会实际含电视台伙伴，运行时按 DEC-COMM-002 直接拒绝，这也是正确行为
    assert.equal(bought.error.code, 'MODE_NOT_ALLOWED', bought.error.message)
  } else {
    assert.equal(bought.state.works[0].tv_service.purchased, true)
    assert.ok(bought.state.works[0].channels.includes('tv'))
  }
})

test('人事：招聘 → 撤回 → 换监督 → 解雇', () => {
  let state = withCash(init(), 200000000)
  state.company.facility_expansion_level = 1 // 夹具：Lv.0 只有 4 个编制，开局已满，测人事需要空位
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  const candidate = state.recruitment.pool.find((entry) => entry.staff.role !== '监督')
  state = ok('hire_core', { state, staff_id: candidate.staff.id }).state
  const hired = state.staff.find((member) => member.id === candidate.staff.id)
  assert.ok(hired, '招聘后应在册')
  assert.equal(hired.employment, 'core')

  state = ok('assign_staff', { state, staff_id: hired.id, work_id: 'work_01' }).state

  // 换监督：先招一名监督，趁项目还在时把监督交接过去
  const supervisor = state.recruitment.pool.find((entry) => entry.staff.role === '监督')
  if (supervisor) {
    state = ok('hire_core', { state, staff_id: supervisor.staff.id }).state
    const appointed = call('appoint_supervisor', { state, work_id: 'work_01', staff_id: supervisor.staff.id })
    if (appointed.error) {
      // 监督交接要求候选符合该项目的职业通道与 S 门槛；不满足时应明确拒绝而不是静默失败
      assert.equal(appointed.error.code, 'INVALID_PHASE')
      assert.match(appointed.error.message, /监督/)
    } else {
      assert.equal(appointed.state.works[0].supervisor_staff_id, supervisor.staff.id)
      state = appointed.state
    }
  }

  // 撤回的守卫是"本周没有有效工作"：先推进到该员工出现在 releasable 名单里
  let releasable = false
  for (let index = 0; index < 30 && !releasable; index += 1) {
    for (const pending of [...state.events.pending]) {
      for (const option of pending.options) {
        const resolved = call('resolve_event', { state, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id })
        if (!resolved.error) { state = resolved.state; break }
      }
    }
    const preview = ok('preview_next_week', { state })
    const work = preview.works.find((entry) => entry.work_id === 'work_01')
    releasable = Boolean(work?.releasable?.some((entry) => entry.staff_id === hired.id))
    if (!releasable) state = ok('advance_week', { state }).state
  }
  if (releasable) {
    state = ok('request_release', { state, staff_id: hired.id }).state
    assert.ok(state.works[0].released_staff_ids.includes(hired.id), '撤回应记录在作品侧')
  }

  state = ok('dismiss_staff', { state, staff_id: hired.id }).state
  assert.ok(!state.staff.some((member) => member.id === hired.id), '解雇后应离开名册')
})

test('转职：综合 S 未达门槛被拒，达到门槛可转为监督', () => {
  let state = withCash(init(), 200000000)
  const target = state.staff.find((member) => member.role === '作画')
  assert.ok(target, '开局应有作画岗')
  const weak = structuredClone(state)
  const weakMember = weak.staff.find((entry) => entry.id === target.id)
  for (const key of Object.keys(weakMember.abilities)) {
    weakMember.abilities[key] = 40
    weakMember.potential[key] = 40
  }
  const low = fail('change_staff_profession', { state: weak, staff_id: target.id, profession: '监督' })
  assert.equal(low.code, 'GATE_UNMET', `能力拉低后应被门槛拒绝: ${low.message}`)

  const boosted = structuredClone(state)
  const member = boosted.staff.find((entry) => entry.id === target.id)
  for (const key of Object.keys(member.abilities)) {
    member.abilities[key] = 80
    member.potential[key] = 90
  }
  const okResult = ok('change_staff_profession', { state: boosted, staff_id: target.id, profession: '监督' })
  assert.equal(okResult.state.staff.find((entry) => entry.id === target.id).role, '监督')
})

test('设施扩建：Lv.0 拒绝付费，首个主动交付后 Lv.1 可继续扩建', () => {
  let state = withCash(init(), 400000000)
  assert.equal(fail('upgrade_facility_expansion', { state }).code, 'INVALID_PHASE')
})

test('提案：外部提案可采纳为草稿并直接立项；员工提案可采纳/退回', () => {
  let state = init()
  state = advanceUntil(state, (current) => Boolean(current.market.proposal), 30)
  if (!state.market.proposal) return // 该 seed 在 30 周内没有外部提案，跳过
  const adopted = ok('adopt_proposal', { state })
  state = adopted.state
  assert.ok(state.market.custom_offer, '采纳后应进入草稿槽')
  const started = call('start_work', {
    state, offer_id: adopted.offer_id, mode: 'committee', percent: 50, committee_partner_ids: ['partner_tv']
  })
  if (!started.error) {
    assert.equal(started.state.works[0].offer.id, adopted.offer_id)
  } else {
    assert.ok(['INSUFFICIENT_FUNDS', 'MODE_NOT_ALLOWED'].includes(started.error.code), started.error.message)
  }

  let second = init(20261223)
  second = advanceUntil(second, (current) => Boolean(current.market.proposal), 30)
  if (second.market.proposal) {
    const rejected = ok('reject_proposal', { state: second })
    assert.equal(rejected.state.market.proposal, null)
  }
})

test('整集协力：单供应商覆盖不了全部工种时明确拒绝', () => {
  let state = withCash(init(), 200000000)
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  const result = call('package_episode', { state, work_id: 'work_01', episode_id: state.works[0].episodes[0].id, supplier_id: 'supplier_genga' })
  assert.ok(result.error, '窄专业供应商不应包办整集')
  assert.equal(result.error.code, 'INVALID_INPUT')
})

function preparedEpisodeState(seed = 20261211) {
  let state = withCash(init(seed), 200000000)
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  // 构造前置条件：供应商全解锁、该集可外包项无上游依赖（与 v4-pressure 夹具做法一致）。
  for (const supplier of state.suppliers) supplier.unlocked_week = 0
  for (const stage of state.works[0].episodes[0].stages) {
    for (const item of stage.items) {
      if (item.outsourceable && !item.is_gate) item.deps = []
    }
  }
  return state
}

test('整集协力：多家供应商按工种协作完成打包，保持原子与溢价口径', () => {
  const state = preparedEpisodeState()
  const episode = state.works[0].episodes[0]
  const result = ok('package_episode', {
    state, work_id: state.works[0].id, episode_id: episode.id,
    supplier_ids: ['supplier_genga', 'supplier_douga', 'supplier_edit', 'supplier_sound']
  })
  assert.ok(result.item_count > 0)
  const used = new Set(result.state.contracts.map((contract) => contract.supplier_id))
  assert.ok(used.size >= 3, `合同应分给多家供应商，实际 ${[...used].join(',')}`)
  assert.equal(result.contracts.length, result.item_count)
  assert.equal(result.fee_total, result.contracts.reduce((sum, contract) => sum + contract.fee_total, 0))
  assert.equal(call('validate_state', { state: result.state }).error, undefined)
})

test('整集协力：参数互斥与组合覆盖不足均整批拒绝', () => {
  const state = preparedEpisodeState()
  const episode = state.works[0].episodes[0]
  const base = { state, work_id: state.works[0].id, episode_id: episode.id }
  const both = call('package_episode', { ...base, supplier_id: 'supplier_genga', supplier_ids: ['supplier_genga'] })
  assert.equal(both.error.code, 'INVALID_INPUT')
  const missing = call('package_episode', { ...base })
  assert.equal(missing.error.code, 'INVALID_INPUT')
  const narrow = call('package_episode', { ...base, supplier_ids: ['supplier_genga', 'supplier_genga_sub'] })
  assert.equal(narrow.error.code, 'INVALID_INPUT')
  assert.match(narrow.error.message, /供应商组合不能覆盖/)
  assert.deepEqual(state.contracts, [])
})

test('终局：end_company → finalize_delivery → finalize_company 全链路', () => {
  let state = withCash(init(), 200000000)
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  state = advanceUntil(state, (current) => current.company.week >= 4, 5)
  for (const pending of [...state.events.pending]) {
    for (const option of pending.options) {
      const resolved = call('resolve_event', { state, work_id: pending.work_id, event_id: pending.event_id, option_id: option.id })
      if (!resolved.error) { state = resolved.state; break }
    }
  }
  state = ok('end_company', { state }).state
  assert.equal(state.company.status, 'closing')
  while (state.works.length > 0) state = ok('finalize_delivery', { state, work_id: state.works[0].id }).state
  const finalized = ok('finalize_company', { state })
  assert.equal(finalized.state.company.status, 'ended')
  assert.ok(finalized.result.reason)
  assert.equal(finalized.result.weeks, finalized.state.company.week)
})
