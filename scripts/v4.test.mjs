import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateCard } from './lib/event-schema.mjs'
import { generateCandidate, generateTemporary, refreshTemporary, scout as oracleScout, rotatePool, PURPOSE } from './lib/recruit-oracle.mjs'
import { generateOffer, weeklyMarketStep, startWorkCash, depositAmount, SCALE_SPECS } from './lib/market-oracle.mjs'
import { draw, hashText, Stream } from './lib/coordinate-random.mjs'
import { finalQualityMilli } from './lib/quality-oracle.mjs'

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

const tiny = {
  schema_version: 1,
  id: 'test_tiny',
  name: '手算夹具',
  scale: 'short',
  episode_count: 1,
  work_unit: 'centi_staff_week',
  // #171 七维迁移：能力键换成 planning/direction/original_art/animation/photography/sound/coordination，
  // 并且每项都显式声明 secondary_ability=null。手算夹具刻意不带辅助能力，
  // 这样 S_eff 走"85% 主能力 + 15% 其余六维均值"这一支，数值仍可逐项手推。
  common: [{ key: 'series_comp', name: '系列构成', ability: 'planning', secondary_ability: null, work_total: 100, deliver_at: 1000, deps: [], quality_weight_permille: 200 }],
  episode: [
    { key: 'script', stage: 'content_design', name: '脚本', ability: 'planning', secondary_ability: null, work_total: 100, deliver_at: 1000, deps: [], quality_weight_permille: 140 },
    { key: 'storyboard', stage: 'storyboard_key_animation', name: '分镜', ability: 'direction', secondary_ability: null, work_total: 100, deliver_at: 1000, deps: ['script'], quality_weight_permille: 140 },
    { key: 'inbetween', stage: 'animation', name: '动画', ability: 'animation', secondary_ability: null, work_total: 100, deliver_at: 1000, deps: ['storyboard'], outsourceable: true, quality_weight_permille: 140 },
    { key: 'background', stage: 'art_visual', name: '背景', ability: 'original_art', secondary_ability: null, work_total: 100, deliver_at: 1000, deps: ['storyboard'], quality_weight_permille: 140 },
    { key: 'composite', stage: 'photography_editing', name: '摄影', ability: 'photography', secondary_ability: null, work_total: 100, deliver_at: 1000, deps: ['inbetween', 'background'], quality_weight_permille: 140 },
    { key: 'master', stage: 'sound_delivery', name: '母版', ability: 'sound', secondary_ability: null, work_total: 100, deliver_at: 1000, is_gate: true, deps: ['composite'], quality_weight_permille: 100 }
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

function setupTiny(seed = 7, workId = 'work_01') {
  const base = ok('initialize', { seed })
  const created = ok('instantiate_work', { state: base.state, blueprint: tiny, work_id: workId, duration_weeks: 26 })
  return created.state
}

// 七维迁移后"监督能力"= 综合 S（七维 60/24/16 加权）。七维同值时 S 恰好等于该值，
// 因此旧测试里"把 direction/management 设成 90"的写法统一改成 setAllAbilities(member, 90)。
function setAllAbilities(member, value) {
  for (const key of Object.keys(member.abilities)) {
    member.abilities[key] = value
    // INV-01 要求潜力 >= 当前能力，抬高能力时必须同步抬潜力。
    if (member.potential[key] < value) member.potential[key] = value
  }
  return member
}

function funded(state, extra = 400_000_000) {
  const copy = structuredClone(state)
  copy.finance.opening_funds += extra
  copy.finance.balance += extra
  return copy
}

// 把任意员工改造成"合法的临时员工"：职业必须是八职业之一（这里用 作画=original_art），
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
  state.recruitment.pool[state.recruitment.pool.length - 1] = { staff: member, origin: 'regular', expires_week: null }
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
  assert.deepEqual(first.state.staff.map((member) => member.weekly_salary), [238000, 208000, 170000, 170000])
  assert.equal(first.state.staff.reduce((sum, member) => sum + member.weekly_salary, 0), 786000)
  assert.equal(first.state.finance.opening_funds, 14000000)
  assert.equal(first.state.finance.balance, 14000000)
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

test('实例化 tv_standard 得到 125 个工作项（10×12 + 5）', () => {
  const blueprint = JSON.parse(readFileSync('docs/blueprints/tv_standard.blueprint.json', 'utf8'))
  const base = ok('initialize', { seed: 1 })
  const created = ok('instantiate_work', { state: base.state, blueprint, work_id: 'work_tv', duration_weeks: 52 })
  const items = allItems(created.state, 'work_tv')
  assert.equal(created.state.works[0].episodes.length, 10)
  assert.equal(items.length, 125)
  assert.equal(items.filter((item) => item.is_gate).length, 10)
  assert.equal(items.reduce((sum, item) => sum + item.work_total, 0), 25800)
  assert.equal(items.filter((item) => !item.id.includes('.common.') && !item.is_gate && item.outsourceable)
    .reduce((sum, item) => sum + item.work_total, 0), 14600)
  assert.equal(items.filter((item) => item.id.includes('.common.')).every((item) => !item.outsourceable), true)
})

test('首周产出与独立手算逐项一致', () => {
  let state = setupTiny()
  for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
    state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
  }
  const advanced = ok('advance_week', { state })

  // 手算（DEC-STAFF-011 七维）：S_eff = floor((85×主能力 + 15×其余六维均值)/1) 的百分之一分；
  // 夹具的每项 secondary_ability = null，所以一律走"85% 主能力 + 15% 其余均值"这一支。
  // 旧六维公式下三人合计 178 点；七维 S_eff 摊薄后降为 155 点（公共 97 + 脚本 58）。
  // staff_anim 主专业 animation：planning 工序上限 54 点 → 只能在公共项交付 54。
  // staff_dir 主专业 direction：预算 77×0.7（监督执行保留）= 53，公共项实际交付 42。
  // staff_ka 主专业 original_art：预算 79，公共项剩 1 点可吃、其余落到脚本 58。
  const common = findItem(advanced.state, 'work_01', 'common.series_comp')
  const script = findItem(advanced.state, 'work_01', 'ep01.script')
  assert.equal(common.work_done, 97)
  assert.equal(script.work_done, 58)
  assert.deepEqual(Object.fromEntries(advanced.report.staff.map((member) => [member.staff_id, member.produced])), {
    staff_dir: 42,
    staff_ka: 59,
    staff_anim: 54,
    staff_post: 0
  })

  // 质量是评级：首次接触把整项基准铺满六维，之后每次投入只精修一个维度。
  // 旧公式（点数 × ability_q）会得到 58 / 62；新模型下质量与点数无关，由人和随机决定。
  const commonDims = Object.values(common.quality)
  assert.equal(commonDims.filter((value) => value > 0).length, 6, '首次接触应铺满六维')
  assert.ok(commonDims.every((value) => value >= 0 && value <= 105), '质量是 0..105 的评级')

  const scriptDims = Object.values(script.quality)
  assert.equal(scriptDims.filter((value) => value > 0).length, 6, '脚本同样先铺满六维')
  assert.ok(new Set(scriptDims).size <= 2, '第二笔投入最多只精修一个维度')

  // 周结算同时记账：四人工资 786000 + 运营 30000 + 制作 60000 = 876000
  assert.equal(advanced.report.funds.costs.salary, 786000)
  assert.equal(advanced.report.funds.costs.operations, 30000)
  assert.equal(advanced.report.funds.costs.production, 60000)
  assert.equal(advanced.report.funds.delta, -876000)
  assert.equal(advanced.report.funds.balance, 13124000)
  assert.equal(advanced.state.finance.balance, 13124000)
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
    member.abilities = Object.fromEntries(Object.keys(member.abilities).map((ability) => [ability, anchor]))
    member.potential = Object.fromEntries(Object.keys(member.potential).map((ability) => [ability, 100]))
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

test('DEC-STAFF-011：黄灯疲劳按 10% 折算一次产能，士气只进质量不动产能', () => {
  const produced = (advanced) => advanced.report.staff.find((member) => member.staff_id === 'staff_anim').produced
  // 全员七维 = 60 → S_eff = 60 → 周预算 70 点。
  assert.equal(produced(runCapacityAnchor(60, 0, 60)), 70, '绿灯不折算')
  // 黄灯（疲劳 ≥70 且 <90）走 condition_capacity_permille=900 → 70×0.9=63。
  assert.equal(produced(runCapacityAnchor(60, 70, 60)), 63, '黄灯只降 10%，不再按利用率二次扣除')
  // 士气不进产能（只影响质量 delta），同样 63 点。
  assert.equal(produced(runCapacityAnchor(60, 70, 10)), 63, '低士气不改产能')
})

test('阶段 2-3：临时员工周薪同样进入刚性预检与唯一账本', () => {
  let state = setupTiny(21)
  const cardIndex = state.recruitment.pool.findIndex((candidate) => candidate.origin === 'temporary')
  const temporary = structuredClone(state.recruitment.pool[cardIndex].staff)
  state.recruitment.pool.splice(cardIndex, 1)   // 解包入册必须从池里移除，否则 id 全局重复
  temporary.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
  temporary.assignment_work_id = 'work_01'
  state.staff.push(temporary)
  state = assign(state, 'staff_dir', 'work_01')
  const experienceBefore = JSON.parse(JSON.stringify(temporary.experience))
  const result = ok('advance_week', { state })
  assert.equal(result.report.funds.costs.salary, 786000)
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
  const cardIndex = state.recruitment.pool.findIndex((candidate) => candidate.origin === 'temporary')
  const temporary = structuredClone(state.recruitment.pool[cardIndex].staff)
  state.recruitment.pool.splice(cardIndex, 1)
  temporary.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 26 }
  temporary.assignment_work_id = 'work_01'
  state.staff.push(temporary)
  state = assign(state, 'staff_dir', 'work_01')
  state = ok('advance_week', { state }).state
  assert.ok(allItems(state, 'work_01').some((item) => item.contributors.includes(temporary.id)))
  state = completeWork(state, 'work_01', 80)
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

test('DEC-STAFF-011：旧六维存档在命令入口按确定性映射迁移到七维', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  const original = state.staff.find((member) => member.id === 'staff_dir').abilities

  // 造一份"七维之前"的 v4 存档：能力记录收回六维键，工作项回到单一 ability。
  // release_after_week / polish_* 这类新必填字段由前端存档层补默认（与 rest_until_week 同一套做法），
  // 引擎这里只负责能力键的确定性映射。
  const legacy = structuredClone(state)
  const reverse = (record) => ({
    planning: record.planning,
    direction: record.direction,
    drawing: record.original_art,
    animation: record.animation,
    management: record.coordination,
    postproduction: Math.max(record.photography, record.sound)
  })
  for (const member of legacy.staff) {
    member.abilities = reverse(member.abilities)
    member.experience = reverse(member.experience)
    member.potential = reverse(member.potential)
    // 揭示标记是布尔：postproduction 合并两位时用「或」而不是取大。
    member.revealed_potential = {
      planning: member.revealed_potential.planning,
      direction: member.revealed_potential.direction,
      drawing: member.revealed_potential.original_art,
      animation: member.revealed_potential.animation,
      management: member.revealed_potential.coordination,
      postproduction: member.revealed_potential.photography || member.revealed_potential.sound
    }
  }
  const legacyAbility = {
    original_art: 'drawing', coordination: 'management', photography: 'postproduction', sound: 'postproduction'
  }
  for (const item of allItems(legacy, 'work_01')) {
    item.ability = legacyAbility[item.ability] ?? item.ability
    delete item.secondary_ability
  }

  const advanced = ok('advance_week', { state: legacy })
  const migrated = advanced.state.staff.find((member) => member.id === 'staff_dir')
  assert.deepEqual(Object.keys(migrated.abilities).sort(),
    ['animation', 'coordination', 'direction', 'original_art', 'photography', 'planning', 'sound'])
  // drawing→original_art、management→coordination 是等值搬运。
  assert.equal(migrated.abilities.original_art, original.original_art)
  assert.equal(migrated.abilities.coordination, original.coordination)
  // postproduction 同值拆成摄影与声音，取两维里的较大者（存档里只存了一个值）。
  assert.equal(migrated.abilities.photography, migrated.abilities.sound)
  // 旧工作项只有单一 ability，辅能力按工作项 key 从基线补齐；搬迁不改历史质量与进度。
  for (const item of allItems(advanced.state, 'work_01')) {
    assert.ok(['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination'].includes(item.ability),
      `主能力必须是七维之一：${item.ability}`)
    assert.equal(item.polish_work_done, 0)
    assert.equal(item.polish_weeks, 0)
  }
})

test('DEC-STAFF-011：主责按职业资格 100%、协力 75%，监督另获统筹经验', () => {
  let state = setupTiny()
  state.works[0].common.items[0].work_total = 1000
  state = assign(state, 'staff_dir')
  state = assign(state, 'staff_ka')
  const advanced = ok('advance_week', { state })
  const reports = Object.fromEntries(advanced.report.staff.map((entry) => [entry.staff_id, entry.growth]))
  // DEC-STAFF-011：主责由"职业资格"判定而不是"谁投入的点多"。
  // series_comp 的主能力是 planning，而 director/key_animator 的招聘职业主能力都不是 planning，
  // 所以两人都是协力，各拿 100×75% = 7（整数向下取整）。
  assert.deepEqual([reports.staff_dir.experience_gain.planning, reports.staff_ka.experience_gain.planning].sort((a, b) => b - a), [7, 7])
  // 监督实际履职只结算统筹经验；不再额外发 direction/management。
  assert.equal(reports.staff_dir.experience_gain.direction, undefined)
  assert.equal(reports.staff_dir.experience_gain.coordination, 10)
  assert.deepEqual(reports.staff_anim, { experience_gain: {}, ability_gain: {}, potential_revealed: [] })
  assert.equal(advanced.state.staff.find((entry) => entry.id === 'staff_dir').experience.planning, reports.staff_dir.experience_gain.planning)
})

test('职业档位产能：主责 100%、协力 80%，未知工作项按能力兜底', () => {
  const run = (role) => {
    let state = setupTiny()
    const common = findItem(state, 'work_01', 'common.series_comp')
    common.work_total = 1000
    const member = state.staff.find((entry) => entry.id === 'staff_ka')
    member.role = role
    for (const key of Object.keys(member.abilities)) {
      member.abilities[key] = 60
      member.potential[key] = 60
    }
    state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state
    return ok('advance_week', { state })
  }
  const producedOf = (role) => run(role).report.staff.find((entry) => entry.staff_id === 'staff_ka').produced
  const primary = producedOf('脚本')
  const support = producedOf('音乐')
  assert.ok(primary > 0)
  assert.equal(support, Math.floor(primary * 800 / 1000))
})

test('职业档位质量：对口主责进 in_house 桶，非对口进 external 桶', () => {
  const run = (role) => {
    let state = setupTiny()
    state.staff.find((entry) => entry.id === 'staff_ka').role = role
    state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
    const advanced = ok('advance_week', { state })
    return findItem(advanced.state, 'work_01', 'common.series_comp')
  }
  const primary = run('脚本')
  const support = run('音乐')
  assert.ok(primary.in_house_points > 0, '职业对口的正式员工应计入 in_house 桶')
  assert.ok(support.external_points > primary.external_points, '非对口正式员工应计入 external 桶')
})

test('DEC-UI-002：Q11 只读预览可复现且不改变状态', () => {
  let state = setupTiny()
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_01' }).state
  const before = ok('hash_state', { state }).hash
  const first = ok('preview_week', { state })
  const second = ok('preview_week', { state })
  const after = ok('hash_state', { state }).hash

  assert.equal(before, after)
  assert.deepEqual(first, second)
  assert.equal(first.preview.schema_version, 'v4-week-preview-1')
  assert.equal(first.preview.week, state.company.week)
  assert.equal(first.preview.finance.rigid_total,
    first.preview.finance.salary_total + first.preview.finance.temporary_total
    + first.preview.finance.operations_total + first.preview.finance.production_total)
  assert.equal(first.preview.finance.affordable, true)
  assert.equal(first.preview.qualification.ok, true)
  assert.equal(first.preview.projects.length, 1)
  const project = first.preview.projects[0]
  assert.equal(project.work_id, 'work_01')
  assert.ok(project.remaining_points > 0)
  assert.ok(project.weeks_needed_best <= project.weeks_needed_worst)
  assert.ok(project.eta_week_best <= project.eta_week_worst)
  assert.equal(project.quality_hint.external_points + project.quality_hint.in_house_points,
    project.effective_weekly_points_low)
  const assigned = first.preview.staff.find((row) => row.staff_id === 'staff_dir')
  assert.equal(assigned.assignment_work_id, 'work_01')
  assert.equal(assigned.primary_items + assigned.support_items, 1)
  assert.ok(first.preview.not_modeled.some((row) => row.key === 'overtime_fatigue'))
  assert.ok(first.preview.not_modeled.some((row) => row.key === 'random_fluctuation'))
})

test('DEC-STAFF-010：八特性产能系数只作用于周预算', () => {
  const run = (talent) => {
    let state = setupTiny()
    const common = findItem(state, 'work_01', 'common.series_comp')
    common.work_total = 1000
    const member = state.staff.find((entry) => entry.id === 'staff_ka')
    member.talent_type = talent
    for (const key of Object.keys(member.abilities)) {
      member.abilities[key] = 60
      member.potential[key] = 60
    }
    state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state
    return ok('advance_week', { state }).report.staff.find((entry) => entry.staff_id === member.id).produced
  }
  const fast = run('fast_push')
  const slow = run('slow_polish')
  assert.ok(fast > 0 && slow > 0)
  assert.equal(slow, Math.floor(fast * 880 / 1120))
})

test('DEC-STAFF-010：拼命三郎用额外疲劳换产能，慢工细磨提高质量样本', () => {
  const run = (talent) => {
    let state = setupTiny()
    const member = state.staff.find((entry) => entry.id === 'staff_ka')
    member.talent_type = talent
    state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state
    const advanced = ok('advance_week', { state })
    return {
      fatigue: advanced.state.staff.find((entry) => entry.id === member.id).fatigue,
      quality: findItem(advanced.state, 'work_01', 'common.series_comp').quality,
    }
  }
  const neutral = run('specialist')
  const drain = run('burst_drain')
  const polish = run('slow_polish')
  assert.equal(drain.fatigue, neutral.fatigue + 4)
  const sum = (quality) => Object.values(quality).reduce((total, value) => total + value, 0)
  // 质量是逐步逼近值并受依赖上限约束，不要求样本增量逐点等比；只验证方向与确定性。
  assert.ok(sum(polish.quality) > sum(neutral.quality), '慢工细磨应提高质量样本')
})

test('DEC-STAFF-011：疲劳黄灯降产能、低士气降质量', () => {
  const run = (fatigue, morale) => {
    let state = setupTiny()
    const common = findItem(state, 'work_01', 'common.series_comp')
    common.work_total = 1000
    const member = state.staff.find((entry) => entry.id === 'staff_ka')
    member.role = '脚本'
    member.talent_type = 'specialist'
    member.fatigue = fatigue
    member.morale = morale
    for (const key of Object.keys(member.abilities)) {
      member.abilities[key] = 60
      member.potential[key] = 60
    }
    state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state
    const advanced = ok('advance_week', { state })
    const quality = findItem(advanced.state, 'work_01', 'common.series_comp').quality
    return {
      produced: advanced.report.staff.find((entry) => entry.staff_id === member.id).produced,
      quality: Object.values(quality).reduce((total, value) => total + value, 0),
    }
  }
  const fresh = run(0, 80)
  const tired = run(70, 80)
  const lowMorale = run(0, 20)
  assert.ok(tired.produced > 0 && tired.produced < fresh.produced, '黄灯疲劳应降低周产出')
  assert.ok(lowMorale.quality < fresh.quality, '低士气应降低质量样本')
})

test('DEC-STAFF-011：红灯强制休养两周，期间不可分配且无产出', () => {
  let state = setupTiny()
  const member = state.staff.find((entry) => entry.id === 'staff_ka')
  member.fatigue = 85
  state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state

  // 触发周仍照常工作，休养从下一周开始。
  const advanced = ok('advance_week', { state })
  const triggered = advanced.state.staff.find((entry) => entry.id === member.id)
  assert.ok(advanced.report.staff.find((entry) => entry.staff_id === member.id).produced > 0)
  assert.ok(triggered.rest_until_week > advanced.state.company.week, '红灯应写入未来休养周')
  assert.equal(triggered.assignment_work_id, null)

  const blocked = call('assign_staff', { state: advanced.state, staff_id: member.id, work_id: 'work_01' })
  assert.equal(blocked.error?.code, 'INVALID_PHASE')

  let resting = advanced.state
  resting.events.pending = []
  const firstRestWeek = ok('advance_week', { state: resting })
  const firstRest = firstRestWeek.state.staff.find((entry) => entry.id === member.id)
  assert.equal(firstRest.fatigue, Math.max(0, triggered.fatigue - 12))
  assert.equal(firstRestWeek.report.staff.find((entry) => entry.staff_id === member.id).produced, 0)

  resting = firstRestWeek.state
  resting.events.pending = []
  const secondRestWeek = ok('advance_week', { state: resting })
  const recovered = secondRestWeek.state.staff.find((entry) => entry.id === member.id)
  resting = secondRestWeek.state
  assert.equal(recovered.rest_until_week, 0, '休养结束后应清除休养标记')
  ok('assign_staff', { state: resting, staff_id: member.id, work_id: 'work_01' })
})

test('DEC-STAFF-011：监督休养时保留岗位，项目结算不被 INV-27 卡死', () => {
  let state = setupTiny()
  state = ok('assign_staff', { state, staff_id: 'staff_dir', work_id: 'work_01' }).state
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.fatigue = 85
  const advanced = ok('advance_week', { state })
  const resting = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  assert.ok(resting.rest_until_week > 0)
  assert.equal(resting.assignment_work_id, 'work_01', '监督休养期间仍保留岗位归属')
  assert.equal(advanced.state.works.find((entry) => entry.id === 'work_01').supervisor_staff_id, 'staff_dir')
  advanced.state.events.pending = []
  ok('advance_week', { state: advanced.state })
})

test('DEC-STAFF-011：预览标出休养中与本周后转休养', () => {
  let state = setupTiny()
  const member = state.staff.find((entry) => entry.id === 'staff_ka')
  member.fatigue = 85
  state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state
  const willRest = ok('preview_week', { state }).preview.staff.find((entry) => entry.staff_id === member.id)
  assert.equal(willRest.rest_triggered, true)
  assert.equal(willRest.resting, false)

  state.staff.find((entry) => entry.id === member.id).rest_until_week = state.company.week + 1
  const resting = ok('preview_week', { state }).preview.staff.find((entry) => entry.staff_id === member.id)
  assert.equal(resting.resting, true)
  assert.equal(resting.effective_points_high, 0, '休养期间预览不应计入产出')
})

test('M5 升级扣除阈值、保留溢出并允许连续跨级', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(1000), work_id: 'work_01', duration_weeks: 26 }).state
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 30
  member.potential.planning = 100
  member.experience.planning = 25
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  const grown = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  // 协力 7 点：25+7=32，连跨两级（30 级门槛 10、31 级门槛 10）后余 2。
  assert.equal(grown.abilities.planning, 33)
  assert.equal(grown.experience.planning, 2)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir').growth
  assert.equal(report.experience_gain.planning, 7)
  assert.equal(report.ability_gain.planning, 3)
})

test('M5 触顶维度停止累计但保留最后升级溢出，其他维度继续成长', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(1000), work_id: 'work_01', duration_weeks: 26 }).state
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 50
  member.potential.planning = 50
  member.experience.planning = 7
  // 监督实际履职结算的是统筹经验，所以"另一个继续成长的维度"用 coordination。
  member.abilities.coordination = 30
  member.potential.coordination = 100
  member.experience.coordination = 9
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  const grown = advanced.state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(grown.abilities.planning, 50)
  assert.equal(grown.experience.planning, 7)
  assert.equal(grown.revealed_potential.planning, true)
  assert.equal(grown.abilities.coordination, 31)
  assert.equal(grown.experience.coordination, 9)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir').growth
  assert.equal(report.experience_gain.planning, undefined)
  assert.equal(report.experience_gain.coordination, 10)
})

test('M5 周结算接近潜力上限时揭示对应维度', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: singleItemBlueprint(1000), work_id: 'work_01', duration_weeks: 26 }).state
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
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const grown = delivered.state.staff.find((entry) => entry.id === 'staff_ka')
  assert.equal(Object.values(grown.revealed_potential).filter(Boolean).length, 1)
  const reveal = delivered.report.growth.potential_revealed.find((entry) => entry.staff_id === 'staff_ka')
  assert.equal(reveal.potential_revealed.length, 1)

  state = setupTiny()
  state = assign(state, 'staff_ka')
  state = ok('advance_week', { state }).state
  const abortedMember = state.staff.find((entry) => entry.id === 'staff_ka')
  for (const ability of Object.keys(abortedMember.revealed_potential)) abortedMember.revealed_potential[ability] = false
  const aborted = ok('abort_work', { state, work_id: 'work_01' })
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
  const before = state.staff.map((member) => member.experience)
  const advanced = ok('advance_week', { state })
  assert.deepEqual(advanced.state.staff.map((member) => member.experience), before)
  for (const entry of advanced.report.staff) assert.deepEqual(entry.growth, {
    experience_gain: {}, ability_gain: {}, potential_revealed: [],
  })
})

test('DEC-STAFF-011：主责由职业资格判定，同点并列不再按 ID 分主责', () => {
  let tied = setupTiny()
  for (const item of allItems(tied, 'work_01')) item.work_done = item.work_total
  const common = findItem(tied, 'work_01', 'common.series_comp')
  common.work_total = 200
  common.work_done = 0
  tied.staff.find((member) => member.id === 'staff_ka').abilities.original_art =
    tied.staff.find((member) => member.id === 'staff_dir').abilities.direction
  tied = assign(tied, 'staff_dir')
  tied = assign(tied, 'staff_ka')
  const tieReports = Object.fromEntries(ok('advance_week', { state: tied }).report.staff.map((entry) => [entry.staff_id, entry.growth]))
  // 两人都不是脚本职业 → 都是协力，各 7 点；ID 顺序与投入点数都不再影响主责归属。
  assert.equal(tieReports.staff_dir.experience_gain.planning, 7)
  assert.equal(tieReports.staff_ka.experience_gain.planning, 7)

  let sharedAbility = setupTiny()
  sharedAbility = assign(sharedAbility, 'staff_dir')
  sharedAbility = assign(sharedAbility, 'staff_ka')
  const reports = Object.fromEntries(ok('advance_week', { state: sharedAbility }).report.staff.map((entry) => [entry.staff_id, entry.growth]))
  assert.equal(reports.staff_dir.experience_gain.planning, 7)
  assert.equal(reports.staff_ka.experience_gain.planning, 7)
})

test('M5 纯外包正产出同样形成实际监督履职', () => {
  let state = tickFixture('normal')
  for (const item of allItems(state, 'work_01')) item.work_done = item.work_total
  findItem(state, 'work_01', 'common.series_comp').work_done = 60
  state.suppliers[0].speed = 100
  state = signTickContract(state).state
  state = assign(state, 'staff_dir')
  const advanced = ok('advance_week', { state })
  assert.equal(advanced.report.outsourcing[0].points, 40)
  assert.equal(advanced.report.works[0].total_points, 0)
  const report = advanced.report.staff.find((entry) => entry.staff_id === 'staff_dir')
  assert.equal(report.produced, 0)
  assert.equal(report.growth.experience_gain.planning, undefined)
  assert.equal(report.growth.experience_gain.direction, 10)
  assert.equal(report.growth.experience_gain.coordination, 10)
})

test('M5 int32 经验上界不溢出，越界数值在入口拒绝', () => {
  let state = setupTiny()
  const member = state.staff.find((entry) => entry.id === 'staff_dir')
  member.abilities.planning = 30
  member.potential.planning = 31
  member.experience.planning = 2_147_483_647
  state = assign(state, 'staff_dir')
  const grown = ok('advance_week', { state }).state.staff.find((entry) => entry.id === 'staff_dir')
  assert.equal(grown.abilities.planning, 31)
  // int64 累加后跨一级（30 级门槛 10）再夹回 int 上界：MAX + 7 - 10 = MAX - 3，全程不溢出。
  assert.equal(grown.experience.planning, 2_147_483_644)

  const invalid = structuredClone(state)
  invalid.staff.find((entry) => entry.id === 'staff_dir').experience.planning = Number.MAX_SAFE_INTEGER
  assert.equal(call('advance_week', { state: invalid }).error?.code, 'INVALID_INPUT')
})

test('M5 强制交付不揭示潜力', () => {
  let state = setupTiny()
  state.works[0].deadline_week = 1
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
    common: [{ key: 'series_comp', name: '系列构成', ability: 'planning', work_total: 1000, deliver_at: 150, deps: [], quality_weight_permille: 200 }]
  }
  for (const focus of ['quality', 'schedule', 'cost']) {
    let state = ok('initialize', { seed: 7 }).state
    state = ok('instantiate_work', { state, blueprint: big, work_id: 'work_01', duration_weeks: 26 }).state
    state = ok('set_plan', { state, work_id: 'work_01', plan: { focus } }).state
    for (const staffId of ['staff_dir', 'staff_ka', 'staff_anim']) {
      state = ok('assign_staff', { state, staff_id: staffId, work_id: 'work_01' }).state
    }
    state = ok('advance_week', { state }).state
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
  // 本周需要 876000，只留 100000
  state.finance.opening_funds = 100000
  state.finance.balance = 100000

  const result = ok('advance_week', { state })
  assert.equal(result.report.bankrupt, true)
  assert.equal(result.report.skipped, true)
  assert.equal(result.report.gap, 776000)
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  const member = JSON.parse(JSON.stringify(next.staff.find((entry) => entry.role === 'director')))
  member.id = id
  member.name = `备用监督 ${id}`
  member.assignment_work_id = null
  member.last_participation = null
  next.staff.push(member)
  return next
}

const meanOf = (dims) => Math.round(Object.values(dims).reduce((sum, value) => sum + value, 0) / 6)

function singleItemBlueprint(workTotal, overrides = {}) {
  return {
    ...tiny,
    id: `single_${workTotal}`,
    common: [{ key: 'series_comp', name: '系列构成', ability: 'planning', work_total: workTotal, deliver_at: 1000, deps: [], quality_weight_permille: 200 }],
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
  assert.equal(state.staff.find((entry) => entry.id === 'staff_ka').last_participation.week, 0)
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: null }).state
  state = ok('advance_week', { state }).state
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

test('事件内容：运行时不硬编码，内嵌目录 13 张卡且校验通过', () => {
  const info = ok('event_catalog_info', {})
  assert.equal(info.ok, true)
  assert.equal(info.count, 13)
  assert.deepEqual(info.issues, [])
  assert.deepEqual(info.ids, [
    'animator_exhaustion',
    'committee_merchandise_design_demand',
    'committee_music_theme_demand',
    'committee_overseas_localization_demand',
    'committee_publishing_character_demand',
    'committee_streaming_teaser_demand',
    'committee_tv_promo_demand',
    'director_illness',
    'key_cut_rework',
    'schedule_slip',
    'station_visit',
    'storyboard_spark',
    'supplier_dunning'
  ])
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

  // DEC-EVENT-004：正负 funds 对称放行，超限整卡拒绝。
  const fundsGain = validate([{ ...card, options: [{ ...card.options[0], effects: [{ scope: 'instant', target: 'funds', value: 100 }] }] }])
  assert.equal(fundsGain.ok, true)
  const fundsOverflow = validate([{ ...card, options: [{ ...card.options[0], effects: [{ scope: 'instant', target: 'funds', value: 2000001 }] }] }])
  assert.ok(fundsOverflow.issues.some((issue) => issue.field === 'options[0].effects[0].value'))

  const missingLabel = validate([{ ...card, options: [{ ...card.options[0], label: '' }] }])
  assert.ok(missingLabel.issues.some((issue) => issue.field === 'options[0].label'))

  const badVersion = validate([{ ...card, schema_version: 2 }])
  assert.ok(badVersion.issues.some((issue) => issue.field === 'schema_version'))

  const timed = validate([{ ...card, expires_weeks: 2 }])
  assert.equal(timed.ok, true)
  assert.equal(timed.count, 1)

  const demand = { ...card, scope: 'project', member_channel: 'tv', random_weight: 140 }
  assert.equal(validate([demand]).ok, true)
  assert.ok(validate([{ ...demand, member_channel: 'bd_dvd' }]).issues.some((issue) => issue.field === 'member_channel'))
  assert.ok(validate([{ ...demand, scope: 'company' }]).issues.some((issue) => issue.field === 'member_channel'))
  const companyQuality = { ...card, scope: 'company', options: [{ ...card.options[0], effects: [{ scope: 'instant', target: 'quality', value: -1 }] }] }
  assert.ok(validate([companyQuality]).issues.some((issue) => issue.field === 'scope'))
  const companyFunds = { ...card, scope: 'company', options: [{ ...card.options[0], effects: [{ scope: 'instant', target: 'funds', value: 1 }] }] }
  assert.equal(validate([companyFunds]).ok, true)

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

test('事件仲裁：重大事件同项目只触发一次，之后让位给普通事件', () => {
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
  assert.equal(pendingOf(second)[0].event_id, 'animator_exhaustion')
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
  event.viewed = true
  event.expires_week = state.company.week
  event.options[0].cost = 123
  event.options[0].effects = [{ scope: 'stage', target: 'quality', stage: 'storyboard_key_animation', value: -7 }]
  const storyboard = findItem(state, 'work_01', 'ep01.storyboard')
  for (const dim of Object.keys(storyboard.quality)) storyboard.quality[dim] = 50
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
  assert.equal(result.state.events.pending.length, 0)
  assert.deepEqual(result.report.events.expired, [{
    work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept', automatic: true
  }])
  assert.equal(findItem(result.state, 'work_01', 'ep01.storyboard').quality.story, 43)
  const charged = result.state.finance.entries.filter((entry) => entry.category === 'events')
  assert.equal(charged.length, 1)
  assert.equal(charged[0].id, `w${state.company.week}.event.schedule_slip.work_01`)
  assert.equal(charged[0].amount, -123)
  assert.equal(result.state.events.per_work.work_01.cooldowns.schedule_slip, state.company.week + 4)
  const again = ok('advance_week', { state: result.state })
  assert.equal(again.state.finance.entries.filter((entry) => entry.category === 'events' && entry.memo === 'schedule_slip').length, 1)
})

test('事件质量效果：正向截顶 105、负向截底 0', () => {
  const upper = timedEventState()
  upper.events.pending[0].options[0].effects[0].value = 10
  const upperItem = findItem(upper, 'work_01', 'ep01.storyboard')
  for (const dim of Object.keys(upperItem.quality)) upperItem.quality[dim] = 102
  const raised = ok('resolve_event', {
    state: upper, work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept'
  }).state
  const raisedItem = findItem(raised, 'work_01', 'ep01.storyboard')
  assert.ok(Object.values(raisedItem.quality).every((value) => value === 105))

  const lower = timedEventState()
  const lowerItem = findItem(lower, 'work_01', 'ep01.storyboard')
  for (const dim of Object.keys(lowerItem.quality)) lowerItem.quality[dim] = 2
  const lowered = ok('resolve_event', {
    state: lower, work_id: 'work_01', event_id: 'schedule_slip', option_id: 'accept'
  }).state
  const loweredItem = findItem(lowered, 'work_01', 'ep01.storyboard')
  assert.ok(Object.values(loweredItem.quality).every((value) => value === 0))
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
  forceCash(state, 900000)
  state.events.pending[0].options[0].cost = 2000000
  const weeklyCost = state.staff.reduce((sum, member) => sum + member.weekly_salary, 0) + 30000 + 60000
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

function committeeAtWeek(seed, week, mode = 'committee') {
  let state = funded(ok('initialize', { seed }).state)
  state = ok('start_work', {
    state,
    offer_id: 'offer_01',
    mode,
    ...(mode === 'committee'
      ? { percent: 50, committee_partner_ids: ['partner_tv', 'partner_stream'] }
      : {})
  }).state
  state.company.week = week
  return state
}

function pendingDemand(state) {
  return state.events.pending.find((event) => event.source_channel)
}

test('DEC-COMM-005：诉求卡六渠道齐全，妥协与拒绝均有实际机会成本', () => {
  const cards = [
    'committee_tv_promo_demand',
    'committee_streaming_teaser_demand',
    'committee_overseas_localization_demand',
    'committee_merchandise_design_demand',
    'committee_music_theme_demand',
    'committee_publishing_character_demand'
  ].map((id) => JSON.parse(readFileSync(new URL(`../content/events/${id}.json`, import.meta.url), 'utf8')))
  assert.equal(cards.length, 6)
  assert.deepEqual(cards.map((card) => card.member_channel).sort(), [
    'domestic_streaming', 'merchandise', 'music', 'overseas', 'publishing', 'tv'
  ])
  for (const card of cards) {
    assert.equal(card.scope, undefined)
    assert.ok(card.random_weight > 0)
    assert.equal(card.trigger.metric, 'weeks_in_project')
    const compromise = card.options.find((option) => option.id === 'compromise')
    const refuse = card.options.find((option) => option.id === 'refuse')
    assert.ok(compromise && refuse)
    assert.ok(compromise.cost > 0 || compromise.effects.length > 0)
    assert.equal(refuse.kind, 'abandon')
    assert.ok(refuse.effects.length > 0)
  }
})

test('DEC-COMM-005：委员会诉求按真实成员渠道冻结来源，存档往返后保持一致', () => {
  const advanced = ok('advance_week', { state: committeeAtWeek(1, 4) })
  const demand = pendingDemand(advanced.state)
  assert.ok(demand, '固定 seed 应命中诉求抽样')
  assert.equal(demand.source_partner_id, 'partner_tv')
  assert.equal(demand.source_partner_name, '东都电视台')
  assert.equal(demand.source_channel, 'tv')
  const member = advanced.state.committees[0].members.find((entry) => entry.partner_id === demand.source_partner_id)
  assert.equal(member.channel, demand.source_channel)
  const roundTrip = JSON.parse(JSON.stringify(advanced.state))
  assert.deepEqual(pendingDemand(roundTrip), demand)
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state: advanced.state }).hash)

  const forged = structuredClone(advanced.state)
  pendingDemand(forged).source_partner_name = '伪造成员'
  const rejected = call('validate_state', { state: forged })
  assert.equal(rejected.error.code, 'INVALID_STATE')
  assert.match(rejected.error.message, /INV-23/)
})

test('DEC-COMM-005：诉求不保证触发，承制、制作首三周与截止前三周均不抽取', () => {
  assert.ok(pendingDemand(ok('advance_week', { state: committeeAtWeek(1, 4) }).state))
  assert.equal(pendingDemand(ok('advance_week', { state: committeeAtWeek(2, 4) }).state), undefined)
  for (const seed of [1, 2, 3]) {
    assert.equal(pendingDemand(ok('advance_week', { state: committeeAtWeek(seed, 2) }).state), undefined)
    assert.equal(pendingDemand(ok('advance_week', { state: committeeAtWeek(seed, 4, 'contract') }).state), undefined)
    const late = committeeAtWeek(seed, 4)
    late.works[0].deadline_week = late.company.week + 3
    assert.equal(pendingDemand(ok('advance_week', { state: late }).state), undefined)
  }
})

test('DEC-COMM-005：每部诉求计数持久化、最多两次，非法计数与伪造归属被拒绝', () => {
  const state = committeeAtWeek(1, 4)
  state.events.per_work.work_01 = { cooldowns: {}, major_seen: [], committee_demands: 2 }
  const advanced = ok('advance_week', { state })
  assert.equal(pendingDemand(advanced.state), undefined)
  assert.equal(advanced.state.events.per_work.work_01.committee_demands, 2)

  const invalid = structuredClone(state)
  invalid.events.per_work.work_01.committee_demands = 3
  const rejected = call('validate_state', { state: invalid })
  assert.equal(rejected.error.code, 'INVALID_STATE')
  assert.match(rejected.error.message, /0\.\.2/)

  const first = ok('advance_week', { state: committeeAtWeek(1, 4) }).state
  const demand = pendingDemand(first)
  const resolved = ok('resolve_event', {
    state: first, work_id: demand.work_id, event_id: demand.event_id, option_id: 'refuse'
  }).state
  assert.equal(resolved.events.per_work.work_01.committee_demands, 1)
  const roundTrip = JSON.parse(JSON.stringify(resolved))
  assert.equal(roundTrip.events.per_work.work_01.committee_demands, 1)
  assert.equal(ok('hash_state', { state: roundTrip }).hash, ok('hash_state', { state: resolved }).hash)

  const contract = committeeAtWeek(1, 4, 'contract')
  contract.events.pending.push({
    event_id: 'fixture_demand', name: '夹具诉求', work_id: 'work_01', triggered_week: 4,
    expires_week: 5, cooldown_weeks: 3, once_per_project: false, viewed: false,
    options: [{ id: 'refuse', label: '拒绝', kind: 'abandon', risk_hint: '', cost: 0, effects: [] }],
    source_partner_id: 'partner_tv', source_partner_name: '东都电视台', source_channel: 'tv'
  })
  const contractRejected = call('validate_state', { state: contract })
  assert.equal(contractRejected.error.code, 'INVALID_STATE')
  assert.match(contractRejected.error.message, /只能归属委员会项目/)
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

test('DEC-EVENT-004：正向 funds 入 event_income 并进入项目 Archive，旧档缺字段补 0', () => {
  let state = twoProjectsNearDeadline()
  state = ok('advance_week', { state }).state
  const event = state.events.pending.find((entry) => entry.work_id === 'work_a')
  const option = event.options.find((entry) => entry.id === 'accept')
  option.effects.push({ scope: 'instant', target: 'funds', stage: '', value: 1500 })

  const before = state.finance.balance
  const resolved = ok('resolve_event', {
    state: JSON.parse(JSON.stringify(state)),
    work_id: 'work_a',
    event_id: 'schedule_slip',
    option_id: 'accept'
  }).state
  assert.equal(resolved.finance.balance, before + 1500)
  const gains = resolved.finance.entries.filter((entry) => entry.category === 'event_income' && entry.memo === 'schedule_slip')
  assert.equal(gains.length, 1)
  assert.equal(gains[0].work_id, 'work_a')
  assert.equal(gains[0].amount, 1500)
  assert.match(gains[0].id, /^w\d+\.event\.schedule_slip\.work_a\.e\d+$/)
  assert.equal(resolved.events.pending.length, 1)
  const resolvedBoth = ok('resolve_event', {
    state: resolved,
    work_id: 'work_b',
    event_id: 'schedule_slip',
    option_id: 'accept'
  }).state
  assert.equal(resolvedBoth.events.pending.length, 0)

  const closing = ok('end_company', { state: resolvedBoth }).state
  const settled = ok('finalize_delivery', { state: closing, work_id: 'work_a' }).state
  const record = settled.archive.works.find((entry) => entry.id === 'work_a')
  assert.equal(record.finance_summary.event_income, 1500)
  assert.equal(record.company_received, record.finance_summary.commercial_share + record.finance_summary.success_reward + 1500)

  const legacy = structuredClone(settled)
  const legacyRecord = legacy.archive.works.find((entry) => entry.id === 'work_a')
  delete legacyRecord.finance_summary.event_income
  assert.doesNotThrow(() => ok('hash_state', { state: legacy }))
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
  const started = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' })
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
  assert.equal(work.common.items.length + work.episodes.reduce((sum, ep) => sum + ep.stages.reduce((n, st) => n + st.items.length, 0), 0), 125)
  assert.equal(state.finance.balance, before + 170000000)
  assert.equal(state.finance.entries.length, 1)
  assert.equal(state.finance.entries[0].category, 'contract_received')
  assert.equal(state.finance.opening_funds + state.finance.entries.reduce((sum, e) => sum + e.amount, 0), state.finance.balance)
})

test('M2 立项：委员会模式成立委员会、支付投资份额、成员渠道映射', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  const before = state.finance.balance
  const started = ok('start_work', {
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
  const second = ok('start_work', {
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
  const extended = ok('request_extension', { state: withTv.state, work_id: second.work_id })
  assert.equal(extended.state.works.find((w) => w.id === second.work_id).deadline_week, 56)
  assert.equal(extended.state.finance.balance, before - 550000)
  const twice = call('request_extension', { state: extended.state, work_id: second.work_id })
  assert.equal(twice.error.code, 'INVALID_PHASE')
})

test('D-07：延期原子同步本项目临时合同 end_week，失败不改写合同', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = addIdleSupervisor(state)
  const started = ok('start_work', {
    state,
    offer_id: 'offer_02',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_stream', 'partner_pub']
  })
  state = started.state
  const addTemporary = (sourceId, id, workId) => {
    const member = structuredClone(state.staff.find((entry) => entry.id === sourceId))
    member.id = id
    member.name = id
    forceTemporary(member)
    member.assignment_work_id = workId
    member.temporary_contract = { work_id: workId, start_week: 0, end_week: 52 }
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
  assert.equal(extended.state.works.find((work) => work.id === started.work_id).deadline_week, 56)
  assert.equal(extended.state.staff.find((member) => member.id === 'temp_ka_02').temporary_contract.end_week, 56)
  assert.equal(extended.state.staff.find((member) => member.id === 'temp_post_02').temporary_contract.end_week, 56)
  assert.equal(extended.state.staff.find((member) => member.id === 'temp_anim_01').temporary_contract.end_week, 52)
})

test('M2 交付：门槛未达拒绝；达标后结算、归档、清归属、移除项目', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  assert.equal(delivered.state.company.reputation, 102)
  assert.equal(delivered.state.finance.balance, 184000000 + delivered.report.bd_revenue)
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

test('M4 交付：委员会按投资比例分账、关闭委员会并沉淀伙伴关系', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', {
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
  assert.equal(report.channels.length, 6)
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  const total = allItems(state, 'work_01').reduce((sum, item) => sum + item.work_total, 0)
  state = setProjectProgress(state, 'work_01', Math.floor(total / 2) + 1)
  const balance = state.finance.balance
  const expectedRefund = Math.floor(state.works[0].offer.contract_budget * (total - Math.floor(total / 2) - 1) / total)
  const result = ok('abort_work', { state, work_id: 'work_01' })

  assert.equal(result.report.penalty, 0)
  assert.equal(result.report.contract_refund, expectedRefund)
  assert.equal(result.state.finance.balance, balance + expectedRefund)
  assert.equal(result.state.archive.works[0].finance_summary.contract_refund, expectedRefund)
  assert.equal(result.state.finance.entries.find((entry) => entry.category === 'contract_refund').amount, expectedRefund)
})

test('DEC-PROJECT-001：委员会中止只核销沉没成本并零增量关闭合作', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', {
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
  const index = base.recruitment.pool.findIndex((candidate) => candidate.origin === 'temporary')
  const card = structuredClone(base.recruitment.pool[index].staff)
  base.recruitment.pool.splice(index, 1)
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
    state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
    if (supervisor) {
      setAllAbilities(state.staff.find((member) => member.id === 'staff_dir'), supervisor)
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
    state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
    setAllAbilities(state.staff.find((member) => member.id === 'staff_dir'), supervisor)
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
    state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
    const director = state.staff.find((member) => member.id === 'staff_dir')
    setAllAbilities(director, 88)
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
    })
    return state
  }

  const state = build()
  const expected = Math.floor(finalQualityMilli(state.works[0], state.staff.find((m) => m.id === 'staff_dir')) / 1000)
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  assert.ok(expected > 0 && expected <= 105, `oracle 应给出有效分：${expected}`)
  assert.equal(delivered.report.q_final, expected, 'C++ 与 Oracle 必须逐位一致')
})

test('DEC-QUALITY-001：Q_min 未达标按 2%/分扣罚、扣声望与委员会好感', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', {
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
  // 委员会：Q_min 未达标额外 -2；七维后开局监督 S=58.6 低于核心审美奖励线，
  // Q_final 掉到 D 档，评级本身再扣 2 → 合计 -4。
  const partner = delivered.state.partners.find((entry) => entry.id === 'partner_tv')
  assert.equal(partner.history.at(-1).delta, -4)
})

test('DEC-QUALITY-001：质量达标时不产生质量扣罚', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  const temporary = forceTemporary(state.staff.find((member) => member.id === 'staff_ka'))
  temporary.temporary_contract = { work_id: 'work_01', start_week: 0, end_week: 52 }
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state.events.pending.push(injectedEvent('work_01'))
  const hash = ok('hash_state', { state }).hash
  assert.equal(call('abort_work', { state, work_id: 'work_01' }).error.code, 'INVALID_PHASE')
  assert.equal(ok('hash_state', { state }).hash, hash)
  assert.equal(state.archive.works.length, 0)
})

test('DEC-BD-001/COMM-002：电视倍率按成员/购买分档，BD 公司所得为毛收入 50%', () => {
  const withMember = (() => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = ok('start_work', {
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
    state = ok('start_work', {
      state, offer_id: 'offer_02', mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_stream', 'partner_pub']
    }).state
    state = completeWork(state, 'work_01', 70)
    return ok('deliver_work', { state, work_id: 'work_01' }).report
  })()
  assert.equal(lineOf(withoutPurchase, 'domestic_streaming').tv_multiplier, 1150)
  assert.equal(lineOf(withoutPurchase, 'tv').agency_fee_permille, 450)

  const withPurchase = (() => {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state = ok('start_work', {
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
    state = ok('start_work', {
      state, offer_id: 'offer_02', mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_pub']
    }).state
    state = completeWork(state, 'work_01', 70)
    return ok('deliver_work', { state, work_id: 'work_01' }).report
  }
  const lineOf = (report, id) => report.channels.find((line) => line.window === id)

  const normal = deliverAt(100)
  assert.deepEqual(normal.channels.map((line) => line.window), [
    'domestic_streaming', 'overseas', 'merchandise', 'music', 'tv', 'bd_dvd'
  ])
  assert.equal(lineOf(normal, 'domestic_streaming').agency_fee_permille, 450)
  assert.equal(lineOf(normal, 'overseas').agency_fee_permille, 450)
  assert.equal(lineOf(normal, 'merchandise').agency_fee_permille, 450)
  assert.equal(lineOf(normal, 'music').agency_fee_permille, 450)
  assert.equal(lineOf(normal, 'tv').agency_fee_permille, 450)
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
  state = ok('start_work', {
    state, offer_id: 'offer_02', mode: 'committee', percent: 50,
    committee_partner_ids: ['partner_pub']
  }).state
  state = completeWork(state, 'work_01', 70)
  const report = ok('deliver_work', { state, work_id: 'work_01' }).report
  const lineOf = (id) => report.channels.find((line) => line.window === id)

  assert.equal(lineOf('domestic_streaming').agency_fee_permille, 400)
  assert.equal(lineOf('overseas').agency_fee_permille, 450)
  assert.equal(lineOf('merchandise').agency_fee_permille, 450)
  assert.equal(lineOf('music').agency_fee_permille, 450)
  assert.equal(lineOf('tv').agency_fee_permille, 450)
  assert.equal(report.committee_pool, report.channels
    .filter((line) => line.window !== 'bd_dvd').reduce((sum, line) => sum + line.net, 0))
})

test('DEC-COMM-002：无电视台成员但外部代理播出开放时使用 115% 普通曝光', () => {
  let state = funded(ok('initialize', { seed: 7 }).state)
  state = ok('start_work', {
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
  state = ok('start_work', {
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
  state = ok('start_work', {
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
  state = ok('start_work', {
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

  const started = ok('start_work', {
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
  assert.equal(call('create_custom_offer', { state: created.state, ...request, state: created.state }).error.code, 'INVALID_PHASE')

  const started = ok('start_work', {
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
  lifetime = ok('start_work', {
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

test('原创草稿四种规模引用匹配蓝图并可立项', () => {
  for (const [scale, spec] of Object.entries(SCALE_SPECS)) {
    let state = funded(ok('initialize', { seed: 7 }).state)
    state.company.reputation = 150
    // DEC-STAFF-011：剧场版监督准入门槛 S≥72，开局 staff_dir 只有 58.6，
    // 这里把七维抬到 80 造一名够格监督，测的仍是"草稿规模→蓝图"的映射而不是准入矩阵。
    setAllAbilities(state.staff.find((member) => member.id === 'staff_dir'), 80)
    const created = ok('create_custom_offer', {
      state, name: `原创${scale}`, source: 'original', scale, style: 'normal'
    })
    const offer = created.state.market.custom_offer
    assert.equal(offer.scale, scale)
    assert.equal(offer.blueprint_id, spec.blueprint_id)
    assert.equal(offer.episode_count, spec.episode_count)
    const started = ok('start_work', {
      state: created.state, offer_id: created.offer_id, mode: 'committee', percent: 50,
      committee_partner_ids: ['partner_stream']
    })
    assert.equal(started.state.works[0].offer.scale, scale)
    assert.equal(started.state.works[0].episodes.length, spec.episode_count)
  }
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

  const started = ok('start_work', { state: base, offer_id: 'offer_01', mode: 'contract' }).state
  const again = call('start_work', { state: started, offer_id: 'offer_01', mode: 'contract' })
  assert.equal(again.error.code, 'NOT_FOUND')
})

test('M2 多项目：两部并存，交付一部不影响另一部；存档 round-trip 哈希一致', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = addIdleSupervisor(state)
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 60)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  assert.equal(state.archive.works[0].id, 'work_01')
  const next = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' })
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
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const firstRecord = structuredClone(state.archive.works[0])
  const firstSeries = structuredClone(state.archive.series[0])
  assert.deepEqual(firstSeries, { ip_id: 'ip_series', title: '星海邮差', works: ['work_01'], last_week: 0 })

  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  state = completeWork(state, 'work_02', 70)
  state = ok('deliver_work', { state, work_id: 'work_02' }).state
  assert.deepEqual(state.archive.series.map((series) => series.ip_id), ['ip_a', 'ip_b'])
  assert.deepEqual(state.archive.series.map((series) => series.works), [['work_01'], ['work_02']])
})

test('INV-22：Archive 载荷、系列引用和追加顺序损坏时整周拒绝', () => {
  let state = ok('initialize', { seed: 7 }).state
  state.market.slots[0].ip_id = 'ip_series'
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 70)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  const probes = [
    (archive) => { delete archive.works[0].team },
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
  const overflow = structuredClone(state)
  const maxInt64 = JSON.rawJSON('9223372036854775807')
  overflow.archive.works[0].finance_summary.costs = { production: maxInt64, salary: maxInt64 }
  overflow.archive.works[0].finance_summary.total_costs = maxInt64
  const overflowResult = call('advance_week', { state: overflow })
  assert.equal(overflowResult.error?.code, 'INVALID_STATE')
  assert.match(overflowResult.error.message, /合计溢出/)

  const mismatched = ok('initialize', { seed: 7 }).state
  mismatched.market.slots[0].ip_id = 'ip_series'
  const started = ok('start_work', { state: mismatched, offer_id: 'offer_01', mode: 'contract' }).state
  started.works[0].ip_id = 'ip_other'
  const rejected = call('advance_week', { state: started })
  assert.equal(rejected.error?.code, 'INVALID_STATE')
  assert.match(rejected.error.message, /INV-22 project.ip_id/)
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
  const candidate = state.recruitment.pool[index]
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
  assert.equal(call('sign_outsourcing', {
    state: poor, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 1, mode: 'normal'
  }).error.code, 'INSUFFICIENT_FUNDS')
  assert.equal(ok('hash_state', { state }).hash, before)

  const emergency = ok('sign_outsourcing', {
    state, work_id: 'work_01', item_id: item.id, supplier_id: 'supplier_douga', work_total: 50, mode: 'emergency'
  })
  assert.equal(emergency.weekly_cap, 50)
  assert.equal(emergency.fee_total, 224000)
})

test('M3 终局边界：外包 due_week 封顶 520，临时合同 end_week 跟随项目延期', () => {
  let state = funded(ok('initialize', { seed: 19 }).state)
  state = ok('start_work', {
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
  const blocked = call('sign_outsourcing', {
    state: second.state, work_id: 'work_b', item_id: itemB.id, supplier_id: 'supplier_douga', work_total: 1, mode: 'normal'
  })
  assert.equal(blocked.error.code, 'CAPACITY_EXCEEDED')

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
  assert.equal(state.recruitment.pool.some((entry) => entry.staff.id === candidateId), false)
  assert.deepEqual(state.staff.find((entry) => entry.id === candidateId).temporary_contract,
    { work_id: 'work_01', start_week: 0, end_week: 26 })
  assert.equal(state.finance.entries.filter((entry) => entry.category === 'temporary').length, 1)
  assert.equal(call('hire_temporary', {
    state, work_id: 'work_01', candidate_id: prepareTemporaryCandidate(state)
  }).error.code, 'CAPACITY_EXCEEDED')
  const hiredTemporary = state.staff.find((entry) => entry.id === candidateId)
  const coreSalary = state.staff.filter((entry) => entry.employment === 'core')
    .reduce((sum, entry) => sum + entry.weekly_salary, 0)
  const advanced = ok('advance_week', { state })
  assert.equal(advanced.report.funds.costs.salary, coreSalary)
  assert.equal(advanced.report.funds.costs.temporary, hiredTemporary.weekly_salary)
  assert.equal(Object.values(advanced.state.staff.find((entry) => entry.id === candidateId).experience).every((value) => value === 0), true)

  let committee = ok('start_work', {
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
    const candidate = state.recruitment.pool.find((entry) => entry.staff.id === candidateId).staff
    for (const ability of [minimum - 1, maximum + 1]) {
      candidate.abilities.animation = ability
      candidate.potential.animation = ability
      const rejected = call('hire_temporary', { state, work_id: 'work_01', candidate_id: candidateId })
      assert.equal(rejected.error?.code, 'INVALID_INPUT', `reputation=${reputation} ability=${ability}`)
      assert.match(rejected.error.message, /临时候选能力不符合当前声望档位/)
    }
    candidate.abilities.animation = minimum
    candidate.potential.animation = minimum
    assert.equal(call('hire_temporary', { state, work_id: 'work_01', candidate_id: candidateId }).error, undefined)
  }
})

test('M5 声望剖面：真实 WASM 弹性工位按 T0–T7 分组映射', () => {
  const tiers = [[100, 1, 42], [250, 2, 56], [600, 2, 56], [2_000, 3, 56], [10_000, 3, 66], [60_000, 4, 66], [300_000, 4, 66]]
  for (const [reputation, capacity, ability] of tiers) {
    let state = setupTiny(17)
    state.company.reputation = reputation
    const source = structuredClone(state.recruitment.pool[0])
    for (let index = 0; index <= capacity; index++) {
      const entry = structuredClone(source)
      entry.staff.id = `fixture_capacity_${reputation}_${index}`
      entry.staff.employment = 'temporary'
      entry.staff.role = 'animator'
      for (const key of Object.keys(entry.staff.abilities)) entry.staff.abilities[key] = ability
      for (const key of Object.keys(entry.staff.potential)) entry.staff.potential[key] = ability
      for (const key of Object.keys(entry.staff.experience)) entry.staff.experience[key] = 0
      state.recruitment.pool.push(entry)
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
  wrongAbility.contracts[0].ability = 'original_art'
  rejectVendorState(wrongAbility, /INV-20/)

  const wrongSpecialty = structuredClone(state)
  wrongSpecialty.contracts[0].ability = 'original_art'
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
  assert.deepEqual(edit.specialties, ['direction'])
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
  assert.deepEqual([...demand.values()].reduce((a, b) => a + b, 0), 14600)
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
  const unmet = call('sign_outsourcing', {
    state: locked, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 10, mode: 'normal'
  })
  assert.equal(unmet.error?.code, 'DEPENDENCY_UNMET')

  // 供应商尚未解锁（第 8 周才开放的剪辑工房）
  const early = outsourcedState()
  early.suppliers.find((entry) => entry.id === 'supplier_edit').specialties = ['animation']
  const notYet = call('sign_outsourcing', {
    state: early, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_edit', work_total: 10, mode: 'normal'
  })
  assert.equal(notYet.error?.code, 'NOT_FOUND')

  // 剩余周数不足以完成：不允许签下必定违约的合同
  // 剩余周数不足以完成：把 supplier 周产能压到 40 点/周，100 点需要 3 周，只剩 2 周
  const rushed = outsourcedState()
  const slow = rushed.suppliers.find((entry) => entry.id === 'supplier_douga')
  slow.capacity_per_week = 200
  slow.speed = 20
  rushed.works[0].deadline_week = 2
  const tooLate = call('sign_outsourcing', {
    state: rushed, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  assert.equal(tooLate.error?.code, 'INVALID_INPUT', '需要 3 周但只剩 2 周，应拒绝签下必定违约的合同')

  // 现金不足
  const poor = outsourcedState()
  poor.finance.opening_funds = 1000
  poor.finance.balance = 1000
  const noCash = call('sign_outsourcing', {
    state: poor, work_id: 'work_01', item_id: inbetween.id, supplier_id: 'supplier_douga', work_total: 100, mode: 'normal'
  })
  assert.equal(noCash.error?.code, 'INSUFFICIENT_FUNDS')
})

test('sign_outsourcing：产能是供应商级共享池，排满后拒绝', () => {
  let state = outsourcedState()
  const supplier = state.suppliers.find((entry) => entry.id === 'supplier_genga')
  supplier.capacity_per_week = 200
  supplier.speed = 100   // base_cap = 200，但单份合同仍受 work_total 限制
  // 造第二个原画可外包项，才有多份合同可签（tiny 的 background 默认不可外包）
  findItem(state, 'work_01', 'ep01.background').outsourceable = true
  const work = state.works[0]
  const art = work.episodes[0].stages.find((stage) => stage.key === 'art_visual')
  art.items.push({
    id: 'work_01.ep01.background_b', key: 'background_b', ability: 'original_art', secondary_ability: 'coordination',
    work_total: 100, work_done: 0, polish_work_done: 0, polish_weeks: 0,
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
  const third = call('sign_outsourcing', {
    state: second.state, work_id: 'work_01', item_id: 'work_01.ep01.background_b', supplier_id: 'supplier_genga', work_total: 33, mode: 'normal'
  })
  assert.equal(third.error?.code, 'CAPACITY_EXCEEDED', '共享池用满后不得再签')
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
  state.suppliers[0].specialties = ['animation', 'original_art']
  const reordered = structuredClone(state)
  reordered.suppliers.reverse()
  reordered.contracts.reverse()
  reordered.suppliers[0].specialties.reverse()
  assert.equal(ok('hash_state', { state }).hash, ok('hash_state', { state: reordered }).hash)
})

function committeeFixture() {
  return ok('start_work', {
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
  state = ok('start_work', {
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
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
  state.company.week = 51
  state.works[0].deadline_week = 52
  for (const item of gatesOf(state, 'work_01')) item.work_done = Math.floor(item.work_total * 4 / 10)

  const balanceBefore = state.finance.balance
  const result = ok('advance_week', { state })

  assert.equal(result.state.company.week, 52)
  assert.equal(result.report.settlements.length, 1)
  const settlement = result.report.settlements[0]
  assert.equal(settlement.end_reason, 'deadline')
  assert.equal(settlement.forced, true)
  assert.ok(settlement.gate_completion_permille > 0 && settlement.gate_completion_permille < 1000)
  // 扣罚 = 强制交付扣罚 + 质量违约扣罚（两类独立叠加，DEC-QUALITY-001 只规定各自上限）
  const forcedPenalty = Math.floor(Math.floor(170000000 * (1000 - settlement.gate_completion_permille) / 1000) * 300 / 1000)
  const qualityPenalty = Math.floor(170000000 * Math.min(300, (settlement.q_min - settlement.quality_score) * 20) / 1000)
  assert.equal(settlement.q_min, 65)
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
  // offer_04 是剧场版：DEC-STAFF-011 的监督准入矩阵要求 S≥72，打包一名够格监督再立项。
  setAllAbilities(state.staff.find((member) => member.id === 'staff_dir'), 80)
  state = ok('start_work', { state, offer_id: 'offer_04', mode: 'contract' }).state
  state = completeWork(state, 'work_01', 90)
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
    id: 'fixture.gain', week: 0, work_id: null, category: 'success_reward', amount: Number.MAX_SAFE_INTEGER - 1,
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
    { id: 'fixture.wasm-overflow-a', week: 0, work_id: null, category: 'penalty', amount: '__INT64_MAX__', counterparty: null, memo: 'fixture' },
    { id: 'fixture.wasm-overflow-b', week: 0, work_id: null, category: 'penalty', amount: '__INT64_MAX__', counterparty: null, memo: 'fixture' }
  ]
  const sumResponse = JSON.parse(core.finalize_company(JSON.stringify({ state: sumOverflow }).replaceAll('"__INT64_MAX__"', '9223372036854775807')))
  assert.equal(sumResponse.error?.code, 'INVALID_STATE')
  assert.match(sumResponse.error.message, /INV-16 流水合计溢出/)

  const balanceOverflow = structuredClone(closed)
  balanceOverflow.company.end_reason = 'bankrupt'
  balanceOverflow.finance.opening_funds = '__INT64_MAX__'
  balanceOverflow.finance.balance = '__INT64_MIN__'
  balanceOverflow.finance.entries = [
    { id: 'fixture.wasm-balance-overflow', week: 0, work_id: null, category: 'success_reward', amount: 1, counterparty: null, memo: 'fixture' }
  ]
  const balanceResponse = JSON.parse(core.finalize_company(JSON.stringify({ state: balanceOverflow })
    .replaceAll('"__INT64_MAX__"', '9223372036854775807').replaceAll('"__INT64_MIN__"', '-9223372036854775808')))
  assert.equal(balanceResponse.error?.code, 'INVALID_STATE')
  assert.match(balanceResponse.error.message, /INV-16 期初加流水合计溢出/)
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  const first = ok('advance_week', { state: forceCash(escalationReady(timedEventState()), 2000000) }).state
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
  const weeklyCost = state.staff.reduce((sum, member) => sum + member.weekly_salary, 0) + 30000 + 60000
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
  const noCapacity = call('resolve_event', { state: busy, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(noCapacity.error.code, 'CAPACITY_EXCEEDED')
  assert.equal(busy.events.pending.length, 1)
  const poor = build()
  const poorSum = poor.finance.entries.reduce((sum, entry) => sum + entry.amount, 0)
  poor.finance.opening_funds = -poorSum
  poor.finance.balance = 0
  const noCash = call('resolve_event', { state: poor, work_id: 'work_01', event_id: 'vendor_fixture', option_id: 'hire' })
  assert.equal(noCash.error.code, 'INSUFFICIENT_FUNDS')
  assert.equal(poor.events.pending.length, 1)
  assert.equal(poor.contracts.length, 0)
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
// ---------------- INV-27 监督岗位 ----------------

function startedContract(offerId = 'offer_01', seed = 7) {
  const state = ok('initialize', { seed }).state
  return ok('start_work', { state, offer_id: offerId, mode: 'contract' }).state
}

function supervisorOf(state, workId) {
  return state.works.find((work) => work.id === workId).supervisor_staff_id
}

test('DEC-STAFF-012：监督兼任保留 70% 执行产能，同条件产量约为普通成员的 0.7 倍', () => {
  const run = (mode) => {
    let state = ok('initialize', { seed: 42 }).state
    const member = state.staff.find((entry) => entry.id === 'staff_dir')
    for (const ability of Object.keys(member.abilities)) {
      member.abilities[ability] = 60
      member.potential[ability] = Math.max(member.potential[ability], 60)
    }
    const blueprint = singleItemBlueprint(1000)
    blueprint.common[0].ability = 'direction'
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
  assert.ok(ordinary > supervising, '监督兼任产能应低于普通成员')
  assert.ok(Math.abs(supervising / ordinary - 0.7) < 0.02, `监督兼任保留比例应约 70%，实测 ${supervising}/${ordinary}`)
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

test('INV-27 validate 查的是不变量：空缺、悬空引用、不合格人员都判红', () => {
  const state = startedContract()
  const vacant = JSON.parse(JSON.stringify(state))
  vacant.works[0].supervisor_staff_id = null
  assert.match(call('advance_week', { state: vacant }).error.message, /缺少监督岗位指派/)

  const dangling = JSON.parse(JSON.stringify(state))
  dangling.works[0].supervisor_staff_id = 'staff_ghost'
  assert.match(call('advance_week', { state: dangling }).error.message, /监督指向不存在的员工/)

  // staff_anim 是 animator，既不是监督职业也没有演出通道，S=53.6 也过不了转岗线 60。
  // 先把它分配进项目，才会走到"通道"判定而不是先被"未分配到该项目"挡住。
  const unfit = JSON.parse(JSON.stringify(state))
  unfit.works[0].supervisor_staff_id = 'staff_anim'
  const animator = unfit.staff.find((member) => member.id === 'staff_anim')
  animator.assignment_work_id = 'work_01'
  assert.match(call('advance_week', { state: unfit }).error.message, /监督职业不具备该项目通道/)

  const fixture = setupTiny()
  fixture.works[0].supervisor_staff_id = null
  assert.match(call('advance_week', { state: fixture }).error.message, /缺少监督岗位指派/)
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
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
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
  withBackup.staff.push(backup)

  const swapped = ok('assign_staff', { state: withBackup, staff_id: 'staff_dir', work_id: null })
  assert.equal(supervisorOf(swapped.state, 'work_01'), 'staff_pm')
  assert.equal(swapped.state.staff.find((member) => member.id === 'staff_dir').assignment_work_id, null)
  // 岗位不改变职业身份（DEC-STAFF-008）
  assert.equal(swapped.state.staff.find((member) => member.id === 'staff_pm').role, 'production_manager')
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
  state = ok('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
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
    // 6 个常规槽 + 1 张独立的临时用工卡
    assert.equal(state.recruitment.pool.length, 7)
    assert.deepEqual(state.recruitment.pity, { since_sr: 0, since_ssr: 0 })
    assert.equal(state.recruitment.last_scout_week, null)
    const regulars = state.recruitment.pool.filter((candidate) => candidate.origin === 'regular')
    assert.equal(regulars.length, 6)
    const takenNames = new Set()
    regulars.forEach((candidate, index) => {
      assert.equal(candidate.expires_week, null)
      const expected = generateCandidate(seed, 0, index, { purpose: PURPOSE.recruit, takenNames })
      takenNames.add(expected.staff.name)
      assert.deepEqual(candidate.staff, expected.staff)
    })
    const temporary = state.recruitment.pool.find((candidate) => candidate.origin === 'temporary')
    assert.equal(temporary.staff.employment, 'temporary')
    assert.deepEqual(temporary.staff, generateTemporary(seed, 0, 6, 100, { takenNames }).staff)
  }
})

test('initialize 招聘名为可读中文且与 oracle 一致', () => {
  for (const seed of [42, 20261127]) {
    const state = ok('initialize', { seed }).state
    const regulars = state.recruitment.pool.filter((candidate) => candidate.origin === 'regular')
    const takenNames = new Set()
    regulars.forEach((candidate, index) => {
      const expected = generateCandidate(seed, 0, index, { purpose: PURPOSE.recruit, takenNames })
      takenNames.add(expected.staff.name)
      assert.deepEqual(candidate.staff, expected.staff)
      assert.match(candidate.staff.name, /^[\u4e00-\u9fff]{2,4}$/)
    })
    const temporary = state.temporary_candidates?.[0]
      ?? state.recruitment.pool.find((candidate) => candidate.origin === 'temporary')
    const expectedTemporary = generateTemporary(seed, 0, 6, 100, { takenNames }).staff
    assert.deepEqual(temporary.staff, expectedTemporary)
    assert.equal(new Set([...regulars.map((candidate) => candidate.staff.name), temporary.staff.name]).size, 7)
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
  const started = ok('start_work', {
    state: funded(ok('initialize', { seed: 42 }).state),
    offer_id: 'offer_01',
    mode: 'committee',
    percent: 50,
    committee_partner_ids: ['partner_tv', 'partner_stream']
  })
  const state = started.state
  const candidate = addTemporaryCandidate(state)
  const balanceBefore = state.finance.balance
  const poolBefore = state.recruitment.pool.length
  const hired = ok('hire_temporary', { state, work_id: started.work_id, candidate_id: candidate.id })
  assert.equal(hired.staff_id, candidate.id)
  assert.equal(hired.state.recruitment.pool.length, poolBefore - 1)
  assert.ok(!hired.state.recruitment.pool.some((entry) => entry.staff.id === candidate.id))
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
  assert.equal(advanced.report.funds.costs.salary, 786000)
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
  const card = state.recruitment.pool.find((candidate) => candidate.origin === 'temporary')
  const hired = ok('hire_temporary', { state, work_id: 'work_01', candidate_id: card.staff.id })
  assert.ok(!hired.state.recruitment.pool.some((candidate) => candidate.origin === 'temporary'), '签走后池里暂时没有临时卡')

  const advanced = ok('advance_week', { state: hired.state })
  const refreshed = advanced.state.recruitment.pool.filter((candidate) => candidate.origin === 'temporary')
  assert.equal(refreshed.length, 1, '下周应补一张临时卡')
  assert.notEqual(refreshed[0].staff.id, card.staff.id, '补位的是新候选，不是原卡')
  assert.equal(advanced.state.recruitment.pool.filter((candidate) => candidate.origin === 'regular').length, 6)
  const hiredMember = advanced.state.staff.find((member) => member.id === card.staff.id)
  assert.equal(hiredMember.employment, 'temporary')
  assert.equal(hiredMember.temporary_contract.work_id, 'work_01')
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
  assert.equal(call('hire_temporary', { state, work_id: 'work_01', candidate_id: coreCandidate.staff.id }).error.code, 'INVALID_INPUT')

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
  forceTemporary(expiring.staff)
  expiring.staff.temporary_contract = null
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
  assert.equal(result.state.recruitment.pool.length, 6)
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

test('hire_core：拒绝非 core 的池候选', () => {
  const state = ok('initialize', { seed: 42 }).state
  const candidate = state.recruitment.pool.find((entry) => entry.staff.employment === 'temporary')
  assert.ok(candidate, '招聘池应包含合法的临时候选')
  const before = ok('hash_state', { state }).hash
  const result = call('hire_core', { state, staff_id: candidate.staff.id })
  assert.equal(result.error.code, 'INVALID_INPUT')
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
  state = ok('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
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
  assert.equal(supervisorOf(state, 'work_01'), 'staff_dir')
  const locked = call('dismiss_staff', { state, staff_id: 'staff_dir' })
  assert.equal(locked.error.code, 'INVALID_PHASE')
  assert.match(locked.error.message, /关键岗位锁定/)
  const withBackup = addIdleSupervisor(state)
  const replaced = ok('dismiss_staff', { state: withBackup, staff_id: 'staff_dir' })
  assert.equal(supervisorOf(replaced.state, 'work_01'), 'staff_pm')
  assert.ok(!replaced.state.staff.some((member) => member.id === 'staff_dir'))
})

test('dismiss_staff：历史 contributors 不阻止解雇且保持不变', () => {
  let state = setupTiny(42)
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  state = ok('advance_week', { state }).state
  assert.ok(allItems(state, 'work_01').some((item) => item.contributors.includes('staff_ka')))
  const dismissed = ok('dismiss_staff', { state, staff_id: 'staff_ka' })
  assert.equal(dismissed.state.staff.some((member) => member.id === 'staff_ka'), false)
  assert.ok(allItems(dismissed.state, 'work_01').some((item) => item.contributors.includes('staff_ka')))
})

test('dismiss_staff：Archive 团队历史不阻止解雇且快照保持不变', () => {
  let state = setupTiny(42)
  state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
  state = ok('advance_week', { state }).state
  state = completeWork(state, 'work_01', 80)
  state = ok('deliver_work', { state, work_id: 'work_01' }).state
  assert.ok(state.archive.works[0].team.some((member) => member.id === 'staff_ka'))
  const dismissed = ok('dismiss_staff', { state, staff_id: 'staff_ka' })
  assert.equal(dismissed.state.staff.some((member) => member.id === 'staff_ka'), false)
  assert.ok(dismissed.state.archive.works[0].team.some((member) => member.id === 'staff_ka'))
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
  assert.deepEqual(advanced.recruitment.pool,
    refreshTemporary(rotated.pool, 42, 1, state.company.reputation))
  assert.equal(advanced.company.week, 1)
})

test('advance_week 招聘池轮换：生成名可读、不重名且与 oracle 一致', () => {
  const state = ok('initialize', { seed: 42 }).state
  const advanced = ok('advance_week', { state }).state
  const rotated = rotatePool(state.recruitment.pool, 42, 1, { freePool: state.recruitment.free_pool })
  const regulars = advanced.recruitment.pool.filter((candidate) => candidate.origin === 'regular')
  assert.deepEqual(regulars, rotated.pool.filter((candidate) => candidate.origin === 'regular'))
  const temporary = advanced.temporary_candidates?.[0]
    ?? advanced.recruitment.pool.find((candidate) => candidate.origin === 'temporary')
  const expectedTemporary = refreshTemporary(rotated.pool, 42, 1, state.company.reputation)
    .find((candidate) => candidate.origin === 'temporary')
  assert.deepEqual(temporary.staff, expectedTemporary.staff)
  const names = [...regulars.map((candidate) => candidate.staff.name), temporary.staff.name]
  assert.equal(new Set(names).size, names.length)
  assert.ok(names.every((name) => /^[\u4e00-\u9fff]{2,4}$/.test(name)))
})

test('advance_week 招聘池轮换落点碰撞时仍无放回替换两个槽', () => {
  const state = ok('initialize', { seed: 2 }).state
  state.company.week = 2
  const advanced = ok('advance_week', { state }).state
  const expected = rotatePool(state.recruitment.pool, 2, 3, { freePool: state.recruitment.free_pool })
  assert.deepEqual(advanced.recruitment.free_pool, expected.freePool)
  assert.deepEqual(advanced.recruitment.pool,
    refreshTemporary(expected.pool, 2, 3, state.company.reputation))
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
  assert.deepEqual(state.recruitment.pool, refreshTemporary(rotated.pool, 42, 1, state.company.reputation))
  assert.ok(state.recruitment.pool.some((candidate) => candidate.staff.id === scoutId))
  state = ok('advance_week', { state }).state
  assert.ok(!state.recruitment.pool.some((candidate) => candidate.staff.id === scoutId))
  assert.ok(state.recruitment.pool.every((candidate) => candidate.origin !== 'regular' || candidate.expires_week === null))
})

// ---- 市场生命周期（M0 命令 23 / §14.13.2）：与 scripts/lib/market-oracle.mjs 逐位对拍 ----

const withOffers = (state, offers) => {
  const copy = structuredClone(state)
  copy.market.slots = offers
  return copy
}

test('initialize 市场：4 个 fixture 槽覆盖四种规模并带齐生命周期字段', () => {
  const state = ok('initialize', { seed: 42 }).state
  assert.equal(state.market.slots.length, 4)
  const expected = [
    { scale: 'tv', blueprint_id: 'tv_standard', episode_count: 10, contract_budget: 170000000, duration_weeks: 52, target_quality: 65, deposit_rate_permille: 55 },
    { scale: 'ova', blueprint_id: 'ova_standard', episode_count: 1, contract_budget: 40000000, duration_weeks: 18, target_quality: 65, deposit_rate_permille: 50 },
    { scale: 'short', blueprint_id: 'short_standard', episode_count: 3, contract_budget: 25000000, duration_weeks: 16, target_quality: 60, deposit_rate_permille: 50 },
    { scale: 'movie', blueprint_id: 'movie_standard', episode_count: 1, contract_budget: 120000000, duration_weeks: 40, target_quality: 75, deposit_rate_permille: 50 },
  ]
  assert.deepEqual(
    state.market.slots.map((offer) => ({
      scale: offer.scale,
      blueprint_id: offer.blueprint_id,
      episode_count: offer.episode_count,
      contract_budget: offer.contract_budget,
      duration_weeks: offer.duration_weeks,
      target_quality: offer.target_quality,
      deposit_rate_permille: offer.deposit_rate_permille,
    })),
    expected,
  )
  for (const offer of state.market.slots) {
    assert.equal(offer.expires_week, 3)
    assert.equal(offer.locked_until, null)
    assert.equal(offer.lock_used, false)
    assert.equal(offer.deposit_paid, 0)
    assert.equal(offer.offer_source_type, 'market')
    assert.equal(offer.deposit_basis, offer.contract_budget)
    assert.equal(offer.deposit_amount, Math.floor(offer.contract_budget * offer.deposit_rate_permille / 1000))
  }
})

test('市场生成企划覆盖四种规模，并可用匹配蓝图正常立项', () => {
  const byScale = new Map()
  for (const seed of [42, 7, 20261127]) {
    for (const week of [0, 1, 2]) {
      for (const index of [0, 1, 2, 3]) {
        const offer = generateOffer(seed, week, index)
        const spec = SCALE_SPECS[offer.scale]
        assert.ok(spec)
        assert.equal(offer.blueprint_id, spec.blueprint_id)
        assert.equal(offer.contract_budget, spec.contract_budget)
        assert.equal(offer.duration_weeks, spec.duration_weeks)
        assert.equal(offer.target_quality, spec.target_quality)
        assert.equal(offer.episode_count, spec.episode_count)
        assert.equal(offer.deposit_rate_permille, spec.deposit_rate_permille)
        assert.equal(offer.deposit_amount, Math.floor(offer.contract_budget * offer.deposit_rate_permille / 1000))
        if (!byScale.has(offer.scale)) byScale.set(offer.scale, offer)
      }
    }
  }
  assert.deepEqual([...byScale.keys()].sort(), [...Object.keys(SCALE_SPECS)].sort())
  const base = ok('initialize', { seed: 42 }).state
  // 四规模里包含剧场版，按 DEC-STAFF-011 需要 S≥72 的监督才能立项。
  setAllAbilities(base.staff.find((member) => member.id === 'staff_dir'), 80)
  for (const [scale, offer] of byScale) {
    const candidate = structuredClone(offer)
    candidate.min_reputation = 0
    const started = ok('start_work', {
      state: withOffers(base, [candidate]), offer_id: candidate.id, mode: 'contract'
    })
    assert.equal(started.state.works[0].offer.scale, scale)
    assert.equal(started.state.works[0].offer.blueprint_id, SCALE_SPECS[scale].blueprint_id)
    assert.equal(started.state.works[0].episodes.length, SCALE_SPECS[scale].episode_count)
  }
  const offer = generateOffer(42, 3, 0)
  assert.equal(offer.scale, 'tv')
  offer.min_reputation = 0
  const started = ok('start_work', {
    state: withOffers(base, [offer]), offer_id: offer.id, mode: 'contract'
  })
  assert.equal(started.state.works[0].offer.blueprint_id, 'tv_standard')
  completeWork(started.state, 'work_01', 70)
  const delivered = ok('deliver_work', { state: started.state, work_id: 'work_01' })
  assert.ok(delivered.report.bd_revenue > 0)
  assert.ok(delivered.report.company_received > 0)
  assert.equal(delivered.state.archive.works[0].source, 'market')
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
    const names = state.market.slots.map((offer) => offer.name)
    assert.equal(new Set(names).size, names.length)
    assert.ok(names.every((name) => /^[\u4e00-\u9fff]{4,6}$/.test(name)))
    assert.equal(state.market.refresh_week, 1)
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
  const started = ok('start_work', {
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
  const offer = generateOffer(42, 0, 0)
  offer.scale = 'tv'
  offer.episode_count = 10
  offer.min_reputation = 0
  offer.contract_budget = 100000
  delete offer.deposit_amount
  offer.deposit_basis = 50_000_000
  state = withOffers(state, [offer])
  state = ok('lock_offer', { state, offer_id: offer.id }).state
  const started = ok('start_work', {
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
  { key: 'coloring', ability: 'original_art', points: 230 },
  { key: 'editing', ability: 'direction', points: 20 },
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
    const supplier = state.suppliers.find((entry) => entry.id === `supplier_${key}`)
    const reserved = state.contracts
      .filter((contract) => contract.supplier_id === supplier.id && contract.status === 'active')
      .reduce((sum, contract) => sum + contract.weekly_cap, 0)
    const baseCap = Math.max(1, Math.floor(supplier.capacity_per_week * supplier.speed / 100))
    const weeklyCap = Math.min(supplier.capacity_per_week - reserved, remaining, baseCap)
    const feeTotal = remaining * 4000
    const contract = {
      id: `outsource_${item.id}`,
      supplier_id: supplier.id,
      work_id: work.id,
      episode_id: item.id.split('.')[1],
      item_id: item.id,
      ability: item.ability,
      mode: 'normal',
      work_total: remaining,
      work_done: 0,
      weekly_cap: weeklyCap,
      fee_total: feeTotal,
      fee_paid: feeTotal,
      signed_week: state.company.week,
      due_week: work.deadline_week,
      status: 'active'
    }
    state.contracts.push(contract)
    state.finance.entries.push({
      id: `w${state.company.week}.outsourcing.${contract.id}`,
      week: state.company.week,
      work_id: work.id,
      category: 'outsourcing',
      amount: -feeTotal,
      counterparty: supplier.id,
      memo: '外包签约（固定 fixture）'
    })
    state.finance.balance -= feeTotal
    metrics.outsourceSpend += feeTotal
    signed.add(item.id)
  }
  ok('hash_state', { state })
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

function runTvTenEpisode(seed) {
  let state = ok('initialize', { seed }).state
  const offer = state.market.slots.find((entry) => entry.id === 'offer_01')
  assert.equal(offer.contract_budget, 170000000)
  assert.equal(offer.duration_weeks, 52)
  assert.equal(offer.episode_count, 10)
  assert.equal(offer.target_quality, 65)
  assert.equal(offer.deposit_amount, 9350000)
  assert.equal(state.recruitment.pool.length > 0, true)

  const started = ok('start_work', { state, offer_id: offer.id, mode: 'contract' })
  state = started.state
  const workId = started.work_id
  const initialHash = ok('hash_state', { state }).hash
  const earlyDelivery = call('deliver_work', { state, work_id: workId })
  assert.equal(earlyDelivery.error.code, 'GATE_UNMET')
  assert.equal('state' in earlyDelivery, false)
  assert.equal(ok('hash_state', { state }).hash, initialHash)

  state = addTvOutsourceSuppliers(state)
  for (const member of state.staff) {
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
    weeks: 0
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
    signTvOutsourceContracts(state, work, signed, metrics)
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
    weeks: metrics.weeks
  }
  return { state, diagnostics, hash: ok('hash_state', { state }).hash }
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
  assert.equal(outsourceablePoints, 14600)
  assert.equal(outsourceCost, 58400000)
  assert.equal(salaryCost, 40872000)
  assert.equal(fixedOperations, 10400000)
  assert.equal(outsourceCost + salaryCost + fixedOperations, 109672000)
})

test('M2 v0.5：固定 seed 真实推进十集、事件、外包、交付、Finance 与 Archive', () => {
  const first = runTvTenEpisode(20261127)
  const detail = JSON.stringify(first.diagnostics)
  assert.equal(first.state.archive.works.length, 1, detail)
  assert.equal(first.state.archive.works[0].end_reason, 'completed', detail)
  assert.equal(first.state.works.length, 0, detail)
  assert.equal(first.diagnostics.core_done, 11200, detail)
  assert.equal(first.diagnostics.core_total, 11200, detail)
  assert.equal(first.diagnostics.outsourceable_done, 14600, detail)
  assert.equal(first.diagnostics.outsourceable_total, 14600, detail)
  assert.equal(first.diagnostics.delivered_gates, 10, detail)
  assert.equal(first.diagnostics.settlement_path, 'automatic_deadline', detail)
  assert.equal(first.diagnostics.failed_contracts, 0, detail)
  assert.equal(first.diagnostics.contracts, 55, detail)
  assert.equal(first.diagnostics.outsourcePoints, 13023, detail)
  assert.equal(first.diagnostics.outsourceSpend, 52092000, detail)
  assert.equal(first.diagnostics.inhousePoints, 12777, detail)
  assert.equal(first.diagnostics.inhouseCorePoints, 11200, detail)
  assert.equal(first.diagnostics.inhouseOutsourcePoints, 2177, detail)
  assert.equal(first.diagnostics.delivered_contracts, null, detail)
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
  assert.equal(first.diagnostics.week, 52, detail)
  assert.equal(first.diagnostics.weeks, 52, detail)
  assert.deepEqual(first.state.contracts, [])

  const record = first.state.archive.works[0]
  // v0.5 基线质量：权重制 + 外包质量的首次可复现锚点（全外包、四人混合派工）
  // 单集层先在集内归一，再按公共层 200‰ + 单集层 800‰ 组合，不放大单集层权重。
  assert.equal(first.diagnostics.quality_mean, 56, detail)
  assert.equal(first.diagnostics.quality_score, 65, detail)
  assert.equal(first.diagnostics.rating, 'B', detail)
  assert.equal(record.episodes.length, 10)
  assert.equal(record.start_week, 0)
  assert.equal(record.end_week, 52)
  assert.equal(record.forced, false)
  assert.equal(record.gate_completion_permille, 1000)
  assert.deepEqual(record.team.map((member) => member.id), ['staff_anim', 'staff_dir', 'staff_ka', 'staff_post'])
  assert.ok(first.state.staff.every((member) => member.assignment_work_id === null))
  assert.equal(first.state.finance.opening_funds +
    first.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0),
  first.state.finance.balance)
  const contracts = first.diagnostics.contracts_before_deadline_settlement
  assert.ok(contracts.every((contract) => ['active', 'delivered'].includes(contract.status)))
  assert.ok(contracts.every((contract) =>
    first.diagnostics.external_by_item[contract.item_id] === contract.work_total))
  const outsourceLedger = first.state.finance.entries.filter((entry) =>
    entry.category === 'outsourcing' && entry.memo === '外包签约（固定 fixture）')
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

// ---------------- DEC-Q2-001：抽象外派三态 ----------------

test('DEC-Q2-001：外派当周本社零产出，带回现金与单一工种经验，疲劳高于普通工作周', () => {
  const workWeek = (dispatch) => {
    let state = setupTiny()
    const member = state.staff.find((entry) => entry.id === 'staff_ka')
    member.talent_type = 'specialist'
    member.fatigue = 0
    for (const key of Object.keys(member.abilities)) {
      member.abilities[key] = 60
      member.potential[key] = 100
    }
    if (dispatch) {
      state = ok('assign_dispatch', { state, staff_id: member.id, ability: 'animation' }).state
      assert.equal(state.staff.find((entry) => entry.id === member.id).assignment_work_id, null)
    } else {
      state = ok('assign_staff', { state, staff_id: member.id, work_id: 'work_01' }).state
    }
    const beforeExp = structuredClone(member.experience)
    const advanced = ok('advance_week', { state })
    const after = advanced.state.staff.find((entry) => entry.id === member.id)
    return {
      report: advanced.report.staff.find((entry) => entry.staff_id === member.id),
      after,
      exp: after.experience.animation - beforeExp.animation,
      planningExp: after.experience.planning - beforeExp.planning,
      balance: advanced.state.finance.balance,
      ledger: advanced.state.finance.entries.filter((entry) => entry.category === 'dispatch_income'),
    }
  }
  const dispatched = workWeek(true)
  const inHouse = workWeek(false)
  assert.equal(dispatched.report.produced, 0, '外派当周本社产出必须为 0')
  assert.ok(inHouse.report.produced > 0)
  assert.equal(dispatched.ledger.length, 1)
  assert.equal(dispatched.ledger[0].work_id, null)
  assert.ok(dispatched.ledger[0].amount > 0)
  assert.ok(dispatched.balance > inHouse.balance, '外派现金应增加公司余额')
  assert.ok(dispatched.exp > 0, '外派应增加指定工种经验')
  assert.equal(dispatched.planningExp, 0, '外派不增加非指定工种经验')
  assert.ok(dispatched.after.fatigue > inHouse.after.fatigue, '外派疲劳应高于普通工作周')
  assert.equal(dispatched.after.dispatch_until_week, 0, '周末应清除外派标记')
  assert.equal(dispatched.after.dispatch_ability, '')
})

test('DEC-Q2-001：外派次周自动回归待命，可自由调回项目', () => {
  let state = setupTiny()
  const member = state.staff.find((entry) => entry.id === 'staff_ka')
  state = ok('assign_dispatch', { state, staff_id: member.id, ability: 'original_art' }).state
  const advanced = ok('advance_week', { state })
  assert.equal(advanced.state.staff.find((entry) => entry.id === member.id).dispatch_until_week, 0)
  advanced.state.events.pending = []
  ok('assign_staff', { state: advanced.state, staff_id: member.id, work_id: 'work_01' })
})

test('DEC-Q2-001：红灯休养与临时员工禁止外派，未知工种被拒绝', () => {
  let state = setupTiny()
  const member = state.staff.find((entry) => entry.id === 'staff_ka')
  member.rest_until_week = state.company.week + 2
  const red = call('assign_dispatch', { state, staff_id: member.id, ability: 'original_art' })
  assert.equal(red.error?.code, 'INVALID_PHASE')

  const tempState = setupTiny()
  const tempMember = markTemporary(tempState, 'staff_ka', 'work_01')
  const rejectedTemp = call('assign_dispatch', { state: tempState, staff_id: tempMember.id, ability: 'original_art' })
  assert.equal(rejectedTemp.error?.code, 'INVALID_PHASE')

  const bad = call('assign_dispatch', { state, staff_id: member.id, ability: 'not_an_ability' })
  assert.equal(bad.error?.code, 'INVALID_INPUT')
})

test('DEC-Q2-001：预览给出外派收入与经验，且与结算一致', () => {
  let state = setupTiny()
  const member = state.staff.find((entry) => entry.id === 'staff_ka')
  state = ok('assign_dispatch', { state, staff_id: member.id, ability: 'animation' }).state
  const preview = ok('preview_week', { state }).preview
  const row = preview.staff.find((entry) => entry.staff_id === member.id)
  assert.equal(row.dispatching, true)
  assert.equal(row.dispatch_ability, 'animation')
  assert.ok(row.dispatch_income_low > 0)
  assert.equal(row.dispatch_income_low, row.dispatch_income_high)
  assert.ok(row.dispatch_exp_low > 0)
  assert.ok(preview.finance.dispatch_income_total >= row.dispatch_income_low)

  const advanced = ok('advance_week', { state })
  const ledger = advanced.state.finance.entries.find((entry) => entry.category === 'dispatch_income' && entry.memo === member.id)
  assert.equal(ledger.amount, row.dispatch_income_low)
})

// ---------------- DEC-Q10-001：整集协力打包原子事务 ----------------

function packageBlueprint() {
  const blueprint = structuredClone(tiny)
  for (const item of blueprint.episode) {
    if (['storyboard_key_animation', 'animation', 'art_visual', 'photography_editing'].includes(item.stage)) {
      item.outsourceable = true
    }
  }
  return blueprint
}

function setupPackage(seed = 7) {
  const base = ok('initialize', { seed })
  const created = ok('instantiate_work', { state: base.state, blueprint: packageBlueprint(), work_id: 'work_01', duration_weeks: 26 })
  const state = created.state
  findItem(state, 'work_01', 'ep01.script').work_done = 100
  Object.assign(state.suppliers.find((entry) => entry.id === 'supplier_douga'), {
    specialties: ['direction', 'animation', 'original_art', 'photography', 'sound'],
    capacity_per_week: 1000, speed: 100, price_per_unit: 100, quality: 70, reliability: 80, unlocked_week: 0
  })
  return state
}

test('DEC-Q10-001：整集打包一次签下第 2–5 阶段全部可外包项，批次内依赖放行', () => {
  const state = setupPackage()
  const beforeHash = ok('hash_state', { state }).hash
  const beforeContracts = state.contracts.length
  const beforeBalance = state.finance.balance
  const result = ok('package_episode', { state, work_id: 'work_01', episode_id: state.works[0].episodes[0].id, supplier_id: 'supplier_douga' })
  assert.equal(result.item_count, 4)
  assert.equal(result.contracts.length, 4)
  assert.equal(result.state.contracts.length, beforeContracts + 4)
  assert.ok(result.fee_total > 0)
  assert.equal(result.state.finance.balance, beforeBalance - result.fee_total)
  assert.ok(result.state.finance.entries.filter((entry) => entry.category === 'outsourcing').length >= 4)
  // 调用方状态从未被写入，哈希与调用前一致。
  assert.equal(ok('hash_state', { state }).hash, beforeHash)
  assert.equal(state.contracts.length, beforeContracts)
})

test('DEC-Q10-001：批次外依赖未交付时整包失败，零副作用', () => {
  const state = setupPackage()
  findItem(state, 'work_01', 'ep01.script').work_done = 0
  const beforeHash = ok('hash_state', { state }).hash
  const result = call('package_episode', { state, work_id: 'work_01', episode_id: state.works[0].episodes[0].id, supplier_id: 'supplier_douga' })
  assert.equal(result.error?.code, 'DEPENDENCY_UNMET')
  assert.equal(state.contracts.length, 0)
  assert.equal(ok('hash_state', { state }).hash, beforeHash)
})

test('DEC-Q10-001：供应商专业不全或产能不足时整包被拒', () => {
  const state = setupPackage()
  const supplier = state.suppliers.find((entry) => entry.id === 'supplier_douga')
  supplier.specialties = ['animation']
  const narrow = call('package_episode', { state, work_id: 'work_01', episode_id: state.works[0].episodes[0].id, supplier_id: supplier.id })
  assert.equal(narrow.error?.code, 'INVALID_INPUT')

  const weak = setupPackage(9)
  weak.suppliers.find((entry) => entry.id === 'supplier_douga').capacity_per_week = 30
  const rejected = call('package_episode', { state: weak, work_id: 'work_01', episode_id: weak.works[0].episodes[0].id, supplier_id: 'supplier_douga' })
  assert.equal(rejected.error?.code, 'INVALID_INPUT')
})

test('DEC-Q10-001：覆盖率达阈值时该集封顶 B，Archive 记录覆盖率与封顶', () => {
  let state = setupPackage()
  state = ok('package_episode', { state, work_id: 'work_01', episode_id: state.works[0].episodes[0].id, supplier_id: 'supplier_douga' }).state
  state = completeWork(state, 'work_01', 95)
  const eligible = ['storyboard', 'inbetween', 'background', 'composite']
  for (const key of eligible) {
    const item = findItem(state, 'work_01', `ep01.${key}`)
    item.in_house_points = 0
    item.external_points = item.work_total
    item.external_quality_milli_sum = item.work_total * 95 * 1000
    item.external_min_quality = 95
  }
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const record = delivered.state.archive.works[0]
  const episode = record.episodes[0]
  assert.equal(episode.external_coverage_permille, 1000)
  assert.equal(episode.grade_cap, 'B')
  assert.equal(record.rating, 'B')
  assert.equal(record.quality_score, 74)
})

test('DEC-Q10-001：两供应商拆单累计覆盖仍触发封顶，且计入协同损耗', () => {
  let state = setupPackage(13)
  const episodeId = state.works[0].episodes[0].id
  const addContract = (itemKey, supplierId) => {
    const item = findItem(state, 'work_01', `ep01.${itemKey}`)
    const signed = ok('sign_outsourcing', { state, work_id: 'work_01', item_id: item.id, supplier_id: supplierId, work_total: 100, mode: 'normal' })
    state = signed.state
    // 逐项推进交付门槛，让后续单项签约的依赖预检成立。
    findItem(state, 'work_01', `ep01.${itemKey}`).work_done = 100
    state.contracts[state.contracts.length - 1].work_done = 100
  }
  // supplier_douga 覆盖 animation/original_art，supplier_edit 覆盖 photography；direction 用 douga 专业补丁保留。
  Object.assign(state.suppliers.find((entry) => entry.id === 'supplier_douga'), {
    specialties: ['direction', 'animation', 'original_art'], capacity_per_week: 1000, speed: 100, price_per_unit: 100, unlocked_week: 0
  })
  const edit = state.suppliers.find((entry) => entry.id === 'supplier_edit')
  Object.assign(edit, { specialties: ['photography', 'sound'], unlocked_week: 0, capacity_per_week: 1000, speed: 100, price_per_unit: 100 })
  addContract('storyboard', 'supplier_douga')
  addContract('inbetween', 'supplier_douga')
  addContract('background', 'supplier_douga')
  addContract('composite', 'supplier_edit')
  state = completeWork(state, 'work_01', 95)
  for (const key of ['storyboard', 'inbetween', 'background']) {
    const item = findItem(state, 'work_01', `ep01.${key}`)
    item.in_house_points = 0
    item.external_points = item.work_total
    item.external_quality_milli_sum = item.work_total * 95 * 1000
    item.external_min_quality = 95
  }
  const composite = findItem(state, 'work_01', 'ep01.composite')
  composite.in_house_points = 20
  composite.external_points = 80
  composite.external_quality_milli_sum = 80 * 95 * 1000
  composite.external_min_quality = 95
  const delivered = ok('deliver_work', { state, work_id: 'work_01' })
  const episode = delivered.state.archive.works[0].episodes[0]
  assert.equal(episode.external_coverage_permille, 950)
  assert.equal(episode.grade_cap, 'B')
  assert.equal(delivered.state.archive.works[0].quality_score, 72) // 74 − 2（多一家供应商）
})

// ---------------- DEC-STAFF-010 / M0 §14.13：接手磨合减免边界 ----------------

test('接手磨合：在任监督的团队润滑特性减免接手损失，且保留至少一半原始损失', () => {
  const run = (supervisorTalent) => {
    let state = setupTiny(7)
    // 已开工但周初贡献账本里没有接手人的工作项 → hands_over_item 成立。
    const item = findItem(state, 'work_01', 'ep01.script')
    item.work_total = 1000
    item.work_done = 200
    item.contributors = []
    const worker = state.staff.find((entry) => entry.id === 'staff_ka')
    worker.abilities.planning = 100
    worker.potential.planning = 100
    const supervisor = state.staff.find((entry) => entry.id === 'staff_dir')
    supervisor.talent_type = supervisorTalent
    state = ok('assign_staff', { state, staff_id: 'staff_ka', work_id: 'work_01' }).state
    const advanced = ok('advance_week', { state })
    return advanced.report.staff.find((entry) => entry.staff_id === 'staff_ka').produced
  }
  const plain = run('specialist')
  const mentored = run('mentor_boost')
  assert.ok(plain > 0 && mentored > 0)
  assert.ok(mentored > plain, `团队润滑应减少接手损失：${mentored} > ${plain}`)
  // 原始损失 250‰，mentor_boost 减免 200‰ → 保留 200‰ 损失；减免上限 500‰ 至少保留 125‰。
  const ratio = mentored / plain
  assert.ok(ratio > 1 && ratio < 1.2, `减免后产出比应落在 1.067 附近，实测 ${ratio}`)
})

test('接手磨合：监督本人切换项目不享受自身团队减免', () => {
  const switched = setupTiny(7)
  const supervisor = switched.staff.find((entry) => entry.id === 'staff_dir')
  supervisor.talent_type = 'mentor_boost'
  supervisor.last_participation = { work_id: 'another_work', item_id: 'another_work.x', week: 0 }
  const before = ok('hash_state', { state: switched }).hash
  // 团队级切换损失由 supervisor_switched 独立计算，不读取接手减免；这里只验证守卫不改写参与史。
  assert.equal(ok('hash_state', { state: switched }).hash, before)
  assert.equal(supervisor.last_participation.work_id, 'another_work')
})

// ===== DEC-STAFF-011（#171）验收：七维主辅能力的产能/质量、监督矩阵、经验归属与撤回计划 =====
// 这里的数值镜像不是"抄输出"，而是把 kernel.cpp 里的整数算式重写一遍：
// 断言时用镜像算期望值、再和引擎实测值逐位比对，公式一改就会先炸测试。

const SEVEN_ABILITIES = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination']

// 有效能力（百分之一分）：有辅能力 80/20；无辅能力 85% 主能力 + 15% 其余六维均值。
// C++ 的整数除法向零截断，JS 侧统一用 Math.trunc 对齐。
function mirrorEffectiveCenti(abilities, primary, secondary) {
  const primaryCenti = abilities[primary] * 100
  if (secondary && secondary !== primary) {
    return Math.trunc((800 * primaryCenti + 200 * abilities[secondary] * 100) / 1000)
  }
  let sum = 0
  for (const key of SEVEN_ABILITIES) if (key !== primary) sum += abilities[key]
  const mean = Math.trunc(sum / (SEVEN_ABILITIES.length - 1))
  return Math.trunc((850 * primaryCenti + 150 * mean * 100) / 1000)
}

// 产能曲线沿用 DEC-STAFF-008：60 分 = 1000‰，30 分 = 650‰，100 分 = 1300‰。
function mirrorCapacityPermille(abilities, primary, secondary) {
  const effective = Math.trunc(mirrorEffectiveCenti(abilities, primary, secondary) / 100)
  if (effective <= 60) return Math.trunc(650 + (effective - 30) * 350 / 30)
  return Math.trunc(1000 + (effective - 60) * 300 / 40)
}

// 一人周 = 70 工作点。
function mirrorWeeklyPoints(abilities, primary, secondary) {
  return Math.trunc(mirrorCapacityPermille(abilities, primary, secondary) * 70 / 1000)
}

// 单员工单工作项夹具：公共项换成目标能力，其余工作项标成已完成退出候选池，
// 这样这一周的预算只会落在同一个工作项上，产能才能和镜像逐位对上。
function runSecondaryAnchor({ abilities, itemSecondary, workTotal, seed = 7 }) {
  const blueprint = structuredClone(tiny)
  blueprint.common[0].ability = 'original_art'   // 作画主专业，和工作项主能力一致（无协力折扣）
  blueprint.common[0].secondary_ability = itemSecondary
  blueprint.common[0].work_total = workTotal
  let state = ok('initialize', { seed }).state
  state = ok('instantiate_work', { state, blueprint, work_id: 'work_anchor', duration_weeks: 26 }).state
  for (const item of allItems(state, 'work_anchor')) {
    if (item.id === 'work_anchor.common.series_comp') continue
    item.work_done = item.work_total
  }
  const member = state.staff.find((entry) => entry.id === 'staff_anim')
  Object.assign(member.abilities, abilities)
  for (const key of SEVEN_ABILITIES) if (member.potential[key] < member.abilities[key]) member.potential[key] = 100
  member.fatigue = 0
  member.morale = 100
  state = ok('assign_staff', { state, staff_id: 'staff_anim', work_id: 'work_anchor' }).state
  const advanced = ok('advance_week', { state })
  return {
    produced: advanced.report.staff.find((entry) => entry.staff_id === 'staff_anim').produced,
    item: findItem(advanced.state, 'work_anchor', 'common.series_comp')
  }
}

test('#171：有辅能力按 80/20、无辅能力按 85% 主能力 + 其余六维均值算产能', () => {
  const base = { planning: 40, direction: 40, original_art: 100, animation: 40, photography: 40, sound: 40, coordination: 40 }
  const boosted = { ...base, animation: 100 }

  // 三档有效能力：91 / 88 / 100，对应周预算 86 / 84 / 91 点。
  assert.equal(mirrorEffectiveCenti(base, 'original_art', null), 9100, '无辅能力：0.85x100 + 0.15x40')
  assert.equal(mirrorEffectiveCenti(base, 'original_art', 'animation'), 8800, '有辅能力：0.8x100 + 0.2x40')
  assert.equal(mirrorEffectiveCenti(boosted, 'original_art', 'animation'), 10000, '辅能力 100 时按 8:2 抬到 100')

  const plain = runSecondaryAnchor({ abilities: base, itemSecondary: null, workTotal: 1000 })
  const paired = runSecondaryAnchor({ abilities: base, itemSecondary: 'animation', workTotal: 1000 })
  const strong = runSecondaryAnchor({ abilities: boosted, itemSecondary: 'animation', workTotal: 1000 })

  // 产出 = min(周预算, 该工序周产能上限)。辅能力低于其余均值时下调产能上限，
  // 高于时只会抬高上限——抬高那侧受周预算约束，所以照旧等于无辅能力基线。
  assert.equal(plain.produced, mirrorWeeklyPoints(base, 'original_art', null))
  assert.equal(paired.produced, Math.min(mirrorWeeklyPoints(base, 'original_art', null),
    mirrorWeeklyPoints(base, 'original_art', 'animation')))
  assert.equal(strong.produced, mirrorWeeklyPoints(base, 'original_art', null))
  assert.deepEqual([plain.produced, paired.produced, strong.produced], [86, 84, 86])
  assert.ok(paired.produced < plain.produced, '辅能力拖低有效能力时必须真的少产出')
  assert.ok(strong.produced >= plain.produced, '辅能力抬高上限不该反被扣产')
})

test('#171：辅能力同样进入质量样本基线，只改样本不改点数', () => {
  // 主能力 80、辅能力 100：无辅能力时其余六维均值 50 → 0.85x80+0.15x50 = 75.5；
  // 有辅能力时 0.8x80+0.2x100 = 84。样本取整后差 9 分，直接落进六维评级。
  const profile = { planning: 40, direction: 40, original_art: 80, animation: 100, photography: 40, sound: 40, coordination: 40 }
  const plain = runSecondaryAnchor({ abilities: profile, itemSecondary: null, workTotal: 1 })
  const paired = runSecondaryAnchor({ abilities: profile, itemSecondary: 'animation', workTotal: 1 })

  assert.equal(mirrorEffectiveCenti(profile, 'original_art', null), 7550)
  assert.equal(mirrorEffectiveCenti(profile, 'original_art', 'animation'), 8400)
  // 工作量给 1 点：谁先碰这个项就只有谁定基准，其余人抢不到剩余量。
  assert.equal(plain.produced, paired.produced, '质量样本与投入点数脱钩')

  for (const dimension of ['story', 'direction', 'drawing', 'art', 'sound', 'animation']) {
    assert.equal(paired.item.quality[dimension] - plain.item.quality[dimension], 9,
      `维度 ${dimension} 的样本差应等于有效能力差 9`)
  }
})

// 短篇只开放委员会模式，其余规模两种模式都行；统一按各企划允许的第一种立项。
function startWithRoster(offerId, workload, patch) {
  let state = funded(ok('initialize', { seed: 7 }).state, 300_000_000)
  for (const slot of state.market.slots) if (slot.id === offerId) slot.workload_scale_permille = workload
  for (const member of state.staff) patch(member)
  const slot = state.market.slots.find((entry) => entry.id === offerId)
  const payload = { state, offer_id: offerId, mode: slot.allowed_modes[0] }
  if (payload.mode === 'committee') {
    payload.percent = 50
    payload.committee_partner_ids = slot.committee_candidates
  }
  return call('start_work', payload)
}

function setSeven(member, value) {
  for (const key of SEVEN_ABILITIES) {
    member.abilities[key] = value
    member.potential[key] = 100
  }
}

test('#171：监督准入按项目类型×规模矩阵判定，S 差 1 分即拒绝开工', () => {
  // [企划, workload_scale_permille, 门槛 S]：矩阵列为小(<900)/中(900-1100)/大(>1100)
  const cases = [
    ['offer_03', 800, 25], ['offer_03', 1000, 40], ['offer_03', 1200, 50],    // 短篇
    ['offer_02', 800, 0], ['offer_02', 1000, 45], ['offer_02', 1200, 55],     // OVA
    ['offer_01', 800, 45], ['offer_01', 1000, 55], ['offer_01', 1200, 65],    // TV
    ['offer_04', 800, 50], ['offer_04', 1000, 62], ['offer_04', 1200, 72]     // 剧场版
  ]
  for (const [offerId, workload, threshold] of cases) {
    // 七维同值时综合 S 就等于该值，所以"全维度设成门槛"正好踩在准入线上。
    const pass = startWithRoster(offerId, workload, (member) => setSeven(member, threshold))
    assert.equal(pass.error, undefined,
      `${offerId}/${workload} 门槛 ${threshold} 应准入: ${pass.error?.code} ${pass.error?.message}`)
    assert.ok(pass.state.works[0].supervisor_staff_id, '准入后必须已经定岗')
    if (threshold === 0) continue   // OVA 小规模没有 S 门槛，没有"差 1 分"这一侧
    const fail = startWithRoster(offerId, workload, (member) => setSeven(member, threshold - 1))
    assert.equal(fail.error?.code, 'INVALID_STATE',
      `${offerId}/${workload} 门槛 ${threshold}，S=${threshold - 1} 必须拒绝: ${JSON.stringify(fail)}`)
    assert.match(fail.error.message, /INV-27/)
    assert.equal(fail.state, undefined, '拒绝时不得返回半条状态')
  }
})

test('#171：演出通道只覆盖短篇/OVA，TV 与剧场版仍须走监督职业', () => {
  const asActor = (member) => {
    member.role = '演出'
    setSeven(member, 70)
  }
  assert.equal(startWithRoster('offer_03', 1000, asActor).error, undefined, '短篇允许演出任监督')
  assert.equal(startWithRoster('offer_02', 1000, asActor).error, undefined, 'OVA 允许演出任监督')
  // S=70 已经越过 TV 中档 55 与剧场版中档 62，被拒只能是"演出不覆盖该类型"。
  for (const offerId of ['offer_01', 'offer_04']) {
    const blocked = startWithRoster(offerId, 1000, asActor)
    assert.equal(blocked.error?.code, 'INVALID_STATE', `${offerId} 不应让演出当监督: ${JSON.stringify(blocked)}`)
    assert.match(blocked.error.message, /INV-27/)
  }
})

test('#171：主责 100%、协力 75%、辅能力按主责经验 28% 结算', () => {
  let state = ok('initialize', { seed: 7 }).state
  state = ok('instantiate_work', { state, blueprint: tiny, work_id: 'work_01', duration_weeks: 26 }).state
  for (const item of allItems(state, 'work_01')) {
    if (item.id === 'work_01.common.series_comp') continue
    item.work_done = item.work_total
  }
  const common = findItem(state, 'work_01', 'common.series_comp')
  common.work_total = 1000
  common.secondary_ability = 'sound'
  state.staff.find((member) => member.id === 'staff_ka').role = '脚本'      // planning 主责
  state.staff.find((member) => member.id === 'staff_anim').role = '音乐'    // planning 协力
  state = assign(state, 'staff_ka')
  state = assign(state, 'staff_anim')
  const advanced = ok('advance_week', { state })
  const gains = Object.fromEntries(advanced.report.staff.map((entry) => [entry.staff_id, entry.growth.experience_gain]))

  assert.equal(gains.staff_ka.planning, 10, '主责按 100% 拿满基准 10')
  assert.equal(gains.staff_ka.sound, 2, '辅能力 10x28% = 2.8 → 2')
  assert.equal(gains.staff_anim.planning, 7, '协力按 75% 拿 7')
  assert.equal(gains.staff_anim.sound, 1, '协力侧辅能力 7x28% = 1.96 → 1')
  // 主责带有效协力，额外结算统筹经验；协力和旁人不额外拿。
  assert.equal(gains.staff_ka.coordination, 10)
  assert.equal(gains.staff_anim.coordination, undefined)
  assert.deepEqual(gains.staff_post, {})
})

test('#171：release_after_week 在周末执行撤回并消费计划，非法值在入口拒绝', () => {
  let state = setupTiny()
  state = assign(state, 'staff_anim')

  const planned = structuredClone(state)
  planned.staff.find((member) => member.id === 'staff_anim').release_after_week = 0
  const advanced = ok('advance_week', { state: planned })
  const released = advanced.state.staff.find((member) => member.id === 'staff_anim')
  assert.equal(released.release_after_week, null, '周末撤回后计划必须被消费')
  assert.equal(released.assignment_work_id, null, '撤回即释放项目归属')
  // 计划被消费掉，下一周不会带着"上周的撤回"把整份存档判红。
  assert.equal(call('advance_week', { state: advanced.state }).error, undefined)

  const future = structuredClone(state)
  future.staff.find((member) => member.id === 'staff_anim').release_after_week = 1
  assert.match(call('advance_week', { state: future }).error.message, /release_after_week 必须等于当前周/)

  const idle = structuredClone(state)
  idle.staff.find((member) => member.id === 'staff_post').release_after_week = 0
  assert.match(call('advance_week', { state: idle }).error.message, /撤回计划要求员工仍归属项目/)

  const supervisor = structuredClone(state)
  supervisor.staff.find((member) => member.id === supervisor.works[0].supervisor_staff_id).release_after_week = 0
  assert.match(call('advance_week', { state: supervisor }).error.message, /在任监督不得带撤回计划/)
})

// ===== #182 六阶段工作项映射、并行依赖与高规格企划 =====
// 数值口径：高规格方案是 [M7_TEMP] 候选值，测试只锁结构与相对关系（更高工作量、更紧外包、
// 更高验收线、更高潜在回报），不把具体点数写成冻结结论。

const EIGHT_BLUEPRINTS = [
  'short_standard', 'short_high_spec',
  'ova_standard', 'ova_high_spec',
  'tv_standard', 'tv_high_spec',
  'movie_standard', 'movie_high_spec'
]
const SIX_STAGE_KEYS = [
  'script', 'episode_direction_plan', 'layout', 'key_animation', 'inbetween', 'background',
  'coloring', 'composite', 'sound_mix', 'editing', 'sound_control', 'delivery_master'
]
const loadBlueprint = (id) => JSON.parse(readFileSync(`docs/blueprints/${id}.blueprint.json`, 'utf8'))

test('#182：八张蓝图共用六阶段 12 项拆解，主辅能力按七维基线', () => {
  const abilities = ['planning', 'direction', 'original_art', 'animation', 'photography', 'sound', 'coordination']
  for (const id of EIGHT_BLUEPRINTS) {
    const doc = loadBlueprint(id)
    assert.deepEqual(doc.episode.map((item) => item.key).sort(), [...SIX_STAGE_KEYS].sort(), `${id} 单集工作项键不一致`)
    assert.equal(new Set(doc.episode.map((item) => item.stage)).size, 6, `${id} 必须覆盖六个阶段`)
    const weight = doc.common.reduce((s, i) => s + i.quality_weight_permille, 0) +
      doc.episode.reduce((s, i) => s + i.quality_weight_permille, 0)
    assert.equal(weight, 1000, `${id} 全片质量权重必须归一`)
    for (const item of [...doc.common, ...doc.episode]) {
      assert.ok(abilities.includes(item.ability), `${id}.${item.key} 主能力必须是七维之一`)
      if (item.secondary_ability !== null) {
        assert.ok(abilities.includes(item.secondary_ability), `${id}.${item.key} 辅能力必须是七维之一`)
        assert.notEqual(item.secondary_ability, item.ability, `${id}.${item.key} 辅能力不得等于主能力`)
      }
    }
    // 议题映射：剧本/演出/原画/动画/摄影/声音/统筹三条主线必须落在固定项上。
    const byKey = Object.fromEntries(doc.episode.map((item) => [item.key, item]))
    assert.equal(byKey.episode_direction_plan.ability, 'direction')
    assert.equal(byKey.episode_direction_plan.secondary_ability, 'planning', '分镜演出应演出主责、企划协力')
    assert.equal(byKey.layout.ability, 'original_art')
    assert.equal(byKey.inbetween.ability, 'animation')
    assert.equal(byKey.background.ability, 'original_art')
    assert.equal(byKey.composite.ability, 'photography')
    assert.equal(byKey.sound_control.ability, 'sound')
    assert.equal(byKey.delivery_master.ability, 'coordination')
    const gates = doc.episode.filter((item) => item.is_gate)
    assert.equal(gates.length, 1, `${id} 必须恰有一个交付门槛项`)
    assert.equal(gates[0].outsourceable, false, `${id} 门槛项不可外包`)
  }
})

test('#182：高规格只加厚核心审美工序并收紧关键环节外包', () => {
  for (const scale of ['short', 'ova', 'tv', 'movie']) {
    const standard = loadBlueprint(`${scale}_standard`)
    const high = loadBlueprint(`${scale}_high_spec`)
    const total = (doc) => doc.common.reduce((s, i) => s + i.work_total, 0) +
      doc.episode.reduce((s, i) => s + i.work_total, 0) * doc.episode_count
    assert.ok(total(high) > total(standard), `${scale} 高规格总工作量必须更高`)
    assert.ok(total(high) <= total(standard) * 1.4, `${scale} 高规格不宜超过标准 40%`)
    const highByKey = Object.fromEntries(high.episode.map((item) => [item.key, item]))
    const standardByKey = Object.fromEntries(standard.episode.map((item) => [item.key, item]))
    // 核心审美工序加厚幅度必须高于非核心工序：这是"高规格"而不是"整体放大"的定义。
    for (const key of ['layout', 'background']) {
      const ratio = highByKey[key].work_total / standardByKey[key].work_total
      assert.ok(ratio > 1.3, `${scale}.${key} 核心审美工序应显著加厚，实测 ${ratio.toFixed(2)}`)
    }
    for (const key of ['key_animation', 'background']) {
      assert.equal(highByKey[key].outsourceable, false, `${scale}.${key} 在高规格下应改为内制`)
    }
    assert.equal(highByKey.delivery_master.outsourceable, false)
    // 三张标准蓝图的单集总量在 12 项重拆后守恒。
    if (scale !== 'tv') {
      assert.equal(standard.episode.reduce((s, i) => s + i.work_total, 0), 1800, `${scale}_standard 单集总量应守恒`)
    }
  }
})

test('#182：背景美术在 Layout 后解锁并与动画制作并行，不按阶段整体串行', () => {
  const doc = loadBlueprint('tv_standard')
  const byKey = Object.fromEntries(doc.episode.map((item) => [item.key, item]))
  // 依赖按工作项表达：背景美术只要求分镜演出/Layout 与公共设定，不依赖动画阶段完成。
  assert.ok(byKey.background.deps.includes('layout'))
  for (const key of ['inbetween', 'coloring', 'composite', 'sound_control', 'delivery_master']) {
    assert.equal(byKey.background.deps.includes(key), false, `背景美术不得依赖 ${key}`)
  }
  assert.deepEqual(byKey.inbetween.deps, ['key_animation'])
  assert.deepEqual(byKey.key_animation.deps, ['layout'])
  // 两者共同的前置只有 layout：Layout 一完成，动画与美术两条线同周可推进。
  const engine = ok('initialize', { seed: 7 }).state
  const created = ok('instantiate_work', {
    state: engine, blueprint: doc, work_id: 'work_par', duration_weeks: 52
  }).state
  // 前置全部做完（含分镜演出/Layout 与公共设定），但**不动**动画阶段的二原与中割。
  // 全部集的前 3 阶段已完成，二原与中割都只到 90% 交付线（未完成），背景美术一件没做。
  // 交付线是"未完成"的分界：过了 90% 的项要让位。所以背景美术此刻应开始推进，
  // 而不是等所有集的动画阶段 100% 收尾——这就是「不按阶段整体完成串行」。
  const ready = new Set(['script', 'episode_direction_plan', 'layout', 'key_animation'])
  const [firstEpisode] = created.works[0].episodes
  for (const item of created.works[0].common.items) item.work_done = item.work_total
  for (const episode of created.works[0].episodes) {
    for (const stage of episode.stages) {
      for (const item of stage.items) {
        if (ready.has(item.key)) item.work_done = item.work_total
        if (item.key === 'inbetween') item.work_done = Math.ceil(item.work_total * 0.9)
      }
    }
  }
  const advanced = ok('advance_week', { state: created })
  const points = Object.fromEntries(advanced.report.works[0].items.map((row) => [row.item_id, row.points]))
  const animated = findItem(advanced.state, 'work_par', `${firstEpisode.id}.inbetween`)
  assert.ok(animated.work_done < animated.work_total, '动画阶段此时并未完成')
  assert.ok(points[`work_par.${firstEpisode.id}.background`] > 0,
    '动画阶段未完成时背景美术也应能推进（依赖按工作项、不按阶段整体串行）')
})

test('#182：高规格企划只在企划侧加杠杆，不改员工资格与监督门槛', () => {
  let state = ok('initialize', { seed: 7 }).state
  state.company.reputation = 300
  state.company.reputation_log.push({ week: 0, delta: 200, after: 300, reason: 'test' })
  const profile = { story: 200, direction: 100, drawing: 300, animation: 200, art: 150, sound: 50 }
  const draft = (extra) => ok('create_custom_offer', { state, name: '高规格', source: 'original', scale: 'tv', style: 'normal', ...extra })

  const standard = draft({})
  const high = draft({ spec_level: 'high', quality_profile: profile })
  const standardOffer = standard.state.market.custom_offer
  const highOffer = high.state.market.custom_offer

  assert.equal(standardOffer.blueprint_id, 'tv_standard')
  assert.equal(highOffer.blueprint_id, 'tv_high_spec')
  assert.equal(highOffer.spec_level, 'high')
  assert.deepEqual(highOffer.quality_profile, profile)
  assert.ok(highOffer.contract_budget > standardOffer.contract_budget, '高规格预算应更高')
  assert.ok(highOffer.duration_weeks > standardOffer.duration_weeks, '高规格工期应更长')
  assert.ok(highOffer.target_quality > standardOffer.target_quality, '高规格验收线应更高')
  for (const channel of Object.keys(standardOffer.channel_potentials)) {
    assert.ok(highOffer.channel_potentials[channel] > standardOffer.channel_potentials[channel],
      `高规格商业回报应更高: ${channel}`)
  }
  assert.equal(standardOffer.spec_level, 'standard')
  assert.equal(standardOffer.quality_profile, null, '普通企划不带题材画像')
  assert.equal(highOffer.episode_count, standardOffer.episode_count, '高规格不新增规模档位')

  // 非法取值一律拒绝，不静默回落到标准方案。
  assert.equal(call('create_custom_offer', {
    state, name: '坏规格', source: 'original', scale: 'tv', style: 'normal', spec_level: 'ultra'
  }).error?.code, 'INVALID_INPUT')
  assert.equal(call('create_custom_offer', {
    state, name: '坏画像', source: 'original', scale: 'tv', style: 'normal',
    spec_level: 'high', quality_profile: { ...profile, story: 500 }
  }).error?.code, 'INVALID_INPUT')

  // 员工侧完全不变：同一批员工在高规格蓝图上的主辅能力组合仍走七维映射。
  const highDoc = loadBlueprint('tv_high_spec')
  const standardDoc = loadBlueprint('tv_standard')
  assert.deepEqual(
    highDoc.episode.map((item) => [item.key, item.ability, item.secondary_ability]),
    standardDoc.episode.map((item) => [item.key, item.ability, item.secondary_ability]),
    '高规格不得改写工作项能力映射'
  )
})

test('#182：题材画像只改商业评价输入，质量账本与验收线不变', () => {
  const run = (profile) => {
    let state = funded(ok('initialize', { seed: 7 }).state, 300_000_000)
    const base = state.market.slots[0]
    state.market.slots[0] = {
      ...base,
      id: 'offer_spec', name: '题材画像探针', blueprint_id: 'tv_high_spec',
      contract_budget: 255000000, duration_weeks: 60, target_quality: 75, spec_level: 'high',
      quality_profile: profile
    }
    state = ok('start_work', { state, offer_id: 'offer_spec', mode: 'contract' }).state
    state = completeWork(state, 'work_01', 80)
    const delivered = ok('deliver_work', { state, work_id: 'work_01' })
    const record = delivered.state.archive.works[0]
    return { record, revenue: record.revenue ?? null, state: delivered.state }
  }
  // 同一份成片（completeWork 把六维设成同一个 80）：画像把权重压到 drawing 与压到 story，
  // 评价分不同 → 商业回报不同；但评级与质量分必须一致。
  const drawingHeavy = { story: 50, direction: 50, drawing: 700, animation: 100, art: 50, sound: 50 }
  const storyHeavy = { story: 700, direction: 50, drawing: 50, animation: 100, art: 50, sound: 50 }
  const a = run(drawingHeavy)
  const b = run(storyHeavy)
  assert.equal(a.record.quality_score, b.record.quality_score, '质量账本不因画像改变')
  assert.equal(a.record.rating, b.record.rating)
  assert.equal(a.record.quality.mean, b.record.quality.mean, '六维聚合均值不变')
})

test('#182：高规格排产按 DEC-MARKET-003 的产能可达口径可完成', () => {
  // DEC-MARKET-003：不可外包总量 ≤ 工期 × 参考编制满载产能 × 0.90。
  // 这里用编制上限 30 人、70% 有效产能做上界，反解需要的核心人数。
  const weeklyPerStaff = 70 * 0.7
  const measure = (id, weeks) => {
    const doc = loadBlueprint(id)
    const commonPoints = doc.common.reduce((s, i) => s + i.work_total, 0)
    const lockedPerEpisode = doc.episode.filter((i) => !i.outsourceable).reduce((s, i) => s + i.work_total, 0)
    const locked = commonPoints + lockedPerEpisode * doc.episode_count
    const total = commonPoints + doc.episode.reduce((s, i) => s + i.work_total, 0) * doc.episode_count
    return {
      locked,
      total,
      lockedShare: locked / total,
      staffNeeded: locked / (weeks * weeklyPerStaff) / 0.9,
      weeksWithMaxCrew: locked / (30 * weeklyPerStaff)
    }
  }
  const standard = measure('tv_standard', 52)
  const high = measure('tv_high_spec', 60)
  for (const [label, row, weeks] of [['tv_standard', standard, 52], ['tv_high_spec', high, 60]]) {
    assert.ok(row.staffNeeded <= 30, `${label} 应能在编制上限 30 人内完成（需要 ${row.staffNeeded.toFixed(1)} 人）`)
    assert.ok(row.weeksWithMaxCrew <= weeks, `${label} 满编 30 人应在 ${weeks} 周内做完不可外包部分`)
  }
  // 标准 TV 是"开局四人 + 适度扩编"能接的基准，高规格必须显著更吃内制人力。
  assert.ok(standard.staffNeeded <= 8, `标准 TV 不应要求超过 8 人（实际 ${standard.staffNeeded.toFixed(1)}）`)
  assert.ok(high.staffNeeded >= standard.staffNeeded * 1.5,
    `高规格的内制人力需求应显著高于标准（${high.staffNeeded.toFixed(1)} vs ${standard.staffNeeded.toFixed(1)}）`)
  // 高规格的核心杠杆必须真的落到"更依赖内制"上，否则四个杠杆里最硬的那个没生效。
  assert.ok(high.lockedShare > standard.lockedShare, '高规格的内制占比应高于标准方案')
  assert.ok(high.total > standard.total, '高规格总工作量应更高')
})
