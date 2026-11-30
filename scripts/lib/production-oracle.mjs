import { Stream, drawBelow, hashText } from './coordinate-random.mjs'

export const WEEKLY_WORKLOAD_MIN_PERMILLE = 900
export const WEEKLY_WORKLOAD_MAX_PERMILLE = 1100

export function weeklyWorkloadPermille(seed, week, workId, staffId) {
  const purpose = hashText(`${workId}|${staffId}|weekly_workload`)
  return WEEKLY_WORKLOAD_MIN_PERMILLE + drawBelow(
    seed,
    week,
    Stream.production,
    purpose,
    0,
    WEEKLY_WORKLOAD_MAX_PERMILLE - WEEKLY_WORKLOAD_MIN_PERMILLE + 1
  )
}
