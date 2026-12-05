#!/usr/bin/env node
// 把正式企划卡分轨打包：原创卡进入员工提案槽，改编卡进入市场 Offer 内容身份目录（#235/#273）。
//
// 只投影作品设定字段；经济字段仍由 Runtime 的 DEC-PROD-006 / DEC-MARKET-003 计算。
// 不把原创卡混入市场，也不把改编卡混入员工原创提案。
import { readdirSync, writeFileSync } from 'node:fs'

import { loadMarketProjectCards, loadOriginalProjectCards } from './lib/project-content.mjs'

const registered = new Set(
  readdirSync('docs/blueprints').filter((name) => name.endsWith('.blueprint.json')).map((name) => name.replace(/\.blueprint\.json$/, '')))
const proposal = loadOriginalProjectCards(registered)
const market = loadMarketProjectCards(registered)
const issues = [...proposal.issues, ...market.issues]
if (issues.length > 0) {
  console.error(`企划卡内容校验失败（${issues.length} 项）：`)
  for (const issue of issues) console.error(`  ${issue}`)
  process.exit(1)
}
if (proposal.cards.length === 0 || market.cards.length === 0) {
  console.error('原创提案卡或市场改编卡目录为空，不应发布')
  process.exit(1)
}

const bundle = { schema_version: 2, cards: proposal.cards, market_cards: market.cards }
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
writeFileSync(target, `// 由 scripts/build-project-catalog.mjs 从 content/projects/*.json 生成，请勿手改。
namespace apc::v4::projectcard {

const char* embedded_project_cards() {
    return ${literal};
}

}  // namespace apc::v4::projectcard
`)
console.log(`企划内容卡已打包：原创员工提案 ${proposal.cards.length} 张、市场改编 ${market.cards.length} 张 -> ${target}（${chunks.length} 段字面量）`)
for (const entry of [...proposal.skipped, ...market.skipped]) console.log(`  跳过 ${entry.file}：${entry.reason}`)
