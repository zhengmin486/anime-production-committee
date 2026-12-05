import { amount, fmt, modeNames, panels, pick, scaleNames, sourceNames } from '../copy'
import type { Project } from './model'
import { Bar, Panel, Stat } from './bits'

/* 作品页顶层：只列在制项目与一眼看懂的数字，不做任何操作。点卡片进项目页。 */
export function WorkList({ projects, onOpen }: {
  projects: Project[]
  onOpen: (id: string) => void
}) {
  return <div className="proto-screen">
    <Panel eyebrow={panels.workList.kicker} title={panels.workList.title} marks={['confirmed']} note={panels.workList.note}>
      {projects.length === 0
        ? <p className="proto-inline-note">{panels.workList.empty}</p>
        : <ul className="work-list">{projects.map((project) => <li key={project.id}>
          <button type="button" className="work-list-card" onClick={() => onOpen(project.id)} aria-label={`${panels.workList.open} ${project.title}`}>
            <span className="work-list-head">
              <strong>{project.title}</strong>
              <span className="chip">{pick(scaleNames, project.scale)} · {pick(modeNames, project.mode)}</span>
            </span>
            <span className="work-list-origin">{pick(sourceNames, project.source)} · {fmt(panels.workList.weeks, { start: project.startWeek, deadline: project.deadlineWeek })}</span>
            <dl className="proto-stats proto-stats-tight">
              <Stat label={panels.workList.fields.completion} value={`${project.completion}%`} />
              <Stat label={panels.workList.fields.episodes} value={fmt(panels.workList.episodeValue, { count: project.episodeCount })} />
              <Stat label={panels.workList.fields.quality} value={String(project.quality)} />
              <Stat label={panels.workList.fields.balance} value={amount(project.account.balance)} />
            </dl>
            <Bar value={project.completion} tone="lead" />
            <span className="work-list-open">{panels.workList.open}</span>
          </button>
        </li>)}</ul>}
    </Panel>
  </div>
}
