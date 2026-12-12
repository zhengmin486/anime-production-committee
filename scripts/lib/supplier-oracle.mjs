export const SUPPLIER_FIELDS = Object.freeze([
  'id', 'name', 'specialties', 'capacity_per_week', 'quality', 'speed',
  'price_per_unit', 'reliability', 'unlocked_week',
])

export function baseContractCap(capacityPerWeek, speed) {
  return Math.max(1, Math.floor(capacityPerWeek * speed / 100))
}

export function contractWeeklyCap({ capacityPerWeek, speed, workTotal, reservedCap, mode }) {
  if (!Number.isSafeInteger(capacityPerWeek) || capacityPerWeek <= 0) throw new Error('capacity_per_week 必须为正整数')
  if (!Number.isSafeInteger(speed) || speed < 0 || speed > 100) throw new Error('speed 必须在 0..100')
  if (!Number.isSafeInteger(workTotal) || workTotal <= 0) throw new Error('work_total 必须为正整数')
  if (!Number.isSafeInteger(reservedCap) || reservedCap < 0) throw new Error('reservedCap 必须为非负整数')
  const speedMultiplier = { normal: 100, emergency: 135 }[mode]
  if (speedMultiplier === undefined) throw new Error('mode 必须是 normal 或 emergency')
  const available = capacityPerWeek - reservedCap
  if (available <= 0) return 0
  return Math.min(available, workTotal, Math.max(1, Math.floor(baseContractCap(capacityPerWeek, speed) * speedMultiplier / 100)))
}

export function reliabilityOutcome(reliability, roll) {
  if (!Number.isInteger(reliability) || reliability < 0 || reliability > 100) throw new Error('reliability 必须在 0..100')
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new Error('roll 必须在 [0,1)')
  const rate = reliability / 100
  if (roll < rate) return { outcome: 'normal', delivery: 1, rework: 0 }
  if (roll < 1 - 0.2 * (1 - rate)) return { outcome: 'delay', delivery: 0, rework: 0 }
  return { outcome: 'rework', delivery: 0, rework: 1 }
}

export function reworkPenalty(weeklyCap) {
  if (!Number.isSafeInteger(weeklyCap) || weeklyCap <= 0) throw new Error('weeklyCap 必须为正整数')
  return Math.max(1, Math.floor(weeklyCap / 4))
}

function integerInRange(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max
}

export function validateSupplierCatalog(catalog) {
  const issues = []
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
    return [{ field: 'catalog', message: '目录必须是对象' }]
  }
  if (catalog.schema_version !== 1) issues.push({ field: 'schema_version', message: 'schema_version 必须为 1' })
  if (!Array.isArray(catalog.suppliers) || catalog.suppliers.length === 0) {
    issues.push({ field: 'suppliers', message: 'suppliers 必须是非空数组' })
    return issues
  }
  const ids = new Set()
  for (const [index, supplier] of catalog.suppliers.entries()) {
    const where = `suppliers[${index}]`
    if (!supplier || typeof supplier !== 'object' || Array.isArray(supplier)) {
      issues.push({ field: where, message: '供应商必须是对象' })
      continue
    }
    const keys = Object.keys(supplier)
    if (keys.length !== SUPPLIER_FIELDS.length || SUPPLIER_FIELDS.some((field) => !Object.hasOwn(supplier, field))) {
      issues.push({ field: where, message: '供应商字段必须与九字段契约完全一致' })
    }
    if (typeof supplier.id !== 'string' || supplier.id.trim() === '') {
      issues.push({ field: `${where}.id`, message: 'id 必须为非空字符串' })
    } else if (ids.has(supplier.id)) {
      issues.push({ field: `${where}.id`, message: `供应商 id 重复: ${supplier.id}` })
    } else {
      ids.add(supplier.id)
    }
    if (typeof supplier.name !== 'string' || supplier.name.trim() === '') {
      issues.push({ field: `${where}.name`, message: 'name 必须为非空字符串' })
    }
    if (!Array.isArray(supplier.specialties) || supplier.specialties.length === 0 ||
        supplier.specialties.some((item) => typeof item !== 'string' || item.trim() === '') ||
        new Set(supplier.specialties).size !== supplier.specialties.length) {
      issues.push({ field: `${where}.specialties`, message: 'specialties 必须是非空、无重复的专业字符串数组' })
    }
    if (!integerInRange(supplier.capacity_per_week, 1, Number.MAX_SAFE_INTEGER)) {
      issues.push({ field: `${where}.capacity_per_week`, message: 'capacity_per_week 必须为正整数' })
    }
    if (!integerInRange(supplier.quality, 0, 100)) issues.push({ field: `${where}.quality`, message: 'quality 必须在 0..100' })
    if (!integerInRange(supplier.speed, 0, 100)) issues.push({ field: `${where}.speed`, message: 'speed 必须在 0..100' })
    if (!integerInRange(supplier.price_per_unit, 0, Number.MAX_SAFE_INTEGER)) {
      issues.push({ field: `${where}.price_per_unit`, message: 'price_per_unit 必须为非负整数' })
    }
    if (!integerInRange(supplier.reliability, 0, 100)) {
      issues.push({ field: `${where}.reliability`, message: 'reliability 必须是 0..100 的整数，不能为 null' })
    }
    if (!integerInRange(supplier.unlocked_week, 0, 520)) {
      issues.push({ field: `${where}.unlocked_week`, message: 'unlocked_week 必须在 0..520' })
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// Q10｜整集协力打包预检与外包覆盖率（issue #7）
//
// 只读预检，不新增运行时命令：M0 §14 的签约链（命令 9 `sign_outsourcing` 与
// `resolve_event` 的 vendor_request 分支共用 `sign_outsourcing_internal`）已冻结并合并。
// 这里逐位复用 runtime.cpp `sign_outsourcing_internal` 的整数口径（capacity 共享池、
// speed/price 模式倍率、向下取整、due_week 缓冲），仅把"多条合同一次性成功或失败"
// 的预检逻辑前置到 Oracle 层，供前端整集打包按钮与测试对拍使用。
// 把打包结果真正接入全片评级/声望结算属于 M0 契约扩张，需 zm 裁决（执行授权第 4 级）。
// ---------------------------------------------------------------------------

// 第 2–5 阶段（kStages 索引 1..4）是可外包的中间制作阶段；第 1 阶段核心创作与
// 第 6 阶段母版把关留在社内，项目级公共制作不计入覆盖率。口径见 DECISION_LOG Q10。
export const OUTSOURCE_STAGE_INDEXES = Object.freeze([1, 2, 3, 4])

// [M7_TEMP] 首版候选封顶阈值，非最终冻结值；M7 统一校准（DECISION_LOG:984）。
export const R_EXT_B_CAP_THRESHOLD = 0.70

const MODE_SPEED_MULTIPLIER = Object.freeze({ normal: 100, emergency: 135 })
const MODE_PRICE_MULTIPLIER = Object.freeze({ normal: 100, emergency: 140 })

function assertMode(mode) {
  if (MODE_SPEED_MULTIPLIER[mode] === undefined) throw new Error('mode 必须是 normal 或 emergency')
}

// 外包合同总价：floor(requested × price_per_unit × price_mult / 100)，与 runtime 向下取整一致。
export function outsourcingFee({ requested, pricePerUnit, mode }) {
  assertMode(mode)
  if (!Number.isSafeInteger(requested) || requested <= 0) throw new Error('requested 必须为正整数')
  if (!Number.isSafeInteger(pricePerUnit) || pricePerUnit < 0) throw new Error('price_per_unit 必须为非负整数')
  return Math.floor((requested * pricePerUnit * MODE_PRICE_MULTIPLIER[mode]) / 100)
}

// 单条合同交付周数与到期周，复用 runtime buffer 口径：normal ceil(N/4)+1、emergency ceil(0.15N)。
function scheduleFor({ requested, weeklyCap, week, deadlineWeek, mode }) {
  const weeksNeeded = Math.ceil(requested / weeklyCap)
  const buffer = mode === 'emergency' ? Math.floor((weeksNeeded * 15 + 99) / 100)
                                      : Math.floor((weeksNeeded + 3) / 4) + 1
  const dueWeek = Math.min(520, deadlineWeek, week + weeksNeeded + buffer)
  return { weeksNeeded, dueWeek }
}

/**
 * 单集外包覆盖率 R_ext（Q10 冻结口径）。只按第 2–5 阶段可外包工作项的
 * 实际有效交付点数计算，跨供应商累计；不按合同数量、金额或计划外包量。
 * 因此把一项拆给多个供应商不会降低 R_ext（"拆单不得规避质量封顶"）。
 *
 * @param items  [{ stageIndex, outsourceable, workTotal, externalPoints, inHousePoints }]
 * @returns { eligibleWorkTotal, externalDeliveredPoints, rExt, allExternal, bCapCandidate }
 */
export function episodeOutsourceCoverage(items) {
  let eligibleWorkTotal = 0
  let externalDeliveredPoints = 0
  let eligibleCount = 0
  let fullyExternalCount = 0
  for (const item of items ?? []) {
    if (!OUTSOURCE_STAGE_INDEXES.includes(item.stageIndex) || !item.outsourceable) continue
    eligibleCount += 1
    eligibleWorkTotal += item.workTotal
    externalDeliveredPoints += item.externalPoints
    if (item.inHousePoints === 0 && item.externalPoints > 0 && item.externalPoints >= item.workTotal) {
      fullyExternalCount += 1
    }
  }
  const rExt = eligibleWorkTotal > 0 ? externalDeliveredPoints / eligibleWorkTotal : 0
  const allExternal = eligibleCount > 0 && fullyExternalCount === eligibleCount
  return {
    eligibleWorkTotal,
    externalDeliveredPoints,
    rExt,
    allExternal,
    // 候选封顶标记：仅为覆盖率指标，未接入结算评级（评级封顶属第 4 级裁决）。
    bCapCandidate: allExternal || rExt >= R_EXT_B_CAP_THRESHOLD,
  }
}

/**
 * 整集协力打包原子预检（一次性成功或失败，不部分签约）。
 * 对给定供应商，尝试为该集全部第 2–5 阶段可外包工作项各签一份覆盖其剩余工作量的合同，
 * 在共享周产能池（含该供应商当前活跃合同占用）与现金约束下逐位校验；任一项不满足即整体失败。
 *
 * @param {object} p
 * @param {object} p.supplier            供应商九字段记录
 * @param {number} p.week                当前公司周
 * @param {number} p.deadlineWeek        项目死线周
 * @param {number} p.balance             可用现金
 * @param {number} [p.usedCapacity]      该供应商本周已被其它合同占用的 weekly_cap 之和
 * @param {object} [p.reservedByItem]    item_id -> 该工作项已预留未完成合同量
 * @param {string} [p.mode]              normal / emergency
 * @param {Array} p.items                [{ id, stageIndex, ability, workTotal, workDone, outsourceable, hasEpisode, isGate, unlocked }]
 * @returns {{ ok:boolean, blockers:Array, plans:Array, totalFee:number, totalWeeklyCap:number }}
 */
export function packageEpisodePrecheck({ supplier, week, deadlineWeek, balance, reputation = 0,
                                         usedCapacity = 0, reservedByItem = {}, mode = 'normal', items }) {
  assertMode(mode)
  const blockers = []
  const plans = []
  if (!Number.isSafeInteger(balance) || balance < 0) {
    return { ok: false, blockers: [{ code: 'INVALID_INPUT', message: 'balance 必须为非负整数' }], plans, totalFee: 0, totalWeeklyCap: 0 }
  }
  if (week < supplier.unlocked_week) {
    return { ok: false, blockers: [{ code: 'NOT_FOUND', message: '供应商尚未解锁' }], plans, totalFee: 0, totalWeeklyCap: 0 }
  }
  if (reputation < (supplier.unlocked_reputation ?? 0)) {
    return { ok: false, blockers: [{ code: 'NOT_FOUND', message: '公司声望不足，尚未获得该供应商合作资格' }], plans, totalFee: 0, totalWeeklyCap: 0 }
  }
  const specialties = new Set(supplier.specialties)
  let remainingCapacity = supplier.capacity_per_week - usedCapacity
  let remainingBalance = balance
  let totalFee = 0
  let totalWeeklyCap = 0
  for (const item of items ?? []) {
    if (!OUTSOURCE_STAGE_INDEXES.includes(item.stageIndex) || !item.outsourceable || !item.hasEpisode || item.isGate) {
      blockers.push({ itemId: item.id, code: 'INVALID_INPUT', message: '工作项不在可外包范围（非第 2–5 阶段/非单集/门槛项）' })
      continue
    }
    if (!item.unlocked) { blockers.push({ itemId: item.id, code: 'DEPENDENCY_UNMET', message: '上游工作项未达交付门槛' }); continue }
    const reserved = reservedByItem[item.id] ?? 0
    const room = item.workTotal - item.workDone - reserved
    if (room <= 0) { blockers.push({ itemId: item.id, code: 'INVALID_PHASE', message: '工作项已完成或无剩余工作量' }); continue }
    if (!specialties.has(item.ability)) { blockers.push({ itemId: item.id, code: 'INVALID_INPUT', message: '供应商专业与工作项能力不匹配' }); continue }
    const usedSoFar = supplier.capacity_per_week - remainingCapacity
    const weeklyCap = contractWeeklyCap({ capacityPerWeek: supplier.capacity_per_week, speed: supplier.speed,
                                          workTotal: room, reservedCap: usedSoFar, mode })
    if (weeklyCap <= 0) { blockers.push({ itemId: item.id, code: 'CAPACITY_EXCEEDED', message: '供应商本周剩余产能不足以再签一份合同' }); continue }
    const feeTotal = outsourcingFee({ requested: room, pricePerUnit: supplier.price_per_unit, mode })
    if (feeTotal > remainingBalance) { blockers.push({ itemId: item.id, code: 'INSUFFICIENT_FUNDS', message: '现金不足以完成整集打包' }); continue }
    const { weeksNeeded, dueWeek } = scheduleFor({ requested: room, weeklyCap, week, deadlineWeek, mode })
    if (deadlineWeek - week < weeksNeeded) { blockers.push({ itemId: item.id, code: 'INVALID_INPUT', message: '项目剩余周数不足以按期交付' }); continue }
    plans.push({ itemId: item.id, workTotal: room, weeklyCap, feeTotal, dueWeek })
    totalFee += feeTotal
    totalWeeklyCap += weeklyCap
    remainingCapacity -= weeklyCap
    remainingBalance -= feeTotal
  }
  return { ok: blockers.length === 0 && plans.length > 0, blockers, plans, totalFee, totalWeeklyCap }
}
