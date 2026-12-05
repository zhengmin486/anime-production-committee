import type { V4GameState, V4Offer, V4Staff } from './v4Types'

/* 接企划选监督：候选预筛与 Runtime 的 supervisor_gate / can_supervise_project 同口径。
   Runtime 缺省 workload_scale_permille=1000；有值时必须按实际工作量比例映射规模档。 */

const supervisorRoles = new Set(['director', 'animation_director', 'production_manager', '监督'])

export function compositeSCenti(abilities: Record<string, number>): number {
  const sorted = Object.values(abilities).sort((a, b) => b - a)
  const sum = (from: number, to: number) => sorted.slice(from, to).reduce((total, value) => total + value, 0)
  const top3 = sum(0, 3) * 600 / 3
  const middle = sum(3, 5) * 240 / 2
  const tail = sum(5, 7) * 160 / 2

  // kernel::composite_s_centi uses integer division (truncation), not round-to-nearest.
  return Math.max(0, Math.min(10000, Math.trunc((top3 + middle + tail) * 100 / 1000)))
}

function scaleRow(scale: string): number {
  if (scale === 'short') return 0
  if (scale === 'ova') return 1
  if (scale === 'movie') return 3
  return 2
}

/* kernel::project_size_bucket: <900 => small, 900..1100 => medium, >1100 => large. */
export function projectSizeBucket(workloadScalePermille = 1000): number {
  if (workloadScalePermille < 900) return 0
  if (workloadScalePermille <= 1100) return 1
  return 2
}

const thresholds = [
  [25, 40, 50],
  [0, 45, 55],
  [45, 55, 65],
  [50, 62, 72],
] as const

export function isQualifiedSupervisor(staff: V4Staff, offer: V4Offer): boolean {
  const supervisorChannel = supervisorRoles.has(staff.role) || staff.role === '演出'
  if (!supervisorChannel) return false

  const row = scaleRow(offer.scale)
  if (staff.role === '演出' && row !== 0 && row !== 1) return false

  const size = projectSizeBucket(offer.workload_scale_permille ?? 1000)
  return compositeSCenti(staff.abilities) >= thresholds[row][size] * 100
}

export function supervisorCandidates(state: V4GameState, offer: V4Offer): V4Staff[] {
  return state.staff.filter((staff) => {
    if (staff.employment !== 'core') return false
    if ((staff.forced_rest_weeks ?? 0) > 0) return false
    // A new project has no work_id yet, so only company-idle staff are eligible to be preselected.
    if (staff.assignment_work_id !== null) return false
    return isQualifiedSupervisor(staff, offer)
  })
}
