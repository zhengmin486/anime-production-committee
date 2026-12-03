/* Menu settings card (plan §11 B3-1).
   Two tiers: real controls for what works; disabled with reasons for what does not.
   No fake buttons, no pretend save success. Save/load is a persistence contract, filed separately. */
import { shell } from '../copy'

export function MenuSettings({ soundOn, onToggleSound, onHome, version }: {
  soundOn: boolean
  onToggleSound: () => void
  onHome: () => void
  version: string
}) {
  return <div className="menu-groups">
    <section aria-label={shell.menu.groups[0]}>
      <h3>{shell.menu.groups[0]}</h3>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.sound.label}</strong><p>{shell.menu.sound.note}</p></div>
        <button className={`button menu-toggle${soundOn ? ' is-on' : ''}`} aria-pressed={soundOn}
          aria-label={`${shell.menu.sound.label} ${soundOn ? shell.menu.sound.on : shell.menu.sound.off}`}
          onClick={onToggleSound}>{soundOn ? shell.menu.sound.on : shell.menu.sound.off}</button>
      </div>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.home.label}</strong><p>{shell.menu.home.note}</p></div>
        <button className="button secondary" onClick={onHome}>{shell.menu.home.label}</button>
      </div>
    </section>

    <section aria-label={shell.menu.groups[1]}>
      <h3>{shell.menu.groups[1]}</h3>
      <div className="menu-row is-disabled">
        <div className="menu-row-copy"><strong>{shell.menu.save.label}</strong><p>{shell.menu.save.note}</p></div>
        <button className="button" disabled aria-label={shell.menu.save.label}>{shell.menu.unavailable}</button>
      </div>
      <div className="menu-row is-disabled">
        <div className="menu-row-copy"><strong>{shell.menu.load.label}</strong><p>{shell.menu.load.note}</p></div>
        <button className="button" disabled aria-label={shell.menu.load.label}>{shell.menu.unavailable}</button>
      </div>
    </section>

    <section aria-label={shell.menu.groups[2]}>
      <h3>{shell.menu.groups[2]}</h3>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.about.label}</strong><p>{shell.menu.about.note}</p></div>
        <span className="menu-version">{version}</span>
      </div>
    </section>
  </div>
}
