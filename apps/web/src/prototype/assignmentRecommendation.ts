import type { V4Ability, V4GameState, V4WorkItem } from './v4Types'

/* 推荐安排只读核心状态：#263 审查要求推荐方案复用 Runtime 规则与实际状态，不另立一套经营规则。
   判据全是被动事实——「这部片还剩多少不可外包的活」「谁现在有空且能对上这项能力」，
   不估算产能、不预测质量，也不替玩家做不可逆决定。 */
export interface AssignmentSuggestion {
  staffId: string
  staffName: string
  role: string
  ability: V4Ability
  remaining: number
  abilityValue: number
}

const itemsOf = (state: V4GameState, workId: string): V4WorkItem[] => {
  const work = state.works.find((entry) => entry.id === workId)
  if (!work) return []
  return [
    ...work.common.items,
    ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)),
  ]
}

/* 不可外包（旧档缺 `outsourceable` 时按不可外包处理）且未完成的活，按能力汇总剩余点数。 */
export function remainingCoreByAbility(state: V4GameState, workId: string): Partial<Record<V4Ability, number>> {
  const remaining: Partial<Record<V4Ability, number>> = {}
  for (const item of itemsOf(state, workId)) {
    if (item.outsourceable === true) continue
    const left = item.work_total - item.work_done
    if (left <= 0) continue
    remaining[item.ability] = (remaining[item.ability] ?? 0) + left
  }
  return remaining
}

const primaryAbility = (abilities: Record<V4Ability, number>): V4Ability => {
  const entries = Object.entries(abilities) as Array<[V4Ability, number]>
  return entries.reduce((best, current) => current[1] > best[1] ? current : best)[0]
}

/* 推荐谁进组：从「空闲、未休养、非监督」的核心员工里，优先挑主能力对得上当前最大剩余活的人。
   已被别的项目占用的人不动——人员唯一归属由核心守，界面不再制造第二套调度。 */
export function recommendAssignment(state: V4GameState, workId: string, limit = 1): AssignmentSuggestion[] {
  const work = state.works.find((entry) => entry.id === workId)
  if (!work || work.status !== 'producing') return []
  const remaining = remainingCoreByAbility(state, workId)
  const abilities = Object.keys(remaining) as V4Ability[]
  if (abilities.length === 0) return []

  const pool = state.staff.filter((staff) => staff.employment === 'core' &&
    staff.assignment_work_id === null &&
    staff.id !== work.supervisor_staff_id &&
    (staff.forced_rest_weeks ?? 0) === 0)
  if (pool.length === 0) return []

  return pool
    .map((staff) => {
      const ability = primaryAbility(staff.abilities)
      return {
        staffId: staff.id,
        staffName: staff.name,
        role: staff.role,
        ability,
        remaining: remaining[ability] ?? 0,
        abilityValue: staff.abilities[ability] ?? 0,
      }
    })
    .sort((left, right) => right.remaining - left.remaining || right.abilityValue - left.abilityValue ||
      left.staffId.localeCompare(right.staffId))
    .slice(0, Math.max(1, limit))
}
