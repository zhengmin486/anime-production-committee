import { amount, channelNames, fmt, panels, pick, scaleNames, ui } from '../copy'
import type { PrototypeData } from './model'
import { Bar, FoldList, Panel, Stat } from './bits'
import { FinanceArchive } from './FinanceArchive'
import { MarketArchive } from './MarketBusiness'
import { FacilityPanel } from './FacilityPanel'
import type { V4GameState } from './v4Types'

export type CompanySelection = { kind: 'staff' | 'facility'; id: string } | null
export type CompanyFocus = 'overview' | 'relations' | 'facilities' | 'archive' | 'ledger'

/* 公司页：概览、长期关系、场地、历史片库、账目。各 view 一屏。 */
export function CompanyOverview({ data, state, busy, execute, onOpen, onOpenRecord, selection, onSelect, focus }: {
  data: PrototypeData
  state: V4GameState
  busy: boolean
  execute: (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>
  onOpen: (projectId: string) => void
  onOpenRecord: (id: string) => void
  selection: CompanySelection
  onSelect: (selection: CompanySelection) => void
  focus: CompanyFocus
}) {
  const { company, projects, staff, allocations, relationships } = data
  const allocationOf = (staffId: string) => allocations.find((item) => item.staffId === staffId)

  if (focus === 'ledger') return <div className="proto-screen"><FinanceArchive data={data} part="ledger" /></div>
  if (focus === 'archive') return <MarketArchive data={data} onOpenRecord={onOpenRecord} />
  if (focus === 'facilities') return <FacilityPanel data={data} state={state} busy={busy} execute={execute} selection={selection} onSelect={onSelect} />

  if (focus === 'relations') return <div className="proto-screen">
    <Panel eyebrow={panels.relationships.kicker} title={panels.relationships.title} marks={['confirmed']} note={panels.relationships.note}>
      <ul className="relation-list"><FoldList initial={3}>{relationships.map((item) => <li key={item.id}>
        <div className="relation-head"><strong>{item.name}</strong><span>{item.kind === 'studio' ? panels.relationships.values.studio : pick(channelNames, item.kind)}</span></div>
        <Bar value={item.strength} tone={item.strength >= 60 ? 'lead' : 'neutral'} />
      </li>)}</FoldList></ul>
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
