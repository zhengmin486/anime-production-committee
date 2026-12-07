import { useCallback, useEffect, useMemo, useState } from 'react'
import type { V4GameState } from './v4Types'
import { advanceTutorial, initialTutorial, isTutorialVisible, readTutorial, reconcileTutorial, stepKey, tutorialTargets, writeTutorial } from './tutorial'
import type { TutorialContext, TutorialProgress } from './tutorial'
import { findDeliverableWork } from './workDelivery'

/* 这几步除了等真实状态，也允许玩家直接说「就这样开工」：人员安排不是必须全部完成的动作。 */
const MANUAL_STEPS = new Set(['welcome', 'team', 'project'])

/* 教程进度只在本地；自动推进靠真实状态，不记录「玩家点过哪个按钮」。 */
export function useTutorial(input: {
  state: V4GameState | null
  panel: string | null
  view: string | null
  cardOpen: boolean
  detail: string | null
  selectedOfferId: string
  startingOfferId: string | null
}) {
  const [progress, setProgress] = useState<TutorialProgress | null>(null)
  const [hintDismissed, setHintDismissed] = useState(false)

  useEffect(() => {
    if (!input.state || progress) return
    setProgress(readTutorial() ?? initialTutorial(input.state.company.week))
  }, [input.state, progress])

  useEffect(() => {
    if (progress) writeTutorial(progress)
  }, [progress])

  const context = useMemo<TutorialContext | null>(() => input.state ? {
    state: input.state, panel: input.panel, view: input.view, cardOpen: input.cardOpen,
    detail: input.detail, selectedOfferId: input.selectedOfferId, startingOfferId: input.startingOfferId,
  } : null, [input.state, input.panel, input.view, input.cardOpen, input.detail, input.selectedOfferId, input.startingOfferId])

  useEffect(() => {
    if (!progress || !context) return
    const reconciled = reconcileTutorial(progress, context.state)
    if (reconciled) { setProgress(reconciled); return }
    const next = advanceTutorial(progress, context)
    if (next) setProgress(next)
  }, [progress, context])

  const deliverable = useMemo(() => input.state ? findDeliverableWork(input.state) : undefined, [input.state])
  /* 只提示教程那部片；别家片够线了不该把教程叫回来。 */
  const tutorialDeliverable = Boolean(progress?.workId && deliverable?.id === progress.workId)

  useEffect(() => {
    if (!tutorialDeliverable) setHintDismissed(false)
  }, [tutorialDeliverable])

  const step = progress ? stepKey(progress) : 'welcome'
  const targets = progress && context ? tutorialTargets(progress, context) : []
  const visible = Boolean(progress && context && isTutorialVisible(progress, context, tutorialDeliverable)
    && !(step === 'deliver' && hintDismissed))

  const next = useCallback(() => {
    setProgress((current) => {
      if (!current) return current
      const key = stepKey(current)
      if (key === 'result') return { ...current, status: 'done' }
      if (MANUAL_STEPS.has(key)) return { ...current, step: current.step + 1 }
      return current
    })
  }, [])

  const dismissHint = useCallback(() => setHintDismissed(true), [])
  const skip = useCallback(() => setProgress((current) => current ? { ...current, status: 'skipped' } : current), [])
  /* #263：深度只是本地偏好，切换不动进度——切回轻松开始时从当前步继续。 */
  const toggleDepth = useCallback(() => setProgress((current) => current
    ? { ...current, depth: current.depth === 'free' ? 'light' : 'free' }
    : current), [])

  return {
    progress, step, targets, visible, tutorialDeliverable, next, skip, dismissHint, toggleDepth,
    depth: progress?.depth ?? 'light' as const,
    /* 手动步给「下一步」；够了线的那步给「知道了」；看结果点完就收尾。 */
    primary: step === 'result' ? 'acknowledge' as const : step === 'deliver' ? 'dismiss' as const : MANUAL_STEPS.has(step) ? 'next' as const : null,
  }
}
