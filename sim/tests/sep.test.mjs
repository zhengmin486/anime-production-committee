// SEP 单元测试：只覆盖能"静默出错"的地方——口径、矩阵、统计、记录。
// 真实运行由 sim run / sim exp 覆盖，不在这里重复跑长局。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { median, percentile, sepSourceFingerprint } from '../src/core.mjs'
import { runIdOf } from '../src/run.mjs'
import { assembleFact, checkInvariants, sumItems } from '../src/driver.mjs'
import { createAccumulator, finalMetrics, ingest } from '../src/metrics.mjs'
import { isBankruptcyEndReason } from '../src/end-reasons.mjs'
import { policyCatalog, createPolicyById, ARCHETYPES, LEVELS } from '../src/policies.mjs'
import { buildMatrix, specHash, validateSpec } from '../src/experiment.mjs'
import { bootstrapCI, cliffsDelta, decisionPower, pairedDiff, paretoFrontier, survivalByPolicy } from '../src/analysis.mjs'

function fakeState(overrides = {}) {
  const item = (id, done, total, gate = false) => ({
    id, key: id, ability: 'animation', work_total: total, work_done: done,
    deliver_at: 1000, deps: [], is_gate: gate, outsourceable: false, quality_weight_permille: 100,
    quality: {}, contributors: []
  })
  return {
    version: 4,
    company: { week: 10, status: 'running', reputation: 120, reputation_log: [{ week: 5, reason: '作品交付 C', delta: 20, after: 120 }], facility_expansion_level: 1 },
    staff: [{ id: 's1', assignment_work_id: 'w1', employment: 'core', fatigue: 10, morale: 80, abilities: {}, weekly_salary: 40000 }],
    works: [{
      id: 'w1', status: 'producing', mode: 'contract', opened_week: 0, deadline_week: 30,
      supervisor_staff_id: 's1',
      common: { id: 'w1.common', items: [item('a', 100, 100)] },
      episodes: [{ id: 'e1', index: 0, stages: [{ key: 'animation', items: [item('b', 50, 100, true)] }] }],
      plan: {}
    }],
    suppliers: [{ id: 'sup', capacity_per_week: 100 }],
    contracts: [{ id: 'c1', status: 'active', supplier_id: 'sup', weekly_cap: 60 }],
    events: { pending: [] },
    finance: { opening_funds: 1000, balance: 1000, entries: [{ amount: 0 }] },
    archive: { works: [], series: [], company_result: null },
    market: { slots: [] },
    seed: 1,
    ...overrides
  }
}

test('分位数：单点、偶数、边界都不返回 NaN', () => {
  assert.equal(percentile([5], 0.5), 5)
  assert.equal(median([1, 2, 3, 4]), 2.5)
  assert.equal(percentile([1, 2, 3, 4], 0), 1)
  assert.equal(percentile([1, 2, 3, 4], 1), 4)
  assert.ok(Number.isNaN(percentile([], 0.5)))
})

test('sumItems 只统计真实工作量，不含打磨与超出部分', () => {
  const work = fakeState().works[0]
  const total = sumItems(work)
  assert.equal(total.total, 200)
  assert.equal(total.done, 150)
  assert.equal(total.gates, 1)
  assert.equal(total.gatesDone, 0)
})

test('口径：end_reason=bankrupt 才算破产关闭', () => {
  // Runtime 的 close_company 落的是 `bankrupt`；`bankruptcy` 只是终局评估项的 code（gameV4.ts:1014）。
  // 这两个字面量混用会让破产局在指标层静默变成"未破产"，并让 bankruptcy_rate 永远算成 0%。
  assert.equal(isBankruptcyEndReason('bankrupt'), true)
  assert.equal(isBankruptcyEndReason('Bankruptcy'), true)
  assert.equal(isBankruptcyEndReason('time_limit'), false)
  assert.equal(isBankruptcyEndReason('voluntary'), false)
  assert.equal(isBankruptcyEndReason(null), false)

  const acc = createAccumulator()
  const bankrupt = fakeState({ company: { week: 69, status: 'closing', reputation: 300, reputation_log: [], end_reason: 'bankrupt' } })
  assert.equal(finalMetrics(acc, bankrupt, {}).closed_by_insolvency, true)
  const ran_out = fakeState({ company: { week: 520, status: 'closing', reputation: 300, reputation_log: [], end_reason: 'time_limit' } })
  assert.equal(finalMetrics(acc, ran_out, {}).closed_by_insolvency, false)
})

test('不变量：账本恒等式被破坏时能被抓到', () => {
  const state = fakeState()
  state.finance.balance = 2000
  const issues = checkInvariants(state, 9)
  assert.ok(issues.includes('ledger_identity'))
  assert.equal(checkInvariants(fakeState(), 9).length, 0)
})

test('不变量：供应商超订会被抓到', () => {
  const state = fakeState()
  state.contracts.push({ id: 'c2', status: 'active', supplier_id: 'sup', weekly_cap: 50 })
  assert.ok(checkInvariants(state, 9).some((issue) => issue.startsWith('supplier_overbooked')))
})

test('周事实：外包点数从社内点数里扣出来，不能重复计数', () => {
  const fact = assembleFact({
    week: 3,
    report: {
      week: 2,
      funds: { delta: -100, balance: 900, costs: { salary: 100 } },
      works: [{ work_id: 'w1', total_points: 100, quality: { mean: 60 }, items: [{ item_id: 'b', points: 100, quality_gain: 1 }] }],
      staff: [{ staff_id: 's1', produced: 100, fatigue: 11, morale: 79 }],
      outsourcing: [{ contract_id: 'c1', item_id: 'b', result: 'normal', points: 40 }],
      settlements: [],
      events: { count: 0, expired: [] }
    },
    state: fakeState(),
    actions: [],
    rejects: [],
    outHash: 'x'
  })
  assert.equal(fact.item_changes[0].points, 100)
  assert.equal(fact.item_changes[0].external_points, 40)
  assert.equal(fact.item_changes[0].inhouse_points, 60)
})

test('指标：交付结果与声望原因被正确归类', () => {
  const acc = createAccumulator()
  ingest(acc, {
    week: 1,
    funds: { delta: -10, balance: 900, costs: { salary: 10, operations: 0 } },
    works: [], item_changes: [], staff: [{ staff_id: 's1', produced: 0 }],
    outsourcing: [], settlements: [{ work_id: 'w1', end_reason: 'deadline', rating: 'D' }],
    events: { drawn: 1, expired: [] }, offers: [{ slot_id: 'o1', fate: 'started' }, { slot_id: 'o2', fate: 'skipped', reason: 'concurrency_full' }],
    actions: [], rejects: [], issues: []
  })
  const metrics = finalMetrics(acc, fakeState(), { counts: { works_started: 1 } })
  assert.equal(metrics.delivery_outcomes.deadline, 1)
  assert.equal(metrics.offer_conversion, 0.5)
  assert.equal(metrics.offer_skip_reasons.concurrency_full, 1)
  assert.equal(metrics.capacity_utilization, 0)
})

test('策略目录：每个 id 都能实例化，且行为接口齐全', () => {
  const ids = policyCatalog()
  assert.ok(ids.length >= 30, '至少 30 种策略（11 原型 × 3 水平）')
  for (const id of ids) {
    const policy = createPolicyById(id, { policySeed: 3 })
    assert.equal(typeof policy.chooseEvent, 'function', `${id} 缺少 chooseEvent`)
    assert.ok(policy.planCommit || policy.plan, `${id} 缺少承诺阶段`)
    assert.ok(policy.afterAdvance, `${id} 缺少收尾阶段`)
    if (!id.startsWith('baseline/')) {
      assert.equal(typeof policy.snapshot, 'function', `${id} 缺少策略快照（M7 分叉对照需要）`)
      assert.equal(typeof policy.restore, 'function', `${id} 缺少策略恢复`)
    }
  }
  assert.equal(Object.keys(ARCHETYPES).length, 11, '满编精工原型已随全操作覆盖进入正式目录')
  for (const id of ['exp/staff_max', 'exp/staff_max_hire']) {
    assert.ok(ids.includes(id), `${id} 必须出现在正式策略目录里`)
  }
  assert.equal(Object.keys(LEVELS).length, 3)
  assert.throws(() => createPolicyById('not_a_thing/novice'), /未知原型/)
})

test('策略：专家事件选择跳过不可执行分支', () => {
  const policy = createPolicyById('generalist/expert', { policySeed: 1 })
  const pending = {
    options: [
      { id: 'a', kind: 'outsource', cost: 0, effects: [] },
      { id: 'b', kind: 'accept', cost: 100, effects: [{ target: 'morale', value: -2 }] }
    ]
  }
  const choice = policy.chooseEvent(pending, { finance: { balance: 1000000 } })
  assert.deepEqual(choice.optionIds, ['b'])
  const none = policy.chooseEvent({ options: [{ id: 'x', kind: 'outsource' }] }, { finance: { balance: 1 } })
  assert.equal(none, null, '全部不可执行时应返回 null，交给到期分支')
})

test('实验：spec 校验、哈希稳定、矩阵可复现', () => {
  const spec = {
    id: 'e-test', hypothesis: '测试矩阵', weeks: 120,
    seeds: [3, 1, 2], policies: ['b', 'a']
  }
  validateSpec(spec)
  assert.equal(specHash(spec), specHash({ ...spec, seeds: [1, 2, 3], policies: ['a', 'b'] }), '顺序不影响 spec 哈希')
  const cells = buildMatrix(spec)
  assert.equal(cells.length, 6)
  assert.equal(new Set(cells.map((cell) => cell.cell_id)).size, 6)
  assert.throws(() => validateSpec({ ...spec, hypothesis: '' }), /hypothesis/)
  assert.throws(() => validateSpec({ ...spec, weeks: 521 }), /520/)
  assert.throws(() => validateSpec({ ...spec, maxRuns: 2 }), /maxRuns/)
})

test('run_id：身份纳入 SEP 源码指纹与 policy_seed，同参数稳定', () => {
  const sep = sepSourceFingerprint()
  assert.match(sep, /^[0-9a-f]{64}$/, 'SEP 指纹应是完整 sha256')
  assert.notEqual(sep, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', '指纹不能是空文件列表的摘要')
  assert.equal(sep, sepSourceFingerprint(), '同一份源码的指纹必须稳定')
  const base = { buildId: 'b_test', sepSource: sep, policyId: 'generalist/expert', policySeed: 3, seed: 7, weeks: 520, scenarioId: 'default' }
  const id = runIdOf(base)
  assert.equal(id, runIdOf(base), '同身份必须同 id')
  assert.match(id, /^r_[0-9a-f]{12}$/)
  assert.notEqual(id, runIdOf({ ...base, policySeed: 4 }), 'policy_seed 变化必须换身份')
  assert.notEqual(id, runIdOf({ ...base, sepSource: 'f'.repeat(64) }), 'SEP 代码变化必须换身份')
  assert.notEqual(id, runIdOf({ ...base, seed: 8 }), '引擎 seed 变化必须换身份')
  assert.notEqual(id, runIdOf({ ...base, buildId: 'b_other' }), '引擎 build 变化必须换身份')
})

test('统计：bootstrap 区间包含点估计，Cliff δ 有界', () => {
  const values = [10, 12, 14, 16, 18, 20]
  const ci = bootstrapCI(values, undefined, { iterations: 500 })
  assert.ok(ci.low <= ci.estimate && ci.estimate <= ci.high)
  assert.equal(cliffsDelta([3, 3, 3], [1, 1, 1]), 1)
  assert.equal(cliffsDelta([1, 1], [1, 1]), 0)
  assert.equal(cliffsDelta([1, 1], [3, 3]), -1)
})

test('统计：配对差只吃同一 seed 的两组', () => {
  const runs = [
    { policy: { id: 'a' }, seed: 1, metrics: { profit_total: 100 } },
    { policy: { id: 'a' }, seed: 2, metrics: { profit_total: 200 } },
    { policy: { id: 'b' }, seed: 1, metrics: { profit_total: 130 } },
    { policy: { id: 'b' }, seed: 3, metrics: { profit_total: 999 } }
  ]
  const diff = pairedDiff(runs, 'profit_total', 'a', 'b')
  assert.equal(diff.n, 1)
  assert.equal(diff.median_diff, 30)
})

test('统计：决策解释力在策略完全决定结果时为 1，完全随机时为 0', () => {
  const decided = [
    { policy: { id: 'a' }, seed: 1, metrics: { x: 1 } }, { policy: { id: 'a' }, seed: 2, metrics: { x: 1.1 } },
    { policy: { id: 'b' }, seed: 1, metrics: { x: 10 } }, { policy: { id: 'b' }, seed: 2, metrics: { x: 10.1 } }
  ]
  assert.ok(decisionPower(decided, 'x') > 0.95)
  const random = [
    { policy: { id: 'a' }, seed: 1, metrics: { x: 1 } }, { policy: { id: 'a' }, seed: 2, metrics: { x: 10 } },
    { policy: { id: 'b' }, seed: 1, metrics: { x: 1.1 } }, { policy: { id: 'b' }, seed: 2, metrics: { x: 9.9 } }
  ]
  assert.ok(decisionPower(random, 'x') < 0.2)
})

test('统计：生存曲线把非破产局当删失处理', () => {
  const runs = [
    { policy: { id: 'a' }, seed: 1, metrics: { closed_by_insolvency: true, weeks_used: 40 }, terminal: { week: 40 } },
    { policy: { id: 'a' }, seed: 2, metrics: { closed_by_insolvency: false, weeks_used: 120 }, terminal: { week: 120 } },
    { policy: { id: 'a' }, seed: 3, metrics: { closed_by_insolvency: false, weeks_used: 120 }, terminal: { week: 120 } }
  ]
  const survival = survivalByPolicy(runs)
  assert.equal(survival.a.bankrupt, 1)
  assert.ok(survival.a.curve[survival.a.curve.length - 1].survival < 1)
})

test('Pareto：被支配的策略不会出现在前沿里', () => {
  const runs = [
    { status: 'completed', policy: { id: 'good' }, seed: 1, metrics: { a: 10, b: 10, c: 10 } },
    { status: 'completed', policy: { id: 'bad' }, seed: 1, metrics: { a: 5, b: 5, c: 5 } }
  ]
  const pareto = paretoFrontier(runs, ['a', 'b', 'c'])
  assert.deepEqual(pareto.frontier.map((point) => point.policy), ['good'])
})
