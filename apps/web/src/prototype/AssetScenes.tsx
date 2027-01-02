
import { useRef } from 'react'
import { fmt, panels, percent as pct, shell, ui } from '../copy'
import type { Project, Staff } from './model'
import { ScenePresentation } from './scene/ScenePresentation'
import { OFFICE_BACKGROUND } from './scene/SceneBackground'
import { OFFICE_SLOTS } from './scene/CharacterLayer'
import { weatherForWeek } from './scene/weather'
import './scene/scene-presentation.css'

export type MainScene = 'office' | 'studio' | 'meeting' | 'market'
export type SceneAction = 'company' | 'work' | 'week' | 'finance' | 'market' | 'release' | 'archive' | 'performance'

const ANTEA = '/assets/pixel/office/antea-furniture-office-equipment/Office-Furniture-Pixel-Art/Office-Furniture-Pixel-Art'

function OfficeScene({ staff, capacity, week }: { staff: Staff[]; capacity: number; week: number }) {
  // 静态背景 + 静态立绘（#369 办公室样板）：背景是卡通办公室插画，人物按员工 id 取立绘，
  // 招聘即出现、离职即消失，缺失立绘显示明确占位。画面内不放可点对象，入口仍走画框四角。
  // 扩建多出的房间横向排列、靠滑动查看：沿用每间 5 个站位的分页规则。
  const seatsPerRoom = OFFICE_SLOTS.length
  const roomCount = Math.min(6, Math.max(1, Math.ceil(capacity / seatsPerRoom)))
  const rooms = Array.from({ length: roomCount }, (_, room) =>
    staff.slice(room * seatsPerRoom, (room + 1) * seatsPerRoom).map((person) => ({ id: person.id, name: person.name })),
  )
  const strip = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number } | null>(null)
  const snap = () => {
    const node = strip.current
    if (!node || rooms.length <= 1) return
    const width = node.clientWidth || 1
    node.scrollTo({ left: Math.round(node.scrollLeft / width) * width, behavior: 'smooth' })
  }
  return <div className="asset-scene scene-office">
    <div className="office-strip" ref={strip}
      onPointerDown={(event) => {
        if (rooms.length <= 1 || event.pointerType === 'mouse' && event.button !== 0) return
        drag.current = { x: event.clientX, left: strip.current?.scrollLeft ?? 0 }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (!drag.current || !strip.current) return
        strip.current.scrollLeft = drag.current.left - (event.clientX - drag.current.x)
      }}
      onPointerUp={() => { drag.current = null; snap() }}
      onPointerCancel={() => { drag.current = null; snap() }}>
      {rooms.map((members, index) => <div className="scene-plate" key={index}>
        <ScenePresentation
          config={{ background: OFFICE_BACKGROUND, slots: OFFICE_SLOTS }}
          members={members}
          sceneKey={`office-${index}`}
          showCharacters={false}
          weather={weatherForWeek(week)}
        />
      </div>)}
    </div>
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

export function AssetScene({ scene, week, staff, project, capacity = 4 }: { scene: MainScene; week: number; staff: Staff[]; project?: Project; capacity?: number }) {
  if (scene === 'office') return <OfficeScene staff={staff} capacity={capacity} week={week} />
  if (scene === 'studio') return <StudioScene />
  if (scene === 'meeting') return <MeetingScene week={week} project={project} />
  return <MarketScene />
}
