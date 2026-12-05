import { amount, fmt, modeNames, panels, percent, pick, scaleNames, sourceNames } from '../copy'
import type { Project } from './model'
import { Bar, Panel, Stat } from './bits'
import { PixelIcon } from './PixelIcons'
import type { PixelIconName } from './PixelIcons'

export type WorkSection = 'crew' | 'production' | 'account'
export type WorkSectionLabels = Record<WorkSection, string> & { back: string }

/* 项目页：本部片概览 + 子页面入口。不放操作控件，操作都在子页面里做。 */
export function WorkHome({ project, onBack, onOpenSection, sectionLabels }: {
  project: Project
  onBack: () => void
  onOpenSection: (section: WorkSection) => void
  sectionLabels: WorkSectionLabels
}) {
  const sections: Array<{ key: WorkSection; icon: PixelIconName; note: string }> = [
    { key: 'crew', icon: 'person', note: panels.workHome.crewNote },
    { key: 'production', icon: 'work', note: panels.workHome.productionNote },
    { key: 'account', icon: 'money', note: panels.workHome.accountNote },
  ]
  return <div className="proto-screen">
    <Panel eyebrow={`${pick(scaleNames, project.scale)} · ${pick(modeNames, project.mode)} · ${pick(sourceNames, project.source)}`}
      title={project.title} marks={project.marks}
      aside={<button className="text-button" onClick={onBack}><PixelIcon name="back" size={16} />{sectionLabels.back}</button>}
      note={fmt(panels.workHome.timeline, { start: project.startWeek, deadline: project.deadlineWeek, count: project.episodeCount })}>
      <dl className="proto-stats">
        <Stat strong label={panels.workOverview.fields.completion} value={percent(project.completion)} hint={fmt(panels.workOverview.completionHint, { done: project.work.done, total: project.work.total })} />
        <Stat label={panels.workOverview.fields.episodes} value={fmt(panels.workOverview.episodesValue, { count: project.episodeCount })} hint={panels.workOverview.hints.episodes} />
        <Stat label={panels.workOverview.fields.common} value={`${project.commonWork.done} / ${project.commonWork.total} 点`} />
        <Stat label={panels.workOverview.fields.quality} value={`${project.quality} / ${project.commercialPotential}`} />
      </dl>
      <Bar value={project.completion} tone="lead" />
      <div className="work-home-sections" role="group">
        {sections.map((section) => <button type="button" key={section.key} className="work-home-section" onClick={() => onOpenSection(section.key)}>
          <span className="work-home-icon"><PixelIcon name={section.icon} size={20} /></span>
          <span className="work-home-body"><strong>{sectionLabels[section.key]}</strong><small>{section.note}</small></span>
          <PixelIcon name="next" size={16} />
        </button>)}
      </div>
      <p className="proto-footnote">{fmt(panels.workHome.footnote, { balance: amount(project.account.balance) })}</p>
    </Panel>
  </div>
}
