/**
 * 场景背景层（#369）。
 *
 * 静态背景图 + 天气氛围 + 场景状态。背景只负责氛围与公司状态展示，不放任何可点对象，
 * 不承载玩法交互。资源路径来自场景配置，不写死在业务组件里。
 *
 * 天气用同一张底图叠加定向遮罩实现（见 scene-presentation.css）：
 * 阴天/雨天压掉地面阳光光斑，雨天只在窗区加雨丝，不铺满室内。
 */
import type { Weather } from './weather'

export interface SceneBackgroundSpec {
  readonly src: string
  readonly alt: string
}

export const OFFICE_BACKGROUND: SceneBackgroundSpec = {
  // 厚涂风办公室插画；裁成画框比例 1024:704。
  src: '/assets/portraits/office_bg.png',
  alt: '动画公司办公室',
}

export function SceneBackground({ spec, weather = 'day', className = '' }: {
  spec: SceneBackgroundSpec
  weather?: Weather
  className?: string
}) {
  return (
    <div className={`scene-presentation-bg ${className}`.trim()} data-weather={weather} aria-hidden="true">
      <img src={spec.src} alt="" draggable={false} />
      <div className="scene-weather-tint" />
      <div className="scene-weather-glare" />
      <div className="scene-weather-window">
        <div className="scene-weather-fog" />
        <div className="scene-weather-rain" />
      </div>
    </div>
  )
}
