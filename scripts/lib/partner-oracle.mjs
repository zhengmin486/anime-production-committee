// v4 伙伴名册与解锁规则参考实现（oracle，纯函数）。
//
// 定位与 scripts/lib/recruit-oracle.mjs 相同：不是游戏运行时，而是规则样本。
// C++ 侧的 initial_partners()/unlock_partners()（packages/game-core/src/v4/runtime.cpp）
// 必须与本模块逐字段一致；规则要改先改 M0_CONTRACT_FREEZE 与 DECISION_LOG，再改实现。
//
// 契约依据：M0:67 partners: Partner[]、M0:99 Partner 权威字段（8 个，渠道唯一）、
// DEC-MARKET-005（伙伴目录属内容层）、issue #6 B 方案（R1：目录化 + 门槛解锁）。
//
// 门槛数值是 [M7_TEMP] 标定：unlock.min_company_reputation 只影响"何时可合作"，
// 不改变 M0 的字段语义、命令表与错误码。
//
// 随机：本模块不消费坐标随机，纯内容投影，因此与 seed 无关。

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// M0:99 冻结的 Partner 权威字段顺序，多一个少一个都是契约破坏。
export const PARTNER_FIELDS = Object.freeze([
  'id', 'name', 'type', 'channels', 'prestige', 'relationship', 'history', 'status',
])

export const PARTNER_TYPES = Object.freeze(['tv', 'publisher', 'toy', 'music', 'streaming', 'studio'])

export const PARTNER_CHANNELS = Object.freeze([
  'domestic_streaming', 'overseas', 'merchandise', 'music', 'tv', 'publishing',
])

export function loadPartnerCatalog(root = 'content/partners') {
  const files = readdirSync(root).filter((name) => name.endsWith('.json')).sort()
  return files
    .map((file) => ({ file, doc: JSON.parse(readFileSync(join(root, file), 'utf8')) }))
    .sort((a, b) => a.doc.catalog_order - b.doc.catalog_order)
    .map(({ doc }) => doc)
}

// 初始名册：按 catalog_order 排序，只投影 8 个权威字段，history 恒为空。
export function initialPartners(root = 'content/partners') {
  return loadPartnerCatalog(root).map((doc) => ({
    id: doc.id,
    name: doc.name,
    type: doc.type,
    channels: [...doc.channels],
    prestige: doc.prestige,
    relationship: doc.relationship,
    history: [],
    status: doc.status,
  }))
}

export function partnerUnlockReputation(partnerId, root = 'content/partners') {
  const doc = loadPartnerCatalog(root).find((entry) => entry.id === partnerId)
  return doc?.unlock?.min_company_reputation ?? 0
}

// 周结算解锁：仅把 unavailable 且门槛已达成（门槛 > 0）的伙伴翻成 known，其余零变化。
export function unlockPartners(partners, reputation) {
  const thresholds = new Map(loadPartnerCatalog().map((doc) => [doc.id, doc.unlock?.min_company_reputation ?? 0]))
  return partners.map((partner) => {
    const threshold = thresholds.get(partner.id) ?? 0
    if (partner.status !== 'unavailable' || threshold <= 0 || reputation < threshold) return partner
    return { ...partner, status: 'known' }
  })
}
