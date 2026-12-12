#!/usr/bin/env node
// 把 content/vendors/*.json 打包成运行时解析的内嵌 JSON（与事件/蓝图/伙伴目录同一模式）。
//
// 运行时（WASM）没有文件系统，供应商目录在构建期打包、运行期解析，目录增删不需要改 C++。
// state.Supplier 只保留 #7 已冻结的九字段契约（SUPPLIER_FIELDS），`catalog_order` / `note`
// 属内容侧编排信息，不进 state，也不参与存档校验（INV-01 要求 Supplier 恰好这九个字段）。
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ABILITIES } from './lib/recruit-oracle.mjs'
import { SUPPLIER_FIELDS, validateSupplierCatalog } from './lib/supplier-oracle.mjs'

// 内容卡 = 九字段契约 + 三个编排字段；编排字段在投影时被剥掉。
const CARD_ONLY_FIELDS = ['schema_version', 'catalog_order', 'note', 'unlocked_reputation']

const files = readdirSync('content/vendors').filter((name) => name.endsWith('.json')).sort()
const issues = []
const cards = []
const usedOrders = new Map()

for (const file of files) {
  const scope = `content/vendors/${file}`
  let doc
  try {
    doc = JSON.parse(readFileSync(join('content/vendors', file), 'utf8'))
  } catch (error) {
    issues.push(`${scope}: JSON 解析失败 ${error.message}`)
    continue
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    issues.push(`${scope}: 顶层必须是对象`)
    continue
  }
  if (doc.schema_version !== 1) issues.push(`${scope}: schema_version 必须为 1`)
  if (doc.id !== file.replace(/\.json$/, '')) issues.push(`${scope}: id 与文件名不一致`)
  const extra = Object.keys(doc).filter((key) => !SUPPLIER_FIELDS.includes(key) && !CARD_ONLY_FIELDS.includes(key))
  if (extra.length > 0) issues.push(`${scope}: 含契约外字段 ${extra.join(',')}（供应商卡不得新增 #7 之外的字段）`)
  if (doc.unlocked_reputation !== undefined && (!Number.isInteger(doc.unlocked_reputation) || doc.unlocked_reputation < 0 || doc.unlocked_reputation > 300000)) issues.push(`${scope}: unlocked_reputation 必须是 0..300000 的整数`)
  if (!Number.isInteger(doc.catalog_order)) issues.push(`${scope}: catalog_order 必须为整数`)
  else if (usedOrders.has(doc.catalog_order)) issues.push(`${scope}: catalog_order 与 ${usedOrders.get(doc.catalog_order)} 重复`)
  else usedOrders.set(doc.catalog_order, scope)
  // 专业方向必须是运行时 kAbilities 里的能力名：runtime.cpp INV-01 用 ability_index 校验
  // Supplier.specialties，写错方向的卡在存档校验阶段才会报错，这里提前拦住。
  if (Array.isArray(doc.specialties)) {
    for (const specialty of doc.specialties) {
      if (!ABILITIES.includes(specialty)) issues.push(`${scope}: 专业方向非法 ${specialty}（须在七维能力枚举内）`)
    }
  }
  cards.push(doc)
}

// 运行态目录按 catalog_order 定序，保证初始 state.suppliers 顺序可复现。
const suppliers = [...cards]
  .sort((a, b) => (a.catalog_order ?? 0) - (b.catalog_order ?? 0))
  .map((doc) => Object.fromEntries(SUPPLIER_FIELDS.map((field) => [field, doc[field]])))
const supplier_unlocks = [...cards]
  .sort((a, b) => (a.catalog_order ?? 0) - (b.catalog_order ?? 0))
  .filter((doc) => Number.isInteger(doc.unlocked_reputation) && doc.unlocked_reputation > 0)
  .map((doc) => ({ id: doc.id, unlocked_reputation: doc.unlocked_reputation }))
const bundle = { schema_version: 1, suppliers, supplier_unlocks }
for (const issue of validateSupplierCatalog(bundle)) {
  issues.push(`运行态目录 ${issue.field}: ${issue.message}`)
}

if (issues.length > 0) {
  console.error(`供应商内容校验失败（${issues.length} 项）：`)
  for (const issue of issues) console.error(`  ${issue}`)
  process.exit(1)
}

const json = JSON.stringify(bundle)
if (json.includes(')APC_VENDORS"')) {
  console.error('供应商内容包含保留分隔符，无法生成 C++ 原始字符串')
  process.exit(1)
}

const target = 'packages/game-core/src/v4/vendor_catalog_generated.cpp'
writeFileSync(target, `// 由 scripts/build-vendor-catalog.mjs 从 content/vendors/*.json 生成，请勿手改。
namespace apc::v4::vendor {

const char* embedded_vendors() {
    return R"APC_VENDORS(${json})APC_VENDORS";
}

}  // namespace apc::v4::vendor
`)
console.log(`供应商内容已打包：${suppliers.length} 家 -> ${target}`)
