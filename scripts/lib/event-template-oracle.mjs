// 通用事件模板坐标式随机实例化（Issue #186）。
// 使用与 kernel.cpp / recruit-oracle / market-oracle 相同的 coordinate-random.mjs，
// 保证同 (seed, week, index, template_id) 可复现且实例 100% 通过 event-schema.mjs 校验。

import { Stream, hashText, draw } from './coordinate-random.mjs'

export const EVENT_TEMPLATE_PURPOSE = hashText('event_template')

function drawRange(seed, week, purpose, index, slot, [minV, maxV]) {
  if (minV === maxV) return minV
  const lo = Math.min(minV, maxV)
  const hi = Math.max(minV, maxV)
  const roll = draw(seed, week, Stream.event, purpose, index * 32 + slot)
  return lo + (roll % (hi - lo + 1))
}

function roundTo(value, step) {
  if (step <= 1) return value
  const rounded = Math.round(value / step) * step
  if (rounded === 0 && value !== 0) return value > 0 ? step : -step
  return rounded
}

export function instantiateEventFromTemplate(seed, week, index, template) {
  const purpose = EVENT_TEMPLATE_PURPOSE
  const priority = drawRange(seed, week, purpose, index, 0, template.priority_range ?? [30, 60])
  const randomWeight = drawRange(seed, week, purpose, index, 1, template.random_weight_range ?? [50, 100])
  const threshold = drawRange(seed, week, purpose, index, 2, template.trigger.threshold_range)

  let slotCursor = 4
  const options = (template.options_template ?? []).map((opt) => {
    const rawCost = drawRange(seed, week, purpose, index, slotCursor++, opt.cost_range ?? [0, 0])
    const cost = rawCost === 0 ? 0 : Math.min(2000000, Math.max(0, roundTo(rawCost, 1000)))
    const effects = (opt.effects ?? []).map((eff) => {
      let val = drawRange(seed, week, purpose, index, slotCursor++, eff.value_range)
      if (eff.target === 'funds') {
        val = roundTo(val, 1000)
        if (Math.abs(val) > 2000000) val = val > 0 ? 2000000 : -2000000
      }
      if (val === 0) val = eff.value_range[0] >= 0 ? 1 : -1
      const built = {
        scope: eff.scope,
        target: eff.target,
        value: val,
      }
      if (eff.stage !== undefined) built.stage = eff.stage
      return built
    })
    return {
      id: opt.id,
      label: opt.label,
      kind: opt.kind,
      cost,
      effects,
    }
  })

  const abandonOpt = options.find((o) => o.kind === 'abandon')
  const card = {
    schema_version: 1,
    id: `${template.template_id}_w${week}_i${index}`,
    name: template.name_template,
    scope: template.scope,
    category: template.category,
    polarity: template.polarity,
    tier: template.tier,
    tag: template.category,
    stages: [...(template.stages ?? [])],
    priority,
    cooldown_weeks: template.tier === 'major' ? 0 : (template.cooldown_weeks ?? 6),
    once_per_project: template.tier === 'major' ? true : Boolean(template.once_per_project),
    random_weight: randomWeight,
    expires_weeks: template.polarity === 'negative' ? (template.expires_weeks ?? 2) : 0,
    trigger: {
      metric: template.trigger.metric,
      op: template.trigger.op,
      threshold,
    },
    description: template.description_template,
    options,
  }
  if (card.expires_weeks > 0 && abandonOpt) {
    card.timeout_option_id = abandonOpt.id
  }
  return card
}
