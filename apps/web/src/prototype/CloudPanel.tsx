import { useCallback, useEffect, useState } from 'react'
import { cloudUi, fmt } from '../copy'
import {
  CLOUD_BOARD,
  CLOUD_SEASON,
  CloudApiError,
  cloudAutoEnabled,
  fetchLeaderboardRank,
  fetchLeaderboardTop,
  submitLeaderboardScore,
  type LeaderboardRank,
  type LeaderboardTop,
} from '../services/cloudApi'
import {
  MINIMAL_REPLAY_PROTOCOL,
  MINIMAL_REPLAY_RULES_VERSION,
  REPLAY_PRESETS,
  minimalReplay,
  operationsFromActions,
} from '../services/cloudReplay'
import type { CloudConflictChoice, CloudSyncInfo, LoadOutcome } from './useV4Game'
import type { CloudTemplatesInfo } from './useCloudTemplates'

const ui = cloudUi.panel
const tui = cloudUi.templates
const bui = cloudUi.board

const timestamp = (value: string | null): string => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}

const messageOf = (cause: unknown, fallback: string): string =>
  cause instanceof Error && cause.message ? cause.message : fallback

export interface CloudPanelProps {
  playerId: string
  cloud: CloudSyncInfo
  templates: CloudTemplatesInfo & { refresh: () => Promise<void> }
  hasLocalSave: boolean
  seed: number
  onPlayerIdChange: (id: string) => boolean
  onSyncCloud: () => Promise<boolean>
  onLoadCloud: () => Promise<LoadOutcome>
  onResolveConflict: (choice: CloudConflictChoice) => Promise<'local' | 'cloud' | 'failed'>
}

export function CloudPanel({
  playerId, cloud, templates, hasLocalSave, seed,
  onPlayerIdChange, onSyncCloud, onLoadCloud, onResolveConflict,
}: CloudPanelProps) {
  const [idDraft, setIdDraft] = useState(playerId)
  const [idMessage, setIdMessage] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [templatePending, setTemplatePending] = useState(false)
  const [top, setTop] = useState<LeaderboardTop | null>(null)
  const [rank, setRank] = useState<LeaderboardRank | null>(null)
  const [boardError, setBoardError] = useState<string | null>(null)
  const [boardLoading, setBoardLoading] = useState(false)
  const [presetId, setPresetId] = useState(REPLAY_PRESETS[0].id)
  const [submitting, setSubmitting] = useState(false)
  const [submitMessage, setSubmitMessage] = useState<string | null>(null)

  useEffect(() => {
    setIdDraft(playerId)
    setIdMessage(null)
  }, [playerId])

  const refreshBoard = useCallback(async () => {
    setBoardLoading(true)
    setBoardError(null)
    try {
      const nextTop = await fetchLeaderboardTop(CLOUD_SEASON, CLOUD_BOARD, 5)
      setTop(nextTop)
      try {
        setRank(await fetchLeaderboardRank(CLOUD_SEASON, CLOUD_BOARD, playerId))
      } catch (cause) {
        if (cause instanceof CloudApiError && (cause.status === 404 || cause.code === 'LEADERBOARD_ENTRY_NOT_FOUND')) {
          setRank(null)
        } else {
          setBoardError(messageOf(cause, bui.rankFailed))
        }
      }
    } catch (cause) {
      setBoardError(messageOf(cause, bui.unavailable))
    } finally {
      setBoardLoading(false)
    }
  }, [playerId])

  useEffect(() => {
    if (cloudAutoEnabled) void refreshBoard()
  }, [refreshBoard])

  const savePlayerId = () => {
    const ok = onPlayerIdChange(idDraft)
    setIdMessage(ok ? ui.playerIdSaved : null)
  }

  const syncCloud = async () => {
    setActionMessage(null)
    const ok = await onSyncCloud()
    if (ok) setActionMessage(ui.syncedAction)
  }

  const pullCloud = async () => {
    setActionMessage(null)
    const outcome = await onLoadCloud()
    if (outcome === 'loaded') setActionMessage(ui.pulled)
  }

  const resolveConflict = async (choice: CloudConflictChoice) => {
    setActionMessage(null)
    const outcome = await onResolveConflict(choice)
    if (outcome === 'local') setActionMessage(ui.overwritten)
    else if (outcome === 'cloud') setActionMessage(ui.adopted)
  }

  const checkTemplates = async () => {
    setTemplatePending(true)
    try { await templates.refresh() } finally { setTemplatePending(false) }
  }

  const submitReplay = async () => {
    const preset = REPLAY_PRESETS.find((candidate) => candidate.id === presetId) ?? REPLAY_PRESETS[0]
    setSubmitting(true)
    setSubmitMessage(null)
    try {
      const operations = operationsFromActions(preset.actions)
      const replay = minimalReplay(seed, operations)
      const response = await submitLeaderboardScore(CLOUD_SEASON, CLOUD_BOARD, {
        playerId, seed, operations, clientResultHash: replay.resultHash, claimedScore: replay.score,
        protocol: MINIMAL_REPLAY_PROTOCOL, rulesVersion: MINIMAL_REPLAY_RULES_VERSION,
      })
      setSubmitMessage(fmt(bui.submitted, {
        score: response.score, rank: response.rank, total: response.totalPlayers,
        accepted: response.accepted ? bui.accepted : bui.notAccepted,
      }))
      await refreshBoard()
    } catch (cause) {
      setSubmitMessage(messageOf(cause, bui.submitFailed))
    } finally {
      setSubmitting(false)
    }
  }

  const cloudBusy = cloud.status === 'syncing' || submitting
  const templateStatus = templatePending || templates.status === 'loading'
    ? tui.loading
    : templates.status === 'ready' ? (templates.fromCache ? tui.latest : tui.fresh)
      : templates.status === 'stale' ? tui.stale
        : templates.status === 'error' ? tui.error : tui.idle

  return <section className="cloud-panel" aria-label={ui.aria}>
    <section aria-label={ui.saveGroup}>
      <h3>{ui.saveGroup}</h3>
      <div className="cloud-grid">
        <label className="cloud-field" htmlFor="cloud-player-id">
          <span>{ui.playerId}</span>
          <div className="cloud-inline">
            <input id="cloud-player-id" value={idDraft} maxLength={64}
              onChange={(event) => { setIdDraft(event.target.value); setIdMessage(null) }} />
            <button type="button" className="button secondary" onClick={savePlayerId}>{ui.savePlayerId}</button>
          </div>
        </label>
        {idMessage && <p className="cloud-note" role="status">{idMessage}</p>}
        <div className="cloud-row">
          <div>
            <strong>{fmt(ui.savePrefix, { status: ui.status[cloud.status] })}</strong>
            <p className="cloud-note">
              {cloud.version ? fmt(ui.baseline, { version: cloud.version }) : ui.noBaseline}
              {cloud.updatedAt ? ` · ${timestamp(cloud.updatedAt)}` : ''}
            </p>
          </div>
          <div className="cloud-actions">
            <button type="button" className="button secondary" disabled={!hasLocalSave || cloudBusy} onClick={() => void syncCloud()}>
              {ui.sync}
            </button>
            <button type="button" className="button secondary" disabled={cloudBusy} onClick={() => void pullCloud()}>
              {ui.pull}
            </button>
          </div>
        </div>
        {cloud.conflict && <div className="cloud-conflict" role="alert">
          <strong>{ui.conflictTitle}</strong>
          <p>{fmt(ui.conflictBody, {
            version: cloud.conflict.serverVersion,
            time: cloud.conflict.serverUpdatedAt ? fmt(ui.conflictTime, { time: timestamp(cloud.conflict.serverUpdatedAt) }) : '',
            week: cloud.conflict.localWeek,
          })}</p>
          <div className="cloud-actions">
            <button type="button" className="button primary" disabled={cloudBusy} onClick={() => void resolveConflict('local')}>{ui.overwriteCloud}</button>
            <button type="button" className="button secondary" disabled={cloudBusy} onClick={() => void resolveConflict('cloud')}>{ui.adoptCloud}</button>
          </div>
        </div>}
        {(cloud.error || actionMessage) && <p className="cloud-note" role="status">{cloud.error ?? actionMessage}</p>}
      </div>
    </section>

    <section aria-label={tui.group}>
      <h3>{tui.group}</h3>
      <div className="cloud-row">
        <div>
          <strong>{fmt(tui.title, { season: templates.seasonId, version: templates.version ? `v${templates.version}` : tui.noCache })}</strong>
          <p className="cloud-note">
            {templates.version
              ? fmt(tui.counts, {
                count: templates.templateCount, project: templates.counts.project,
                event: templates.counts.event, resume: templates.counts.resume,
              })
              : tui.empty}
            {templates.updatedAt ? ` · ${fmt(tui.updated, { time: timestamp(templates.updatedAt) })}` : ''}
          </p>
          <p className="cloud-note">{fmt(tui.state, { status: templateStatus, error: templates.error ? ` · ${templates.error}` : '' })}</p>
        </div>
        <div className="cloud-actions">
          <button type="button" className="button secondary" disabled={templatePending} onClick={() => void checkTemplates()}>
            {tui.refresh}
          </button>
        </div>
      </div>
    </section>

    <section aria-label={bui.title.replace('{board}', CLOUD_BOARD)}>
      <h3>{fmt(bui.title, { board: CLOUD_BOARD })}</h3>
      <div className="cloud-grid">
        <div className="cloud-row">
          <div>
            <strong>{rank ? fmt(bui.myRank, { rank: rank.rank, score: rank.score }) : bui.unranked}</strong>
            <p className="cloud-note">{fmt(bui.seedNote, { seed })}</p>
          </div>
          <div className="cloud-actions">
            <button type="button" className="button secondary" disabled={boardLoading || cloudBusy} onClick={() => void refreshBoard()}>
              {boardLoading ? bui.refreshing : bui.refresh}
            </button>
          </div>
        </div>
        {top && top.entries.length > 0
          ? <ol className="cloud-board-list">
            {top.entries.map((entry) => <li key={entry.playerId}>
              <span>#{entry.rank} {entry.playerId === playerId ? fmt(bui.me, { player: entry.playerId }) : entry.playerId}</span>
              <b>{fmt(bui.score, { score: entry.score })}</b>
            </li>)}
          </ol>
          : <p className="cloud-note">{boardError ?? (top ? bui.empty : bui.notLoaded)}</p>}
        <div className="cloud-inline">
          <label htmlFor="cloud-replay-preset">{bui.preset}</label>
          <select id="cloud-replay-preset" value={presetId} onChange={(event) => setPresetId(event.target.value)}>
            {REPLAY_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label} · {preset.note}</option>)}
          </select>
          <button type="button" className="button primary" disabled={cloudBusy || boardLoading} onClick={() => void submitReplay()}>
            {submitting ? bui.submitting : bui.submit}
          </button>
        </div>
        {submitMessage && <p className="cloud-note" role="status">{submitMessage}</p>}
        {boardError && top && <p className="cloud-note" role="status">{boardError}</p>}
      </div>
    </section>
  </section>
}