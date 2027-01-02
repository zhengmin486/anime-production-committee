/**
 * 事件台词查询（#369）。
 *
 * 台词一律来自 content/events/*.json 的冻结叙事文案（经 scripts/build-event-lines.mjs 投影），
 * 不在这里编造台词、不改核心事件文案、不新增员工叙事数据。
 *
 * 说话人只做表现层呈现归属：从真实名册里按事件所属项目挑一位在岗员工，
 * 没有匹配时回落名册首位。这个选择不写进游戏状态，不产生第二套员工数据。
 */
import generated from '../../copy/eventLines.generated.json'
import type { DialogueLine } from './DialogueLayer'
import { portraitFor } from './portraits'

type EventLineSource = { readonly id: string; readonly foreshadow: string | null; readonly description: string | null }

const LINES_BY_ID: Readonly<Record<string, EventLineSource>> = Object.fromEntries(
  (generated as readonly EventLineSource[]).map((item) => [item.id, item]),
)

export interface SpeakerCandidate {
  readonly id: string
  readonly name: string
}

/** 取事件的冻结台词序列：先铺垫（若有），再事件描述。 */
export function linesForEvent(eventId: string, speaker: SpeakerCandidate): DialogueLine[] {
  const source = LINES_BY_ID[eventId]
  const texts = [source?.foreshadow, source?.description].filter((text): text is string => Boolean(text))
  return texts.map((text) => ({ speakerId: speaker.id, speakerName: speaker.name, text }))
}

/** 是否拥有该事件的冻结台词；没有时事件弹窗回落到原有描述显示。 */
export function hasEventLines(eventId: string): boolean {
  const source = LINES_BY_ID[eventId]
  return Boolean(source?.description)
}

/**
 * 从真实名册选说话人：优先事件所属项目在岗且有立绘的员工，否则名册首位。
 * 只决定谁在对话框里露面，不改变任何业务归属。
 */
export function speakerForEvent(staff: readonly SpeakerCandidate[], allocations: readonly { staffId: string; projectId: string | null }[], projectId: string | null): SpeakerCandidate | null {
  if (staff.length === 0) return null
  const assigned = projectId
    ? allocations.filter((item) => item.projectId === projectId)
    : []
  const withPortrait = assigned.find((item) => portraitFor(item.staffId) !== null)
  const chosenId = withPortrait?.staffId ?? assigned[0]?.staffId
  return staff.find((person) => person.id === chosenId) ?? staff[0]
}
