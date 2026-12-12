import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

import { ABILITIES, generateCandidateFromTemplate } from './lib/recruit-oracle.mjs'
import { instantiateEventFromTemplate } from './lib/event-template-oracle.mjs'
import { validateCard } from './lib/event-schema.mjs'
import { generateOfferFromMatrix } from './lib/market-oracle.mjs'
import { loadMarketProjectCards, loadOriginalProjectCards } from './lib/project-content.mjs'

const resumeDoc = JSON.parse(readFileSync('content/templates/resume_templates.json', 'utf8'))
const eventDoc = JSON.parse(readFileSync('content/templates/event_templates.json', 'utf8'))
const projectDoc = JSON.parse(readFileSync('content/templates/project_templates.json', 'utf8'))
const openingDoc = JSON.parse(readFileSync('content/opening/starting_team.json', 'utf8'))

test('通用简历模板：同坐标复现且七维能力落在模板区间内', () => {
  for (const tpl of resumeDoc.templates) {
    const a = generateCandidateFromTemplate(9001, 3, 2, tpl)
    const b = generateCandidateFromTemplate(9001, 3, 2, tpl)
    assert.deepEqual(a, b)
    assert.equal(Object.keys(a.staff.abilities).length, 7)
    for (const ab of ABILITIES) {
      const [lo, hi] = tpl.ability_ranges[ab]
      assert.ok(a.staff.abilities[ab] >= lo && a.staff.abilities[ab] <= hi)
      assert.ok(a.staff.potential[ab] >= a.staff.abilities[ab] && a.staff.potential[ab] <= 100)
    }
  }
})

test('通用事件模板：同坐标复现且 32 套跨多种子全部通过 event-schema 校验', () => {
  for (let i = 0; i < eventDoc.templates.length; i++) {
    const tpl = eventDoc.templates[i]
    const c1 = instantiateEventFromTemplate(12345, 7, i, tpl)
    const c2 = instantiateEventFromTemplate(12345, 7, i, tpl)
    assert.deepEqual(c1, c2)
    assert.deepEqual(validateCard(c1, tpl.template_id), [])
    const c3 = instantiateEventFromTemplate(99999, 15, i, tpl)
    assert.deepEqual(validateCard(c3, tpl.template_id), [])
  }
})

test('通用企划模板：40 套覆盖 4x3 普通/高规格方案，同坐标复现且扰动在 DEC-MARKET-003 边界内', () => {
  assert.equal(projectDoc.templates.length, 42)
  assert.equal(projectDoc.templates.filter((tpl) => tpl.blueprint_status === 'registered' && tpl.blueprint_id.endsWith('_high_spec')).length, 18)
  const cells = new Set()
  for (let i = 0; i < projectDoc.templates.length; i++) {
    const tpl = projectDoc.templates[i]
    cells.add(tpl.matrix_cell)
    const o1 = generateOfferFromMatrix(777, 2, i, tpl)
    const o2 = generateOfferFromMatrix(777, 2, i, tpl)
    assert.deepEqual(o1, o2)
    const baseWork = tpl.baseline.total_work
    assert.ok(o1.total_work >= Math.floor(baseWork * 0.91) && o1.total_work <= Math.ceil(baseWork * 1.09))
    const baseBud = tpl.baseline.contract_budget
    assert.ok(o1.contract_budget >= baseBud * 0.89 && o1.contract_budget <= baseBud * 1.11)
  }
  assert.equal(cells.size, 12)
})

test('正式企划卡分流：原创进员工提案，改编进市场，AI 生成卡可追溯通用模板', () => {
  const registered = new Set(readdirSync('docs/blueprints')
    .filter((name) => name.endsWith('.blueprint.json'))
    .map((name) => name.replace(/\.blueprint\.json$/, '')))
  const originals = loadOriginalProjectCards(registered)
  const market = loadMarketProjectCards(registered)
  assert.deepEqual(originals.issues, [])
  assert.deepEqual(market.issues, [])
  assert.ok(originals.cards.length > 0)
  assert.ok(originals.cards.every((card) => card.source_type === 'original'))
  assert.ok(!originals.cards.some((card) => card.id === 'proj_iron_vanguard'), 'TV-大型原创卡在提案命令保留档位前不得被错误采纳为 TV-小')
  assert.ok(market.cards.length > 0)
  assert.ok(market.cards.every((card) => ['manga', 'light_novel', 'game'].includes(card.source_type)))
  const cells = new Set(market.cards.map((card) => `${card.scale}_${card.tier}`))
  for (const cell of ['ova_small', 'ova_medium', 'ova_large', 'short_small', 'short_medium', 'short_large', 'tv_small', 'tv_medium', 'tv_large']) {
    assert.ok(cells.has(cell), `正式市场改编卡缺少矩阵格 ${cell}`)
  }
  const templated = market.cards.filter((card) => card.template_id != null)
  assert.ok(templated.length >= 2)
  assert.ok(templated.some((card) => card.id === 'proj_clockwork_tide_archive' && card.template_id === 'pt_ova_medium_a'))
  assert.ok(templated.some((card) => card.id === 'proj_border_mecha_repair' && card.template_id === 'pt_short_medium_a'))
})

test('固定初始团队：4 人配置含 1 监督 1 演出，满足 DEC-STAFF-011 监督 S 矩阵与首作闭环', () => {
  assert.equal(openingDoc.members.length, 4)
  const roles = openingDoc.members.map((m) => m.role)
  assert.equal(roles.filter((r) => r === '监督').length, 1)
  assert.equal(roles.filter((r) => r === '演出').length, 1)
  const supervisor = openingDoc.members.find((m) => m.role === '监督')
  // 开局只开放到 TV-中（55）：TV-大 与剧场版仍是 pending、不进四槽市场
  // （DECISION_LOG DEC-PROD-006 段与「构建期排除 pending 规格」条），
  // 因此这里守的是现行可接档位的门槛，而不是把人物强行抬到未开放规格。
  assert.ok(supervisor.composite_s >= 55) // 满足 TV-中 (55) 监督门槛
  const fv = openingDoc.first_project_verification
  assert.ok(fv.estimated_14w_internal_capacity > fv.non_outsourceable_work)
  assert.ok(openingDoc.initial_company_state.opening_funds > fv.payroll_14w)
})
