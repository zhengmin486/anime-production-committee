import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  baseContractCap, contractWeeklyCap, reliabilityOutcome, reworkPenalty, validateSupplierCatalog,
  outsourcingFee, episodeOutsourceCoverage, packageEpisodePrecheck,
  R_EXT_B_CAP_THRESHOLD, OUTSOURCE_STAGE_INDEXES, SUPPLIER_FIELDS,
} from './lib/supplier-oracle.mjs'

const specialties = ['planning', 'direction', 'drawing', 'animation', 'postproduction', 'full']
const catalog = {
  schema_version: 1,
  suppliers: specialties.map((specialty, index) => ({
    id: `supplier_${index}`,
    name: `测试供应商 ${index}`,
    specialties: [specialty],
    capacity_per_week: 100 + index,
    quality: 60 + index,
    speed: 50 + index,
    price_per_unit: 1000 + index,
    reliability: 70 + index,
    unlocked_week: index,
  })),
}

test('六类供应商候选记录通过九字段完整性校验', () => {
  assert.deepEqual(validateSupplierCatalog(catalog), [])
  assert.equal(catalog.suppliers.length, 6)
})

test('供应商缺字段、null 可靠性、重复 id 与越界值均拒绝', () => {
  const missing = structuredClone(catalog)
  delete missing.suppliers[0].reliability
  assert.ok(validateSupplierCatalog(missing).some((issue) => issue.field === 'suppliers[0].reliability'))
  const nullable = structuredClone(catalog)
  nullable.suppliers[0].reliability = null
  assert.ok(validateSupplierCatalog(nullable).some((issue) => issue.field.includes('reliability')))
  const duplicate = structuredClone(catalog)
  duplicate.suppliers[1].id = duplicate.suppliers[0].id
  assert.ok(validateSupplierCatalog(duplicate).some((issue) => issue.message.includes('重复')))
  const invalid = structuredClone(catalog)
  invalid.suppliers[0].quality = 101
  assert.ok(validateSupplierCatalog(invalid).some((issue) => issue.field.includes('quality')))
})

test('周产能上限使用共享池、速度、模式和工作量冻结公式', () => {
  assert.equal(baseContractCap(100, 60), 60)
  assert.equal(contractWeeklyCap({ capacityPerWeek: 100, speed: 60, workTotal: 1000, reservedCap: 40, mode: 'normal' }), 60)
  assert.equal(contractWeeklyCap({ capacityPerWeek: 100, speed: 60, workTotal: 1000, reservedCap: 40, mode: 'emergency' }), 60)
  assert.equal(contractWeeklyCap({ capacityPerWeek: 100, speed: 60, workTotal: 50, reservedCap: 0, mode: 'normal' }), 50)
  assert.equal(contractWeeklyCap({ capacityPerWeek: 100, speed: 60, workTotal: 1000, reservedCap: 95, mode: 'normal' }), 5)
  assert.equal(contractWeeklyCap({ capacityPerWeek: 100, speed: 60, workTotal: 1000, reservedCap: 100, mode: 'normal' }), 0)
  assert.throws(() => contractWeeklyCap({ capacityPerWeek: 100, speed: 60, workTotal: 10, reservedCap: 0, mode: 'gross' }))
})

test('可靠性三级边界与返工扣减严格遵循冻结公式', () => {
  assert.deepEqual(reliabilityOutcome(80, 0), { outcome: 'normal', delivery: 1, rework: 0 })
  assert.deepEqual(reliabilityOutcome(80, 0.799999), { outcome: 'normal', delivery: 1, rework: 0 })
  assert.deepEqual(reliabilityOutcome(80, 0.8), { outcome: 'delay', delivery: 0, rework: 0 })
  assert.deepEqual(reliabilityOutcome(80, 0.959999), { outcome: 'delay', delivery: 0, rework: 0 })
  assert.deepEqual(reliabilityOutcome(80, 0.96), { outcome: 'rework', delivery: 0, rework: 1 })
  assert.deepEqual(reliabilityOutcome(0, 0), { outcome: 'delay', delivery: 0, rework: 0 })
  assert.deepEqual(reliabilityOutcome(0, 0.8), { outcome: 'rework', delivery: 0, rework: 1 })
  assert.deepEqual(reliabilityOutcome(100, 0.999999), { outcome: 'normal', delivery: 1, rework: 0 })
  assert.equal(reworkPenalty(1), 1)
  assert.equal(reworkPenalty(4), 1)
  assert.equal(reworkPenalty(5), 1)
  assert.equal(reworkPenalty(8), 2)
  assert.throws(() => reliabilityOutcome(null, 0.5))
  assert.throws(() => reliabilityOutcome(80, 1))
})

// ---- Q10｜外包报价（逐位复用 runtime.cpp sign_outsourcing_internal）----
test('外包总价向下取整且应急比常规贵 40%', () => {
  assert.equal(outsourcingFee({ requested: 100, pricePerUnit: 10, mode: 'normal' }), 1000)
  assert.equal(outsourcingFee({ requested: 100, pricePerUnit: 10, mode: 'emergency' }), 1400)
  assert.equal(outsourcingFee({ requested: 3, pricePerUnit: 1, mode: 'emergency' }), 4) // floor(4.2)
  assert.throws(() => outsourcingFee({ requested: 10, pricePerUnit: 1, mode: 'gross' }))
})

// ---- Q10｜单集外包覆盖率 R_ext ----
test('R_ext 仅统计第 2–5 阶段可外包项，排除阶段1/6与非可外包项', () => {
  const cov = episodeOutsourceCoverage([
    { stageIndex: 1, outsourceable: true, workTotal: 100, externalPoints: 70, inHousePoints: 30 },
    { stageIndex: 4, outsourceable: true, workTotal: 100, externalPoints: 50, inHousePoints: 50 },
    { stageIndex: 0, outsourceable: true, workTotal: 1000, externalPoints: 1000, inHousePoints: 0 },
    { stageIndex: 5, outsourceable: true, workTotal: 1000, externalPoints: 1000, inHousePoints: 0 },
    { stageIndex: 2, outsourceable: false, workTotal: 100, externalPoints: 100, inHousePoints: 0 },
  ])
  assert.equal(cov.eligibleWorkTotal, 200)
  assert.equal(cov.externalDeliveredPoints, 120)
  assert.equal(cov.rExt, 0.6)
  assert.equal(cov.allExternal, false)
  assert.equal(cov.bCapCandidate, false)
})

test('R_ext 阈值取 [M7_TEMP] 0.70，达到即候选封顶', () => {
  assert.equal(R_EXT_B_CAP_THRESHOLD, 0.70)
  assert.deepEqual([...OUTSOURCE_STAGE_INDEXES], [1, 2, 3, 4])
  const at = episodeOutsourceCoverage([
    { stageIndex: 1, outsourceable: true, workTotal: 100, externalPoints: 70, inHousePoints: 30 },
  ])
  assert.equal(at.rExt, 0.7)
  assert.equal(at.bCapCandidate, true)
})

test('整集全外包触发封顶，且拆给多供应商不降低覆盖率（拆单不规避）', () => {
  // 同一工作项 100 点全部由外部交付，可能来自两家各 50 点；口径按交付点数累计，
  // 与合同数量无关，因此拆分不会把 R_ext 稀释到阈值以下。
  const split = episodeOutsourceCoverage([
    { stageIndex: 2, outsourceable: true, workTotal: 100, externalPoints: 100, inHousePoints: 0 },
  ])
  assert.equal(split.rExt, 1)
  assert.equal(split.allExternal, true)
  assert.equal(split.bCapCandidate, true)
})

// ---- Q10｜整集协力打包原子预检（一次性成功或失败）----
const pkgSupplier = {
  id: 'sup_pkg', name: '综合大厂',
  specialties: ['planning', 'direction', 'drawing', 'animation', 'postproduction'],
  capacity_per_week: 100, speed: 60, price_per_unit: 10, reliability: 80, unlocked_week: 0, unlocked_reputation: 0,
}
const pkgItems = [
  { id: 'e1s2', stageIndex: 1, ability: 'drawing', workTotal: 50, workDone: 0, outsourceable: true, hasEpisode: true, isGate: false, unlocked: true },
  { id: 'e1s3', stageIndex: 2, ability: 'animation', workTotal: 80, workDone: 0, outsourceable: true, hasEpisode: true, isGate: false, unlocked: true },
]

test('声望门槛未达时整集打包拒绝，达到门槛后可签约', () => {
  const gatedSupplier = { ...pkgSupplier, unlocked_reputation: 2000 }
  const locked = packageEpisodePrecheck({ supplier: gatedSupplier, items: pkgItems, week: 0, deadlineWeek: 26, balance: 10000, reputation: 1999, mode: 'normal' })
  assert.equal(locked.ok, false)
  assert.equal(locked.blockers[0].code, 'NOT_FOUND')
  assert.match(locked.blockers[0].message, /声望不足/)
  const unlocked = packageEpisodePrecheck({ supplier: gatedSupplier, items: pkgItems, week: 0, deadlineWeek: 26, balance: 10000, reputation: 2000, mode: 'normal' })
  assert.equal(unlocked.ok, true)
})

test('整集打包正常模式：全项通过，共享池按序占用并汇总', () => {
  const res = packageEpisodePrecheck({ supplier: pkgSupplier, items: pkgItems, week: 0, deadlineWeek: 26, balance: 10000, mode: 'normal' })
  assert.equal(res.ok, true)
  assert.deepEqual(res.blockers, [])
  assert.deepEqual(res.plans, [
    { itemId: 'e1s2', workTotal: 50, weeklyCap: 50, feeTotal: 500, dueWeek: 3 },
    { itemId: 'e1s3', workTotal: 80, weeklyCap: 50, feeTotal: 800, dueWeek: 4 },
  ])
  assert.equal(res.totalFee, 1300)
  assert.equal(res.totalWeeklyCap, 100)
})

test('整集打包共享池不足时整体拒绝（不部分签约）', () => {
  const res = packageEpisodePrecheck({ supplier: pkgSupplier, items: pkgItems, week: 0, deadlineWeek: 26, balance: 10000, usedCapacity: 60, mode: 'normal' })
  assert.equal(res.ok, false)
  assert.equal(res.plans[0]?.itemId, 'e1s2')
  assert.deepEqual(res.blockers, [{ itemId: 'e1s3', code: 'CAPACITY_EXCEEDED', message: '供应商本周剩余产能不足以再签一份合同' }])
})

test('整集打包现金不足时整体拒绝', () => {
  const res = packageEpisodePrecheck({ supplier: pkgSupplier, items: pkgItems, week: 0, deadlineWeek: 26, balance: 1000, mode: 'normal' })
  assert.equal(res.ok, false)
  assert.equal(res.blockers.at(-1).code, 'INSUFFICIENT_FUNDS')
})

test('整集打包专业不匹配单项即整体失败', () => {
  const narrow = { ...pkgSupplier, specialties: ['drawing'] }
  const res = packageEpisodePrecheck({ supplier: narrow, items: pkgItems, week: 0, deadlineWeek: 26, balance: 100000, mode: 'normal' })
  assert.equal(res.ok, false)
  assert.deepEqual(res.blockers, [{ itemId: 'e1s3', code: 'INVALID_INPUT', message: '供应商专业与工作项能力不匹配' }])
})

test('整集打包不覆盖第 1 阶段核心创作（留在社内）', () => {
  const res = packageEpisodePrecheck({
    supplier: pkgSupplier, week: 0, deadlineWeek: 26, balance: 100000, mode: 'normal',
    items: [
      { id: 'e1s1', stageIndex: 0, ability: 'planning', workTotal: 50, workDone: 0, outsourceable: true, hasEpisode: true, isGate: false, unlocked: true },
      ...pkgItems,
    ],
  })
  assert.equal(res.ok, false)
  assert.equal(res.blockers[0].itemId, 'e1s1')
})

test('应急打包更快但更贵，符合救火定位', () => {
  const one = [{ id: 'e1big', stageIndex: 1, ability: 'drawing', workTotal: 100, workDone: 0, outsourceable: true, hasEpisode: true, isGate: false, unlocked: true }]
  const emergency = packageEpisodePrecheck({ supplier: pkgSupplier, items: one, week: 0, deadlineWeek: 26, balance: 100000, mode: 'emergency' })
  const normal = packageEpisodePrecheck({ supplier: pkgSupplier, items: one, week: 0, deadlineWeek: 26, balance: 100000, mode: 'normal' })
  assert.equal(emergency.plans[0].weeklyCap, 81) // floor(60*135/100)
  assert.equal(normal.plans[0].weeklyCap, 60)
  assert.equal(emergency.plans[0].feeTotal, 1400)
  assert.equal(normal.plans[0].feeTotal, 1000)
  assert.ok(emergency.plans[0].dueWeek < normal.plans[0].dueWeek)
})

// ---- M7 供应商场景输入就绪（仅准备，不运行 520 周模拟）----
test('M7 供应商场景输入清单可解析，目录镜像 runtime 且声明停止线', () => {
  const manifest = JSON.parse(readFileSync('scripts/m7_vendor_scenarios.example.json', 'utf8'))
  assert.equal(manifest.schema_version, 1)
  assert.equal(manifest.r_ext_b_cap_threshold_m7_temp, R_EXT_B_CAP_THRESHOLD)
  assert.equal(manifest.supplier_catalog_m7_temp.length, 10)
  const genga = manifest.supplier_catalog_m7_temp.find((s) => s.id === 'supplier_genga')
  // 与 content/vendors/*.json 逐字段一致（[M7_TEMP] 快照）
  assert.deepEqual(
    { cap: genga.capacity_per_week, speed: genga.speed, price: genga.price_per_unit, unlock: genga.unlocked_week },
    { cap: 600, speed: 30, price: 4200, unlock: 0 },
  )
  const late = manifest.supplier_catalog_m7_temp.find((s) => s.id === 'supplier_douga_hi')
  assert.equal(late.unlocked_week, 16)
  const elite = manifest.supplier_catalog_m7_temp.find((s) => s.id === 'supplier_sound_elite')
  assert.equal(elite.quality, 84)
  assert.equal(elite.price_per_unit, 7500)
  assert.equal(elite.unlocked_reputation, 100000)
  assert.ok(manifest.scenarios.length >= 4)
  assert.match(manifest.stop_line, /520/)
})

test('M7 场景目录与 content/vendors 内容卡逐项一致', () => {
  const manifest = JSON.parse(readFileSync('scripts/m7_vendor_scenarios.example.json', 'utf8'))
  const cards = readdirSync('content/vendors')
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join('content/vendors', name), 'utf8')))
    .sort((a, b) => a.catalog_order - b.catalog_order)
  assert.deepEqual(cards.map((card) => card.id), manifest.supplier_catalog_m7_temp.map((row) => row.id))
  for (const [index, card] of cards.entries()) {
    const row = manifest.supplier_catalog_m7_temp[index]
    assert.deepEqual(
      SUPPLIER_FIELDS.map((field) => [field, card[field]]),
      SUPPLIER_FIELDS.map((field) => [field, row[field]]),
      `${card.id} 与 M7 场景目录不一致`,
    )
  }
})
