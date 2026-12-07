import type { V4GameState } from './v4Types'

/* 开局教程只在前端记进度：不写进存档，换设备或清本地就当没走过。线性段走到第一次推进周为止；之后只剩交片、看结果两次提示。 */
export const TUTORIAL_STEPS = [
  'welcome', 'team', 'market', 'offer', 'start', 'supervisor', 'project', 'week', 'deliver', 'result',
] as const
export type TutorialStepKey = typeof TUTORIAL_STEPS[number]

export type TutorialStatus = 'running' | 'guided' | 'done' | 'skipped'

/* #263 审查第 1 项：同一套引导支持两种投入程度。
   light = 轻松开始（默认）：箭头逐步指路 + 推荐安排；free = 自主经营：不自动弹引导，可随时切回。 */
export type TutorialDepth = 'light' | 'free'

export interface TutorialProgress {
  status: TutorialStatus
  depth: TutorialDepth
  step: number
  /* 立项后落定是哪部片；交片与看结果都认这个 id。 */
  workId: string | null
  /* 监督步骤开始前先记住要接的企划，等项目出现再认领。 */
  pendingOfferId: string | null
  /* 进入推进周步骤时的周次；之后靠周次变化判断玩家真的推进了。 */
  baseWeek: number | null
}

const STORAGE_KEY = 'apc.tutorial.v1'
const MAX_STEP = TUTORIAL_STEPS.length - 1

export function stepKey(progress: TutorialProgress): TutorialStepKey {
  return TUTORIAL_STEPS[Math.min(Math.max(progress.step, 0), MAX_STEP)]
}

export function initialTutorial(week: number): TutorialProgress {
  return { status: 'running', depth: 'light', step: 0, workId: null, pendingOfferId: null, baseWeek: week }
}

export function readTutorial(): TutorialProgress | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<TutorialProgress>
    if (!value || !['running', 'guided', 'done', 'skipped'].includes(value.status ?? '')) return null
    if (typeof value.step !== 'number' || value.step < 0 || value.step > MAX_STEP) return null
    return {
      status: value.status as TutorialStatus,
      depth: value.depth === 'free' ? 'free' : 'light', step: value.step,
      workId: typeof value.workId === 'string' ? value.workId : null,
      pendingOfferId: typeof value.pendingOfferId === 'string' ? value.pendingOfferId : null,
      baseWeek: typeof value.baseWeek === 'number' ? value.baseWeek : null,
    }
  } catch {
    return null
  }
}

export function writeTutorial(progress: TutorialProgress) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch {
    /* 本地被禁时教程仍能走完，只是下次打开会重来。 */
  }
}

export function clearTutorial() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export interface TutorialContext {
  state: V4GameState
  panel: string | null
  view: string | null
  cardOpen: boolean
  detail: string | null
  selectedOfferId: string
  startingOfferId: string | null
}

/* 自动推进：只认能观察到的事实，不猜玩家点了哪。返回新进度，没有变化就返回 null。 */
export function advanceTutorial(progress: TutorialProgress, ctx: TutorialContext): TutorialProgress | null {
  const key = stepKey(progress)
  if (progress.status === 'done' || progress.status === 'skipped') return null
  if (key === 'market') {
    return ctx.panel === 'business' && ctx.view === 'market' ? { ...progress, step: 3 } : null
  }
  if (key === 'offer') {
    return ctx.selectedOfferId ? { ...progress, step: 4 } : null
  }
  if (key === 'start') {
    return ctx.startingOfferId ? { ...progress, step: 5, pendingOfferId: ctx.startingOfferId } : null
  }
  if (key === 'supervisor') {
    if (!progress.pendingOfferId) return null
    const work = ctx.state.works.find((item) => item.offer.id === progress.pendingOfferId)
    return work ? { ...progress, step: 6, workId: work.id, pendingOfferId: null } : null
  }
  if (key === 'project') {
    if (!progress.workId) return null
    const work = ctx.state.works.find((item) => item.id === progress.workId)
    if (!work) return null
    // 2026-12-06 zm 审查（#263）：不把「全员进组」当教程门槛。
    // 监督在立项时已归属，只要有一名非监督核心执行员工进组，首作就具备开工条件；
    // 其余人调不调入由经营策略决定，工作项仍由自动分派处理。
    const supervisorId = typeof work.supervisor_staff_id === 'string' ? work.supervisor_staff_id : null
    const executors = ctx.state.staff.filter((staff) => staff.employment === 'core' &&
      staff.assignment_work_id === progress.workId && (!supervisorId || staff.id !== supervisorId))
    return executors.length > 0 ? { ...progress, step: 7, baseWeek: null } : null
  }
  if (key === 'week') {
    if (progress.baseWeek === null) return { ...progress, baseWeek: ctx.state.company.week }
    return ctx.state.company.week > progress.baseWeek ? { ...progress, status: 'guided', step: 8 } : null
  }
  if (key === 'deliver') {
    if (!progress.workId) return null
    const delivered = ctx.state.archive.works.some((work) => work.id === progress.workId)
    const stillProducing = ctx.state.works.some((work) => work.id === progress.workId)
    return delivered && !stillProducing ? { ...progress, step: 9 } : null
  }
  return null
}

/* 读档可能把进度带到不存在的作品上：整条指引重来，而不是指着一部没了的片。 */
export function reconcileTutorial(progress: TutorialProgress, state: V4GameState): TutorialProgress | null {
  if (progress.status !== 'running' && progress.status !== 'guided') return null
  if (progress.step < 5 || !progress.workId) return null
  const alive = state.works.some((work) => work.id === progress.workId) || state.archive.works.some((work) => work.id === progress.workId)
  return alive ? null : initialTutorial(state.company.week)
}

export function tutorialTargets(progress: TutorialProgress, ctx: TutorialContext): string[] {
  const key = stepKey(progress)
  if (key === 'team') return ['[data-guide="nav-people"]']
  if (key === 'market') return ['[data-guide="nav-business"]']
  if (key === 'offer') return ['[data-guide="offer-list"]', '[data-guide="offer-start"]']
  if (key === 'start') return ['[data-guide="offer-start"]']
  if (key === 'supervisor') return ['[data-guide="supervisor-confirm"]']
  if (key === 'project') {
    if (ctx.detail === 'workHome') return ['[data-guide="close-card"]']
    if (ctx.panel === 'people' && ctx.view === 'roster') return ['[data-guide="roster"]']
    return ['[data-guide="nav-people"]']
  }
  if (key === 'week') {
    if (ctx.panel === 'week' && ctx.view === 'receipt') return ['[data-guide="advance-week"]']
    return ctx.cardOpen ? ['[data-guide="close-card"]'] : ['[data-guide="nav-week"]']
  }
  if (key === 'deliver') {
    if (ctx.detail === 'workHome') return ['[data-guide="deliver"]']
    return ctx.cardOpen ? ['[data-guide="close-card"]'] : ['[data-guide="project-strip"]']
  }
  if (key === 'result') return ['[data-guide="work-record"]']
  return []
}

/* 这两步只在现场出现时才提示，不在玩家做别的事时挡路。 */
export function isTutorialVisible(progress: TutorialProgress, ctx: TutorialContext, deliverable: boolean): boolean {
  if (progress.status === 'done' || progress.status === 'skipped') return false
  /* 自主经营：玩家不想被自动引导打断；切回轻松开始后从当前步继续。 */
  if (progress.depth === 'free') return false
  const key = stepKey(progress)
  if (key === 'deliver') return deliverable
  if (key === 'result') return ctx.detail === 'workRecord'
  return true
}
