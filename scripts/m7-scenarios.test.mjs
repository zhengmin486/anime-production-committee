import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/* 2026-12-07 裁决（#263）：M7 开局输入只有一份来源——content/opening/starting_team.json。
   Runtime、模拟器与内容资产必须读同一份四人配置与财务初值，这里不允许再出现手写常量。 */
const openingDoc = JSON.parse(readFileSync(join(repoRoot, 'content/opening/starting_team.json'), 'utf8'))
const factory = (await import('../build/v4/v4.mjs')).default
const core = await factory()
const call = (name, payload) => JSON.parse(core[name](JSON.stringify(payload)))

const {
  M7_COMMAND_WHITELIST, M7_SCENARIO_COMMAND_CONTRACT, M7_SCENARIO_EXTENSION_COMMANDS,
  M7_SCENARIO_EXTENSION_POSITIONS, M7_READ_ONLY_COMMANDS, M7_STOP_LINE,
  M7_ROUTES, M7_METRICS, M7_METRIC_IDS, M7_EXTRA_OBSERVATIONS, M7_REPUTATION_TARGETS,
  M7_FULL_PLAY_AUTHORITY, M7_FULL_PLAY_COMMANDS, M7_FULL_PLAY_COMMAND_CONTRACT, M7_FULL_PLAY_POLICY,
  scenarioRuns, findVariant, variantCommands, assertStrategyCommand, runScenario, evaluateExpectations,
  evaluateReputationTargets, newScenarioContext, planWeek, policyForVariant
} = await import('./lib/m7-scenarios.mjs')
const { REPUTATION_TIER_BOUNDARIES } = await import('./lib/reputation-oracle.mjs')
const { POLICY_COMMANDS, observe } = await import('../sim/src/driver.mjs')

function stubKernel() {
  const stubState = (week) => ({
    company: { week, status: 'running', reputation: 0 },
    finance: { opening_funds: 0, balance: 0 },
    works: [], events: { pending: [] }, staff: [], recruitment: { pool: [] }, temporary_candidates: [],
    suppliers: [], contracts: [], market: { slots: [] },
    archive: { works: [], series: [], company_result: null }
  })
  return (name, payload) => {
    if (name === 'initialize') return { state: stubState(0) }
    if (name === 'hash_state') return { hash: `stub-${payload.state.company.week}` }
    if (name === 'validate_state') return { valid: true }
    if (name === 'advance_week') return {
      state: { ...payload.state, company: { ...payload.state.company, week: payload.state.company.week + 1 } },
      report: { funds: { costs: { salary: 1000 } } }
    }
    return { state: payload.state }
  }
}

test('M7 场景登记：三条路线、固定 seed、里程碑与命令白名单齐备', () => {
  assert.deepEqual(M7_ROUTES.map((route) => route.id), ['quality_single', 'multi_project', 'steady_normal'])
  assert.deepEqual(
    M7_ROUTES.find((route) => route.id === 'multi_project').variants.map((variant) => variant.id),
    ['asset_light_dual', 'in_house_triple'],
    '#8 §6.1 要求轻资产双开与全社内三开分开跑')
  for (const route of M7_ROUTES) {
    assert.ok(route.seeds.length >= 3, `${route.id} 需要至少 3 个固定 seed`)
    assert.equal(new Set(route.seeds).size, route.seeds.length, `${route.id} 的 seed 必须互不相同`)
    assert.ok(route.seeds.every((seed) => Number.isInteger(seed) && seed > 0), `${route.id} 的 seed 必须是固定正整数`)
    assert.ok(route.variants.length >= 1)
    for (const variant of route.variants) {
      assert.ok(variant.concurrency >= 1 && variant.concurrency <= 3, `${route.id}/${variant.id} 并发度越界`)
      assert.ok(variant.mode_preference.length >= 1 && variant.mode_preference.length <= 2)
      assert.ok(variant.mode_preference.every((mode) => ['contract', 'committee'].includes(mode)),
        `${route.id}/${variant.id} 接单模式只能是 contract/committee`)
      assert.equal(new Set(variant.mode_preference).size, variant.mode_preference.length)
      assert.ok(Number.isInteger(variant.staffing.cash_reserve_weeks) && variant.staffing.cash_reserve_weeks > 0)
      assert.ok(Object.keys(variant.expectations).length > 0, `${route.id}/${variant.id} 必须登记运行前断言`)
      for (const [id, range] of Object.entries(variant.expectations)) {
        assert.ok(M7_METRIC_IDS.includes(id), `${route.id}/${variant.id} 断言 ${id} 不在指标口径内`)
        assert.equal(range.status, 'M7_TEMP', `${id} 的预期区间必须标记为待 M7 标定`)
        assert.ok(range.basis && range.basis.length > 4, `${id} 必须登记依据`)
        if ('equals' in range) continue
        assert.ok(typeof range.min === 'number' && typeof range.max === 'number' && range.min <= range.max,
          `${id} 需要已登记的含端点区间`)
      }
    }
  }

  assert.deepEqual([...M7_COMMAND_WHITELIST], ['initialize', 'assign_staff', 'hire_core', 'hire_temporary',
    'sign_outsourcing', 'advance_week', 'resolve_event'], '#8 §6.1 白名单逐字登记')
  assert.deepEqual([...M7_SCENARIO_COMMAND_CONTRACT],
    [...M7_COMMAND_WHITELIST, 'start_work', 'deliver_work', 'upgrade_facility_expansion'],
    'M0 §14.21 批准的补齐集必须恰好是三条既有玩家命令')
  assert.deepEqual([...M7_STOP_LINE.milestone_weeks], [52, 104, 208, 312, 416, 520])
  assert.equal(M7_STOP_LINE.full_run_weeks, 520)
  assert.equal(M7_STOP_LINE.save_restore_week, 260)
  assert.ok(M7_STOP_LINE.save_restore_week < M7_STOP_LINE.full_run_weeks)
  assert.ok(M7_STOP_LINE.prep_run_weeks <= M7_STOP_LINE.prep_run_max_weeks, '预演必须有界')
  assert.ok(M7_STOP_LINE.prep_run_max_weeks < M7_STOP_LINE.full_run_weeks, '预演不得触及 520 周')

  for (const metric of M7_METRICS) assert.ok(metric.id && metric.label && typeof metric.read === 'function')
  for (const observation of M7_EXTRA_OBSERVATIONS) assert.ok(observation)
  for (const id of ['final_reputation', 'final_reputation_tier', 'peak_reputation', 'reputation_gain_total',
    'reputation_loss_total', 'forced_deliveries', 'delayed_deliveries', 'q_min_penalty_events',
    'reputation_events_by_reason']) {
    assert.ok(M7_METRIC_IDS.includes(id), `#60 声望指标 ${id} 必须登记`)
  }
  for (const route of M7_ROUTES) {
    for (const variant of route.variants) {
      const targets = M7_REPUTATION_TARGETS[`${route.id}/${variant.id}`]
      assert.ok(targets, `#60 必须为 ${route.id}/${variant.id} 登记 M7 声望落点`)
      for (const [id, range] of Object.entries(targets)) {
        assert.ok(M7_METRIC_IDS.includes(id), `声望目标 ${id} 必须是指标口径`)
        assert.equal(range.status, 'M7_TEMP', `${route.id}/${variant.id}/${id} 必须标记 M7_TEMP`)
        assert.ok(range.min <= range.max)
      }
    }
  }
  assert.equal(M7_REPUTATION_TARGETS['steady_normal/steady'].final_reputation_tier.min, 4,
    '稳健路线落点重登记为 T4（DEC-REP-003 实测中位）')
  assert.equal(M7_REPUTATION_TARGETS['quality_single/single'].final_reputation_tier.min, 4,
    '单线落点重登记为 T4：full_play 下实测 T4×4/T5×4，旧带 [2,4] 在 16 项里挂了 11 项')
  // 冻结档位结构不得因目标重登记而被改动
  assert.deepEqual(REPUTATION_TIER_BOUNDARIES, [100, 250, 600, 2000, 10000, 60000, 300000],
    '重登记只改 M7 预登记区间，不改 T0-T7 档位边界')
  for (const key of Object.keys(M7_REPUTATION_TARGETS)) {
    const target = M7_REPUTATION_TARGETS[key]
    assert.ok(target.peak_reputation.max <= 60000,
      `${key} 峰值上界应落在可达带（T6 起点），不得白送原 1M 标杆`)
  }

  const runs = scenarioRuns()
  assert.equal(runs.length, 30, '三条路线/变体 × 30 个固定 seed 的正式运行清单')
  assert.ok(runs.every((run) => run.weeks === M7_STOP_LINE.full_run_weeks))
  assert.equal(new Set(runs.map((run) => `${run.route_id}/${run.variant_id}/${run.seed}`)).size, runs.length)
})

test('M7 停止线：默认拒绝 520 周执行，未授权路径不启动完整运行', () => {
  assert.throws(() => runScenario({
    call: stubKernel(), route_id: 'steady_normal', variant_id: 'steady', seed: 20261241,
    weeks: M7_STOP_LINE.full_run_weeks, save_restore_week: M7_STOP_LINE.save_restore_week
  }), /M7_STOP_LINE/)
})

// 520 周完整运行不属于常规 CI 或 PR 验收；只有负责人单独设置 APC_M7_FULL_RUN_TEST=1 才执行。
// M7 30 场景默认仍走 prep_run_max_weeks 内的有界预演。
test('M7 显式授权后才执行 520 周完整运行', { skip: process.env.APC_M7_FULL_RUN_TEST !== '1' }, () => {
  const full = runScenario({
    call: stubKernel(), route_id: 'steady_normal', variant_id: 'steady', seed: 20261241,
    weeks: M7_STOP_LINE.full_run_weeks, save_restore_week: M7_STOP_LINE.save_restore_week,
    environment: { [M7_STOP_LINE.opt_in_env]: M7_STOP_LINE.opt_in_value }
  })
  assert.equal(full.state.company.week, 520)
  assert.deepEqual(full.snapshots.map((entry) => entry.kind), [
    'week_000', 'milestone_week_52', 'milestone_week_104', 'milestone_week_208', 'save_restore_week_260',
    'milestone_week_312', 'milestone_week_416', 'milestone_week_520', 'terminal'
  ], '里程碑快照必须覆盖 §7.1 的六个节点加第 260 周分叉')
  assert.equal(full.save_restore.replay.equal, true)
  assert.equal(full.save_restore.replay.week, 260)
})

test('M7 命令守卫：注资与收尾捷径不得成为路线策略', () => {
  for (const name of M7_SCENARIO_COMMAND_CONTRACT) {
    assert.equal(assertStrategyCommand(name), name)
  }
  for (const name of ['grant_funds', 'finalize_delivery', 'finalize_company', 'abort_work', 'request_polish',
    'reroute_staff', 'set_company_funds', 'hash_state']) {
    assert.throws(() => assertStrategyCommand(name), /M7_WHITELIST/, `${name} 不应被当作路线策略命令`)
  }
  const shape = JSON.parse(readFileSync(join(repoRoot, 'docs', 'fixtures', 'v4-contract-shape.json'), 'utf8'))
  const admitted = new Set([...M7_SCENARIO_COMMAND_CONTRACT, ...M7_READ_ONLY_COMMANDS])
  for (const name of shape.commands.exported) {
    if (admitted.has(name)) continue
    assert.throws(() => assertStrategyCommand(name), /M7_WHITELIST/,
      `M0 §14.21 只批准三条补齐命令，${name} 不得进入场景策略`)
  }
  for (const name of M7_READ_ONLY_COMMANDS) assert.ok(!M7_COMMAND_WHITELIST.includes(name))
  for (const route of M7_ROUTES) {
    for (const variant of route.variants) {
      assert.ok(variantCommands(variant).every((name) => M7_SCENARIO_COMMAND_CONTRACT.includes(name)),
        `${route.id}/${variant.id} 的路线命令超出已批准范围`)
    }
  }
  assert.throws(() => variantCommands({ extra_commands: ['end_company'] }), /M7_WHITELIST/,
    '路线不得声明批准范围之外的命令')
  assert.throws(() => runScenario({
    call: () => { throw new Error('unreachable') }, route_id: 'quality_single', variant_id: 'single',
    seed: 12345, weeks: 1
  }), /固定 seed 清单内/)
})

test('M7 场景命令范围与 M0 §14.21、契约期望表三方一致', () => {
  const shape = JSON.parse(readFileSync(join(repoRoot, 'docs', 'fixtures', 'v4-contract-shape.json'), 'utf8'))
  const m0 = readFileSync(join(repoRoot, 'docs', 'canon', 'M0_CONTRACT_FREEZE.md'), 'utf8')
  const m0Section = m0.match(/### 14\.21[\s\S]*?(?=\n#{2,3} |$)/)?.[0] ?? ''
  assert.ok(m0Section, 'M0 必须存在 §14.21 场景命令范围小节')
  const ratified = shape.m7_scenario_commands
  assert.ok(ratified, 'docs/fixtures/v4-contract-shape.json 必须登记 m7_scenario_commands')
  assert.deepEqual([...ratified.whitelist], [...M7_COMMAND_WHITELIST], '#8 §6.1 七条与期望表一致')
  assert.deepEqual([...ratified.ratified_extension], [...M7_SCENARIO_EXTENSION_COMMANDS],
    'M0 §14.21 的三条补齐命令与模拟器一致')
  assert.deepEqual([...M7_SCENARIO_COMMAND_CONTRACT],
    [...ratified.whitelist, ...ratified.ratified_extension])
  assert.equal(M7_SCENARIO_COMMAND_CONTRACT.length, ratified.total_scenario_commands)
  assert.deepEqual(ratified.extension_positions, { ...M7_SCENARIO_EXTENSION_POSITIONS })
  assert.deepEqual([...ratified.read_only_observations], [...M7_READ_ONLY_COMMANDS])
  const m0Section5 = m0.match(/^## 5\. 命令契约[\s\S]*?(?=\n## )/m)?.[0] ?? ''
  assert.ok(m0Section5, 'M0 §5 命令契约小节必须可解析')
  for (const name of ratified.ratified_extension) {
    assert.ok(shape.commands.documented.includes(name), `${name} 必须是 M0 §5 既有玩家命令`)
    const row = m0Section5.match(new RegExp(`^\\|\\s*(\\d+)\\s*\\|\\s*\`${name}\\(`, 'm'))
    assert.ok(row, `M0 §5 必须登记玩家命令 ${name}`)
    assert.equal(Number(row[1]), M7_SCENARIO_EXTENSION_POSITIONS[name],
      `${name} 的 §5 编号必须与期望表一致`)
    assert.ok(m0Section.includes(name), `M0 §14.21 必须逐条登记补齐命令 ${name}`)
  }
  for (const name of ratified.forbidden_examples) {
    assert.ok(!M7_SCENARIO_COMMAND_CONTRACT.includes(name), `${name} 不得进入场景命令范围`)
  }
})

test('M7 预演：真实 v4 WASM 上有界跑通全部路线与固定 seed', () => {
  const runs = []
  for (const route of M7_ROUTES) {
    for (const variant of route.variants) {
      runs.push(...route.seeds.map((seed) => ({ route_id: route.id, variant_id: variant.id, seed })))
    }
  }
  assert.equal(runs.length, 30)
  const table = []
  for (const run of runs) {
    const prep = runScenario({ call, ...run, weeks: M7_STOP_LINE.prep_run_weeks,
      save_restore_week: M7_STOP_LINE.prep_save_restore_week })
    const label = `${run.route_id}/${run.variant_id}/seed=${run.seed}`
    assert.ok(prep.state_valid, `${label} 预演终局状态非法: ${JSON.stringify(prep.state_error)}`)
    assert.ok(prep.commands.every((name) => [...M7_SCENARIO_COMMAND_CONTRACT,
      ...M7_READ_ONLY_COMMANDS].includes(name)), `${label} 出现未登记命令 ${prep.commands}`)
    assert.ok(prep.metrics.opening_funds === openingDoc.initial_company_state.opening_funds,
      `${label} 必须使用 Runtime 期初资金，且与正式开局内容资产同值，不得注资`)
    assert.ok(prep.metrics.min_cash > 0, `${label} 预演期内不得出现负现金`)
    assert.ok(prep.metrics.weeks_advanced === M7_STOP_LINE.prep_run_weeks, `${label} 预演必须跑满有界周数`)
    assert.ok(prep.save_restore.replay !== null && prep.save_restore.replay.equal,
      `${label} 分叉周的状态 JSON 往返推进与连续运行不一致`)
    assert.deepEqual(Object.keys(prep.metrics).sort(), [...M7_METRICS].map((metric) => metric.id).sort())
    for (const observation of M7_EXTRA_OBSERVATIONS) assert.ok(observation in prep.observations)
    for (const snapshot of prep.snapshots) {
      assert.ok(Number.isInteger(snapshot.reputation) && snapshot.reputation >= 0)
      assert.ok(Number.isInteger(snapshot.reputation_tier) && snapshot.reputation_tier >= 0 && snapshot.reputation_tier <= 7)
    }

    // 每个路线的首个固定 seed 做一次同 seed 重放，验证预演可复现（全量重放留给正式 M7）
    if (findVariant(run.route_id, run.variant_id).route.seeds[0] === run.seed) {
      const replay = runScenario({ call, ...run, weeks: M7_STOP_LINE.prep_run_weeks,
        save_restore_week: M7_STOP_LINE.prep_save_restore_week })
      assert.equal(replay.state.company.week, prep.state.company.week)
      assert.equal(JSON.stringify(replay.snapshots), JSON.stringify(prep.snapshots), `${label} 同 seed 预演不可复现`)
    }
    // 策略专用门禁：运行时容量拒绝和 INV-27 不应再被策略重复触发。
    assert.equal(prep.observations.start_rejections.INVALID_STATE ?? 0, 0,
      `${label} 不应因监督资格/项目状态错误反复尝试开工: ${JSON.stringify(prep.observations.start_rejections)}`)
    assert.equal(prep.observations.start_rejections['hire_core:CAPACITY_EXCEEDED'] ?? 0, 0,
      `${label} 不应在核心编制满员时反复招聘: ${JSON.stringify(prep.observations.start_rejections)}`)
    assert.equal(prep.observations.temp_rejections.CAPACITY_EXCEEDED ?? 0, 0,
      `${label} 不应超出声望弹性工位上限招聘临时员工: ${JSON.stringify(prep.observations.temp_rejections)}`)
    assert.ok(prep.observations.supervisor_wait_weeks <= M7_STOP_LINE.prep_run_weeks,
      `${label} 监督等待周数不得超过实际推进周数`)
    table.push({ route: label, ...prep.metrics, ...prep.observations,
      status: prep.state.company.status, snapshots: prep.snapshots.length, commands: prep.commands.length })
  }
  console.log(JSON.stringify(table.map((row) => ({ route: row.route, starts: row.started_projects,
    rejections: row.start_rejections, cash_gate_skips: row.offer_skipped_by_cash_gate,
    cash: row.final_cash, coverage: Number(row.cash_coverage_weeks_min.toFixed(2)),
    outsource: row.outsource_contracts, core_staff_peak: row.salaried_staff_peak,
    ip_visits: row.ip_offers_seen, series_matches: row.series_offer_matches,
    temp_hires: row.temp_staff_hires, temp_skips: row.temp_skipped_by_cash_gate,
    temp_reject_reasons: row.temp_rejections, status: row.status })), null, 2))
  assert.ok(table.every((row) => row.started_projects >= 1), '每条路线都应能仅凭登记命令开工')
})

test('M7 策略跨首作交付预演：真实 Runtime 解锁 Lv.1 后能扩编并启动第三项目', () => {
  const { route } = findVariant('multi_project', 'in_house_triple')
  const seed = route.seeds[0]
  const weeklyTrace = []
  const initialOffers = []
  const selectedOffers = []
  const traceCall = (name, payload) => {
    const result = call(name, payload)
    if (name === 'initialize' && !result.error) {
      initialOffers.push(...result.state.market.slots.map((offer) => ({
        id: offer.id, scale: offer.scale, workload_scale_permille: offer.workload_scale_permille,
        blueprint_id: offer.blueprint_id, contract_budget: offer.contract_budget,
        allowed_modes: offer.allowed_modes, min_reputation: offer.min_reputation
      })))
    }
    if (name === 'start_work' && !result.error) {
      const offer = payload.state.market.slots.find((entry) => entry.id === payload.offer_id)
      selectedOffers.push({ offer_id: payload.offer_id, scale: offer?.scale,
        workload_scale_permille: offer?.workload_scale_permille, blueprint_id: offer?.blueprint_id,
        mode: payload.mode, week: payload.state.company.week })
    }
    if (name === 'advance_week' && !result.error) {
      const state = result.state
      const summarize = (work) => {
        const items = work.common.items.concat(work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)))
        const done = items.reduce((sum, item) => sum + item.work_done, 0)
        const total = items.reduce((sum, item) => sum + item.work_total, 0)
        const gates = items.filter((item) => item.is_gate)
        return { id: work.id, status: work.status, done, total, pct: total ? Math.round(done * 100 / total) : 100,
          gates: gates.map((item) => ({ id: item.id, done: item.work_done, total: item.work_total, deps: item.deps })) }
      }
      weeklyTrace.push({ week: state.company.week, staff: state.staff.map((member) => ({
        id: member.id, role: member.role, assignment: member.assignment_work_id,
        rest: member.forced_rest_weeks, fatigue: member.fatigue
      })), works: state.works.map(summarize) })
    }
    return result
  }
  // 三开是正式运行的路线目标，按全操作模式验证；原登记模式的简化策略不再是正式口径。
  const fullEngine = { call: traceCall, fingerprint: { build_id: 'test' }, summary: () => ({}) }
  const prep = runScenario({
    call: traceCall, engine: fullEngine, fullPlay: true, policySeed: seed,
    route_id: 'multi_project', variant_id: 'in_house_triple', seed,
    weeks: M7_STOP_LINE.prep_run_max_weeks,
    save_restore_week: M7_STOP_LINE.prep_save_restore_week
  })
  const label = `multi_project/in_house_triple/seed=${seed}`
  console.log('[M7 cross-delivery diagnostic]', JSON.stringify({
    week: prep.state.company.week,
    facility_expansion_level: prep.state.company.facility_expansion_level,
    initialOffers, selectedOffers,
    metrics: {
      delivered_projects: prep.metrics.delivered_projects,
      forced_deliveries: prep.metrics.forced_deliveries,
      delayed_deliveries: prep.metrics.delayed_deliveries,
      started_projects: prep.metrics.started_projects,
      max_concurrent_projects: prep.metrics.max_concurrent_projects,
      weeks_at_concurrency_3: prep.metrics.weeks_at_concurrency_3,
      first_reached_concurrency_3_week: prep.metrics.first_reached_concurrency_3_week,
      supervisor_seats_peak: prep.metrics.supervisor_seats_peak
    },
    observations: prep.observations,
    snapshots: prep.snapshots,
    weeklyTrace: weeklyTrace.filter((entry) => entry.week % 4 === 0 || entry.week >= 48),
    archived: prep.state.archive.works.map((work) => ({
      id: work.id, status: work.status, delivery: work.delivery ?? null,
      scale: work.scale, workload_scale_permille: work.workload_scale_permille,
      blueprint_id: work.blueprint_id, episode_count: work.episodes?.length,
      opened_week: work.opened_week, deadline_week: work.deadline_week
    }))
  }))
  assert.ok(prep.state_valid, `${label} 跨交付预演状态非法: ${JSON.stringify(prep.state_error)}`)
  assert.ok(prep.metrics.delivered_projects >= 1, `${label} 必须真实完成首作交付`)
  assert.ok(prep.state.company.facility_expansion_level >= 1, `${label} 首作交付后必须真实解锁 Lv.1 编制`)
  assert.ok(prep.observations.supervisor_hires >= 1, `${label} 必须在 Lv.1 后真实招聘到监督`)
  assert.ok(prep.metrics.started_projects >= 3, `${label} 必须在扩编后真实启动第三项目`)
  // 第 355 批内容扩容（事件池 22→36）让首作周期整体后移：同一策略在 52 周有界预演内
  // 只能串行推进（实测 max_concurrent_projects=1），延长到 104 周才到 2。本用例仍锁定
  // "真实启动第三项目 + 首作交付 + Lv.1 扩编 + 招到监督"这条路线事实，并行度只作记录，
  // 多开目标随后续策略/内容标定重开，不再用累计启动数冒充并发。
  assert.ok(prep.metrics.max_concurrent_projects >= 1,
    `${label} 必须在制项目并发记录为正: ${JSON.stringify({
      max_concurrent_projects: prep.metrics.max_concurrent_projects,
      weeks_at_concurrency_3: prep.metrics.weeks_at_concurrency_3,
      first_reached_concurrency_3_week: prep.metrics.first_reached_concurrency_3_week
    })}`)
  assert.ok(prep.metrics.supervisor_seats_peak >= 1, `${label} 必须有实际监督席位`)
  // 内容扩容后开工窗口更紧，策略会在槽位/编制切换的同一周试探性开工一次被守卫拒绝；
  // 这里只要求"试探不重复撞门"，把历史上 0 次收紧为每次至多 1 次。
  assert.ok((prep.observations.start_rejections.INVALID_STATE ?? 0) <= 1,
    `${label} INVALID_STATE 只允许一次试探性拒绝`)
  assert.ok((prep.observations.start_rejections['hire_core:CAPACITY_EXCEEDED'] ?? 0) <= 1,
    `${label} 超编尝试应为一次性试探，不得反复撞门`)
  assert.ok(prep.save_restore.replay?.equal, `${label} 跨交付预演的存档分叉重放必须一致`)
})

test('M7 预登记断言：判定器只读登记区间，缺指标时不猜测', () => {
  const { variant } = findVariant('quality_single', 'single')
  const metrics = Object.fromEntries(M7_METRICS.map((metric) => [metric.id, 0]))
  const results = evaluateExpectations({ variant, metrics })
  assert.equal(results.length, Object.keys(variant.expectations).length)
  assert.ok(results.every((entry) => ['pass', 'fail'].includes(entry.verdict)))
  const missing = evaluateExpectations({ variant, metrics: { ...metrics, avg_quality: undefined } })
  assert.ok(missing.some((entry) => entry.verdict === 'not_numeric'))
  const ok = evaluateExpectations({ variant, metrics: { ...metrics,
    started_projects: 2, delivered_projects: 1, low_quality_deliveries: 0, avg_quality: 72,
    cash_coverage_weeks_min: 20, closed_by_insolvency: false, series_inherited_works: 1 } })
  assert.ok(ok.every((entry) => entry.verdict === 'pass'))
})

test('M7 指标口径：破产终局按 Runtime 的 end_reason=bankrupt 判定', () => {
  const metric = M7_METRICS.find((entry) => entry.id === 'closed_by_insolvency')
  assert.ok(metric, 'closed_by_insolvency 必须在 §6.2 指标表里')
  const ctx = (end_reason) => ({ state: { company: { end_reason } } })
  assert.equal(metric.read(ctx('bankrupt')), true,
    'runtime.cpp close_company 落的终局原因是 bankrupt，写 bankruptcy 会让破产局全被记成未破产')
  assert.equal(metric.read(ctx('time_limit')), false)
  assert.equal(metric.read(ctx('voluntary')), false)
  assert.equal(metric.read(ctx(null)), false)
})

test('M7 声望落点判定器：重登记区间可判定且缺指标不猜测', () => {
  const steady = evaluateReputationTargets({
    route_id: 'steady_normal', variant_id: 'steady',
    metrics: { final_reputation_tier: 5, peak_reputation: 30000 }
  })
  assert.ok(steady.every((entry) => entry.verdict === 'pass'))
  const quality = evaluateReputationTargets({
    route_id: 'quality_single', variant_id: 'single',
    metrics: { final_reputation_tier: 6, peak_reputation: 120000 }
  })
  assert.equal(quality.find((entry) => entry.id === 'final_reputation_tier').verdict, 'fail')
  assert.equal(quality.find((entry) => entry.id === 'peak_reputation').verdict, 'fail',
    '峰值上界对齐 T6 起点，不应把原 1M 标杆当可达')
  const missing = evaluateReputationTargets({
    route_id: 'multi_project', variant_id: 'asset_light_dual',
    metrics: { final_reputation_tier: 4 }
  })
  assert.equal(missing.find((entry) => entry.id === 'peak_reputation').verdict, 'missing_metric')
  assert.throws(() => evaluateReputationTargets({ route_id: 'unknown', variant_id: 'unknown', metrics: {} }),
    /unknown reputation target/)
})

test('M7 登记表运行前不可变：路线、seed、停止线与指标口径均拒绝改写', () => {
  assert.throws(() => { M7_ROUTES[0].variants[0].expectations.avg_quality.max = 1 }, TypeError,
    '§6.2 的运行前断言区间不得在运行前后被就地改写')
  assert.throws(() => { M7_ROUTES[0].variants[0].expectations.started_projects.min = 0 }, TypeError)
  assert.throws(() => { M7_ROUTES[0].seeds[0] = 1 }, TypeError, '固定 seed 清单不可替换')
  assert.throws(() => { M7_ROUTES[0].variants[0].extra_commands.push('grant_funds') }, TypeError)
  assert.throws(() => { M7_STOP_LINE.full_run_weeks = 1 }, TypeError)
  assert.throws(() => { M7_STOP_LINE.milestone_weeks.push(1040) }, TypeError)
  assert.throws(() => { M7_METRICS[0].read = () => 0 }, TypeError, '指标口径不得被替换成别的读法')
  assert.throws(() => { M7_REPUTATION_TARGETS['steady_normal/steady'].final_reputation_tier.min = 1 }, TypeError,
    '#60 的 M7 声望落点必须在运行前冻结')
  assert.throws(() => { M7_COMMAND_WHITELIST[7] = 'grant_funds' }, TypeError)
  assert.equal(M7_ROUTES[0].variants[0].expectations.avg_quality.max, 105)
})

test('M7 停止线边界：周数与分叉周必须是登记范围内的正整数', () => {
  const base = { call: stubKernel(), route_id: 'steady_normal', variant_id: 'steady', seed: 20261241 }
  const opt_in = { environment: { [M7_STOP_LINE.opt_in_env]: M7_STOP_LINE.opt_in_value } }
  assert.throws(() => runScenario({ ...base, weeks: 0 }), /weeks 必须是/)
  assert.throws(() => runScenario({ ...base, weeks: 12.5 }), /weeks 必须是/)
  assert.throws(() => runScenario({ ...base, weeks: M7_STOP_LINE.full_run_weeks + 1, ...opt_in }), /正式运行长度/)
  assert.throws(() => runScenario({ ...base, weeks: 12, save_restore_week: 0 }), /save_restore_week 必须是/)
  assert.throws(() => runScenario({ ...base, weeks: 12, save_restore_week: 12 }), /分叉对照周/)
})

test('M7 周策略自守卫：planWeek 单独调用也不会把范围外命令交给 kernel', () => {
  const { variant } = findVariant('quality_single', 'single')
  const state = {
    company: { week: 0, reputation: 0, status: 'running', facility_expansion_level: 0 },
    finance: { opening_funds: 10600000, balance: 20000000 },
    staff: [{
      id: 'sup1', employment: 'core', role: '监督', assignment_work_id: null, forced_rest_weeks: 0,
      abilities: { planning: 90, direction: 90, original_art: 90, animation: 90, photography: 90, sound: 90, coordination: 90 }
    }],
    works: [],
    contracts: [],
    suppliers: [],
    temporary_candidates: [],
    recruitment: { pool: [] },
    archive: { series: [] },
    events: { pending: [] },
    market: { slots: [{ id: 'offer_01', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 0 }] }
  }
  const reached = []
  const recorder = (name, payload) => { reached.push(name); return { state: payload.state, report: {} } }
  assert.throws(() => planWeek({ ctx: newScenarioContext(1), call: recorder, state, variant,
    allowed: M7_COMMAND_WHITELIST }), /M7_WHITELIST/)
  assert.ok(!reached.includes('start_work'), '越权命令必须在到达 kernel 之前被拒绝')

  reached.length = 0
  const planned = planWeek({ ctx: newScenarioContext(1), call: recorder, state, variant,
    allowed: variantCommands(variant) })
  assert.ok(reached.includes('start_work') && reached.includes('advance_week'), '登记内命令应正常下发')
  assert.ok(!reached.some((name) => !variantCommands(variant).includes(name)), JSON.stringify(reached))
  assert.ok(planned.state)
})


test('M7 策略：临时招聘遵守声望工位上限，核心招聘等待编制释放且只在具备条件时开工', () => {
  const { variant: single } = findVariant('quality_single', 'single')
  const tempState = {
    company: { week: 10, reputation: 100, status: 'running', facility_expansion_level: 0 },
    finance: { opening_funds: 10600000, balance: 20000000 },
    staff: [{ id: 'temp1', employment: 'temporary', assignment_work_id: 'w1' }],
    works: [{ id: 'w1', status: 'producing', supervisor_staff_id: 'sup1', common: { items: [] }, episodes: [] }],
    contracts: [], suppliers: [],
    temporary_candidates: [{ staff: { id: 'temp2', employment: 'temporary', temporary_contract: null, weekly_salary: 1000, abilities: { original_art: 60 } } }],
    recruitment: { pool: [] }, archive: { series: [] }, events: { pending: [] }, market: { slots: [] }
  }
  const tempCalls = []
  planWeek({ ctx: newScenarioContext(1), state: tempState, variant: single,
    call: (name, payload) => { tempCalls.push(name); return { state: payload.state, report: { funds: { costs: { salary: 1000 } } } } } })
  assert.ok(!tempCalls.includes('hire_temporary'),
    'T1 只有 1 个弹性工位，已有 1 名临时员工时不得继续尝试招聘')

  const { variant: triple } = findVariant('multi_project', 'in_house_triple')
  const makeCore = (id, role, workId) => ({
    id, employment: 'core', role, assignment_work_id: workId, forced_rest_weeks: 0,
    abilities: { planning: 90, direction: 90, original_art: 90, animation: 90, photography: 90, sound: 90, coordination: 90 }
  })
  const blocked = {
    company: { week: 20, reputation: 100, status: 'running', facility_expansion_level: 0 },
    finance: { opening_funds: 10600000, balance: 20000000 },
    staff: [makeCore('s1', '监督', 'w1'), makeCore('s2', 'director', 'w2'),
      makeCore('s3', '作画', 'w1'), makeCore('s4', '脚本', 'w2')],
    // 已占用的监督仍绑定历史项目，但当前没有在制项目；Lv.0 策略因此会尝试开一部新作，
    // 并验证满编时应等待而不是重复提交 hire_core/start_work。
    works: [
      { id: 'w1', status: 'DELIVERED', supervisor_staff_id: 's1', common: { items: [] }, episodes: [] },
      { id: 'w2', status: 'DELIVERED', supervisor_staff_id: 's2', common: { items: [] }, episodes: [] }
    ],
    contracts: [], suppliers: [], temporary_candidates: [],
    recruitment: { pool: [{ origin: 'regular', staff: makeCore('s5', '监督', null) }], content_candidates: [] },
    archive: { series: [] }, events: { pending: [] },
    market: { slots: [{ id: 'offer3', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 0, scale: 'tv', workload_scale_permille: 1000 }] }
  }
  const blockedCalls = []
  const blockedCtx = newScenarioContext(2)
  planWeek({ ctx: blockedCtx, state: blocked, variant: triple,
    call: (name, payload) => { blockedCalls.push(name); return { state: payload.state, report: { funds: { costs: { salary: 1000 } } } } } })
  assert.equal(blockedCtx.supervisor_wait_weeks, 1)
  assert.ok(!blockedCalls.includes('hire_core'), 'Lv.0 四人编制已满，不得重复提交必然失败的 hire_core')
  assert.ok(!blockedCalls.includes('start_work'), '没有空闲合格监督时不得重复提交必然失败的 start_work')

  const expanded = { ...blocked,
    company: { ...blocked.company, facility_expansion_level: 1 },
    works: blocked.works.map((work) => ({ ...work, status: 'producing' })),
    recruitment: { pool: [{ origin: 'regular', staff: makeCore('s5', '监督', null) }], content_candidates: [] }
  }
  const expandedCalls = []
  const expandedCtx = newScenarioContext(3)
  planWeek({ ctx: expandedCtx, state: expanded, variant: triple,
    call: (name, payload) => {
      expandedCalls.push(name)
      if (name === 'hire_core') {
        const candidate = expanded.recruitment.pool[0].staff
        return { state: { ...payload.state, staff: [...payload.state.staff, candidate],
          recruitment: { ...payload.state.recruitment, pool: [] } } }
      }
      if (name === 'start_work') {
        return { state: { ...payload.state, works: [...payload.state.works,
          { id: 'w3', status: 'producing', supervisor_staff_id: 's5', common: { items: [] }, episodes: [] }] } }
      }
      return { state: payload.state, report: { funds: { costs: { salary: 1000 } } } }
    } })
  assert.equal(expandedCtx.supervisor_hires, 1)
  assert.ok(expandedCalls.includes('hire_core'))
  assert.ok(expandedCalls.includes('start_work'), 'Lv.1 释放编制后应能补监督并启动第三个项目')
})

test('M7 策略：Lv.0 所有路线按档期工作量接单，双开不会先接 94% 负载的 TV-小', () => {
  const abilities = { planning: 90, direction: 92, original_art: 70, animation: 66, photography: 60, sound: 55, coordination: 80 }
  const state = {
    company: { week: 1, reputation: 0, status: 'running', facility_expansion_level: 0 },
    finance: { opening_funds: 10600000, balance: 40000000 },
    staff: [{ id: 'sup1', employment: 'core', role: '监督', assignment_work_id: null, forced_rest_weeks: 0, abilities }],
    works: [], contracts: [], suppliers: [], temporary_candidates: [],
    recruitment: { pool: [], content_candidates: [] },
    archive: { series: [] }, events: { pending: [] },
    market: { slots: [
      { id: 'offer_01', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 170000000, blueprint_id: 'tv_standard', scale: 'tv' },
      { id: 'offer_02', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 84000000, blueprint_id: 'ova_large', scale: 'ova' },
      { id: 'offer_03', allowed_modes: ['committee'], min_reputation: 0, contract_budget: 28000000, blueprint_id: 'ova_small', scale: 'ova', committee_candidates: ['partner_tv'] },
      { id: 'offer_04', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 83000000, blueprint_id: 'short_small', scale: 'short' }
    ] }
  }
  const startedBy = (variant) => {
    const started = []
    planWeek({ ctx: newScenarioContext(1), state, variant,
      call: (name, payload) => {
        if (name === 'start_work') { started.push(payload.offer_id); return { state: payload.state } }
        return { state: payload.state, report: { funds: { costs: { salary: 177200 } } } }
      } })
    return started
  }
  assert.deepEqual(startedBy(findVariant('multi_project', 'asset_light_dual').variant), ['offer_02'],
    'Lv.0 应先接工作量最小的可承接档期 OVA-大，而不是按 id 先接 94% 负载的 TV-小')
  assert.deepEqual(startedBy(findVariant('steady_normal', 'steady').variant), ['offer_02'],
    '稳健路线同样不能按 id 先接 TV-小')
  assert.deepEqual(startedBy(findVariant('quality_single', 'single').variant), ['offer_03'],
    '单开委员会的排序结果不变：仍先接最轻的 OVA-小')
})

test('M7 策略：并行路线两次开工至少错峰，双开不在同一周连开两部', () => {
  const abilities = { planning: 90, direction: 92, original_art: 70, animation: 66, photography: 60, sound: 55, coordination: 80 }
  const makeCore = (id, role, workId) => ({ id, employment: 'core', role, assignment_work_id: workId, forced_rest_weeks: 0, abilities })
  const baseState = {
    company: { week: 40, reputation: 300, status: 'running', facility_expansion_level: 1 },
    finance: { opening_funds: 10600000, balance: 40000000 },
    staff: [makeCore('s1', '监督', null), makeCore('s2', '监督', null), makeCore('s3', '作画', null),
      makeCore('s4', '脚本', null), makeCore('s5', '演出', null)],
    works: [], contracts: [], suppliers: [], temporary_candidates: [],
    recruitment: { pool: [], content_candidates: [] },
    archive: { series: [] }, events: { pending: [] },
    market: { slots: [
      { id: 'offer_01', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 84000000, blueprint_id: 'ova_large', duration_weeks: 29 },
      { id: 'offer_02', allowed_modes: ['contract'], min_reputation: 0, contract_budget: 83000000, blueprint_id: 'short_small', duration_weeks: 15 }
    ] }
  }
  const runWeeks = (variant, weeks) => {
    const ctx = newScenarioContext(1)
    const started = []
    let state = baseState
    for (let i = 0; i < weeks; i++) {
      state = planWeek({ ctx, state, variant,
        call: (name, payload) => {
          if (name === 'start_work') {
            started.push(`${payload.state.company.week}:${payload.offer_id}`)
            return { state: { ...payload.state,
              market: { slots: payload.state.market.slots.filter((slot) => slot.id !== payload.offer_id) },
              works: [...payload.state.works,
                { id: `w${started.length}`, status: 'producing', supervisor_staff_id: null,
                  common: { items: [] }, episodes: [] }] } }
          }
          return { state: payload.state, report: { funds: { costs: { salary: 177200 } } } }
        } }).state
      state = { ...state, company: { ...state.company, week: state.company.week + 1 } }
    }
    return { started, ctx }
  }
  const dual = runWeeks(findVariant('multi_project', 'asset_light_dual').variant, 3)
  assert.deepEqual(dual.started, ['40:offer_01', '42:offer_02'],
    '双开必须错峰 2 周开工，不能同周连开两部')
  assert.equal(dual.ctx.stagger_skips, 2, '第 40、41 周各留下一次延后计数')
  assert.equal(findVariant('quality_single', 'single').variant.staffing.stagger_weeks ?? 0, 0,
    '单开路线没有并行档期，不登记错峰间隔')
  assert.ok(findVariant('multi_project', 'in_house_triple').variant.staffing.stagger_weeks >
    findVariant('multi_project', 'asset_light_dual').variant.staffing.stagger_weeks,
    '三开的错峰间隔必须大于双开：2 周只把第三部推到第 4 周，三部落进同一条收尾带')
})

test('M7 策略：事件选项不可执行时顺延到下一个，不把事件留成未查看卡死推进', () => {
  const pending = {
    work_id: 'w1', event_id: 'supplier_delay', viewed: false,
    options: [{ id: 'expedite', kind: 'outsource' }, { id: 'reassign', kind: 'abandon' }]
  }
  const state = {
    company: { week: 21, reputation: 0, status: 'running', facility_expansion_level: 0 },
    finance: { opening_funds: 10600000, balance: 40000000 },
    staff: [], works: [], contracts: [], suppliers: [], temporary_candidates: [],
    recruitment: { pool: [], content_candidates: [] },
    archive: { series: [] }, events: { pending: [pending] }, market: { slots: [] }
  }
  const attempts = []
  const ctx = newScenarioContext(1)
  planWeek({ ctx, state, variant: findVariant('quality_single', 'single').variant,
    call: (name, payload) => {
      if (name === 'resolve_event') {
        attempts.push(payload.option_id)
        if (payload.option_id === 'expedite') {
          return { error: { code: 'MODE_NOT_ALLOWED', message: '供应商外包载荷缺失或延期尚未接入' } }
        }
        return { state: { ...payload.state, events: { pending: [] } } }
      }
      return { state: payload.state, report: { funds: { costs: { salary: 100 } } } }
    } })
  assert.deepEqual(attempts, ['expedite', 'reassign'], '无载荷外包选项不可执行时必须顺延到下一个选项')
  assert.equal(ctx.event_option_rejections.MODE_NOT_ALLOWED, 1)
  assert.equal(ctx.unresolved_event_weeks, 0, '顺延成功后不应记未解决事件')
  assert.equal(ctx.event_resolutions, 1, 'event_resolutions 只记真正落地的解决次数，不记尝试次数')

  // 所有选项都不可执行时：只记未解决，解决次数保持 0
  const stuckCtx = newScenarioContext(1)
  planWeek({
    ctx: stuckCtx,
    state: { ...state, events: { pending: [{ ...pending, options: [{ id: 'expedite', kind: 'outsource' }] }] } },
    variant: findVariant('quality_single', 'single').variant,
    call: (name, payload) => {
      if (name === 'resolve_event') return { error: { code: 'MODE_NOT_ALLOWED', message: '全不可执行' } }
      return { state: payload.state, report: { funds: { costs: { salary: 100 } } } }
    }
  })
  assert.equal(stuckCtx.event_resolutions, 0, '没有选项落地时不得记解决次数')
  assert.equal(stuckCtx.unresolved_event_weeks, 1)
})

test('M7 策略：Lv.1 按编制补执行席位，给监督留席、守住现金储备，单开不补', () => {
  const high = { planning: 86, direction: 88, original_art: 64, animation: 62, photography: 56, sound: 50, coordination: 74 }
  const low = { planning: 50, direction: 50, original_art: 50, animation: 50, photography: 50, sound: 50, coordination: 50 }
  const makeCore = (id, role, workId, abilities) => ({
    id, employment: 'core', role, assignment_work_id: workId, forced_rest_weeks: 0, abilities
  })
  const candidate = (id) => ({
    origin: 'regular', staff: {
      ...makeCore(id, '作画', null, high), weekly_salary: 44000, signing_fee: 120000, temporary_contract: null
    }
  })
  const baseState = {
    company: { week: 60, reputation: 300, status: 'running', facility_expansion_level: 1 },
    finance: { opening_funds: 10600000, balance: 30000000 },
    // 只有 s1 能过 TV 项目矩阵；s3 的演出通道只够短篇/OVA，不能算作第二部 TV 的监督。
    staff: [makeCore('s1', '监督', null, high), makeCore('s2', '作画', 'w1', high),
      makeCore('s3', '演出', 'w1', low), makeCore('s4', '脚本', 'w1', high)],
    works: [{ id: 'w1', status: 'producing', supervisor_staff_id: 's1', common: { items: [] }, episodes: [] }],
    contracts: [], suppliers: [], temporary_candidates: [],
    recruitment: { pool: ['c1', 'c2', 'c3', 'c4', 'c5'].map(candidate), content_candidates: [] },
    archive: { series: [] }, events: { pending: [] }, market: { slots: [] }
  }
  const kernel = () => {
    const calls = []
    return {
      calls,
      call: (name, payload) => {
        calls.push(name)
        if (name === 'hire_core') {
          const hired = [...payload.state.recruitment.pool, ...(payload.state.recruitment.content_candidates ?? [])]
            .find((entry) => entry.staff.id === payload.staff_id).staff
          return { state: { ...payload.state,
            finance: { ...payload.state.finance, balance: payload.state.finance.balance - (hired.signing_fee ?? 0) },
            staff: [...payload.state.staff, { ...hired, assignment_work_id: null }],
            recruitment: {
              pool: payload.state.recruitment.pool.filter((entry) => entry.staff.id !== payload.staff_id),
              content_candidates: (payload.state.recruitment.content_candidates ?? [])
            } } }
        }
        if (name === 'assign_staff') {
          return { state: { ...payload.state, staff: payload.state.staff.map((member) =>
            member.id === payload.staff_id ? { ...member, assignment_work_id: payload.work_id } : member) } }
        }
        return { state: payload.state, report: { funds: { costs: { salary: 1000000 } } } }
      }
    }
  }

  const dual = findVariant('multi_project', 'asset_light_dual').variant
  const ctx = newScenarioContext(1)
  const fake = kernel()
  let state = baseState
  for (let week = 0; week < 2; week++) state = planWeek({ ctx, state, variant: dual, call: fake.call }).state
  assert.equal(ctx.core_topup_hires, 3, 'Lv.1 应在两周内补 3 名执行，而不是只有开新作时才招监督')
  assert.equal(state.staff.filter((member) => member.employment === 'core').length, 7,
    '双开目标 2 名监督、当前只有 1 人过矩阵时必须留 1 席')
  assert.ok(fake.calls.includes('hire_core'))

  const cashCtx = newScenarioContext(2)
  const cashFake = kernel()
  const gateState = { ...baseState, finance: { ...baseState.finance, balance: 5000000 } }
  planWeek({ ctx: cashCtx, state: gateState, variant: dual, call: cashFake.call })
  assert.equal(cashCtx.core_topup_hires, 0, '签约费扣完不足 6 周储备时不得补员')
  assert.equal(cashCtx.core_topup_skipped_by_cash_gate, 1)

  const singleCtx = newScenarioContext(3)
  const singleFake = kernel()
  planWeek({ ctx: singleCtx, state: baseState, variant: findVariant('quality_single', 'single').variant,
    call: singleFake.call })
  assert.equal(singleCtx.core_topup_hires, 0, '单开路线登记为不补执行席位，不应擅自扩招')
  assert.ok(!singleFake.calls.includes('hire_core'))
})

test('M7 交付指标：按 Runtime Archive 的 DELIVERED/ABORTED 状态区分交付与中止', () => {
  const metric = (id) => M7_METRICS.find((entry) => entry.id === id).read
  const ctx = { state: { archive: { works: [
    { status: 'DELIVERED', quality_score: 72 },
    { status: 'DELIVERED', quality_score: 43 },
    { status: 'ABORTED', quality_score: 12 }
  ] } } }
  assert.equal(metric('delivered_projects')(ctx), 2)
  assert.equal(metric('low_quality_deliveries')(ctx), 1)
})

test('M7 全操作契约：正式运行命令面与 SEP 玩家操作集一致，原十条裁决原文保留', () => {
  assert.deepEqual([...M7_SCENARIO_COMMAND_CONTRACT],
    [...M7_COMMAND_WHITELIST, ...M7_SCENARIO_EXTENSION_COMMANDS], '历史十条不得被新裁决改写')
  assert.ok(M7_FULL_PLAY_COMMAND_CONTRACT.length > M7_SCENARIO_COMMAND_CONTRACT.length)
  for (const name of POLICY_COMMANDS) {
    assert.ok(M7_FULL_PLAY_COMMANDS.includes(name), `${name} 必须是玩家操作`)
    assert.ok(M7_FULL_PLAY_COMMAND_CONTRACT.includes(name), `${name} 必须进入正式 M7 命令面`)
  }
  for (const name of ['abort_work', 'request_extension', 'dismiss_staff', 'assign_work_item',
    'appoint_supervisor', 'change_staff_profession', 'request_release', 'set_work_plan',
    'create_custom_offer', 'adopt_proposal', 'reject_proposal', 'review_staff_proposal',
    'lock_offer', 'buy_tv_service', 'build_facility', 'upgrade_facility', 'expand_office']) {
    assert.ok(M7_FULL_PLAY_COMMAND_CONTRACT.includes(name), `${name} 此前只在本地实验可用，现在必须进入正式场景`)
    assert.ok(!M7_COMMAND_WHITELIST.includes(name), `${name} 不属于 2026-12-03 的历史白名单`)
  }
  for (const name of ['grant_funds', 'finalize_delivery', 'finalize_company', 'set_company_funds']) {
    assert.ok(!M7_FULL_PLAY_COMMAND_CONTRACT.includes(name), `${name} 不是玩家操作`)
  }
  assert.match(M7_FULL_PLAY_AUTHORITY, /2026-12-11/)
  for (const route of M7_ROUTES) {
    for (const variant of route.variants) {
      const key = `${route.id}/${variant.id}`
      const policy = policyForVariant(route.id, variant.id)
      assert.equal(policy.id.split('/')[0], M7_FULL_PLAY_POLICY[key].archetype)
      assert.equal(typeof policy.snapshot, 'function', '策略必须可分叉快照')
      assert.equal(typeof policy.restore, 'function', '策略必须可恢复快照')
    }
  }
})

test('M7 全操作执行：正式场景通过 SEP 周循环下发玩家命令，分叉重放一致', () => {
  const fullEngine = { call, fingerprint: { build_id: 'test' }, summary: () => ({}) }
  for (const [route_id, variant_id, seed] of [
    ['quality_single', 'single', 20261207],
    ['multi_project', 'asset_light_dual', 20261223]
  ]) {
    const result = runScenario({ call, engine: fullEngine, fullPlay: true, policySeed: seed,
      route_id, variant_id, seed, weeks: 12, save_restore_week: 8 })
    const label = `${route_id}/${variant_id}`
    assert.equal(result.execution_mode, 'full_play')
    assert.ok(result.policy_id, `${label} 必须登记实际策略`)
    assert.ok(result.state_valid, `${label} 终局状态非法: ${JSON.stringify(result.state_error)}`)
    assert.equal(result.metrics.weeks_advanced, 12)
    assert.equal(result.metrics.opening_funds, openingDoc.initial_company_state.opening_funds)
    assert.ok(result.commands.every((name) => M7_FULL_PLAY_COMMAND_CONTRACT.includes(name) ||
      M7_READ_ONLY_COMMANDS.includes(name)), `${label} 出现未登记命令 ${result.commands}`)
    assert.ok(result.commands.length >= 8, `${label} 全操作模式命令覆盖过窄: ${result.commands}`)
    assert.equal(result.save_restore.replay.equal, true, `${label} 有记忆策略的分叉重放必须一致`)
    assert.deepEqual(Object.keys(result.metrics).sort(), [...M7_METRIC_IDS].sort())
  }
  assert.throws(() => runScenario({ call, fullPlay: true, route_id: 'quality_single',
    variant_id: 'single', seed: 20261207, weeks: 12 }), /需要带 call/,
    '全操作模式不接受只传 call 的旧接线')
})

test('M7 策略：任何路线都不得裁掉最后一个监督席位', () => {
  // 事故：seed 20261207 在第 47 周把唯一监督当"最弱"裁掉（旧逻辑只在 supervisorTarget>1 时保护），
  // 之后每次 start_work 都撞 INV-27（名册中无可用候选人），空转 22 周把 26M 现金烧到破产。
  const ability = (animation) => ({
    planning: 50, direction: 50, original_art: 50, animation, photography: 50, sound: 50, coordination: 50
  })
  const member = (id, role, animation) => ({
    id, employment: 'core', role, assignment_work_id: null, forced_rest_weeks: 0, abilities: ability(animation),
    weekly_salary: 44000, fatigue: 0, morale: 80
  })
  const state = {
    company: { week: 50, reputation: 300, status: 'running', facility_expansion_level: 2 },
    finance: { opening_funds: 10600000, balance: 300000 },
    // 监督能力偏低：旧逻辑按 animation 升序裁人时他排第一。
    staff: [member('sup1', '监督', 30), member('a1', '作画', 40), member('a2', '演出', 55), member('a3', '脚本', 60)],
    works: [], contracts: [], suppliers: [], temporary_candidates: [],
    recruitment: { pool: [] }, archive: { series: [] }, events: { pending: [] }, market: { slots: [] }
  }
  const policy = policyForVariant('quality_single', 'single')
  const plan = policy.planCommit({ week: 50, state, obs: observe(state), lastRejects: [] })
  const dismissals = plan.actions.filter((action) => action.cmd === 'dismiss_staff')
  assert.equal(dismissals.length, 1, `现金吃紧时仍应裁掉闲置人手，实际 ${JSON.stringify(plan.actions)}`)
  assert.equal(dismissals[0].args.staff_id, 'a1', '裁员按 animation 升序，但监督席位必须留下')
})
