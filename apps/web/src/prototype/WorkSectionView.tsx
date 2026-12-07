import { WorkDetail } from './WorkDetail'
import type { WorkFocus } from './WorkDetail'
import type { Project, PrototypeData } from './model'
import type { V4GameState } from './v4Types'
import type { WorkSection } from './WorkHome'

/* 骨架桥接：子页面先复用 WorkDetail 的分页渲染，后续逐页替换为独立页面。
   crew → resources（人员/临时工/外包原型）、production → episodes、account → account。 */
const focusOf: Record<WorkSection, WorkFocus> = {
  crew: 'resources',
  production: 'episodes',
  account: 'account',
}

export function WorkSectionView({ project, section, data, state, busy, execute, onBack, episodeIndex, onEpisodeChange }: {
  project: Project
  section: WorkSection
  data: PrototypeData
  state: V4GameState
  busy: boolean
  execute: (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>
  onBack: () => void
  episodeIndex: number
  onEpisodeChange: (index: number) => void
}) {
  return <WorkDetail
    project={project} data={data} state={state} busy={busy} execute={execute}
    onBack={onBack} focus={focusOf[section]}
    episodeIndex={episodeIndex} onEpisodeChange={onEpisodeChange}
  />
}
