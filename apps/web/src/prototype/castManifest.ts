// 占位小人清单。生成器 `scripts/art/cast_generate.py`（取色自 `scripts/art/pixel_pipeline.py` 里的 Casting 表），
// 素材落在 `public/assets/pixel/cast/placeholder/`。正式小人到位后同名替换文件即可，这里不用动。

/* §3.1 的 64 画布口径：画布 64、四帧待机、6fps；人占高 60 画布 px，配 CAST_ZOOM 2 正好 120。 */
export const CAST_CANVAS = 64
export const CAST_FRAMES = 4
export const CAST_FPS = 6
export const CAST_DIR = '/assets/pixel/cast/placeholder'

export type CastEntry = { readonly role: string; readonly hairLen: 'short' | 'long'; readonly portrait?: string }

// portrait 只有两张：仓库里现有的半身立绘经 `scripts/art/pixel_pipeline.py` 改造后绑到最接近的职业。
// 其余职业留空，档案页继续用色块占位——同一个人的小人与立绘必须来自同一条目，不然会"换个页面换个人"。
const CAST_ENTRIES = [
  { role: 'director', hairLen: 'short' },
  { role: 'episode', hairLen: 'short' },
  { role: 'script', hairLen: 'short' },
  { role: 'animation', hairLen: 'short' },
  { role: 'photo', hairLen: 'short' },
  { role: 'music', hairLen: 'long' },
  { role: 'voice', hairLen: 'long' },
  { role: 'art', hairLen: 'long', portrait: '/assets/pixel/portraits/processed/bust-b-cardigan-art.png' },
  { role: 'producer', hairLen: 'short', portrait: '/assets/pixel/portraits/processed/bust-a-suit-producer.png' },
] as const satisfies readonly CastEntry[]


// 按 staff id 的稳定散列取一套外观：同一个人永远同一配色与发型，
// 换人、招人、切视图都不会重新洗牌——§四 记过的「每次打开换一张脸」就是这个坑。
// 正式素材按职业/人物绑定后，这个函数换成查表，调用点不动。
const hashId = (staffId: string) => [...staffId].reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) >>> 0, 7)

export const castEntryFor = (staffId: string): CastEntry => CAST_ENTRIES[hashId(staffId) % CAST_ENTRIES.length]

export const castSpriteUrl = (entry: CastEntry) => `${CAST_DIR}/staff_${entry.role}_${entry.hairLen}_stand.png`
