import { amount, channelNames, fmt, heatNames, offerOriginNames, panels, pick, scaleNames, ui } from '../copy'
import type { PrototypeData } from './model'
import { Bar, FoldList, Panel, Stat } from './bits'
import { FinanceArchive } from './FinanceArchive'

export type CompanySelection = { kind: 'staff' | 'facility'; id: string } | null
export type CompanyFocus = 'overview' | 'opportunity' | 'relations' | 'ledger'

// 公司页只留「现金、作品摘要、机会与关系、账目」；人员、招聘、场地、产能搬去人事页。 三个 view 各占一屏，不再一次渲染全部 Panel。
export function CompanyOverview({ data, onOpen, focus }: {
  data: PrototypeData
  onOpen: (projectId: string) => void
  focus: CompanyFocus
}) {
  const { company, projects, staff, allocations, marketOffers, relationships } = data
  const allocationOf = (staffId: string) => allocations.find((item) => item.staffId === staffId)

  if (focus === 'ledger') return <div className="proto-screen"><FinanceArchive data={data} part="ledger" /></div>

  if (focus === 'opportunity' || focus === 'relations') return <div className="proto-screen">
    <Panel eyebrow={panels.opportunity.kicker} title={panels.opportunity.title} marks={['confirmed']} note={panels.opportunity.note}>
      <div className="proto-two-col">
        {focus === 'opportunity' && <ul className="offer-list">{marketOffers.map((offer) => <li key={offer.id}>
          <div className="offer-head"><strong>{offer.title}</strong><span>{pick(offerOriginNames, offer.origin)} · {pick(scaleNames, offer.scale)} · {panels.opportunity.heatPrefix}{pick(heatNames, offer.heat)}</span></div>
          <p className="offer-meta">{amount(offer.budget)} · {fmt(ui.units.week, { count: offer.durationWeeks })} · {panels.opportunity.fields.gate} {offer.minReputation}{offer.blockedBy ? ` · ${fmt(panels.opportunity.blockedNote, { reason: offer.blockedBy })}` : ''}</p>
        </li>)}</ul>}
        {focus === 'relations' && <ul className="relation-list"><FoldList initial={3}>{relationships.map((item) => <li key={item.id}>
          <div className="relation-head"><strong>{item.name}</strong><span>{item.kind === 'studio' ? panels.relationships.values.studio : pick(channelNames, item.kind)}</span></div>
          <Bar value={item.strength} tone={item.strength >= 60 ? 'lead' : 'neutral'} />
        </li>)}</FoldList></ul>}
      </div>
    </Panel>
  </div>

  return <div className="proto-screen">
    <Panel eyebrow={panels.cash.kicker} title={panels.cash.title} marks={['confirmed']}
      aside={<p className="proto-week">{ui.units.weekHead} <strong>{company.week}</strong> {fmt(ui.units.weekTail, { total: company.totalWeeks })}</p>}
      note={company.headline}>
      <dl className="proto-stats">
        <Stat strong label={panels.cash.fields.cash} value={amount(company.cash)} />
        <Stat label={panels.cash.fields.committed} value={company.committedNextWeek === null ? panels.cash.hints.committedPending : amount(company.committedNextWeek)}
          hint={company.cashDrivers.length > 0 ? fmt(panels.cash.hints.committed, { drivers: company.cashDrivers.join('、') }) : undefined} />
        <Stat label={panels.cash.fields.runway} value={company.runwayBand === null ? panels.cash.hints.runwayPending : pick(panels.cash.values.runwayBand, company.runwayBand)} />
        <Stat label={panels.cash.fields.reputation} value={String(company.reputation)} />
      </dl>
    </Panel>

    <Panel eyebrow={panels.portfolio.kicker} title={panels.portfolio.title} marks={['confirmed']} note={panels.portfolio.note}>
      {projects.length === 0 && <p className="proto-inline-note">{panels.portfolio.empty}</p>}
      <ul className="project-summary">{projects.map((project) => {
        const completion = project.completion
        const people = staff.filter((person) => allocationOf(person.id)?.projectId === project.id)
        return <li key={project.id}>
          <button type="button" className="project-summary-row" onClick={() => onOpen(project.id)}>
            <span className="project-summary-id"><strong>{project.title}</strong><small>{pick(scaleNames, project.scale)} · {fmt(panels.portfolio.stageNote, { count: project.episodeCount })}</small></span>
            <span className="project-summary-meter"><Bar value={completion} tone="lead" /><b>{completion}%</b></span>
            <span className="project-summary-people">{fmt(ui.units.people, { count: people.length })}</span>
          </button>
        </li>
      })}</ul>
    </Panel>
  </div>
}
