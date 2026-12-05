import type { V4GameState, V4WorkItem } from './v4Types'

/* 交付门槛与核心一致：所有门槛工作项都要满足 work_done × 1000 ≥ deliver_at × work_total。
   这里只做界面预判，核心的 deliver_work 仍是最终权威。 */
export function workItemsOf(work: V4GameState['works'][number]): V4WorkItem[] {
  return [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
}

export function isDeliverable(work: V4GameState['works'][number]): boolean {
  return workItemsOf(work)
    .filter((item) => item.is_gate)
    .every((item) => BigInt(item.work_done) * 1000n >= BigInt(item.deliver_at) * BigInt(item.work_total))
}

export function findDeliverableWork(state: V4GameState): V4GameState['works'][number] | undefined {
  return state.works.find((work) => work.status === 'producing' && isDeliverable(work))
}
