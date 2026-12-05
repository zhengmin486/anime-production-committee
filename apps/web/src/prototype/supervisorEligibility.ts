import type { V4GameState, V4Offer, V4Staff } from './v4Types'

/* 接企划选监督的候选筛选。规则对齐 game-core/kernel.cpp 的 can_supervise_project
   与 runtime.cpp 的 supervisor_candidate_eligible：界面先筛，核心仍是最终权威。
   企划的 workload_scale_permille 前端拿不到，按默认 1000（中档）算 size=1。 */

const supervisorRoles = new Set(['director', 'animation_director', 'production_manager', '监督'])

function compositeS(abilities: Record<string, number>): number {
  const sorted = Object.values(abilities).sort((a, b) => b - a)
  const sum = (from: number, to: number) => sorted.slice(from, to).reduce((total, value) => total + value, 0)
  const top3 = sum(0, 3) * 600 / 3
  const middle = sum(3, 5) * 240 / 2
  const tail = sum(5, 7) * 160 / 2
  return Math.max(0, Math.min(10000, Math.round((top3 + middle + tail) * 100 / 1000)))
}

function scaleRow(scale: string): number {
  if (scale === 'short') return 0
  if (scale === 'ova') return 1
  if (scale === 'movie') return 3
  return 2
}

const thresholds = [
  [25, 40, 50],
  [0, 45, 55],
  [45, 55, 65],
  [50, 62, 72],
]

function isQualified(staff: V4Staff, offer: V4Offer): boolean {
  const channel = supervisorRoles.has(staff.role) || staff.role === '演出'
  if (!channel) return false
  const row = scaleRow(offer.scale)
  if (staff.role === '演出' && row !== 0 && row !== 1) return false
  return compositeS(staff.abilities) >= thresholds[row][1] * 100
}

export function supervisorCandidates(state: V4GameState, offer: V4Offer): V4Staff[] {
  const supervisingElsewhere = new Set(
    state.works
      .filter((work) => work.status === 'producing')
      .map((work) => work.supervisor_staff_id)
      .filter((id): id is string => id !== null),
  )
  return state.staff.filter((staff) => {
    if (staff.employment !== 'core') return false
    if (('forced_rest_weeks' in staff) && Number((staff as { forced_rest_weeks?: number }).forced_rest_weeks ?? 0) > 0) return false
    if (staff.assignment_work_id !== null) return false
    if (supervisingElsewhere.has(staff.id)) return false
    return isQualified(staff, offer)
  })
}
