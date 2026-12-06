/* 办公室场景美术层：冷色卡通正面剖面。
   静态层（房间墙地、装饰、工位底座）随场地常驻；
   动态层（人物与桌面道具）按 staff 渲染——招聘即出现，离职即消失。
   整套用样板坐标系 520×240，等比缩放进取景窗 1024×704，不会两层错位。
   外观跟随 staff.id 而非岗位：换岗、增减名册都不改画法。
   多房间共用同一套画法：每个房间有独立色调、装饰位置与工位位置；
   场地容量每满 5 人多亮一间，房间横向排列、靠滑动查看，比例不变。 */

const SKIN = ['#EED5B8', '#E8C9A8', '#D9B48F', '#C99B73']
const HAIR = ['#2A3338', '#4A3B33', '#8A6A4F', '#6E5A4A', '#7A7F83']
const TOPS: Record<string, string> = {
  jacket: '#4A5A60', plaid: '#7C969D', sky: '#8FB8C9',
  mint: '#8FBCB4', coral: '#D9A095', honey: '#D9C08A', lilac: '#ADA6C4',
}
const HAIR_STYLES = ['short', 'parted', 'ponytail', 'long', 'buzz']
const ACCENTS = ['#8FB8C9', '#8FBCB4', '#D9A095', '#D9C08A', '#ADA6C4']
const HAIR_TRINKETS = ['clip', 'band', 'pin', 'none']
const TOP_TRINKETS = ['tie', 'scarf', 'badge', 'pocket', 'none']
const INK = '#31434A'
const EYE_WHITE = '#F7FAFB'

type Look = {
  skin: number; hair: string; hairColor: number; top: string
  accessory: 'glasses' | null; eyes: 'line' | 'dot'
  hairTrinket: string; topTrinket: string; accent: number
}

/* 原型在职名册 id 为 s1..s7；开局几人按岗位锁定服装款式，其余按 id 稳定派生。
   夹克归监督/统筹，格子衬衫归作画线——款式跟人走，换岗不换脸。 */
const OVERRIDES: Record<string, Partial<Look>> = {
  s1: { top: 'jacket', hair: 'parted', hairColor: 0, skin: 2, topTrinket: 'tie', hairTrinket: 'none', accent: 2 },
  s2: { top: 'plaid', hair: 'short', hairColor: 1, topTrinket: 'pocket', hairTrinket: 'clip', accent: 3 },
  s3: { top: 'plaid', hair: 'long', hairColor: 2, topTrinket: 'badge', accent: 0 },
  s4: { top: 'sky', hair: 'short', hairColor: 3, accent: 1 },
  s5: { top: 'mint', hair: 'buzz', hairColor: 0, skin: 1, accent: 1 },
  s6: { top: 'jacket', hair: 'parted', hairColor: 4, topTrinket: 'scarf', accent: 2 },
  s7: { top: 'honey', hair: 'long', hairColor: 2, accessory: 'glasses', accent: 3 },
}

/* FNV-1a：每个字段独立取盐，分布稳定且分散；刷新、换岗、切视图都不洗牌。 */
function pick(id: string, salt: number, count: number): number {
  let h = 2166136261
  const s = `${id}#${salt}`
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0
  return h % count
}

function appearance(id: string): Look {
  const look: Look = {
    skin: pick(id, 0, SKIN.length),
    hair: HAIR_STYLES[pick(id, 1, HAIR_STYLES.length)],
    hairColor: pick(id, 2, HAIR.length),
    top: Object.keys(TOPS)[pick(id, 3, Object.keys(TOPS).length)],
    accessory: pick(id, 4, 7) === 0 ? 'glasses' : null,
    eyes: pick(id, 5, 4) === 0 ? 'line' : 'dot',
    hairTrinket: HAIR_TRINKETS[pick(id, 6, HAIR_TRINKETS.length)],
    topTrinket: TOP_TRINKETS[pick(id, 7, TOP_TRINKETS.length)],
    accent: pick(id, 8, ACCENTS.length),
  }
  return { ...look, ...OVERRIDES[id] }
}

function dim(color: string, factor: number): string {
  const r = parseInt(color.slice(1, 3), 16)
  const g = parseInt(color.slice(3, 5), 16)
  const b = parseInt(color.slice(5, 7), 16)
  const c = (n: number) => Math.min(255, Math.round(n * factor)).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

function hairSvg(style: string, color: string): string {
  if (style === 'short') return [
    `<path d="M-12,-3 Q-13,-16 0,-16 Q13,-16 12,-3 Q6,-9 0,-8 Q-6,-9 -12,-3 Z" fill="${color}" />`,
    `<rect x="-12" y="-4" width="3" height="8" rx="1" fill="${color}" />`,
    `<rect x="9" y="-4" width="3" height="8" rx="1" fill="${color}" />`,
  ].join('')
  if (style === 'parted') return [
    `<path d="M-12,-3 Q-13,-16 0,-15 L0,-8 Q-6,-9 -12,-3 Z" fill="${color}" />`,
    `<path d="M12,-3 Q13,-16 0,-15 L0,-8 Q6,-9 12,-3 Z" fill="${color}" />`,
    `<rect x="-12" y="-4" width="3" height="7" rx="1" fill="${color}" />`,
    `<rect x="9" y="-4" width="3" height="7" rx="1" fill="${color}" />`,
  ].join('')
  if (style === 'ponytail') return [
    `<path d="M-12,-3 Q-13,-16 0,-16 Q13,-16 12,-3 Q6,-9 0,-8 Q-6,-9 -12,-3 Z" fill="${color}" />`,
    `<path d="M12,-8 Q19,-6 18,4 L14,4 Q15,-3 10,-5 Z" fill="${color}" />`,
    `<rect x="-12" y="-4" width="3" height="7" rx="1" fill="${color}" />`,
  ].join('')
  if (style === 'long') return [
    `<path d="M-12,-3 Q-13,-16 0,-16 Q13,-16 12,-3 Q6,-9 0,-8 Q-6,-9 -12,-3 Z" fill="${color}" />`,
    `<rect x="-13" y="-5" width="4" height="23" rx="1" fill="${color}" />`,
    `<rect x="9" y="-5" width="4" height="23" rx="1" fill="${color}" />`,
  ].join('')
  return `<path d="M-11,-6 Q0,-13 11,-6 L11,-4 Q0,-11 -11,-4 Z" fill="${color}" />`
}

function faceSvg(look: Look, ink: string, white: string): string {
  const parts = [
    `<rect x="-8" y="-5" width="5" height="1.6" rx="0.8" fill="${ink}" opacity="0.85" />`,
    `<rect x="3" y="-5" width="5" height="1.6" rx="0.8" fill="${ink}" opacity="0.85" />`,
  ]
  if (look.eyes === 'line') {
    parts.push(
      `<rect x="-7" y="0" width="5" height="1.6" rx="0.8" fill="${ink}" />`,
      `<rect x="2" y="0" width="5" height="1.6" rx="0.8" fill="${ink}" />`,
    )
  } else {
    parts.push(
      `<ellipse cx="-4.5" cy="0" rx="2.8" ry="2.4" fill="${white}" />`,
      `<ellipse cx="4.5" cy="0" rx="2.8" ry="2.4" fill="${white}" />`,
      `<circle cx="-4.5" cy="0" r="1.4" fill="${ink}" />`,
      `<circle cx="4.5" cy="0" r="1.4" fill="${ink}" />`,
    )
  }
  parts.push(
    `<circle cx="0" cy="4" r="1" fill="${ink}" opacity="0.5" />`,
    `<path d="M-3,8 Q0,11 3,8" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" />`,
  )
  if (look.accessory === 'glasses') {
    parts.push(
      `<circle cx="-4.5" cy="0" r="3.8" fill="none" stroke="${ink}" stroke-width="1" />`,
      `<circle cx="4.5" cy="0" r="3.8" fill="none" stroke="${ink}" stroke-width="1" />`,
      `<rect x="-0.7" y="-0.5" width="1.4" height="1" fill="${ink}" />`,
    )
  }
  return parts.join('')
}

function hairTrinketSvg(kind: string, color: string): string {
  if (kind === 'clip') return [
    `<rect x="7" y="-12" width="7" height="3" rx="1.2" fill="${color}" transform="rotate(20 7 -12)" />`,
    `<circle cx="9.5" cy="-10.5" r="1.2" fill="#F7FAFB" opacity="0.9" />`,
  ].join('')
  if (kind === 'band') return `<path d="M-12,-9 Q0,-19 12,-9 L12,-6 Q0,-16 -12,-6 Z" fill="${color}" />`
  if (kind === 'pin') return [
    `<circle cx="-9" cy="-11" r="2.6" fill="${color}" />`,
    `<circle cx="-9" cy="-11" r="1" fill="#F7FAFB" opacity="0.9" />`,
  ].join('')
  return ''
}

function topTrinketSvg(kind: string, color: string, ink: string): string {
  if (kind === 'tie') return [
    `<path d="M-2.5,25 L2.5,25 L3.5,34 L0,38 L-3.5,34 Z" fill="${color}" />`,
    `<rect x="-2.5" y="25" width="5" height="3" fill="${ink}" opacity="0.35" />`,
  ].join('')
  if (kind === 'scarf') return `<path d="M-9,18 L9,18 L4,27 L0,23 L-4,27 Z" fill="${color}" />`
  if (kind === 'badge') return [
    `<rect x="9" y="27" width="7" height="5" rx="1" fill="#F7FAFB" opacity="0.85" />`,
    `<rect x="10" y="28.5" width="5" height="1" rx="0.5" fill="${color}" />`,
    `<rect x="10" y="30" width="3.5" height="1" rx="0.5" fill="${color}" opacity="0.7" />`,
  ].join('')
  if (kind === 'pocket') return [
    `<rect x="-14" y="27" width="9" height="6" rx="1" fill="${ink}" opacity="0.25" />`,
    `<path d="M-13,27 L-6,27 L-8,31 L-11,30 Z" fill="${color}" />`,
  ].join('')
  return ''
}

function topSvg(kind: string, color: string, ink: string): string {
  const base = `<rect x="-18" y="16" width="36" height="28" rx="4" fill="${color}" />`
  if (kind === 'jacket') {
    const inner = dim(color, 1.55)
    const lapel = dim(color, 1.22)
    const seam = dim(color, 0.66)
    return base + [
      `<path d="M-6,18 L6,18 L0,28 Z" fill="${inner}" />`,
      `<path d="M-6,18 L-13,17 L-8,29 L-2,23 Z" fill="${lapel}" />`,
      `<path d="M6,18 L13,17 L8,29 L2,23 Z" fill="${lapel}" />`,
      `<line x1="0" y1="28" x2="0" y2="44" stroke="${seam}" stroke-width="1.4" />`,
    ].join('')
  }
  if (kind === 'plaid') {
    const grid = dim(color, 0.72)
    const fine = dim(color, 1.18)
    const lines: string[] = []
    for (const gx of [-12, -6, 0, 6, 12]) lines.push(`<line x1="${gx}" y1="17" x2="${gx}" y2="43" stroke="${grid}" stroke-width="1" opacity="0.55" />`)
    for (const gy of [23, 29, 35, 41]) lines.push(`<line x1="-17" y1="${gy}" x2="17" y2="${gy}" stroke="${grid}" stroke-width="1" opacity="0.55" />`)
    for (const gx of [-9, -3, 3, 9]) lines.push(`<line x1="${gx}" y1="17" x2="${gx}" y2="43" stroke="${fine}" stroke-width="0.7" opacity="0.45" />`)
    return base + `<g class="plaid-grid">${lines.join('')}</g>` +
      `<path d="M-18,18 L-7,18 L0,25 L7,18 L18,18" fill="none" stroke="${ink}" stroke-width="1.4" opacity="0.5" />`
  }
  return base + `<path d="M-18,18 L-7,18 L0,25 L7,18 L18,18" fill="none" stroke="${ink}" stroke-width="1.4" opacity="0.5" />`
}

/* 桌面道具：面向员工，玩家只见背侧；按职业选一套，无可读内容。 */
function propsSvg(role: string, accent: string, paper: string, ink: string): string {
  const kind = role === 'director' || role === 'production_manager'
    ? '监督'
    : role === 'scriptwriter' ? '脚本' : '作画'
  if (kind === '作画') return [
    `<rect x="6" y="12" width="24" height="8" fill="${accent}" rx="1" />`,
    `<rect x="54" y="10" width="14" height="10" fill="${paper}" stroke="${ink}" stroke-width="2" />`,
  ].join('')
  if (kind === '脚本') return [
    `<rect x="52" y="8" width="16" height="12" fill="${paper}" stroke="${ink}" stroke-width="2" />`,
    `<rect x="6" y="16" width="18" height="4" fill="${accent}" rx="1" />`,
  ].join('')
  return [
    `<rect x="2" y="6" width="20" height="14" fill="${paper}" stroke="${ink}" stroke-width="2" />`,
    `<rect x="54" y="14" width="14" height="6" fill="${accent}" rx="1" />`,
  ].join('')
}

/* 工位底座（显示器左上角为原点）：桌椅显示器常驻，与是否有人无关。 */
const BASE = (s: string) => [
  `<rect x="22" y="4" width="24" height="16" fill="var(--chair${s})" rx="2" />`,
  `<rect x="0" y="24" width="68" height="42" fill="var(--desk${s})" />`,
  `<rect x="0" y="20" width="68" height="6" fill="var(--desk-top${s})" />`,
  `<rect x="18" y="0" width="32" height="20" fill="var(--monitor${s})" rx="2" />`,
  `<rect x="21" y="3" width="26" height="14" fill="var(--monitor-back${s})" />`,
  `<rect x="32" y="20" width="4" height="4" fill="var(--ink${s})" />`,
].join('')

/* 工位：样板坐标，后排 2（远，压暗缩小）、前排 3（近，原色）。
   地板带 y=196..240、中线 218：前排推到 y=180（桌底 246），贴到画框底部
   按钮那条线；后排 y=168、缩到 0.7（桌底≈214），桌身沉进地板约 18px，
   不贴墙地交界线（否则像坐在墙上）。纵深靠尺寸差（1 vs 0.7），不靠上下错位。
   其他房间在这个基准上按房间号做小幅偏移，保持前 3 后 2 的层次关系。 */
const SEATS = [
  { x: 172, y: 168, scale: 0.7, far: true },
  { x: 280, y: 168, scale: 0.7, far: true },
  { x: 118, y: 180, scale: 1, far: false },
  { x: 226, y: 180, scale: 1, far: false },
  { x: 334, y: 180, scale: 1, far: false },
] as const

function seatsFor(room: number) {
  if (room === 0) return SEATS
  return SEATS.map((seat, index) => ({
    x: seat.x + (pick(`seat-x-${room}`, index, 7) - 3) * 5,
    y: seat.y + (pick(`seat-y-${room}`, index, 5) - 2) * 4,
    scale: seat.scale,
    far: seat.far,
  }))
}

/* 人坐在显示器后：头中心在工位局部 (34,-22)，身体下半被桌身遮住。 */
function personSvg(id: string, far: boolean): string {
  const look = appearance(id)
  let skin = SKIN[look.skin]
  let hair = HAIR[look.hairColor]
  let top = TOPS[look.top]
  let accent = ACCENTS[look.accent]
  let ink = INK
  let white = EYE_WHITE
  if (far) {
    skin = dim(skin, 0.78); hair = dim(hair, 0.78); top = dim(top, 0.78)
    accent = dim(accent, 0.78); ink = dim(ink, 0.78); white = dim(white, 0.78)
  }
  return `<g class="person" transform="translate(34 -22)">` + [
    topSvg(look.top, top, ink),
    topTrinketSvg(look.topTrinket, accent, ink),
    `<path d="M-15,20 L-22,33" stroke="${top}" stroke-width="7" stroke-linecap="round" />`,
    `<path d="M15,20 L22,33" stroke="${top}" stroke-width="7" stroke-linecap="round" />`,
    `<circle cx="-22" cy="34" r="3.6" fill="${skin}" />`,
    `<circle cx="22" cy="34" r="3.6" fill="${skin}" />`,
    `<rect x="-4" y="11" width="8" height="7" fill="${skin}" />`,
    `<ellipse cx="-12" cy="2" rx="2.4" ry="3.4" fill="${skin}" />`,
    `<ellipse cx="12" cy="2" rx="2.4" ry="3.4" fill="${skin}" />`,
    `<ellipse cx="0" cy="0" rx="12" ry="13" fill="${skin}" />`,
    hairSvg(look.hair, hair),
    hairTrinketSvg(look.hairTrinket, accent),
    faceSvg(look, ink, white),
  ].join('') + '</g>'
}

/* 墙饰：分高位（y=22~76）与中位（y≈100~118）两层，填满墙 0~196 的空白。
   中位搁板避开后排人物头部（x≈201/309）；全抽象色块/条状，无文字无信息。
   拆成单件是为了给其他房间做小幅位移；拼接顺序与 Lv.0 原图逐字一致。 */
const WALL_DECOR_PIECES = [
  // 高位 6 件，横向均匀铺开
  `<g transform="translate(30 26)"><rect width="68" height="46" fill="var(--decor-sky)" rx="1" /><rect x="3" y="3" width="62" height="40" fill="var(--decor-paper-cool)" /><rect x="6" y="6" width="26" height="16" fill="var(--decor-coral)" opacity="0.75" /><rect x="34" y="6" width="26" height="16" fill="var(--decor-mint)" opacity="0.7" /><rect x="6" y="24" width="26" height="15" fill="var(--decor-honey)" opacity="0.8" /><rect x="34" y="24" width="26" height="15" fill="var(--decor-lilac)" opacity="0.75" /></g>`,
  `<g transform="translate(110 24)"><rect width="34" height="46" fill="var(--decor-honey)" /><rect x="3" y="3" width="28" height="40" fill="var(--decor-paper-warm)" /><circle cx="17" cy="16" r="8" fill="var(--decor-sky)" opacity="0.7" /><rect x="8" y="28" width="18" height="9" fill="var(--decor-coral)" opacity="0.7" /></g>`,
  `<g transform="translate(160 22)"><rect width="84" height="50" fill="var(--decor-mint)" rx="1" /><rect x="3" y="3" width="78" height="44" fill="var(--decor-paper-cool)" /><rect x="7" y="9" width="44" height="3" fill="var(--decor-sky)" /><rect x="7" y="17" width="60" height="3" fill="var(--decor-lilac)" /><rect x="7" y="25" width="36" height="3" fill="var(--decor-coral)" /><rect x="7" y="33" width="52" height="3" fill="var(--decor-honey)" /></g>`,
  `<g transform="translate(252 24)"><rect width="52" height="44" fill="var(--decor-pot)" rx="1" /><rect x="3" y="3" width="46" height="38" fill="var(--decor-paper-warm)" /><rect x="7" y="7" width="12" height="12" fill="var(--decor-coral)" opacity="0.8" /><rect x="24" y="10" width="13" height="11" fill="var(--decor-sky)" opacity="0.75" /><rect x="11" y="24" width="14" height="11" fill="var(--decor-mint)" opacity="0.8" /><rect x="30" y="26" width="11" height="10" fill="var(--decor-honey)" opacity="0.85" /></g>`,
  `<g transform="translate(310 26)"><rect width="68" height="46" fill="var(--decor-lilac)" rx="1" /><rect x="3" y="3" width="62" height="40" fill="var(--decor-paper-cool)" /><rect x="6" y="6" width="26" height="16" fill="var(--decor-sky)" opacity="0.75" /><rect x="34" y="6" width="26" height="16" fill="var(--decor-honey)" opacity="0.8" /><rect x="6" y="24" width="26" height="15" fill="var(--decor-mint)" opacity="0.7" /><rect x="34" y="24" width="26" height="15" fill="var(--decor-coral)" opacity="0.75" /></g>`,
  `<g transform="translate(412 24)"><rect width="68" height="48" fill="var(--decor-coral)" rx="1" /><rect x="3" y="3" width="62" height="42" fill="var(--decor-paper-cool)" /><rect x="6" y="6" width="26" height="16" fill="var(--decor-sky)" opacity="0.75" /><rect x="34" y="6" width="26" height="16" fill="var(--decor-mint)" opacity="0.75" /><rect x="6" y="25" width="26" height="15" fill="var(--decor-honey)" opacity="0.8" /><rect x="34" y="25" width="26" height="15" fill="var(--decor-lilac)" opacity="0.75" /></g>`,
  // 中位搁板 2 条，落在后排人物头两侧的空白区
  `<g transform="translate(30 104)"><rect y="10" width="122" height="4" fill="var(--decor-honey)" /><rect x="4" y="2" width="10" height="8" fill="var(--decor-sky)" rx="1" /><rect x="19" y="0" width="8" height="10" fill="var(--decor-coral)" rx="1" /><rect x="32" y="3" width="12" height="7" fill="var(--decor-mint)" rx="1" /><rect x="50" y="1" width="9" height="9" fill="var(--decor-lilac)" rx="1" /></g>`,
  `<g transform="translate(352 104)"><rect y="10" width="128" height="4" fill="var(--decor-honey)" /><rect x="4" y="1" width="9" height="9" fill="var(--decor-mint)" rx="1" /><rect x="18" y="2" width="11" height="8" fill="var(--decor-lilac)" rx="1" /><rect x="34" y="0" width="7" height="10" fill="var(--decor-sky)" rx="1" /><rect x="46" y="3" width="12" height="7" fill="var(--decor-coral)" rx="1" /><rect x="63" y="1" width="8" height="9" fill="var(--decor-honey)" rx="1" /></g>`,
]

/* 落地装饰：左右平衡，底边压到 y=196 地板线后再下沉 8px，真正踩进地板。
   左侧条状图移到 x=30 附近（前排工位居于 x≥118，不再被挡）；
   右侧柜/绿植放在 x≥440，避开前排最右工位（x=334..402）。 */
const FLOOR_DECOR_PIECES = [
  `<g transform="translate(56 126)"><rect width="45" height="78" fill="var(--decor-honey)" rx="1" /><rect x="4" y="4" width="37" height="70" fill="var(--decor-paper-warm)" /><rect x="6" y="8" width="5" height="62" fill="var(--decor-coral)" /><rect x="13" y="8" width="4" height="62" fill="var(--decor-sky)" /><rect x="19" y="8" width="6" height="62" fill="var(--decor-mint)" /><rect x="27" y="8" width="4" height="62" fill="var(--decor-lilac)" /></g>`,
  `<g transform="translate(30 153)"><rect x="8" y="34" width="14" height="17" fill="var(--decor-pot)" rx="2" /><circle cx="15" cy="26" r="11" fill="var(--decor-leaf)" opacity="0.85" /><circle cx="9" cy="20" r="7" fill="var(--decor-leaf-dark)" opacity="0.7" /><circle cx="21" cy="18" r="8" fill="var(--decor-leaf)" opacity="0.75" /></g>`,
  `<g transform="translate(440 128)"><rect width="48" height="76" fill="var(--decor-sky)" rx="1" /><rect x="4" y="4" width="40" height="68" fill="var(--decor-paper-cool)" /><rect x="7" y="8" width="34" height="2" fill="var(--decor-lilac)" /><rect x="7" y="34" width="34" height="2" fill="var(--decor-lilac)" /><rect x="7" y="60" width="34" height="2" fill="var(--decor-lilac)" /><rect x="20" y="6" width="3" height="4" fill="var(--decor-pot)" /><rect x="20" y="32" width="3" height="4" fill="var(--decor-pot)" /><rect x="20" y="58" width="3" height="4" fill="var(--decor-pot)" /></g>`,
  `<g transform="translate(492 156)"><rect x="8" y="34" width="14" height="17" fill="var(--decor-pot)" rx="2" /><circle cx="15" cy="26" r="11" fill="var(--decor-leaf)" opacity="0.85" /><circle cx="9" cy="20" r="7" fill="var(--decor-leaf-dark)" opacity="0.7" /><circle cx="21" cy="18" r="8" fill="var(--decor-leaf)" opacity="0.75" /></g>`,
]

/* 给房间的装饰件做小幅位移：只动位置不换内容，保证无文字、无信息。 */
function decorFor(room: number, kind: 'wall' | 'floor', pieces: readonly string[]): string {
  if (room === 0) return pieces.join('')
  return pieces.map((piece, index) => {
    const dx = (pick(`${kind}-x-${room}`, index, 7) - 3) * 5
    const dy = (pick(`${kind}-y-${room}`, index, 5) - 2) * 4
    return `<g transform="translate(${dx} ${dy})">${piece}</g>`
  }).join('')
}

/* 地面装饰：放在工位之间的地板空隙，独立于墙面，形成前后层次。
   前排地平线 y≈246（桌底），后排 y≈214；物件底边对齐各自地平线。
   分远/近两组，插入工位层的对应深度，避免后排物件盖住前排桌子。 */
const GROUND_FAR = [
  // 后排两工位之间（x=220..280）：小绿植，底边对齐后排地平线 214
  `<g transform="translate(238 198)"><rect x="6" y="30" width="14" height="16" fill="var(--decor-pot)" rx="2" /><circle cx="13" cy="24" r="10" fill="var(--decor-leaf)" opacity="0.85" /><circle cx="8" cy="18" r="6" fill="var(--decor-leaf-dark)" opacity="0.7" /></g>`,
].join('')

const GROUND_NEAR = [
  // 前排工位1与工位2之间（x=186..226）：矮文件柜，底边 246
  `<g transform="translate(192 204)"><rect width="32" height="42" fill="var(--decor-sky)" rx="2" /><rect x="4" y="5" width="24" height="13" fill="var(--decor-paper-cool)" /><rect x="4" y="22" width="24" height="13" fill="var(--decor-paper-cool)" /><rect x="14" y="10" width="4" height="3" fill="var(--decor-pot)" /><rect x="14" y="27" width="4" height="3" fill="var(--decor-pot)" /></g>`,
  // 前排工位2与工位3之间（x=294..334）：纸箱堆，底边 246
  `<g transform="translate(300 218)"><rect width="30" height="28" fill="var(--decor-honey)" rx="1" /><rect x="3" y="6" width="24" height="2" fill="var(--decor-paper-warm)" /><rect x="3" y="20" width="24" height="2" fill="var(--decor-paper-warm)" /><rect x="14" y="2" width="2" height="3" fill="var(--decor-pot)" /></g>`,
].join('')

/* 房间风格：v0 就是已验过的开局画面；其余房间在同一冷色调里换墙/地/桌深浅。 */
const TONE_BASE: Record<string, string> = {
  'wall': '#E6EEF1', 'floor': '#8FA8AE', 'floor-line': '#7B9399', 'desk': '#5D7A85',
  'desk-top': '#86A3AE', 'chair': '#3F5A62', 'monitor': '#31434A', 'monitor-back': '#40565D',
  'paper': '#E6EEF1', 'accent': '#6F9AA3', 'ink': '#31434A',
  'desk-far': '#4A6169', 'desk-top-far': '#6A848D', 'chair-far': '#31464C',
  'monitor-far': '#253338', 'monitor-back-far': '#314249', 'paper-far': '#BAC9CD',
  'accent-far': '#55777E', 'ink-far': '#253338',
  'decor-sky': '#8FB8C9', 'decor-mint': '#8FBCB4', 'decor-coral': '#D9A095',
  'decor-honey': '#D9C08A', 'decor-lilac': '#ADA6C4',
  'decor-paper-warm': '#F0E6D6', 'decor-paper-cool': '#E4EDF0',
  'decor-leaf': '#7FA98A', 'decor-leaf-dark': '#5F8A6A', 'decor-pot': '#B58B72',
}
const TONE_OVERRIDES: Record<string, string>[] = [
  {},
  { wall: '#E4EDF1', floor: '#8AA4AC', 'floor-line': '#768D94', desk: '#557683', 'desk-top': '#7FA0AA', chair: '#3A545C' },
  { wall: '#E8EEF0', floor: '#92AAB0', 'floor-line': '#7D959B', desk: '#627F87', 'desk-top': '#8BA8B1', chair: '#445F67' },
  { wall: '#E3EBEF', floor: '#87A1AA', 'floor-line': '#748A93', desk: '#52717D', 'desk-top': '#7A99A4', chair: '#38525B' },
  { wall: '#E9F0F2', floor: '#94ACB2', 'floor-line': '#80979E', desk: '#66838B', 'desk-top': '#90ADB5', chair: '#48636B' },
  { wall: '#E2EAEE', floor: '#849EA8', 'floor-line': '#71878F', desk: '#506F7B', 'desk-top': '#7898A3', chair: '#365059' },
]

/* 每张 SVG 的样式用独立类名，避免多房间同时挂载时 :root 互相覆盖。 */
function styleFor(room: number): string {
  const tone = { ...TONE_BASE, ...TONE_OVERRIDES[room % TONE_OVERRIDES.length] }
  const decl = Object.entries(tone).map(([name, value]) => `--${name}:${value}`).join(';')
  return `<style>.ov${room}{${decl}}</style>`
}

export type SceneStaff = { id: string; role: string }

/* 静态层：房间墙面 + 踢脚线 + 装饰，样板坐标。地板不在这里——
   由画布层从地平线铺到画面底部。侧柱只到墙底，不插进地板。 */
function staticLayer(room: number): string {
  return [
    '<rect width="520" height="196" fill="var(--wall)" />',
    '<rect width="11" height="196" fill="var(--desk)" />',
    '<rect x="509" width="11" height="196" fill="var(--desk)" />',
    '<rect y="190" width="520" height="6" fill="var(--desk)" />',
    decorFor(room, 'wall', WALL_DECOR_PIECES),
  ].join('')
}

/* 工位层：每个深度单元内部「员工在下、家具在上」，按远到近绘制。
   工位按 staff.id 稳定分配：同一个人永远坐同一张桌子，离职不会让别人挪位。 */
function stationLayer(staff: SceneStaff[], room: number): string {
  const seats = seatsFor(room)
  const assigned = new Map<number, SceneStaff>()
  const taken = new Set<number>()
  for (const person of staff.slice(0, seats.length)) {
    const home = pick(person.id, 99, seats.length)
    let seat = home
    for (let step = 0; step < seats.length && taken.has(seat); step++) {
      seat = (home + step + 1) % seats.length
    }
    if (taken.has(seat)) continue
    taken.add(seat)
    assigned.set(seat, person)
  }
  const parts: string[] = []
  seats.forEach((seat, index) => {
    const person = assigned.get(index)
    const s = seat.far ? '-far' : ''
    parts.push(`<g transform="translate(${seat.x} ${seat.y}) scale(${seat.scale})">`)
    // 投影统一贴桌身底部（局部 66），强化接地。
    parts.push(`<rect class="shadow" x="-6" y="66" width="80" height="6" fill="var(--ink)" opacity="${seat.far ? 0.09 : 0.14}" />`)
    if (person) parts.push(personSvg(person.id, seat.far))
    parts.push(BASE(s))
    if (person) {
      // 道具颜色按 staff_id 派生，同一个人永远同色；后排压暗。
      let accent = ACCENTS[appearance(person.id).accent]
      let paper = '#E6EEF1'
      let ink = '#31434A'
      if (seat.far) {
        accent = dim(accent, 0.78); paper = dim(paper, 0.78); ink = dim(ink, 0.78)
      }
      parts.push(propsSvg(person.role, accent, paper, ink))
    }
    parts.push('</g>')
    // 地面装饰按深度插入：后排工位画完后放远组，前排画完后放近组。
    if (index === 1) parts.push(GROUND_FAR)
    if (index === seats.length - 1) parts.push(GROUND_NEAR)
  })
  return parts.join('')
}

/* 画布 1024×896（与 scene-plate 契约一致）：取景窗从 y=192 起，高 704。
   剖面 520×240 等比放大后高 bandH；多出的 (704-bandH) 空白按样板墙:地板=196:44
   分配——上方补墙、下方补地板，这样可见窗内墙 575 / 地板 129 = 4.45:1，与样板一致，
   带内所有元素保持等比不变形。地板线在样板 y=196，换算后从此线铺到画面底部。 */
function officeRoomSvg(staff: SceneStaff[], room: number): string {
  const scale = 1024 / 520
  const bandH = 240 * scale
  const extra = 704 - bandH
  const bandY = 192 + extra * (196 / 240)
  const floorY = bandY + 196 * scale
  const seams = [1, 2, 3, 4, 5].map(i => {
    const x = i * (1024 / 6)
    return `<line x1="${x.toFixed(0)}" y1="${floorY.toFixed(1)}" x2="${x.toFixed(0)}" y2="896" stroke="var(--floor-line)" stroke-width="2" opacity="0.35" />`
  }).join('')
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 896" preserveAspectRatio="xMidYMax meet" aria-hidden="true">',
    styleFor(room),
    `<g class="ov${room}">`,
    '<rect width="1024" height="896" fill="var(--wall)" />',
    `<rect y="${floorY.toFixed(1)}" width="1024" height="${(896 - floorY).toFixed(1)}" fill="var(--floor)" />`,
    seams,
    `<g transform="translate(0 ${bandY.toFixed(1)}) scale(${scale.toFixed(4)})">`,
    staticLayer(room),
    stationLayer(staff, room),
    decorFor(room, 'floor', FLOOR_DECOR_PIECES),
    '</g>',
    '</g>',
    '</svg>',
  ].join('')
}

/* 兼容原调用：只取第一间（开局房）。 */
export function officeSceneSvg(staff: SceneStaff[]): string {
  return officeRoomSvg(staff, 0)
}

/* 场地容量每满 5 人多亮一间：核心编制 4/8/12/16/20/24/30 → 房间 1/2/3/4/4/5/6。
   人按 id 稳定落到全局座位，换房间不换造型；每间房 1024×896，靠横向滑动查看。 */
export function officeSceneSvgs(staff: SceneStaff[], capacity = 4): string[] {
  const rooms = Math.min(6, Math.max(1, Math.ceil(capacity / SEATS.length)))
  const seats: (SceneStaff | undefined)[] = Array(rooms * SEATS.length).fill(undefined)
  for (const person of staff.slice(0, seats.length)) {
    const home = pick(person.id, 99, seats.length)
    let seat = home
    for (let step = 0; step < seats.length && seats[seat]; step++) {
      seat = (home + step + 1) % seats.length
    }
    if (seats[seat]) continue
    seats[seat] = person
  }
  return Array.from({ length: rooms }, (_, room) => {
    const inRoom = seats.slice(room * SEATS.length, (room + 1) * SEATS.length)
      .filter((person): person is SceneStaff => Boolean(person))
    return officeRoomSvg(inRoom, room)
  })
}
