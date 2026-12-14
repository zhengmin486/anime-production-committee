// SEP 策略层：子策略拼装 + 原型 × 水平 + 基线。
//
// 策略是纯决策函数：读 Observation，产出声明式动作，理由码必填。
// 除 policySeed 外不读任何随机源；不读未来数据；不改状态。
// 一周分两段：commit（不可逆承诺）→ allocate（在约束内分配）。

const WEEKLY_POINTS_PER_STAFF = 70 // kernel：1 人周 = 70 点，只用于可行性估算
const DELIVERY_BUFFER_WEEKS = 1 // 截止前必须留出主动交付的窗口

const FACILITY_COST = { 1: 24000000, 2: 48000000, 3: 85000000, 4: 135000000, 5: 210000000 }
// kernel.cpp:1224 weekly_operations_cost——运营费随设施等级跳涨，早中期升级后最容易低估现金消耗。
// 2026-12-11 修复：此前 weeklyFixedCost 写死 Lv0 的 200000，导致 #342 全操作正式模拟 3 组单开破产。
const FACILITY_MAINTENANCE = [200000, 350000, 550000, 850000, 1250000, 1750000, 2450000]
const CORE_CAPACITY = { 0: 4, 1: 8, 2: 12, 3: 16, 4: 20, 5: 24, 6: 30 }
const TEMP_THRESHOLDS = [100, 250, 600, 2000, 10000, 60000, 300000]
const TEMP_SEATS = [1, 1, 2, 2, 3, 3, 4, 4]

export const ARCHETYPES = {
  quality_first: {
    label: '口碑优先', concurrency: 1, preferModes: ['committee', 'contract'], committeePercent: 50,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: true, reserveWeeks: 6, facilityTarget: 2,
    hireBias: 'animation', deliveryRule: 'quality', scalePreference: null
  },
  volume_first: {
    label: '走量优先', concurrency: 2, preferModes: ['contract'], committeePercent: 10,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: false, reserveWeeks: 4, facilityTarget: 3,
    hireBias: 'animation', deliveryRule: 'early', scalePreference: null
  },
  cash_guard: {
    label: '现金保守', concurrency: 1, preferModes: ['contract'], committeePercent: 10,
    // 保守 ≠ 拒绝外包：实测完全不外包会让质量永远够不到 Q_min，声望归零（见 SEP 平衡审计）。
    outsourcing: 'gap_fill', overtime: 'never', polish: false, reserveWeeks: 10, facilityTarget: 1,
    hireBias: 'animation', deliveryRule: 'early', scalePreference: null
  },
  outsource_heavy: {
    label: '轻资产外包', concurrency: 2, preferModes: ['contract'], committeePercent: 10,
    outsourcing: 'aggressive', overtime: 'never', polish: false, reserveWeeks: 6, facilityTarget: 2,
    hireBias: 'direction', deliveryRule: 'early', scalePreference: null
  },
  committee_heavy: {
    label: '委员会路线', concurrency: 1, preferModes: ['committee', 'contract'], committeePercent: 100,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: false, reserveWeeks: 6, facilityTarget: 1,
    hireBias: 'animation', deliveryRule: 'balanced', scalePreference: null
  },
  generalist: {
    label: '均衡经营', concurrency: 2, preferModes: ['contract', 'committee'], committeePercent: 50,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: false, reserveWeeks: 8, facilityTarget: 2,
    hireBias: 'animation', deliveryRule: 'balanced', scalePreference: null
  },
  tv_specialist: {
    label: 'TV 大制作', concurrency: 1, preferModes: ['contract', 'committee'], committeePercent: 50,
    outsourcing: 'aggressive', overtime: 'onRisk', polish: false, reserveWeeks: 8, facilityTarget: 3,
    hireBias: 'coordination', deliveryRule: 'balanced', scalePreference: ['tv']
  },
  ova_specialist: {
    label: 'OVA 专精', concurrency: 2, preferModes: ['contract', 'committee'], committeePercent: 50,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: true, reserveWeeks: 6, facilityTarget: 2,
    hireBias: 'original_art', deliveryRule: 'quality', scalePreference: ['ova']
  },
  short_specialist: {
    label: '短片快周转', concurrency: 3, preferModes: ['contract'], committeePercent: 10,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: false, reserveWeeks: 4, facilityTarget: 2,
    hireBias: 'animation', deliveryRule: 'early', scalePreference: ['short']
  },
  staff_investor: {
    label: '人才投资', concurrency: 2, preferModes: ['contract'], committeePercent: 10,
    outsourcing: 'gap_fill', overtime: 'never', polish: false, reserveWeeks: 12, facilityTarget: 3,
    hireBias: 'animation', deliveryRule: 'balanced', scalePreference: null
  }
,
  // 满编+换人原型：2026-12-10 实验验证过设施上限与人员替换会改变质量上界，
  // 2026-12-11 随全操作覆盖一并进入正式策略目录（配合 M0 §14.21.1）。
  staff_max: {
    label: '满编精工', concurrency: 1, preferModes: ['committee', 'contract'], committeePercent: 50,
    outsourcing: 'gap_fill', overtime: 'onRisk', polish: true, reserveWeeks: 6, facilityTarget: 6,
    hireBias: 'animation', deliveryRule: 'quality', scalePreference: null
  }
}

export const LEVELS = {
  novice: { feasibility: false, usePreview: false, proactiveSupervisor: false, growRoster: false, hireTemps: false, facility: false, eventMode: 'first', rosterChurn: false, qualityGate: false },
  competent: { feasibility: true, usePreview: true, proactiveSupervisor: true, growRoster: true, hireTemps: false, facility: true, eventMode: 'cheap', rosterChurn: false, qualityGate: true },
  expert: { feasibility: true, usePreview: true, proactiveSupervisor: true, growRoster: true, hireTemps: true, facility: true, eventMode: 'expected', rosterChurn: true, qualityGate: true }
}

/** 事件选项可执行性（绑定当前运行时）。不可执行的分支不派发。 */
export const EVENT_EXECUTABLE = Object.freeze({
  accept: true, abandon: true, decline: true, overtime: true, outsource: false, extension: false
})

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const sum = (values) => values.reduce((a, b) => a + b, 0)
const producing = (obs) => obs.works.filter((work) => work.status === 'producing')

function weeklyFixedCost(obs) {
  const salaries = sum(obs.staff.filter((member) => member.employment === 'core').map((member) => member.salary))
  const maintenance = FACILITY_MAINTENANCE[obs.company.facilityLevel] ?? FACILITY_MAINTENANCE[0]
  return Math.max(400000, salaries + maintenance)
}

// 升级后每周固定支出（含新等级的维护费），用于升级前的现金储备闸门。
function weeklyFixedCostAfterUpgrade(obs) {
  const next = Math.min((obs.company.facilityLevel ?? 0) + 1, FACILITY_MAINTENANCE.length - 1)
  const salaries = sum(obs.staff.filter((member) => member.employment === 'core').map((member) => member.salary))
  return Math.max(400000, salaries + FACILITY_MAINTENANCE[next])
}

const REST_LOSS = 0.82 // 实测：每 12 周约 2 周全员强制休养，有效产能约为标称的 82%

function coreCapacity(obs) {
  const active = obs.staff.filter((member) => member.forcedRest === 0)
  return active.length * WEEKLY_POINTS_PER_STAFF * REST_LOSS
}

function tempSeats(reputation) {
  let index = 0
  while (index < TEMP_THRESHOLDS.length && reputation >= TEMP_THRESHOLDS[index]) index += 1
  return TEMP_SEATS[index]
}

const SUPERVISOR_TRANSFERABLE = ['作画', '脚本', '摄影', '音乐', '声优', '美术']

/** 与 kernel::composite_s_centi 同口径的前三/中二/末二加权，用于判断能不能转职。 */
function compositeS(abilities) {
  const sorted = Object.values(abilities ?? {}).sort((a, b) => b - a)
  if (sorted.length < 7) return 0
  return (sorted[0] + sorted[1] + sorted[2]) / 3 * 0.5 +
    (sorted[3] + sorted[4]) / 2 * 0.3 + (sorted[5] + sorted[6]) / 2 * 0.2
}

const ABILITY_DIMS = ['animation', 'coordination', 'direction', 'original_art', 'photography', 'planning', 'sound']

/**
 * 用「维度覆盖」给员工估值，而不是七维平均分。
 * 质量只认单项维度上的能力（一集里的分镜看演出、上色看作画），谈平均分会把专项 85 的人评成 47 分的杂工，
 * 于是招聘永远补不到真正的短板。这里算的是：换掉他之后，每个维度上队伍的最强值会掉多少。
 */
function coverageOf(roster, skipId = null) {
  const cover = new Map(ABILITY_DIMS.map((dim) => [dim, 0]))
  for (const member of roster) {
    if (skipId !== null && member.id === skipId) continue
    if (member.employment !== 'core') continue
    for (const dim of ABILITY_DIMS) {
      cover.set(dim, Math.max(cover.get(dim) ?? 0, member.abilities?.[dim] ?? 0))
    }
  }
  return cover
}

function coverageGain(candidate, cover) {
  let gain = 0
  for (const dim of ABILITY_DIMS) {
    const ability = candidate.abilities?.[dim] ?? 0
    const current = cover.get(dim) ?? 0
    if (ability > current) gain += ability - current
  }
  return gain
}

/** 队伍里最容易被替代的人：拿掉他后覆盖损失最小的那个（同分时优先当前能力最低者）。 */
function weakestMember(roster) {
  const base = coverageOf(roster)
  let worst = null
  for (const member of roster) {
    if (member.employment !== 'core') continue
    let loss = 0
    for (const dim of ABILITY_DIMS) {
      const own = member.abilities?.[dim] ?? 0
      if (own < (base.get(dim) ?? 0)) continue      // 不是这个维度的主力，拿掉不损失覆盖
      const rest = Math.max(...roster
        .filter((other) => other.id !== member.id && other.employment === 'core')
        .map((other) => other.abilities?.[dim] ?? 0), 0)
      loss += own - Math.min(own, rest)
    }
    if (worst === null || loss < worst.loss) worst = { member, loss }
  }
  return worst
}

function isSupervisorRole(role) {
  return role === '监督' || role === 'director' || role === 'animation_director' || role === 'production_manager'
}

// 与 kernel::can_supervise_project 同口径。多开路线按"这个 offer 现在有没有人能监督"选活，
// 否则每周撞同一个 INVALID_STATE，三开永远起不来。单开路线不启用这层过滤。
function canSuperviseOffer(member, offer) {
  if (!member || member.employment === 'temporary' || (member.forcedRest ?? 0) > 0) return false
  const scale = offer.scale ?? 'tv'
  if (!isSupervisorRole(member.role) && !(member.role === '演出' && (scale === 'short' || scale === 'ova'))) return false
  const typeIndex = scale === 'short' ? 0 : scale === 'ova' ? 1 : scale === 'movie' ? 3 : 2
  const workload = offer.workloadScalePermille ?? 1000
  const sizeIndex = workload < 900 ? 0 : workload <= 1100 ? 1 : 2
  const thresholds = [[25, 40, 50], [0, 45, 55], [45, 55, 65], [50, 62, 72]]
  const values = Object.values(member.abilities ?? {}).sort((a, b) => b - a)
  if (values.length !== 7 || values.some((value) => !Number.isInteger(value))) return false
  const centi = Math.floor(((values[0] + values[1] + values[2]) * 200 +
    (values[3] + values[4]) * 120 + (values[5] + values[6]) * 80) / 10)
  return centi >= thresholds[typeIndex][sizeIndex] * 100
}

/**
 * 可交付 ⇔ 每个单集的门槛项都达到 deliver_at（model.cpp:1097 Project::deliverable）。
 * 注意：只算 episode 内的 is_gate 项，公共制作层与普通工序不阻塞交付。
 * 判松了会早交、判紧了会拖到强制交付——这里必须和运行时逐字一致。
 */
function isDeliverable(work) {
  let anyGate = false
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) {
        if (!item.is_gate) continue
        anyGate = true
        if (item.work_done * 1000 < item.deliver_at * item.work_total) return false
      }
    }
  }
  return anyGate
}

export function createPolicy(spec) {
  const archetype = ARCHETYPES[spec.archetype]
  if (!archetype) throw new Error(`未知原型: ${spec.archetype}`)
  const level = LEVELS[spec.level]
  if (!level) throw new Error(`未知水平: ${spec.level}`)
  // 水平开关要并进 opts：feasibleFor 等辅助函数只拿得到 opts，拿不到 level。
  const opts = { ...archetype, ...(spec.overrides ?? {}), qualityGate: level.qualityGate }
  const applied = new Map()
  const memory = { supervisorNeeded: false, starts: 0, startBlockedUntil: 0, lastStartCode: null }
  // 自家实绩：按规模记下真实交出来的质量。Q_min 门槛只能靠自己的记录校准，
  // 用公式凭空估会系统性偏低（估 54，实际 58–62），于是把能做的活也挡在门外。
  const qualityByScale = new Map()
  const scaleByWork = new Map()
  memory.qualityByScale = qualityByScale
  opts.qualityOf = (scale) => {
    const samples = qualityByScale.get(scale)
    if (!samples || samples.length < 2) return null
    const sorted = [...samples].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
  }

  const policy = {
    id: `${spec.archetype}/${spec.level}`,
    version: spec.version ?? '1.0.0',
    archetype: spec.archetype,
    level: spec.level,
    // 预览是完整的状态往返（约 20–40ms），策略没用它就不要每周付这笔钱。
    needsPreview: 'never',
    memory,

    // M7 的第 260 周分叉对照要在同一周从同一份策略记忆重放。
    // 只快照可变记忆；决策函数与原型参数不变，随机原型仍由自己的 seed 决定。
    snapshot() {
      return { memory: structuredClone(memory), applied: [...applied.entries()] }
    },
    restore(snapshot) {
      const clone = structuredClone(snapshot.memory)
      const learned = clone.qualityByScale
      for (const key of Object.keys(memory)) delete memory[key]
      Object.assign(memory, clone)
      // qualityByScale 被 opts.qualityOf 闭包持有，只能原地替换内容，不能换引用。
      qualityByScale.clear()
      if (learned) for (const [key, values] of learned) qualityByScale.set(key, values)
      memory.qualityByScale = qualityByScale
      applied.clear()
      for (const [key, value] of snapshot.applied) applied.set(key, value)
    },

    chooseEvent(pending, obs) {
      if (!pending) return null
      const usable = (pending.options ?? []).filter((option) => EVENT_EXECUTABLE[option.kind] !== false)
      if (usable.length === 0) return null
      if (level.eventMode === 'first') return { optionIds: usable.map((option) => option.id), reason: 'event_first' }
      const budget = obs.finance.balance
      const scored = usable.map((option) => {
        const cost = option.cost ?? 0
        const moraleLoss = sum((option.effects ?? []).filter((e) => e.target === 'morale').map((e) => -Math.min(0, e.value)))
        const qualityLoss = sum((option.effects ?? []).filter((e) => e.target === 'quality').map((e) => -Math.min(0, e.value)))
        const affordable = cost <= budget * 0.08
        const score = level.eventMode === 'cheap'
          ? (affordable ? cost : cost * 8)
          : cost + moraleLoss * 40000 + qualityLoss * 200000 + (affordable ? 0 : (cost - budget * 0.08) * 4)
        return { option, score }
      }).sort((a, b) => a.score - b.score || a.option.id.localeCompare(b.option.id))
      return { optionIds: scored.map((entry) => entry.option.id), reason: `event_${level.eventMode}` }
    },

    // --- 承诺：不可逆、影响下周现金的动作 ---
    planCommit({ week, state, obs, lastRejects }) {
      const actions = []
      const fates = []
      const reserve = weeklyFixedCost(obs) * opts.reserveWeeks
      const live = producing(obs)

      // 开工被拒后不每周硬撞：记下原因，冷却 3 周；期间做补救（补监督）可立刻解封。
      const startReject = lastRejects.find((entry) => entry.cmd === 'start_work')
      if (startReject) {
        memory.lastStartCode = startReject.code
        memory.startBlockedUntil = Math.max(memory.startBlockedUntil, week + 3)
        if (startReject.code === 'INVALID_PHASE') memory.supervisorNeeded = true
      }
      const freeSupervisors = obs.staff.filter((member) => member.employment === 'core' &&
        isSupervisorRole(member.role) &&
        !producing(obs).some((work) => work.supervisor === member.id)).length
      const rosterSize = obs.staff.filter((member) => member.employment === 'core').length
      const rosterCap = CORE_CAPACITY[obs.company.facilityLevel] ?? 4
      if (level.proactiveSupervisor && freeSupervisors === 0 && rosterSize < rosterCap &&
          producing(obs).length < opts.concurrency) {
        const candidate = obs.recruitment.find((entry) => isSupervisorRole(entry.role))
        if (candidate && obs.finance.balance > weeklyFixedCost(obs) * opts.reserveWeeks) {
          actions.push({ cmd: 'hire_core', args: { staff_id: candidate.id }, reason: 'need_supervisor' })
          memory.startBlockedUntil = 0
          memory.supervisorNeeded = false
        }
      }
      if (memory.supervisorNeeded && level.proactiveSupervisor) {
        const candidate = obs.recruitment.find((entry) => isSupervisorRole(entry.role))
        if (candidate) {
          actions.push({ cmd: 'hire_core', args: { staff_id: candidate.id }, reason: 'fix_supervisor_gap' })
          memory.startBlockedUntil = 0
        } else if (obs.week >= (memory.transferBlockedUntil ?? 0)) {
          // 池里没有监督时，只能把综合 S 够线的员工转职（门槛 S≥60，开局通常只有已在任的监督够线）。
          const eligible = obs.staff
            .filter((member) => member.employment === 'core' && SUPERVISOR_TRANSFERABLE.includes(member.role) &&
              !producing(obs).some((work) => work.supervisor === member.id))
            .map((member) => ({ member, s: compositeS(member.abilities) }))
            .filter((entry) => entry.s >= 60)
            .sort((a, b) => b.s - a.s)[0]
          if (eligible) {
            actions.push({ cmd: 'change_staff_profession', args: { staff_id: eligible.member.id, profession: '监督' }, reason: 'supervisor_transfer' })
            memory.startBlockedUntil = 0
          } else {
            memory.transferBlockedUntil = obs.week + 8
          }
        }
        memory.supervisorNeeded = false
      }

      // 多开路线要按并发目标备齐监督。只等开工被拒才补一个，并发会永远卡在 1：
      // 每部作品占一名合格监督，3 开就需要 3 个空闲席位。单开路线不设 supervisorTarget，行为不变。
      const supervisorGoal = Math.min(opts.concurrency, opts.supervisorTarget ?? 0)
      if (level.proactiveSupervisor && supervisorGoal > 1) {
        const plannedSeats = actions.filter((action) => ['hire_core', 'change_staff_profession'].includes(action.cmd)).length
        const freeAfterPlanned = freeSupervisors + plannedSeats
        let missing = supervisorGoal - freeAfterPlanned
        if (missing > 0 && rosterSize + plannedSeats < rosterCap && producing(obs).length < opts.concurrency) {
          const known = new Set(actions.filter((action) => action.cmd === 'hire_core').map((action) => action.args.staff_id))
          const candidates = obs.recruitment
            .filter((entry) => isSupervisorRole(entry.role))
            .sort((a, b) => compositeS(b.abilities) - compositeS(a.abilities))
          for (const candidate of candidates) {
            if (missing <= 0) break
            if (known.has(candidate.id)) continue
            if (obs.finance.balance - (candidate.salary ?? 0) * 10 < weeklyFixedCost(obs) * opts.reserveWeeks) continue
            actions.push({ cmd: 'hire_core', args: { staff_id: candidate.id }, reason: 'fill_supervisor_seats' })
            known.add(candidate.id)
            missing--
          }
        }
      }

      if (level.facility && obs.company.facilityLevel >= 1 && obs.company.facilityLevel < opts.facilityTarget &&
          producing(obs).length > 0) {
        const cost = FACILITY_COST[obs.company.facilityLevel] ?? 0
        // 升级费的 1.5-2 倍不够：升级后维护费按等级跳涨（Lv0 200k → Lv6 2.45M），
        // 必须同时留够升级后 reserveWeeks 周的固定支出，否则现金流会被维护费逐步抽干到破产。
        // 2026-12-12 追加：储备要覆盖「在制作品剩余工期」而不是固定 6 周。注册剧场版/大档期后，
        // 单开会接 60+ 周的长活；此时把 55% 现金砸进 Lv4→5（1.35 亿）会让剩余现金撑不到交付
        // （seed 20261207 第 50 周升级后第 83 周破产，作品还差 34 周）。
        // 储备要覆盖到"下一笔回款"，而不是固定 6 周，也不是最长工期：
        // 用最近一部在制作品的到期周（多开时回款会陆续到，按最长工期卡会砍掉三开产能：
        // 实测三开交付 44→30、中止 7→15；只按单开算又会漏掉双开 —— 20261267 第 108 周破产）。
        const liveWeeks = producing(obs).length === 0
          ? 0
          : Math.min(...producing(obs).map((work) => Math.max(0, work.deadlineWeek - obs.week)))
        const runwayWeeks = Math.max(opts.reserveWeeks, liveWeeks + 2)
        const reserveAfterUpgrade = weeklyFixedCostAfterUpgrade(obs) * runwayWeeks
        if (cost > 0 && obs.finance.balance >= cost * (opts.fillCapacity ? 2.0 : 1.5) + reserveAfterUpgrade) {
          actions.push({ cmd: 'upgrade_facility_expansion', args: {}, reason: 'capacity_upgrade' })
          memory.startBlockedUntil = 0
        }
      }

      const core = obs.staff.filter((member) => member.employment === 'core').length
      const capacity = CORE_CAPACITY[obs.company.facilityLevel] ?? 4
      if (level.growRoster && obs.company.facilityLevel >= 1 &&
          obs.finance.balance > reserve + (opts.fillCapacity ? 60000000 : 12000000) &&
          obs.week >= (memory.rosterCheckAt ?? 0)) {
        memory.rosterCheckAt = obs.week + 3
        // 满编实验原型按编制上限招人；常规原型仍按并发度留余量。
        const wanted = opts.fillCapacity ? capacity : Math.min(capacity, opts.concurrency * 4 + 2)
        const cover = coverageOf(obs.staff)
        const ranked = [...obs.recruitment]
          .filter((entry) => entry.salary * 10 < obs.finance.balance - reserve)
          .map((entry) => ({ entry, gain: coverageGain(entry, cover) }))
          .sort((a, b) => b.gain - a.gain || a.entry.id.localeCompare(b.entry.id))
        const bestCandidate = ranked[0]
        if (core < wanted && bestCandidate) {
          actions.push({ cmd: 'hire_core', args: { staff_id: bestCandidate.entry.id }, reason: 'grow_roster' })
        } else if (bestCandidate && level.rosterChurn) {
          // 换血：名册填满就不再招人，等于永久锁死在开局那批人的维度覆盖上。
          // 监督席位单独处理：单开/稳健路线没有 supervisorTarget，此前把唯一监督当"最弱"换掉，
          // 之后每次 start_work 都撞 INV-27（"名册中无可用候选人"），空转到破产（seed 20261207 第 47 周）。
          // 现在只允许"以监督换监督"，且新人综合 S 必须更高——既保住开工前提，又不封死升级路径。
          const idleRoster = obs.staff.filter((member) => member.assignment === null &&
            !producing(obs).some((work) => work.supervisor === member.id))
          const weakest = weakestMember(idleRoster.filter((member) => !isSupervisorRole(member.role)))
          const supervisorSwap = idleRoster.filter(isSupervisorRole)
            .sort((a, b) => compositeS(a.abilities) - compositeS(b.abilities))[0]
          const betterSupervisor = supervisorSwap
            ? ranked.find((entry) => isSupervisorRole(entry.entry.staff.role) &&
              compositeS(entry.entry.staff.abilities) > compositeS(supervisorSwap.abilities))
            : null
          if (weakest && bestCandidate.gain > weakest.loss + (opts.fillCapacity ? 4 : 12)) {
            actions.push({ cmd: 'dismiss_staff', args: { staff_id: weakest.member.id }, reason: 'upgrade_roster' })
            actions.push({ cmd: 'hire_core', args: { staff_id: bestCandidate.entry.id }, reason: 'upgrade_roster' })
          } else if (supervisorSwap && betterSupervisor) {
            actions.push({ cmd: 'dismiss_staff', args: { staff_id: supervisorSwap.id }, reason: 'upgrade_supervisor' })
            actions.push({ cmd: 'hire_core', args: { staff_id: betterSupervisor.entry.id }, reason: 'upgrade_supervisor' })
          }
        }
      }

      // --- 定金锁单：并发已满时，把即将过期的好企划锁 2 周，等手上这部交付后再接 ---
      const slotFreesSoon = obs.works.some((work) => work.status === 'producing' &&
        work.deadlineWeek - obs.week <= 2 && work.doneWork / Math.max(1, work.totalWork) > 0.9)
      if (level.feasibility && live.length >= opts.concurrency && slotFreesSoon) {
        const expiring = obs.market
          .filter((offer) => offer.expiresWeek !== null && offer.expiresWeek - obs.week <= 1 && !offer.lockUsed)
          .filter((offer) => obs.company.reputation >= offer.minReputation)
          .sort((a, b) => b.budget - a.budget)[0]
        if (expiring && expiring.depositAmount <= obs.finance.balance * 0.1) {
          actions.push({ cmd: 'lock_offer', args: { offer_id: expiring.id }, reason: 'hold_for_slot' })
        }
      }

      // --- 提案：原创/员工提案是玩家每周的常规决策，不是可选装饰 ---
      // 现实约束：原创草稿预算只有 60–300 万（draft_budget），远低于制作成本，
      // 所以只有在现金充裕、且原型愿意为 IP 付费时才采纳；其余情况宁可退回。
      // 原创利润很差（草稿预算 60–300 万，12–32 周，成本远高于预算），
      // 只有在现金极充裕、且原型本来就吃口碑时才当 IP 投资做；否则退回。
      // 原创草稿还有声望门槛（kDraftMinReputation），声望不够时连草案都建不了。
      const canDraft = obs.company.reputation >= 120 // kDraftMinReputation
      const wantsOriginal = canDraft && opts.deliveryRule === 'quality' && obs.finance.balance > 200_000_000
      const draftFree = !obs.proposals?.custom
      if (obs.proposals?.external) {
        const proposal = obs.proposals.external
        const affordable = proposal.deposit <= obs.finance.balance * 0.05
        if (wantsOriginal && level.feasibility && affordable && draftFree && live.length < opts.concurrency) {
          actions.push({ cmd: 'adopt_proposal', args: {}, reason: 'ip_investment' })
          memory.pendingDraft = proposal.id
        } else if (obs.week - (memory.proposalSeenWeek ?? obs.week) >= 2) {
          actions.push({ cmd: 'reject_proposal', args: {}, reason: 'original_not_worth_it' })
        }
        memory.proposalSeenWeek = obs.week
      }
      if (obs.proposals?.staff && level.feasibility) {
        const proposal = obs.proposals.staff
        const worthIt = wantsOriginal && (proposal.budget ?? 0) > 0
        actions.push({
          cmd: 'review_staff_proposal',
          args: { action: worthIt ? 'adopt' : 'reject' },
          reason: worthIt ? 'staff_proposal_adopt' : 'staff_proposal_reject'
        })
      }
      // 自主原创：没有任何提案时也能自己立项（草稿槽空 + 现金极充裕 + 吃口碑原型）。
      if (wantsOriginal && level.feasibility && draftFree && !obs.proposals?.external &&
          obs.finance.balance > 300_000_000 && live.length < opts.concurrency && obs.week % 40 === 0) {
        actions.push({
          cmd: 'create_custom_offer',
          args: { name: `原创企划 ${obs.week}`, source: 'original', scale: 'ova', style: 'normal' },
          reason: 'original_slate'
        })
      }

      // 采纳后草稿槽里有一份企划，当周就能开工（预算已按 DEC-PROD-006 现算）。
      if (obs.proposals?.custom && memory.pendingDraft === obs.proposals.custom.id && live.length < opts.concurrency) {
        const mode = (obs.proposals.custom.allowedModes ?? []).includes('contract') ? 'contract' : 'committee'
        const args = { offer_id: obs.proposals.custom.id, mode }
        if (mode === 'committee') {
          args.percent = Math.min(50, opts.committeePercent)
          args.committee_partner_ids = (obs.proposals.custom.committeeCandidates ?? []).slice(0, 2)
        }
        actions.push({ cmd: 'start_work', args, reason: 'original_start' })
        memory.pendingDraft = null
      }

      // --- 止损：明显做不完且进度不到一半时，中止比拖到强制交付便宜（罚 15% 而非 30%+声望） ---
      if (level.feasibility) {
        for (const work of obs.works) {
          if (work.status !== 'producing') continue
          const weeksLeft = work.deadlineWeek - obs.week
          const remaining = work.totalWork - work.doneWork
          if (remaining <= 0 || weeksLeft > 6) continue
          const capacity = Math.max(1, work.teamSize) * WEEKLY_POINTS_PER_STAFF * REST_LOSS
          const projectedFinish = remaining / capacity
          const hopeless = projectedFinish > weeksLeft + 4 && work.doneWork / Math.max(1, work.totalWork) < 0.5
          if (hopeless) actions.push({ cmd: 'abort_work', args: { work_id: work.id }, reason: 'stop_loss' })
        }
      }

      // --- 监督交接：现任监督在强制休养时，换一名合格替补，否则整个项目停摆 ---
      if (level.proactiveSupervisor) {
        for (const work of obs.works) {
          if (work.status !== 'producing' || !work.supervisor) continue
          const current = obs.staff.find((member) => member.id === work.supervisor)
          if (!current || current.forcedRest === 0) continue
          const substitute = obs.staff.find((member) => member.employment === 'core' && member.forcedRest === 0 &&
            isSupervisorRole(member.role) && member.id !== work.supervisor &&
            !obs.works.some((other) => other.status === 'producing' && other.supervisor === member.id))
          if (substitute) {
            actions.push({ cmd: 'appoint_supervisor', args: { work_id: work.id, staff_id: substitute.id }, reason: 'supervisor_sick_leave' })
          }
        }
      }

      // --- 电视服务：委员会项目且委员会里没有电视台伙伴时才有意义 ---
      if (level.feasibility) {
        for (const work of obs.works) {
          if (work.status !== 'producing' || work.mode !== 'committee') continue
          if (work.tvPurchased) continue
          if (work.committeeHasTv) continue
          if (obs.finance.balance < reserve * 2) continue
          actions.push({ cmd: 'buy_tv_service', args: { work_id: work.id }, reason: 'tv_channel' })
        }
      }

      // 延期申请：只有委员会项目能买（承制返回 MODE_NOT_ALLOWED），25 万换 4 周。
      // 明显要逾期时，这是最划算的一次性止损——强制交付要扣 30% 预算外加约 960 声望。
      if (level.feasibility) {
        for (const work of obs.works) {
          if (work.status !== 'producing' || work.mode !== 'committee' || work.extensionUsed) continue
          const weeksLeft = Math.max(0, work.deadlineWeek - obs.week)
          if (weeksLeft > 5) continue
          const remaining = work.totalWork - work.doneWork
          if (remaining <= 0) continue
          const capacity = Math.max(1, work.teamSize) * WEEKLY_POINTS_PER_STAFF * REST_LOSS
          const willMiss = remaining / Math.max(1, weeksLeft - DELIVERY_BUFFER_WEEKS) > capacity * 0.9
          if (!willMiss) continue
          if (obs.finance.balance < 250000 + reserve) continue
          actions.push({ cmd: 'request_extension', args: { work_id: work.id }, reason: 'avoid_forced_delivery' })
        }
      }

      // --- 裁员：现金吃紧且有人长期闲置时，先砍固定成本 ---
      if (level.growRoster && obs.finance.balance < reserve * 0.8) {
        // 空闲监督是下一部作品的开工前提，任何路线都不能在薪资裁剪里裁掉，
        // 否则 start_work 会撞 INV-27 并永远空转（此前只在 supervisorTarget>1 时保护，单开未覆盖）。
        const idle = obs.staff.filter((member) => member.employment === 'core' &&
          member.assignment === null && !producing(obs).some((work) => work.supervisor === member.id) &&
          !isSupervisorRole(member.role))
        if (idle.length > 2) {
          const victim = idle.sort((a, b) => a.abilities.animation - b.abilities.animation)[0]
          actions.push({ cmd: 'dismiss_staff', args: { staff_id: victim.id }, reason: 'payroll_cut' })
        }
      }

      const pendingStart = actions.some((action) => action.cmd === 'start_work')
      // 并发受编制与监督双重约束：4 个人三开等于每部只有 1.3 人，必然全逾期。
      const crewCap = Math.max(1, Math.floor(obs.staff.filter((member) => member.employment === 'core').length / 2))
      const desiredConcurrency = Math.min(opts.concurrency, crewCap)
      const targetConcurrency = Math.min(desiredConcurrency, live.length + freeSupervisors)
      const blocked = week < memory.startBlockedUntil
      if (live.length < targetConcurrency && !pendingStart && !blocked) {
        // lastStartWeek 只在真正开工时更新（下方 start_work 分支）；
        // 每周刷新会让"长期没活就放宽规模/可行性"的兜底永远不触发。
        const idleWeeks = week - (memory.lastStartWeek ?? 0)
        const relaxScale = idleWeeks >= 6
        const plannedBusy = new Set(actions
          .filter((action) => action.cmd === 'appoint_supervisor')
          .map((action) => action.args.staff_id))
        const choice = pickOffer(obs, opts, level, reserve, relaxScale, memory, plannedBusy)
        if (choice) {
          const args = { offer_id: choice.offer.id, mode: choice.mode }
          if (choice.mode === 'committee') {
            args.percent = choice.percent
            args.committee_partner_ids = choice.partnerIds
          }
          actions.push({ cmd: 'start_work', args, reason: `start_${choice.reason}` })
          memory.starts += 1
          memory.lastStartWeek = week
          fates.push({ slot_id: choice.offer.id, fate: 'started', mode: choice.mode, reason: choice.reason })
          for (const other of obs.market) {
            if (other.id !== choice.offer.id) fates.push({ slot_id: other.id, fate: 'skipped', reason: 'concurrency_full' })
          }
        } else {
          for (const offer of obs.market) fates.push({ slot_id: offer.id, fate: 'skipped', reason: 'no_feasible_offer' })
        }
      } else if (!pendingStart) {
        for (const offer of obs.market) fates.push({ slot_id: offer.id, fate: 'skipped', reason: 'concurrency_full' })
      }

      for (const work of obs.works) {
        if (work.scale) scaleByWork.set(work.id, work.scale)
      }
      for (const settlement of obs.settlements ?? []) {
        const scale = scaleByWork.get(settlement.work_id)
        if (!scale || !Number.isFinite(settlement.q_final_milli)) continue
        const samples = qualityByScale.get(scale) ?? []
        samples.push(settlement.q_final_milli / 1000)
        qualityByScale.set(scale, samples.slice(-8))
        scaleByWork.delete(settlement.work_id)
      }

      return { actions, fates }
    },

    // --- 分配：在已承诺的约束内派工与设定计划 ---
    planAllocate({ week, state, obs }) {
      const actions = []
      const targets = producing(obs).map((work) => ({
        id: work.id,
        ratio: work.totalWork > 0 ? work.doneWork / work.totalWork : 0,
        team: work.teamSize,
        weeksLeft: Math.max(1, work.deadlineWeek - obs.week),
        remaining: work.totalWork - work.doneWork
      }))

      if (targets.length > 0) {
        // 多开路线要留空闲监督给下一部作品：监督被派去当普通工序后，
        // 引擎的 INV-27 不再认它是新项目的合格候选人，并发度就永远上不去。
        const idle = obs.staff.filter((member) => member.assignment === null && member.forcedRest === 0 &&
          !(opts.supervisorTarget > 1 && isSupervisorRole(member.role)))
        for (const member of idle) {
          const target = [...targets].sort((a, b) => a.ratio - b.ratio || a.team - b.team || a.id.localeCompare(b.id))[0]
          if (!target) break
          actions.push({ cmd: 'assign_staff', args: { staff_id: member.id, work_id: target.id }, reason: 'staff_idle' })
          target.team += 1
        }

        // 满编精工实验：把每个维度最强的核心员工锁到对应能力的关键工序。
        // 只锁还没做完、依赖已满足、且有权重的高价值项；每人至多一条锁（引擎保证）。
        if (opts.itemLocks) {
          const roster = obs.staff.filter((member) => member.employment === 'core' && member.forcedRest === 0 &&
            member.assignment !== null && producing(obs).some((work) => work.id === member.assignment))
          for (const work of obs.works) {
            if (work.status !== 'producing' || !Array.isArray(work.items)) continue
            const assigned = new Set(obs.staff.filter((m) => m.assignment === work.id).map((m) => m.id))
            if (assigned.size === 0) continue
            const doneIds = new Set(assigned)
            const pool = roster.filter((m) => doneIds.has(m.id))
            const pending = work.items
              .filter((item) => item.workDone * 1000 < item.deliverAt * item.workTotal && item.weight > 0)
              .sort((a, b) => (b.isGate - a.isGate) || (b.weight - a.weight) || a.id.localeCompare(b.id))
            for (const item of pending.slice(0, 6)) {
              const best = [...pool].sort((a, b) =>
                (b.abilities?.[item.ability] ?? 0) - (a.abilities?.[item.ability] ?? 0) || a.id.localeCompare(b.id))[0]
              if (!best) break
              const value = best.abilities?.[item.ability] ?? 0
              if (value < 70) continue
              actions.push({
                cmd: 'assign_work_item',
                args: { staff_id: best.id, item_id: item.id },
                reason: `item_lock_${item.ability}`
              })
              pool.splice(pool.indexOf(best), 1)
            }
          }
        }

        if (level.hireTemps) {
          const temps = obs.staff.filter((member) => member.employment === 'temporary').length
          const seats = tempSeats(obs.company.reputation)
          // 触发线从 0.9 收到 0.85：等"明显不够"再补人，往往已经错过交付窗口。
          const shortHanded = targets.some((target) =>
            target.remaining / Math.max(1, target.weeksLeft - DELIVERY_BUFFER_WEEKS) >
            target.team * WEEKLY_POINTS_PER_STAFF * REST_LOSS * 0.85)
          if (temps < seats && shortHanded) {
            const candidate = [...obs.temporary]
              .sort((a, b) => (b.abilities[opts.hireBias] ?? 0) - (a.abilities[opts.hireBias] ?? 0) || a.id.localeCompare(b.id))[0]
            if (candidate) {
              const work = [...targets].sort((a, b) => a.ratio - b.ratio)[0]
              actions.push({ cmd: 'hire_temporary', args: { work_id: work.id, candidate_id: candidate.id }, reason: 'temp_capacity' })
            }
          }
        }
      }

      // 外包：先签合同，再设计划（计划里的 outsourcing 只负责"自动补缺口"那一层）。
      actions.push(...planOutsource({ state, obs, level, opts, perWeek: opts.signingPerWeek ?? 3 }))

      // 计划：只在需要变化时下发（每次 set_work_plan 都是一次全量状态往返）。
      const reserve = weeklyFixedCost(obs) * opts.reserveWeeks
      for (const work of state.works) {
        if (work.status !== 'producing') continue
        const desired = desiredPlan(work, obs, opts, level, reserve)
        const digest = JSON.stringify(desired)
        if (applied.get(work.id) === digest) continue
        applied.set(work.id, digest)
        actions.push({ cmd: 'set_work_plan', args: { work_id: work.id, plan: desired }, reason: `plan_${desired.intensity}` })
      }

      return { actions, fates: [] }
    },

    afterAdvance({ state, obs }) {
      const actions = []
      const doneRatio = new Map((obs?.works ?? []).map((work) => [work.id, work.totalWork > 0 ? work.doneWork / work.totalWork : 1]))
      for (const work of state.works) {
        if (work.status !== 'producing' || !isDeliverable(work)) continue
        const done = doneRatio.get(work.id) ?? 1
        const weeksLeft = work.deadline_week - (obs?.week ?? state.company.week)
        // 门槛项齐了不等于该交：早交锁住 Lv.1，但没做完的工序会拉低质量。
        // 走量原型立刻交；质量原型等到 92% 或只剩 2 周再交。
        const waitForQuality = opts.deliveryRule === 'quality' && done < 0.92 && weeksLeft > 2
        if (waitForQuality) continue
        actions.push({ cmd: 'deliver_work', args: { work_id: work.id }, reason: waitForQuality ? 'gate_complete' : `deliver_${opts.deliveryRule}` })
      }
      return { actions }
    }
  }
  return policy
}


function allItemsOf(work) {
  const items = [...work.common.items]
  for (const episode of work.episodes) for (const stage of episode.stages) items.push(...stage.items)
  return items
}

/**
 * 主动买外包。运行时的 gap_fill/aggressive 只"补到配速"，签出来的是 4 点这种小单；
 * 真正的外包玩法是按项签满，把重活整段交出去。这里按剩余量签，供应商按质量优先。
 * 每周限签若干张，避免每张合同都是一次全量状态往返。
 */
function planOutsource({ state, obs, level, opts, perWeek = 3 }) {
  if (!level.feasibility) return []
  if (opts.outsourcing === 'none') return [] // 原型声明"不外包"就必须真的不签
  const actions = []
  const planned = new Map()
  const reserved = (supplierId) => (obs.contracts ?? [])
    .filter((contract) => contract.supplier_id === supplierId)
    .reduce((sum, contract) => sum + (contract.weekly_cap ?? 0), 0)
  const candidates = []
  for (const work of state.works) {
    if (work.status !== 'producing') continue
    const items = allItemsOf(work)
    const byId = new Map(items.map((item) => [item.id, item]))
    for (const item of items) {
      if (!item.outsourceable || item.is_gate) continue
      const remaining = item.work_total - item.work_done
      if (remaining <= 0) continue
      const outstanding = (obs.contracts ?? [])
        .filter((contract) => contract.item_id === item.id)
        .reduce((sum, contract) => sum + Math.max(0, (contract.work_total ?? 0) - (contract.work_done ?? 0)), 0)
      if (outstanding > 0) continue
      const ready = item.deps.every((dep) => {
        const dependency = byId.get(dep)
        return dependency && dependency.work_done * 1000 >= dependency.deliver_at * dependency.work_total
      })
      if (!ready) continue
      candidates.push({ work, item, remaining })
    }
  }
  candidates.sort((a, b) => b.remaining - a.remaining)
  for (const { work, item, remaining } of candidates.slice(0, perWeek)) {
    const suppliers = (obs.suppliers ?? [])
      .filter((supplier) => supplier.specialties.includes(item.ability))
      .map((supplier) => ({ supplier, free: supplier.capacity - reserved(supplier.id) - (planned.get(supplier.id) ?? 0) }))
      .filter((entry) => entry.free >= 20)
      .sort((a, b) => b.supplier.quality - a.supplier.quality || a.supplier.price - b.supplier.price)
    const pick = suppliers[0]
    if (!pick) continue
    const total = Math.min(remaining, pick.free)
    if (total <= 0) continue
    if (total * pick.supplier.price > state.finance.balance * 0.2) continue
    planned.set(pick.supplier.id, (planned.get(pick.supplier.id) ?? 0) + total)
    actions.push({
      cmd: 'sign_outsourcing',
      args: { work_id: work.id, item_id: item.id, supplier_id: pick.supplier.id, work_total: total, mode: 'normal' },
      reason: 'outsource_fill'
    })
  }
  return actions
}

// ---------------------------------------------------------------- 选择逻辑

function requiredPace(offer) {
  return offer.totalWork / Math.max(1, offer.durationWeeks)
}

/**
 * 可行性 = 必须由社内完成的那部分工作量，除以"这一个项目能分到的产能"。
 * 关键修正：产能要按并发度分摊，否则每个企划单独看都可行、合起来必然逾期。
 */
/**
 * 可行性 = 全片工作量 / 可用工期，且**必须留一周交付缓冲**。
 * 原因（已实测）：作品在截止周由周结算自动结算，不发放设施 Lv.1；只有在截止前
 * 主动 deliver_work 才发放。错过这个窗口等于永久锁在 4 人编制，属于系统性陷阱。
 */
/**
 * 可行性要同时看两条产能线：社内只能吃"不可外包"那部分，其余靠供应商。
 * 只按社内算会把 TV 判死——而 TV 正是靠外包做的（实测可外包 15200/25800 点）。
 */
function feasibleFor(offer, obs, opts, liveCount) {
  // 按"这部活最终会分到多少人"估算产能，而不是按"现在只有它一部"估算。
  // 三开在手上没活时会用全部 14 人算 pace，签下 60 周大档期后再开到 3 部，
  // 每部只剩 4-5 人 → 大量赶不上截止 → 止损中止 96 次、D 档 110 部、声望清零。
  // 至少按路线并发度预留席位（单开仍是 1，不受影响）。
  const plannedSlots = Math.max(1, liveCount + 1, opts.concurrency ?? 1)
  const perWork = coreCapacity(obs) / plannedSlots
  const weeks = Math.max(1, offer.durationWeeks - DELIVERY_BUFFER_WEEKS)
  const inHousePace = offer.nonOutsourceableWork / weeks
  const outsourcePace = Math.max(0, offer.totalWork - offer.nonOutsourceableWork) / weeks
  const outsourceCapacity = supplierCapacity(obs)
  const paceOk = opts.outsourcing === 'none'
    ? offer.totalWork / weeks <= perWork * 1.05
    : inHousePace <= perWork * 1.05 && outsourcePace <= outsourceCapacity * 0.8
  // 质量门槛：签一个自已做不到 Q_min 的活，等于领回一张未达标扣分单（声望 0 收益 + 5–10 点处罚），
  // 预算再高也是负期望。留 2 分余量给疲劳与协调抖动。
  const learned = opts.qualityOf ? opts.qualityOf(offer.scale) : null
  const qualityOk = !opts.qualityGate ||
    (learned === null ? offer.targetQuality <= expectedQuality(obs) + 6 : offer.targetQuality <= learned - 1)
  return { feasible: paceOk && qualityOk, paceOk, qualityOk, perWork, pace: offer.totalWork / weeks, inHousePace, outsourcePace }
}

/**
 * 预估本社当前能做到的质量。Q_min 是提案自带的验收线（55/58/60/62/65/68 随规模上升），
 * 质量只认单项维度能力，所以按「每个维度最强的那个人」估，再减掉返工与协调损耗的经验常数。
 */
function expectedQuality(obs) {
  const cover = coverageOf(obs.staff)
  const values = ABILITY_DIMS.map((dim) => cover.get(dim) ?? 0)
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return mean - 11
}

function supplierCapacity(obs) {
  return (obs.suppliers ?? []).reduce((sum, supplier) => sum + (supplier.capacity_per_week ?? 0), 0)
}

function pickOffer(obs, opts, level, reserve, relaxScale = false, memory = {}, plannedBusy = new Set()) {
  const candidates = []
  const liveCount = producing(obs).length
  // 同周先换监督会把替补占住；只看 obs 的旧在制席位会误判他仍空闲，开工撞 INV-27。
  const busy = new Set([...producing(obs).map((work) => work.supervisor), ...plannedBusy])
  const freeSupervisors = (obs.staff ?? []).filter((member) => member.employment === 'core' &&
    !busy.has(member.id) && !member.assignment)
  for (const offer of obs.market) {
    if (opts.supervisorTarget > 1 && !freeSupervisors.some((member) => canSuperviseOffer(member, offer))) continue
    if (obs.company.reputation < offer.minReputation) continue
    if (offer.expiresWeek !== null && offer.expiresWeek <= obs.week) continue
    if (!relaxScale && opts.scalePreference && !opts.scalePreference.includes(offer.scale)) continue
    const mode = chooseMode(offer, obs, opts, reserve)
    if (!mode) continue
    const estimate = feasibleFor(offer, obs, opts, liveCount)
    candidates.push({ offer, ...mode, ...estimate })
  }
  if (candidates.length === 0) return null
  // 做不到 Q_min 的活等于负期望（未达标 = 0 声望 + 5–10 点处罚，钱照给但声望账是净亏）。
  // 所以"齐全可行"的活没有时宁可空一周：每周都会刷新 8 个槽位，空转 3 周比签一张扣分单便宜。
  // 之前这里是"没有可行就按富余排序硬挑一个"，等于永远挑最贵的那张扣分单，这是本轮质量曲线被压住的直接原因。
  // 手上一个在制都没有时不设质量门槛：空转每周照付周薪与运营费，比签一张"可能未达标"的单更容易破产。
  // 门槛管的是"多个机会里挑哪个"，不是"没活干也不许接"。
  const usable = !level.feasibility || liveCount === 0
    ? candidates
    : candidates.filter((entry) => entry.feasible)
  const waitWeeks = obs.week - (memory.lastStartWeek ?? obs.week)
  if (level.feasibility && usable.length === 0 && waitWeeks < 3) return null
  const pool = usable.length > 0 ? usable : [...candidates].sort((a, b) => (b.perWork - b.pace) - (a.perWork - a.pace))
  // 首作的目标不是最高单价，而是"稳妥拿到 Lv.1 扩建"：编制没扩起来之前，工期富余比预算更重要。
  if (obs.company.facilityLevel === 0) {
    pool.sort((a, b) => (b.perWork - b.pace) - (a.perWork - a.pace) || b.offer.budget - a.offer.budget)
  } else {
    pool.sort((a, b) => scoreOffer(b, opts, obs) - scoreOffer(a, opts, obs) || a.offer.id.localeCompare(b.offer.id))
  }
  const chosen = pool[0]
  return { offer: chosen.offer, mode: chosen.mode, percent: chosen.percent, partnerIds: chosen.partnerIds, reason: chosen.feasible ? 'feasible' : 'forced' }
}

function scoreOffer(entry, opts, obs) {
  const budgetPerWeek = entry.offer.budget / Math.max(1, entry.offer.durationWeeks)
  const slack = entry.perWork - entry.pace
  // 走量原型看单位周收入；单开原型还看目标质量，避免挑一个必然低分的企划。
  // 富余有价值，但不能压过单价：权重过高会把"大活"全部过滤掉，
  // 结果是一堆小活（单位利润低）。实测 20000 时专家利润比熟练低 17%。
  return opts.concurrency >= 2 ? budgetPerWeek + slack * 8000 : budgetPerWeek + slack * 5000 + entry.offer.targetQuality * 1000
}

function chooseMode(offer, obs, opts, reserve) {
  for (const mode of opts.preferModes) {
    if (!offer.allowedModes.includes(mode)) continue
    if (mode === 'contract') return { mode: 'contract', percent: 0, partnerIds: [] }
    const percent = opts.committeePercent
    const investment = Math.floor((offer.budget * 2 * percent) / 100)
    if (obs.finance.balance - investment < reserve) continue
    const partners = (offer.committeeCandidates ?? []).slice(0, 2)
    if (partners.length === 0) continue
    return { mode: 'committee', percent, partnerIds: partners }
  }
  if (offer.allowedModes.includes('contract')) return { mode: 'contract', percent: 0, partnerIds: [] }
  return null
}

function desiredPlan(work, obs, opts, level, reserve) {
  const plan = { ...work.plan }
  const items = [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
  const total = sum(items.map((item) => item.work_total))
  const done = sum(items.map((item) => Math.min(item.work_done, item.work_total)))
  const weeksLeft = Math.max(1, work.deadline_week - obs.week - DELIVERY_BUFFER_WEEKS)
  const pace = (total - done) / weeksLeft
  const finalPush = work.deadline_week - obs.week <= 2 + DELIVERY_BUFFER_WEEKS
  const team = Math.max(1, obs.staff.filter((member) => member.assignment === work.id).length)
  const capacity = team * WEEKLY_POINTS_PER_STAFF
  const behind = pace > capacity * 0.9
  const roster = obs.staff.filter((member) => member.employment === 'core' && member.forcedRest === 0)
  const maxFatigue = roster.length > 0 ? Math.max(...roster.map((member) => member.fatigue)) : 0
  const exhausted = maxFatigue >= 65
  const cashTight = obs.finance.balance < reserve * 1.5

  // 高强度会把疲劳推上去，随后强制休养让产能塌方：小队编制下加压是自毁。
  // 只有编制够大（能轮换）且疲劳仍低时才用 high。
  // 实测（.tmp 受控实验）：intensity 只进 weekly_production_cost，不改产能、不改质量。
  // low/standard/high 的周产出完全相同（270 点），成本 425k/437k/455k。
  // 因此理性玩法永远是 low；这里跟随事实，不假装它有效。
  plan.intensity = 'low'
  plan.focus = opts.polish ? 'quality' : (behind ? 'schedule' : 'quality')
  // 进度落后时升级外包档位：先把缺口补上，再谈成本。这是玩家最自然的补救动作。
  // 原型声明不外包就彻底不外包：冲刺阶段也不临时改口，否则"保守"这个身份不成立。
  plan.outsourcing = opts.outsourcing === 'none' ? 'none'
    : (finalPush ? 'aggressive' : (cashTight ? 'none' : (behind ? 'aggressive' : opts.outsourcing)))
  plan.overtime = finalPush || opts.overtime === 'always' ||
    (opts.overtime === 'onRisk' && level.feasibility && behind && !exhausted)
  plan.polish = Boolean(opts.polish && level.feasibility && done > total * 0.9)
  plan.auto_flow = true
  return plan
}

// ---------------------------------------------------------------- 基线

export function createIdlePolicy() {
  return {
    id: 'baseline/idle', version: '1.0.0', archetype: 'idle', level: 'novice', needsPreview: 'never',
    chooseEvent: (pending) => (pending?.options?.length ? { optionIds: pending.options.map((option) => option.id), reason: 'event_first' } : null),
    planCommit: () => ({ actions: [], fates: [] }),
    afterAdvance: () => ({ actions: [] })
  }
}

export function createRandomPolicy({ policySeed = 7 } = {}) {
  const rng = mulberry32(policySeed)
  const pick = (list) => list[Math.floor(rng() * list.length)]
  return {
    id: 'baseline/random_legal', version: '1.0.0', archetype: 'random', level: 'novice', needsPreview: 'never',
    chooseEvent: (pending) => (pending?.options?.length ? { optionIds: [pick(pending.options).id], reason: 'event_random' } : null),
    planCommit({ obs }) {
      const actions = []
      const live = producing(obs)
      const startable = obs.market.filter((offer) => offer.allowedModes.includes('contract'))
      if (live.length < 2 && startable.length > 0 && rng() < 0.4) {
        actions.push({ cmd: 'start_work', args: { offer_id: pick(startable).id, mode: 'contract' }, reason: 'random_start' })
      }
      return { actions, fates: [] }
    },
    planAllocate({ obs }) {
      const actions = []
      const live = producing(obs)
      if (live.length > 0) {
        for (const member of obs.staff.filter((entry) => entry.assignment === null && entry.forcedRest === 0)) {
          if (rng() < 0.5) actions.push({ cmd: 'assign_staff', args: { staff_id: member.id, work_id: pick(live).id }, reason: 'random_assign' })
        }
      }
      return { actions, fates: [] }
    },
    afterAdvance({ state }) {
      return {
        actions: state.works.filter((work) => work.status === 'producing' && isDeliverable(work))
          .map((work) => ({ cmd: 'deliver_work', args: { work_id: work.id }, reason: 'gate_complete' }))
      }
    }
  }
}

/** 旧 M7 剧本的等价预设：双开、只走承制、储备 10 周、不做可行性判断之外的花活。 */
export function createLegacyPolicy({ policySeed = 1 } = {}) {
  return createPolicy({
    archetype: 'generalist', level: 'competent', policySeed, version: 'legacy-1.0.0',
    overrides: { concurrency: 2, preferModes: ['contract'], outsourcing: 'gap_fill', reserveWeeks: 10, facilityTarget: 1 }
  })
}

export function policyCatalog() {
  const out = []
  for (const archetype of Object.keys(ARCHETYPES)) {
    for (const level of Object.keys(LEVELS)) out.push(`${archetype}/${level}`)
  }
  return [...out, 'baseline/idle', 'baseline/random_legal', 'baseline/legacy',
    'exp/staff_max', 'exp/staff_max_hire']
}

export function createPolicyById(id, { policySeed = 1, version } = {}) {
  if (id === 'exp/staff_max') return createPolicy({
    archetype: 'staff_max', level: 'expert', policySeed,
    overrides: { fillCapacity: true, itemLocks: true }
  })
  if (id === 'exp/staff_max_hire') return createPolicy({
    archetype: 'staff_max', level: 'expert', policySeed,
    overrides: { fillCapacity: true, itemLocks: false }
  })
  if (id === 'baseline/idle') return createIdlePolicy()
  if (id === 'baseline/random_legal') return createRandomPolicy({ policySeed })
  if (id === 'baseline/legacy') return createLegacyPolicy({ policySeed })
  const [archetype, level] = id.split('/')
  return createPolicy({ archetype, level, policySeed, version })
}
