#!/usr/bin/env node
// 把 docs/work_item_professions.json 校验后同时打包给 C++ 运行时与前端展示。
// 规则源只有一份，避免两端各写一张表后漂移。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const source = 'docs/work_item_professions.json'
const doc = JSON.parse(readFileSync(source, 'utf8'))

const fail = (message) => {
  console.error(`${source}: ${message}`)
  process.exit(1)
}

if (doc.schema_version !== 1) fail('schema_version 必须为 1')
if (!doc.coefficients || !Number.isInteger(doc.coefficients.primary_permille)
    || !Number.isInteger(doc.coefficients.support_permille)) fail('coefficients 必须是整数千分比')
if (doc.coefficients.primary_permille !== 1000) fail('主责系数固定为 1000')
if (doc.coefficients.support_permille < 1 || doc.coefficients.support_permille > 999) {
  fail('协力系数必须在 1–999 之间，且必须低于主责')
}
if (!Array.isArray(doc.professions) || doc.professions.length === 0) fail('professions 不能为空')
if (!doc.work_items || typeof doc.work_items !== 'object' || Array.isArray(doc.work_items)) fail('work_items 必须是对象')

const professions = new Set(doc.professions)
if (!doc.role_aliases || typeof doc.role_aliases !== 'object' || Array.isArray(doc.role_aliases)) {
  fail('role_aliases 必须是对象')
}
for (const [alias, target] of Object.entries(doc.role_aliases)) {
  if (!alias || !professions.has(target)) fail(`职业别名 ${alias} 的目标不在 professions 中：${target}`)
}
const blueprintDir = 'docs/blueprints'
const blueprintKeys = new Set()
for (const file of readdirSync(blueprintDir).filter((name) => name.endsWith('.blueprint.json'))) {
  const blueprint = JSON.parse(readFileSync(join(blueprintDir, file), 'utf8'))
  for (const item of [...(blueprint.common || []), ...(blueprint.episode || [])]) {
    if (item && item.key) blueprintKeys.add(item.key)
  }
}
if (blueprintKeys.size === 0) fail('未能从蓝图目录读取到任何工作项 key')

const mappedKeys = Object.keys(doc.work_items).sort()
for (const key of mappedKeys) {
  if (!blueprintKeys.has(key)) fail(`映射表包含蓝图不存在的工作项：${key}`)
  const list = doc.work_items[key]
  if (!Array.isArray(list) || list.length === 0) fail(`${key} 的主责名单不能为空`)
  if (new Set(list).size !== list.length) fail(`${key} 的主责名单有重复职业`)
  for (const role of list) {
    if (!professions.has(role)) fail(`${key} 的主责职业未在 professions 中声明：${role}`)
  }
}
for (const key of [...blueprintKeys].sort()) {
  if (!doc.work_items[key]) fail(`蓝图工作项缺少映射：${key}`)
}

const payload = JSON.stringify({
  schema_version: doc.schema_version,
  coefficients: doc.coefficients,
  professions: doc.professions,
  role_aliases: doc.role_aliases,
  work_items: Object.fromEntries(mappedKeys.map((key) => [key, doc.work_items[key]])),
})
if (payload.includes('APC_PROFESSIONS')) fail('内容包含保留分隔符，无法生成 C++ 原始字符串')

const cppTarget = 'packages/game-core/src/v4/profession_map_generated.cpp'
writeFileSync(cppTarget, `// 由 scripts/build-profession-map.mjs 从 ${source} 生成，请勿手改。
#include "apc/v4/profession_map.hpp"

namespace apc::v4::profession_map {

const char* embedded_map() {
    return R"APC_PROFESSIONS(${payload})APC_PROFESSIONS";
}

}  // namespace apc::v4::profession_map
`)

const webTarget = 'apps/web/src/copy/professionMap.generated.json'
writeFileSync(webTarget, `${JSON.stringify(JSON.parse(payload), null, 2)}\n`)
console.log(`职业映射已打包：${mappedKeys.length} 个工作项 -> ${cppTarget} / ${webTarget}`)
