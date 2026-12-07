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
  | { kind: 'staff' }

type Guide = {
  id: string
  title: string
  body: string
  actionLabel: string
  action: AssistantAction
  firstTime: boolean
}

/* 2026-12-07 zm 审查（#263 第 5 项）：项目能不能动、钱够不够，都要直接说原因并给可执行入口。 */
/* 判据只读核心状态：有没有除监督外的执行员工；下周刚性支出是否超过现金。 */
export const hasExecutor = (state: V4GameState, workId: string): boolean => {
  const supervisor = state.works.find((work) => work.id === workId)?.supervisor_staff_id
  return state.staff.some((staff) => staff.employment === 'core' &&
    staff.assignment_work_id === workId &&
    (staff.forced_rest_weeks ?? 0) === 0 &&
    staff.id !== supervisor)
}

export function pickGuide(data: PrototypeData, state: V4GameState, named: boolean): Guide | null {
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
  const idleProject = data.projects.find((project) => !hasExecutor(state, project.id))
  if (idleProject) {
    return {
      id: 'no-staff',
      title: `${shell.assistant.items.noStaff} · ${idleProject.title}`,
      body: shell.assistant.guide.noStaff,
      actionLabel: shell.assistant.guide.openStaff,
      action: { kind: 'staff' },
      firstTime: true,
    }
  }
  const shortfall = data.company.cashShortfall
  if (shortfall !== null && shortfall > 0) {
    return {
      id: 'low-cash',
      title: shell.assistant.items.lowCash,
      body: shell.assistant.guide.lowCash,
      actionLabel: shell.assistant.guide.openWeek,
      action: { kind: 'week', focus: 'receipt' },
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
