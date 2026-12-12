// SEP 实验层：spec → 矩阵 → 调度（worker 池）→ 缓存/续跑 → 产物。

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { DEFAULT_ENTRY, OPT_ENTRY, REPO_ROOT, ensureDir, sepSourceFingerprint, shortHash, writeJson } from './core.mjs'
import { runIdOf } from './run.mjs'

export function loadSpec(path) {
  const spec = JSON.parse(readFileSync(path, 'utf8'))
  validateSpec(spec)
  return spec
}

export function validateSpec(spec) {
  const problems = []
  if (!spec.id) problems.push('id 必填')
  if (!spec.hypothesis) problems.push('hypothesis 必填（写清楚本次要回答什么）')
  if (!Array.isArray(spec.policies) || spec.policies.length === 0) problems.push('policies 必填')
  if (!Array.isArray(spec.seeds) || spec.seeds.length === 0) problems.push('seeds 必填')
  if (!Number.isInteger(spec.weeks) || spec.weeks < 1) problems.push('weeks 必须是正整数')
  if (spec.weeks > 520) problems.push('weeks 不得超过 520')
  if (spec.maxRuns && spec.policies.length * spec.seeds.length > spec.maxRuns) {
    problems.push(`矩阵 ${spec.policies.length}×${spec.seeds.length} 超过 maxRuns=${spec.maxRuns}`)
  }
  if (problems.length) throw new Error(`spec 非法: ${problems.join('; ')}`)
  return spec
}

/** spec 哈希冻结：运行前算一次，运行中变了就拒绝继续，防止跑完再改口径。 */
export function specHash(spec) {
  const canonical = JSON.stringify({
    id: spec.id,
    weeks: spec.weeks,
    seeds: [...spec.seeds].sort((a, b) => a - b),
    policies: [...spec.policies].sort(),
    scenarios: spec.scenarios ?? ['default'],
    analysis: spec.analysis ?? {},
    factors: spec.factors ?? null
  })
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16)
}

export function buildMatrix(spec) {
  const scenarios = spec.scenarios ?? ['default']
  const cells = []
  for (const scenario of scenarios) {
    for (const policy of spec.policies) {
      for (const seed of spec.seeds) {
        cells.push({
          cell_id: shortHash(`${spec.id}|${scenario}|${policy}|${seed}`, 10),
          scenario_id: scenario,
          policy,
          seed,
          weeks: spec.weeks
        })
      }
    }
  }
  return cells
}

export async function runExperiment({ spec, outDir, workers = 4, resume = true, dryRun = false, entry, onProgress }) {
  ensureDir(outDir)
  const hash = specHash(spec)
  const specPath = join(outDir, 'spec.frozen.json')
  if (existsSync(specPath)) {
    const frozen = JSON.parse(readFileSync(specPath, 'utf8'))
    if (frozen.spec_hash !== hash) {
      throw new Error(`spec 已变更（冻结 ${frozen.spec_hash} ≠ 当前 ${hash}）。新建实验而不是改写旧实验。`)
    }
  } else {
    writeJson(specPath, { spec_hash: hash, spec })
  }

  const cells = buildMatrix(spec)
  const engineEntry = entry ?? (existsSync(OPT_ENTRY) ? OPT_ENTRY : DEFAULT_ENTRY)
  const runsDir = join(outDir, 'runs')
  ensureDir(runsDir)

  // 预登记与 runOne 用同一套身份参数：policySeed 默认取 cell.seed，sepSource 取当前源码指纹。
  // buildId 仍是 'pending'（真实 build_id 要等 worker 加载引擎才知道），只用于 dry-run 估算。
  const sepSource = sepSourceFingerprint()
  const planned = cells.map((cell) => {
    const runId = runIdOf({ buildId: 'pending', sepSource, policyId: cell.policy, policySeed: cell.seed, seed: cell.seed, weeks: cell.weeks, scenarioId: cell.scenario_id })
    return { ...cell, run_id: runId }
  })

  if (dryRun) {
    return { spec_hash: hash, cells: planned, entry: engineEntry, estimate: estimateCost(planned) }
  }

  const statusPath = join(outDir, 'status.json')
  const status = existsSync(statusPath)
    ? JSON.parse(readFileSync(statusPath, 'utf8'))
    : { spec_hash: hash, started_at: new Date().toISOString(), cells: {} }

  const pending = planned.filter((cell) => {
    if (!resume) return true
    const record = status.cells[cell.cell_id]
    return !(record && record.state === 'done' && existsSync(join(runsDir, record.run_id, 'result.json')))
  })

  const results = []
  let completed = 0
  const workerCount = Math.max(1, Math.min(workers, pending.length || 1))
  const queue = [...pending]
  let cursor = 0

  const runWorker = () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./exp-worker.mjs', import.meta.url), {
      workerData: { entry: engineEntry, outRoot: runsDir }
    })
    const fail = (error) => { worker.terminate(); reject(error) }
    worker.on('error', fail)
    worker.on('message', (message) => {
      if (message.type === 'ready') {
        pump()
        return
      }
      if (message.type === 'cell') {
        const record = message.record
        results.push(record)
        status.cells[record.cell_id] = {
          state: record.status === 'failed' ? 'failed' : 'done',
          run_id: record.run_id,
          policy: record.policy,
          seed: record.seed,
          finished_at: new Date().toISOString()
        }
        writeJson(statusPath, status)
        completed += 1
        if (onProgress) onProgress({ completed, total: pending.length, record })
        pump()
      }
    })

    const pump = () => {
      if (cursor >= queue.length) {
        worker.postMessage({ type: 'stop' })
        resolve()
        return
      }
      const cell = queue[cursor]
      cursor += 1
      status.cells[cell.cell_id] = { state: 'running', policy: cell.policy, seed: cell.seed }
      worker.postMessage({ type: 'cell', cell })
    }
  })

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  status.finished_at = new Date().toISOString()
  writeJson(statusPath, status)

  const summary = summarizeExperiment(spec, results, status)
  writeJson(join(outDir, 'summary.json'), summary)
  return { spec_hash: hash, cells: planned, results, summary, entry: engineEntry }
}

function estimateCost(cells) {
  // 经验值：520 周 ≈ 110s；成本随状态体积超线性，按周数平方缩放只是量级估算。
  const perWeek = 0.21
  const seconds = cells.reduce((total, cell) => total + perWeek * cell.weeks * (cell.weeks / 520) ** 0.5, 0)
  return { runs: cells.length, cpu_hours: Number((seconds / 3600).toFixed(2)) }
}

function summarizeExperiment(spec, results, status) {
  const byPolicy = new Map()
  for (const record of results) {
    if (record.status === 'failed') continue
    if (!byPolicy.has(record.policy)) byPolicy.set(record.policy, [])
    byPolicy.get(record.policy).push(record.metrics)
  }
  const table = []
  for (const [policy, rows] of byPolicy) {
    table.push({
      policy,
      runs: rows.length,
      bankrupt_rate: round(rows.filter((row) => row.closed_by_insolvency).length / rows.length, 3),
      final_cash_median: Math.round(median(rows.map((row) => row.final_cash))),
      delivered_median: median(rows.map((row) => row.delivered_projects)),
      quality_median: round(median(rows.map((row) => row.avg_quality)), 2),
      reputation_median: Math.round(median(rows.map((row) => row.final_reputation))),
      profit_median: Math.round(median(rows.map((row) => row.profit_total))),
      forced_median: median(rows.map((row) => row.forced_deliveries)),
      utilization_median: round(median(rows.map((row) => row.capacity_utilization)), 3)
    })
  }
  table.sort((a, b) => b.profit_median - a.profit_median)
  return {
    spec_id: spec.id,
    spec_hash: status.spec_hash,
    cells_total: Object.keys(status.cells).length,
    cells_done: Object.values(status.cells).filter((cell) => cell.state === 'done').length,
    cells_failed: Object.values(status.cells).filter((cell) => cell.state === 'failed').length,
    policies: table
  }
}

function median(values) {
  const list = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
  if (list.length === 0) return NaN
  const mid = Math.floor(list.length / 2)
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

const round = (value, digits) => Number(value.toFixed(digits))

/** 读取一个实验目录下所有单局结果。 */
export function loadResults(outDir) {
  const runsDir = join(outDir, 'runs')
  if (!existsSync(runsDir)) return []
  const out = []
  for (const name of readdirSync(runsDir)) {
    const path = join(runsDir, name, 'result.json')
    if (!existsSync(path)) continue
    out.push({ dir: join(runsDir, name), ...JSON.parse(readFileSync(path, 'utf8')) })
  }
  return out
}

export const REPO = REPO_ROOT
