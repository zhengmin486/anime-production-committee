/* Menu settings card (plan §11 B3-1).
   Two tiers: real controls for what works; disabled with reasons for what does not.
   Save/load are single-slot and local: overwriting or loading asks once, then commits. */
import { useState } from 'react'
import { buttons, notices, shell } from '../copy'
import { MechanismHelp } from './MechanismHelp'
import type { LoadOutcome, SaveOutcome } from './useV4Game'

type Prompt = 'none' | 'overwrite' | 'load'

export function MenuSettings({ soundOn, onToggleSound, guidance, onToggleGuidance, onHome, version, hasSave, onSave, onLoad }: {
  soundOn: boolean
  onToggleSound: () => void
  /* #263：轻松开始 / 自主经营。只影响自动引导是否弹，不影响进度与存档。 */
  guidance: 'light' | 'free'
  onToggleGuidance: () => void
  onHome: () => void
  version: string
  hasSave: boolean
  onSave: (overwrite: boolean) => Promise<SaveOutcome>
  onLoad: () => Promise<LoadOutcome>
}) {
  const [prompt, setPrompt] = useState<Prompt>('none')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const runSave = async (overwrite: boolean) => {
    setPending(true)
    const outcome = await onSave(overwrite)
    setPending(false)
    if (outcome === 'occupied') { setPrompt('overwrite'); setFeedback(notices.save.occupied); return }
    setPrompt('none')
    setFeedback(outcome === 'saved' ? notices.save.saved : notices.save.failed)
  }
  const runLoad = async () => {
    setPending(true)
    const outcome = await onLoad()
    setPending(false)
    setPrompt('none')
    setFeedback(outcome === 'loaded' ? notices.save.loaded : outcome === 'missing' ? notices.save.missing : notices.save.corrupt)
  }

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
        <div className="menu-row-copy"><strong>{shell.menu.guidance.label}</strong><p>{shell.menu.guidance.note}</p></div>
        <button className={`button menu-toggle${guidance === 'light' ? ' is-on' : ''}`} aria-pressed={guidance === 'light'}
          aria-label={`${shell.menu.guidance.label} ${guidance === 'light' ? shell.menu.guidance.light : shell.menu.guidance.free}`}
          onClick={onToggleGuidance}>{guidance === 'light' ? shell.menu.guidance.light : shell.menu.guidance.free}</button>
      </div>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.home.label}</strong><p>{shell.menu.home.note}</p></div>
        <button className="button secondary" onClick={onHome}>{shell.menu.home.label}</button>
      </div>
    </section>

    <section aria-label={shell.menu.groups[1]}>
      <h3>{shell.menu.groups[1]}</h3>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.save.label}</strong><p>{shell.menu.save.note}</p></div>
        {prompt === 'overwrite'
          ? <div className="menu-row-actions">
            <button className="button primary" aria-label={buttons.overwriteConfirm} disabled={pending} onClick={() => void runSave(true)}>{buttons.overwriteConfirm}</button>
            <button className="button" aria-label={buttons.overwriteCancel} disabled={pending} onClick={() => { setPrompt('none'); setFeedback(null) }}>{buttons.overwriteCancel}</button>
          </div>
          : <button className="button secondary" aria-label={shell.menu.save.label} disabled={pending} onClick={() => void runSave(false)}>{shell.menu.save.label}</button>}
      </div>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.load.label}</strong><p>{shell.menu.load.note}</p></div>
        {prompt === 'load'
          ? <div className="menu-row-actions">
            <button className="button primary" aria-label={buttons.loadConfirm} disabled={pending} onClick={() => void runLoad()}>{buttons.loadConfirm}</button>
            <button className="button" aria-label={buttons.loadCancel} disabled={pending} onClick={() => { setPrompt('none'); setFeedback(null) }}>{buttons.loadCancel}</button>
          </div>
          : <button className="button secondary" aria-label={shell.menu.load.label} disabled={pending || !hasSave} onClick={() => { setPrompt('load'); setFeedback(null) }}>{shell.menu.load.label}</button>}
      </div>
      {feedback && <p className="disabled-reason" role="status">{feedback}</p>}
    </section>

    <section aria-label={shell.menu.groups[2]}>
      <h3>{shell.menu.groups[2]}</h3>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.help.title}</strong><p>{shell.help.note}</p></div>
      </div>
      <MechanismHelp />
    </section>

    <section aria-label={shell.menu.groups[3]}>
      <h3>{shell.menu.groups[3]}</h3>
      <div className="menu-row">
        <div className="menu-row-copy"><strong>{shell.menu.about.label}</strong><p>{shell.menu.about.note}</p></div>
        <span className="menu-version">{version}</span>
      </div>
    </section>
  </div>
}
