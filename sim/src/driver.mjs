// SEP Driver：唯一知道"一周该怎么过"的地方。
//
// 三条纪律：
// 1. 策略不直接调用引擎，只返回声明式动作，由 ActionGate 执行（命令白名单是结构性保证）。
// 2. 任何命令错误都进轨迹，不允许静默吞掉。
// 3. 顺序不可交换：查看事件 → 裁决 → 承诺（雇人/扩建/开工）→ 分配（派工/计划/外包）→ 推进 → 收尾。

/** 策略允许下发的命令（玩家能做的事）。 */
export const POLICY_COMMANDS = Object.freeze([
  'start_work', 'lock_offer', 'abort_work', 'request_extension',
  'hire_core', 'hire_temporary', 'dismiss_staff', 'assign_staff', 'assign_work_item', 'appoint_supervisor',
  'change_staff_profession', 'request_release',
  'set_work_plan', 'sign_outsourcing', 'package_episode',
  'deliver_work', 'end_company', 'upgrade_facility_expansion',
  'create_custom_offer', 'adopt_proposal', 'reject_proposal', 'review_staff_proposal',
  'buy_tv_service',
  // DEC-FACILITY-002：设施是人可达的长期经营操作，正式 M7 命令面一并开放。
  'build_facility', 'upgrade_facility', 'expand_office'
])

export const READ_ONLY_COMMANDS = Object.freeze([
  'hash_state', 'validate_state', 'commercial_records', 'preview_next_week'
])

export class ActionGate {
  constructor(engine) {
    this.engine = engine
    this.log = []
    this.seq = 0
  }

  run(state, action) {
    const { cmd, args = {}, reason = 'unspecified' } = action
    if (!POLICY_COMMANDS.includes(cmd)) {
      const entry = { seq: ++this.seq, cmd, reason, ok: false, code: 'SEP_NOT_ALLOWED', ms: 0 }
      this.log.push(entry)
      return { state, entry }
    }
    const out = this.engine.call(cmd, { state, ...args })
    const entry = {
      seq: ++this.seq,
      cmd,
      reason,
      ok: !out.error,
      code: out.error?.code ?? null,
      message: out.error?.message ?? null,
      ms: Number((out.__ms ?? 0).toFixed(2)),
      hash: out.__hash ?? null,
      report: out.report ?? null,
      target: args.item_id ?? args.work_id ?? args.staff_id ?? args.offer_id ?? null
    }
    this.log.push(entry)
    return { state: out.error ? state : out.state, entry }
  }

  runAll(state, actions) {
    let current = state
    const entries = []
    for (const action of actions ?? []) {
      const result = this.run(current, action)
      current = result.state
      entries.push(result.entry)
    }
    return { state: current, entries }
  }
}

// ---------------------------------------------------------------- 观测

/** 委员会里是否有电视台伙伴：有则默认获得播出，电视服务不可购买也不需要购买。 */
export function committeeHasTvPartner(state, committeeId) {
  if (!committeeId) return false
  const committee = (state.committees ?? []).find((entry) => entry?.id === committeeId)
  if (!committee) return false
  for (const member of committee.members ?? []) {
    const partner = (state.partners ?? []).find((entry) => entry?.id === member.partner_id)
    if (partner?.type === 'tv') return true
  }
  return false
}

export function sumItems(work) {
  const items = [...work.common.items]
  for (const episode of work.episodes) for (const stage of episode.stages) items.push(...stage.items)
  let total = 0
  let done = 0
  let gates = 0
  let gatesDone = 0
  for (const item of items) {
    total += item.work_total
    done += Math.min(item.work_done, item.work_total)
    if (item.is_gate) {
      gates += 1
      if (item.work_done * 1000 >= item.deliver_at * item.work_total) gatesDone += 1
    }
  }
  return { total, done, gates, gatesDone, count: items.length }
}

/** 玩家界面上能看到的东西。策略只允许读这里。 */
const scaleMemo = new Map()

/** 结算回执要能对上规模与 Q_min，这里在作品还在制时记下它的合同条款。 */
function rememberScales(state) {
  for (const work of state.works ?? []) {
    if (!work.offer) continue
    scaleMemo.set(work.id, {
      scale: work.offer.scale ?? null,
      targetQuality: work.offer.target_quality ?? null,
      mode: work.mode ?? null,
      budget: work.offer.contract_budget ?? work.offer.budget ?? null
    })
  }
}

export function observe(state, engine, { preview = false } = {}) {
  if ((state.company.week ?? 0) <= 1) scaleMemo.clear()   // 一个 worker 连续跑多局，记忆不能跨局
  rememberScales(state)
  const view = {
    week: state.company.week,
    company: {
      reputation: state.company.reputation,
      facilityLevel: state.company.facility_expansion_level,
      status: state.company.status
    },
    finance: { balance: state.finance.balance, openingFunds: state.finance.opening_funds },
    market: state.market.slots.map((slot) => ({
      id: slot.id,
      name: slot.name,
      blueprintId: slot.blueprint_id,
      scale: slot.scale,
      durationWeeks: slot.duration_weeks,
      totalWork: slot.total_work,
      workloadScalePermille: slot.workload_scale_permille ?? 1000,
      nonOutsourceableWork: slot.non_outsourceable_work,
      episodeCount: slot.episode_count,
      budget: slot.contract_budget,
      targetQuality: slot.target_quality,
      minReputation: slot.min_reputation,
      allowedModes: slot.allowed_modes,
      committeeCandidates: slot.committee_candidates ?? [],
      depositAmount: slot.deposit_amount,
      expiresWeek: slot.expires_week,
      genre: slot.genre,
      ipId: slot.ip_id ?? null,
      sourceType: slot.offer_source_type,
      lockUsed: Boolean(slot.lock_used)
    })),
    staff: state.staff.map((member) => ({
      id: member.id, name: member.name, role: member.role, employment: member.employment,
      abilities: member.abilities, potential: member.potential, salary: member.weekly_salary,
      fatigue: member.fatigue, morale: member.morale, assignment: member.assignment_work_id,
      forcedRest: member.forced_rest_weeks
    })),
    proposals: {
      external: state.market.proposal
        ? {
          id: state.market.proposal.id,
          blueprintId: state.market.proposal.blueprint_id,
          scale: state.market.proposal.scale,
          durationWeeks: state.market.proposal.duration_weeks,
          totalWork: state.market.proposal.total_work,
          nonOutsourceableWork: state.market.proposal.non_outsourceable_work,
          budget: state.market.proposal.contract_budget,
          targetQuality: state.market.proposal.target_quality,
          allowedModes: state.market.proposal.allowed_modes ?? [],
          deposit: state.market.proposal.deposit_amount ?? 0,
          expiresWeek: state.market.proposal.expires_week ?? null
        }
        : null,
      staff: state.market.staff_proposal
        ? {
          id: state.market.staff_proposal.id,
          name: state.market.staff_proposal.name,
          scale: state.market.staff_proposal.scale,
          durationWeeks: state.market.staff_proposal.duration_weeks,
          totalWork: state.market.staff_proposal.total_work,
          budget: state.market.staff_proposal.contract_budget,
          targetQuality: state.market.staff_proposal.target_quality,
          expiresWeek: state.market.staff_proposal.expires_week ?? null
        }
        : null,
      custom: state.market.custom_offer
        ? {
          id: state.market.custom_offer.id,
          scale: state.market.custom_offer.scale,
          durationWeeks: state.market.custom_offer.duration_weeks,
          totalWork: state.market.custom_offer.total_work,
          budget: state.market.custom_offer.contract_budget,
          targetQuality: state.market.custom_offer.target_quality,
          allowedModes: state.market.custom_offer.allowed_modes ?? [],
          committeeCandidates: state.market.custom_offer.committee_candidates ?? []
        }
        : null
    },
    suppliers: state.suppliers.map((supplier) => ({
      id: supplier.id, name: supplier.name, specialties: supplier.specialties ?? [],
      capacity: supplier.capacity_per_week, quality: supplier.quality,
      reliability: supplier.reliability, price: supplier.price_per_unit
    })),
    contracts: state.contracts.filter((contract) => contract.status === 'active').map((contract) => ({
      id: contract.id, supplier_id: contract.supplier_id, item_id: contract.item_id,
      weekly_cap: contract.weekly_cap, work_total: contract.work_total, work_done: contract.work_done
    })),
    recruitment: [
      ...state.recruitment.pool.map((entry) => ({
        id: entry.staff.id, name: entry.staff.name, role: entry.staff.role,
        abilities: entry.staff.abilities, potential: entry.staff.potential,
        salary: entry.staff.weekly_salary,
        signingFee: entry.staff.signing_fee, origin: entry.origin, expiresWeek: entry.expires_week
      })),
      // 内容人物卡是独立供给源（议题 #234），与常规 6 槽物理分离；不合并进来策略就永远看不到新卡。
      ...(state.recruitment.content_candidates ?? []).map((entry) => ({
        id: entry.staff.id, name: entry.staff.name, role: entry.staff.role,
        abilities: entry.staff.abilities, potential: entry.staff.potential,
        salary: entry.staff.weekly_salary,
        signingFee: entry.staff.signing_fee, origin: entry.origin, expiresWeek: entry.expires_week
      }))
    ],
    temporary: state.temporary_candidates.map((entry) => ({
      id: entry.staff.id, role: entry.staff.role, abilities: entry.staff.abilities,
      potential: entry.staff.potential, salary: entry.staff.weekly_salary
    })),
    works: state.works.map((work) => {
      const total = sumItems(work)
      return {
        id: work.id, title: work.offer?.name ?? work.id, mode: work.mode, status: work.status,
        openedWeek: work.opened_week, deadlineWeek: work.deadline_week, supervisor: work.supervisor_staff_id,
        extensionUsed: Boolean(work.extension?.used), extensionWeeks: work.extension?.weeks ?? 0,
        tvPurchased: Boolean(work.tv_service?.purchased),
        committeeHasTv: committeeHasTvPartner(state, work.committee_id),
        totalWork: total.total, doneWork: total.done, gates: total.gates, gatesDone: total.gatesDone,
        scale: work.offer?.scale ?? null, targetQuality: work.offer?.target_quality ?? null,
        teamSize: state.staff.filter((member) => member.assignment_work_id === work.id).length,
        plan: work.plan,
        // 工序级视图：assign_work_item 需要 item.id 与能力/进度；只暴露决策需要的字段。
        items: (() => {
          const rows = work.common.items.map((item) => ({ ...item, stage: 'common' }))
          for (const [epIndex, episode] of work.episodes.entries()) {
            for (const stage of episode.stages) {
              for (const item of stage.items) rows.push({ ...item, stage: stage.key, episode: epIndex })
            }
          }
          return rows.map((item) => ({
            id: item.id, key: item.key, stage: item.stage, episode: item.episode ?? null,
            ability: item.ability, secondary: item.secondary_ability ?? null,
            workDone: item.work_done, workTotal: item.work_total,
            deliverAt: item.deliver_at, isGate: item.is_gate,
            weight: item.quality_weight_permille ?? 0,
            deps: item.deps ?? [], contributors: item.contributors ?? [],
            coreAesthetic: item.core_aesthetic ?? false
          }))
        })()
      }
    }),
    events: state.events.pending.map((pending) => ({
      eventId: pending.event_id, workId: pending.work_id, name: pending.name, description: pending.description,
      scope: pending.scope, triggeredWeek: pending.triggered_week, expiresWeek: pending.expires_week ?? null,
      escalated: pending.escalated, viewed: pending.viewed,
      options: pending.options.map((option) => ({
        id: option.id, label: option.label, kind: option.kind, cost: option.cost,
        riskHint: option.risk_hint, effects: option.effects
      }))
    })),
    preview: null
  }
  if (preview) {
    const result = engine.call('preview_next_week', { state })
    if (!result.error) {
      view.preview = {
        week: result.week, nextWeek: result.next_week, cash: result.cash,
        works: result.works.map((work) => ({
          workId: work.work_id, remainingWeeks: work.outsourcing?.remaining_weeks ?? null,
          gapTotal: work.outsourcing?.gap_total ?? 0, outsourceItems: work.outsourcing?.items ?? [],
          releasable: work.releasable ?? [], teamCapacityPermille: work.team_capacity_permille
        })),
        staffFatigue: result.staff_fatigue
      }
    }
  }
  return view
}

// ---------------------------------------------------------------- 不变量

export function checkInvariants(state, previousWeek) {
  const issues = []
  const ledger = state.finance.entries.reduce((acc, entry) => acc + entry.amount, 0)
  if (state.finance.opening_funds + ledger !== state.finance.balance) issues.push('ledger_identity')
  if (state.company.status === 'running' && state.finance.balance < 0) issues.push('negative_cash')
  if (previousWeek !== undefined && state.company.week < previousWeek) issues.push('week_regression')
  if (state.company.week > 520) issues.push('week_over_limit')

  const works = new Map(state.works.map((work) => [work.id, work]))
  const supervisors = new Set()
  for (const work of state.works) {
    if (work.status !== 'producing') continue
    if (!work.supervisor_staff_id) issues.push(`no_supervisor:${work.id}`)
    else if (supervisors.has(work.supervisor_staff_id)) issues.push(`dup_supervisor:${work.id}`)
    else supervisors.add(work.supervisor_staff_id)
    for (const item of [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]) {
      if (item.work_done < 0) issues.push(`negative_progress:${item.id}`)
      if (item.work_done > item.work_total) issues.push(`overflow_progress:${item.id}`)
    }
  }
  for (const member of state.staff) {
    if (member.assignment_work_id && !works.has(member.assignment_work_id)) issues.push(`dangling_assignment:${member.id}`)
  }
  for (const pending of state.events.pending) if (!works.has(pending.work_id)) issues.push(`dangling_event:${pending.work_id}`)
  for (const supplier of state.suppliers) {
    const reserved = state.contracts
      .filter((contract) => contract.status === 'active' && contract.supplier_id === supplier.id)
      .reduce((total, contract) => total + contract.weekly_cap, 0)
    if (reserved > supplier.capacity_per_week) issues.push(`supplier_overbooked:${supplier.id}`)
  }
  return issues
}

// ---------------------------------------------------------------- 周事实

export function assembleFact({ week, report, state, actions, rejects, outHash, offerFates, issues, extraSettlements = [], started = [] }) {
  const external = new Map()
  for (const contract of report.outsourcing ?? []) {
    external.set(contract.item_id, (external.get(contract.item_id) ?? 0) + (contract.points ?? 0))
  }
  const changes = []
  for (const work of report.works ?? []) {
    for (const item of work.items ?? []) {
      const ext = external.get(item.item_id) ?? 0
      changes.push({ item_id: item.item_id, points: item.points, inhouse_points: item.points - ext, external_points: ext })
    }
  }
  const stages = []
  for (const work of state.works) {
    if (work.status !== 'producing') continue
    for (const episode of work.episodes) {
      for (const stage of episode.stages) {
        let done = 0
        let total = 0
        for (const item of stage.items) {
          done += Math.min(item.work_done, item.work_total)
          total += item.work_total
        }
        if (total > 0 && done < total) stages.push([work.id, episode.index, stage.key, done, total])
      }
    }
  }
  return {
    week,
    funds: {
      delta: report.funds?.delta ?? 0,
      balance: report.funds?.balance ?? state.finance.balance,
      costs: report.funds?.costs ?? {}
    },
    works: (report.works ?? []).map((work) => ({
      work_id: work.work_id, points: work.total_points, quality_mean: work.quality?.mean ?? null
    })),
    item_changes: changes,
    stages,
    staff: (report.staff ?? []).map((member) => ({
      staff_id: member.staff_id, produced: member.produced, fatigue: member.fatigue, morale: member.morale,
      employment: state.staff.find((entry) => entry.id === member.staff_id)?.employment ?? null
    })),
    outsourcing: (report.outsourcing ?? []).map((contract) => ({
      contract_id: contract.contract_id, item_id: contract.item_id, result: contract.result, points: contract.points
    })),
    // 结算回执补上规模与 Q_min：否则复盘时只有"质量 57"却不知道这是 TV 的 65 线还是短片的 55 线。
    settlements: [...(report.settlements ?? []), ...extraSettlements].map((settlement) => {
      const known = scaleMemo.get(settlement.work_id) ?? {}
      return {
        work_id: settlement.work_id, end_reason: settlement.end_reason, rating: settlement.rating ?? null,
        q_final_milli: settlement.q_final_milli ?? null, penalty: settlement.penalty ?? 0,
        penalty_waived: settlement.penalty_waived ?? 0,
        mode: known.mode ?? null, budget: known.budget ?? null,
        company_received: settlement.company_received ?? null,
        contract_refund: settlement.contract_refund ?? null,
        investor_share: settlement.investor_share ?? null,
        net_received: settlement.net_received ?? null,
        commercial_revenue: settlement.commercial_revenue ?? null,
        scale: known.scale ?? null, targetQuality: known.targetQuality ?? null
      }
    }),
    events: {
      drawn: report.events?.count ?? 0,
      expired: (report.events?.expired ?? []).map((entry) => ({ work_id: entry.work_id, event_id: entry.event_id, automatic: entry.automatic }))
    },
    offers: offerFates ?? [],
    started,
    actions,
    rejects,
    issues: issues ?? [],
    out_hash: outHash
  }
}

// ---------------------------------------------------------------- 一周

export function runWeek({ engine, policy, state, gate, week, previousRejects = [] }) {
  let current = state
  const actions = []
  const rejects = []
  const notes = {}

  // 1. 事件：先查看（否则推进被拒），再交给策略裁决。
  const eventObs = observe(current, engine)
  for (const pending of [...current.events.pending]) {
    // resolve_event 本身就会清掉 pending，所以只有"打算放着等它到期"时才需要先 view：
    // 未查看事件会阻塞 advance_week，已查看未处理不会。
    const target = current.events.pending.find((entry) => entry.event_id === pending.event_id && entry.work_id === pending.work_id)
    const choice = policy.chooseEvent(target, eventObs)
    if (!choice) {
      if (!pending.viewed) {
        const viewed = engine.call('view_event', { state: current, work_id: pending.work_id, event_id: pending.event_id })
        actions.push({ cmd: 'view_event', reason: 'event_wait_expiry', ok: !viewed.error, code: viewed.error?.code ?? null, ms: Number((viewed.__ms ?? 0).toFixed(2)) })
        if (!viewed.error) current = viewed.state
        else rejects.push({ cmd: 'view_event', code: viewed.error.code })
      }
      continue
    }
    let resolved = null
    let lastError = null
    for (const optionId of choice.optionIds) {
      const result = engine.call('resolve_event', { state: current, work_id: pending.work_id, event_id: pending.event_id, option_id: optionId })
      actions.push({ cmd: 'resolve_event', reason: choice.reason, ok: !result.error, code: result.error?.code ?? null, option: optionId, ms: Number((result.__ms ?? 0).toFixed(2)) })
      if (!result.error) { resolved = result.state; notes.event = { eventId: pending.event_id, optionId }; break }
      lastError = result.error
    }
    if (resolved) current = resolved
    else if (lastError) {
      rejects.push({ cmd: 'resolve_event', eventId: pending.event_id, code: lastError.code })
      // 全部选项都不可执行时必须先"看一眼"：未查看事件会阻塞 advance_week（INV-23），
      // 三开一周内同时压两条事件、两条都解不掉时，推进会被直接卡死
      // （2026-12-12 run 48985093170 的 Scenario 22：第 93 周 INVALID_PHASE「存在 2 条未查看事件」）。
      if (!pending.viewed) {
        const viewed = engine.call('view_event', { state: current, work_id: pending.work_id, event_id: pending.event_id })
        actions.push({ cmd: 'view_event', reason: 'event_unresolvable', ok: !viewed.error, code: viewed.error?.code ?? null, ms: Number((viewed.__ms ?? 0).toFixed(2)) })
        if (!viewed.error) current = viewed.state
        else rejects.push({ cmd: 'view_event', code: viewed.error.code })
      }
    }
  }

  // 2. 承诺：雇人 / 扩建 / 开工。
  const commitObs = observe(current, engine)
  const commit = policy.planCommit
    ? policy.planCommit({ week, state: current, obs: commitObs, engine, lastRejects: previousRejects })
    : (policy.plan ? policy.plan({ week, state: current, obs: commitObs, engine, lastRejects: previousRejects }) : { actions: [] })
  const commitRun = gate.runAll(current, commit.actions ?? [])
  current = commitRun.state
  actions.push(...commitRun.entries.map((entry) => ({ cmd: entry.cmd, reason: entry.reason, ok: entry.ok, code: entry.code, ms: entry.ms })))
  for (const entry of commitRun.entries) if (!entry.ok) rejects.push({ cmd: entry.cmd, code: entry.code, message: entry.message, reason: entry.reason, target: entry.target })

  // 命运必须按实际执行结果回填：策略"打算开工"不等于"开工成功"，
  // 否则 offers_started 会被失败尝试灌水，漏斗和转化率全部失真。
  let fates = (commit.fates ?? []).map((fate) => {
    if (fate.fate !== 'started') return fate
    const entry = commitRun.entries.find((item) => item.cmd === 'start_work' && item.target === fate.slot_id)
    if (!entry) return { ...fate, fate: 'rejected', reason: 'not_executed' }
    return entry.ok ? fate : { ...fate, fate: 'rejected', reason: entry.code ?? 'start_failed' }
  })

  // 开工的企划规格必须进事实：只有 offer_id 的话，"为什么这家公司总在拍小活"根本查不出来。
  const started = current.works
    .filter((work) => !state.works.some((previous) => previous.id === work.id))
    .map((work) => ({
      work_id: work.id,
      name: work.offer?.name ?? null,
      scale: work.offer?.scale ?? null,
      blueprint_id: work.offer?.blueprint_id ?? null,
      budget: work.offer?.contract_budget ?? null,
      duration_weeks: work.offer?.duration_weeks ?? null,
      target_quality: work.offer?.target_quality ?? null
    }))

  // 3. 分配：派工 / 临时工 / 计划 / 外包。此时新项目已在状态里，派工不会再晚一周。
  if (policy.planAllocate) {
    const allocObs = observe(current, engine, { preview: policy.needsPreview !== 'never' })
    const allocate = policy.planAllocate({ week, state: current, obs: allocObs, engine, lastRejects: rejects })
    const allocRun = gate.runAll(current, allocate.actions ?? [])
    current = allocRun.state
    actions.push(...allocRun.entries.map((entry) => ({ cmd: entry.cmd, reason: entry.reason, ok: entry.ok, code: entry.code, ms: entry.ms })))
    for (const entry of allocRun.entries) if (!entry.ok) rejects.push({ cmd: entry.cmd, code: entry.code, message: entry.message, reason: entry.reason, target: entry.target })
    fates = [...fates, ...(allocate.fates ?? [])]
  }

  // 4. 推进（唯一推进点）。
  const advanced = engine.call('advance_week', { state: current })
  if (advanced.error) {
    const error = new Error(`advance_week 失败 week=${week}: ${advanced.error.code} ${advanced.error.message}`)
    error.code = advanced.error.code
    error.state = current
    throw error
  }
  current = advanced.state
  actions.push({ cmd: 'advance_week', reason: 'settle', ok: true, code: null, ms: Number((advanced.__ms ?? 0).toFixed(2)) })

  // 5. 收尾：交付 / 结束公司。
  const after = policy.afterAdvance
    ? policy.afterAdvance({ week: current.company.week, state: current, obs: observe(current, engine), engine })
    : { actions: [] }
  const extraSettlements = []
  if (after.actions?.length) {
    const afterRun = gate.runAll(current, after.actions)
    for (const entry of afterRun.entries) {
      if (entry.cmd === 'deliver_work' && entry.ok && entry.report?.work_id) extraSettlements.push(entry.report)
    }
    current = afterRun.state
    actions.push(...afterRun.entries.map((entry) => ({ cmd: entry.cmd, reason: entry.reason, ok: entry.ok, code: entry.code, ms: entry.ms })))
    for (const entry of afterRun.entries) if (!entry.ok) rejects.push({ cmd: entry.cmd, code: entry.code, reason: entry.reason, target: entry.target })
  }

  const issues = checkInvariants(current, week)
  const fact = assembleFact({
    week: current.company.week,
    report: advanced.report ?? {},
    state: current,
    actions,
    rejects,
    outHash: advanced.__hash ?? null,
    offerFates: fates,
    issues,
    extraSettlements,
    started
  })
  return { state: current, fact, notes, rejects }
}

/**
 * 终局前清空待处理事件。
 * end_company 要求 pending 为空；而部分卡片的某些选项在当前运行时不可执行，
 * 因此按「超时分支 → 首个可执行分支 → 全部选项」的顺序逐条尝试，最后才放弃。
 */
export function drainEvents({ engine, state }) {
  let current = state
  const tried = []
  for (const pending of [...current.events.pending]) {
    if (!pending.viewed) {
      const viewed = engine.call('view_event', { state: current, work_id: pending.work_id, event_id: pending.event_id })
      if (!viewed.error) current = viewed.state
    }
    const order = [
      pending.timeout_option_id,
      ...(pending.escalation?.timeout_option_id ? [pending.escalation.timeout_option_id] : []),
      ...pending.options.map((option) => option.id)
    ].filter((value, index, list) => Boolean(value) && list.indexOf(value) === index)
    let done = false
    for (const optionId of order) {
      const result = engine.call('resolve_event', { state: current, work_id: pending.work_id, event_id: pending.event_id, option_id: optionId })
      tried.push({ event_id: pending.event_id, option_id: optionId, ok: !result.error, code: result.error?.code ?? null })
      if (!result.error) { current = result.state; done = true; break }
    }
    if (!done) tried.push({ event_id: pending.event_id, unresolvable: true })
  }
  return { state: current, tried }
}

/** 终局收尾：清事件 → 关公司 → 结清在制项目 → 终局统计。 */
export function closeout({ engine, state, gate }) {
  let current = state
  const actions = []
  if (current.events.pending.length > 0) {
    const drained = drainEvents({ engine, state: current })
    current = drained.state
    actions.push({ cmd: 'drain_events', ok: current.events.pending.length === 0, tried: drained.tried })
  }
  if (current.company.status === 'running') {
    const ended = gate.run(current, { cmd: 'end_company', reason: 'policy_exit' })
    current = ended.state
    actions.push(ended.entry)
  }
  let guard = 0
  while (current.works.length > 0 && guard++ < 200) {
    const result = engine.call('finalize_delivery', { state: current, work_id: current.works[0].id })
    actions.push({ cmd: 'finalize_delivery', ok: !result.error, code: result.error?.code ?? null })
    if (result.error) break
    current = result.state
  }
  const final = engine.call('finalize_company', { state: current })
  if (!final.error) current = final.state
  return { state: current, result: final.error ? null : final.result, actions, error: final.error ?? null }
}
