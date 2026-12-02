#!/usr/bin/env node
// Issue #186 首发内容资产全量校验脚本
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

import { loadEventCards } from './lib/event-content.mjs'
import { validateCard, formatIssue } from './lib/event-schema.mjs'
import { ABILITIES, PROFESSIONS, TALENT_ARCHETYPES, generateCandidateFromTemplate } from './lib/recruit-oracle.mjs'
import { instantiateEventFromTemplate } from './lib/event-template-oracle.mjs'
import { GENRES, SCALES, generateOfferFromMatrix } from './lib/market-oracle.mjs'

const errors = []
const fail = (scope, msg) => errors.push(`[${scope}] ${msg}`)

// 1. 人物卡校验 (>= 12 张合法八职业卡)
const staffFiles = readdirSync('content/staff').filter((f) => f.endsWith('.json')).sort()
const staffIds = new Set()
let valid8ProfCount = 0
for (const file of staffFiles) {
  const path = join('content/staff', file)
  const doc = JSON.parse(readFileSync(path, 'utf8'))
  const s = doc.staff
  if (!s || !s.id) { fail(path, '缺少 staff.id'); continue }
  if (staffIds.has(s.id)) fail(path, `重复 id: ${s.id}`)
  staffIds.add(s.id)

  for (const field of ['dispatch_ability', 'dispatch_until_week', 'release_after_week', 'rest_until_week']) {
    if (!(field in s)) fail(path, `缺少 V4 字段: ${field}`)
  }
  const abKeys = Object.keys(s.abilities ?? {})
  if (abKeys.length !== 7 || !ABILITIES.every((k) => abKeys.includes(k))) {
    fail(path, `abilities 必须为七维: ${ABILITIES.join(',')}`)
  }
  for (const k of ABILITIES) {
    const v = s.abilities?.[k]
    const p = s.potential?.[k]
    if (!Number.isInteger(v) || v < 0 || v > 100) fail(path, `abilities.${k} 越界`)
    if (!Number.isInteger(p) || p < v || p > 100) fail(path, `potential.${k} 必须 >= abilities.${k} 且 <= 100`)
    if (s.revealed_potential?.[k] !== false) fail(path, `revealed_potential.${k} 必须为 false`)
  }
  if (!TALENT_ARCHETYPES.includes(s.talent_type)) {
    fail(path, `talent_type 不在 V4 枚举内: ${s.talent_type}`)
  }
  if (PROFESSIONS.includes(s.role)) {
    valid8ProfCount += 1
  } else if (doc.status !== 'pending_role_adjudication') {
    fail(path, `非八职业 ${s.role} 未标记 pending_role_adjudication`)
  }
}
if (valid8ProfCount < 12) fail('content/staff', `合法八职业人物卡不足 12 张（当前 ${valid8ProfCount}）`)

// 2. 通用简历模板校验 (>= 20 套)
const resumeTplDoc = JSON.parse(readFileSync('content/templates/resume_templates.json', 'utf8'))
const resumeTemplates = resumeTplDoc.templates ?? []
if (resumeTemplates.length < 20) fail('resume_templates', `不足 20 套（当前 ${resumeTemplates.length}）`)
const resumeProfs = new Set()
for (const tpl of resumeTemplates) {
  if (!PROFESSIONS.includes(tpl.profession)) fail(tpl.template_id, `非法职业 ${tpl.profession}`)
  resumeProfs.add(tpl.profession)
  if (!TALENT_ARCHETYPES.includes(tpl.talent_archetype)) fail(tpl.template_id, `非法天赋 ${tpl.talent_archetype}`)
  const cand = generateCandidateFromTemplate(1001, 1, 0, tpl)
  if (Object.keys(cand.staff.abilities).length !== 7) fail(tpl.template_id, '生成结果非七维')
}
if (resumeProfs.size !== 8) fail('resume_templates', '未覆盖全部 8 个职业')

// 3. 事件卡校验 (>= 12 张)
const { cards: eventCards, issues: eventIssues } = loadEventCards()
if (eventIssues.length > 0) {
  for (const iss of eventIssues) fail('content/events', formatIssue(iss))
}
if (eventCards.length < 12) fail('content/events', `事件卡不足 12 张（当前 ${eventCards.length}）`)

// 4. 通用事件模板校验 (>= 30 套)
const evtTplDoc = JSON.parse(readFileSync('content/templates/event_templates.json', 'utf8'))
const eventTemplates = evtTplDoc.templates ?? []
if (eventTemplates.length < 30) fail('event_templates', `不足 30 套（当前 ${eventTemplates.length}）`)
eventTemplates.forEach((tpl, idx) => {
  const inst = instantiateEventFromTemplate(2026, 4, idx, tpl)
  const issues = validateCard(inst, `event_templates[${tpl.template_id}]`)
  for (const iss of issues) fail(tpl.template_id, formatIssue(iss))
})

// 5. 企划卡校验 (>= 12 张)
const projectFiles = readdirSync('content/projects').filter((f) => f.endsWith('.json')).sort()
if (projectFiles.length < 12) fail('content/projects', `企划卡不足 12 张（当前 ${projectFiles.length}）`)
const projectIds = new Set()
for (const file of projectFiles) {
  const path = join('content/projects', file)
  const p = JSON.parse(readFileSync(path, 'utf8'))
  if (projectIds.has(p.id)) fail(path, `重复企划 id: ${p.id}`)
  projectIds.add(p.id)
  if (!GENRES.includes(p.genre)) fail(path, `未知题材: ${p.genre}`)
  if (!SCALES.includes(p.scale)) fail(path, `未知规模: ${p.scale}`)
  if (!existsSync(`docs/blueprints/${p.blueprint_id}.blueprint.json`)) {
    fail(path, `引用蓝图不存在: ${p.blueprint_id}`)
  }
  if (p.source_type === 'original' && p.allowed_cooperation.includes('contract')) {
    fail(path, '原创企划不得允许承制 (contract)')
  }
}

// 6. 通用企划基准模板校验 (>= 24 套，4x3 每格 >= 2 套)
const projTplDoc = JSON.parse(readFileSync('content/templates/project_templates.json', 'utf8'))
const projectTemplates = projTplDoc.templates ?? []
if (projectTemplates.length < 24) fail('project_templates', `不足 24 套（当前 ${projectTemplates.length}）`)
const cellCounts = {}
projectTemplates.forEach((tpl, idx) => {
  cellCounts[tpl.matrix_cell] = (cellCounts[tpl.matrix_cell] ?? 0) + 1
  if (!existsSync(`docs/blueprints/${tpl.blueprint_id}.blueprint.json`)) {
    fail(tpl.template_id, `引用蓝图不存在: ${tpl.blueprint_id}`)
  }
  const offer = generateOfferFromMatrix(42, 1, idx, tpl)
  if (!(offer.contract_budget > 0 && offer.duration_weeks > 0 && offer.deposit_amount > 0)) {
    fail(tpl.template_id, '生成企划关键数值非法')
  }
})
if (Object.keys(cellCounts).length !== 12 || Object.values(cellCounts).some((c) => c < 2)) {
  fail('project_templates', `4x3 矩阵覆盖不足: ${JSON.stringify(cellCounts)}`)
}

// 7. 固定初始团队配置校验
const opening = JSON.parse(readFileSync('content/opening/starting_team.json', 'utf8'))
if ((opening.members ?? []).length !== 4) fail('starting_team', '初始团队人数必须为 4')
const roles = opening.members.map((m) => m.role)
if (!roles.includes('监督') || !roles.includes('演出')) fail('starting_team', '必须包含 1 名监督与 1 名演出')
for (const m of opening.members) {
  if (!existsSync(m.card_path)) fail('starting_team', `成员卡片不存在: ${m.card_path}`)
}
const fv = opening.first_project_verification
if (fv.estimated_14w_internal_capacity < fv.non_outsourceable_work) {
  fail('starting_team', '首作社内产能不足以覆盖不可外包工作量')
}

if (errors.length > 0) {
  console.error(`内容资产校验失败（${errors.length} 项）：`)
  for (const e of errors) console.error(`  ${e}`)
  process.exit(1)
}

console.log('Issue #186 内容资产全量校验通过：')
console.log(`  - 人物卡: ${staffFiles.length} 张（合法八职业 ${valid8ProfCount} 张 + 1 张待裁决）`)
console.log(`  - 通用简历模板: ${resumeTemplates.length} 套（覆盖 ${resumeProfs.size} 职业）`)
console.log(`  - 事件卡: ${eventCards.length} 张`)
console.log(`  - 通用事件模板: ${eventTemplates.length} 套`)
console.log(`  - 企划卡: ${projectFiles.length} 张`)
console.log(`  - 通用企划基准模板: ${projectTemplates.length} 套（4x3 矩阵 12 格全覆盖）`)
console.log(`  - 固定初始团队: ${opening.members.length} 人（${roles.join(' / ')}）`)
