import { useEffect, useState } from 'react'
import { amount, buttons, channelNames, fmt, genreNames, modeNames, offerOriginNames, panels, pick, releaseStatusNames, roleNames, scaleNames, signedMoney, sourceNames, ui } from '../copy'
import type { Mode, PrototypeData, Scale, StartOptions } from './model'
import { Bar, Panel, Stat } from './bits'
import { FinanceArchive } from './FinanceArchive'
import type { V4GameState } from './v4Types'
import { createCustomOfferV4, lockOfferV4, proposalActionV4, reviewStaffProposalV4 } from '../services/gameV4'

type Execute = (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>

// view='market' 只看在售企划；view='draft' 才画原创草稿与两类提案，避免一页堆四块。
export function MarketOffers({ data, state, selectedId, onSelect, busy, execute, onOpenDetail, onNeedSupervisor, view = 'market' }: {
  data: PrototypeData
  state: V4GameState
  selectedId: string
  onSelect: (id: string) => void
  busy: boolean
  execute: Execute
  onOpenDetail: (id: string) => void
  onNeedSupervisor?: (offerId: string, options: StartOptions) => void
  view?: 'market' | 'draft'
}) {
  const selected = data.marketOffers.find((offer) => offer.id === selectedId) ?? data.marketOffers[0]
  /* 默认走直接接单：委员会参数要选份额与伙伴，等玩家主动点进来再展开。 */
  const preferredMode = (offer?: { allowedModes: Mode[] }) => offer?.allowedModes.includes('contract') ? 'contract' : offer?.allowedModes[0] ?? 'contract'
  const [mode, setMode] = useState<Mode>(preferredMode(selected))
  const [percent, setPercent] = useState(10)
  const [partners, setPartners] = useState<string[]>([])
  const [name, setName] = useState('')
  const [source, setSource] = useState<'original' | 'manga' | 'light_novel' | 'game'>('original')
  const [scale, setScale] = useState<Scale>('tv')
  const [style, setStyle] = useState<'normal' | 'meme' | 'ai'>('normal')
  const staffProposal = data.staffProposal

  useEffect(() => {
    if (!selected) return
    setMode(preferredMode(selected))
    setPartners([])
    setPercent(10)
  }, [selected?.id])

  useEffect(() => {
    if (!staffProposal) return
    setProposalScale(staffProposal.scale === 'movie' ? 'tv' : staffProposal.scale)
  }, [staffProposal?.id])

  const start = () => selected ? (onNeedSupervisor ? onNeedSupervisor(selected.id, { mode, percent: mode === 'committee' ? percent : 0, partners: mode === 'committee' ? partners : [] }) : undefined) : undefined
  const lock = () => selected ? execute(() => lockOfferV4(state, selected.id)) : Promise.resolve(false)
  const closed = state.company.status !== 'running'
  // 采纳会占原创草稿槽；槽被占、公司收摊、提案过期，三种情况各自说清。
  const proposalBlocked = closed ? panels.staffProposal.blockedEnded
    : state.market.custom_offer !== null ? panels.staffProposal.blockedDraft
    : staffProposal !== null && state.company.week >= staffProposal.expiresWeek ? panels.staffProposal.expired
    : null
  const blocked = selected?.blockedBy != null
  const draftUnavailable = selected?.origin === 'self_original' && selected.allowedModes.includes('committee') && selected.committeeCandidates.length === 0
  const proposal = state.market.proposal
  const [proposalScale, setProposalScale] = useState<Scale>('tv')
  const depositRate = selected?.offerSourceType === 'ip_visit' ? 100 : 50
  const depositPreview = Math.floor((selected?.depositBasis ?? 0) * depositRate / 1000)
  const lockActive = selected?.lockedUntil != null && state.company.week < selected.lockedUntil
  const lockUnavailable = !selected || selected.origin === 'self_original' || selected.lockUsed === true || state.company.week >= (selected.expiresWeek ?? Number.POSITIVE_INFINITY)

  return <div className="proto-screen">
    {view === 'market' && <Panel eyebrow={panels.marketSlots.kicker} title={panels.marketSlots.title} marks={['confirmed']}
      note={`${panels.marketSlots.note}${panels.marketSlots.noteRules}${panels.opportunity.footnotes.lock}`}>
      <div className="market-offer-workspace">
        <div className="market-offer-selector" role="group" aria-label={panels.opportunity.values.listAria} data-guide="offer-list">
          {data.marketOffers.map((offer) => <button key={offer.id} className={offer.id === selected?.id ? 'is-active' : ''} aria-pressed={offer.id === selected?.id} onClick={() => onSelect(offer.id)}>
            <span><strong>{offer.title}</strong><small>{pick(offerOriginNames, offer.origin)} · {pick(scaleNames, offer.scale)}</small></span>
            <b>{amount(offer.budget)}</b>
          </button>)}
          {data.marketOffers.length === 0 && <p className="proto-inline-note">{panels.marketSlots.empty}</p>}
        </div>
        {selected && <article className="market-offer-detail" aria-live="polite" aria-label={fmt(panels.opportunity.values.detailAria, { title: selected.title })}>
          <p className="eyebrow">{pick(offerOriginNames, selected.origin)} · {pick(sourceNames, selected.source)}</p>
          <div className="offer-detail-head"><h3>{selected.title}</h3><button className="link-button offer-detail-link" onClick={() => onOpenDetail(selected.id)}>{buttons.reviewOffer}</button></div>
          <p>{selected.hook}</p>
          <dl className="portfolio-facts">
            <div><dt>{panels.opportunity.fields.budget}</dt><dd>{amount(selected.budget)}</dd></div>
            <div><dt>{panels.opportunity.fields.workload}</dt><dd>{fmt(panels.opportunity.values.workload, { total: selected.totalWork, own: selected.nonOutsourceableWork })}</dd></div>
            <div><dt>{panels.opportunity.fields.targetQuality}</dt><dd>{selected.targetQuality}</dd></div>
            <div><dt>{panels.opportunity.fields.duration}</dt><dd>{fmt(panels.cash.values.runWeeks, { count: selected.durationWeeks })}</dd></div>

            <div><dt>{panels.opportunity.fields.gate}</dt><dd>{selected.minReputation}</dd></div>
            <div><dt>{panels.opportunity.fields.state}</dt><dd>{selected.blockedBy ?? panels.opportunity.values.canReview}</dd></div>
            <div><dt>{panels.opportunity.fields.expires}</dt><dd>{selected.expiresWeek == null ? ui.unknown : fmt(panels.recruit.expiresNote, { week: selected.expiresWeek })}</dd></div>
            <div><dt>{panels.opportunity.fields.lock}</dt><dd>{lockActive ? fmt(panels.opportunity.values.lockedTo, { week: selected.lockedUntil ?? 0 }) : selected.lockUsed ? panels.opportunity.values.lockUsed : fmt(panels.opportunity.values.depositEstimate, { amount: amount(depositPreview) })}</dd></div>
          </dl>
          <div className="filter-chips" role="group" aria-label={panels.opportunity.values.mode}>
            {selected.allowedModes.map((item) => <button key={item} className={mode === item ? 'is-active' : ''} aria-pressed={mode === item} onClick={() => { setMode(item); setPartners([]) }}>{pick(modeNames, item)}</button>)}
          </div>
          {mode === 'committee' && <div className="closing-preview">
            <h3 className="sub-heading">{panels.opportunity.values.committeeParams}</h3>
            <label>{panels.opportunity.values.companyShare}<select value={percent} onChange={(event) => setPercent(Number(event.target.value))} disabled={busy || closed}>{[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((value) => <option key={value} value={value}>{value}%</option>)}</select></label>
            <p>{fmt(panels.opportunity.values.committeeBase, { amount: amount(Math.round(selected.budget * 2 * percent / 100)) })}</p>
            <fieldset disabled={busy || closed}><legend>{panels.opportunity.values.needPartner}</legend>{selected.committeeCandidates.map((id) => {
              const partner = state.partners.find((item) => item.id === id)
              return <label key={id}><input type="checkbox" checked={partners.includes(id)} onChange={(event) => setPartners((current) => event.target.checked ? [...current, id] : current.filter((item) => item !== id))} />{partner?.name ?? ui.unknown} · {partner?.channels.map((channel) => pick(channelNames, channel)).join('/')}</label>
            })}</fieldset>
          </div>}
          <div className="closing-actions">
            <button className="button secondary" disabled={busy || closed || lockUnavailable || state.events.pending.length > 0} onClick={lock}>{busy ? ui.coreBusy : lockActive ? buttons.locked : buttons.lockOffer}</button>
            <button className="button primary" data-guide="offer-start" disabled={busy || closed || blocked || draftUnavailable || (mode === 'committee' && partners.length === 0)} onClick={start}>{busy ? ui.coreBusy : buttons.startWork}</button>
          </div>
          <p className="disabled-reason">{closed ? panels.opportunity.blocked.closed : state.events.pending.length > 0 ? panels.opportunity.blocked.events : lockUnavailable ? panels.opportunity.blocked.lockUnavailable : blocked ? fmt(panels.opportunity.blockedNote, { reason: selected.blockedBy ?? '' }) : draftUnavailable ? panels.opportunity.blocked.draftCommittee : mode === 'committee' && partners.length === 0 ? panels.opportunity.blocked.needPartner : panels.opportunity.blocked.coreCheck}</p>
        </article>}
      </div>
    </Panel>}

    {view === 'draft' && <Panel eyebrow={panels.originalDraft.kicker} title={panels.originalDraft.title} marks={['confirmed', 'pending']}
      note={panels.originalDraft.note}>
      <div className="closing-preview">
        <label>{panels.originalDraft.fields.name}<input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} /></label>
        <label>{panels.originalDraft.fields.source}<select value={source} onChange={(event) => setSource(event.target.value as typeof source)}>{(['original', 'manga', 'light_novel', 'game'] as const).map((item) => <option key={item} value={item}>{pick(sourceNames, item)}</option>)}</select></label>
        <label>{panels.originalDraft.fields.scale}<select value={scale} onChange={(event) => setScale(event.target.value as Scale)}>{(['short', 'ova', 'tv', 'movie'] as const).map((item) => <option key={item} value={item}>{pick(scaleNames, item)}</option>)}</select></label>
        <label>{panels.originalDraft.fields.style}<select value={style} onChange={(event) => setStyle(event.target.value as typeof style)}><option value="normal">{panels.originalDraft.values.normal}</option><option value="meme">{panels.originalDraft.values.meme}</option><option value="ai">{panels.originalDraft.values.ai}</option></select></label>
        <button className="button secondary" disabled={busy || closed || !name.trim() || state.market.custom_offer !== null} onClick={() => execute(() => createCustomOfferV4(state, name.trim(), source, scale, style))}>{buttons.createDraft}</button>
        {state.market.custom_offer && <p>{fmt(panels.originalDraft.exists, { name: state.market.custom_offer.name })}</p>}
      </div>
    </Panel>}

    {view === 'draft' && staffProposal && <Panel eyebrow={panels.staffProposal.kicker} title={staffProposal.name} marks={['proposal']}
      note={panels.staffProposal.note}>
      <dl className="portfolio-facts">
        <div><dt>{panels.staffProposal.proposer}</dt><dd>{staffProposal.proposerRole ? `${staffProposal.proposerName} · ${pick(roleNames, staffProposal.proposerRole, staffProposal.proposerRole)}` : staffProposal.proposerName}</dd></div>
        <div><dt>{panels.staffProposal.scaleField}</dt><dd>{pick(scaleNames, staffProposal.scale)}</dd></div>
        <div><dt>{panels.staffProposal.genreField}</dt><dd>{pick(genreNames, staffProposal.genre)}</dd></div>
        <div><dt>{panels.staffProposal.expires}</dt><dd>{fmt(panels.staffProposal.expires, { week: staffProposal.expiresWeek })}</dd></div>
      </dl>
      <p>{staffProposal.logline}</p>
      <div className="closing-preview">
        <label>{panels.staffProposal.scaleField}<select value={proposalScale} disabled={busy || closed} onChange={(event) => setProposalScale(event.target.value as Scale)}>{(['short', 'ova', 'tv'] as const).map((item) => <option key={item} value={item}>{pick(scaleNames, item)}</option>)}</select></label>
        <p className="proto-footnote">{panels.staffProposal.scaleNote}</p>
      </div>
      <div className="closing-actions">
        <button className="button primary" disabled={busy || proposalBlocked !== null} onClick={() => execute(() => reviewStaffProposalV4(state, proposalScale === staffProposal.scale ? 'adopt' : 'modify', proposalScale === staffProposal.scale ? {} : { scale: proposalScale }))}>{proposalScale === staffProposal.scale ? panels.staffProposal.adopt : panels.staffProposal.modify}</button>
        <button className="button secondary" disabled={busy || closed} onClick={() => execute(() => reviewStaffProposalV4(state, 'reject'))}>{panels.staffProposal.reject}</button>
      </div>
      {proposalBlocked && <p className="disabled-reason">{proposalBlocked}</p>}
    </Panel>}

    {view === 'draft' && proposal && <Panel eyebrow={panels.proposal.kicker} title={proposal.name} marks={['proposal']}
      note={panels.proposal.note}>
      <button className="button primary" disabled={busy || closed || state.market.custom_offer !== null} onClick={() => execute(() => proposalActionV4('adopt_proposal', state))}>{panels.proposal.adopt}</button>
      <button className="button secondary" disabled={busy || closed} onClick={() => execute(() => proposalActionV4('reject_proposal', state))}>{panels.proposal.reject}</button>
    </Panel>}

  </div>
}

// 发行与业绩：两个面板合并成一个视图的上、下两段，共用一次打开。
export function ReleaseStatus({ data, onOpen, part = 'release' }: { data: PrototypeData; onOpen: (projectId: string) => void; part?: 'release' | 'library' }) {
  const [filter, setFilter] = useState<'all' | 'producing' | 'delivered'>('all')
  const archived = new Set(data.history.map((work) => work.id))
  const projects = filter === 'delivered' ? [] : data.projects.filter((project) => !archived.has(project.id))
  const history = filter === 'producing' ? [] : data.history
  const historyProfit = data.history.reduce((sum, work) => sum + work.profit, 0)
  const ledgerInflow = data.ledger.filter((entry) => entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0)
  const ledgerOutflow = data.ledger.filter((entry) => entry.amount < 0).reduce((sum, entry) => sum + entry.amount, 0)
  return <div className="proto-screen">
    {part === 'release' && <Panel eyebrow={panels.release.kicker} title={panels.release.title} marks={['confirmed']}
      note={panels.release.note}>
      <div className="filter-chips" role="group" aria-label={panels.release.kicker}>
        {([['all', panels.release.filters.all], ['producing', panels.release.filters.producing], ['delivered', panels.release.filters.delivered]] as const).map(([value, label]) => <button key={value} className={filter === value ? 'is-active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
      </div>
      {/* 业绩数字和片子卡片同一屏：进账、声望、累计利润不用再翻一页。 */}
      <section className="release-perf" aria-label={panels.performance.title}>
        <dl className="proto-stats proto-stats-tight">
          <Stat strong label={panels.performance.fields.cash} value={amount(data.company.cash)} hint={panels.performance.values.singlePool} />
          <Stat label={panels.performance.fields.reputation} value={String(data.company.reputation)} hint={panels.performance.values.fromOps} />
          <Stat label={panels.performance.fields.profit} value={signedMoney(historyProfit)} hint={fmt(panels.performance.values.works, { count: data.history.length })} />
          <Stat label={panels.performance.fields.in} value={signedMoney(ledgerInflow)} />
          <Stat label={panels.performance.fields.out} value={signedMoney(ledgerOutflow)} />
        </dl>
      </section>
      <div className="portfolio-grid">{projects.map((project) => {
        const completion = project.completion
        return <article className="portfolio-card" key={project.id}>
          <p className="eyebrow">{pick(scaleNames, project.scale)} · {pick(modeNames, project.mode)}</p>
          <h3>{project.title}</h3>
          <span className="chip">{pick(releaseStatusNames, project.status)}</span>
          <Bar value={completion} tone="neutral" />
          <dl className="portfolio-facts">
            <div><dt>{panels.portfolio.fields.completion}</dt><dd>{completion}%</dd></div>
            <div><dt>{panels.release.fields.delivery}</dt><dd>{fmt(panels.release.values.unit, { count: project.episodeCount })}</dd></div>
            <div><dt>{panels.release.fields.deadline}</dt><dd>{fmt(panels.portfolio.deadlineNote, { week: project.deadlineWeek })}</dd></div>
            <div><dt>{panels.release.fields.commercial}</dt><dd>{project.account.projectedCommercial}</dd></div>
          </dl>
          <button className="button secondary" onClick={() => onOpen(project.id)}>{buttons.openWork}</button>
        </article>
      })}{history.map((work) => <article className="portfolio-card" key={work.id}>
        <p className="eyebrow">{pick(sourceNames, work.source)} · {pick(scaleNames, work.scale)}</p>
        <h3>{work.title}</h3><span className="chip">{panels.archiveWall.values.archivedTag} · {fmt(panels.archiveWall.values.ratingTag, { value: work.rating })}</span>
        <Bar value={work.quality} tone="lead" />
        <dl className="portfolio-facts">
          <div><dt>{panels.release.fields.quality}</dt><dd>{work.quality}</dd></div>
          <div><dt>{panels.release.fields.revenue}</dt><dd>{amount(work.commercial)}</dd></div>
          <div><dt>{panels.release.fields.profit}</dt><dd className={work.profit < 0 ? 'cell-behind' : 'cell-ahead'}>{signedMoney(work.profit)}</dd></div>
          <div><dt>{panels.release.fields.delivered}</dt><dd>{fmt(panels.archiveWall.values.deliveredAt, { week: work.endWeek })}</dd></div>
        </dl><p>{work.note}</p>
      </article>)}</div>
      {projects.length + history.length === 0 && <p className="proto-inline-note">{panels.release.empty}</p>}
    </Panel>}


    {part === 'library' && <Panel eyebrow={panels.audience.kicker} title={panels.audience.title} marks={['confirmed']}
      note={panels.audience.note}>
      {data.history.length === 0 && <p className="proto-inline-note">{panels.audience.empty}</p>}
      <ul className="archive-list">{data.history.map((work) => <li key={work.id}>
        <div className="archive-head"><h3>{work.title}</h3><span className="archive-rating">{fmt(panels.archiveWall.values.ratingTag, { value: work.rating })}</span></div>
        <p className="archive-meta">{pick(scaleNames, work.scale)} · {fmt(panels.archiveWall.values.deliveredAt, { week: work.endWeek })}</p>
        <dl className="portfolio-facts">
          <div><dt>{panels.archiveWall.fields.quality}</dt><dd>{work.quality}</dd></div>
          <div><dt>{panels.archiveWall.fields.commercial}</dt><dd>{work.commercial}</dd></div>
        </dl>
        <p>{work.note}</p>
      </li>)}</ul>
    </Panel>}
  </div>
}

export function MarketArchive({ data, onOpenRecord }: { data: PrototypeData; onOpenRecord: (id: string) => void }) {
  return <div className="proto-screen">
    <Panel eyebrow={panels.archiveWall.kicker} title={panels.archiveWall.title} marks={['confirmed']}
      note={panels.archiveWall.note}>
      {data.history.length === 0 && <p className="proto-inline-note">{panels.archiveWall.empty}</p>}
      <ul className="archive-list">{data.history.map((work) => <li key={work.id}>
        <div className="archive-head"><h3><button className="link-button" onClick={() => onOpenRecord(work.id)}>{work.title}</button></h3><span className="archive-rating">{fmt(panels.archiveWall.values.ratingTag, { value: work.rating })}</span></div>
        <p className="archive-meta">{pick(sourceNames, work.source)} · {pick(scaleNames, work.scale)} · {fmt(panels.archiveWall.values.deliveredAt, { week: work.endWeek })}</p>
        <dl className="portfolio-facts">
          <div><dt>{panels.archiveWall.fields.quality}</dt><dd>{work.quality}</dd></div>
          <div><dt>{panels.archiveWall.fields.commercial}</dt><dd>{work.commercial}</dd></div>
          <div><dt>{panels.archiveWall.fields.profit}</dt><dd className={work.profit < 0 ? 'cell-behind' : 'cell-ahead'}>{signedMoney(work.profit)}</dd></div>
        </dl>
        <p>{work.note}</p>
      </li>)}</ul>
    </Panel>
  </div>
}

export function MarketPerformance({ data }: { data: PrototypeData }) {
  const historyProfit = data.history.reduce((sum, work) => sum + work.profit, 0)
  const ledgerInflow = data.ledger.filter((entry) => entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0)
  const ledgerOutflow = data.ledger.filter((entry) => entry.amount < 0).reduce((sum, entry) => sum + entry.amount, 0)

  return <div className="proto-screen">
    <Panel eyebrow={panels.performance.kicker} title={panels.performance.title} marks={['confirmed']}
      note={panels.performance.note}>
      <dl className="proto-stats proto-stats-tight">
        <Stat strong label={panels.performance.fields.cash} value={amount(data.company.cash)} hint={panels.performance.values.singlePool} />
        <Stat label={panels.performance.fields.reputation} value={String(data.company.reputation)} hint={panels.performance.values.fromOps} />
        <Stat label={panels.performance.fields.profit} value={signedMoney(historyProfit)} hint={fmt(panels.performance.values.works, { count: data.history.length })} />
        <Stat label={panels.performance.fields.in} value={signedMoney(ledgerInflow)} />
        <Stat label={panels.performance.fields.out} value={signedMoney(ledgerOutflow)} />
      </dl>
    </Panel>
    <FinanceArchive data={data} />
  </div>
}
