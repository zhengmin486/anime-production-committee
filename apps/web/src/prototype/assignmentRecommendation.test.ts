import { describe, expect, it } from 'vitest'
import { recommendAssignment, remainingCoreByAbility } from './assignmentRecommendation'
import type { V4Ability, V4GameState } from './v4Types'

const ability = (over: Partial<Record<V4Ability, number>> = {}) => ({
  planning: 40, direction: 40, original_art: 40, animation: 40, photography: 40, sound: 40, coordination: 40, ...over,
} as Record<V4Ability, number>)

const item = (id: string, abilityKey: V4Ability, total: number, done: number, outsourceable?: boolean) => ({
  id, key: id, ability: abilityKey, work_total: total, work_done: done, deliver_at: total,
  deps: [], is_gate: false, outsourceable, quality: { min: 0, max: 100 }, contributors: [],
})

const staff = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, role: '作画', employment: 'core', abilities: ability(), experience: ability({} as never),
  potential: ability(), revealed_potential: ability(), talent_type: 'steady_floor', weekly_salary: 0,
  signing_fee: 0, fatigue: 0, morale: 80, departure_warning: false, assignment_work_id: null,
  last_participation: null, temporary_contract: null, ...over,
})

const stateOf = (people: unknown[], items: unknown[], supervisor = 'staff_dir') => ({
  company: { week: 1 },
  staff: people,
  works: [{
    id: 'work_1', status: 'producing', supervisor_staff_id: supervisor,
    common: { id: 'common', items: items.slice(0, 1) },
    episodes: [{ id: 'ep_1', index: 1, stages: [{ key: 'layout', items: items.slice(1) }] }],
  }],
  archive: { works: [] },
} as unknown as V4GameState)

describe('推荐人员安排', () => {
  it('按剩余不可外包工作量挑人，外包项不参与', () => {
    const state = stateOf(
      [staff('staff_dir', { role: '监督' }), staff('staff_ka', { abilities: ability({ original_art: 84 }) }), staff('staff_anim')],
      [item('common_1', 'planning', 100, 0), item('ep_1_layout', 'original_art', 300, 100), item('ep_1_out', 'original_art', 900, 0, true)]
    )
    expect(remainingCoreByAbility(state, 'work_1')).toEqual({ planning: 100, original_art: 200 })
    expect(recommendAssignment(state, 'work_1').map((entry) => entry.staffId)).toEqual(['staff_ka'])
  })

  it('监督、休养中、已归属别的项目的人都不进推荐', () => {
    const state = stateOf(
      [
        staff('staff_dir', { role: '监督', abilities: ability({ original_art: 99 }) }),
        staff('staff_ka', { abilities: ability({ original_art: 84 }) }),
        staff('staff_rest', { forced_rest_weeks: 2 }),
        staff('staff_busy', { assignment_work_id: 'other_work' }),
      ],
      [item('common_1', 'original_art', 100, 0)]
    )
    expect(recommendAssignment(state, 'work_1').map((entry) => entry.staffId)).toEqual(['staff_ka'])
  })

  it('没有空闲执行员工时不硬凑，返回空', () => {
    const state = stateOf([staff('staff_dir', { role: '监督' })], [item('common_1', 'original_art', 100, 0)])
    expect(recommendAssignment(state, 'work_1')).toEqual([])
  })

  it('同能力剩余量相同就比能力值，再同就按 id 稳定排序', () => {
    const state = stateOf(
      [staff('staff_dir', { role: '监督' }), staff('staff_b'), staff('staff_a')],
      [item('common_1', 'original_art', 100, 0)]
    )
    state.staff[1].abilities = ability({ original_art: 60 })
    state.staff[2].abilities = ability({ original_art: 60 })
    expect(recommendAssignment(state, 'work_1').map((entry) => entry.staffId)).toEqual(['staff_a'])
  })

  it('项目不在 producing 或活都做完时不给推荐', () => {
    const done = stateOf([staff('staff_ka')], [item('common_1', 'original_art', 100, 100)])
    expect(recommendAssignment(done, 'work_1')).toEqual([])
    expect(recommendAssignment(stateOf([staff('staff_ka')], [item('common_1', 'original_art', 100, 0)]), 'missing')).toEqual([])
  })
})
