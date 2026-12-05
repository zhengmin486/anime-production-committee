import { useState } from 'react'
import { amount, fmt, ledgerNames, panels, pick, scaleNames, signedMoney, sourceNames, ui } from '../copy'
import type { LedgerCategory, PrototypeData } from './model'
import { Panel, Stat } from './bits'

/* part='ledger' 只看流水，part='archive' 只看片库；两头都只先摆 12/6 条，点开再看全部。 */
export function FinanceArchive({ data, part = 'all' }: { data: PrototypeData; part?: 'ledger' | 'archive' | 'all' }) {
  const [showAllEntries, setShowAllEntries] = useState(false)
  const [showAllArchive, setShowAllArchive] = useState(false)
  const [week, setWeek] = useState('all')
  const [category, setCategory] = useState('all')
  const [projectId, setProjectId] = useState('all')
  const entries = data.ledger.filter((entry) =>
    (week === 'all' || entry.week === Number(week)) &&
    (category === 'all' || entry.category === category) &&
    (projectId === 'all' || entry.projectId === projectId),
  )
  const inflow = entries.filter((entry) => entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0)
  const outflow = entries.filter((entry) => entry.amount < 0).reduce((sum, entry) => sum + entry.amount, 0)
  const projectTitles = new Map([...data.projects, ...data.history].map((project) => [project.id, project.title]))
  const titleOf = (id: string | null) => id ? projectTitles.get(id) ?? ui.unknown : ui.companyOnly
  const weeks = [...new Set(data.ledger.map((entry) => entry.week))].sort((a, b) => b - a)

  const shownEntries = showAllEntries ? entries : entries.slice(0, 6)
  const shownArchive = showAllArchive ? data.history : data.history.slice(0, 3)

  return <div id="finance-archive" className="proto-stack finance-archive">
    {part !== 'archive' && <Panel eyebrow={panels.financeFlow.kicker} title={panels.financeFlow.title} marks={['confirmed']}
      note={panels.financeFlow.note}>
      <div className="finance-filters" aria-label={panels.financeFlow.title}>
        <label>{panels.financeFlow.filters.week}<select value={week} onChange={(event) => setWeek(event.target.value)}>
          <option value="all">{panels.financeFlow.filters.allWeeks}</option>{weeks.map((item) => <option key={item} value={item}>{fmt(panels.financeFlow.values.weekOption, { week: item })}</option>)}
        </select></label>
        <label>{panels.financeFlow.filters.category}<select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">{panels.financeFlow.filters.allCategories}</option>{(Object.keys(ledgerNames) as LedgerCategory[]).map((item) => <option key={item} value={item}>{ledgerNames[item]}</option>)}
        </select></label>
        <label>{panels.financeFlow.filters.attribution}<select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
          <option value="all">{panels.financeFlow.filters.allCompany}</option>{data.projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}{data.history.map((work) => <option key={work.id} value={work.id}>{work.title}（{panels.archiveWall.values.archivedTag}）</option>)}
        </select></label>
      </div>
      <dl className="proto-stats proto-stats-tight">
        <Stat label={panels.financeFlow.summary.cash} value={amount(data.company.cash)} hint={panels.cash.hints.cash} />
        <Stat label={panels.financeFlow.summary.inflow} value={signedMoney(inflow)} />
        <Stat label={panels.financeFlow.summary.outflow} value={signedMoney(outflow)} />
        <Stat label={panels.financeFlow.summary.net} value={signedMoney(inflow + outflow)} hint={fmt(panels.financeFlow.values.count, { count: entries.length })} />
      </dl>
      <div className="proto-table-wrap"><table className="proto-table finance-table" aria-label={panels.financeFlow.title}>
        <thead><tr><th>{panels.financeFlow.table.week}</th><th>{panels.financeFlow.table.attribution}</th><th>{panels.financeFlow.table.category}</th><th>{panels.financeFlow.table.amount}</th></tr></thead>
        <tbody>{shownEntries.map((entry) => <tr key={entry.id}>
          <td>{fmt(panels.financeFlow.values.weekOption, { week: entry.week })}</td>
          <td>{titleOf(entry.projectId)}</td>
          <td><strong>{ledgerNames[entry.category]}</strong><span className="cell-sub">{entry.label}</span></td>
          <td className={entry.amount < 0 ? 'cell-behind' : 'cell-ahead'}>{signedMoney(entry.amount)}</td>
        </tr>)}</tbody>
      </table></div>
      {entries.length === 0 && <p className="proto-inline-note">{panels.financeFlow.empty}</p>}
      {entries.length > shownEntries.length && <button className="text-button" onClick={() => setShowAllEntries(true)}>{panels.financeFlow.more}</button>}
    </Panel>}

    {part !== 'ledger' && <Panel eyebrow={panels.archiveWall.kicker} title={panels.archiveWall.title} marks={['confirmed']}
      note={panels.archiveWall.note}>
      <ul className="archive-list">{shownArchive.map((work) => <li key={work.id}>
        <div className="archive-head"><h3>{work.title}</h3><span className="archive-rating">{fmt(panels.archiveWall.values.ratingTag, { value: work.rating })}</span></div>
        <p className="archive-meta">{pick(sourceNames, work.source)} · {pick(scaleNames, work.scale)} · {fmt(panels.archiveWall.values.deliveredAt, { week: work.endWeek })}</p>
        <dl className="portfolio-facts">
          <div><dt>{panels.archiveWall.fields.quality}</dt><dd>{work.quality}</dd></div>
          <div><dt>{panels.archiveWall.fields.commercial}</dt><dd>{work.commercial}</dd></div>
          <div><dt>{panels.archiveWall.fields.profit}</dt><dd className={work.profit < 0 ? 'cell-behind' : 'cell-ahead'}>{signedMoney(work.profit)}</dd></div>
        </dl>
        <p>{work.note}</p>
      </li>)}</ul>
      {data.history.length === 0 && <p className="proto-inline-note">{panels.archiveWall.empty}</p>}
      {data.history.length > shownArchive.length && <button className="text-button" onClick={() => setShowAllArchive(true)}>{panels.archiveWall.more}</button>}
    </Panel>}
  </div>
}
