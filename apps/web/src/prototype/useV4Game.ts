import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GameV4Error, initializeGameV4, previewNextWeekV4 } from '../services/gameV4'
import {
  CLOUD_SAVE_SLOT,
  CloudApiError,
  cloudAutoEnabled,
  getCloudDeviceId,
  getCloudPlayerId,
  getCloudSave,
  putCloudSave,
  readCloudSaveMeta,
  setCloudPlayerId as persistCloudPlayerId,
  writeCloudSaveMeta,
  type CloudSaveRecord,
} from '../services/cloudApi'
import {
  decodeV4SaveRecord,
  V4_RULES_VERSION,
  V4SaveError,
  loadGameV4 as readSave,
  peekSave as readSaveHead,
  saveGameV4 as writeSave,
} from '../services/saveGameV4'
import { isV4State, isV4WeekResponse } from './v4Types'
import type { V4GameState, V4WeekReport } from './v4Types'
import { adaptReceipt, adaptV4State, refreshReceipt } from './v4Adapter'
import { notices, studioText } from '../copy'
import type { WeeklyReceipt } from './model'
import type { V4WeekPreview } from '../types/gameV4'
import { resolveSeed } from './seed'

type CommandResult = { state: V4GameState; report?: unknown; message?: string }

/* 标题页要知道「本机有没有档、存到第几周」，只读这几项，不把整份状态放到界面上。 */
export type SaveSummary = { week: number; savedAt: string }
export type SaveOutcome = 'saved' | 'occupied' | 'failed'
export type LoadOutcome = 'loaded' | 'missing' | 'failed'
export type CloudConflictChoice = 'local' | 'cloud'

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'offline'

export interface CloudConflict {
  serverVersion: number
  serverUpdatedAt: string
  serverSha256: string | null
  serverDeviceId: string | null
  localWeek: number
}

export interface CloudSyncInfo {
  playerId: string
  status: CloudSyncStatus
  version: number | null
  updatedAt: string | null
  error: string | null
  conflict: CloudConflict | null
}

function initialCloud(): CloudSyncInfo {
  const playerId = getCloudPlayerId()
  const meta = readCloudSaveMeta(playerId, CLOUD_SAVE_SLOT)
  return {
    playerId,
    status: meta ? 'synced' : 'idle',
    version: meta?.version ?? null,
    updatedAt: meta?.updatedAt ?? null,
    error: null,
    conflict: null,
  }
}

export function useV4Game() {
  const [state, setState] = useState<V4GameState | null>(null)
  const [receipts, setReceipts] = useState<WeeklyReceipt[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saveInfo, setSaveInfo] = useState<SaveSummary | null>(null)
  const [preview, setPreview] = useState<V4WeekPreview | null>(null)
  const [cloud, setCloud] = useState<CloudSyncInfo>(initialCloud)
  const lock = useRef(false)
  const started = useRef(false)
  const stateRef = useRef<V4GameState | null>(null)
  const receiptsRef = useRef<WeeklyReceipt[]>([])

  // 下周预览是核心的只读纯函数：每次状态一变就重算；算不出来（收尾、终局）就当没有，
  // 界面据此把「下周要付」退回「要到下周才算数」，不拿旧数字硬撑。
  const refreshPreview = useCallback((next: V4GameState) => {
    previewNextWeekV4(next).then(setPreview).catch(() => setPreview(null))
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
      setSaveInfo(await readSaveHead())
    } catch {
      setSaveInfo(null)
    }
  }, [])

  /* 云端上传：baseVersion 来自本机记录的云端版本；409 时只进入冲突态，绝不擅自覆盖。 */
  const pushCloud = useCallback(async (current: V4GameState, baseVersionOverride?: number): Promise<boolean> => {
    const playerId = getCloudPlayerId()
    const meta = readCloudSaveMeta(playerId, CLOUD_SAVE_SLOT)
    const baseVersion = baseVersionOverride ?? meta?.version ?? 0
    setCloud((previous) => ({ ...previous, playerId, status: 'syncing', error: null, conflict: null }))
    try {
      const record = await putCloudSave(playerId, CLOUD_SAVE_SLOT, baseVersion, {
        version: 4,
        savedAt: new Date().toISOString(),
        rules_version: V4_RULES_VERSION,
        state: current,
      }, getCloudDeviceId())
      writeCloudSaveMeta(playerId, { version: record.version, sha256: record.payloadSha256, updatedAt: record.updatedAt })
      setCloud({ playerId, status: 'synced', version: record.version, updatedAt: record.updatedAt, error: null, conflict: null })
      return true
    } catch (cause) {
      if (cause instanceof CloudApiError && cause.status === 409 && cause.code === 'SAVE_VERSION_CONFLICT') {
        const server = cause.details.server as Record<string, unknown> | undefined
        const serverVersion = typeof server?.version === 'number' ? server.version : 0
        if (serverVersion > 0) {
          setCloud({
            playerId, status: 'conflict', version: meta?.version ?? null, updatedAt: meta?.updatedAt ?? null,
            error: null,
            conflict: {
              serverVersion,
              serverUpdatedAt: typeof server?.updatedAt === 'string' ? server.updatedAt : '',
              serverSha256: typeof server?.payloadSha256 === 'string' ? server.payloadSha256 : null,
              serverDeviceId: typeof server?.deviceId === 'string' ? server.deviceId : null,
              localWeek: current.company.week,
            },
          })
          return false
        }
      }
      setCloud({
        playerId, status: 'offline', version: meta?.version ?? null, updatedAt: meta?.updatedAt ?? null,
        error: cause instanceof CloudApiError ? cause.message : notices.cloud.syncFailed, conflict: null,
      })
      return false
    }
  }, [])

  /* 把云端记录落成本机存档并替换当前整局；只由用户明确的「拉取云端 / 采用云端」触发。 */
  const adoptCloudRecord = useCallback(async (record: CloudSaveRecord, playerId: string) => {
    if (!record.payload) throw new V4SaveError('SAVE_CORRUPT', notices.cloud.missingPayload)
    const decoded = decodeV4SaveRecord(record.payload)
    if (!decoded) throw new V4SaveError('SAVE_CORRUPT', notices.cloud.corrupt)
    if (!isV4State(decoded.state)) throw new V4SaveError('SAVE_CORRUPT', notices.cloud.invalidState)
    await writeSave(decoded.state, true)
    receiptsRef.current = []
    commit(decoded.state)
    setSaveInfo(await readSaveHead())
    writeCloudSaveMeta(playerId, { version: record.version, sha256: record.payloadSha256, updatedAt: record.updatedAt })
    setCloud({ playerId, status: 'synced', version: record.version, updatedAt: record.updatedAt, error: null, conflict: null })
  }, [commit])

  /* 存档：一个槽位；已有档时先返回 occupied，覆盖必须由界面再问一次。本机写成功后异步向云端推送；云端失败或冲突不撤销本机存档。 */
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
      await probeSave()
      if (outcome === 'saved' && cloudAutoEnabled) void pushCloud(current)
      return outcome
    } catch (cause) {
      setError(cause instanceof V4SaveError ? cause.message : notices.save.failed)
      return 'failed'
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [probeSave, pushCloud])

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
      setSaveInfo(await readSaveHead())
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

  const syncCloud = useCallback(async (): Promise<boolean> => {
    const current = stateRef.current
    if (lock.current || current === null) return false
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      const ok = await pushCloud(current)
      if (ok) setNotice(notices.cloud.synced)
      return ok
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [pushCloud])

  const loadCloud = useCallback(async (): Promise<LoadOutcome> => {
    if (lock.current) return 'failed'
    const playerId = getCloudPlayerId()
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    setCloud((previous) => ({ ...previous, playerId, status: 'syncing', error: null }))
    try {
      const record = await getCloudSave(playerId, CLOUD_SAVE_SLOT)
      await adoptCloudRecord(record, playerId)
      setNotice(notices.cloud.loaded)
      return 'loaded'
    } catch (cause) {
      if (cause instanceof CloudApiError && cause.status === 404) {
        setCloud({ playerId, status: 'idle', version: null, updatedAt: null, error: null, conflict: null })
        setNotice(notices.cloud.missing)
        return 'missing'
      }
      const message = cause instanceof Error ? cause.message : notices.cloud.readFailed
      setCloud((previous) => ({ ...previous, playerId, status: 'offline', error: message }))
      setError(message)
      return 'failed'
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [adoptCloudRecord])

  const resolveCloudConflict = useCallback(async (choice: CloudConflictChoice): Promise<'local' | 'cloud' | 'failed'> => {
    if (lock.current) return 'failed'
    const conflict = cloud.conflict
    if (!conflict) return 'failed'
    const playerId = getCloudPlayerId()
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      if (choice === 'local') {
        const current = stateRef.current
        if (current === null) return 'failed'
        const ok = await pushCloud(current, conflict.serverVersion)
        if (ok) setNotice(notices.cloud.overwritten)
        return ok ? 'local' : 'failed'
      }
      const record = await getCloudSave(playerId, CLOUD_SAVE_SLOT)
      await adoptCloudRecord(record, playerId)
      setNotice(notices.cloud.adopted)
      return 'cloud'
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : notices.cloud.conflictFailed
      setCloud((previous) => ({ ...previous, status: 'offline', error: message }))
      setError(message)
      return 'failed'
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [adoptCloudRecord, cloud.conflict, pushCloud])

  const changeCloudPlayerId = useCallback((raw: string): boolean => {
    try {
      const playerId = persistCloudPlayerId(raw)
      const meta = readCloudSaveMeta(playerId, CLOUD_SAVE_SLOT)
      setCloud({
        playerId, status: meta ? 'synced' : 'idle', version: meta?.version ?? null,
        updatedAt: meta?.updatedAt ?? null, error: null, conflict: null,
      })
      return true
    } catch (cause) {
      setCloud((previous) => ({ ...previous, error: cause instanceof Error ? cause.message : notices.cloud.invalidPlayer }))
      return false
    }
  }, [])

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
  return {
    state, data, receipts, busy, error, notice, saveInfo, preview,
    cloud, syncCloud, loadCloud, resolveCloudConflict, setCloudPlayerId: changeCloudPlayerId,
    execute, save, load, clearError: () => setError(null), dismissNotice: () => setNotice(null),
  }
}