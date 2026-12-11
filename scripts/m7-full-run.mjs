#!/usr/bin/env node
/**
 * M7 正式批量运行器。
 * 默认执行全部 30 组；设置 M7_SCENARIO_INDEX=1..30 时只执行对应场景，供 CI 矩阵并行运行。
 * 不修改路线、seed、M7_TEMP 或停止线。单组失败仍落盘并以非零退出码标记。
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

import {
  M7_STOP_LINE,
  scenarioRuns,
  runScenario,
  evaluateExpectations,
  evaluateReputationTargets,
  findVariant
} from './lib/m7-scenarios.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (process.env[M7_STOP_LINE.opt_in_env] !== M7_STOP_LINE.opt_in_value) {
  throw new Error(`正式 M7 运行必须显式设置 ${M7_STOP_LINE.opt_in_env}=${M7_STOP_LINE.opt_in_value}`)
}

const sourceCommit = process.env.GITHUB_SHA || (() => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() }
  catch { return 'unknown' }
})()
const runLabel = process.env.M7_RUN_LABEL ||
  process.env.GITHUB_RUN_ID ||
  new Date().toISOString().replaceAll(':', '').replaceAll('.', '')
const outputDir = resolve(process.env.M7_OUTPUT_DIR || join(root, 'artifacts', 'm7', String(runLabel)))
if (existsSync(outputDir) && readdirSync(outputDir).length > 0) {
  throw new Error(`拒绝覆盖已有 M7 结果目录：${outputDir}`)
}
mkdirSync(outputDir, { recursive: true })

// 正式运行走 SEP 全操作驱动器：策略能用的命令面就是玩家能做的命令面。
// 这里持有 engine 会话（而不只是 call 函数），驱动器才能按"事件→承诺→分配→推进→收尾"执行。
const { loadEngine } = await import('../sim/src/core.mjs')
const engine = await loadEngine({ entry: join(root, 'build', 'v4', 'v4.mjs') })
const call = engine.call
const allRuns = scenarioRuns()
if (allRuns.length !== 30 || allRuns.some((run) => run.weeks !== M7_STOP_LINE.full_run_weeks)) {
  throw new Error(`正式运行清单异常：预期 30 组 × ${M7_STOP_LINE.full_run_weeks} 周，实际 ${allRuns.length} 组`)
}
const selectedIndex = process.env.M7_SCENARIO_INDEX === undefined
  ? null
  : Number(process.env.M7_SCENARIO_INDEX)
if (selectedIndex !== null && (!Number.isInteger(selectedIndex) || selectedIndex < 1 || selectedIndex > allRuns.length)) {
  throw new Error(`M7_SCENARIO_INDEX 必须是 1–${allRuns.length} 的整数，收到 ${process.env.M7_SCENARIO_INDEX}`)
}
const runs = selectedIndex === null ? allRuns : [allRuns[selectedIndex - 1]]
const runNumbers = selectedIndex === null ? allRuns.map((_, index) => index + 1) : [selectedIndex]

const startedAt = new Date().toISOString()
const outcomes = []
const json = (value) => JSON.stringify(value, (_key, item) => {
  if (typeof item === 'number' && !Number.isFinite(item)) return String(item)
  return item
}, 2)

for (let index = 0; index < runs.length; index++) {
  const scenario = runs[index]
  const label = `${scenario.route_id}/${scenario.variant_id}/seed=${scenario.seed}`
  const runNumber = runNumbers[index]
  const file = `${String(runNumber).padStart(2, '0')}-${scenario.route_id}-${scenario.variant_id}-${scenario.seed}.json`
  const runStartedAt = new Date().toISOString()
  console.log(`[${runNumber}/30] START ${label} (${scenario.weeks} weeks)`)
  try {
    const result = runScenario({
      call,
      engine,
      fullPlay: true,
      policySeed: scenario.seed,
      ...scenario,
      weeks: M7_STOP_LINE.full_run_weeks,
      save_restore_week: M7_STOP_LINE.save_restore_week,
      environment: { [M7_STOP_LINE.opt_in_env]: M7_STOP_LINE.opt_in_value }
    })
    const { variant } = findVariant(scenario.route_id, scenario.variant_id)
    const expectationResults = evaluateExpectations({ variant, metrics: result.metrics })
    const reputationTargetResults = evaluateReputationTargets({
      route_id: scenario.route_id, variant_id: scenario.variant_id, metrics: result.metrics
    })
    const replayEqual = result.save_restore.replay?.equal === true
    const record = {
      schema_version: 1,
      source_commit: sourceCommit,
      run_label: String(runLabel),
      scenario,
      status: result.state_valid && replayEqual ? 'completed' : 'invalid',
      started_at: runStartedAt,
      completed_at: new Date().toISOString(),
      termination: {
        company_status: result.state.company.status,
        end_reason: result.state.company.end_reason ?? null,
        final_week: result.state.company.week,
        reached_week_520: result.state.company.week === M7_STOP_LINE.full_run_weeks
      },
      metrics: result.metrics,
      observations: result.observations,
      snapshots: result.snapshots,
      commands: result.commands,
      allowed_commands: result.allowed_commands,
      execution_mode: result.execution_mode,
      policy_id: result.policy_id,
      save_restore: result.save_restore,
      state_valid: result.state_valid,
      state_error: result.state_error,
      expectation_results: expectationResults,
      reputation_target_results: reputationTargetResults
    }
    writeFileSync(join(outputDir, file), json(record) + '\n', 'utf8')
    outcomes.push({ file, label, status: record.status, final_week: record.termination.final_week,
      company_status: record.termination.company_status, end_reason: record.termination.end_reason,
      metrics: record.metrics, expectation_results: expectationResults,
      reputation_target_results: reputationTargetResults, save_restore_equal: replayEqual })
    console.log(`[${runNumber}/30] ${record.status.toUpperCase()} ${label} week=${record.termination.final_week} ${record.termination.company_status}`)
  } catch (error) {
    const failure = {
      schema_version: 1, source_commit: sourceCommit, run_label: String(runLabel),
      scenario, status: 'error', started_at: runStartedAt, completed_at: new Date().toISOString(),
      error: { name: error?.name ?? 'Error', message: error?.message ?? String(error), stack: error?.stack ?? null }
    }
    writeFileSync(join(outputDir, file), json(failure) + '\n', 'utf8')
    outcomes.push({ file, label, status: 'error', error: failure.error })
    console.error(`[${runNumber}/30] ERROR ${label}: ${failure.error.message}`)
  }
  writeFileSync(join(outputDir, 'progress.json'), json({
    schema_version: 1, source_commit: sourceCommit, run_label: String(runLabel),
    selected_scenario_index: selectedIndex, expected_runs: runs.length, finished_runs: outcomes.length, outcomes
  }) + '\n', 'utf8')
}

const finishedAt = new Date().toISOString()
const invalidCount = outcomes.filter((entry) => entry.status !== 'completed').length
const expectationFailures = outcomes.reduce((sum, entry) =>
  sum + (entry.expectation_results ?? []).filter((item) => item.verdict !== 'pass').length, 0)
const targetFailures = outcomes.reduce((sum, entry) =>
  sum + (entry.reputation_target_results ?? []).filter((item) => item.verdict !== 'pass').length, 0)
const index = {
  schema_version: 1,
  title: 'M7 520 周正式模拟',
  source_commit: sourceCommit,
  run_label: String(runLabel),
  selected_scenario_index: selectedIndex,
  started_at: startedAt,
  completed_at: finishedAt,
  stop_line: M7_STOP_LINE,
  expected_runs: runs.length,
  completed_runs: outcomes.filter((entry) => entry.status === 'completed').length,
  invalid_runs: invalidCount,
  expectation_failures: expectationFailures,
  reputation_target_failures: targetFailures,
  outcomes
}
writeFileSync(join(outputDir, 'index.json'), json(index) + '\n', 'utf8')

const rows = outcomes.map((entry) => {
  const m = entry.metrics ?? {}
  return `| ${entry.label} | ${entry.status} | ${entry.final_week ?? '—'} | ${entry.company_status ?? '—'} | ${m.started_projects ?? '—'} | ${m.delivered_projects ?? '—'} | ${m.final_cash ?? '—'} | ${m.final_reputation ?? '—'} | ${entry.save_restore_equal ?? '—'} |`
})
const markdown = [
  '# M7 520 周正式模拟结果',
  '',
  `- Source commit: \`${sourceCommit}\``,
  `- Run label: \`${runLabel}\``,
  `- Started: ${startedAt}`,
  `- Finished: ${finishedAt}`,
  `- Runs: ${index.completed_runs}/${index.expected_runs} valid; ${index.invalid_runs} invalid`,
  `- Registered expectation failures: ${expectationFailures}`,
  `- Reputation target failures: ${targetFailures}`,
  '',
  '| Scenario / seed | Runner | Final week | Company status | Started | Delivered | Final cash | Final reputation | Save/restore |',
  '|---|---:|---:|---|---:|---:|---:|---:|---|',
  ...rows,
  '',
  '所有断言均按运行前登记的 M7_TEMP 区间原样判定；本运行器不调整参数。逐组完整指标、观测、里程碑快照与判定见同目录 JSON。',
  ''
].join('\n')
writeFileSync(join(outputDir, 'summary.md'), markdown, 'utf8')

console.log(`M7 batch finished: ${index.completed_runs}/${index.expected_runs} valid; results: ${outputDir}`)
if (invalidCount > 0) process.exitCode = 1
