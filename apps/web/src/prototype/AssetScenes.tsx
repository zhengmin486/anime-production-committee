
import { fmt, panels, percent as pct, shell, ui } from '../copy'
import { PlaceholderOfficeBackdrop, PlaceholderOfficeForeground } from './PlaceholderScene'
import { OfficeCast } from './OfficeCast'
import type { Project, Staff } from './model'

export type MainScene = 'office' | 'studio' | 'meeting' | 'market'
export type SceneAction = 'company' | 'work' | 'week' | 'finance' | 'market' | 'release' | 'archive' | 'performance'

const ANTEA = '/assets/pixel/office/antea-furniture-office-equipment/Office-Furniture-Pixel-Art/Office-Furniture-Pixel-Art'

function OfficeScene({ staff }: { staff: Staff[] }) {
  // 场景位现在是「临时场景」：按 120 画布 px 人高铺的纯色块办公室，不是空白板。
  // 三层顺序是 底板 → 小人 → 遮挡层；遮挡层单独一个同几何的 plate，
  // 因为底板带 transform 自成层叠上下文，前景放在里面压不住小人。
  // 正式素材回来时把这两层换成素材底板与素材前景即可，几何契约不变。
  // 画面里不放任何按钮的口径不变：入口一律走画框四角（DECISION: 场景内不放可点对象）。
  return <div className="asset-scene scene-office">
    <div className="scene-plate"><PlaceholderOfficeBackdrop /></div>
    <OfficeCast staff={staff} />
    <div className="scene-plate scene-plate-front" aria-hidden="true"><PlaceholderOfficeForeground /></div>
  </div>
}

function StudioScene() {
  return <div className="asset-scene scene-studio">
    <img className="scene-backdrop studio-blueprint-backdrop" src="/assets/pixel/studio/ProductionStudio.svg" alt={shell.stage.studioAlt} />
  </div>
}

function MeetingScene({ week, project }: { week: number; project?: Project }) {
  const completion = project?.completion ?? 0
  return <div className="asset-scene scene-meeting">
    <div className="meeting-wall" />
    <div className="meeting-window"><i /><i /><i /><i /><i /></div>
    <div className="meeting-presentation" role="img" aria-label={shell.meeting.screen.aria}>
      <div className="meeting-screen-surface">
        <div className="meeting-screen-heading"><span>{fmt(shell.meeting.screen.kicker, { week })}</span><strong>{shell.meeting.screen.title}</strong></div>
        <div className="meeting-charts">
          <div className="meeting-chart">
            <div><span>{panels.portfolio.fields.quality}</span><strong>{project?.quality ?? ui.unknown}</strong></div>
            <svg viewBox="0 0 120 72" aria-hidden="true">
              <path className="chart-grid" d="M12 10V62H114M12 36H114M12 10H114" />
              <rect className="bar-muted" x="24" y="36" width="15" height="26" />
              <rect className="bar-accent" x="52" y="20" width="15" height="42" />
              <rect className="bar-muted" x="80" y="29" width="15" height="33" />
            </svg>
          </div>
          <div className="meeting-chart">
            <div><span>{panels.portfolio.fields.completion}</span><strong>{project ? pct(completion) : ui.unknown}</strong></div>
            <div className="meeting-pie" style={{ background: `conic-gradient(#d47a59 0 ${completion}%, #587980 ${completion}% 100%)` }}><i>{project ? shell.meeting.screen.progress : shell.meeting.screen.noWork}</i></div>
          </div>
          <div className="meeting-chart">
            <div><span>{panels.closing.fields.week}</span><strong>{fmt(shell.meeting.screen.weekValue, { week })}</strong></div>
            <svg viewBox="0 0 120 72" aria-hidden="true">
              <path className="chart-grid" d="M12 10V62H114M12 36H114M12 62H114" />
              <path className="chart-line" d="M16 50L38 38L60 43L82 22L104 16" />
              <circle cx="16" cy="50" r="3" /><circle cx="38" cy="38" r="3" /><circle cx="60" cy="43" r="3" /><circle cx="82" cy="22" r="3" /><circle cx="104" cy="16" r="3" />
            </svg>
          </div>
        </div>
      </div>
    </div>
    <div className="meeting-floor" />
    <img className="meeting-plant" src={`${ANTEA}/Big-Plant.png`} alt={shell.stage.plant} />
    <img className="meeting-plant meeting-plant-small" src={`${ANTEA}/Small-Plant.png`} alt={shell.stage.smallPlant} />
    <div className="meeting-furniture-group">
      <div className="meeting-table-wrap">
        <img className="meeting-table" src={`${ANTEA}/Big-Round-Table.png`} alt={shell.stage.table} />
        <img className="meeting-papers" src={`${ANTEA}/Papers.png`} alt={shell.stage.papers} />
        <img className="meeting-folders" src={`${ANTEA}/Folders.png`} alt={shell.stage.folders} />
      </div>
      <img className="meeting-chair chair-north chair-north-west" src={`${ANTEA}/Boss-Chair.png`} alt={shell.stage.chairs.northWest} />
      <img className="meeting-chair chair-north chair-north-east" src={`${ANTEA}/Boss-Chair.png`} alt={shell.stage.chairs.northEast} />
      <img className="meeting-chair chair-west" src={`${ANTEA}/Chair-2.png`} alt={shell.stage.chairs.west} />
      <img className="meeting-chair chair-east" src={`${ANTEA}/Chair-2.png`} alt={shell.stage.chairs.east} />
      <img className="meeting-chair chair-south chair-south-west" src={`${ANTEA}/Boss-Chair.png`} alt={shell.stage.chairs.southWest} />
      <img className="meeting-chair chair-south chair-south-east" src={`${ANTEA}/Boss-Chair.png`} alt={shell.stage.chairs.southEast} />
      <div className="meeting-nameplate nameplate-north nameplate-north-west">{shell.stage.plates.producer}</div>
      <div className="meeting-nameplate nameplate-north nameplate-north-east">{shell.stage.plates.director}</div>
      <div className="meeting-nameplate nameplate-west">{shell.stage.plates.animationDirector}</div>
      <div className="meeting-nameplate nameplate-east">{shell.stage.plates.publisher}</div>
    </div>
  </div>
}

function MarketScene() {
  return <div className="asset-scene scene-market">
    <img className="scene-backdrop market-blueprint-backdrop" src="/assets/pixel/market/DistributionMarket.svg" alt={shell.stage.marketAlt} />
  </div>
}

export function AssetScene({ scene, week, staff, project }: { scene: MainScene; week: number; staff: Staff[]; project?: Project }) {
  if (scene === 'office') return <OfficeScene staff={staff} />
  if (scene === 'studio') return <StudioScene />
  if (scene === 'meeting') return <MeetingScene week={week} project={project} />
  return <MarketScene />
}
