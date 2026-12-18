#!/usr/bin/env node
// 议题 #357 / 数值体系 V1 §8.1「确定性单元验证」复现脚本。
//
// 跑法：
//   npm run sim:build            # 产出 build/v4-opt/v4.mjs（推荐，比默认构建快一个量级）
//   node scripts/verify-issue357-s81.mjs [--out=path.json] [--engine=build/v4/v4.mjs]
//
// 做什么：绕过 SEP 策略与经营干扰，直接驱动真实 v4 Runtime，用固定 seed 把同一部短篇
// （offer_04，contract，intensity=low，不外包，开启打磨）从头做到交付，记录最终质量 Q、
// 评级、六维均值与名册综合 S，并用 scripts/lib/quality-oracle.mjs 逐位复核终评。
//
// 为什么这么做：V1 §8.1 的两条判据是「能力 80 + 双天赋 + 2 设施 → 85–90」与「不加成的同能力团队
// → 70 左右」。这是确定性小样本，不涉及 520 周正式模拟（#357 §8.7 停止线）。
//
// 口径说明：
//   - 「能力 N 的团队」有两种造法：flat = 六维全 N；spec = 专精主能力 N+15、副 N+8、其余 N-8，
//     两者综合 S（Top3 60% / 4–5 维 24% / 末两维 16%）都约等于 N，后者更接近真实员工卡。
//   - 「双天赋」= 团队内携带两种特性（steady_floor 与 slow_polish 各三人）；
//     「六天赋」= 六名成员各带一种（不含 burst_drain / mentor_boost，它们只影响产能与成长）。
//   - 「2 设施」= 资料库 reference_library + 试片音控室 screening_room（两项与质量直接相关）；
//     「六设施」= 全部六项。
//   - 交付规则与策略 quality_first 一致：门槛项齐且（全片完成度 ≥92% 或距截止 ≤2 周）才交，
//     不早交、不拖到强制交付。
import { existsSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { finalQualityMilli, supervisorAbilityCenti } from './lib/quality-oracle.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const engineArg = args.find((a) => a.startsWith('--engine='))?.slice('--engine='.length)
const outArg = args.find((a) => a.startsWith('--out='))?.slice('--out='.length)
const enginePath = resolve(root, engineArg ?? (existsSync(resolve(root, 'build/v4-opt/v4.mjs'))
  ? 'build/v4-opt/v4.mjs'
  : 'build/v4/v4.mjs'))
if (!existsSync(enginePath)) {
  console.error(`找不到引擎产物 ${enginePath}，先运行 npm run sim:build 或 npm run build:v4`)
  process.exit(1)
}

const factory = (await import(pathToFileURL(enginePath).href)).default
const core = await factory()
const call = (name, payload) => JSON.parse(core[name](JSON.stringify(payload)))
const ok = (name, payload) => {
  const result = call(name, payload)
  if (result.error) throw new Error(`${name} 失败: ${result.error.code} ${result.error.message}`)
  return result
}

const SEED = 20261207
const OFFER_ID = 'offer_04'
const ABILITIES = ['animation', 'coordination', 'direction', 'original_art', 'photography', 'planning', 'sound']
const ROLES = [
  ['监督', 'direction', 'planning'],
  ['作画', 'animation', 'original_art'],
  ['脚本', 'planning', 'direction'],
  ['音乐', 'sound', 'planning'],
  ['摄影', 'photography', 'direction'],
  ['美术', 'original_art', 'animation'],
]
const ALL_FACILITIES = [
  'rest_corner', 'animation_studio', 'reference_library',
  'inhouse_photography', 'planning_room', 'screening_room',
]
const QUALITY_FACILITIES = ['reference_library', 'screening_room']
const DUAL_TALENTS = ['steady_floor', 'slow_polish']
const SIX_TALENTS = ['steady_floor', 'slow_polish', 'genre_specialist', 'fast_push', 'deadline_calm', 'team_smooth']

// 与 kernel::composite_s_centi 同式：综合 S 只用于报表口径，不参与任何计算。
const compositeS = (abilities) => {
  const sorted = ABILITIES.map((key) => abilities[key] ?? 0).sort((a, b) => b - a)
  const tier = (from, to) => sorted.slice(from, to).reduce((sum, value) => sum + value, 0) / (to - from)
  return Math.round(0.6 * tier(0, 3) + 0.24 * tier(3, 5) + 0.16 * tier(5, 7))
}

const flatTeam = (value, talentOf = () => '') => ROLES.map(([role], index) => ({
  name: `${role}${index + 1}`,
  role,
  abilities: Object.fromEntries(ABILITIES.map((key) => [key, value])),
  talent: talentOf(index),
}))

const specTeam = (target, talentOf = () => '') => ROLES.map(([role, primary, secondary], index) => {
  const abilities = Object.fromEntries(ABILITIES.map((key) => [key, Math.max(0, target - 8)]))
  abilities[primary] = Math.min(100, target + 15)
  abilities[secondary] = Math.min(100, target + 8)
  return { name: `${role}${index + 1}`, role, abilities, talent: talentOf(index) }
})

// 基线 run 50014519175 单开 seed 20261207 的终局名册（8 人，含两名临时工）——用来对照「真实经营出来的队伍」。
const BASELINE_ROSTER = [
  { name: '陆知远', role: '监督', talent: 'steady_floor', abilities: { animation: 56, coordination: 76, direction: 92, original_art: 64, photography: 54, planning: 75, sound: 50 } },
  { name: '程野', role: '作画', talent: 'slow_polish', abilities: { animation: 81, coordination: 48, direction: 48, original_art: 92, photography: 58, planning: 34, sound: 30 } },
  { name: '苏迟', role: '脚本', talent: 'deadline_calm', abilities: { animation: 30, coordination: 53, direction: 76, original_art: 38, photography: 34, planning: 86, sound: 58 } },
  { name: '云纱织', role: '音乐', talent: 'mentor_boost', abilities: { animation: 10, coordination: 12, direction: 30, original_art: 45, photography: 19, planning: 19, sound: 92 } },
  { name: '高尾依也', role: '摄影', talent: 'steady_floor', abilities: { animation: 68, coordination: 89, direction: 82, original_art: 50, photography: 98, planning: 78, sound: 65 } },
  { name: '吉成皓', role: '作画', talent: 'mentor_boost', abilities: { animation: 100, coordination: 90, direction: 93, original_art: 100, photography: 84, planning: 70, sound: 60 } },
  { name: '裴夏目', role: '美术', talent: 'genre_specialist', abilities: { animation: 66, coordination: 66, direction: 66, original_art: 73, photography: 66, planning: 66, sound: 66 } },
  { name: '沈直树', role: '演出', talent: 'team_smooth', abilities: { animation: 66, coordination: 66, direction: 71, original_art: 66, photography: 66, planning: 66, sound: 66 } },
]

function runTrial(label, roster, { facilities = [] } = {}) {
  let state = ok('initialize', { seed: SEED }).state
  // 试验用资金：只保证 46 周内不会因现金流中断，不改变任何质量/经营规则。
  state.finance.opening_funds = 500_000_000
  state.finance.balance = 500_000_000

  const template = state.staff.find((member) => member.employment === 'core')
  state.staff = roster.map((member, index) => ({
    ...JSON.parse(JSON.stringify(template)),
    id: `staff_x${index}`,
    name: member.name,
    role: member.role,
    employment: 'core',
    abilities: { ...member.abilities },
    potential: Object.fromEntries(ABILITIES.map((key) => [key, 100])),
    experience: Object.fromEntries(ABILITIES.map((key) => [key, 0])),
    revealed_potential: Object.fromEntries(ABILITIES.map((key) => [key, true])),
    talent_type: member.talent ?? '',
    weekly_salary: 50_000,
    assignment_work_id: null,
    fatigue: 0,
    forced_rest_weeks: 0,
  }))
  state.company.facilities = facilities.map((type) => ({ type, level: 1, build_week: 0 }))
  ok('validate_state', { state })

  const started = ok('start_work', { state, offer_id: OFFER_ID, mode: 'contract' })
  state = started.state
  const workId = started.work_id
  for (const member of state.staff) {
    state = ok('assign_staff', { state, staff_id: member.id, work_id: workId }).state
  }
  state = ok('set_work_plan', {
    state,
    work_id: workId,
    plan: { ...state.works[0].plan, intensity: 'low', outsourcing: 'none', polish: true },
  }).state

  const itemsOf = (work) => [...work.common.items, ...work.episodes.flatMap((episode) =>
    episode.stages.flatMap((stage) => stage.items))]
  const horizon = state.works[0].deadline_week + 8
  let snapshot = null
  for (let step = 0; step < horizon && state.works.length > 0; step++) {
    for (const event of [...state.events.pending]) {
      for (const option of event.options) {
        const resolved = call('resolve_event', {
          state, work_id: event.work_id, event_id: event.event_id, option_id: option.id,
        })
        if (!resolved.error) { state = resolved.state; break }
      }
    }
    const work = state.works[0]
    const items = itemsOf(work)
    const gates = items.filter((item) => item.is_gate)
    const gatesDone = gates.length > 0 && gates.every((item) => item.work_done * 1000 >= item.deliver_at * item.work_total)
    const totalWork = items.reduce((sum, item) => sum + item.work_total, 0)
    const doneWork = items.reduce((sum, item) => sum + Math.min(item.work_done, item.work_total), 0)
    const weeksLeft = work.deadline_week - state.company.week
    if (gatesDone && (doneWork / totalWork >= 0.92 || weeksLeft <= 2)) {
      snapshot = { work: JSON.parse(JSON.stringify(work)), supervisorId: work.supervisor_staff_id }
      const delivered = call('deliver_work', { state, work_id: work.id })
      if (!delivered.error) { state = delivered.state; break }
    }
    state = ok('advance_week', { state }).state
  }

  const record = state.archive.works[0]
  const supervisor = state.staff.find((member) => member.id === snapshot?.supervisorId) ?? null
  const oracleQ = snapshot ? Math.floor(finalQualityMilli(snapshot.work, supervisor) / 1000) : null
  const supervisorS = supervisor ? Math.round(supervisorAbilityCenti(supervisor) / 100) : null
  const meanS = Math.round(roster.reduce((sum, member) => sum + compositeS(member.abilities), 0) / roster.length)
  return {
    label,
    roster: `${roster.length}人`,
    meanS,
    supervisorS,
    facilities: facilities.length,
    talents: roster.filter((member) => member.talent).map((member) => member.talent).join('+') || '-',
    weeks: record?.end_week ?? null,
    q: record?.quality_score ?? null,
    rating: record?.rating ?? null,
    mean: record?.quality?.mean ?? null,
    forced: record?.forced ?? null,
    end: record?.end_reason ?? null,
    oracleQ,
    oracleMatch: oracleQ === null || record ? oracleQ === record.quality_score : false,
  }
}

const trials = [
  ['flat-70 无加成', flatTeam(70), {}],
  ['flat-80 无加成', flatTeam(80), {}],
  ['flat-85 无加成', flatTeam(85), {}],
  ['spec-70 无加成', specTeam(70), {}],
  ['spec-80 无加成（V1 对照）', specTeam(80), {}],
  ['spec-85 无加成', specTeam(85), {}],
  ['spec-80 + 双天赋', specTeam(80, (i) => DUAL_TALENTS[i % 2]), {}],
  ['spec-80 + 2 设施', specTeam(80), { facilities: QUALITY_FACILITIES }],
  ['spec-80 + 双天赋 + 2 设施（V1 §8.1 判定）', specTeam(80, (i) => DUAL_TALENTS[i % 2]), { facilities: QUALITY_FACILITIES }],
  ['spec-80 + 六天赋 + 六设施（上限）', specTeam(80, (i) => SIX_TALENTS[i % 6]), { facilities: ALL_FACILITIES }],
  ['spec-85 + 双天赋 + 2 设施', specTeam(85, (i) => DUAL_TALENTS[i % 2]), { facilities: QUALITY_FACILITIES }],
  ['实卡名册（基线终局 8 人）', BASELINE_ROSTER, {}],
]

const rows = trials.map(([label, roster, options]) => runTrial(label, roster, options))

const header = ['试验', '名册S均值', '监督S', '天赋', '设施', '周', '六维均值', 'Q', '评级', 'oracle', '强制']
const lines = [
  `| ${header.join(' | ')} |`,
  `| ${header.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${[
    row.label, row.meanS, row.supervisorS ?? '-',
    row.talents === '-' ? '-' : `${new Set(row.talents.split('+')).size}种/${row.talents.split('+').length}人`,
    row.facilities, row.weeks ?? '-', row.mean ?? '-', row.q ?? '-', row.rating ?? '-',
    row.oracleQ === null ? '-' : (row.oracleMatch ? `= ${row.oracleQ}` : `≠ ${row.oracleQ}`),
    row.forced === null ? '-' : (row.forced ? '是' : '否'),
  ].join(' | ')} |`),
]
console.log(`引擎：${enginePath}  seed=${SEED}  offer=${OFFER_ID}  contract / intensity=low / outsourcing=none / polish=true`)
console.log(lines.join('\n'))

if (outArg) {
  writeFileSync(resolve(root, outArg), JSON.stringify({ engine: enginePath, seed: SEED, offer: OFFER_ID, rows }, null, 2))
  console.log(`已写出 ${outArg}`)
}
