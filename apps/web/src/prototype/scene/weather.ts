/**
 * 办公室天气表现（#369）。
 *
 * 纯表现状态，不进 V4 核心、不改规则与存档：只按周号决定背景呈现白天/阴天/雨天之一。
 * 用确定性伪随机而非 Math.random：每次推进换一种、相邻两周不重复，
 * 且同周内重渲染或刷新页面不会突然变天。
 */

export type Weather = 'day' | 'overcast' | 'rain'

const WEATHERS: readonly Weather[] = ['day', 'overcast', 'rain']

/** 整数混洗，把连续周号打散成均匀分散的哈希值。 */
function hashWeek(week: number): number {
  let h = Math.imul((week ^ 0x9e3779b9) >>> 0, 0x85ebca6b) >>> 0
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35) >>> 0
  h ^= h >>> 16
  return h >>> 0
}

/** 给定周号返回天气；保证与前一周不同，避免推进后看起来没变化。 */
export function weatherForWeek(week: number): Weather {
  const target = Math.max(1, Math.floor(week))
  let current = WEATHERS[hashWeek(1) % WEATHERS.length]
  for (let w = 2; w <= target; w++) {
    const h = hashWeek(w)
    const index = h % WEATHERS.length
    if (WEATHERS[index] === current) {
      // 撞上上一周时，从其余两种里按哈希低位再选一次
      current = WEATHERS[(index + 1 + ((h >>> 5) % 2)) % WEATHERS.length]
    } else {
      current = WEATHERS[index]
    }
  }
  return current
}
