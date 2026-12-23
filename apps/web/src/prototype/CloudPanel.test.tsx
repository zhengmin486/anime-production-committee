import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CloudPanel } from './CloudPanel'
import { CloudApiError } from '../services/cloudApi'
import type { CloudSyncInfo } from './useV4Game'
import type { CloudTemplatesInfo } from './useCloudTemplates'

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  top: vi.fn(),
  rank: vi.fn(),
}))

vi.mock('../services/cloudApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/cloudApi')>()
  return {
    ...actual,
    submitLeaderboardScore: mocks.submit,
    fetchLeaderboardTop: mocks.top,
    fetchLeaderboardRank: mocks.rank,
  }
})

const cloudBase: CloudSyncInfo = {
  playerId: 'player-a', status: 'idle', version: null, updatedAt: null, error: null, conflict: null,
}
const templates: CloudTemplatesInfo & { refresh: () => Promise<void> } = {
  status: 'ready', seasonId: 'season-2026', version: 2, templateCount: 96,
  counts: { project: 40, event: 32, resume: 24, other: 0 }, updatedAt: '2026-12-23T00:00:00Z',
  etag: 'e', fromCache: false, error: null, templates: [], refresh: vi.fn(async () => {}),
}

const renderPanel = (overrides: Partial<Parameters<typeof CloudPanel>[0]> = {}) => {
  const props: Parameters<typeof CloudPanel>[0] = {
    playerId: 'player-a', cloud: cloudBase, templates, hasLocalSave: true, seed: 42,
    onPlayerIdChange: vi.fn(() => true), onSyncCloud: vi.fn(async () => true),
    onLoadCloud: vi.fn(async (): Promise<'loaded' | 'missing' | 'failed'> => 'loaded'),
    onResolveConflict: vi.fn(async (): Promise<'local' | 'cloud' | 'failed'> => 'local'),
    ...overrides,
  }
  render(<CloudPanel {...props} />)
  return props
}

beforeEach(() => {
  mocks.submit.mockReset()
  mocks.top.mockReset()
  mocks.rank.mockReset()
  mocks.top.mockResolvedValue({ season: 'season-2026', board: 'weekly', totalPlayers: 0, entries: [] })
  mocks.rank.mockRejectedValue(new CloudApiError(404, 'LEADERBOARD_ENTRY_NOT_FOUND', '尚未上榜'))
})

describe('CloudPanel', () => {
  it('版本冲突时由用户选择本机覆盖或采用云端', async () => {
    const user = userEvent.setup()
    const props = renderPanel({
      cloud: {
        ...cloudBase, status: 'conflict', version: 2,
        conflict: { serverVersion: 5, serverUpdatedAt: '2026-12-23T01:00:00Z', serverSha256: 'x', serverDeviceId: 'web-b', localWeek: 3 },
      },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('云端已是 v5')
    await user.click(screen.getByRole('button', { name: '本机覆盖云端' }))
    expect(props.onResolveConflict).toHaveBeenCalledWith('local')
    await user.click(screen.getByRole('button', { name: '采用云端存档' }))
    expect(props.onResolveConflict).toHaveBeenCalledWith('cloud')
  })

  it('保存玩家 ID 与检查模板更新', async () => {
    const user = userEvent.setup()
    const props = renderPanel()
    const input = screen.getByLabelText('玩家 ID')
    await user.clear(input)
    await user.type(input, 'player-b')
    await user.click(screen.getByRole('button', { name: '保存玩家 ID' }))
    expect(props.onPlayerIdChange).toHaveBeenCalledWith('player-b')
    await user.click(screen.getByRole('button', { name: '检查模板更新' }))
    expect(templates.refresh).toHaveBeenCalled()
    expect(screen.getByText(/项目 40 \/ 事件 32 \/ 简历 24/)).toBeVisible()
  })

  it('提交回放成绩前本地算分与指纹，服务端返回后显示排名', async () => {
    const user = userEvent.setup()
    mocks.submit.mockResolvedValue({
      season: 'season-2026', board: 'weekly', playerId: 'player-a', verified: true, accepted: true,
      score: 2812, bestScore: 2812, previousBest: null, rank: 1, totalPlayers: 1, seed: 42,
      resultHash: '64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b',
      protocol: 'apc-minimal-replay-v1', rulesVersion: 'v4-minimal-1', week: 12,
    })
    renderPanel()
    await user.click(screen.getByRole('button', { name: '提交回放成绩' }))
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1))
    const request = mocks.submit.mock.calls[0][2]
    expect(request).toMatchObject({
      playerId: 'player-a', seed: 42, claimedScore: 2812,
      clientResultHash: '64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b',
      protocol: 'apc-minimal-replay-v1', rulesVersion: 'v4-minimal-1',
    })
    expect(request.operations).toHaveLength(12)
    expect(await screen.findByText(/服务端重算通过：2812 分 · 第 1 名/)).toBeVisible()
  })
})