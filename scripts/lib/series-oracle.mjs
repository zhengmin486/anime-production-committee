// 续作商业基础继承的独立手算口径，与 packages/game-core/src/v4/runtime.cpp 的 series_factor 一致。
// 权威规则：docs/canon/GAME_RULES.md「前作积累与续作系数」。
// 区间门槛、三档权重与档位系数均为 M7_TEMP，待 #65 IP 标定与 #54/#64 经济口径复核。
export const SERIES_NEUTRAL_FACTOR = 1000
export const SERIES_TIER_PERMILLE = [880, 1000, 1080, 1180, 1300]  // 档位 -1/0/1/2/3
export const SERIES_ACC_WEIGHTS = [600, 300, 100]                   // 最近→最远，只取三部前作
export const SERIES_BAND_RATIO_PERMILLE = [300, 550, 750, 900]
export const SERIES_TIER_BOUNDARIES = [800, 1600, 2400, 3200]

// 前作 BD 质量兑现率 = bd_dvd 渠道明细的 quality_factor（200-1040‰），落在区间里累计成 0-4 固定积累值。
// 不用 bd_gross / potential：毛收入已含题材热度、公司声望与前作系数，GAME_RULES 明确前作积累只受质量影响。
export const seriesAccumulation = (record) => {
  const realization = record.channel_breakdown?.find((line) => line.window === 'bd_dvd')?.quality_factor ?? 0
  if (realization <= 0) return 0
  return SERIES_BAND_RATIO_PERMILLE.filter((threshold) => realization >= threshold).length
}

// priorRecords 按交付先后给出同系列已完成作品，最后一项是最近一部；genre 是本部主要题材。
export const seriesTierFrom = (priorRecords, genre) => {
  if (priorRecords.length === 0) return 0
  let weighted = 0
  let weightSum = 0
  for (let offset = 0; offset < priorRecords.length && offset < SERIES_ACC_WEIGHTS.length; ++offset) {
    weighted += seriesAccumulation(priorRecords[priorRecords.length - 1 - offset]) * SERIES_ACC_WEIGHTS[offset]
    weightSum += SERIES_ACC_WEIGHTS[offset]
  }
  const averageMilli = Math.floor((weighted * 1000 + Math.floor(weightSum / 2)) / weightSum)
  let tier = -1
  for (const boundary of SERIES_TIER_BOUNDARIES) if (averageMilli >= boundary) ++tier
  const priorGenre = priorRecords[priorRecords.length - 1].genre
  if (priorGenre && genre && priorGenre !== genre) tier = Math.max(-1, tier - 1)
  return tier
}

export const seriesBaseFactor = (priorRecords, genre) => SERIES_TIER_PERMILLE[seriesTierFrom(priorRecords, genre) + 1]

// 用 BD 质量兑现率（quality_factor，Runtime 上限 1040‰）和题材构造前作事实，供边界用例手算。
export const syntheticPrior = (realizationPermille, genre = 'sf') => ({
  genre,
  channel_breakdown: [{ window: 'bd_dvd', quality_factor: realizationPermille }]
})
