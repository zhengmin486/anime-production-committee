/* Level-3 detail pages (plan §3): offer detail and delivered-work record live here.
   Staff profile reuses StaffProfile; episode pipeline reuses WorkDetail's pipeline view.
   These two only render and emit actions; back/breadcrumbs are handled by the outer card shell. */
import { amount, buttons, fmt, heatNames, modeNames, offerOriginNames, panels, pick, scaleNames, signedMoney, sourceNames, ui } from '../copy'
import type { MarketOffer, WorkRecord } from './model'
import { Bar, Panel, Stat } from './bits'

/* 企划详情：从企划市场点进来。立项动作由外层持有当前 state 执行，成功后跨分支直达新片排班。 */
export function OfferDetail({ offer, busy, onStarted }: {
  offer: MarketOffer
  busy: boolean
  onStarted: () => void
}) {
  const blocked = offer.blockedBy != null
  const depositRate = offer.offerSourceType === 'ip_visit' ? 100 : 50
  const depositPreview = Math.floor((offer.depositBasis ?? 0) * depositRate / 1000)
  return <div className="proto-screen">
    <Panel eyebrow={`${pick(offerOriginNames, offer.origin)} · ${pick(sourceNames, offer.source)}`} title={offer.title}
      note={fmt(panels.opportunity.values.detailAria, { title: offer.title })}>
      <p>{offer.hook}</p>
      <dl className="portfolio-facts">
        <div><dt>{panels.opportunity.fields.budget}</dt><dd>{amount(offer.budget)}</dd></div>
        <div><dt>{panels.opportunity.fields.workload}</dt><dd>{fmt(panels.opportunity.values.workload, { total: offer.totalWork, own: offer.nonOutsourceableWork })}</dd></div>
        <div><dt>{panels.opportunity.fields.targetQuality}</dt><dd>{offer.targetQuality}</dd></div>
        <div><dt>{panels.opportunity.fields.duration}</dt><dd>{fmt(panels.cash.values.runWeeks, { count: offer.durationWeeks })}</dd></div>
        <div><dt>{panels.opportunity.fields.scale}</dt><dd>{pick(scaleNames, offer.scale)}</dd></div>
        <div><dt>{panels.opportunity.fields.heat}</dt><dd>{pick(heatNames, offer.heat)}</dd></div>
        <div><dt>{panels.opportunity.fields.gate}</dt><dd>{offer.minReputation}</dd></div>
        <div><dt>{panels.opportunity.fields.expires}</dt><dd>{offer.expiresWeek == null ? ui.unknown : fmt(panels.recruit.expiresNote, { week: offer.expiresWeek })}</dd></div>
        <div><dt>{panels.opportunity.fields.state}</dt><dd>{blocked ? fmt(panels.opportunity.blockedNote, { reason: offer.blockedBy ?? '' }) : panels.opportunity.values.canReview}</dd></div>
        <div><dt>{panels.opportunity.fields.lock}</dt><dd>{pick(modeNames, offer.allowedModes[0] ?? 'contract')}</dd></div>
      </dl>
      <div className="closing-actions">
        <button className="button primary" data-guide="offer-start" disabled={busy || blocked} onClick={onStarted}>{buttons.startWork}</button>
        <span>{fmt(panels.opportunity.values.depositEstimate, { amount: amount(depositPreview) })}</span>
      </div>
      <p className="proto-footnote">{panels.opportunity.footnotes.lock}</p>
    </Panel>
  </div>
}

/* 已交付作品档案：从历史片库点进来，只看这一部的成绩与复盘。 */
export function WorkRecordDetail({ work }: { work: WorkRecord }) {
  return <div className="proto-screen" data-guide="work-record">
    <Panel eyebrow={`${pick(sourceNames, work.source)} · ${pick(scaleNames, work.scale)}`} title={work.title}
      marks={['confirmed']} note={fmt(panels.archiveWall.values.deliveredAt, { week: work.endWeek })}>
      <dl className="proto-stats proto-stats-tight">
        <Stat strong label={panels.archiveWall.fields.rating} value={fmt(panels.archiveWall.values.ratingTag, { value: work.rating })} />
        <Stat label={panels.archiveWall.fields.quality} value={String(work.quality)} />
        <Stat label={panels.archiveWall.fields.commercial} value={amount(work.commercial)} />
        <Stat label={panels.archiveWall.fields.profit} value={signedMoney(work.profit)} />
      </dl>
      <Bar value={work.quality} tone={work.quality >= 60 ? 'lead' : 'neutral'} />
      <p>{work.note}</p>
    </Panel>
  </div>
}
