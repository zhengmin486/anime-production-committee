/**
 * 人物立绘资源配置（#369）。
 *
 * 员工身份、职业、能力、疲劳、关系、项目归属一律以游戏核心的真实状态为准，
 * 这里只做「员工 id → 立绘文件」的展示映射，不保存第二套员工数据。
 *
 * 主键用 staff.id 而不是姓名或职业：招聘、离职、调岗、重名都不会让形象漂移。
 * 核心名册的四位开局员工按 id 精确绑定；其余员工没有专属立绘时返回 null，
 * 由 Portrait 组件显示明确占位（不随机套用别人的脸）。
 */

export type Expression = 'default'

export interface PortraitSpec {
  /** 立绘文件（相对 public 根）；默认表情。 */
  readonly src: string
  /** 可选表情差分；未提供的表情回落到默认，不假装存在。 */
  readonly expressions?: Partial<Record<Expression, string>>
}

const PORTRAIT_ROOT = '/assets/portraits'

/** 核心名册四人：id 与 V4 核心 make_staff 调用一一对应。 */
const PORTRAIT_BY_ID: Readonly<Record<string, PortraitSpec>> = {
  staff_dir: { src: `${PORTRAIT_ROOT}/staff_dir.png` },
  staff_ka: { src: `${PORTRAIT_ROOT}/staff_ka.png` },
  staff_anim: { src: `${PORTRAIT_ROOT}/staff_anim.png` },
  staff_post: { src: `${PORTRAIT_ROOT}/staff_post.png` },
}

/**
 * 取员工的立绘配置。
 * 返回 null 表示该员工没有专属立绘——调用方必须显示占位，不得拿别人的形象顶替。
 * 角色名不从这里取：姓名一律用游戏状态里的 staff.name，不建第二套数据。
 */
export function portraitFor(staffId: string): PortraitSpec | null {
  return PORTRAIT_BY_ID[staffId] ?? null
}

/** 表情差分解析：请求的表情不存在时回落到默认表情。 */
export function expressionSrc(spec: PortraitSpec, expression: Expression = 'default'): string {
  return spec.expressions?.[expression] ?? spec.src
}
