#!/usr/bin/env node
// 把 docs/talent_effects.json 校验后同时打包给 C++ 运行时与前端展示。
// 八特性规则只有这一份来源，避免 C++/TS 各写一份数值后漂移。
import { readFileSync, writeFileSync } from 'node:fs'

const source = 'docs/talent_effects.json'
const doc = JSON.parse(readFileSync(source, 'utf8'))
const fail = (message) => {
  console.error(`${source}: ${message}`)
  process.exit(1)
}

if (doc.schema_version !== 1) fail('schema_version 必须为 1')
const defaults = doc.defaults || {}
const caps = doc.caps || {}
if (!Number.isInteger(defaults.capacity_permille) || defaults.capacity_permille !== 1000) {
  fail('defaults.capacity_permille 必须为 1000')
}
if (!Number.isInteger(caps.handover_relief_max_permille) || caps.handover_relief_max_permille > 500) {
  fail('接手磨合减免上限不能超过 500‰（DEC-STAFF-008 要求至少保留一半）')
}

const expected = ['burst_drain', 'steady_floor', 'mentor_boost', 'team_smooth',
  'fast_push', 'deadline_calm', 'slow_polish', 'genre_specialist']
if (!doc.talents || typeof doc.talents !== 'object' || Array.isArray(doc.talents)) fail('talents 必须是对象')
const actual = Object.keys(doc.talents).sort()
if (JSON.stringify(actual) !== JSON.stringify([...expected].sort())) fail('八特性名单必须与运行时原型一致')

const integerIn = (value, min, max, where) => {
  if (!Number.isInteger(value) || value < min || value > max) fail(`${where} 必须是 ${min}–${max} 的整数`)
}
for (const key of actual) {
  const entry = doc.talents[key]
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(`${key} 必须是对象`)
  if (typeof entry.summary !== 'string' || !entry.summary) fail(`${key}.summary 不能为空`)
  const capacity = entry.capacity_permille ?? defaults.capacity_permille
  const floor = entry.quality_floor ?? defaults.quality_floor
  const delta = entry.quality_delta ?? defaults.quality_delta
  const fatigue = entry.fatigue_delta ?? defaults.fatigue_delta
  const relief = entry.handover_relief_permille ?? defaults.handover_relief_permille
  integerIn(capacity, 500, 1500, `${key}.capacity_permille`)
  integerIn(floor, 0, 100, `${key}.quality_floor`)
  integerIn(delta, caps.quality_delta_min ?? -20, caps.quality_delta_max ?? 20, `${key}.quality_delta`)
  integerIn(fatigue, -10, 10, `${key}.fatigue_delta`)
  integerIn(relief, 0, caps.handover_relief_max_permille, `${key}.handover_relief_permille`)
}

const professionsDoc = JSON.parse(readFileSync('docs/work_item_professions.json', 'utf8'))
const professions = new Set(professionsDoc.professions || [])
for (const [alias, target] of Object.entries(doc.role_aliases || {})) {
  if (!alias || !professions.has(target)) fail(`职业别名 ${alias} 目标不在冻结职业表中：${target}`)
}
const genres = new Set(['action', 'fantasy', 'scifi', 'daily', 'idol', 'sports'])
for (const role of professions) {
  if (!genres.has(doc.genre_by_role?.[role])) fail(`职业 ${role} 缺少合法专精题材`)
}

const payload = JSON.stringify({
  schema_version: doc.schema_version,
  defaults: doc.defaults,
  caps: doc.caps,
  role_aliases: doc.role_aliases,
  genre_by_role: doc.genre_by_role,
  talents: Object.fromEntries(actual.map((key) => [key, doc.talents[key]])),
})
if (payload.includes('APC_TALENTS')) fail('内容包含保留分隔符，无法生成 C++ 原始字符串')

const cppTarget = 'packages/game-core/src/v4/talent_effects_generated.cpp'
writeFileSync(cppTarget, `// 由 scripts/build-talent-map.mjs 从 ${source} 生成，请勿手改。
#include "apc/v4/talent_effects.hpp"

namespace apc::v4::talent_effects {

const char* embedded_map() {
    return R"APC_TALENTS(${payload})APC_TALENTS";
}

}  // namespace apc::v4::talent_effects
`)

const webTarget = 'apps/web/src/copy/talentEffects.generated.json'
writeFileSync(webTarget, `${JSON.stringify(JSON.parse(payload), null, 2)}\n`)
console.log(`八特性效果已打包：${actual.length} 个特性 -> ${cppTarget} / ${webTarget}`)
