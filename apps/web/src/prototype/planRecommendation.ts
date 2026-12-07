import type { V4GameState, V4Project, V4WorkPlan } from './v4Types'
import type { V4WeekPreview } from '../types/gameV4'

// #263 推荐制作方针：只读复用核心 preview_next_week，不复制一套经营规则。
// 方针字段本来就在 state.works[].plan 里，预览按传入的 state 算；克隆状态、只改候选方针，
// 再让核心给两份下周预演即可对照。命令签名与回执都不变，不需要新增核心命令。

export type PlanFocus = V4WorkPlan['focus']
export const PLAN_FOCI: PlanFocus[] = ['quality', 'schedule', 'cost']

export interface PlanMetrics {
  /* 该片下周预计社内投入点数（打磨行不算推进）。 */
  points: number
  /* 该片下周外包缺口；核心口径，越大越赶不上工期。 */
  gap: number
  /* 全员预计疲劳上界，越大越接近强制休养。 */
  fatigue: number
  /* 下周现金缺口，越大越可能付不出刚性支出。 */
  shortfall: number
}

export interface PlanSuggestion {
  workId: string
  focus: PlanFocus
  before: PlanMetrics
  after: PlanMetrics
}

/* 克隆状态只改一个项目的优先方向；不写回原 state，不动人数、资金或工期。 */
export function withFocus(state: V4GameState, workId: string, focus: PlanFocus): V4GameState {
  return {
    ...state,
    works: state.works.map((work): V4Project => work.id === workId
      ? { ...work, plan: { ...work.plan, focus } }
      : work),
  }
}

/* 四项指标全部取自核心预演回执：界面不自己估点数、疲劳、缺口或现金。 */
export function metricsOf(preview: V4WeekPreview, workId: string): PlanMetrics | null {
  const work = preview.works.find((entry) => entry.work_id === workId)
  if (!work) return null
  const points = work.assignments.reduce((total, line) => total + (line.polish ? 0 : line.points), 0)
  const fatigue = preview.staff_fatigue.reduce((peak, line) => Math.max(peak, line.fatigue_after_max), 0)
  return {
    points,
    gap: work.outsourcing.gap_total,
    fatigue,
    shortfall: preview.cash.shortfall,
  }
}

/* 严格占优：推进不减、疲劳不增、缺口不扩、现金缺口不扩，且至少一项真的变好。 */
export function strictlyBetter(after: PlanMetrics, before: PlanMetrics): boolean {
  return after.points >= before.points
    && after.gap <= before.gap
    && after.fatigue <= before.fatigue
    && after.shortfall <= before.shortfall
    && (after.points > before.points || after.gap < before.gap || after.fatigue < before.fatigue || after.shortfall < before.shortfall)
}

/* 候选项已经由核心算好；这里只做可复现的挑优，不掺任何阈值或平衡假设。 */
export function choosePlan(
  workId: string,
  baseline: PlanMetrics,
  candidates: Array<{ focus: PlanFocus; metrics: PlanMetrics }>,
): PlanSuggestion | null {
  const eligible = candidates.filter((candidate) => strictlyBetter(candidate.metrics, baseline))
  if (eligible.length === 0) return null
  /* 先比推进点数，再比缺口，最后按固定顺序取，保证同状态同结果。 */
  eligible.sort((left, right) =>
    right.metrics.points - left.metrics.points ||
    left.metrics.gap - right.metrics.gap ||
    PLAN_FOCI.indexOf(left.focus) - PLAN_FOCI.indexOf(right.focus))
  const pick = eligible[0]
  return { workId, focus: pick.focus, before: baseline, after: pick.metrics }
}

/* 候选方针只枚举「优先方向」的合法取值，并排除当前值；其余字段一律沿用。 */
export function candidateFoci(current: PlanFocus): PlanFocus[] {
  return PLAN_FOCI.filter((focus) => focus !== current)
}
