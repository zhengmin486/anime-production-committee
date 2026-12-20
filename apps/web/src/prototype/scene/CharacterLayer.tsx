/**
 * 人物立绘层（#369）。
 *
 * CharacterLayer 管理全部人物槽位；CharacterSlot 负责站位与层级；
 * Portrait 负责静态立绘与表情差分、缺失资源的明确占位。
 *
 * 三个人物都只是布景：不可点、不进无障碍树、不挂业务操作。
 * 员工身份与状态来自游戏核心，这里只按 id 取立绘并按站位摆放。
 */
import { useState } from 'react'
import { STAGE, stagePx } from '../sceneLayout'
import { expressionSrc, portraitFor, type Expression, type PortraitSpec } from './portraits'

/** 站位：画布坐标（脚底锚点）。x 为水平位置，ground 为脚底基线 y。 */
export interface SlotPlacement {
  readonly x: number
  readonly ground: number
  /** 立绘显示高度（画布 px）；层级排序时也用 ground，越靠前（ground 越大）越后画。 */
  readonly height: number
}

/** 办公室站位：沿地面线排开，脚底对齐，与背景透视一致。
 *  取景窗 y=192~896（见 sceneLayout.FIT），头顶留出约 20% 空间，不被顶栏裁切。 */
export const OFFICE_SLOTS: readonly SlotPlacement[] = [
  { x: 168, ground: 690, height: 360 },
  { x: 396, ground: 690, height: 360 },
  { x: 624, ground: 690, height: 360 },
  { x: 852, ground: 690, height: 360 },
]

export interface CastMember {
  readonly id: string
  readonly name: string
}

/** 缺失立绘时的占位：明确的色块 + 记号，不用别人的脸顶替。 */
function PortraitPlaceholder({ name }: { name: string }) {
  const h = stagePx(180)
  return (
    <div className="scene-portrait-placeholder" style={{ height: h }} data-portrait-missing={name}>
      <span className="scene-portrait-placeholder-mark" aria-hidden="true">?</span>
      <span className="scene-portrait-placeholder-name">{name}</span>
    </div>
  )
}

function Portrait({ spec, name, placement, expression }: {
  spec: PortraitSpec | null
  name: string
  placement: SlotPlacement
  expression: Expression
}) {
  // 立绘文件加载失败时回落到明确占位，绝不阻塞经营流程，也不显示裂图。
  const [loadFailed, setLoadFailed] = useState(false)
  const style = {
    left: stagePx(placement.x),
    bottom: stagePx(STAGE.h - placement.ground),
    height: stagePx(placement.height),
  }
  return (
    <div className="scene-portrait" style={style}>
      {spec && !loadFailed
        ? <img src={expressionSrc(spec, expression)} alt="" draggable={false} onError={() => setLoadFailed(true)} />
        : <PortraitPlaceholder name={name} />}
    </div>
  )
}

function CharacterSlot({ member, placement, expression }: {
  member: CastMember
  placement: SlotPlacement
  expression: Expression
}) {
  const spec = portraitFor(member.id)
  return (
    <div
      className="scene-character-slot"
      style={{ left: stagePx(placement.x), zIndex: Math.round(placement.ground) }}
    >
      <Portrait spec={spec} name={member.name} placement={{ ...placement, x: 0 }} expression={expression} />
    </div>
  )
}

/**
 * 人物层。
 * @param members 出场员工（来自真实名册，已按需要的顺序排列）
 * @param slots 站位配置；人数超过站位时，多余的人不显示（与旧 office-cast 一致）
 * @param expression 表情状态；缺省为默认表情
 */
export function CharacterLayer({ members, slots = OFFICE_SLOTS, expression = 'default' }: {
  members: readonly CastMember[]
  slots?: readonly SlotPlacement[]
  expression?: Expression
}) {
  const visible = members.slice(0, slots.length)
  return (
    <div className="scene-character-layer" aria-hidden="true">
      {visible.map((member, index) => (
        <CharacterSlot key={member.id} member={member} placement={slots[index]} expression={expression} />
      ))}
    </div>
  )
}
