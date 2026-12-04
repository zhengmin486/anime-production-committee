import { shell } from '../copy'
import { STATIONS } from './sceneLayout'

// 临时场景：正式办公室素材到位前的替身。全部用壳层的 --px-* 角色色，
// 不引入新 HEX；几何写在 1024x896 画布坐标里，随画框整宽缩放，和素材轨同一契约。
// 尺度基线是人占高 120 画布 px（64 画布 × CAST_ZOOM 2）——桌子、门、看板都按这个数画，
// 所以素材重制时不需要反过来迁就这张图。

const CANVAS_W = 1024
const CANVAS_H = 896
const WALL_BOTTOM = 452
const DESK_TOP = 502
const DESK_BOTTOM = 556
const FRONT_TOP = 700
const FRONT_BOTTOM = 804

const Backdrop = () => <svg className="scene-provisional-back" viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill="var(--px-base)" />
  <rect x="0" y="192" width={CANVAS_W} height={WALL_BOTTOM - 192} fill="var(--px-panel)" />
  <rect x="0" y={WALL_BOTTOM} width={CANVAS_W} height="10" fill="var(--px-quiet)" />

  {/* 进度看板：动画公司墙上是排期，不是装饰画 */}
  <rect x="84" y="300" width="216" height="116" fill="var(--px-paper-hi)" stroke="var(--px-ink)" strokeWidth="2" />
  <rect x="96" y="312" width="120" height="8" fill="var(--px-dim)" />
  <rect x="96" y="332" width="180" height="10" fill="var(--px-line)" />
  <rect x="96" y="350" width="132" height="10" fill="var(--px-line)" />
  <rect x="96" y="368" width="156" height="10" fill="var(--px-accent-2)" />
  <rect x="96" y="386" width="96" height="10" fill="var(--px-quiet)" />

  {/* 门：右侧，人从这儿进出 */}
  <rect x="860" y="300" width="120" height={WALL_BOTTOM - 300} fill="var(--px-panel-2)" stroke="var(--px-ink)" strokeWidth="2" />
  <rect x="872" y="312" width="96" height="72" fill="var(--px-paper-2)" />
  <rect x="874" y="404" width="10" height="10" fill="var(--px-ink)" />

  {/* 合同与资料箱：地面右下角一点生活痕迹 */}
  <rect x="900" y="742" width="84" height="62" fill="var(--px-paper-2)" stroke="var(--px-ink)" strokeWidth="2" />
  <rect x="900" y="762" width="84" height="6" fill="var(--px-quiet)" />
</svg>

/* 前排工位与显示器在人物之前，负责遮住小腿——素材时代这就是遮挡层的活。 */
const Foreground = () => <svg className="scene-provisional-front" viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  {STATIONS.map((station) => <g key={`back-${station.x}`}>
    <rect x={station.x - 74} y={DESK_TOP} width="148" height={DESK_BOTTOM - DESK_TOP} fill="var(--px-paper-2)" stroke="var(--px-ink)" strokeWidth="2" />
    <rect x={station.x - 26} y="470" width="52" height="32" fill="var(--px-dim)" stroke="var(--px-ink)" strokeWidth="2" />
    <rect x={station.x - 20} y="476" width="40" height="20" fill="var(--px-line)" />
  </g>)}
  {[196, 512, 828].map((x) => <g key={`front-${x}`}>
    <rect x={x - 96} y={FRONT_TOP} width="192" height={FRONT_BOTTOM - FRONT_TOP} fill="var(--px-panel-2)" stroke="var(--px-ink)" strokeWidth="2" />
    <rect x={x - 96} y={FRONT_TOP} width="192" height="8" fill="var(--px-quiet)" />
    <rect x={x - 34} y={FRONT_TOP - 44} width="68" height="44" fill="var(--px-dim)" stroke="var(--px-ink)" strokeWidth="2" />
    <rect x={x - 26} y={FRONT_TOP - 38} width="52" height="30" fill="var(--px-line)" />
  </g>)}
</svg>

// 背板与遮挡层必须分家：底板有 transform，自己成一个层叠上下文，
// 把前景塞在里面的话 z-index 再大也压不住画布上的小人，小腿就遮不住。
export function PlaceholderOfficeBackdrop() {
  return <div className="scene-provisional">
    <Backdrop />
    <p className="scene-plate-note">{shell.stage.sceneProvisional}</p>
  </div>
}

export function PlaceholderOfficeForeground() {
  return <div className="scene-provisional"><Foreground /></div>
}
