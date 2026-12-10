// SEP 分析层：只读数据集，不碰引擎。统计口径固定在这里，报告可复核。

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ensureDir, percentile } from './core.mjs'

const median = (values) => percentile(values, 0.5)
const p10 = (values) => percentile(values, 0.1)
const p90 = (values) => percentile(values, 0.9)

export function loadRuns(expDir) {
  const runsDir = join(expDir, 'runs')
  if (!existsSync(runsDir)) return []
  const out = []
  for (const name of readdirSync(runsDir)) {
    const dir = join(runsDir, name)
    const resultPath = join(dir, 'result.json')
    if (!existsSync(resultPath)) continue
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    out.push({ dir, ...result })
  }
  return out.sort((a, b) => a.policy.id.localeCompare(b.policy.id) || a.seed - b.seed)
}

function groupByPolicy(runs) {
  const groups = new Map()
  for (const run of runs) {
    if (run.status === 'failed') continue
    if (!groups.has(run.policy.id)) groups.set(run.policy.id, [])
    groups.get(run.policy.id).push(run)
  }
  return groups
}

const SUMMARY_KEYS = [
  ['final_cash', '终局现金', 'money'],
  ['min_cash', '最低现金', 'money'],
  ['cash_coverage_weeks_min', '现金覆盖周数', 'weeks'],
  ['delivered_projects', '交付数', 'count'],
  ['avg_quality', '平均质量', 'score'],
  ['final_reputation', '终局声望', 'count'],
  ['profit_total', '累计利润', 'money'],
  ['forced_deliveries', '强制交付', 'count'],
  ['capacity_utilization', '产能利用率', 'ratio'],
  ['offer_conversion', '企划转化率', 'ratio']
]

export function policyTable(runs) {
  const groups = groupByPolicy(runs)
  const rows = []
  for (const [policy, list] of groups) {
    const row = { policy, runs: list.length, bankruptcy_rate: list.filter((run) => run.metrics.closed_by_insolvency).length / list.length }
    for (const [key] of SUMMARY_KEYS) {
      const values = list.map((run) => run.metrics[key]).filter((value) => Number.isFinite(value))
      row[key] = { median: median(values), p10: p10(values), p90: p90(values) }
    }
    rows.push(row)
  }
  return rows.sort((a, b) => b.profit_total.median - a.profit_total.median)
}

// ---------------------------------------------------------------- 统计

function mean(values) {
  return values.length === 0 ? NaN : values.reduce((a, b) => a + b, 0) / values.length
}

/** 按 run 重采样的 bootstrap 区间（不假设正态）。 */
export function bootstrapCI(values, statistic = mean, { iterations = 2000, alpha = 0.05, seed = 12345 } = {}) {
  if (values.length < 2) return { low: NaN, high: NaN, estimate: values[0] ?? NaN, iterations: 0 }
  let state = seed >>> 0
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const estimates = []
  for (let index = 0; index < iterations; index += 1) {
    const sample = new Array(values.length)
    for (let inner = 0; inner < values.length; inner += 1) sample[inner] = values[Math.floor(rand() * values.length)]
    estimates.push(statistic(sample))
  }
  estimates.sort((a, b) => a - b)
  return {
    estimate: statistic(values),
    low: estimates[Math.floor((alpha / 2) * estimates.length)],
    high: estimates[Math.floor((1 - alpha / 2) * estimates.length) - 1],
    iterations
  }
}

/** Cliff's delta：有序效应量，不假设分布。 */
export function cliffsDelta(a, b) {
  let greater = 0
  let less = 0
  for (const x of a) {
    for (const y of b) {
      if (x > y) greater += 1
      else if (x < y) less += 1
    }
  }
  const total = a.length * b.length
  return total === 0 ? 0 : (greater - less) / total
}

/** 配对差：同一 seed 的两组结果相减。 */
export function pairedDiff(runs, metric, baselinePolicy, targetPolicy) {
  const index = new Map()
  for (const run of runs) {
    if (run.policy.id === baselinePolicy) index.set(run.seed, run.metrics[metric])
  }
  const diffs = []
  for (const run of runs) {
    if (run.policy.id !== targetPolicy) continue
    if (!index.has(run.seed)) continue
    const target = run.metrics[metric]
    const base = index.get(run.seed)
    if (Number.isFinite(target) && Number.isFinite(base)) diffs.push(target - base)
  }
  if (diffs.length === 0) return null
  return {
    n: diffs.length,
    median_diff: median(diffs),
    mean_diff: mean(diffs),
    wins: diffs.filter((diff) => diff > 0).length,
    losses: diffs.filter((diff) => diff < 0).length,
    ci: bootstrapCI(diffs, mean)
  }
}

/** 决策解释力：1 - 组内方差/总方差。接近 0 表示结果主要由随机决定。 */
export function decisionPower(runs, metric) {
  const groups = groupByPolicy(runs)
  const all = []
  let within = 0
  let counted = 0
  for (const list of groups.values()) {
    const values = list.map((run) => run.metrics[metric]).filter((value) => Number.isFinite(value))
    if (values.length < 2) continue
    const groupMean = mean(values)
    within += values.reduce((total, value) => total + (value - groupMean) ** 2, 0)
    counted += values.length
    all.push(...values)
  }
  if (counted === 0 || all.length < 3) return null
  const overall = mean(all)
  const total = all.reduce((sum, value) => sum + (value - overall) ** 2, 0)
  if (total === 0) return 0
  return Number((1 - within / total).toFixed(3))
}

/** Kaplan–Meier 破产生存曲线（破产为事件，其余在 weeks 处删失）。 */
export function survivalByPolicy(runs) {
  const groups = groupByPolicy(runs)
  const out = {}
  for (const [policy, list] of groups) {
    const points = list.map((run) => ({
      week: run.metrics.closed_by_insolvency ? run.metrics.weeks_used : run.terminal?.week ?? run.metrics.weeks_used,
      event: Boolean(run.metrics.closed_by_insolvency)
    })).sort((a, b) => a.week - b.week)
    let atRisk = points.length
    let survival = 1
    const curve = [{ week: 0, survival: 1 }]
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index]
      if (!point.event) { atRisk -= 1; continue }
      survival *= 1 - 1 / atRisk
      atRisk -= 1
      curve.push({ week: point.week, survival: Number(survival.toFixed(3)) })
    }
    out[policy] = { curve, n: points.length, bankrupt: points.filter((point) => point.event).length }
  }
  return out
}

/** Pareto 前沿：目标全部"越大越好"；用于发现"唯一正确答案"。 */
export function paretoFrontier(runs, objectives = ['profit_total', 'final_reputation', 'avg_quality']) {
  const best = new Map()
  for (const run of runs) {
    if (run.status === 'failed') continue
    const point = { policy: run.policy.id, seed: run.seed, values: objectives.map((key) => run.metrics[key]) }
    const key = point.policy
    if (!best.has(key)) best.set(key, [])
    best.get(key).push(point)
  }
  const points = [...best.values()].map((list) => ({
    policy: list[0].policy,
    values: objectives.map((_, index) => median(list.map((point) => point.values[index])))
  }))
  const frontier = points.filter((point) => !points.some((other) =>
    other !== point && other.values.every((value, index) => value >= point.values[index]) &&
    other.values.some((value, index) => value > point.values[index])))
  return { objectives, points, frontier }
}

// ---------------------------------------------------------------- 可玩性判定

/**
 * "能玩"的判定：不是"没崩就行"，而是四件事同时成立。
 * 阈值是可调的经验值，写在这里是为了每次实验都用同一把尺子。
 */
export const PLAYABLE_RULES = Object.freeze({
  bankruptcy_rate_max: 0.2,
  // TV 52 周一部的专精路线，260 周 ÷ 52 周 = 5 部就是上限，门槛不能高于本路线物理上限。
  delivered_min: 5,
  profit_min: 0,
  peak_reputation_min: 600,
  utilization_min: 0.4
})

export function playability(runs) {
  const groups = groupByPolicy(runs)
  const rows = []
  for (const [policy, list] of groups) {
    const m = (key) => median(list.map((run) => run.metrics[key]).filter((value) => Number.isFinite(value)))
    const bankruptRate = list.filter((run) => run.metrics.closed_by_insolvency).length / list.length
    const row = {
      policy,
      runs: list.length,
      bankruptcy_rate: bankruptRate,
      delivered: m('delivered_projects'),
      profit: m('profit_total'),
      peak_reputation: m('peak_reputation'),
      utilization: m('capacity_utilization')
    }
    row.checks = {
      solvency: bankruptRate <= PLAYABLE_RULES.bankruptcy_rate_max,
      output: row.delivered >= PLAYABLE_RULES.delivered_min,
      economy: row.profit > PLAYABLE_RULES.profit_min,
      reputation: row.peak_reputation >= PLAYABLE_RULES.peak_reputation_min,
      efficiency: row.utilization >= PLAYABLE_RULES.utilization_min
    }
    row.failures = Object.entries(row.checks).filter(([, ok]) => !ok).map(([key]) => key)
    row.playable = row.failures.length === 0
    rows.push(row)
  }
  return rows.sort((a, b) => Number(b.playable) - Number(a.playable) || b.profit - a.profit)
}

// ---------------------------------------------------------------- 过程诊断

export function funnel(runs) {
  const out = {}
  for (const [policy, list] of groupByPolicy(runs)) {
    const seen = sum(list, (run) => run.metrics.offers_seen)
    const started = sum(list, (run) => run.metrics.offers_started)
    const outcomes = { completed: 0, deadline: 0, company_closed: 0, aborted: 0 }
    for (const run of list) for (const [key, value] of Object.entries(run.metrics.delivery_outcomes ?? {})) outcomes[key] += value
    out[policy] = {
      offers_seen: seen,
      offers_started: started,
      conversion: seen > 0 ? Number((started / seen).toFixed(3)) : 0,
      delivered: outcomes.completed,
      forced: outcomes.deadline,
      aborted: outcomes.aborted,
      forced_ratio: started > 0 ? Number((outcomes.deadline / Math.max(1, outcomes.completed + outcomes.deadline)).toFixed(3)) : 0
    }
  }
  return out
}

/** 从周事实里统计选项使用与不可执行分支——死内容的直接证据。 */
export function eventHealth(expDir, limit = 6) {
  const runsDir = join(expDir, 'runs')
  if (!existsSync(runsDir)) return null
  const optionUse = {}
  const rejectCodes = {}
  let files = 0
  for (const name of readdirSync(runsDir).slice(0, limit)) {
    const path = join(runsDir, name, 'weekly.ndjson')
    if (!existsSync(path)) continue
    files += 1
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line) continue
      const fact = JSON.parse(line)
      for (const action of fact.actions ?? []) {
        if (action.cmd === 'resolve_event' && action.option) {
          optionUse[action.option] = (optionUse[action.option] ?? 0) + 1
        }
      }
      for (const reject of fact.rejects ?? []) {
        const key = `${reject.cmd}:${reject.code}`
        rejectCodes[key] = (rejectCodes[key] ?? 0) + 1
      }
    }
  }
  return { sampled_runs: files, option_use: optionUse, reject_codes: rejectCodes }
}

function sum(list, pick) {
  return list.reduce((total, item) => total + (pick(item) ?? 0), 0)
}

/**
 * 流程覆盖：统计一局/一批实验里，玩家可用命令实际被下发过哪些。
 * 用来证明"模拟器复刻了游戏流程"，而不是只跑了其中一部分。
 */
export const PLAYER_COMMANDS = Object.freeze([
  'start_work', 'lock_offer', 'abort_work', 'request_extension', 'set_work_plan',
  'assign_staff', 'assign_work_item', 'appoint_supervisor', 'request_release',
  'hire_core', 'hire_temporary', 'dismiss_staff', 'change_staff_profession',
  'sign_outsourcing', 'package_episode', 'deliver_work', 'buy_tv_service',
  'create_custom_offer', 'adopt_proposal', 'reject_proposal', 'review_staff_proposal',
  'upgrade_facility_expansion', 'view_event', 'resolve_event', 'advance_week', 'end_company'
])

export function commandCoverage(dir) {
  const counts = {}
  const scan = (file) => {
    if (!existsSync(file)) return
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue
      const row = JSON.parse(line)
      const cmd = row.cmd ?? row.actions?.[0]?.cmd
      if (!cmd) continue
      counts[cmd] = (counts[cmd] ?? 0) + 1
    }
  }
  const runsDir = join(dir, 'runs')
  if (existsSync(runsDir)) {
    for (const name of readdirSync(runsDir)) scan(join(runsDir, name, 'commands.ndjson'))
  } else {
    scan(join(dir, 'commands.ndjson'))
  }
  const used = PLAYER_COMMANDS.filter((cmd) => counts[cmd])
  const unused = PLAYER_COMMANDS.filter((cmd) => !counts[cmd])
  return { counts, used, unused, coverage: Number((used.length / PLAYER_COMMANDS.length).toFixed(3)) }
}

// ---------------------------------------------------------------- 报告

const fmtMoney = (value) => (Number.isFinite(value) ? `${(value / 1e6).toFixed(1)}M` : '—')
const fmtNum = (value, digits = 2) => (Number.isFinite(value) ? Number(value).toFixed(digits) : '—')

export function buildReport({ expDir, spec, runs }) {
  const table = policyTable(runs)
  const powers = Object.fromEntries(SUMMARY_KEYS.map(([key]) => [key, decisionPower(runs, key)]))
  const survival = survivalByPolicy(runs)
  const funnelTable = funnel(runs)
  const pareto = paretoFrontier(runs)
  const baseline = spec.analysis?.baseline ?? null
  const pairs = []
  if (baseline) {
    for (const row of table) {
      if (row.policy === baseline) continue
      const diff = pairedDiff(runs, 'profit_total', baseline, row.policy)
      if (diff) pairs.push({ policy: row.policy, ...diff, delta: cliffsDelta(collect(runs, row.policy, 'profit_total'), collect(runs, baseline, 'profit_total')) })
    }
  }
  const event = eventHealth(expDir)

  const lines = []
  lines.push(`# 实验报告：${spec.id}`)
  lines.push('')
  lines.push(`> 假设：${spec.hypothesis}`)
  lines.push(`> 运行 ${runs.length} 局 × ${spec.weeks} 周；spec 哈希见 spec.frozen.json。结论只对当前 build 有效。`)
  lines.push('')
  lines.push('## 1. 结果分布')
  lines.push('')
  lines.push('| 策略 | 局数 | 破产率 | 终局现金(中位/P10-P90) | 交付中位 | 质量中位 | 声望中位 | 利润中位 | 强制交付中位 | 利用率中位 |')
  lines.push('| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |')
  for (const row of table) {
    lines.push(`| \`${row.policy}\` | ${row.runs} | ${(row.bankruptcy_rate * 100).toFixed(0)}% | ${fmtMoney(row.final_cash.median)} (${fmtMoney(row.final_cash.p10)}–${fmtMoney(row.final_cash.p90)}) | ${fmtNum(row.delivered_projects.median, 1)} | ${fmtNum(row.avg_quality.median, 1)} | ${fmtNum(row.final_reputation.median, 0)} | ${fmtMoney(row.profit_total.median)} | ${fmtNum(row.forced_deliveries.median, 1)} | ${fmtNum(row.capacity_utilization.median, 2)} |`)
  }
  lines.push('')
  lines.push('## 2. 决策解释力（结果有多少由策略决定，而不是随机）')
  lines.push('')
  lines.push('| 指标 | 解释力 | 读法 |')
  lines.push('| --- | ---: | --- |')
  for (const [key, label] of SUMMARY_KEYS) {
    const value = powers[key]
    const reading = value === null ? '样本不足' : value < 0.2 ? '随机主导' : value < 0.5 ? '策略部分有效' : '策略主导'
    lines.push(`| ${label} | ${value === null ? '—' : value} | ${reading} |`)
  }
  lines.push('')
  lines.push('## 3. 漏斗')
  lines.push('')
  lines.push('| 策略 | 企划出现 | 开工 | 转化率 | 正常交付 | 强制交付 | 强制占比 |')
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
  for (const [policy, row] of Object.entries(funnelTable)) {
    lines.push(`| \`${policy}\` | ${row.offers_seen} | ${row.offers_started} | ${(row.conversion * 100).toFixed(1)}% | ${row.delivered} | ${row.forced} | ${(row.forced_ratio * 100).toFixed(0)}% |`)
  }
  lines.push('')
  if (pairs.length) {
    lines.push(`## 4. 与 \`${baseline}\` 的配对比较（profit_total）`)
    lines.push('')
    lines.push('| 策略 | 配对数 | 中位差 | 均值差(95%CI) | 胜/负 | Cliff δ |')
    lines.push('| --- | ---: | ---: | --- | ---: | ---: |')
    for (const row of pairs) {
      lines.push(`| \`${row.policy}\` | ${row.n} | ${fmtMoney(row.median_diff)} | ${fmtMoney(row.mean_diff)} (${fmtMoney(row.ci.low)}–${fmtMoney(row.ci.high)}) | ${row.wins}/${row.losses} | ${fmtNum(row.delta, 2)} |`)
    }
    lines.push('')
  }
  lines.push('## 5. Pareto 前沿（利润 / 声望 / 质量，越大越好）')
  lines.push('')
  lines.push(`目标：${pareto.objectives.join(' / ')}`)
  lines.push('')
  lines.push('| 策略 | 前沿 |')
  lines.push('| --- | --- |')
  for (const point of pareto.points) {
    const onFront = pareto.frontier.some((entry) => entry.policy === point.policy)
    lines.push(`| \`${point.policy}\` | ${onFront ? '✓' : '被支配'} |`)
  }
  lines.push('')
  if (Object.keys(survival).length) {
    lines.push('## 6. 破产生存曲线')
    lines.push('')
    for (const [policy, data] of Object.entries(survival)) {
      const last = data.curve[data.curve.length - 1]
      lines.push(`- \`${policy}\`：${data.n} 局，破产 ${data.bankrupt}，终末生存率 ${last.survival}`)
    }
    lines.push('')
  }
  if (event) {
    lines.push('## 7. 事件健康度（抽样运行）')
    lines.push('')
    lines.push(`抽样 ${event.sampled_runs} 局。选项使用分布（id → 次数）：`)
    lines.push('')
    for (const [option, count] of Object.entries(event.option_use).sort((a, b) => b[1] - a[1])) {
      lines.push(`- \`${option}\`：${count}`)
    }
    lines.push('')
    lines.push('被拒动作（命令:错误码 → 次数）：')
    lines.push('')
    for (const [key, count] of Object.entries(event.reject_codes).sort((a, b) => b[1] - a[1]).slice(0, 10)) {
      lines.push(`- \`${key}\`：${count}`)
    }
    lines.push('')
  }
  lines.push('## 8. 读这份报告时要注意')
  lines.push('')
  lines.push('- 结论只对当前 `build_id` 成立；换引擎或改内容后必须重跑。')
  lines.push('- 数值是**系统响应**，不是玩家体验；策略是 v1 基线，不代表最优玩法。')
  lines.push('- 强制交付、破产、质量未达标都属于规则内的正常结果，不是模拟器故障。')
  lines.push('- 任何规则或数值改动应走 `DECISION_LOG`，本文不作为规则依据。')
  lines.push('')

  const text = lines.join('\n')
  ensureDir(expDir)
  writeFileSync(join(expDir, 'report.md'), text)
  return { text, table, powers, funnel: funnelTable, pareto, pairs, survival, event }
}

function collect(runs, policy, metric) {
  return runs.filter((run) => run.policy.id === policy).map((run) => run.metrics[metric]).filter((value) => Number.isFinite(value))
}
