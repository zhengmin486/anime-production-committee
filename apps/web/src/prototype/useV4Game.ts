import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GameV4Error, initializeGameV4, validateStateV4 } from '../services/gameV4'
import { loadGameV4, saveGameV4, V4_RULES_VERSION } from '../services/saveGameV4'
import { isV4State, isV4WeekResponse } from './v4Types'
import type { V4GameState, V4WeekReport } from './v4Types'
import { adaptReceipt, adaptV4State, refreshReceipt } from './v4Adapter'
import type { WeeklyReceipt } from './model'

type CommandResult = { state: V4GameState; report?: unknown; message?: string }

export function useV4Game() {
  const [state, setState] = useState<V4GameState | null>(null)
  const [receipts, setReceipts] = useState<WeeklyReceipt[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saveConflict, setSaveConflict] = useState(false)
  const [rulesWarning, setRulesWarning] = useState(false)
  const lock = useRef(false)
  const started = useRef(false)
  const stateRef = useRef<V4GameState | null>(null)
  const receiptsRef = useRef<WeeklyReceipt[]>([])

  const commit = useCallback((next: V4GameState, report?: V4WeekReport) => {
    let nextReceipts = receiptsRef.current.length > 0 ? [...receiptsRef.current] : [adaptReceipt(next)]
    if (report) nextReceipts = [...nextReceipts.filter((receipt) => receipt.week !== next.company.week), adaptReceipt(next, report)]
    if (!nextReceipts.some((receipt) => receipt.week === next.company.week)) nextReceipts.push(adaptReceipt(next))
    nextReceipts = nextReceipts.map((receipt) => receipt.week === next.company.week ? refreshReceipt(next, receipt) : receipt)
    receiptsRef.current = nextReceipts
    stateRef.current = next
    setReceipts(nextReceipts)
    setState(next)
  }, [])

  const replace = useCallback((next: V4GameState) => {
    const nextReceipts = [adaptReceipt(next)]
    receiptsRef.current = nextReceipts
    stateRef.current = next
    setReceipts(nextReceipts)
    setState(next)
  }, [])

  const execute = useCallback(async (command: () => Promise<CommandResult>): Promise<boolean> => {
    if (lock.current || stateRef.current === null) return false
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    setSaveConflict(false)
    try {
      const result = await command()
      commit(result.state, isV4WeekResponse(result) ? result.report : undefined)
      setNotice(result.message ?? '规则核心已成功提交。')
      return true
    } catch (cause) {
      setError(cause instanceof GameV4Error ? `${cause.code}：${cause.message}` : '规则核心调用失败，当前经营状态未改变。')
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [commit])

  const save = useCallback(async (overwrite = false): Promise<boolean> => {
    if (lock.current || stateRef.current === null) return false
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const outcome = await saveGameV4(stateRef.current, overwrite)
      if (outcome === 'saved') {
        setSaveConflict(false)
        setNotice('已保存到此浏览器。')
        return true
      }
      setSaveConflict(true)
      setNotice('此浏览器已有存档，覆盖后旧存档不可恢复。')
      return false
    } catch (cause) {
      setSaveConflict(false)
      setError(cause instanceof Error ? cause.message : '保存失败，已有存档未被覆盖。')
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [])

  const load = useCallback(async (): Promise<boolean> => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    setSaveConflict(false)
    try {
      const loaded = await loadGameV4()
      if (!loaded) {
        setNotice('此浏览器还没有 v4 存档。')
        return false
      }
      if (!isV4State(loaded.state)) throw new Error('存档状态与当前 v4 原型不兼容。')
      try {
        await validateStateV4(loaded.state)
      } catch (cause) {
        if (cause instanceof GameV4Error) throw new Error(`存档未通过核心校验（${cause.code}）：${cause.message}`, { cause })
        throw cause
      }
      replace(loaded.state)
      setRulesWarning(loaded.rulesVersion !== V4_RULES_VERSION)
      setNotice(loaded.rulesVersion === V4_RULES_VERSION ? '已读取本地存档。' : '规则已更新，数值可能与存档时不同。')
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取失败，当前经营状态未改变。')
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [replace])

  useEffect(() => {
    if (started.current) return
    started.current = true
    lock.current = true
    setBusy(true)
    initializeGameV4(20261127).then((result) => {
      commit(result.state)
    }).catch((cause: unknown) => {
      setError(cause instanceof GameV4Error ? `${cause.code}：${cause.message}` : '规则核心加载失败。')
    }).finally(() => {
      lock.current = false
      setBusy(false)
    })
  }, [commit])

  const data = useMemo(() => state ? adaptV4State(state, receipts) : null, [state, receipts])
  return {
    state, data, receipts, busy, error, notice, saveConflict, rulesWarning, execute, save, load,
    clearError: () => setError(null),
    dismissNotice: () => { setNotice(null); setSaveConflict(false); setRulesWarning(false) },
    cancelSaveConflict: () => { setSaveConflict(false); setNotice(null) },
  }
}
