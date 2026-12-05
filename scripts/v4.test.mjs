import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateCard } from './lib/event-schema.mjs'
import { generateCandidate, generateTemporary, refreshTemporary, refreshContentCandidates, scout as oracleScout, rotatePool, PURPOSE } from './lib/recruit-oracle.mjs'
import { loadStaffCards } from './lib/staff-card-catalog.mjs'
import { generateOffer, weeklyMarketStep, startWorkCash, depositAmount, generateProposal,
  MATRIX_CELLS, OPENING_CORE_SLOTS, capacityCentiPerWeek, capacityLimitCenti,
  blueprintMetrics, minProfitableBudget,
  SCALE_MIN_PERMILLE, SCALE_MAX_PERMILLE, WEEKS_DELTA_BOUND } from './lib/market-oracle.mjs'
import { draw, hashText, Stream } from './lib/coordinate-random.mjs'
import { finalQualityMilli } from './lib/quality-oracle.mjs'
import { SERIES_NEUTRAL_FACTOR, SERIES_TIER_PERMILLE, seriesAccumulation, seriesBaseFactor, seriesTierFrom, syntheticPrior } from './lib/series-oracle.mjs'
import { readdirSync } from 'node:fs'
import { loadOriginalProjectCards, staffProposalFor } from './lib/project-content.mjs'

// 可提案的原创企划卡集合（与内嵌目录同一构建期口径），用于断言提案来源。
const registeredBlueprintIds = new Set(readdirSync('docs/blueprints')
  .filter((name) => name.endsWith('.blueprint.json'))
  .map((name) => name.replace(/\.blueprint\.json$/, '')))
const originalProjectCards = loadOriginalProjectCards(registeredBlueprintIds).cards
const originalCardIds = new Set(originalProjectCards.map((card) => card.id))
import { PARTNER_FIELDS, PARTNER_TYPES, PARTNER_CHANNELS, initialPartners, unlockPartners,
  partnerUnlockReputation } from './lib/partner-oracle.mjs'

// v4 M1 契约测试：直接加载 emcc 构建的模块，全部通过 JSON 字符串接口调用。
// 依赖 build/v4/v4.mjs（npm run build:v4 生成）。
const factory = (await import('../build/v4/v4.mjs')).default
const core = await factory()

const call = (name, payload) => JSON.parse(core[name](JSON.stringify(payload)))
const ok = (name, payload) => {
  const result = call(name, payload)
  if (result.error) throw new Error(`${name} 失败: ${result.error.code} ${result.error.message}`)
  return result
}

const startWork = (payload) => {
  const result = ok('start_work', payload)
  const work = result.state.works.find((entry) => entry.id === result.work_id)
  delete work.offer.fixed_prelaunch_cost
  delete work.offer.channel_overhead_bps
  for (const committee of result.state.committees) {
    if (committee.work_id === work.id) {
      for (const member of committee.members) delete member.share_bps
    }
  }
  return result
}

const tiny = {
  schema_version: 1,
  id: 'test_tiny',
  name: '手算夹具',
  scale: 'short',
  episode_count: 1,
  work_unit: 'centi_staff_week',
  common: [{ key: 'series_comp', name: '系列构成', ability: 'planning', secondary_ability: 'direction', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, deps: [], quality_weight_permille: 200 }],
  episode: [
    { key: 'script', stage: 'content_design', name: '脚本', ability: 'planning', secondary_ability: 'direction', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, deps: [], quality_weight_permille: 140 },
    { key: 'storyboard', stage: 'storyboard_key_animation', name: '分镜', ability: 'direction', secondary_ability: 'planning', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, deps: ['script'], quality_weight_permille: 140 },
    { key: 'inbetween', stage: 'animation', name: '动画', ability: 'animation', secondary_ability: 'original_art', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, deps: ['storyboard'], outsourceable: true, quality_weight_permille: 140 },
    { key: 'background', stage: 'art_visual', name: '背景', ability: 'drawing', secondary_ability: 'photography', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, deps: ['storyboard'], quality_weight_permille: 140 },
    { key: 'composite', stage: 'photography_editing', name: '摄影', ability: 'postproduction', secondary_ability: 'original_art', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, deps: ['inbetween', 'background'], quality_weight_permille: 140 },
    { key: 'master', stage: 'sound_delivery', name: '母版', ability: 'postproduction', secondary_ability: 'sound', polish_work_done: 0, polish_weeks: 0, work_total: 100, deliver_at: 1000, is_gate: true, deps: ['composite'], quality_weight_permille: 100 }
  ]
}

function findItem(state, workId, itemId) {
  const work = state.works.find((entry) => entry.id === workId)
  // 工作项 id 带项目前缀（INV-02 全局唯一）；测试里仍可用相对 id 书写。
  const full = itemId.startsWith(`${workId}.`) ? itemId : `${workId}.${itemId}`
  for (const item of work.common.items) if (item.id === full) return item
  for (const episode of work.episodes) for (const stage of episode.stages) for (const item of stage.items) if (item.id === full) return item
  throw new Error(`找不到工作项 ${itemId}`)
}

function allItems(state, workId) {
  const work = state.works.find((entry) => entry.id === workId)
  const items = [...work.common.items]
  for (const episode of work.episodes) for (const stage of episode.stages) items.push(...stage.items)
  return items
}

/* 小夹具也会因名册差异触发事件；推进或交付前统一按最省选项处理掉。 */
function clearEvents(state) {
  let cursor = state
  for (let guard = 0; guard < 20 && cursor.events.pending.length > 0; guard += 1) {
    const event = cursor.events.pending[0]
    cursor = ok('view_event', { state: cursor, work_id: event.work_id, event_id: event.event_id }).state
    const current = cursor.events.pending.find((item) =>
      item.work_id === event.work_id && item.event_id === event.event_id)
    const option = [...current.options].sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0]
    cursor = ok('resolve_event', {
      state: cursor, work_id: event.work_id, event_id: event.event_id, option_id: option.id
    }).state
  }
  return cursor
}

function setupTiny(seed = 7, workId = 'work_01') {
  const base = ok('initialize', { seed })
  const created = ok('instantiate_work', { state: base.state, blueprint: tiny, work_id: workId, duration_weeks: 26 })
  return created.state
}

function funded(state, extra = 400_000_000) {
  const copy = structuredClone(state)
  copy.finance.opening_funds += extra
  copy.finance.balance += extra
  return copy
}

// 把任意员工改造成"合法的临时员工"：职业必须是八职业之一（这里用 作画=drawing），
// 报价按 (20000 + 主能力x300)x120% 与两周签约费推导，否则会被 validate 直接判红。
function forceTemporary(member, patch = {}) {
  member.role = '作画'
  member.employment = 'temporary'
  const primary = member.abilities.original_art
  member.weekly_salary = Math.floor((20000 + primary * 300) * 120 / 100)
  member.signing_fee = member.weekly_salary * 2
  Object.assign(member, patch)
  return member
}

function markTemporary(state, staffId, workId) {
  const member = state.staff.find((entry) => entry.id === staffId)
  forceTemporary(member, {
    temporary_contract: { work_id: workId, start_week: 0, end_week: state.works.find((work) => work.id === workId).deadline_week },
    assignment_work_id: workId
  })
  return member
}

function addTemporaryCandidate(state, id = 'temp_candidate_01') {
  const member = structuredClone(state.recruitment.pool[0].staff)
  member.id = id
  member.name = id
  member.employment = 'temporary'
  member.role = '作画'
  const primary = state.company.reputation >= 10000 ? 70 : (state.company.reputation >= 250 ? 60 : 50)
  const low = state.company.reputation >= 10000 ? 66 : (state.company.reputation >= 250 ? 56 : 42)
  for (const key of Object.keys(member.abilities)) member.abilities[key] = low
  member.abilities.original_art = primary
  for (const key of Object.keys(member.potential)) member.potential[key] = member.abilities[key]
  member.experience = Object.fromEntries(Object.keys(member.experience).map((ability) => [ability, 0]))
  // 临时员工报价必须与 validate 的公式一致：(base + 主能力x系数) x120%，签约费 = 两周薪资
  const professionAbility = {
    作画: 'original_art', 演出: 'direction', 脚本: 'planning', 摄影: 'photography',
    监督: 'direction', 音乐: 'sound', 声优: 'sound', 美术: 'original_art'
  }
  const primaryAbility = professionAbility[member.role]
  const primaryValue = primaryAbility ? member.abilities[primaryAbility] : 0
  member.weekly_salary = Math.floor((20000 + primaryValue * 300) * 120 / 100)
  member.signing_fee = member.weekly_salary * 2
  member.fatigue = 0
  member.assignment_work_id = null
  member.last_participation = null
  member.temporary_contract = null
  state.temporary_candidates = [{ staff: member, origin: 'temporary', expires_week: null }]
  return member
}

test('initialize 生成合法状态，同 seed 哈希一致', () => {
  const first = ok('initialize', { seed: 42 })
  const second = ok('initialize', { seed: 42 })
  const hashA = ok('hash_state', { state: first.state }).hash
  const hashB = ok('hash_state', { state: second.state }).hash
  assert.equal(first.state.version, 4)
  assert.equal(first.state.company.week, 0)
  assert.equal(first.state.staff.length, 4)
  assert.deepEqual(first.state.staff.map((member) => member.weekly_salary), [44600, 45200, 42800, 44600])
  assert.equal(first.state.staff.reduce((sum, member) => sum + member.weekly_salary, 0), 177200)
  assert.equal(first.state.finance.opening_funds, 10600000)
  assert.equal(first.state.finance.balance, 10600000)
  assert.equal(first.state.staff[0].signing_fee, 0)
  assert.equal('project_fee' in first.state.staff[0], false)
  assert.deepEqual(first.state.finance.loans, [])
  assert.equal(first.state.finance.solvency.state, 'normal')
  for (const offer of first.state.market.slots) {
    assert.equal(Object.hasOwn(offer, 'previous_work_id'), false)
    assert.ok(offer.committee_candidates.every((candidate) => typeof candidate === 'string'))
    assert.ok(offer.commercial_potential >= 0 && offer.commercial_potential <= 1000)
  }
  assert.equal(hashA, hashB)
})

test('validate_state 接受初始化状态往返，零修改且不改变确定性续算', () => {
  const { state } = ok('initialize_game', { seed: 42 })
  const serialized = JSON.stringify(state)
  const roundTrip = JSON.parse(serialized)
  const hash = ok('hash_state', { state }).hash
  const continuation = ok('advance_week', { state: roundTrip })

  assert.deepEqual(ok('validate_state', { state: roundTrip }), { valid: true })
  assert.equal(JSON.stringify(roundTrip), serialized)
  assert.equal(ok('hash_state', { state: roundTrip }).hash, hash)
  assert.deepEqual(ok('advance_week', { state: roundTrip }), continuation)
})

test('validate_state 通过严格 decode_state 拒绝损坏或缺少必填字段的存档', () => {
  const { state } = ok('initialize_game', { seed: 42 })
  const missingStaffField = structuredClone(state)
  delete missingStaffField.staff[0].fatigue
  const missingSolvencyField = structuredClone(state)
  delete missingSolvencyField.finance.solvency.gap
  const wrongType = structuredClone(state)
  wrongType.company.week = '0'
  const corruptCollection = structuredClone(state)
  corruptCollection.events.pending = {}

  for (const request of [{}, { state: null }, { state: missingStaffField }, { state: missingSolvencyField }, { state: wrongType }, { state: corruptCollection }]) {
    const result = call('validate_state', request)
    assert.deepEqual(Object.keys(result), ['error'])
    assert.equal(result.error.code, 'INVALID_INPUT')
    assert.equal(typeof result.error.message, 'string')
    assert.ok(result.error.message.length > 0)
  }
})

test('validate_state 拒绝缺失、越界或非整数 seed，不静默重置未来随机状态', () => {
  const { state } = ok('initialize_game', { seed: 42 })
  for (const seed of [undefined, -1, 4294967296, 1.5, '42', null]) {
    const invalid = structuredClone(state)
    if (seed === undefined) delete invalid.seed
    else invalid.seed = seed
    const serialized = JSON.stringify(invalid)
    const result = call('validate_state', { state: invalid })
    assert.equal(result.error?.code, 'INVALID_INPUT')
    assert.match(result.error.message, /seed/)
    assert.equal(JSON.stringify(invalid), serialized)
    assert.equal('state' in result, false)
  }
  for (const seed of [0, 42, 4294967295]) {
    const valid = structuredClone(state)
    valid.seed = seed
    assert.deepEqual(ok('validate_state', { state: valid }), { valid: true })
  }
})

test('validate_state 拒绝结构合理但违反不变量的状态并保留原校验消息', () => {
  const { state } = ok('initialize_game', { seed: 42 })
  const invalidStatus = structuredClone(state)
  invalidStatus.company.status = 'corrupt'
  const invalidAbility = structuredClone(state)
  invalidAbility.staff[0].abilities.planning = 101

  for (const [invalid, message] of [
    [invalidStatus, 'INV-01 company.status 非法'],
    [invalidAbility, `INV-01 staff 能力越界: ${invalidAbility.staff[0].id}`],
  ]) {
    const serialized = JSON.stringify(invalid)
    const hash = ok('hash_state', { state: invalid }).hash
    const result = call('validate_state', { state: invalid })
    assert.equal(result.error.code, 'INVALID_STATE')
    assert.equal(result.error.message, message)
    assert.equal(Object.hasOwn(result, 'state'), false)
    assert.equal(JSON.stringify(invalid), serialized)
    assert.equal(ok('hash_state', { state: invalid }).hash, hash)
  }
})

test('实例化 tv_standard 得到 135 个工作项（10×13 + 5）', () => {
  const blueprint = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const base = ok('initialize', { seed: 1 })
  const created = ok('instantiate_work', { state: base.state, blueprint, work_id: 'work_tv', duration_weeks: 52 })
  const items = allItems(created.state, 'work_tv')
  assert.equal(created.state.works[0].episodes.length, 10)
  assert.equal(items.length, 135)
  assert.equal(items.filter((item) => item.is_gate).length, 10)
  assert.equal(items.reduce((sum, item) => sum + item.work_total, 0), 25800)
  assert.equal(items.filter((item) => !item.id.includes('.common.') && !item.is_gate && item.outsourceable)
    .reduce((sum, item) => sum + item.work_total, 0), 15200)
  assert.equal(items.filter((item) => item.id.includes('.common.')).every((item) => !item.outsourceable), true)
})

test('#182 六阶段工序映射：色彩指定独立成项，上色归动画，剪辑归摄影，音控归声音交付', () => {
  const stageOrder = ['content_design', 'storyboard_key_animation', 'animation', 'art_visual', 'photography_editing', 'sound_delivery']
  for (const id of ['tv_standard', 'tv_medium']) {
    const doc = JSON.parse(readFileSync(`docs/blueprints/${id}.blueprint.json`, 'utf8'))
    const byKey = new Map(doc.episode.map((item) => [item.key, item]))
    const design = byKey.get('color_design')
    const coloring = byKey.get('coloring')
    assert.ok(design && coloring, `${id} 缺少 color_design / coloring`)
    assert.equal(design.stage, 'art_visual')
    assert.equal(design.ability, 'original_art')
    assert.equal(design.secondary_ability, 'coordination')
    assert.equal(design.core_aesthetic, true)
    assert.equal(design.outsourceable, true, '色彩指定仍可外包，否则不可外包总量锚点会被抬高')
    assert.deepEqual(design.deps, ['common:character_design', 'common:art_setting'])
    assert.equal(coloring.stage, 'animation')
    assert.equal(coloring.ability, 'animation')
    assert.equal(coloring.secondary_ability, 'original_art')
    assert.deepEqual(coloring.deps, ['inbetween', 'color_design'])
    assert.equal(design.work_total + coloring.work_total, 230, '拆出不增加单集工作量')
    assert.equal(design.quality_weight_permille + coloring.quality_weight_permille, 50, '拆出不增加单集质量权重')
    assert.deepEqual(byKey.get('composite').deps, ['coloring', 'background'], '摄影合成同时依赖上色与背景美术')
    assert.equal(byKey.get('editing').stage, 'photography_editing')
    assert.equal(byKey.get('sound_mix').stage, 'sound_delivery')
    assert.deepEqual(byKey.get('sound_mix').deps, ['editing', 'common:music'])
    assert.equal(byKey.get('sound_mix').secondary_ability, 'direction', '音控辅能力按 §3 为演出')
    assert.equal(byKey.get('delivery_master').stage, 'sound_delivery')
    assert.equal(byKey.get('delivery_master').is_gate, true)
    assert.equal(byKey.get('delivery_master').ability, 'coordination')
    assert.equal(byKey.get('delivery_master').secondary_ability, 'photography', '母版交付辅能力按 §3 为摄影')
    assert.deepEqual([...new Set(doc.episode.map((item) => item.stage))], stageOrder, `${id} 阶段成组或顺序异常`)
    assert.equal(doc.episode.reduce((sum, item) => sum + item.work_total, 0), 2100)
    assert.equal(doc.episode.filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_total, 0), 580)
    assert.equal(doc.episode.reduce((sum, item) => sum + item.quality_weight_permille, 0), 800)
  }

  const doc = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const created = ok('instantiate_work', {
    state: ok('initialize', { seed: 1 }).state, blueprint: doc, work_id: 'work_map', duration_weeks: 52,
  })
  const stages = created.state.works[0].episodes[0].stages
  const ep01 = new Map(stages.flatMap((stage) => stage.items.map((item) => [item.key, item])))
  const stageOf = (key) => stages.find((stage) => stage.items.some((item) => item.key === key)).key
  assert.equal(stageOf('color_design'), 'art_visual')
  assert.equal(stageOf('coloring'), 'animation')
  assert.equal(stageOf('editing'), 'photography_editing')
  assert.equal(stageOf('sound_mix'), 'sound_delivery')
  assert.ok(ep01.get('coloring').deps.includes(ep01.get('color_design').id), '实例化后上色必须依赖本集色彩指定')
  assert.ok(ep01.get('composite').deps.includes(ep01.get('background').id))
  assert.ok(ep01.get('sound_mix').deps.includes(ep01.get('editing').id))

  // 依赖门在运行时生效：色彩指定未达门槛前，上色即使可外包也签不出去。
  const probeState = addTvOutsourceSuppliers(structuredClone(created.state))
  const rejected = call('sign_outsourcing', {
    state: probeState, work_id: 'work_map', item_id: ep01.get('coloring').id,
    supplier_id: 'supplier_coloring', work_total: 1, mode: 'normal',
  })
  assert.equal(rejected.error.code, 'DEPENDENCY_UNMET', '上色应被新的色彩指定依赖挡住')
})

test('首周产出与独立手算逐项一致', () => {
  let state = setupTiny()
  for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
    state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
  }
  const advanced = ok('advance_week', { state })

  // 七维口径下按职业主能力计算周预算，再按工作项主能力限制单项产出。
  // staff_dir 的监督执行产能五折；其余员工按当前八职业映射与七维能力计算。
  // 最终公共工作项 100 点、脚本工作项 58 点（2026-12-06 定制名册重算基线）。
  const common = findItem(advanced.state, 'work_01', 'common.series_comp')
  const script = findItem(advanced.state, 'work_01', 'ep01.script')
  assert.equal(common.work_done, 100)
  assert.equal(script.work_done, 58)
  assert.deepEqual(Object.fromEntries(advanced.report.staff.map((member) => [member.staff_id, member.produced])), {
    staff_dir: 39,
    staff_ka: 43,
    staff_anim: 76,
    staff_post: 0
  })

  // 质量是评级：首次接触把整项基准铺满六维，之后每次投入只精修一个维度。
  // 旧公式（点数 × ability_q）会得到 58 / 62；新模型下质量与点数无关，由人和随机决定。
  const commonDims = Object.values(common.quality)
  assert.equal(commonDims.filter((value) => value > 0).length, 6, '首次接触应铺满六维')
  assert.ok(commonDims.every((value) => value >= 0 && value <= 105), '质量是 0..105 的评级')

  const scriptDims = Object.values(script.quality)
  assert.equal(scriptDims.filter((value) => value > 0).length, 6, '脚本同样先铺满六维')
  // 每名投入者只精修一个维度，所以唯一值上限是「投入人数 + 1」而不是固定 2。
  const scriptContributors = advanced.report.staff.filter((member) => member.produced > 0).length
  assert.ok(new Set(scriptDims).size <= scriptContributors + 1, '每笔投入最多只精修一个维度')

  // 周结算同时记账：四人工资 177200 + 运营 200000 + 制作 60000 = 437200
  assert.equal(advanced.report.funds.costs.salary, 177200)
  assert.equal(advanced.report.funds.costs.operations, 200000)
  assert.equal(advanced.report.funds.costs.production, 60000)
  assert.equal(advanced.report.funds.delta, -437200)
  assert.equal(advanced.report.funds.balance, 10600000 - 437200)
  assert.equal(advanced.state.finance.balance, 10600000 - 437200)
  const ledgerSum = advanced.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0)
  assert.equal(advanced.state.finance.opening_funds + ledgerSum, advanced.state.finance.balance)
  assert.equal(advanced.state.finance.entries.length, 6)   // 4 工资 + 1 运营 + 1 制作
  assert.ok(advanced.state.finance.entries.some((entry) => entry.category === 'production' && entry.work_id === 'work_01'))

  // 质量聚合进入回执：工作项 → 阶段 → 单集 → 作品
  const aggregated = advanced.report.works[0].quality
  const aggregatedSum = Object.values(aggregated.dims).reduce((sum, value) => sum + value, 0)
  assert.ok(aggregatedSum > 0, '作品层质量不应为空')
  assert.equal(Object.values(aggregated.dims).filter((value) => value > 0).length, 6, '公共与脚本都产出了六维质量')
  assert.equal(aggregated.mean, Math.round(aggregatedSum / 6))

  const fatigue = Object.fromEntries(advanced.state.staff.map((member) => [member.id, member.fatigue]))
  const morale = Object.fromEntries(advanced.state.staff.map((member) => [member.id, member.morale]))
  for (const id of ['staff_dir', 'staff_ka', 'staff_anim']) {
    assert.equal(fatigue[id], 8)
    assert.equal(morale[id], 78)
  }
  assert.equal(fatigue.staff_post, 0)
  assert.equal(morale.staff_post, 81)
  assert.equal(advanced.state.company.week, 1)
})

function runCapacityAnchor(anchor, fatigue = 0, morale = 100) {
  const blueprint = structuredClone(tiny)
  blueprint.common[0].ability = 'animation'
  blueprint.common[0].work_total = 1000
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint, work_id: 'work_anchor', duration_weeks: 26 }).state
  state.staff = state.staff.filter((member) => ['staff_dir', 'staff_anim'].includes(member.id))
  for (const member of state.staff) {
    if (member.id === 'staff_anim') {
      member.abilities = Object.fromEntries(Object.keys(member.abilities).map((ability) => [ability, anchor]))
      member.potential = Object.fromEntries(Object.keys(member.potential).map((ability) => [ability, anchor]))
    }
    member.fatigue = fatigue
    member.morale = morale
  }
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_anchor' }).state
  state = ok('assign_staff', { state, staff_id: 'staff_anim', work_id: 'work_anchor' }).state
  return ok('advance_week', { state })
}

test('DEC-STAFF-008：S=30/60/100 产能锚点与整数点取整', () => {
  assert.deepEqual([30, 60, 100].map((anchor) =>
    runCapacityAnchor(anchor).report.staff.find((member) => member.staff_id === 'staff_anim').produced), [45, 70, 91])
})

test('DEC-STAFF-008：非红灯区间不重复扣除已计入利用率的疲劳与士气', () => {
  const rested = runCapacityAnchor(60, 40, 60)
  const strained = runCapacityAnchor(60, 80, 30)
  assert.equal(rested.report.staff.find((member) => member.staff_id === 'staff_anim').produced, 70)
  assert.equal(strained.report.staff.find((member) => member.staff_id === 'staff_anim').produced, 70)
})

test('阶段 2-3：临时员工周薪同样进入刚性预检与唯一账本', () => {
  let state = setupTiny(21)
  const cardIndex = state.temporary_candidates.findIndex((candidate) => candidate.origin === 'temporary')
  const temporary = structuredClone(state.temporary_candidates[cardIndex].staff)
  state.temporary_candidates.splice(cardIndex, 1)   // 解包入册必须从独立供给源移除，否则 id 全局重复
  temporary.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
  temporary.assignment_work_id = 'work_01'
  state.staff.push(temporary)
  state = assign(state, 'staff_dir', 'work_01')
  const experienceBefore = JSON.parse(JSON.stringify(temporary.experience))
  const result = ok('advance_week', { state })
  assert.equal(result.report.funds.costs.salary, 177200)
  assert.equal(result.report.funds.costs.temporary, temporary.weekly_salary)
  assert.deepEqual(result.state.staff.find((member) => member.id === temporary.id).experience, experienceBefore)
  assert.equal(result.state.finance.entries.filter((entry) => entry.category === 'salary').length, 4)
  assert.equal(result.state.finance.entries.filter((entry) => entry.category === 'temporary').length, 1)
  const temporaryEntry = result.state.finance.entries.find((entry) => entry.id === 'w0.temporary.' + temporary.id + '.salary')
  assert.equal(temporaryEntry.amount, -temporary.weekly_salary)
  assert.equal(temporaryEntry.work_id, 'work_01')
  assert.equal(result.state.finance.opening_funds + result.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0), result.state.finance.balance)
})

test('临时员工不积累长期经验，结项后退出名册但保留团队快照', () => {
  let state = setupTiny(24)
  const cardIndex = state.temporary_candidates.findIndex((candidate) => candidate.origin === 'temporary')
  const temporary = structuredClone(state.temporary_candidates[cardIndex].staff)
  state.temporary_candidates.splice(cardIndex, 1)
  temporary.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
  temporary.assignment_work_id = 'work_01'
  state.staff.push(temporary)
  state = assign(state, 'staff_dir', 'work_01')
  state = ok('advance_week', { state }).state
  assert.ok(allItems(state, 'work_01').some((item) => item.contributors.includes(temporary.id)))
  state = completeWork(state, 'work_01', 80)
  state.events.pending = []   // 用例测的是临时员工结项退场，不是事件：清空等价于本周没有事件
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.equal(delivered.state.staff.some((member) => member.id === temporary.id), false)
  assert.ok(delivered.state.archive.works[0].team.some((member) => member.id === temporary.id))
})

test('M5 创始员工保留成长空间且潜力默认不揭示', () => {
  const state = ok('initialize', { seed: 7 }).state
  for (const member of state.staff) {
    for (const ability of Object.keys(member.abilities)) {
      assert.ok(member.potential[ability] > member.abilities[ability])
      assert.equal(member.revealed_potential[ability], false)
    }
  }
})

test('M5 正产出按主责 100%、协力 75% [M7_TEMP] 获取经验，监督另获方向与管理经验', () => {
  let state = setupTiny()
  state.works[0].common.items[0].work_total = 1000
  state = assign(state, 'staff_dir')
  state = assign(state, 'staff_ka')
  const advanced = ok('advance_week', { state })
  const reports = Object.fromEntries(advanced.report.staff.map((entry) => [entry.staff_id, entry.growth]))
  // 系列构成的主责职业是脚本；开局没有脚本，监督与作画都按协力结算 75%。
  assert.deepEqual([reports.staff_dir.experience_gain.planning, reports.staff_ka.experience_gain.planning].sort((a, b) => b - a), [7, 7])
  assert.equal(reports.staff_dir.experience_gain.direction, 10)
  assert.equal(reports.staff_dir.experience_gain.coordination, 10)
  assert.deepEqual(reports.staff_anim, { experience_gain: {}, ability_gain: {}, potential_revealed: [] })
  assert.equal(advanced.state.staff.find((entry) => entry.id === 'staff_dir').experience.planning, reports.staff_dir.experience_gain.planning)
})

test('M5 升级扣除阈值、保留溢出并允许连续跨级', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(1000), work_id: 'work_01', duration_weeks: 26 }).state
  state = prepareSupervisorGrowthState(state)
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 30
  member.potential.planning = 100
  member.experience.planning = 25
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  const grown = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(grown.abilities.planning, 33)
  assert.equal(grown.experience.planning, 2)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir').growth
  assert.equal(report.experience_gain.planning, 7)
  assert.equal(report.ability_gain.planning, 3)
})

test('M5 触顶维度停止累计但保留最后升级溢出，其他维度继续成长', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(1000), work_id: 'work_01', duration_weeks: 26 }).state
  state = prepareSupervisorGrowthState(state)
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 50
  member.potential.planning = 50
  member.experience.planning = 7
  member.abilities.direction = 30
  member.potential.direction = 100
  member.experience.direction = 9
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  const grown = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(grown.abilities.planning, 50)
  assert.equal(grown.experience.planning, 7)
  assert.equal(grown.revealed_potential.planning, true)
  assert.equal(grown.abilities.direction, 31)
  assert.equal(grown.experience.direction, 9)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir').growth
  assert.equal(report.experience_gain.planning, undefined)
  assert.equal(report.experience_gain.direction, 10)
})

test('M5 周结算接近潜力上限时揭示对应维度', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(1000), work_id: 'work_01', duration_weeks: 26 }).state
  // 本用例只验证单维成长揭示；由独立监督承担监督经验，避免方向/统筹额外经验污染断言。
  state = addIdleSupervisor(state)
  state = assign(state, 'staff_pm')
  state = assign(state, 'staff_dir', null)
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 95
  member.potential.planning = 100
  member.experience.planning = 0
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  const grown = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(grown.revealed_potential.planning, true)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir').growth
  assert.deepEqual(report.potential_revealed, ['planning'])
})

test('M5 完整交付为实际核心贡献者揭示一个潜力维度，中止不揭示', () => {
  let state = setupTiny()
  state = assign(state, 'staff_ka')
  state = ok('advance_week', { state }).state
  const member = state.staff.find((entry) => entry.id === 'staff_ka')
  for (const ability of Object.keys(member.revealed_potential)) member.revealed_potential[ability] = false
  completeWork(state, 'work_01', 80)
  const delivered = ok('deliver_work', { state: clearEvents(state), work_id: 'work_01' })
  const grown = delivered.state.staff.find((entry) => entry.id === 'staff_ka')
  assert.equal(Object.values(grown.revealed_potential).filter(Boolean).length, 1,
    'revealed=' + JSON.stringify(grown.revealed_potential) + ' ab=' + JSON.stringify(grown.abilities) + ' pot=' + JSON.stringify(grown.potential))
  const reveal = delivered.report.growth.potential_revealed.find((entry) => entry.staff_id === 'staff_ka')
  assert.equal(reveal.potential_revealed.length, 1)

  state = setupTiny()
  state = assign(state, 'staff_ka')
  state = ok('advance_week', { state }).state
  const abortedMember = state.staff.find((entry) => entry.id === 'staff_ka')
  for (const ability of Object.keys(abortedMember.revealed_potential)) abortedMember.revealed_potential[ability] = false
  const aborted = ok('abort_work', { state: clearEvents(state), work_id: 'work_01' })
  assert.equal(Object.values(aborted.state.staff.find((entry) => entry.id === 'staff_ka').revealed_potential).some(Boolean), false)
  assert.deepEqual(aborted.report.growth.potential_revealed, [])
})

test('M5 拒绝负经验或潜力低于当前能力的存档', () => {
  for (const mutate of [
    (member) => { member.experience.planning = -1 },
    (member) => { member.potential.planning = member.abilities.planning - 1 },
  ]) {
    const state = setupTiny()
    mutate(state.staff[0])
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_STATE')
  }
})

test('M5 零产出不获取经验或揭示潜力', () => {
  const state = setupTiny()
  for (const item of allItems(state, 'work_01')) item.work_done = item.work_total
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = member.potential.planning
  member.abilities.direction = member.potential.direction - 1
  for (const ability of Object.keys(member.revealed_potential)) member.revealed_potential[ability] = false
  const before = state.staff.map((entry) => entry.experience)
  const revealedBefore = state.staff.map((entry) => entry.revealed_potential)
  const advanced = ok('advance_week', { state })
  assert.deepEqual(advanced.state.staff.map((entry) => entry.experience), before)
  assert.deepEqual(advanced.state.staff.map((entry) => entry.revealed_potential), revealedBefore)
  for (const entry of advanced.report.staff) assert.deepEqual(entry.growth, {
    experience_gain: {}, ability_gain: {}, potential_revealed: [],
  })
})

test('M5 离任监督保留历史快照并进入归档团队', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  const successor = state.staff.find((entry) => entry.id === 'staff_ka')
  successor.role = '监督'
  // 替补必须真的够 TV-小 门槛：作画出身的替补先按监督口径补齐演出/统筹。
  successor.abilities.direction = 78
  successor.abilities.coordination = 70
  successor.potential.direction = 88
  successor.potential.coordination = 82
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: null }).state
  assert.deepEqual(state.works[0].contributor_snapshots.map((entry) => entry.id), ['staff_dir'])
  assert.equal(state.works[0].supervisor_staff_id, 'staff_ka')
  state = ok('end_company', { state }).state
  const finalized = ok('finalize_delivery', { state, work_id: 'work_01' })
  const teamIds = finalized.state.archive.works[0].team.map((entry) => entry.id)
  assert.ok(teamIds.includes('staff_dir'), JSON.stringify(teamIds))
  assert.ok(teamIds.includes('staff_ka'), JSON.stringify(teamIds))
})

test('M5 同工作项按主责职业 100%/协力 75%，跨工作项同能力取最高系数', () => {
  let tied = setupTiny()
  for (const item of allItems(tied, 'work_01')) item.work_done = item.work_total
  const common = findItem(tied, 'work_01', 'common.series_comp')
  common.work_total = 200
  common.work_done = 0
  for (const id of ['staff_dir', 'staff_ka']) {
    const member = tied.staff.find((entry) => entry.id === id)
    member.abilities = Object.fromEntries(Object.keys(member.abilities).map((ability) => [ability, 60]))
    member.potential = Object.fromEntries(Object.keys(member.potential).map((ability) => [ability, 80]))
  }
  // 系列构成主责职业是脚本：把 staff_ka 设为脚本，staff_dir 保持监督（协力）。
  tied.staff.find((entry) => entry.id === 'staff_ka').role = '脚本'
  tied = addIdleSupervisor(tied)
  tied = assign(tied, 'staff_dir')
  tied = assign(tied, 'staff_pm')
  tied.works[0].supervisor_staff_id = 'staff_pm'
  tied = assign(tied, 'staff_ka')
  const tiedAdvanced = ok('advance_week', { state: tied })
  const tieReports = Object.fromEntries(tiedAdvanced.report.staff.map((entry) => [entry.staff_id, entry.growth]))
  assert.equal(tieReports.staff_ka.experience_gain.planning, 10, JSON.stringify(tiedAdvanced.report))
  assert.equal(tieReports.staff_dir.experience_gain.planning, 7, JSON.stringify(tiedAdvanced.report))

  let sharedAbility = setupTiny()
  sharedAbility = assign(sharedAbility, 'staff_dir', 'work_01')
  sharedAbility = addIdleSupervisor(sharedAbility)
  sharedAbility = ok('instantiate_work', {
    state: sharedAbility, blueprint: tiny, work_id: 'work_02', duration_weeks: 26
  }).state
  sharedAbility = assign(sharedAbility, 'staff_pm', 'work_02')
  sharedAbility = assign(sharedAbility, 'staff_ka', 'work_02')
  sharedAbility.staff.find((entry) => entry.id === 'staff_ka').role = '脚本'
  for (const workId of ['work_01', 'work_02']) {
    for (const item of allItems(sharedAbility, workId)) {
      item.work_done = item.id === `${workId}.common.series_comp` ? 0 : item.work_total
    }
  }
  const reports = Object.fromEntries(ok('advance_week', { state: sharedAbility }).report.staff.map((entry) => [entry.staff_id, entry.growth]))
  assert.equal(reports.staff_dir.experience_gain.planning, 7)
  assert.equal(reports.staff_ka.experience_gain.planning, 10)
})

test('M5 纯外包正产出同样形成实际监督履职', () => {
  let state = tickFixture('normal')
  const outsourced = findItem(state, 'work_01', 'ep01.inbetween')
  for (const item of allItems(state, 'work_01')) {
    if (item.id !== outsourced.id) item.work_done = item.work_total
  }
  outsourced.work_done = outsourced.work_total - 40
  state.suppliers[0].speed = 100
  state = signTickContract(state).state
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  assert.equal(advanced.report.outsourcing[0].points, 40)
  assert.equal(advanced.report.works[0].total_points, 40)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir')
  assert.equal(report.produced, 0)
  assert.equal(report.growth.experience_gain.planning, undefined)
  assert.equal(report.growth.experience_gain.direction, 10)
  assert.equal(report.growth.experience_gain.coordination, 10)
})

test('M5 正外包与返工同周抵消仍形成实际监督履职', () => {
  let state = setupTiny(5)
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  for (const entry of allItems(state, 'work_01')) {
    if (entry.id !== item.id) entry.work_done = entry.work_total
  }
  item.work_total = 100
  item.work_done = 0
  let week = 0
  let aReworks = false
  for (; week < 200; week++) {
    const hashA = hashText(`supplier_a|${item.id}|${week}`)
    const hashB = hashText(`supplier_b|${item.id}|${week}`)
    const contractA = `oc_${hashA.toString(16)}`
    const contractB = `oc_${hashB.toString(16)}`
    const rollA = Math.floor(draw(5, week, Stream.production, hashText(contractA), hashText('outsource_tick')) * 10000 / 2 ** 32)
    const rollB = Math.floor(draw(5, week, Stream.production, hashText(contractB), hashText('outsource_tick')) * 10000 / 2 ** 32)
    if (contractA < contractB && rollA >= 9600) {
      aReworks = true
      break
    }
    if (contractB < contractA && rollB >= 9600) {
      aReworks = false
      break
    }
  }
  assert.ok(week < 200, '找不到确定返工周')
  state.company.week = week
  state.works[0].deadline_week = week + 10
  state.suppliers = [
    { id: 'supplier_a', name: '供应商 A', specialties: ['animation'], capacity_per_week: 80,
      quality: 70, speed: 100, price_per_unit: 40, reliability: aReworks ? 80 : 100, unlocked_week: 0 },
    { id: 'supplier_b', name: '供应商 B', specialties: ['animation'], capacity_per_week: 80,
      quality: 70, speed: 100, price_per_unit: 40, reliability: aReworks ? 100 : 80, unlocked_week: 0 },
  ]
  state = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_a', work_total: aReworks ? 80 : 20, mode: 'normal'
  }).state
  state = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_b', work_total: aReworks ? 20 : 80, mode: 'normal'
  }).state
  const rework = state.contracts.find((entry) => entry.supplier_id === (aReworks ? 'supplier_a' : 'supplier_b'))
  rework.work_done = 80
  const currentItem = findItem(state, 'work_01', 'ep01.inbetween')
  currentItem.work_done = 100
  currentItem.contributors = []
  currentItem.external_points = 80
  currentItem.external_quality_milli_sum = 80 * 70 * 1000
  currentItem.external_min_quality = 70
  state = assign(state, 'staff_dir')

  const advanced = ok('advance_week', { state })
  assert.deepEqual(advanced.report.outsourcing.map((entry) => entry.points), [-20, 20])
  assert.equal(findItem(advanced.state, 'work_01', 'ep01.inbetween').work_done, 100)
  assert.equal(advanced.report.works[0].total_points, 0)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir')
  assert.equal(report.produced, 0)
  assert.equal(report.growth.experience_gain.animation, undefined)
  assert.equal(report.growth.experience_gain.direction, 10)
  assert.equal(report.growth.experience_gain.coordination, 10)
})

test('M5 int32 经验上界不溢出，越界数值在入口拒绝', () => {
  let state = setupTiny()
  state = prepareSupervisorGrowthState(state)
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 30
  member.potential.planning = 31
  member.experience.planning = 2_147_483_647
  state = assign(state, 'staff_dir')
  const grown = ok('advance_week', { state }).state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(grown.abilities.planning, 31)
  assert.equal(grown.experience.planning, 2_147_483_644)

  const invalid = structuredClone(state)
  invalid.staff.find((entry) => entry.id === 'staff_dir').experience.planning = Number.MAX_SAFE_INTEGER
  assert.equal(call('advance_week', { state: invalid }).error?.code, 'INVALID_INPUT')
})

test('M5 强制交付不揭示潜力', () => {
  let state = setupTiny()
  state.works[0].deadline_week = 2
  state = assign(state, 'staff_ka')
  state = ok('advance_week', { state }).state
  state.events.pending = []
  for (const member of state.staff) {
    for (const ability of Object.keys(member.revealed_potential)) member.revealed_potential[ability] = false
  }
  const forced = ok('advance_week', { state })
  assert.equal(forced.report.settlements[0].forced, true)
  assert.deepEqual(forced.report.settlements[0].growth.potential_revealed, [])
  assert.equal(forced.state.staff.some((member) => Object.values(member.revealed_potential).some(Boolean)), false)
})

test('周结算重复提交同一状态不产生双工资、双生产或双推进', () => {
  let state = setupTiny(22)
  state = assign(state, 'staff_dir', 'work_01')
  const before = ok('hash_state', { state }).hash
  const first = ok('advance_week', { state })
  const repeated = ok('advance_week', { state })
  assert.deepEqual(repeated, first)
  assert.equal(first.state.company.week, 1)
  assert.equal(first.state.finance.entries.filter((entry) => entry.category === 'salary').length, 4)
  assert.equal(first.state.finance.entries.filter((entry) => entry.category === 'production').length, 1)
  assert.equal(ok('hash_state', { state }).hash, before)
})

test('未开工的下游工作项不被解锁', () => {
  let state = setupTiny()
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  const advanced = ok('advance_week', { state })
  const storyboard = findItem(advanced.state, 'work_01', 'ep01.storyboard')
  assert.equal(storyboard.work_done, 0)
})

test('同 seed 同操作序列产生相同哈希', () => {
  const run = () => {
    let state = setupTiny(11)
    state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
    state = ok('advance_week', { state }).state
    return ok('hash_state', { state }).hash
  }
  assert.equal(run(), run())
})

test('项目遍历顺序不改变结算结果', () => {
  const build = () => {
    let state = ok('initialize', { seed: 3 }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_a', duration_weeks: 26 }).state
    state = addIdleSupervisor(state)
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
    for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
      state = ok('assign_staff', { state, staff_id: staffId, work_id: staffId === 'staff_dir' ? 'work_a' : 'work_b' }).state
    }
    return state
  }
  const straight = ok('advance_week', { state: build() })
  const reversedState = build()
  reversedState.works = [...reversedState.works].reverse()
  const reversed = ok('advance_week', { state: reversedState })

  assert.equal(
    ok('hash_state', { state: straight.state }).hash,
    ok('hash_state', { state: reversed.state }).hash
  )
})

test('M3 同员工双项目争抢：唯一归属、两种胜者与输入顺序无关', () => {
  const build = (winner) => {
    let state = ok('initialize', { seed: 3 }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_z', duration_weeks: 26 }).state
    state = addIdleSupervisor(state)
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_a', duration_weeks: 26 }).state
    state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_z' }).state
    state = ok('assign_staff', { state, staff_id: 'staff_pm', work_id: 'work_a' }).state
    const first = winner === 'work_a' ? 'work_z' : 'work_a'
    state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: first }).state
    return ok('assign_staff', { state, staff_id: 'staff_ka', work_id: winner }).state
  }

  for (const winner of ['work_a', 'work_z']) {
    const straight = ok('advance_week', { state: build(winner) })
    const variants = []
    const reversedState = build(winner)
    reversedState.works.reverse()
    reversedState.staff.reverse()
    variants.push(ok('advance_week', { state: reversedState }))
    const sortedState = build(winner)
    sortedState.works.sort((a, b) => a.id.localeCompare(b.id))
    sortedState.staff.sort((a, b) => a.id.localeCompare(b.id))
    variants.push(ok('advance_week', { state: sortedState }))

    const straightHash = ok('hash_state', { state: straight.state }).hash
    for (const variant of variants) {
      assert.deepEqual(variant.report, straight.report)
      assert.equal(ok('hash_state', { state: variant.state }).hash, straightHash)
    }
    assert.equal(straight.state.staff.find((member) => member.id === 'staff_ka').assignment_work_id, winner)
    const contributions = Object.fromEntries(straight.state.works.map((work) => [
      work.id, allItems(straight.state, work.id).flatMap((item) => item.contributors).filter((id) => id === 'staff_ka').length
    ]))
    const loser = winner === 'work_a' ? 'work_z' : 'work_a'
    assert.ok(contributions[winner] > 0)
    assert.equal(contributions[loser], 0)
    assert.equal(straight.state.finance.balance,
      straight.state.finance.opening_funds + straight.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0))
  }
})

test('两个项目并存且人员归属不串项目', () => {
  let state = ok('initialize', { seed: 5 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_a', duration_weeks: 26 }).state
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_a' }).state
  const advanced = ok('advance_week', { state })

  assert.equal(advanced.state.works.length, 2)
  const a = allItems(advanced.state, 'work_a')
  const b = allItems(advanced.state, 'work_b')
  assert.ok(a.some((item) => item.work_done > 0))
  assert.ok(b.some((item) => item.work_done > 0))
  for (const item of a) for (const id of item.contributors) assert.notEqual(id, 'staff_pm')
  for (const item of b) for (const id of item.contributors) assert.equal(id, 'staff_pm')
})

test('非法目标与非法归属被拒绝且状态不变', () => {
  const state = setupTiny()
  const badTarget = call('set_plan', { state, work_id: 'work_01', plan: { target: { kind: 'episode', id: 'ep99' } } })
  assert.equal(badTarget.error.code, 'INVALID_INPUT')

  const badStaff = call('assign_staff', { state, staff_id: 'nobody', work_id: 'work_01' })
  assert.equal(badStaff.error.code, 'NOT_FOUND')

  const badWork = call('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_99' })
  assert.equal(badWork.error.code, 'NOT_FOUND')
})

test('定向目标把产能拉到指定单集', () => {
  // 单人、单周，差异只来自定向：不设定向时预算全给公共项，设了才轮到脚本
  const run = (plan) => {
    let state = ok('initialize', { seed: 9 }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
    if (plan) state = ok('set_plan', { state, work_id: 'work_b', plan }).state
    state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_b' }).state
    const advanced = ok('advance_week', { state })
    return {
      script: findItem(advanced.state, 'work_b', 'ep01.script').work_done,
      common: findItem(advanced.state, 'work_b', 'common.series_comp').work_done,
      first: advanced.report.works.find((entry) => entry.work_id === 'work_b').items[0].item_id
    }
  }
  const plain = run(null)
  assert.ok(plain.common > 0 && plain.script === 0, '无定向时公共项先吃满')

  const targeted = run({ focus: 'quality', target: { kind: 'episode', id: 'ep01' } })
  assert.ok(targeted.script > 0, '定向后脚本应有产出')
  assert.equal(targeted.common, 0, '定向后公共项应让位')
  assert.equal(targeted.first, 'work_b.ep01.script', '第一个被投入的工作项应当是定向目标')
})

test('门槛优先级高于质量取向（回归：已过门槛的项不得吸走产能）', () => {
  // 公共项 work_total=1000 只给 150 的门槛：第 0 周（198 点）就"达标"，但远未做完。
  // 若排序被 quality 取向倒置，它会在后续每周继续吸走全部产能，脚本永远开不了工。
  const big = {
    ...tiny,
    id: 'test_gate_priority',
    common: [{ key: 'series_comp', name: '系列构成', ability: 'planning', secondary_ability: 'direction', polish_work_done: 0, polish_weeks: 0, work_total: 1000, deliver_at: 150, deps: [], quality_weight_permille: 200 }]
  }
  for (const focus of ['quality', 'schedule', 'cost']) {
    let state = ok('initialize', { seed: 7 }).state
    state = ok('instantiate_work', { state, blueprint: big, work_id: 'work_01', duration_weeks: 26 }).state
    state = ok('set_plan', { state, work_id: 'work_01', plan: { focus } }).state
    for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
      state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
    }
    state = ok('advance_week', { state }).state
    state.events.pending = []   // 用例测的是产能排序，不是事件：未查看事件会挡住第二次推进，这里等价于本周没有事件
    // 第 1 周：公共项已过门槛但仍未完成，脚本尚未开工 —— 应当轮到脚本
    const advanced = ok('advance_week', { state })
    const script = findItem(advanced.state, 'work_01', 'ep01.script')
    const common = findItem(advanced.state, 'work_01', 'common.series_comp')
    assert.ok(common.work_done > 150 && common.work_done < 1000, `${focus}: 公共项应已过门槛但未完成`)
    assert.ok(script.work_done > 0, `${focus}: 未达门槛的脚本必须拿到产能`)
  }
})

test('改 focus 不清除定向目标，显式 null 才清除', () => {
  let state = setupTiny()
  state = ok('set_plan', { state, work_id: 'work_01', plan: { target: { kind: 'episode', id: 'ep01' } } }).state
  assert.deepEqual(state.works[0].plan.target, { kind: 'episode', id: 'ep01' })

  state = ok('set_plan', { state, work_id: 'work_01', plan: { focus: 'schedule' } }).state
  assert.deepEqual(state.works[0].plan.target, { kind: 'episode', id: 'ep01' }, '只改 focus 不应丢目标')
  assert.equal(state.works[0].plan.focus, 'schedule')

  state = ok('set_plan', { state, work_id: 'work_01', plan: { target: null } }).state
  assert.equal(state.works[0].plan.target, null, '显式 null 才清除目标')
})

test('计划枚举非法取值被拒绝且状态不变', () => {
  const state = setupTiny()
  const cases = [
    { focus: 'bogus' },
    { intensity: 'extreme' },
    { outsourcing: 'whatever' },
    { overtime: 'yes' },
    { target: 'ep01' }
  ]
  for (const plan of cases) {
    const result = call('set_plan', { state, work_id: 'work_01', plan })
    assert.equal(result.error?.code, 'INVALID_INPUT', `plan=${JSON.stringify(plan)} 应被拒绝`)
  }
})

test('§14.7 预检失败：整周回滚并直接破产终局，不产生半结算', () => {
  let state = setupTiny()
  for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
    state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
  }
  // 本周需要 437200，只留 100000
  state.finance.opening_funds = 100000
  state.finance.balance = 100000

  const result = ok('advance_week', { state })
  assert.equal(result.report.bankrupt, true)
  assert.equal(result.report.skipped, true)
  assert.equal(result.report.gap, 337200)
  assert.equal(result.state.company.week, 0)
  assert.equal(result.state.company.status, 'closing')
  assert.equal(result.state.company.end_reason, 'bankrupt')
  assert.equal(result.state.works[0].status, 'delivering')
  assert.equal(result.state.finance.balance, 100000)
  assert.equal(result.state.finance.entries.length, 0)
  assert.equal(findItem(result.state, 'work_01', 'common.series_comp').work_done, 0)
})

test('周回执形状稳定：破产提前返回同样带 outsourcing/settlement 空数组', () => {
  let state = ok('initialize', { seed: 7 }).state
  state.finance.opening_funds = 0
  state.finance.balance = 0
  const result = ok('advance_week', { state })
  assert.equal(result.report.bankrupt, true)
  assert.deepEqual(result.report.outsourcing, [])
  assert.deepEqual(result.report.settlements, [])
  assert.deepEqual(result.report.works, [])
})

test('#120 破产终局：pending 按默认保守分支结清，不再以 NOT_IMPLEMENTED 卡死', () => {
  let state = setupTiny()
  for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
    state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
  }
  // 本周需要 210000，只留 1000：预检失败即破产，事件结清只能动用剩余现金。
  forceCash(state, 1000)
  state.events.pending.push(terminalEvent('work_01', { cost: 400 }))

  const result = ok('advance_week', { state })
  assert.equal(result.report.mode, 'bankrupt')
  assert.equal(result.report.events.reason, 'bankrupt')
  assert.deepEqual(result.report.events.expired, [
    { work_id: 'work_01', event_id: 'terminal_fixture', option_id: 'accept', automatic: true }
  ])
  assert.equal(result.report.funds.balance, 600)
  assert.equal(result.report.funds.delta, -400)
  assert.equal(result.state.events.pending.length, 0)
  assert.equal(result.state.company.status, 'closing')
  assert.equal(result.state.company.end_reason, 'bankrupt')
  // 结清留痕可对账：事件流水进唯一账本，并归因到项目与事件。
  const eventEntries = result.state.finance.entries.filter((entry) => entry.category === 'events')
  assert.equal(eventEntries.length, 1)
  assert.equal(eventEntries[0].work_id, 'work_01')
  assert.equal(eventEntries[0].memo, 'terminal_fixture')
  assert.equal(eventEntries[0].amount, -400)
})

test('#120 多项目 pending：按 (work_id,event_id) 稳定顺序结清，顺序不影响结果', () => {
  const build = () => {
    const state = forceCash(twoProjectsNearDeadline(), 1000)
    // 故意倒序压入，验证结清顺序由排序决定而不是数组顺序。
    state.events.pending.push(terminalEvent('work_b', { cost: 200, eventId: 'zz_late' }))
    state.events.pending.push(terminalEvent('work_a', { cost: 100, eventId: 'aa_early' }))
    return state
  }
  const first = ok('advance_week', { state: build() })
  const second = ok('advance_week', { state: build() })

  assert.deepEqual(first.report.events.expired.map((item) => `${item.work_id}/${item.event_id}`), [
    'work_a/aa_early',
    'work_b/zz_late'
  ])
  assert.equal(first.report.funds.balance, 700)
  assert.equal(first.state.events.pending.length, 0)
  assert.equal(first.state.company.end_reason, 'bankrupt')
  assert.equal(ok('hash_state', { state: first.state }).hash, ok('hash_state', { state: second.state }).hash)
})

test('#120 终局结清沿用现金封顶：现金不足以支付默认分支时不产生负余额', () => {
  let state = setupTiny()
  for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
    state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
  }
  forceCash(state, 300)
  state.events.pending.push(terminalEvent('work_01', { cost: 5000 }))

  const result = ok('advance_week', { state })
  assert.equal(result.report.events.expired.length, 1)
  assert.equal(result.state.finance.entries.filter((entry) => entry.category === 'events')[0].amount, -300)
  assert.equal(result.state.finance.balance, 0)
  assert.equal(result.state.events.pending.length, 0)
  assert.equal(result.state.company.end_reason, 'bankrupt')
})

test('#120 破产终局：在制合同项目的扣罚按可支付现金封顶，终局仍能合法完成', () => {
  const state = forceCash(startedContract(), 1000)
  state.events.pending.push(terminalEvent('work_01'))

  const closed = ok('advance_week', { state })
  assert.equal(closed.state.company.status, 'closing')
  assert.equal(closed.state.company.end_reason, 'bankrupt')
  assert.equal(closed.state.events.pending.length, 0)
  assert.equal(closed.state.works[0].status, 'delivering')

  // 关闭路径的结清在 finalize_delivery 落地：名义扣罚 = 强制交付 51,000,000（170M × 缺口 100% × 30%）
  // + 质量违约 51,000,000（Q_min 65 vs 0 分，2%/分封顶 30%）= 102,000,000；
  // 只能收走「现有现金 + 本次商业收入」，其余记 penalty_waived。
  const settled = ok('finalize_delivery', { state: closed.state, work_id: 'work_01' })
  assert.equal(settled.report.quality_penalty, 51000000)
  assert.equal(settled.report.penalty + settled.report.penalty_waived, 102000000)
  assert.ok(settled.report.penalty_waived > 0)
  assert.equal(settled.state.finance.balance, 0, '扣罚不得把现金推成负数')
  // 归档扣罚等于实付金额，与账本一致；不产生负现金或欠款。
  assert.equal(settled.state.archive.works[0].finance_summary.penalty, settled.report.penalty)
  const penaltyEntries = settled.state.finance.entries.filter((entry) => entry.category === 'penalty')
  assert.equal(penaltyEntries.length, 1)
  assert.equal(penaltyEntries[0].amount, -settled.report.penalty)
})

test('#120 A1：结清明细可由 expired[] 与 Finance 流水逐条对账，round-trip 后一致', () => {
  const state = forceCash(startedContract(), 1000)
  state.events.pending.push(terminalEvent('work_01', { cost: 400 }))
  const result = ok('advance_week', { state })
  const settled = ok('finalize_delivery', { state: result.state, work_id: 'work_01' })
  const expired = result.report.events.expired
  assert.equal(expired.length, 1)
  const roundTrip = JSON.parse(JSON.stringify(settled.state))
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state: settled.state }).hash)
  assert.deepEqual(roundTrip.finance.entries, settled.state.finance.entries)
  // 每条 expired 都能在唯一账本找到同 work_id / memo=event_id 的 events 支出，金额可对账。
  for (const item of expired) {
    const matches = roundTrip.finance.entries.filter((entry) =>
      entry.category === 'events' && entry.work_id === item.work_id && entry.memo === item.event_id)
    assert.equal(matches.length, 1, '每条 expired 只对应唯一一笔事件流水')
    assert.equal(matches.reduce((sum, entry) => sum + entry.amount, 0), -400)
  }
  // 名义扣罚 = 实付 + 未收；实付只记在账本与归档，不新增持久字段。
  assert.equal(settled.report.penalty + settled.report.penalty_waived, 102000000)
  const namedWaived = settled.state.archive.works[0].finance_summary
  assert.equal(namedWaived.penalty, settled.report.penalty)
  assert.ok(!settled.state.archive.company_result || !('pending_closures' in settled.state.archive.company_result))
})

test('#120 B1：主动关闭（voluntary）不套用终局封顶，现金不足仍原子拒绝', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state.events.pending.push(terminalEvent('work_01'))
  // 先把 pending 处理掉，避免关闭入口因 pending 拒绝；再把现金压到不足以结清扣罚。
  state.events.pending = []
  state = forceCash(state, 1000)
  const before = ok('hash_state', { state }).hash
  const preview = call('end_company', { state })
  assert.equal(preview.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in preview, false)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(state.company.status, 'running')
  assert.equal(state.works[0].status, 'producing')
})

test('#120 终局结清失败时原子回滚：不留半状态、不清空事件', () => {
  let state = setupTiny()
  for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
    state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
  }
  // 只有 accept、没有 abandon/decline：没有可执行的默认保守分支。
  state.events.pending.push(terminalEvent('work_01', { kind: 'accept' }))
  state.finance.opening_funds = 1000
  state.finance.balance = 1000
  const before = ok('hash_state', { state }).hash

  const blocked = call('advance_week', { state })
  assert.equal(blocked.error.code, 'INVALID_STATE')
  assert.match(blocked.error.message, /默认保守分支/)
  assert.equal('state' in blocked, false)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(state.events.pending.length, 1)
  assert.equal(state.company.status, 'running')
  assert.equal(state.works[0].status, 'producing')
})

test('v4 员工签约费只使用 signing_fee 口径', () => {
  const state = setupTiny()
  state.staff[0].signing_fee = 1234
  const advanced = ok('advance_week', { state }).state
  assert.equal(advanced.staff[0].signing_fee, 1234)
  assert.equal('project_fee' in advanced.staff[0], false)

  const legacy = JSON.parse(JSON.stringify(state))
  delete legacy.staff[0].signing_fee
  legacy.staff[0].project_fee = 1234
  const rejected = call('advance_week', { state: legacy })
  assert.equal(rejected.error?.code, 'INVALID_INPUT')
})

test('危机预留字段不得绕过非负现金约束', () => {
  const base = setupTiny()
  const reject = (mutate, pattern) => {
    const state = JSON.parse(JSON.stringify(base))
    mutate(state)
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, pattern)
  }

  reject((state) => { state.finance.solvency.state = 'crisis' }, /INV-18/)
  reject((state) => { state.finance.solvency.since_week = 1 }, /INV-18/)
  reject((state) => { state.finance.solvency.deadline_week = 2 }, /INV-18/)
  reject((state) => { state.finance.solvency.gap = 1 }, /INV-18/)
  reject((state) => { state.finance.loans = [{ id: 'future_loan' }] }, /INV-18/)
  reject((state) => { state.finance.loans = {} }, /INV-18/)

  for (const key of ['loans', 'solvency']) {
    const state = JSON.parse(JSON.stringify(base))
    delete state.finance[key]
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_INPUT')
  }
  for (const key of ['state', 'since_week', 'deadline_week', 'gap']) {
    const state = JSON.parse(JSON.stringify(base))
    delete state.finance.solvency[key]
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_INPUT')
  }

  const negative = (crisis) => {
    const state = JSON.parse(JSON.stringify(base))
    state.finance.opening_funds = 100000
    state.finance.balance = -110000
    state.finance.entries = [{
      id: 'negative.fixture', week: 0, work_id: null, category: 'salary',
      amount: -210000, counterparty: null, memo: 'negative balance fixture'
    }]
    if (crisis) state.finance.solvency.state = 'crisis'
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, crisis ? /INV-18/ : /INV-25/)
  }
  negative(false)
  negative(true)
})

test('双项目隔离：产出不串项目，作者不串项目', () => {
  let state = ok('initialize', { seed: 5 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_a', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_a' }).state
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_b' }).state
  const advanced = ok('advance_week', { state })

  const aItems = allItems(advanced.state, 'work_a')
  const bItems = allItems(advanced.state, 'work_b')
  // 两个项目的作者集合严格隔离：work_a 只有 staff_ka/staff_pm，work_b 只有 staff_dir。
  for (const item of aItems) {
    for (const id of item.contributors) assert.ok(['staff_ka', 'staff_pm'].includes(id), `work_a 出现了 ${id}`)
  }
  for (const item of bItems) {
    for (const id of item.contributors) assert.equal(id, 'staff_dir', `work_b 出现了 ${id}`)
  }
  // 两个项目的产出都必须 >0，且没有互相抵消
  assert.ok(aItems.some((item) => item.work_done > 0))
  assert.ok(bItems.some((item) => item.work_done > 0))
  // 每人本周产出不超过自身产能（不会被算两次）
  const produced = Object.fromEntries(advanced.report.staff.map((entry) => [entry.staff_id, entry.produced]))
  assert.ok(produced.staff_ka <= 100 && produced.staff_dir <= 100 && produced.staff_pm <= 100)
  const sumA = aItems.reduce((sum, item) => sum + item.work_done, 0)
  const sumB = bItems.reduce((sum, item) => sum + item.work_done, 0)
  assert.equal(sumA + sumB, produced.staff_ka + produced.staff_dir + produced.staff_pm)
})

test('随机性进入制作结果：换 seed 改变质量落维，同 seed 可复现', () => {
  const run = (seed) => {
    let state = ok('initialize', { seed }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
    for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
      state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
    }
    const advanced = ok('advance_week', { state })
    const script = findItem(advanced.state, 'work_01', 'ep01.script')
    return { quality: { ...script.quality }, hash: ok('hash_state', { state: advanced.state }).hash }
  }
  const first = run(21)
  assert.deepEqual(run(21), first, '同 seed 必须逐字段复现')
  const variants = new Set()
  for (let seed = 0; seed < 12; seed++) variants.add(JSON.stringify(run(seed).quality))
  assert.ok(variants.size > 1, '不同 seed 应产出不同质量，否则随机性没有进入结果')
})

// ---- 2026-11-25 复审修正：质量模型、不变式、输入边界 ----

const assign = (state, staffId, workId = 'work_01') =>
  ok('assign_staff', { state, staff_id: staffId, work_id: workId }).state

function addIdleSupervisor(state, id = 'staff_pm') {
  const next = JSON.parse(JSON.stringify(state))
  const member = JSON.parse(JSON.stringify(next.staff.find((entry) => ['director', 'animation_director', 'production_manager', '监督'].includes(entry.role))))
  member.id = id
  member.name = `备用监督 ${id}`
  member.assignment_work_id = null
  member.last_participation = null
  next.staff.push(member)
  return next
}

function prepareSupervisorGrowthState(state) {
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  for (const ability of Object.keys(member.abilities)) {
    member.abilities[ability] = 100
    member.potential[ability] = 100
  }
  return state
}

const meanOf = (dims) => Math.round(Object.values(dims).reduce((sum, value) => sum + value, 0) / 6)

function singleItemBlueprint(workTotal, overrides = {}) {
  return {
    ...tiny,
    id: `single_${workTotal}`,
    common: [{ key: 'series_comp', name: '系列构成', ability: 'planning', secondary_ability: 'direction', polish_work_done: 0, polish_weeks: 0, work_total: workTotal, deliver_at: 1000, deps: [], quality_weight_permille: 200 }],
    ...overrides
  }
}

test('质量：工作量不同不改变质量评级（与点数脱钩）', () => {
  const run = (workTotal) => {
    let state = ok('initialize', { seed: 77 }).state
    state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(workTotal), work_id: 'work_01', duration_weeks: 26 }).state
    state = assign(state, 'staff_dir')
    const advanced = ok('advance_week', { state })
    const item = findItem(advanced.state, 'work_01', 'common.series_comp')
    const entry = advanced.report.works[0].items.find((row) => row.item_id === item.id)
    return { points: entry.points, quality: Object.values(item.quality).reduce((sum, value) => sum + value, 0) }
  }
  const small = run(20)
  const large = run(200)
  assert.ok(large.points > small.points, `两次投入点数应当不同：${small.points} vs ${large.points}`)
  assert.equal(large.quality, small.quality, '点数不同但质量评级相同：质量不是点数换算')
})

test('质量：同等工作量下，能力与随机都会改变质量', () => {
  const run = (ability, seed) => {
    let state = ok('initialize', { seed }).state
    state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(10), work_id: 'work_01', duration_weeks: 26 }).state
    state = addIdleSupervisor(state)
    state.works[0].supervisor_staff_id = 'staff_pm'
    state.staff.find((entry) => entry.id === 'staff_pm').assignment_work_id = 'work_01'
    state.staff.find((entry) => entry.id === 'staff_dir').assignment_work_id = null
    const member = state.staff.find((entry) => entry.id === 'staff_dir')
    member.abilities.planning = ability
    member.potential.planning = Math.max(member.potential.planning, ability)
    member.role = 'scriptwriter'   // planning 主专业，排除适配差异
    state = assign(state, 'staff_dir')
    const advanced = ok('advance_week', { state })
    const item = findItem(advanced.state, 'work_01', 'common.series_comp')
    const entry = advanced.report.works[0].items.find((row) => row.item_id === item.id)
    return { points: entry.points, quality: item.quality.story }
  }
  const strong = run(90, 5)
  const weak = run(20, 5)
  assert.equal(strong.points, weak.points, '工作项只有 10 点，两人投入相同')
  assert.ok(strong.quality > weak.quality + 40, `能力应显著改变质量：${strong.quality} vs ${weak.quality}`)

  const values = new Set([1, 2, 3, 4, 5].map((seed) => run(60, seed).quality))
  assert.ok(values.size > 1, `同能力同工作量，不同随机仍应给出不同质量：${[...values].join(',')}`)
})

test('质量：未开工为 0，部分完成是评级，完成后不越界', () => {
  let state = setupTiny()
  const fresh = findItem(state, 'work_01', 'common.series_comp')
  assert.equal(Object.values(fresh.quality).reduce((sum, value) => sum + value, 0), 0)

  state = assign(state, 'staff_dir')
  state = ok('advance_week', { state }).state
  const partial = findItem(state, 'work_01', 'common.series_comp')
  assert.ok(partial.work_done > 0 && partial.work_done < partial.work_total, '第一周应为部分完成')
  const partialDims = Object.values(partial.quality)
  assert.ok(partialDims.some((value) => value > 0), '部分完成时应已形成质量')
  assert.ok(partialDims.every((value) => value >= 0 && value <= 100), '部分完成时每维应是 0..100 的评级')

  // 同一员工跨专业投入按 800‰ 折算，需要几周才能做满；逐周确认质量始终是评级。
  for (let guard = 0; guard < 6; guard++) {
    state = ok('advance_week', { state }).state
    const item = findItem(state, 'work_01', 'common.series_comp')
    assert.ok(Object.values(item.quality).every((value) => value >= 0 && value <= 100))
    if (item.work_done === item.work_total) break
  }
  const complete = findItem(state, 'work_01', 'common.series_comp')
  assert.equal(complete.work_done, complete.work_total)
})

test('质量：维度权重按 700/300 生效', () => {
  const counts = { story: 0, direction: 0 }
  for (let seed = 0; seed < 40; seed++) {
    let state = ok('initialize', { seed }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
    state = ok('set_plan', { state, work_id: 'work_01', plan: { target: { kind: 'episode', id: 'ep01' } } }).state
    // 先给一个统一基准，这样"本周精修了哪一维"可以被观察（首次接触会铺满六维并掩盖抽样）
    for (const item of allItems(state, 'work_01')) {
      for (const dim of Object.keys(item.quality)) item.quality[dim] = 40
    }
    state = assign(state, 'staff_dir')
    const advanced = ok('advance_week', { state })
    const script = findItem(advanced.state, 'work_01', 'ep01.script')
    const dims = Object.entries(script.quality).filter(([, value]) => value !== 40).map(([dim]) => dim)
    assert.equal(dims.length, 1, `seed=${seed} 应只精修一个维度`)
    counts[dims[0]] += 1
  }
  assert.ok(counts.direction > 0, `direction 也应能出现：${JSON.stringify(counts)}`)
  assert.ok(counts.story >= 20, `700‰ 权重下 story 至少应占一半：${JSON.stringify(counts)}`)
  assert.ok(counts.story > counts.direction, `story 应多于 direction：${JSON.stringify(counts)}`)
})

test('质量：全片按公共 200‰ / 单集 800‰ 合成，单集内按工作项权重', () => {
  const meanOf = (mutate) => {
    let state = ok('initialize', { seed: 11 }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
    const work = state.works[0]
    for (const item of allItems(state, 'work_01')) {
      item.work_done = item.work_total   // 全部完成，避免本周产能改变质量
      for (const dim of Object.keys(item.quality)) item.quality[dim] = 0
    }
    mutate(work)
    state = assign(state, 'staff_ka')
    const advanced = ok('advance_week', { state })
    return advanced.report.works[0].quality.mean
  }
  const commonOnly = meanOf((work) => {
    for (const item of work.common.items) for (const dim of Object.keys(item.quality)) item.quality[dim] = 100
  })
  const episodeOnly = meanOf((work) => {
    for (const episode of work.episodes) for (const stage of episode.stages) {
      for (const item of stage.items) for (const dim of Object.keys(item.quality)) item.quality[dim] = 100
    }
  })
  const oneWeight = meanOf((work) => {
    const item = work.episodes[0].stages.flatMap((stage) => stage.items).find((entry) => entry.key === 'inbetween')
    for (const dim of Object.keys(item.quality)) item.quality[dim] = 100
  })
  assert.equal(commonOnly, 20, '公共层 200‰ 全 100 分应只贡献 20 分')
  assert.equal(episodeOnly, 80, '单集层 800‰ 全 100 分应贡献 80 分')
  assert.equal(oneWeight, 14, '单集内单个 140‰ 工作项满分应贡献 14 分')
})

test('C-3：Archive 六维固定 0–100，全片终评仍保留 105 上限', () => {
  let state = setupTiny(31)
  completeWork(state, 'work_01', 105)
  state.events.pending = []
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const record = delivered.state.archive.works[0]
  const dims = Object.values(record.quality.dims)
  assert.ok(dims.every((value) => value >= 0 && value <= 100), JSON.stringify(record.quality))
  assert.equal(record.quality.mean, meanOf(record.quality.dims), 'Archive mean 必须按截断后的六维重算')
  assert.ok(record.quality_score >= 0 && record.quality_score <= 105)
})

test('质量：公共制作通过依赖上限影响下游与作品层', () => {
  const dependent = {
    ...tiny,
    id: 'dep_tiny',
    episode: tiny.episode.map((item) => (item.key === 'script' ? { ...item, deps: ['common:series_comp'] } : item))
  }
  const run = (commonQuality) => {
    let state = ok('initialize', { seed: 31 }).state
    state = ok('instantiate_work', { state, blueprint: dependent, work_id: 'work_01', duration_weeks: 26 }).state
    const common = findItem(state, 'work_01', 'common.series_comp')
    common.work_done = common.work_total
    common.contributors = ['staff_dir']
    for (const dim of Object.keys(common.quality)) common.quality[dim] = commonQuality
    // 让执行者的质量样本明显高于低质量上限，才能观察到"公共项压低下游"。
    state = addIdleSupervisor(state)
    state.works[0].supervisor_staff_id = 'staff_pm'
    state.staff.find((entry) => entry.id === 'staff_pm').assignment_work_id = 'work_01'
    state.staff.find((entry) => entry.id === 'staff_dir').assignment_work_id = null
    const member = state.staff.find((entry) => entry.id === 'staff_dir')
    member.abilities.planning = 90
    member.potential.planning = Math.max(member.potential.planning, 90)
    member.role = 'scriptwriter'
    state = assign(state, 'staff_dir')
    const advanced = ok('advance_week', { state })
    const script = findItem(advanced.state, 'work_01', 'ep01.script')
    return { script, aggregate: advanced.report.works[0].quality }
  }
  const low = run(20)
  const high = run(90)
  const lowMax = Math.max(...Object.values(low.script.quality))
  const highMax = Math.max(...Object.values(high.script.quality))
  assert.ok(lowMax <= 52, `低质量公共项应把下游压到 52 以内，实际 ${lowMax}`)
  assert.ok(highMax > 52, `高质量公共项不应继续被压住，实际 ${highMax}`)
  assert.ok(high.aggregate.dims.story > low.aggregate.dims.story, '作品层质量应体现公共制作的差异')
})

test('不变式：全局 id、公共项、归属、参与记录与贡献者都被校验', () => {
  const base = setupTiny()
  const reject = (mutate, label) => {
    const state = JSON.parse(JSON.stringify(base))
    mutate(state)
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_STATE', `${label}: ${JSON.stringify(result)}`)
  }
  reject((state) => { state.staff[0].id = state.works[0].id }, 'INV-02 staff 与 work 撞 id')
  reject((state) => { state.works[0].common.items[0].id = state.works[0].episodes[0].stages[0].items[0].id }, 'INV-02 工作项重复')
  reject((state) => { state.works[0].common.items[0].work_total = 0 }, 'INV-03 公共项 work_total')
  reject((state) => { state.works[0].status = 'settled'; state.staff[0].assignment_work_id = state.works[0].id }, 'INV-09 归属非 producing')
  reject((state) => {
    state.company.week = 2
    state.staff[0].last_participation = { work_id: state.works[0].id, item_id: state.works[0].common.items[0].id, week: 0 }
  }, 'INV-11 两周前的参与记录')
  reject((state) => {
    state.works[0].common.items[0].work_done = 10
    state.works[0].common.items[0].contributors = ['staff_dir', 'staff_dir']
  }, 'INV-12 重复贡献者')
  reject((state) => {
    state.works[0].common.items[0].work_done = 10
    state.works[0].common.items[0].contributors = ['']
  }, 'INV-12 空贡献者')
  reject((state) => {
    state.staff[0].temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
  }, 'INV-10 核心员工带临时合同')
  reject((state) => {
    forceTemporary(state.staff[1])
  }, 'INV-10 临时员工缺少合同')
  reject((state) => {
    forceTemporary(state.staff[1], { assignment_work_id: 'work_01' })
    state.staff[1].temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 25 }
  }, 'INV-10 临时合同截止周未同步')
  const capped = JSON.parse(JSON.stringify(base))
  capped.company.week = 520
  const cappedResult = call('assign_staff', { state: capped, staff_id: 'staff_dir', work_id: 'work_01' })
  assert.equal(cappedResult.error?.code, 'INVALID_STATE', `INV-21 running 到 520: ${JSON.stringify(cappedResult)}`)

  const good = JSON.parse(JSON.stringify(base))
  good.company.week = 2
  good.staff[0].last_participation = { work_id: good.works[0].id, item_id: good.works[0].common.items[0].id, week: 1 }
  ok('assign_staff', { state: good, staff_id: 'staff_dir', work_id: 'work_01' })
})

test('参与记录：未产出周清空，满足 INV-11', () => {
  let state = setupTiny()
  state = assign(state, 'staff_ka')
  state = ok('advance_week', { state }).state
  assert.equal(state.staff.find((entry) => entry.id === 'staff_ka').last_participation?.week, 0, 'lp=' + JSON.stringify(state.staff.find((entry) => entry.id === 'staff_ka').last_participation))
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: null }).state
  state = ok('advance_week', { state: clearEvents(state) }).state
  assert.equal(state.staff.find((entry) => entry.id === 'staff_ka').last_participation, null)
  ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' })
})

test('输入边界：assign_staff 的 work_id 类型错误不被当成取消分配', () => {
  const state = assign(setupTiny(), 'staff_ka')
  const before = ok('hash_state', { state }).hash
  for (const work_id of [123, '', {}, []]) {
    const result = call('assign_staff', { state, staff_id: 'staff_ka', work_id })
    assert.equal(result.error?.code, 'INVALID_INPUT', `work_id=${JSON.stringify(work_id)}`)
    assert.equal(ok('hash_state', { state }).hash, before, '失败不得改动状态')
  }
  assert.equal(call('assign_staff', { state, staff_id: 'staff_ka' }).error?.code, 'INVALID_INPUT')
  const cleared = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: null }).state
  assert.equal(cleared.staff.find((entry) => entry.id === 'staff_ka').assignment_work_id, null)
})

test('临时员工：跨项目调动与取消归属返回 INVALID_PHASE 且状态不变', () => {
  const state = twoProjectsNearDeadline()
  markTemporary(state, 'staff_ka', 'work_b')
  const before = ok('hash_state', { state }).hash

  for (const work_id of ['work_a', null]) {
    const result = call('assign_staff', { state, staff_id: 'staff_ka', work_id })
    assert.equal(result.error?.code, 'INVALID_PHASE')
    assert.ok(result.error.message.includes('临时员工'))
    assert.equal('state' in result, false)
    assert.equal(ok('hash_state', { state }).hash, before)
  }

  const same = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_b' }).state
  assert.equal(same.staff.find((member) => member.id === 'staff_ka').assignment_work_id, 'work_b')
  assert.deepEqual(same.staff.find((member) => member.id === 'staff_ka').temporary_contract,
    state.staff.find((member) => member.id === 'staff_ka').temporary_contract)
})

test('输入边界：缺必填字段返回 INVALID_INPUT，不用默认值掩盖', () => {
  const state = setupTiny()
  const missingWeek = JSON.parse(JSON.stringify(state))
  delete missingWeek.company.week
  assert.equal(call('assign_staff', { state: missingWeek, staff_id: 'staff_dir', work_id: null }).error?.code, 'INVALID_INPUT')

  const missingTotal = JSON.parse(JSON.stringify(state))
  delete missingTotal.works[0].common.items[0].work_total
  assert.equal(call('assign_staff', { state: missingTotal, staff_id: 'staff_dir', work_id: null }).error?.code, 'INVALID_INPUT')

  // M0 §3/§14.6：Staff 报酬字段与 Finance.solvency 不得静默补默认值
  for (const field of ['signing_fee', 'weekly_salary', 'fatigue', 'morale']) {
    const missing = JSON.parse(JSON.stringify(state))
    delete missing.staff[0][field]
    assert.equal(call('assign_staff', { state: missing, staff_id: 'staff_dir', work_id: null }).error?.code, 'INVALID_INPUT')
  }
  const missingSolvency = JSON.parse(JSON.stringify(state))
  delete missingSolvency.finance.solvency.state
  assert.equal(call('assign_staff', { state: missingSolvency, staff_id: 'staff_dir', work_id: null }).error?.code, 'INVALID_INPUT')
  assert.equal(state.staff[0].project_fee, undefined)
  assert.equal(typeof state.staff[0].signing_fee, 'number')
})

test('员工 fatigue / morale 缺失时拒绝输入且不改变原状态', () => {
  const state = setupTiny()
  const before = ok('hash_state', { state }).hash
  for (const field of ['fatigue', 'morale']) {
    const bad = JSON.parse(JSON.stringify(state))
    delete bad.staff[0][field]
    for (const command of ['assign_staff', 'advance_week', 'hash_state']) {
      const result = call(command, { state: bad, staff_id: 'staff_dir', work_id: null })
      assert.equal(result.error?.code, 'INVALID_INPUT', `缺 staff.${field} 时 ${command} 应拒绝`)
    }
    assert.equal(ok('hash_state', { state }).hash, before, `缺 staff.${field} 不得改变原状态`)
  }
})

test('工作项与事件必填字段缺失不得被默认值静默修复', () => {
  let state = setupTiny(23)
  state = assign(state, 'staff_dir', 'work_01')
  const missingDeps = JSON.parse(JSON.stringify(state))
  delete missingDeps.works[0].episodes[0].stages[1].items[0].deps
  const itemResult = call('advance_week', { state: missingDeps })
  assert.equal(itemResult.error.code, 'INVALID_INPUT')
  assert.match(itemResult.error.message, /JSON 或字段类型无效/)
  assert.equal('state' in itemResult, false)

  const missingExpiry = JSON.parse(JSON.stringify(state))
  const pending = injectedEvent('work_01')
  pending.viewed = true
  pending.expires_week = 0
  delete pending.expires_week
  missingExpiry.events.pending.push(pending)
  const eventResult = call('advance_week', { state: missingExpiry })
  assert.equal(eventResult.error.code, 'INVALID_INPUT')
  assert.match(eventResult.error.message, /JSON 或字段类型无效/)
  assert.equal('state' in eventResult, false)
})

test('契约名适配：initialize_game / set_work_plan 与内部入口等价', () => {
  const internal = ok('initialize', { seed: 42 }).state
  const contract = ok('initialize_game', { seed: 42 }).state
  assert.equal(ok('hash_state', { state: internal }).hash, ok('hash_state', { state: contract }).hash)
  assert.equal(call('initialize_game', {}).error?.code, 'INVALID_INPUT')

  const base = setupTiny()
  const plan = { focus: 'schedule', target: { kind: 'episode', id: 'ep01' } }
  const viaInternal = ok('set_plan', { state: base, work_id: 'work_01', plan }).state
  const viaContract = ok('set_work_plan', { state: base, work_id: 'work_01', plan }).state
  assert.equal(ok('hash_state', { state: viaInternal }).hash, ok('hash_state', { state: viaContract }).hash)
})

// ---- 事件 M2（#50）：内容加载、多项目仲裁、效果与不变式 ----

function pendingOf(state) {
  return state.events.pending
}

function setAnimationQuality(state, workId, value) {
  const work = state.works.find((entry) => entry.id === workId)
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      if (stage.key !== 'animation') continue
      for (const item of stage.items) {
        for (const dim of Object.keys(item.quality)) item.quality[dim] = value
      }
    }
  }
  return state
}

test('事件内容：运行时不硬编码，内嵌目录与 content/events 逐项一致', async () => {
  const { loadEventCards } = await import('./lib/event-content.mjs')
  const { cards } = loadEventCards()
  const info = ok('event_catalog_info', {})
  assert.equal(info.ok, true)
  assert.deepEqual(info.issues, [])
  assert.equal(info.count, cards.length)
  assert.deepEqual(
    info.ids,
    [...cards.map((card) => card.id)].sort((a, b) => a.localeCompare(b))
  )
})

test('事件内容：非法卡被拒绝并定位到卡片与字段', () => {
  const card = {
    schema_version: 1,
    id: 'fixture_card',
    name: '夹具卡',
    category: 'quality',
    polarity: 'negative',
    tier: 'normal',
    tag: 'fixture',
    stages: ['animation'],
    priority: 10,
    cooldown_weeks: 4,
    once_per_project: false,
    trigger: { metric: 'max_fatigue', op: '>=', threshold: 50 },
    random_weight: 0,
    expires_weeks: 0,
    description: '夹具',
    options: [
      { id: 'accept', kind: 'abandon', label: '接受', cost: 0, effects: [{ scope: 'instant', target: 'morale', value: -1 }] }
    ]
  }
  const validate = (cards, source = 'fixture.json') =>
    ok('validate_event_catalog', { source, catalog: { schema_version: 1, cards } })

  const valid = validate([card])
  assert.equal(valid.ok, true)
  assert.equal(valid.count, 1)

  const duplicate = validate([card, { ...card, name: '重复' }])
  assert.equal(duplicate.ok, false)
  assert.ok(duplicate.issues.some((issue) => issue.field === 'id' && issue.message.includes('重复')))

  const unknownTarget = validate([{ ...card, options: [{ ...card.options[0], effects: [{ scope: 'instant', target: 'luck', value: 1 }] }] }])
  assert.ok(unknownTarget.issues.some((issue) => issue.field === 'options[0].effects[0].target'))

  const fundsGain = validate([{ ...card, options: [{ ...card.options[0], effects: [{ scope: 'instant', target: 'funds', value: 100 }] }] }])
  assert.ok(fundsGain.issues.some((issue) => issue.field === 'options[0].effects[0].value'))

  const missingLabel = validate([{ ...card, options: [{ ...card.options[0], label: '' }] }])
  assert.ok(missingLabel.issues.some((issue) => issue.field === 'options[0].label'))

  const badVersion = validate([{ ...card, schema_version: 2 }])
  assert.ok(badVersion.issues.some((issue) => issue.field === 'schema_version'))

  const timed = validate([{ ...card, expires_weeks: 2 }])
  assert.equal(timed.ok, true)
  assert.equal(timed.count, 1)

  const expiry = validate([{ ...card, expires_weeks: 9 }])
  assert.ok(expiry.issues.some((issue) => issue.field === 'expires_weeks'))

  const noDefault = validate([{
    ...card,
    expires_weeks: 2,
    options: [{ ...card.options[0], kind: 'accept' }]
  }])
  assert.ok(noDefault.issues.some((issue) => issue.field === 'options' && issue.message.includes('默认分支')))

  // #121 / DEC-EVENT-003：升级字段已冻结；合法配置可加载，非法配置整卡拒绝。
  const escalationCard = {
    ...card,
    expires_weeks: 2,
    tier: 'major',
    once_per_project: true,
    cooldown_weeks: 0,
    timeout_option_id: 'accept',
    escalation: {
      description: '升级：供应商催款',
      expires_weeks: 2,
      options: [
        { id: 'soft', kind: 'abandon', label: '轻罚', cost: 10, effects: [] },
        { id: 'hard', kind: 'abandon', label: '硬罚', cost: 20,
          effects: [{ scope: 'instant', target: 'quality', value: -5 }] }
      ],
      timeout_option_id: 'hard'
    },
    escalation_note: '二次超时强制执行'
  }
  assert.equal(validate([escalationCard]).ok, true)
  assert.deepEqual(validateCard(escalationCard, 'fixture.json'), [])

  const badEscalations = [
    [{ ...escalationCard, escalation: { ...escalationCard.escalation, expires_weeks: 3 } }, 'escalation.expires_weeks'],
    [{ ...escalationCard, timeout_option_id: 'missing' }, 'timeout_option_id'],
    [{ ...escalationCard, escalation: { ...escalationCard.escalation, timeout_option_id: 'missing' } }, 'escalation.timeout_option_id'],
    [{ ...escalationCard, escalation: { ...escalationCard.escalation, escalation: {} } }, 'escalation.escalation'],
    [{ ...escalationCard, tier: 'normal', once_per_project: false }, 'escalation'],
    [{ ...escalationCard, expires_weeks: 0 }, 'escalation']
  ]
  for (const [candidate, field] of badEscalations) {
    assert.ok(validate([candidate]).issues.some((issue) => issue.field === field), field)
    assert.ok(validateCard(candidate, 'fixture.json').some((issue) => issue.field === field), field)
  }
  const nullPlaceholders = {
    ...card, escalation: null, timeout_option_id: null, escalation_note: null
  }
  assert.equal(validate([nullPlaceholders]).ok, true)
  assert.deepEqual(validateCard(nullPlaceholders, 'fixture.json'), [])
  const empty = ok('validate_event_catalog', { source: 'empty', catalog: { schema_version: 1, cards: [] } })
  assert.equal(empty.ok, false)
  assert.equal(empty.issues[0].field, 'cards')
})

test('委员会诉求：关系效果限定委员会卡与真实成员，结算只改来源伙伴', () => {
  const committeeCard = JSON.parse(readFileSync(new URL('../content/events/committee_channel_request.json', import.meta.url), 'utf8'))
  assert.deepEqual(validateCard(committeeCard, 'committee_channel_request.json'), [])

  const offline = structuredClone(committeeCard)
  offline.committee_only = false
  assert.ok(validateCard(offline, 'fixture.json').some((issue) => issue.field === 'source_channel'))
  const noChannel = structuredClone(committeeCard)
  delete noChannel.source_channel
  assert.ok(validateCard(noChannel, 'fixture.json').some((issue) => issue.field === 'source_channel'))
  const strayRelationship = structuredClone(offline)
  strayRelationship.options[0].effects = [{ scope: 'instant', target: 'relationship', value: 4 }]
  assert.ok(validateCard(strayRelationship, 'fixture.json').some((issue) => issue.field === 'options[0].effects[0].target'))

  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({
    state, offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  const pending = {
    event_id: committeeCard.id,
    name: committeeCard.name,
    description: '电视台希望追加一集',
    work_id: 'work_01',
    source_partner_id: 'partner_tv',
    source_channel: 'tv',
    triggered_week: 0,
    expires_week: 2,
    cooldown_weeks: 0,
    once_per_project: true,
    viewed: true,
    options: committeeCard.options,
    timeout_option_id: committeeCard.timeout_option_id,
    escalated: false,
    escalation: null
  }
  state.events.pending.push(pending)
  assert.deepEqual(ok('validate_state', { state }), { valid: true })
  const before = state.partners.find((partner) => partner.id === 'partner_tv').relationship
  const resolved = ok('resolve_event', {
    state, event_id: committeeCard.id, option_id: 'compromise', work_id: 'work_01'
  }).state
  assert.equal(resolved.events.pending.length, 0)
  assert.equal(resolved.partners.find((partner) => partner.id === 'partner_tv').relationship, Math.min(100, before + 4))
  assert.equal(resolved.partners.find((partner) => partner.id === 'partner_stream').relationship,
    state.partners.find((partner) => partner.id === 'partner_stream').relationship)

  const outsider = structuredClone(state)
  outsider.events.pending[0].source_partner_id = 'partner_pub'
  assert.equal(call('validate_state', { state: outsider }).error?.code, 'INVALID_STATE')
  const noSource = structuredClone(state)
  delete noSource.events.pending[0].source_partner_id
  delete noSource.events.pending[0].source_channel
  assert.equal(call('validate_state', { state: noSource }).error?.code, 'INVALID_STATE')
})

function twoProjectsNearDeadline() {
  let state = ok('initialize', { seed: 5 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_a', duration_weeks: 26 }).state
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
  for (const work of state.works) work.deadline_week = 3
  state = assign(state, 'staff_dir', 'work_a')
  state = assign(state, 'staff_ka', 'work_b')
  return setAnimationQuality(setAnimationQuality(state, 'work_a', 50), 'work_b', 50)
}

test('事件仲裁：两个项目同周各自触发，互不覆盖，处理前阻塞推进', () => {
  let state = twoProjectsNearDeadline()
  const advanced = ok('advance_week', { state })
  state = advanced.state
  assert.equal(advanced.report.events.drawn, true)
  assert.equal(advanced.report.events.count, 2)
  assert.equal(pendingOf(state).length, 2)
  assert.deepEqual(pendingOf(state).map((event) => event.work_id).sort(), ['work_a', 'work_b'])
  assert.ok(pendingOf(state).every((event) => event.event_id === 'schedule_slip'))

  const blocked = call('advance_week', { state })
  assert.equal(blocked.error.code, 'INVALID_PHASE')
  assert.ok(blocked.error.message.includes('2'))

  // M0 命令 18：work_id 必填，省略即拒绝
  const ambiguous = call('resolve_event', { state, event_id: 'schedule_slip', option_id: 'accept' })
  assert.equal(ambiguous.error.code, 'INVALID_INPUT')
  assert.ok(ambiguous.error.message.includes('work_id'))

  const resolvedA = ok('resolve_event', { state, event_id: 'schedule_slip', option_id: 'accept', work_id: 'work_a' }).state
  assert.equal(pendingOf(resolvedA).length, 1)
  assert.equal(pendingOf(resolvedA)[0].work_id, 'work_b')
  assert.equal(resolvedA.events.per_work.work_a.cooldowns.schedule_slip, resolvedA.company.week + 4)
  assert.ok(call('advance_week', { state: resolvedA }).error)

  // 效果只作用于归属项目：A 的动画阶段质量 -3，B 保持 50
  const aQuality = findItem(resolvedA, 'work_a', 'ep01.inbetween').quality
  const bQuality = findItem(resolvedA, 'work_b', 'ep01.inbetween').quality
  assert.equal(aQuality.story, 47)
  assert.equal(bQuality.story, 50)

  const resolvedB = ok('resolve_event', { state: resolvedA, event_id: 'schedule_slip', option_id: 'accept', work_id: 'work_b' }).state
  assert.equal(pendingOf(resolvedB).length, 0)
  const next = ok('advance_week', { state: resolvedB })
  assert.equal(next.state.company.week, resolvedB.company.week + 1)
})

test('事件仲裁：重大事件同项目只触发一次，同 id 不再重复', () => {
  let state = ok('initialize', { seed: 9 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
  for (const member of state.staff) member.fatigue = 70
  state = assign(state, 'staff_dir')
  const first = ok('advance_week', { state }).state
  assert.equal(pendingOf(first).length, 1)
  assert.equal(pendingOf(first)[0].event_id, 'director_illness')

  const resolved = ok('resolve_event', {
    state: first,
    event_id: 'director_illness',
    option_id: 'accept',
    work_id: 'work_01'
  }).state
  assert.deepEqual(resolved.events.per_work.work_01.major_seen, ['director_illness'])
  assert.equal(pendingOf(resolved).length, 0)

  const second = ok('advance_week', { state: resolved }).state
  assert.equal(pendingOf(second).length, 1)
  // major_seen 只挡同 id：目录里另一张重大事件达标时本可以顶掉普通事件，所以这里断言的是"不重复"而不是"必然是某张普通卡"。
  assert.notEqual(pendingOf(second)[0].event_id, 'director_illness')
})

test('事件不变式：同一项目多条待处理、归属无效都被拒绝', () => {
  let state = twoProjectsNearDeadline()
  state = ok('advance_week', { state }).state
  assert.equal(pendingOf(state).length, 2)

  const duplicate = JSON.parse(JSON.stringify(state))
  duplicate.events.pending.push({
    ...duplicate.events.pending[0],
    event_id: 'key_cut_rework',
    options: [{ id: 'accept', label: '接受', kind: 'abandon', risk_hint: '', cost: 0 }]
  })
  const duplicateResult = call('assign_staff', { state: duplicate, staff_id: 'staff_dir', work_id: 'work_a' })
  assert.equal(duplicateResult.error?.code, 'INVALID_STATE')
  assert.ok(duplicateResult.error.message.includes('INV-23'))

  const orphan = JSON.parse(JSON.stringify(state))
  orphan.events.pending[0].work_id = 'work_missing'
  const orphanResult = call('assign_staff', { state: orphan, staff_id: 'staff_dir', work_id: 'work_a' })
  assert.equal(orphanResult.error?.code, 'INVALID_STATE')
})

test('INV-23：查看只标记目标事件，不结算不移除；全部查看后允许推进', () => {
  let state = twoProjectsNearDeadline()
  state = ok('advance_week', { state }).state
  assert.equal(state.events.pending.length, 2)
  assert.ok(state.events.pending.every((event) => event.viewed === false))
  assert.equal(call('advance_week', { state }).error.code, 'INVALID_PHASE')

  const viewedA = ok('view_event', { state, work_id: 'work_a', event_id: 'schedule_slip' })
  assert.equal(viewedA.already_viewed, false)
  state = viewedA.state
  assert.equal(state.events.pending.length, 2)
  assert.equal(state.events.pending.find((e) => e.work_id === 'work_a').viewed, true)
  assert.equal(state.events.pending.find((e) => e.work_id === 'work_b').viewed, false)
  // 已查看未处理仍保留，但推进被另一条未查看事件挡住
  assert.equal(call('advance_week', { state }).error.code, 'INVALID_PHASE')

  const again = ok('view_event', { state, work_id: 'work_a', event_id: 'schedule_slip' })
  assert.equal(again.already_viewed, true)

  state = ok('view_event', { state, work_id: 'work_b', event_id: 'schedule_slip' }).state
  const advanced = ok('advance_week', { state })
  assert.equal(advanced.state.company.week, state.company.week + 1)
  assert.equal(advanced.state.events.pending.length, 2)   // 查看不等于处理
})

function timedEventState() {
  let state = setupTiny(17)
  state.works[0].deadline_week = 3
  state = assign(state, 'staff_dir', 'work_01')
  state = ok('advance_week', { state }).state
  const event = state.events.pending.find((entry) => entry.event_id === 'schedule_slip')
  // 本组夹具只验证到期/查看机制，同周抽到的其他卡会让 pending 数量变成随机值，这里固定成"只有这一条"。
  state.events.pending = [event]
  event.viewed = true
  event.expires_week = state.company.week
  event.options[0].cost = 123
  event.options[0].effects = [{ scope: 'stage', target: 'quality', stage: 'storyboard_key_animation', value: -7 }]
  const storyboard = findItem(state, 'work_01', 'ep01.storyboard')
  for (const dim of Object.keys(storyboard.quality)) storyboard.quality[dim] = 50
  // C-1：事件加质量受 Q_cap 约束；给夹具一条真实社内账本，使上限为 100 而非 0。
  storyboard.in_house_points = 100
  storyboard.in_house_ability_centi_sum = 100 * 100 * 100
  return state
}

// 直接把现金压到目标值，同时保持 INV-16（余额 = 期初 + 流水合计）。
function forceCash(state, target) {
  const sum = state.finance.entries.reduce((acc, entry) => acc + entry.amount, 0)
  state.finance.opening_funds = target - sum
  state.finance.balance = target
  return state
}

function terminalEvent(workId, options = {}) {
  const { cost = 0, kind = 'abandon', eventId = 'terminal_fixture' } = options
  return {
    event_id: eventId,
    name: '终局夹具事件',
    work_id: workId,
    triggered_week: 0,
    expires_week: null,
    cooldown_weeks: 0,
    once_per_project: false,
    viewed: true,
    options: [{ id: 'accept', label: '保守处理', kind, risk_hint: '', cost, effects: [] }]
  }
}

function terminalPendingState() {
  const state = startedContract()
  state.events.pending.push(terminalEvent('work_01'))
  return state
}

test('INV-29：未到期事件保留，不提前应用默认分支', () => {
  const state = timedEventState()
  state.events.pending[0].expires_week = state.company.week + 1
  const result = ok('advance_week', { state })
  assert.equal(result.state.events.pending.length, 1)
  assert.deepEqual(result.report.events.expired, [])
  assert.equal(findItem(result.state, 'work_01', 'ep01.storyboard').quality.story, 50)
  assert.equal(result.state.finance.entries.filter((entry) => entry.category === 'events').length, 0)
})

test('INV-29：到期只执行一次 abandon 快照并进入 Finance 流水', () => {
  const state = timedEventState()
  const result = ok('advance_week', { state })
  // 同周可能再抽到别的卡，这里只验证到期那条不再残留。
  assert.equal(result.state.events.pending.filter((entry) => entry.event_id === 'schedule_slip').length, 0)
  assert.deepEqual(result.report.events.expired, [{
    work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept', automatic: true
  }])
  assert.equal(findItem(result.state, 'work_01', 'ep01.storyboard').quality.story, 43)
  const charged = result.state.finance.entries.filter((entry) => entry.category === 'events')
  assert.equal(charged.length, 1)
  assert.equal(charged[0].id, `w${state.company.week}.event.schedule_slip.work_01`)
  assert.equal(charged[0].amount, -123)
  assert.equal(result.state.events.per_work.work_01.cooldowns.schedule_slip, state.company.week + 4)
  // 到期那一周同池可能又抽到新卡；DEC-EVENT-001 会让它挡住本例尾部的交付结算。
  // 本例只验证重复推进不会二次入账，按夹具惯例把无关 pending 清掉。
  result.state.events.pending = []
  const again = ok('advance_week', { state: result.state })
  assert.equal(again.state.finance.entries.filter((entry) => entry.category === 'events' && entry.memo === 'schedule_slip').length, 1)
})

test('事件质量效果：正向受 Q_cap 截顶、负向截底 0', () => {
  const upper = timedEventState()
  upper.events.pending[0].options[0].effects[0].value = 10
  const upperItem = findItem(upper, 'work_01', 'ep01.storyboard')
  for (const dim of Object.keys(upperItem.quality)) upperItem.quality[dim] = 102
  const raised = ok('resolve_event', {
    state: upper, work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept'
  }).state
  const raisedItem = findItem(raised, 'work_01', 'ep01.storyboard')
  // C-1：事件正向加成不得越过工作项 Q_cap（本夹具 S=100 → 上限 100），而不是 105。
  assert.ok(Object.values(raisedItem.quality).every((value) => value === 100),
    JSON.stringify(raisedItem.quality))

  const lower = timedEventState()
  const lowerItem = findItem(lower, 'work_01', 'ep01.storyboard')
  for (const dim of Object.keys(lowerItem.quality)) lowerItem.quality[dim] = 2
  const lowered = ok('resolve_event', {
    state: lower, work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept'
  }).state
  const loweredItem = findItem(lowered, 'work_01', 'ep01.storyboard')
  assert.ok(Object.values(loweredItem.quality).every((value) => value === 0))
})

test('P1-G2：事件效果经 Staff/Project owner helper，四类效果隔离到归属项目', () => {
  const base = ok('advance_week', { state: twoProjectsNearDeadline() }).state
  // C-1：给两侧 storyboard 真实社内账本（S=100），事件 +4 才在 Q_cap 内生效。
  for (const workId of ['work_a', 'work_b']) {
    const storyboard = findItem(base, workId, 'ep01.storyboard')
    storyboard.in_house_points = 100
    storyboard.in_house_ability_centi_sum = 100 * 100 * 100
  }
  const pending = base.events.pending.find((event) => event.work_id === 'work_a')
  pending.options.find((option) => option.id === 'accept').effects = [
    { scope: 'stage', target: 'quality', stage: 'storyboard_key_animation', value: 4 },
    { scope: 'stage', target: 'work_done', stage: 'storyboard_key_animation', value: 7 },
    { scope: 'instant', target: 'fatigue', stage: '', value: 5 },
    { scope: 'instant', target: 'morale', stage: '', value: -4 }
  ]
  const beforeA = findItem(base, 'work_a', 'ep01.storyboard')
  const beforeB = findItem(base, 'work_b', 'ep01.storyboard')
  const beforeStaff = structuredClone(base.staff)
  const resolve = () => ok('resolve_event', {
    state: structuredClone(base), work_id: 'work_a', event_id: pending.event_id, option_id: 'accept'
  }).state
  const first = resolve()
  const replay = resolve()
  assert.deepEqual(first, replay)
  assert.equal(ok('hash_state', { state: first }).hash, ok('hash_state', { state: replay }).hash)

  const afterA = findItem(first, 'work_a', 'ep01.storyboard')
  const afterB = findItem(first, 'work_b', 'ep01.storyboard')
  assert.equal(afterA.work_done, beforeA.work_done + 7)
  assert.ok(Object.values(afterA.quality).every((value, index) => value === Object.values(beforeA.quality)[index] + 4))
  assert.deepEqual(afterB, beforeB)
  for (const before of beforeStaff) {
    const after = first.staff.find((member) => member.id === before.id)
    if (before.id === 'staff_dir') {
      assert.equal(after.fatigue, before.fatigue + 5)
      assert.equal(after.morale, before.morale - 4)
    } else {
      assert.equal(after.fatigue, before.fatigue)
      assert.equal(after.morale, before.morale)
    }
  }
  assert.equal(first.events.pending.length, 1)
  assert.equal(first.events.pending[0].work_id, 'work_b')
})

test('P1-G2：owner helper 失败时 resolve_event 整份回滚并保留 pending', () => {
  const state = timedEventState()
  const option = state.events.pending[0].options[0]
  option.effects = [
    { scope: 'stage', target: 'quality', stage: 'storyboard_key_animation', value: 3 },
    { scope: 'stage', target: 'work_done', stage: 'missing_stage', value: 5 }
  ]
  const before = ok('hash_state', { state }).hash
  const failed = call('resolve_event', {
    state, work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept'
  })
  assert.equal(failed.error?.code, 'INVALID_STATE')
  assert.equal('state' in failed, false)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(state.events.pending.length, 1)
})

test('INV-29：多项目按 work_id/event_id 稳定到期，其他 pending 不丢失', () => {
  let state = ok('initialize', { seed: 17 }).state
  state = addIdleSupervisor(state, 'staff_pm')
  state = addIdleSupervisor(state, 'staff_pm2')
  for (const workId of ['work_a', 'work_b', 'work_c']) {
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: workId, duration_weeks: 26 }).state
    state.works.find((work) => work.id === workId).deadline_week = 3
  }
  state = assign(state, 'staff_dir', 'work_a')
  state = assign(state, 'staff_pm', 'work_b')
  state = assign(state, 'staff_pm2', 'work_c')
  state = ok('advance_week', { state }).state
  assert.equal(state.events.pending.length, 3)
  for (const event of state.events.pending) {
    event.viewed = true
    event.expires_week = state.company.week
    event.options[0].cost = 1
    event.options[0].effects = []
  }
  state.events.pending.find((event) => event.work_id === 'work_a').event_id = 'z_due'
  state.events.pending.find((event) => event.work_id === 'work_b').event_id = 'future'
  state.events.pending.find((event) => event.work_id === 'work_c').event_id = 'a_due'
  state.events.pending.find((event) => event.work_id === 'work_b').expires_week = state.company.week + 1
  const result = ok('advance_week', { state })
  assert.deepEqual(result.report.events.expired.map((entry) => [entry.work_id, entry.event_id]), [
    ['work_a', 'z_due'], ['work_c', 'a_due']
  ])
  assert.ok(result.state.events.pending.some((entry) => entry.work_id === 'work_b' && entry.event_id === 'future'))
  assert.ok(result.state.events.pending.every((entry) => !['z_due', 'a_due'].includes(entry.event_id)))
  assert.deepEqual(result.state.finance.entries.filter((entry) => entry.category === 'events').map((entry) => entry.id), [
    `w${state.company.week}.event.z_due.work_a`,
    `w${state.company.week}.event.a_due.work_c`
  ])
})

test('INV-29：自动默认分支成本按现金封顶，余额不为负', () => {
  const state = timedEventState()
  state.events.pending[0].options[0].cost = 2000000
  const weeklyCost = state.staff.reduce((sum, member) => sum + member.weekly_salary, 0) + 200000 + 60000
  forceCash(state, weeklyCost + 100000)
  const remaining = state.finance.balance - weeklyCost
  const result = ok('advance_week', { state })
  assert.equal(result.state.finance.balance, 0)
  assert.equal(result.state.finance.entries.find((entry) => entry.category === 'events').amount, -remaining)
  assert.ok(result.state.finance.loans.length === 0)
  assert.equal(result.state.finance.solvency.state, 'normal')
})

test('INV-29：阶段 8 校验失败不返回半结算，阶段 6 守卫先于到期处理', () => {
  const state = timedEventState()
  const duplicate = JSON.parse(JSON.stringify(state.finance.entries.at(-1)))
  duplicate.id = `w${state.company.week}.event.schedule_slip.work_01`
  state.finance.entries.push(duplicate)
  state.finance.balance += duplicate.amount
  const before = ok('hash_state', { state }).hash
  const failed = call('advance_week', { state })
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.ok(failed.error.message.includes('阶段 8'))
  assert.equal('state' in failed, false)
  assert.equal(ok('hash_state', { state }).hash, before)

  const deliveryFirst = timedEventState()
  deliveryFirst.works[0].deadline_week = deliveryFirst.company.week + 1
  const blocked = call('advance_week', { state: deliveryFirst })
  assert.equal(blocked.error.code, 'INVALID_PHASE')
  assert.ok(blocked.error.message.includes('阶段 6'))
  assert.equal('state' in blocked, false)
})

test('事件确定性：同 seed 同操作，待处理事件与哈希一致', () => {
  const run = () => {
    let state = twoProjectsNearDeadline()
    const advanced = ok('advance_week', { state })
    return {
      pending: advanced.state.events.pending,
      hash: ok('hash_state', { state: advanced.state }).hash
    }
  }
  assert.deepEqual(run(), run())
})

test('事件快照：选项效果冻结在 pending，JSON 往返后仍按触发时效果结算', () => {
  let state = twoProjectsNearDeadline()
  state = ok('advance_week', { state }).state
  const event = state.events.pending.find((entry) => entry.work_id === 'work_a')
  assert.equal(event.name, '作画进度落后')
  const option = event.options.find((entry) => entry.id === 'accept')
  assert.equal(option.effects.length, 1)
  // 模拟内容卡改版：把快照里的 -3 改成 -20。若 resolve 回查目录，仍会是 -3。
  option.effects[0].value = -20

  const loaded = JSON.parse(JSON.stringify(state))
  const resolved = ok('resolve_event', {
    state: loaded,
    work_id: 'work_a',
    event_id: 'schedule_slip',
    option_id: 'accept'
  }).state
  const quality = findItem(resolved, 'work_a', 'ep01.inbetween').quality
  assert.equal(quality.story, 30)

  // 存档往返后，未处理项目的 pending 仍保留完整效果载荷。
  assert.equal(resolved.events.pending.length, 1)
  const remaining = resolved.events.pending.find((entry) => entry.work_id === 'work_b')
  assert.notEqual(remaining, undefined)
  assert.ok(remaining.options.length > 0)
  assert.ok(remaining.options[0].effects.length > 0)
})

test('事件结算：选项 cost 与 funds 效果同周入账时账本 id 不冲突', () => {
  let state = twoProjectsNearDeadline()
  state = ok('advance_week', { state }).state
  const event = state.events.pending.find((entry) => entry.work_id === 'work_a')
  const option = event.options.find((entry) => entry.id === 'accept')
  // 内容卡允许 cost 与 funds 效果并存（#13 可写出「赔款 + 加急费」类选项），
  // 两条流水必须各有 id，否则 INV-02 判定状态非法、结算直接回滚。
  option.cost = 300
  option.effects.push({ scope: 'instant', target: 'funds', stage: '', value: -1000 })

  const before = ok('hash_state', { state: JSON.parse(JSON.stringify(state)) }).hash
  const resolved = ok('resolve_event', {
    state: JSON.parse(JSON.stringify(state)),
    work_id: 'work_a',
    event_id: 'schedule_slip',
    option_id: 'accept'
  }).state
  assert.notEqual(before, ok('hash_state', { state: resolved }).hash)

  const charged = resolved.finance.entries.filter((entry) => entry.category === 'events' && entry.memo === 'schedule_slip')
  assert.equal(charged.length, 2)
  assert.deepEqual(charged.map((entry) => entry.amount).sort((a, b) => a - b), [-1000, -300])
  assert.equal(new Set(charged.map((entry) => entry.id)).size, 2)
  // 事件支出不得让现金转负，也不得改到另一条 pending
  assert.ok(resolved.finance.balance >= 0)
  assert.equal(resolved.events.pending.length, 1)
})

// ---- M2 项目全链路 + M4 委员会/渠道结算 ----

function completeWork(state, workId, quality = 80, gatesOnly = false) {
  const work = state.works.find((entry) => entry.id === workId)
  // 质量与"谁做的"要一起伪造：Q_base 由贡献账本推导，不填账本的话 Q_item 恒为 0。
  const setQuality = (item) => {
    for (const dim of Object.keys(item.quality)) item.quality[dim] = quality
    item.in_house_points = item.work_total
    item.in_house_ability_centi_sum = item.work_total * quality * 100   // S_eff=quality → centi=quality×100
    item.external_points = 0
    item.external_quality_milli_sum = 0
    item.external_min_quality = 0
  }
  // 公共层现在参与全片质量（200‰），夹具也要给它质量，否则作品分被 0 拉低。
  if (!gatesOnly) {
    for (const item of work.common.items) setQuality(item)
  }
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) {
        if (item.is_gate) item.work_done = item.work_total
        if (!gatesOnly) setQuality(item)
      }
    }
  }
  return state
}

test('M2 立项：承制模式消费企划、合同预算入账、项目按蓝图实例化', () => {
  let state = ok('initialize', { seed: 7 }).state
  assert.equal(state.market.slots.length, 4)
  const before = state.finance.balance
  const started = startWork({ state, offer_id: 'offer_01', mode: 'contract' })
  state = started.state
  assert.equal(started.work_id, 'work_01')
  assert.equal(started.committee_id, null)
  assert.equal(state.market.slots.length, 3)
  assert.equal(state.works.length, 1)
  const work = state.works[0]
  assert.equal(work.mode, 'contract')
  assert.deepEqual(work.channels, ['domestic_streaming', 'tv'])
  assert.equal(work.offer.id, 'offer_01')
  assert.equal(work.deadline_week, 52)
  assert.equal(work.episodes.length, 10)
  assert.equal(work.common.items.length + work.episodes.reduce((sum, ep) => sum + ep.stages.reduce((n, st) => n + st.items.length, 0), 0), 135)
  assert.equal(state.finance.balance, before + 170000000)
  assert.equal(state.finance.entries.length, 1)
  assert.equal(state.finance.entries[0].category, 'contract_received')
  assert.equal(state.finance.opening_funds + state.finance.entries.reduce((sum, e) => sum + e.amount, 0), state.finance.balance)
})

test('M2 立项：委员会模式成立委员会、支付投资份额、成员渠道映射', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  const before = state.finance.balance
  const started = startWork({
    state,
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  state = started.state
  assert.equal(started.committee_id, 'committee_01')
  assert.equal(state.finance.balance, before)   // +170M 合同预算 -170M 投资
  assert.equal(state.finance.entries.length, 2)
  assert.equal(state.finance.entries[1].category, 'investment_paid')
  assert.equal(state.finance.entries[1].amount, -170000000)
  const committee = state.committees[0]
  assert.equal(committee.status, 'active')
  assert.equal(committee.members.length, 2)
  assert.deepEqual(committee.members.map((m) => m.channel).sort(), ['domestic_streaming', 'tv'])
  assert.equal(state.works[0].investment.percent, 50)

  // 已有电视台成员：默认获得播出曝光，不得再付费购买
  const blocked = call('buy_tv_service', { state, work_id: 'work_01' })
  assert.equal(blocked.error.code, 'MODE_NOT_ALLOWED')

  // 无电视台成员：玩家按投资比例承担电视服务总费用
  state = addIdleSupervisor(state)
  const second = startWork({
    state,
    offer_id: 'offer_02',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_stream', 'partner_pub']
  })
  assert.equal(second.state.finance.balance, before)
  const withTv = ok('buy_tv_service', { state: second.state, work_id: second.work_id })
  assert.equal(withTv.paid, 300000)   // 60 万 × 50%
  assert.equal(withTv.state.finance.balance, before - 300000)
  assert.equal(withTv.state.works.find((w) => w.id === second.work_id).tv_service.multiplier, 1300)
  const secondDeadline = second.state.works.find((w) => w.id === second.work_id).deadline_week
  const extended = ok('request_extension', { state: withTv.state, work_id: second.work_id })
  assert.equal(extended.state.works.find((w) => w.id === second.work_id).deadline_week, secondDeadline + 4)
  assert.equal(extended.state.finance.balance, before - 550000)
  const twice = call('request_extension', { state: extended.state, work_id: second.work_id })
  assert.equal(twice.error.code, 'INVALID_PHASE')
})

test('D-07：延期原子同步本项目临时合同 end_week，失败不改写合同', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = addIdleSupervisor(state)
  const started = startWork({
    state,
    offer_id: 'offer_02',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_stream', 'partner_pub']
  })
  state = started.state
  const secondDeadline = state.works.find((work) => work.id === started.work_id).deadline_week
  const addTemporary = (sourceId, id, workId) => {
    const member = structuredClone(state.staff.find((entry) => entry.id === sourceId))
    member.id = id
    member.name = id
    forceTemporary(member)
    member.assignment_work_id = workId
    member.temporary_contract = { work_id: workId, start_week: 0, end_week: workId === started.work_id ? secondDeadline : 52 }
    state.staff.push(member)
  }
  addTemporary('staff_ka', 'temp_ka_02', started.work_id)
  addTemporary('staff_post', 'temp_post_02', started.work_id)
  addTemporary('staff_anim', 'temp_anim_01', 'work_01')

  const poor = structuredClone(state)
  const balance = poor.finance.balance
  poor.finance.entries.push({
    id: 'manual.cash.drain', week: 0, work_id: null, category: 'production', amount: -balance, memo: 'fixture'
  })
  poor.finance.balance = 0
  const before = ok('hash_state', { state: poor }).hash
  const failed = call('request_extension', { state: poor, work_id: started.work_id })
  assert.equal(failed.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in failed, false)
  assert.equal(ok('hash_state', { state: poor }).hash, before)

  const extended = ok('request_extension', { state, work_id: started.work_id })
  assert.equal(extended.state.works.find((work) => work.id === started.work_id).deadline_week, secondDeadline + 4)
  assert.equal(extended.state.staff.find((member) => member.id === 'temp_ka_02').temporary_contract.end_week, secondDeadline + 4)
  assert.equal(extended.state.staff.find((member) => member.id === 'temp_post_02').temporary_contract.end_week, secondDeadline + 4)
  assert.equal(extended.state.staff.find((member) => member.id === 'temp_anim_01').temporary_contract.end_week, 52)
})

test('M2 交付：门槛未达拒绝；达标后结算、归档、清归属、移除项目', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  const early = call('deliver_work', { state, work_id: 'work_01' })
  assert.equal(early.error.code, 'GATE_UNMET')
  assert.equal(early.error.items.length, 10)

  state = completeWork(state, 'work_01', 70)
  // 让团队快照有内容：真实流程里由周结算写入 contributors。
  const firstCommon = state.works[0].common.items[0]
  firstCommon.work_done = firstCommon.work_total
  firstCommon.contributors = ['staff_dir']
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.equal(delivered.report.rating, 'B')
  // 承制只拿 BD/DVD，BD 收入未达合同预算，不触发成功奖励
  assert.equal(delivered.report.success_reward, 0)
  assert.ok(delivered.report.bd_gross > 0)
  assert.equal(delivered.report.bd_revenue, Math.floor(delivered.report.bd_gross / 2))
  assert.equal(delivered.report.commercial_revenue, delivered.report.bd_gross)
  assert.equal(delivered.state.archive.works.length, 1)
  assert.equal(delivered.state.works.length, 0)
  assert.equal(delivered.state.staff.find((s) => s.id === 'staff_dir').assignment_work_id, null)
  // DEC-REP-001 候选基准：B 级标准 TV +2,400（初始 100），见 #60 声望标定。
  assert.equal(delivered.state.company.reputation, 2500)
  assert.equal(delivered.state.finance.balance, 180600000 + delivered.report.bd_revenue)
  const record = delivered.state.archive.works[0]
  assert.equal(record.id, 'work_01')
  assert.equal(record.mode, 'contract')
  assert.equal(record.finance_summary.contract_received, 170000000)
  assert.equal(record.finance_summary.success_reward, 0)
  assert.equal(record.finance_summary.bd_revenue, delivered.report.bd_revenue)
  assert.equal(record.finance_summary.commercial_share, delivered.report.bd_revenue)
  assert.equal(record.channel_breakdown.reduce((sum, line) => sum + line.revenue, 0), record.commercial_revenue)
  assert.equal(record.channel_breakdown.reduce((sum, line) => sum + line.company_received, 0), record.finance_summary.commercial_share)
  assert.equal(record.team.length, 1)
  assert.equal(delivered.state.finance.opening_funds + delivered.state.finance.entries.reduce((sum, e) => sum + e.amount, 0), delivered.state.finance.balance)
})

// #51 手算对账 fixture：现金恒等式的期望值全部来自这份人工推演表，测试只负责驱动真实 WASM。
const financeFixture = JSON.parse(readFileSync('docs/fixtures/v4_finance_cases.json', 'utf8'))
const financeCases = new Map(financeFixture.cases.map((entry) => [entry.id, entry]))
const financeLedgerBalance = (state) => state.finance.opening_funds
  + state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0)

function contractDeliverableState() {
  let state = startWork({ state: ok('initialize', { seed: 7 }).state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  state = completeWork(state, 'work_01', 70)
  const item = state.works[0].common.items[0]
  item.work_done = item.work_total
  item.contributors = ['staff_dir']
  return state
}

// 承制成功奖励需要 BD 收入达到契约预算：把预算对齐 BD 收入，并同步立项流水，
// 保证 INV-16/INV-22 的现金口径不被 fixture 破坏。
function successRewardDelivery() {
  const probe = ok('deliver_work', { state: contractDeliverableState(), work_id: 'work_01' })
  assert.ok(probe.report.bd_revenue > 0, 'BD 收入为正才能构造达标预算')
  const state = contractDeliverableState()
  state.works[0].offer.contract_budget = probe.report.bd_revenue
  state.finance.entries.find((entry) => entry.category === 'contract_received').amount = probe.report.bd_revenue
  state.finance.balance = financeLedgerBalance(state)
  const rewardPermille = financeFixture.constants.success_reward_permille
  return {
    probe,
    reward: Math.floor(probe.report.bd_revenue * rewardPermille / 1000),
    delivered: ok('deliver_work', { state, work_id: 'work_01' })
  }
}

test('#51 承制成功奖励：真实 WASM 只在 BD 收入达预算时写入 success_reward_received 流水', () => {
  const { probe, delivered, reward } = successRewardDelivery()
  assert.ok(reward > 0)
  assert.equal(delivered.report.success_reward, reward)
  const rewardEntry = delivered.state.finance.entries.find((entry) => entry.category === 'success_reward_received')
  assert.ok(rewardEntry, '成功奖励必须有一条现金流水')
  assert.match(rewardEntry.id, /^w\d+\.reward\.work_01$/)
  assert.equal(rewardEntry.amount, reward)
  assert.equal(rewardEntry.work_id, 'work_01')
  assert.equal(rewardEntry.counterparty, null)
  assert.equal(delivered.state.finance.entries.filter((entry) => entry.category === 'success_reward_received').length, 1,
    '同一笔奖励不得重复入账（DA §7.5 不变式 2/5）')
  const record = delivered.state.archive.works[0]
  assert.equal(record.finance_summary.success_reward, reward)
  assert.equal(record.finance_summary.contract_received, probe.report.bd_revenue)
  assert.equal(record.finance_summary.profit,
    record.finance_summary.contract_received - record.finance_summary.contract_refund
    + record.finance_summary.commercial_share + record.finance_summary.success_reward
    - record.finance_summary.investment_paid - record.finance_summary.total_costs)
  assert.equal(financeLedgerBalance(delivered.state), delivered.state.finance.balance)
})

test('M4 交付：委员会按投资比例分账、关闭委员会并沉淀伙伴关系', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({
    state,
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  state = completeWork(state, 'work_01', 80)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const report = delivered.report
  // 委员会只对扣除代理费后的净商业池按比例分账；BD 始终归公司，不进池。
  assert.equal(report.commercial_share + report.investor_share, report.committee_pool)
  assert.ok(Math.abs(report.commercial_share - report.committee_pool / 2) <= 0.5)
  assert.ok(report.bd_revenue > 0)
  assert.equal(report.company_received, report.bd_revenue + report.commercial_share)
  assert.equal(report.success_reward, 0)
  const poolLines = report.channels.filter((line) => line.owner === 'committee_pool')
  const bdLines = report.channels.filter((line) => line.owner === 'company')
  assert.equal(poolLines.reduce((sum, line) => sum + line.net, 0), report.committee_pool)
  assert.equal(bdLines.reduce((sum, line) => sum + line.net, 0), report.bd_revenue)
  for (const line of report.channels) {
    const expectedNet = line.window === 'bd_dvd'
      ? Math.floor(line.gross / 2)
      : Math.floor(line.gross * (1000 - line.agency_fee_permille) / 1000)
    assert.equal(line.net, expectedNet)
  }
  assert.equal(report.channels.length, 3)   // 国内配信 / 电视 / BD
  assert.equal(delivered.state.committees[0].status, 'closed')
  assert.equal(delivered.state.committees[0].closed_week, 0)
  for (const id of ['partner_tv', 'partner_stream']) {
    const partner = delivered.state.partners.find((p) => p.id === id)
    assert.equal(partner.relationship, 52)
    assert.equal(partner.history.length, 1)
    assert.equal(partner.history[0].delta, 2)
  }
  assert.equal(delivered.state.partners.find((p) => p.id === 'partner_pub').relationship, 50)
  const record = delivered.state.archive.works[0]
  assert.equal(record.mode, 'committee')
  assert.equal(record.investment_percent, 50)
  assert.equal(record.finance_summary.commercial_share, report.commercial_share + report.bd_revenue)
  assert.equal(record.finance_summary.bd_revenue, report.bd_revenue)
  assert.equal(record.channel_breakdown.reduce((sum, line) => sum + line.revenue, 0), record.commercial_revenue)
  assert.equal(record.channel_breakdown.reduce((sum, line) => sum + line.company_received, 0), record.finance_summary.commercial_share)
})

function injectedEvent(workId) {
  return {
    event_id: 'schedule_slip',
    name: '作画进度落后',
    work_id: workId,
    triggered_week: 0,
    expires_week: null,
    cooldown_weeks: 4,
    once_per_project: false,
    viewed: false,
    options: [{
      id: 'accept',
      label: '维持原计划',
      kind: 'abandon',
      risk_hint: '',
      cost: 0,
      effects: [{ scope: 'stage', target: 'quality', stage: 'animation', value: -3 }]
    }]
  }
}

test('DEC-EVENT-001：待处理事件阻止交付与关闭，跨项目事件不被清理', () => {
  let state = twoProjectsNearDeadline()
  state.events.pending.push(injectedEvent('work_a'), injectedEvent('work_b'))
  const prepared = completeWork(JSON.parse(JSON.stringify(state)), 'work_a', 70)

  const blocked = call('deliver_work', { state: prepared, work_id: 'work_a' })
  assert.equal(blocked.error.code, 'INVALID_PHASE')
  assert.equal(prepared.events.pending.length, 2)
  assert.equal(call('end_company', { state: prepared }).error.code, 'INVALID_PHASE')

  const afterA = ok('resolve_event', {
    state: prepared,
    work_id: 'work_a',
    event_id: 'schedule_slip',
    option_id: 'accept'
  }).state
  assert.equal(afterA.events.pending.length, 1)

  const delivered = ok('deliver_work', { state: afterA, work_id: 'work_a' })
  assert.equal(delivered.state.events.pending.length, 1)
  assert.equal(delivered.state.events.pending[0].work_id, 'work_b')
  assert.deepEqual(delivered.state.works.map((work) => work.id), ['work_b'])
})

function setProjectProgress(state, workId, done) {
  let remaining = done
  for (const item of allItems(state, workId)) {
    const amount = Math.min(item.work_total, remaining)
    item.work_done = amount
    remaining -= amount
  }
  assert.equal(remaining, 0)
  return state
}

test('DEC-PROJECT-001：中止 50% 收 15% 违约金、顶格声望重罚并归档', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  const items = allItems(state, 'work_01')
  if (items.reduce((sum, item) => sum + item.work_total, 0) % 2 !== 0) items[0].work_total += 1
  const total = items.reduce((sum, item) => sum + item.work_total, 0)
  state = setProjectProgress(state, 'work_01', total / 2)
  const balance = state.finance.balance
  const expectedPenalty = state.works[0].offer.contract_budget * 150 / 1000
  const result = ok('abort_work', { state, work_id: 'work_01' })

  assert.equal(result.report.penalty, expectedPenalty)
  assert.equal(result.report.contract_refund, 0)
  assert.equal(result.state.finance.balance, balance - expectedPenalty)
  assert.equal(result.state.company.reputation, 0)
  assert.equal(result.state.works.length, 0)
  assert.equal(result.state.staff.find((member) => member.id === 'staff_dir').assignment_work_id, null)
  const record = result.state.archive.works[0]
  assert.equal(record.status, 'ABORTED')
  assert.equal(record.end_reason, 'aborted')
  assert.equal(record.aborted_week, record.end_week)
  assert.equal(record.penalty_paid, expectedPenalty)
  assert.equal(record.finance_summary.contract_refund, 0)
  assert.equal(record.commercial_revenue, 0)
  assert.equal(result.state.archive.series.length, 0)
  assert.equal(result.state.finance.entries.find((entry) => entry.category === 'contract_refund'), undefined)
})

test('DEC-PROJECT-001：超过 50% 按未完成进度退款且不收违约金', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  const total = allItems(state, 'work_01').reduce((sum, item) => sum + item.work_total, 0)
  state = setProjectProgress(state, 'work_01', Math.floor(total / 2) + 1)
  const balance = state.finance.balance
  const expectedRefund = Math.floor(state.works[0].offer.contract_budget * (total - Math.floor(total / 2) - 1) / total)
  const result = ok('abort_work', { state, work_id: 'work_01' })

  assert.equal(result.report.penalty, 0)
  assert.equal(result.report.contract_refund, expectedRefund)
  assert.equal(result.state.finance.balance, balance - expectedRefund,
    '退款必须减少现金（#227 F-1 裁决方案②）')
  assert.equal(result.state.archive.works[0].finance_summary.contract_refund, expectedRefund)
  assert.equal(result.state.finance.entries.find((entry) => entry.category === 'contract_refund').amount, -expectedRefund,
    '退款必须按现金流出入账（#227 F-1 裁决方案②）')
})

test('DEC-PROJECT-001：委员会中止只核销沉没成本并零增量关闭合作', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({
    state, offer_id: 'offer_02', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_stream']
  }).state
  const investment = state.works[0].investment.paid
  const balance = state.finance.balance
  const relationship = state.partners.find((partner) => partner.id === 'partner_stream').relationship
  const result = ok('abort_work', { state, work_id: 'work_01' })

  assert.equal(result.report.penalty, 0)
  assert.equal(result.report.contract_refund, 0)
  assert.equal(result.state.finance.balance, balance)
  assert.equal(result.state.archive.works[0].finance_summary.investment_paid, investment)
  assert.equal(result.state.committees[0].status, 'closed')
  const partner = result.state.partners.find((entry) => entry.id === 'partner_stream')
  assert.equal(partner.relationship, relationship)
  assert.equal(partner.history.at(-1).delta, 0)
})

test('INV-01：临时员工周薪与签约费必须按 DEC-STAFF-009 公式推导', () => {
  const base = ok('initialize', { seed: 42 }).state
  const index = base.temporary_candidates.findIndex((candidate) => candidate.origin === 'temporary')
  const card = structuredClone(base.temporary_candidates[index].staff)
  base.temporary_candidates.splice(index, 1)
  base.staff.push(card)

  const cheap = structuredClone(base)
  cheap.staff.at(-1).weekly_salary = 1000
  assert.equal(call('advance_week', { state: cheap }).error?.code, 'INVALID_STATE', '低价临时工必须被拒绝')

  const badSigning = structuredClone(base)
  badSigning.staff.at(-1).signing_fee = 1
  assert.equal(call('advance_week', { state: badSigning }).error?.code, 'INVALID_STATE')

  const badRole = structuredClone(base)
  badRole.staff.at(-1).role = 'key_animator'
  assert.equal(call('advance_week', { state: badRole }).error?.code, 'INVALID_STATE', '临时员工职业必须是八职业之一')
})

test('DEC-STAFF-008：核心审美奖励按 min(S_sup,Q_item) 计算，Q_final 上限 105', () => {
  const deliver = ({ markCore, supervisor }) => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
    if (supervisor) {
      const director = state.staff.find((member) => member.id === 'staff_dir')
      for (const ability of Object.keys(director.abilities)) {
        director.abilities[ability] = supervisor
        director.potential[ability] = supervisor
      }
    }
    for (const item of allItems(state, 'work_01')) item.core_aesthetic = markCore
    state = completeWork(state, 'work_01', 100)
    const firstCommon = state.works[0].common.items[0]
    firstCommon.work_done = firstCommon.work_total
    firstCommon.contributors = ['staff_dir']
    return ok('deliver_work', { state, work_id: 'work_01' })
  }

  // 监督 S_sup=100、Q_item=100 → bonus = 5×(100−70)/30 封顶 5 分 → Q_final 105
  const strong = deliver({ markCore: true, supervisor: 100 })
  assert.equal(strong.report.q_final, 105)
  assert.equal(strong.report.quality_score, 105, '展示分与 Q_final 一致，上限 105')
  // Q_final=105 对接 quality_factor(105)=1040‰，并已在归档校验里放行
  assert.ok(strong.state.archive.works[0].channel_breakdown
    .some((line) => line.quality_factor === 1040), JSON.stringify(strong.state.archive.works[0].channel_breakdown))

  // 监督 S_sup=60 ≤ 70 → 不触发奖励
  const weak = deliver({ markCore: true, supervisor: 60 })
  assert.equal(weak.report.q_final, 100)

  // 没有核心审美工序标记 → 即使监督很强也不加成
  const noCore = deliver({ markCore: false, supervisor: 100 })
  assert.equal(noCore.report.q_final, 100)
})

test('DEC-STAFF-008 四段修型：Q_base→Q_sup→Q_cap→Q_ext_cap 取最小', () => {
  const build = ({ supervisor, inHouseQuality, externalQuality = 0, externalPoints = 0 }) => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
    const director = state.staff.find((member) => member.id === 'staff_dir')
    for (const ability of Object.keys(director.abilities)) {
      director.abilities[ability] = supervisor
      director.potential[ability] = supervisor
    }
    for (const item of allItems(state, 'work_01')) {
      for (const dim of Object.keys(item.quality)) item.quality[dim] = 0
      if (item.is_gate) item.work_done = item.work_total
      item.in_house_points = externalPoints > 0 ? 0 : item.work_total
      item.in_house_ability_centi_sum = externalPoints > 0 ? 0 : item.work_total * inHouseQuality * 100
      item.external_points = externalPoints > 0 ? externalPoints : 0
      item.external_quality_milli_sum = externalPoints > 0 ? externalPoints * externalQuality * 1000 : 0
      item.external_min_quality = externalPoints > 0 ? externalQuality : 0
    }
    const firstCommon = state.works[0].common.items[0]
    firstCommon.work_done = firstCommon.work_total
    firstCommon.contributors = ['staff_dir']
    return ok('deliver_work', { state, work_id: 'work_01' })
  }

  // 社内 60 分 + 强监督 100：Q_sup = 60 + 35%×(100−60) = 74，Q_cap = min(100, 86)+8 → 94 → 取 74
  const strong = build({ supervisor: 100, inHouseQuality: 60 })
  assert.equal(strong.report.q_final, 74)
  assert.equal(strong.report.rating, 'B')

  // 弱监督 60：Q_sup = 60，Q_cap = 60+8 → 68 → 取 60
  const weak = build({ supervisor: 60, inHouseQuality: 60 })
  assert.equal(weak.report.q_final, 60)
  assert.equal(weak.report.rating, 'C')

  // 全外包、供应商 50 分、强监督 100：Q_ext_cap = 50 + 25%×50 + 0 = 62.5 → 被木桶压到 62
  const outsourced = build({ supervisor: 100, inHouseQuality: 0, externalQuality: 50, externalPoints: 100 })
  assert.equal(outsourced.report.q_final, 62, '协力木桶必须压住监督修型后的 67.5')

  // DEC-QUALITY-002：临时员工进协力桶，不进 Q_inhouse。
  // 同样 48 分、同样点位，核心员工做 = 66（Q_sup 抬升且不走木桶）；
  // 临时工做 = 61（Q_inhouse 记 0 → 上限用 Q_base，且协力木桶 100% 生效）。
  const core48 = build({ supervisor: 100, inHouseQuality: 48 })
  assert.equal(core48.report.q_final, 66)
  const temp48 = build({ supervisor: 100, inHouseQuality: 0, externalQuality: 48, externalPoints: 100 })
  assert.equal(temp48.report.q_final, 61)
})

test('DEC-STAFF-008：Q_final 的 C++ 实现与 TS Oracle 逐位一致', () => {
  const build = () => {
    let state = funded(ok('initialize', { seed: 11 }).state)
    state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
    const director = state.staff.find((member) => member.id === 'staff_dir')
    director.abilities.direction = 88
    director.abilities.coordination = 74
    const items = allItems(state, 'work_01')
    items.forEach((item, index) => {
      const points = 40 + (index * 7) % 60
      const ability = 55 + (index * 11) % 40
      item.work_done = item.work_total
      item.in_house_points = points
      item.in_house_ability_centi_sum = points * ability * 100
      if (index % 5 === 0) {   // 每五个工作项掺一份外包，覆盖 Q_ext_cap 分支
        const supplierQuality = 50 + index % 30
        item.external_points = 25
        item.external_quality_milli_sum = 25 * supplierQuality * 1000
        item.external_min_quality = supplierQuality
      }
      item.core_aesthetic = index % 3 === 0
      if (index % 4 === 0) item.polish_recovery_milli = 1200 + index
      if (index % 7 === 0) item.polish_quality_milli = 900
    })
    return state
  }

  const state = build()
  const expectedMilli = finalQualityMilli(state.works[0], state.staff.find((m) => m.id === 'staff_dir'))
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.ok(expectedMilli > 0 && expectedMilli <= 105000, `oracle 应给出有效分：${expectedMilli}`)
  assert.equal(delivered.report.q_final_milli, expectedMilli, 'C++ 与 Oracle 必须逐位一致（milli 精度）')
  assert.equal(delivered.report.q_final, Math.floor(expectedMilli / 1000))
})

test('DEC-QUALITY-001：Q_min 未达标按 2%/分扣罚、扣声望与委员会好感', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({
    state, offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  state = completeWork(state, 'work_01', 40)   // 六维质量统一 40，低于 Q_min 65
  const reputationBefore = state.company.reputation
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const settlement = delivered.report
  assert.equal(settlement.q_min, 65)
  assert.ok(settlement.quality_score < 65)
  const expected = Math.floor(170000000 * Math.min(300, (65 - settlement.quality_score) * 20) / 1000)
  assert.equal(settlement.quality_gap, 65 - settlement.quality_score)
  assert.equal(settlement.quality_penalty, expected)
  assert.equal(settlement.penalty, expected, '未强制交付时不该有完成度扣罚')
  assert.equal(delivered.state.archive.works[0].finance_summary.penalty, expected)
  // 声望：评级扣分 + Q_min 缺省 5 点
  const qualityLog = delivered.state.company.reputation_log.find((entry) => entry.reason.includes('Q_min'))
  assert.ok(qualityLog, '应写一条 Q_min 声望记录')
  assert.equal(qualityLog.delta, -5)
  assert.ok(delivered.state.company.reputation < reputationBefore)
  // 委员会：Q_min 未达标额外 -2；评级由 Q_final 决定（监督修型后到 C，评级本身 0）
  const partner = delivered.state.partners.find((entry) => entry.id === 'partner_tv')
  assert.equal(partner.history.at(-1).delta, -4)
})

test('DEC-QUALITY-001：质量达标时不产生质量扣罚', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 90)
  const firstCommon = state.works[0].common.items[0]
  firstCommon.work_done = firstCommon.work_total
  firstCommon.contributors = ['staff_dir']
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.equal(delivered.report.q_min, 65)
  assert.ok(delivered.report.quality_score >= 65)
  assert.equal(delivered.report.quality_penalty, 0)
  assert.equal(delivered.report.penalty, 0)
})

test('DEC-PROJECT-001：中止解绑临时员工、释放外包产能并保留团队履历', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  const temporary = forceTemporary(state.staff.find((member) => member.id === 'staff_ka'))
  temporary.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: state.works[0].deadline_week }
  temporary.assignment_work_id = 'work_01'
  state = assign(state, 'staff_ka')
  const item = allItems(state, 'work_01').find((entry) =>
    !entry.id.includes('.common.') && !entry.is_gate && entry.outsourceable)
  const episode = state.works[0].episodes.find((entry) =>
    entry.stages.some((stage) => stage.items.some((candidate) => candidate.id === item.id)))
  item.work_done = 1
  item.contributors.push('staff_ka')
  state.suppliers = [{
    id: 'supplier_abort', name: '中止协力供应商', specialties: [item.ability], capacity_per_week: 10,
    quality: 70, speed: 60, price_per_unit: 40, reliability: 80, unlocked_week: 0
  }]
  state.contracts.push({
    id: 'outsource_abort', supplier_id: 'supplier_abort', work_id: 'work_01', episode_id: episode.id, item_id: item.id,
    ability: item.ability, mode: 'normal', work_total: 10, work_done: 0, weekly_cap: 5,
    fee_total: 1000, fee_paid: 0, signed_week: 0, due_week: 2, status: 'active'
  })
  const result = ok('abort_work', { state, work_id: 'work_01' })
  assert.equal(result.state.staff.some((member) => member.id === 'staff_ka'), false)
  assert.equal(result.state.contracts.length, 0)
  assert.ok(result.state.archive.works[0].team.some((member) => member.id === 'staff_ka'))
})

test('DEC-PROJECT-001：中止负余额复用破产关闭且保持原子结算', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  const balance = state.finance.balance
  state.finance.entries.push({ id: 'manual.cash.drain', week: 0, work_id: null, category: 'production', amount: -balance, memo: 'fixture' })
  state.finance.balance = 0
  const result = ok('abort_work', { state, work_id: 'work_01' })
  assert.equal(result.report.company_end_reason, 'bankrupt')
  assert.equal(result.state.company.status, 'ended')
  assert.equal(result.state.company.end_reason, 'bankrupt')
  assert.equal(result.state.finance.balance, -(state.works[0].offer.contract_budget * 150 / 1000))
  assert.equal(result.state.archive.works.length, 1)
})

test('DEC-PROJECT-001：中止破产先结清其他项目 pending 再复用关闭路径', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_02', duration_weeks: 26 }).state
  state.events.pending.push(injectedEvent('work_02'))
  const balance = state.finance.balance
  state.finance.entries.push({ id: 'manual.cash.drain', week: 0, work_id: null, category: 'production', amount: -balance, memo: 'fixture' })
  state.finance.balance = 0

  const aborted = ok('abort_work', { state, work_id: 'work_01' })
  assert.equal(aborted.report.company_end_reason, 'bankrupt')
  assert.equal(aborted.state.company.status, 'closing')
  assert.equal(aborted.state.company.end_reason, 'bankrupt')
  assert.equal(aborted.state.events.pending.length, 0)
  assert.deepEqual(aborted.state.works.map((work) => [work.id, work.status]), [['work_02', 'delivering']])
  assert.equal(aborted.state.archive.works.length, 1)

  const finalizedDelivery = ok('finalize_delivery', { state: aborted.state, work_id: 'work_02' })
  assert.equal(finalizedDelivery.state.company.status, 'ended')
  assert.equal(finalizedDelivery.state.archive.works.length, 2)
  const finalizedCompany = ok('finalize_company', { state: finalizedDelivery.state })
  assert.equal(finalizedCompany.state.archive.company_result.reason, 'bankrupt')
})

test('DEC-PROJECT-001：pending 与非法阶段中止原子拒绝', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state.events.pending.push(injectedEvent('work_01'))
  const hash = ok('hash_state', { state }).hash
  assert.equal(call('abort_work', { state, work_id: 'work_01' }).error.code, 'INVALID_PHASE')
  assert.equal(ok('hash_state', { state }).hash, hash)
  assert.equal(state.archive.works.length, 0)
})

test('DEC-BD-001/COMM-002：电视倍率按成员/购买分档，BD 公司所得为毛收入 50%', () => {
  const withMember = (() => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = startWork({
      state, offer_id: 'offer_01', mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_tv', 'partner_stream']
    }).state
    state = completeWork(state, 'work_01', 70)
    return ok('deliver_work', { state, work_id: 'work_01' }).report
  })()
  const lineOf = (report, id) => report.channels.find((line) => line.window === id)
  assert.equal(lineOf(withMember, 'domestic_streaming').tv_multiplier, 1250)
  assert.equal(lineOf(withMember, 'bd_dvd').owner, 'company')
  assert.equal(lineOf(withMember, 'bd_dvd').net, Math.floor(lineOf(withMember, 'bd_dvd').gross / 2))

  const withoutPurchase = (() => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = startWork({
      state, offer_id: 'offer_02', mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_stream', 'partner_pub']
    }).state
    state = completeWork(state, 'work_01', 70)
    return ok('deliver_work', { state, work_id: 'work_01' }).report
  })()
  assert.equal(lineOf(withoutPurchase, 'domestic_streaming').tv_multiplier, 1000)
  assert.equal(lineOf(withoutPurchase, 'tv'), undefined)

  const withPurchase = (() => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = startWork({
      state, offer_id: 'offer_02', mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_stream', 'partner_pub']
    }).state
    state = ok('buy_tv_service', { state, work_id: 'work_01' }).state
    assert.ok(state.works[0].channels.includes('tv'))
    state = completeWork(state, 'work_01', 70)
    return ok('deliver_work', { state, work_id: 'work_01' }).report
  })()
  assert.equal(lineOf(withPurchase, 'domestic_streaming').tv_multiplier, 1300)
  assert.equal(lineOf(withPurchase, 'tv').agency_fee_permille, 0)
})

function completedChannelHistory(id, windows) {
  const dims = { story: 70, direction: 70, drawing: 70, animation: 70, art: 70, sound: 70 }
  const channelBreakdown = windows.map((window) => {
    const bd = window === 'bd_dvd'
    return {
      window, potential: 100, quality_factor: 760, heat_factor: 1000, reputation_factor: 800,
      tv_multiplier: 1000, agency_fee_permille: 0, gross: 100, net: bd ? 50 : 100,
      revenue: 100, company_received: bd ? 50 : 100, owner: bd ? 'company' : 'committee_pool'
    }
  })
  const commercialShare = channelBreakdown.reduce((sum, line) => sum + line.company_received, 0)
  return {
    id, ip_id: null, offer_id: `${id}_offer`, name: id, source: 'publisher', genre: 'sf', scale: 'tv',
    mode: 'committee', investment_percent: 100, start_week: 0, end_week: 0, end_reason: 'completed', status: 'DELIVERED',
    forced: false, gate_completion_permille: 1000, aborted_week: null, penalty_paid: 0,
    quality: { dims, mean: 70 }, quality_score: 70, rating: 'B',
    commercial_revenue: channelBreakdown.reduce((sum, line) => sum + line.revenue, 0),
    bd_gross: channelBreakdown.filter((line) => line.window === 'bd_dvd').reduce((sum, line) => sum + line.gross, 0),
    bd_revenue: channelBreakdown.filter((line) => line.window === 'bd_dvd').reduce((sum, line) => sum + line.net, 0),
    committee_pool: channelBreakdown.filter((line) => line.window !== 'bd_dvd').reduce((sum, line) => sum + line.net, 0),
    investor_share: 0, company_received: commercialShare,
    finance_summary: {
      contract_received: 0, contract_refund: 0, investment_paid: 0, commercial_share: commercialShare,
      bd_revenue: channelBreakdown.filter((line) => line.window === 'bd_dvd').reduce((sum, line) => sum + line.net, 0),
      success_reward: 0, penalty: 0, costs: {}, total_costs: 0, profit: commercialShare
    },
    channel_breakdown: channelBreakdown,
    episodes: [{ id: 'ep01', quality: { dims, mean: 70 } }],
    team: [{ id: 'staff_dir', name: '导演', role: 'director' }],
    outsourcing_summary: { contracts: 0, failed: 0, points: 0, spend: 0 }, rules_status: 'placeholder'
  }
}

test('DEC-COMM-001：外部代理按声望与同类渠道成功合作分档，低于门槛时关闭', () => {
  const deliverAt = (reputation, history = []) => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state.company.reputation = reputation
    state.archive.works = history
    state = startWork({
      state, offer_id: 'offer_02', mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_pub']
    }).state
    state = completeWork(state, 'work_01', 70)
    return ok('deliver_work', { state, work_id: 'work_01' }).report
  }
  const lineOf = (report, id) => report.channels.find((line) => line.window === id)

  assert.equal(lineOf(deliverAt(100), 'domestic_streaming').agency_fee_permille, 450)
  assert.equal(lineOf(deliverAt(190), 'domestic_streaming').agency_fee_permille, 400)
  assert.equal(lineOf(deliverAt(350), 'domestic_streaming').agency_fee_permille, 350)
  assert.equal(lineOf(deliverAt(99), 'domestic_streaming'), undefined)
})

test('DEC-COMM-001：代理合作次数按渠道独立累计，不跨渠道合并', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state.market.slots.find((offer) => offer.id === 'offer_02').channels_baseline.push('overseas')
  state.archive.works = [
    ...Array.from({ length: 3 }, (_, index) => completedChannelHistory(`history_domestic_${index}`, ['domestic_streaming'])),
    completedChannelHistory('history_overseas_0', ['overseas'])
  ]
  state = startWork({
    state, offer_id: 'offer_02', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_pub']
  }).state
  state = completeWork(state, 'work_01', 70)
  const report = ok('deliver_work', { state, work_id: 'work_01' }).report
  const lineOf = (id) => report.channels.find((line) => line.window === id)

  assert.equal(lineOf('domestic_streaming').agency_fee_permille, 400)
  assert.equal(lineOf('overseas').agency_fee_permille, 450)
  assert.equal(report.committee_pool, lineOf('domestic_streaming').net + lineOf('overseas').net)
})

test('DEC-COMM-002：无电视台成员但外部代理播出开放时使用 115% 普通曝光', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = startWork({
    state, offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_stream']
  }).state
  state = completeWork(state, 'work_01', 70)
  const report = ok('deliver_work', { state, work_id: 'work_01' }).report
  const lineOf = (id) => report.channels.find((line) => line.window === id)

  assert.equal(lineOf('tv').agency_fee_permille, 450)
  assert.equal(lineOf('domestic_streaming').tv_multiplier, 1150)
  assert.equal(lineOf('bd_dvd').tv_multiplier, 1150)
})

test('DEC-COMM-003：非整除净池分配尚未冻结时原子拒绝，不静默舍入', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state.company.reputation = 100
  state = startWork({
    state, offer_id: 'offer_02', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_pub']
  }).state
  state = completeWork(state, 'work_01', 70)

  const preview = ok('deliver_work', { state: structuredClone(state), work_id: 'work_01' }).report
  const line = preview.channels.find((entry) => entry.window === 'domestic_streaming')
  const factors = [line.quality_factor, line.heat_factor, line.reputation_factor, line.tv_multiplier]
  const netAt = (potential) => {
    let gross = potential
    for (const factor of factors) gross = Math.floor(gross * factor / 1000)
    return Math.floor(gross * (1000 - line.agency_fee_permille) / 1000)
  }
  const potential = Array.from({ length: 1000 }, (_, index) => line.potential + index + 1)
    .find((candidate) => netAt(candidate) % 2 === 1)
  assert.equal(potential === undefined, false)
  state.works[0].offer.channel_potentials.domestic_streaming = potential

  const beforeHash = ok('hash_state', { state }).hash
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const report = delivered.report
  assert.equal(report.commercial_share + report.investor_share, report.committee_pool)
  assert.ok(Math.abs(report.commercial_share - report.committee_pool / 2) <= 0.5)
  const record = delivered.state.archive.works[0]
  assert.equal(record.investor_share, report.investor_share)
  assert.equal(record.finance_summary.commercial_share, report.commercial_share + report.bd_revenue)
  assert.equal(record.channel_breakdown.reduce((sum, entry) => sum + entry.company_received, 0), record.finance_summary.commercial_share)
  assert.equal(delivered.state.finance.opening_funds + delivered.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0), delivered.state.finance.balance)
  assert.notEqual(ok('hash_state', { state: delivered.state }).hash, beforeHash)
})

test('DEC-COMM-006：50% 奇数池余数按稳定字典序归其余成员合计', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state.company.reputation = 100
  state = startWork({
    state, offer_id: 'offer_02', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_pub']
  }).state
  state = completeWork(state, 'work_01', 70)

  const preview = ok('deliver_work', { state: structuredClone(state), work_id: 'work_01' }).report
  const line = preview.channels.find((entry) => entry.window === 'domestic_streaming')
  const factors = [line.quality_factor, line.heat_factor, line.reputation_factor, line.tv_multiplier]
  const netAt = (potential) => {
    let gross = potential
    for (const factor of factors) gross = Math.floor(gross * factor / 1000)
    return Math.floor(gross * (1000 - line.agency_fee_permille) / 1000)
  }
  const potential = Array.from({ length: 1000 }, (_, index) => line.potential + index + 1)
    .find((candidate) => netAt(candidate) % 2 === 1)
  state.works[0].offer.channel_potentials.domestic_streaming = potential
  state.works[0].offer.channel_potentials.bd_dvd = 0

  const report = ok('deliver_work', { state, work_id: 'work_01' }).report
  assert.equal(report.committee_pool % 2, 1)
  assert.equal(report.commercial_share, Math.floor(report.committee_pool / 2))
  assert.equal(report.investor_share, Math.ceil(report.committee_pool / 2))
})

test('DEC-COMM-006：极小净池按渠道净额上限拆分公司所得', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state.company.reputation = 0
  const windows = ['domestic_streaming', 'overseas', 'merchandise', 'music']
  state.partners = windows.map((channel, index) => ({
    ...state.partners[0], id: `partner_tiny_${index}`, channels: [channel]
  }))
  state = startWork({
    state, offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: windows.map((_, index) => `partner_tiny_${index}`)
  }).state
  for (const window of ['tv', 'bd_dvd']) state.works[0].offer.channel_potentials[window] = 0
  for (const window of windows) state.works[0].offer.channel_potentials[window] = 2
  completeWork(state, 'work_01', 100)

  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const report = delivered.report
  const lines = report.channels.filter((entry) => entry.window !== 'bd_dvd')
  assert.equal(lines.length, 4)
  assert.ok(lines.every((entry) => entry.net === 1), JSON.stringify(lines))
  assert.equal(report.committee_pool, 4)
  assert.equal(report.commercial_share, 2)
  assert.ok(lines.every((entry) => entry.company_received >= 0 && entry.company_received <= entry.net))
  assert.equal(lines.reduce((sum, entry) => sum + entry.company_received, 0), report.commercial_share)
  assert.equal(delivered.state.archive.works[0].channel_breakdown
    .reduce((sum, entry) => sum + entry.company_received, 0), report.commercial_share)
})

test('DEC-PLAN-001：原创草稿走独立准入，不复用普通企划声望/履历守卫', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  const base = JSON.parse(JSON.stringify(state.market.slots[0]))
  state.market.custom_offer = {
    ...base,
    id: 'custom_01',
    name: '自制企划',
    origin: 'custom',
    allowed_modes: ['committee'],
    draft_status: 'valid',
    min_reputation: 999,
    required_works: ['work_missing']
  }
  const missing = JSON.parse(JSON.stringify(state))
  missing.market.custom_offer = null
  const blocked = call('start_work', {
    state: missing, offer_id: 'custom_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_stream']
  })
  assert.equal(blocked.error.code, 'NOT_FOUND')

  const expired = JSON.parse(JSON.stringify(state))
  expired.market.custom_offer.draft_status = 'expired'
  const invalid = call('start_work', {
    state: expired, offer_id: 'custom_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_stream']
  })
  assert.equal(invalid.error.code, 'INVALID_PHASE')

  const started = startWork({
    state, offer_id: 'custom_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_stream']
  })
  assert.equal(started.state.market.custom_offer, null)
  assert.equal(started.state.works[0].offer.origin, 'custom')
})

test('M0 命令 12-14：原创草稿创建、提案采纳/拒绝', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  const request = { state, name: '自制短篇', source: 'original', scale: 'tv', style: 'normal' }
  // 声望不足只挡草稿创建，不检查全部投资资金
  assert.equal(call('create_custom_offer', request).error.code, 'INVALID_INPUT')

  state.company.reputation = 150
  request.state = state
  const created = ok('create_custom_offer', request)
  assert.equal(created.offer_id, 'custom_01')
  assert.equal(created.state.finance.entries.length, 0)
  assert.equal(created.state.finance.balance, state.finance.balance)
  assert.equal(created.state.market.custom_offer.draft_status, 'valid')
  assert.equal(created.state.market.custom_offer.development_fee, 0)
  assert.equal(created.state.market.custom_offer.rules_status, 'placeholder')
  assert.deepEqual(created.state.market.custom_offer.committee_candidates, ['partner_tv', 'partner_stream', 'partner_pub'])
  assert.deepEqual({
    audience_base: created.state.market.custom_offer.audience_base,
    commercial_potential: created.state.market.custom_offer.commercial_potential,
    expires_week: created.state.market.custom_offer.expires_week,
    locked_until: created.state.market.custom_offer.locked_until,
    lock_used: created.state.market.custom_offer.lock_used,
    deposit_paid: created.state.market.custom_offer.deposit_paid,
  }, { audience_base: 0, commercial_potential: 0, expires_week: 520, locked_until: null, lock_used: false, deposit_paid: 0 })
  assert.equal(call('create_custom_offer', { state: created.state, ...request, state: created.state }).error.code, 'INVALID_PHASE')

  const started = startWork({
    state: created.state,
    offer_id: created.offer_id,
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_stream']
  })
  assert.equal(started.state.market.custom_offer, null)
  assert.equal(started.state.works[0].offer.origin, 'custom')
  const activeDuplicate = ok('create_custom_offer', { state: started.state, name: '并行原创', source: 'original', scale: 'tv', style: 'normal' })
  assert.equal(activeDuplicate.offer_id, 'custom_02')

  let lifetime = created.state
  lifetime.finance.opening_funds += 5_000_000
  lifetime.finance.balance += 5_000_000
  lifetime = startWork({
    state: created.state, offer_id: created.offer_id, mode: 'committee', percent: 100,
    committee_partner_ids: ['partner_stream']
  }).state
  lifetime = completeWork(lifetime, 'work_01', 80)
  lifetime = ok('deliver_work', { state: lifetime, work_id: 'work_01' }).state
  assert.equal(lifetime.archive.works[0].offer_id, 'custom_01')
  const afterArchive = ok('create_custom_offer', { state: lifetime, name: '归档后原创', source: 'original', scale: 'tv', style: 'normal' })
  assert.equal(afterArchive.offer_id, 'custom_02')

  let withProposal = ok('initialize', { seed: 7 }).state
  withProposal.market.proposal = { ...withProposal.market.slots[0], id: 'proposal_01' }
  const adopted = ok('adopt_proposal', { state: withProposal })
  assert.equal(adopted.state.market.custom_offer.id, 'proposal_01')
  assert.equal(adopted.state.market.proposal, null)
  assert.equal(call('adopt_proposal', { state: adopted.state }).error.code, 'NOT_FOUND')

  const rejected = ok('reject_proposal', { state: withProposal })
  assert.equal(rejected.state.market.proposal, null)
  assert.equal(call('adopt_proposal', { state: rejected.state }).error.code, 'NOT_FOUND')
})

// ---- 裁决二（issue #235）：员工原创提案与市场 Offer 按项目来源分轨 ----

function staffProposalState(seed = 7, weeks = 2) {
  let state = funded(ok('initialize', { seed }).state)
  state.company.reputation = 200   // 高于原创草稿门槛 kDraftMinReputation=120（DEC-PLAN-001）
  for (let week = 0; week < weeks; week += 1) {
    state.events.pending = []   // 本组用例测提案通道，不是事件仲裁
    state = ok('advance_week', { state }).state
  }
  return state
}

test('裁决二：员工原创提案按坐标确定性出现，且不占市场四槽', () => {
  const state = staffProposalState()
  const proposal = state.market.staff_proposal
  assert.ok(proposal && typeof proposal === 'object', '两周后应有一条员工原创提案')
  assert.equal(proposal.source, 'original', '提案通道只接受原创来源')
  assert.ok(originalCardIds.has(proposal.card_id), `提案卡必须在可提案目录里: ${proposal.card_id}`)
  assert.equal(state.staff.some((member) => member.id === proposal.proposed_by && member.employment === 'core'), true,
    '提案人必须是在册核心员工')
  assert.equal(proposal.expires_week, proposal.proposed_week + 4, '提案窗口 [M7_TEMP] 4 周')
  // 裁决二：原创企划卡不进四个市场 Offer 槽位。
  assert.equal(state.market.slots.length, 4)
  assert.deepEqual(state.market.slots.map((slot) => `${slot.id}:${slot.source}`),
    ['offer_01:publisher', 'offer_02:publisher', 'offer_03:studio', 'offer_04:publisher'],
    '提案通道不得增删或替换市场四槽的身份')
  assert.equal(state.works.length, 0, '提案本身不建项目')
  assert.equal(state.finance.entries.filter((entry) => String(entry.id).includes('proposal')).length, 0,
    '提案出现本身不得产生任何流水')
  assert.equal(state.finance.balance, financeLedgerBalance(state), '提案槽不得破坏余额恒等式')
})

test('裁决二：采纳走与玩家自主原创完全相同的经济口径，并能委员会立项', () => {
  const state = staffProposalState()
  const proposal = state.market.staff_proposal
  const adopted = ok('review_staff_proposal', { state, action: 'adopt' })
  assert.equal(adopted.state.market.staff_proposal, null, '采纳后提案槽必须清空')
  const draft = adopted.state.market.custom_offer
  assert.equal(draft.id, adopted.offer_id)
  assert.equal(draft.name, proposal.name, '草稿沿用卡片的片名设定')
  assert.equal(draft.origin, 'custom')
  assert.equal(draft.source, 'original')
  assert.equal(draft.scale, proposal.scale)
  assert.equal(draft.proposed_by, proposal.proposed_by, '提案人身份随草稿冻结')
  assert.equal(draft.draft_status, 'valid')
  // 与同规模玩家自主原创的草稿逐字段一致（除 id/created_week/name/genre/proposed_by）：
  // 证明两条来源共用一套经济口径，卡片上的设定值不是第二套数值权威。
  const clean = structuredClone(state)
  clean.market.staff_proposal = null
  const reference = ok('create_custom_offer', {
    state: clean, name: proposal.name, source: 'original', scale: proposal.scale, style: 'normal' })
  const volatileKeys = new Set(['id', 'created_week', 'name', 'genre', 'proposed_by'])
  const strip = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => !volatileKeys.has(key)))
  assert.deepEqual(strip(draft), strip(reference.state.market.custom_offer))
  const knownPartners = adopted.state.partners.filter((partner) => partner.status === 'known').slice(0, 1).map((partner) => partner.id)
  const started = startWork({ state: adopted.state, offer_id: adopted.offer_id, mode: 'committee', percent: 10,
    committee_partner_ids: knownPartners })
  assert.equal(started.state.works.length, 1)
  assert.equal(started.state.works[0].status, 'producing')
})

test('裁决二：修改只开放规模与风格，经济字段仍按矩阵重算', () => {
  const state = staffProposalState()
  const modified = ok('review_staff_proposal', { state, action: 'modify', scale: 'tv', style: 'meme' })
  const draft = modified.state.market.custom_offer
  assert.equal(modified.scale, 'tv')
  assert.equal(draft.scale, 'tv')
  assert.equal(draft.style, 'meme')
  const clean = structuredClone(state)
  clean.market.staff_proposal = null
  const reference = ok('create_custom_offer', { state: clean, name: draft.name, source: 'original', scale: 'tv', style: 'meme' })
  assert.equal(draft.contract_budget, reference.state.market.custom_offer.contract_budget, '预算必须由矩阵行决定，不取卡片值')
  assert.equal(draft.duration_weeks, reference.state.market.custom_offer.duration_weeks)
  assert.equal(draft.total_work, reference.state.market.custom_offer.total_work)
  assert.equal(draft.blueprint_id, reference.state.market.custom_offer.blueprint_id)
  for (const bad of [{ scale: 'movie' }, { scale: 'novella' }, { style: 'retro' }]) {
    const rejected = call('review_staff_proposal', { state, action: 'modify', ...bad })
    assert.equal(rejected.error?.code, 'INVALID_INPUT', JSON.stringify(bad))
  }
})

test('裁决二：拒绝只清空提案槽，其余状态逐字段不变', () => {
  const state = staffProposalState()
  const rejected = ok('review_staff_proposal', { state, action: 'reject' })
  assert.equal(rejected.state.market.staff_proposal, null)
  const before = structuredClone(state)
  before.market.staff_proposal = null
  const after = structuredClone(rejected.state)
  after.market.staff_proposal = null
  assert.deepEqual(after, before)
})

test('裁决二：改编类与未注册蓝图企划卡不会成为员工原创提案', () => {
  const seen = new Set()
  for (const seed of [7, 42]) {
    let state = staffProposalState(seed)
    state.company.reputation = 300
    for (let week = 0; week < 40; week += 1) {
      state.events.pending = []
      state = ok('advance_week', { state }).state
      const proposal = state.market.staff_proposal
      if (proposal && typeof proposal === 'object') seen.add(proposal.card_id)
      if (proposal && typeof proposal === 'object' && !state.market.custom_offer) {
        state = ok('review_staff_proposal', { state, action: 'reject' }).state
      }
    }
  }
  assert.ok(seen.size >= 2, `四十周内应出现至少两张不同的原创卡，实际 ${[...seen].join(',')}`)
  const strays = [...seen].filter((id) => !originalCardIds.has(id))
  assert.deepEqual(strays, [], `不该出现改编或未注册蓝图来源: ${strays.join(',')}`)
})

test('裁决二：提案命令的守卫齐全且失败原子', () => {
  const state = staffProposalState()
  const beforeHash = ok('hash_state', { state }).hash
  const cases = [
    [{ action: 'publish' }, 'INVALID_INPUT'],
    [{ action: 1 }, 'INVALID_INPUT'],
    [{ action: 'adopt', scale: 'movie' }, 'INVALID_INPUT'],
    [{ action: 'adopt', style: 3 }, 'INVALID_INPUT'],
  ]
  for (const [extra, code] of cases) {
    const rejected = call('review_staff_proposal', { state, ...extra })
    assert.equal(rejected.error?.code, code, JSON.stringify(extra))
    assert.equal('state' in rejected, false, '失败不得返回半条状态')
  }
  const empty = structuredClone(state)
  empty.market.staff_proposal = null
  assert.equal(call('review_staff_proposal', { state: empty, action: 'adopt' }).error?.code, 'NOT_FOUND')
  const occupied = structuredClone(state)
  occupied.market.custom_offer = { id: 'custom_01' }
  assert.equal(call('review_staff_proposal', { state: occupied, action: 'adopt' }).error?.code, 'INVALID_PHASE')
  assert.equal(ok('hash_state', { state }).hash, beforeHash, '所有失败路径都必须零变化')
})

test('裁决二：提案供给与 TS Oracle 逐周同式（含被占用与到期清理）', () => {
  for (const seed of [7, 42, 20261127]) {
    let state = funded(ok('initialize', { seed }).state)
    state.company.reputation = 260
    let expectedSlot = null
    for (let week = 1; week <= 12; week += 1) {
      state.events.pending = []
      state = ok('advance_week', { state }).state
      // 与 C++ 同序：占用且未过期就保留，过期先清空，再判是否补新提案。
      if (expectedSlot !== null && week >= expectedSlot.expires_week) expectedSlot = null
      if (expectedSlot === null) {
        expectedSlot = staffProposalFor({
          seed,
          week,
          cards: originalProjectCards,
          rosterIds: state.staff.filter((member) => member.employment === 'core').map((member) => member.id),
          draftName: state.market.custom_offer?.name ?? null,
          reputation: state.company.reputation
        })
      }
      const actual = state.market.staff_proposal && typeof state.market.staff_proposal === 'object'
        ? state.market.staff_proposal : null
      if (expectedSlot === null) {
        assert.equal(actual, null, `seed ${seed} 第 ${week} 周不应有提案`)
        continue
      }
      assert.ok(actual, `seed ${seed} 第 ${week} 周应有提案`)
      assert.equal(actual.card_id, expectedSlot.card_id)
      assert.equal(actual.proposed_by, expectedSlot.proposed_by)
      assert.equal(actual.proposed_week, expectedSlot.proposed_week)
      assert.equal(actual.expires_week, expectedSlot.expires_week)
    }
  }
})

test('裁决二：提案供给与处理同 seed 可复现，存档 round-trip 保留提案槽', () => {
  const first = staffProposalState(20261127, 3)
  const second = staffProposalState(20261127, 3)
  assert.deepEqual(first.market.staff_proposal, second.market.staff_proposal)
  assert.equal(ok('hash_state', { state: second }).hash, ok('hash_state', { state: first }).hash)
  const roundTrip = JSON.parse(JSON.stringify(first))
  assert.deepEqual(roundTrip.market.staff_proposal, first.market.staff_proposal)
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state: first }).hash)
  assert.deepEqual(ok('validate_state', { state: roundTrip }), { valid: true })
})

test('裁决二：两条来源交付后 WorkRecord 与 Archive 结构同构', () => {
  const base = staffProposalState()
  const proposal = base.market.staff_proposal
  assert.ok(proposal && typeof proposal === 'object')
  const knownPartners = base.partners.filter((partner) => partner.status === 'known').slice(0, 1).map((partner) => partner.id)
  const deliver = (startedState, workId) => {
    let next = completeWork(startedState, workId, 80)
    next = ok('advance_week', { state: next }).state
    next.events.pending = []
    return ok('deliver_work', { state: next, work_id: workId }).state
  }

  const adopted = ok('review_staff_proposal', { state: base, action: 'adopt' })
  const staffStarted = ok('start_work', { state: adopted.state, offer_id: adopted.offer_id, mode: 'committee',
    percent: 10, committee_partner_ids: knownPartners })
  const staffDelivered = deliver(staffStarted.state, staffStarted.work_id)
  const staffRecord = staffDelivered.archive.works.at(-1)

  const clean = structuredClone(base)
  clean.market.staff_proposal = null
  const custom = ok('create_custom_offer', { state: clean, name: proposal.name, source: 'original',
    scale: proposal.scale, style: 'normal' })
  const customStarted = ok('start_work', { state: custom.state, offer_id: custom.offer_id, mode: 'committee',
    percent: 10, committee_partner_ids: knownPartners })
  const customDelivered = deliver(customStarted.state, customStarted.work_id)
  const customRecord = customDelivered.archive.works.at(-1)

  // 来源只体现在冻结设定上（题材/片名），记录与归档字段集完全相同。
  assert.equal(staffRecord.genre, proposal.genre)
  assert.equal(customRecord.genre, 'original')
  assert.deepEqual(Object.keys(staffRecord).sort(), Object.keys(customRecord).sort(),
    'WorkRecord 字段不得因来源分叉')
  assert.deepEqual(Object.keys(staffDelivered.archive).sort(), Object.keys(customDelivered.archive).sort(),
    'Archive 字段不得因来源分叉')
  assert.deepEqual(Object.keys(staffRecord.channel_breakdown[0]).sort(),
    Object.keys(customRecord.channel_breakdown[0]).sort(), '渠道明细字段不得因来源分叉')
  assert.equal(staffDelivered.archive.works.length, customDelivered.archive.works.length)
})

test('原创草稿委员会候选排除不可用伙伴与重复首渠道，并支持真实立项', () => {
  const base = funded(ok('initialize', { seed: 7 }).state)
  base.company.reputation = 150
  base.partners[1].status = 'unavailable'
  base.partners[2].channels = ['tv']

  const created = ok('create_custom_offer', {
    state: base, name: '候选过滤', source: 'original', scale: 'tv', style: 'normal',
  })
  assert.deepEqual(created.state.market.custom_offer.committee_candidates, ['partner_tv'])

  const started = ok('start_work', {
    state: created.state, offer_id: created.offer_id, mode: 'committee', percent: 50,
    committee_partner_ids: created.state.market.custom_offer.committee_candidates,
  })
  assert.equal(started.state.works[0].offer.origin, 'custom')
  assert.deepEqual(started.state.committees[0].members, [{ partner_id: 'partner_tv', channel: 'tv', share_bps: 5000 }])
  assert.deepEqual(ok('validate_state', { state: started.state }), { valid: true })
})

test('M2 立项守卫：模式、比例、成员、资金与重复消费都拒绝且状态不变', () => {  const base = ok('initialize', { seed: 7 }).state
  const before = ok('hash_state', { state: base }).hash
  const cases = [
    { offer_id: 'offer_03', mode: 'contract' },
    { offer_id: 'offer_01', mode: 'committee', percent: 15, committee_partner_ids: ['partner_tv'] },
    { offer_id: 'offer_01', mode: 'committee', percent: 50, committee_partner_ids: [] },
    { offer_id: 'offer_01', mode: 'committee', percent: 50, committee_partner_ids: ['partner_tv', 'partner_tv'] },
    { offer_id: 'offer_01', mode: 'contract', committee_partner_ids: ['partner_tv'] },
    { offer_id: 'offer_missing', mode: 'contract' }
  ]
  for (const payload of cases) {
    const result = call('start_work', { state: base, ...payload })
    assert.ok(result.error, `应被拒绝: ${JSON.stringify(payload)}`)
    assert.equal(ok('hash_state', { state: base }).hash, before)
  }

  const poor = JSON.parse(JSON.stringify(base))
  poor.finance.opening_funds = 100000
  poor.finance.balance = 100000
  const insufficient = call('start_work', {
    state: poor,
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 100,
    committee_partner_ids: ['partner_tv']
  })
  assert.equal(insufficient.error.code, 'INSUFFICIENT_FUNDS')

  const started = startWork({ state: base, offer_id: 'offer_01', mode: 'contract' }).state
  const again = call('start_work', { state: started, offer_id: 'offer_01', mode: 'contract' })
  assert.equal(again.error.code, 'NOT_FOUND')
})

test('M2 多项目：两部并存，交付一部不影响另一部；存档 round-trip 哈希一致', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = addIdleSupervisor(state)
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  assert.deepEqual(state.works.map((w) => w.id).sort(), ['work_01', 'work_02'])

  const saved = JSON.parse(JSON.stringify(state))
  assert.equal(ok('hash_state', { state: saved }).hash, ok('hash_state', { state }).hash)

  const target = completeWork(JSON.parse(JSON.stringify(state)), 'work_01', 70)
  const delivered = ok('deliver_work', { state: target, work_id: 'work_01' })
  assert.equal(delivered.state.works.length, 1)
  assert.equal(delivered.state.works[0].id, 'work_02')
  assert.equal(delivered.state.archive.works.length, 1)
  assert.equal(delivered.state.works[0].episodes[0].stages[0].items[0].work_done, 0)
})

test('M2 归档后新立项不复用已归档作品 id', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 60)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  assert.equal(state.archive.works[0].id, 'work_01')
  const next = startWork({ state, offer_id: 'offer_02', mode: 'contract' })
  assert.equal(next.work_id, 'work_02')
  assert.equal(next.state.works[0].id, 'work_02')
})

test('归档外包聚合：合同数/失败数/交付点/支出与账本一致', () => {
  let state = outsourcedState()
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  const signed = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  // 让合同先跑一周拿到真实交付量，再照常交付作品
  state = completeWork(signed.state, 'work_01', 80)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const record = delivered.state.archive.works[0]
  const summary = record.outsourcing_summary
  assert.equal(summary.contracts, 1)
  // 结项时仍未交付的合同会随项目终止并记为 failed（含到期违约与结清终止两类）
  assert.equal(summary.failed, 1)
  assert.equal(summary.spend, signed.fee_total)
  assert.equal(summary.spend, record.finance_summary.costs.outsourcing)
  assert.ok(summary.points >= 0 && summary.points <= 100)
  assert.deepEqual(Object.keys(summary).sort(), ['contracts', 'failed', 'points', 'spend'])
})

test('INV-22：交付冻结完整 WorkRecord，财务口径不重复扣罚', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  state.company.week = 51
  state.works[0].deadline_week = 52
  for (const item of gatesOf(state, 'work_01')) item.work_done = Math.floor(item.work_total * 4 / 10)
  state = ok('advance_week', { state }).state
  const record = state.archive.works[0]
  assert.equal(record.end_week, 52)
  assert.deepEqual(Object.keys(record).sort(), [
    'aborted_week', 'bd_gross', 'bd_revenue', 'channel_breakdown', 'commercial_revenue', 'committee_pool',
    'company_received', 'end_reason', 'end_week', 'episodes', 'finance_summary', 'forced', 'gate_completion_permille',
    'genre', 'id', 'investment_percent', 'investor_share', 'ip_id', 'mode', 'name', 'offer_id', 'outsourcing_summary',
    'penalty_paid', 'quality', 'quality_score', 'rating', 'rules_status', 'scale', 'source', 'start_week', 'status', 'team'
  ].sort())
  const finance = record.finance_summary
  assert.ok(finance.penalty > 0)
  assert.equal(finance.profit, finance.contract_received - finance.contract_refund + finance.commercial_share + finance.success_reward
    - finance.investment_paid - finance.total_costs)
  assert.equal(record.channel_breakdown.reduce((sum, line) => sum + line.revenue, 0), record.commercial_revenue)
  assert.equal(record.channel_breakdown.reduce((sum, line) => sum + line.company_received, 0), finance.commercial_share)
})

test('INV-22：无 IP 的交付不创建系列', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  assert.equal(state.archive.works[0].ip_id, null)
  assert.deepEqual(state.archive.series, [])
})

test('INV-22：同 IP 续作只追加作品和最后周，历史载荷与系列标题冻结', () => {
  let state = ok('initialize', { seed: 7 }).state
  state.market.slots[0].ip_id = 'ip_series'
  state.market.slots[1].ip_id = 'ip_series'
  state.market.slots[1].name = '星海邮差 续篇'
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const firstRecord = structuredClone(state.archive.works[0])
  const firstSeries = structuredClone(state.archive.series[0])
  assert.deepEqual(firstSeries, { ip_id: 'ip_series', title: '星海邮差', works: ['work_01'], last_week: 0 })

  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  assert.equal(state.works[0].offer.ip_id, 'ip_series')
  assert.equal(state.works[0].ip_id, 'ip_series')
  state = ok('advance_week', { state }).state
  state.events.pending = []
  state = completeWork(state, 'work_02', 75)
  state = ok('deliver_work', { state, work_id: 'work_02' }).state
  assert.deepEqual(state.archive.works[0], firstRecord)
  assert.equal(state.archive.works[1].ip_id, 'ip_series')
  assert.equal(state.archive.works[1].end_week, 1)
  assert.deepEqual(state.archive.series, [{ ...firstSeries, works: ['work_01', 'work_02'], last_week: 1 }])
})

test('INV-22：不同 IP 即使同名也保留独立系列', () => {
  let state = ok('initialize', { seed: 7 }).state
  state.market.slots[0].ip_id = 'ip_a'
  state.market.slots[1].ip_id = 'ip_b'
  state.market.slots[1].name = state.market.slots[0].name
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  state = completeWork(state, 'work_02', 70)
  state = ok('deliver_work', { state, work_id: 'work_02' }).state
  assert.deepEqual(state.archive.series.map((series) => series.ip_id), ['ip_a', 'ip_b'])
  assert.deepEqual(state.archive.series.map((series) => series.works), [['work_01'], ['work_02']])
})

test('INV-22：Archive 载荷、系列引用和追加顺序损坏时整周拒绝', () => {
  let state = ok('initialize', { seed: 7 }).state
  state.market.slots[0].ip_id = 'ip_series'
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const probes = [
    (archive) => { delete archive.works[0].team },
    (archive) => { archive.works[0].team[0].abilities.planning = 101 },
    (archive) => { delete archive.works[0].team[0].is_supervisor },
    (archive) => { archive.works[0].team[0].extra = true },
    (archive) => { archive.works[0].channel_breakdown[0].revenue += 1 },
    (archive) => { archive.works[0].finance_summary.profit -= 1 },
    (archive) => { archive.works[0].ip_id = 'ip_other' },
    (archive) => { archive.series[0].works.push('missing') },
    (archive) => { archive.series[0].last_week += 1 },
    (archive) => { archive.series.push({ ...archive.series[0] }) }
  ]
  for (const mutate of probes) {
    const probe = structuredClone(state)
    mutate(probe.archive)
    const result = call('advance_week', { state: probe })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, /INV-22/)
    assert.equal('state' in result, false)
  }
  const legacy = structuredClone(state)
  for (const member of legacy.archive.works[0].team) {
    delete member.employment
    delete member.abilities
    delete member.is_supervisor
  }
  assert.equal(ok('validate_state', { state: legacy }).valid, true)
  const overflow = structuredClone(state)
  const maxInt64 = JSON.rawJSON('9223372036854775807')
  overflow.archive.works[0].finance_summary.costs = { production: maxInt64, salary: maxInt64 }
  overflow.archive.works[0].finance_summary.total_costs = maxInt64
  const overflowResult = call('advance_week', { state: overflow })
  assert.equal(overflowResult.error?.code, 'INVALID_STATE')
  assert.match(overflowResult.error.message, /合计溢出/)

  const mismatched = ok('initialize', { seed: 7 }).state
  mismatched.market.slots[0].ip_id = 'ip_series'
  const started = startWork({ state: mismatched, offer_id: 'offer_01', mode: 'contract' }).state
  started.works[0].ip_id = 'ip_other'
  const rejected = call('advance_week', { state: started })
  assert.equal(rejected.error?.code, 'INVALID_STATE')
  assert.match(rejected.error.message, /INV-22 project.ip_id/)
})

// ---- M5 系列商业基础继承（#8、DEC-SERIES-001、GAME_RULES「前作积累与续作系数」）----

// 按当前市场首个企划立项，可选绑定 IP 与主要题材，伪造质量后交付并返回归档条目。
function deliverSeriesWork(state, quality, ipId, genre = null) {
  for (const slot of state.market.slots) {
    slot.allowed_modes = ['contract']
    if (ipId) slot.ip_id = ipId
    if (genre) slot.genre = genre
  }
  const offerId = state.market.slots[0].id
  const started = ok('start_work', { state, offer_id: offerId, mode: 'contract' })
  let next = completeWork(started.state, started.work_id, quality)
  next = ok('advance_week', { state: next }).state
  next.events.pending = []
  const delivered = ok('deliver_work', { state: next, work_id: started.work_id }).state
  return { state: delivered, record: delivered.archive.works.at(-1) }
}

// 委员会立项开放多个商业窗口，用于校验 series_factor 在多渠道明细里的整组一致性。
function deliverCommitteeWork(state, ipId) {
  for (const slot of state.market.slots) {
    slot.allowed_modes = ['committee']
    if (ipId) slot.ip_id = ipId
  }
  const prepared = addIdleSupervisor(funded(state))
  const started = ok('start_work', {
    state: prepared,
    offer_id: prepared.market.slots[0].id,
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  let next = completeWork(started.state, started.work_id, 88)
  next = ok('advance_week', { state: next }).state
  next.events.pending = []
  const delivered = ok('deliver_work', { state: next, work_id: started.work_id }).state
  return { state: delivered, record: delivered.archive.works.at(-1) }
}

// 渠道毛收入必须逐项等于冻结因子链的整数乘积（正常交付，无 forced 折减）。
function assertChannelFactorChain(record) {
  for (const line of record.channel_breakdown) {
    let gross = line.potential
    for (const factor of [line.quality_factor, line.heat_factor, line.reputation_factor, line.series_factor ?? 1000, line.tv_multiplier]) {
      gross = Math.floor(gross * factor / 1000)
    }
    assert.equal(line.gross, gross, `${record.id} ${line.window} 渠道毛收入因子链`)
  }
  assert.ok(record.forced === false)
}

test('M5 系列继承：首作中性，续作按系列前缀 BD 积累档位派生商业基数', () => {
  let state = ok('initialize', { seed: 7 }).state
  const records = []
  for (const quality of [92, 92, 88, 52]) {
    const delivered = deliverSeriesWork(state, quality, 'ip_inherit', 'scifi')
    state = delivered.state
    records.push(delivered.record)
  }
  assert.equal(records[0].channel_breakdown[0].series_factor, SERIES_NEUTRAL_FACTOR, '系列首作不受继承影响')
  for (const [index, record] of records.entries()) {
    const tier = seriesTierFrom(records.slice(0, index), record.genre)
    assert.ok(record.channel_breakdown.length > 0, `work_${index + 1} 无渠道明细`)
    for (const line of record.channel_breakdown) assert.equal(line.series_factor, SERIES_TIER_PERMILLE[tier + 1])
    assertChannelFactorChain(record)
  }
  // 无市场疲劳：同样的高档前缀不因部数增加而衰减
  assert.ok(seriesAccumulation(records[0]) >= 3, JSON.stringify(records[0].channel_breakdown))
  for (const index of [1, 2, 3]) {
    assert.equal(records[index].channel_breakdown[0].series_factor, 1300, `第 ${index + 1} 部继承档位`)
  }
  assert.deepEqual(state.archive.series[0].works, ['work_01', 'work_02', 'work_03', 'work_04'])
})

test('M5 系列继承：续作只继承商业基数，制作质量与评价独立计算', () => {
  const qualities = [92, 92, 88, 52, 92]
  let seriesState = ok('initialize', { seed: 7 }).state
  let plainState = ok('initialize', { seed: 7 }).state
  const seriesRecords = []
  const plainRecords = []
  for (const quality of qualities) {
    const withIp = deliverSeriesWork(seriesState, quality, 'ip_inherit')
    seriesState = withIp.state
    seriesRecords.push(withIp.record)
    const withoutIp = deliverSeriesWork(plainState, quality, null)
    plainState = withoutIp.state
    plainRecords.push(withoutIp.record)
  }
  // 第五部的前缀是四部已完成作品：最近三部按固定比例加权，更早作品不进入窗口
  const fifthFactor = seriesBaseFactor(seriesRecords.slice(0, 4), seriesRecords[4].genre)
  assert.equal(seriesRecords[4].channel_breakdown[0].series_factor, fifthFactor)
  assert.ok(fifthFactor > SERIES_NEUTRAL_FACTOR, JSON.stringify(seriesRecords.map((r) => seriesAccumulation(r))))
  assert.equal(plainRecords[4].channel_breakdown.every((line) => line.series_factor === SERIES_NEUTRAL_FACTOR), true)
  for (const index of [1, 2, 3, 4]) {
    const sequel = seriesRecords[index]
    const control = plainRecords[index]
    assert.deepEqual(sequel.quality, control.quality, `第 ${index + 1} 部质量不得继承前作`)
    assert.equal(sequel.quality_score, control.quality_score)
    assert.equal(sequel.rating, control.rating)
    assert.deepEqual(sequel.episodes.map((episode) => episode.quality), control.episodes.map((episode) => episode.quality))
    assert.equal(JSON.stringify(sequel.finance_summary.costs), JSON.stringify(control.finance_summary.costs))
    assert.deepEqual(sequel.channel_breakdown.map((line) => line.potential), control.channel_breakdown.map((line) => line.potential))
    assert.deepEqual(sequel.channel_breakdown.map((line) => line.quality_factor), control.channel_breakdown.map((line) => line.quality_factor))
    assert.notEqual(sequel.channel_breakdown[0].series_factor, SERIES_NEUTRAL_FACTOR)
    assert.ok(sequel.commercial_revenue !== control.commercial_revenue, `第 ${index + 1} 部商业收入应受系列基数影响`)
  }
  assert.ok(seriesRecords[4].commercial_revenue > plainRecords[4].commercial_revenue)
  for (const record of seriesRecords) assertChannelFactorChain(record)
})

test('M5 系列继承：BD 质量兑现率区间、最近三部窗口与主要题材降档均可手算', () => {
  // 质量兑现率区间换算 0-4 固定积累值，不按销量线性累计；Runtime 的 quality_factor 上限为 1040‰
  for (const [realization, band] of [[0, 0], [299, 0], [300, 1], [549, 1], [550, 2], [749, 2], [750, 3], [899, 3], [900, 4], [1040, 4]]) {
    assert.equal(seriesAccumulation(syntheticPrior(realization)), band, `BD 质量兑现率 ${realization}‰ 的积累值`)
  }
  // 题材热度/公司声望不得进入积累：同一 bd_dvd 明细只在 quality_factor 上不同时档位不变
  assert.equal(seriesAccumulation({ channel_breakdown: [{ window: 'bd_dvd', potential: 1000, quality_factor: 900, heat_factor: 2000, reputation_factor: 2000, gross: 3960 }] }), 4)
  assert.equal(seriesAccumulation({ channel_breakdown: [{ window: 'bd_dvd', potential: 1000, quality_factor: 900, gross: 900 }] }), 4)
  assert.equal(seriesAccumulation({ channel_breakdown: [{ window: 'bd_dvd', potential: 1000 }] }), 0, '缺 quality_factor 不伪造积累')
  assert.equal(seriesAccumulation({ channel_breakdown: [] }), 0)
  assert.equal(seriesAccumulation({ channel_breakdown: [{ window: 'tv', potential: 1000, quality_factor: 1040 }] }), 0, '非 BD 渠道不参与积累')
  // 单部前作直接决定档位；差评只降到 -1 档，不清零系列其余积累
  assert.equal(seriesBaseFactor([syntheticPrior(1000)], 'sf'), 1300)
  assert.equal(seriesBaseFactor([syntheticPrior(600)], 'sf'), 1080)
  assert.equal(seriesBaseFactor([syntheticPrior(400)], 'sf'), SERIES_NEUTRAL_FACTOR)
  assert.equal(seriesBaseFactor([syntheticPrior(100)], 'sf'), 880)
  // 最近一部权重最高：一部好前作被两部更早的差前作从 +3 压到 +2
  assert.equal(seriesBaseFactor([syntheticPrior(100), syntheticPrior(100), syntheticPrior(1000)], 'sf'), 1180)
  // 反向：最近一部差，更早的好前作仍保留积累，只降到 +1 而不是清零
  assert.equal(seriesBaseFactor([syntheticPrior(1000), syntheticPrior(1000), syntheticPrior(100)], 'sf'), 1080)
  assert.equal(seriesBaseFactor([syntheticPrior(100), syntheticPrior(100), syntheticPrior(100)], 'sf'), 880)
  // 只有最近三部前作进入权重窗口：更老的第四部不改变结果
  const recent = [syntheticPrior(400), syntheticPrior(1000), syntheticPrior(600)]
  for (const oldest of [100, 400, 600, 800, 1000]) {
    assert.equal(seriesBaseFactor([syntheticPrior(oldest), ...recent], 'sf'), seriesBaseFactor(recent, 'sf'))
  }
  // 更换主要题材降一档，最低不低于 -1；作品形式变化不参与计算
  assert.equal(seriesBaseFactor([syntheticPrior(1000)], 'daily'), 1180)
  assert.equal(seriesBaseFactor([syntheticPrior(1000), syntheticPrior(1000)], 'daily'), 1180)
  assert.equal(seriesBaseFactor([syntheticPrior(100)], 'daily'), 880)
  assert.equal(seriesBaseFactor([{ ...syntheticPrior(1000), scale: 'short', id: 'x' }], 'sf'), 1300)
  assert.equal(seriesBaseFactor([], 'sf'), SERIES_NEUTRAL_FACTOR)
})

test('M5 系列继承：换题材续作在 Runtime 里降一档，差评前作不抹掉积累', () => {
  const kept = ok('initialize', { seed: 7 }).state
  const switched = ok('initialize', { seed: 7 }).state
  const firstKept = deliverSeriesWork(kept, 92, 'ip_genre', 'scifi')
  const firstSwitched = deliverSeriesWork(switched, 92, 'ip_genre', 'scifi')
  const keptState = deliverSeriesWork(firstKept.state, 92, 'ip_genre', 'scifi').state
  const switchedState = deliverSeriesWork(firstSwitched.state, 92, 'ip_genre', 'daily').state
  const keptSecond = keptState.archive.works[1]
  const switchedSecond = switchedState.archive.works[1]
  assert.equal(keptSecond.genre, 'scifi')
  assert.equal(switchedSecond.genre, 'daily')
  // 同一前缀只换主要题材：商业基数恰好降低一档，制作质量仍独立计算
  assert.equal(keptSecond.channel_breakdown[0].series_factor,
    seriesBaseFactor([firstKept.record], 'scifi'))
  assert.equal(switchedSecond.channel_breakdown[0].series_factor,
    seriesBaseFactor([firstSwitched.record], 'daily'))
  assert.equal(SERIES_TIER_PERMILLE.indexOf(switchedSecond.channel_breakdown[0].series_factor),
    Math.max(0, SERIES_TIER_PERMILLE.indexOf(keptSecond.channel_breakdown[0].series_factor) - 1))
  assert.equal(keptSecond.quality_score, switchedSecond.quality_score)
  assertChannelFactorChain(keptSecond)
  assertChannelFactorChain(switchedSecond)

  // 差评前作降低档位但保留系列积累：好/好/差之后仍高于中性线
  let state = ok('initialize', { seed: 7 }).state
  const delivered = []
  for (const quality of [92, 92, 52, 92]) {
    const outcome = deliverSeriesWork(state, quality, 'ip_long')
    state = outcome.state
    delivered.push(outcome.record)
  }
  const afterPoor = delivered[3].channel_breakdown[0].series_factor
  assert.equal(afterPoor, seriesBaseFactor(delivered.slice(0, 3), delivered[3].genre))
  assert.ok(afterPoor > SERIES_NEUTRAL_FACTOR, JSON.stringify(delivered.map((record) => seriesAccumulation(record))))
})

test('INV-22：series_factor 与系列前缀不一致或整组缺项时拒绝', () => {
  let state = ok('initialize', { seed: 7 }).state
  for (const quality of [88, 88]) state = deliverSeriesWork(state, quality, 'ip_tamper').state
  const sequel = structuredClone(state)
  sequel.archive.works[1].channel_breakdown.forEach((line) => { line.series_factor += 1 })
  const mismatch = call('advance_week', { state: sequel })
  assert.equal(mismatch.error?.code, 'INVALID_STATE')
  assert.match(mismatch.error.message, /BD 积累档位/)

  // 多渠道明细（委员会立项）只删一条 series_factor 时视为破坏冻结载荷
  const multi = deliverCommitteeWork(ok('initialize', { seed: 7 }).state, 'ip_multi')
  assert.ok(multi.record.channel_breakdown.length > 1, JSON.stringify(multi.record.channel_breakdown))
  assert.ok(multi.record.channel_breakdown.every(
    (line) => line.series_factor === seriesBaseFactor(multi.state.archive.works.slice(0, -1), multi.record.genre)))
  const partial = structuredClone(multi.state)
  delete partial.archive.works[0].channel_breakdown[0].series_factor
  const mixed = call('advance_week', { state: partial })
  assert.equal(mixed.error?.code, 'INVALID_STATE')
  assert.match(mixed.error.message, /整组存在或整体缺省/)

  // 旧档兼容：整组缺省视为 1000‰ 中性，不要求历史快照补齐
  const legacy = structuredClone(state)
  for (const line of legacy.archive.works[1].channel_breakdown) delete line.series_factor
  assert.equal(ok('validate_state', { state: legacy }).valid, true)
})

test('M5 系列分支：同 IP 同周并行交付只追加作品，自指与倒序引用被拒绝', () => {
  let state = ok('initialize', { seed: 7 }).state
  for (const slot of state.market.slots) slot.allowed_modes = ['contract']
  const first = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' })
  state = first.state
  state.works[0].ip_id = 'ip_branch'
  state.works[0].offer.ip_id = 'ip_branch'
  const second = ok('start_work', { state: addIdleSupervisor(state, 'staff_pm_2'), offer_id: 'offer_02', mode: 'contract' })
  state = second.state
  state.works[1].ip_id = 'ip_branch'
  state.works[1].offer.ip_id = 'ip_branch'
  state = completeWork(state, 'work_01', 88)
  state = completeWork(state, 'work_02', 72)
  state = ok('advance_week', { state }).state
  state.events.pending = []
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  state = ok('deliver_work', { state, work_id: 'work_02' }).state
  // 分支并行：同一 IP 的两部作品同周归档，仍按交付顺序追加且标题冻结为首部
  assert.deepEqual(state.archive.series[0].works, ['work_01', 'work_02'])
  assert.equal(state.archive.series[0].title, state.archive.works[0].name)
  assert.equal(state.archive.series[0].last_week, 1)
  assert.equal(state.archive.works[1].channel_breakdown[0].series_factor,
    seriesBaseFactor([state.archive.works[0]], state.archive.works[1].genre))

  const selfRef = structuredClone(state)
  selfRef.archive.series[0].works.push('work_01')
  const selfRefResult = call('advance_week', { state: selfRef })
  assert.equal(selfRefResult.error?.code, 'INVALID_STATE')
  assert.match(selfRefResult.error.message, /只能归属一个系列/)

  const reversed = structuredClone(state)
  reversed.archive.series[0].works.reverse()
  reversed.archive.works[1].end_week = reversed.archive.works[0].end_week + 1
  const reversedResult = call('advance_week', { state: reversed })
  assert.equal(reversedResult.error?.code, 'INVALID_STATE')
  assert.match(reversedResult.error.message, /INV-22/)
})

function vendorFixture() {
  const state = twoProjectsNearDeadline()
  state.suppliers = [{
    id: 'supplier_shared',
    name: '共享协力供应商',
    specialties: ['animation'],
    capacity_per_week: 100,
    quality: 70,
    speed: 60,
    price_per_unit: 40,
    reliability: 80,
    unlocked_week: 0
  }]
  state.contracts = []
  return state
}

function outsourceContract(state, id, workId, weeklyCap = 60, overrides = {}) {
  const item = findItem(state, workId, 'ep01.inbetween')
  return {
    id,
    supplier_id: 'supplier_shared',
    work_id: workId,
    episode_id: 'ep01',
    item_id: item.id,
    ability: item.ability,
    mode: 'normal',
    work_total: 60,
    work_done: 0,
    weekly_cap: weeklyCap,
    fee_total: 2400,
    fee_paid: 0,
    signed_week: 0,
    due_week: 26,
    status: 'active',
    ...overrides
  }
}

function prepareTemporaryCandidate(state, index = 0) {
  const candidate = state.temporary_candidates[index]
  candidate.origin = 'temporary'
  candidate.expires_week = null
  candidate.staff.employment = 'temporary'
  candidate.staff.role = '作画'
  for (const key of Object.keys(candidate.staff.abilities)) candidate.staff.abilities[key] = 42
  candidate.staff.abilities.original_art = 50
  for (const key of Object.keys(candidate.staff.potential)) candidate.staff.potential[key] = candidate.staff.abilities[key]
  for (const key of Object.keys(candidate.staff.experience)) candidate.staff.experience[key] = 0
  candidate.staff.signing_fee = 1
  candidate.staff.weekly_salary = 1
  return candidate.staff.id
}

function tickWeek(seed, reliability, wanted) {
  for (let week = 0; week < 200; week++) {
    const contractId = `oc_${hashText(`supplier_shared|work_01.ep01.inbetween|${week}`).toString(16).padStart(8, '0')}`
    const roll = Math.floor(draw(seed, week, Stream.production, hashText(contractId), hashText('outsource_tick')) * 10000 / 2 ** 32)
    const result = roll < reliability * 100 ? 'normal' : (roll >= 10000 - 20 * (100 - reliability) ? 'rework' : 'delay')
    if (result === wanted) return week
  }
  throw new Error(`找不到 ${wanted} 随机边界`)
}

function tickFixture(wanted) {
  const seed = 5
  const reliability = 80
  const week = tickWeek(seed, reliability, wanted)
  const state = setupTiny(seed)
  state.company.week = week
  state.works[0].deadline_week = week + 10
  const upstream = findItem(state, 'work_01', 'ep01.storyboard')
  upstream.work_done = upstream.work_total
  state.suppliers = [{
    id: 'supplier_shared', name: '共享协力供应商', specialties: ['animation'], capacity_per_week: 40,
    quality: 70, speed: 50, price_per_unit: 40, reliability, unlocked_week: 0
  }]
  return state
}

function signTickContract(state) {
  const result = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: 'work_01.ep01.inbetween',
    supplier_id: 'supplier_shared', work_total: 40, mode: 'normal'
  })
  return result
}

test('M3 sign_outsourcing：真实签约、全额预付、共享预留与失败原子', () => {
  let state = setupTiny(11)
  state.company.week = 12
  findItem(state, 'work_01', 'ep01.storyboard').work_done = 100
  Object.assign(state.suppliers.find((entry) => entry.id === 'supplier_douga'), {
    capacity_per_week: 700, speed: 35, price_per_unit: 3200, quality: 58, reliability: 75, unlocked_week: 0
  })
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  const first = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 50, mode: 'normal'
  })
  state = first.state
  assert.equal(first.weekly_cap, 50)
  assert.equal(first.fee_total, 160000)
  assert.equal(state.contracts[0].fee_paid, 160000)
  assert.equal(state.finance.entries.filter((entry) => entry.category === 'outsourcing').length, 1)
  assert.equal(state.finance.entries.find((entry) => entry.category === 'outsourcing').amount, -160000)
  assert.equal(state.finance.opening_funds + state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0), state.finance.balance)

  const before = ok('hash_state', { state }).hash
  const poor = structuredClone(state)
  const drain = poor.finance.balance - 1
  poor.finance.entries.push({ id: 'manual.cash.drain', week: 12, work_id: null, category: 'production', amount: -drain, memo: 'fixture' })
  poor.finance.balance = 1
  const poorBefore = ok('hash_state', { state: poor }).hash
  const rejected = call('sign_outsourcing', {
    state: poor, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 1, mode: 'normal'
  })
  assert.equal(rejected.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in rejected, false)
  assert.equal(ok('hash_state', { state: poor }).hash, poorBefore)
  assert.equal(ok('hash_state', { state }).hash, before)

  const emergency = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 50, mode: 'emergency'
  })
  assert.equal(emergency.weekly_cap, 50)
  assert.equal(emergency.fee_total, 224000)
})

test('M3 终局边界：外包 due_week 封顶 520，临时合同 end_week 跟随项目延期', () => {
  let state = funded(ok('initialize', { seed: 19 }).state)
  state = startWork({
    state, offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  state.company.week = 517
  state.works[0].opened_week = 517
  state.works[0].deadline_week = 537
  state.committees[0].formed_week = 517
  const inbetween = findItem(state, 'work_01', 'ep01.inbetween')
  for (const dependency of allItems(state, 'work_01')) {
    if (dependency.id !== inbetween.id) dependency.work_done = dependency.work_total
  }
  const outsourced = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: findItem(state, 'work_01', 'ep01.inbetween').id,
    supplier_id: 'supplier_douga', work_total: 20, mode: 'normal'
  })
  assert.equal(outsourced.state.contracts[0].due_week, 520)

  const candidateId = prepareTemporaryCandidate(outsourced.state)
  const hired = ok('hire_temporary', {
    state: outsourced.state, work_id: 'work_01', candidate_id: candidateId
  })
  assert.equal(hired.state.staff.find((member) => member.id === candidateId).temporary_contract.end_week, 537)
  const extended = ok('request_extension', { state: hired.state, work_id: 'work_01' })
  assert.equal(extended.state.works[0].deadline_week, 541)
  assert.equal(extended.state.staff.find((member) => member.id === candidateId).temporary_contract.end_week, 541)
})

test('M3 跨项目供应商竞争：周产能原子占用，终态后释放', () => {
  let state = setupTiny(13)
  state.company.week = 12
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
  // #147：本场景手动管理供应商产能占用，关闭两项目的自动外购策略
  for (const work of state.works) work.plan.outsourcing = 'none'
  state.suppliers[2].capacity_per_week = 20
  state.suppliers[2].speed = 100
  const itemA = findItem(state, 'work_01', 'ep01.inbetween')
  const itemB = findItem(state, 'work_b', 'ep01.inbetween')
  for (const workId of ['work_01', 'work_b']) {
    findItem(state, workId, 'ep01.storyboard').work_done = 100
  }
  const first = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: itemA.id, supplier_id: 'supplier_douga', work_total: 12, mode: 'normal'
  })
  const second = ok('sign_outsourcing', {
    state: first.state, work_id: 'work_b', item_id: itemB.id, supplier_id: 'supplier_douga', work_total: 8, mode: 'normal'
  })
  assert.equal(first.weekly_cap, 12)
  assert.equal(second.weekly_cap, 8)
  assert.equal(second.state.contracts.reduce((sum, entry) => sum + entry.weekly_cap, 0), 20)
  const beforeBlocked = ok('hash_state', { state: second.state }).hash
  const blocked = call('sign_outsourcing', {
    state: second.state, work_id: 'work_b', item_id: itemB.id, supplier_id: 'supplier_douga', work_total: 1, mode: 'normal'
  })
  assert.equal(blocked.error.code, 'CAPACITY_EXCEEDED')
  assert.equal('state' in blocked, false)
  assert.equal(ok('hash_state', { state: second.state }).hash, beforeBlocked)

  const expired = structuredClone(second.state)
  expired.suppliers[2].reliability = 0
  for (const contract of expired.contracts) contract.due_week = expired.company.week
  const advanced = ok('advance_week', { state: expired })
  assert.ok(advanced.state.contracts.every((entry) => entry.status === 'failed'))
  const replacement = ok('sign_outsourcing', {
    state: advanced.state, work_id: 'work_b', item_id: itemB.id, supplier_id: 'supplier_douga', work_total: 20, mode: 'normal'
  })
  assert.equal(replacement.weekly_cap, 20)
})

test('M3 外包周结算：正常、延误、返工与截止周终态', () => {
  const normal = signTickContract(tickFixture('normal'))
  const normalAdvance = ok('advance_week', { state: normal.state })
  assert.equal(normalAdvance.report.outsourcing[0].result, 'normal')
  assert.equal(normalAdvance.report.outsourcing[0].points, 20)
  assert.equal(normalAdvance.state.contracts[0].work_done, 20)

  const delay = signTickContract(tickFixture('delay'))
  const delayAdvance = ok('advance_week', { state: delay.state })
  assert.equal(delayAdvance.report.outsourcing[0].result, 'delay')
  assert.equal(delayAdvance.report.outsourcing[0].points, 0)
  assert.equal(delayAdvance.state.contracts[0].status, 'active')

  const rework = signTickContract(tickFixture('rework'))
  rework.state.contracts[0].work_done = 10
  findItem(rework.state, 'work_01', 'ep01.inbetween').work_done = 10
  const reworkAdvance = ok('advance_week', { state: rework.state })
  assert.equal(reworkAdvance.report.outsourcing[0].result, 'rework')
  assert.equal(reworkAdvance.state.contracts[0].work_done, 5)
  assert.equal(reworkAdvance.state.finance.entries.filter((entry) => entry.category === 'outsourcing').length, 1)

  const due = signTickContract(tickFixture('normal'))
  due.state.contracts[0].due_week = due.state.company.week
  const dueAdvance = ok('advance_week', { state: due.state })
  assert.equal(dueAdvance.state.contracts[0].status, 'failed')
  assert.equal(dueAdvance.state.contracts[0].work_done, 20)

  const completed = signTickContract(tickFixture('normal'))
  completed.state.contracts[0].work_done = 20
  completed.state.contracts[0].due_week = completed.state.company.week
  findItem(completed.state, 'work_01', 'ep01.inbetween').work_done = 20
  const completedAdvance = ok('advance_week', { state: completed.state })
  assert.equal(completedAdvance.state.contracts[0].status, 'delivered')
  assert.equal(completedAdvance.state.contracts[0].work_done, 40)
})

test('M3 外包合同数组顺序不影响同周交付与状态哈希', () => {
  const first = signTickContract(tickFixture('normal'))
  const validSecond = ok('sign_outsourcing', {
    state: first.state, work_id: 'work_01', item_id: 'work_01.ep01.inbetween', supplier_id: 'supplier_shared', work_total: 20, mode: 'normal'
  })
  const reordered = structuredClone(validSecond.state)
  reordered.contracts.reverse()
  const left = ok('advance_week', { state: validSecond.state })
  const right = ok('advance_week', { state: reordered })
  assert.deepEqual(left.report.outsourcing, right.report.outsourcing)
  assert.equal(ok('hash_state', { state: left.state }).hash, ok('hash_state', { state: right.state }).hash)
})

test('M3 hire_temporary：报酬、合同、周薪、弹性工位与延期同步', () => {
  let state = setupTiny(17)
  const candidateId = prepareTemporaryCandidate(state)
  const hired = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: candidateId })
  state = hired.state
  assert.equal(hired.signing_fee, 84000)
  assert.equal(hired.weekly_salary, 42000)
  assert.equal(state.temporary_candidates.some((entry) => entry.staff.id === candidateId), false)
  assert.deepEqual(state.staff.find((entry) => entry.id === candidateId).temporary_contract,
    { work_id: 'work_01', start_week: 0, end_week: 26 })
  assert.equal(state.finance.entries.filter((entry) => entry.category === 'temporary').length, 1)
  const replacementId = addTemporaryCandidate(state, 'temp_capacity_overflow').id
  assert.equal(call('hire_temporary', {
    state, work_id: 'work_01', candidate_id: replacementId
  }).error.code, 'CAPACITY_EXCEEDED')
  const hiredTemporary = state.staff.find((entry) => entry.id === candidateId)
  const coreSalary = state.staff.filter((entry) => entry.employment === 'core')
    .reduce((sum, entry) => sum + entry.weekly_salary, 0)
  const advanced = ok('advance_week', { state })
  assert.equal(advanced.report.funds.costs.salary, coreSalary)
  assert.equal(advanced.report.funds.costs.temporary, hiredTemporary.weekly_salary)
  assert.equal(Object.values(advanced.state.staff.find((entry) => entry.id === candidateId).experience).every((value) => value === 0), true)

  let committee = startWork({
    state: funded(ok('initialize', { seed: 18 }).state), offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  const committeeCandidate = prepareTemporaryCandidate(committee)
  committee = ok('hire_temporary', { state: committee, work_id: 'work_01', candidate_id: committeeCandidate }).state
  const oldDeadline = committee.works[0].deadline_week
  committee = ok('request_extension', { state: committee, work_id: 'work_01' }).state
  assert.equal(committee.staff.find((entry) => entry.id === committeeCandidate).temporary_contract.end_week, oldDeadline + 4)
})

test('M5 声望剖面：真实 WASM 临时能力分档与冻结阈值一致', () => {
  const tiers = [[99, 42, 52], [100, 42, 52], [249, 42, 52], [250, 56, 65], [9_999, 56, 65], [10_000, 66, 74], [300_000, 66, 74]]
  for (const [reputation, minimum, maximum] of tiers) {
    const state = setupTiny(17)
    state.company.reputation = reputation
    const candidateId = prepareTemporaryCandidate(state)
    const candidate = state.temporary_candidates.find((entry) => entry.staff.id === candidateId).staff
    for (const ability of [minimum - 1, maximum + 1]) {
      candidate.abilities.original_art = ability
      candidate.potential.original_art = ability
      const rejected = call('hire_temporary', { state, work_id: 'work_01', candidate_id: candidateId })
      assert.equal(rejected.error?.code, 'INVALID_INPUT', `reputation=${reputation} ability=${ability}`)
      assert.match(rejected.error.message, /临时候选能力不符合当前声望档位/)
    }
    candidate.abilities.original_art = minimum
    candidate.potential.original_art = minimum
    assert.equal(call('hire_temporary', { state, work_id: 'work_01', candidate_id: candidateId }).error, undefined)
  }
})

test('M5 声望剖面：真实 WASM 弹性工位按 T0–T7 分组映射', () => {
  const tiers = [[100, 1, 42], [250, 2, 56], [600, 2, 56], [2_000, 3, 56], [10_000, 3, 66], [60_000, 4, 66], [300_000, 4, 66]]
  for (const [reputation, capacity, ability] of tiers) {
    let state = setupTiny(17)
    state.company.reputation = reputation
    const source = state.temporary_candidates[0]
    for (let index = 0; index <= capacity; index++) {
      const entry = structuredClone(source)
      entry.staff.id = `fixture_capacity_${reputation}_${index}`
      entry.staff.employment = 'temporary'
      entry.origin = 'temporary'
      entry.expires_week = null
      entry.staff.role = '作画'
      for (const key of Object.keys(entry.staff.abilities)) entry.staff.abilities[key] = ability
      for (const key of Object.keys(entry.staff.potential)) entry.staff.potential[key] = ability
      for (const key of Object.keys(entry.staff.experience)) entry.staff.experience[key] = 0
      state.temporary_candidates = [entry]
      const result = call('hire_temporary', {
        state, work_id: 'work_01', candidate_id: entry.staff.id
      })
      if (index < capacity) {
        assert.equal(result.error, undefined, `reputation=${reputation} capacity=${capacity}`)
        state = result.state
      } else {
        assert.equal(result.error?.code, 'CAPACITY_EXCEEDED', `reputation=${reputation}`)
      }
    }
  }
})

function rejectVendorState(state, invariant) {
  const result = call('advance_week', { state })
  assert.equal(result.error?.code, 'INVALID_STATE')
  assert.match(result.error.message, invariant)
  assert.equal('state' in result, false)
}

test('INV-19：Fixture C 跨项目共享供应商 60+40 容量，终态合同释放产能', () => {
  const state = vendorFixture()
  state.contracts = [
    outsourceContract(state, 'contract_a', 'work_a', 60),
    outsourceContract(state, 'contract_b', 'work_b', 40)
  ]
  assert.ok(ok('advance_week', { state }).state)

  const oversold = structuredClone(state)
  oversold.contracts.push(outsourceContract(oversold, 'contract_c', 'work_b', 1, { work_total: 1 }))
  rejectVendorState(oversold, /INV-19/)

  const released = structuredClone(state)
  released.contracts[0].status = 'failed'
  released.contracts.push(outsourceContract(released, 'contract_c', 'work_a', 60))
  assert.ok(ok('advance_week', { state: released }).state)

  const delivered = structuredClone(state)
  delivered.contracts[0].status = 'delivered'
  delivered.contracts.push(outsourceContract(delivered, 'contract_c', 'work_a', 60))
  assert.ok(ok('advance_week', { state: delivered }).state)
})

test('INV-20：合同项目、单集容器、能力与累计交付边界一致', () => {
  const state = vendorFixture()
  state.contracts = [outsourceContract(state, 'contract_a', 'work_a')]

  const wrongWork = structuredClone(state)
  wrongWork.contracts[0].work_id = 'work_b'
  rejectVendorState(wrongWork, /INV-20/)

  const wrongEpisode = structuredClone(state)
  const episodeItem = findItem(wrongEpisode, 'work_a', 'ep01.inbetween')
  Object.assign(wrongEpisode.contracts[0], {
    item_id: episodeItem.id,
    episode_id: 'ep02',
    ability: episodeItem.ability
  })
  rejectVendorState(wrongEpisode, /INV-20/)

  const wrongAbility = structuredClone(state)
  wrongAbility.contracts[0].ability = 'direction'
  rejectVendorState(wrongAbility, /INV-20/)

  const wrongSpecialty = structuredClone(state)
  wrongSpecialty.contracts[0].ability = 'direction'
  wrongSpecialty.suppliers[0].specialties = ['planning']
  rejectVendorState(wrongSpecialty, /INV-20/)

  const cumulative = structuredClone(state)
  findItem(cumulative, 'work_a', 'ep01.inbetween').work_done = 100
  cumulative.contracts[0].work_done = 60
  cumulative.contracts.push(outsourceContract(cumulative, 'contract_b', 'work_a', 40, { work_done: 41 }))
  rejectVendorState(cumulative, /INV-20/)

  const split = structuredClone(state)
  findItem(split, 'work_a', 'ep01.inbetween').work_done = 100
  split.contracts[0].work_done = 60
  split.contracts.push(outsourceContract(split, 'contract_b', 'work_a', 40, { work_done: 40 }))
  assert.ok(ok('hash_state', { state: split }).hash)
})

function outsourceRoll(seed, week, contractId) {
  return Math.floor(draw(seed, week, Stream.production, hashText(contractId), hashText('outsource_tick')) * 10000 / 2 ** 32)
}

function outsourceTickState(id, reliability = 80, overrides = {}) {
  const state = setupTiny(42)
  state.suppliers = [{
    id: 'supplier_shared', name: '共享协力供应商', specialties: ['animation'],
    capacity_per_week: 100, quality: 70, speed: 60, price_per_unit: 40,
    reliability, unlocked_week: 0
  }]
  findItem(state, 'work_01', 'ep01.storyboard').work_done = 100
  state.contracts = [outsourceContract(state, id, 'work_01', 60, overrides)]
  return state
}

function contractIdForRoll(predicate, reliability = 80, start = 0) {
  const threshold = 10000 - 20 * (100 - reliability)
  for (let i = start; i < start + 10000; i++) {
    const id = `contract_${i}`
    const roll = outsourceRoll(42, 0, id)
    if (predicate(roll, reliability * 100, threshold)) return id
  }
  throw new Error('找不到外包随机区间夹具')
}

// ---- M0 命令 9：sign_outsourcing（weekly_cap 按 DEC-VENDOR-003，due_week 按 DECISION_LOG 推导）----

function outsourcedState() {
  let state = setupTiny(42)
  // 固定供应商数值，公式测试不依赖内置目录的平衡参数。
  Object.assign(state.suppliers.find((entry) => entry.id === 'supplier_douga'), {
    capacity_per_week: 700, speed: 35, price_per_unit: 3200, quality: 58, reliability: 75, unlocked_week: 0
  })
  state.works[0].episodes[0].stages
    .flatMap((stage) => stage.items)
    .find((item) => item.key === 'storyboard').work_done = 100
  return state
}

test('initialize 自带基础供应商目录，按周解锁', () => {
  const state = ok('initialize', { seed: 7 }).state
  assert.equal(state.suppliers.length, 6)
  assert.deepEqual(state.suppliers.map((supplier) => supplier.id), [
    'supplier_genga', 'supplier_genga_sub', 'supplier_douga',
    'supplier_sound', 'supplier_edit', 'supplier_douga_hi'
  ])
  const edit = state.suppliers.find((supplier) => supplier.id === 'supplier_edit')
  assert.equal(edit.unlocked_week, 8)
  assert.deepEqual(edit.specialties, ['photography'])
})

test('sign_outsourcing：weekly_cap/due_week/签约费与台账按公式落地', () => {
  const state = outsourcedState()
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  const receipt = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  // base_cap = floor(700×35/100) = 245；weekly_cap = min(700, 100, 245) = 100
  assert.equal(receipt.weekly_cap, 100)
  // N = ceil(100/100) = 1；normal 缓冲 ceil(1/4)+1 = 2 → due = 0 + 1 + 2
  assert.equal(receipt.due_week, 3)
  assert.equal(receipt.fee_total, 100 * 3200)
  const contract = receipt.state.contracts[0]
  assert.equal(contract.episode_id, 'ep01')
  assert.equal(contract.ability, 'animation')
  assert.equal(contract.status, 'active')
  assert.equal(contract.fee_paid, contract.fee_total)
  assert.equal(contract.signed_week, 0)
  const entry = receipt.state.finance.entries.find((row) => row.category === 'outsourcing')
  assert.equal(entry.amount, -320000)
  assert.equal(entry.work_id, 'work_01')
  assert.equal(receipt.state.finance.balance, state.finance.balance - 320000)

  // 周结算应把外包结果写进回执日志（延误/返工/交付都只在这里出现，不做弹窗）
  const advanced = ok('advance_week', { state: receipt.state })
  assert.equal(advanced.report.outsourcing.length, 1)
  assert.equal(advanced.report.outsourcing[0].contract_id, receipt.contract_id)
  assert.ok(['delivered', 'delay', 'rework'].includes(advanced.report.outsourcing[0].kind))
})

test('sign_outsourcing：emergency 加急价 140%、缓冲更短', () => {
  const state = outsourcedState()
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  const normal = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  const urban = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'emergency'
  })
  assert.equal(urban.fee_total, Math.floor(100 * 3200 * 140 / 100))
  assert.equal(urban.fee_total, normal.fee_total * 140 / 100)
  // emergency 缓冲 ceil(1×15/100) = 1 → due = 0 + 1 + 1
  assert.equal(urban.due_week, 2)
  assert.ok(urban.due_week < normal.due_week)
})

test('供应商目录产能足以覆盖十集 TV 的外包需求（52 周窗口）', () => {
  // 这是"目录数值不是随手填的"的可证伪断言：按每周 base_cap 汇总，需求必须能在
  // 40 周内买光（给解锁周、排期与返工留 12 周余量）。改小 capacity 或调大可外包量都会红。
  const blueprint = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const demand = new Map()
  for (const item of blueprint.episode.filter((entry) => entry.outsourceable)) {
    demand.set(item.ability, (demand.get(item.ability) ?? 0) + item.work_total * blueprint.episode_count)
  }
  const state = ok('initialize', { seed: 7 }).state
  const weeklyCap = new Map()
  for (const supplier of state.suppliers) {
    const base = Math.max(1, Math.floor(supplier.capacity_per_week * supplier.speed / 100))
    for (const ability of supplier.specialties) weeklyCap.set(ability, (weeklyCap.get(ability) ?? 0) + base)
  }
  for (const [ability, points] of demand) {
    const cap = weeklyCap.get(ability) ?? 0
    assert.ok(cap > 0, `${ability} 没有可用供应商`)
    const weeks = Math.ceil(points / cap)
    assert.ok(weeks <= 40, `${ability} 需 ${weeks} 周才能买光 ${points} 点，超出 40 周裕度（每周 ${cap} 点）`)
  }
  assert.deepEqual([...demand.values()].reduce((a, b) => a + b, 0), 15200)
})

test('sign_outsourcing：守卫齐全且失败原子', () => {
  const base = outsourcedState()
  const inbetween = findItem(base, 'work_01', 'ep01.inbetween')
  const common = findItem(base, 'work_01', 'common.series_comp')
  const notOutsourceable = findItem(base, 'work_01', 'ep01.background')
  const before = ok('hash_state', { state: base }).hash
  const reject = (payload, code) => {
    const result = call('sign_outsourcing', { state: base, ...payload })
    assert.equal(result.error?.code, code, JSON.stringify(result.error))
    assert.equal('state' in result, false, '失败命令不得返回半状态')
    assert.equal(ok('hash_state', { state: base }).hash, before)
  }

  reject({ work_id: 'work_01', item_id: common.id, supplier_id: 'supplier_genga', work_total: 10, mode: 'normal' }, 'INVALID_INPUT')
  reject({ work_id: 'work_01', item_id: notOutsourceable.id, supplier_id: 'supplier_genga', work_total: 10, mode: 'normal' }, 'INVALID_INPUT')
  reject({ work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_genga', work_total: 10, mode: 'normal' }, 'INVALID_INPUT')
  reject({ work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 0, mode: 'normal' }, 'INVALID_INPUT')
  reject({ work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 101, mode: 'normal' }, 'INVALID_INPUT')
  reject({ work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_none', work_total: 10, mode: 'normal' }, 'NOT_FOUND')
  reject({ work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 10, mode: 'rush' }, 'INVALID_INPUT')

  // 上游未解锁
  const locked = outsourcedState()
  findItem(locked, 'work_01', 'ep01.storyboard').work_done = 0
  const lockedBefore = ok('hash_state', { state: locked }).hash
  const unmet = call('sign_outsourcing', {
    state: locked, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 10, mode: 'normal'
  })
  assert.equal(unmet.error?.code, 'DEPENDENCY_UNMET')
  assert.equal('state' in unmet, false)
  assert.equal(ok('hash_state', { state: locked }).hash, lockedBefore)

  // 供应商尚未解锁（第 8 周才开放的剪辑工房）
  const early = outsourcedState()
  early.suppliers.find((entry) => entry.id === 'supplier_edit').specialties = ['animation']
  const earlyBefore = ok('hash_state', { state: early }).hash
  const notYet = call('sign_outsourcing', {
    state: early, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_edit', work_total: 10, mode: 'normal'
  })
  assert.equal(notYet.error?.code, 'NOT_FOUND')
  assert.equal('state' in notYet, false)
  assert.equal(ok('hash_state', { state: early }).hash, earlyBefore)

  // 剩余周数不足以完成：把 supplier 周产能压到 40 点/周，100 点需要 3 周，只剩 2 周
  const rushed = outsourcedState()
  const slow = rushed.suppliers.find((entry) => entry.id === 'supplier_douga')
  slow.capacity_per_week = 200
  slow.speed = 20
  rushed.works[0].deadline_week = 2
  const rushedBefore = ok('hash_state', { state: rushed }).hash
  const tooLate = call('sign_outsourcing', {
    state: rushed, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  assert.equal(tooLate.error?.code, 'INVALID_INPUT', '需要 3 周但只剩 2 周，应拒绝签下必定违约的合同')
  assert.equal('state' in tooLate, false)
  assert.equal(ok('hash_state', { state: rushed }).hash, rushedBefore)

  // 现金不足
  const poor = outsourcedState()
  poor.finance.opening_funds = 1000
  poor.finance.balance = 1000
  const poorBefore = ok('hash_state', { state: poor }).hash
  const noCash = call('sign_outsourcing', {
    state: poor, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  assert.equal(noCash.error?.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in noCash, false)
  assert.equal(ok('hash_state', { state: poor }).hash, poorBefore)
})

test('sign_outsourcing：产能是供应商级共享池，排满后拒绝', () => {
  let state = outsourcedState()
  const supplier = state.suppliers.find((entry) => entry.id === 'supplier_genga')
  supplier.capacity_per_week = 200
  supplier.speed = 100   // base_cap = 200，但单份合同仍受 work_total 限制
  // 造第二个 drawing 可外包项，才有多份合同可签（tiny 的 background 默认不可外包）
  findItem(state, 'work_01', 'ep01.background').outsourceable = true
  const work = state.works[0]
  const art = work.episodes[0].stages.find((stage) => stage.key === 'art_visual')
  art.items.push({
    id: 'work_01.ep01.background_b', key: 'background_b', ability: 'original_art', secondary_ability: 'photography',
    polish_work_done: 0, polish_weeks: 0, work_total: 100, work_done: 0,
    deliver_at: 1000, deps: ['work_01.ep01.storyboard'], is_gate: false, outsourceable: true,
    quality_weight_permille: 0, core_aesthetic: false,
    in_house_points: 0, in_house_ability_centi_sum: 0, external_points: 0,
    external_quality_milli_sum: 0, external_min_quality: 0,
    quality: { story: 0, direction: 0, drawing: 0, animation: 0, art: 0, sound: 0 },
    contributors: []
  })
  const first = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: 'work_01.ep01.background', supplier_id: 'supplier_genga', work_total: 100, mode: 'normal'
  })
  assert.equal(first.weekly_cap, 100)
  const second = ok('sign_outsourcing', {
    state: first.state, work_id: 'work_01', item_id: 'work_01.ep01.background_b', supplier_id: 'supplier_genga', work_total: 100, mode: 'normal'
  })
  assert.equal(second.weekly_cap, 100)
  const beforeThird = ok('hash_state', { state: second.state }).hash
  const third = call('sign_outsourcing', {
    state: second.state, work_id: 'work_01', item_id: 'work_01.ep01.background_b', supplier_id: 'supplier_genga', work_total: 33, mode: 'normal'
  })
  assert.equal(third.error?.code, 'CAPACITY_EXCEEDED', '共享池用满后不得再签')
  assert.equal('state' in third, false)
  assert.equal(ok('hash_state', { state: second.state }).hash, beforeThird)
})

test('外包周结算：坐标与 JS oracle 一致，正常/延误/返工区间和返工下限正确', () => {
  const cases = [
    { name: '正常', predicate: (roll, normal) => roll < normal, delivered: 60, itemDone: 60, reported: 50, status: 'delivered' },
    { name: '延误', predicate: (roll, normal, rework) => roll >= normal && roll < rework, delivered: 10, itemDone: 10, reported: 0, status: 'active' },
    { name: '返工', predicate: (roll, normal, rework) => roll >= rework, delivered: 5, itemDone: 5, reported: -15, status: 'active' }
  ]
  for (const fixture of cases) {
    const id = contractIdForRoll(fixture.predicate)
    const state = outsourceTickState(id, 80, { work_done: fixture.name === '返工' ? 20 : 10 })
    findItem(state, 'work_01', 'ep01.inbetween').work_done = fixture.name === '返工' ? 20 : 10
    const result = ok('advance_week', { state })
    const advanced = result.state
    assert.equal(advanced.contracts[0].work_done, fixture.delivered, fixture.name)
    assert.equal(findItem(advanced, 'work_01', 'ep01.inbetween').work_done, fixture.itemDone, fixture.name)
    assert.equal(advanced.contracts[0].status, fixture.status, fixture.name)
    const reportItem = result.report.works[0].items.find((item) => item.item_id === 'work_01.ep01.inbetween')
    assert.equal(reportItem?.points ?? 0, fixture.reported, `${fixture.name}外包净变化应进入周回执`)
  }
  const floorId = contractIdForRoll((roll, normal, rework) => roll >= rework)
  const floorState = outsourceTickState(floorId, 80, { work_done: 2 })
  findItem(floorState, 'work_01', 'ep01.inbetween').work_done = 2
  const floorResult = ok('advance_week', { state: floorState })
  const floored = floorResult.state
  assert.equal(floored.contracts[0].work_done, 0)
  assert.equal(findItem(floored, 'work_01', 'ep01.inbetween').work_done, 0)
  assert.equal(floorResult.report.works[0].items.find((item) => item.item_id === 'work_01.ep01.inbetween').points, -2)
})

test('外包返工不得把已开工工作项扣成 0（INV-12 回归）', () => {
  // 同一工作项先被社内员工做过（contributors 非空），再抽到返工：工作项侧只能扣到 1，
  // 否则「未开工项不得有参与者」会把合法状态判红，整周结算返回 INTERNAL_ERROR。
  const id = contractIdForRoll((roll, normal, rework) => roll >= rework)
  const state = outsourceTickState(id, 80, { work_done: 2 })
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  item.work_done = 2
  item.contributors = ['staff_ka']
  const result = ok('advance_week', { state })
  assert.equal(findItem(result.state, 'work_01', 'ep01.inbetween').work_done, 1)
  assert.equal(result.state.contracts[0].work_done, 1)
  assert.equal(result.report.works[0].items.find((entry) => entry.item_id === item.id).points, -1)
})

test('外包周交付写入质量：样本来自供应商 quality，并受依赖上限约束', () => {
  // 案例 A：上游分镜质量 100 → 上限 100，供应商 70 分的样本应原样写入（65–75 区间）
  const build = (upstreamQuality) => {
    const state = outsourceTickState('contract_quality', 100)
    const upstream = findItem(state, 'work_01', 'ep01.storyboard')
    upstream.work_done = upstream.work_total
    for (const dim of Object.keys(upstream.quality)) upstream.quality[dim] = upstreamQuality
    findItem(state, 'work_01', 'ep01.inbetween').work_done = 0
    return state
  }
  const high = ok('advance_week', { state: build(100) })
  const highItem = findItem(high.state, 'work_01', 'ep01.inbetween')
  const highDims = Object.values(highItem.quality)
  assert.equal(highDims.filter((value) => value > 0).length, 6, '首次接触铺满六维')
  assert.ok(highDims.every((value) => value >= 65 && value <= 75), `供应商 70 分应落 65–75：${JSON.stringify(highDims)}`)

  // 案例 B：上游质量 0 → 上限 40，供应商再高也压不破这条线
  const low = ok('advance_week', { state: build(0) })
  const lowItem = findItem(low.state, 'work_01', 'ep01.inbetween')
  const lowDims = Object.values(lowItem.quality)
  assert.ok(lowDims.every((value) => value === 40), `依赖质量 0 时上限为 40：${JSON.stringify(lowDims)}`)
})

test('外包周结算：同项按剩余需求比例、最大余数及 weekly_cap 分配', () => {
  const normal = (roll, threshold) => roll < threshold
  const aId = contractIdForRoll(normal)
  let bId = contractIdForRoll(normal, 80, 1)
  const capped = outsourceTickState(aId, 80, { work_total: 60, work_done: 40, weekly_cap: 20 })
  capped.contracts.push(outsourceContract(capped, bId, 'work_01', 40, { work_total: 40, work_done: 20 }))
  findItem(capped, 'work_01', 'ep01.inbetween').work_done = 60
  const cappedResult = ok('advance_week', { state: capped })
  assert.deepEqual(cappedResult.state.contracts.map((contract) => contract.work_done), [60, 40])
  assert.equal(findItem(cappedResult.state, 'work_01', 'ep01.inbetween').work_done, 100)
  assert.deepEqual(cappedResult.state.contracts.map((contract) => contract.status), ['delivered', 'delivered'])
  assert.equal(cappedResult.report.works[0].items.find((item) => item.item_id === 'work_01.ep01.inbetween').points, 40)

  const remainder = outsourceTickState(aId, 80, { work_total: 20, weekly_cap: 20 })
  remainder.contracts.push(outsourceContract(remainder, bId, 'work_01', 30, { work_total: 30, weekly_cap: 30 }))
  findItem(remainder, 'work_01', 'ep01.inbetween').work_done = 96
  const remainderResult = ok('advance_week', { state: remainder })
  assert.deepEqual(remainderResult.state.contracts.map((contract) => contract.work_done), [2, 2])
  assert.equal(findItem(remainderResult.state, 'work_01', 'ep01.inbetween').work_done, 100)
  assert.equal(remainderResult.report.works[0].items.find((item) => item.item_id === 'work_01.ep01.inbetween').points, 4)
})

test('外包周结算：封顶后余量按剩余权重重分配，不漏分', () => {
  const state = outsourceTickState('contract_a', 100, { work_total: 25, weekly_cap: 27 })
  state.contracts.push(
    outsourceContract(state, 'contract_b', 'work_01', 27, { work_total: 1 }),
    outsourceContract(state, 'contract_c', 'work_01', 5, { work_total: 10 })
  )
  findItem(state, 'work_01', 'ep01.inbetween').work_done = 70
  const result = ok('advance_week', { state })
  const delivered = Object.fromEntries(result.state.contracts.map((contract) => [contract.work_total, contract.work_done]))
  assert.deepEqual(delivered, { 1: 1, 10: 5, 25: 24 })
  assert.equal(findItem(result.state, 'work_01', 'ep01.inbetween').work_done, 100)
  assert.equal(result.report.works[0].items.find((item) => item.item_id === 'work_01.ep01.inbetween').points, 30)
})

test('外包周结算：截止周正常交付优先，未完成转 failed 并释放产能', () => {
  const normal = (roll, threshold) => roll < threshold
  const doneId = contractIdForRoll(normal)
  const done = outsourceTickState(doneId, 80, { due_week: 1, work_total: 10, weekly_cap: 10 })
  const doneResult = ok('advance_week', { state: done }).state
  assert.equal(doneResult.contracts[0].status, 'delivered')

  const lateId = contractIdForRoll((roll, threshold, rework) => roll >= threshold && roll < rework)
  const late = outsourceTickState(lateId, 80, { due_week: 1 })
  const lateResult = ok('advance_week', { state: late }).state
  assert.equal(lateResult.contracts[0].status, 'failed')
  lateResult.contracts.push(outsourceContract(lateResult, 'replacement', 'work_01', 100))
  assert.ok(ok('hash_state', { state: lateResult }).hash)

  const notYet = outsourceTickState(lateId, 80, { due_week: 2 })
  const pendingResult = ok('advance_week', { state: notYet }).state
  assert.equal(pendingResult.contracts[0].status, 'active')
})

test('外包防篡改：公共项与 gate 即使标记可外包也拒绝，失败命令保持原子', () => {
  for (const itemId of ['common.series_comp', 'ep01.master']) {
    const state = outsourceTickState('contract_guard', 80)
    const item = findItem(state, 'work_01', itemId)
    item.outsourceable = true
    state.contracts[0].item_id = item.id
    state.contracts[0].ability = item.ability
    state.suppliers[0].specialties = ['animation', item.ability]
    state.contracts[0].episode_id = itemId.startsWith('ep01.') ? 'ep01' : null
    const before = JSON.stringify(state)
    const rejected = call('advance_week', { state })
    assert.equal(rejected.error.code, 'INVALID_STATE')
    assert.match(rejected.error.message, /只能承接可外包/)
    assert.equal(JSON.stringify(state), before)
    assert.equal('state' in rejected, false)
  }
})

test('公司关闭预演：活动外包合同随原状态终态化，不留 active 容量', () => {
  const state = outsourceTickState('contract_closing', 80)
  const closed = ok('end_company', { state, reason: 'manual' }).state
  assert.equal(closed.company.status, 'closing')
  assert.equal(closed.contracts[0].status, 'failed')
  assert.ok(ok('hash_state', { state: closed }).hash)
})

test('INV-19/20：供应商与合同严格载荷、引用、ID 和溢出检查', () => {
  const state = vendorFixture()
  state.contracts = [outsourceContract(state, 'contract_a', 'work_a')]
  const probes = [
    [(probe) => { delete probe.suppliers[0].reliability }, /INV-01 Supplier/],
    [(probe) => { probe.suppliers[0].unknown = true }, /INV-01 Supplier/],
    [(probe) => { probe.suppliers[0].specialties = ['planning', 'planning'] }, /INV-01 Supplier/],
    [(probe) => { probe.suppliers[0].capacity_per_week = 0 }, /INV-01 Supplier/],
    [(probe) => { delete probe.contracts[0].fee_paid }, /INV-01 OutsourceContract/],
    [(probe) => { probe.contracts[0].unknown = true }, /INV-01 OutsourceContract/],
    [(probe) => { probe.contracts[0].fee_paid = 2401 }, /INV-01 OutsourceContract/],
    [(probe) => { probe.contracts[0].supplier_id = 'missing' }, /INV-20/],
    [(probe) => { probe.contracts[0].id = 'supplier_shared' }, /INV-02/],
    [(probe) => { probe.contracts[0].weekly_cap = JSON.rawJSON('9223372036854775807') }, /INV-19/],
    [(probe) => {
      const maxInt64 = JSON.rawJSON('9223372036854775807')
      probe.contracts[0].work_total = maxInt64
      probe.contracts[0].work_done = maxInt64
      probe.contracts.push(outsourceContract(probe, 'contract_b', 'work_a', 40, { work_total: 1, work_done: 1 }))
    }, /INV-20/]
  ]
  for (const [mutate, invariant] of probes) {
    const probe = structuredClone(state)
    mutate(probe)
    rejectVendorState(probe, invariant)
  }
  for (const field of ['suppliers', 'contracts']) {
    const probe = structuredClone(state)
    delete probe[field]
    assert.equal(call('hash_state', { state: probe }).error?.code, 'INVALID_INPUT')
    probe[field] = {}
    assert.equal(call('hash_state', { state: probe }).error?.code, 'INVALID_INPUT')
  }
})

test('供应商、合同与专业数组顺序不影响规范化哈希', () => {
  const state = vendorFixture()
  state.contracts = [
    outsourceContract(state, 'contract_a', 'work_a', 60),
    outsourceContract(state, 'contract_b', 'work_b', 40)
  ]
  state.suppliers[0].specialties = ['animation', 'drawing']
  const reordered = structuredClone(state)
  reordered.suppliers.reverse()
  reordered.contracts.reverse()
  reordered.suppliers[0].specialties.reverse()
  assert.equal(ok('hash_state', { state }).hash, ok('hash_state', { state: reordered }).hash)
})

function committeeFixture() {
  return startWork({
    state: funded(ok('initialize', { seed: 7 }).state),
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
}

function rejectPartnershipState(state, invariant) {
  const result = call('advance_week', { state })
  assert.equal(result.error?.code, 'INVALID_STATE', `expected ${invariant}, got ${JSON.stringify(result)}`)
  assert.match(result.error.message, invariant)
  assert.equal('state' in result, false)
}

const zeroOverhead = () => ({
  domestic_streaming: 0, overseas: 0, merchandise: 0, music: 0, tv: 0, bd_dvd: 0
})

function m4Fixture({ fixed = 0, overhead = zeroOverhead(), partners = ['partner_tv', 'partner_stream'], percent = 50 } = {}) {
  const state = funded(ok('initialize', { seed: 7 }).state)
  const offer = state.market.slots.find((entry) => entry.id === 'offer_01')
  offer.fixed_prelaunch_cost = fixed
  offer.channel_overhead_bps = overhead
  return ok('start_work', { state, offer_id: offer.id, mode: 'committee', percent, committee_partner_ids: partners }).state
}

function keepChannels(state, windows) {
  for (const window of ['domestic_streaming', 'overseas', 'merchandise', 'music', 'tv', 'bd_dvd']) {
    if (!windows.includes(window)) state.works[0].offer.channel_potentials[window] = 0
  }
  return state
}

function setChannelGross(state, window, target) {
  const work = state.works[0]
  work.offer.channel_potentials[window] = 1
  const previewState = structuredClone(state)
  completeWork(previewState, work.id, 80)
  const preview = ok('deliver_work', { state: previewState, work_id: work.id }).report
  const line = preview.channels.find((entry) => entry.window === window)
  assert.ok(line, `missing channel ${window}`)
  const factors = [line.quality_factor, line.heat_factor, line.reputation_factor, line.tv_multiplier]
  const grossAt = (potential) => factors.reduce((gross, factor) => Math.floor(gross * factor / 1000), potential)
  let low = 1
  let high = Math.max(target * 100, target)
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (grossAt(middle) >= target) high = middle
    else low = middle + 1
  }
  assert.equal(grossAt(low), target)
  work.offer.channel_potentials[window] = low
  return line
}

test('M4：新立项冻结默认前置成本、六渠道抽成与逐伙伴份额', () => {
  const state = ok('start_work', {
    state: funded(ok('initialize', { seed: 7 }).state), offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  const work = state.works[0]
  assert.equal(work.offer.fixed_prelaunch_cost, Math.floor(work.offer.contract_budget / 10))
  assert.deepEqual(work.offer.channel_overhead_bps, {
    domestic_streaming: 1500, overseas: 2500, merchandise: 2000, music: 1500, tv: 0, bd_dvd: 0
  })
  assert.deepEqual(state.committees[0].members.map((member) => member.share_bps), [2500, 2500])
})

test('M4：大额正预算冻结默认前置成本时不溢出', () => {
  const state = ok('initialize', { seed: 7 }).state
  state.market.slots[0].contract_budget = 100000000000000000
  state.finance.opening_funds += 100000000000000000
  state.finance.balance += 100000000000000000
  const started = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' })
  assert.equal(started.state.works[0].offer.fixed_prelaunch_cost, 10000000000000000)
})

test('M4 兼容：旧企划立项不写 share_bps，净池 6 仍按公司 10% 两份额分得 1', () => {
  const started = startWork({
    state: funded(ok('initialize', { seed: 7 }).state), offer_id: 'offer_01', mode: 'committee', percent: 10,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  assert.equal(started.state.committees[0].members.every((member) => !Object.hasOwn(member, 'share_bps')), true)
  keepChannels(started.state, ['domestic_streaming'])
  setChannelGross(started.state, 'domestic_streaming', 6)
  completeWork(started.state, 'work_01', 80)
  const delivered = ok('deliver_work', { state: started.state, work_id: 'work_01' })
  assert.equal(delivered.report.committee_pool, 6)
  assert.equal(delivered.report.commercial_share, 1)
  assert.equal(Object.hasOwn(delivered.state.archive.works[0], 'commercial_allocations'), false)
})

test('M4：毛收入 1003、渠道费 100、前置成本 101，余数按伙伴 id 字典序分配', () => {
  let state = m4Fixture({ fixed: 101, overhead: { ...zeroOverhead(), domestic_streaming: 1000 } })
  keepChannels(state, ['domestic_streaming'])
  setChannelGross(state, 'domestic_streaming', 1003)
  completeWork(state, 'work_01', 80)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const report = delivered.report
  const line = report.channels[0]
  assert.equal(line.gross, 1003)
  assert.equal(line.channel_fee_permille, 1000)
  assert.equal(line.channel_fee, 100)
  assert.equal(line.net, 802)
  assert.equal(report.committee_pool, 802)
  assert.deepEqual(report.commercial_allocations, [
    { participant_id: 'company_01', share_bps: 5000, amount: 401 },
    { participant_id: 'partner_stream', share_bps: 2500, amount: 201 },
    { participant_id: 'partner_tv', share_bps: 2500, amount: 200 }
  ])
  assert.equal(report.commercial_share, 401)
  assert.equal(report.investor_share, 401)
  assert.equal(report.fixed_prelaunch_cost, 101)
  assert.equal(report.fixed_prelaunch_cost_paid, 101)
  assert.equal(report.fixed_prelaunch_cost_waived, 0)
  assert.equal(report.net_received, 300)
  const prelaunch = delivered.state.finance.entries.filter((entry) =>
    entry.work_id === 'work_01' && entry.category === 'distribution' && entry.id.endsWith('.prelaunch'))
  assert.equal(prelaunch.length, 1)
  assert.equal(prelaunch[0].amount, -101)
  const record = delivered.state.archive.works[0]
  assert.equal(record.finance_summary.costs.distribution, 101)
  assert.equal(record.finance_summary.total_costs,
    Object.values(record.finance_summary.costs).reduce((sum, amount) => sum + amount, 0))
  assert.equal(ok('hash_state', { state: delivered.state }).hash.length > 0, true)
  assert.equal(call('deliver_work', { state: delivered.state, work_id: 'work_01' }).error?.code, 'NOT_FOUND')
})

test('M4：非整除池按最大余数法逐伙伴分配且总额严格相等', () => {
  let state = m4Fixture()
  keepChannels(state, ['domestic_streaming'])
  setChannelGross(state, 'domestic_streaming', 1001)
  state.committees[0].members.find((member) => member.partner_id === 'partner_stream').share_bps = 2000
  state.committees[0].members.find((member) => member.partner_id === 'partner_tv').share_bps = 3000
  completeWork(state, 'work_01', 80)
  const report = ok('deliver_work', { state, work_id: 'work_01' }).report
  assert.equal(report.committee_pool, 1001)
  assert.deepEqual(report.commercial_allocations.map((entry) => entry.amount), [501, 200, 300])
  assert.equal(report.commercial_allocations.reduce((sum, entry) => sum + entry.amount, 0), 1001)
})

test('M4：外部代理费替换渠道抽成，不叠加；BD 独立且不承担前置成本', () => {
  let state = m4Fixture({
    fixed: 101, overhead: { ...zeroOverhead(), domestic_streaming: 4000 }, partners: ['partner_tv']
  })
  state.company.reputation = 100
  keepChannels(state, ['domestic_streaming', 'bd_dvd'])
  setChannelGross(state, 'domestic_streaming', 10000)
  setChannelGross(state, 'bd_dvd', 1001)
  completeWork(state, 'work_01', 80)
  const report = ok('deliver_work', { state, work_id: 'work_01' }).report
  const domestic = report.channels.find((line) => line.window === 'domestic_streaming')
  const bd = report.channels.find((line) => line.window === 'bd_dvd')
  assert.equal(domestic.agency_fee_permille, 450)
  assert.equal(domestic.channel_fee_permille, 4500)
  assert.equal(domestic.channel_fee, 4500)
  assert.equal(domestic.net, 5399)
  assert.equal(bd.gross, 1001)
  assert.equal(bd.channel_fee_permille, 0)
  assert.equal(bd.channel_fee, 0)
  assert.equal(bd.net, 500)
  assert.equal(bd.owner, 'company')
  assert.equal(report.fixed_prelaunch_cost, 101)
  assert.equal(report.fixed_prelaunch_cost_paid, 101)
  assert.equal(report.committee_pool, 5399)
  assert.equal(report.company_received, bd.net + 2700)
})

test('M4：TV 外部代理费可非零，并替换恒零的 Offer 渠道抽成', () => {
  let state = m4Fixture({ fixed: 101, overhead: { ...zeroOverhead(), tv: 0 }, partners: ['partner_stream'] })
  state.company.reputation = 100
  keepChannels(state, ['tv'])
  setChannelGross(state, 'tv', 1001)
  completeWork(state, 'work_01', 80)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const line = delivered.report.channels[0]
  assert.equal(line.gross, 1001)
  assert.equal(line.agency_fee_permille, 450)
  assert.equal(line.channel_fee_permille, 4500)
  assert.equal(line.channel_fee, 450)
  assert.equal(line.net, 450)
  assert.equal(delivered.report.committee_pool, 450)
  assert.equal(delivered.state.archive.works[0].fixed_prelaunch_cost_paid, 101)
})

test('M4：承制固定成本只扣现金一次，不改变 BD 公司所得', () => {
  const state = funded(ok('initialize', { seed: 7 }).state)
  const offer = state.market.slots.find((entry) => entry.id === 'offer_01')
  offer.fixed_prelaunch_cost = 101
  offer.channel_overhead_bps = zeroOverhead()
  let started = ok('start_work', { state, offer_id: offer.id, mode: 'contract' }).state
  keepChannels(started, ['bd_dvd'])
  setChannelGross(started, 'bd_dvd', 1001)
  completeWork(started, 'work_01', 80)
  const delivered = ok('deliver_work', { state: started, work_id: 'work_01' })
  const record = delivered.state.archive.works[0]
  assert.equal(record.bd_revenue, 500)
  assert.equal(record.company_received, 500)
  assert.equal(record.committee_pool, 0)
  assert.deepEqual(record.commercial_allocations, [])
  assert.equal(record.fixed_prelaunch_cost_paid, 101)
  assert.equal(record.finance_summary.costs.distribution, 101)
  assert.equal(delivered.report.net_received, 399)
  assert.equal(delivered.state.finance.entries.filter((entry) => entry.id.endsWith('.prelaunch')).length, 1)
})

test('M4：电视服务与前置成本共用 distribution，但分别与流水精确对账', () => {
  let state = m4Fixture({ fixed: 101, partners: ['partner_stream', 'partner_pub'] })
  state = addIdleSupervisor(state)
  const purchased = ok('buy_tv_service', { state, work_id: 'work_01' })
  const serviceCost = purchased.state.works[0].tv_service.paid
  keepChannels(purchased.state, ['domestic_streaming'])
  setChannelGross(purchased.state, 'domestic_streaming', 1001)
  completeWork(purchased.state, 'work_01', 80)
  const delivered = ok('deliver_work', { state: purchased.state, work_id: 'work_01' })
  const record = delivered.state.archive.works[0]
  assert.equal(record.finance_summary.costs.distribution, serviceCost + 101)
  assert.equal(record.fixed_prelaunch_cost_paid, 101)
  assert.equal(delivered.state.finance.entries.filter((entry) => entry.id.endsWith('.prelaunch')).length, 1)
  assert.ok(ok('hash_state', { state: delivered.state }).hash)
})

test('M4：固定成本高于非 BD 净池时池归零，不产生负池或负分账', () => {
  let state = m4Fixture({ fixed: 2000 })
  keepChannels(state, ['domestic_streaming'])
  setChannelGross(state, 'domestic_streaming', 1000)
  completeWork(state, 'work_01', 80)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const record = delivered.state.archive.works[0]
  assert.equal(record.committee_pool, 0)
  assert.equal(record.commercial_allocations.every((entry) => entry.amount === 0), true)
  assert.equal(record.channel_breakdown[0].net, 0)
  assert.equal(record.fixed_prelaunch_cost_paid, 2000)
  assert.equal(record.finance_summary.costs.distribution, 2000)
  assert.equal(delivered.state.finance.balance >= 0, true)
})

test('M4：强制终局同时有商业收入和扣罚时，先付固定成本再按现金封顶扣罚', () => {
  let state = m4Fixture({ fixed: 1000, partners: ['partner_stream'] })
  state.company.reputation = 100
  keepChannels(state, ['domestic_streaming'])
  setChannelGross(state, 'domestic_streaming', 100000)
  state = forceCash(state, 500)
  state.events.pending.push(terminalEvent('work_01', { cost: 400 }))
  const closing = ok('advance_week', { state }).state
  assert.equal(closing.finance.balance, 100)
  const settled = ok('finalize_delivery', { state: closing, work_id: 'work_01' })
  const record = settled.state.archive.works[0]
  assert.ok(record.finance_summary.commercial_share > 0)
  assert.equal(record.finance_summary.commercial_share, settled.report.commercial_share)
  assert.equal(record.fixed_prelaunch_cost_paid, 1000)
  assert.equal(record.fixed_prelaunch_cost_waived, 0)
  assert.ok(record.finance_summary.penalty > 0)
  assert.ok(settled.report.penalty_waived > 0)
  assert.equal(settled.state.finance.balance, 0)
})

test('M4：强制终局按扣费后公司分账封顶实付，零现金也不透支', () => {
  let state = m4Fixture({ fixed: 6000 })
  keepChannels(state, ['domestic_streaming'])
  setChannelGross(state, 'domestic_streaming', 16000)
  completeWork(state, 'work_01', 80)
  for (const item of allItems(state, 'work_01')) if (item.is_gate) item.work_done = 0
  state = forceCash(state, 0)
  const closing = ok('advance_week', { state }).state
  assert.equal(closing.company.status, 'closing')
  const settled = ok('finalize_delivery', { state: closing, work_id: 'work_01' })
  const record = settled.state.archive.works[0]
  assert.equal(record.committee_pool, 6400)
  assert.equal(record.commercial_allocations.find((entry) => entry.participant_id === 'company_01').amount, 3200)
  assert.equal(record.fixed_prelaunch_cost_paid, 3200)
  assert.equal(record.fixed_prelaunch_cost_waived, 2800)
  assert.equal(record.finance_summary.costs.distribution, 3200)
  assert.equal(settled.state.finance.balance, 0)
  const settledHash = ok('hash_state', { state: settled.state }).hash
  const entryCount = settled.state.finance.entries.length
  const repeated = call('finalize_delivery', { state: settled.state, work_id: 'work_01' })
  assert.equal(repeated.error?.code, 'COMPANY_ENDED')
  assert.equal('state' in repeated, false)
  assert.equal(ok('hash_state', { state: settled.state }).hash, settledHash)
  assert.equal(settled.state.finance.entries.length, entryCount)
  assert.equal(settled.state.archive.works.length, 1)
})

test('M4：中止不产生商业收入或前置成本支出', () => {
  const state = m4Fixture({ fixed: 101 })
  const result = ok('abort_work', { state, work_id: 'work_01' })
  const record = result.state.archive.works[0]
  assert.equal(record.fixed_prelaunch_cost, 0)
  assert.equal(record.fixed_prelaunch_cost_paid, 0)
  assert.equal(record.fixed_prelaunch_cost_waived, 0)
  assert.deepEqual(record.channel_breakdown, [])
  assert.equal(result.state.finance.entries.some((entry) => entry.id.endsWith('.prelaunch')), false)
})

test('M4：正常交付现金不足原子拒绝，不写入流水或归档', () => {
  const state = m4Fixture()
  keepChannels(state, [])
  state.works[0].offer.fixed_prelaunch_cost = state.finance.balance + 1
  completeWork(state, 'work_01', 80)
  const before = ok('hash_state', { state }).hash
  const result = call('deliver_work', { state, work_id: 'work_01' })
  assert.equal(result.error?.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in result, false)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(state.archive.works.length, 0)
  assert.equal(state.finance.entries.some((entry) => entry.id.endsWith('.prelaunch')), false)
})

test('M4：强制终局分别记录名义、实付与豁免前置成本，不产生负现金', () => {
  let state = m4Fixture({ fixed: 1000 })
  keepChannels(state, [])
  state = forceCash(state, 500)
  state.events.pending.push(terminalEvent('work_01', { cost: 400 }))
  const closing = ok('advance_week', { state }).state
  assert.equal(closing.company.end_reason, 'bankrupt')
  assert.equal(closing.finance.balance, 100)
  const settled = ok('finalize_delivery', { state: closing, work_id: 'work_01' })
  const record = settled.state.archive.works[0]
  assert.equal(record.fixed_prelaunch_cost, 1000)
  assert.equal(record.fixed_prelaunch_cost_paid, 100)
  assert.equal(record.fixed_prelaunch_cost_waived, 900)
  assert.equal(record.finance_summary.costs.distribution, 100)
  assert.equal(settled.state.finance.balance, 0)
  assert.equal(settled.state.finance.entries.filter((entry) => entry.id.endsWith('.prelaunch')).length, 1)
})

test('M4：空渠道与纯 BD 委员会可结算，零成员 100% 公司份额不报错', () => {
  let empty = m4Fixture({ percent: 100, partners: [] })
  keepChannels(empty, [])
  completeWork(empty, 'work_01', 80)
  const emptyRecord = ok('deliver_work', { state: empty, work_id: 'work_01' }).state.archive.works[0]
  assert.deepEqual(emptyRecord.channel_breakdown, [])
  assert.deepEqual(emptyRecord.commercial_allocations, [{ participant_id: 'company_01', share_bps: 10000, amount: 0 }])

  let bdOnly = m4Fixture()
  keepChannels(bdOnly, ['bd_dvd'])
  setChannelGross(bdOnly, 'bd_dvd', 1001)
  completeWork(bdOnly, 'work_01', 80)
  const bdRecord = ok('deliver_work', { state: bdOnly, work_id: 'work_01' }).state.archive.works[0]
  assert.equal(bdRecord.committee_pool, 0)
  assert.equal(bdRecord.commercial_allocations.reduce((sum, entry) => sum + entry.amount, 0), 0)
  assert.equal(bdRecord.company_received, 500)
})

test('M4：拒绝商业输入半对、非法抽成和委员会混合份额', () => {
  const base = funded(ok('initialize', { seed: 7 }).state)
  const probes = [
    (offer) => { offer.fixed_prelaunch_cost = 1 },
    (offer) => { offer.channel_overhead_bps = zeroOverhead() },
    (offer) => { offer.fixed_prelaunch_cost = -1; offer.channel_overhead_bps = zeroOverhead() },
    (offer) => { offer.fixed_prelaunch_cost = 1; offer.channel_overhead_bps = { ...zeroOverhead(), tv: 1 } },
    (offer) => { offer.fixed_prelaunch_cost = 1; offer.channel_overhead_bps = { ...zeroOverhead(), bd_dvd: 1 } },
    (offer) => { offer.fixed_prelaunch_cost = 1; offer.channel_overhead_bps = zeroOverhead(); delete offer.channel_overhead_bps.music }
  ]
  for (const mutate of probes) {
    const state = structuredClone(base)
    mutate(state.market.slots.find((offer) => offer.id === 'offer_01'))
    const result = call('start_work', { state, offer_id: 'offer_01', mode: 'contract' })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.equal('state' in result, false)
  }
  const legacyZero = structuredClone(base)
  const legacyZeroResult = call('start_work', {
    state: legacyZero, offer_id: 'offer_01', mode: 'committee', percent: 100, committee_partner_ids: []
  })
  assert.equal(legacyZeroResult.error?.code, 'INVALID_INPUT')
  assert.equal('state' in legacyZeroResult, false)
  const state = m4Fixture()
  delete state.committees[0].members[1].share_bps
  rejectPartnershipState(state, /share_bps|份额/)

  const newWithLegacyCommittee = m4Fixture()
  for (const member of newWithLegacyCommittee.committees[0].members) delete member.share_bps
  rejectPartnershipState(newWithLegacyCommittee, /share_bps|版本/)

  const legacy = startWork({
    state: funded(ok('initialize', { seed: 7 }).state), offer_id: 'offer_01', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  for (const member of legacy.committees[0].members) member.share_bps = 2500
  rejectPartnershipState(legacy, /share_bps|版本/)
})

test('M4：旧企划与旧委员会保持两份额结算，新归档拒绝不一致成本与分账', () => {
  let legacy = committeeFixture()
  completeWork(legacy, 'work_01', 80)
  legacy = ok('deliver_work', { state: legacy, work_id: 'work_01' }).state
  const legacyRecord = legacy.archive.works[0]
  assert.equal(Object.hasOwn(legacyRecord, 'commercial_allocations'), false)
  assert.equal(Object.hasOwn(legacyRecord, 'fixed_prelaunch_cost'), false)
  assert.equal(legacyRecord.channel_breakdown.every((line) => !Object.hasOwn(line, 'channel_fee')), true)

  let state = m4Fixture({ fixed: 101, overhead: { ...zeroOverhead(), domestic_streaming: 1000 } })
  state.committees[0].members.find((member) => member.partner_id === 'partner_stream').share_bps = 2000
  state.committees[0].members.find((member) => member.partner_id === 'partner_tv').share_bps = 3000
  keepChannels(state, ['domestic_streaming'])
  setChannelGross(state, 'domestic_streaming', 1003)
  completeWork(state, 'work_01', 80)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const probes = [
    (record) => { delete record.fixed_prelaunch_cost_waived },
    (record) => { record.fixed_prelaunch_cost_waived += 1 },
    (record) => { record.finance_summary.costs.distribution += 1 },
    (record) => { record.commercial_allocations.reverse() },
    (record) => { record.commercial_allocations[1].participant_id = record.commercial_allocations[0].participant_id },
    (record) => { record.commercial_allocations[0].amount += 1 },
    (record) => {
      const partnerAmount = record.commercial_allocations[1].amount
      record.commercial_allocations[1].amount = record.commercial_allocations[2].amount
      record.commercial_allocations[2].amount = partnerAmount
    },
    (record) => { record.commercial_allocations[0].share_bps -= 1 },
    (record) => {
      record.commercial_allocations[0].share_bps += 1
      record.commercial_allocations[1].share_bps -= 1
    },
    (record) => { record.channel_breakdown[0].channel_fee += 1 },
    (record) => { record.channel_breakdown[0].channel_fee -= 1 },
    (record) => { delete record.channel_breakdown[0].channel_fee_permille },
    (record) => { delete record.channel_breakdown[0].channel_fee; delete record.channel_breakdown[0].channel_fee_permille }
  ]
  for (const [index, mutate] of probes.entries()) {
    const probe = structuredClone(state)
    mutate(probe.archive.works[0])
    const result = call('advance_week', { state: probe })
    assert.equal(result.error?.code, 'INVALID_STATE', `archive probe ${index}`)
    assert.match(result.error.message, /INV-22/)
    assert.equal('state' in result, false)
  }
  for (const mutate of [
    (probe) => {
      const entry = probe.finance.entries.find((item) => item.id.endsWith('.prelaunch'))
      entry.amount += 1
      const adjustment = structuredClone(entry)
      adjustment.id = entry.id.replace(/\.prelaunch$/, '.adjustment')
      adjustment.amount = -1
      probe.finance.entries.push(adjustment)
    },
    (probe) => {
      const entry = probe.finance.entries.find((item) => item.id.endsWith('.prelaunch'))
      const replacement = structuredClone(entry)
      replacement.id = entry.id.replace(/\.prelaunch$/, '.service')
      probe.finance.entries[probe.finance.entries.indexOf(entry)] = replacement
    },
  ]) {
    const probe = structuredClone(state)
    mutate(probe)
    const result = call('advance_week', { state: probe })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, /INV-22.*前置成本实付与流水不一致/)
  }
})

test('INV-13：伙伴与委员会严格载荷、成员渠道和生命周期校验', () => {
  const state = committeeFixture()
  const probes = [
    [(probe) => { delete probe.partners[0].history }, /Partner 根字段/],
    [(probe) => { probe.partners[0].unknown = true }, /Partner 根字段/],
    [(probe) => { probe.partners[0].channels = ['tv', 'tv'] }, /INV-13 Partner.channels/],
    [(probe) => { probe.partners[0].channels = ['bd_dvd'] }, /INV-13 Partner.channels/],
    [(probe) => { probe.partners[0].relationship = 101 }, /Partner.relationship/],
    [(probe) => { probe.partners[0].history = [{}] }, /Partner.history/],
    [(probe) => { delete probe.committees[0].closed_week }, /Committee 根字段/],
    [(probe) => { probe.committees[0].unknown = true }, /Committee 根字段/],
    [(probe) => { probe.committees[0].members[0].unknown = true }, /Committee.members/],
    [(probe) => { probe.committees[0].members[1].partner_id = probe.committees[0].members[0].partner_id }, /委员会成员重复/],
    [(probe) => { probe.committees[0].members[1].channel = probe.committees[0].members[0].channel }, /委员会渠道重复/],
    [(probe) => { probe.committees[0].members[1].channel = 'overseas' }, /渠道不属于该伙伴/],
    [(probe) => { probe.committees[0].members[1].channel = 'bd_dvd' }, /BD 不挂成员/],
    [(probe) => { probe.committees[0].closed_week = 0 }, /活跃委员会不能有 closed_week/],
    [(probe) => { probe.committees[0].work_id = 'work_missing' }, /活跃委员会的项目不存在/],
    [(probe) => { probe.works[0].committee_id = 'committee_missing' }, /活跃委员会与项目引用不一致|未指向同一作品的活跃委员会/],
    [(probe) => {
      probe.company.week = 1
      probe.committees[0].formed_week = 1
    }, /成立周必须与项目立项周一致/]
  ]
  for (const [mutate, invariant] of probes) {
    const probe = structuredClone(state)
    mutate(probe)
    rejectPartnershipState(probe, invariant)
  }

  const delivering = ok('end_company', { state }).state
  assert.equal(delivering.works[0].status, 'delivering')
  assert.equal(delivering.committees[0].status, 'active')
  assert.ok(ok('hash_state', { state: delivering }).hash)
})

test('INV-13：关闭委员会与 Archive、伙伴 history 必须同源一致', () => {
  let state = committeeFixture()
  state = completeWork(state, 'work_01', 80)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  assert.equal(state.committees[0].status, 'closed')
  assert.ok(state.partners.some((partner) => partner.history.length === 1))

  const probes = [
    [(probe) => {
      probe.archive.works = []
      for (const partner of probe.partners) partner.history = []
    }, /已关闭委员会缺少归档作品/],
    [(probe) => {
      probe.company.week = 1
      probe.archive.works[0].end_week = 1
      for (const partner of probe.partners) {
        for (const entry of partner.history) entry.week = 1
      }
    }, /已关闭委员会与归档作品不一致/],
    [(probe) => {
      probe.company.week = 1
      probe.committees[0].closed_week = 1
    }, /已关闭委员会与归档作品不一致/],
    [(probe) => {
      probe.partners[0].history = [{ week: 0, work_id: 'work_missing', delta: 2, reason: '合作' }]
    }, /引用未归档作品/],
    [(probe) => {
      probe.company.week = 1
      probe.partners[0].history[0].week = 1
    }, /周必须与作品交付周一致/]
  ]
  for (const [mutate, invariant] of probes) {
    const probe = structuredClone(state)
    mutate(probe)
    rejectPartnershipState(probe, invariant)
  }
})

test('伙伴、委员会与成员数组顺序不影响规范化哈希', () => {
  let state = committeeFixture()
  state = addIdleSupervisor(state)
  state = startWork({
    state,
    offer_id: 'offer_02',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_stream', 'partner_pub']
  }).state
  const reordered = structuredClone(state)
  reordered.partners.reverse()
  reordered.committees.reverse()
  for (const committee of reordered.committees) committee.members.reverse()
  assert.equal(ok('hash_state', { state }).hash, ok('hash_state', { state: reordered }).hash)
})

test('伙伴与委员会根数组缺失或类型错误时拒绝输入', () => {
  const state = committeeFixture()
  for (const field of ['partners', 'committees']) {
    const missing = structuredClone(state)
    delete missing[field]
    assert.equal(call('hash_state', { state: missing }).error?.code, 'INVALID_INPUT')
    const wrongType = structuredClone(state)
    wrongType[field] = {}
    assert.equal(call('hash_state', { state: wrongType }).error?.code, 'INVALID_INPUT')
  }
})

function gatesOf(state, workId) {
  const work = state.works.find((entry) => entry.id === workId)
  const gates = []
  for (const episode of work.episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) if (item.is_gate) gates.push(item)
    }
  }
  return gates
}

test('M2 到期强制交付：未达门槛在结算周自动交付，按完成度扣罚并归档 deadline', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  state.company.week = 51
  state.works[0].deadline_week = 52
  for (const item of gatesOf(state, 'work_01')) item.work_done = Math.floor(item.work_total * 4 / 10)

  const balanceBefore = state.finance.balance
  const budget = state.works[0].offer.contract_budget
  const qMin = state.works[0].offer.target_quality
  const result = ok('advance_week', { state })

  assert.equal(result.state.company.week, 52)
  assert.equal(result.report.settlements.length, 1)
  const settlement = result.report.settlements[0]
  assert.equal(settlement.end_reason, 'deadline')
  assert.equal(settlement.forced, true)
  assert.ok(settlement.gate_completion_permille > 0 && settlement.gate_completion_permille < 1000)
  // 扣罚 = 强制交付扣罚 + 质量违约扣罚（两类独立叠加，DEC-QUALITY-001 只规定各自上限）
  const forcedPenalty = Math.floor(Math.floor(budget * (1000 - settlement.gate_completion_permille) / 1000) * 300 / 1000)
  const qualityPenalty = Math.floor(budget * Math.min(300, (settlement.q_min - settlement.quality_score) * 20) / 1000)
  assert.equal(settlement.q_min, qMin)
  assert.equal(settlement.quality_penalty, qualityPenalty)
  assert.ok(qualityPenalty > 0, '质量未达 Q_min 应产生扣罚')
  assert.equal(settlement.penalty, forcedPenalty + qualityPenalty)
  assert.equal(result.report.funds.delta, result.state.finance.balance - balanceBefore)
  assert.equal(result.state.works.length, 0)
  const record = result.state.archive.works[0]
  assert.equal(record.end_reason, 'deadline')
  assert.equal(record.end_week, 52)
  assert.equal(record.forced, true)
  assert.equal(record.gate_completion_permille, settlement.gate_completion_permille)
  assert.equal(record.finance_summary.penalty, settlement.penalty)
  assert.equal(result.state.finance.entries.find((entry) => entry.category === 'penalty').week, 52)
  assert.equal(result.state.company.reputation_log.at(-1).week, 52)
  assert.equal(result.state.company.status, 'running')
})

test('M2 到期交付：门槛已达成按 completed 正常计价，不扣罚', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_04', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state.company.week = 51
  state.works[0].deadline_week = 52

  const result = ok('advance_week', { state })

  assert.equal(result.state.company.week, 52)
  const settlement = result.report.settlements[0]
  assert.equal(settlement.end_reason, 'completed')
  assert.equal(settlement.forced, false)
  assert.equal(settlement.gate_completion_permille, 1000)
  assert.equal(settlement.penalty, 0)
  assert.equal(result.state.archive.works[0].end_reason, 'completed')
  assert.equal(result.state.archive.works[0].end_week, 52)
})

test('M2 截止周：最后一个允许生产周完成后同周结算并记录实际周', () => {
  let state = startedContract('offer_01', 7)
  for (const item of allItems(state, 'work_01')) item.work_done = item.work_total
  findItem(state, 'work_01', 'ep01.delivery_master').work_done = 0
  state.company.week = 51
  state.works[0].deadline_week = 52
  state = assign(state, 'staff_post', 'work_01')

  const result = ok('advance_week', { state })
  const masterReceipt = result.report.works[0].items.find((item) => item.item_id === 'work_01.ep01.delivery_master')
  assert.equal(masterReceipt.points, 20)
  assert.equal(result.state.company.week, 52)
  assert.equal(result.state.works.length, 0)
  assert.equal(result.report.settlements[0].end_reason, 'completed')
  assert.equal(result.state.archive.works[0].end_week, 52)
  assert.ok(result.state.finance.entries.filter((entry) => entry.work_id === 'work_01' && entry.week === 52).length > 0)
  assert.equal(result.state.company.reputation_log.at(-1).week, 52)
})

test('M2 关闭路径：end_company 锁 closing，finalize_delivery 结清，finalize_company 只生成一次结局', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  state = completeWork(state, 'work_01', 70)

  const closing = ok('end_company', { state })
  assert.equal(closing.state.company.status, 'closing')
  assert.equal(closing.state.company.end_reason, 'voluntary')
  assert.equal(closing.state.works[0].status, 'delivering')
  assert.equal(closing.state.staff.find((s) => s.id === 'staff_dir').assignment_work_id, null)
  assert.equal(call('advance_week', { state: closing.state }).error.code, 'COMPANY_ENDED')
  assert.equal(call('deliver_work', { state: closing.state, work_id: 'work_01' }).error.code, 'COMPANY_ENDED')
  assert.equal(call('finalize_delivery', { state, work_id: 'work_01' }).error.code, 'INVALID_PHASE')
  assert.equal(call('end_company', { state: closing.state }).error.code, 'COMPANY_ENDED')

  const settled = ok('finalize_delivery', { state: closing.state, work_id: 'work_01' })
  assert.equal(settled.company_status, 'ended')
  assert.equal(settled.report.end_reason, 'company_closed')
  assert.equal(settled.report.forced, false)
  assert.equal(settled.state.works.length, 0)

  const outcome = ok('finalize_company', { state: settled.state })
  assert.equal(outcome.result.reason, 'voluntary')
  assert.equal(outcome.result.total_projects, 1)
  assert.equal(outcome.result.best_work_id, 'work_01')
  assert.equal(outcome.result.rating, settled.report.rating)
  assert.equal(outcome.result.final_funds, outcome.state.finance.balance)
  assert.equal(outcome.state.archive.company_result.reason, 'voluntary')
  assert.equal(call('finalize_company', { state: outcome.state }).error.code, 'INVALID_PHASE')
})

test('M5 公司结局：空归档生成候选综合评价与核心员工终局快照', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state })
  assert.equal(closed.state.company.status, 'ended')
  const outcome = ok('finalize_company', { state: closed.state })
  const result = outcome.result
  assert.equal(result.reason, 'voluntary')
  assert.equal(result.total_projects, 0)
  assert.equal(result.rating, 'D')
  assert.equal(result.best_work_id, null)
  assert.equal(result.best_work, null)
  assert.equal(result.overall.max_score, 70)
  assert.ok(result.overall.score <= 70)
  assert.equal(result.overall.score, result.overall.quality + result.overall.finance + result.overall.influence + result.overall.team)
  assert.deepEqual(result.overall.evaluation_model, { id: 'm5_company_v1', status: 'candidate' })
  assert.ok(result.evaluations.some((entry) => entry.code === 'no_deliveries' && entry.polarity === 'negative'))
  assert.equal(result.team.core_staff_count, outcome.state.staff.filter((member) => member.employment === 'core').length)
  assert.equal(result.team.core_members.length, result.team.core_staff_count)
  for (const member of result.team.core_members) {
    assert.deepEqual(member.works, [])
    assert.equal(member.representative_work_id, null)
    assert.deepEqual(Object.keys(member.abilities).sort(), ['animation', 'coordination', 'direction', 'original_art', 'photography', 'planning', 'sound'])
  }
})

test('M5 长期商业记录：空档只读查询可在终局前使用且拒绝额外参数', () => {
  const state = ok('initialize', { seed: 7 }).state
  const before = ok('hash_state', { state }).hash
  const result = ok('commercial_records', { state })
  assert.equal(result.as_of_week, 0)
  assert.deepEqual(result.records, [])
  assert.deepEqual(result.totals, {
    total_projects: 0, completed_projects: 0, unfinished_projects: 0,
    gross_revenue: 0, company_revenue: 0, project_profit: 0,
  })
  assert.equal(result.net_cash_change, 0)
  assert.deepEqual(ok('commercial_records', { state }), result)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(call('commercial_records', { state, extra: true }).error.code, 'INVALID_INPUT')
})

test('M5 长期商业记录：按 Archive 顺序累计并排除成功奖励，存档重放不变', () => {
  const normal = completedChannelHistory('history_normal', ['bd_dvd', 'domestic_streaming'])
  normal.finance_summary.success_reward = 25
  normal.company_received += 25
  normal.finance_summary.profit += 25
  const aborted = ok('abort_work', {
    state: ok('start_work', { state: ok('initialize', { seed: 7 }).state, offer_id: 'offer_01', mode: 'contract' }).state,
    work_id: 'work_01',
  }).state.archive.works[0]
  aborted.id = 'history_aborted'
  aborted.name = '中止项目'
  const forced = structuredClone(normal)
  forced.id = 'history_forced'
  forced.name = '强制交付'
  forced.end_reason = 'company_closed'
  forced.forced = true
  forced.gate_completion_permille = 500
  const state = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  state.archive.works = [normal, aborted, forced]
  const before = ok('hash_state', { state }).hash
  const result = ok('commercial_records', { state })
  assert.deepEqual(result.records.map((record) => record.work_id), ['history_normal', 'history_aborted', 'history_forced'])
  assert.deepEqual(result.records.map((record) => record.completed), [true, false, false])
  assert.equal(result.totals.total_projects, 3)
  assert.equal(result.totals.completed_projects, 1)
  assert.equal(result.totals.unfinished_projects, 2)
  const sum = (key) => state.archive.works.reduce((total, record) => total + key(record), 0)
  assert.equal(result.totals.gross_revenue, sum((record) => record.commercial_revenue))
  assert.equal(result.totals.company_revenue, sum((record) => record.finance_summary.commercial_share))
  assert.equal(result.totals.project_profit, sum((record) => record.finance_summary.profit))
  assert.equal(result.records.at(-1).cumulative_gross_revenue, result.totals.gross_revenue)
  assert.equal(result.records.at(-1).cumulative_company_revenue, result.totals.company_revenue)
  assert.equal(result.records.at(-1).cumulative_project_profit, result.totals.project_profit)
  assert.equal(sum((record) => record.company_received) - result.totals.company_revenue, 50)
  assert.equal(ok('hash_state', { state }).hash, before)
  const restored = JSON.parse(JSON.stringify(state))
  assert.deepEqual(ok('commercial_records', { state: restored }), result)
  assert.equal(ok('hash_state', { state: restored }).hash, before)
  const finalized = ok('finalize_company', { state }).result.commercial
  assert.equal(finalized.gross_revenue, result.totals.gross_revenue)
  assert.equal(finalized.company_revenue, result.totals.company_revenue)
  assert.equal(finalized.project_profit, result.totals.project_profit)
})

test('M5 长期商业记录：真实 WASM 拒绝坏档、未知字段与累计溢出', () => {
  const state = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  state.archive.works = [completedChannelHistory('history_valid', ['bd_dvd'])]
  const unknown = structuredClone(state)
  unknown.archive.works[0].extra = true
  const unknownResponse = call('commercial_records', { state: unknown })
  assert.equal(unknownResponse.error?.code, 'INVALID_STATE')
  assert.match(unknownResponse.error.message, /INV-22/)
  const badChannel = structuredClone(state)
  badChannel.archive.works[0].channel_breakdown[0].owner = 'committee_pool'
  assert.equal(call('commercial_records', { state: badChannel }).error?.code, 'INVALID_STATE')

  const large = structuredClone(state.archive.works[0])
  Object.assign(large, {
    commercial_revenue: '__INT64_MAX__', bd_gross: 0, bd_revenue: 0, committee_pool: '__INT64_MAX__',
    investor_share: '__INT64_MAX__', company_received: 0,
    channel_breakdown: [{
      ...large.channel_breakdown[0], window: 'domestic_streaming', potential: '__INT64_MAX__',
      gross: '__INT64_MAX__', net: '__INT64_MAX__', revenue: '__INT64_MAX__', company_received: 0, owner: 'committee_pool',
    }],
    finance_summary: {
      contract_received: 0, contract_refund: 0, investment_paid: 0, commercial_share: 0, bd_revenue: 0,
      success_reward: 0, penalty: 0, costs: {}, total_costs: 0, profit: 0,
    },
  })
  const second = structuredClone(large)
  second.id = 'history_large_second'
  second.name = '第二笔大额收入'
  const overflow = structuredClone(state)
  overflow.archive.works = [large, second]
  const response = JSON.parse(core.commercial_records(JSON.stringify({ state: overflow }).replaceAll('"__INT64_MAX__"', '9223372036854775807')))
  assert.equal(response.error?.code, 'INVALID_STATE')
  assert.match(response.error.message, /商业记录累计值溢出/)
  assert.equal('records' in response, false)
})

test('M5 公司结局：团队能力与成熟度合计封顶 15 分', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  for (const member of closed.staff.filter((entry) => entry.employment === 'core')) {
    for (const ability of Object.keys(member.abilities)) {
      member.abilities[ability] = 100
      member.potential[ability] = 100
      member.revealed_potential[ability] = true
      member.experience[ability] = 1000
    }
  }
  const result = ok('finalize_company', { state: closed }).result
  assert.equal(result.overall.team, 15)
  assert.ok(result.overall.score <= result.overall.max_score)
})

test('M5 公司结局：S 级代表作跨多个档次且同分最佳保持首个', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  state = completeWork(state, 'work_01', 70)
  state = ok('end_company', { state }).state
  state = ok('finalize_delivery', { state, work_id: 'work_01' }).state
  state.archive.works[0].quality_score = 90
  state.archive.works[0].rating = 'S'
  const tied = structuredClone(state.archive.works[0])
  tied.id = 'work_02'
  tied.name = '同分代表作'
  // INV-22 按 work_id 对账 distribution/prelaunch 流水；克隆夹具没有 work_02 的流水，清零派生成本
  const clonedDistribution = tied.finance_summary.costs.distribution
  tied.finance_summary.costs.distribution = 0
  tied.finance_summary.total_costs -= clonedDistribution
  tied.finance_summary.profit += clonedDistribution
  tied.fixed_prelaunch_cost_paid = 0
  tied.fixed_prelaunch_cost_waived = tied.fixed_prelaunch_cost
  state.archive.works.push(tied)

  const result = ok('finalize_company', { state }).result
  const levels = ['D', 'C', 'B', 'A', 'S']
  const base = levels.indexOf(result.overall.base_ending)
  const ending = levels.indexOf(result.overall.ending)
  assert.ok(result.overall.achievement_promotions >= 2)
  assert.ok(ending >= Math.min(4, base + 2))
  assert.ok(result.evaluations.some((entry) => entry.code === 'masterpiece' && entry.polarity === 'positive'))
  assert.equal(result.rating, 'S')
  assert.equal(result.best_work_id, 'work_01')
  assert.equal(result.best_work.name, state.archive.works[0].name)
  assert.deepEqual(result.team.core_members.find((member) => member.id === 'staff_dir').works, ['work_01', 'work_02'])
})

test('M5 公司结局：破产优先覆盖成就，正负特殊评价仍可并存', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, 'staff_dir')
  state = completeWork(state, 'work_01', 70)
  state = ok('end_company', { state }).state
  state = ok('finalize_delivery', { state, work_id: 'work_01' }).state
  state.company.end_reason = 'bankrupt'
  state.staff.find((member) => member.id === 'staff_dir').experience.planning = 1
  const delta = -1 - state.finance.balance
  state.finance.entries.push({
    id: 'fixture.bankrupt', week: 0, work_id: null, category: 'penalty', amount: delta, counterparty: null, memo: 'fixture bankruptcy'
  })
  state.finance.balance = -1

  const result = ok('finalize_company', { state }).result
  assert.equal(result.reason, 'bankrupt')
  assert.equal(result.final_funds, -1)
  assert.equal(result.overall.base_ending, 'D')
  assert.equal(result.overall.ending, 'D')
  assert.equal(result.rating, state.archive.works[0].rating)
  assert.ok(result.evaluations.some((entry) => entry.polarity === 'positive'))
  assert.ok(result.evaluations.some((entry) => entry.code === 'bankruptcy' && entry.polarity === 'negative'))
  assert.ok(result.evaluations.some((entry) => entry.code === 'cash_burn' && entry.polarity === 'negative'))
})

test('M5 公司结局：主动结束与十年期满使用同一评价标准', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  const voluntary = ok('finalize_company', { state: closed }).result
  const timed = structuredClone(closed)
  timed.company.end_reason = 'time_limit'
  timed.company.week = 520
  const timeLimit = ok('finalize_company', { state: timed }).result
  assert.equal(timeLimit.weeks, 520)
  for (const field of ['rating', 'overall', 'commercial', 'team', 'best_work', 'evaluations', 'highlights', 'negatives']) {
    assert.deepEqual(timeLimit[field], voluntary[field], field)
  }
})

test('M5 公司结局：大额现金比例不溢出且损失封顶', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  const loss = structuredClone(closed)
  loss.finance.opening_funds = Number.MAX_SAFE_INTEGER
  loss.finance.balance = 0
  loss.finance.entries = [{
    id: 'fixture.loss', week: 0, work_id: null, category: 'penalty', amount: -Number.MAX_SAFE_INTEGER,
    counterparty: null, memo: 'fixture maximum safe loss'
  }]
  const lossResult = ok('finalize_company', { state: loss }).result
  assert.equal(lossResult.net_cash_change, -Number.MAX_SAFE_INTEGER)
  assert.equal(lossResult.overall.finance, 0)

  const gain = structuredClone(closed)
  gain.finance.opening_funds = 1
  gain.finance.balance = Number.MAX_SAFE_INTEGER
  gain.finance.entries = [{
    id: 'fixture.gain', week: 0, work_id: null, category: 'success_reward_received', amount: Number.MAX_SAFE_INTEGER - 1,
    counterparty: null, memo: 'fixture maximum safe gain'
  }]
  const gainResult = ok('finalize_company', { state: gain }).result
  assert.equal(gainResult.overall.finance, 20)
})

test('M5 公司结局：损坏的结构化结局在命令入口精确拒绝', () => {
  const finalized = ok('finalize_company', {
    state: ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  }).state
  const mutations = [
    (state) => { delete state.archive.company_result.overall },
    (state) => { state.archive.company_result.overall.score++ },
    (state) => { state.archive.company_result.commercial.gross_revenue = 1 },
    (state) => { state.archive.company_result.evaluations[0].label = '篡改评价' },
    (state) => { state.archive.company_result.team.core_members[0].works = ['ghost'] },
    (state) => { state.archive.company_result.extra = true },
    (state) => { state.staff[0].name = '篡改员工' },
    (state) => { state.company.week++ },
    (state) => { state.company.reputation++ }
  ]
  for (const mutate of mutations) {
    const invalid = structuredClone(finalized)
    mutate(invalid)
    const response = call('finalize_company', { state: invalid })
    assert.equal(response.error?.code, 'INVALID_STATE')
    assert.match(response.error.message, /INV-22/)
  }
})

test('M5 公司结局：拒绝未知终局原因和不足 520 周的十年期满', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  for (const [reason, week, invariant] of [['retired', 0, /INV-21 company.end_reason/], ['time_limit', 519, /INV-21 time_limit/]]) {
    const invalid = structuredClone(closed)
    invalid.company.end_reason = reason
    invalid.company.week = week
    const response = call('finalize_company', { state: invalid })
    assert.equal(response.error?.code, 'INVALID_STATE')
    assert.match(response.error.message, invariant)
  }
})

test('M5 公司结局：真实 WASM 拒绝负声望终局', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  closed.company.reputation = -1
  const response = call('finalize_company', { state: closed })
  assert.equal(response.error?.code, 'INVALID_STATE')
  assert.match(response.error.message, /INV-21 company.reputation/)
  assert.equal('state' in response, false)
})

test('M5 公司结局：真实 WASM 拒绝 Archive 利润的 int64 下溢回绕', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = ok('abort_work', { state, work_id: 'work_01' }).state
  state = ok('end_company', { state }).state
  const record = state.archive.works[0]
  Object.assign(record, {
    commercial_revenue: 0, bd_gross: 0, bd_revenue: 0, committee_pool: 0, investor_share: 0,
    company_received: 0, penalty_paid: 0, channel_breakdown: [],
    finance_summary: {
      contract_received: 0, contract_refund: 2, investment_paid: 0, commercial_share: 0, bd_revenue: 0,
      success_reward: 0, penalty: 0, costs: { production: '__INT64_MAX__' }, total_costs: '__INT64_MAX__', profit: '__INT64_MAX__'
    }
  })
  const input = JSON.stringify({ state }).replaceAll('"__INT64_MAX__"', '9223372036854775807')
  const response = JSON.parse(core.finalize_company(input))
  assert.equal(response.error?.code, 'INVALID_STATE')
  assert.match(response.error.message, /INV-22/)
})

test('M5 公司结局：真实 WASM 拒绝财务流水合计与余额计算溢出', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  const sumOverflow = structuredClone(closed)
  sumOverflow.company.end_reason = 'bankrupt'
  sumOverflow.finance.opening_funds = 0
  sumOverflow.finance.balance = -2
  sumOverflow.finance.entries = [
    { id: 'fixture.wasm-overflow-a', week: 0, work_id: null, category: 'contract_received', amount: '__INT64_MAX__', counterparty: null, memo: 'fixture' },
    { id: 'fixture.wasm-overflow-b', week: 0, work_id: null, category: 'contract_received', amount: '__INT64_MAX__', counterparty: null, memo: 'fixture' }
  ]
  const sumResponse = JSON.parse(core.finalize_company(JSON.stringify({ state: sumOverflow }).replaceAll('"__INT64_MAX__"', '9223372036854775807')))
  assert.equal(sumResponse.error?.code, 'INVALID_STATE')
  assert.match(sumResponse.error.message, /INV-16 流水合计溢出/)

  const balanceOverflow = structuredClone(closed)
  balanceOverflow.company.end_reason = 'bankrupt'
  balanceOverflow.finance.opening_funds = '__INT64_MAX__'
  balanceOverflow.finance.balance = '__INT64_MIN__'
  balanceOverflow.finance.entries = [
    { id: 'fixture.wasm-balance-overflow', week: 0, work_id: null, category: 'success_reward_received', amount: 1, counterparty: null, memo: 'fixture' }
  ]
  const balanceResponse = JSON.parse(core.finalize_company(JSON.stringify({ state: balanceOverflow })
    .replaceAll('"__INT64_MAX__"', '9223372036854775807').replaceAll('"__INT64_MIN__"', '-9223372036854775808')))
  assert.equal(balanceResponse.error?.code, 'INVALID_STATE')
  assert.match(balanceResponse.error.message, /INV-16 期初加流水合计溢出/)
})

test('#51 INV-17：真实 WASM 冻结账本类目与现金方向', () => {
  const state = ok('initialize', { seed: 7 }).state
  const baseline = Number(state.finance.opening_funds) + state.finance.entries
    .reduce((total, entry) => total + Number(entry.amount), 0)
  const ledgerEntry = (category, amount) => ({
    id: `fixture.inv17.${category}-${amount > 0 ? 'in' : 'out'}`,
    week: state.company.week,
    work_id: null,
    category,
    amount,
    counterparty: null,
    memo: 'fixture',
  })
  const rejected = [
    ['financing_in', 1000, /INV-17 流水类目不在冻结账本分类内/],
    ['loan_interest', -1000, /INV-17 流水类目不在冻结账本分类内/],
    ['success_reward', 1000, /INV-17 流水类目不在冻结账本分类内/],
    ['salary', 1000, /INV-17 流水方向与类目不符/],
    ['production', 1000, /INV-17 流水方向与类目不符/],
    ['contract_received', -1000, /INV-17 流水方向与类目不符/],
  ]
  for (const [category, amount, expected] of rejected) {
    const probe = structuredClone(state)
    probe.finance.entries.push(ledgerEntry(category, amount))
    probe.finance.balance = baseline + amount
    const response = call('validate_state', { state: probe })
    assert.equal(response.error?.code, 'INVALID_STATE', `${category} 必须被拒绝`)
    assert.match(response.error.message, expected)
  }
  const accepted = structuredClone(state)
  accepted.finance.entries.push(ledgerEntry('contract_received', 1000))
  accepted.finance.balance = baseline + 1000
  assert.equal(ok('validate_state', { state: accepted }).valid, true, '冻结类目与正确方向必须通过')
})

test('#51 INV-14：真实 WASM 拒绝合作模式与投资归属不一致', () => {
  const started = startWork({ state: ok('initialize', { seed: 7 }).state, offer_id: 'offer_01', mode: 'contract' }).state
  const work = started.works.find((project) => project.mode === 'contract')
  const probe = structuredClone(started)
  probe.works.find((project) => project.id === work.id).investment.percent = 30
  const response = call('validate_state', { state: probe })
  assert.equal(response.error?.code, 'INVALID_STATE')
  assert.match(response.error.message, /INV-14 承制项目投资必须为 0/)
})

test('#51 手算对账 fixture：真实 WASM 逐笔复现 v4_finance_cases', () => {
  const K = financeFixture.constants
  const expectEntry = (state, spec, label) => {
    const hits = state.finance.entries.filter((entry) => entry.category === spec.category
      && (!spec.id_suffix || entry.id.endsWith(spec.id_suffix)))
    assert.equal(hits.length, 1, `${label}：${spec.category} 必须恰好一笔流水`)
    const entry = hits[0]
    if (spec.amount !== undefined) assert.equal(entry.amount, spec.amount, `${label}：${spec.category} 金额`)
    if ('work_id' in spec) assert.equal(entry.work_id, spec.work_id, `${label}：${spec.category} 项目归因`)
    if ('counterparty' in spec) assert.equal(entry.counterparty, spec.counterparty, `${label}：${spec.category} 对手方`)
    if (spec.counterparty_prefix) {
      assert.ok(String(entry.counterparty ?? '').startsWith(spec.counterparty_prefix), `${label}：${spec.category} 对手方`)
    }
    if (spec.memo !== undefined) assert.equal(entry.memo, spec.memo, `${label}：${spec.category} memo`)
    return entry
  }
  const assertNoDuplicateCategory = (state, label) => {
    const seen = new Set()
    for (const entry of state.finance.entries) {
      if (['contract_received', 'contract_refund', 'investment_paid'].includes(entry.category)) {
        assert.equal(seen.has(`${entry.category}:${entry.work_id}`), false, `${label}：${entry.category} 重复入账`)
        seen.add(`${entry.category}:${entry.work_id}`)
      }
    }
  }
  assert.equal(financeFixture.cases.length, 8, '手算 fixture 用例数变化必须同步测试')

  // FN-01 承制立项：预算只在 start_work 变成现金。
  const c01 = financeCases.get('FN-01')
  const fresh = ok('initialize', { seed: K.seed }).state
  assert.equal(fresh.finance.opening_funds, K.opening_funds)
  assert.equal(fresh.finance.entries.length, 0, '开局余额是期初，没有流水')
  const contract = startWork({ state: fresh, offer_id: 'offer_01', mode: 'contract' }).state
  assert.equal(contract.works[0].offer.contract_budget, K.offer_01_contract_budget)
  assert.equal(contract.finance.entries.length, c01.expect.entry_count)
  expectEntry(contract, c01.expect.entries[0], 'FN-01')
  assert.equal(contract.finance.balance, c01.expect.balance)
  assert.equal(financeLedgerBalance(contract), contract.finance.balance, 'FN-01 INV-16')

  // FN-02 委员会 50%：合同收入与投资本金两笔分开，现金净变化为 0。
  const c02 = financeCases.get('FN-02')
  const committee = startWork({
    state: funded(fresh, K.offer_01_contract_budget),
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  }).state
  assert.equal(committee.finance.entries.length, c02.expect.entry_count)
  for (const spec of c02.expect.entries) expectEntry(committee, spec, 'FN-02')
  assert.equal(committee.finance.balance, c02.expect.balance)
  assert.equal(financeLedgerBalance(committee), committee.finance.balance, 'FN-02 INV-16')

  // FN-03 锁定期内立项：定金只在 lock_offer 入账一次，签约按抵扣后差额付款。
  const c03 = financeCases.get('FN-03')
  const marketBase = funded(ok('initialize', { seed: c03.expect.market_seed }).state, c03.expect.funding_extra)
  const offer = marketBase.market.slots[0]
  assert.equal(offer.deposit_rate_permille, c03.expect.deposit_rate_permille, 'FN-03：定金档位')
  const handDeposit = Math.floor(offer.deposit_basis / 1000) * offer.deposit_rate_permille
    + Math.floor((offer.deposit_basis % 1000) * offer.deposit_rate_permille / 1000)
  assert.equal(handDeposit, c03.expect.deposit_amount, 'FN-03：定金按千分比向下取整')
  assert.equal(offer.deposit_amount, handDeposit, 'FN-03：企划快照与手算一致')
  const locked = ok('lock_offer', { state: marketBase, offer_id: offer.id }).state
  const depositEntry = expectEntry(locked, { category: 'production', id_suffix: '.deposit', amount: -handDeposit, work_id: null }, 'FN-03')
  assert.equal(depositEntry.counterparty, offer.id, 'FN-03：定金挂企划 id，不挂项目')
  const lockedStart = startWork({
    state: locked,
    offer_id: offer.id,
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  const lockedState = lockedStart.state
  const payable = offer.contract_budget * financeFixture.constants.committee_total_investment_multiplier * 50 / 100
  expectEntry(lockedState, {
    category: 'investment_paid',
    id_suffix: `.${lockedStart.work_id}`,
    amount: c03.expect.investment_amount
  }, 'FN-03')
  assert.equal(payable - handDeposit, -c03.expect.investment_amount, 'FN-03：应付 = 投资总额 − 定金抵扣')
  assert.equal(lockedState.finance.entries.length, 3, 'FN-03：定金+合同+投资恰好三笔')
  assert.equal(lockedState.finance.entries.filter((entry) => entry.category === 'contract_refund').length, 0,
    'FN-03：定金抵扣不得新增退款流水')
  assert.equal(lockedState.finance.balance, marketBase.finance.balance, 'FN-03：现金净变化为 0')
  assert.equal(financeLedgerBalance(lockedState), lockedState.finance.balance, 'FN-03 INV-16')

  // FN-04 延播费：一笔 production，金额取冻结常量；承制模式禁止延期。
  const c04 = financeCases.get('FN-04')
  assert.equal(call('request_extension', { state: contract, work_id: K.work_id }).error.code,
    c04.expect.contract_mode_error_code, 'FN-04：承制项目不得申请延期')
  const extended = ok('request_extension', { state: committee, work_id: K.work_id })
  expectEntry(extended.state, c04.expect.entries[0], 'FN-04')
  assert.equal(extended.state.finance.entries.length, c04.expect.entry_count_after)
  assert.equal(extended.state.finance.balance, c04.expect.balance)
  assert.equal(financeLedgerBalance(extended.state), extended.state.finance.balance, 'FN-04 INV-16')

  // FN-05 周结算：六桶回执与本周新增流水逐桶对得上。
  const weeklyBase = assign(contract, 'staff_dir')
  const beforeWeek = new Set(weeklyBase.finance.entries.map((entry) => entry.id))
  const advanced = ok('advance_week', { state: weeklyBase })
  const weeklyEntries = advanced.state.finance.entries.filter((entry) => !beforeWeek.has(entry.id))
  assert.ok(weeklyEntries.length > 0, 'FN-05：本周必须有成本流水')
  const byCategory = {}
  for (const entry of weeklyEntries) {
    assert.ok(entry.amount < 0 || entry.category === 'contract_received', 'FN-05：本周新增应为支出')
    byCategory[entry.category] = (byCategory[entry.category] ?? 0) + entry.amount
  }
  const costs = advanced.report.funds.costs
  const negate = (value) => (value === 0 ? 0 : -value)
  for (const bucket of ['salary', 'temporary', 'operations']) {
    assert.equal(costs[bucket], negate(byCategory[bucket] ?? 0), `FN-05：${bucket} 桶与流水不一致`)
  }
  assert.equal(costs.production + costs.overtime + costs.polish, negate(byCategory.production ?? 0),
    'FN-05：production 桶（含加班与打磨）与流水不一致')
  // #170：六桶必须等于本周现金变化中的支出部分，否则「本周结算」面板显示的是对不上账的数字。
  const costBucketSum = Object.values(costs).reduce((sum, value) => sum + value, 0)
  assert.equal(costBucketSum, negate(weeklyEntries.reduce((sum, entry) => sum + Math.min(entry.amount, 0), 0)),
    'FN-05：funds.costs 六桶之和必须等于本周实际支出流水')
  assert.equal(advanced.report.funds.delta, weeklyEntries.reduce((sum, entry) => sum + entry.amount, 0),
    'FN-05：本周现金变化必须等于本周流水合计')
  assert.equal(financeLedgerBalance(advanced.state), advanced.state.finance.balance, 'FN-05 INV-16')

  // FN-06 / FN-07 中止：DEC-PROJECT-001 的 50% 边界把退款与违约金分成互斥两笔账。
  const setProgress = (state, numerator, denominator) => {
    const progress = { total: 0, done: 0 }
    const apply = (item) => {
      progress.total += item.work_total
      item.work_done = Math.floor(item.work_total * numerator / denominator)
      progress.done += item.work_done
    }
    for (const item of state.works[0].common.items) apply(item)
    for (const episode of state.works[0].episodes) {
      for (const stage of episode.stages) for (const item of stage.items) apply(item)
    }
    return progress
  }
  const assertAbortLedger = (state, label) => {
    const refunds = state.finance.entries.filter((entry) => entry.category === 'contract_refund')
    const penalties = state.finance.entries.filter((entry) => entry.category === 'penalty')
    assert.equal(financeLedgerBalance(state), state.finance.balance, `${label} INV-16`)
    assertNoDuplicateCategory(state, label)
    const record = state.archive.works[0]
    const summary = record.finance_summary
    const attribution = state.finance.entries
      .filter((entry) => entry.work_id === record.id)
      .reduce((sum, entry) => sum + entry.amount, 0)
    assert.equal(summary.profit,
      summary.contract_received - summary.contract_refund + summary.commercial_share + summary.success_reward
      - summary.investment_paid - summary.total_costs,
      `${label}：Archive 利润沿用 M0 冻结公式`)
    // #227 F-1 裁决（方案②）：退款流水为负数出账，因此项目流水净额与 Archive 利润是同一口径，
    // 不再存在两套读数；Archive 的 contract_refund 字段仍为非负金额。
    assert.equal(attribution, summary.profit, `${label}：归因视图必须与 Archive 结算视图相等（DA §7.5 不变式 4）`)
    for (const entry of refunds) {
      assert.ok(entry.amount < 0, `${label}：contract_refund 必须是现金流出 ${entry.id}=${entry.amount}`)
    }
    return { refunds, penalties }
  }
  const c06 = financeCases.get('FN-06')
  const lowProgress = structuredClone(contract)
  setProgress(lowProgress, 1, 4)
  const penalised = ok('abort_work', { state: lowProgress, work_id: K.work_id })
  expectEntry(penalised.state, {
    category: 'penalty', amount: c06.expect.penalty_amount, work_id: K.work_id, id_suffix: `.${K.work_id}`, memo: 'abort penalty'
  }, 'FN-06')
  assert.equal(penalised.state.finance.balance, c06.expect.balance, 'FN-06 余额')
  const lowLedger = assertAbortLedger(penalised.state, 'FN-06')
  assert.equal(lowLedger.refunds.length, c06.expect.refund_entry_count, 'FN-06：低进度不退款')
  assert.equal(lowLedger.penalties.length, c06.expect.penalty_entry_count)

  const c07 = financeCases.get('FN-07')
  const refunding = structuredClone(contract)
  const progress = setProgress(refunding, 3, 4)
  assert.equal(progress.total, c07.expect.progress_total, 'FN-07：权威总工作量变化需同步手算表')
  assert.equal(progress.done, c07.expect.progress_done, 'FN-07：3/4 进度点数字段')
  assert.ok(progress.done * 2 > progress.total, 'FN-07：必须落在 >50% 分支')
  const refunded = ok('abort_work', { state: refunding, work_id: K.work_id })
  expectEntry(refunded.state, {
    category: 'contract_refund', amount: c07.expect.refund_entry_amount, work_id: K.work_id, id_suffix: `.${K.work_id}`
  }, 'FN-07')
  assert.equal(Math.floor(K.offer_01_contract_budget * (progress.total - progress.done) / progress.total),
    c07.expect.refund_amount, 'FN-07：退款公式手算')
  assert.equal(refunded.state.finance.balance, c07.expect.balance, 'FN-07 余额')
  const highLedger = assertAbortLedger(refunded.state, 'FN-07')
  assert.equal(highLedger.refunds.length, c07.expect.refund_entry_count)
  assert.equal(highLedger.penalties.length, c07.expect.penalty_entry_count, 'FN-07：退款分支不再叠加违约金')

  // FN-08 交付：承制奖励一笔流入，归因合计等于 Archive 利润。
  const c08 = financeCases.get('FN-08')
  const { delivered, reward } = successRewardDelivery()
  assert.equal(delivered.state.finance.entries.filter((entry) => entry.category === 'success_reward_received').length,
    c08.expect.reward_entry_count)
  assert.equal(reward, Math.floor(delivered.report.bd_revenue * c08.expect.reward_permille / 1000))
  assertNoDuplicateCategory(delivered.state, 'FN-08')
  const deliveredRecord = delivered.state.archive.works[0]
  const deliveredAttribution = delivered.state.finance.entries
    .filter((entry) => entry.work_id === deliveredRecord.id)
    .reduce((sum, entry) => sum + entry.amount, 0)
  assert.equal(deliveredRecord.finance_summary.profit, deliveredAttribution, 'FN-08：交付归因合计等于利润（DA §7.5 不变式 4）')
  assert.equal(financeLedgerBalance(delivered.state), delivered.state.finance.balance, 'FN-08 INV-16')
})

test('M5 公司结局：真实 WASM 拒绝状态、原因与结局归属不一致', () => {
  const closed = ok('end_company', { state: ok('initialize', { seed: 7 }).state }).state
  const missingReason = structuredClone(closed)
  missingReason.company.end_reason = null
  const missingResponse = call('finalize_company', { state: missingReason })
  assert.equal(missingResponse.error?.code, 'INVALID_STATE')
  assert.match(missingResponse.error.message, /INV-21 closing\/ended/)

  const runningReason = ok('initialize', { seed: 7 }).state
  runningReason.company.end_reason = 'voluntary'
  const runningResponse = call('finalize_company', { state: runningReason })
  assert.equal(runningResponse.error?.code, 'INVALID_STATE')
  assert.match(runningResponse.error.message, /INV-21 running/)

  const finalized = ok('finalize_company', { state: closed }).state
  finalized.company.status = 'running'
  finalized.company.end_reason = null
  const resultResponse = call('finalize_company', { state: finalized })
  assert.equal(resultResponse.error?.code, 'INVALID_STATE')
  assert.match(resultResponse.error.message, /INV-22 archive.company_result/)
})

test('M2 结清负余额：提交前原子拒绝，不写流水或 Archive', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = ok('end_company', { state }).state
  forceCash(state, 1000)
  assert.equal(state.finance.balance, 1000)

  const beforeHash = ok('hash_state', { state }).hash
  const beforeBalance = state.finance.balance
  const blocked = call('finalize_delivery', { state, work_id: 'work_01' })
  assert.equal(blocked.error.code, 'INSUFFICIENT_FUNDS')
  assert.match(blocked.error.message, /余额将为负/)
  assert.equal('state' in blocked, false)
  assert.equal(ok('hash_state', { state }).hash, beforeHash)
  assert.equal(state.finance.balance, beforeBalance)
  assert.equal(state.works.length, 1)
  assert.equal(state.archive.works.length, 0)
})

test('生命周期命令先校验输入：不得靠交付或关闭洗白非法状态', () => {
  let state = startedContract()
  const invalidSupervisor = JSON.parse(JSON.stringify(state))
  invalidSupervisor.works[0].supervisor_staff_id = null
  const delivered = call('deliver_work', { state: invalidSupervisor, work_id: 'work_01' })
  assert.equal(delivered.error.code, 'INVALID_STATE')
  assert.match(delivered.error.message, /INV-27/)
  assert.equal(invalidSupervisor.works.length, 1)
  assert.equal(invalidSupervisor.archive.works.length, 0)

  const ghost = JSON.parse(JSON.stringify(state))
  ghost.staff.find((member) => member.id === 'staff_dir').assignment_work_id = 'ghost'
  const closed = call('end_company', { state: ghost })
  assert.equal(closed.error.code, 'INVALID_STATE')
  assert.match(closed.error.message, /INV-09/)
  assert.equal(ghost.company.status, 'running')
  assert.equal(ghost.staff.find((member) => member.id === 'staff_dir').assignment_work_id, 'ghost')
})

test('重复查看事件也必须先校验输入状态', () => {
  let state = startedContract()
  state.events.pending.push(injectedEvent('work_01'))
  state.events.pending[0].viewed = true
  state.finance.balance += 1
  const result = call('view_event', { state, work_id: 'work_01', event_id: 'schedule_slip' })
  assert.equal(result.error.code, 'INVALID_STATE')
  assert.match(result.error.message, /INV-16/)
  assert.equal('state' in result, false)
})

test('M2 关闭预演：无法非负结清时拒绝进入不可逆 closing', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  forceCash(state, 1000)
  const beforeHash = ok('hash_state', { state }).hash
  const blocked = call('end_company', { state })
  assert.equal(blocked.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in blocked, false)
  assert.equal(ok('hash_state', { state }).hash, beforeHash)
  assert.equal(state.company.status, 'running')
  assert.equal(state.works[0].status, 'producing')
  assert.equal(state.staff.find((member) => member.id === 'staff_dir').assignment_work_id, 'work_01')
})

test('M2 第 520 周：完成当周结算后锁 closing/time_limit，剩余项目转 company_closed', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state.company.week = 519
  state.works[0].deadline_week = 600

  const result = ok('advance_week', { state })
  assert.equal(result.state.company.week, 520)
  assert.equal(result.state.company.status, 'closing')
  assert.equal(result.state.company.end_reason, 'time_limit')
  assert.equal(result.state.works[0].status, 'delivering')
  assert.equal(result.report.events.reason, 'company_closed')

  const settled = ok('finalize_delivery', { state: result.state, work_id: 'work_01' })
  assert.equal(settled.report.end_reason, 'company_closed')
  assert.equal(settled.report.forced, true)
  assert.equal(settled.report.gate_completion_permille, 0)
  assert.equal(settled.company_status, 'ended')

  const outcome = ok('finalize_company', { state: settled.state })
  assert.equal(outcome.result.reason, 'time_limit')
  assert.equal(outcome.result.weeks, 520)
  assert.equal(outcome.result.negatives.length, 1)
})

test('#120 第 520 周：pending 结清后再锁 closing/time_limit，事件不被清空丢弃', () => {
  const state = terminalPendingState()
  state.company.week = 519
  state.works[0].deadline_week = 600
  for (const member of state.staff) member.last_participation = null
  const result = ok('advance_week', { state })
  assert.equal(result.state.company.week, 520)
  assert.equal(result.state.company.status, 'closing')
  assert.equal(result.state.company.end_reason, 'time_limit')
  assert.equal(result.state.works[0].status, 'delivering')
  assert.equal(result.report.events.reason, 'company_closed')
  assert.equal(result.state.events.pending.length, 0)
  assert.deepEqual(result.report.events.expired.map((item) => item.event_id), ['terminal_fixture'])
  assert.equal(result.report.events.expired[0].automatic, true)
  assert.equal(result.report.funds.delta, result.state.finance.balance - state.finance.balance)
})

test('#120 第 520 周：阶段 7 到期事件与阶段 8 终局结清按处理顺序合并', () => {
  const state = twoProjectsNearDeadline()
  state.company.week = 519
  for (const work of state.works) work.deadline_week = 600
  for (const member of state.staff) member.last_participation = null
  // 一条本周到期（阶段 7 处理），一条不限期（阶段 8 终局结清）；数组顺序故意颠倒。
  const later = terminalEvent('work_b', { eventId: 'zz_later' })
  later.triggered_week = 519
  const early = terminalEvent('work_a', { eventId: 'aa_early' })
  early.triggered_week = 519
  early.expires_week = 519
  state.events.pending.push(later, early)

  const result = ok('advance_week', { state })
  assert.equal(result.state.company.end_reason, 'time_limit')
  assert.equal(result.state.events.pending.length, 0)
  assert.deepEqual(result.report.events.expired.map((item) => item.event_id), ['aa_early', 'zz_later'])
  assert.ok(result.report.events.expired.every((item) => item.automatic === true))
})

test('#120 结清/未结清状态都能 JSON 往返：不补字段、不推进周数、哈希不变', () => {
  // 未结清：pending 仍在，往返后 viewed / expires_week 与哈希都不变。
  const pendingState = timedEventState()
  const pendingRoundTrip = JSON.parse(JSON.stringify(pendingState))
  assert.equal(ok('hash_state', { state: pendingRoundTrip }).hash, ok('hash_state', { state: pendingState }).hash)
  assert.equal(pendingRoundTrip.events.pending.length, 1)
  assert.equal(pendingRoundTrip.events.pending[0].viewed, true)
  assert.equal(pendingRoundTrip.events.pending[0].expires_week, pendingState.events.pending[0].expires_week)
  assert.equal(pendingRoundTrip.company.week, pendingState.company.week)

  // 已自动结清：阶段 7 处理后的状态往返同样稳定，不会因为结清而多出必填字段。
  const settledState = ok('advance_week', { state: pendingState }).state
  const settledRoundTrip = JSON.parse(JSON.stringify(settledState))
  assert.equal(ok('hash_state', { state: settledRoundTrip }).hash, ok('hash_state', { state: settledState }).hash)
  assert.equal(settledRoundTrip.events.pending.length, settledState.events.pending.length)
})

// #121：把限时事件改造成「合法升级配置」的夹具。轻罚 100、硬罚 200，
// 数值完全来自预设，运行时不得乘倍。
function escalationReady(state, workId = null) {
  const event = workId === null
    ? state.events.pending[0]
    : state.events.pending.find((item) => item.work_id === workId)
  event.options = [
    { id: 'soft', label: '轻罚', kind: 'abandon', cost: 100, risk_hint: '', effects: [] },
    { id: 'take', label: '接受', kind: 'accept', cost: 0, risk_hint: '', effects: [] }
  ]
  event.timeout_option_id = 'soft'
  event.escalated = false
  // 避免第 2 周阶段 6 强制交付抢在阶段 7 之前；升级用例只考察超时路径。
  for (const work of state.works) work.deadline_week = 20
  event.escalation = {
    description: '供应商升级催款',
    expires_weeks: 2,
    triggered_week: 0,
    options: [
      { id: 'soft2', label: '轻罚', kind: 'abandon', cost: 0, risk_hint: '', effects: [] },
      { id: 'hard', label: '硬罚', kind: 'abandon', cost: 200, risk_hint: '', effects: [] }
    ],
    timeout_option_id: 'hard'
  }
  return state
}
test('#121 首次超时：执行预设轻罚并原地升级，固定 2 周新期限且身份不变', () => {
  const state = forceCash(escalationReady(timedEventState()), 2000000)
  const week = state.company.week
  const triggered = state.events.pending[0].triggered_week
  const result = ok('advance_week', { state })
  const pending = result.state.events.pending.find((item) => item.event_id === 'schedule_slip')
  assert.ok(pending, '升级不移除 pending')
  assert.equal(pending.escalated, true)
  assert.equal(pending.expires_week, week + 1)
  assert.equal(pending.viewed, true)
  assert.equal(pending.triggered_week, triggered)
  assert.equal(pending.work_id, 'work_01')
  assert.deepEqual(pending.options.map((item) => item.id), ['soft2', 'hard'])
  assert.deepEqual(result.report.events.expired.map((item) => item.option_id), ['soft'])
  assert.equal(result.state.finance.entries.filter((entry) => entry.memo === 'schedule_slip' && entry.amount === -100).length, 1)
  assert.equal(result.state.company.week, week + 1)
})

test('#121 二次超时：自动执行升级预设硬罚并移除 pending，不乘倍', () => {
  const first = ok('advance_week', { state: forceCash(escalationReady(timedEventState()), 5000000) }).state
  const escalated = first.events.pending.find((item) => item.event_id === 'schedule_slip')
  assert.ok(escalated?.escalated)
  const second = ok('advance_week', { state: first })
  assert.equal(second.state.events.pending.some((item) => item.event_id === 'schedule_slip' && item.escalated), false)
  assert.deepEqual(second.report.events.expired.map((item) => item.option_id), ['hard'])
  const penalties = second.state.finance.entries.filter((entry) => entry.memo === 'schedule_slip')
  assert.equal(penalties.filter((entry) => entry.amount === -200).length, 1)
  assert.equal(penalties.filter((entry) => entry.amount === -400).length, 0, '不得自行按双倍扣款')
  assert.equal(second.state.company.status, 'running')
})

test('#121：升级只处理目标事件，同周其他项目 pending 原样保留', () => {
  const drawn = ok('advance_week', { state: twoProjectsNearDeadline() }).state
  for (const event of drawn.events.pending) event.viewed = true
  const state = escalationReady(drawn, 'work_a')
  const target = state.events.pending.find((item) => item.work_id === 'work_a')
  target.expires_week = state.company.week
  const other = state.events.pending.find((item) => item.work_id === 'work_b')
  other.expires_week = state.company.week + 3
  const result = ok('advance_week', { state })
  const kept = result.state.events.pending.find((item) => item.work_id === 'work_b')
  assert.deepEqual(kept, other)
  assert.equal(result.report.events.expired.filter((item) => item.work_id === 'work_b').length, 0)
})

test('#121 升级快照 JSON 往返：字段不丢、哈希稳定、不推进周数', () => {
  const escalated = ok('advance_week', { state: forceCash(escalationReady(timedEventState()), 2000000) }).state
  const roundTrip = JSON.parse(JSON.stringify(escalated))
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state: escalated }).hash)
  assert.equal(roundTrip.company.week, escalated.company.week)
  assert.deepEqual(roundTrip.events.pending, escalated.events.pending)
  assert.equal(roundTrip.events.pending[0].escalated, true)
  assert.equal(roundTrip.events.pending[0].escalation.timeout_option_id, 'hard')
})

test('#121 同样输入重放：升级与二次超时结果逐位一致', () => {
  const run = () => {
    const first = ok('advance_week', { state: forceCash(escalationReady(timedEventState()), 2000000) }).state
    const second = ok('advance_week', { state: first })
    return ok('hash_state', { state: second.state }).hash
  }
  assert.equal(run(), run())
})

test('#121 二次硬罚沿用现金封顶：预设金额大于现金时不产生负余额', () => {
  const state = escalationReady(timedEventState())
  const weeklyCost = state.staff.reduce((sum, member) => sum + member.weekly_salary, 0) + 200000 + 60000
  forceCash(state, weeklyCost + 1000)
  const event = state.events.pending[0]
  event.escalation.triggered_week = state.company.week - 1
  event.escalation.options[1].cost = 500000
  event.escalated = true
  event.options = event.escalation.options
  event.expires_week = state.company.week
  const result = ok('advance_week', { state })
  assert.equal(result.state.events.pending.some((item) => item.event_id === 'schedule_slip'), false)
  assert.equal(result.state.finance.balance, 0)
  const entries = result.state.finance.entries.filter((entry) => entry.memo === 'schedule_slip')
  assert.equal(entries.length, 1)
  assert.ok(entries[0].amount === -1000, '只扣可支付现金，不按预设 500000 记欠款')
})

test('#121 非法升级快照原子拒绝：不推进、不扣款、哈希不变', () => {
  const state = forceCash(escalationReady(timedEventState()), 2000000)
  state.events.pending[0].escalated = true
  state.events.pending[0].escalation = null
  const before = ok('hash_state', { state }).hash
  const failed = call('advance_week', { state })
  assert.ok(failed.error)
  assert.match(failed.error.message, /升级快照/)
  assert.equal('state' in failed, false)
  assert.equal(ok('hash_state', { state }).hash, before)
})
// #122：把事件选项改造成「应急外包」冻结快照；work_id 取 pending 归属、mode 由 Event 固定 emergency。
function vendorEvent(state, workId, item, supplierId = 'supplier_douga', workTotal = 20) {
  findItem(state, workId, 'ep01.script').work_done = findItem(state, workId, 'ep01.script').work_total
  findItem(state, workId, 'ep01.storyboard').work_done = findItem(state, workId, 'ep01.storyboard').work_total
  state.events.pending.push({
    event_id: 'vendor_fixture',
    name: '应急外包夹具',
    work_id: workId,
    triggered_week: state.company.week,
    expires_week: null,
    cooldown_weeks: 0,
    once_per_project: false,
    viewed: true,
    options: [{
      id: 'hire', label: '应急外包', kind: 'outsource', cost: 0, risk_hint: '', effects: [],
      vendor_request: { item_id: item.id, supplier_id: supplierId, work_total: workTotal }
    }]
  })
  return state
}
// 裁决三（2026-12-04）：事件卡片 scope 随 pending 冻结并真实决定选人范围。
function scopeFixtureState({ scope, assign = 'supervisor', seed = 7 } = {}) {
  let state = ok('initialize', { seed }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
  // INV-27 要求开工项目自带合格监督：默认只保留监督在册，其余核心员工处于「公司内但未归属该项目」状态，
  // 正是 project / company 两种作用范围能区分开的合法形状。
  for (const member of state.staff) {
    if (assign === 'supervisor' ? member.id !== 'staff_dir' : true) {
      if (member.assignment_work_id === 'work_01') member.assignment_work_id = null
    }
    member.morale = 60
  }
  const pending = {
    event_id: 'scope_fixture',
    name: '作用范围夹具',
    work_id: 'work_01',
    triggered_week: state.company.week,
    expires_week: null,
    cooldown_weeks: 0,
    once_per_project: false,
    viewed: true,
    options: [{
      id: 'accept', label: '接受', kind: 'accept', risk_hint: '', cost: 0,
      effects: [{ scope: 'instant', target: 'morale', stage: '', value: 5 }]
    }]
  }
  if (scope !== undefined) pending.scope = scope
  state.events.pending = [pending]
  return state
}

test('裁决三：scope=company 作用于公司名册全员，含未归属该项目的员工', () => {
  const state = scopeFixtureState({ scope: 'company' })
  assert.equal(state.staff.filter((member) => member.assignment_work_id === 'work_01').length, 1)
  const resolved = ok('resolve_event', { state, work_id: 'work_01', event_id: 'scope_fixture', option_id: 'accept' }).state
  assert.deepEqual(resolved.staff.map((member) => member.morale), state.staff.map(() => 65))
})

test('裁决三：scope=project 只作用该项目在册员工，公司同事不受影响', () => {
  const state = scopeFixtureState({ scope: 'project' })
  const resolved = ok('resolve_event', { state, work_id: 'work_01', event_id: 'scope_fixture', option_id: 'accept' }).state
  assert.equal(resolved.staff.find((member) => member.id === 'staff_dir').morale, 65)
  assert.deepEqual(resolved.staff.filter((member) => member.id !== 'staff_dir').map((m) => m.morale),
    state.staff.filter((member) => member.id !== 'staff_dir').map(() => 60))
  assert.equal(resolved.events.pending.length, 0)
})

test('裁决三：项目无人在册不再被当作「对公司全员生效」的暗号', () => {
  const state = scopeFixtureState({ scope: 'project', assign: 'none' })
  const rejected = call('resolve_event', { state, event_id: 'scope_fixture', option_id: 'accept' })
  assert.equal(rejected.error?.code, 'INVALID_STATE')
  assert.ok(rejected.error.message.includes('INV-27'), rejected.error.message)
  // 旧行为会在非法形状上回落应用全体 core，把非法状态洗成一次全员士气变化；现在整份拒绝、零副作用。
  assert.deepEqual(rejected.state?.staff?.map((member) => member.morale) ?? state.staff.map(() => 60),
    state.staff.map(() => 60))
})

test('裁决三：pending 缺 scope 键按 project 解码且哈希稳定', () => {
  const state = scopeFixtureState()
  const roundTrip = JSON.parse(JSON.stringify(state))
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state }).hash)
  assert.equal(Object.hasOwn(roundTrip.events.pending[0], 'scope'), false, 'project 不回写 scope，旧存档形状不变')
  const resolved = ok('resolve_event', { state: roundTrip, work_id: 'work_01', event_id: 'scope_fixture', option_id: 'accept' }).state
  assert.equal(resolved.staff.find((member) => member.id === 'staff_dir').morale, 65)
  assert.equal(resolved.staff.filter((member) => member.id !== 'staff_dir').every((m) => m.morale === 60), true)
})

test('裁决三：company 快照 round-trip 保留作用范围，非法取值整份拒绝', () => {
  const state = scopeFixtureState({ scope: 'company' })
  const roundTrip = JSON.parse(JSON.stringify(state))
  assert.equal(roundTrip.events.pending[0].scope, 'company')
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state }).hash)

  const broken = scopeFixtureState({ scope: 'company' })
  broken.events.pending[0].scope = 'nation'
  const rejected = call('resolve_event', { state: broken, work_id: 'work_01', event_id: 'scope_fixture', option_id: 'accept' })
  assert.ok(rejected.error, '非法 scope 必须被拒绝')
  assert.equal(broken.events.pending[0].scope, 'nation')

  const typed = scopeFixtureState({ scope: 'company' })
  typed.events.pending[0].scope = 2
  assert.ok(call('view_event', { state: typed, work_id: 'work_01', event_id: 'scope_fixture' }).error, '非字符串 scope 必须被拒绝')
})

test('裁决三：到期默认分支同样按冻结的 scope 选人', () => {
  const build = (effects) => {
    const state = scopeFixtureState({ scope: 'company' })
    state.events.pending[0].options[0].kind = 'abandon'
    state.events.pending[0].options[0].effects = effects
    state.events.pending[0].expires_week = state.company.week   // 本周末到期，阶段 7 自动执行保守分支
    return state
  }
  const scored = ok('advance_week', { state: build([{ scope: 'instant', target: 'morale', stage: '', value: 5 }]) })
  assert.equal(scored.error, undefined, JSON.stringify(scored.error))
  const control = ok('advance_week', { state: build([{ scope: 'instant', target: 'morale', stage: '', value: 0 }]) })
  assert.equal(control.error, undefined, JSON.stringify(control.error))
  // 周结算本身会按项目归属改动士气，所以对齐口径是「同名成员两次结算的差值」而不是绝对值。
  const before = build([{ scope: 'instant', target: 'morale', stage: '', value: 0 }]).staff
  assert.equal(scored.state.events.pending.length, 0, '到期后应已自动结清')
  for (const member of scored.state.staff) {
    const baseline = control.state.staff.find((entry) => entry.id === member.id).morale
    assert.equal(member.morale - baseline, 5, `${member.id} 未按公司范围吃到 +5`)
    assert.notEqual(member.morale, before.find((entry) => entry.id === member.id).morale)
  }
})

test('#122 内容校验：vendor_request 只允许 outsource 且字段齐全，旧卡无载荷仍合法', () => {
  const card = {
    schema_version: 1, id: 'fixture_vendor', name: '夹具', category: 'quality',
    polarity: 'negative', tier: 'normal', tag: 'fixture', stages: ['animation'],
    priority: 10, cooldown_weeks: 0, once_per_project: false,
    trigger: { metric: 'max_fatigue', op: '>=', threshold: 50 }, random_weight: 0,
    expires_weeks: 0, description: '夹具',
    options: [{ id: 'out', label: '外包', kind: 'outsource', cost: 0, effects: [] },
             { id: 'drop', label: '放弃', kind: 'abandon', cost: 0, effects: [] }]
  }
  const validate = (cards) => ok('validate_event_catalog', { source: 'fixture.json', catalog: { schema_version: 1, cards } })
  assert.equal(validate([card]).ok, true)
  const withVendor = validate([{ ...card, options: [
    { ...card.options[0], vendor_request: { item_id: 'x', supplier_id: 'y', work_total: 10 } },
    card.options[1]
  ] }])
  assert.equal(withVendor.ok, true, JSON.stringify(withVendor.issues))
  const wrongKind = validate([{ ...card, options: [{ ...card.options[0], kind: 'accept', vendor_request:
    { item_id: 'x', supplier_id: 'y', work_total: 10 } }] }])
  assert.ok(wrongKind.issues.some((issue) => issue.field.includes('vendor_request')), JSON.stringify(wrongKind.issues))
  assert.ok(validate([{ ...card, options: [{ ...card.options[0], vendor_request:
    { item_id: '', supplier_id: 'y', work_total: 10 } }] }]).issues.some((issue) => issue.field.includes('item_id')))
})

test('#122 正常签约：resolve_event 调真实 Vendor 内部函数，回执含合同/费用/产能/Finance', () => {
  let state = setupTiny(11)
  state.company.week = 12
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  state = vendorEvent(state, 'work_01', item)
  const before = state.finance.balance
  const result = ok('resolve_event', { state, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(result.state.events.pending.length, 0)
  assert.equal(result.state.contracts.length, 1)
  assert.equal(result.state.contracts[0].mode, 'emergency')
  assert.equal(result.state.contracts[0].item_id, item.id)
  assert.ok(result.vendor.fee_total > 0)
  assert.ok(result.vendor.weekly_cap > 0)
  assert.ok(result.vendor.due_week >= 12)
  assert.equal(result.vendor.finance.category, 'outsourcing')
  assert.equal(result.vendor.finance.work_id, 'work_01')
  assert.equal(before - result.state.finance.balance, result.vendor.fee_total)
  const entry = result.state.finance.entries.find((e) => e.id === result.vendor.finance.entry_id)
  assert.equal(entry.amount, -result.vendor.fee_total)
})

test('#122 专业不匹配：INVALID_INPUT 原子拒绝，pending 保留', () => {
  let state = setupTiny(11)
  state.company.week = 12
  const item = findItem(state, 'work_01', 'ep01.inbetween')
  state = vendorEvent(state, 'work_01', item, 'supplier_genga')
  const before = ok('hash_state', { state }).hash
  const failed = call('resolve_event', { state, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(failed.error.code, 'INVALID_INPUT')
  assert.equal('state' in failed, false)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(state.events.pending.length, 1)
})

test('#122 无产能/无现金：CAPACITY_EXCEEDED 与 INSUFFICIENT_FUNDS 均原子', () => {
  const build = () => {
    let state = setupTiny(11)
    state.company.week = 12
    const item = findItem(state, 'work_01', 'ep01.inbetween')
    return vendorEvent(state, 'work_01', item)
  }
  let busy = build()
  const busyItem = findItem(busy, 'work_01', 'ep01.inbetween')
  busy = ok('sign_outsourcing', {
    state: busy, work_id: 'work_01', item_id: busyItem.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  }).state
  const busyBefore = ok('hash_state', { state: busy }).hash
  const noCapacity = call('resolve_event', { state: busy, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(noCapacity.error.code, 'CAPACITY_EXCEEDED')
  assert.equal('state' in noCapacity, false)
  assert.equal(busy.events.pending.length, 1)
  assert.equal(ok('hash_state', { state: busy }).hash, busyBefore)
  const poor = build()
  const poorSum = poor.finance.entries.reduce((sum, entry) => sum + entry.amount, 0)
  poor.finance.opening_funds = -poorSum
  poor.finance.balance = 0
  const poorBefore = ok('hash_state', { state: poor }).hash
  const noCash = call('resolve_event', { state: poor, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(noCash.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in noCash, false)
  assert.equal(poor.events.pending.length, 1)
  assert.equal(poor.contracts.length, 0)
  assert.equal(ok('hash_state', { state: poor }).hash, poorBefore)
})

test('#122 重复处理与多项目隔离：只移除目标 pending，二次调用 NOT_FOUND', () => {
  let state = setupTiny(11)
  state.company.week = 12
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_b', duration_weeks: 26 }).state
  const itemA = findItem(state, 'work_01', 'ep01.inbetween')
  const itemB = findItem(state, 'work_b', 'ep01.inbetween')
  findItem(state, 'work_b', 'ep01.script').work_done = findItem(state, 'work_b', 'ep01.script').work_total
  findItem(state, 'work_b', 'ep01.storyboard').work_done = findItem(state, 'work_b', 'ep01.storyboard').work_total
  state = vendorEvent(state, 'work_01', itemA)
  state.events.pending.push({ event_id: 'other_pending', name: '其他项目', work_id: 'work_b',
    triggered_week: 12, expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: true,
    options: [{ id: 'ok', label: '确认', kind: 'accept', cost: 0, effects: [] }] })
  const otherBefore = structuredClone(state.events.pending.find((e) => e.work_id === 'work_b'))
  const first = ok('resolve_event', { state, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(first.state.events.pending.length, 1)
  const otherAfter = first.state.events.pending[0]
  assert.equal(otherAfter.event_id, otherBefore.event_id)
  assert.equal(otherAfter.work_id, otherBefore.work_id)
  assert.equal(otherAfter.viewed, otherBefore.viewed)
  assert.equal(otherAfter.options.length, otherBefore.options.length)
  assert.equal(otherAfter.options[0].id, otherBefore.options[0].id)
  // 新增的 vendor_request 字段对旧选项恒为 null，不改变既有语义。
  assert.equal(otherAfter.options[0].vendor_request, null)
  const again = call('resolve_event', { state: first.state, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(again.error.code, 'NOT_FOUND')
})

test('#122 同 seed 重放：vendor_request 签约结果与状态哈希一致', () => {
  const run = () => {
    let state = setupTiny(11)
    state.company.week = 12
    const item = findItem(state, 'work_01', 'ep01.inbetween')
    state = vendorEvent(state, 'work_01', item)
    const result = ok('resolve_event', { state, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
    return { hash: ok('hash_state', { state: result.state }).hash, vendor: result.vendor }
  }
  assert.deepEqual(run(), run())
})

test('#122 旧存档兼容：缺 vendor_request 的 pending 快照 round-trip 哈希稳定', () => {
  let state = setupTiny(11)
  state.events.pending.push({ event_id: 'legacy', name: '旧事件', work_id: 'work_01',
    triggered_week: 0, expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: true,
    options: [{ id: 'ok', label: '确认', kind: 'accept', cost: 0, effects: [] }] })
  const roundTrip = JSON.parse(JSON.stringify(state))
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state }).hash)
  assert.equal('vendor_request' in roundTrip.events.pending[0].options[0], false)
  const blocked = call('resolve_event', { state, work_id: 'work_01', event_id: 'nope', option_id: 'ok' })
  assert.ok(blocked.error)
})
test('#133 选项路由：extension 与无载荷 outsource 在 resolve_event 原子拒绝，pending 保留', () => {
  // event.cpp #122 规则：带 vendor_request 的 outsource 才走 Vendor 合同链；
  // extension 与不带载荷的 outsource 不演变为隐式自动签约，直接拒绝。
  const build = (eventId, options) => {
    let state = setupTiny(11)
    state.company.week = 12
    state.events.pending.push({ event_id: eventId, name: '选项路由夹具', work_id: 'work_01',
      triggered_week: 12, expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: true,
      options })
    return state
  }
  const ext = build('blocked_ext', [{ id: 'ext', label: '申请延期', kind: 'extension', cost: 0, effects: [] }])
  const extBefore = ok('hash_state', { state: ext }).hash
  const blockedExt = call('resolve_event', { state: ext, work_id: 'work_01', event_id: 'blocked_ext', option_id: 'ext' })
  assert.equal(blockedExt.error.code, 'MODE_NOT_ALLOWED', JSON.stringify(blockedExt))
  assert.equal('state' in blockedExt, false)
  assert.equal(ok('hash_state', { state: build('blocked_ext', [{ id: 'ext', label: '申请延期', kind: 'extension', cost: 0, effects: [] }]) }).hash, extBefore)

  const bareOut = build('blocked_out', [{ id: 'out', label: '应急外包', kind: 'outsource', cost: 0, effects: [] }])
  const outBefore = ok('hash_state', { state: bareOut }).hash
  const blockedOut = call('resolve_event', { state: bareOut, work_id: 'work_01', event_id: 'blocked_out', option_id: 'out' })
  assert.equal(blockedOut.error.code, 'MODE_NOT_ALLOWED', JSON.stringify(blockedOut))
  assert.equal('state' in blockedOut, false)
  assert.equal(ok('hash_state', { state: build('blocked_out', [{ id: 'out', label: '应急外包', kind: 'outsource', cost: 0, effects: [] }]) }).hash, outBefore)
})
test('#123 内容校验：company 事件只允许资金负向与全员工状态，不写项目制作', () => {
  const base = {
    schema_version: 1, id: 'company_fixture', name: '公司事件', category: 'budget',
    polarity: 'negative', tier: 'normal', tag: 'fixture', stages: [],
    priority: 10, cooldown_weeks: 0, once_per_project: false,
    trigger: { metric: 'funds', op: '<=', threshold: 100 }, random_weight: 0,
    expires_weeks: 0, description: '夹具',
  }
  const validate = (card) => ok('validate_event_catalog',
    { source: 'fixture.json', catalog: { schema_version: 1, cards: [card] } })
  const options = [{ id: 'a', label: '承担', kind: 'abandon', cost: 0,
    effects: [{ scope: 'instant', target: 'morale', value: -3 },
              { scope: 'instant', target: 'funds', value: -1000 }] }]
  assert.equal(validate({ ...base, scope: 'company', options }).ok, true)
  assert.equal(validate({ ...base, scope: 'project', options }).ok, true)
  assert.equal(validate({ ...base, options }).ok, true, '缺 scope 默认 project')
  assert.ok(validate({ ...base, scope: 'nope', options }).issues.some((i) => i.field === 'scope'))
  const badQuality = [{ id: 'a', label: 'x', kind: 'abandon', cost: 0,
    effects: [{ scope: 'instant', target: 'quality', value: -1 }] }]
  assert.ok(validate({ ...base, scope: 'company', options: badQuality }).issues.some((i) => i.field === 'scope'))
  const badIncome = [{ id: 'a', label: 'x', kind: 'abandon', cost: 0,
    effects: [{ scope: 'instant', target: 'funds', value: 100 }] }]
  assert.ok(validate({ ...base, scope: 'company', options: badIncome }).issues.some((i) => i.field === 'scope'))
})

test('#123 P1-G2：事件效果经领域 helper 写入，玩家可见结果与旧路径一致', () => {
  const run = () => {
    let state = setupTiny(17)
    state = assign(state, 'staff_dir', 'work_01')
    state.events.pending.push({
      event_id: 'effect_fixture', name: '效果夹具', work_id: 'work_01',
      triggered_week: 0, expires_week: null, cooldown_weeks: 0,
      once_per_project: false, viewed: true,
      options: [{ id: 'a', label: '承担', kind: 'abandon', cost: 0, risk_hint: '',
        effects: [{ scope: 'instant', target: 'morale', value: -5 },
                  { scope: 'instant', target: 'fatigue', value: 7 }] }]
    })
    return ok('resolve_event', { state, work_id: 'work_01', event_id: 'effect_fixture', option_id: 'a' }).state
  }
  const first = run()
  const second = run()
  assert.equal(ok('hash_state', { state: first }).hash, ok('hash_state', { state: second }).hash)
  const dir = first.staff.find((m) => m.id === 'staff_dir')
  assert.ok(dir.fatigue >= 7 && dir.morale <= 100 - 5, '经 Staff helper 钳制写入')
})
// ---------------- INV-27 监督岗位 ----------------

function startedContract(offerId = 'offer_01', seed = 7) {
  const state = ok('initialize', { seed }).state
  return startWork({ state, offer_id: offerId, mode: 'contract' }).state
}

function supervisorOf(state, workId) {
  return state.works.find((work) => work.id === workId).supervisor_staff_id
}

test('INV-27 监督执行产能五折，与普通成员同条件产量精确为 1/2', () => {
  const run = (mode) => {
    let state = ok('initialize', { seed: 42 }).state
    const member = state.staff.find((entry) => entry.id === 'staff_dir')
    for (const ability of Object.keys(member.abilities)) member.abilities[ability] = 60
    for (const ability of Object.keys(member.potential)) member.potential[ability] = 60
    const blueprint = singleItemBlueprint(1000)
    blueprint.common[0].ability = 'direction'
    blueprint.common[0].secondary_ability = 'planning'
    state = ok('instantiate_work', {
      state, blueprint, work_id: 'work_01', duration_weeks: 26
    }).state
    if (mode !== 'supervising') {
      state = addIdleSupervisor(state)
      state = assign(state, 'staff_pm')
      state.works[0].supervisor_staff_id = 'staff_pm'
      if (mode === 'backup') state = assign(state, 'staff_dir', null)
    }
    if (mode !== 'backup') state = assign(state, 'staff_dir')
    const advanced = ok('advance_week', { state })
    const item = findItem(advanced.state, 'work_01', 'common.series_comp')
    return advanced.report.works[0].items.find((row) => row.item_id === item.id).points
  }
  const supervising = run('supervising')
  const backup = run('backup')
  const ordinary = run('ordinary') - backup
  assert.ok(supervising > 0)
  assert.equal(ordinary, supervising * 2)
})

test('INV-27 开工即定岗：start_work 产出的在制项目自带合格监督', () => {
  const state = startedContract()
  assert.equal(supervisorOf(state, 'work_01'), 'staff_dir')
  const advanced = ok('advance_week', { state })
  assert.equal(supervisorOf(advanced.state, 'work_01'), 'staff_dir')
})

test('INV-27 名册无合格监督时拒绝开工，且不返回半条状态', () => {
  const state = ok('initialize', { seed: 7 }).state
  const stripped = JSON.parse(JSON.stringify(state))
  for (const member of stripped.staff) member.role = 'animator'
  const blocked = call('start_work', { state: stripped, offer_id: 'offer_01', mode: 'contract' })
  assert.equal(blocked.error?.code, 'INVALID_STATE', JSON.stringify(blocked))
  assert.match(blocked.error.message, /INV-27/)
  assert.equal(blocked.state, undefined)
  assert.equal(blocked.work_id, undefined)
})

test('INV-27 validate 查的是不变量：空缺、悬空引用、职业资格与岗位归属', () => {
  const state = startedContract()
  const vacant = JSON.parse(JSON.stringify(state))
  vacant.works[0].supervisor_staff_id = null
  assert.match(call('advance_week', { state: vacant }).error.message, /缺少监督岗位指派/)

  const dangling = JSON.parse(JSON.stringify(state))
  dangling.works[0].supervisor_staff_id = 'staff_ghost'
  assert.match(call('advance_week', { state: dangling }).error.message, /监督指向不存在的员工/)

  const unassigned = JSON.parse(JSON.stringify(state))
  unassigned.works[0].supervisor_staff_id = 'staff_anim'
  assert.match(call('advance_week', { state: unassigned }).error.message, /监督未分配到该项目/)

  const wrongRole = JSON.parse(JSON.stringify(state))
  wrongRole.works[0].supervisor_staff_id = 'staff_anim'
  wrongRole.staff.find((member) => member.id === 'staff_anim').assignment_work_id = 'work_01'
  assert.match(call('advance_week', { state: wrongRole }).error.message, /监督职业不具备任职资格/)

  const fixture = setupTiny()
  fixture.works[0].supervisor_staff_id = null
  assert.match(call('advance_week', { state: fixture }).error.message, /缺少监督岗位指派/)
})

function stateWithTransferCandidate(role, score, promote = true) {
  let state
  if (role === '演出') {
    state = ok('initialize', { seed: 7 }).state
    state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
    state = assign(state, 'staff_dir')
  } else {
    state = startedContract()
  }
  const candidate = JSON.parse(JSON.stringify(state.staff.find((member) => member.id === 'staff_ka')))
  candidate.id = 'staff_transfer'
  candidate.name = '转任监督'
  candidate.role = role
  for (const ability of Object.keys(candidate.abilities)) {
    candidate.abilities[ability] = score
    candidate.potential[ability] = Math.max(candidate.potential[ability], score)
  }
  candidate.assignment_work_id = null
  candidate.last_participation = null
  state.staff.push(candidate)
  if (role !== '演出' && promote) {
    state = ok('change_staff_profession', {
      state, staff_id: candidate.id, profession: '监督'
    }).state
  }
  if (promote) {
    state = ok('assign_staff', { state, staff_id: candidate.id, work_id: 'work_01' }).state
  }
  return state
}

test('D-03：演出保留短篇/OVA监督通道，其他职业达到 S≥60 后显式转职', () => {
  const special = stateWithTransferCandidate('演出', 60)
  const specialSwap = ok('assign_staff', { state: special, staff_id: 'staff_dir', work_id: null })
  assert.equal(supervisorOf(specialSwap.state, 'work_01'), 'staff_transfer')
  assert.equal(specialSwap.state.staff.find((member) => member.id === 'staff_transfer').role, '演出')

  for (const role of ['作画', '脚本']) {
    const qualified = stateWithTransferCandidate(role, 60)
    const swapped = ok('assign_staff', { state: qualified, staff_id: 'staff_dir', work_id: null })
    assert.equal(supervisorOf(swapped.state, 'work_01'), 'staff_transfer', role)
    assert.equal(swapped.state.staff.find((member) => member.id === 'staff_transfer').role, '监督')

    const unfit = stateWithTransferCandidate(role, 59, false)
    const before = ok('hash_state', { state: unfit }).hash
    const rejected = call('change_staff_profession', {
      state: unfit, staff_id: 'staff_transfer', profession: '监督'
    })
    assert.equal(rejected.error?.code, 'GATE_UNMET', `${role}/S59`)
    assert.equal(supervisorOf(unfit, 'work_01'), 'staff_dir')
    assert.equal(ok('hash_state', { state: unfit }).hash, before)
  }
})

test('D-03：任职后能力下降不撤销资格；基础监督职业仍需满足项目 S 门槛', () => {
  let state = stateWithTransferCandidate('脚本', 70, 70)
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: null }).state
  const transfer = state.staff.find((member) => member.id === 'staff_transfer')
  transfer.abilities.direction = 0
  transfer.abilities.coordination = 0
  const advanced = ok('advance_week', { state })
  assert.equal(supervisorOf(advanced.state, 'work_01'), 'staff_transfer')

  let initial = ok('initialize', { seed: 7 }).state
  const director = initial.staff.find((member) => member.id === 'staff_dir')
  for (const ability of Object.keys(director.abilities)) {
    if (ability !== 'direction' && ability !== 'coordination') {
      director.abilities[ability] = 100
      director.potential[ability] = 100
    }
  }
  director.abilities.direction = 0
  director.abilities.coordination = 0
  const natural = ok('start_work', { state: initial, offer_id: 'offer_01', mode: 'contract' }).state
  assert.equal(supervisorOf(natural, 'work_01'), 'staff_dir')
})

test('D-03：在任转任监督能力下降后仍按监督身份执行团队与项级磨合规则', () => {
  const appointed = () => {
    let state = stateWithTransferCandidate('脚本', 70, 70)
    state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: null }).state
    state.staff.find((member) => member.id === 'staff_transfer').abilities.direction = 0
    state.staff.find((member) => member.id === 'staff_transfer').abilities.coordination = 0
    return state
  }
  const points = (result) => result.report.works[0].items.reduce((sum, item) => sum + item.points, 0)

  const sameProject = appointed()
  sameProject.company.week = 1
  sameProject.staff.find((member) => member.id === 'staff_transfer').last_participation = {
    work_id: 'work_01', item_id: 'ep01.script', week: 0
  }
  const switchedProject = structuredClone(sameProject)
  switchedProject.staff.find((member) => member.id === 'staff_transfer').last_participation.work_id = 'work_old'
  assert.ok(points(ok('advance_week', { state: switchedProject })) <
    points(ok('advance_week', { state: sameProject })), '在任监督换项目仍扣团队级产能')

  const priorWeek = ok('advance_week', { state: appointed() }).state
  const removedContributor = structuredClone(priorWeek)
  for (const episode of removedContributor.works[0].episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) {
        item.contributors = item.contributors.filter((id) => id !== 'staff_transfer')
      }
    }
  }
  assert.equal(points(ok('advance_week', { state: removedContributor })),
    points(ok('advance_week', { state: priorWeek })), '在任监督不因能力下降重新判个人项接手')
})

test('INV-27 缺 supervisor_staff_id 键的存档按非法输入拒绝，不被默认值掩盖', () => {
  const state = startedContract()
  const legacy = JSON.parse(JSON.stringify(state))
  delete legacy.works[0].supervisor_staff_id
  assert.equal(call('advance_week', { state: legacy }).error?.code, 'INVALID_INPUT')
})

test('INV-27 同一员工被两项目同时指定为监督时判重复', () => {
  let state = startedContract()
  state = addIdleSupervisor(state)
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  assert.deepEqual([supervisorOf(state, 'work_01'), supervisorOf(state, 'work_02')], ['staff_dir', 'staff_pm'])

  const duplicate = JSON.parse(JSON.stringify(state))
  duplicate.works[1].supervisor_staff_id = 'staff_dir'
  const before = ok('hash_state', { state: duplicate }).hash
  const conflict = call('advance_week', { state: duplicate })
  assert.equal(conflict.error?.code, 'INVALID_STATE', JSON.stringify(conflict))
  assert.match(conflict.error.message, /INV-27.*重复/)
  assert.equal(ok('hash_state', { state: duplicate }).hash, before)
})

test('INV-27 无合格替补时在任监督关键岗位锁定，调离命令整体作废', () => {
  let state = startedContract()
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_01' }).state
  const before = ok('hash_state', { state }).hash

  const locked = call('assign_staff', { state, staff_id: 'staff_dir', work_id: null })
  assert.equal(locked.error?.code, 'INVALID_PHASE', JSON.stringify(locked))
  assert.match(locked.error.message, /关键岗位锁定/)
  assert.equal(ok('hash_state', { state }).hash, before)
  assert.equal(supervisorOf(state, 'work_01'), 'staff_dir')
  assert.equal(state.staff.find((member) => member.id === 'staff_dir').assignment_work_id, 'work_01')
})

test('INV-27 有合格替补时调离即原子换岗，回执里不留监督空缺', () => {
  let state = startedContract()
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_01' }).state

  const withBackup = JSON.parse(JSON.stringify(state))
  const backup = JSON.parse(JSON.stringify(withBackup.staff.find((member) => member.id === 'staff_ka')))
  backup.id = 'staff_pm'
  backup.name = '赵制作'
  backup.role = 'production_manager'
  backup.assignment_work_id = null
  backup.last_participation = null
  // 有合格替补是前提：替身能力直接拉满，不让初始名册的 S 决定这条用例。
  for (const key of Object.keys(backup.abilities)) {
    backup.abilities[key] = 80
    backup.potential[key] = 90
  }
  withBackup.staff.push(backup)

  const swapped = ok('assign_staff', { state: withBackup, staff_id: 'staff_dir', work_id: null })
  assert.equal(supervisorOf(swapped.state, 'work_01'), 'staff_pm', 'sup=' + supervisorOf(swapped.state, 'work_01') + ' roles=' + JSON.stringify(swapped.state.staff.map((m) => [m.id, m.role])))
  assert.equal(swapped.state.staff.find((member) => member.id === 'staff_dir').assignment_work_id, null)
  // 岗位不改变职业身份（DEC-STAFF-008）
  assert.equal(swapped.state.staff.find((member) => member.id === 'staff_pm').role, '监督')
})

test('INV-27 非法监督空缺不得借调人命令洗白，已有监督时不静默换岗', () => {
  let state = startedContract()
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_01' }).state
  const withBackup = JSON.parse(JSON.stringify(state))
  const backup = JSON.parse(JSON.stringify(withBackup.staff.find((member) => member.id === 'staff_ka')))
  backup.id = 'staff_pm'
  backup.role = 'animation_director'
  backup.assignment_work_id = null
  backup.last_participation = null
  withBackup.staff.push(backup)

  // 非法存档必须先拒绝，不能靠调配命令删除违法事实后返回成功。
  const vacant = JSON.parse(JSON.stringify(withBackup))
  vacant.works[0].supervisor_staff_id = null
  const beforeHash = ok('hash_state', { state: withBackup }).hash
  const rejected = call('assign_staff', { state: vacant, staff_id: 'staff_pm', work_id: 'work_01' })
  assert.equal(rejected.error.code, 'INVALID_STATE')
  assert.match(rejected.error.message, /INV-27/)
  assert.equal(ok('hash_state', { state: withBackup }).hash, beforeHash)

  // 在任监督未被调走时，另一名合格员工只是以普通成员身份加入（§14.8 不改变岗位）
  const kept = ok('assign_staff', { state: withBackup, staff_id: 'staff_pm', work_id: 'work_01' })
  assert.equal(supervisorOf(kept.state, 'work_01'), 'staff_dir')
})

test('INV-27 跨项目调动普通成员不破坏两个项目的监督', () => {
  let state = startedContract()
  state = addIdleSupervisor(state)
  state = startWork({ state, offer_id: 'offer_02', mode: 'contract' }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_02' }).state

  const advanced = ok('advance_week', { state }).state
  assert.equal(supervisorOf(advanced, 'work_01'), 'staff_dir')
  assert.equal(supervisorOf(advanced, 'work_02'), 'staff_pm')
  assert.ok(allItems(advanced, 'work_02').some((item) => item.work_done > 0))
  assert.equal(advanced.staff.find((member) => member.id === 'staff_dir').assignment_work_id, 'work_01')
  assert.equal(advanced.staff.find((member) => member.id === 'staff_pm').assignment_work_id, 'work_02')
})

// ---- 招聘（M0 命令 5/6/7，§14.13.1）：与 scripts/lib/recruit-oracle.mjs 逐位对拍 ----

const rich = (state) => {
  const copy = JSON.parse(JSON.stringify(state))
  copy.finance.opening_funds += 50_000_000
  copy.finance.balance += 50_000_000
  return copy
}

const scoutCtx = (state, extra = {}) => ({
  seed: state.seed,
  week: state.company.week,
  company_status: state.company.status,
  pending_count: state.events.pending.length,
  last_scout_week: state.recruitment.last_scout_week,
  balance: state.finance.balance,
  pity: state.recruitment.pity,
  ...extra
})

test('initialize 招聘池与 oracle 逐候选一致', () => {
  for (const seed of [42, 20261127]) {
    const state = ok('initialize', { seed }).state
    // 6 个核心槽 + 1 张独立的临时用工候选
    assert.equal(state.recruitment.pool.length, 6)
    assert.equal(state.temporary_candidates.length, 1)
    assert.equal(state.recruitment.pool.some((candidate) => candidate.origin === 'temporary'), false)
    assert.deepEqual(state.recruitment.pity, { since_sr: 0, since_ssr: 0 })
    assert.equal(state.recruitment.last_scout_week, null)
    const regulars = state.recruitment.pool.filter((candidate) => candidate.origin === 'regular')
    assert.equal(regulars.length, 6)
    regulars.forEach((candidate, index) => {
      assert.equal(candidate.expires_week, null)
      const expected = generateCandidate(seed, 0, index, { purpose: PURPOSE.recruit })
      assert.deepEqual(candidate.staff, expected.staff)
    })
    const temporary = state.temporary_candidates[0]
    assert.equal(temporary.origin, 'temporary')
    assert.equal(temporary.expires_week, null)
    assert.equal(temporary.staff.employment, 'temporary')
    assert.deepEqual(temporary.staff, generateTemporary(seed, 0, 6, 100).staff)
  }
})

test('scout 成功：候选/保底/窗口/流水与 oracle 一致，同周第二次拒绝', () => {
  const state = ok('initialize', { seed: 42 }).state
  const result = ok('scout', { state })
  const expected = oracleScout(scoutCtx(state), state.recruitment.pool)
  assert.equal(expected.error, null)
  assert.deepEqual(result.added_ids, expected.added_ids)
  assert.deepEqual(result.state.recruitment.pool, expected.pool)
  assert.deepEqual(result.state.recruitment.pity, expected.pity)
  assert.equal(result.state.recruitment.last_scout_week, 0)
  const added = result.state.recruitment.pool.find((candidate) => candidate.staff.id === result.added_ids[0])
  assert.equal(added.origin, 'scout')
  assert.equal(added.expires_week, 2)
  const entry = result.state.finance.entries.find((item) => item.id === 'w0.operations.scout')
  assert.equal(entry.category, 'operations')
  assert.equal(entry.amount, -50000)
  assert.equal(result.state.finance.balance, state.finance.balance - 50000)
  assert.equal(call('scout', { state: result.state }).error.code, 'INVALID_PHASE')
})

test('scout 定向：role 与 focus_ability 的强制职业与 oracle 一致', () => {
  const state = ok('initialize', { seed: 42 }).state
  const byRole = ok('scout', { state, role: '脚本' })
  assert.deepEqual(byRole.state.recruitment.pool, oracleScout(scoutCtx(state, { role: '脚本' }), state.recruitment.pool).pool)
  const byFocus = ok('scout', { state, focus_ability: 'original_art' })
  assert.deepEqual(byFocus.state.recruitment.pool, oracleScout(scoutCtx(state, { focus_ability: 'original_art' }), state.recruitment.pool).pool)
  assert.equal(byFocus.state.recruitment.pool.at(-1).staff.role, '作画')
  assert.equal(call('scout', { state, role: '作画', focus_ability: 'original_art' }).error.code, 'INVALID_INPUT')
  assert.equal(call('scout', { state, role: 'nope' }).error.code, 'INVALID_INPUT')
  assert.equal(call('scout', { state, focus_ability: 'nope' }).error.code, 'INVALID_INPUT')
  assert.equal(call('scout', { state, focus_ability: 'animation' }).error.code, 'INVALID_INPUT')
  assert.equal(call('scout', { state, focus_ability: 'coordination' }).error.code, 'INVALID_INPUT')
})

test('scout 守卫：pending 事件与资金不足', () => {
  let state = rich(setupTiny(20261127))
  for (let i = 0; i < 24 && state.events.pending.length === 0; i++) {
    state = ok('advance_week', { state }).state
  }
  assert.ok(state.events.pending.length > 0, '夹具应在 24 周内产生待处理事件')
  assert.equal(call('scout', { state }).error.code, 'INVALID_PHASE')
  const poor = ok('initialize', { seed: 42 }).state
  poor.finance.opening_funds = 1000
  poor.finance.balance = 1000
  assert.equal(call('scout', { state: poor }).error.code, 'INSUFFICIENT_FUNDS')
})

test('scout 跨周：保底计数推进与 oracle 一致', () => {
  let state = ok('initialize', { seed: 42 }).state
  const first = ok('scout', { state })
  state = ok('advance_week', { state: first.state }).state
  const second = ok('scout', { state })
  const expected = oracleScout(scoutCtx(state), state.recruitment.pool)
  assert.deepEqual(second.state.recruitment.pool, expected.pool)
  assert.deepEqual(second.state.recruitment.pity, expected.pity)
  assert.equal(second.state.recruitment.last_scout_week, 1)
})

test('hire_temporary：解包签约、项目合同、临时账目与延期联动', () => {
  const started = startWork({
    state: funded(ok('initialize', { seed: 42 }).state),
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  const state = started.state
  const candidate = addTemporaryCandidate(state)
  const balanceBefore = state.finance.balance
  const temporaryCountBefore = state.temporary_candidates.length
  const corePoolBefore = structuredClone(state.recruitment.pool)
  const hired = ok('hire_temporary', { state, work_id: started.work_id, candidate_id: candidate.id })
  assert.equal(hired.staff_id, candidate.id)
  assert.equal(hired.state.temporary_candidates.length, temporaryCountBefore - 1)
  assert.ok(!hired.state.temporary_candidates.some((entry) => entry.staff.id === candidate.id))
  assert.deepEqual(hired.state.recruitment.pool, corePoolBefore)
  const member = hired.state.staff.find((entry) => entry.id === candidate.id)
  assert.equal(member.employment, 'temporary')
  assert.equal(member.assignment_work_id, started.work_id)
  assert.deepEqual(member.temporary_contract, { work_id: started.work_id, start_week: 0, end_week: 52 })
  assert.equal('origin' in member, false)
  assert.equal('expires_week' in member, false)
  const signing = hired.state.finance.entries.find((entry) => entry.id === `w0.temporary.${candidate.id}.signing`)
  assert.equal(signing.category, 'temporary')
  assert.equal(signing.work_id, started.work_id)
  assert.equal(signing.amount, -candidate.signing_fee)
  assert.equal(hired.state.finance.balance, balanceBefore - candidate.signing_fee)

  const extended = ok('request_extension', { state: hired.state, work_id: started.work_id })
  assert.equal(extended.state.staff.find((entry) => entry.id === candidate.id).temporary_contract.end_week, 56)
  const experienceBefore = structuredClone(member.experience)
  const advanced = ok('advance_week', { state: extended.state })
  const salary = advanced.state.finance.entries.find((entry) => entry.id === `w0.temporary.${candidate.id}.salary`)
  assert.equal(salary.category, 'temporary')
  assert.equal(salary.work_id, started.work_id)
  assert.equal(salary.amount, -candidate.weekly_salary)
  assert.equal(advanced.report.funds.costs.salary, 177200)
  assert.equal(advanced.report.funds.costs.temporary, candidate.weekly_salary)
  assert.deepEqual(advanced.state.staff.find((entry) => entry.id === candidate.id).experience, experienceBefore)
  assert.equal(advanced.state.finance.opening_funds + advanced.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0), advanced.state.finance.balance)
})

test('临时候选：能力按声望档、单点补位、周薪 1.2 倍与两周签约费', () => {
  const bands = [[100, 42, 52], [249, 42, 52], [250, 56, 65], [9999, 56, 65], [10000, 66, 74], [300000, 66, 74]]
  for (const [reputation, low, high] of bands) {
    const state = ok('initialize', { seed: 42 }).state
    state.company.reputation = reputation
    const card = refreshTemporary(state.recruitment.pool, 42, 0, reputation)
      .find((candidate) => candidate.origin === 'temporary')
    const primaryAbility = { 作画: 'original_art', 演出: 'direction', 脚本: 'planning', 摄影: 'photography',
      监督: 'direction', 音乐: 'sound', 声优: 'sound', 美术: 'original_art' }[card.staff.role]
    const primary = card.staff.abilities[primaryAbility]
    assert.ok(primary >= low && primary <= high, `声望 ${reputation} 主能力应在 ${low}–${high}：${primary}`)
    for (const [ability, value] of Object.entries(card.staff.abilities)) {
      if (ability === primaryAbility) continue
      assert.equal(value, low, `${ability} 应压在档位下限 ${low}`)
    }
    assert.equal(card.staff.weekly_salary, Math.floor((20000 + primary * 300) * 1.2))
    assert.equal(card.staff.signing_fee, card.staff.weekly_salary * 2)
    assert.equal(card.staff.employment, 'temporary')
    assert.deepEqual(Object.values(card.staff.experience), [0, 0, 0, 0, 0, 0, 0])
  }
})

test('临时候选：签走后下周补位，且不占用常规 6 槽', () => {
  let state = ok('initialize', { seed: 42 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  const card = state.temporary_candidates[0]
  const hired = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: card.staff.id })
  assert.equal(hired.state.temporary_candidates.length, 0, '签走后独立供给源暂时为空')
  assert.ok(!hired.state.recruitment.pool.some((candidate) => candidate.origin === 'temporary'), '核心池始终没有临时卡')

  const advanced = ok('advance_week', { state: hired.state })
  const refreshed = advanced.state.temporary_candidates
  assert.equal(refreshed.length, 1, '下周应补一张临时候选')
  assert.equal(refreshed[0].origin, 'temporary')
  assert.notEqual(refreshed[0].staff.id, card.staff.id, '补位的是新候选，不是原卡')
  assert.equal(advanced.state.recruitment.pool.filter((candidate) => candidate.origin === 'regular').length, 6)
  const hiredMember = advanced.state.staff.find((member) => member.id === card.staff.id)
  assert.equal(hiredMember.employment, 'temporary')
  assert.equal(hiredMember.temporary_contract.work_id, 'work_01')
})

test('临时候选：项目中途可从独立供给源首次招聘，下周继续补位', () => {
  let state = funded(setupTiny(47))
  for (let week = 0; week < 3; week += 1) {
    for (const event of state.events.pending) event.viewed = true
    state = ok('advance_week', { state }).state
  }
  assert.equal(state.company.week, 3)
  assert.equal(state.works[0].status, 'producing')
  assert.equal(state.temporary_candidates.length, 1)
  const corePool = structuredClone(state.recruitment.pool)
  const candidate = state.temporary_candidates[0]
  const hired = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: candidate.staff.id })
  assert.equal(hired.state.company.week, 3)
  assert.equal(hired.state.staff.find((member) => member.id === candidate.staff.id).temporary_contract.start_week, 3)
  assert.deepEqual(hired.state.recruitment.pool, corePool)
  const advanced = ok('advance_week', { state: hired.state })
  assert.equal(advanced.state.temporary_candidates.length, 1)
  assert.notEqual(advanced.state.temporary_candidates[0].staff.id, candidate.staff.id)
})

test('临时候选：旧存档从核心池迁移到独立供给源，新存档拒绝混放', () => {
  const current = funded(setupTiny(48))
  const legacy = structuredClone(current)
  const card = legacy.temporary_candidates[0]
  legacy.recruitment.pool.push(card)
  delete legacy.temporary_candidates
  const hired = ok('hire_temporary', { state: legacy, work_id: 'work_01', candidate_id: card.staff.id })
  assert.equal(hired.state.recruitment.pool.length, 6)
  assert.equal(hired.state.temporary_candidates.length, 0)
  assert.equal(hired.state.staff.some((member) => member.id === card.staff.id), true)

  for (const marker of ['origin', 'employment']) {
    const malformed = structuredClone(current)
    const invalidCard = malformed.temporary_candidates[0]
    if (marker === 'origin') invalidCard.staff.employment = 'core'
    else invalidCard.origin = 'regular'
    malformed.recruitment.pool.push(invalidCard)
    delete malformed.temporary_candidates
    assert.equal(call('advance_week', { state: malformed }).error?.code, 'INVALID_STATE')
  }

  const mixed = structuredClone(current)
  mixed.recruitment.pool.push(mixed.temporary_candidates[0])
  assert.equal(call('advance_week', { state: mixed }).error?.code, 'INVALID_STATE')
})

test('临时候选：独立供给源拒绝错误来源、窗口与多候选', () => {
  const current = funded(setupTiny(49))
  const wrongOrigin = structuredClone(current)
  wrongOrigin.temporary_candidates[0].origin = 'regular'
  assert.equal(call('advance_week', { state: wrongOrigin }).error?.code, 'INVALID_STATE')

  const expiring = structuredClone(current)
  expiring.temporary_candidates[0].expires_week = 1
  assert.equal(call('advance_week', { state: expiring }).error?.code, 'INVALID_STATE')

  const crowded = structuredClone(current)
  crowded.temporary_candidates.push(structuredClone(crowded.temporary_candidates[0]))
  assert.equal(call('advance_week', { state: crowded }).error?.code, 'INVALID_STATE')
})

test('hire_temporary：声望 Tier 弹性工位上限按公司总人数计算', () => {
  const cases = [
    [99, 1], [100, 1], [249, 1], [250, 2], [599, 2], [600, 2], [1999, 2],
    [2000, 3], [9999, 3], [10000, 3], [59999, 3], [60000, 4], [299999, 4], [300000, 4]
  ]
  for (const [reputation, capacity] of cases) {
    let state = funded(setupTiny(42))
    state.company.reputation = reputation
    for (let index = 0; index < capacity; index++) {
      const candidate = addTemporaryCandidate(state, `temp_${reputation}_${index}`)
      state = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: candidate.id }).state
    }
    const extra = addTemporaryCandidate(state, `temp_${reputation}_overflow`)
    const before = ok('hash_state', { state }).hash
    const result = call('hire_temporary', { state, work_id: 'work_01', candidate_id: extra.id })
    assert.equal(result.error?.code, 'CAPACITY_EXCEEDED', `声望 ${reputation} 的工位上限应为 ${capacity}`)
    assert.equal('state' in result, false)
    assert.equal(ok('hash_state', { state }).hash, before)
  }
})

test('hire_temporary：工位上限不按项目分别计算', () => {
  let state = funded(setupTiny(42))
  state = addIdleSupervisor(state)
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_02', duration_weeks: 26 }).state
  const first = addTemporaryCandidate(state, 'temp_work_01')
  state = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: first.id }).state
  const second = addTemporaryCandidate(state, 'temp_work_02')
  const before = ok('hash_state', { state }).hash
  const result = call('hire_temporary', { state, work_id: 'work_02', candidate_id: second.id })
  assert.equal(result.error.code, 'CAPACITY_EXCEEDED')
  assert.equal('state' in result, false)
  assert.equal(ok('hash_state', { state }).hash, before)
})

test('hire_temporary：错误守卫与资金不足失败原子', () => {
  let state = funded(setupTiny(42))
  const candidate = addTemporaryCandidate(state)
  assert.equal(call('hire_temporary', { state }).error.code, 'INVALID_INPUT')
  assert.equal(call('hire_temporary', { state, work_id: 'missing', candidate_id: candidate.id }).error.code, 'NOT_FOUND')
  assert.equal(call('hire_temporary', { state, work_id: 'work_01', candidate_id: 'missing' }).error.code, 'NOT_FOUND')
  const coreCandidate = state.recruitment.pool.find((entry) => entry.staff.employment === 'core')
  assert.equal(call('hire_temporary', { state, work_id: 'work_01', candidate_id: coreCandidate.staff.id }).error.code, 'NOT_FOUND')

  const poor = setupTiny(42)
  const poorCandidate = addTemporaryCandidate(poor)
  poor.finance.entries.push({
    id: 'manual.cash.drain', week: 0, work_id: null, category: 'production', amount: -poor.finance.balance, memo: 'fixture'
  })
  poor.finance.balance = 0
  const before = ok('hash_state', { state: poor }).hash
  const result = call('hire_temporary', { state: poor, work_id: 'work_01', candidate_id: poorCandidate.id })
  assert.equal(result.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in result, false)
  assert.equal(ok('hash_state', { state: poor }).hash, before)

  const scouted = ok('scout', { state: funded(setupTiny(43)) }).state
  const expiring = scouted.recruitment.pool.at(-1)
  scouted.company.week = expiring.expires_week
  assert.equal(call('hire_temporary', { state: scouted, work_id: 'work_01', candidate_id: expiring.staff.id }).error.code, 'NOT_FOUND')

  state = funded(setupTiny(44))
  state.works[0].status = 'planning'
  for (const member of state.staff) member.assignment_work_id = null
  const settledCandidate = addTemporaryCandidate(state, 'temp_settled')
  assert.equal(call('hire_temporary', { state, work_id: 'work_01', candidate_id: settledCandidate.id }).error.code, 'INVALID_PHASE')
})

test('hire_temporary：主动关闭保留合同至实际结清并写入团队快照', () => {
  let state = funded(setupTiny(45))
  const candidate = addTemporaryCandidate(state, 'temp_closing')
  state = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: candidate.id }).state
  const item = allItems(state, 'work_01')[0]
  item.work_done = 1
  item.contributors.push(candidate.id)

  const closing = ok('end_company', { state })
  assert.equal(closing.state.company.status, 'closing')
  assert.equal(closing.state.works[0].status, 'delivering')
  const member = closing.state.staff.find((entry) => entry.id === candidate.id)
  assert.equal(member.assignment_work_id, 'work_01')
  assert.deepEqual(member.temporary_contract, { work_id: 'work_01', start_week: 0, end_week: 26 })
  assert.ok(ok('hash_state', { state: closing.state }).hash)

  const finalized = ok('finalize_delivery', { state: closing.state, work_id: 'work_01' })
  assert.equal(finalized.company_status, 'ended')
  assert.equal(finalized.state.staff.some((entry) => entry.id === candidate.id), false)
  assert.ok(finalized.state.archive.works[0].team.some((entry) => entry.id === candidate.id))
})

test('hire_temporary：破产关闭同样保留合同并可原子结清', () => {
  let state = funded(setupTiny(46))
  const candidate = addTemporaryCandidate(state, 'temp_bankrupt')
  state = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: candidate.id }).state
  state.finance.entries.push({
    id: 'manual.cash.drain', week: 0, work_id: null, category: 'production', amount: -state.finance.balance, memo: 'fixture'
  })
  state.finance.balance = 0

  const bankrupt = ok('advance_week', { state })
  assert.equal(bankrupt.report.bankrupt, true)
  assert.equal(bankrupt.state.company.status, 'closing')
  assert.equal(bankrupt.state.works[0].status, 'delivering')
  assert.equal(bankrupt.state.staff.find((entry) => entry.id === candidate.id).assignment_work_id, 'work_01')
  assert.ok(ok('hash_state', { state: bankrupt.state }).hash)
  const finalized = ok('finalize_delivery', { state: bankrupt.state, work_id: 'work_01' })
  assert.equal(finalized.company_status, 'ended')
  assert.equal(finalized.state.staff.some((entry) => entry.id === candidate.id), false)
})

test('hire_temporary：第 520 周终局保留合同至最终交付', () => {
  let state = funded(ok('initialize', { seed: 47 }).state)
  state.company.week = 519
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_01' }).state
  const candidate = addTemporaryCandidate(state, 'temp_time_limit')
  state = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: candidate.id }).state

  const terminal = ok('advance_week', { state })
  assert.equal(terminal.state.company.week, 520)
  assert.equal(terminal.state.company.end_reason, 'time_limit')
  assert.equal(terminal.state.company.status, 'closing')
  assert.equal(terminal.state.works[0].status, 'delivering')
  assert.equal(terminal.state.staff.find((entry) => entry.id === candidate.id).assignment_work_id, 'work_01')
  assert.ok(ok('hash_state', { state: terminal.state }).hash)
  const finalized = ok('finalize_delivery', { state: terminal.state, work_id: 'work_01' })
  assert.equal(finalized.company_status, 'ended')
  assert.equal(finalized.state.staff.some((entry) => entry.id === candidate.id), false)
})

test('hire_core：解包入册、包装字段不残留、签约费流水', () => {
  let state = ok('initialize', { seed: 42 }).state
  state = ok('dismiss_staff', { state, staff_id: 'staff_post' }).state
  const candidate = state.recruitment.pool[0]
  const before = state.finance.balance
  const result = ok('hire_core', { state, staff_id: candidate.staff.id })
  assert.equal(result.staff_id, candidate.staff.id)
  assert.equal(result.state.staff.length, 4)
  const hired = result.state.staff.find((member) => member.id === candidate.staff.id)
  assert.deepEqual(hired, candidate.staff)
  assert.equal('expires_week' in hired, false)
  assert.equal('origin' in hired, false)
  assert.equal(result.state.recruitment.pool.length, 5)
  assert.ok(!result.state.recruitment.pool.some((entry) => entry.staff.id === candidate.staff.id))
  const entry = result.state.finance.entries.find((item) => item.id === `w0.salary.${candidate.staff.id}.signing`)
  assert.equal(entry.category, 'salary')
  assert.equal(entry.amount, -candidate.staff.signing_fee)
  assert.equal(result.state.finance.balance, before - candidate.staff.signing_fee)
  assert.equal(call('hire_core', { state, staff_id: 'nobody' }).error.code, 'NOT_FOUND')
})

test('hire_core：过期 scout 候选不可签约且失败原子', () => {
  let state = ok('initialize', { seed: 42 }).state
  state = ok('scout', { state }).state
  const candidate = state.recruitment.pool.at(-1)
  state.company.week = candidate.expires_week
  const before = ok('hash_state', { state }).hash
  const result = call('hire_core', { state, staff_id: candidate.staff.id })
  assert.equal(result.error.code, 'NOT_FOUND')
  assert.equal('state' in result, false)
  assert.equal(ok('hash_state', { state }).hash, before)
})

test('hire_core：不能从独立临时供给源解包候选', () => {
  const state = ok('initialize', { seed: 42 }).state
  const candidate = state.temporary_candidates[0]
  assert.equal(candidate.staff.employment, 'temporary')
  const before = ok('hash_state', { state }).hash
  const result = call('hire_core', { state, staff_id: candidate.staff.id })
  assert.equal(result.error.code, 'NOT_FOUND')
  assert.equal('state' in result, false)
  assert.equal(ok('hash_state', { state }).hash, before)
})

test('hire_core：资金不足与开局正式编制上限 4', () => {
  const poor = ok('initialize', { seed: 42 }).state
  poor.finance.opening_funds = 0
  poor.finance.balance = 0
  assert.equal(call('hire_core', { state: poor, staff_id: poor.recruitment.pool[0].staff.id }).error.code, 'INSUFFICIENT_FUNDS')
  let state = rich(ok('initialize', { seed: 42 }).state)
  assert.equal(state.staff.length, 4)
  assert.equal(call('hire_core', { state, staff_id: state.recruitment.pool[0].staff.id }).error.code, 'CAPACITY_EXCEEDED')
})

test('hire_core 新员工当周可分配（§14.4）', () => {
  let state = setupTiny(42)
  state = ok('dismiss_staff', { state, staff_id: 'staff_post' }).state
  const candidate = state.recruitment.pool[0]
  state = ok('hire_core', { state, staff_id: candidate.staff.id }).state
  state = ok('assign_staff', { state, staff_id: candidate.staff.id, work_id: 'work_01' }).state
  assert.equal(state.staff.find((member) => member.id === candidate.staff.id).assignment_work_id, 'work_01')
})

test('M3 招聘：八职业参与制作后原样进入 Archive 团队快照', () => {
  let state = ok('initialize', { seed: 3 }).state
  const candidate = state.recruitment.pool.find((entry) => entry.staff.role === '监督')
  assert.ok(candidate)
  state = ok('dismiss_staff', { state, staff_id: 'staff_post' }).state
  state = ok('hire_core', { state, staff_id: candidate.staff.id }).state
  state = startWork({ state, offer_id: 'offer_01', mode: 'contract' }).state
  state = assign(state, candidate.staff.id)
  state = ok('advance_week', { state }).state
  assert.ok(allItems(state, 'work_01').some((item) => item.contributors.includes(candidate.staff.id)))
  for (const pending of [...state.events.pending]) {
    state = ok('resolve_event', { state, work_id: pending.work_id, event_id: pending.event_id, option_id: pending.options[0].id }).state
  }
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const member = state.archive.works[0].team.find((entry) => entry.id === candidate.staff.id)
  assert.equal(member?.role, '监督')
})

test('dismiss_staff：移出名册、不预付遣散费', () => {
  const state = ok('initialize', { seed: 42 }).state
  const entriesBefore = state.finance.entries.length
  const balanceBefore = state.finance.balance
  const result = ok('dismiss_staff', { state, staff_id: 'staff_ka' })
  assert.equal(result.state.staff.length, 3)
  assert.ok(!result.state.staff.some((member) => member.id === 'staff_ka'))
  assert.equal(result.state.finance.entries.length, entriesBefore)
  assert.equal(result.state.finance.balance, balanceBefore)
  assert.equal(call('dismiss_staff', { state, staff_id: 'nobody' }).error.code, 'NOT_FOUND')
})

test('dismiss_staff：解雇后至少保留 1 名核心员工', () => {
  let state = ok('initialize', { seed: 42 }).state
  state = ok('dismiss_staff', { state, staff_id: 'staff_ka' }).state
  state = ok('dismiss_staff', { state, staff_id: 'staff_anim' }).state
  state = ok('dismiss_staff', { state, staff_id: 'staff_post' }).state
  assert.equal(state.staff.length, 1)
  assert.equal(call('dismiss_staff', { state, staff_id: 'staff_dir' }).error.code, 'INVALID_PHASE')
})

test('dismiss_staff：监督关键岗位锁定与原子替换', () => {
  const state = setupTiny(42)
  // 排除演出在短篇上的合法监督通道，确保此夹具确实没有可用替补。
  state.staff.find((member) => member.id === 'staff_anim').role = '作画'
  assert.equal(supervisorOf(state, 'work_01'), 'staff_dir')
  const locked = call('dismiss_staff', { state, staff_id: 'staff_dir' })
  assert.equal(locked.error.code, 'INVALID_PHASE')
  assert.match(locked.error.message, /关键岗位锁定/)
  const withBackup = addIdleSupervisor(state)
  const replaced = ok('dismiss_staff', { state: withBackup, staff_id: 'staff_dir' })
  assert.equal(supervisorOf(replaced.state, 'work_01'), 'staff_pm')
  assert.ok(!replaced.state.staff.some((member) => member.id === 'staff_dir'))
  const snapshot = replaced.state.works[0].contributor_snapshots.find((entry) => entry.id === 'staff_dir')
  assert.equal(snapshot?.employment, 'core')
  assert.equal(snapshot?.is_supervisor, true)
  assert.deepEqual(snapshot?.abilities, withBackup.staff.find((member) => member.id === 'staff_dir').abilities)
})

test('dismiss_staff：历史 contributors 不阻止解雇且离岗能力快照进入 Archive', () => {
  let state = setupTiny(42)
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  state = ok('advance_week', { state }).state
  assert.ok(allItems(state, 'work_01').some((item) => item.contributors.includes('staff_ka')))
  const dismissed = ok('dismiss_staff', { state, staff_id: 'staff_ka' })
  assert.equal(dismissed.state.staff.some((member) => member.id === 'staff_ka'), false)
  assert.ok(allItems(dismissed.state, 'work_01').some((item) => item.contributors.includes('staff_ka')))
  const snapshot = dismissed.state.works[0].contributor_snapshots.find((entry) => entry.id === 'staff_ka')
  assert.equal(snapshot?.employment, 'core')
  assert.equal(snapshot?.is_supervisor, false)
  assert.deepEqual(snapshot?.abilities, state.staff.find((member) => member.id === 'staff_ka').abilities)
  const legacy = structuredClone(dismissed.state)
  for (const entry of legacy.works[0].contributor_snapshots) {
    delete entry.employment
    delete entry.abilities
    delete entry.is_supervisor
  }
  assert.equal(ok('validate_state', { state: legacy }).valid, true)
  const partial = structuredClone(dismissed.state)
  delete partial.works[0].contributor_snapshots[0].is_supervisor
  assert.equal(call('validate_state', { state: partial }).error?.code, 'INVALID_INPUT')
  const badAbility = structuredClone(dismissed.state)
  badAbility.works[0].contributor_snapshots[0].abilities.planning = 101
  assert.equal(call('validate_state', { state: badAbility }).error?.code, 'INVALID_STATE')
  const missingAbility = structuredClone(dismissed.state)
  delete missingAbility.works[0].contributor_snapshots[0].abilities.planning
  assert.equal(call('validate_state', { state: missingAbility }).error?.code, 'INVALID_INPUT')
  const unknown = structuredClone(dismissed.state)
  unknown.works[0].contributor_snapshots[0].extra = true
  assert.equal(call('validate_state', { state: unknown }).error?.code, 'INVALID_INPUT')
  state = completeWork(dismissed.state, 'work_01', 80)
  // 本组用例测的是 Archive 快照，不是事件机制：清空 pending 等价于"这一周没有事件"。
  state.events.pending = []
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const archived = state.archive.works[0].team.find((entry) => entry.id === 'staff_ka')
  assert.equal(archived?.employment, 'core')
  assert.equal(archived?.is_supervisor, false)
  assert.deepEqual(archived?.abilities, snapshot?.abilities)
})

test('dismiss_staff：Archive 团队历史不阻止解雇且快照保持不变', () => {
  let state = setupTiny(42)
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  state = ok('advance_week', { state }).state
  state = completeWork(state, 'work_01', 80)
  state.events.pending = []
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  assert.ok(state.archive.works[0].team.some((member) => member.id === 'staff_ka'))
  const dismissed = ok('dismiss_staff', { state, staff_id: 'staff_ka' })
  assert.equal(dismissed.state.staff.some((member) => member.id === 'staff_ka'), false)
  assert.ok(dismissed.state.archive.works[0].team.some((member) => member.id === 'staff_ka'))
})

test('dismiss_staff：参与后解雇再交付，Archive 保留原身份且按 ID 去重', () => {
  let state = setupTiny(42)
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  state = ok('advance_week', { state }).state
  const original = state.staff.find((member) => member.id === 'staff_ka')
  const identity = { id: original.id, name: original.name, role: original.role }
  // M5 扩展 ContributorSnapshot 字段（abilities/employment 等），这里只校验身份三元组
  const pickIdentity = (entry) => ({ id: entry.id, name: entry.name, role: entry.role })
  const items = allItems(state, 'work_01')
  const contributed = items.find((item) => item.contributors.includes(original.id))
  assert.ok(contributed)
  const second = items.find((item) => item.id !== contributed.id)
  assert.ok(second)
  second.work_done = Math.max(1, second.work_done)
  if (!second.contributors.includes(original.id)) second.contributors.push(original.id)

  state = ok('dismiss_staff', { state, staff_id: original.id }).state
  assert.equal(state.staff.some((member) => member.id === original.id), false)
  assert.deepEqual(state.works[0].contributor_snapshots.map(pickIdentity), [identity])
  state = completeWork(state, 'work_01', 80)
  state.events.pending = []
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const archived = state.archive.works[0].team.filter((member) => member.id === original.id)
  assert.equal(archived.length, 1)
  assert.deepEqual(pickIdentity(archived[0]), identity)
})

test('招聘四槽生命周期：换下的候选回自由池，冷却后同身份重返', () => {
  let state = ok('initialize', { seed: 42 }).state
  const initialRegularIds = state.recruitment.pool
    .filter((candidate) => candidate.origin === 'regular').map((candidate) => candidate.staff.id)
  assert.equal(initialRegularIds.length, 6)
  assert.deepEqual(state.recruitment.free_pool, [])

  // 第 1 周：轮换 2 个槽 → 被换下的进自由池，冷却到第 3 周
  state = ok('advance_week', { state }).state
  assert.equal(state.recruitment.free_pool.length, 2)
  assert.ok(state.recruitment.free_pool.every((entry) => entry.expires_week === 3), '冷却结束周 = 换下周 + 2')
  const retired = state.recruitment.free_pool.map((entry) => entry.staff.id)
  assert.ok(retired.every((id) => initialRegularIds.includes(id)), '回池的是原本在架上的候选')

  // 第 2 周：再换 2 个，自由池 4 人且都还在冷却
  state = ok('advance_week', { state }).state
  assert.equal(state.recruitment.free_pool.length, 4)

  // 第 3 周：最早那批冷却结束 → 同身份重返展示槽，自由池回落到 2
  state = ok('advance_week', { state }).state
  const regularIds = state.recruitment.pool
    .filter((candidate) => candidate.origin === 'regular').map((candidate) => candidate.staff.id)
  // 每周固定换下 2 人：累计 6 人入池、2 人重返，池里剩 4
  assert.equal(state.recruitment.free_pool.length, 4)
  assert.ok(retired.some((id) => regularIds.includes(id)), '应出现至少一个同身份重返的候选')
})

test('INV-01：自由人才池候选与普通池接受同一套 Staff 语义校验', () => {
  const base = ok('advance_week', { state: ok('initialize', { seed: 42 }).state }).state
  assert.ok(base.recruitment.free_pool.length > 0)
  const probes = [
    [(staff) => { staff.weekly_salary = -999 }, /weekly_salary/],
    [(staff) => { staff.abilities.direction = 999 }, /候选能力越界/],
    [(staff) => { staff.potential.direction = 101 }, /候选潜力越界/],
    [(staff) => { staff.signing_fee = -1 }, /signing_fee/],
    [(staff) => { staff.role = 'bogus' }, /候选职业/],
    [(staff) => { staff.employment = 'intern' }, /正式候选|employment/],
  ]
  for (const [mutate, expected] of probes) {
    const state = structuredClone(base)
    mutate(state.recruitment.free_pool[0].staff)
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, expected)
    assert.equal('state' in result, false)
  }
})

test('advance_week 招聘池周步骤：部分轮换与 oracle rotatePool 一致', () => {
  const state = ok('initialize', { seed: 42 }).state
  const advanced = ok('advance_week', { state }).state
  const rotated = rotatePool(state.recruitment.pool, 42, 1, { freePool: state.recruitment.free_pool })
  assert.deepEqual(advanced.recruitment.free_pool, rotated.freePool)
  assert.deepEqual(advanced.recruitment.pool, rotated.pool)
  assert.deepEqual(advanced.temporary_candidates,
    refreshTemporary([], 42, 1, state.company.reputation))
  assert.equal(advanced.company.week, 1)
})

test('advance_week 招聘池轮换落点碰撞时仍无放回替换两个槽', () => {
  const state = ok('initialize', { seed: 2 }).state
  state.company.week = 2
  const advanced = ok('advance_week', { state }).state
  const expected = rotatePool(state.recruitment.pool, 2, 3, { freePool: state.recruitment.free_pool })
  assert.deepEqual(advanced.recruitment.free_pool, expected.freePool)
  assert.deepEqual(advanced.recruitment.pool, expected.pool)
  assert.deepEqual(advanced.temporary_candidates,
    refreshTemporary([], 2, 3, state.company.reputation))
  assert.equal(expected.added_ids.length, 2)
  assert.equal(new Set(expected.added_ids).size, 2)
  assert.equal(advanced.recruitment.pool.filter((candidate) => candidate.origin === 'regular').length, 6)
})

test('scout 窗口：expires_week 是首个不可签约周，regular 不受影响', () => {
  let state = ok('initialize', { seed: 42 }).state
  state = ok('scout', { state }).state
  const scoutId = state.recruitment.pool.at(-1).staff.id
  const poolAfterScout = state.recruitment.pool
  state = ok('advance_week', { state }).state
  const rotated = rotatePool(poolAfterScout, 42, 1, { freePool: state.recruitment.free_pool })
  assert.deepEqual(state.recruitment.pool, rotated.pool)
  assert.deepEqual(state.temporary_candidates,
    refreshTemporary([], 42, 1, state.company.reputation))
  assert.ok(state.recruitment.pool.some((candidate) => candidate.staff.id === scoutId))
  state = ok('advance_week', { state }).state
  assert.ok(!state.recruitment.pool.some((candidate) => candidate.staff.id === scoutId))
  assert.ok(state.recruitment.pool.every((candidate) => candidate.origin !== 'regular' || candidate.expires_week === null))
})

// ---- 内容候选（议题 #234 / 裁决一）：content/staff 人物卡的独立供给源 ----

const { cards: staffCatalogCards, blocked: staffCatalogBlocked } = loadStaffCards()
const staffCatalogIds = staffCatalogCards.map((card) => card.staff.id)
const contentOf = (state) => state.recruitment.content_candidates
const contentOracle = (state, week, pool = contentOf(state)) =>
  refreshContentCandidates(pool, state.seed, week, staffCatalogCards,
    { hiredIds: state.staff.map((member) => member.id) })

test('人物卡目录：26 张合法卡入目录且 id 唯一定序，lu_zhaoran 以未就绪挡下', () => {
  assert.equal(staffCatalogCards.length, 26)
  assert.equal(new Set(staffCatalogIds).size, 26)
  assert.deepEqual([...staffCatalogIds].sort(), staffCatalogIds)
  assert.ok(staffCatalogCards.every((card) => card.staff.employment === 'core'))
  assert.equal(staffCatalogBlocked.length, 1)
  assert.equal(staffCatalogBlocked[0].staff_id, 'staff_lu_zhaoran')
  assert.match(staffCatalogBlocked[0].reason, /contract_injection_ready/)
  assert.ok(!staffCatalogIds.includes('staff_lu_zhaoran'))
})

test('initialize 内容候选：独立供给源、目录白名单、与常规/临时槽互不混放', () => {
  for (const seed of [42, 20261127]) {
    const state = ok('initialize', { seed }).state
    const content = contentOf(state)
    assert.equal(content.length, 2)
    assert.equal(state.recruitment.pool.length, 6)
    assert.equal(state.temporary_candidates.length, 1)
    assert.deepEqual(content, contentOracle(state, 0, []))
    for (const candidate of content) {
      assert.equal(candidate.origin, 'content')
      assert.equal(candidate.expires_week, 3)
      assert.equal(candidate.staff.employment, 'core')
      assert.ok(staffCatalogIds.includes(candidate.staff.id))
      assert.ok(!state.staff.some((member) => member.id === candidate.staff.id))
    }
    assert.notEqual(content[0].staff.id, content[1].staff.id)
  }
})

test('advance_week 内容候选：窗口到期移除并按坐标补位，与 oracle 逐周一致', () => {
  let state = ok('initialize', { seed: 42 }).state
  for (let week = 1; week <= 9; week += 1) {
    const previous = contentOf(state)
    state = ok('advance_week', { state }).state
    assert.equal(state.company.week, week)
    assert.deepEqual(contentOf(state), contentOracle(state, week, previous), `week ${week}`)
    assert.ok(contentOf(state).every((candidate) => candidate.expires_week > week
      && candidate.expires_week <= week + 3))
  }
})

test('内容候选不参与常规轮换、不推进保底计数', () => {
  const state = ok('initialize', { seed: 42 }).state
  const advanced = ok('advance_week', { state }).state
  const rotated = rotatePool(state.recruitment.pool, 42, 1, { freePool: state.recruitment.free_pool })
  assert.deepEqual(advanced.recruitment.pool, rotated.pool)
  assert.deepEqual(advanced.recruitment.free_pool, rotated.freePool)
  assert.deepEqual(advanced.recruitment.pity, { since_sr: 0, since_ssr: 0 })
  const ids = [...advanced.recruitment.pool, ...contentOf(advanced), ...advanced.temporary_candidates]
    .map((candidate) => candidate.staff.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('内容候选：同周候选跨周稳定，同 seed 不同 seed 抽取互不影响', () => {
  const a = ok('initialize', { seed: 42 }).state
  const b = ok('initialize', { seed: 43 }).state
  assert.notDeepEqual(contentOf(a).map((c) => c.staff.id), contentOf(b).map((c) => c.staff.id))
  const again = ok('initialize', { seed: 42 }).state
  assert.deepEqual(contentOf(again), contentOf(a))
})

test('内容候选：纯 oracle 周推进可覆盖全部 26 张卡（不重不漏）', () => {
  const seen = new Set()
  let pool = []
  for (let week = 0; week <= 3000 && seen.size < staffCatalogIds.length; week += 1) {
    pool = refreshContentCandidates(pool, 42, week, staffCatalogCards, { hiredIds: [] })
    for (const candidate of pool) seen.add(candidate.staff.id)
  }
  assert.equal(seen.size, staffCatalogIds.length)
  for (const id of staffCatalogIds) assert.ok(seen.has(id), `未出现: ${id}`)
})

test('hire_core 可从内容供给源解包入册：包装字段不残留、候选移除、流水一致', () => {
  let state = ok('initialize', { seed: 42 }).state
  state = ok('dismiss_staff', { state, staff_id: 'staff_post' }).state
  const candidate = contentOf(state)[0]
  const before = state.finance.balance
  const result = ok('hire_core', { state, staff_id: candidate.staff.id })
  assert.equal(result.state.staff.length, 4)
  const hired = result.state.staff.find((member) => member.id === candidate.staff.id)
  assert.deepEqual(hired, candidate.staff)
  assert.equal('origin' in hired, false)
  assert.equal('expires_week' in hired, false)
  assert.equal(contentOf(result.state).length, 1)
  const entry = result.state.finance.entries.find((item) => item.id === `w0.salary.${candidate.staff.id}.signing`)
  assert.equal(entry.amount, -candidate.staff.signing_fee)
  assert.equal(result.state.finance.balance, before - candidate.staff.signing_fee)
  // 已入册的卡不再出现在后续补位中
  const next = ok('advance_week', { state: result.state }).state
  assert.ok(!contentOf(next).some((item) => item.staff.id === candidate.staff.id))
})

test('hire_core：过期的内容候选与 scout 同规则不可签约且失败原子', () => {
  let state = ok('initialize', { seed: 42 }).state
  const candidate = contentOf(state)[0]
  state.company.week = candidate.expires_week
  const before = ok('hash_state', { state }).hash
  const result = call('hire_core', { state, staff_id: candidate.staff.id })
  assert.equal(result.error.code, 'NOT_FOUND')
  assert.equal('state' in result, false)
  assert.equal(ok('hash_state', { state }).hash, before)
})

test('INV-01：内容候选来源合法性（origin/employment/窗口/目录外 id）', () => {
  const base = ok('initialize', { seed: 42 }).state
  const probes = [
    [(entry) => { entry.origin = 'regular' }, /内容候选 origin/],
    [(entry) => { entry.staff.employment = 'temporary' }, /内容候选必须是核心候选/],
    [(entry) => { entry.expires_week = null }, /必须带签约窗口/],
    [(entry) => { entry.staff.id = 'staff_not_in_catalog' }, /不在人物卡目录内/],
  ]
  for (const [mutate, expected] of probes) {
    const state = structuredClone(base)
    mutate(contentOf(state)[0])
    const result = call('advance_week', { state })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, expected)
    assert.equal('state' in result, false)
  }
})

test('26 张合法人物卡都能经 hire_core 进入名册（含卡值薪资与签约费）', () => {
  let state = rich(ok('initialize', { seed: 42 }).state)
  state.company.facility_expansion_level = 6
  for (const card of staffCatalogCards) {
    state.recruitment.content_candidates = [{
      staff: structuredClone(card.staff),
      origin: 'content',
      expires_week: 3,
    }]
    const result = ok('hire_core', { state, staff_id: card.staff.id })
    state = result.state
    const hired = state.staff.find((member) => member.id === card.staff.id)
    assert.deepEqual(hired, card.staff)
  }
  assert.equal(state.staff.length, 30)
  assert.equal(new Set(state.staff.map((member) => member.id)).size, 30)
})

test('旧存档（无内容候选字段）可读，推进后按常规补位', () => {
  const state = ok('initialize', { seed: 42 }).state
  const legacy = structuredClone(state)
  delete legacy.recruitment.content_candidates
  assert.equal(typeof ok('hash_state', { state: legacy }).hash, 'string')
  const advanced = ok('advance_week', { state: legacy }).state
  assert.equal(contentOf(advanced).length, 2)
  assert.deepEqual(contentOf(advanced), contentOracle(advanced, 1, []))
})

test('内容候选：同 seed 同操作序列哈希一致，存档往返稳定', () => {
  const run = () => {
    let state = ok('initialize', { seed: 20261127 }).state
    for (let i = 0; i < 6; i += 1) state = ok('advance_week', { state }).state
    return state
  }
  const a = run()
  const b = run()
  assert.deepEqual(contentOf(b), contentOf(a))
  assert.equal(ok('hash_state', { state: b }).hash, ok('hash_state', { state: a }).hash)
  assert.equal(ok('hash_state', { state: structuredClone(a) }).hash, ok('hash_state', { state: a }).hash)
})


// ---- 市场生命周期（M0 命令 23 / §14.13.2）：与 scripts/lib/market-oracle.mjs 逐位对拍 ----

const withOffers = (state, offers) => {
  const copy = structuredClone(state)
  copy.market.slots = offers
  return copy
}

test('initialize 市场：开局四槽为 1 短篇 + 2 OVA + 1 TV-小并带齐生命周期字段', () => {
  const state = ok('initialize', { seed: 42 }).state
  assert.equal(state.market.slots.length, 4)
  // DEC-MARKET-005：类型构成固定，规格档位是 [M7_TEMP] 固定基线。
  assert.deepEqual(
    state.market.slots.map((offer) => [offer.id, offer.scale, offer.blueprint_id, offer.episode_count,
                                       offer.contract_budget, offer.duration_weeks, offer.target_quality,
                                       offer.deposit_rate_permille]),
    [
      ['offer_01', 'tv', 'tv_standard', 10, 170000000, 52, 65, 55],
      ['offer_02', 'ova', 'ova_large', 3, 84000000, 30, 68, 50],
      ['offer_03', 'ova', 'ova_small', 1, 28000000, 14, 55, 50],
      ['offer_04', 'short', 'short_small', 4, 83000000, 46, 58, 60],
    ]
  )
  assert.deepEqual(state.market.slots.map((offer) => offer.scale).sort(), ['ova', 'ova', 'short', 'tv'])
  for (const offer of state.market.slots) {
    assert.equal(offer.expires_week, 3)
    assert.equal(offer.locked_until, null)
    assert.equal(offer.lock_used, false)
    assert.equal(offer.deposit_paid, 0)
    assert.equal(offer.offer_source_type, 'market')
    assert.equal(offer.deposit_basis, offer.contract_budget)
    assert.equal(offer.deposit_amount,
      (offer.contract_budget / 1000) * offer.deposit_rate_permille +
      (offer.contract_budget % 1000) * offer.deposit_rate_permille / 1000)
  }
})

test('DEC-PROD-006：开局非 TV 企划按矩阵经济与蓝图立项', () => {
  for (const [offerId, expected, payload] of [
    ['offer_02', { scale: 'ova', episodes: 3, budget: 84000000, weeks: 30, qMin: 68 }, { mode: 'contract' }],
    ['offer_03', { scale: 'ova', episodes: 1, budget: 28000000, weeks: 14, qMin: 55 },
      { mode: 'committee', percent: 10, committee_partner_ids: ['partner_tv'] }],
    ['offer_04', { scale: 'short', episodes: 4, budget: 83000000, weeks: 46, qMin: 58 }, { mode: 'contract' }],
  ]) {
    const state = funded(ok('initialize', { seed: 7 }).state)
    const offer = state.market.slots.find((entry) => entry.id === offerId)
    assert.equal(offer.scale, expected.scale)
    assert.equal(offer.episode_count, expected.episodes)
    assert.equal(offer.contract_budget, expected.budget)
    assert.equal(offer.duration_weeks, expected.weeks)
    assert.equal(offer.target_quality, expected.qMin)
    const started = startWork({ state, offer_id: offerId, ...payload })
    assert.equal(started.state.works[0].deadline_week, expected.weeks)
    assert.equal(started.state.works[0].offer.blueprint_id, offer.blueprint_id)
    assert.equal(started.state.works[0].episodes.length, expected.episodes)
    assert.deepEqual(ok('validate_state', { state: started.state }), { valid: true })
  }
})

test('DEC-PROD-006：全部规格蓝图可实例化且总量与矩阵一致', () => {
  const matrix = {
    ova_small: { episodes: 1, total: 2700 },
    ova_medium: { episodes: 2, total: 5000 },
    ova_large: { episodes: 3, total: 7300 },
    short_small: { episodes: 4, total: 9200 },
    short_medium: { episodes: 6, total: 13200 },
    short_large: { episodes: 8, total: 17200 },
    tv_standard: { episodes: 10, total: 25800 },
    tv_medium: { episodes: 12, total: 30000 },
    ova_small_high_spec: { episodes: 1, total: 3390 },
    ova_medium_high_spec: { episodes: 2, total: 6266 },
    ova_large_high_spec: { episodes: 3, total: 9141 },
    short_small_high_spec: { episodes: 4, total: 11546 },
    short_medium_high_spec: { episodes: 6, total: 16545 },
    short_large_high_spec: { episodes: 8, total: 21546 },
    tv_high_spec: { episodes: 10, total: 32350 },
    tv_medium_high_spec: { episodes: 12, total: 37584 },
  }
  for (const [id, expected] of Object.entries(matrix)) {
    const blueprint = JSON.parse(readFileSync(`docs/blueprints/${id}.blueprint.json`, 'utf8'))
    const created = ok('instantiate_work', {
      state: ok('initialize', { seed: 7 }).state, blueprint, work_id: 'work_bp', duration_weeks: 52
    })
    const work = created.state.works[0]
    assert.equal(work.episodes.length, expected.episodes, `${id} 单集数`)
    assert.equal(allItems(created.state, 'work_bp').reduce((sum, item) => sum + item.work_total, 0),
                 expected.total, `${id} 总工作量`)
  }
})

test('DEC-MARKET-003：市场生成企划只落在已注册矩阵行，非 TV 同样可立项', () => {
  const cells = new Map(MATRIX_CELLS.map((cell) => [cell.cell, cell]))
  const openingScales = new Set()
  for (const seed of [42, 7, 20261127]) {
    for (const week of [0, 1, 2]) {
      for (const index of [0, 1]) {
        const offer = generateOffer(seed, week, index, { coreStaffSlots: OPENING_CORE_SLOTS })
        const cell = cells.get(offer.matrix_cell)
        assert.ok(cell, `${offer.matrix_cell} 必须是 DEC-PROD-006 已注册行`)
        assert.equal(offer.scale, cell.scale)
        assert.equal(offer.tier, cell.size)
        assert.equal(offer.blueprint_id, cell.blueprint_id)
        assert.equal(offer.episode_count, cell.episodes)
        assert.equal(offer.target_quality, cell.target_quality)
        assert.ok(offer.workload_scale_permille >= SCALE_MIN_PERMILLE && offer.workload_scale_permille <= SCALE_MAX_PERMILLE)
        assert.ok(offer.duration_weeks >= cell.weeks - WEEKS_DELTA_BOUND && offer.duration_weeks <= cell.weeks + WEEKS_DELTA_BOUND)
        assert.ok(offer.non_outsourceable_work * 100 <= capacityLimitCenti(offer.duration_weeks, capacityCentiPerWeek(OPENING_CORE_SLOTS)),
          `coreSlots=${OPENING_CORE_SLOTS} 下 ${offer.matrix_cell} 超出产能可达线`)
        openingScales.add(cell.scale)
      }
    }
  }
  // 开局 4 人参考产能下 TV 行不可达，随机市场只会给出 OVA / 短篇。
  assert.deepEqual([...openingScales].sort(), ['ova', 'short'])

  const base = ok('initialize', { seed: 42 }).state
  for (const cell of ['tv_small', 'ova_small']) {
    const offer = generateOffer(42, 0, 0, {
      cell, sourceType: 'market', workPct: 0, budgetPct: 0, weekDelta: 0, coreStaffSlots: 24,
    })
    offer.min_reputation = 0
    const started = startWork({ state: withOffers(base, [offer]), offer_id: offer.id, mode: 'contract' })
    const work = started.state.works[0]
    assert.equal(work.offer.blueprint_id, offer.blueprint_id)
    assert.equal(work.episodes.length, offer.episode_count)
    completeWork(started.state, 'work_01', 70)
    const delivered = ok('deliver_work', { state: started.state, work_id: 'work_01' })
    assert.ok(delivered.report.company_received > 0)
    assert.equal(delivered.state.archive.works[0].source, 'market')
  }
})

test('IP 上门企划进入运行时补位槽位并按 10% 档冻结定金', () => {
  let visits = 0
  let total = 0
  for (let seed = 1; seed <= 40; seed++) {
    const state = ok('initialize', { seed }).state
    const stepped = ok('advance_week', { state: withOffers(state, []) })
    assert.equal(stepped.state.market.slots.length, 4)
    for (const offer of stepped.state.market.slots) {
      total++
      const cell = MATRIX_CELLS.find((row) => row.cell === offer.matrix_cell)
      assert.ok(cell)
      assert.equal(offer.deposit_rate_permille,
        offer.offer_source_type === 'ip_visit' ? 100 : cell.deposit_rate_permille)
      assert.equal(offer.deposit_amount, depositAmount(offer))
      visits += offer.offer_source_type === 'ip_visit' ? 1 : 0
    }
  }
  assert.ok(visits > 0 && visits < total, `IP 上门应随机出现但不占满（${visits}/${total}）`)
})

test('提案与原创草稿按 scale 映射已注册蓝图，剧场版未注册前不产出', () => {
  const expected = {
    ova: ['ova_medium', 'ova_medium', 2],
    short: ['short_small', 'short_small', 4],
    tv: ['tv_small', 'tv_standard', 10],
  }
  for (const [scale, [cell, blueprintId, episodes]] of Object.entries(expected)) {
    let state = rich(ok('initialize', { seed: 7 }).state)
    state.company.reputation = 200
    const created = ok('create_custom_offer', {
      state, name: `原创_${scale}`, source: 'original', scale, style: 'normal',
    })
    const draft = created.state.market.custom_offer
    assert.equal(draft.matrix_cell, cell)
    assert.equal(draft.blueprint_id, blueprintId)
    assert.equal(draft.episode_count, episodes)
    assert.equal(draft.allowed_modes.join(','), 'committee')
    state = created.state
    const started = startWork({
      state, offer_id: draft.id, mode: 'committee', percent: 50,
      committee_partner_ids: draft.committee_candidates.slice(0, 1),
    })
    assert.equal(started.state.works[0].offer.blueprint_id, blueprintId)
    assert.equal(started.state.works[0].episodes.length, episodes)
    assert.deepEqual(ok('validate_state', { state: started.state }), { valid: true })
  }
  let state = rich(ok('initialize', { seed: 7 }).state)
  state.company.reputation = 200
  assert.equal(call('create_custom_offer', {
    state, name: '剧场版草稿', source: 'original', scale: 'movie', style: 'normal',
  }).error.code, 'INVALID_INPUT')

  const seeds = new Map()
  for (let seed = 1; seed <= 30; seed++) {
    for (let week = 1; week <= 12; week++) {
      const proposal = generateProposal(seed, week, [{ id: 'partner_tv', status: 'known', channels: ['tv'] }])
      seeds.set(proposal.scale, [proposal.matrix_cell, proposal.blueprint_id, proposal.episode_count])
      assert.notEqual(proposal.scale, 'movie')
    }
  }
  assert.deepEqual(seeds.size, 3)
  for (const [scale, value] of Object.entries(expected)) assert.deepEqual(seeds.get(scale), value)
})

test('advance_week 市场周步骤：释放→过期→补充与 oracle weeklyMarketStep 一致', () => {
  for (const seed of [42, 20261127]) {
    const base = ok('initialize', { seed }).state
    const offers = [0, 1, 2].map((i) => generateOffer(seed, 0, i))
    offers[0].expires_week = 1
    offers[1].expires_week = 1
    let state = rich(withOffers(base, offers))
    state = ok('lock_offer', { state, offer_id: offers[1].id }).state
    const lockedSlots = structuredClone(state.market.slots)
    state = ok('advance_week', { state }).state
    const expected = weeklyMarketStep(lockedSlots, seed, 1, base.company.reputation)
    assert.deepEqual(state.market.slots, expected.slots)
    assert.equal(state.market.refresh_week, 1)
  }
})

test('#182 高规格企划在真实 WASM 与 oracle 逐字段一致，且内制工序不可外包', () => {
  const seed = 42
  const base = rich(ok('initialize', { seed }).state)
  const grown = structuredClone(base)
  grown.company.facility_expansion_level = 5   // 24 核心工位：高规格才可能通过 DEC-MARKET-003 可达门
  const state = ok('advance_week', { state: withOffers(grown, []) }).state
  const expected = weeklyMarketStep([], seed, 1, { reputation: base.company.reputation, coreStaffSlots: 24 })
  assert.deepEqual(state.market.slots, expected.slots, '高规格补位结果必须与 oracle 逐字段一致')
  const cells = new Map(MATRIX_CELLS.map((cell) => [cell.cell, cell]))
  const high = state.market.slots.filter((offer) => offer.blueprint_id === cells.get(offer.matrix_cell).high_spec_blueprint_id)
  assert.deepEqual(high.map((offer) => [offer.matrix_cell, offer.blueprint_id]),
    [['ova_small', 'ova_small_high_spec'], ['ova_large', 'ova_large_high_spec']])
  for (const offer of high) {
    const cell = cells.get(offer.matrix_cell)
    const normalNonOut = Math.floor(blueprintMetrics(cell.blueprint_id).non_outsourceable_work *
      offer.workload_scale_permille / 1000)
    assert.equal(offer.matrix_cell, cell.cell, '高规格不得改变矩阵行')
    assert.equal(offer.scale, cell.scale)
    assert.equal(offer.episode_count, cell.episodes)
    assert.equal(offer.target_quality, Math.min(100, cell.target_quality + 5), '合同验收线 Q_min +5')
    assert.equal(offer.deposit_rate_permille, cell.deposit_rate_permille, '定金档位沿用同格普通基准')
    assert.ok(offer.non_outsourceable_work > normalNonOut, '内制范围必须扩大')
    assert.ok(offer.contract_budget > cell.budget, '制作费基准上浮后必须高于同格普通基准')
    assert.equal(offer.channel_potentials.domestic_streaming,
      Math.floor(offer.contract_budget * 2000 * 1150 / 1000000), '渠道收入潜力 ×1.15')
    assert.ok(offer.non_outsourceable_work * 100 <= capacityLimitCenti(offer.duration_weeks, capacityCentiPerWeek(24)),
      '高规格只在产能可达时进入市场')
    assert.ok(offer.contract_budget >= minProfitableBudget(offer.total_work, offer.non_outsourceable_work))
    const started = ok('start_work', { state: withOffers(base, [offer]), offer_id: offer.id, mode: 'contract' })
    assert.equal(started.state.works[0].offer.blueprint_id, offer.blueprint_id)
    assert.deepEqual(ok('validate_state', { state: started.state }), { valid: true })
    // 外包边界：内制化的一原/背景写进实例，运行时命令必须拒绝；动画仍可外包作正对照。
    const items = allItems(started.state, started.work_id)
    const internalized = items.filter((item) => item.key === 'key_animation' || item.key === 'background')
    assert.ok(internalized.length > 0, `${offer.blueprint_id} 应包含一原与背景美术工序`)
    assert.ok(internalized.every((item) => item.outsourceable === false), '高规格一原与背景必须内制')
    const probeState = structuredClone(started.state)
    probeState.suppliers = [{
      id: 'supplier_high_spec_boundary', name: '高规格边界协力', specialties: ['original_art', 'animation'],
      capacity_per_week: 400, quality: 70, speed: 100, price_per_unit: 40, reliability: 100, unlocked_week: 0,
    }]
    for (const item of internalized) {
      const rejected = call('sign_outsourcing', {
        state: probeState, work_id: started.work_id, item_id: item.id,
        supplier_id: 'supplier_high_spec_boundary', work_total: 1, mode: 'normal',
      })
      assert.equal(rejected.error.code, 'INVALID_INPUT', `${offer.blueprint_id}/${item.key} 不得签约外包`)
    }
    assert.equal(items.find((item) => item.key === 'inbetween').outsourceable, true, '动画工序仍留在可外包范围')
  }
})

test('企划到期边界：expires_week 首个失效周，锁定期内受保护，W+2 开局释放', () => {
  const seed = 7
  const base = ok('initialize', { seed }).state
  const offer = generateOffer(seed, 0, 0)
  offer.expires_week = 2
  let state = withOffers(base, [offer])
  state = ok('advance_week', { state }).state
  assert.ok(state.market.slots.some((o) => o.id === offer.id))
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  state = ok('advance_week', { state }).state
  assert.ok(state.market.slots.some((o) => o.id === offer.id), 'expires_week 到达但锁定期内受保护')
  state = ok('advance_week', { state }).state
  assert.ok(!state.market.slots.some((o) => o.id === offer.id), 'locked_until 开局释放槽位')
})

test('lock_offer：TV 小定金 5.5%、locked_until=week+2、终身一次、Finance 唯一一笔', () => {
  let state = rich(ok('initialize', { seed: 42 }).state)
  const offer = state.market.slots[0]
  const before = state.finance.balance
  const receipt = ok('lock_offer', { state, offer_id: offer.id })
  assert.equal(receipt.offer_id, offer.id)
  const deposit = depositAmount(offer)
  assert.equal(deposit, 9350000)
  assert.equal(receipt.deposit_paid, deposit)
  const locked = receipt.state.market.slots.find((o) => o.id === offer.id)
  assert.equal(locked.locked_until, state.company.week + 2)
  assert.equal(locked.lock_used, true)
  assert.equal(locked.deposit_paid, deposit)
  assert.equal(receipt.state.finance.balance, before - deposit)
  const entry = receipt.state.finance.entries.at(-1)
  assert.equal(entry.id, `w${state.company.week}.production.${offer.id}.deposit`)
  assert.equal(entry.category, 'production')
  assert.equal(entry.amount, -deposit)
  assert.equal(call('lock_offer', { state: receipt.state, offer_id: offer.id }).error.code, 'INVALID_INPUT')
})

test('lock_offer 守卫：NOT_FOUND/INVALID_INPUT/INSUFFICIENT_FUNDS', () => {
  const state = ok('initialize', { seed: 42 }).state
  assert.equal(call('lock_offer', { state, offer_id: 'offer_nope' }).error.code, 'NOT_FOUND')
  assert.equal(call('lock_offer', { state, offer_id: 5 }).error.code, 'INVALID_INPUT')
  const expensive = generateOffer(42, 0, 0)
  delete expensive.deposit_amount
  delete expensive.deposit_rate_permille
  expensive.deposit_basis = 500_000_000
  const poor = withOffers(state, [expensive])
  const rejected = call('lock_offer', { state: poor, offer_id: expensive.id })
  assert.equal(rejected.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal(rejected.error.gap, 25_000_000 - poor.finance.balance)
})

test('lock_offer：IP 上门企划定金 10%，档位由来源分类决定', () => {
  let state = rich(ok('initialize', { seed: 42 }).state)
  const offer = generateOffer(42, 0, 0, { sourceType: 'ip_visit' })
  state = withOffers(state, [offer])
  const receipt = ok('lock_offer', { state, offer_id: offer.id })
  assert.equal(receipt.deposit_paid, Math.floor((offer.deposit_basis * 100) / 1000))
})

test('lock_offer：大定金基数使用安全算术，不溢出', () => {
  const state = ok('initialize', { seed: 42 }).state
  const offer = generateOffer(42, 0, 0, { sourceType: 'ip_visit' })
  delete offer.deposit_amount
  offer.deposit_basis = 92233720368547760
  const expectedDeposit = Math.floor(offer.deposit_basis / 1000) * 100 +
    Math.floor((offer.deposit_basis % 1000) * 100 / 1000)
  const rejected = call('lock_offer', { state: withOffers(state, [offer]), offer_id: offer.id })
  assert.equal(rejected.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal(rejected.error.gap, expectedDeposit - state.finance.balance)
})

test('start_work：锁定快照必须与唯一 Finance 定金流水对账', () => {
  const base = rich(ok('initialize', { seed: 42 }).state)
  const forged = generateOffer(42, 0, 0)
  forged.locked_until = 2
  forged.lock_used = true
  forged.deposit_paid = depositAmount(forged)
  assert.equal(call('start_work', {
    state: withOffers(base, [forged]), offer_id: forged.id, mode: 'contract'
  }).error.code, 'INVALID_STATE')

  let locked = base
  const offer = locked.market.slots[0]
  locked = ok('lock_offer', { state: locked, offer_id: offer.id }).state
  const tampered = structuredClone(locked)
  tampered.market.slots.find((o) => o.id === offer.id).deposit_paid += 1
  assert.equal(call('start_work', {
    state: tampered, offer_id: offer.id, mode: 'contract'
  }).error.code, 'INVALID_STATE')

  const corruptId = structuredClone(locked)
  corruptId.finance.entries.find((e) => e.counterparty === offer.id).id += '.corrupt'
  assert.equal(call('start_work', {
    state: corruptId, offer_id: offer.id, mode: 'contract'
  }).error.code, 'INVALID_STATE')
})

test('lock_offer：有待处理事件时拒绝（INVALID_PHASE）', () => {
  let state = rich(setupTiny(20261127))
  for (let i = 0; i < 24 && state.events.pending.length === 0; i++) state = ok('advance_week', { state }).state
  assert.ok(state.events.pending.length > 0)
  assert.equal(call('lock_offer', { state, offer_id: state.market.slots[0].id }).error.code, 'INVALID_PHASE')
})

test('lock_offer：企划离开市场后回归仍拒绝再锁（Finance 终身历史不可绕过）', () => {
  let state = rich(ok('initialize', { seed: 42 }).state)
  const offer = generateOffer(42, 0, 0)
  offer.expires_week = 10
  state = withOffers(state, [offer])
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  state.market.slots = []
  state.market.slots.push(structuredClone(offer))
  const entriesBefore = structuredClone(state.finance.entries)
  const rejected = call('lock_offer', { state, offer_id: offer.id })
  assert.equal(rejected.error.code, 'INVALID_STATE')
  assert.deepEqual(state.finance.entries, entriesBefore)
})

test('lock_offer：损坏流水 ID 仍作为终身历史，不能重复锁定', () => {
  let state = rich(ok('initialize', { seed: 42 }).state)
  const offer = generateOffer(42, 0, 0)
  offer.expires_week = 10
  state = withOffers(state, [offer])
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  state.finance.entries.find((e) => e.counterparty === offer.id).id += '.corrupt'
  state.market.slots = []
  state.market.slots.push(structuredClone(offer))
  const entriesBefore = structuredClone(state.finance.entries)
  const rejected = call('lock_offer', { state, offer_id: offer.id })
  assert.equal(rejected.error.code, 'INVALID_STATE')
  assert.deepEqual(state.finance.entries, entriesBefore)
})

test('定金基数生成时固定：后续预算调整不追溯改变定金', () => {
  let state = rich(ok('initialize', { seed: 42 }).state)
  const offer = generateOffer(42, 0, 0)
  state = withOffers(state, [offer])
  state.market.slots[0].contract_budget = offer.contract_budget * 2
  const receipt = ok('lock_offer', { state, offer_id: offer.id })
  assert.equal(receipt.deposit_paid, depositAmount(offer))
})

test('start_work：锁定期内定金 100% 抵扣，投资流水按差额入账', () => {
  let state = funded(ok('initialize', { seed: 42 }).state)
  const offer = state.market.slots[0]
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  const lockedOffer = state.market.slots.find((o) => o.id === offer.id)
  const deposit = lockedOffer.deposit_paid
  const before = state.finance.balance
  const started = startWork({
    state, offer_id: offer.id, mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  const paid = (offer.contract_budget * 2 * 50) / 100
  const oracle = startWorkCash(lockedOffer, paid, 0)
  assert.equal(oracle.deposit_applied, deposit)
  assert.equal(oracle.cash_due, paid - deposit)
  const entry = started.state.finance.entries.find((e) => e.id === `w0.investment.${started.work_id}`)
  assert.equal(entry.amount, -(paid - deposit))
  assert.equal(started.state.finance.balance, before + offer.contract_budget - (paid - deposit))
  const work = started.state.works.find((w) => w.id === started.work_id)
  assert.equal(work.investment.paid, paid)
})

test('start_work：抵扣以应付款为上限，cash_due=0 不产生投资流水', () => {
  let state = funded(ok('initialize', { seed: 42 }).state)
  const offer = generateOffer(42, 0, 0, {
    cell: 'tv_small', sourceType: 'market', workPct: 0, budgetPct: 0, weekDelta: 0, coreStaffSlots: 24,
  })
  offer.min_reputation = 0
  offer.contract_budget = 100000
  delete offer.deposit_amount
  offer.deposit_basis = 50_000_000
  state = withOffers(state, [offer])
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  const started = startWork({
    state, offer_id: offer.id, mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  assert.ok(!started.state.finance.entries.some((e) => e.id === `w0.investment.${started.work_id}`))
  const work = started.state.works.find((w) => w.id === started.work_id)
  assert.equal(work.investment.paid, 100000)
})

test('start_work：自然到期边界与 W+2 锁定开局均拒绝开工', () => {
  const base = rich(ok('initialize', { seed: 42 }).state)
  const expired = generateOffer(42, 0, 0)
  expired.expires_week = base.company.week
  assert.equal(call('start_work', {
    state: withOffers(base, [expired]), offer_id: expired.id, mode: 'contract'
  }).error.code, 'NOT_FOUND')

  let state = base
  const offer = state.market.slots[0]
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  const stale = structuredClone(state)
  stale.company.week = offer.locked_until ?? stale.company.week + 2
  assert.equal(call('start_work', {
    state: stale, offer_id: offer.id, mode: 'contract'
  }).error.code, 'NOT_FOUND')

  state = ok('advance_week', { state }).state
  assert.ok(state.market.slots.some((o) => o.id === offer.id), 'W+1 锁定仍有效')
  state = ok('advance_week', { state }).state
  assert.ok(!state.market.slots.some((o) => o.id === offer.id), 'W+2 开局释放')
  const worksBefore = state.works.length
  const entriesBefore = state.finance.entries.length
  assert.equal(call('start_work', {
    state, offer_id: offer.id, mode: 'contract'
  }).error.code, 'NOT_FOUND')
  assert.equal(state.works.length, worksBefore)
  assert.equal(state.finance.entries.length, entriesBefore)
})

test('市场固定四槽：自然补满空槽，存活企划逐字段不变', () => {
  const seed = 42
  const base = ok('initialize', { seed }).state
  const offers = Array.from({ length: 3 }, (_, i) => {
    const offer = generateOffer(seed, 0, i)
    offer.expires_week = 10
    return offer
  })
  const expected = weeklyMarketStep(offers, seed, 1, base.company.reputation)
  const advanced = ok('advance_week', { state: withOffers(base, offers) }).state
  assert.equal(advanced.market.slots.length, 4)
  assert.deepEqual(advanced.market.slots.slice(0, 3), offers)
  assert.deepEqual(advanced.market.slots, expected.slots)
  const full = Array.from({ length: 4 }, (_, i) => {
    const offer = generateOffer(seed, 0, i)
    offer.expires_week = 10
    return offer
  })
  const advancedFull = ok('advance_week', { state: withOffers(base, full) }).state
  assert.equal(advancedFull.market.slots.length, 4)
  assert.deepEqual(advancedFull.market.slots, full)
})

test('市场补位保证至少两个可立即承接的企划', () => {
  const base = ok('initialize', { seed: 42 }).state
  const offers = [0, 1].map((i) => {
    const offer = generateOffer(42, 0, i)
    offer.expires_week = 10
    offer.min_reputation = base.company.reputation + 100
    return offer
  })
  const advanced = ok('advance_week', { state: withOffers(base, offers) }).state
  assert.equal(advanced.market.slots.length, 4)
  assert.deepEqual(advanced.market.slots.slice(0, 2), offers)
  assert.equal(advanced.market.slots.filter((o) => o.min_reputation <= base.company.reputation).length, 2)
})

test('advance_week：fixture 目录按 PLACEHOLDER 窗口到期，补充企划与 oracle 逐位一致', () => {
  const seed = 20261127
  let state = ok('initialize', { seed }).state
  state = ok('advance_week', { state }).state
  state = ok('advance_week', { state }).state
  const prior = state.market.slots
  state = ok('advance_week', { state }).state
  assert.ok(!state.market.slots.some((o) => o.id.startsWith('offer_0')))
  assert.deepEqual(state.market.slots, weeklyMarketStep(prior, seed, 3, state.company.reputation).slots)
})

test('validate：槽位超 4 与生命周期快照篡改被拒绝', () => {
  const seed = 42
  const base = ok('initialize', { seed }).state
  const five = Array.from({ length: 5 }, (_, i) => {
    const offer = generateOffer(seed, 0, i)
    offer.expires_week = 10
    return offer
  })
  assert.equal(call('advance_week', { state: withOffers(base, five) }).error.code, 'INVALID_STATE')
  const inconsistent = generateOffer(seed, 0, 0)
  inconsistent.lock_used = false
  inconsistent.deposit_paid = 50000
  assert.equal(call('advance_week', { state: withOffers(base, [inconsistent]) }).error.code, 'INVALID_STATE')
  const forged = generateOffer(seed, 0, 0)
  forged.locked_until = 2
  forged.lock_used = true
  forged.deposit_paid = depositAmount(forged)
  assert.equal(call('advance_week', { state: withOffers(base, [forged]) }).error.code, 'INVALID_STATE')
  const missing = generateOffer(seed, 0, 0)
  delete missing.expires_week
  assert.equal(call('advance_week', { state: withOffers(base, [missing]) }).error.code, 'INVALID_STATE')
})

const tvOutsourceSuppliers = [
  { key: 'key_animation', ability: 'original_art', points: 220 },
  { key: 'inbetween', ability: 'animation', points: 650 },
  { key: 'background', ability: 'original_art', points: 300 },
  { key: 'color_design', ability: 'original_art', points: 60 },
  { key: 'coloring', ability: 'animation', points: 230 },
  { key: 'editing', ability: 'photography', points: 20 },
  { key: 'sound_control', ability: 'sound', points: 100 }
]

function itemDelivered(item) {
  return item.work_done * 1000 >= item.deliver_at * item.work_total
}

function addTvOutsourceSuppliers(state) {
  state.suppliers = tvOutsourceSuppliers.map(({ key, ability, points }) => ({
    id: `supplier_${key}`,
    name: `固定协力-${key}`,
    specialties: [ability],
    capacity_per_week: points * 10,
    quality: 70,
    speed: 10,
    price_per_unit: 4000,
    reliability: 100,
    unlocked_week: 0
  }))
  state.contracts = []
  return state
}

function signTvOutsourceContracts(state, work, signed, metrics) {
  const items = allItems(state, work.id)
  const byId = new Map(items.map((item) => [item.id, item]))
  for (const item of items) {
    if (!item.outsourceable || item.is_gate || signed.has(item.id)) continue
    if (!item.deps.every((dep) => {
      const dependency = byId.get(dep)
      return dependency && itemDelivered(dependency)
    })) continue
    const remaining = item.work_total - item.work_done
    if (remaining <= 0) continue
    const key = item.id.split('.').at(-1)
    const result = ok('sign_outsourcing', {
      state,
      work_id: work.id,
      item_id: item.id,
      supplier_id: `supplier_${key}`,
      work_total: remaining,
      mode: 'normal'
    })
    state = result.state
    metrics.outsourceSpend += result.fee_total
    signed.add(item.id)
  }
  return state
}

function resolveTvEvents(state, metrics) {
  for (const pending of [...state.events.pending]) {
    if (!pending.viewed) {
      state = ok('view_event', { state, work_id: pending.work_id, event_id: pending.event_id }).state
    }
    const current = state.events.pending.find((event) =>
      event.work_id === pending.work_id && event.event_id === pending.event_id)
    const option = [...current.options]
      .filter((entry) => entry.cost <= state.finance.balance)
      .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0]
    state = ok('resolve_event', {
      state,
      work_id: pending.work_id,
      event_id: pending.event_id,
      option_id: option.id
    }).state
    metrics.events.push({ week: state.company.week, event_id: pending.event_id, option_id: option.id })
  }
  return state
}

function runTvEpisode(seed, config) {
  let state = ok('initialize', { seed }).state
  const offer = state.market.slots.find((entry) => entry.id === 'offer_01')
  Object.assign(offer, config.offer)
  assert.equal(offer.blueprint_id, config.blueprintId)
  assert.equal(offer.contract_budget, config.offer.contract_budget)
  assert.equal(offer.duration_weeks, 52)
  assert.equal(offer.episode_count, config.episodeCount)
  assert.equal(offer.target_quality, config.targetQuality)
  assert.equal(offer.deposit_amount, config.depositAmount)
  assert.equal(state.recruitment.pool.length > 0, true)

  const started = startWork({ state, offer_id: offer.id, mode: 'contract' })
  state = started.state
  // #147：该场景手动管理全部外包合同，显式关闭周结算自动外购策略
  state.works[0].plan.outsourcing = 'none'
  const workId = started.work_id
  const initialHash = ok('hash_state', { state }).hash
  const earlyDelivery = call('deliver_work', { state, work_id: workId })
  assert.equal(earlyDelivery.error.code, 'GATE_UNMET')
  assert.equal('state' in earlyDelivery, false)
  assert.equal(ok('hash_state', { state }).hash, initialHash)

  state = addTvOutsourceSuppliers(state)
  const temporaryIds = []
  if (config.hireTemporary) {
    const candidate = state.temporary_candidates[0]
    const hired = ok('hire_temporary', { state, work_id: workId, candidate_id: candidate.staff.id })
    state = hired.state
    temporaryIds.push(hired.staff_id)
  }
  for (const member of state.staff.filter((entry) => entry.employment === 'core')) {
    state = ok('assign_staff', { state, staff_id: member.id, work_id: workId }).state
  }
  const metrics = {
    inhousePoints: 0,
    inhouseCorePoints: 0,
    inhouseOutsourcePoints: 0,
    outsourcePoints: 0,
    outsourceSpend: 0,
    externalByItem: {},
    contractsBeforeDelivery: null,
    contractsBeforeDeadlineSettlement: null,
    settlementPath: null,
    events: [],
    weekly: [],
    weeks: 0,
    temporaryIds
  }
  const signed = new Set()
  let finalWork = structuredClone(state.works[0])

  while (state.works.some((work) => work.id === workId)) {
    const work = state.works.find((entry) => entry.id === workId)
    const nextEpisode = work.episodes.find((episode) =>
      episode.stages.flatMap((stage) => stage.items.filter((item) => item.is_gate)).some((item) => !itemDelivered(item)))
    if (nextEpisode && (work.plan.target?.kind !== 'episode' || work.plan.target.id !== nextEpisode.id)) {
      state = ok('set_work_plan', {
        state,
        work_id: workId,
        plan: { focus: 'schedule', target: { kind: 'episode', id: nextEpisode.id } }
      }).state
    }
    state = resolveTvEvents(state, metrics)
    state = signTvOutsourceContracts(state, work, signed, metrics)
    finalWork = structuredClone(state.works.find((entry) => entry.id === workId))
    const gates = finalWork.episodes.flatMap((episode) =>
      episode.stages.flatMap((stage) => stage.items.filter((item) => item.is_gate)))
    if (gates.every(itemDelivered)) {
      metrics.contractsBeforeDelivery = structuredClone(state.contracts)
      metrics.settlementPath = 'manual_delivery'
      state = ok('deliver_work', { state, work_id: workId }).state
      break
    }
    if (state.company.week >= work.deadline_week) break
    if (state.company.week + 1 === work.deadline_week) {
      metrics.contractsBeforeDeadlineSettlement = structuredClone(state.contracts)
    }

    const contractDone = new Map(state.contracts.map((contract) => [contract.id, contract.work_done]))
    const advanced = ok('advance_week', { state })
    metrics.weeks += 1
    const staff = advanced.report.staff.map((member) => ({ ...member }))
    metrics.inhousePoints += staff.reduce((sum, member) => sum + member.produced, 0)
    const coreIds = new Set(allItems({ works: [finalWork] }, workId)
      .filter((item) => !item.outsourceable).map((item) => item.id))
    metrics.inhouseCorePoints += (advanced.report.works[0]?.items ?? []).reduce((sum, receipt) =>
      sum + (coreIds.has(receipt.item_id) ? receipt.points : 0), 0)
    state = advanced.state
    const current = state.works.find((entry) => entry.id === workId)
    if (current) {
      finalWork = structuredClone(current)
      for (const contract of state.contracts) {
        const delta = contract.work_done - (contractDone.get(contract.id) ?? 0)
        metrics.externalByItem[contract.item_id] = (metrics.externalByItem[contract.item_id] ?? 0) + delta
      }
    } else {
      metrics.settlementPath = 'automatic_deadline'
      // 固定供应商 reliability=100 且每项仅一份合同，可按截止周规则还原最后一批外部交付。
      for (const contract of metrics.contractsBeforeDeadlineSettlement) {
        const item = allItems({ works: [finalWork] }, workId).find((entry) => entry.id === contract.item_id)
        const delivered = item ? Math.max(0, Math.min(
          contract.work_total - contract.work_done,
          contract.weekly_cap,
          item.work_total - item.work_done
        )) : 0
        metrics.externalByItem[contract.item_id] = (metrics.externalByItem[contract.item_id] ?? 0) + delivered
      }
      for (const receipt of advanced.report.works[0]?.items ?? []) {
        const item = allItems({ works: [finalWork] }, workId).find((entry) => entry.id === receipt.item_id)
        if (item) item.work_done += receipt.points
      }
    }
    metrics.outsourcePoints = Object.values(metrics.externalByItem).reduce((sum, points) => sum + points, 0)
    const snapshotItems = allItems({ works: [finalWork] }, workId)
    metrics.weekly.push({
      week: state.company.week,
      target: nextEpisode.id,
      staff,
      core_done: snapshotItems.filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_done, 0),
      outsourceable_done: snapshotItems.filter((item) => item.outsourceable).reduce((sum, item) => sum + item.work_done, 0),
      unlocked_outsourceable: snapshotItems.filter((item) => item.outsourceable && !signed.has(item.id) &&
        item.deps.every((dep) => snapshotItems.some((entry) => entry.id === dep && itemDelivered(entry)))).map((item) => item.id),
      gates: snapshotItems.filter((item) => item.is_gate && itemDelivered(item)).length,
      contracts: state.contracts.length
    })
  }

  const items = allItems({ works: [finalWork] }, workId)
  const core = items.filter((item) => !item.outsourceable)
  const outsourceable = items.filter((item) => item.outsourceable)
  const contractsBeforeDelivery = metrics.contractsBeforeDelivery
  const contractsBeforeDeadlineSettlement = metrics.contractsBeforeDeadlineSettlement
  const settlementContracts = contractsBeforeDelivery ?? contractsBeforeDeadlineSettlement ?? []
  const manualDelivery = contractsBeforeDelivery !== null
  metrics.inhouseOutsourcePoints = metrics.inhousePoints - metrics.inhouseCorePoints
  const outsourceByItem = Object.fromEntries(outsourceable.map((item) => {
    const external = metrics.externalByItem[item.id] ?? 0
    return [item.id, { total: item.work_total, external, inhouse: item.work_done - external }]
  }))
  const diagnostics = {
    week: state.company.week,
    end_reason: state.archive.works[0]?.end_reason ?? null,
    core_done: core.reduce((sum, item) => sum + item.work_done, 0),
    core_total: core.reduce((sum, item) => sum + item.work_total, 0),
    outsourceable_done: outsourceable.reduce((sum, item) => sum + item.work_done, 0),
    outsourceable_total: outsourceable.reduce((sum, item) => sum + item.work_total, 0),
    delivered_gates: finalWork.episodes.flatMap((episode) =>
      episode.stages.flatMap((stage) => stage.items.filter((item) => item.is_gate && itemDelivered(item)))).length,
    settlement_path: metrics.settlementPath,
    contracts: settlementContracts.length,
    contracts_before_delivery: contractsBeforeDelivery,
    contracts_before_deadline_settlement: contractsBeforeDeadlineSettlement,
    delivered_contracts: manualDelivery
      ? settlementContracts.filter((contract) => contract.status === 'delivered').length
      : null,
    failed_contracts: settlementContracts.filter((contract) => contract.status === 'failed').length,
    contract_work_total: settlementContracts.reduce((sum, contract) => sum + contract.work_total, 0),
    contract_work_done: settlementContracts.reduce(
      (sum, contract) => sum + (metrics.externalByItem[contract.item_id] ?? 0), 0),
    external_by_item: metrics.externalByItem,
    inhousePoints: metrics.inhousePoints,
    inhouseCorePoints: metrics.inhouseCorePoints,
    inhouseOutsourcePoints: metrics.inhouseOutsourcePoints,
    outsourcePoints: metrics.outsourcePoints,
    outsourceSpend: metrics.outsourceSpend,
    outsource_by_item: Object.fromEntries(Object.entries(outsourceByItem).filter(([, value]) => value.inhouse > 0)),
    quality_mean: state.archive.works[0]?.quality?.mean ?? null,
    quality_score: state.archive.works[0]?.quality_score ?? null,
    rating: state.archive.works[0]?.rating ?? null,
    events: metrics.events,
    weekly: metrics.weekly,
    weeks: metrics.weeks,
    temporaryIds: metrics.temporaryIds
  }
  return { state, diagnostics, hash: ok('hash_state', { state }).hash }
}

function runTvTenEpisode(seed) {
  return runTvEpisode(seed, {
    blueprintId: 'tv_standard',
    episodeCount: 10,
    targetQuality: 65,
    depositAmount: 9350000,
    hireTemporary: true,
    offer: { blueprint_id: 'tv_standard', contract_budget: 170000000, episode_count: 10, target_quality: 65, deposit_amount: 9350000 }
  })
}

function runTvMediumEpisode(seed) {
  return runTvEpisode(seed, {
    blueprintId: 'tv_medium',
    episodeCount: 12,
    targetQuality: 68,
    depositAmount: 20000000,
    hireTemporary: true,
    offer: { blueprint_id: 'tv_medium', contract_budget: 200000000, episode_count: 12, target_quality: 68, deposit_amount: 20000000 }
  })
}

test('M2 v0.5：全外包经济情景使用独立成本口径', () => {
  const state = ok('initialize', { seed: 20261127 }).state
  const blueprint = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const created = ok('instantiate_work', { state, blueprint, work_id: 'work_economy', duration_weeks: 52 })
  const outsourceable = allItems(created.state, 'work_economy').filter((item) => item.outsourceable)
  const outsourceablePoints = outsourceable.reduce((sum, item) => sum + item.work_total, 0)
  const outsourceCost = outsourceablePoints * 4000
  const salaryCost = state.staff.reduce((sum, member) => sum + member.weekly_salary, 0) * 52
  // 200,000/周仅用于本经济情景，不改写当前周结算的运营占位值。
  const fixedOperations = 200000 * 52
  assert.equal(outsourceablePoints, 15200)
  assert.equal(outsourceCost, 60800000)
  assert.equal(salaryCost, 9214400)
  assert.equal(fixedOperations, 10400000)
  assert.equal(outsourceCost + salaryCost + fixedOperations, 80414400)
})

test('M2 v0.5：固定 seed 真实推进十集、事件、外包、交付、Finance 与 Archive', () => {
  const initial = ok('initialize', { seed: 20261127 }).state
  const first = runTvTenEpisode(20261127)
  const detail = JSON.stringify(first.diagnostics)
  assert.equal(first.state.archive.works.length, 1, detail)
  assert.equal(first.state.archive.works[0].end_reason, 'completed', detail)
  assert.equal(first.state.works.length, 0, detail)
  assert.equal(first.diagnostics.core_done, 10600, detail)
  assert.equal(first.diagnostics.core_total, 10600, detail)
  assert.equal(first.diagnostics.outsourceable_done, 15200, detail)
  assert.equal(first.diagnostics.outsourceable_total, 15200, detail)
  assert.equal(first.diagnostics.delivered_gates, 10, detail)
  assert.equal(first.diagnostics.settlement_path, 'manual_delivery', detail)
  assert.equal(first.diagnostics.failed_contracts, 0, detail)
  assert.ok(first.diagnostics.contracts > 0, detail)
  assert.ok(first.diagnostics.outsourcePoints > 0, detail)
  assert.ok(first.diagnostics.outsourceSpend > 0, detail)
  assert.equal(first.diagnostics.inhouseCorePoints, 10600, detail)
  assert.equal(first.diagnostics.inhouseCorePoints, first.diagnostics.core_done, detail)
  assert.equal(first.diagnostics.delivered_contracts, first.diagnostics.contracts, detail)
  assert.equal(first.diagnostics.contract_work_total, first.diagnostics.outsourcePoints, detail)
  assert.equal(first.diagnostics.contract_work_done, first.diagnostics.outsourcePoints, detail)
  assert.equal(first.diagnostics.inhousePoints,
    first.diagnostics.inhouseCorePoints + first.diagnostics.inhouseOutsourcePoints, detail)
  assert.equal(first.diagnostics.inhouseCorePoints, first.diagnostics.core_done, detail)
  assert.equal(first.diagnostics.inhouseOutsourcePoints,
    first.diagnostics.outsourceable_done - first.diagnostics.outsourcePoints, detail)
  assert.equal(first.diagnostics.inhousePoints + first.diagnostics.outsourcePoints,
    first.diagnostics.core_done + first.diagnostics.outsourceable_done, detail)
  assert.ok(first.diagnostics.events.length > 0, detail)
  assert.ok(first.diagnostics.week <= 52, detail)
  assert.ok(first.diagnostics.weeks <= 52, detail)
  assert.equal(first.diagnostics.temporaryIds.length, 1, detail)
  assert.deepEqual(first.state.contracts, [])

  const record = first.state.archive.works[0]
  // v0.5 + M5 成长基线：正产出经验提升有效产能，55 点由外包转为社内；
  // 总工作量、合同、Finance、Archive 与确定性回放不变量保持不变。
  assert.ok(first.diagnostics.quality_mean >= 0 && first.diagnostics.quality_mean <= 105, detail)
  assert.ok(first.diagnostics.quality_score >= 0 && first.diagnostics.quality_score <= 105, detail)
  assert.ok(['A', 'B', 'C', 'D', 'E'].includes(first.diagnostics.rating), detail)
  const abilityTotal = (state) => state.staff.reduce(
    (sum, member) => sum + Object.values(member.abilities).reduce((total, ability) => total + ability, 0), 0)
  assert.ok(abilityTotal(first.state) > abilityTotal(initial),
    `M5 成长未提升员工能力: initial=${abilityTotal(initial)} final=${abilityTotal(first.state)}`)
  assert.equal(record.episodes.length, 10)
  assert.equal(record.start_week, 0)
  assert.ok(record.end_week <= 52)
  assert.equal(record.forced, false)
  assert.equal(record.gate_completion_permille, 1000)
  const teamIds = record.team.map((member) => member.id)
  for (const id of ['staff_anim', 'staff_dir', 'staff_ka', 'staff_post', ...first.diagnostics.temporaryIds]) {
    assert.ok(teamIds.includes(id), `Archive team missing contributor ${id}`)
  }
  assert.ok(first.state.staff.every((member) => member.assignment_work_id === null))
  assert.equal(first.state.finance.opening_funds +
    first.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0),
  first.state.finance.balance)
  const contracts = first.diagnostics.contracts_before_delivery ?? first.diagnostics.contracts_before_deadline_settlement
  assert.ok(contracts.every((contract) => ['active', 'delivered'].includes(contract.status)))
  assert.ok(contracts.every((contract) =>
    first.diagnostics.external_by_item[contract.item_id] === contract.work_total))
  const outsourceLedger = first.state.finance.entries.filter((entry) =>
    entry.category === 'outsourcing' && entry.memo === 'outsourcing_prepaid')
  const expectedOutsourceSpend = contracts.reduce((sum, contract) => sum + contract.work_total * 4000, 0)
  assert.equal(outsourceLedger.length, contracts.length)
  assert.equal(-outsourceLedger.reduce((sum, entry) => sum + entry.amount, 0), expectedOutsourceSpend)
  assert.equal(first.diagnostics.outsourceSpend, expectedOutsourceSpend)
  assert.equal(record.finance_summary.costs.outsourcing, expectedOutsourceSpend)
  assert.equal(record.finance_summary.costs.production,
    first.state.finance.entries.filter((entry) => entry.work_id === record.id && entry.category === 'production')
      .reduce((sum, entry) => sum - entry.amount, 0))
  assert.equal(record.finance_summary.total_costs,
    Object.values(record.finance_summary.costs).reduce((sum, amount) => sum + amount, 0))

  const replay = runTvTenEpisode(20261127)
  assert.deepEqual(replay.diagnostics, first.diagnostics)
  assert.equal(replay.hash, first.hash)
})

test('M2 出口：固定 seed 真实推进十二集 TV-medium 并贯通事件、外包、存档与结算', () => {
  const first = runTvMediumEpisode(20261128)
  const detail = JSON.stringify(first.diagnostics)
  assert.equal(first.state.archive.works.length, 1, detail)
  assert.equal(first.state.archive.works[0].end_reason, 'completed', detail)
  assert.equal(first.state.works.length, 0, detail)
  assert.equal(first.diagnostics.core_done, 11760, detail)
  assert.equal(first.diagnostics.core_total, 11760, detail)
  assert.equal(first.diagnostics.outsourceable_done, 18240, detail)
  assert.equal(first.diagnostics.outsourceable_total, 18240, detail)
  assert.equal(first.diagnostics.delivered_gates, 12, detail)
  assert.equal(first.diagnostics.settlement_path, 'manual_delivery', detail)
  assert.equal(first.diagnostics.failed_contracts, 0, detail)
  assert.equal(first.diagnostics.contracts, 79, detail)
  assert.equal(first.diagnostics.delivered_contracts, 79, detail)
  // M5 成长与职业主责映射基线：总工作量不变，外包合同少 79 点。
  assert.equal(first.diagnostics.contract_work_total, 16340, detail)
  assert.equal(first.diagnostics.contract_work_done, 16340, detail)
  assert.equal(first.diagnostics.inhousePoints, 13660, detail)
  assert.equal(first.diagnostics.inhouseCorePoints, 11760, detail)
  assert.equal(first.diagnostics.inhouseOutsourcePoints, 1900, detail)
  assert.equal(first.diagnostics.outsourcePoints, 16340, detail)
  assert.equal(first.diagnostics.outsourceSpend, 65360000, detail)
  // 主责职业映射与开局名册共同决定同 seed 的排产与事件链，纯诊断量 quality_mean 随名册变化；
  // 决定档位的 quality_score / rating 与工期、合同、交付门槛逐项不变。
  assert.equal(first.diagnostics.quality_mean, 59, detail)
  assert.equal(first.diagnostics.quality_score, 62, detail)
  assert.equal(first.diagnostics.rating, 'C', detail)
  assert.equal(first.diagnostics.temporaryIds.length, 1, detail)
  assert.ok(first.diagnostics.events.length > 0, detail)
  assert.equal(first.diagnostics.week, 44, detail)
  assert.equal(first.diagnostics.weeks, 44, detail)
  assert.deepEqual(first.state.contracts, [])
  const record = first.state.archive.works[0]
  assert.equal(record.episodes.length, 12)
  assert.equal(record.start_week, 0)
  assert.equal(record.end_week, 44)
  assert.equal(record.finance_summary.penalty, 24000000)
  assert.ok(first.state.company.reputation_log.some((entry) => entry.reason.includes('Q_min')))
  assert.ok(record.team.some((member) => first.diagnostics.temporaryIds.includes(member.id)))
  assert.ok(first.state.staff.every((member) => !first.diagnostics.temporaryIds.includes(member.id)))
  assert.equal(first.state.finance.opening_funds +
    first.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0),
    first.state.finance.balance)
  const contracts = first.diagnostics.contracts_before_delivery
  assert.ok(contracts.every((contract) => ['active', 'delivered'].includes(contract.status)))
  assert.ok(contracts.every((contract) =>
    first.diagnostics.external_by_item[contract.item_id] === contract.work_total))
  const outsourceLedger = first.state.finance.entries.filter((entry) =>
    entry.category === 'outsourcing' && entry.memo === 'outsourcing_prepaid')
  assert.equal(outsourceLedger.length, contracts.length)
  assert.equal(-outsourceLedger.reduce((sum, entry) => sum + entry.amount, 0), first.diagnostics.outsourceSpend)
  assert.equal(record.finance_summary.costs.outsourcing, first.diagnostics.outsourceSpend)

  const roundTrip = JSON.parse(JSON.stringify(first.state))
  assert.deepEqual(roundTrip, first.state)
  assert.equal(ok('hash_state', { state: roundTrip }).hash, first.hash)
  const replay = runTvMediumEpisode(20261128)
  assert.deepEqual(replay.diagnostics, first.diagnostics)
  assert.equal(replay.hash, first.hash)
})

// #142：玩家主流程的短程闭环（完整 47/52 周交付见 runTvEpisode 系列）。
// 顺序：初始化 → 锁企划 → 招聘 → 开工 → 周推进 → 事件 → Vendor → 存档往返；
// 失败路径：重复/未知锁定、提前交付、现金不足、重复处理。
test('#142 主流程闭环：锁企划→招聘→开工→周推进→事件→外包→存档往返', () => {
  let state = rich(ok('initialize', { seed: 20261129 }).state)
  assert.equal(state.company.week, 0)
  assert.equal(state.works.length, 0)
  assert.equal(state.market.slots.length, 4)

  // 锁定企划与失败原子性
  const offer = state.market.slots[0]
  const beforeLock = state.finance.balance
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  assert.ok(state.finance.balance < beforeLock)
  const dupLock = call('lock_offer', { state, offer_id: offer.id })
  assert.ok(dupLock.error)
  assert.equal('state' in dupLock, false)
  assert.equal(call('lock_offer', { state, offer_id: 'offer_missing' }).error.code, 'NOT_FOUND')

  // 星探 + 核心签约当周可分配（开局满编，先腾一个正式编制）
  state = ok('dismiss_staff', { state, staff_id: 'staff_anim' }).state
  state = ok('scout', { state }).state
  const candidate = state.recruitment.pool.find((entry) => entry.origin === 'scout')
  state = ok('hire_core', { state, staff_id: candidate.staff.id }).state
  assert.ok(state.staff.some((member) => member.id === candidate.staff.id))

  // 合法签约开工，提前交付必须被守卫拒绝且无副作用
  const started = ok('start_work', { state, offer_id: offer.id, mode: 'contract' })
  state = started.state
  const workId = started.work_id
  const hashAfterStart = ok('hash_state', { state }).hash
  const early = call('deliver_work', { state, work_id: workId })
  assert.ok(early.error)
  assert.equal('state' in early, false)
  assert.equal(ok('hash_state', { state }).hash, hashAfterStart)

  // 周推进与回执
  const advanced = ok('advance_week', { state })
  state = advanced.state
  assert.equal(state.company.week, 1)
  assert.ok(Array.isArray(advanced.report.works))

  // 待处理事件节点：若自然触发不足则注入最小快照，走查看→幂等查看→处理
  if (state.events.pending.length === 0) {
    state.events.pending.push({ event_id: 'e2e_fixture', name: '主流程事件夹具', work_id: workId,
      triggered_week: 1, expires_week: null, cooldown_weeks: 0, once_per_project: false, viewed: false,
      options: [{ id: 'ok', label: '接受', kind: 'accept', cost: 0, effects: [] }] })
  }
  const pending = state.events.pending[0]
  state = ok('view_event', { state, work_id: pending.work_id, event_id: pending.event_id }).state
  const viewedAgain = ok('view_event', { state, work_id: pending.work_id, event_id: pending.event_id }).state
  assert.equal(viewedAgain.events.pending[0].viewed, true)
  state = ok('resolve_event', { state, work_id: pending.work_id, event_id: pending.event_id, option_id: pending.options[0].id }).state
  assert.equal(state.events.pending.some((event) => event.event_id === pending.event_id), false)

  // Vendor 正式合同链：供应商匹配专业、签约全额预付并进 Finance
  state = addTvOutsourceSuppliers(state)
  const items = allItems(state, workId)
  const item = items.find((entry) => entry.outsourceable && !entry.is_gate)
  // 夹具：把前置项置为已完成，走到 Vendor 签约节点（依赖守卫本身另有专门用例）
  for (const upstream of items) if (upstream.id !== item.id) upstream.work_done = upstream.work_total
  const supplier = state.suppliers.find((entry) => entry.specialties.includes(item.ability))
  const beforeSign = state.finance.balance
  const signed = ok('sign_outsourcing', { state, work_id: workId, item_id: item.id,
    supplier_id: supplier.id, work_total: 40, mode: 'normal' })
  state = signed.state
  assert.equal(state.contracts.length, 1)
  assert.equal(state.finance.balance, beforeSign - 40 * supplier.price_per_unit)
  assert.ok(state.finance.entries.some((entry) => entry.category === 'outsourcing'))

  // 存档往返：刷新/重新进入场景后读模型与状态哈希一致
  const roundTrip = JSON.parse(JSON.stringify(state))
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state }).hash)
  assert.deepEqual(roundTrip.contracts, state.contracts)
  assert.deepEqual(roundTrip.finance.entries, state.finance.entries)
  assert.deepEqual(roundTrip.works, state.works)
})

// ==================== #145：原创草稿提供真实委员会候选 ====================

const withReputation = (state, reputation) => {
  const copy = JSON.parse(JSON.stringify(state))
  copy.company.reputation = reputation
  return copy
}

test('#145 原创草稿携带真实委员会候选（known 伙伴按渠道去重，同种子重放）', () => {
  for (const seed of [42, 20261130]) {
    const a = ok('create_custom_offer', {
      state: withReputation(ok('initialize', { seed }).state, 150),
      name: '候选测试A', source: 'manga', scale: 'tv', style: 'normal',
    })
    const b = ok('create_custom_offer', {
      state: withReputation(ok('initialize', { seed }).state, 150),
      name: '候选测试B', source: 'manga', scale: 'tv', style: 'normal',
    })
    // 初始伙伴全部 known 且渠道互异：候选 = 三个伙伴 id（顺序按 partners 遍历）
    assert.deepEqual(a.state.market.custom_offer.committee_candidates,
                     ['partner_tv', 'partner_stream', 'partner_pub'])
    // 同种子重放：候选一致
    assert.deepEqual(b.state.market.custom_offer.committee_candidates,
                     a.state.market.custom_offer.committee_candidates)
    assert.deepEqual(a.state.market.custom_offer.allowed_modes, ['committee'])
  }
})

test('#145 非法候选拒绝且零变化；真实候选通过委员会模式原子立项', () => {
  const state = ok('create_custom_offer', {
    state: withReputation(ok('initialize', { seed: 42 }).state, 150),
    name: '候选测试', source: 'manga', scale: 'tv', style: 'normal',
  }).state
  const hashBefore = ok('hash_state', { state }).hash

  // 不存在的伙伴 → NOT_FOUND，状态哈希不变
  const ghost = call('start_work', { state, offer_id: state.market.custom_offer.id, mode: 'committee',
                                     percent: 10, committee_partner_ids: ['partner_tv', 'partner_ghost'] })
  assert.ok(ghost.error)
  assert.equal(ghost.error.code, 'NOT_FOUND')
  assert.equal('state' in ghost, false)
  assert.equal(ok('hash_state', { state }).hash, hashBefore)

  // 不可合作状态（把 partner_pub 置 unavailable）→ MODE_NOT_ALLOWED，仍然零变化
  const unavailable = JSON.parse(JSON.stringify(state))
  unavailable.partners.find((p) => p.id === 'partner_pub').status = 'unavailable'
  const blocked = call('start_work', { state: unavailable, offer_id: state.market.custom_offer.id, mode: 'committee',
                                       percent: 10, committee_partner_ids: ['partner_pub'] })
  assert.ok(blocked.error)
  assert.equal(blocked.error.code, 'MODE_NOT_ALLOWED')

  // 真实候选 → 原子立项：草稿槽清空、委员会成员与所选候选一致
  const started = ok('start_work', { state, offer_id: state.market.custom_offer.id, mode: 'committee',
                                     percent: 10, committee_partner_ids: ['partner_tv', 'partner_pub'] })
  assert.ok(started.work_id)
  assert.equal(started.state.market.custom_offer, null)
  const committee = started.state.committees.find((c) => c.work_id === started.work_id)
  assert.deepEqual(committee.members.map((m) => m.partner_id).sort(), ['partner_pub', 'partner_tv'])
})

// ==================== #146：外部提案生成与市场刷新 ====================

test('#146 外部提案确定性生成，与 oracle 逐字段一致且占用不堆叠', () => {
  const seed = 42
  let state = ok('initialize', { seed }).state
  let hit = null
  for (let i = 0; i < 8 && !hit; i++) {
    state = ok('advance_week', { state }).state
    if (state.market.proposal) hit = JSON.parse(JSON.stringify(state.market.proposal))
  }
  assert.ok(hit, '8 周内应出现至少一次提案（seed 42 确定性）')
  const currentWeek = state.company.week
  assert.deepEqual(hit, generateProposal(seed, currentWeek, state.partners))

  // 占用时刷新不重复堆叠：再推一周提案原样保留
  state = ok('advance_week', { state }).state
  assert.deepEqual(state.market.proposal, hit)

  // 同种子重放：同路径得到同提案
  let replay = ok('initialize', { seed }).state
  for (let i = 0; i < currentWeek; i++) replay = ok('advance_week', { state: replay }).state
  assert.deepEqual(replay.market.proposal, hit)
})

test('#146 提案采纳生成合法草稿并原子立项；拒绝清空槽位', () => {
  const seed = 42
  let state = ok('initialize', { seed }).state
  state = ok('advance_week', { state }).state
  state = ok('advance_week', { state }).state
  assert.ok(state.market.proposal, '第 2 周应有提案（seed 42 确定性）')

  // 采纳：草稿入自定槽、提案槽清空、draft_status=valid
  const adopted = ok('adopt_proposal', { state })
  assert.equal(adopted.state.market.proposal, null)
  assert.equal(adopted.state.market.custom_offer.id, adopted.offer_id)
  assert.equal(adopted.state.market.custom_offer.draft_status, 'valid')
  assert.equal(adopted.state.market.custom_offer.origin, 'custom')

  // 采纳的草稿用真实候选走委员会模式原子立项
  const cands = adopted.state.market.custom_offer.committee_candidates
  assert.ok(cands.length >= 1)
  const started = ok('start_work', { state: adopted.state, offer_id: adopted.offer_id, mode: 'committee',
                                     percent: 10, committee_partner_ids: cands.slice(0, 2) })
  assert.ok(started.work_id)
  assert.equal(started.state.market.custom_offer, null)

  // 拒绝：提案槽清空，自定槽不受影响
  let s2 = ok('initialize', { seed }).state
  s2 = ok('advance_week', { state: s2 }).state
  s2 = ok('advance_week', { state: s2 }).state
  const rejected = ok('reject_proposal', { state: s2 })
  assert.equal(rejected.state.market.proposal, null)
  assert.equal(rejected.state.market.custom_offer, null)
})

// ==================== #147：WorkPlan 外包与加班进入真实周结算 ====================

const buildStrategyState = (strategy, { overtime = false, polish = false, balance } = {}) => {
  let s = rich(ok('initialize', { seed: 20261130 }).state)
  s = ok('dismiss_staff', { state: s, staff_id: 'staff_anim' }).state
  s = ok('instantiate_work', { state: s, blueprint: tiny, work_id: 'work_plan', duration_weeks: 26 }).state
  s = ok('assign_staff', { state: s, staff_id: 'staff_dir', work_id: 'work_plan' }).state
  s = ok('set_work_plan', { state: s, work_id: 'work_plan',
                            plan: { intensity: 'standard', focus: 'quality', outsourcing: strategy, overtime,
                                     polish } }).state
  // 夹具：上游 storyboard 置满，解锁可外包的 inbetween（tiny：work_total=100，deps storyboard）
  const upstream = findItem(s, 'work_plan', 'ep01.storyboard')
  upstream.work_done = upstream.work_total
  if (balance !== undefined) {
    // INV-16：调整余额必须同步调整期初资金（保持 期初 + 流水合计 == 余额）
    const delta = balance - s.finance.balance
    s.finance.opening_funds += delta
    s.finance.balance = balance
  }
  return s
}

test('#147 加班开关影响产能、疲劳/士气与费用（周结算消费）', () => {
  const normal = buildStrategyState('none')
  const overtime = buildStrategyState('none', { overtime: true })
  const rNormal = ok('advance_week', { state: normal }).report
  const rOver = ok('advance_week', { state: overtime }).report

  // 费用：加班补贴 = 本周制作费 × 500‰，未开加班为 0
  assert.equal(rNormal.funds.costs.overtime, 0)
  assert.equal(rOver.funds.costs.overtime, 60000 * 500 / 1000)
  assert.equal(rOver.funds.costs.production, rNormal.funds.costs.production)

  // 疲劳/士气：加班出活员工额外 +6 疲劳 / −4 士气
  const dNormal = rNormal.staff.find((x) => x.staff_id === 'staff_dir')
  const dOver = rOver.staff.find((x) => x.staff_id === 'staff_dir')
  assert.equal(dNormal.overtime, false)
  assert.equal(dOver.overtime, true)
  assert.equal(dOver.fatigue, Math.min(100, dNormal.fatigue + 6))
  assert.equal(dOver.morale, Math.max(0, dNormal.morale - 4))

  // 产能：团队周产能 ×(1000+300)/1000，产出严格更多
  assert.ok(dOver.produced > dNormal.produced,
            `加班产出应更高: over=${dOver.produced} normal=${dNormal.produced}`)
})

// ==================== #57：加班疲劳与红灯强制休养 ====================

test('#57 加班周触发 1 周强制休养：预览、当周计薪、休养零产出与倒计时', () => {
  let state = buildStrategyState('none', { overtime: true })
  state.staff.find((member) => member.id === 'staff_dir').fatigue = 77   // 77+8+6=91 → K=1
  const before = ok('hash_state', { state }).hash
  const preview = ok('preview_next_week', { state })
  assert.equal(ok('hash_state', { state }).hash, before, '疲劳预览不得修改状态')
  const line = preview.staff_fatigue.find((entry) => entry.staff_id === 'staff_dir')
  assert.equal(line.status, 'work')
  assert.equal(line.fatigue_delta_min, 14)
  assert.equal(line.fatigue_delta_max, 14)
  assert.equal(line.fatigue_after_min, 91)
  assert.equal(line.forced_rest_weeks, 0)
  assert.equal(line.forced_rest_weeks_next, 1)

  const advanced = ok('advance_week', { state })
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir')
  assert.ok(report.produced > 0, '触发周照常出活')
  assert.equal(advanced.report.funds.costs.overtime > 0, true)
  assert.ok(advanced.state.finance.entries.some((entry) =>
    entry.week === 0 && entry.id === 'w0.salary.staff_dir'))
  let resting = advanced.state.staff.find((member) => member.id === 'staff_dir')
  assert.equal(resting.forced_rest_weeks, 1)
  assert.equal(resting.assignment_work_id, 'work_plan')

  const next = structuredClone(advanced.state)
  next.events.pending = []
  const rest = ok('advance_week', { state: next })
  assert.equal(rest.report.staff.find((entry) => entry.staff_id === 'staff_dir').produced, 0)
  assert.ok(rest.state.finance.entries.some((entry) =>
    entry.week === 1 && entry.id === 'w1.salary.staff_dir'), '休养周薪资照付')
  resting = rest.state.staff.find((member) => member.id === 'staff_dir')
  assert.equal(resting.forced_rest_weeks, 0)
  assert.equal(resting.assignment_work_id, 'work_plan')
})

test('#57 严重加班疲劳触发 2 周强制休养并在期满后恢复调度', () => {
  let state = buildStrategyState('none', { overtime: true })
  state.staff.find((member) => member.id === 'staff_dir').fatigue = 82   // 82+8+6=96 → K=2
  const advanceQuiet = (current) => {
    const result = ok('advance_week', { state: current })
    const next = structuredClone(result.state)
    next.events.pending = []
    return { result, next }
  }
  const week0 = advanceQuiet(state)
  assert.equal(week0.next.staff.find((member) => member.id === 'staff_dir').forced_rest_weeks, 2)
  const week1 = advanceQuiet(week0.next)
  assert.equal(week1.result.report.staff.find((entry) => entry.staff_id === 'staff_dir').produced, 0)
  assert.equal(week1.next.staff.find((member) => member.id === 'staff_dir').forced_rest_weeks, 1)
  const week2 = advanceQuiet(week1.next)
  assert.equal(week2.result.report.staff.find((entry) => entry.staff_id === 'staff_dir').produced, 0)
  assert.equal(week2.next.staff.find((member) => member.id === 'staff_dir').forced_rest_weeks, 0)
  const week3 = advanceQuiet(week2.next)
  assert.ok(week3.result.report.staff.find((entry) => entry.staff_id === 'staff_dir').produced > 0,
            '休养期满后恢复产出')
})

test('#57 常规周高疲劳只记录，不触发红灯', () => {
  let state = buildStrategyState('none')
  state.staff.find((member) => member.id === 'staff_dir').fatigue = 95
  const preview = ok('preview_next_week', { state })
  const line = preview.staff_fatigue.find((entry) => entry.staff_id === 'staff_dir')
  assert.equal(line.fatigue_after_min, 100)
  assert.equal(line.forced_rest_weeks_next, 0)
  const advanced = ok('advance_week', { state })
  assert.ok(advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir').produced > 0)
  const member = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(member.fatigue, 100)
  assert.equal(member.forced_rest_weeks, 0)
})

test('#57 强制休养阻止新分配、工作项指派与接任监督，但允许取消归属和交接', () => {
  let state = buildStrategyState('none')
  const supervisorId = state.works[0].supervisor_staff_id
  const spare = structuredClone(state.staff.find((member) => member.id === supervisorId))
  spare.id = 'staff_pm_rest'
  spare.name = '备用监督'
  spare.assignment_work_id = null
  spare.last_participation = null
  spare.forced_rest_weeks = 0
  state.staff.push(spare)
  state.staff.find((member) => member.id === 'staff_dir').forced_rest_weeks = 1

  const assigned = call('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_plan' })
  assert.equal(assigned.error?.code, 'INVALID_PHASE')
  assert.match(assigned.error.message, /强制休养/)
  const item = call('assign_work_item', {
    state, staff_id: 'staff_dir', item_id: 'work_plan.common.series_comp'
  })
  assert.equal(item.error?.code, 'INVALID_PHASE')
  assert.match(item.error.message, /强制休养/)

  const handoff = ok('appoint_supervisor', {
    state, work_id: 'work_plan', staff_id: 'staff_pm_rest'
  })
  const blocked = call('appoint_supervisor', {
    state: handoff.state, work_id: 'work_plan', staff_id: 'staff_dir'
  })
  assert.equal(blocked.error?.code, 'INVALID_PHASE')
  assert.match(blocked.error.message, /强制休养/)

  const released = ok('assign_staff', {
    state: handoff.state, staff_id: 'staff_dir', work_id: null
  })
  assert.equal(released.state.staff.find((member) => member.id === 'staff_dir').assignment_work_id, null)
})

test('#170 打磨费用进入 funds.costs 第六桶，六桶与支出流水对账', () => {
  const plain = ok('advance_week', { state: buildStrategyState('none') })
  const polished = ok('advance_week', { state: buildStrategyState('none', { polish: true }) })
  assert.equal(plain.report.funds.costs.polish, 0)
  // §10.3 打磨按加班口径计费：制作费 × 300‰
  assert.equal(polished.report.funds.costs.polish, 60000 * 300 / 1000)
  assert.equal(polished.report.funds.costs.production, plain.report.funds.costs.production,
               '打磨单列第六桶，不混入 production 桶')

  // 六桶之和必须等于本周实际支出流水，否则「本周结算」面板的支出桶对不上现金变化
  for (const result of [plain, polished]) {
    const outflow = result.state.finance.entries
      .filter((entry) => entry.week === result.report.week && entry.amount < 0)
      .reduce((sum, entry) => sum - entry.amount, 0)
    assert.equal(Object.values(result.report.funds.costs).reduce((sum, value) => sum + value, 0), outflow,
                 '#170：funds.costs 必须与本周支出流水对账')
  }
})

test('#170 下周现金续航只读投影与阶段 2 刚性预检同源，只给分级结论', () => {
  const state = buildStrategyState('none')
  const before = ok('hash_state', { state }).hash
  const preview = ok('preview_next_week', { state })
  assert.equal(ok('hash_state', { state }).hash, before, '续航预览不得修改状态')
  assert.deepEqual(Object.keys(preview.cash).sort(),
                   ['balance', 'drivers', 'due_next_week', 'runway_band', 'shortfall', 'sufficient'])

  const buckets = ok('advance_week', { state }).report.funds.costs
  const due = Object.values(buckets).reduce((sum, value) => sum + value, 0)
  assert.equal(preview.cash.due_next_week, due, '下周刚性支出必须与阶段 2 预检同一口径')
  assert.equal(preview.cash.balance, state.finance.balance)
  assert.equal(preview.cash.shortfall, 0)
  assert.equal(preview.cash.sufficient, true)

  // 压力来源只给「类目 + 档位」，按金额降序、同额按类目名，占比不足 200‰ 不列、最多 3 条
  const expectedDrivers = Object.entries(buckets)
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .filter(([, amount]) => amount * 1000 / due >= 200)
    .slice(0, 3)
    .map(([category, amount]) => ({ category, share: amount * 1000 / due >= 500 ? 'dominant' : 'notable' }))
  assert.deepEqual(preview.cash.drivers, expectedDrivers)
  for (const driver of preview.cash.drivers) {
    assert.deepEqual(Object.keys(driver).sort(), ['category', 'share'], '不暴露逐项金额')
  }

  // 续航只回答「余额能覆盖几周刚性支出」；不承诺逐项现金流预测
  const bandOf = (balance) => {
    const weeks = Math.trunc(balance / due)
    return weeks < 1 ? 'under_one' : weeks <= 3 ? 'one_to_three' : weeks <= 8 ? 'three_to_eight' : 'over_eight'
  }
  for (const balance of [due - 1, due, due * 2, due * 4, due * 9]) {
    const cash = ok('preview_next_week', { state: buildStrategyState('none', { balance }) }).cash
    assert.equal(cash.runway_band, bandOf(balance), `余额 ${balance} 的续航分档`)
    assert.equal(cash.shortfall, Math.max(0, due - balance))
    assert.equal(cash.sufficient, balance >= due)
  }
})

test('#147 外包策略影响真实缺口、供应商容量与费用（gap_fill/aggressive）', () => {
  // tiny 夹具：inbetween work_total=100，deps storyboard（已置满解锁）
  // 剩余生产周 = 26 - (0+1) = 25 → required_pace = ceil(100/25) = 4；aggressive ×2 = 8
  const rGap = ok('advance_week', { state: buildStrategyState('gap_fill') })
  const rAgg = ok('advance_week', { state: buildStrategyState('aggressive') })

  const sum = (report) => report.outsourcing_plan.reduce((total, c) => total + c.work_total, 0)
  assert.equal(sum(rGap.report), 4)
  assert.equal(sum(rAgg.report), 8)

  // 两个策略都只从匹配专业的供应商处签约，合同进入状态并占用产能
  for (const result of [rGap, rAgg]) {
    assert.ok(result.state.contracts.length >= 1)
    for (const contract of result.state.contracts) {
      assert.equal(contract.status, 'active')
      assert.equal(contract.work_id, 'work_plan')
      const supplier = result.state.suppliers.find((s) => s.id === contract.supplier_id)
      assert.ok(supplier.specialties.includes('animation'), '供应商专业必须匹配')
      assert.equal(contract.fee_paid, contract.work_total * supplier.price_per_unit)
    }
    // 费用入账 outsourcing 流水
    assert.ok(result.state.finance.entries.some((e) => e.category === 'outsourcing' && e.amount < 0))
  }

  // 合同下周真实交付（周报 outsourcing 回执）；延误按 reliability 掷签，数周内必然交付
  let s2 = rGap.state
  const autoIds = new Set(rGap.report.outsourcing_plan.map((c) => c.contract_id))
  let delivered = false
  for (let week = 0; week < 4 && !delivered; week++) {
    while (s2.events.pending.length) {
      const e = s2.events.pending[0]
      s2 = ok('view_event', { state: s2, work_id: e.work_id, event_id: e.event_id }).state
      const cur = s2.events.pending.find((x) => x.work_id === e.work_id && x.event_id === e.event_id)
      s2 = ok('resolve_event', { state: s2, work_id: e.work_id, event_id: e.event_id, option_id: cur.options[0].id }).state
    }
    const next = ok('advance_week', { state: s2 })
    s2 = next.state
    delivered = next.report.outsourcing.some((o) => autoIds.has(o.contract_id) && o.result === 'normal' && o.points > 0)
  }
  assert.ok(delivered, '自动外包合同应在数周内真实交付')

  // 同种子重放：相同路径两次推进哈希一致
  const a = ok('advance_week', { state: buildStrategyState('gap_fill') }).state
  const b = ok('advance_week', { state: buildStrategyState('gap_fill') }).state
  assert.equal(ok('hash_state', { state: a }).hash, ok('hash_state', { state: b }).hash)
})

test('#147 现金不足时自动外包逐供应商降级跳过，整周仍原子提交', () => {
  // 刚性成本由同类空策略推进实测得到（M5 后成本桶会变化），再给一点余量但不足以支付外包费
  const rigid = Object.values(ok('advance_week', { state: buildStrategyState('none') }).report.funds.costs)
    .reduce((sum, value) => sum + value, 0)
  const s = buildStrategyState('aggressive', { balance: rigid + 5000 })
  const result = ok('advance_week', { state: s })
  assert.equal(result.report.outsourcing_plan.length, 0, '现金不足应跳过自动外包')
  assert.equal(result.state.contracts.length, 0)
  // 项目仍在制、状态合法、周正常推进
  assert.equal(result.state.works[0].status, 'producing')
  assert.equal(result.state.company.week, 1)
})

// ==================== #148：存档反序列化与核心不变量校验入口 ====================

test('#148 validate_state：合法通过、损坏/旧版/非法拒绝、只读零副作用、往返哈希一致', () => {
  const state = ok('initialize', { seed: 42 }).state

  // 合法存档通过
  assert.deepEqual(call('validate_state', { state }), { valid: true })

  // 损坏输入：反序列化阶段即拒绝（字段类型非法）
  const corruptType = JSON.parse(JSON.stringify(state))
  corruptType.finance.balance = 'lots-of-money'
  assert.equal(call('validate_state', { state: corruptType }).error.code, 'INVALID_INPUT')
  const corruptShape = JSON.parse(JSON.stringify(state))
  corruptShape.staff = 'not-an-array'
  assert.equal(call('validate_state', { state: corruptShape }).error.code, 'INVALID_INPUT')

  // 旧版存档拒绝（version != 4 → INV-01）
  const legacy = JSON.parse(JSON.stringify(state))
  legacy.version = 3
  const legacyResult = call('validate_state', { state: legacy })
  assert.equal(legacyResult.error.code, 'INVALID_STATE')
  assert.ok(legacyResult.error.message.includes('INV-01'))

  // 非法状态拒绝
  const invalid = JSON.parse(JSON.stringify(state))
  invalid.company.status = 'zombie'
  const invalidResult = call('validate_state', { state: invalid })
  assert.equal(invalidResult.error.code, 'INVALID_STATE')

  // 只读入口：不返回状态、不改输入
  const before = JSON.stringify(state)
  call('validate_state', { state })
  assert.equal(JSON.stringify(state), before)

  // 合法往返：JSON 序列化往返后哈希一致
  const roundTrip = JSON.parse(JSON.stringify(state))
  assert.equal(ok('hash_state', { state }).hash, ok('hash_state', { state: roundTrip }).hash)
})

test('Company 契约：真实 WASM 拒绝缺少必填字段、未知字段和错误类型', () => {
  const initialized = ok('initialize_game', { seed: 81 }).state
  for (const key of ['id', 'name', 'founded_week', 'week', 'status', 'end_reason', 'reputation', 'reputation_log']) {
    const invalid = structuredClone(initialized)
    delete invalid.company[key]
    const before = JSON.stringify(invalid)
    const result = call('validate_state', { state: invalid })
    assert.equal(result.error.code, 'INVALID_INPUT', `${key} 缺少时应返回 INVALID_INPUT`)
    assert.equal('state' in result, false)
    assert.equal(JSON.stringify(invalid), before)
  }

  const unknown = structuredClone(initialized)
  unknown.company.unknown_company_field = true
  assert.equal(call('validate_state', { state: unknown }).error.code, 'INVALID_INPUT')

  for (const value of [null, 1.5, '100', true]) {
    const invalid = structuredClone(initialized)
    invalid.company.reputation = value
    assert.equal(call('validate_state', { state: invalid }).error.code, 'INVALID_INPUT')
  }
})

test('Company 契约：真实 WASM 严格校验声望日志载荷、周范围与最终余额', () => {
  const ready = completeWork(funded(setupTiny(82)), 'work_01', 80)
  const delivered = ok('deliver_work', { state: ready, work_id: 'work_01' })
  assert.ok(delivered.state.company.reputation_log.length > 0)

  for (const key of ['week', 'reason', 'delta', 'after']) {
    const invalid = structuredClone(delivered.state)
    delete invalid.company.reputation_log[0][key]
    const result = call('validate_state', { state: invalid })
    assert.equal(result.error.code, 'INVALID_INPUT', `${key} 缺少时应返回 INVALID_INPUT`)
    assert.equal('state' in result, false)
  }

  const unknown = structuredClone(delivered.state)
  unknown.company.reputation_log[0].unknown_log_field = true
  assert.equal(call('validate_state', { state: unknown }).error.code, 'INVALID_INPUT')

  const notArray = structuredClone(delivered.state)
  notArray.company.reputation_log = {}
  assert.equal(call('validate_state', { state: notArray }).error.code, 'INVALID_INPUT')
  const notObject = structuredClone(delivered.state)
  notObject.company.reputation_log = ['bad']
  assert.equal(call('validate_state', { state: notObject }).error.code, 'INVALID_INPUT')

  const futureWeek = structuredClone(delivered.state)
  futureWeek.company.reputation_log[0].week = futureWeek.company.week + 1
  assert.equal(call('validate_state', { state: futureWeek }).error.code, 'INVALID_STATE')
  const emptyReason = structuredClone(delivered.state)
  emptyReason.company.reputation_log[0].reason = ''
  assert.equal(call('validate_state', { state: emptyReason }).error.code, 'INVALID_STATE')
  const negativeAfter = structuredClone(delivered.state)
  negativeAfter.company.reputation_log[0].after = -1
  assert.equal(call('validate_state', { state: negativeAfter }).error.code, 'INVALID_STATE')
  const mismatchedBalance = structuredClone(delivered.state)
  mismatchedBalance.company.reputation_log.at(-1).after = mismatchedBalance.company.reputation - 1
  assert.equal(call('validate_state', { state: mismatchedBalance }).error.code, 'INVALID_STATE')

  const emptyName = structuredClone(delivered.state)
  emptyName.company.name = ''
  assert.equal(call('validate_state', { state: emptyName }).error.code, 'INVALID_STATE')
  const futureFounding = structuredClone(delivered.state)
  futureFounding.company.founded_week = futureFounding.company.week + 1
  assert.equal(call('validate_state', { state: futureFounding }).error.code, 'INVALID_STATE')
})

test('设施扩建：真实 WASM 发出 Lv.0、兼容缺省字段并拒绝越界或小数', () => {
  const initialized = ok('initialize_game', { seed: 71 }).state
  assert.equal(initialized.company.facility_expansion_level, 0)

  const legacy = structuredClone(initialized)
  delete legacy.company.facility_expansion_level
  assert.deepEqual(ok('validate_state', { state: legacy }), { valid: true })
  const serialized = JSON.stringify(legacy)
  const blocked = call('upgrade_facility_expansion', { state: legacy })
  assert.equal(blocked.error.code, 'INVALID_PHASE')
  assert.equal('state' in blocked, false)
  assert.equal(JSON.stringify(legacy), serialized)

  for (const [level, code] of [[-1, 'INVALID_STATE'], [7, 'INVALID_STATE'], [1.5, 'INVALID_INPUT']]) {
    const invalid = structuredClone(initialized)
    invalid.company.facility_expansion_level = level
    const before = JSON.stringify(invalid)
    const result = call('upgrade_facility_expansion', { state: invalid })
    assert.equal(result.error.code, code)
    assert.equal('state' in result, false)
    assert.equal(JSON.stringify(invalid), before)
  }
})

test('设施扩建：首个正常直接交付免费获得 Lv.1，核心编制提升到 8 人', () => {
  const ready = completeWork(funded(setupTiny(72)), 'work_01', 80)
  const delivered = ok('deliver_work', { state: ready, work_id: 'work_01' })
  assert.deepEqual(delivered.report.facility_expansion, {
    granted: true, previous_level: 0, facility_expansion_level: 1, core_staff_capacity: 8,
    cost: 0, weekly_maintenance: 350000, ledger_entry_id: null,
  })
  assert.equal(delivered.state.company.facility_expansion_level, 1)
  assert.equal(delivered.state.finance.entries.some((entry) => entry.memo === 'facility_expansion'), false)

  let state = delivered.state
  for (let index = 0; index < 4; index += 1) {
    const candidate = state.recruitment.pool[0]
    state = ok('hire_core', { state, staff_id: candidate.staff.id }).state
  }
  assert.equal(state.staff.filter((member) => member.employment === 'core').length, 8)
  const before = ok('hash_state', { state }).hash
  const overflow = call('hire_core', { state, staff_id: state.recruitment.pool[0].staff.id })
  assert.equal(overflow.error.code, 'CAPACITY_EXCEEDED')
  assert.equal('state' in overflow, false)
  assert.equal(ok('hash_state', { state }).hash, before)
})

test('设施扩建：中止、强制关闭交付与正常关闭交付均不赠送首作升级', () => {
  const aborted = ok('abort_work', { state: funded(setupTiny(73)), work_id: 'work_01' })
  assert.equal(aborted.state.company.facility_expansion_level, 0)

  for (const completed of [false, true]) {
    let state = funded(setupTiny(completed ? 75 : 74))
    if (completed) state = completeWork(state, 'work_01', 80)
    state = ok('end_company', { state }).state
    const finalized = ok('finalize_delivery', { state, work_id: 'work_01' })
    assert.equal(finalized.state.company.facility_expansion_level, 0)
    assert.equal(finalized.state.archive.works[0].forced, !completed)
  }
})

test('设施扩建：真实 WASM 逐级扣款、回执、维护费与最高等级守卫完全一致', () => {
  const costs = [24_000_000, 48_000_000, 85_000_000, 135_000_000, 210_000_000]
  const capacities = [8, 12, 16, 20, 24, 30]
  const maintenance = [350_000, 550_000, 850_000, 1_250_000, 1_750_000, 2_450_000]
  let state = funded(ok('initialize', { seed: 76 }).state, 1_000_000_000)
  state.company.facility_expansion_level = 1

  for (let index = 0; index < costs.length; index += 1) {
    const previousLevel = index + 1
    const nextLevel = previousLevel + 1
    const before = state.finance.balance
    const result = ok('upgrade_facility_expansion', { state })
    assert.deepEqual(result.facility_expansion, {
      granted: false,
      previous_level: previousLevel,
      facility_expansion_level: nextLevel,
      core_staff_capacity: capacities[index + 1],
      cost: costs[index],
      weekly_maintenance: maintenance[index + 1],
      ledger_entry_id: `w0.operations.facility_expansion.lv${nextLevel}`,
    })
    assert.equal(result.state.finance.balance, before - costs[index])
    assert.equal(result.state.company.week, 0)
    assert.equal(result.state.finance.entries.at(-1).category, 'operations')
    assert.equal(result.state.finance.entries.at(-1).amount, -costs[index])
    assert.equal(result.state.finance.entries.at(-1).memo, 'facility_expansion')
    state = result.state
  }
  assert.equal(state.company.facility_expansion_level, 6)
  assert.equal(state.finance.entries.filter((entry) => entry.memo === 'facility_expansion').length, 5)
  const beforeMax = ok('hash_state', { state }).hash
  const maxed = call('upgrade_facility_expansion', { state })
  assert.equal(maxed.error.code, 'INVALID_PHASE')
  assert.equal('state' in maxed, false)
  assert.equal(ok('hash_state', { state }).hash, beforeMax)

  const opening = ok('initialize', { seed: 77 }).state
  const openingHash = ok('hash_state', { state: opening }).hash
  const locked = call('upgrade_facility_expansion', { state: opening })
  assert.equal(locked.error.code, 'INVALID_PHASE')
  assert.equal(ok('hash_state', { state: opening }).hash, openingHash)

  const poor = funded(ok('initialize', { seed: 78 }).state)
  poor.company.facility_expansion_level = 1
  poor.finance.opening_funds = 23_999_999
  poor.finance.balance = 23_999_999
  poor.finance.entries = []
  const poorHash = ok('hash_state', { state: poor }).hash
  const insufficient = call('upgrade_facility_expansion', { state: poor })
  assert.equal(insufficient.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal('state' in insufficient, false)
  assert.equal(ok('hash_state', { state: poor }).hash, poorHash)
})

test('设施扩建：升级不打断项目，新维护费从下次周结算起计且超编状态合法', () => {
  let active = funded(setupTiny(79))
  active.company.facility_expansion_level = 1
  const workBefore = structuredClone(active.works[0])
  const assignmentsBefore = active.staff.map((member) => [member.id, member.assignment_work_id])
  const upgraded = ok('upgrade_facility_expansion', { state: active })
  assert.deepEqual(upgraded.state.works[0], workBefore)
  assert.deepEqual(upgraded.state.staff.map((member) => [member.id, member.assignment_work_id]), assignmentsBefore)
  assert.equal(upgraded.state.finance.balance, active.finance.balance - 24_000_000)

  const firstWeek = ok('advance_week', { state: upgraded.state })
  assert.equal(firstWeek.report.funds.costs.operations, 550_000)
  assert.equal(firstWeek.state.company.facility_expansion_level, 2)

  const overCapacity = addIdleSupervisor(ok('initialize', { seed: 80 }).state, 'staff_overflow')
  assert.equal(overCapacity.company.facility_expansion_level, 0)
  assert.deepEqual(ok('validate_state', { state: overCapacity }), { valid: true })
  const before = ok('hash_state', { state: overCapacity }).hash
  const blocked = call('hire_core', { state: overCapacity, staff_id: overCapacity.recruitment.pool[0].staff.id })
  assert.equal(blocked.error.code, 'CAPACITY_EXCEEDED')
  assert.equal('state' in blocked, false)
  assert.equal(ok('hash_state', { state: overCapacity }).hash, before)
})

// ==================== M0 §14.20：WorkItem 主辅能力与 polish（#171） ====================

const SEVEN_ABILITIES = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination']

test('WorkItem 主辅能力与 polish：蓝图实例化后写入七维字段且通过 INV-31', () => {
  const state = ok('initialize', { seed: 7 }).state
  const blueprint = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const created = ok('instantiate_work', { state, blueprint, work_id: 'work_secondary', duration_weeks: 52 })
  const work = created.state.works.find((entry) => entry.id === 'work_secondary')
  const items = [
    ...work.common.items,
    ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)),
  ]
  for (const item of items) {
    if (item.secondary_ability !== null) {
      assert.ok(SEVEN_ABILITIES.includes(item.secondary_ability), `${item.key} 辅能力必须是七维`)
      assert.notEqual(item.secondary_ability, item.ability)
    }
    assert.equal(item.polish_work_done, 0)
    assert.equal(item.polish_weeks, 0)
  }
  assert.equal(items.find((item) => item.key === 'character_design').secondary_ability, 'animation')
  assert.equal(items.find((item) => item.key === 'inbetween').secondary_ability, 'original_art')
  // §3 基线：母版交付辅能力为摄影，音控与试片辅能力为演出；色彩指定协力为统筹、上色协力为原画
  assert.equal(items.find((item) => item.key === 'delivery_master').secondary_ability, 'photography')
  assert.equal(items.find((item) => item.key === 'sound_mix').secondary_ability, 'direction')
  assert.equal(items.find((item) => item.key === 'color_design').secondary_ability, 'coordination')
  assert.equal(items.find((item) => item.key === 'coloring').secondary_ability, 'original_art')
  assert.deepEqual(ok('validate_state', { state: created.state }), { valid: true })

  // secondary_ability = null 是合法值：无合理辅助能力的工序必须能显式声明为 null。
  const nullBlueprint = structuredClone(blueprint)
  nullBlueprint.common[0].secondary_ability = null
  const nullCreated = ok('instantiate_work', { state, blueprint: nullBlueprint, work_id: 'work_null_secondary', duration_weeks: 52 })
  const nullItem = nullCreated.state.works.find((entry) => entry.id === 'work_null_secondary').common.items[0]
  assert.equal(nullItem.secondary_ability, null)
  assert.deepEqual(ok('validate_state', { state: nullCreated.state }), { valid: true })
})

test('INV-31：辅能力非法、等于主能力或 polish 未完成时非零都被拒绝', () => {
  const base = ok('instantiate_work', {
    state: ok('initialize', { seed: 7 }).state,
    blueprint: JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8')),
    work_id: 'work_inv31',
    duration_weeks: 52,
  }).state

  const expectInvalid = (mutate, pattern) => {
    const state = structuredClone(base)
    mutate(state)
    const result = call('validate_state', { state })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, pattern)
  }

  expectInvalid((state) => {
    const item = state.works[0].common.items[0]
    item.secondary_ability = item.ability
  }, /辅能力不得等于主能力/)

  expectInvalid((state) => {
    const item = state.works[0].common.items[0]
    item.secondary_ability = 'drawing'
  }, /secondary_ability 非法/)

  expectInvalid((state) => {
    const item = state.works[0].common.items[0]
    item.polish_work_done = 1
  }, /polish 必须为 0/)

  expectInvalid((state) => {
    const item = state.works[0].common.items[0]
    item.polish_weeks = -1
  }, /polish 字段不能为负/)
})

test('新蓝图必须显式声明 secondary_ability，缺失字段被拒绝', () => {
  const state = ok('initialize', { seed: 7 }).state
  const blueprint = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  delete blueprint.common[0].secondary_ability
  const created = call('instantiate_work', { state, blueprint, work_id: 'work_missing', duration_weeks: 52 })
  assert.equal(created.error?.code, 'INVALID_INPUT')
  assert.match(created.error.message, /secondary_ability/)
  assert.equal('state' in created, false)
})

test('instantiate 直调负例：主辅与 polish 的类型/取值必须在 Runtime 层拒绝', () => {
  const state = ok('initialize', { seed: 7 }).state
  const base = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const expectRejected = (mutate, pattern) => {
    const blueprint = structuredClone(base)
    mutate(blueprint.common[0])
    const result = call('instantiate_work', { state, blueprint, work_id: 'work_bad_pair', duration_weeks: 52 })
    assert.equal(result.error?.code, 'INVALID_INPUT')
    assert.match(result.error.message, pattern)
    assert.equal('state' in result, false)
  }

  expectRejected((item) => { delete item.secondary_ability }, /secondary_ability/)
  expectRejected((item) => { item.secondary_ability = 42 }, /secondary_ability/)
  expectRejected((item) => { item.secondary_ability = { ability: 'direction' } }, /secondary_ability/)
  expectRejected((item) => { item.secondary_ability = 'drawing' }, /secondary_ability/)
  expectRejected((item) => { item.secondary_ability = item.ability }, /secondary_ability/)
  expectRejected((item) => { delete item.polish_work_done }, /polish_work_done/)
  expectRejected((item) => { item.polish_work_done = -1 }, /polish_work_done/)
  expectRejected((item) => { item.polish_weeks = 1.5 }, /polish_weeks/)
  expectRejected((item) => { delete item.polish_weeks }, /polish_weeks/)
})

// ==================== DEC-STAFF-011（#171 净增量）验收 ====================
// 这些用例验证的是 main+#196 之上新增的规则：主辅能力进入有效能力/产能，
// 有效协力带来统筹经验，周末撤回计划被周结算消费。数值均标 [M7_TEMP]，
// 期望值由下面的整数镜像推导，不照抄引擎输出。

const mirrorEffectiveCenti = (abilities, primary, secondary) => {
  if (secondary && secondary !== primary) {
    return Math.floor((800 * abilities[primary] * 100 + 200 * abilities[secondary] * 100) / 1000)
  }
  const others = Object.keys(abilities).filter((key) => key !== primary)
  const mean = Math.floor(others.reduce((sum, key) => sum + abilities[key], 0) / others.length)
  return Math.floor((850 * abilities[primary] * 100 + 150 * mean * 100) / 1000)
}

test('DEC-STAFF-011：辅能力按 80/20 进入有效能力，无辅能力退化为 85/15', () => {
  const profile = { planning: 40, direction: 40, original_art: 80, animation: 100, photography: 40, sound: 40, coordination: 40 }
  assert.equal(mirrorEffectiveCenti(profile, 'original_art', null), 7550)
  assert.equal(mirrorEffectiveCenti(profile, 'original_art', 'animation'), 8400)

  const run = (secondary) => {
    let state = ok('initialize', { seed: 7 }).state
    for (const member of state.staff) {
      for (const [key, value] of Object.entries(profile)) {
        member.abilities[key] = value
        member.potential[key] = Math.max(member.potential[key], value)
      }
    }
    const blueprint = singleItemBlueprint(1000, {
      common: [{ key: 'series_comp', name: '系列构成', ability: 'original_art', secondary_ability: secondary,
        polish_work_done: 0, polish_weeks: 0, work_total: 1000, deliver_at: 1000, deps: [], quality_weight_permille: 200 }],
    })
    state = ok('instantiate_work', { state, blueprint, work_id: 'work_eff', duration_weeks: 26 }).state
    state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_eff' }).state
    const advanced = ok('advance_week', { state })
    return advanced.report.works[0].items[0].points
  }
  const plain = run(null)
  const paired = run('animation')
  assert.ok(plain > 0 && paired > 0, '两种配置都应产生有效产出')
  assert.ok(paired >= plain, '辅能力高于其余六维均值时不应降低产出')
})

test('DEC-STAFF-011：主责带有效协力获得 coordination 经验，协力按 75% 成长', () => {
  let state = ok('initialize', { seed: 7 }).state
  for (const member of state.staff) {
    for (const key of Object.keys(member.abilities)) {
      member.abilities[key] = 80
      member.potential[key] = 100
    }
  }
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_growth', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_growth' }).state
  state = ok('assign_staff', { state, staff_id: 'staff_anim', work_id: 'work_growth' }).state
  const advanced = ok('advance_week', { state })
  const byId = new Map(advanced.report.staff.map((row) => [row.staff_id, row.growth.experience_gain]))
  const leadership = byId.get('staff_anim').coordination ?? 0
  assert.ok(leadership > 0, '主责带有效协力应获得 coordination 经验')
  const gains = Object.values(byId.get('staff_anim')).filter((value) => value > 0)
  assert.ok(gains.length > 0 && Math.max(...gains) <= 10, '有效产出者的经验不应超过主责基准')
})

test('DEC-STAFF-011：release_after_week 在周末结算消费，下一周员工可重新分配', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_release', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_release' }).state
  state.staff.find((member) => member.id === 'staff_ka').release_after_week = state.company.week
  const advanced = ok('advance_week', { state })
  const member = advanced.state.staff.find((entry) => entry.id === 'staff_ka')
  assert.equal(member.release_after_week, null, '撤回计划应在周末消费')
  assert.equal(member.assignment_work_id, null, '撤回后不再归属项目')
  assert.deepEqual(ok('validate_state', { state: advanced.state }), { valid: true })
})

test('#171 撤回边界：临时员工、非当前周、未归属项目与在任监督都拒绝 release_after_week', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_release_guard', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_release_guard' }).state
  const expectInvalid = (mutate, message) => {
    const invalid = structuredClone(state)
    mutate(invalid)
    const result = call('validate_state', { state: invalid })
    assert.equal(result.error?.code, 'INVALID_STATE')
    assert.match(result.error.message, message)
  }

  expectInvalid((draft) => {
    const member = draft.staff.find((entry) => entry.id === 'staff_ka')
    member.employment = 'temporary'
    member.release_after_week = draft.company.week
  }, /临时员工不得设置 release_after_week/)
  expectInvalid((draft) => {
    draft.staff.find((entry) => entry.id === 'staff_ka').release_after_week = draft.company.week + 1
  }, /release_after_week 必须等于当前周/)
  expectInvalid((draft) => {
    const member = draft.staff.find((entry) => entry.id === 'staff_ka')
    member.assignment_work_id = null
    member.release_after_week = draft.company.week
  }, /release_after_week 要求员工仍归属项目/)
  expectInvalid((draft) => {
    const member = draft.staff.find((entry) => entry.id === 'staff_ka')
    member.release_after_week = draft.company.week
    draft.works.find((entry) => entry.id === 'work_release_guard').supervisor_staff_id = member.id
  }, /在任监督必须先完成替补交接/)
})

test('#171 撤回边界：撤回当周产能与结算不变，周结算后才清空归属', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_release_week', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_release_week' }).state
  const control = structuredClone(state)
  const released = structuredClone(state)
  released.staff.find((entry) => entry.id === 'staff_ka').release_after_week = released.company.week

  const base = ok('advance_week', { state: control })
  const after = ok('advance_week', { state: released })
  const producedOf = (result) => result.report.staff.find((row) => row.staff_id === 'staff_ka').produced
  assert.equal(producedOf(after), producedOf(base), '撤回当周仍按原归属结算产能与成长')
  assert.equal(base.state.staff.find((entry) => entry.id === 'staff_ka').assignment_work_id, 'work_release_week',
    '未设置撤回时归属保持')

  const member = after.state.staff.find((entry) => entry.id === 'staff_ka')
  assert.equal(member.assignment_work_id, null, '周结算完成后才清空归属')
  assert.equal(member.release_after_week, null, '撤回计划在周末消费')
  const reassigned = ok('assign_staff', { state: after.state, staff_id: 'staff_ka', work_id: 'work_release_week' })
  assert.equal(reassigned.state.staff.find((entry) => entry.id === 'staff_ka').assignment_work_id, 'work_release_week',
    '下一周开局后可以重新分配')
  assert.deepEqual(ok('validate_state', { state: reassigned.state }), { valid: true })
})

test('#171 下周安排预览：只读、与周结算同源并给出流转原因', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_preview', duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_preview' }).state
  const before = ok('hash_state', { state }).hash
  const preview = ok('preview_next_week', { state })
  assert.equal(ok('hash_state', { state }).hash, before, '预览不得修改状态')
  assert.equal(preview.week, state.company.week)
  assert.equal(preview.next_week, state.company.week + 1)
  assert.equal(preview.works.length, 1)
  const line = preview.works[0]
  assert.equal(line.work_id, 'work_preview')
  assert.ok(line.assignments.length > 0, '在制项目应给出下周分派')
  assert.equal(line.synergy_permille, 0, '没有 Archive 履历时默契为 0')
  const reasons = new Set(['人工指派', '首次投入', '转入本项目', '继续本职', '补位', '跨集同岗', '同阶段补位', '下游协力', '回补上游'])
  const priorities = new Set(['定向目标', '未达门槛', '阶段推进'])
  for (const item of line.assignments) {
    assert.ok(reasons.has(item.reason), `未知流转原因：${item.reason}`)
    assert.ok(priorities.has(item.priority), `未知排序档位：${item.priority}`)
    assert.ok(item.points > 0)
  }
  // 与真实结算同源：按工作项汇总比较（监督可能自动归属同一项目，逐条比会重复计数）。
  const expected = new Map()
  for (const item of line.assignments) expected.set(item.item_id, (expected.get(item.item_id) ?? 0) + item.points)
  const advanced = ok('advance_week', { state })
  const actual = new Map()
  for (const work of advanced.report.works) {
    if (work.work_id !== 'work_preview') continue
    for (const item of work.items) actual.set(item.item_id, (actual.get(item.item_id) ?? 0) + item.points)
  }
  for (const [itemId, points] of expected) {
    assert.equal(actual.get(itemId) ?? 0, points, `预览与结算点数不一致：${itemId}`)
  }
})

test('#171 下周安排预览：完成本集同岗后优先跨集同岗，并标注原因', () => {
  let state = ok('initialize', { seed: 7 }).state
  // 双集夹具：脚本无前置依赖，避免被公共制作锁住。
  const two = { ...tiny, id: 'test_tiny_two', episode_count: 2 }
  state = ok('instantiate_work', { state, blueprint: two, work_id: 'work_flow', duration_weeks: 40 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_flow' }).state
  // INV-11 要求 last_participation 指向上周或 null，先推进一周再构造。
  state = ok('advance_week', { state }).state
  const work = state.works.find((entry) => entry.id === 'work_flow')
  // 公共制作与第 1 集脚本都收尾，让候选从「第 2 集同岗」开始。
  const common = work.common.items[0]
  common.work_done = common.work_total
  const firstEpisodeScript = work.episodes[0].stages[0].items.find((item) => item.key === 'script')
  assert.ok(firstEpisodeScript, '首集应有脚本工作项')
  firstEpisodeScript.work_done = firstEpisodeScript.work_total
  const firstAssigned = state.staff
    .filter((entry) => entry.assignment_work_id === 'work_flow')
    .sort((a, b) => a.id.localeCompare(b.id))[0]
  assert.ok(firstAssigned, '项目应有在册员工')
  firstAssigned.last_participation = {
    work_id: 'work_flow', item_id: firstEpisodeScript.id, week: state.company.week - 1,
  }
  assert.deepEqual(ok('validate_state', { state }), { valid: true })
  const preview = ok('preview_next_week', { state })
  const line = preview.works.find((entry) => entry.work_id === 'work_flow')
  assert.ok(line, '应包含在制项目')
  const next = line.assignments.find((item) => item.episode_index === 2 && item.item_key === 'script')
  assert.ok(next, '第 2 集同岗应出现在下周安排中')
  assert.equal(next.reason, '跨集同岗')
  assert.equal(next.priority, '未达门槛')
})

test('#171 产能缺口预览：沿用结算缺口口径、只读且不伪造外包', () => {
  let state = ok('initialize', { seed: 7 }).state
  // 把唯一可外包工作项放大到 400 点、周期压到 2 周：本周剩余 1 周，需求远高于单人周产能。
  const gapBlueprint = structuredClone(tiny)
  gapBlueprint.id = 'test_tiny_gap'
  gapBlueprint.episode[2].work_total = 400
  state = ok('instantiate_work', { state, blueprint: gapBlueprint, work_id: 'work_gap', duration_weeks: 2 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_gap' }).state
  state = ok('set_work_plan', { state, work_id: 'work_gap', plan: { outsourcing: 'gap_fill' } }).state
  const work = state.works.find((entry) => entry.id === 'work_gap')
  for (const item of work.common.items) item.work_done = item.work_total
  for (const stage of work.episodes[0].stages) {
    if (stage.key !== 'content_design' && stage.key !== 'storyboard_key_animation') continue
    for (const item of stage.items) item.work_done = item.work_total
  }
  assert.deepEqual(ok('validate_state', { state }), { valid: true })

  const before = ok('hash_state', { state }).hash
  const preview = ok('preview_next_week', { state })
  assert.equal(ok('hash_state', { state }).hash, before, '预览不得修改状态')
  const line = preview.works.find((entry) => entry.work_id === 'work_gap')
  assert.ok(line, '应包含在制项目')
  const outsourcing = line.outsourcing
  assert.equal(outsourcing.strategy, 'gap_fill')
  assert.equal(outsourcing.staffed, true)
  assert.equal(outsourcing.remaining_weeks, 1)
  assert.equal(outsourcing.items.length, 1, '只有一个可外包工作项候选')
  const item = outsourcing.items[0]
  assert.equal(item.item_key, 'inbetween')
  assert.equal(item.remaining, 400)
  assert.equal(item.demand_per_week, 400, '剩余 1 周时周需求等于剩余量')
  assert.ok(item.gap > 0, '单人周产能不足以覆盖需求')
  assert.equal(item.gap, Math.max(0, item.demand_per_week - item.inhouse_points - item.committed_per_week))
  assert.equal(outsourcing.gap_total, item.gap)

  // 未启用外包时核心不会自动外购：items 必须为空，不能用缺口暗示会签约。
  const off = ok('set_work_plan', { state, work_id: 'work_gap', plan: { outsourcing: 'none' } }).state
  const offPreview = ok('preview_next_week', { state: off })
  const offLine = offPreview.works.find((entry) => entry.work_id === 'work_gap')
  assert.equal(offLine.outsourcing.strategy, 'none')
  assert.equal(offLine.outsourcing.gap_total, 0)
  assert.deepEqual(offLine.outsourcing.items, [])

  // 与周结算对照：实际签约只会因资金/供应商产能而少于预览计划量，不能超过。
  const advanced = ok('advance_week', { state })
  const signed = advanced.report.outsourcing_plan.reduce((total, plan) => total + plan.work_total, 0)
  assert.ok(signed <= outsourcing.gap_total, `签约量 ${signed} 不应超过预览缺口 ${outsourcing.gap_total}`)
})

// ---- #171 §11.2/§11.3：工作项级人工指派、自动流转开关与玩家侧撤回命令（M0 §5 命令 26/27） ----

function staffControlFixture(workId) {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: workId, duration_weeks: 26 }).state
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: workId }).state
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: workId }).state
  return state
}

function unlockedItems(state, workId) {
  const items = allItems(state, workId)
  const delivered = (id) => {
    const item = items.find((entry) => entry.id === id)
    return Boolean(item && item.work_done >= item.work_total)
  }
  return items.filter((item) => item.work_done < item.work_total && item.deps.every(delivered))
}

test('#171 工作项级人工指派：压过自动流转默认顺序，只改计划态并与结算同源', () => {
  const state = staffControlFixture('work_pin')
  const baseline = ok('preview_next_week', { state }).works.find((entry) => entry.work_id === 'work_pin')
  const autoRow = baseline.assignments.find((row) => row.staff_id === 'staff_ka')
  assert.ok(autoRow, '自动流转应给在册员工排到工作')
  assert.equal(autoRow.locked, false)
  const alternative = unlockedItems(state, 'work_pin').find((item) => item.id !== autoRow.item_id)
  assert.ok(alternative, '夹具需要第二个本周可分配的工作项')

  const pinned = ok('assign_work_item', { state, staff_id: 'staff_ka', item_id: alternative.id })
  assert.equal(pinned.work_id, 'work_pin')
  assert.equal(pinned.item_key, alternative.key)
  assert.equal(pinned.auto_flow, true, '指派回执必须回显当前自动流转开关')
  const pinnedWork = pinned.state.works.find((entry) => entry.id === 'work_pin')
  assert.deepEqual(pinnedWork.plan.item_locks, [{ staff_id: 'staff_ka', item_id: alternative.id }])
  const target = findItem(pinned.state, 'work_pin', alternative.id)
  assert.equal(target.work_done, 0, '指派只写计划态，不得提前推进工作量')
  assert.deepEqual(target.contributors, [], '指派不得提前写入贡献者')

  const line = ok('preview_next_week', { state: pinned.state }).works.find((entry) => entry.work_id === 'work_pin')
  assert.equal(line.auto_flow, true)
  assert.deepEqual(line.item_locks, [{ staff_id: 'staff_ka', item_id: alternative.id, item_key: alternative.key }])
  const row = line.assignments.find((entry) => entry.staff_id === 'staff_ka')
  assert.equal(row.item_id, alternative.id, '人工指派必须压过默认排序')
  assert.equal(row.locked, true)
  assert.equal(row.reason, '人工指派')

  const advanced = ok('advance_week', { state: pinned.state })
  const settled = advanced.report.works.find((entry) => entry.work_id === 'work_pin')
  const points = settled.items.filter((item) => item.item_id === alternative.id)
    .reduce((total, item) => total + item.points, 0)
  assert.equal(points, row.points, '预览点数必须与实际结算一致')
  assert.deepEqual(advanced.state.works.find((entry) => entry.id === 'work_pin').plan.item_locks,
    [{ staff_id: 'staff_ka', item_id: alternative.id }], '指派锁是常驻计划，周结算不静默清除')
  assert.deepEqual(ok('validate_state', { state: advanced.state }), { valid: true })
})

test('#171 关闭自动流转：只投人工指派的工作项，未指派员工本周闲置但工资照结', () => {
  const base = staffControlFixture('work_manual')
  const defaults = base.works.find((entry) => entry.id === 'work_manual').plan
  // 顺手关掉自动外购，让「没有指派就没有社内产出」这条边界可单独观测。
  const off = ok('set_work_plan', {
    state: base, work_id: 'work_manual', plan: { auto_flow: false, outsourcing: 'none' }
  }).state
  const offWork = off.works.find((entry) => entry.id === 'work_manual')
  assert.equal(offWork.plan.auto_flow, false)
  assert.equal(offWork.plan.intensity, defaults.intensity, 'set_work_plan 是 patch，不得清空其余计划字段')
  assert.equal(offWork.plan.focus, defaults.focus)
  assert.equal(offWork.plan.overtime, defaults.overtime)
  assert.deepEqual(offWork.plan.target, defaults.target)
  assert.deepEqual(offWork.plan.item_locks, [], '关开关不得伪造指派锁')

  const emptyLine = ok('preview_next_week', { state: off }).works.find((entry) => entry.work_id === 'work_manual')
  assert.equal(emptyLine.auto_flow, false)
  assert.deepEqual(emptyLine.assignments, [], '关闭自动流转且无指派时不得排到任何工作')

  const idle = ok('advance_week', { state: off })
  const idleWork = idle.report.works.find((entry) => entry.work_id === 'work_manual')
  assert.ok(idleWork, '在制项目即使零投入也要出现在周回执里')
  assert.equal(idleWork.total_points, 0, '未指派的员工本周不产出')
  assert.deepEqual(idleWork.items, [])
  assert.ok(idle.report.funds.costs.salary > 0, '本周闲置仍照结核心周薪')
  assert.equal(idle.state.staff.filter((entry) => entry.assignment_work_id === 'work_manual').length, 2,
    '关闭自动流转只影响本周投放，不得把员工踢出项目')

  const first = unlockedItems(off, 'work_manual')[0]
  assert.ok(first, '仍有本周可指派的工作项')
  const locked = ok('assign_work_item', { state: off, staff_id: 'staff_ka', item_id: first.id }).state
  const lockedLine = ok('preview_next_week', { state: locked }).works.find((entry) => entry.work_id === 'work_manual')
  assert.equal(lockedLine.auto_flow, false)
  assert.equal(lockedLine.assignments.length, 1, '关闭自动流转后只有被指派的那名员工投入')
  assert.equal(lockedLine.assignments[0].staff_id, 'staff_ka')
  assert.equal(lockedLine.assignments[0].item_id, first.id)
  assert.equal(lockedLine.assignments[0].reason, '人工指派')
  assert.ok(lockedLine.assignments[0].points > 0)
})

test('#171 assign_work_item 守卫：非法请求逐条拒绝且不携带状态，取消指派幂等且只留一条锁', () => {
  const state = staffControlFixture('work_guard')
  const open = unlockedItems(state, 'work_guard')
  const target = open[0]
  const idleMember = state.staff.find((entry) => entry.employment === 'core' && !entry.assignment_work_id)
  assert.ok(idleMember, '夹具应有未归属项目的核心员工')
  const blocked = allItems(state, 'work_guard')
    .find((item) => item.deps.length > 0 && !open.some((entry) => entry.id === item.id))
  assert.ok(blocked, '夹具应有依赖未交付的工作项')

  const expectError = (payload, code, message) => {
    const result = call('assign_work_item', { state, ...payload })
    assert.equal(result.error?.code, code, `期望 ${code}：${JSON.stringify(result.error)}`)
    assert.match(result.error.message, message)
    assert.ok(!('state' in result), '失败信封不得携带状态')
  }
  expectError({ item_id: target.id, staff_id: 'staff_ghost' }, 'NOT_FOUND', /员工不存在/)
  expectError({ staff_id: idleMember.id }, 'INVALID_INPUT', /item_id 必填/)
  expectError({ staff_id: idleMember.id, item_id: target.id }, 'INVALID_PHASE', /尚未归属项目/)
  expectError({ staff_id: 'staff_ka', item_id: '' }, 'INVALID_INPUT', /不能为空字符串/)
  expectError({ staff_id: 'staff_ka', item_id: 42 }, 'INVALID_INPUT', /字符串或 null/)
  expectError({ staff_id: 'staff_ka', item_id: 'work_other.common.series_comp' }, 'NOT_FOUND', /不属于该员工当前项目/)
  expectError({ staff_id: 'staff_ka', item_id: blocked.id }, 'INVALID_PHASE', /尚不可分配/)

  const done = structuredClone(state)
  const doneItem = findItem(done, 'work_guard', target.id)
  doneItem.work_done = doneItem.work_total
  const completed = call('assign_work_item', { state: done, staff_id: 'staff_ka', item_id: target.id })
  assert.equal(completed.error?.code, 'INVALID_PHASE')
  assert.match(completed.error.message, /已完成/)

  const second = open.find((item) => item.id !== target.id)
  const relock = ok('assign_work_item', { state: ok('assign_work_item', {
    state, staff_id: 'staff_ka', item_id: target.id
  }).state, staff_id: 'staff_ka', item_id: second.id })
  assert.deepEqual(relock.state.works.find((entry) => entry.id === 'work_guard').plan.item_locks,
    [{ staff_id: 'staff_ka', item_id: second.id }], '每名员工同一项目只能留一条锁')

  const cleared = ok('assign_work_item', { state: relock.state, staff_id: 'staff_ka', item_id: null })
  assert.deepEqual(cleared.state.works.find((entry) => entry.id === 'work_guard').plan.item_locks, [])
  assert.equal(cleared.item_id, null)
  const again = ok('assign_work_item', { state: cleared.state, staff_id: 'staff_ka', item_id: null })
  assert.deepEqual(again.state.works.find((entry) => entry.id === 'work_guard').plan.item_locks, [],
    '取消指派必须幂等')
})

test('#171 玩家侧撤回命令：本周仍结算，周结算后进入公司空闲池且同一作品最多一次', () => {
  const state = staffControlFixture('work_release_cmd')
  const supervisorId = state.works.find((entry) => entry.id === 'work_release_cmd').supervisor_staff_id
  assert.ok(supervisorId, '在制项目应有在任监督')
  const idleMember = state.staff.find((entry) => entry.employment === 'core' && !entry.assignment_work_id)
  assert.ok(idleMember, '夹具应有未归属项目的核心员工')
  const member = (snapshot, id) => snapshot.staff.find((entry) => entry.id === id)

  const busy = call('request_release', { state, staff_id: 'staff_ka' })
  assert.equal(busy.error?.code, 'INVALID_PHASE', '本周仍能排到工作时不得撤回')
  assert.match(busy.error.message, /仍有有效工作/)
  assert.equal(call('request_release', { state, staff_id: supervisorId }).error?.code, 'INVALID_PHASE')
  assert.match(call('request_release', { state, staff_id: supervisorId }).error.message, /在任监督/)
  assert.match(call('request_release', { state, staff_id: idleMember.id }).error.message, /不在任何项目上/)
  assert.equal(call('request_release', { state, staff_id: 'staff_ka', extra: 1 }).error?.code, 'INVALID_INPUT')

  // 关掉自动流转让 staff_ka 本周真的排不到工作，才符合 §11.3 的撤回前提。
  const quiet = ok('set_work_plan', { state, work_id: 'work_release_cmd', plan: { auto_flow: false } }).state
  const released = ok('request_release', { state: quiet, staff_id: 'staff_ka' })
  assert.equal(released.work_id, 'work_release_cmd')
  assert.equal(released.release_after_week, quiet.company.week)
  assert.ok(released.message.length > 0, '回执要给出玩家可读说明')
  assert.equal(member(released.state, 'staff_ka').release_after_week, quiet.company.week)
  assert.equal(member(released.state, 'staff_ka').assignment_work_id, 'work_release_cmd',
    '§11.3：撤回登记当周不得提前清空归属')
  assert.deepEqual(released.state.works.find((entry) => entry.id === 'work_release_cmd').released_staff_ids, [])
  assert.match(call('request_release', { state: released.state, staff_id: 'staff_ka' }).error.message,
    /已经登记撤回计划/)

  const settled = ok('advance_week', { state: released.state })
  assert.equal(member(settled.state, 'staff_ka').release_after_week, null, '撤回计划应在周末消费')
  assert.equal(member(settled.state, 'staff_ka').assignment_work_id, null, '周结算后进入公司空闲池')
  assert.deepEqual(settled.state.works.find((entry) => entry.id === 'work_release_cmd').released_staff_ids,
    ['staff_ka'], '同一作品撤回上限要落到作品台账')
  assert.ok(settled.report.funds.costs.salary > 0, '撤回当周仍照结工资')
  assert.deepEqual(ok('validate_state', { state: settled.state }), { valid: true })

  const rejoined = ok('assign_staff', { state: settled.state, staff_id: 'staff_ka', work_id: 'work_release_cmd' })
  assert.equal(member(rejoined.state, 'staff_ka').assignment_work_id, 'work_release_cmd')
  const secondWeek = ok('advance_week', { state: rejoined.state })
  const rejected = call('request_release', { state: secondWeek.state, staff_id: 'staff_ka' })
  assert.equal(rejected.error?.code, 'INVALID_PHASE')
  assert.match(rejected.error.message, /已撤回过一次/, '重新加入同一作品不重置撤回次数')
})

test('#171 指派锁与撤回台账的存档边界：缺省补默认，畸形键 fail-closed', () => {
  const state = staffControlFixture('work_legacy')
  const locked = ok('assign_work_item', {
    state, staff_id: 'staff_ka', item_id: unlockedItems(state, 'work_legacy')[0].id
  }).state

  const legacy = structuredClone(locked)
  delete legacy.works[0].plan.auto_flow
  delete legacy.works[0].plan.item_locks
  delete legacy.works[0].released_staff_ids
  assert.deepEqual(ok('validate_state', { state: legacy }), { valid: true }, '旧 v4 存档缺省必须仍可读')
  const restored = ok('advance_week', { state: legacy })
  assert.equal(restored.state.works[0].plan.auto_flow, true, '缺省按自动流转开启解释')
  assert.deepEqual(restored.state.works[0].plan.item_locks, [])
  assert.deepEqual(restored.state.works[0].released_staff_ids, [])
  const legacyLine = ok('preview_next_week', { state: restored.state }).works
    .find((entry) => entry.work_id === 'work_legacy')
  assert.ok(legacyLine.assignments.length > 0, '缺省存档的自动流转仍要排到工作')

  const expectStateRejected = (mutate, message) => {
    const broken = structuredClone(locked)
    mutate(broken)
    const result = call('validate_state', { state: broken })
    assert.equal(result.error?.code, 'INVALID_STATE', `期望拒绝：${JSON.stringify(result)}`)
    assert.match(result.error.message, message)
  }
  expectStateRejected((draft) => { draft.works[0].plan.item_locks = [
    { staff_id: 'staff_ka', item_id: 'work_legacy.common.series_comp' },
    { staff_id: 'staff_ka', item_id: 'work_legacy.common.series_comp' }
  ] }, /同一员工不能有两条人工指派/)
  expectStateRejected((draft) => { draft.works[0].plan.item_locks = [{ staff_id: '', item_id: 'x' }] },
    /不能有空 id/)
  expectStateRejected((draft) => { draft.works[0].plan.item_locks = [
    { staff_id: 'staff_ghost', item_id: 'work_legacy.common.series_comp' }] }, /指向不存在的员工/)
  expectStateRejected((draft) => { draft.works[0].plan.item_locks = [
    { staff_id: 'staff_ka', item_id: 'work_other.common.series_comp' }] }, /非本项目工作项/)
  expectStateRejected((draft) => { draft.works[0].released_staff_ids = [''] }, /released_staff_ids 不能为空 id/)
  assert.equal(call('set_work_plan', { state, work_id: 'work_legacy', plan: { auto_flow: 'no' } }).error?.code,
    'INVALID_INPUT')
  assert.equal(call('set_work_plan', { state, work_id: 'work_legacy', plan: { auto_flow: 1 } }).error?.code,
    'INVALID_INPUT')
})

// §10.3 / §11.1 第 3 档夹具：整片做完、社内账本按 10 分稀释记账，只等玩家主动交付。
function polishFixture(workId) {
  const state = staffControlFixture(workId)
  // 夹具把全部完结项挂给 staff_ka（作画），企划类项要能被修复就得有企划能力。
  const polisher = state.staff.find((entry) => entry.id === 'staff_ka')
  polisher.abilities.planning = 72
  polisher.potential.planning = 88
  for (const item of allItems(state, workId)) {
    item.work_done = item.work_total
    item.contributors = ['staff_ka']
    item.in_house_points = item.work_total
    item.in_house_ability_centi_sum = item.work_total * 1000
  }
  assert.deepEqual(ok('validate_state', { state }), { valid: true }, '打磨夹具必须合法')
  return state
}

test('#171 专项打磨开关：剩余产能转为打磨，预览与结算同源且撤回前提随之改变', () => {
  const state = polishFixture('work_polish')
  const off = ok('preview_next_week', { state }).works.find((entry) => entry.work_id === 'work_polish')
  assert.equal(off.polish, false, '旧档缺省必须关闭打磨')
  assert.deepEqual(off.assignments, [], '关闭打磨时做完本职的员工本周不产出')
  assert.deepEqual(off.releasable.map((entry) => entry.staff_id), ['staff_ka'],
    '未开启打磨要落到「本职已完结，可申请撤回」名单（在任监督另算）')
  assert.equal(call('request_release', { state, staff_id: 'staff_ka' }).error, undefined,
    '未开启打磨时玩家可以撤回')

  const on = ok('set_work_plan', { state, work_id: 'work_polish', plan: { polish: true } }).state
  assert.equal(on.works.find((entry) => entry.id === 'work_polish').plan.polish, true)
  const line = ok('preview_next_week', { state: on }).works.find((entry) => entry.work_id === 'work_polish')
  assert.equal(line.polish, true)
  const rows = line.assignments.filter((row) => row.polish)
  assert.ok(rows.length > 0, '抛光 rows=' + JSON.stringify(line.assignments.map((r) => [r.staff_id, r.points, r.polish])))
  assert.ok(rows.every((row) => row.reason === '专项打磨' && row.points > 0), JSON.stringify(rows))
  for (const row of rows) {
    assert.equal(row.polish_preview.points, row.points)
    assert.ok([800, 1000].includes(row.polish_preview.eligibility_permille), JSON.stringify(row))
    assert.ok(row.polish_preview.recovery_milli > 0, `稀释账本应先得到修复：${JSON.stringify(row)}`)
    assert.equal(row.polish_preview.uplift_milli, 0, '基准线未补齐前不得产生拔高')
  }
  assert.deepEqual(line.releasable.filter((entry) => rows.some((row) => row.staff_id === entry.staff_id)), [],
    '本周有打磨安排的员工不再标待撤回')
  const blocked = call('request_release', { state: on, staff_id: 'staff_ka' })
  assert.equal(blocked.error?.code, 'INVALID_PHASE')
  assert.match(blocked.error.message, /仍有有效工作/, '§11.3：有效打磨安排不算空闲')

  // 预览只读：同一状态重复预览哈希稳定。
  const before = ok('hash_state', { state: on }).hash
  ok('preview_next_week', { state: on })
  assert.equal(ok('hash_state', { state: on }).hash, before, '预览不得写入状态')

  const advanced = ok('advance_week', { state: on })
  const settled = advanced.state
  let points = 0
  let recovery = 0
  for (const item of allItems(settled, 'work_polish')) {
    assert.equal(item.work_done, item.work_total, '打磨不得改完成度')
    assert.ok(item.polish_work_done >= 0 && item.polish_weeks >= 0)
    assert.ok(item.polish_recovery_milli >= 0)
    assert.equal(item.polish_uplift_weeks, 0, '补齐基准线的周内不应开始拔高')
    assert.equal(item.polish_quality_milli, 0, JSON.stringify(item))
    points += item.polish_work_done
    recovery += item.polish_recovery_milli
  }
  assert.ok(points > 0 && recovery > 0, JSON.stringify(allItems(settled, 'work_polish').map((i) => i.polish_work_done)))
  const previewPoints = rows.reduce((total, row) => total + row.points, 0)
  assert.equal(points, previewPoints, '预览的打磨点数必须与结算一致')

  const reported = advanced.report.works.find((entry) => entry.work_id === 'work_polish')
  const polishRows = reported.items.filter((item) => item.polish !== undefined)
  assert.ok(polishRows.length > 0, '周回执要给出打磨明细')
  assert.ok(polishRows.every((item) => item.points === 0), '打磨点数不得混进完成度产出')
  assert.equal(polishRows.reduce((total, item) => total + item.polish.points, 0), points)
  for (const item of polishRows) {
    assert.equal(item.polish.staff.length, item.polish.staff.filter((entry, index, all) =>
      all.findIndex((other) => other.staff_id === entry.staff_id) === index).length, '同一员工一周只记一条')
  }

  const booked = advanced.state.finance.entries.filter((entry) => entry.id.endsWith('.polish'))
  assert.equal(booked.length, 1, '专项打磨每周一条可归因支出')
  assert.equal(booked[0].category, 'production')
  assert.equal(booked[0].work_id, 'work_polish')
  assert.ok(booked[0].amount < 0)
  assert.ok(advanced.report.funds.costs.production > 0)
  assert.deepEqual(ok('validate_state', { state: advanced.state }), { valid: true })
  const staffKa = advanced.state.staff.find((entry) => entry.id === 'staff_ka')
  assert.ok(staffKa.fatigue > state.staff.find((entry) => entry.id === 'staff_ka').fatigue,
    '真实额外工时要计入疲劳')

  // 关掉开关后回到待撤回名单，历史账本保留。
  const stopped = ok('set_work_plan', { state: advanced.state, work_id: 'work_polish', plan: { polish: false } }).state
  const stoppedLine = ok('preview_next_week', { state: stopped }).works
    .find((entry) => entry.work_id === 'work_polish')
  assert.deepEqual(stoppedLine.assignments, [])
  assert.ok(stoppedLine.releasable.some((entry) => entry.staff_id === 'staff_ka'))
  assert.ok(allItems(stopped, 'work_polish').some((item) => item.polish_work_done > 0), '打磨历史不得被关开关抹掉')
})

test('#171 专项打磨上界：修复不超过主责基准线、拔高封顶 +5 分、多周仍稳定', () => {
  let state = polishFixture('work_cap')
  state = ok('set_work_plan', { state, work_id: 'work_cap', plan: { polish: true } }).state
  // 16 周只出不进，先把开局资金加厚并同步余额恒等式，避免测到中途破产。
  state.finance.opening_funds += 2_000_000_000
  state.finance.balance = financeLedgerBalance(state)
  assert.deepEqual(ok('validate_state', { state }), { valid: true })
  const totals = new Map()
  let uplift = null
  // #232 之后开局资金与事件触发窗口变化，本夹具的 16 周里会出现 pending 事件；
  // 按 §14.1 先查看再处理，否则 advance_week 会被未查看事件守卫拦下（与 7783 同一剧本）。
  const drainEvents = (value) => {
    let current = value
    for (const pending of [...current.events.pending]) {
      if (!pending.viewed) {
        current = ok('view_event', { state: current, work_id: pending.work_id, event_id: pending.event_id }).state
      }
      const live = current.events.pending.find((event) =>
        event.work_id === pending.work_id && event.event_id === pending.event_id)
      if (!live) continue
      const option = [...live.options]
        .filter((entry) => entry.cost <= current.finance.balance)
        .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0]
      if (!option) continue
      current = ok('resolve_event', {
        state: current, work_id: live.work_id, event_id: live.event_id, option_id: option.id,
      }).state
    }
    return current
  }
  for (let week = 0; week < 16 && !uplift; week += 1) {
    state = drainEvents(state)
    const advanced = ok('advance_week', { state })
    state = advanced.state
    for (const item of allItems(state, 'work_cap')) {
      assert.ok(item.polish_recovery_milli >= 0, JSON.stringify(item))
      assert.ok(item.polish_quality_milli >= 0 && item.polish_quality_milli <= 5000,
        `单项拔高必须封顶 +5 分：${JSON.stringify(item)}`)
      assert.ok(item.polish_uplift_weeks <= item.polish_weeks, JSON.stringify(item))
      assert.equal(item.work_done, item.work_total, '打磨不得改完成度')
      const total = item.polish_recovery_milli + item.polish_quality_milli
      assert.ok(total >= (totals.get(item.id) ?? 0), `打磨收益不得倒退：${item.id}`)
      totals.set(item.id, total)
      if (item.polish_uplift_weeks >= 1 && item.polish_quality_milli < 5000) uplift = item.id
    }
    assert.deepEqual(ok('validate_state', { state }), { valid: true }, `第 ${week} 周终态必须合法`)
  }
  assert.ok(uplift, '16 周内应出现基准线以上的拔高')
  const baseline = findItem(state, 'work_cap', uplift).polish_recovery_milli
  const ceiling = baseline + 5000

  // 把拔高额度只留 1‰，下一周必须精确补到 +5 分封顶且不越界。
  const seeded = drainEvents(structuredClone(state))
  findItem(seeded, 'work_cap', uplift).polish_quality_milli = 4999
  const next = ok('advance_week', { state: seeded }).state
  const after = findItem(next, 'work_cap', uplift)
  assert.ok(after.polish_quality_milli <= 5000, JSON.stringify(after))
  assert.ok(after.polish_recovery_milli <= baseline + 5000, '修复总量不得越过主责基准线加拔高封顶')
  assert.equal(after.polish_recovery_milli + after.polish_quality_milli <= ceiling, true)
  assert.deepEqual(ok('validate_state', { state: next }), { valid: true })
})

test('#171 打磨与交接命令的存档边界与畸形输入', () => {
  const state = polishFixture('work_edges')
  const legacy = structuredClone(state)
  delete legacy.works[0].plan.polish
  for (const item of allItems(legacy, 'work_edges')) {
    delete item.polish_recovery_milli
    delete item.polish_uplift_weeks
    delete item.polish_quality_milli
  }
  assert.deepEqual(ok('validate_state', { state: legacy }), { valid: true }, '旧 v4 存档缺省必须仍可读')
  const restored = ok('advance_week', { state: legacy })
  assert.equal(restored.state.works[0].plan.polish, false, '缺省按关闭打磨解释')
  for (const item of allItems(restored.state, 'work_edges')) {
    assert.equal(item.polish_recovery_milli, 0)
    assert.equal(item.polish_uplift_weeks, 0)
    assert.equal(item.polish_quality_milli, 0)
  }

  const expectStateRejected = (mutate, message) => {
    const broken = structuredClone(state)
    mutate(broken)
    const result = call('validate_state', { state: broken })
    assert.equal(result.error?.code, 'INVALID_STATE', `期望拒绝：${JSON.stringify(result)}`)
    assert.match(result.error.message, message)
  }
  expectStateRejected((draft) => { draft.works[0].common.items[0].polish_recovery_milli = -1 }, /不能为负/)
  expectStateRejected((draft) => { draft.works[0].common.items[0].polish_quality_milli = 5001 }, /\+5 上限/)
  expectStateRejected((draft) => {
    draft.works[0].common.items[0].polish_weeks = 1
    draft.works[0].common.items[0].polish_uplift_weeks = 2
  }, /polish_uplift_weeks/)
  const openItem = structuredClone(state)
  const opened = allItems(openItem, 'work_edges')[0]
  opened.work_done = 1
  opened.polish_weeks = 1
  assert.equal(call('validate_state', { state: openItem }).error?.code, 'INVALID_STATE')
  assert.match(call('validate_state', { state: openItem }).error.message, /未完成工作项的 polish/)

  assert.equal(call('validate_state', {
    state: { ...structuredClone(state), works: [{ ...structuredClone(state).works[0], common: {
      id: 'work_edges.common', items: [{ ...allItems(state, 'work_edges')[0], polish_quality_milli: 'high' }] } }] }
  }).error?.code, 'INVALID_INPUT')
  assert.equal(call('set_work_plan', { state, work_id: 'work_edges', plan: { polish: 'yes' } }).error?.code,
    'INVALID_INPUT')
  assert.equal(call('set_work_plan', { state, work_id: 'work_edges', plan: { polish: 1 } }).error?.code,
    'INVALID_INPUT')
})

test('#171 监督交接命令 28：原子交接后旧监督才可撤回，资格与归属守卫 fail-closed', () => {
  const base = polishFixture('work_handover')
  const supervisorId = base.works.find((entry) => entry.id === 'work_handover').supervisor_staff_id
  assert.ok(supervisorId)
  const source = base.staff.find((entry) => entry.id === supervisorId)
  assert.ok(source)
  const state = structuredClone(base)
  state.staff.push({ ...structuredClone(source), id: 'staff_pm', name: '替补监督',
    assignment_work_id: null, last_participation: null, release_after_week: null })
  assert.deepEqual(ok('validate_state', { state }), { valid: true }, '夹具替补监督必须合法')

  const blocked = call('request_release', { state, staff_id: supervisorId })
  assert.equal(blocked.error?.code, 'INVALID_PHASE')
  assert.match(blocked.error.message, /替补交接/)

  const handed = ok('appoint_supervisor', { state, work_id: 'work_handover', staff_id: 'staff_pm' })
  assert.equal(handed.work_id, 'work_handover')
  assert.equal(handed.staff_id, 'staff_pm')
  assert.equal(handed.previous_supervisor_staff_id, supervisorId)
  assert.ok(handed.message.length > 0)
  const after = handed.state
  const work = after.works.find((entry) => entry.id === 'work_handover')
  assert.equal(work.supervisor_staff_id, 'staff_pm')
  assert.equal(after.staff.find((entry) => entry.id === 'staff_pm').assignment_work_id, 'work_handover',
    'INV-27：监督岗与单项目归属必须同时落定')
  assert.equal(after.staff.find((entry) => entry.id === supervisorId).assignment_work_id, 'work_handover',
    '交接不得把旧监督踢出项目')
  assert.deepEqual(after.finance, state.finance, '交接命令不动账')
  assert.deepEqual(ok('validate_state', { state: after }), { valid: true })

  // 交接后旧监督降为普通成员，本周无有效工作即可撤回；新监督重新受"不能撤空"保护。
  assert.equal(call('request_release', { state: after, staff_id: supervisorId }).error, undefined)
  const guard = call('request_release', { state: after, staff_id: 'staff_pm' })
  assert.equal(guard.error?.code, 'INVALID_PHASE')
  assert.match(guard.error.message, /替补交接/)

  const expectRejected = (payload, code, message) => {
    const result = call('appoint_supervisor', { state, ...payload })
    assert.equal(result.error?.code, code, `期望 ${code}：${JSON.stringify(result.error)}`)
    if (message) assert.match(result.error.message, message)
    assert.ok(!('state' in result), '失败信封不得携带状态')
  }
  expectRejected({ work_id: 'work_handover', staff_id: supervisorId }, 'INVALID_PHASE', /已是本项目监督/)
  expectRejected({ work_id: 'work_handover', staff_id: 'staff_ka' }, 'INVALID_PHASE', /监督职业通道/)
  expectRejected({ work_id: 'work_handover', staff_id: 'staff_ghost' }, 'NOT_FOUND', null)
  expectRejected({ work_id: 'work_ghost', staff_id: 'staff_pm' }, 'NOT_FOUND', null)
  expectRejected({ work_id: 'work_handover', staff_id: 7 }, 'INVALID_INPUT', null)
  expectRejected({ work_id: 'work_handover', staff_id: 'staff_pm', extra: 1 }, 'INVALID_INPUT', null)

  // 跨项目借调：替补已归属别的在制项目时不得挖走。
  let two = ok('instantiate_work', { state: after, blueprint: tiny, work_id: 'work_other', duration_weeks: 26 }).state
  two = ok('assign_staff', { state: two, staff_id: 'staff_pm', work_id: 'work_other' }).state
  const borrowed = call('appoint_supervisor', { state: two, work_id: 'work_handover', staff_id: 'staff_pm' })
  assert.equal(borrowed.error?.code, 'INVALID_PHASE')
  assert.match(borrowed.error.message, /归属其他项目|正在监督其他/)
})

test('#182 高规格 TV 蓝图：工作量上浮、关键项内制、可实例化且可推进', () => {
  const std = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const high = JSON.parse(readFileSync('docs/blueprints/tv_high_spec.blueprint.json', 'utf8'))
  const sum = (items) => items.reduce((total, item) => total + item.work_total, 0)
  assert.equal(high.episode_count, std.episode_count)
  assert.ok(sum(high.common) > sum(std.common), '公共工作量应上浮')
  assert.ok(sum(high.episode) > sum(std.episode), '单集工作量应上浮')
  const locked = (doc) => doc.episode.filter((item) => !item.outsourceable).map((item) => item.key).sort()
  assert.deepEqual(locked(high), std.episode.filter((item) => !item.outsourceable).map((item) => item.key)
    .concat(['key_animation', 'background']).sort())
  for (const key of ['common', 'episode']) {
    assert.equal(high[key].reduce((total, item) => total + item.quality_weight_permille, 0),
      key === 'common' ? 200 : 800, '质量权重合计应保持公共 200‰ / 单集 800‰')
  }
  const created = ok('instantiate_work', {
    state: ok('initialize', { seed: 7 }).state,
    blueprint: high, work_id: 'work_high_spec', duration_weeks: 60,
  })
  const work = created.state.works.find((entry) => entry.id === 'work_high_spec')
  const workItems = [
    ...work.common.items,
    ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)),
  ]
  assert.equal(workItems.length, 5 + std.episode.length * std.episode_count, '公共 5 项 + 单集工序项 × 集数')
  assert.equal(workItems.find((item) => item.key === 'key_animation').outsourceable, false)
  assert.equal(workItems.find((item) => item.key === 'background').outsourceable, false)
  assert.deepEqual(ok('validate_state', { state: created.state }), { valid: true })
  let state = created.state
  for (const member of state.staff) {
    state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_high_spec' }).state
  }
  const advanced = ok('advance_week', { state })
  assert.ok(advanced.report.staff.some((entry) => entry.produced > 0), '高规格蓝图应可排产推进')
  assert.deepEqual(ok('validate_state', { state: advanced.state }), { valid: true })
})


// ==================== #6：伙伴目录化与门槛解锁（B/R1） ====================

test('issue #6 B：伙伴名册来自 content/partners，与 oracle 逐字段一致且不泄漏目录字段', () => {
  const state = ok('initialize', { seed: 7 }).state
  assert.deepEqual(state.partners, initialPartners())
  assert.deepEqual(state.partners.map((partner) => partner.id),
    ['partner_tv', 'partner_stream', 'partner_pub', 'partner_music', 'partner_merch', 'partner_overseas'])
  for (const partner of state.partners) {
    assert.deepEqual(Object.keys(partner).sort(), [...PARTNER_FIELDS].sort(), 'M0:99 的 8 个权威字段不得增减')
    for (const leaked of ['unlock', 'catalog_order', 'note', 'schema_version']) {
      assert.equal(leaked in partner, false, `目录元数据 ${leaked} 不应进入 state.partners`)
    }
    assert.ok(PARTNER_TYPES.includes(partner.type), partner.id)
    assert.equal(partner.channels.length, 1, '本批目录每家单渠道（M0:99 渠道唯一）')
    assert.ok(PARTNER_CHANNELS.includes(partner.channels[0]), partner.id)
    assert.deepEqual(partner.history, [])
  }
  assert.deepEqual(state.partners.map((partner) => partner.status),
    ['known', 'known', 'known', 'unavailable', 'unavailable', 'unavailable'])
  const thresholds = state.partners.filter((p) => p.status === 'unavailable').map((p) => partnerUnlockReputation(p.id))
  assert.deepEqual(thresholds, [105, 115, 130], '[M7_TEMP] 门槛梯队')
  assert.ok(thresholds.every((value) => value > state.company.reputation), '初始声望不得直接满足门槛')
  assert.deepEqual(ok('validate_state', { state }), { valid: true })
})

test('issue #6 B：unavailable 伙伴不可进委员会，失败零变化', () => {
  const state = funded(ok('initialize', { seed: 7 }).state)
  const offer = state.market.slots.find((entry) => entry.allowed_modes.includes('committee'))
  assert.ok(offer, '种子 7 的初始市场应有委员会企划')
  assert.equal(state.partners.find((p) => p.id === 'partner_music').status, 'unavailable')

  const hashBefore = ok('hash_state', { state }).hash
  const blocked = call('start_work', {
    state, offer_id: offer.id, mode: 'committee', percent: 10,
    committee_partner_ids: ['partner_tv', 'partner_music']
  })
  assert.ok(blocked.error)
  assert.equal(blocked.error.code, 'MODE_NOT_ALLOWED')
  assert.equal('state' in blocked, false)
  assert.equal(ok('hash_state', { state }).hash, hashBefore)
})

test('issue #6 B：门槛在周结算时生效，解锁后候选与委员会成员随之可用', () => {
  // 声望 120 已越过 music(105)/merch(115) 门槛，但结算前名册不动：解锁是周结算事件，不是实时重算。
  const seeded = withReputation(funded(ok('initialize', { seed: 7 }).state), 120)
  const drafted = ok('create_custom_offer',
    { state: seeded, name: '结算前草稿', source: 'manga', scale: 'tv', style: 'normal' }).state
  assert.deepEqual(drafted.market.custom_offer.committee_candidates,
    ['partner_tv', 'partner_stream', 'partner_pub'], '未结算不得提前扩充候选')

  const before = structuredClone(seeded.partners)
  const stepped = ok('advance_week', { state: seeded }).state
  assert.deepEqual(stepped.partners, unlockPartners(before, stepped.company.reputation))
  assert.deepEqual(stepped.partners.map((p) => p.status),
    ['known', 'known', 'known', 'known', 'known', 'unavailable'], 'partner_overseas 门槛 130 仍未达')

  const reopened = ok('create_custom_offer',
    { state: stepped, name: '解锁后草稿', source: 'manga', scale: 'tv', style: 'normal' }).state
  const draft = reopened.market.custom_offer
  assert.deepEqual(draft.committee_candidates,
    ['partner_tv', 'partner_stream', 'partner_pub', 'partner_music', 'partner_merch'])
  const started = startWork({
    state: reopened, offer_id: draft.id, mode: 'committee', percent: 10,
    committee_partner_ids: ['partner_tv', 'partner_merch']
  })
  const committee = started.state.committees.find((entry) => entry.work_id === started.work_id)
  assert.deepEqual(committee.members.map((m) => m.partner_id), ['partner_merch', 'partner_tv'])
  assert.deepEqual(committee.members.map((m) => m.channel), ['merchandise', 'tv'])

  const late = started.state
  late.company.reputation = partnerUnlockReputation('partner_overseas')
  const opened = ok('advance_week', { state: late }).state
  assert.deepEqual(opened.partners, unlockPartners(late.partners, opened.company.reputation))
  assert.deepEqual(opened.partners.map((p) => p.status),
    ['known', 'known', 'known', 'known', 'known', 'known'])
  assert.deepEqual(ok('validate_state', { state: opened }), { valid: true })
})

test('issue #6 A：周结算注入竞品挤压，门槛与名册和 oracle 逐字段一致', () => {
  const seed = 42
  let state = ok('initialize', { seed }).state
  let slots = structuredClone(state.market.slots)
  let meta = { competitors: state.market.competitors, last_competition_round: state.market.last_competition_round }
  let squeezedWeeks = 0
  let comparedWeeks = 0
  for (let week = 1; week <= 16; week++) {
    const reputation = state.company.reputation
    const advanced = ok('advance_week', { state }).state
    // 破产提前返回时阶段 7 未执行，市场根本没有周步骤可比，直接收尾（既有语义，见 M2_M4 §阶段 2）
    if (advanced.company.status !== 'running') break
    const expected = weeklyMarketStep(slots, seed, week, { reputation, competition: meta })
    assert.deepEqual(advanced.market.slots, expected.slots, `week ${week} 市场槽应与 oracle 一致`)
    assert.deepEqual(advanced.market.competitors, expected.competitors, `week ${week} 竞品名册应与 oracle 一致`)
    assert.equal(advanced.market.last_competition_round, expected.last_competition_round,
      `week ${week} 竞争轮次游标应与 oracle 一致`)
    if (advanced.market.competitors.length > 0) squeezedWeeks++
    // DEC-MARKET-001：挤压之后仍至少两个企划可立即承接
    assert.ok(advanced.market.slots.filter((offer) => (offer.min_reputation ?? 0) <= reputation).length >= 2,
      `week ${week} 可承接槽位不足`)
    comparedWeeks++
    state = advanced
    slots = structuredClone(advanced.market.slots)
    meta = advanced.market
  }
  assert.ok(comparedWeeks >= 12, `可比周次过少（${comparedWeeks}），市场一致性未被有效覆盖`)
  assert.ok(squeezedWeeks >= 8, `${comparedWeeks} 周内应有多轮竞品出场，实际 ${squeezedWeeks}`)
  const raised = state.market.slots.some((offer) => (offer.min_reputation ?? 0) > 0)
  const tracked = state.market.last_competition_round > 0
  assert.ok(raised || tracked, '竞品轮次应在门槛或名册上留下痕迹')
  assert.deepEqual(ok('validate_state', { state }), { valid: true })
})

// ---- #52 多项目并行/周结算/状态隔离：场景与断言全部来自 docs/fixtures/v4_multi_project_cases.json ----
const multiProjectFixture = JSON.parse(readFileSync('docs/fixtures/v4_multi_project_cases.json', 'utf8'))

function mpPermuted(state, kind) {
  const next = structuredClone(state)
  if (kind === 'as_is') return next
  if (kind === 'works_reverse') next.works.reverse()
  else if (kind === 'staff_reverse') next.staff.reverse()
  else if (kind === 'works_sorted') next.works.sort((a, b) => a.id.localeCompare(b.id))
  else if (kind === 'staff_sorted') next.staff.sort((a, b) => a.id.localeCompare(b.id))
  else assert.fail(`未登记的顺序变体：${kind}`)
  return next
}

function mpViewPending(state) {
  // DEC-EVENT-001：只有「未查看」的 pending 事件硬阻塞推进/交付；驱动先查看，保持 pending 不被抹掉。
  let next = state
  for (const pending of next.events.pending.filter((item) => !item.viewed)) {
    next = ok('view_event', { state: next, work_id: pending.work_id, event_id: pending.event_id }).state
  }
  return next
}

function mpSteps(initial, ops, ctx) {
  let state = initial
  for (const op of ops) {
    if (op.op === 'instantiate_work') {
      assert.match(String(op.work_id), /^work_[a-z]$/, `${ctx.label}：fixture 项目 id 必须是 work_x`)
      state = ok('instantiate_work', {
        state, blueprint: tiny, work_id: op.work_id, duration_weeks: op.duration_weeks
      }).state
    } else if (op.op === 'add_idle_supervisor') {
      const staffId = op.staff_id ?? 'staff_pm'
      assert.ok(!state.staff.some((member) => member.id === staffId), `${ctx.label}：员工 id ${staffId} 重复，fixture 需为每名备用监督取唯一 id`)
      state = addIdleSupervisor(state, staffId)
    } else if (op.op === 'assign_staff') {
      state = ok('assign_staff', { state, staff_id: op.staff_id, work_id: op.work_id }).state
    } else if (op.op === 'advance_week') {
      for (let i = 0; i < op.times; i += 1) {
        const receipt = ok('advance_week', { state: mpViewPending(state) })
        state = receipt.state
        ctx.reports.push(receipt.report)
      }
    } else if (op.op === 'complete_work') {
      state = completeWork(state, op.work_id, op.quality)
    } else if (op.op === 'inject_event') {
      const next = structuredClone(state)
      next.events.pending.push(injectedEvent(op.work_id))
      state = next
    } else if (op.op === 'resolve_event') {
      state = ok('resolve_event', {
        state, work_id: op.work_id, event_id: op.event_id, option_id: op.option_id
      }).state
    } else if (op.op === 'blocked_settlement') {
      const failed = call(op.command, { state, work_id: op.work_id })
      assert.equal(failed.error?.code, op.error_code, `${ctx.label}：${op.command}(${op.work_id}) 应返回 ${op.error_code}，实际 ${JSON.stringify(failed.error)}`)
      assert.ok(String(failed.error?.message ?? '').includes(op.error_contains),
        `${ctx.label}：${op.command} 的错误说明应包含「${op.error_contains}」，实际 ${failed.error?.message}`)
      assert.equal(failed.state, undefined, `${ctx.label}：${op.command} 预检失败不得回传被改写的状态（DA §22.2 整笔回滚）`)
    } else if (op.op === 'snapshot') {
      ctx.snapshots[op.as] = structuredClone(state)
    } else if (op.op === 'deliver_work' || op.op === 'abort_work') {
      const receipt = ok(op.op, { state: mpViewPending(state), work_id: op.work_id })
      state = receipt.state
      ctx.reports.push(receipt.report)
    } else {
      assert.fail(`${ctx.label}：fixture 使用了未实现的 op：${op.op}`)
    }
  }
  return state
}

function mpRun(entry) {
  const ctx = { label: entry.id, reports: [], snapshots: {} }
  let state = ok('initialize', { seed: entry.seed }).state
  state = mpSteps(state, entry.setup, ctx)
  const split = entry.run.findIndex((op) => op.op === 'variants')
  if (split === -1) return { state: mpSteps(state, entry.run, ctx), ctx }
  state = mpSteps(state, entry.run.slice(0, split), ctx)
  const runs = entry.run[split].list.map((kind) => {
    const variantCtx = { label: `${entry.id}/${kind}`, reports: [], snapshots: ctx.snapshots }
    const final = mpSteps(mpPermuted(state, kind), entry.run.slice(split + 1), variantCtx)
    return { kind, state: final, reports: variantCtx.reports, hash: ok('hash_state', { state: final }).hash }
  })
  return { state: runs[0].state, ctx, runs }
}

function mpFingerprint(state, workId) {
  const work = state.works.find((entry) => entry.id === workId)
  assert.ok(work, `${workId} 不应从活动集合消失`)
  return {
    status: work.status,
    deadline_week: work.deadline_week ?? null,
    plan: work.plan,
    items: allItems(state, workId).map((item) => ({
      id: item.id,
      work_done: item.work_done,
      work_total: item.work_total,
      contributors: [...item.contributors].sort(),
      quality: item.quality,
      in_house_points: item.in_house_points,
      external_points: item.external_points
    }))
  }
}

function mpExpect(entry, state, ctx, runs) {
  const e = entry.expect
  const label = entry.id
  const active = new Set(state.works.map((work) => work.id))
  const assignmentOf = (staffId) => {
    const member = state.staff.find((item) => item.id === staffId)
    assert.ok(member, `${label}：员工 ${staffId} 必须在名册内`)
    return member.assignment_work_id ?? null
  }
  if (e.active_works) {
    assert.deepEqual([...active].sort(), [...e.active_works].sort(), `${label}：活动项目集合`)
  }
  if (e.archive_works !== undefined) {
    assert.equal(state.archive.works.length, e.archive_works, `${label}：Archive 追加条数`)
  }
  if (e.staff_assignment) {
    for (const [staffId, workId] of Object.entries(e.staff_assignment)) {
      assert.equal(assignmentOf(staffId), workId, `${label}：${staffId} 的唯一归属`)
    }
  }
  if (e.advanced_works) {
    for (const workId of e.advanced_works) {
      const done = allItems(state, workId).reduce((sum, item) => sum + item.work_done, 0)
      assert.ok(done > 0, `${label}：${workId} 必须有实际推进`)
    }
  }
  if (e.disjoint_contributors) {
    for (const work of state.works) {
      for (const item of allItems(state, work.id)) {
        for (const contributor of item.contributors) {
          const member = state.staff.find((item) => item.id === contributor)
          if (!member) continue
          assert.equal(member.assignment_work_id ?? null, work.id,
            `${label}：贡献者 ${contributor} 串写进 ${work.id}（归属 ${member.assignment_work_id}）`)
        }
      }
    }
  }
  if (e.contributors_absent) {
    for (const [workId, staffIds] of Object.entries(e.contributors_absent)) {
      for (const item of allItems(state, workId)) {
        for (const staffId of staffIds) {
          assert.equal(item.contributors.includes(staffId), false, `${label}：${workId} 不应保留 ${staffId} 的贡献`)
        }
      }
    }
  }
  for (const category of e.company_scoped_only ?? []) {
    for (const ledger of state.finance.entries.filter((item) => item.category === category)) {
      assert.equal(ledger.work_id, null, `${label}：${category} 必须留在公司级`)
    }
  }
  for (const [category, workIds] of Object.entries(e.project_scoped ?? {})) {
    const hits = state.finance.entries.filter((item) => item.category === category)
    assert.ok(hits.length > 0, `${label}：${category} 必须至少一条流水`)
    for (const ledger of hits) {
      assert.ok(workIds.includes(ledger.work_id), `${label}：${category} 归因越界 ${ledger.work_id}`)
    }
    for (const workId of workIds) {
      assert.ok(hits.some((ledger) => ledger.work_id === workId), `${label}：${workId} 缺少 ${category} 流水`)
    }
  }
  if (e.pending_events_works) {
    const works = [...new Set(state.events.pending.map((item) => item.work_id))].sort()
    assert.deepEqual(works, [...e.pending_events_works].sort(), `${label}：pending 事件归属`)
    for (const workId of works) {
      assert.equal(state.events.pending.filter((item) => item.work_id === workId).length, 1,
        `${label}：每项目至多一条 pending（DA §7.6）`)
    }
  }
  for (const [workId, eventIds] of Object.entries(e.pending_event_ids ?? {})) {
    const held = state.events.pending.filter((item) => item.work_id === workId).map((item) => item.event_id).sort()
    assert.deepEqual(held, [...eventIds].sort(), `${label}：${workId} 的 pending 事件必须保留（DEC-EVENT-001 不得静默丢弃）`)
  }
  if (e.unchanged_work) {
    const snapshot = ctx.snapshots[e.unchanged_work.snapshot]
    assert.ok(snapshot, `${label}：未声明 snapshot 就无法核对零扰动`)
    assert.deepEqual(mpFingerprint(state, e.unchanged_work.work_id),
      mpFingerprint(snapshot, e.unchanged_work.work_id),
      `${label}：${e.unchanged_work.work_id} 必须与处理前逐字段一致`)
  }
  if (e.no_dangling_references) {
    for (const member of state.staff) {
      if (!member.assignment_work_id) continue
      assert.ok(active.has(member.assignment_work_id), `${label}：归属悬空 ${member.id}`)
    }
    for (const pending of state.events.pending) {
      assert.ok(active.has(pending.work_id), `${label}：事件归属悬空 ${pending.event_id}`)
    }
    for (const contract of state.contracts ?? []) {
      if (!contract.work_id) continue
      assert.ok(active.has(contract.work_id), `${label}：合同归属悬空 ${contract.id}`)
    }
    for (const committee of state.committees ?? []) {
      if (committee.status !== 'open' || !committee.work_id) continue
      assert.ok(active.has(committee.work_id), `${label}：委员会仍指向已移除项目`)
    }
  }
  if (e.finance_identity) {
    assert.equal(state.finance.balance,
      state.finance.opening_funds + state.finance.entries.reduce((sum, item) => sum + item.amount, 0),
      `${label}：INV-16 现金恒等式`)
    assert.ok(state.finance.balance >= 0, `${label}：INV-25 running 余额不得为负`)
  }
  assert.deepEqual(ok('validate_state', { state }), { valid: true }, `${label}：终态必须通过全量不变式`)
  if (e.order_independent) {
    assert.ok(runs.length > 1, `${label}：顺序无关性至少需要两个变体`)
    for (const run of runs) {
      assert.equal(run.hash, runs[0].hash, `${label}：${run.kind} 状态哈希与 as_is 不一致`)
      assert.deepEqual(run.reports, runs[0].reports, `${label}：${run.kind} 周回执与 as_is 不一致`)
    }
  }
}

test('#52 多项目 fixture：真实 WASM 复现 v4_multi_project_cases', () => {
  assert.equal(multiProjectFixture.cases.length, 6, '多项目 fixture 用例数必须与测试同步')
  assert.ok(multiProjectFixture.authority.rules.some((line) => line.includes('§22.5')),
    '多项目场景表必须挂在 DA 的权威章节上')
  for (const entry of multiProjectFixture.cases) {
    const { state, ctx, runs } = mpRun(entry)
    mpExpect(entry, state, ctx, runs)
  }
})

// ---- DEC-Q10-001 整集协力打包 package_episode ----
{
  const PKG_STAGE_ORDER = ['content_design', 'storyboard_key_animation', 'animation', 'art_visual', 'photography_editing', 'sound_delivery']
  const pkgSupplier = (specialties, capacityPerWeek) => ({
    id: 'supplier_pkg', name: '综合协力大厂', specialties, capacity_per_week: capacityPerWeek,
    quality: 70, speed: 60, price_per_unit: 40, reliability: 80, unlocked_week: 0,
  })
  const pkgTargets = (episode) => {
    const out = []
    episode.stages.forEach((st, i) => {
      if (i >= 1 && i < PKG_STAGE_ORDER.length - 1) {
        for (const it of st.items) if (it.outsourceable && !it.is_gate && it.work_done < it.work_total) out.push({ id: it.id, ability: it.ability })
      }
    })
    return out
  }
  // 交付所有非目标项，确保批次外依赖已满足；目标项保持未开工。
  const pkgDeliverNonTargets = (work, targetSet) => {
    for (const it of work.common.items) if (!targetSet.has(it.id)) it.work_done = it.work_total
    for (const ep of work.episodes) for (const st of ep.stages) for (const it of st.items) if (!targetSet.has(it.id)) it.work_done = it.work_total
  }
  const pkgBase = (specialties, capacityPerWeek = 5000) => {
    const state = twoProjectsNearDeadline()
    state.contracts = []
    const work = state.works[0]
    const episode = work.episodes[0]
    const targets = pkgTargets(episode)
    const abilities = [...new Set(targets.map((t) => t.ability))]
    pkgDeliverNonTargets(work, new Set(targets.map((t) => t.id)))
    state.suppliers = [pkgSupplier(specialties ?? abilities, capacityPerWeek)]
    return { state, workId: work.id, episodeId: episode.id, targets, abilities }
  }

  test('package_episode：整集原子签约全部第 2–5 阶段可外包项，单价为逐项 normal 的 1200‰', () => {
    const { state, workId, episodeId, targets } = pkgBase()
    assert.ok(targets.length >= 1, 'fixture 应含可外包工作项')
    const res = ok('package_episode', { state, work_id: workId, episode_id: episodeId, supplier_id: 'supplier_pkg' })
    assert.equal(res.episode_id, episodeId)
    assert.equal(res.item_count, targets.length)
    assert.equal(res.contracts.length, targets.length)
    assert.ok(res.fee_total > 0)
    const signed = res.state.contracts
    assert.equal(signed.length, targets.length)
    for (const c of signed) {
      assert.equal(c.mode, 'normal')
      assert.equal(c.status, 'active')
      const expected = Math.floor(Math.floor(c.work_total * 40) * 1200 / 1000)
      assert.equal(c.fee_total, expected, `合同 ${c.item_id} 应为 normal 单价的 1200‰`)
    }
    assert.equal(res.fee_total, signed.reduce((sum, c) => sum + c.fee_total, 0))
    assert.ok(signed.reduce((sum, c) => sum + c.weekly_cap, 0) <= 5000, '共享池不超卖')
    const signedIds = new Set(signed.map((c) => c.item_id))
    for (const t of targets) assert.ok(signedIds.has(t.id))
  })

  test('package_episode：供应商专业不能覆盖全部所需工种时整体拒绝，不留任何合同', () => {
    const probe = pkgBase()
    const narrow = probe.abilities.slice(0, Math.max(0, probe.abilities.length - 1))
    const { state, workId, episodeId } = pkgBase(narrow.length ? narrow : ['coordination'])
    const before = JSON.stringify(state.contracts)
    const res = call('package_episode', { state, work_id: workId, episode_id: episodeId, supplier_id: 'supplier_pkg' })
    assert.equal(res.error?.code, 'INVALID_INPUT', `期望 INVALID_INPUT，实为 ${JSON.stringify(res).slice(0, 160)}`)
    assert.match(res.error.message, /工种|专业/)
    assert.ok(!('state' in res), '失败回执不返回新 state')
    assert.equal(JSON.stringify(state.contracts), before)
  })

  test('package_episode：供应商周产能门槛 40，不足则拒绝', () => {
    const { state, workId, episodeId } = pkgBase(undefined, 20)
    const res = call('package_episode', { state, work_id: workId, episode_id: episodeId, supplier_id: 'supplier_pkg' })
    assert.equal(res.error?.code, 'INVALID_INPUT')
    assert.match(res.error.message, /产能/)
  })

  test('package_episode：未知供应商/未知单集分别返回 NOT_FOUND', () => {
    const { state, workId, episodeId } = pkgBase()
    const badSupplier = call('package_episode', { state, work_id: workId, episode_id: episodeId, supplier_id: 'nope' })
    assert.equal(badSupplier.error?.code, 'NOT_FOUND')
    const badEpisode = call('package_episode', { state, work_id: workId, episode_id: 'nope_ep', supplier_id: 'supplier_pkg' })
    assert.equal(badEpisode.error?.code, 'NOT_FOUND')
  })

  // DEC-Q10-001：单集第 2–5 阶段可外包项的实际外包覆盖率写入归档；达 700‰ ⇒ 该集封顶 B。
  const forceExternal = (work, permille) => {
    let elig = 0
    let ext = 0
    for (const ep of work.episodes) {
      for (let s = 1; s + 1 < ep.stages.length; ++s) {
        for (const it of ep.stages[s].items) {
          if (!it.outsourceable) continue
          const e = Math.floor(it.work_total * permille / 1000)
          it.external_points = e
          it.in_house_points = it.work_total - e
          it.external_min_quality = 70
          it.external_quality_milli_sum = e * 70000
          elig += it.work_total
          ext += e
        }
      }
    }
    return { elig, ext }
  }

  test('归档标注：单集外包覆盖 ≥700‰ 记录 external_coverage_permille 且 grade_cap=B', () => {
    const state = m4Fixture()
    keepChannels(state, [])
    completeWork(state, 'work_01', 80)
    const { elig, ext } = forceExternal(state.works[0], 1000)
    assert.ok(elig > 0 && ext === elig, 'fixture 应含第 2–5 阶段可外包项且全覆盖')
    const record = ok('deliver_work', { state, work_id: 'work_01' }).state.archive.works[0]
    const capped = record.episodes.filter((e) => 'grade_cap' in e)
    assert.ok(capped.length >= 1, '全覆盖单集应产生 grade_cap')
    for (const ep of capped) {
      assert.equal(ep.grade_cap, 'B')
      assert.ok(ep.external_coverage_permille >= 700 && ep.external_coverage_permille <= 1000)
    }
  })

  test('归档标注：未外包单集仅 {id, quality}，低于阈值的覆盖只记 permille 不封顶', () => {
    const clean = m4Fixture()
    keepChannels(clean, [])
    completeWork(clean, 'work_01', 80)
    const cleanRecord = ok('deliver_work', { state: clean, work_id: 'work_01' }).state.archive.works[0]
    for (const ep of cleanRecord.episodes) {
      assert.deepEqual(Object.keys(ep).sort(), ['id', 'quality'], '未外包单集不得出现外包标注字段')
    }
    const partial = m4Fixture()
    keepChannels(partial, [])
    completeWork(partial, 'work_01', 80)
    const { elig } = forceExternal(partial.works[0], 500)
    assert.ok(elig > 0)
    const partialRecord = ok('deliver_work', { state: partial, work_id: 'work_01' }).state.archive.works[0]
    const marked = partialRecord.episodes.filter((e) => 'external_coverage_permille' in e)
    assert.ok(marked.length >= 1, '500‰ 覆盖应记录 external_coverage_permille')
    for (const ep of marked) {
      assert.equal(ep.external_coverage_permille, 500)
      assert.equal('grade_cap' in ep, false, '500‰ < 700‰ 不得封顶 B')
    }
  })
}
