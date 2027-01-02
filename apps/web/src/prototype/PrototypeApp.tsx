import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { AssetScene } from './AssetScenes'
import type { MainScene } from './AssetScenes'
import { CompanyOverview } from './CompanyOverview'
import type { CompanyFocus, CompanySelection } from './CompanyOverview'
import { PersonnelPage } from './PersonnelPage'
import type { PeopleFocus } from './PersonnelPage'
import { MarketOffers, ReleaseStatus } from './MarketBusiness'
import { PartnersView } from './PartnersView'
import { OfferDetail, WorkRecordDetail } from './DetailCards'
import { MenuSettings } from './MenuSettings'
import { useCountUp, useWeekShow } from './effects'
import { DeltaFloat, WeekShowSkipLayer, WeekSlate } from './WeekShow'
import { StaffRestPreview } from './StaffRestPreview'
import { WeekSpendPreview } from './WeekSpendPreview'
import { playCash, playSlate, readSoundEnabled, soundVolume, writeSoundEnabled } from './sound'
import { abilityNames, amount, fmt, panels, priorityNames, rejectReason, scenes, shell, ui } from '../copy'
import type { EventCard, StartOptions } from './model'
import { Ticker } from './bits'
import { PixelIcon } from './PixelIcons'
import type { PixelIconName } from './PixelIcons'
import { WeeklyOperations } from './WeeklyOperations'
import type { WeekFocus } from './WeeklyOperations'
import type { WorkFocus } from './WorkDetail'
import { WorkList } from './WorkList'
import { WorkHome } from './WorkHome'
import type { WorkSection } from './WorkHome'
import { WorkSectionView } from './WorkSectionView'
import { StaffProfile } from './StaffProfile'
import { StartScreen } from './StartScreen'
import { CloudPanel } from './CloudPanel'
import { useCloudTemplates } from './useCloudTemplates'
import { Assistant } from './Assistant'
import type { AssistantAction } from './Assistant'
import { AssistantPage } from './AssistantPage'
import { readStudioName, writeStudioName } from './studioName'
import { shouldAutoShow } from './guideSeen'
import { useV4Game, type CloudConflictChoice } from './useV4Game'
import { advanceWeekV4, appointSupervisorV4, assignStaffV4, previewNextWeekV4, resolveEventV4, setWorkPlanV4, startWorkV4, viewEventV4, workActionV4 } from '../services/gameV4'
import { supervisorCandidates } from './supervisorEligibility'
import { StartWithSupervisor } from './StartWithSupervisor'
import { EventDialog } from './EventDialog'
import { linesForEvent, speakerForEvent } from './scene/eventLines'
import { TutorialCoach } from './TutorialCoach'
import { useTutorial } from './useTutorial'
import { recommendAssignment } from './assignmentRecommendation'
import { recommendOffer } from './offerRecommendation'
import { candidateFoci, choosePlan, metricsOf, withFocus } from './planRecommendation'
import type { PlanFocus, PlanMetrics, PlanSuggestion } from './planRecommendation'
import { TUTORIAL_STEPS } from './tutorial'
import { isDeliverable } from './workDelivery'
import './prototype.css'

/* ---- Navigation model (plan §3/§9.3) ---------------------------------------
   Each stack entry is one card: a level-2 workspace or a level-3 detail.
   - Level-2 view tabs do not push; they only change the top view.
   - Back/Esc: level-3 -> level-2 (scroll kept), level-2 -> main screen.
   - Cross-branch jumps record their source as the back target.
--------------------------------------------------------------------------- */
type Workspace = 'company' | 'people' | 'work' | 'week' | 'business'
/* 顶栏四格只放公司 / 人事 / 本周 / 业务；作品不进顶栏，走底部作品条与公司页摘要进入。 */
const workspaceOrder: Workspace[] = ['company', 'people', 'week', 'business']
const workspaceIcons: Record<Workspace, PixelIconName> = {
  company: 'company', people: 'person', work: 'work', week: 'week', business: 'business',
}
const workspaceLabels: Record<Workspace, string> = {
  company: shell.workspace.company, people: shell.workspace.people, work: shell.workspace.work,
  week: shell.workspace.week, business: shell.workspace.business,
}
type View = CompanyFocus | PeopleFocus | WorkFocus | WeekFocus | 'list' | 'archive' | 'ledger' | 'finance' | 'release' | 'library' | 'market' | 'draft' | 'partners'
type Detail =
  | { detail: 'staff'; staffId: string; from: 'scene' | 'roster' }
  | { detail: 'offer'; offerId: string; fromView: View }
  | { detail: 'workRecord'; workId: string; fromView: View }
  | { detail: 'workHome'; workId: string; fromView: View }
  | { detail: 'workSection'; workId: string; section: WorkSection; fromView: View }
type Card = { kind: 'workspace'; panel: Workspace; view: View } | ({ kind: 'detail' } & Detail)

const defaultView = (panel: Workspace): View => panel === 'company' ? 'overview' : panel === 'people' ? 'roster' : panel === 'work' ? 'list' : panel === 'week' ? 'receipt' : 'market'

function viewsOf(panel: Workspace): Array<{ key: View; label: string }> {
  if (panel === 'company') return [
    { key: 'overview', label: shell.workspace.views.overview },
    { key: 'relations', label: shell.workspace.views.relations },
    { key: 'facilities', label: shell.workspace.views.facilities },
    { key: 'archive', label: shell.workspace.views.archive },
    { key: 'ledger', label: shell.workspace.views.ledger },
  ]
  if (panel === 'people') return [
    { key: 'roster', label: shell.workspace.views.roster },
    { key: 'hiring', label: shell.workspace.views.hiring },
    { key: 'content', label: shell.workspace.views.content },
    { key: 'temp', label: shell.workspace.views.temp },
  ]
  if (panel === 'work') return [
    { key: 'list', label: shell.workspace.views.producing },
  ]
  if (panel === 'week') return [
    { key: 'receipt', label: shell.workspace.views.receipt },
    { key: 'production', label: shell.workspace.views.production },
    { key: 'decisions', label: shell.workspace.views.decisions },
    { key: 'event', label: shell.workspace.views.event },
  ]
  return [
    { key: 'market', label: shell.workspace.views.market },
    { key: 'draft', label: shell.workspace.views.draft },
    { key: 'release', label: shell.workspace.views.release },
    { key: 'partners', label: shell.workspace.views.partners },
  ]
}

function cardTitle(card: Card): string {
  if (card.kind === 'detail') {
    if ('staffId' in card) return shell.nav.detailTitles.staff
    if ('offerId' in card) return shell.nav.detailTitles.offer
    if ('workId' in card && 'section' in card) return panels.workHome[card.section]
    if ('workId' in card && 'fromView' in card) return shell.nav.detailTitles.workHome
    return shell.nav.detailTitles.workRecord
  }
  return workspaceLabels[card.panel]
}

function PanelLikeStatus({ busy, error }: { busy: boolean; error: string | null }) {
  return <><p className="eyebrow">{shell.boot.kicker}</p><h1>{busy ? shell.boot.loading : shell.boot.failed}</h1>{error && <p className="disabled-reason" role="alert">{rejectReason(error)}</p>}<p>{shell.boot.howto}</p>{error && <button className="button secondary" onClick={() => window.location.reload()}>{shell.boot.reload}</button>}</>
}

export default function PrototypeApp() {
  const {
    state, data, busy, error, notice, saveInfo, preview, execute, save, load,
    cloud, syncCloud, loadCloud, resolveCloudConflict, setCloudPlayerId,
    clearError, dismissNotice,
  } = useV4Game()
  const templates = useCloudTemplates()
  const [stack, setStack] = useState<Card[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [sceneProjectIds, setSceneProjectIds] = useState<Record<MainScene, string>>({ office: '', studio: '', meeting: '', market: '' })
  const [sceneEpisodes, setSceneEpisodes] = useState<Record<MainScene, number>>({ office: 1, studio: 1, meeting: 1, market: 1 })
  const [companySelection, setCompanySelection] = useState<CompanySelection>(null)
  const [receiptWeek, setReceiptWeek] = useState(0)
  const [selectedOfferId, setSelectedOfferId] = useState('')
  const [dismissedEvents, setDismissedEvents] = useState<string[]>([])
  const [activeEventId, setActiveEventId] = useState('')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [timeOpen, setTimeOpen] = useState(false)
  const show = useWeekShow()
  const [weekDiff, setWeekDiff] = useState({ cash: 0, reputation: 0, run: 0 })
  const [slate, setSlate] = useState({ from: 1, to: 1 })
  const [soundOn, setSoundOn] = useState(readSoundEnabled)
  const [studioName, setStudioName] = useState<string | null>(readStudioName)
  /* 起名卡还在时不压教程：两张卡叠在一起，教程会盖住输入框。 */
  const [namingResolved, setNamingResolved] = useState(() => readStudioName() !== null || !shouldAutoShow('studio-name', 0, true))
  const [portraitHint, setPortraitHint] = useState(false)
  const [startingOfferId, setStartingOfferId] = useState<string | null>(null)
  const [startOptions, setStartOptions] = useState<StartOptions | null>(null)
  /* 标题页：游戏只从「开始经营」进入；在此之前不渲染办公室与 HUD。 */
  const [begun, setBegun] = useState(false)
  const drawerRef = useRef<HTMLElement>(null)
  const portraitRef = useRef<HTMLElement>(null)
  const lastTriggerRef = useRef<HTMLElement | null>(null)
  const scrollMemo = useRef<Record<string, number>>({})

  /* 竖屏提示层：只建议不强制；关过一次后本次会话不再出现。 */
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(orientation: portrait) and (max-width: 900px)')
    const sync = () => {
      let dismissed = false
      try { dismissed = sessionStorage.getItem('apc-orientation-hint') === '1' } catch { dismissed = false }
      setPortraitHint(query.matches && !dismissed)
    }
    sync()
    query.addEventListener?.('change', sync)
    return () => query.removeEventListener?.('change', sync)
  }, [])
  const dismissPortrait = () => {
    try { sessionStorage.setItem('apc-orientation-hint', '1') } catch { /* ignore */ }
    setPortraitHint(false)
  }

  const top = stack.at(-1)
  const panel: Workspace | null = top ? (top.kind === 'workspace' ? top.panel : baseWorkspace(top)) : null
  const scrollKey = top ? (top.kind === 'workspace' ? `${top.panel}:${top.view}` : `detail:${top.kind}:${'staffId' in top ? top.staffId : 'offerId' in top ? top.offerId : top.workId}`) : ''

  const rollDuration = show.reduceMotion ? 0 : show.active ? 450 : 380
  const cashShown = useCountUp(data?.company.cash ?? 0, rollDuration, 300, show.skipToken)
  const repShown = useCountUp(data?.company.reputation ?? 0, rollDuration, 300, show.skipToken)
  const project = data?.projects.find((item) => item.id === sceneProjectIds.office) ?? data?.projects[0]
  const episodeIndex = project ? (project.episodes.some((episode) => episode.index === sceneEpisodes.office) ? sceneEpisodes.office : (project.episodes.find((episode) => episode.isFocus) ?? project.episodes[0]).index) : undefined
  const receipt = data?.receipts.find((item) => item.week === receiptWeek) ?? data?.receipts.at(-1)
  const currentEvent = data?.pendingEvents[0]
  const currentReceipt = data?.receipts.find((item) => item.week === data.company.week) ?? data?.receipts.at(-1)
  const unhandledCount = data?.pendingEvents.filter((item) => item.viewed).length ?? 0

  const tutorial = useTutorial({
    state, panel,
    view: top?.kind === 'workspace' ? top.view : null,
    cardOpen: stack.length > 0 || menuOpen || assistantOpen,
    detail: top?.kind === 'detail' ? top.detail : null,
    selectedOfferId, startingOfferId,
  })

  /* #263：轻松开始给一条可直接采用的推荐；只读核心状态，玩家确认后才调对应命令。 */

  const selectProject = (id: string) => {
    const next = data?.projects.find((item) => item.id === id)
    if (!next) return
    setSceneProjectIds((current) => ({ ...current, office: next.id }))
    setSceneEpisodes((current) => ({ ...current, office: (next.episodes.find((episode) => episode.isFocus) ?? next.episodes[0]).index }))
  }

  /* Open workspace (plan §9.3.1): same panel only switches the view.
     mode='navigate' resets to a single card (bottom nav / corners / number keys);
     mode='jump' keeps the source on the stack so Back returns to that card. */
  const openWorkspace = (next: Workspace, nextView?: View, mode: 'navigate' | 'jump' = 'navigate') => {
    setAssistantOpen(false)
    setMenuOpen(false)
    const view = nextView ?? defaultView(next)
    const current = stack.at(-1)
    if (current?.kind === 'workspace' && current.panel === next) {
      setStack((cards) => cards.map((card, index) => index === cards.length - 1 && card.kind === 'workspace' ? { ...card, view } : card))
    } else if (mode === 'jump') {
      setStack((cards) => [...cards.filter((card) => card.kind === 'workspace' && card.panel === next ? false : true), { kind: 'workspace', panel: next, view }])
    } else {
      setStack([{ kind: 'workspace', panel: next, view }])
    }
  }
  const openProject = (id: string, _view: View = 'list', mode: 'navigate' | 'jump' = 'navigate') => {
    selectProject(id)
    const card: Card = { kind: 'detail', detail: 'workHome', workId: id, fromView: 'list' }
    setStack((cards) => mode === 'jump' ? [...cards, card] : [card])
  }
  const openWorkSection = (section: WorkSection) => {
    const workId = sceneProjectIds.office || data?.projects[0]?.id
    if (!workId) return
    pushDetail({ detail: 'workSection', workId, section, fromView: 'list' })
  }
  const openWeek = (focus: WeekFocus = 'receipt') => openWorkspace('week', focus)

  // #263 推荐制作方针：克隆状态改 focus，让核心把每种候选的下周预演算一遍。
  // 只读、不改状态；只有严格占优才给建议，预览算不出来就不给。
  const [planSuggestion, setPlanSuggestion] = useState<PlanSuggestion | null>(null)
  useEffect(() => {
    let cancelled = false
    setPlanSuggestion(null)
    const workId = tutorial.progress?.workId
    if (!state || tutorial.step !== 'week' || !workId) return
    const work = state.works.find((entry) => entry.id === workId && entry.status === 'producing')
    if (!work) return
    void (async () => {
      try {
        const baseline = await previewNextWeekV4(state)
        if (cancelled) return
        const before = metricsOf(baseline, workId)
        if (!before) return
        const candidates: Array<{ focus: PlanFocus; metrics: PlanMetrics }> = []
        for (const focus of candidateFoci(work.plan.focus)) {
          const next = await previewNextWeekV4(withFocus(state, workId, focus))
          if (cancelled) return
          const metrics = metricsOf(next, workId)
          if (metrics) candidates.push({ focus, metrics })
        }
        if (!cancelled) setPlanSuggestion(choosePlan(workId, before, candidates))
      } catch {
        /* 预览算不出来就不推荐，绝不拿界面里的估算当结论。 */
      }
    })()
    return () => { cancelled = true }
  }, [state, tutorial.step, tutorial.progress?.workId])

  /* #263：轻松开始给一条可直接采用的推荐；只读核心状态，玩家确认后才调对应命令。 */
  const openingSuggestion = useMemo(() => {
    if (!state) return null
    if (tutorial.step === 'week' && planSuggestion) {
      const { focus, before, after, workId } = planSuggestion
      return {
        lead: fmt(shell.tutorial.recommendPlanLead, { focus: priorityNames[focus] ?? focus }),
        detail: fmt(shell.tutorial.recommendPlanNote, {
          before: before.points, after: after.points,
          gapBefore: before.gap, gapAfter: after.gap,
        }),
        applyLabel: shell.tutorial.recommendPlanApply,
        onAccept: () => { void execute(() => setWorkPlanV4(state, workId, { focus })) },
      }
    }
    if (tutorial.step === 'project' && tutorial.progress?.workId) {
      const workId: string = tutorial.progress.workId
      const [pick] = recommendAssignment(state, workId)
      if (!pick) return null
      return {
        lead: fmt(shell.tutorial.recommendLead, { names: `${pick.staffName}（${pick.role}）` }),
        detail: fmt(shell.tutorial.recommendNote, { ability: abilityNames[pick.ability] ?? pick.ability, points: pick.remaining }),
        onAccept: () => { void execute(() => assignStaffV4(state, pick.staffId, workId)) },
      }
    }
    if (tutorial.step === 'offer' && !selectedOfferId) {
      const pick = recommendOffer(state)
      if (!pick) return null
      return {
        lead: fmt(shell.tutorial.recommendOfferLead, { name: pick.name }),
        detail: fmt(shell.tutorial.recommendOfferNote, { weekly: pick.weeklyCore, quality: pick.targetQuality, episodes: pick.episodeCount }),
        onAccept: () => { setSelectedOfferId(pick.offerId); openWorkspace('business', 'market') },
      }
    }
    return null
  }, [tutorial.step, tutorial.progress?.workId, state, execute, selectedOfferId, planSuggestion])
  const openBusiness = (nextView: View = 'market', offerId?: string) => {
    if (offerId) setSelectedOfferId(offerId)
    openWorkspace('business', nextView)
  }
  /* 压一张 3 级详情卡。 */
  const pushDetail = (detail: Detail) => setStack((cards) => [...cards, { kind: 'detail', ...detail }] as Card[])
  const openOfferDetail = (offerId: string, fromView: View = 'market') => pushDetail({ detail: 'offer', offerId, fromView })
  const openWorkRecord = (workId: string, fromView: View = 'archive') => pushDetail({ detail: 'workRecord', workId, fromView })
  const openProfile = (staffId: string, from: 'scene' | 'roster' = 'roster') => pushDetail({ detail: 'staff', staffId, from })

  /* 返回：一步（方案 §9.3）。3 级 → 2 级并恢复来源视图；2 级 → 主屏。 */
  const back = () => setStack((cards) => {
    const current = cards.at(-1)
    if (!current) return cards
    const rest = cards.slice(0, -1)
    if (current.kind === 'detail' && 'fromView' in current) {
      let lastWorkspace = -1
      for (let i = rest.length - 1; i >= 0; i -= 1) {
        if (rest[i].kind === 'workspace') { lastWorkspace = i; break }
      }
      if (lastWorkspace >= 0) {
        return rest.map((card, index) => index === lastWorkspace && card.kind === 'workspace' ? { ...card, view: current.fromView } : card)
      }
    }
    return rest
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (stack.length > 0 || menuOpen || assistantOpen || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, select, textarea, [contenteditable="true"]')) return
      const index = Number(event.key) - 1
      if (index >= 0 && index < workspaceOrder.length) { event.preventDefault(); openWorkspace(workspaceOrder[index]) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stack.length, menuOpen, assistantOpen])

  /* 卡片层焦点陷阱 + Esc。Esc 只退一步（方案 §9.3）。关闭时恢复滚动位置。 */
  useEffect(() => {
    if (stack.length === 0 && !menuOpen && !assistantOpen && !portraitHint) return
    if (drawerRef.current && scrollKey) drawerRef.current.scrollTop = scrollMemo.current[scrollKey] ?? 0
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (portraitHint) dismissPortrait()
        else if (menuOpen) setMenuOpen(false)
        else if (assistantOpen) setAssistantOpen(false)
        else back()
        return
      }
      const activeDrawer = portraitHint ? portraitRef.current : drawerRef.current
      if (event.key !== 'Tab' || activeDrawer === null) return
      const focusable = [...activeDrawer.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((element) => element.getClientRects().length > 0)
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
      if (drawerRef.current && scrollKey) scrollMemo.current[scrollKey] = drawerRef.current.scrollTop
      lastTriggerRef.current?.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stack.length, menuOpen, assistantOpen, portraitHint, scrollKey])

  /* 记住触发展开卡片前的按钮，关闭后把焦点还回去。 */
  useEffect(() => {
    const capture = (event: MouseEvent) => {
      if (stack.length === 0 && !menuOpen && !assistantOpen && event.target instanceof Element) {
        const trigger = event.target.closest<HTMLElement>('button')
        if (trigger) lastTriggerRef.current = trigger
      }
    }
    document.addEventListener('click', capture, true)
    return () => document.removeEventListener('click', capture, true)
  }, [stack.length, menuOpen, assistantOpen])

  /* 读档是整局替换：导航栈、选中项、当周回执和飘字全部归零，免得指向上一个局的 id。 */
  const resetRunView = () => {
    setStack([])
    setMenuOpen(false)
    setAssistantOpen(false)
    setSelectedOfferId('')
    setCompanySelection(null)
    setDismissedEvents([])
    setActiveEventId('')
    setSceneProjectIds({ office: '', studio: '', meeting: '', market: '' })
    setSceneEpisodes({ office: 1, studio: 1, meeting: 1, market: 1 })
    setReceiptWeek(0)
    setWeekDiff({ cash: 0, reputation: 0, run: 0 })
  }
  const startFromSave = async () => {
    const outcome = await load()
    if (outcome === 'loaded') { resetRunView(); setBegun(true) }
  }
  const loadFromMenu = async () => {
    const outcome = await load()
    if (outcome === 'loaded') resetRunView()
    return outcome
  }
  const pullCloudFromMenu = async () => {
    const outcome = await loadCloud()
    if (outcome === 'loaded') resetRunView()
    return outcome
  }
  const resolveCloudFromMenu = async (choice: CloudConflictChoice) => {
    const outcome = await resolveCloudConflict(choice)
    if (outcome === 'cloud') resetRunView()
    return outcome
  }

  if (!begun) return <StartScreen busy={busy} save={saveInfo} error={error} onStart={() => setBegun(true)} onLoad={() => void startFromSave()} />
  if (!data || !state || !receipt || !currentReceipt) return <div className="proto-root"><main className="prototype-main"><section className="proto-screen"><PanelLikeStatus busy={busy} error={error} /></section></main></div>

  const dialogEvent = (activeEventId ? data.pendingEvents.find((item) => item.id === activeEventId) : undefined)
    ?? data.pendingEvents.find((item) => !item.viewed && !dismissedEvents.includes(item.id))
  const handleAssistantAction = (action: AssistantAction) => {
    if (action.kind === 'advance') {
      const before = { cash: state.finance.balance, reputation: state.company.reputation, week: state.company.week }
      setSlate({ from: before.week, to: before.week + 1 })
      show.play(880)
      playSlate(soundVolume(soundOn))
      void execute(() => advanceWeekV4(state), ({ state: next }) => {
        const cashDelta = next.finance.balance - before.cash
        setWeekDiff((current) => ({ cash: cashDelta, reputation: next.company.reputation - before.reputation, run: current.run + 1 }))
        window.setTimeout(() => playCash(soundVolume(soundOn), cashDelta > 0), 300)
      }).then((ok) => { if (!ok) show.skip() })
      return
    }
    if (action.kind === 'view') {
      const event = data.pendingEvents[0]
      if (event?.projectId) void execute(() => viewEventV4(state, event.projectId!, event.id))
      return
    }
    if (action.kind === 'open') {
      const pending = data.pendingEvents[0]
      if (pending) setDismissedEvents((current) => current.filter((id) => id !== pending.id))
      return
    }
    if (action.kind === 'week') { openWeek(action.focus); return }
    if (action.kind === 'staff') { openWorkspace('people', 'roster'); return }
    if (action.kind === 'profile') { openProfile(action.staffId, 'scene'); return }
    openBusiness('market')
  }
  const openEvent = (event: EventCard) => { setActiveEventId(event.id); setAssistantOpen(false) }
  const closeEvent = () => {
    if (dialogEvent) setDismissedEvents((current) => current.includes(dialogEvent.id) ? current : [...current, dialogEvent.id])
    setActiveEventId('')
  }

  /* 接企划：先选监督，确认后一步立项 + 交接，再进新片的项目页。 */
  const startFromDetail = (offerId: string, options?: StartOptions) => {
    const offer = [...state.market.slots, ...(state.market.custom_offer ? [state.market.custom_offer] : [])].find((item) => item.id === offerId)
    const mode: StartOptions['mode'] = offer?.allowed_modes.includes('contract') ? 'contract' : offer?.allowed_modes[0] ?? 'contract'
    setStartOptions(options ?? { mode, percent: 0, partners: [] })
    setStartingOfferId(offerId)
  }
  const confirmStart = (supervisorId: string) => {
    const offerId = startingOfferId
    if (!offerId) return
    const options = startOptions ?? { mode: 'contract' as const, percent: 0, partners: [] }
    void execute(async () => {
      const started = await startWorkV4(state, offerId, options.mode, options.percent, options.partners)
      const fresh = started.state.works.find((work) => !state.works.some((old) => old.id === work.id)) ?? started.state.works.at(-1)
      if (!fresh || fresh.supervisor_staff_id === supervisorId) return started
      return appointSupervisorV4(started.state, fresh.id, supervisorId)
    }, ({ state: next }) => {
      const fresh = next.works.at(-1)
      setStartingOfferId(null)
      setStartOptions(null)
      if (fresh) { selectProject(fresh.id); openProject(fresh.id) }
    })
  }

  /* 交片：核心结算后直接翻到作品档案，让口碑与收入当场可见。 */
  const deliverWork = (workId: string) => {
    void execute(() => workActionV4('deliver_work', state, workId), ({ state: next }) => {
      const record = next.archive.works.find((work) => !state.archive.works.some((old) => old.id === work.id)) ?? next.archive.works.at(-1)
      setStack(record ? [{ kind: 'detail', detail: 'workRecord', workId: record.id, fromView: 'archive' }] : [])
    })
  }

  const goHome = () => { setMenuOpen(false); setStack([]); window.location.href = window.location.pathname }
  const handleStudioName = (name: string) => { const saved = writeStudioName(name); if (saved) setStudioName(saved); setNamingResolved(true) }
  const studioLabel = studioName ?? data.company.name

  const hasCard = stack.length > 0 || menuOpen || portraitHint
  return <div className={`proto-root prototype-shell${hasCard ? ' has-card' : ''}`}>
    <main className="prototype-main">
      <div className="scene-stage" role="region" aria-label={fmt(shell.frameAria, { scene: scenes.office.title })}>
        <div className="scene-frame">
          {/* Top bar: brand / cash and reputation / workspace nav / week and advance share one base. */}
          <div className="scene-topbar" aria-label={shell.topbar.aria}>
            <div className="topbar-brand" aria-label={fmt(shell.topbar.brandAria, { org: shell.orgForm })}>
              <span>{shell.brandKicker}</span>
              <strong>{studioLabel}</strong>
            </div>
            <div className="topbar-stats">
              <button className="hud-stat" aria-label={shell.stats.cash.aria} onClick={() => openWorkspace('company', 'ledger')}>
                <PixelIcon name="money" size={16} />
                <span>{shell.stats.cash.label}</span>
                <strong><Ticker value={data.company.cash}>{amount(Math.round(cashShown))}</Ticker><DeltaFloat value={weekDiff.cash} kind="cash" run={weekDiff.run} /></strong>
              </button>
              <button className="hud-stat" aria-label={shell.stats.reputation.aria} onClick={() => openWorkspace('people', 'roster')}>
                <PixelIcon name="star" size={16} />
                <span>{shell.stats.reputation.label}</span>
                <strong><Ticker value={data.company.reputation}>{Math.round(repShown)}</Ticker><DeltaFloat value={weekDiff.reputation} kind="reputation" run={weekDiff.run} /></strong>
              </button>
            </div>
            <nav className="scene-nav" aria-label={shell.navAria}>{workspaceOrder.map((item) => {
              return <button key={item} data-guide={`nav-${item}`} className={panel === item && top?.kind === 'workspace' ? 'is-active' : ''} onClick={() => openWorkspace(item)} aria-current={panel === item && top?.kind === 'workspace' ? 'page' : undefined}>
                <PixelIcon name={workspaceIcons[item]} size={16} /><span>{workspaceLabels[item]}</span>{item === 'week' && currentEvent && <i className="nav-alert">{data.pendingEvents.length}</i>}
              </button>
            })}</nav>
            <div className="topbar-week">
              <button className="hud-stat hud-time" aria-label={shell.stats.week.aria} aria-expanded={timeOpen} onClick={() => setTimeOpen((current) => !current)}>
                <PixelIcon name="week" size={16} />
                <span>{shell.stats.week.label}</span>
                <strong>{data.company.week}<small> / {data.company.totalWeeks}</small></strong>
              </button>
              {timeOpen && <div className="hud-time-pop" role="group" aria-label={shell.weekShow.nextWeekAria}>
                <p>{fmt(shell.weekShow.nextWeekFrom, { week: data.company.week })}</p>
                <WeekSpendPreview preview={preview} compact />
                <StaffRestPreview preview={preview} compact />
                <button className="button primary" disabled={busy || data.pendingEvents.some((item) => !item.viewed)} onClick={() => { setTimeOpen(false); handleAssistantAction({ kind: 'advance' }) }}>{shell.weekShow.nextWeekButton}</button>
              </div>}
              {timeOpen && <div className="hud-time-layer" onClick={() => setTimeOpen(false)} />}
            </div>
          </div>

          <AssetScene scene="office" week={data.company.week} staff={data.staff} project={project} capacity={data.facilityExpansion.capacity} />

          {/* Named left/right slots: reserve space only; future features mount by data-slot. */}
          <div className="scene-slot scene-slot-left" data-slot="left" aria-hidden="true" />
          <div className="scene-slot scene-slot-right" data-slot="right" aria-hidden="true" />

          {/* Card layer: only one at a time. Panels/events/menu have a backdrop; assistant/guide do not. */}
        {stack.length > 0 && <div className="drawer-layer">
          <div className="drawer-backdrop" onClick={back} aria-hidden="true" />
          <aside className="drawer-panel" role="dialog" aria-modal="true" aria-label={top ? cardTitle(top) : ''} ref={drawerRef}>
            {/* Breadcrumbs belong to the card, not the frame top bar. */}
            <div className="card-crumbs" aria-label={shell.nav.to}>
              {stack.map((card, index) => {
                const isLast = index === stack.length - 1
                const label = card.kind === 'detail'
                  ? ('staffId' in card ? cardTitle(card) : 'offerId' in card ? data.marketOffers.find((o) => o.id === card.offerId)?.title ?? cardTitle(card) : data.history.find((w) => w.id === card.workId)?.title ?? cardTitle(card))
                  : workspaceLabels[card.panel]
                return <button key={index} className={isLast ? 'is-current' : ''} disabled={isLast} onClick={back} aria-current={isLast ? 'page' : undefined}>{index > 0 && <span aria-hidden="true">/</span>}{label}</button>
              })}
            </div>
            <header className="drawer-header">
              <div><p className="eyebrow">{top && 'staffId' in top ? shell.nav.threeLevels : shell.nav.home} · {top ? cardTitle(top) : ''}</p><h2>{top ? cardTitle(top) : ''}</h2></div>
              <button className="drawer-close" data-guide="close-card" onClick={back} aria-label={shell.drawer.close} autoFocus><PixelIcon name="close" size={16} /></button>
            </header>
            {top?.kind === 'workspace' && <div className="drawer-views" role="group" aria-label={shell.workspace.switchView}>
              {viewsOf(top.panel).map((item) => <button key={item.key} data-guide={`view-${item.key}`} className={top.view === item.key ? 'is-active' : ''} aria-pressed={top.view === item.key} onClick={() => setStack((cards) => cards.map((card, index) => index === cards.length - 1 && card.kind === 'workspace' ? { ...card, view: item.key } : card))}>{item.label}</button>)}
            </div>}
            <div className="drawer-content">
              {error && <div className="proto-toast is-error" role="alert"><span>{rejectReason(error)}</span><button className="link-button" onClick={clearError}>{ui.closeTip}</button></div>}

              {top?.kind === 'workspace' && top.panel === 'company' && <CompanyOverview
                data={data} state={state} busy={busy} execute={execute}
                onOpen={openProject} onOpenRecord={(id) => openWorkRecord(id, 'archive')}
                selection={companySelection} onSelect={setCompanySelection}
                focus={(top.view === 'relations' || top.view === 'facilities' || top.view === 'archive' || top.view === 'ledger' ? top.view : 'overview') as CompanyFocus}
              />}
              {top?.kind === 'workspace' && top.panel === 'people' && <PersonnelPage data={data} state={state} busy={busy} execute={execute} selection={companySelection} onSelect={setCompanySelection} onOpenProfile={(id) => openProfile(id, 'roster')} focus={(top.view === 'hiring' || top.view === 'content' || top.view === 'temp' ? top.view : 'roster') as PeopleFocus} />}
              {top?.kind === 'workspace' && top.panel === 'work' && top.view === 'list' && <WorkList projects={data.projects} onOpen={openProject} />}
              {top?.kind === 'workspace' && top.panel === 'work' && top.view === 'list' && data.projects.length === 0 && <div className="proto-empty">
                <span className="staff-block"><PixelIcon name="work" size={32} /></span>
                <p>{shell.studio.empty}</p>
                <button className="button primary" onClick={() => openBusiness()}><PixelIcon name="next" size={16} />{shell.studio.emptyAction}</button>
              </div>}
              {top?.kind === 'workspace' && top.panel === 'week' && <WeeklyOperations data={data} state={state} preview={preview} busy={busy} error={error} execute={execute} onAdvance={() => handleAssistantAction({ kind: 'advance' })} initialWeek={receipt.week} onWeekChange={setReceiptWeek} onOpenProject={(id) => openProject(id, 'pipeline', 'jump')} focus={top.view as WeekFocus} />}
              {top?.kind === 'workspace' && top.panel === 'business' && top.view === 'release' && <ReleaseStatus data={data} onOpen={openProject} />}
              {top?.kind === 'workspace' && top.panel === 'business' && top.view === 'partners' && <PartnersView data={data} />}
              {top?.kind === 'workspace' && top.panel === 'business' && (top.view === 'market' || top.view === 'draft') && <MarketOffers data={data} state={state} busy={busy} execute={execute} selectedId={selectedOfferId || data.marketOffers[0]?.id || ''} onSelect={setSelectedOfferId} onOpenDetail={(id) => openOfferDetail(id, 'market')} onNeedSupervisor={startFromDetail} view={top.view} />}

              {top?.kind === 'detail' && 'staffId' in top && data.staff.find((person) => person.id === top.staffId) && <StaffProfile staff={data.staff.find((person) => person.id === top.staffId)!} data={data} allocation={data.allocations.find((item) => item.staffId === top.staffId)} backLabel={top.from === 'scene' ? shell.staffProfile.backToScene : shell.staffProfile.back} onBack={back} />}
              {top?.kind === 'detail' && 'offerId' in top && data.marketOffers.find((offer) => offer.id === top.offerId) && <OfferDetail offer={data.marketOffers.find((offer) => offer.id === top.offerId)!} busy={busy} onStarted={() => startFromDetail(top.offerId)} />}
              {top?.kind === 'detail' && 'section' in top && data.projects.find((item) => item.id === top.workId) && <WorkSectionView
                project={data.projects.find((item) => item.id === top.workId)!}
                section={top.section}
                data={data} state={state} busy={busy} execute={execute}
                onBack={back} episodeIndex={episodeIndex!}
                onEpisodeChange={(index) => setSceneEpisodes((current) => ({ ...current, office: index }))}
              />}
              {top?.kind === 'detail' && 'detail' in top && top.detail === 'workHome' && data.projects.find((item) => item.id === top.workId) && <WorkHome
                project={data.projects.find((item) => item.id === top.workId)!}
                onBack={back} onOpenSection={openWorkSection}
                deliverable={isDeliverable(state.works.find((item) => item.id === top.workId)!)}
                busy={busy} onDeliver={() => deliverWork(top.workId)}
                sectionLabels={{ crew: panels.workHome.crew, production: panels.workHome.production, account: panels.workHome.account, back: panels.workHome.back }}
              />}
              {top?.kind === 'detail' && top.detail === 'workRecord' && 'workId' in top && data.history.find((work) => work.id === top.workId) && <WorkRecordDetail work={data.history.find((work) => work.id === top.workId)!} />}

              {/* Cross-branch jump: understaffed -> hiring. Shown at the bottom of the work card. */}
              {top?.kind === 'workspace' && top.panel === 'work' && (project?.conflicts.length ?? 0) > 0 && <div className="cross-link">
                <button className="text-button" onClick={() => openWorkspace('people', 'hiring', 'jump')}><PixelIcon name="back" size={16} />{shell.nav.crossLinks.hiring}</button>
              </div>}
            </div>
          </aside>
        </div>}

        {/* Menu card (B3-1): same shell as panels, never stacked. */}
        {menuOpen && <div className="drawer-layer">
          <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside className="drawer-panel drawer-menu" role="dialog" aria-modal="true" aria-label={shell.menu.title} ref={drawerRef}>
            <header className="drawer-header"><div><p className="eyebrow">{shell.nav.home}</p><h2>{shell.menu.title}</h2></div><button className="drawer-close" onClick={() => setMenuOpen(false)} aria-label={shell.menu.close} autoFocus><PixelIcon name="close" size={16} /></button></header>
            <div className="drawer-content">
<MenuSettings soundOn={soundOn} onToggleSound={() => { const next = !soundOn; setSoundOn(next); writeSoundEnabled(next) }} guidance={tutorial.depth} onToggleGuidance={tutorial.toggleDepth} onHome={goHome} version={shell.menu.about.value} hasSave={saveInfo !== null} onSave={save} onLoad={loadFromMenu} />
              <CloudPanel
                playerId={cloud.playerId}
                cloud={cloud}
                templates={templates}
                hasLocalSave={saveInfo !== null}
                seed={state.seed}
                onPlayerIdChange={setCloudPlayerId}
                onSyncCloud={syncCloud}
                onLoadCloud={pullCloudFromMenu}
                onResolveConflict={resolveCloudFromMenu}
              />
            </div>
          </aside>
        </div>}

        {assistantOpen && <div className="drawer-layer">
          <div className="drawer-backdrop" onClick={() => setAssistantOpen(false)} aria-hidden="true" />
          <aside className="drawer-panel drawer-assistant" role="dialog" aria-modal="true" aria-label={shell.assistant.page.title} ref={drawerRef}>
            <AssistantPage data={data} studioName={studioLabel} onOpenEvent={openEvent} onOpenWeek={() => { setAssistantOpen(false); openWeek('receipt') }} onClose={() => setAssistantOpen(false)} />
          </aside>
        </div>}

        <Assistant data={data} state={state} canShow={stack.length === 0 && !assistantOpen && !menuOpen && dialogEvent === undefined && !show.active} named={studioName !== null} onName={handleStudioName} onAction={handleAssistantAction} onNamingResolved={() => setNamingResolved(true)} />

        {startingOfferId && (() => {
          const offer = [...state.market.slots, ...(state.market.custom_offer ? [state.market.custom_offer] : [])].find((item) => item.id === startingOfferId)
          if (!offer) return null
          return <div className="drawer-layer">
            <div className="drawer-backdrop" onClick={() => setStartingOfferId(null)} aria-hidden="true" />
            <aside className="drawer-panel" role="dialog" aria-modal="true" aria-label={panels.startWithSupervisor.kicker}>
              <div className="drawer-content"><StartWithSupervisor
                offer={offer} state={state} busy={busy}
                candidates={supervisorCandidates(state, offer)}
                onConfirm={confirmStart} onCancel={() => { setStartingOfferId(null); setStartOptions(null) }}
              /></div>
            </aside>
          </div>
        })()}

        {notice && <div className="notice-center" role="status" onClick={dismissNotice}>
          <div className="notice-center-card"><span>{notice}</span><button className="link-button" onClick={(event) => { event.stopPropagation(); dismissNotice() }}>{ui.closeTip}</button></div>
        </div>}
      </div>

      {/* Bottom row: assistant / projects / menu. Projects shrink first, then scroll. */}
      <div className="scene-bottom">
        <button className="hud-stat hud-assistant" aria-label={shell.assistant.aria} aria-expanded={assistantOpen} onClick={() => { setAssistantOpen(true); setMenuOpen(false); setStack([]) }}>
          {unhandledCount > 0 && <i className="hud-assistant-badge">{unhandledCount > 9 ? shell.assistant.page.badgeMore : unhandledCount}</i>}
          <PixelIcon name="note" size={16} />
          <span>{shell.assistant.page.title}</span>
        </button>
        {data.projects.length > 0 && <div className="hud-projects" aria-label={shell.stats.producing.aria} style={{ '--project-count': data.projects.length } as CSSProperties}>
          {data.projects.map((item) => <button key={item.id} className="hud-project" data-guide={item.id === tutorial.progress?.workId ? 'project-strip' : undefined} onClick={() => openProject(item.id)}>
            <PixelIcon name="work" size={16} />
            <strong>{item.title}</strong>
            <span>{item.completion}%</span>
          </button>)}
        </div>}
        <button className="hud-menu" aria-label={shell.menu.open} aria-expanded={menuOpen} onClick={() => { setMenuOpen((current) => !current); setAssistantOpen(false); setStack([]) }}><PixelIcon name="menu" size={16} /></button>
      </div>
      </div>
    </main>

    {dialogEvent && !show.active && <EventDialog
      event={dialogEvent}
      projectTitle={data.projects.find((item) => item.id === dialogEvent.projectId)?.title ?? ui.unknown}
      busy={busy}
      lines={(() => {
        const speaker = speakerForEvent(data.staff, data.allocations, dialogEvent.projectId)
        return speaker ? linesForEvent(dialogEvent.id, speaker) : []
      })()}
      onClose={closeEvent}
      onView={() => { if (dialogEvent.projectId) void execute(() => viewEventV4(state, dialogEvent.projectId!, dialogEvent.id)) }}
      onResolve={(optionId) => { if (dialogEvent.projectId) void execute(() => resolveEventV4(state, dialogEvent.projectId!, dialogEvent.id, optionId)) }}
    />}

    {namingResolved && tutorial.visible && tutorial.progress && <TutorialCoach
      step={tutorial.step}
      index={tutorial.progress.step}
      total={TUTORIAL_STEPS.length}
      targets={tutorial.targets}
      primary={tutorial.primary}
      onNext={tutorial.next}
      onSkip={tutorial.skip}
      onDismiss={tutorial.dismissHint}
      suggestion={openingSuggestion}
    />}

    {portraitHint && <div className="drawer-layer portrait-layer">
      <div className="drawer-backdrop" onClick={dismissPortrait} aria-hidden="true" />
      <aside className="drawer-panel drawer-portrait" role="dialog" aria-modal="true" aria-label={shell.orientation.aria} ref={portraitRef}>
        <p className="eyebrow">{shell.nav.home}</p>
        <h2>{shell.orientation.title}</h2>
        <p>{shell.orientation.body}</p>
        <button className="button primary" onClick={dismissPortrait} autoFocus>{shell.orientation.stay}</button>
      </aside>
    </div>}

    <WeekSlate active={show.active} from={slate.from} to={slate.to} />
    <WeekShowSkipLayer active={show.active} onSkip={show.skip} />
  </div>
}

/* 3 级详情归属的工作区：员工档案→公司，企划详情→业务，作品相关→作品。 */
function baseWorkspace(detail: Detail): Workspace {
  if ('staffId' in detail) return 'company'
  if ('offerId' in detail) return 'business'
  return 'work'
}
