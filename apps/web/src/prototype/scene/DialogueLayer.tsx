/**
 * 轻量对话层（#369）。
 *
 * 供重要经营事件与里程碑按需显示人物对话；普通经营操作不强制触发。
 * 关键约束：可关闭、可跳过；没有内容时不渲染任何东西，绝不阻塞经营流程。
 * 本议题只提供表现能力，不把教程/事件文本搬进来（教程复用由 #263 单独处理）。
 */
import { portraitFor } from './portraits'

export interface DialogueLine {
  /** 说话人员工 id；用于取立绘和名字，不另建人物数据。 */
  readonly speakerId: string
  readonly speakerName: string
  readonly text: string
}

export function DialogueLayer({ line, skipLabel, onClose }: {
  line: DialogueLine | null
  skipLabel?: string
  onClose?: () => void
}) {
  if (!line) return null
  const spec = portraitFor(line.speakerId)
  return (
    <div className="scene-dialogue" role="status" aria-live="polite">
      <div className="scene-dialogue-box">
        <div className="scene-dialogue-head">
          <strong>{line.speakerName}</strong>
          {onClose && <button type="button" className="scene-dialogue-skip" onClick={onClose}>{skipLabel ?? ''}</button>}
        </div>
        <p>{line.text}</p>
      </div>
      {spec && <img className="scene-dialogue-face" src={spec.src} alt="" draggable={false} />}
    </div>
  )
}
