// 原创企划卡 → 员工原创提案通道（裁决二，issue #235）。
//
// 按项目来源分轨，不把企划卡和市场 Offer 合并成一种项目卡：
// - source_type="original" 且规模有已注册蓝图的企划卡，才可能成为员工原创提案；
// - 改编（manga/light_novel/game）与外部商业合作一律走市场 Offer，不进这条通道；
// - 经济字段（预算/工期/定金/工作量）不在卡片目录里投影，运行期一律按 DEC-PROD-006 矩阵
//   与 create_custom_offer 同一口径现算，避免「卡上设定值」与「矩阵权威值」两套账。
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { draw, hashText, Stream } from './coordinate-random.mjs'

// 卡片侧只投影「作品设定」，不投影经济数值；投影顺序即目录里的字段顺序。
export const PROPOSAL_FIELDS = ['id', 'name', 'source_type', 'scale', 'tier', 'genre', 'logline', 'blueprint_id']
// 与 runtime.cpp create_custom_offer 的 scale 枚举一致（剧场版无已注册蓝图）。
export const DRAFT_SCALES = ['ova', 'short', 'tv']

/**
 * 读取可作为员工原创提案的企划卡。
 * @param {Set<string>} registeredBlueprints 已注册蓝图 id 集合
 */
export function loadOriginalProjectCards(registeredBlueprints, dir = 'content/projects') {
  const cards = []
  const skipped = []
  const issues = []
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const scope = `${dir}/${file}`
    const doc = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    if (doc.id !== file.replace(/\.json$/, '')) issues.push(`${scope}: id 与文件名不一致`)
    if (doc.source_type !== 'original') {
      skipped.push({ file: scope, reason: `来源为 ${doc.source_type}，属改编/商业合作，走市场 Offer` })
      continue
    }
    if (!DRAFT_SCALES.includes(doc.scale)) {
      skipped.push({ file: scope, reason: `规模 ${doc.scale} 无已注册矩阵行/蓝图（create_custom_offer 同样拒绝）` })
      continue
    }
    if (doc.blueprint_status !== 'registered' || !registeredBlueprints.has(doc.blueprint_id)) {
      skipped.push({ file: scope, reason: `蓝图 ${doc.blueprint_id} 未注册（blueprint_status=${doc.blueprint_status}）` })
      continue
    }
    for (const field of ['title', 'scale', 'tier', 'genre', 'logline', 'blueprint_id']) {
      if (typeof doc[field] !== 'string' || doc[field] === '') issues.push(`${scope}: 缺少提案必需字段 ${field}`)
    }
    // 卡片用 title 承载作品名，运行时草稿字段名仍是 name（与市场 offer 同名）。
    cards.push({ id: doc.id, name: doc.title, source_type: doc.source_type, scale: doc.scale,
      tier: doc.tier, genre: doc.genre, logline: doc.logline, blueprint_id: doc.blueprint_id })
  }
  cards.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const seen = new Set()
  for (const card of cards) {
    if (seen.has(card.id)) issues.push(`${dir}: 提案卡 id 重复 ${card.id}`)
    seen.add(card.id)
  }
  return { cards, skipped, issues }
}

export const PROPOSAL_PURPOSE_TEXT = 'staff_proposal'
// [M7_TEMP] 提案节奏与窗口，最终标定归 #59/M7；与 runtime.cpp 同值同义。
export const PROPOSAL_EVERY_WEEKS = 3
export const PROPOSAL_WINDOW_WEEKS = 4
export const DRAFT_MIN_REPUTATION = 120   // = runtime.cpp kDraftMinReputation

/**
 * 与 C++ `refresh_staff_proposal` 同式的提案供给判定。
 * @param {{seed:number, week:number, cards:object[], rosterIds:string[], draftName:string|null, reputation:number}} ctx
 * @returns {object|null} 命中时返回提案槽内容（含 id/expires_week），未命中返回 null
 */
export function staffProposalFor({ seed, week, cards, rosterIds, draftName = null, reputation }) {
  const purpose = hashText(PROPOSAL_PURPOSE_TEXT)
  const eligible = cards.filter((card) => draftName === null || card.name !== draftName)
  const proposers = [...rosterIds].sort()
  if (eligible.length === 0 || proposers.length === 0 || reputation < DRAFT_MIN_REPUTATION) return null
  if (draw(seed, week, Stream.market, purpose, 0) % PROPOSAL_EVERY_WEEKS !== 0) return null
  const card = eligible[draw(seed, week, Stream.market, purpose, 1) % eligible.length]
  const proposedBy = proposers[draw(seed, week, Stream.market, purpose, 2) % proposers.length]
  return {
    id: `staff_proposal_${week}`,
    card_id: card.id,
    name: card.name,
    source: 'original',
    scale: card.scale,
    genre: card.genre,
    logline: card.logline,
    proposed_by: proposedBy,
    proposed_week: week,
    expires_week: week + PROPOSAL_WINDOW_WEEKS
  }
}
