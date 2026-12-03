#!/usr/bin/env node
// 校验市场契约用例：oracle 在 scripts/lib/market-oracle.mjs，逐条比对期望。
// 用法: node scripts/check-market-cases.mjs [用例文件]
//
// 与 check-handover-cases.mjs 同定位：规则样本，不是运行时。
// C++ 领域实现必须给出同一结论；改规则先改用例与 M0 §14.13，再改实现。
import { readFileSync } from 'node:fs'
import {
  initialMarket, topUpMarket, expireOffers, releaseExpiredLocks,
  lockOffer, depositAmount, startWorkCash, isIdReuse, generateOffer, heatLevel, HEAT_LEVELS,
  capacityCentiPerWeek, capacityLimitCenti, minProfitableBudget, OPENING_CORE_SLOTS,
  competitorRoster, applyCompetition, MATRIX_CELLS,
} from './lib/market-oracle.mjs'

const path = process.argv[2] || 'docs/fixtures/market_cases.json'

let doc
try {
  doc = JSON.parse(readFileSync(path, 'utf8'))
} catch (error) {
  console.error(`无法读取或解析 ${path}: ${error.message}`)
  process.exit(1)
}

function actual(testCase) {
  const { op, input } = testCase
  switch (op) {
    case 'initial':
      return { count: initialMarket(input.seed, { params: input.params }).length }
    case 'topup': {
      const result = topUpMarket(input.slots, input.seed, input.week, { params: input.params })
      const kept = result.slots.filter((o) => input.slots.some((b) => b.id === o.id))
      return {
        kept_identical: kept.every((o) => JSON.stringify(input.slots.find((b) => b.id === o.id)) === JSON.stringify(o)),
        added_count: result.added_ids.length,
        total: result.slots.length,
      }
    }
    case 'expire':
      return { remaining_ids: expireOffers(input.slots, input.week).map((o) => o.id) }
    // issue #6 A（R1）：竞争挤压的机会窗口。只读 genre/min_reputation/locked_until。
    case 'competition': {
      const reputation = input.reputation ?? 100
      const roster = competitorRoster(input.seed, input.week)
      const out = applyCompetition(input.slots, input.market ?? {}, roster, input.week, reputation)
      return {
        seats: roster.length,
        focus_genres: roster.map((rival) => rival.focus_genre),
        pressures: roster.map((rival) => rival.pressure_permille),
        min_reputations: out.slots.map((offer) => offer.min_reputation),
        acceptable: out.slots.filter((offer) => offer.min_reputation <= reputation).length,
        // 本轮无竞品时，名册必须原样沿用上一轮（同一引用即未重建）
        competitors_kept: out.competitors === (roster.length > 0 ? roster : (input.market?.competitors ?? [])),
        last_competition_round: out.last_competition_round,
      }
    }
    case 'release_locks':
      return { remaining_ids: releaseExpiredLocks(input.slots, input.week).map((o) => o.id) }
    case 'lock': {
      const result = lockOffer(input.offer, input.week, input.deposit)
      if (result.error) return { error: result.error }
      return {
        error: null,
        locked_until: result.offer.locked_until,
        lock_used: result.offer.lock_used,
        deposit_paid: result.offer.deposit_paid,
      }
    }
    case 'deduct':
      return startWorkCash(input.offer, input.totalPayable, input.week)
    case 'deposit':
      return { deposit: depositAmount(input.offer) }
    case 'id_reuse':
      return { reuse: isIdReuse(input.id, input.historyIds) }
    case 'determinism': {
      const a = generateOffer(input.seed, input.week, input.index)
      const b = generateOffer(input.seed, input.week, input.index)
      return { identical: JSON.stringify(a) === JSON.stringify(b) }
    }
    case 'week_sensitivity': {
      const a = generateOffer(input.seed, input.week, input.index)
      const b = generateOffer(input.seed, input.week + 1, input.index)
      return { identical: JSON.stringify(a) === JSON.stringify(b) }
    }
    case 'heat': {
      const a = heatLevel(input.seed, input.week, input.genre)
      const b = heatLevel(input.seed, input.week, input.genre)
      return { deterministic: a === b, valid_level: HEAT_LEVELS.includes(a) }
    }
    case 'offer_matrix': {
      const coreSlots = input.coreStaffSlots ?? OPENING_CORE_SLOTS
      const offer = generateOffer(input.seed, input.week, input.index, { coreStaffSlots: coreSlots })
      const capacity = capacityCentiPerWeek(coreSlots)
      return {
        matrix_cell: offer.matrix_cell,
        blueprint_id: offer.blueprint_id,
        episode_count: offer.episode_count,
        duration_weeks: offer.duration_weeks,
        contract_budget: offer.contract_budget,
        workload_scale_permille: offer.workload_scale_permille,
        capacity_reachable: offer.non_outsourceable_work * 100 <= capacityLimitCenti(offer.duration_weeks, capacity),
        above_profit_floor: offer.contract_budget >= minProfitableBudget(offer.total_work, offer.non_outsourceable_work),
      }
    }
    // #182 高规格企划变体（DEC-PROD-007）：钉住同一坐标在 oracle 与运行时必须给出的字段值。
    case 'offer_high_spec': {
      const coreSlots = input.coreStaffSlots ?? OPENING_CORE_SLOTS
      const offer = generateOffer(input.seed, input.week, input.index, {
        coreStaffSlots: coreSlots,
        ...(input.productionSpec ? { productionSpec: input.productionSpec } : {}),
        ...(input.cell ? { cell: input.cell, workPct: 0, budgetPct: 0, weekDelta: 0, sourceType: 'market' } : {}),
      })
      const cell = MATRIX_CELLS.find((row) => row.cell === offer.matrix_cell)
      return {
        matrix_cell: offer.matrix_cell,
        blueprint_id: offer.blueprint_id,
        is_high_spec: offer.blueprint_id === cell.high_spec_blueprint_id,
        contract_budget: offer.contract_budget,
        target_quality: offer.target_quality,
        total_work: offer.total_work,
        non_outsourceable_work: offer.non_outsourceable_work,
        deposit_rate_permille: offer.deposit_rate_permille,
        deposit_amount: depositAmount(offer),
        channel_domestic_streaming: offer.channel_potentials.domestic_streaming,
        capacity_reachable:
          offer.non_outsourceable_work * 100 <= capacityLimitCenti(offer.duration_weeks, capacityCentiPerWeek(coreSlots)),
      }
    }
    case 'high_spec_rate': {
      // 出现率只以自然抽取测量：不得越过 15% 参数上限，且蓝图只能是本格普通基准或高规格变体。
      const sweep = (coreSlots) => {
        let high = 0
        let total = 0
        let offRoster = 0
        for (let seed = 1; seed <= (input.seeds ?? 40); seed++) {
          for (let index = 0; index < 4; index++) {
            const offer = generateOffer(seed, input.week, index, { coreStaffSlots: coreSlots })
            const cell = MATRIX_CELLS.find((row) => row.cell === offer.matrix_cell)
            total += 1
            if (offer.blueprint_id !== cell.blueprint_id &&
                offer.blueprint_id !== cell.high_spec_blueprint_id) offRoster += 1
            if (offer.blueprint_id === cell.high_spec_blueprint_id) high += 1
          }
        }
        return { high, total, offRoster }
      }
      const opening = sweep(OPENING_CORE_SLOTS)
      const grown = sweep(input.grownCoreSlots ?? 24)
      return {
        opening_high_spec: opening.high,
        grown_high_spec: grown.high,
        grown_total: grown.total,
        grown_rate_permille: Math.floor(grown.high * 1000 / grown.total),
        off_roster: opening.offRoster + grown.offRoster,
      }
    }
    case 'market_stage_coverage': {
      const collect = (coreSlots) => {
        const scales = new Set()
        for (let seed = 1; seed <= (input.seeds ?? 40); seed++) {
          for (let index = 0; index < 4; index++) {
            scales.add(generateOffer(seed, input.week, index, { coreStaffSlots: coreSlots }).scale)
          }
        }
        return [...scales].sort()
      }
      return { opening_scales: collect(OPENING_CORE_SLOTS), grown_scales: collect(input.grownCoreSlots ?? 12) }
    }
    default:
      throw new Error(`未知 op: ${op}`)
  }
}

const errors = []
const rows = []

for (const testCase of doc.cases ?? []) {
  if (!testCase.id || !testCase.expect) {
    errors.push(`用例缺少 id 或 expect: ${JSON.stringify(testCase).slice(0, 80)}`)
    continue
  }
  let result
  try {
    result = actual(testCase)
  } catch (error) {
    errors.push(`${testCase.id} 执行异常: ${error.message}`)
    rows.push({ id: testCase.id, desc: testCase.desc ?? '', ok: false })
    continue
  }
  const mismatched = Object.keys(testCase.expect).filter(
    (key) => JSON.stringify(result[key]) !== JSON.stringify(testCase.expect[key]),
  )
  if (mismatched.length > 0) {
    errors.push(
      `${testCase.id} 不符（${testCase.desc ?? ''}）: ` +
        mismatched.map((k) => `${k} 期望 ${JSON.stringify(testCase.expect[k])} 实际 ${JSON.stringify(result[k])}`).join('; '),
    )
  }
  rows.push({ id: testCase.id, desc: testCase.desc ?? '', ok: mismatched.length === 0 })
}

if (!Array.isArray(doc.cases) || doc.cases.length === 0) {
  console.error('用例文件没有 cases')
  process.exit(1)
}

const width = Math.max(...rows.map((r) => r.id.length))
for (const row of rows) {
  console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.id.padEnd(width)}  ${row.desc}`)
}

console.log('')
if (errors.length > 0) {
  for (const line of errors) console.error(`错误 ${line}`)
  console.error(`市场用例失败: ${errors.length} 条不符 / 共 ${rows.length} 条`)
  process.exit(1)
}
console.log(`市场用例通过: ${rows.length} 条全部符合期望`)