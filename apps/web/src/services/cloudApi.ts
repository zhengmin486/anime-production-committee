/* 云服务 HTTP 客户端：保存/模板/排行榜统一走这里，页面不直接拼 URL。
   默认同源 `/api`（Vite dev/preview 代理到本地 8080）；独立部署时用 VITE_CLOUD_API_BASE 指到服务地址。 */

export const CLOUD_SAVE_SLOT = 'main'
export const CLOUD_SEASON = (import.meta.env.VITE_CLOUD_SEASON as string | undefined)?.trim() || 'season-2026'
export const CLOUD_BOARD = (import.meta.env.VITE_CLOUD_BOARD as string | undefined)?.trim() || 'weekly'
export const cloudAutoEnabled = import.meta.env.MODE !== 'test'

const playerKey = 'apc.cloud.playerId'
const deviceKey = 'apc.cloud.deviceId'
const metaPrefix = 'apc.cloud.saveMeta'

const apiBase = ((import.meta.env.VITE_CLOUD_API_BASE as string | undefined) ?? '').trim().replace(/\/$/, '')

export const apiUrl = (path: string): string => `${apiBase}${path}`

export interface CloudErrorDetails {
  [key: string]: unknown
}

export class CloudApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string,
              public readonly details: CloudErrorDetails = {}) {
    super(message)
    this.name = 'CloudApiError'
  }
}

export interface CloudSaveRecord {
  id: string
  playerId: string
  slot: string
  version: number
  deviceId?: string | null
  updatedAt: string
  payloadSha256: string
  payloadBytes: number
  payload?: unknown
}

export interface CloudSaveMeta {
  version: number
  sha256: string
  updatedAt: string
}

export interface CloudTemplateItem {
  seasonId: string
  templateId: string
  type: string
  version: number
  etag: string
  status: string
  updatedAt: string
  payload: Record<string, unknown>
}

export interface CloudTemplateBundle {
  seasonId: string
  version: number
  etag: string
  status: string
  templateCount: number
  updatedAt: string
  templates: CloudTemplateItem[]
}

export interface ScoreSubmissionRequest {
  playerId: string
  seed: number
  operations: unknown[]
  clientResultHash: string
  claimedScore: number
  protocol: string
  rulesVersion: string
}

export interface ScoreSubmissionResponse {
  season: string
  board: string
  playerId: string
  verified: boolean
  accepted: boolean
  score: number
  bestScore: number
  previousBest: number | null
  rank: number
  totalPlayers: number
  seed: number
  resultHash: string
  protocol: string
  rulesVersion: string
  week: number
}

export interface LeaderboardEntry {
  rank: number
  playerId: string
  score: number
}

export interface LeaderboardTop {
  season: string
  board: string
  totalPlayers: number
  entries: LeaderboardEntry[]
}

export interface LeaderboardRank {
  season: string
  board: string
  playerId: string
  ranked: boolean
  rank: number
  score: number
  totalPlayers: number
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

// localStorage 是缓存而非云端操作的事务依赖。配额耗尽或浏览器策略拒绝访问时，
// 读取降级为空、写入/删除降级为 no-op，不能反向把已成功的云端操作报告为失败。
function readStorage(key: string): string | null {
  try { return storage()?.getItem(key) ?? null } catch { return null }
}

function writeStorage(key: string, value: string): boolean {
  try {
    const store = storage()
    if (!store) return false
    store.setItem(key, value)
    return true
  } catch { return false }
}

function removeStorage(key: string): void {
  try { storage()?.removeItem(key) } catch { /* best-effort cache */ }
}

function randomHex(bytes: number): string {
  const values = new Uint8Array(bytes)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(values)
  } else {
    for (let i = 0; i < bytes; i += 1) values[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('')
}

export const validCloudPlayerId = (value: string): boolean => /^[A-Za-z0-9_.-]{1,64}$/.test(value)

let sessionPlayerId: string | null = null
let sessionPlayerIdPendingWrite = false
let sessionDeviceId: string | null = null
const sessionSaveMeta = new Map<string, CloudSaveMeta>()

export function getCloudPlayerId(): string {
  // 用户刚在本会话切换 ID、但持久化失败时，内存值优先于 localStorage 中的旧值。
  if (sessionPlayerIdPendingWrite && sessionPlayerId) return sessionPlayerId
  const existing = readStorage(playerKey)?.trim() ?? ''
  if (validCloudPlayerId(existing)) { sessionPlayerId = existing; return existing }
  if (sessionPlayerId && validCloudPlayerId(sessionPlayerId)) return sessionPlayerId
  sessionPlayerId = `player-${randomHex(4)}`
  sessionPlayerIdPendingWrite = !writeStorage(playerKey, sessionPlayerId)
  return sessionPlayerId
}

export function setCloudPlayerId(raw: string): string {
  const next = raw.trim()
  if (!validCloudPlayerId(next)) throw new Error('玩家 ID 只能包含字母、数字、下划线、点和连字符，最长 64 位。')
  sessionPlayerId = next
  sessionPlayerIdPendingWrite = !writeStorage(playerKey, next)
  return next
}

export function getCloudDeviceId(): string {
  const existing = readStorage(deviceKey)?.trim() ?? ''
  if (/^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) { sessionDeviceId = existing; return existing }
  if (sessionDeviceId && /^[A-Za-z0-9_.:-]{1,128}$/.test(sessionDeviceId)) return sessionDeviceId
  sessionDeviceId = `web-${randomHex(6)}`
  writeStorage(deviceKey, sessionDeviceId)
  return sessionDeviceId
}

const metaKey = (playerId: string, slot: string) => `${metaPrefix}.${playerId}.${slot}`

export function readCloudSaveMeta(playerId: string, slot = CLOUD_SAVE_SLOT): CloudSaveMeta | null {
  const key = metaKey(playerId, slot)
  const raw = readStorage(key)
  if (!raw) return sessionSaveMeta.get(key) ?? null
  try {
    const value = JSON.parse(raw) as Partial<CloudSaveMeta>
    if (!Number.isSafeInteger(value.version) || (value.version as number) < 1
      || typeof value.sha256 !== 'string' || typeof value.updatedAt !== 'string') return sessionSaveMeta.get(key) ?? null
    const meta = { version: value.version as number, sha256: value.sha256, updatedAt: value.updatedAt }
    sessionSaveMeta.set(key, meta)
    return meta
  } catch {
    return sessionSaveMeta.get(key) ?? null
  }
}

export function writeCloudSaveMeta(playerId: string, meta: CloudSaveMeta, slot = CLOUD_SAVE_SLOT): void {
  const key = metaKey(playerId, slot)
  sessionSaveMeta.set(key, meta)
  writeStorage(key, JSON.stringify(meta))
}

export function clearCloudSaveMeta(playerId: string, slot = CLOUD_SAVE_SLOT): void {
  const key = metaKey(playerId, slot)
  sessionSaveMeta.delete(key)
  removeStorage(key)
}

function errorFromBody(status: number, parsed: unknown): CloudApiError {
  const envelope = parsed as { error?: Record<string, unknown> } | undefined
  const error = envelope?.error
  const code = typeof error?.code === 'string' ? error.code : `HTTP_${status}`
  const message = typeof error?.message === 'string' ? error.message : `云端请求失败（HTTP ${status}）。`
  const details = error && typeof error === 'object' ? error : {}
  return new CloudApiError(status, code, message, details)
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let response: Response
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    response = await fetch(apiUrl(path), { ...init, headers, signal: controller.signal })
  } catch (cause) {
    throw new CloudApiError(0, 'NETWORK_ERROR', '无法连接云端服务，请确认云服务已启动。', { cause })
  } finally {
    clearTimeout(timer)
  }
  const text = await response.text()
  let parsed: unknown = undefined
  if (text) {
    try { parsed = JSON.parse(text) } catch { parsed = undefined }
  }
  if (!response.ok) throw errorFromBody(response.status, parsed)
  return parsed as T
}

export function getCloudSave(playerId: string, slot = CLOUD_SAVE_SLOT): Promise<CloudSaveRecord> {
  return requestJson<CloudSaveRecord>(`/api/saves/${encodeURIComponent(playerId)}/${encodeURIComponent(slot)}`)
}

export function putCloudSave(playerId: string, slot: string, baseVersion: number, payload: unknown, deviceId: string): Promise<CloudSaveRecord> {
  return requestJson<CloudSaveRecord>(`/api/saves/${encodeURIComponent(playerId)}/${encodeURIComponent(slot)}`, {
    method: 'PUT',
    body: JSON.stringify({ baseVersion, payload, deviceId }),
  })
}

export function deleteCloudSave(playerId: string, slot = CLOUD_SAVE_SLOT, baseVersion?: number): Promise<void> {
  const query = baseVersion === undefined ? '' : `?baseVersion=${baseVersion}`
  return requestJson<void>(`/api/saves/${encodeURIComponent(playerId)}/${encodeURIComponent(slot)}${query}`, { method: 'DELETE' })
}

export async function fetchActiveTemplates(season: string, etag?: string): Promise<{ notModified: true; etag?: string } | { notModified: false; bundle: CloudTemplateBundle; etag?: string }> {
  const headers = new Headers({ Accept: 'application/json' })
  if (etag) headers.set('If-None-Match', etag)
  let response: Response
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    response = await fetch(apiUrl(`/api/templates/active?season=${encodeURIComponent(season)}`), { headers, signal: controller.signal })
  } catch (cause) {
    throw new CloudApiError(0, 'NETWORK_ERROR', '无法连接云端服务，模板仍使用上次缓存。', { cause })
  } finally {
    clearTimeout(timer)
  }
  if (response.status === 304) return { notModified: true, etag: response.headers.get('ETag') ?? etag }
  const text = await response.text()
  let parsed: unknown = undefined
  if (text) {
    try { parsed = JSON.parse(text) } catch { parsed = undefined }
  }
  if (!response.ok) throw errorFromBody(response.status, parsed)
  if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as CloudTemplateBundle).templates)) {
    throw new CloudApiError(response.status, 'INVALID_TEMPLATE_BUNDLE', '云端返回的模板包格式无效。')
  }
  return { notModified: false, bundle: parsed as CloudTemplateBundle, etag: response.headers.get('ETag') ?? (parsed as CloudTemplateBundle).etag }
}

export function fetchLeaderboardTop(season: string, board: string, limit = 5): Promise<LeaderboardTop> {
  return requestJson<LeaderboardTop>(`/api/leaderboards/${encodeURIComponent(season)}/${encodeURIComponent(board)}/top?limit=${limit}`)
}

export function fetchLeaderboardRank(season: string, board: string, playerId: string): Promise<LeaderboardRank> {
  return requestJson<LeaderboardRank>(`/api/leaderboards/${encodeURIComponent(season)}/${encodeURIComponent(board)}/rank/${encodeURIComponent(playerId)}`)
}

export function submitLeaderboardScore(season: string, board: string, body: ScoreSubmissionRequest): Promise<ScoreSubmissionResponse> {
  return requestJson<ScoreSubmissionResponse>(`/api/leaderboards/${encodeURIComponent(season)}/${encodeURIComponent(board)}/scores`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}