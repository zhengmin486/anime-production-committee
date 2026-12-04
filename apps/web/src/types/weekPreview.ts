// Q11 计划态只读预览的派生读模型（DEC-UI-002）。
// 该结构不存在于 GameState/存档中；仅由 WASM 的 preview_week 纯函数返回。

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const integer = (value: unknown): value is number => Number.isSafeInteger(value)
const signed = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)
const nullableInteger = (value: unknown): value is number | null => value === null || integer(value)
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const arrayOf = (value: unknown, guard: (item: unknown) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => guard(item))

export interface V4WeekPreviewFinance {
  salary_total: number
  temporary_total: number
  operations_total: number
  production_total: number
  dispatch_income_total: number
  rigid_total: number
  balance_after: number
  affordable: boolean
  gap: number
}

export interface V4WeekPreviewQualificationIssue {
  work_id: string
  code: string
  message: string
}

export interface V4WeekPreviewProject {
  work_id: string
  deadline_week: number
  remaining_points: number
  base_weekly_points: number
  effective_weekly_points_low: number
  effective_weekly_points_high: number
  weeks_needed_best: number
  weeks_needed_worst: number
  eta_week_best: number | null
  eta_week_worst: number | null
  deadline_margin_weeks: number | null
  handover_loss_points: number
  quality_hint: {
    in_house_points: number
    external_points: number
    external_ratio_permille: number
  }
}

export interface V4WeekPreviewStaff {
  staff_id: string
  assignment_work_id: string | null
  fatigue_now: number
  fatigue_delta_min: number
  fatigue_delta_max: number
  fatigue_after_min: number
  fatigue_after_max: number
  morale_now: number
  morale_delta_min: number
  morale_delta_max: number
  rest_until_week: number
  resting: boolean
  rest_triggered: boolean
  dispatch_ability: string
  dispatching: boolean
  dispatch_income_low: number
  dispatch_income_high: number
  dispatch_exp_low: number
  dispatch_exp_high: number
  primary_items: number
  support_items: number
  handover_items: number
  committed_points: number
  effective_points_low: number
  effective_points_high: number
  not_modeled: string[]
}

export interface V4WeekPreview {
  schema_version: 'v4-week-preview-1'
  week: number
  finance: V4WeekPreviewFinance
  qualification: { ok: boolean; issues: V4WeekPreviewQualificationIssue[] }
  projects: V4WeekPreviewProject[]
  staff: V4WeekPreviewStaff[]
  not_modeled: { key: string; label: string }[]
}

export const isV4WeekPreview = (value: unknown): value is V4WeekPreview => {
  if (!record(value) || value.schema_version !== 'v4-week-preview-1' || !integer(value.week)) return false
  const finance = value.finance
  if (!record(finance)
    || !integer(finance.salary_total) || !integer(finance.temporary_total)
    || !integer(finance.operations_total) || !integer(finance.production_total)
    || !integer(finance.dispatch_income_total)
    || !integer(finance.rigid_total) || !signed(finance.balance_after) || !integer(finance.gap)
    || typeof finance.affordable !== 'boolean') return false
  if (finance.rigid_total !== finance.salary_total + finance.temporary_total
      + finance.operations_total + finance.production_total) return false
  const qualification = value.qualification
  if (!record(qualification) || typeof qualification.ok !== 'boolean'
    || !arrayOf(qualification.issues, (item) => record(item) && text(item.work_id) && text(item.code) && text(item.message))) return false
  if (!arrayOf(value.projects, (item) => {
    if (!record(item) || !text(item.work_id) || !integer(item.deadline_week) || !integer(item.remaining_points)
      || !integer(item.base_weekly_points) || !integer(item.effective_weekly_points_low)
      || !integer(item.effective_weekly_points_high) || !integer(item.weeks_needed_best)
      || !integer(item.weeks_needed_worst) || !nullableInteger(item.eta_week_best)
      || !nullableInteger(item.eta_week_worst) || !nullableInteger(item.deadline_margin_weeks)
      || !integer(item.handover_loss_points) || !record(item.quality_hint)) return false
    const hint = item.quality_hint
    return integer(hint.in_house_points) && integer(hint.external_points)
      && integer(hint.external_ratio_permille) && hint.external_ratio_permille >= 0 && hint.external_ratio_permille <= 1000
      && item.weeks_needed_best <= item.weeks_needed_worst
  })) return false
  if (!arrayOf(value.staff, (item) => record(item) && text(item.staff_id)
    && (item.assignment_work_id === null || text(item.assignment_work_id))
    && integer(item.fatigue_now) && integer(item.fatigue_delta_min) && integer(item.fatigue_delta_max)
    && integer(item.fatigue_after_min) && integer(item.fatigue_after_max)
    && integer(item.morale_now) && integer(item.morale_delta_min) && integer(item.morale_delta_max)
    && integer(item.rest_until_week) && typeof item.resting === 'boolean' && typeof item.rest_triggered === 'boolean'
    && typeof item.dispatch_ability === 'string' && typeof item.dispatching === 'boolean'
    && integer(item.dispatch_income_low) && integer(item.dispatch_income_high)
    && integer(item.dispatch_exp_low) && integer(item.dispatch_exp_high)
    && integer(item.primary_items) && integer(item.support_items) && integer(item.handover_items)
    && integer(item.committed_points) && integer(item.effective_points_low)
    && integer(item.effective_points_high) && arrayOf(item.not_modeled, text))) return false
  return arrayOf(value.not_modeled, (item) => record(item) && text(item.key) && text(item.label))
}
