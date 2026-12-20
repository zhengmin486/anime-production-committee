/**
 * 场景背景层（#369）。
 *
 * 静态背景图 + 场景状态。背景只负责氛围与公司状态展示，不放任何可点对象，
 * 不承载玩法交互。资源路径来自场景配置，不写死在业务组件里。
 */

export interface SceneBackgroundSpec {
  readonly src: string
  readonly alt: string
}

export const OFFICE_BACKGROUND: SceneBackgroundSpec = {
  // 厚涂风办公室插画，与四位核心员工的立绘同风格；裁成画框比例 1024:704。
  src: '/assets/portraits/office_bg.png',
  alt: '动画公司办公室',
}

export function SceneBackground({ spec, className = '' }: { spec: SceneBackgroundSpec; className?: string }) {
  return (
    <div className={`scene-presentation-bg ${className}`.trim()} aria-hidden="true">
      <img src={spec.src} alt="" draggable={false} />
    </div>
  )
}
