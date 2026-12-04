import { fmt, rejectReason, shell, ui } from '../copy'
import type { SaveSummary } from './useV4Game'
import { PixelIcon } from './PixelIcons'

// 标题页：先摆身份与「开始经营」，不把办公室直接铺在 URL 上。
// 本机有档时「读取本地存档」才可点，并写明档停在第几周；没有档就摆一句实话。
export function StartScreen({ busy, save, error, onStart, onLoad }: {
  busy: boolean
  save: SaveSummary | null
  error: string | null
  onStart: () => void
  onLoad: () => void
}) {
  return <div className="proto-root prototype-shell proto-start">
    <main className="proto-start-main" aria-label={shell.start.aria}>
      <section className="proto-start-card">
        <p className="eyebrow">{shell.start.kicker}</p>
        <h1>{shell.start.title}</h1>
        <p className="proto-start-lead">{shell.start.lead}</p>
        <p className="proto-start-body">{shell.start.body}</p>
        <div className="proto-start-actions">
          <button className="button primary proto-start-begin" onClick={onStart}>
            <PixelIcon name="flag" size={16} />
            {busy ? ui.loading : shell.start.begin}
          </button>
          <button className="button secondary" disabled={busy || save === null} aria-describedby="start-load-note" onClick={onLoad}>{shell.start.load}</button>
        </div>
        <p id="start-load-note" className="proto-footnote">{save ? fmt(shell.start.saveNote, { week: save.week }) : shell.start.noSaveNote}</p>
        {error && <p className="disabled-reason" role="alert">{rejectReason(error)}</p>}
        {error && <button className="button secondary" onClick={() => window.location.reload()}>{shell.boot.reload}</button>}
      </section>
      <footer className="proto-start-foot">
        <span>{shell.start.foot}</span>
        <span>{shell.start.version}</span>
      </footer>
    </main>
  </div>
}
