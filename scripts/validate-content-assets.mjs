#!/usr/bin/env node
// Issue #186 首发内容资产全量校验脚本（含一致性、旧六维残留、开局逐周现金流与全模板边界校验）
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

import { loadEventCards } from './lib/event-content.mjs'
import { validateCard, formatIssue } from './lib/event-schema.mjs'
import { ABILITIES, PROFESSIONS, TALENT_ARCHETYPES, generateCandidateFromTemplate } from './lib/recruit-oracle.mjs'
import { instantiateEventFromTemplate } from './lib/event-template-oracle.mjs'
import { GENRES, SCALES, generateOfferFromMatrix, blueprintMetrics, registeredCells } from './lib/market-oracle.mjs'
import { loadPartnerCatalog } from './lib/partner-oracle.mjs'
import { loadMarketProjectCards, loadOriginalProjectCards } from './lib/project-content.mjs'
import { validateCard as validateGenericCard, instantiate as instantiateGenericCard, validateInstance as validateGenericInstance } from './lib/generic-content.mjs'

const errors = []
const fail = (scope, msg) => errors.push(`[${scope}] ${msg}`)
const LEGACY_KEYS = ['drawing', 'management', 'postproduction']
const V4_STAFF_KEYS = [
  'id', 'name', 'role', 'employment', 'abilities', 'experience', 'potential', 'revealed_potential',
  'talent_type', 'weekly_salary', 'signing_fee', 'fatigue', 'morale', 'release_after_week',
  'departure_warning', 'forced_rest_weeks', 'assignment_work_id', 'last_participation', 'temporary_contract',
]
// 人物卡源文件只写内容字段；forced_rest_weeks 是入职时注入的运行期状态。
const CONTENT_STAFF_KEYS = V4_STAFF_KEYS.filter((field) => field !== 'forced_rest_weeks')

// 剧场版三档已随 DEC-PROD-008 注册，无整格 pending；TV-大矩阵同样已注册，
// 但其原创卡 proj_iron_vanguard 暂留提案通道外（review_staff_proposal 尚未接收 tier）。
const PENDING_CELLS = new Set()
const PENDING_ORIGINAL_PROPOSAL_CARDS = new Set(['proj_iron_vanguard'])
let pendingBlueprintRefs = 0
function checkBlueprintRef(scope, item) {
  const cell = item.matrix_cell ?? `${item.scale}_${item.tier}`
  const status = item.blueprint_status ?? 'registered'
  if (status === 'pending') {
    const pendingOriginalProposal = scope.replaceAll('\\', '/').startsWith('content/projects/') && item.source_type === 'original' &&
      PENDING_ORIGINAL_PROPOSAL_CARDS.has(item.id) && cell === 'tv_large'
    if (!PENDING_CELLS.has(cell) && !pendingOriginalProposal) fail(scope, `未注册引用不允许出现在当前矩阵格/业务入口，当前 ${cell}`)
    pendingBlueprintRefs++
    return
  }
  if (!registeredCells().includes(cell)) fail(scope, `矩阵格未注册蓝图: ${cell}`)
  const doc = `docs/blueprints/${item.blueprint_id}.blueprint.json`
  if (!existsSync(doc)) fail(scope, `引用蓝图不存在: ${item.blueprint_id}`)
  else {
    const parsed = JSON.parse(readFileSync(doc, 'utf8'))
    if (parsed.id !== item.blueprint_id) fail(scope, `蓝图 id 与文件名不一致: ${parsed.id}`)
    if (parsed.episode_count !== item.episode_count) {
      fail(scope, `集数与蓝图不一致: 内容 ${item.episode_count} vs ${item.blueprint_id} ${parsed.episode_count}`)
    }
  }
  if (item.baseline) {
    const metrics = blueprintMetrics(item.blueprint_id)
    if (metrics.total_work !== item.baseline.total_work ||
        metrics.non_outsourceable_work !== item.baseline.non_outsourceable_total) {
      fail(scope, `基线工作量与已注册蓝图不一致: ${JSON.stringify([item.baseline.total_work, item.baseline.non_outsourceable_total])} vs ${JSON.stringify([metrics.total_work, metrics.non_outsourceable_work])}`)
    }
  }
}

// 1. 人物卡校验 (>= 12 张合法八职业卡 + 一致性与无旧六维残留)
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

  const missingStaffKeys = CONTENT_STAFF_KEYS.filter((field) => !(field in s))
  const unknownStaffKeys = Object.keys(s).filter((field) => !CONTENT_STAFF_KEYS.includes(field))
  if (missingStaffKeys.length > 0) fail(path, `缺少当前 V4 Staff 字段: ${missingStaffKeys.join(', ')}`)
  if (unknownStaffKeys.length > 0) fail(path, `包含当前 V4 Staff Schema 未定义字段: ${unknownStaffKeys.join(', ')}`)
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

  // 一致性检查：contract_injection_ready vs 薪资与 pending_fields
  const hasSalary = Number.isInteger(s.weekly_salary) && s.weekly_salary > 0 && Number.isInteger(s.signing_fee) && s.signing_fee >= 0
  if (doc.contract_injection_ready === true) {
    if (!hasSalary) fail(path, 'contract_injection_ready=true 但薪资字段未填正整数')
    if (Array.isArray(doc.pending_fields) && doc.pending_fields.length > 0) {
      fail(path, 'contract_injection_ready=true 但 pending_fields 非空')
    }
    if (typeof doc.tuning?.salary_status === 'string' && doc.tuning.salary_status.includes('置 null')) {
      fail(path, 'contract_injection_ready=true 但 tuning.salary_status 仍写置 null')
    }
  }

  // 旧六维说明残留检查
  const policyText = [
    doc.tuning?.ability_key_policy ?? '',
    doc.content_proposals?.secondary_strength ?? '',
    ...(doc.content_proposals?.integration_gaps ?? []),
  ].join(' ')
  for (const lk of LEGACY_KEYS) {
    if (policyText.includes(lk)) fail(path, `说明字段残留旧六维键名: ${lk}`)
  }
  if (policyText.includes('六字段') || policyText.includes('六能力')) {
    fail(path, '说明字段残留“六字段/六能力”过期口径')
  }

  if (PROFESSIONS.includes(s.role)) {
    valid8ProfCount += 1
  } else if (doc.status !== 'pending_role_adjudication') {
    fail(path, `非八职业 ${s.role} 未标记 pending_role_adjudication`)
  }
}
if (valid8ProfCount < 12) fail('content/staff', `合法八职业人物卡不足 12 张（当前 ${valid8ProfCount}）`)

// 2. 通用简历模板校验 (>= 20 套，多种子边界检查)
const resumeTplDoc = JSON.parse(readFileSync('content/templates/resume_templates.json', 'utf8'))
const resumeTemplates = resumeTplDoc.templates ?? []
if (resumeTemplates.length < 20) fail('resume_templates', `不足 20 套（当前 ${resumeTemplates.length}）`)
const resumeProfs = new Set()
for (const tpl of resumeTemplates) {
  if (!PROFESSIONS.includes(tpl.profession)) fail(tpl.template_id, `非法职业 ${tpl.profession}`)
  resumeProfs.add(tpl.profession)
  if (!TALENT_ARCHETYPES.includes(tpl.talent_archetype)) fail(tpl.template_id, `非法天赋 ${tpl.talent_archetype}`)
  for (const seed of [1001, 4096]) {
    const cand = generateCandidateFromTemplate(seed, 1, 0, tpl)
    if (Object.keys(cand.staff.abilities).length !== 7) fail(tpl.template_id, '生成结果非七维')
    const missingGeneratedKeys = V4_STAFF_KEYS.filter((field) => !(field in cand.staff))
    const unknownGeneratedKeys = Object.keys(cand.staff).filter((field) => !V4_STAFF_KEYS.includes(field))
    if (missingGeneratedKeys.length > 0) fail(tpl.template_id, `生成 Staff 缺少 V4 字段: ${missingGeneratedKeys.join(', ')}`)
    if (unknownGeneratedKeys.length > 0) fail(tpl.template_id, `生成 Staff 包含未知字段: ${unknownGeneratedKeys.join(', ')}`)
  }
}
if (resumeProfs.size !== 8) fail('resume_templates', '未覆盖全部 8 个职业')

// 3. 事件卡校验 (>= 12 张)
const { cards: eventCards, issues: eventIssues } = loadEventCards()
if (eventIssues.length > 0) {
  for (const iss of eventIssues) fail('content/events', formatIssue(iss))
}
if (eventCards.length < 12) fail('content/events', `事件卡不足 12 张（当前 ${eventCards.length}）`)

// 4. 通用事件模板校验 (>= 30 套，多种子校验)
const evtTplDoc = JSON.parse(readFileSync('content/templates/event_templates.json', 'utf8'))
const eventTemplates = evtTplDoc.templates ?? []
if (eventTemplates.length < 30) fail('event_templates', `不足 30 套（当前 ${eventTemplates.length}）`)
eventTemplates.forEach((tpl, idx) => {
  for (const seed of [2026, 8888]) {
    const inst = instantiateEventFromTemplate(seed, 4, idx, tpl)
    const issues = validateCard(inst, `event_templates[${tpl.template_id}]`)
    for (const iss of issues) fail(tpl.template_id, formatIssue(iss))
  }
})

// 5. 企划卡完整字段校验 (>= 12 张)
const projectFiles = readdirSync('content/projects').filter((f) => f.endsWith('.json')).sort()
if (projectFiles.length < 12) fail('content/projects', `企划卡不足 12 张（当前 ${projectFiles.length}）`)
const projectIds = new Set()
const VALID_SOURCES = ['original', 'manga', 'light_novel', 'game']
for (const file of projectFiles) {
  const path = join('content/projects', file)
  const p = JSON.parse(readFileSync(path, 'utf8'))
  if (projectIds.has(p.id)) fail(path, `重复企划 id: ${p.id}`)
  projectIds.add(p.id)
  if (!VALID_SOURCES.includes(p.source_type)) fail(path, `未知来源: ${p.source_type}`)
  if (!GENRES.includes(p.genre)) fail(path, `未知题材: ${p.genre}`)
  if (!SCALES.includes(p.scale)) fail(path, `未知规模: ${p.scale}`)
  if (!Number.isInteger(p.episode_count) || p.episode_count <= 0) fail(path, 'episode_count 必须为正整数')
  if (!Number.isInteger(p.contract_budget) || p.contract_budget <= 0) fail(path, 'contract_budget 必须为正整数')
  if (!Number.isInteger(p.duration_weeks) || p.duration_weeks <= 0) fail(path, 'duration_weeks 必须为正整数')
  if (!Number.isInteger(p.deposit_rate_permille) || p.deposit_rate_permille < 0 || p.deposit_rate_permille > 200) {
    fail(path, 'deposit_rate_permille 必须在 0..200')
  }
  if (!Array.isArray(p.allowed_cooperation) || p.allowed_cooperation.length === 0) {
    fail(path, 'allowed_cooperation 必须为非空数组')
  }
  if (p.source_type === 'original' && p.allowed_cooperation.includes('contract')) {
    fail(path, '原创企划不得允许承制 (contract)')
  }
  checkBlueprintRef(path, p)
}

// 6. 通用企划基准模板校验 (>= 24 套，4x3 每格 >= 2 套)
const projTplDoc = JSON.parse(readFileSync('content/templates/project_templates.json', 'utf8'))
const projectTemplates = projTplDoc.templates ?? []
if (projectTemplates.length < 24) fail('project_templates', `不足 24 套（当前 ${projectTemplates.length}）`)
const cellCounts = {}
projectTemplates.forEach((tpl, idx) => {
  cellCounts[tpl.matrix_cell] = (cellCounts[tpl.matrix_cell] ?? 0) + 1
  checkBlueprintRef(tpl.template_id, tpl)
  const offer = generateOfferFromMatrix(42, 1, idx, tpl)
  if (!(offer.contract_budget > 0 && offer.duration_weeks > 0 && offer.deposit_amount > 0)) {
    fail(tpl.template_id, '生成企划关键数值非法')
  }
})
if (Object.keys(cellCounts).length !== 12 || Object.values(cellCounts).some((c) => c < 2)) {
  fail('project_templates', `4x3 矩阵覆盖不足: ${JSON.stringify(cellCounts)}`)
}

// 6b. 正式企划卡运行时目录分流：原创卡与改编市场卡必须分轨，且市场八个已注册矩阵格均有内容。
{
  const registered = new Set(readdirSync('docs/blueprints').filter((name) => name.endsWith('.blueprint.json'))
    .map((name) => name.replace(/\.blueprint\.json$/, '')))
  const originals = loadOriginalProjectCards(registered)
  const market = loadMarketProjectCards(registered)
  for (const issue of [...originals.issues, ...market.issues]) fail('project_content', issue)
  if (originals.cards.some((card) => card.source_type !== 'original')) {
    fail('project_content', '员工提案目录混入了非原创内容卡')
  }
  if (market.cards.some((card) => !['manga', 'light_novel', 'game'].includes(card.source_type))) {
    fail('project_content', '市场目录混入原创卡或未知来源')
  }
  const marketCells = new Set(market.cards.map((card) => `${card.scale}_${card.tier}`))
  for (const cell of registeredCells()) {
    if (!marketCells.has(cell)) fail('project_content', `市场矩阵格缺少正式改编卡: ${cell}`)
  }
}

// 6c. 通用随机企划卡：规则模型、来源分轨、蓝图引用和生成实例必须可校验。
{
  const doc = JSON.parse(readFileSync('content/generic/project_cards.json', 'utf8'))
  const cards = doc.cards ?? []
  if (doc.schema_version !== 1 || cards.length < 2) fail('generic_project_cards', 'schema_version 必须为 1，且原创/市场通用卡均须存在')
  const ids = new Set()
  const kinds = new Set()
  const registered = new Set(readdirSync('docs/blueprints').filter((name) => name.endsWith('.blueprint.json'))
    .map((name) => name.replace(/\.blueprint\.json$/, '')))
  for (const card of cards) {
    for (const issue of validateGenericCard(card)) fail(`generic:${card.card_id}`, issue)
    if (ids.has(card.card_id)) fail('generic_project_cards', `重复 card_id: ${card.card_id}`)
    ids.add(card.card_id)
    kinds.add(card.kind)
    for (const blueprintId of card.candidates?.blueprint_id ?? []) {
      if (!registered.has(blueprintId)) fail(card.card_id, `引用未注册蓝图: ${blueprintId}`)
    }
    for (const seed of [20261213, 4242]) {
      const instance = instantiateGenericCard(seed, 3, 0, card)
      for (const issue of validateGenericInstance(instance)) fail(card.card_id, issue)
      if (!registered.has(instance.blueprint_id)) fail(card.card_id, `生成实例引用未注册蓝图: ${instance.blueprint_id}`)
    }
  }
  if (!kinds.has('original') || !kinds.has('market')) fail('generic_project_cards', '必须同时覆盖 original 与 market 两个业务来源')
}

// 7. 固定初始团队配置校验（恰好 1 监督 + 1 演出 + 逐周现金流 > 0）
const opening = JSON.parse(readFileSync('content/opening/starting_team.json', 'utf8'))
if ((opening.members ?? []).length !== 4) fail('starting_team', '初始团队人数必须为 4')
const roles = opening.members.map((m) => m.role)
if (roles.filter((r) => r === '监督').length !== 1) fail('starting_team', '监督必须恰好 1 人')
if (roles.filter((r) => r === '演出').length !== 1) fail('starting_team', '演出必须恰好 1 人')
for (const m of opening.members) {
  if (!existsSync(m.card_path)) fail('starting_team', `成员卡片不存在: ${m.card_path}`)
}
const fv = opening.first_project_verification
if (fv.estimated_14w_internal_capacity < fv.non_outsourceable_work) {
  fail('starting_team', '首作社内产能不足以覆盖不可外包工作量')
}
if (!(fv.weekly_cashflow_contract_mode?.min_balance > 0) || !(fv.weekly_cashflow_committee_10pct_mode?.min_balance > 0)) {
  fail('starting_team', '首作逐周现金流存在负余额风险')
}

// 7b. 现金流必须由 cashflow_inputs 重算，并与 Runtime 源码里的成本常量对齐。
// 目的：#186 的「首作现金闭环可手算」不能只是一段手抄数字——Runtime 改了口径，这里就得红。
{
  const ci = fv.cashflow_inputs
  const basis = fv.runtime_cost_basis
  if (!ci || !basis) {
    fail('starting_team', '缺少 cashflow_inputs / runtime_cost_basis，逐周现金流无法复核')
  } else {
    const kernel = readFileSync('packages/game-core/src/v4/kernel.cpp', 'utf8')
    const cppArray = (name) => {
      const m = kernel.match(new RegExp(`constexpr\\s+\\w+\\s+${name}\\[\\]\\s*=\\s*\\{([^}]*)\\}`))
      return m ? m[1].split(',').map((s) => Number(s.trim())).filter(Number.isFinite) : null
    }
    const maintenance = cppArray('maintenance')
    const capacities = cppArray('capacities')
    const productionBase = Number(kernel.match(/weekly_production_cost[\s\S]{0,160}?base\s*=\s*(\d+)/)?.[1])
    if (!maintenance || !capacities || !Number.isFinite(productionBase)) {
      fail('starting_team', '无法从 kernel.cpp 读出运营/编制/制作费常量，现金流口径校验失效')
    } else {
      for (const level of [0, 1, 2]) {
        if (basis.operations_per_week[`level_${level}`] !== maintenance[level]) {
          fail('starting_team', `运营费与 Runtime 不一致: Lv.${level} 卡片 ${basis.operations_per_week[`level_${level}`]} vs kernel ${maintenance[level]}`)
        }
      }
      if (basis.core_staff_capacity.level_0 !== capacities[0]) {
        fail('starting_team', `Lv.0 核心编制上限与 Runtime 不一致: ${basis.core_staff_capacity.level_0} vs ${capacities[0]}`)
      }
      if (basis.production_per_week.normal !== productionBase) {
        fail('starting_team', `周制作费与 Runtime 不一致: ${basis.production_per_week.normal} vs ${productionBase}`)
      }
      if (opening.initial_company_state.facility_level !== ci.facility_level) {
        fail('starting_team', '开局设施等级与现金流模型使用的等级不一致')
      }
      const payroll = opening.members.reduce((sum, m) => sum + m.weekly_salary_m7_temp, 0)
      if (payroll !== ci.weekly_core_payroll) fail('starting_team', `周薪合计与成员卡不一致: ${ci.weekly_core_payroll} vs ${payroll}`)
      const deposit = Math.floor(ci.contract_budget / 1000) * ci.deposit_rate_permille
        + Math.floor((ci.contract_budget % 1000) * ci.deposit_rate_permille / 1000)
      if (deposit !== ci.deposit_amount) fail('starting_team', `定金与 Runtime 公式不一致: ${ci.deposit_amount} vs ${deposit}`)
      if (Math.round(fv.outsourced_or_temp_work * basis.outsourcing.price_per_unit_range[1]) !== ci.outsourcing_total) {
        fail('starting_team', `外包全额预付与点数×单价不一致: ${ci.outsourcing_total}`)
      }

      const weeklyFixed = ci.operations_per_week + ci.production_per_week + ci.weekly_core_payroll
      const schedule = (mode) => {
        const rows = []
        let balance = ci.opening_funds
        const push = (week, delta) => { balance += delta; if (delta !== 0) rows.push({ week, delta, balance }) }
        push(0, -ci.deposit_amount)
        push(1, ci.contract_budget)
        if (mode === 'committee_10pct') {
          const gross = (ci.contract_budget * 2 * ci.committee_investment_percent) / 100
          push(1, -(gross - ci.deposit_amount))   // 锁定期内定金全额抵扣应付投资
        }
        push(ci.outsourcing_sign_week, -ci.outsourcing_total)
        for (let week = 1; week <= ci.duration_weeks; week += 1) push(week, -weeklyFixed)
        return rows
      }
      for (const [key, mode] of [['weekly_cashflow_contract_mode', 'contract'], ['weekly_cashflow_committee_10pct_mode', 'committee_10pct']]) {
        const expected = schedule(mode)
        const actual = fv[key]?.weeks ?? []
        if (actual.length !== expected.length) fail('starting_team', `${key} 行数与重算结果不一致: ${actual.length} vs ${expected.length}`)
        expected.forEach((row, i) => {
          const got = actual[i]
          if (!got || got.week !== row.week || got.delta !== row.delta || got.balance !== row.balance) {
            fail('starting_team', `${key} 第 ${i} 行与重算不一致: ${JSON.stringify(got)} vs ${JSON.stringify(row)}`)
          }
        })
        if (fv[key].min_balance !== Math.min(...expected.map((r) => r.balance))) fail('starting_team', `${key}.min_balance 过期`)
        if (fv[key].end_balance_w14 !== expected[expected.length - 1].balance) fail('starting_team', `${key}.end_balance_w14 过期`)
      }
      const totalCost = ci.deposit_amount + ci.weekly_core_payroll * ci.duration_weeks
        + (ci.operations_per_week + ci.production_per_week) * ci.duration_weeks + ci.outsourcing_total
      if (fv.total_direct_cost !== totalCost) fail('starting_team', `总直接成本重算不一致: ${totalCost} vs ${fv.total_direct_cost}`)
      if (fv.net_cash_after_14w_contract_settlement !== ci.opening_funds + ci.contract_budget - totalCost) {
        fail('starting_team', '净现金与总直接成本不自洽')
      }
    }
  }
}

// issue #6 B：伙伴目录（content/partners）——结构与可达成性口径。
// 字段合法性由 scripts/build-partner-catalog.mjs 在打包前把关，这里补跨文件与数值可达性检查。
const partnerDocs = loadPartnerCatalog()
{
  const seenPartnerIds = new Set()
  const seenChannels = new Set()
  for (const doc of partnerDocs) {
    const scope = `partners/${doc.id}`
    if (seenPartnerIds.has(doc.id)) fail(scope, '伙伴 id 重复')
    seenPartnerIds.add(doc.id)
    for (const channel of doc.channels ?? []) {
      if (seenChannels.has(channel)) fail(scope, `渠道 ${channel} 已被其它伙伴占用（M0:99 渠道唯一）`)
      seenChannels.add(channel)
    }
    if (!Number.isInteger(doc.prestige) || doc.prestige < 0 || doc.prestige > 100) fail(scope, 'prestige 必须在 0..100')
    if (!Number.isInteger(doc.relationship) || doc.relationship < 0 || doc.relationship > 100) fail(scope, 'relationship 必须在 0..100')
    const threshold = doc.unlock?.min_company_reputation ?? 0
    if (doc.status === 'known' && threshold !== 0) fail(scope, 'known 伙伴不得带解锁门槛（初始即可用）')
    if (doc.status === 'unavailable') {
      if (threshold <= 100) fail(scope, 'unavailable 伙伴门槛必须高于初始声望 100')
      // [M7_TEMP] 门槛可达性：S 级交付 +8 声望，120 以内约 3 部佳作可及，超出视为不可达。
      if (threshold > 200) fail(scope, `unavailable 门槛 ${threshold} 超出当前声望经济可达范围（>200）`)
    }
  }
  const knownAtStart = partnerDocs.filter((doc) => doc.status === 'known').length
  if (knownAtStart < 1) fail('partners', '开局必须至少有一家 known 伙伴可组委员会')
}

if (errors.length > 0) {
  console.error(`内容资产校验失败（${errors.length} 项）：`)
  for (const e of errors) console.error(`  ${e}`)
  process.exit(1)
}

console.log('Issue #186 内容资产全量校验通过：')
console.log(`  - 人物卡: ${staffFiles.length} 张（合法八职业 ${valid8ProfCount} 张 + 1 张待裁决，一致性与七维口径通过）`)
console.log(`  - 通用简历模板: ${resumeTemplates.length} 套（覆盖 ${resumeProfs.size} 职业）`)
console.log(`  - 事件卡: ${eventCards.length} 张`)
console.log(`  - 通用事件模板: ${eventTemplates.length} 套`)
console.log(`  - 企划卡: ${projectFiles.length} 张`)
console.log(`  - 通用企划基准模板: ${projectTemplates.length} 套（4x3 矩阵 12 格全覆盖）`)
console.log(`  - 待注册蓝图引用: ${pendingBlueprintRefs} 条（TV-大 / 剧场版，均属未裁决矩阵格）`)
console.log(`  - 固定初始团队: ${opening.members.length} 人（${roles.join(' / ')}，承制与 10% 委员会逐周现金流均 > 0）`)
console.log(`  - 伙伴目录: ${partnerDocs.length} 家（开局 known ${partnerDocs.filter((d) => d.status === 'known').length} 家，渠道互不重复）`)
