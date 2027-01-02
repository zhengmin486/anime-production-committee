/**
 * 轻量对话层（#369）。
 *
 * 供重要经营事件与里程碑按需显示人物对话；普通经营操作不强制触发。
 * 支持逐字显示、点击继续、历史回溯与跳过；按钮文案由调用方从 copy/ 传入，
 * 组件本身不含硬编码文案。没有内容时不渲染任何东西，绝不阻塞经营流程。
 */
import { useEffect, useState } from 'react'
import { portraitFor } from './portraits'

export interface DialogueLine {
  /** 说话人员工 id；用于取立绘和名字，不另建人物数据。 */
  readonly speakerId: string
  readonly speakerName: string
  readonly text: string
}

export interface DialogueControls {
  readonly continue: string
  readonly skip: string
  readonly history: string
  readonly closeHistory: string
}

export function DialogueLayer({ lines, controls, speedMs = 26, onComplete }: {
  lines: readonly DialogueLine[]
  controls: DialogueControls
  /** 每字间隔毫秒；传 0 时立即显示全文（用于减少动态效果或测试）。 */
  speedMs?: number
  onComplete?: () => void
}) {
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(0)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [done, setDone] = useState(false)

  const current = lines[index] ?? null
  const fullText = current?.text ?? ''
  const effectiveShown = speedMs <= 0 ? fullText.length : shown
  const finished = effectiveShown >= fullText.length
  const linesKey = lines.map((item) => `${item.speakerId}:${item.text}`).join('\u0000')

  useEffect(() => {
    setIndex(0)
    setShown(0)
    setDone(false)
    setHistoryOpen(false)
  }, [linesKey])

  useEffect(() => {
    if (!current || speedMs <= 0 || shown >= fullText.length) return
    const timer = window.setTimeout(() => setShown((n) => Math.min(fullText.length, n + 1)), speedMs)
    return () => window.clearTimeout(timer)
  }, [current, shown, fullText.length, speedMs])

  if (!lines.length || !current) return null

  const advance = () => {
    if (!finished) {
      setShown(fullText.length)
      return
    }
    if (index + 1 < lines.length) {
      setIndex((n) => n + 1)
      setShown(0)
      return
    }
    setDone(true)
    onComplete?.()
  }

  const skip = () => {
    setShown(fullText.length)
    setIndex(Math.max(0, lines.length - 1))
    setDone(true)
    onComplete?.()
  }

  const spec = portraitFor(current.speakerId)
  const spoken = lines.slice(0, index).map((item) => item.text)
  return (
    <div className="scene-dialogue" role="status" aria-live="polite">
      {historyOpen && <div className="scene-dialogue-history">
        {spoken.map((text, i) => <p key={i}>{text}</p>)}
        <p>{fullText.slice(0, effectiveShown)}</p>
      </div>}
      <div className="scene-dialogue-box">
        <div className="scene-dialogue-head">
          <strong>{current.speakerName}</strong>
          <div className="scene-dialogue-tools">
            <button type="button" className="scene-dialogue-history-btn" onClick={() => setHistoryOpen((v) => !v)}>
              {historyOpen ? controls.closeHistory : controls.history}
            </button>
            {!done && <button type="button" className="scene-dialogue-skip" onClick={skip}>{controls.skip}</button>}
          </div>
        </div>
        <button type="button" className="scene-dialogue-body" onClick={advance} aria-label={controls.continue}>
          <span>{fullText.slice(0, effectiveShown)}</span>
          {!finished && <i className="scene-dialogue-caret" aria-hidden="true" />}
          {finished && index + 1 < lines.length && <small>{controls.continue}</small>}
        </button>
      </div>
      {spec && <div className="scene-dialogue-portrait" key={current.speakerId}>
        <img className="scene-dialogue-face" src={spec.src} alt="" draggable={false} />
      </div>}
    </div>
  )
}
