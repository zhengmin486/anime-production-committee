#!/usr/bin/env node
// 把 content/staff/*.json 打包成运行时解析的内嵌 JSON（与事件/蓝图/伙伴/供应商目录同一模式）。
//
// 运行时（WASM）没有文件系统，人物卡目录在构建期打包、运行期解析，卡片增删不需要改 C++。
// 只有议题 #234 判定为"可注入"的卡才进目录；被挡下的卡连同理由打印出来，供内容侧核对，
// 不进 bundle —— 运行时看到的就是白名单，缺字段的卡没有任何进入路径。
import { writeFileSync } from 'node:fs'
import { loadStaffCards } from './lib/staff-card-catalog.mjs'

const { cards, blocked } = loadStaffCards()

if (cards.length === 0) {
  console.error('人物卡目录为空：content/staff 下没有任何可注入候选')
  process.exit(1)
}

const bundle = { schema_version: 1, cards }
const json = JSON.stringify(bundle)
if (json.includes(')APC_STAFF_CARDS"')) {
  console.error('人物卡内容包含保留分隔符，无法生成 C++ 原始字符串')
  process.exit(1)
}

const target = 'packages/game-core/src/v4/staff_catalog_generated.cpp'
// MSVC 对单个字符串字面量有隐式长度上限（同 build-event-catalog.mjs），按码点切分相邻拼接。
const CHUNK_LIMIT = 8000
const chunks = []
for (let i = 0; i < json.length;) {
  let end = Math.min(i + CHUNK_LIMIT, json.length)
  const code = json.charCodeAt(end - 1)
  if (end < json.length && code >= 0xD800 && code <= 0xDBFF) end -= 1   // 不切断代理对
  chunks.push(json.slice(i, end))
  i = end
}
const literal = chunks.map((chunk) => `R"APC_STAFF_CARDS(${chunk})APC_STAFF_CARDS"`).join('\n           ')
writeFileSync(target, `// 由 scripts/build-staff-catalog.mjs 从 content/staff/*.json 生成，请勿手改。
namespace apc::v4::staff {

const char* embedded_staff_cards() {
    return ${literal};
}

}  // namespace apc::v4::staff
`)

console.log(`人物卡内容已打包：${cards.length} 张 -> ${target}（${chunks.length} 段字面量）`)
for (const entry of blocked) {
  console.log(`未入目录：${entry.staff_id || entry.card_id} —— ${entry.reason}`)
}
