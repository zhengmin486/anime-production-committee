import { EPISODE_STAGES } from './model'
import type { EpisodeStage, Project } from './model'
import { episodeStageShortNames, fmt, pick, shell } from '../copy'

// 香盘表：横轴六道工序、纵轴各话。只看后端已经算好的完成百分比，
// 这里不做产能或质量推算；「快撞死线」只是把剩余周数和 100% 未达成并列展示。
export function EpisodeGantt({ project, currentWeek, activeEpisode, onSelect }: {
  project: Project
  currentWeek: number
  activeEpisode: number
  onSelect: (index: number) => void
}) {
  const weeksLeft = project.deadlineWeek - currentWeek
  const tight = weeksLeft <= 4
  return <div className="episode-gantt" role="table" aria-label={shell.studio.ganttAria}>
    <div className="gantt-row gantt-head" role="row">
      <span role="columnheader">{shell.studio.ganttEpisode}</span>
      {EPISODE_STAGES.map((stage) => <span key={stage} role="columnheader">{pick(episodeStageShortNames, stage)}</span>)}
    </div>
    {project.episodes.map((episode) => {
      const active = episode.index === activeEpisode
      return <div key={episode.index} className={`gantt-row${active ? ' is-active' : ''}`} role="row">
        <button
          className="gantt-ep"
          aria-pressed={active}
          aria-label={fmt(shell.studio.ganttPick, { no: episode.index })}
          onClick={() => onSelect(episode.index)}
        >{fmt(shell.studio.episodeChip, { no: episode.index })}</button>
        {EPISODE_STAGES.map((stage: EpisodeStage) => {
          const percent = episode.stages[stage]?.percent ?? 0
          const state = percent >= 100 ? 'done' : percent > 0 ? 'doing' : 'idle'
          const risk = tight && state !== 'done'
          return <span
            key={stage}
            role="cell"
            className={`gantt-cell state-${state}${risk ? ' is-risk' : ''}`}
            title={`${pick(episodeStageShortNames, stage)} ${percent}%`}
          >{percent > 0 ? percent : ''}</span>
        })}
      </div>
    })}
  </div>
}
