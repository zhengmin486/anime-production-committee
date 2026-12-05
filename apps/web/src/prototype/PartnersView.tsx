/* Partners view (plan §11 B3-3): third view of the business workspace.
   Read-only, sourced from real play. Decisions stay in offer detail's committee funding. */
import { channelNames, fmt, panels, pick } from '../copy'
import type { PrototypeData } from './model'
import { Bar, FoldList, Panel } from './bits'

export function PartnersView({ data }: { data: PrototypeData }) {
  return <div className="proto-screen">
    <Panel eyebrow={panels.relationships.kicker} title={panels.relationships.title} marks={['confirmed']}
      note={panels.relationships.note}>
      {data.relationships.length === 0
        ? <p className="proto-inline-note">{panels.relationships.empty}</p>
        : <ul className="relation-list"><FoldList initial={2}>{data.relationships.map((item) => <li key={item.id}>
            <div className="relation-head"><strong>{item.name}</strong>
              <span>{item.kind === 'studio' ? panels.relationships.values.studio : pick(channelNames, item.kind)} · {fmt(panels.relationships.values.since, { week: item.since })}</span></div>
            <Bar value={item.strength} tone={item.strength >= 60 ? 'lead' : 'neutral'} />
            <p>{item.note}</p>
            {item.lastProject && <p className="relation-last">{fmt(panels.relationships.values.lastProject, { title: item.lastProject })}</p>}
          </li>)}</FoldList></ul>}
    </Panel>
  </div>
}
