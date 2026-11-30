// 事件卡展示元数据：由 scripts/build-event-catalog.mjs 从内容卡生成。
// 这里只读，不写 GameState、不参与存档哈希；C++ 内核仍是运行时唯一权威。
import cards from './eventCards.generated.json'
import type { LabelMap } from './labels'

export interface V4EventCardView {
  id: string
  description: string
  foreshadow: string
  category: string
  polarity: string
  tier: string
}

const byId = new Map<string, V4EventCardView>(
  (cards as V4EventCardView[]).map((card) => [card.id, card]),
)

export const eventCardOf = (id: string): V4EventCardView | undefined => byId.get(id)

export const eventCategoryNames: LabelMap = {
  personnel: '人事', quality: '质量', budget: '资金', schedule: '工期',
}

export const eventPolarityNames: LabelMap = {
  negative: '麻烦', positive: '机会',
}

export const eventTierNames: LabelMap = {
  normal: '常规', major: '重大',
}
