import assert from 'node:assert/strict'
import test from 'node:test'
import { readdir, readFile } from 'node:fs/promises'
import {
  ABILITIES,
  migrateGameState,
  migrateWorkItem,
  migrateAndValidate,
  validateSevenDimensionState,
} from './lib/staff-migration-oracle.mjs'

const six = (value = 40) => ({
  planning: value,
  direction: value + 1,
  drawing: value + 2,
  animation: value + 3,
  management: value + 4,
  postproduction: value + 5,
})

const oldStaff = (id = 'staff_01') => ({
  id,
  name: id,
  role: 'director',
  employment: 'core',
  assignment_work_id: 'work_01',
  abilities: six(40),
  experience: six(0),
  potential: six(60),
  revealed_potential: {
    planning: false, direction: false, drawing: false,
    animation: false, management: false, postproduction: false,
  },
})

const oldState = () => ({
  version: 4,
  company: { week: 12 },
  staff: [oldStaff()],
  recruitment: {
    pool: [{ staff: oldStaff('staff_pool'), origin: 'regular', expires_week: null }],
    free_pool: [{ staff: oldStaff('staff_free_pool'), origin: 'regular', expires_week: 14 }],
  },
  temporary_candidates: [{ staff: { ...oldStaff('staff_temp'), employment: 'temporary' }, expires_week: null, origin: 'temporary' }],
  works: [{
    id: 'work_01',
    common: {
      items: [
        { id: 'i_story', key: 'storyboard', ability: 'direction', work_done: 10, work_total: 100 },
        { id: 'i_dub', key: 'dubbing', ability: 'postproduction', work_done: 10, work_total: 100 },
        { id: 'i_comp', key: 'composite', ability: 'postproduction', work_done: 10, work_total: 100 },
        { id: 'i_mix', key: 'music', ability: 'postproduction', work_done: 10, work_total: 100 },
      ],
    },
    episodes: [],
    contributor_snapshots: [{ id: 'staff_01', name: 'x', role: 'director', abilities: six(40) }],
  }],
  archive: {
    works: [{ id: 'archive_01', team: [{ id: 'staff_01', name: 'x', role: 'director', abilities: six(40) }] }],
    company_result: {
      team: {
        core_members: [{
          id: 'staff_01', name: 'x', role: 'director', abilities: six(40), experience: six(0),
          revealed_potential: {
            planning: false, direction: false, drawing: false,
            animation: false, management: false, postproduction: false,
          },
          maxed_dimensions: ['drawing', 'postproduction'],
        }],
      },
      best_work: { team: [{ id: 'staff_01', name: 'x', role: 'director', abilities: six(40) }] },
    },
  },
})

test('旧六维 Staff 映射为七维，postproduction 同值复制摄影/声音', () => {
  const result = migrateAndValidate(oldState())
  assert.deepEqual(result.errors, [])
  const staff = result.state.staff[0]
  assert.deepEqual(Object.keys(staff.abilities), ABILITIES)
  assert.equal(staff.abilities.original_art, 42)
  assert.equal(staff.abilities.coordination, 44)
  assert.equal(staff.abilities.photography, 45)
  assert.equal(staff.abilities.sound, 45)
  assert.equal(staff.release_after_week, null)
  assert.deepEqual(Object.keys(staff.experience), ABILITIES)
  assert.deepEqual(Object.values(staff.experience), [0, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(Object.keys(staff.potential), ABILITIES)
  assert.deepEqual(Object.keys(staff.revealed_potential), ABILITIES)
})

test('招聘池、临时候选、在制快照与 Archive 团队同步迁移', () => {
  const result = migrateAndValidate(oldState())
  const { state } = result
  assert.deepEqual(Object.keys(state.recruitment.pool[0].staff.abilities), ABILITIES)
  assert.deepEqual(Object.keys(state.recruitment.pool[0].staff.experience), ABILITIES)
  assert.deepEqual(Object.keys(state.recruitment.free_pool[0].staff.abilities), ABILITIES)
  assert.deepEqual(Object.keys(state.recruitment.free_pool[0].staff.experience), ABILITIES)
  assert.deepEqual(Object.keys(state.temporary_candidates[0].staff.abilities), ABILITIES)
  assert.deepEqual(Object.keys(state.temporary_candidates[0].staff.experience), ABILITIES)
  assert.deepEqual(Object.keys(state.works[0].contributor_snapshots[0].abilities), ABILITIES)
  assert.deepEqual(Object.keys(state.archive.works[0].team[0].abilities), ABILITIES)
  const coreMember = state.archive.company_result.team.core_members[0]
  assert.deepEqual(Object.keys(coreMember.abilities), ABILITIES)
  assert.deepEqual(Object.keys(coreMember.experience), ABILITIES)
  assert.deepEqual(Object.keys(coreMember.revealed_potential), ABILITIES)
  assert.deepEqual(coreMember.maxed_dimensions, ['original_art', 'photography', 'sound'])
  assert.deepEqual(Object.keys(state.archive.company_result.best_work.team[0].abilities), ABILITIES)
  assert.deepEqual(result.errors, [])
})

test('工作项主辅能力与 polish 字段按 §14.20 迁移', () => {
  const result = migrateAndValidate(oldState())
  const items = result.state.works[0].common.items
  assert.deepEqual(items.map((item) => [item.ability, item.secondary_ability]), [
    ['direction', 'planning'],
    ['sound', 'direction'],
    ['photography', 'direction'],
    ['sound', 'direction'],
  ])
  for (const item of items) {
    assert.equal(item.polish_work_done, 0)
    assert.equal(item.polish_weeks, 0)
  }
  const mixed = migrateWorkItem({ id: 'i_mixed', key: 'op_ed', ability: 'postproduction', work_done: 10, work_total: 100 })
  assert.equal(mixed.ability, 'photography')
  assert.equal(mixed.secondary_ability, 'sound')
})

test('迁移确定、幂等且不修改输入', () => {
  const input = oldState()
  const snapshot = structuredClone(input)
  const first = migrateGameState(input)
  const second = migrateGameState(first)
  assert.deepEqual(input, snapshot)
  assert.deepEqual(second, first)
})

test('INV-31 捕获非法七维形状', () => {
  const valid = migrateGameState(oldState())
  const cases = [
    (state) => { state.staff[0].abilities.planning = -1 },
    (state) => { state.staff[0].experience.sound = -1 },
    (state) => { delete state.staff[0].experience.coordination },
    (state) => { state.staff[0].potential.animation = 1 },
    (state) => { delete state.staff[0].abilities.sound },
    (state) => { state.staff[0].revealed_potential.sound = 'yes' },
    (state) => { state.works[0].common.items[0].secondary_ability = 'direction' },
    (state) => { state.works[0].common.items[0].polish_work_done = 5 },
    (state) => { state.staff[0].release_after_week = 11 },
  ]
  for (const mutate of cases) {
    const broken = structuredClone(valid)
    mutate(broken)
    assert.ok(validateSevenDimensionState(broken).length > 0)
  }
})

test('非 v4 存档拒绝迁移', () => {
  assert.throws(() => migrateGameState({ version: 5 }), /不支持的存档版本/)
})

test('INV-31 覆盖在制贡献快照、Archive 团队快照及旧键残留', () => {
  const valid = migrateGameState(oldState())
  const cases = [
    (state) => { delete state.works[0].contributor_snapshots[0].abilities.sound },
    (state) => { delete state.archive.works[0].team[0].abilities.photography },
    (state) => { delete state.archive.company_result.team.core_members[0].experience.sound },
    (state) => { state.archive.company_result.team.core_members[0].maxed_dimensions.push('postproduction') },
    (state) => { state.staff[0].revealed_potential.drawing = false },
    (state) => { state.staff[0].abilities.legacy_alias = 10 },
    (state) => { state.staff[0].revealed_potential.sound = 'false' },
  ]
  for (const mutate of cases) {
    const broken = structuredClone(valid)
    mutate(broken)
    assert.ok(validateSevenDimensionState(broken).length > 0)
  }
})

test('仓库全部员工人物卡均可无损迁移为七维结构', async () => {
  const directory = new URL('../content/staff/', import.meta.url)
  const files = (await readdir(directory)).filter((name) => name.endsWith('.json')).sort()
  assert.ok(files.length > 0, 'content/staff 中应存在人物卡')
  for (const file of files) {
    const card = JSON.parse(await readFile(new URL(file, directory), 'utf8'))
    const original = structuredClone(card)
    const migrated = migrateGameState({ version: 4, staff: [card.staff] }).staff[0]
    assert.deepEqual(Object.keys(migrated.abilities), ABILITIES, `${file}: abilities`)
    assert.deepEqual(Object.keys(migrated.experience), ABILITIES, `${file}: experience`)
    assert.deepEqual(Object.keys(migrated.potential), ABILITIES, `${file}: potential`)
    assert.deepEqual(Object.keys(migrated.revealed_potential), ABILITIES, `${file}: revealed_potential`)
    assert.equal(migrated.release_after_week, null, `${file}: release_after_week`)
    assert.equal(card.staff.name, migrated.name, `${file}: preserve staff name`)
    assert.deepEqual(card, original, `${file}: migration must not mutate source card`)
  }
})
