// #281 通用随机内容卡：以声明式规则表达一类内容，程序在规则边界内生成具体实例。
// 与固定卡（content/projects/*.json）区别：固定卡是已确定的作品身份；通用卡是生成边界。
// 与通用模板（content/templates/*.json）区别：模板只给基准与扰动区间，不含作品身份的组合规则。
//
// 随机坐标独立：Stream.misc + purpose=hashText('generic_content')，与 market/production/quality/event
// 等业务用途分离；不读取未来状态，不扰动既有随机坐标。生成结果必须先通过 validateInstance，
// 再经 project-content 的正式加载器校验，才能进入业务内容池。
import { draw, hashText, Stream } from './coordinate-random.mjs'

export const GENERIC_PURPOSE = hashText('generic_content')
export const GENERIC_STREAM = Stream.misc
export const GENERIC_CARD_SCHEMA = 1

export class GenericCardError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'GenericCardError'
    this.code = code
  }
}

const FIELDS = ['source_type', 'blueprint_id', 'scale', 'tier', 'episode_count', 'genre', 'target_quality', 'name_head', 'name_tail', 'logline_head', 'logline_tail']
const CANDIDATE_FIELDS = ['source_type', 'blueprint_id', 'scale', 'tier', 'episode_count', 'genre', 'name_head', 'name_tail', 'logline_head', 'logline_tail']
const RANGE_FIELDS = ['target_quality']

export function validateCard(card) {
  const issues = []
  if (card?.schema_version !== GENERIC_CARD_SCHEMA) issues.push('schema_version 必须为 1')
  if (typeof card?.card_id !== 'string' || !card.card_id) issues.push('card_id 必须是非空字符串')
  if (!['original', 'market'].includes(card?.kind)) issues.push('kind 必须是 original 或 market')
  if (!Number.isInteger(card?.revision) || card.revision < 1) issues.push('revision 必须是正整数')
  if (!card?.fixed || typeof card.fixed !== 'object') issues.push('fixed 必须是对象')
  if (!card?.candidates || typeof card.candidates !== 'object') issues.push('candidates 必须是对象')
  if (card?.ranges != null && typeof card.ranges !== 'object') issues.push('ranges 必须是对象')
  if (card?.depends != null && !Array.isArray(card.depends)) issues.push('depends 必须是数组')
  if (card?.derive?.spec_from !== 'blueprint_id') issues.push('derive.spec_from 必须为 blueprint_id')
  const specs = card?.blueprint_specs
  if (!specs || typeof specs !== 'object' || Array.isArray(specs)) issues.push('blueprint_specs 必须是对象')
  else {
    const ids = card?.candidates?.blueprint_id ?? []
    for (const id of ids) {
      const spec = specs[id]
      if (!spec || typeof spec.scale !== 'string' || typeof spec.tier !== 'string' || !Number.isInteger(spec.episode_count) || spec.episode_count < 1) {
        issues.push(`blueprint_specs.${id} 必须给 scale/tier/episode_count`)
      }
    }
  }

  for (const field of CANDIDATE_FIELDS) {
    const pool = card?.candidates?.[field]
    if (pool === undefined) continue
    if (!Array.isArray(pool) || pool.length === 0 ||
        !pool.every((value) => typeof value === 'string' || Number.isInteger(value))) {
      issues.push(`candidates.${field} 必须是非空字符串或整数数组`)
    }
  }
  for (const field of RANGE_FIELDS) {
    const range = card?.ranges?.[field]
    if (range === undefined) continue
    if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isInteger) || range[0] < 0 || range[1] < range[0]) {
      issues.push(`ranges.${field} 必须是 [min,max] 且 0<=min<=max`)
    }
  }
  for (const [index, rule] of (card?.depends ?? []).entries()) {
    if (!rule || typeof rule !== 'object') { issues.push(`depends[${index}] 必须是对象`); continue }
    if (typeof rule.when_field !== 'string' || !Array.isArray(rule.when_in) || rule.when_in.length === 0) {
      issues.push(`depends[${index}].when_field/when_in 必须给非空条件`)
    }
    if (typeof rule.target_field !== 'string' || !Array.isArray(rule.allow) || rule.allow.length === 0) {
      issues.push(`depends[${index}].target_field/allow 必须给非空允许集合`)
    }
  }
  const derive = card?.derive ?? {}
  for (const key of ['name', 'logline']) {
    if (!Array.isArray(derive[key]) || derive[key].length < 2 || !derive[key].every((field) => typeof field === 'string')) {
      issues.push(`derive.${key} 必须是至少两个字段名的数组`)
    }
  }
  return issues
}

// 条件依赖在抽取前收窄候选池：先决字段先抽，依赖字段只从允许集合中取，
// 因此同一次生成不会因抽到不允许的组合而失败；池被收窄到空才明确失败。
function resolveField(field, card, seed, week, index, slot, resolved) {
  if (card.fixed?.[field] !== undefined) return card.fixed[field]
  const roll = draw(seed, week, GENERIC_STREAM, GENERIC_PURPOSE, index * 64 + slot)
  const basePool = card.candidates?.[field]
  if (basePool !== undefined) {
    let pool = basePool
    for (const rule of card.depends ?? []) {
      if (rule.target_field !== field || !rule.when_in.includes(resolved[rule.when_field])) continue
      pool = pool.filter((value) => rule.allow.includes(value))
    }
    if (pool.length === 0) {
      throw new GenericCardError('EMPTY_POOL', `字段 ${field} 在条件依赖收窄后候选池为空`)
    }
    return pool[roll % pool.length]
  }
  const range = card.ranges?.[field]
  if (range !== undefined) return range[0] + (roll % (range[1] - range[0] + 1))
  throw new GenericCardError('UNRESOLVED_FIELD', `字段 ${field} 既无固定值也无候选/范围`)
}

const joinText = (values, separator) => values.filter((value) => typeof value === 'string' && value !== '').join(separator)

export function instantiate(seed, week, index, card, options = {}) {
  const issues = validateCard(card)
  if (issues.length > 0) throw new GenericCardError('INVALID_CARD', `通用卡规则无效：${issues.join('；')}`)
  if (!Number.isInteger(seed) || !Number.isInteger(week) || !Number.isInteger(index) || index < 0) {
    throw new GenericCardError('INVALID_COORDINATE', 'seed/week/index 必须是整数且 index 非负')
  }

  const instance = {}
  FIELDS.forEach((field, slot) => {
    if (card.fixed?.[field] === undefined && card.candidates?.[field] === undefined && card.ranges?.[field] === undefined) return
    instance[field] = resolveField(field, card, seed, week, index, slot, instance)
  })

  const spec = card.blueprint_specs?.[instance.blueprint_id]
  if (!spec) throw new GenericCardError('UNRESOLVED_FIELD', `蓝图 ${instance.blueprint_id} 缺少规模/集数推导`)
  instance.scale = spec.scale
  instance.tier = spec.tier
  instance.episode_count = spec.episode_count

  instance.name = joinText(card.derive.name.map((field) => instance[field]), '')
  instance.logline = joinText(card.derive.logline.map((field) => instance[field]), '')
  instance.id = `${card.card_id}_r${card.revision}_w${week}_i${index}_s${seed}`
  instance.generic_card_id = card.card_id
  instance.generic_revision = card.revision
  instance.generic_seed = seed
  instance.generic_week = week
  instance.generic_index = index
  if (options.generated_at !== undefined) instance.generated_at = options.generated_at
  return instance
}

export function validateInstance(instance) {
  const issues = []
  for (const field of ['id', 'name', 'source_type', 'blueprint_id', 'scale', 'tier', 'genre', 'logline']) {
    if (typeof instance?.[field] !== 'string' || instance[field] === '') issues.push(`缺少 ${field}`)
  }
  for (const key of ['generic_card_id', 'generic_seed', 'generic_week', 'generic_index', 'generic_revision']) {
    if (instance?.[key] === undefined) issues.push(`缺少生成来源 ${key}`)
  }
  if (!Number.isInteger(instance?.episode_count) || instance.episode_count < 1) issues.push('episode_count 必须为正整数')
  if (Number.isInteger(instance?.target_quality) && (instance.target_quality < 0 || instance.target_quality > 100)) {
    issues.push('target_quality 必须在 0..100')
  }
  return issues
}

export function generateBatch(card, seeds, week, count, options = {}) {
  const results = []
  const seen = new Set()
  for (const seed of seeds) {
    for (let index = 0; index < count; index++) {
      const instance = instantiate(seed, week, index, card, options)
      const issues = validateInstance(instance)
      if (issues.length > 0) {
        throw new GenericCardError('INVALID_INSTANCE', `${instance.id} 未通过完整校验：${issues.join('；')}`)
      }
      if (seen.has(instance.id)) throw new GenericCardError('DUPLICATE_ID', `重复实例 id ${instance.id}`)
      seen.add(instance.id)
      results.push(instance)
    }
  }
  return results
}
