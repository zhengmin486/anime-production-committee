import { shell, ui } from '../copy'
import { PixelIcon } from './PixelIcons'

// 标题页：先摆身份与「开始经营」，不把办公室直接铺在 URL 上。
// 读档能力还没接，按钮置灰并写明原因——和设置页同一套坦白口径。
export function StartScreen({ busy, onStart }: { busy: boolean; onStart: () => void }) {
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
          <button className="button secondary" disabled aria-describedby="start-load-note">{shell.start.load}</button>
        </div>
        <p id="start-load-note" className="proto-footnote">{shell.start.loadNote}</p>
      </section>
      <footer className="proto-start-foot">
        <span>{shell.start.foot}</span>
        <span>{shell.start.version}</span>
      </footer>
    </main>
  </div>
}
