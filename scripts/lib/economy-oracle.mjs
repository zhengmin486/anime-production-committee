// v4 周结算/现金流参考实现（oracle，纯函数）—— 议题 #64 的双运行时对拍基准。
//
// 定位同 scripts/lib/market-oracle.mjs / supplier-oracle.mjs：规则样本，不是运行时。
// #64 此前没有经济侧 oracle：`report.funds.costs` 的口径、阶段 2 刚性预检的合计公式、
// 以及 M0 冻结的开局工资表，全部只有 C++ 一份实现，跨运行时一致性无法机器复核。
//
// 逐位镜像出处（main@3c8b627）：
//   runtime.cpp:5407-5415  开局名册四人社薪与 14,000,000 开局现金
//   runtime.cpp:6465-6538  阶段 2 刚性支出原子预检（salary/temporary/operations/production/overtime/polish）
//   runtime.cpp:6540-6577  阶段 3 唯一账本 spend() 与流水 id
//   runtime.cpp:73/79      kOvertimeCostPermille / kPolishCostPermille
//   runtime.cpp:840-841    kSalaryBase / kSalaryPerPrimary
//   kernel.cpp:1099-1119   运营维护、核心编制、扩建费、周制作费三张表
//   M0_CONTRACT_FREEZE.md:848  开局现金与四人周薪的冻结口径
// 改口径先改本模块与 M0 / DATA_DICTIONARY，再改实现；任一处漂移由
// scripts/economy-calibration.test.mjs 直接失败。

// ---- 开局与编制（M0 §冻结 + kernel.cpp:1099-1111）----
export const OPENING_FUNDS = 14000000

// M0_CONTRACT_FREEZE.md:848 冻结的开局四人周薪（单位：元/周）。
export const M0_OPENING_SALARY = Object.freeze({
  staff_dir: 238000,
  staff_ka: 208000,
  staff_anim: 170000,
  staff_post: 170000,
})
export const M0_OPENING_PAYROLL_TOTAL = 786000

// kernel.cpp:1100 / 1105 / 1110 —— 下标即设施等级 Lv.0..6。
export const CORE_STAFF_CAPACITY_BY_LEVEL = Object.freeze([4, 8, 12, 16, 20, 24, 30])
export const FACILITY_UPGRADE_COST_BY_LEVEL = Object.freeze([0, 24000000, 48000000, 85000000, 135000000, 210000000, 0])
export const WEEKLY_OPERATIONS_COST_BY_LEVEL = Object.freeze([200000, 350000, 550000, 850000, 1250000, 1750000, 2450000])

// kernel.cpp:1114-1119 —— 周制作费 base 60,000，按投入强度千分比折算。
// 注意枚举：set_plan 只接受 low / standard / high，其它值在 Runtime 里静默落回 base。
export const WEEKLY_PRODUCTION_BASE = 60000
export const PRODUCTION_INTENSITY_PERMILLE = Object.freeze({ low: 800, standard: 1000, high: 1300 })
export const PLAN_INTENSITY_ENUM = Object.freeze(['low', 'standard', 'high'])

export function weeklyProductionCost(intensity) {
  const permille = PRODUCTION_INTENSITY_PERMILLE[intensity]
  if (permille === undefined) return WEEKLY_PRODUCTION_BASE
  return Math.floor(WEEKLY_PRODUCTION_BASE * permille / 1000)
}

// runtime.cpp:73 / 79 —— 加班与专项打磨都按"本周该作品制作费"的千分比加收，
// 且两笔都记 category=production，但只有 overtime 在 report.funds.costs 里单列成桶。
export const OVERTIME_COST_PERMILLE = 500
export const POLISH_COST_PERMILLE = 300   // [M7_TEMP]
export const REPORTED_COST_BUCKETS = Object.freeze(['salary', 'temporary', 'operations', 'production', 'overtime'])

export function overtimeCost(intensity) {
  return Math.floor(weeklyProductionCost(intensity) * OVERTIME_COST_PERMILLE / 1000)
}
export function polishCost(intensity) {
  return Math.floor(weeklyProductionCost(intensity) * POLISH_COST_PERMILLE / 1000)
}

// runtime.cpp:840-841 + 909 / 1030 —— 招聘/临时员工的周薪与签约费。
export const SALARY_BASE = 20000                       // [PLACEHOLDER]
export const SALARY_PER_PRIMARY = 300                   // [PLACEHOLDER]
export const TEMPORARY_SALARY_PERMILLE = 1200
export const TEMPORARY_SIGNING_FEE_MULTIPLE = 2

export function coreWeeklySalary(primaryAbility) {
  return SALARY_BASE + primaryAbility * SALARY_PER_PRIMARY
}
export function temporaryWeeklySalary(primaryAbility) {
  return Math.floor(coreWeeklySalary(primaryAbility) * TEMPORARY_SALARY_PERMILLE / 1000)
}
export function temporarySigningFee(primaryAbility) {
  return temporaryWeeklySalary(primaryAbility) * TEMPORARY_SIGNING_FEE_MULTIPLE
}

// ---- 阶段 2 刚性支出预检（唯一决定"这周能不能过"的合计数）----
//
// 关键事实：预检合计是**六项**，而 report.funds.costs 只有**五桶**（无 polish 桶）。
// DATA_DICTIONARY_V4 §3.6/§3.7 成文写的是"刚性预检用的合计数是五桶之和"，
// 与 runtime.cpp:6499-6500 不符。本模块把两个口径都算出来，差异交给回归用例显式钉住。
export function weeklyRigidCosts(state) {
  const producing = state.works.filter((work) => work.status === 'producing')
  const assignedCount = new Map()
  for (const member of state.staff) {
    if (member.assignment_work_id) {
      assignedCount.set(member.assignment_work_id, (assignedCount.get(member.assignment_work_id) ?? 0) + 1)
    }
  }
  let salary = 0
  let temporary = 0
  for (const member of state.staff) {
    if (member.employment === 'temporary') temporary += member.weekly_salary
    else salary += member.weekly_salary
  }
  const operations = WEEKLY_OPERATIONS_COST_BY_LEVEL[state.company.facility_expansion_level]
  let production = 0
  let overtime = 0
  let polish = 0
  for (const work of producing) {
    if ((assignedCount.get(work.id) ?? 0) === 0) continue   // 没人做就不开工，也不计制作费
    production += weeklyProductionCost(work.plan.intensity)
    if (work.plan.overtime) overtime += overtimeCost(work.plan.intensity)
    if (work.plan.polish && work.plan.auto_flow) polish += polishCost(work.plan.intensity)
  }
  return {
    salary, temporary, operations, production, overtime, polish,
    reportedTotal: salary + temporary + operations + production + overtime,
    precheckTotal: salary + temporary + operations + production + overtime + polish,
  }
}

// 阶段 3 的流水 id 规则（唯一账本，逐条可归因）。
// salary：  w{week}.salary.{staff_id}          category=salary      work_id=assignment_work_id
// 临时工：  w{week}.temporary.{staff_id}.salary category=temporary
// 运营：    w{week}.operations                 category=operations  work_id=null
// 制作费：  w{week}.production.{work_id}       category=production
// 加班：    w{week}.production.{work_id}.overtime
// 打磨：    w{week}.production.{work_id}.polish
export function expectedWeeklyEntries(state, week) {
  const rows = []
  const ordered = [...state.staff].sort((a, b) => a.id.localeCompare(b.id))
  for (const member of ordered) {
    const temporary = member.employment === 'temporary'
    rows.push({
      id: `w${week}.${temporary ? 'temporary' : 'salary'}.${member.id}${temporary ? '.salary' : ''}`,
      category: temporary ? 'temporary' : 'salary',
      amount: -member.weekly_salary,
      work_id: member.assignment_work_id ?? null,
    })
  }
  rows.push({ id: `w${week}.operations`, category: 'operations', amount: -WEEKLY_OPERATIONS_COST_BY_LEVEL[state.company.facility_expansion_level], work_id: null })
  const assigned = new Map()
  for (const member of state.staff) {
    if (member.assignment_work_id) assigned.set(member.assignment_work_id, true)
  }
  for (const work of [...state.works].filter((w) => w.status === 'producing').sort((a, b) => a.id.localeCompare(b.id))) {
    if (!assigned.get(work.id)) continue
    rows.push({ id: `w${week}.production.${work.id}`, category: 'production', amount: -weeklyProductionCost(work.plan.intensity), work_id: work.id })
    if (work.plan.overtime) {
      rows.push({ id: `w${week}.production.${work.id}.overtime`, category: 'production', amount: -overtimeCost(work.plan.intensity), work_id: work.id })
    }
    if (work.plan.polish && work.plan.auto_flow) {
      rows.push({ id: `w${week}.production.${work.id}.polish`, category: 'production', amount: -polishCost(work.plan.intensity), work_id: work.id })
    }
  }
  return rows
}

// ---- 立项与结算的现金时点（#64 要求"分开记账，不重复计入"）----
export const DEPOSIT_REGULAR_PERMILLE = 50
export const DEPOSIT_IP_PERMILLE = 100
export const COMMITTEE_INVESTMENT_MULTIPLIER = 2       // 投资额 = 制作费 ×2× percent/100
export const FORCED_DELIVERY_PENALTY_PERMILLE = 300    // runtime.cpp:4335
export const QUALITY_PENALTY_PER_POINT_PERMILLE = 20   // DEC-QUALITY-001：每低 1 分扣 20‰
export const QUALITY_PENALTY_CAP_PERMILLE = 300
export const EXTENSION_FEE_YEN = 250000                // runtime.cpp:7765（仅委员会模式）
export const EXTENSION_WEEKS = 4
export const FIXED_PRELAUNCH_DIVISOR = 10              // runtime.cpp:163 原创草稿前置成本 = budget/10

export function depositAmount(budget, ratePermille) {
  return Math.floor(budget / 1000) * ratePermille + Math.floor((budget % 1000) * ratePermille / 1000)
}

export function committeeInvestment(budget, percent) {
  return Math.floor(budget * COMMITTEE_INVESTMENT_MULTIPLIER * percent / 100)
}

export function qualityPenaltyPermille(gapPoints) {
  if (gapPoints <= 0) return 0
  return Math.min(QUALITY_PENALTY_CAP_PERMILLE, QUALITY_PENALTY_PER_POINT_PERMILLE * gapPoints)
}

// 强制交付（到期未达门槛）扣罚：门槛缺口比例 × 300‰，再叠加质量违约。
export function forcedDeliveryPenalty(budget, gateCompletionPermille, qualityGapPoints) {
  const completion = Math.floor(budget * (1000 - gateCompletionPermille) / 1000 * FORCED_DELIVERY_PENALTY_PERMILLE / 1000)
  return completion + Math.floor(budget * qualityPenaltyPermille(qualityGapPoints) / 1000)
}

// ---- 单位与频率声明（#64 的"单位/频率一致"核查结论）----
// 现金：int64「元」，无万元存储、无金额定点倍率；比率一律千分比/万分比。
// 频率：周薪、运营维护、周制作费（含加班/打磨加成）按周计提；
//       外包在签约周一次性全额预付；临时员工签约费即时；事件/扣罚在结算周即时。
export const UNIT_CONTRACT = Object.freeze({
  cashUnit: '元（int64，无万元混用）',
  ratioUnit: '千分比 permille / 万分比 bps',
  workloadUnit: '工作点（内部以厘点 1 点 = 100 厘点做整数比较）',
  weeklyCadence: Object.freeze(['salary', 'temporary', 'operations', 'production', 'overtime', 'polish']),
  oneShotCadence: Object.freeze(['outsourcing_prepaid', 'temporary_signing_fee', 'facility_upgrade', 'event_funds']),
})
