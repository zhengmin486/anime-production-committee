import { describe, expect, it } from 'vitest'
import type { V4GameState } from './v4Types'
import { advanceTutorial, initialTutorial, isTutorialVisible, readTutorial, reconcileTutorial, stepKey, tutorialTargets, writeTutorial } from './tutorial'
import type { TutorialContext, TutorialProgress } from './tutorial'

const progress = (over: Partial<TutorialProgress> = {}): TutorialProgress => ({
  status: 'running', depth: 'light', step: 0, workId: null, pendingOfferId: null, baseWeek: 0, ...over,
})

const makeState = (over: Partial<V4GameState> = {}) => ({
  company: { week: 0 }, staff: [], works: [], archive: { works: [] }, ...over,
} as unknown as V4GameState)

const context = (state: V4GameState, over: Partial<TutorialContext> = {}): TutorialContext => ({
  state, panel: null, view: null, cardOpen: false, detail: null, selectedOfferId: '', startingOfferId: null, ...over,
})

describe('开局教程状态机', () => {
  it('进入业务市场、点企划、点开始制作，三步各自靠真实动作推进', () => {
    const state = makeState()
    const market = advanceTutorial(progress({ step: 2 }), context(state, { panel: 'business', view: 'market' }))
    expect(market?.step).toBe(3)
    expect(advanceTutorial(market!, context(state, { selectedOfferId: 'offer_1' }))?.step).toBe(4)
    const supervisor = advanceTutorial(progress({ step: 4 }), context(state, { startingOfferId: 'offer_1' }))
    expect(supervisor).toMatchObject({ step: 5, pendingOfferId: 'offer_1' })
  })

  it('派一名非监督核心进组就算排完，不要求全员进组', () => {
    const work = { id: 'work_1', offer: { id: 'offer_1' }, supervisor_staff_id: 'staff_sup' }
    const staff = [
      { id: 'staff_sup', employment: 'core', assignment_work_id: 'work_1' },
      { id: 'staff_draw', employment: 'core', assignment_work_id: null },
      { id: 'staff_anim', employment: 'core', assignment_work_id: null },
    ]
    const state = makeState({ works: [work], staff } as unknown as Partial<V4GameState>)
    const claimed = advanceTutorial(progress({ step: 5, pendingOfferId: 'offer_1' }), context(state))
    expect(claimed).toMatchObject({ step: 6, workId: 'work_1', pendingOfferId: null })
    // 只有监督进组不推进：监督是立项时自动归属的，不代表玩家排过执行人员。
    expect(advanceTutorial(claimed!, context(state))).toBeNull()

    staff[1].assignment_work_id = 'work_1'
    expect(advanceTutorial(claimed!, context(state))).toMatchObject({ step: 7, baseWeek: null })
  })

  it('推进周步骤先记基准周，下周次才收掉线性指引', () => {
    const state = makeState({ company: { week: 3 } } as unknown as Partial<V4GameState>)
    const entered = advanceTutorial(progress({ step: 7, baseWeek: null }), context(state))
    expect(entered).toEqual(progress({ step: 7, baseWeek: 3 }))
    const next = makeState({ company: { week: 4 } } as unknown as Partial<V4GameState>)
    expect(advanceTutorial(entered!, context(next))).toMatchObject({ status: 'guided', step: 8 })
  })

  it('教程那部片交出去以后才翻到看结果', () => {
    const still = makeState({ works: [{ id: 'work_1', offer: { id: 'offer_1' } }] } as unknown as Partial<V4GameState>)
    expect(advanceTutorial(progress({ step: 8, workId: 'work_1' }), context(still))).toBeNull()
    const delivered = makeState({ archive: { works: [{ id: 'work_1' }] } } as unknown as Partial<V4GameState>)
    expect(advanceTutorial(progress({ step: 8, workId: 'work_1' }), context(delivered))).toMatchObject({ step: 9 })
  })

  it('读档指到不存在的作品时整条重来', () => {
    const state = makeState({ company: { week: 9 } } as unknown as Partial<V4GameState>)
    expect(reconcileTutorial(progress({ step: 6, workId: 'gone' }), state)).toMatchObject({ step: 0, baseWeek: 9 })
    expect(reconcileTutorial(progress({ step: 6, workId: 'gone' }), makeState({ archive: { works: [{ id: 'gone' }] } } as unknown as Partial<V4GameState>))).toBeNull()
  })

  it('交片与看结果只在现场出现时提示，不挡日常操作', () => {
    const state = makeState()
    expect(isTutorialVisible(progress({ step: 8, workId: 'work_1' }), context(state), false)).toBe(false)
    expect(isTutorialVisible(progress({ step: 8, workId: 'work_1' }), context(state), true)).toBe(true)
    expect(isTutorialVisible(progress({ step: 9, workId: 'work_1' }), context(state), false)).toBe(false)
    expect(isTutorialVisible(progress({ step: 9, workId: 'work_1' }), context(state, { detail: 'workRecord' }), false)).toBe(true)
  })

  it('推进周的指向随卡片开合切换，不会指着被遮住的导航', () => {
    expect(tutorialTargets(progress({ step: 7 }), context(makeState(), { cardOpen: true, detail: 'workHome' }))).toEqual(['[data-guide="close-card"]'])
    expect(tutorialTargets(progress({ step: 7 }), context(makeState(), { panel: 'week', view: 'receipt', cardOpen: true }))).toEqual(['[data-guide="advance-week"]'])
    expect(tutorialTargets(progress({ step: 7 }), context(makeState()))).toEqual(['[data-guide="nav-week"]'])
    expect(stepKey(progress({ step: 99 }))).toBe('result')
  })

  it('排人与交片都按当前卡片状态换指向，不让人点被遮住的入口', () => {
    const state = makeState()
    expect(tutorialTargets(progress({ step: 6 }), context(state, { detail: 'workHome', cardOpen: true }))).toEqual(['[data-guide="close-card"]'])
    expect(tutorialTargets(progress({ step: 6 }), context(state, { panel: 'people', view: 'roster', cardOpen: true }))).toEqual(['[data-guide="roster"]'])
    expect(tutorialTargets(progress({ step: 6 }), context(state))).toEqual(['[data-guide="nav-people"]'])
    expect(tutorialTargets(progress({ step: 8 }), context(state, { detail: 'workHome', cardOpen: true }))).toEqual(['[data-guide="deliver"]'])
    expect(tutorialTargets(progress({ step: 8 }), context(state, { cardOpen: true, detail: 'staff' }))).toEqual(['[data-guide="close-card"]'])
    expect(tutorialTargets(progress({ step: 8 }), context(state))).toEqual(['[data-guide="project-strip"]'])
  })

  it('自主经营不自动弹引导，切回轻松开始仍从当前步继续', () => {
    const state = makeState()
    const light = progress({ step: 6, workId: 'work_1' })
    expect(isTutorialVisible(light, context(state), false)).toBe(true)
    /* 自主经营：同一进度、同一现场也不再自动弹。 */
    expect(isTutorialVisible({ ...light, depth: 'free' }, context(state), false)).toBe(false)
    expect(isTutorialVisible({ ...light, depth: 'free' }, context(state, { detail: 'workRecord' }), true)).toBe(false)
    /* 深度只是偏好，不推进也不重置。 */
    expect(stepKey({ ...light, depth: 'free' })).toBe(stepKey(light))
  })

  it('深度存本地：旧记录没有该字段时按轻松开始读回', () => {
    localStorage.clear()
    const saved = initialTutorial(3)
    writeTutorial({ ...saved, step: 4, depth: 'free' })
    expect(readTutorial()).toMatchObject({ step: 4, depth: 'free' })
    /* 升级前写下的记录没有 depth，不能被判成损坏。 */
    localStorage.setItem('apc.tutorial.v1', JSON.stringify({ status: 'running', step: 2, workId: null, pendingOfferId: null, baseWeek: 0 }))
    expect(readTutorial()).toMatchObject({ step: 2, depth: 'light' })
    localStorage.clear()
  })
})
