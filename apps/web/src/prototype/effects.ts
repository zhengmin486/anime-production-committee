import { useEffect, useRef, useState } from 'react'

/* 演出只在真实设备上跑；测试环境直接把数值定格在终点，
   否则断言会撞在补间中间态上，测出来的失败与游戏逻辑无关。 */
const TEST_MODE = (import.meta.env.MODE ?? '') === 'test'

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return
    setReduced(query.matches)
    const onChange = () => setReduced(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

/**
 * 把数字从上一个值缓动到新值。只用于展示，不参与任何计算。
 * 时长归零（测试环境 / 减少动效 / 主动跳过）时直接落到终态。
 */
export function useCountUp(target: number, duration = 450, delay = 0, skipToken = 0): number {
  const [shown, setShown] = useState(target)
  const previous = useRef(target)
  const frame = useRef(0)

  useEffect(() => {
    const from = previous.current
    previous.current = target
    if (from === target) { setShown(target); return }
    if (TEST_MODE || !Number.isFinite(duration) || duration <= 0) { setShown(target); return }

    const start = performance.now() + delay
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration))
      const eased = 1 - (1 - progress) ** 3
      setShown(from + (target - from) * eased)
      if (progress < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [target, duration, delay])

  /* 跳过时由外部递一个变化的令牌，直接把显示值拉到目标，不再补间。 */
  useEffect(() => { setShown(target) }, [skipToken])

  return TEST_MODE ? target : shown
}

/** 演出序列的编排：一次推进只排一遍，可随时快进到终态。 */
export function useWeekShow() {
  const reduceMotion = usePrefersReducedMotion()
  const [active, setActive] = useState(false)
  const [skipToken, setSkipToken] = useState(0)
  const timers = useRef<number[]>([])
  const runs = useRef(0)

  const clear = () => { timers.current.forEach((id) => window.clearTimeout(id)); timers.current = [] }

  /** 时长渐弱：前三次完整播，之后加快。动效的作用是教会玩家反馈存在，学会就让路。 */
  const plan = (duration: number) => {
    runs.current += 1
    return runs.current <= 3 ? duration : Math.round(duration * 0.7)
  }

  const play = (duration: number) => {
    clear()
    /* 减少动效时整段演出不播，直接从旧值跳到终值。 */
    if (TEST_MODE || reduceMotion) { setActive(false); setSkipToken((token) => token + 1); return 0 }
    setActive(true)
    const total = plan(duration)
    timers.current.push(window.setTimeout(() => setActive(false), total))
    return total
  }

  /** 快进：清掉所有计时器，让所有补间立刻跳到终态。 */
  const skip = () => {
    clear()
    setActive(false)
    setSkipToken((token) => token + 1)
  }

  useEffect(() => () => clear(), [])

  return { active, skipToken, play, skip, reduceMotion, isTest: TEST_MODE }
}
