import { describe, expect, it } from 'vitest'
import {
  CLOUD_BOARD,
  CLOUD_SEASON,
  CloudApiError,
  fetchActiveTemplates,
  fetchLeaderboardRank,
  fetchLeaderboardTop,
  getCloudSave,
  putCloudSave,
  submitLeaderboardScore,
} from './cloudApi'
import {
  MINIMAL_REPLAY_PROTOCOL,
  MINIMAL_REPLAY_RULES_VERSION,
  minimalReplay,
  operationsFromActions,
} from './cloudReplay'

/* 需要真实云服务：设置 CLOUD_LIVE_URL 且 VITE_CLOUD_API_BASE 指向同一地址后运行。
   常规单测不启动服务，因此默认跳过。 */
describe.skipIf(!process.env.CLOUD_LIVE_URL)('真实云服务联调', () => {
  const playerId = `live-${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const save = (week: number) => ({
    version: 4, savedAt: new Date().toISOString(), rules_version: 'v4',
    state: { version: 4, seed: 42, company: { week } },
  })

  it('模板种子、存档乐观锁冲突、回放榜校验与排名形成闭环', async () => {
    const templates = await fetchActiveTemplates(CLOUD_SEASON)
    expect(templates.notModified).toBe(false)
    if (templates.notModified) return
    expect(templates.bundle.templateCount).toBe(96)
    const types = templates.bundle.templates.reduce<Record<string, number>>((counts, template) => {
      counts[template.type] = (counts[template.type] ?? 0) + 1
      return counts
    }, {})
    expect(types).toEqual({ project: 40, event: 32, resume: 24 })
    const again = await fetchActiveTemplates(CLOUD_SEASON, templates.etag)
    expect(again.notModified).toBe(true)

    const created = await putCloudSave(playerId, 'main', 0, save(1), 'live-device-a')
    expect(created.version).toBe(1)
    const conflict = await putCloudSave(playerId, 'main', 0, save(2), 'live-device-b').catch((cause: unknown) => cause)
    expect(conflict).toBeInstanceOf(CloudApiError)
    expect(conflict).toMatchObject({ status: 409, code: 'SAVE_VERSION_CONFLICT' })
    expect((conflict as CloudApiError).details.server).toMatchObject({ version: 1 })

    const retried = await putCloudSave(playerId, 'main', 1, save(2), 'live-device-b')
    expect(retried.version).toBe(2)
    const fetched = await getCloudSave(playerId, 'main')
    expect(fetched.version).toBe(2)
    expect((fetched.payload as { state: { company: { week: number } } }).state.company.week).toBe(2)

    const actions = [
      'produce', 'train', 'produce', 'market', 'produce', 'rest',
      'produce', 'train', 'market', 'produce', 'rest', 'produce',
    ] as const
    const replay = minimalReplay(42, operationsFromActions(actions))
    const submitted = await submitLeaderboardScore(CLOUD_SEASON, CLOUD_BOARD, {
      playerId, seed: 42, operations: operationsFromActions(actions),
      clientResultHash: replay.resultHash, claimedScore: replay.score,
      protocol: MINIMAL_REPLAY_PROTOCOL, rulesVersion: MINIMAL_REPLAY_RULES_VERSION,
    })
    expect(submitted).toMatchObject({ verified: true, score: 2812, rank: 1 })
    const tampered = await submitLeaderboardScore(CLOUD_SEASON, CLOUD_BOARD, {
      playerId, seed: 42, operations: operationsFromActions(actions),
      clientResultHash: replay.resultHash, claimedScore: 999999,
      protocol: MINIMAL_REPLAY_PROTOCOL, rulesVersion: MINIMAL_REPLAY_RULES_VERSION,
    }).catch((cause: unknown) => cause)
    expect(tampered).toMatchObject({ status: 422, code: 'REPLAY_SCORE_MISMATCH' })

    const top = await fetchLeaderboardTop(CLOUD_SEASON, CLOUD_BOARD, 5)
    expect(top.entries.some((entry) => entry.playerId === playerId && entry.score === 2812)).toBe(true)
    const rank = await fetchLeaderboardRank(CLOUD_SEASON, CLOUD_BOARD, playerId)
    expect(rank).toMatchObject({ ranked: true, rank: 1, score: 2812 })
  })
})