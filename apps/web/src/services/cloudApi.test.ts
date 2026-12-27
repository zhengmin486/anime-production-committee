import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLOUD_BOARD,
  CLOUD_SAVE_SLOT,
  CLOUD_SEASON,
  CloudApiError,
  fetchActiveTemplates,
  getCloudDeviceId,
  getCloudPlayerId,
  getCloudSave,
  putCloudSave,
  readCloudSaveMeta,
  setCloudPlayerId,
  submitLeaderboardScore,
  writeCloudSaveMeta,
  clearCloudSaveMeta,
} from './cloudApi'

function mockResponse(status: number, body?: unknown, headers: Record<string, string> = {}): Response {
  const map = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]))
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => map.get(name.toLowerCase()) ?? null },
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as unknown as Response
}

const fetchMock = vi.fn()

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('云服务客户端', () => {
  it('玩家 ID 持久化、可切换并校验格式', () => {
    const generated = getCloudPlayerId()
    expect(generated).toMatch(/^player-[0-9a-f]+$/)
    expect(getCloudPlayerId()).toBe(generated)
    expect(setCloudPlayerId('  player_shared-1 ')).toBe('player_shared-1')
    expect(getCloudPlayerId()).toBe('player_shared-1')
    expect(() => setCloudPlayerId('bad id!')).toThrow('玩家 ID')
  })

  it('localStorage 写入被拒绝时，玩家/设备标识和云存档元数据仍可在当前会话使用', () => {
    localStorage.setItem('apc.cloud.playerId', 'player_old')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError')
    })
    try {
      const playerId = getCloudPlayerId()
      expect(playerId).toBe('player_old')
      expect(getCloudPlayerId()).toBe(playerId)
      expect(getCloudDeviceId()).toMatch(/^web-[0-9a-f]+$/)
      expect(setCloudPlayerId('player_session')).toBe('player_session')
      expect(getCloudPlayerId()).toBe('player_session')

      const meta = { version: 2, sha256: 'session-hash', updatedAt: '2026-12-27T00:00:00Z' }
      expect(() => writeCloudSaveMeta('player_session', meta)).not.toThrow()
      expect(readCloudSaveMeta('player_session')).toEqual(meta)
      expect(() => clearCloudSaveMeta('player_session')).not.toThrow()
      expect(readCloudSaveMeta('player_session')).toBeNull()
    } finally {
      setItem.mockRestore()
    }
  })

  it('云存档版本元数据按玩家与槽位隔离读写', () => {
    expect(readCloudSaveMeta('player-a')).toBeNull()
    writeCloudSaveMeta('player-a', { version: 3, sha256: 'abc', updatedAt: '2026-12-23T00:00:00Z' })
    expect(readCloudSaveMeta('player-a')).toEqual({ version: 3, sha256: 'abc', updatedAt: '2026-12-23T00:00:00Z' })
    expect(readCloudSaveMeta('player-b')).toBeNull()
    expect(CLOUD_SAVE_SLOT).toBe('main')
  })

  it('上传存档带 baseVersion，409 保留服务端摘要供前端二选一', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(409, {
      error: {
        code: 'SAVE_VERSION_CONFLICT', message: '存档版本冲突',
        server: { version: 4, updatedAt: '2026-12-23T01:00:00Z', payloadSha256: 'sha-server', deviceId: 'web-b' },
        client: { baseVersion: 2, version: 2 },
      },
    }))
    const error = await putCloudSave('player-a', 'main', 2, { version: 4 }, 'web-a').catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(CloudApiError)
    const conflict = error as CloudApiError
    expect(conflict.status).toBe(409)
    expect(conflict.code).toBe('SAVE_VERSION_CONFLICT')
    expect((conflict.details.server as Record<string, unknown>).version).toBe(4)
    expect(fetchMock).toHaveBeenCalledWith('/api/saves/player-a/main', expect.objectContaining({ method: 'PUT' }))
    const body = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))
    expect(body).toMatchObject({ baseVersion: 2, deviceId: 'web-a', payload: { version: 4 } })
  })

  it('读取云端存档返回 payload，网络失败映射为 NETWORK_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { id: 's1', playerId: 'player-a', slot: 'main', version: 2, updatedAt: 'now', payloadSha256: 'x', payloadBytes: 10, payload: { version: 4 } }))
    const record = await getCloudSave('player-a')
    expect(record.version).toBe(2)
    expect(record.payload).toEqual({ version: 4 })

    fetchMock.mockRejectedValueOnce(new Error('offline'))
    await expect(getCloudSave('player-a')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })

  it('模板接口带 If-None-Match，304 视为未变化，200 校验模板包形状', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(304, undefined, { ETag: 'W/"tpl-v2"' }))
    const unchanged = await fetchActiveTemplates(CLOUD_SEASON, 'W/"tpl-v1"')
    expect(unchanged).toEqual({ notModified: true, etag: 'W/"tpl-v2"' })
    const requestHeaders = (fetchMock.mock.calls[0][1] as RequestInit).headers as Headers
    expect(requestHeaders.get('If-None-Match')).toBe('W/"tpl-v1"')

    fetchMock.mockResolvedValueOnce(mockResponse(200, { seasonId: 's', version: 1, etag: 'e', status: 'active', templateCount: 0, updatedAt: 'now', templates: [] }))
    const updated = await fetchActiveTemplates(CLOUD_SEASON)
    expect(updated.notModified).toBe(false)

    fetchMock.mockResolvedValueOnce(mockResponse(200, { seasonId: 's' }))
    await expect(fetchActiveTemplates(CLOUD_SEASON)).rejects.toMatchObject({ code: 'INVALID_TEMPLATE_BUNDLE' })
  })

  it('提交回放成绩走赛季/榜单路径，参数完整', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, {
      season: CLOUD_SEASON, board: CLOUD_BOARD, playerId: 'player-a', verified: true, accepted: true,
      score: 2812, bestScore: 2812, previousBest: null, rank: 1, totalPlayers: 1, seed: 42,
      resultHash: 'hash', protocol: 'apc-minimal-replay-v1', rulesVersion: 'v4-minimal-1', week: 12,
    }))
    const response = await submitLeaderboardScore(CLOUD_SEASON, CLOUD_BOARD, {
      playerId: 'player-a', seed: 42, operations: [], clientResultHash: 'hash', claimedScore: 2812,
      protocol: 'apc-minimal-replay-v1', rulesVersion: 'v4-minimal-1',
    })
    expect(response.verified).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/leaderboards/season-2026/weekly/scores')
    const body = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))
    expect(body).toMatchObject({ playerId: 'player-a', seed: 42, claimedScore: 2812, clientResultHash: 'hash' })
  })
})