// 员工人物卡 → 招聘内容候选的就绪判定与投影（议题 #234 / zm 裁决一）。
//
// 定位与 scripts/lib/event-content.mjs 相同：内容侧装载器，不是运行时。
// 构建期（scripts/build-staff-catalog.mjs）与规则样本（scripts/recruit.test.mjs）共用本模块，
// 保证"哪些卡可以进运行时"只有一处判定。
//
// 边界（议题 #234 已裁定）：
// - 只扩充候选来源：缺字段的卡（`contract_injection_ready=false` 或 `pending_fields` 非空）一律不入目录。
// - 卡内 `employment` 属内容侧提案（13 张写 temporary / 13 张写 core）；内容候选经 `hire_core` 入册，
//   而临时候选受 INV-01 的「周薪=(base+主能力×300)×120%、签约费=两周薪资」公式约束，卡值必然不符，
//   故注入时统一按核心候选投影，并在 bundle 里保留 `card_employment` 供内容侧追溯。
// - 卡值 `weekly_salary` / `signing_fee` 直接采用（M7_TEMP），不套 runtime 的 [PLACEHOLDER] 公式。
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { ABILITIES, PROFESSIONS, TALENT_ARCHETYPES } from './recruit-oracle.mjs'

// v4 存档 Staff 的 18 字段（与 packages/game-core/src/v4/model.cpp to_json(Staff) 同序）。
export const STAFF_ARCHIVE_KEYS = Object.freeze([
  'id', 'name', 'role', 'employment', 'abilities', 'experience', 'potential', 'revealed_potential',
  'talent_type', 'weekly_salary', 'signing_fee', 'fatigue', 'morale', 'release_after_week',
  'departure_warning', 'assignment_work_id', 'last_participation', 'temporary_contract',
])

// 入职快照必须干净：这四字段是运行期归属，卡上只能为 null。
const MUST_BE_NULL_KEYS = Object.freeze([
  'release_after_week', 'assignment_work_id', 'last_participation', 'temporary_contract',
])

export function staffCardIssues(doc, scope) {
  const issues = []
  const staff = doc?.staff
  if (!staff || typeof staff !== 'object' || Array.isArray(staff)) {
    return [`${scope}: 缺少 staff 对象`]
  }
  const missing = STAFF_ARCHIVE_KEYS.filter((key) => !(key in staff))
  if (missing.length > 0) issues.push(`${scope}: 缺 18 字段 ${missing.join(',')}`)
  const unknown = Object.keys(staff).filter((key) => !STAFF_ARCHIVE_KEYS.includes(key))
  if (unknown.length > 0) issues.push(`${scope}: 契约外字段 ${unknown.join(',')}`)
  if (issues.length > 0) return issues

  if (typeof staff.id !== 'string' || staff.id.length === 0) issues.push(`${scope}: staff.id 不能为空`)
  if (typeof staff.name !== 'string' || staff.name.length === 0) issues.push(`${scope}: staff.name 不能为空`)
  if (!PROFESSIONS.includes(staff.role)) issues.push(`${scope}: 职业不在八职业内 ${staff.role}`)
  if (!TALENT_ARCHETYPES.includes(staff.talent_type)) issues.push(`${scope}: talent_type 不在枚举内 ${staff.talent_type}`)
  if (!Number.isInteger(staff.weekly_salary) || staff.weekly_salary <= 0) issues.push(`${scope}: weekly_salary 必须为正整数`)
  if (!Number.isInteger(staff.signing_fee) || staff.signing_fee < 0) issues.push(`${scope}: signing_fee 必须为非负整数`)
  if (!Number.isInteger(staff.fatigue) || staff.fatigue < 0 || staff.fatigue > 100) issues.push(`${scope}: fatigue 越界`)
  if (!Number.isInteger(staff.morale) || staff.morale < 0 || staff.morale > 100) issues.push(`${scope}: morale 越界`)
  if (typeof staff.departure_warning !== 'boolean') issues.push(`${scope}: departure_warning 必须是布尔`)
  for (const key of MUST_BE_NULL_KEYS) {
    if (staff[key] !== null) issues.push(`${scope}: ${key} 入职快照必须为 null`)
  }
  for (const [field, checker] of [['abilities', isInt], ['experience', isInt], ['potential', isInt]]) {
    const node = staff[field]
    const keys = node && typeof node === 'object' ? Object.keys(node) : []
    if (keys.length !== ABILITIES.length || !ABILITIES.every((ability) => ability in node)) {
      issues.push(`${scope}: ${field} 必须恰好七维`)
      continue
    }
    for (const ability of ABILITIES) if (!checker(node[ability])) issues.push(`${scope}: ${field}.${ability} 非法`)
  }
  const revealed = staff.revealed_potential
  const revealedKeys = revealed && typeof revealed === 'object' ? Object.keys(revealed) : []
  if (revealedKeys.length !== ABILITIES.length || !ABILITIES.every((ability) => ability in revealed)) {
    issues.push(`${scope}: revealed_potential 必须恰好七维`)
  } else {
    for (const ability of ABILITIES) if (revealed[ability] !== false) issues.push(`${scope}: revealed_potential.${ability} 必须为 false`)
  }
  if (!issues.some((issue) => issue.includes('abilities 必须恰好七维'))) {
    for (const ability of ABILITIES) {
      const value = staff.abilities[ability]
      if (Number.isInteger(value) && (value < 0 || value > 100)) issues.push(`${scope}: abilities.${ability} 越界 ${value}`)
    }
  }
  if (!issues.some((issue) => issue.includes('potential 必须恰好七维'))) {
    for (const ability of ABILITIES) {
      const potential = staff.potential[ability]
      const abilityValue = staff.abilities?.[ability]
      if (!Number.isInteger(potential) || potential > 100) issues.push(`${scope}: potential.${ability} 非法`)
      else if (Number.isInteger(abilityValue) && potential < abilityValue) issues.push(`${scope}: potential.${ability} 低于当前能力`)
    }
  }
  return issues
}

function isInt(value) {
  return Number.isInteger(value)
}

// 未就绪判定：返回拒绝理由，null 表示可注入。
export function staffCardBlockReason(doc, scope) {
  if (doc?.contract_injection_ready !== true) {
    return `contract_injection_ready=${JSON.stringify(doc?.contract_injection_ready ?? null)}`
  }
  const pending = Array.isArray(doc.pending_fields) ? doc.pending_fields : []
  if (pending.length > 0) {
    return `pending_fields 非空: ${pending.map((entry) => entry.field).join(',')}`
  }
  const issues = staffCardIssues(doc, scope)
  if (issues.length > 0) return issues.join('; ')
  return null
}

// 投影成运行时 Staff 的存档形状（键序与 to_json(Staff) 一致，employment 归一为核心）。
// 人物卡只保存 18 个内容字段；forced_rest_weeks 是运行期状态，入职默认 0。
export function projectStaffCard(staff) {
  const projected = {}
  for (const key of STAFF_ARCHIVE_KEYS) {
    projected[key] = key === 'employment' ? 'core' : staff[key]
    if (key === 'departure_warning') projected.forced_rest_weeks = 0
  }
  return projected
}

export function loadStaffCards(dir = 'content/staff') {
  const files = readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
  const cards = []
  const blocked = []
  for (const file of files) {
    const scope = `${dir}/${file}`
    const doc = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    const reason = staffCardBlockReason(doc, scope)
    if (reason !== null) {
      blocked.push({
        card_id: doc?.card_id ?? scope,
        staff_id: doc?.staff?.id ?? '',
        status: doc?.status ?? '',
        pending_fields: (doc?.pending_fields ?? []).map((entry) => entry.field),
        reason,
      })
      continue
    }
    cards.push({
      card_id: doc.card_id,
      staff: projectStaffCard(doc.staff),
      card_employment: doc.staff.employment,
    })
  }
  // 目录定序：按 staff.id 升序，保证运行时的可用卡表与抽取结果可复现。
  cards.sort((a, b) => (a.staff.id < b.staff.id ? -1 : a.staff.id > b.staff.id ? 1 : 0))
  blocked.sort((a, b) => (a.staff_id < b.staff_id ? -1 : a.staff_id > b.staff_id ? 1 : 0))
  return { cards, blocked }
}
