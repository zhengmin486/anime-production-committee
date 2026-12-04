import { describe, expect, it } from 'vitest'
import { isV4WeekPreview, type V4WeekPreview } from './weekPreview'

const preview = (): V4WeekPreview => ({
  schema_version: 'v4-week-preview-1',
  week: 3,
  finance: {
    salary_total: 700, temporary_total: 100, operations_total: 200, production_total: 60,
    dispatch_income_total: 0, rigid_total: 1060, balance_after: 1000, affordable: true, gap: 0,
  },
  qualification: { ok: true, issues: [] },
  projects: [{
    work_id: 'work_01', deadline_week: 26, remaining_points: 700,
    base_weekly_points: 38, effective_weekly_points_low: 30, effective_weekly_points_high: 30,
    weeks_needed_best: 24, weeks_needed_worst: 24, eta_week_best: 27, eta_week_worst: 27,
    deadline_margin_weeks: -1, handover_loss_points: 0,
    quality_hint: { in_house_points: 10, external_points: 20, external_ratio_permille: 667 },
  }],
  staff: [{
    staff_id: 'staff_01', assignment_work_id: 'work_01',
    fatigue_now: 0, fatigue_delta_min: 8, fatigue_delta_max: 8, fatigue_after_min: 8, fatigue_after_max: 8,
    morale_now: 80, morale_delta_min: -2, morale_delta_max: -2,
    rest_until_week: 0, resting: false, rest_triggered: false,
    dispatch_ability: '', dispatching: false, dispatch_income_low: 0, dispatch_income_high: 0,
    dispatch_exp_low: 0, dispatch_exp_high: 0,
    primary_items: 1, support_items: 0, handover_items: 0,
    committed_points: 38, effective_points_low: 30, effective_points_high: 30, not_modeled: [],
  }],
  not_modeled: [{ key: 'overtime_fatigue', label: '加班尚未计入' }],
})

describe('isV4WeekPreview', () => {
  it('接受核心产出的完整读模型', () => {
    expect(isV4WeekPreview(preview())).toBe(true)
  })

  it('拒绝账目合计不一致、缺字段或版本不符', () => {
    const badSum = preview()
    badSum.finance.rigid_total = 9999
    expect(isV4WeekPreview(badSum)).toBe(false)
    const badVersion = preview()
    badVersion.schema_version = 'v4-week-preview-2' as V4WeekPreview['schema_version']
    expect(isV4WeekPreview(badVersion)).toBe(false)
    const missing = preview() as unknown as Record<string, unknown>
    delete missing.not_modeled
    expect(isV4WeekPreview(missing)).toBe(false)
  })
})
