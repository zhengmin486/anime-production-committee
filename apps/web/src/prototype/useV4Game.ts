import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GameV4Error, initializeGameV4, previewWeekV4 } from '../services/gameV4'
import { V4_RULES_VERSION, V4SaveError, loadGameV4 as readSave, saveGameV4 as writeSave } from '../services/saveGameV4'
import { isV4State, isV4WeekResponse } from './v4Types'
import type { V4GameState, V4WeekReport } from './v4Types'
import { adaptReceipt, adaptV4State, refreshReceipt } from './v4Adapter'
import { notices, studioText } from '../copy'
import type { WeeklyReceipt } from './model'
import type { V4WeekPreview } from '../types/weekPreview'
import { resolveSeed } from './seed'

type CommandResult = { state: V4GameState; report?: unknown; message?: string }

/* 标题页要知道「本机有没有档、存到第几周」，只读这几项，不把整份状态放到界面上。 */
export type SaveSummary = { week: number; savedAt: string }
export type SaveOutcome = 'saved' | 'occupied' | 'failed'
export type LoadOutcome = 'loaded' | 'missing' | 'failed'

const summaryOf = (state: V4GameState, savedAt: string): SaveSummary => ({ week: state.company.week, savedAt })

export function useV4Game() {
  const [state, setState] = useState<V4GameState | null>(null)
  const [receipts, setReceipts] = useState<WeeklyReceipt[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saveInfo, setSaveInfo] = useState<SaveSummary | null>(null)
  const [preview, setPreview] = useState<V4WeekPreview | null>(null)
  const lock = useRef(false)
  const started = useRef(false)
  const stateRef = useRef<V4GameState | null>(null)
  const receiptsRef = useRef<WeeklyReceipt[]>([])

  // 下周预览是核心的只读纯函数：每次状态一变就重算；算不出来（收尾、终局）就当没有，
  // 界面据此把「下周要付」退回「要到下周才算数」，不拿旧数字硬撑。
  const refreshPreview = useCallback((next: V4GameState) => {
    previewWeekV4(next).then(setPreview).catch(() => setPreview(null))
  }, [])

  const commit = useCallback((next: V4GameState, report?: V4WeekReport) => {
    let nextReceipts = receiptsRef.current.length > 0 ? [...receiptsRef.current] : [adaptReceipt(next)]
    if (report) nextReceipts = [...nextReceipts.filter((receipt) => receipt.week !== next.company.week), adaptReceipt(next, report)]
    if (!nextReceipts.some((receipt) => receipt.week === next.company.week)) nextReceipts.push(adaptReceipt(next))
    nextReceipts = nextReceipts.map((receipt) => receipt.week === next.company.week ? refreshReceipt(next, receipt) : receipt)
    receiptsRef.current = nextReceipts
    stateRef.current = next
    setReceipts(nextReceipts)
    setState(next)
    refreshPreview(next)
  }, [refreshPreview])

  const execute = useCallback(async (command: () => Promise<CommandResult>, onCommit?: (result: { state: V4GameState; report?: V4WeekReport }) => void): Promise<boolean> => {
    if (lock.current || stateRef.current === null) return false
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await command()
      const report = isV4WeekResponse(result) ? result.report : undefined
      commit(result.state, report)
      onCommit?.({ state: result.state, report })
      setNotice(studioText(result.message ?? notices.service.committed))
      return true
    } catch (cause) {
      setError(cause instanceof GameV4Error ? `${cause.code}：${cause.message}` : notices.service.commandFailed)
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [commit])

  /* 本机存档探测：只读，不占 execute 的锁；失败当没有档，不把标题页拖成错误页。 */
  const probeSave = useCallback(async () => {
    try {
      const found = await readSave()
      if (found && isV4State(found.state)) { setSaveInfo(summaryOf(found.state, found.savedAt)); return }
      setSaveInfo(null)
    } catch {
      setSaveInfo(null)
    }
  }, [])

  /* 存档：一个槽位；已有档时先返回 occupied，覆盖必须由界面再问一次。 */
  const save = useCallback(async (overwrite = false): Promise<SaveOutcome> => {
    const current = stateRef.current
    if (lock.current || current === null) return 'failed'
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const outcome = await writeSave(current, overwrite)
      setNotice(outcome === 'saved' ? notices.save.saved : notices.save.occupied)
      if (outcome === 'saved') setSaveInfo(summaryOf(current, new Date().toISOString()))
      else await probeSave()
      return outcome
    } catch (cause) {
      setError(cause instanceof V4SaveError ? cause.message : notices.save.failed)
      return 'failed'
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [probeSave])

  /* 读档：整局替换。回执按读回来的那一周重建，旧周报不跨局保留。 */
  const load = useCallback(async (): Promise<LoadOutcome> => {
    if (lock.current) return 'failed'
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const found = await readSave()
      if (!found) { setNotice(notices.save.missing); await probeSave(); return 'missing' }
      if (!isV4State(found.state)) throw new V4SaveError('SAVE_CORRUPT', notices.save.corrupt)
      receiptsRef.current = []
      commit(found.state)
      setSaveInfo(summaryOf(found.state, found.savedAt))
      setNotice(found.rulesVersion === V4_RULES_VERSION ? notices.save.loaded : notices.save.rulesUpdated)
      return 'loaded'
    } catch (cause) {
      setError(cause instanceof V4SaveError ? cause.message : notices.save.failed)
      return 'failed'
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [commit, probeSave])

  useEffect(() => {
    void probeSave()
  }, [probeSave])

  useEffect(() => {
    if (started.current) return
    started.current = true
    lock.current = true
    setBusy(true)
    initializeGameV4(resolveSeed()).then((result) => {
      commit(result.state)
    }).catch((cause: unknown) => {
      setError(cause instanceof GameV4Error ? `${cause.code}：${cause.message}` : notices.service.loadFailed)
    }).finally(() => {
      lock.current = false
      setBusy(false)
    })
  }, [commit])

  const data = useMemo(() => state ? adaptV4State(state, receipts, preview) : null, [state, receipts, preview])
  return { state, data, receipts, busy, error, notice, saveInfo, preview, execute, save, load, clearError: () => setError(null), dismissNotice: () => setNotice(null) }
}
