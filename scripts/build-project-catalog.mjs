#!/usr/bin/env node
// 把「可作为员工原创提案」的企划卡打包成运行时内嵌目录（裁决二，issue #235）。
//
// 只投影作品设定字段；预算/工期/定金/工作量在运行期按 DEC-PROD-006 矩阵现算，
// 改编类（manga/light_novel/game）与蓝图未注册的卡一律不进目录，也就进不了运行时。
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { loadOriginalProjectCards } from './lib/project-content.mjs'

const registered = new Set(
  readdirSync('docs/blueprints').filter((name) => name.endsWith('.blueprint.json')).map((name) => name.replace(/\.blueprint\.json$/, '')))
const { cards, skipped, issues } = loadOriginalProjectCards(registered)
if (issues.length > 0) {
  console.error(`企划卡内容校验失败（${issues.length} 项）：`)
  for (const issue of issues) console.error(`  ${issue}`)
  process.exit(1)
}
if (cards.length === 0) {
  console.error('没有任何企划卡可作为员工原创提案，目录不应为空发布')
  process.exit(1)
}

const bundle = { schema_version: 1, cards }
const json = JSON.stringify(bundle)
if (json.includes(')APC_PROJECTS"')) {
  console.error('企划卡内容包含保留分隔符，无法生成 C++ 原始字符串')
  process.exit(1)
}

const target = 'packages/game-core/src/v4/project_catalog_generated.cpp'
// MSVC 对单个字符串字面量有隐式长度上限（超出即 C2026），按码点切段拼接。
const CHUNK_LIMIT = 8000
const chunks = []
for (let i = 0; i < json.length;) {
  let end = Math.min(i + CHUNK_LIMIT, json.length)
  const code = json.charCodeAt(end - 1)
  if (end < json.length && code >= 0xD800 && code <= 0xDBFF) end -= 1   // 不切断代理对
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
console.log(`原创企划卡已打包：${cards.length} 张可提案 -> ${target}（${chunks.length} 段字面量）`)
for (const entry of skipped) console.log(`  跳过 ${entry.file}：${entry.reason}`)
