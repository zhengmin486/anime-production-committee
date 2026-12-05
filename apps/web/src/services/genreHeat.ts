// C-17（2026-12-04 zm 裁决）：Offer 题材与 Market 热度是两套分类，只允许通过显式映射
// 关联；禁止字符串同名、默认值或隐式 fallback。权重为 [M7_TEMP] 候选内容（每组和 1000‰），
// 与 packages/game-core/src/v4/runtime.cpp kGenreHeatWeights、scripts/lib/market-oracle.mjs
// GENRE_HEAT_WEIGHTS 同表同值。

export const HEAT_DIMENSIONS = ['sf', 'drama', 'family', 'romance'] as const
export type HeatDimension = (typeof HEAT_DIMENSIONS)[number]

export const HEAT_LEVELS = ['low', 'mid', 'high', 'boom'] as const
export type HeatLevel = (typeof HEAT_LEVELS)[number]

export const GENRE_HEAT_WEIGHTS: Record<string, ReadonlyArray<readonly [HeatDimension, number]>> = {
  action: [['sf', 600], ['drama', 400]],
  fantasy: [['family', 500], ['drama', 300], ['romance', 200]],
  scifi: [['sf', 800], ['drama', 200]],
  daily: [['family', 400], ['romance', 400], ['drama', 200]],
  idol: [['romance', 600], ['drama', 200], ['family', 200]],
  sports: [['drama', 600], ['family', 400]],
}

export type HeatTable = Record<string, { level: string; changed_week: number }>

const NEUTRAL_PERMILLE = 1000

// 档位 → 千分比；非法或缺失档位返回 0，表示该维度不参与加权，不用 mid 伪装成有效热度。
export function heatLevelPermille(level: string | undefined): number {
  if (level === 'boom') return 1200
  if (level === 'high') return 1100
  if (level === 'mid') return NEUTRAL_PERMILLE
  if (level === 'low') return 900
  return 0
}

// 加权热度（‰）。未映射题材或关联维度全部缺失时返回中性 1000。
export function genreHeatFactor(heat: HeatTable, genre: string): number {
  const weights = GENRE_HEAT_WEIGHTS[genre]
  if (!weights) return NEUTRAL_PERMILLE
  let weighted = 0
  let totalWeight = 0
  for (const [dimension, weight] of weights) {
    const permille = heatLevelPermille(heat[dimension]?.level)
    if (permille === 0) continue
    weighted += permille * weight
    totalWeight += weight
  }
  if (totalWeight === 0) return NEUTRAL_PERMILLE
  return Math.floor(weighted / totalWeight)
}

// 加权结果落到四档之一，用于界面文案；未映射题材返回 null（界面显示占位符）。
export function genreHeatLevel(heat: HeatTable, genre: string): HeatLevel | null {
  if (!GENRE_HEAT_WEIGHTS[genre]) return null
  const permille = genreHeatFactor(heat, genre)
  if (permille >= 1150) return 'boom'
  if (permille >= 1050) return 'high'
  if (permille >= 950) return 'mid'
  return 'low'
}

// 原型三态展示（hot/warm/cold）：沿用既有配色枚举，只换数据来源。
export function genreHeatTone(heat: HeatTable, genre: string): 'hot' | 'warm' | 'cold' {
  const permille = genreHeatFactor(heat, genre)
  if (permille >= 1050) return 'hot'
  if (permille <= 950) return 'cold'
  return 'warm'
}
