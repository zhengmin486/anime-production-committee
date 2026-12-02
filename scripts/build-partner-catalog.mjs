#!/usr/bin/env node
// 把 content/partners/*.json 打包成运行时解析的内嵌 JSON（与事件/蓝图目录同一模式）。
//
// 运行时（WASM）没有文件系统，伙伴名册在构建期打包、运行期解析；
// 状态里的 Partner 只保留 M0 §实体表的八个权威字段，`catalog_order`/`unlock`/`note`
// 属内容侧编排信息，不进 state，也不参与存档校验。
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PARTNER_TYPES = ['tv', 'publisher', 'toy', 'music', 'streaming', 'studio']
const PARTNERSHIP_CHANNELS = ['domestic_streaming', 'overseas', 'merchandise', 'music', 'tv', 'publishing']
const PARTNER_STATUSES = ['known', 'unavailable']

const files = readdirSync('content/partners').filter((name) => name.endsWith('.json')).sort()
const issues = []
const partners = []
const usedChannels = new Map()
const usedOrders = new Map()

for (const file of files) {
  const scope = `content/partners/${file}`
  const doc = JSON.parse(readFileSync(join('content/partners', file), 'utf8'))
  const id = doc.id
  if (typeof id !== 'string' || id.length === 0) issues.push(`${scope}: id 缺失`)
  if (id !== file.replace(/\.json$/, '')) issues.push(`${scope}: id 与文件名不一致`)
  if (typeof doc.name !== 'string' || doc.name.length === 0) issues.push(`${scope}: name 缺失`)
  if (!PARTNER_TYPES.includes(doc.type)) issues.push(`${scope}: type 非法 ${doc.type}`)
  if (!Number.isInteger(doc.prestige) || doc.prestige < 0) issues.push(`${scope}: prestige 必须为非负整数`)
  if (!Number.isInteger(doc.relationship) || doc.relationship < 0 || doc.relationship > 100) {
    issues.push(`${scope}: relationship 必须在 0..100`)
  }
  if (!PARTNER_STATUSES.includes(doc.status)) issues.push(`${scope}: status 非法 ${doc.status}`)
  if (!Array.isArray(doc.channels) || doc.channels.length === 0) {
    issues.push(`${scope}: channels 必须是非空数组`)
  } else {
    for (const channel of doc.channels) {
      if (!PARTNERSHIP_CHANNELS.includes(channel)) issues.push(`${scope}: 渠道非法 ${channel}`)
      else if (usedChannels.has(channel)) issues.push(`${scope}: 渠道 ${channel} 与 ${usedChannels.get(channel)} 重复（M0 要求渠道唯一）`)
      else usedChannels.set(channel, id)
    }
  }
  const minRep = doc.unlock?.min_company_reputation
  if (!Number.isInteger(minRep) || minRep < 0) issues.push(`${scope}: unlock.min_company_reputation 必须为非负整数`)
  // known 的门槛必须为 0，unavailable 的门槛必须大于 0，否则名册会出现永远解不开的伙伴。
  if (doc.status === 'known' && minRep !== 0) issues.push(`${scope}: status=known 时 unlock.min_company_reputation 必须为 0`)
  if (doc.status === 'unavailable' && Number.isInteger(minRep) && minRep <= 0) {
    issues.push(`${scope}: status=unavailable 但没有可达门槛`)
  }
  if (!Number.isInteger(doc.catalog_order)) issues.push(`${scope}: catalog_order 必须为整数`)
  else if (usedOrders.has(doc.catalog_order)) issues.push(`${scope}: catalog_order 与 ${usedOrders.get(doc.catalog_order)} 重复`)
  else usedOrders.set(doc.catalog_order, id)
  partners.push(doc)
}

if (issues.length > 0) {
  console.error(`伙伴内容校验失败（${issues.length} 项）：`)
  for (const issue of issues) console.error(`  ${issue}`)
  process.exit(1)
}

const sorted = [...partners].sort((a, b) => a.catalog_order - b.catalog_order)
const bundle = { schema_version: 1, partners: sorted }
const json = JSON.stringify(bundle)
if (json.includes(')APC_PARTNERS"')) {
  console.error('伙伴内容包含保留分隔符，无法生成 C++ 原始字符串')
  process.exit(1)
}

const target = 'packages/game-core/src/v4/partner_catalog_generated.cpp'
writeFileSync(target, `// 由 scripts/build-partner-catalog.mjs 从 content/partners/*.json 生成，请勿手改。
namespace apc::v4::partner {

const char* embedded_partners() {
    return R"APC_PARTNERS(${json})APC_PARTNERS";
}

}  // namespace apc::v4::partner
`)
console.log(`伙伴内容已打包：${sorted.length} 家 -> ${target}`)
