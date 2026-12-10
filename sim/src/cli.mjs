#!/usr/bin/env node
// SEP CLI：run / doctor / replay。实验与分析的入口在 experiment.mjs、analysis.mjs。

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_ENTRY, OPT_ENTRY, REPO_ROOT, loadEngine, percentile } from './core.mjs'
import { replayRun, runOne } from './run.mjs'
import { policyCatalog } from './policies.mjs'
import { buildMatrix, loadSpec, runExperiment, specHash, validateSpec } from './experiment.mjs'
import { buildReport, commandCoverage, loadRuns, playability, PLAYER_COMMANDS, PLAYER_COMMANDS as _PC } from './analysis.mjs'

function parseArgs(argv) {
  const out = { _: [] }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[index + 1]
      if (next === undefined || next.startsWith('--')) out[key] = true
      else { out[key] = next; index += 1 }
    } else out._.push(token)
  }
  return out
}

const log = (...args) => console.log(...args)

async function cmdRun(argv) {
  const args = parseArgs(argv)
  if (!args.policy) {
    log('用法: sim run --policy <原型/水平> --seed <n> [--weeks 520] [--entry <wasm>] [--out <dir>]')
    log('可用策略:')
    for (const id of policyCatalog()) log(`  ${id}`)
    return 1
  }
  const entry = args.entry ?? (existsSync(OPT_ENTRY) ? OPT_ENTRY : DEFAULT_ENTRY)
  const result = await runOne({
    entry,
    policyId: args.policy,
    seed: Number(args.seed ?? 20261207),
    weeks: Number(args.weeks ?? 520),
    outDir: typeof args.out === 'string' ? args.out : undefined,
    keepFacts: args['no-facts'] !== true,
    anchorWeeks: args.anchor === true ? [52, 104, 260, 520] : []
  })
  const m = result.metrics
  log(`\n运行 ${result.runId}  →  ${result.dir}`)
  log(`  终局 ${result.manifest.terminal.reason} @ week ${result.manifest.terminal.week}`)
  log(`  现金 ${(m.final_cash / 1e6).toFixed(1)}M  最低 ${(m.min_cash / 1e6).toFixed(1)}M  覆盖 ${m.cash_coverage_weeks_min} 周`)
  log(`  交付 ${m.delivered_projects} / 中止 ${m.aborted_projects}  平均质量 ${m.avg_quality}  声望 ${m.final_reputation}`)
  log(`  营收利润 ${(m.profit_total / 1e6).toFixed(1)}M  外包占比 ${(m.outsourced_point_share * 100).toFixed(1)}%  产能利用 ${(m.capacity_utilization * 100).toFixed(1)}%`)
  log(`  事件 ${m.events_drawn} 抽/ ${m.events_expired} 到期  企划转化 ${(m.offer_conversion * 100).toFixed(1)}%  不变量问题 ${m.invariant_issues}`)
  log(`  耗时 ${(result.manifest.cpu_ms / 1000).toFixed(1)}s  命令 ${result.manifest.counts.commands}`)
  const stats = result.manifest.engine_stats
  log(`  引擎调用 ${stats.calls} 次 / ${stats.seconds}s，输入 ${stats.in_mb}MB 输出 ${stats.out_mb}MB`)
  if (result.manifest.error) log(`  ✗ ${result.manifest.error.code}: ${result.manifest.error.message}`)
  return result.manifest.status === 'failed' ? 1 : 0
}

async function cmdDoctor(argv) {
  const args = parseArgs(argv)
  const entry = args.entry ?? (existsSync(OPT_ENTRY) ? OPT_ENTRY : DEFAULT_ENTRY)
  log(`引擎产物: ${entry}`)
  log(`优化构建: ${existsSync(OPT_ENTRY) ? OPT_ENTRY : '缺失（用 -O0 产物会慢约 6–8 倍）'}`)
  if (!existsSync(entry)) { log('✗ 引擎产物不存在，先跑 npm run build:v4 或 node sim/src/build.mjs'); return 1 }
  const engine = await loadEngine({ entry })
  log(`构建指纹: ${engine.fingerprint.build_id}  (js ${(engine.fingerprint.artifact_bytes / 1024).toFixed(0)}KB)`)

  // 1) 事件选项可执行性探针：只在无法执行时才算失败。
  const init = engine.call('initialize', { seed: 20261207 })
  const state = init.state
  const card = state.events.pending?.[0]
  log(`\n开局: 现金 ${(state.finance.balance / 1e6).toFixed(1)}M  名册 ${state.staff.length}  槽位 ${state.market.slots.length}  事件目录 ${engine.call('event_catalog_info', {}).count ?? '?'} 张`)

  // 2) 26 周固定脚本冒烟：只用来测吞吐与合法性。
  const t0 = Date.now()
  const result = await runOne({
    engine, policyId: 'generalist/competent', seed: 20261207, weeks: 26,
    outDir: join(REPO_ROOT, 'sim', '.doctor'), keepFacts: false, verifyChain: true
  })
  const seconds = (Date.now() - t0) / 1000
  log(`\n26 周冒烟: ${seconds.toFixed(2)}s (${(seconds / 26 * 1000).toFixed(0)}ms/周)  命令 ${result.manifest.counts.commands}  开工 ${result.manifest.counts.works_started}`)
  log(`  现金 ${(result.metrics.final_cash / 1e6).toFixed(1)}M  覆盖 ${result.metrics.cash_coverage_weeks_min} 周  不变量 ${result.metrics.invariant_issues}`)
  const byCommand = engine.summary().by_command.slice(0, 6)
  for (const row of byCommand) log(`    ${row.cmd.padEnd(22)} ${String(row.calls).padStart(4)} 次  ${String(row.total_ms).padStart(6)}ms`)
  const projected520Seconds = seconds / 26 * 520
  const checks = [
    { name: '模拟运行完成', ok: result.manifest.status === 'completed', detail: result.manifest.status },
    { name: '无 Runtime 不变量问题', ok: result.metrics.invariant_issues === 0, detail: 'issues=' + result.metrics.invariant_issues },
    { name: '终局清理成功', ok: !result.manifest.close_error, detail: result.manifest.close_error?.message ?? 'ok' },
    { name: '520 周吞吐预算 < 120s', ok: projected520Seconds < 120, detail: projected520Seconds.toFixed(1) + 's projected' }
  ]
  log('\n520 周预计耗时: ' + projected520Seconds.toFixed(1) + 's（预算 < 120s）')
  for (const check of checks) log('  ' + (check.ok ? '✓' : '✗') + ' ' + check.name + ': ' + check.detail)
  const failed = checks.filter((check) => !check.ok)
  if (failed.length) log('\n✗ Doctor 未通过：' + failed.map((check) => check.name).join('、'))
  else log('\n✓ Doctor 全部检查通过')
  return failed.length ? 1 : 0
}

async function cmdReplay(argv) {
  const args = parseArgs(argv)
  if (!args.dir) { log('用法: sim replay --dir runs/<run_id>'); return 1 }
  const result = await replayRun({ dir: args.dir })
  log(JSON.stringify(result, null, 2))
  return result.equal ? 0 : 1
}

async function cmdCompare(argv) {
  const args = parseArgs(argv)
  const dirs = args._
  if (dirs.length < 2) { log('用法: sim compare runs/<a> runs/<b>'); return 1 }
  const rows = dirs.map((dir) => JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')))
  const keys = ['final_cash', 'min_cash', 'delivered_projects', 'avg_quality', 'final_reputation', 'profit_total', 'offer_conversion', 'capacity_utilization', 'invariant_issues']
  const width = Math.max(18, ...rows.map((row) => row.policy.id.length)) + 2
  log(['指标'.padEnd(22), ...rows.map((row) => row.policy.id.padStart(width))].join(''))
  for (const key of keys) {
    log([key.padEnd(22), ...rows.map((row) => String(row.metrics[key]).padStart(width))].join(''))
  }
  return 0
}

async function cmdExp(argv) {
  const args = parseArgs(argv)
  const action = args._[0] ?? 'plan'
  if (!args.spec) { log('用法: sim exp <plan|run> --spec <path> [--workers 4] [--out <dir>]'); return 1 }
  const spec = loadSpec(args.spec)
  const outDir = typeof args.out === 'string' ? args.out : join(REPO_ROOT, 'sim', 'experiments', spec.id)
  if (action === 'plan') {
    const cells = buildMatrix(spec)
    log(`spec ${spec.id}  hash=${specHash(spec)}`)
    log(`假设: ${spec.hypothesis}`)
    log(`矩阵: ${spec.policies.length} 策略 × ${spec.seeds.length} seed × ${spec.weeks} 周 = ${cells.length} 局`)
    for (const cell of cells.slice(0, 8)) log(`  ${cell.cell_id}  ${cell.policy}  seed=${cell.seed}`)
    if (cells.length > 8) log(`  … 共 ${cells.length} 格`)
    log(`成本量级: ${(cells.length * spec.weeks * 0.02 / 60).toFixed(1)} CPU 分钟（按 120 周约 10s 估算）`)
    return 0
  }
  if (action !== 'run') { log(`未知子命令: ${action}`); return 1 }
  const started = Date.now()
  const result = await runExperiment({
    spec, outDir, workers: Number(args.workers ?? 4), resume: args.resume !== 'false',
    entry: typeof args.entry === 'string' ? args.entry : undefined,
    onProgress: ({ completed, total, record }) => {
      if (completed % 3 === 0 || completed === total) {
        log(`  [${completed}/${total}] ${record.policy} seed=${record.seed} ${record.status}`)
      }
    }
  })
  log(`\n完成 ${result.results.length} 局，用时 ${((Date.now() - started) / 1000).toFixed(1)}s → ${outDir}`)
  const table = result.summary.policies
  log(['策略'.padEnd(26), '破产率', '现金中位', '交付', '质量', '声望', '利润'].join('  '))
  for (const row of table) {
    log([
      row.policy.padEnd(26),
      `${(row.bankrupt_rate * 100).toFixed(0)}%`.padStart(4),
      `${(row.final_cash_median / 1e6).toFixed(0)}M`.padStart(7),
      String(row.delivered_median).padStart(4),
      String(row.quality_median).padStart(5),
      String(row.reputation_median).padStart(6),
      `${(row.profit_median / 1e6).toFixed(0)}M`.padStart(6)
    ].join('  '))
  }
  return result.summary.cells_failed > 0 ? 1 : 0
}

async function cmdAnalyze(argv) {
  const args = parseArgs(argv)
  if (!args.dir) { log('用法: sim analyze --dir <实验目录>'); return 1 }
  const specPath = join(args.dir, 'spec.frozen.json')
  if (!existsSync(specPath)) { log(`缺少 ${specPath}`); return 1 }
  const spec = JSON.parse(readFileSync(specPath, 'utf8')).spec
  validateSpec(spec)
  const runs = loadRuns(args.dir)
  if (runs.length === 0) { log('没有可分析的运行'); return 1 }
  const report = buildReport({ expDir: args.dir, spec, runs })
  log(`已生成 ${join(args.dir, 'report.md')}（${runs.length} 局）`)
  log('')
  const play = playability(runs)
  const okCount = play.filter((row) => row.playable).length
  log(`可玩性：${okCount}/${play.length}`)
  for (const row of play) {
    const mark = row.playable ? '✓' : '✗'
    const why = row.playable ? '' : `  ← ${row.failures.join(',')}`
    log(`  ${mark} ${row.policy.padEnd(26)} 破产 ${(row.bankruptcy_rate * 100).toFixed(0)}%  交付 ${row.delivered}  利润 ${(row.profit / 1e6).toFixed(0)}M  声望峰 ${row.peak_reputation}  利用 ${row.utilization.toFixed(2)}${why}`)
  }
  const weakest = Object.entries(report.powers).filter(([, value]) => value !== null).sort((a, b) => a[1] - b[1])[0]
  if (weakest) log(`\n最低决策解释力: ${weakest[0]} = ${weakest[1]}`)
  return 0
}

async function cmdCoverage(argv) {
  const args = parseArgs(argv)
  if (!args.dir) { log('用法: sim coverage --dir <运行目录或实验目录>'); return 1 }
  const report = commandCoverage(args.dir)
  log(`流程覆盖 ${(report.coverage * 100).toFixed(0)}%  (${report.used.length}/${PLAYER_COMMANDS.length})`)
  for (const cmd of report.used) log(`  ✓ ${cmd.padEnd(26)} ${report.counts[cmd]}`)
  if (report.unused.length) {
    log(`\n未使用:`)
    for (const cmd of report.unused) log(`  · ${cmd}`)
  }
  return 0
}

const COMMANDS = { run: cmdRun, doctor: cmdDoctor, replay: cmdReplay, compare: cmdCompare, exp: cmdExp, analyze: cmdAnalyze, coverage: cmdCoverage }

const [, , command = 'doctor', ...rest] = process.argv
const handler = COMMANDS[command]
if (!handler) {
  log(`未知命令: ${command}\n可用: ${Object.keys(COMMANDS).join(' / ')}`)
  process.exit(1)
}
handler(rest).then((code) => process.exit(code ?? 0)).catch((error) => {
  console.error(error)
  process.exit(1)
})
