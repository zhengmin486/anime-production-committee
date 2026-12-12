#!/usr/bin/env node
// 把固定企划卡与通用生成规则分轨打包：固定原创/改编卡保留原入口，通用卡规则供 Runtime 实例化（#235/#273/#281）。
//
// 只投影作品设定字段；经济字段仍由 Runtime 的 DEC-PROD-006 / DEC-MARKET-003 计算。
// 不把原创卡混入市场，也不把改编卡混入员工原创提案。
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

import { loadMarketProjectCards, loadOriginalProjectCards } from './lib/project-content.mjs'
import { validateCard as validateGenericCard } from './lib/generic-content.mjs'

const registered = new Set(
  readdirSync('docs/blueprints').filter((name) => name.endsWith('.blueprint.json')).map((name) => name.replace(/\.blueprint\.json$/, '')))
const proposal = loadOriginalProjectCards(registered)
const market = loadMarketProjectCards(registered)
const genericDoc = JSON.parse(readFileSync('content/generic/project_cards.json', 'utf8'))
const genericCards = [...(genericDoc.cards ?? [])].sort((a, b) => a.card_id.localeCompare(b.card_id))
const genericIds = new Set()
const genericIssues = []
if (genericDoc.schema_version !== 1 || genericCards.length === 0) {
  genericIssues.push('content/generic/project_cards.json: schema_version 必须为 1 且至少包含一张通用卡')
}
for (const card of genericCards) {
  for (const issue of validateGenericCard(card)) genericIssues.push(`${card.card_id ?? 'unknown'}: ${issue}`)
  if (genericIds.has(card.card_id)) genericIssues.push(`重复通用卡 id: ${card.card_id}`)
  genericIds.add(card.card_id)
  for (const blueprintId of card.candidates?.blueprint_id ?? []) {
    if (!registered.has(blueprintId)) genericIssues.push(`${card.card_id}: 引用未注册蓝图 ${blueprintId}`)
  }
  if (!['original', 'market'].includes(card.kind)) genericIssues.push(`${card.card_id}: kind 必须为 original/market`)
}
if (!genericCards.some((card) => card.kind === 'original') || !genericCards.some((card) => card.kind === 'market')) {
  genericIssues.push('通用卡必须同时覆盖员工原创提案与市场改编入口')
}
const issues = [...proposal.issues, ...market.issues, ...genericIssues]
if (issues.length > 0) {
  console.error(`企划卡内容校验失败（${issues.length} 项）：`)
  for (const issue of issues) console.error(`  ${issue}`)
  process.exit(1)
}
if (proposal.cards.length === 0 || market.cards.length === 0) {
  console.error('原创提案卡或市场改编卡目录为空，不应发布')
  process.exit(1)
}

const bundle = { schema_version: 2, cards: proposal.cards, market_cards: market.cards, generic_cards: genericCards }
const json = JSON.stringify(bundle)
if (json.includes(')APC_PROJECTS"')) {
  console.error('企划卡内容包含保留分隔符，无法生成 C++ 原始字符串')
  process.exit(1)
}

const target = 'packages/game-core/src/v4/project_catalog_generated.cpp'
const CHUNK_LIMIT = 8000
const chunks = []
for (let i = 0; i < json.length;) {
  let end = Math.min(i + CHUNK_LIMIT, json.length)
  const code = json.charCodeAt(end - 1)
  if (end < json.length && code >= 0xD800 && code <= 0xDBFF) end -= 1
  chunks.push(json.slice(i, end))
  i = end
}
const literal = chunks.map((c) => `R"APC_PROJECTS(${c})APC_PROJECTS"`).join('\n           ')
writeFileSync(target, `// 由 scripts/build-project-catalog.mjs 从 content/projects/*.json 与 content/generic/project_cards.json 生成，请勿手改。
namespace apc::v4::projectcard {

const char* embedded_project_cards() {
    return ${literal};
}

}  // namespace apc::v4::projectcard
`)
console.log(`企划内容卡已打包：固定原创 ${proposal.cards.length} 张、固定市场改编 ${market.cards.length} 张、通用生成规则 ${genericCards.length} 张 -> ${target}（${chunks.length} 段字面量）`)
for (const entry of [...proposal.skipped, ...market.skipped]) console.log(`  跳过 ${entry.file}：${entry.reason}`)
