import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bell, Building2, CalendarDays, Clapperboard, Coins, FileCheck2, FolderKanban, Handshake, Megaphone, Monitor, Trophy, UsersRound, X } from 'lucide-react'
import { AssetScene } from './AssetScenes'
import type { MainScene, SceneAction } from './AssetScenes'
import { CompanyOverview } from './CompanyOverview'
import type { CompanyFocus, CompanySelection } from './CompanyOverview'
import { FinanceArchive } from './FinanceArchive'
import { MarketArchive, MarketOffers, MarketPerformance, ReleaseStatus } from './MarketBusiness'
import { EPISODE_STAGES } from './model'
import { amount, companyStatusNames, episodeStageShortNames, fmt, heatNames, modeNames, notices, panels, pick, rejectReason, scenes, scaleNames, shell, ui, weekStateNames } from '../copy'
import type { Project, PrototypeData, WeeklyReceipt } from './model'
import { Bar } from './bits'
import { WeeklyOperations, WeeklyReceiptPreview } from './WeeklyOperations'
import type { WeekFocus } from './WeeklyOperations'
import { WorkDetail } from './WorkDetail'
import type { WorkFocus } from './WorkDetail'
import { useV4Game } from './useV4Game'
import './prototype.css'

const sceneOrder: MainScene[] = ['office', 'studio', 'meeting', 'market']
const sceneIcons: Record<MainScene, typeof Building2> = { office: Building2, studio: Clapperboard, meeting: UsersRound, market: Megaphone }

type PanelName = 'company' | 'work' | 'week' | 'finance' | 'market' | 'release' | 'archive' | 'performance'

type SceneActionOption = {
  action: SceneAction
  label: string
  description: string
  icon: typeof Building2
  primary?: boolean
  focus?: CompanyFocus | WorkFocus | WeekFocus
  offerId?: string
}

const sceneActions: Record<MainScene, SceneActionOption[]> = {
  office: [
    { action: 'company', label: shell.actions.officeStaff.label, description: shell.actions.officeStaff.description, icon: UsersRound, primary: true, focus: 'people' },
    { action: 'company', label: shell.actions.officeCompany.label, description: shell.actions.officeCompany.description, icon: Building2, focus: 'company' },
    { action: 'company', label: shell.actions.officeFacilities.label, description: shell.actions.officeFacilities.description, icon: FileCheck2, focus: 'facilities' },
    { action: 'work', label: shell.actions.officeWork.label, description: shell.actions.officeWork.description, icon: FolderKanban, focus: 'overview' },
    { action: 'finance', label: shell.actions.officeCash.label, description: shell.actions.officeCash.description, icon: Coins },
    { action: 'week', label: shell.actions.officeWeek.label, description: shell.actions.officeWeek.description, icon: CalendarDays, focus: 'receipt' },
  ],
  studio: [
    { action: 'work', label: shell.actions.studioEpisode.label, description: shell.actions.studioEpisode.description, icon: Clapperboard, primary: true, focus: 'pipeline' },
    { action: 'work', label: shell.actions.studioCommon.label, description: shell.actions.studioCommon.description, icon: FileCheck2, focus: 'common' },
    { action: 'work', label: shell.actions.studioEpisodes.label, description: shell.actions.studioEpisodes.description, icon: FolderKanban, focus: 'episodes' },
    { action: 'work', label: shell.actions.studioWork.label, description: shell.actions.studioWork.description, icon: FolderKanban, focus: 'overview' },
    { action: 'week', label: shell.actions.studioWeek.label, description: shell.actions.studioWeek.description, icon: CalendarDays, focus: 'receipt' },
  ],
  meeting: [
    { action: 'week', label: shell.actions.meetingDecide.label, description: shell.actions.meetingDecide.description, icon: CalendarDays, primary: true, focus: 'decisions' },
    { action: 'week', label: shell.actions.meetingFile.label, description: shell.actions.meetingFile.description, icon: FileCheck2, focus: 'event' },
    { action: 'week', label: shell.actions.meetingWeek.label, description: shell.actions.meetingWeek.description, icon: FolderKanban, focus: 'receipt' },
  ],
  market: [
    { action: 'market', label: shell.actions.marketOffer.label, description: shell.actions.marketOffer.description, icon: Handshake, primary: true },
    { action: 'release', label: shell.actions.marketRelease.label, description: shell.actions.marketRelease.description, icon: Monitor, primary: true },
    { action: 'market', label: shell.actions.marketBoard.label, description: shell.actions.marketBoard.description, icon: Bell },
    { action: 'archive', label: shell.actions.marketArchive.label, description: shell.actions.marketArchive.description, icon: Clapperboard },
    { action: 'performance', label: shell.actions.marketPerformance.label, description: shell.actions.marketPerformance.description, icon: Trophy },
    { action: 'week', label: shell.actions.marketWeek.label, description: shell.actions.marketWeek.description, icon: CalendarDays, focus: 'receipt' },
  ],
}

function CashCard({ data, label = shell.cashCard.label }: { data: PrototypeData; label?: string }) {
  return <div className="scene-cash-card">
    <span>{label}</span>
    <strong>{amount(data.company.cash)}</strong>
    <small>{fmt(shell.cashCard.note, { runway: data.company.runwayWeeks === null ? shell.cashCard.runwayUnknown : fmt(shell.cashCard.runwayWeeks, { count: data.company.runwayWeeks }) })}</small>
  </div>
}

function ProjectRow({ project, active, onClick }: { project: Project; active: boolean; onClick: () => void }) {
  return <button className={`scene-project-row${active ? ' is-active' : ''}`} onClick={onClick} aria-pressed={active}>
    <span className="project-row-top"><strong>{project.title}</strong><small>{pick(scaleNames, project.scale)}</small></span>
    <span className="project-row-meta"><span>{fmt(shell.episodeUnit, { count: project.episodeCount })}</span><b>{project.completion}%</b></span>
    <Bar value={project.completion} tone="neutral" />
  </button>
}

function SceneSidebar({ scene, data, project, episodeIndex, receipt, onSelectProject, onSelectEpisode, onAction }: {
  scene: MainScene
  data: PrototypeData
  project?: Project
  episodeIndex?: number
  receipt: WeeklyReceipt
  onSelectProject: (id: string) => void
  onSelectEpisode: (index: number) => void
  onAction: (option: SceneActionOption) => void
}) {
  const actions = sceneActions[scene]
  const sceneTitle = scenes[scene].title
  return <aside className="scene-sidebar" role="region" aria-label={fmt(shell.side.aria, { scene: sceneTitle })}>
    <div className="scene-side-heading"><p className="eyebrow">{shell.side.kicker}</p><h2>{fmt(shell.side.title, { scene: sceneTitle })}</h2><p>{shell.side.note}</p></div>
    <section className="scene-action-panel" aria-label={shell.side.actionsAria}>
      <div className="scene-section-title"><h3>{shell.side.actionsTitle}</h3><span>{fmt(shell.side.actionsCount, { count: actions.length })}</span></div>
      <div className="scene-action-list">{actions.map((item) => {
        const Icon = item.icon
        return <button key={item.label} className={`scene-action-button${item.primary ? ' is-primary' : ''}`} onClick={() => onAction(item)}>
          <span className="scene-action-icon"><Icon size={17} aria-hidden="true" /></span>
          <span className="scene-action-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      })}</div>
    </section>

    {scene === 'office' && <>
      <CashCard data={data} />
      <dl className="scene-quick-stats">
        <div><dt>{shell.office.reputation}</dt><dd>{data.company.reputation}</dd></div>
        <div><dt>{shell.office.staffing}</dt><dd>{data.staff.filter((person) => person.employment === 'core').length} / {data.staff.filter((person) => person.employment === 'temporary').length}</dd></div>
        <div><dt>{shell.office.producing}</dt><dd>{fmt(shell.office.works, { count: data.projects.length })}</dd></div>
      </dl>
      <div className="scene-side-section"><div className="scene-section-title"><h3>{shell.office.listTitle}</h3><span>{shell.side.quickEnter}</span></div>
        <div className="scene-project-list">{data.projects.length === 0 && <p className="proto-inline-note">{shell.office.empty}</p>}{data.projects.map((item) => <ProjectRow key={item.id} project={item} active={item.id === project?.id} onClick={() => { onSelectProject(item.id); onAction({ action: 'work', label: '', description: '', icon: FolderKanban, focus: 'overview' }) }} />)}</div>
      </div>
    </>}

    {scene === 'studio' && (project && episodeIndex !== undefined ? (() => {
      const focusEpisode = project.episodes.find((episode) => episode.index === episodeIndex) ?? project.episodes[0]
      return <>
        <div className="scene-project-switch" role="group" aria-label={shell.studio.switchAria}>{data.projects.map((item) => <button key={item.id} className={item.id === project.id ? 'is-active' : ''} aria-pressed={item.id === project.id} onClick={() => onSelectProject(item.id)}>{item.title}</button>)}</div>
        <div className="scene-focus-project"><span>{pick(scaleNames, project.scale)} · {pick(modeNames, project.mode)}</span><h3>{project.title}</h3><div><strong>{project.completion}%</strong><small>{fmt(shell.episodeUnit, { count: project.episodeCount })}</small></div><Bar value={project.completion} tone="neutral" /></div>
        <div className="scene-side-section"><div className="scene-section-title"><h3>{fmt(shell.studio.episodeTitle, { no: focusEpisode.index, title: focusEpisode.title })}</h3><span>{shell.studio.stagesTag}</span></div>
          <div className="scene-stage-grid" aria-label={shell.studio.stagesAria}>{EPISODE_STAGES.map((stage) => {
            const work = focusEpisode.stages[stage]
            return <div key={stage}><span>{pick(episodeStageShortNames, stage)}</span><strong>{work.percent}%</strong><i><b style={{ width: `${work.percent}%` }} /></i></div>
          })}</div>
          <div className="episode-quick-switch" role="group" aria-label={shell.studio.episodePickerAria}>{project.episodes.map((episode) => <button key={episode.index} className={episode.index === focusEpisode.index ? 'is-active' : ''} aria-pressed={episode.index === focusEpisode.index} onClick={() => onSelectEpisode(episode.index)}>{fmt(shell.studio.episodeChip, { no: episode.index })}</button>)}</div>
        </div>
        <div className="scene-common-work"><div><span>{panels.commonWork.kicker}</span><strong>{fmt(shell.studio.commonValue, { done: project.commonWork.done, total: project.commonWork.total })}</strong></div><Bar value={project.commonWork.percent} tone="neutral" /></div>
      </>
    })() : <div className="scene-side-section"><p className="proto-inline-note">{shell.studio.empty}</p><button className="button primary" onClick={() => onAction(sceneActions.market[0])}>{shell.studio.emptyAction}</button></div>)}

    {scene === 'meeting' && <>
      <div className={`meeting-agenda-card${receipt.event ? ' is-active' : ''}`}><span className="agenda-state">{receipt.event ? `${fmt(shell.meeting.agendaPending, { count: data.pendingEvents.length })} · ${receipt.event.deadlineWeek === null ? shell.meeting.agendaNoDeadline : fmt(shell.meeting.agendaDeadline, { week: receipt.event.deadlineWeek })}` : shell.meeting.agendaCalm}</span><h3>{receipt.event?.title ?? shell.meeting.agendaReady}</h3><p>{receipt.event?.description ?? shell.meeting.agendaBody}</p><button className="button secondary" onClick={() => onAction(sceneActions.meeting[receipt.event ? 1 : 2])}>{receipt.event ? shell.meeting.openFile : shell.meeting.openReceipt}</button></div>
      <div className="scene-side-section"><div className="scene-section-title"><h3>{shell.meeting.structureTitle}</h3><span>{shell.side.readonly}</span></div>
        <ul className="meeting-structure">{shell.meeting.structure.map((title, index) => <li key={title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{title}</strong><small>{shell.meeting.structureNotes[index]}</small></div></li>)}</ul>
      </div>
      <p className="scene-boundary-note">{shell.meeting.boundary}</p>
    </>}

    {scene === 'market' && <>
      <CashCard data={data} label={shell.cashCard.afterSettle} />
      <div className="scene-side-section"><div className="scene-section-title"><h3>{shell.market.listTitle}</h3><span>{fmt(shell.market.offersCount, { count: data.marketOffers.length })}</span></div>
        <div className="market-offer-list">{data.marketOffers.slice(0, 3).map((offer) => <button key={offer.id} onClick={() => onAction({ action: 'market', label: '', description: '', icon: Bell, offerId: offer.id })}><span><strong>{offer.title}</strong><small>{fmt(shell.market.offerMeta, { scale: pick(scaleNames, offer.scale), heat: pick(heatNames, offer.heat) })}</small></span><b>{amount(offer.budget)}</b></button>)}</div>
      </div>
      <dl className="scene-quick-stats market-stats"><div><dt>{shell.market.stats.delivered}</dt><dd>{fmt(shell.market.unitWorks, { count: data.history.length })}</dd></div><div><dt>{shell.market.stats.producing}</dt><dd>{fmt(shell.market.unitWorks, { count: data.projects.length })}</dd></div><div><dt>{shell.market.stats.partners}</dt><dd>{fmt(shell.market.unitPairs, { count: data.relationships.length })}</dd></div></dl>
    </>}
  </aside>
}

function PanelLikeStatus({ busy, error }: { busy: boolean; error: string | null }) {
  return <><p className="eyebrow">{shell.boot.kicker}</p><h1>{busy ? shell.boot.loading : shell.boot.failed}</h1>{error && <p className="disabled-reason" role="alert">{rejectReason(error)}</p>}<p>{shell.boot.howto}</p></>
}

export default function PrototypeApp() {
  const { state, data, busy, error, notice, execute, clearError, dismissNotice } = useV4Game()
  const [scene, setScene] = useState<MainScene>('office')
  const [panel, setPanel] = useState<PanelName | null>(null)
  const [sceneProjectIds, setSceneProjectIds] = useState<Record<MainScene, string>>({ office: '', studio: '', meeting: '', market: '' })
  const [sceneEpisodes, setSceneEpisodes] = useState<Record<MainScene, number>>({ office: 1, studio: 1, meeting: 1, market: 1 })
  const [companySelection, setCompanySelection] = useState<CompanySelection>(null)
  const [companyFocus, setCompanyFocus] = useState<CompanyFocus>('people')
  const [workFocus, setWorkFocus] = useState<WorkFocus>('overview')
  const [weekFocus, setWeekFocus] = useState<WeekFocus>('receipt')
  const [receiptWeek, setReceiptWeek] = useState(0)
  const [selectedOfferId, setSelectedOfferId] = useState('')
  const [transactionExpanded, setTransactionExpanded] = useState(false)
  const drawerRef = useRef<HTMLElement>(null)
  const lastTriggerRef = useRef<HTMLElement | null>(null)
  const project = data?.projects.find((item) => item.id === sceneProjectIds[scene]) ?? data?.projects[0]
  const episodeIndex = project ? (project.episodes.some((episode) => episode.index === sceneEpisodes[scene]) ? sceneEpisodes[scene] : (project.episodes.find((episode) => episode.isFocus) ?? project.episodes[0]).index) : undefined
  const receipt = data?.receipts.find((item) => item.week === receiptWeek) ?? data?.receipts.at(-1)
  const currentEvent = data?.pendingEvents[0]
  const currentReceipt = data?.receipts.find((item) => item.week === data.company.week) ?? data?.receipts.at(-1)

  const selectScene = (next: MainScene) => { setScene(next); setPanel(null) }
  const selectProject = (id: string) => {
    const next = data?.projects.find((item) => item.id === id)
    if (!next) return
    setSceneProjectIds((current) => ({ ...current, [scene]: next.id }))
    setSceneEpisodes((current) => ({ ...current, [scene]: (next.episodes.find((episode) => episode.isFocus) ?? next.episodes[0]).index }))
  }
  const selectEpisode = (index: number) => setSceneEpisodes((current) => ({ ...current, [scene]: index }))
  const openProject = (id: string) => {
    selectProject(id)
    setWorkFocus('overview')
    if (data?.projects.some((item) => item.id === id)) setPanel('work')
    else { setScene('market'); setPanel('market') }
  }
  const openWeek = (focus: WeekFocus = 'receipt') => { setWeekFocus(focus); setPanel('week') }
  const handleAction = (option: SceneActionOption) => {
    if (option.offerId) setSelectedOfferId(option.offerId)
    if (option.action === 'company') setCompanyFocus((option.focus as CompanyFocus | undefined) ?? 'people')
    if (option.action === 'work' && !project) { setScene('market'); setPanel('market'); return }
    if (option.action === 'work') setWorkFocus((option.focus as WorkFocus | undefined) ?? 'overview')
    if (option.action === 'week') setWeekFocus((option.focus as WeekFocus | undefined) ?? 'receipt')
    setPanel(option.action)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (panel !== null || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, select, textarea, [contenteditable="true"]')) return
      const index = Number(event.key) - 1
      if (index >= 0 && index < sceneOrder.length) { event.preventDefault(); setScene(sceneOrder[index]); setPanel(null) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [panel])

  useEffect(() => {
    if (panel === null) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setPanel(null); return }
      if (event.key !== 'Tab' || drawerRef.current === null) return
      const focusable = [...drawerRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((element) => element.getClientRects().length > 0)
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      lastTriggerRef.current?.focus()
    }
  }, [panel])

  if (!data || !state || !receipt || !currentReceipt) return <div className="proto-root"><main className="prototype-main"><section className="proto-screen"><PanelLikeStatus busy={busy} error={error} /></section></main></div>

  return <div className="proto-root prototype-shell" onClickCapture={(event) => {
    if (panel !== null || !(event.target instanceof Element)) return
    const trigger = event.target.closest<HTMLElement>('button')
    if (trigger !== null) lastTriggerRef.current = trigger
  }}>
    <header className="prototype-header">
      <div className="prototype-brand-row">
        <div className="prototype-brand"><p className="eyebrow">{shell.brandKicker}</p><h1>{data.company.name}<span className="title-period">。</span></h1></div>
        <div className="prototype-company-stats" aria-label={shell.statsAria}>
          <button onClick={() => openWeek('receipt')} aria-label={shell.stats.week.aria}><span>{shell.stats.week.label}</span><strong>{data.company.week}<small> / {data.company.totalWeeks}</small></strong></button>
          <button onClick={() => setPanel('finance')} aria-label={shell.stats.cash.aria}><span>{shell.stats.cash.label}</span><strong>{amount(data.company.cash)}</strong></button>
          <button onClick={() => { setCompanyFocus('company'); setPanel('company') }} aria-label={shell.stats.reputation.aria}><span>{shell.stats.reputation.label}</span><strong>{data.company.reputation}</strong></button>
          <button onClick={() => selectScene('studio')} aria-label={shell.stats.producing.aria}><span>{shell.stats.producing.label}</span><strong>{data.projects.length}<small>{shell.stats.producing.unit}</small></strong></button>
          <button onClick={() => { setWeekFocus('decisions'); setPanel('week') }} aria-label={shell.stats.pending.aria}><span>{shell.stats.pending.label}</span><strong>{data.pendingEvents.length}<small>{shell.stats.pending.unit}</small></strong></button>
          <button onClick={() => openWeek(currentReceipt.state === 'settlement_rejected' ? 'receipt' : 'next')} aria-label={shell.stats.state.aria}><span>{shell.stats.state.label}</span><strong>{state.company.status === 'running' ? (currentReceipt.state === 'settlement_rejected' ? pick(weekStateNames, 'settlement_rejected') : pick(companyStatusNames, 'running')) : pick(companyStatusNames, state.company.status)}</strong></button>
        </div>
      </div>
      <nav className="scene-nav" aria-label={shell.navAria}>{sceneOrder.map((item, index) => {
        const Icon = sceneIcons[item]
        return <button key={item} className={scene === item ? 'is-active' : ''} onClick={() => selectScene(item)} aria-current={scene === item ? 'page' : undefined}>
          <span className="scene-nav-index">0{index + 1}</span><Icon size={18} aria-hidden="true" /><span>{scenes[item].title}</span>{item === 'meeting' && currentEvent && <i className="nav-alert">{data.pendingEvents.length}</i>}
        </button>
      })}</nav>
    </header>

    <main className="prototype-main">
      <div className="scene-intro"><div><p className="eyebrow">{fmt(shell.sceneKicker, { scene: scenes[scene].title, no: sceneOrder.indexOf(scene) + 1 })}</p><h2>{scenes[scene].title}</h2></div><p>{scenes[scene].description}</p><span className="keyboard-hint"><kbd>1</kbd>—<kbd>4</kbd> {shell.navHint}</span></div>
      <div className="scene-layout">
        <SceneSidebar scene={scene} data={data} project={project} episodeIndex={episodeIndex} receipt={receipt} onSelectProject={selectProject} onSelectEpisode={selectEpisode} onAction={handleAction} />
        <div className="scene-frame" role="region" aria-label={fmt(shell.frameAria, { scene: scenes[scene].title })}><AssetScene scene={scene} week={data.company.week} project={project} /></div>
      </div>
      <section className="transaction-bar" aria-label={shell.transaction.aria}>
        <div className="transaction-title"><p className="eyebrow">{shell.transaction.kicker}</p><div><h3>{shell.transaction.title}</h3><span className={`transaction-state state-${receipt.state}`}>{pick(weekStateNames, receipt.state)}</span></div></div>
        <div className="transaction-weeks" role="group" aria-label={shell.transaction.weeksAria}>{data.receipts.map((item) => <button key={item.week} className={item.week === receipt.week ? 'is-active' : ''} onClick={() => { setReceiptWeek(item.week); setTransactionExpanded(false) }} aria-label={item.event ? fmt(shell.transaction.weekAriaWithEvent, { week: item.week }) : fmt(shell.transaction.weekAria, { week: item.week })} aria-pressed={item.week === receipt.week}>{fmt(shell.transaction.weekChip, { week: item.week })}{item.event && <i />}</button>)}</div>
        <p className="transaction-summary">{currentEvent ? fmt(shell.transaction.summaryEvent, { title: currentEvent.title, state: currentEvent.viewed ? shell.transaction.summaryStates.viewed : shell.transaction.summaryStates.unviewed }) : receipt.nextFocus[0]}</p>
        <button className="button secondary transaction-toggle" aria-expanded={transactionExpanded} aria-controls="weekly-receipt-preview" onClick={() => setTransactionExpanded((current) => !current)}>{transactionExpanded ? notices.transaction.toggleClose : notices.transaction.toggleOpen}<ArrowUpRight size={16} aria-hidden="true" /></button>
        {transactionExpanded && <div id="weekly-receipt-preview" className="transaction-detail"><WeeklyReceiptPreview receipt={receipt} onOpen={() => openWeek('receipt')} /></div>}
      </section>
    </main>

    <footer className="prototype-footer"><p>{shell.footer.note}</p><span>{project ? fmt(shell.footer.working, { done: project.work.done, total: project.work.total }) : shell.footer.idle}{busy ? shell.footer.busy : ''}</span></footer>

    {panel !== null && <div className="drawer-layer">
      <div className="drawer-backdrop" onClick={() => setPanel(null)} aria-hidden="true" />
      <aside className="drawer-panel" role="dialog" aria-modal="true" aria-label={shell.panels[panel]} ref={drawerRef}>
        <header className="drawer-header"><div><p className="eyebrow">{fmt(shell.drawer.kicker, { scene: scenes[scene].title })}</p><h2>{shell.panels[panel]}</h2></div><button className="drawer-close" onClick={() => setPanel(null)} aria-label={shell.drawer.close} autoFocus><X size={20} aria-hidden="true" /></button></header>
        <div className="drawer-content">
          {(error || notice) && <div className={error ? 'disabled-reason' : 'proto-inline-note'} role={error ? 'alert' : 'status'}><span>{error ? rejectReason(error) : notice}</span><button className="link-button" onClick={error ? clearError : dismissNotice}>{ui.closeTip}</button></div>}
          {panel === 'company' && <CompanyOverview data={data} state={state} busy={busy} execute={execute} onOpen={openProject} selection={companySelection} onSelect={setCompanySelection} focus={companyFocus} onNavigate={selectScene} />}
          {panel === 'work' && project && <WorkDetail project={project} data={data} state={state} busy={busy} execute={execute} onBack={() => setPanel(null)} focus={workFocus} episodeIndex={episodeIndex!} onEpisodeChange={selectEpisode} />}
          {panel === 'week' && <WeeklyOperations data={data} state={state} busy={busy} error={error} execute={execute} initialWeek={receipt.week} onWeekChange={setReceiptWeek} onOpenProject={openProject} focus={weekFocus} />}
          {panel === 'finance' && <FinanceArchive data={data} />}
          {panel === 'market' && <MarketOffers data={data} state={state} busy={busy} execute={execute} selectedId={selectedOfferId || data.marketOffers[0]?.id || ''} onSelect={setSelectedOfferId} />}
          {panel === 'release' && <ReleaseStatus data={data} onOpen={openProject} />}
          {panel === 'archive' && <MarketArchive data={data} />}
          {panel === 'performance' && <MarketPerformance data={data} />}
        </div>
      </aside>
    </div>}
  </div>
}
