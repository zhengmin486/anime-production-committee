/* 引导卡的本地进度：只记玩家看过哪些机制的引导，不进核心存档。
   「同一机制只讲一次」+「一周最多自动出现一次」靠这里的状态实现。 */

const KEY = 'apc.guide.seen.v1'

type GuideState = {
  seen: string[]          // 已经自动讲过的机制 id
  lastWeek: number        // 上一次自动浮出的周次
}

function read(): GuideState {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return { seen: [], lastWeek: -1 }
    const parsed = JSON.parse(raw) as Partial<GuideState>
    return {
      seen: Array.isArray(parsed.seen) ? parsed.seen : [],
      lastWeek: typeof parsed.lastWeek === 'number' ? parsed.lastWeek : -1,
    }
  } catch {
    return { seen: [], lastWeek: -1 }
  }
}

function write(state: GuideState) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* 隐私模式下 localStorage 不可写：引导退化成每次都讲，不影响游戏本体。 */
  }
}

/** 这个机制这周是否已到点自动浮出；首次引导不受「一周一次」限制。 */
export function shouldAutoShow(guideId: string, week: number, firstTime: boolean): boolean {
  const state = read()
  if (state.seen.includes(guideId)) return false
  if (!firstTime && state.lastWeek === week) return false
  return true
}

/** 记录一次自动浮出，之后同一机制不再自动讲。 */
export function markAutoShown(guideId: string, week: number) {
  const state = read()
  if (!state.seen.includes(guideId)) state.seen.push(guideId)
  state.lastWeek = week
  write(state)
}

/** 仅供测试与「重置进度」入口使用。 */
export function clearGuideSeen() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    /* 同上，写不了就算了。 */
  }
}
