/**
 * 场景 ↔ UI 契约。
 *
 * 以前场景里的东西各自写屏幕像素和百分比：角色写死 78×104、站位写 15%/32%/…、画框高度随视口 clamp，
 * 于是窗口一变，人物和房间就不是一个比例了，点击热区也跟着飘。这份文件把三个数固定下来：
 *
 *   1. 画布 = 底图原始像素 1024×896。所有位置写画布 px，不写屏幕 px。
 *   2. 取景 = 画布纵向 192–896（切掉天空）。画框比例由取景推出，各视口看到同一构图，
 *      不再是「视口高就露一条深色空带、视口矮就多切两百像素」。
 *   3. 缩放 = 画框宽度 ÷ 1024，CSS 用 100cqw 表达，不需要 JS 量尺寸。
 *
 * 换底图时只改这里：画布尺寸、取景起始、站立基线。DECISION: 取景切掉的是纯天空，
 * 白墙与窗留在画面里，所以底部对齐裁切不会切到家具。
 */

export const STAGE = { w: 1024, h: 896 } as const

/** 取景窗：从画布 y=192（天空下沿）开始，天空恒不显示。 */
export const FIT = { top: 192 } as const

/** 画框比例 = 取景窗比例。改这个数等于改整个首屏的构图高度。 */
export const FRAME = { w: STAGE.w, h: STAGE.h - FIT.top } as const

/**
 * 精灵在画布里的放大倍数。
 * 规格 §3.1 的 32 画布（人占高 30px）按参考图放大到 64 画布（人占高 60px）后取 2：
 * 60×2 = 120 画布 px，与此前 23px 紧裁图 × 5.4 ≈ 124 的显示高度几乎一致——
 * 换的是锚点（画布格 + 脚基线），不是人的大小。倍数必须是整数，否则像素被插值糊掉。
 */
export const CAST_ZOOM = 2

/** 人物脚底的横线：两排工位之间的过道。 */
export const GROUND_Y = 502

/** 五个工位。同一个人永远站同一个位置，切场景不会换位。 */
export const STATIONS = [
  { x: 154, y: GROUND_Y },
  { x: 328, y: GROUND_Y },
  { x: 512, y: GROUND_Y },
  { x: 686, y: GROUND_Y },
  { x: 860, y: GROUND_Y },
] as const

export type Station = (typeof STATIONS)[number]

/** 画布 px → 相对画布的百分比，供 top/left/bottom 使用。 */
export const pctX = (x: number) => `${(x / STAGE.w) * 100}%`
export const pctFromBottom = (y: number) => `${((STAGE.h - y) / STAGE.h) * 100}%`

/**
 * 画布 px → 跟随画框缩放的 CSS 长度。
 * 画框是容器查询上下文，100cqw 就是画框宽度，因此 100cqw / 1024 正好是一个画布像素。
 */
export const stagePx = (n: number) => `calc(${n} * 100cqw / ${STAGE.w})`

/**
 * 场景内 UI 的安全边距（画框百分比）。家具与人物不侵入这圈，
 * 提示、状态、以后的热点标签才有地方落脚，不会压在白墙上或盖住人脸。
 */
export const SAFE = { top: 8, bottom: 6, side: 3 } as const
