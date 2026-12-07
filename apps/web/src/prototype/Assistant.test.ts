import { describe, expect, it } from 'vitest'
import { hasExecutor, pickGuide } from './Assistant'
import type { PrototypeData } from './model'
import type { V4GameState } from './v4Types'

const stateOf = (staff: unknown[], works: unknown[] = [{ id: 'work_1', supervisor_staff_id: 'staff_dir' }]) => ({
  company: { status: 'running' },
  staff,
  works,
} as unknown as V4GameState)

const dataOf = (over: Record<string, unknown> = {}) => ({
  pendingEvents: [],
  projects: [],
  company: { cashShortfall: null },
  ...over,
} as unknown as PrototypeData)

const member = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, employment: 'core', assignment_work_id: null, forced_rest_weeks: 0, ...over,
})

describe('助理异常态', () => {
  it('只有监督在项目里不算有人干活', () => {
    expect(hasExecutor(stateOf([member('staff_dir', { assignment_work_id: 'work_1' })]), 'work_1')).toBe(false)
    expect(hasExecutor(stateOf([
      member('staff_dir', { assignment_work_id: 'work_1' }),
      member('staff_ka', { assignment_work_id: 'work_1' }),
    ]), 'work_1')).toBe(true)
  })

  it('休养中的执行员工不产出，也算没人干活', () => {
    const state = stateOf([
      member('staff_dir', { assignment_work_id: 'work_1' }),
      member('staff_ka', { assignment_work_id: 'work_1', forced_rest_weeks: 2 }),
    ])
    expect(hasExecutor(state, 'work_1')).toBe(false)
  })

  it('没人干活时直接给「去人事排人」，且排在现金提醒之前', () => {
    const state = stateOf([member('staff_dir', { assignment_work_id: 'work_1' })])
    const data = dataOf({ projects: [{ id: 'work_1', title: '山海食堂' }], company: { cashShortfall: 900000 } })
    const guide = pickGuide(data, state, true)
    expect(guide).toMatchObject({ id: 'no-staff', action: { kind: 'staff' } })
    expect(guide?.title).toContain('山海食堂')
  })

  it('有人干活但现金不够时指向本周账目', () => {
    const state = stateOf([
      member('staff_dir', { assignment_work_id: 'work_1' }),
      member('staff_ka', { assignment_work_id: 'work_1' }),
    ])
    const data = dataOf({ projects: [{ id: 'work_1', title: '山海食堂' }], company: { cashShortfall: 900000 } })
    expect(pickGuide(data, state, true)).toMatchObject({ id: 'low-cash', action: { kind: 'week', focus: 'receipt' } })
  })

  it('两样都正常且没有项目时才提示去接企划', () => {
    expect(pickGuide(dataOf(), stateOf([]), true)).toMatchObject({ id: 'no-work', action: { kind: 'market' } })
  })

  it('未看的事件优先于一切资源提醒', () => {
    const state = stateOf([member('staff_dir', { assignment_work_id: 'work_1' })])
    const data = dataOf({
      pendingEvents: [{ id: 'ev_1', viewed: false }],
      projects: [{ id: 'work_1', title: '山海食堂' }],
      company: { cashShortfall: 900000 },
    })
    expect(pickGuide(data, state, true)).toMatchObject({ id: 'first-event', action: { kind: 'view' } })
  })

  it('公司收摊后不再打扰', () => {
    const state = stateOf([])
    state.company.status = 'ended'
    expect(pickGuide(dataOf({ projects: [{ id: 'work_1', title: '山海食堂' }] }), state, true)).toBeNull()
  })
})
