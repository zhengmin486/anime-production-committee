// 开局种子：优先吃 ?seed=，否则每次开局取一个新的随机值。
// 非法 seed 不抛错——标题页上点「开始经营」必须能进游戏，不能因为 URL 写错就白屏。
// 复盘与截图需要固定局面时，在地址后面补 ?seed=20261127。
const seedInRange = (value: number): boolean => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff

export function resolveSeed(): number {
  const values = new URLSearchParams(window.location.search).getAll('seed')
  if (values.length === 1 && /^\d+$/.test(values[0])) {
    const value = Number(values[0])
    if (seedInRange(value)) return value
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    return crypto.getRandomValues(new Uint32Array(1))[0]
  }
  return 20261127
}
