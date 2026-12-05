import { useEffect, useState } from 'react'
import { fmt, shell } from '../copy'
import type { PrototypeData } from './model'
import type { V4GameState } from './v4Types'
import { markAutoShown, shouldAutoShow } from './guideSeen'
import { STUDIO_NAME_MAX } from './studioName'

// 助理只把规则层已经给出的信号整理成人话，不判定阻塞、不复制结算规则。
// 阻塞条件仍以核心状态为准：事件没看、公司收摊、本周结算被拒。
export type AssistantAction =
  | { kind: 'advance' }
  | { kind: 'view' }
  | { kind: 'open' }
  | { kind: 'week'; focus: 'receipt' | 'event' }
  | { kind: 'profile'; staffId: string }
  | { kind: 'market' }

type Guide = {
  id: string
  title: string
  body: string
  actionLabel: string
  action: AssistantAction
  firstTime: boolean
}

// 按优先级挑一条最该讲的话。没有机制变化就不浮出。
// 开局唯一一次「起名」排在最前：它不属于机制提醒，讲完不再出现。
function pickGuide(data: PrototypeData, state: V4GameState, named: boolean): Guide | null {
  if (state.company.status !== 'running') return null
  if (!named) {
    return {
      id: 'studio-name',
      title: fmt(shell.assistant.name.title, { org: shell.orgForm }),
      body: shell.assistant.name.body,
      actionLabel: shell.assistant.name.submit,
      action: { kind: 'advance' },
      firstTime: true,
    }
  }
  const event = data.pendingEvents[0]
  if (event && !event.viewed) {
    return {
      id: 'first-event',
      title: shell.assistant.blockTitle,
      body: shell.assistant.guide.firstEvent,
      actionLabel: shell.assistant.view,
      action: { kind: 'view' },
      firstTime: true,
    }
  }
  if (data.projects.length === 0) {
    return {
      id: 'no-work',
      title: shell.assistant.items.idle,
      body: shell.assistant.guide.noWork,
      actionLabel: shell.assistant.actions.market,
      action: { kind: 'market' },
      firstTime: true,
    }
  }
  return null
}

/* 引导卡：无遮罩、可无视，同屏只显示一张。机械的每周提醒由 guideSeen 挡掉。 */
export function Assistant({ data, state, canShow, named, onName, onAction, onNamingResolved }: {
  data: PrototypeData
  state: V4GameState
  canShow: boolean
  named: boolean
  onName: (name: string) => void
  onAction: (action: AssistantAction) => void
  onNamingResolved?: () => void
}) {
  const [guide, setGuide] = useState<Guide | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [draft, setDraft] = useState('')
  const week = data.company.week
  const pendingKey = data.pendingEvents.map((item) => `${item.id}:${item.viewed}`).join('|')
  const projectCount = data.projects.length
  const status = state.company.status

  useEffect(() => {
    if (!canShow || dismissed) return
    const candidate = pickGuide(data, state, named)
    if (!candidate) return
    if (!shouldAutoShow(candidate.id, week, candidate.firstTime)) return
    setGuide(candidate)
    markAutoShown(candidate.id, week)
    // 只在信号或可显示状态变化时重新挑，避免任何父级重渲染都触发一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canShow, dismissed, week, pendingKey, projectCount, status, named])

  const visible = guide !== null && canShow && !dismissed
  if (!visible) return null

  const close = () => { const naming = guide?.id === 'studio-name'; setGuide(null); setDismissed(true); if (naming) onNamingResolved?.() }
  const naming = guide!.id === 'studio-name'
  const clean = draft.trim()
  const submitName = () => {
    if (!clean) return
    onName(clean.slice(0, STUDIO_NAME_MAX))
    close()
  }

  return <div className="assistant-guide" role="status" aria-label={shell.assistant.aria}>
    <p className="eyebrow">{naming ? shell.assistant.name.kicker : shell.assistant.guide.kicker}</p>
    <strong className="assistant-guide-title">{guide!.title}</strong>
    <p className="assistant-guide-body">{guide!.body}</p>
    {naming
      ? <form className="assistant-name" onSubmit={(event) => { event.preventDefault(); submitName() }}>
          <input
            className="assistant-name-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={STUDIO_NAME_MAX}
            placeholder={shell.assistant.name.placeholder}
            aria-label={fmt(shell.assistant.name.aria, { org: shell.orgForm })}
            autoFocus
          />
          <button className="button primary" type="submit" disabled={clean.length === 0}>{shell.assistant.name.submit}</button>
        </form>
      : <div className="assistant-guide-actions">
          <button className="button primary" onClick={() => { onAction(guide!.action); close() }}>{guide!.actionLabel}</button>
        </div>}
    <button className="link-button assistant-guide-skip" onClick={close}>{naming ? shell.assistant.name.later : shell.assistant.guide.close}</button>
  </div>
}
