import { describe, expect, it } from 'vitest'
import { candidateFoci, choosePlan, metricsOf, strictlyBetter, withFocus } from './planRecommendation'
import type { PlanMetrics } from './planRecommendation'
import type { V4GameState } from './v4Types'
import type { V4WeekPreview } from '../types/gameV4'

const base: PlanMetrics = { points: 100, gap: 40, fatigue: 60, shortfall: 0 }

const previewWith = (workId: string, points: number, gap: number, shortfall: number): V4WeekPreview => ({
  week: 1, next_week: 2, basis: 'state',
  cash: { balance: 1000, due_next_week: 500, sufficient: shortfall === 0, shortfall, runway_band: 'over_eight', drivers: [] },
  staff_fatigue: [],
  works: [{
    work_id: workId, title: '首作', overtime: false, auto_flow: true, polish: false,
    item_locks: [], releasable: [], supervisor_switch: false,
    team_capacity_permille: 1000, synergy_permille: 1000,
    outsourcing: { strategy: 'none', remaining_weeks: 10, staffed: true, gap_total: gap, items: [] },
    assignments: Array.from({ length: points }, (_, index) => ({
      staff_id: 'staff_ka', staff_name: '作画', item_id: `item_${index}`, item_key: 'key',
      episode_id: 'ep_1', episode_index: 1, stage: 'animation', ability: 'animation',
      points: 1, locked: false, polish: false, polish_preview: null, reason: '', priority: '',
    })),
  }],
})

describe('planRecommendation', () => {
  it('严格占优：四点都不差且至少一点更好才接受', () => {
    expect(strictlyBetter({ points: 110, gap: 40, fatigue: 60, shortfall: 0 }, base)).toBe(true)
    expect(strictlyBetter({ points: 100, gap: 30, fatigue: 60, shortfall: 0 }, base)).toBe(true)
    expect(strictlyBetter({ points: 100, gap: 40, fatigue: 55, shortfall: 0 }, base)).toBe(true)
    expect(strictlyBetter({ points: 100, gap: 40, fatigue: 60, shortfall: 0 }, base)).toBe(false)
    expect(strictlyBetter({ points: 99, gap: 30, fatigue: 60, shortfall: 0 }, base)).toBe(false)
    expect(strictlyBetter({ points: 110, gap: 41, fatigue: 60, shortfall: 0 }, base)).toBe(false)
    expect(strictlyBetter({ points: 110, gap: 40, fatigue: 61, shortfall: 0 }, base)).toBe(false)
    expect(strictlyBetter({ points: 110, gap: 40, fatigue: 60, shortfall: 1 }, base)).toBe(false)
  })

  it('只读核心预演：点数、缺口、疲劳、现金缺口都从回执取', () => {
    const preview = previewWith('work_1', 3, 7, 9)
    preview.staff_fatigue = [
      { staff_id: 'a', staff_name: 'A', fatigue: 50, fatigue_delta_min: 2, fatigue_delta_max: 2,
        fatigue_after_min: 52, fatigue_after_max: 52, status: 'work', forced_rest_weeks: 0, forced_rest_weeks_next: 0 },
      { staff_id: 'b', staff_name: 'B', fatigue: 70, fatigue_delta_min: 3, fatigue_delta_max: 3,
        fatigue_after_min: 73, fatigue_after_max: 73, status: 'work', forced_rest_weeks: 0, forced_rest_weeks_next: 0 },
    ]
    expect(metricsOf(preview, 'work_1')).toEqual({ points: 3, gap: 7, fatigue: 73, shortfall: 9 })
    expect(metricsOf(preview, 'missing')).toBeNull()
  })

  it('打磨行不计推进点数', () => {
    const preview = previewWith('work_1', 2, 0, 0)
    preview.works[0].assignments[0].polish = true
    expect(metricsOf(preview, 'work_1')?.points).toBe(1)
  })

  it('挑优选严格占优里推进最多的，且不占优就不推荐', () => {
    const candidates = [
      { focus: 'schedule' as const, metrics: { points: 105, gap: 40, fatigue: 60, shortfall: 0 } },
      { focus: 'cost' as const, metrics: { points: 112, gap: 40, fatigue: 60, shortfall: 0 } },
    ]
    expect(choosePlan('work_1', base, candidates)?.focus).toBe('cost')
    expect(choosePlan('work_1', base, [{ focus: 'quality', metrics: { points: 99, gap: 30, fatigue: 60, shortfall: 0 } }])).toBeNull()
  })

  it('候选只枚举合法优先方向并排除当前值', () => {
    expect(candidateFoci('quality')).toEqual(['schedule', 'cost'])
    expect(candidateFoci('schedule')).toEqual(['quality', 'cost'])
  })

  it('克隆状态只改一条工作的优先方向，原状态不变', () => {
    const state = { works: [
      { id: 'w1', status: 'producing', plan: { focus: 'quality' } },
      { id: 'w2', status: 'producing', plan: { focus: 'cost' } },
    ] } as unknown as V4GameState
    const next = withFocus(state, 'w1', 'schedule')
    expect(next.works[0].plan.focus).toBe('schedule')
    expect(next.works[1].plan.focus).toBe('cost')
    expect(state.works[0].plan.focus).toBe('quality')
  })
})
