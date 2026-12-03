import { fmt, shell } from '../copy'
import type { Staff } from './model'
import { CAST_CANVAS, CAST_FRAMES, CAST_FPS, castEntryFor, castSpriteUrl } from './castManifest'
import { CAST_ZOOM, STATIONS, pctFromBottom, pctX, stagePx } from './sceneLayout'

// 占位小人：64 画布、横向 4 帧待机、6fps，外观由 castManifest 按 staff id 稳定分配。
// 尺寸写画布 px，乘 CAST_ZOOM 后才是画布 px，再由 stagePx() 交给画框缩放——窗口变宽变窄都不会和房间脱钩。
const CAST_CELL = CAST_CANVAS * CAST_ZOOM
const CAST_CYCLE = Math.round((CAST_FRAMES / CAST_FPS) * 1000)

// 旧办公室素材里的两只猫不再贴进临时场景：它们是上一版底图的组成部分，
// 平涂块场景里放一张写实向的小猫会读成"贴图坏了"。素材重制时随家具一起回来。
// 画面里的人只是布景：不可点、不挂名牌、不进无障碍树。
// 场景里唯一的操作入口贴画框边缘（名册），画面中央不放按钮也不放标签——
// 否则玩家会把路过的人当成可点对象，画面里也会冒出第二套信息层级。
export function OfficeCast({ staff }: { staff: Staff[] }) {
  const visible = staff.slice(0, STATIONS.length)
  return <div className="office-cast" aria-hidden="true">
    {visible.map((person, index) => {
      const station = STATIONS[index]
      return <span
        key={person.id}
        className="cast-figure"
        style={{ left: pctX(station.x), bottom: pctFromBottom(station.y) }}
      >
        <span
          className="cast-sprite"
          style={{
            width: stagePx(CAST_CELL),
            height: stagePx(CAST_CELL),
            backgroundImage: `url(${castSpriteUrl(castEntryFor(person.id))})`,
            backgroundSize: `${stagePx(CAST_CELL * CAST_FRAMES)} ${stagePx(CAST_CELL)}`,
            animationDuration: `${CAST_CYCLE}ms`,
            animationDelay: `${index * 170}ms`,
          }}
        />
        <span className="cast-shadow" />
      </span>
    })}
  </div>
}

// 画框边缘唯一的操作入口：贴右下角，不压画面主体。
export function OfficeRosterButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  return <button className="scene-edge-action" onClick={onOpen}>{fmt(shell.office.castRosterCount, { count })}</button>
}
