// SEP 单局执行器：开引擎 → 逐周驱动 → 落盘 → 计算指标。
// 一局的身份由 (build_id, sep_source, scenario, policy, policy_seed, seed, weeks) 决定，同身份重跑必然逐位一致。

import { closeSync, existsSync, openSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { ensureDir, loadEngine, sepSourceFingerprint, shortHash, writeJson, DEFAULT_ENTRY, OPT_ENTRY } from './core.mjs'
import { ActionGate, closeout, runWeek } from './driver.mjs'
import { createAccumulator, finalMetrics, ingest } from './metrics.mjs'
import { isBankruptcyEndReason } from './end-reasons.mjs'
import { createPolicyById } from './policies.mjs'

export function runIdOf({ buildId, sepSource, policyId, policySeed, seed, weeks, scenarioId }) {
  return `r_${shortHash(`${buildId}|${sepSource}|${scenarioId}|${policyId}|${policySeed}|${seed}|${weeks}`, 12)}`
}

function openSink(path) {
  ensureDir(join(path, '..'))
  const fd = openSync(path, 'w')
  return {
    write(line) { writeSync(fd, JSON.stringify(line) + '\n') },
    close() { closeSync(fd) }
  }
}

/**
 * 跑一局。
 * @param {object} options
 * @param {string} [options.entry] 引擎产物路径
 * @param {string} options.policyId 形如 quality_first/expert
 * @param {number} options.seed
 * @param {number} [options.weeks]
 * @param {string} options.outDir 运行产物目录（不存在则创建）
 * @param {boolean} [options.keepFacts] 是否落盘周事实与命令链
 * @param {boolean} [options.verifyChain] 是否逐周保存推进哈希（用于重放比对）
 */
export async function runOne(options) {
  const {
    entry = existsSync(OPT_ENTRY) ? OPT_ENTRY : DEFAULT_ENTRY,
    policyId,
    policySeed = options.seed ?? 1,
    seed,
    weeks = 520,
    outDir,
    scenarioId = 'default',
    keepFacts = true,
    verifyChain = true,
    anchorWeeks = [],
    engine: sharedEngine
  } = options

  const engine = sharedEngine ?? await loadEngine({ entry })
  const policy = createPolicyById(policyId, { policySeed })
  const gate = new ActionGate(engine)
  const acc = createAccumulator()

  const build = engine.fingerprint
  const sepSource = sepSourceFingerprint()
  const runId = runIdOf({ buildId: build.build_id, sepSource, policyId, policySeed, seed, weeks, scenarioId })
  const dir = outDir ?? join('runs', runId)
  ensureDir(dir)

  const startedAt = Date.now()
  const init = engine.call('initialize', { seed })
  if (init.error) throw new Error(`initialize 失败: ${init.error.code} ${init.error.message}`)
  let state = init.state

  const manifest = {
    run_id: runId,
    build_id: build.build_id,
    sep_source_hash: `sha256:${sepSource}`,
    entry: build.entry,
    scenario_id: scenarioId,
    policy: { id: policy.id, version: policy.version },
    engine_seed: seed,
    policy_seed: policySeed,
    weeks_target: weeks,
    started_at: new Date(startedAt).toISOString(),
    counts: { works_started: 0, delivered: 0, events_resolved: 0, commands: 0 },
    hash_chain: [],
    status: 'running'
  }

  const facts = keepFacts ? openSink(join(dir, 'weekly.ndjson')) : null
  const commands = keepFacts ? openSink(join(dir, 'commands.ndjson')) : null
  const chain = []
  let previousRejects = []
  let failed = null

  try {
    while (state.company.status === 'running' && state.company.week < weeks) {
      const before = state.company.status
      if (before !== 'running') break
      const result = runWeek({ engine, policy, state, gate, week: state.company.week, previousRejects })
      state = result.state
      previousRejects = result.rejects ?? []

      if (keepFacts) {
        facts.write(result.fact)
        for (const action of result.fact.actions) {
          commands.write({ week: result.fact.week, cmd: action.cmd, ok: action.ok, code: action.code, reason: action.reason, ms: action.ms })
        }
      }
      ingest(acc, result.fact)
      if (state.events.pending.length > 0) acc.eventBacklogWeeks += 1
      for (const action of result.fact.actions) {
        if (action.cmd === 'start_work' && action.ok) manifest.counts.works_started += 1
        if (action.cmd === 'deliver_work' && action.ok) manifest.counts.delivered += 1
        manifest.counts.commands += 1
      }
      if (verifyChain && result.fact.out_hash) chain.push(`${result.fact.week}:${result.fact.out_hash}`)
      if (anchorWeeks.includes(state.company.week)) {
        writeJson(join(dir, `anchor_w${String(state.company.week).padStart(3, '0')}.json`), state)
      }
    }
  } catch (error) {
    failed = { code: error.code ?? 'SEP_RUN_FAILED', message: error.message, week: state.company.week }
  }

  if (facts) facts.close()

  let closeResult = null
  let closeError = null
  if (!failed) {
    const closed = closeout({ engine, state, gate })
    state = closed.state
    closeResult = closed.result
    closeError = closed.error
    if (commands) {
      for (const entry of closed.actions ?? []) {
        commands.write({ week: state.company.week, cmd: entry.cmd ?? 'closeout', ok: entry.ok ?? true, code: entry.code ?? null, reason: 'closeout', ms: 0 })
      }
    }
  }
  if (commands) commands.close()

  const metrics = finalMetrics(acc, state, manifest)
  manifest.status = failed ? 'failed' : (isBankruptcyEndReason(state.company.end_reason) ? 'bankrupt' : 'completed')
  manifest.finished_at = new Date().toISOString()
  manifest.cpu_ms = Date.now() - startedAt
  manifest.terminal = {
    reason: state.company.end_reason ?? null,
    week: state.company.week,
    cash: state.finance.balance,
    reputation: state.company.reputation
  }
  manifest.hash_chain_root = chain.length ? shortHash(chain.join('|'), 16) : null
  manifest.hash_chain = verifyChain ? chain : []
  manifest.engine_stats = engine.summary()
  manifest.error = failed
  if (closeError) manifest.close_error = closeError

  writeJson(join(dir, 'manifest.json'), manifest)
  writeJson(join(dir, 'result.json'), {
    run_id: runId,
    build_id: build.build_id,
    policy: manifest.policy,
    seed,
    weeks,
    scenario_id: scenarioId,
    metrics,
    terminal: manifest.terminal,
    hash_chain_root: manifest.hash_chain_root,
    counts: manifest.counts,
    status: manifest.status,
    error: failed
  })

  return { runId, dir, manifest, metrics, state, result: closeResult, engine }
}

/** 用同一份 manifest 重放，逐周比对推进哈希。 */
export async function replayRun({ dir, entry }) {
  const manifest = JSON.parse((await import('node:fs')).readFileSync(join(dir, 'manifest.json'), 'utf8'))
  const replay = await runOne({
    entry: entry ?? join(process.cwd(), manifest.entry),
    policyId: manifest.policy.id,
    policySeed: manifest.policy_seed,
    seed: manifest.engine_seed,
    weeks: manifest.weeks_target,
    scenarioId: manifest.scenario_id,
    outDir: join(dir, '_replay'),
    keepFacts: false,
    verifyChain: true
  })
  const original = manifest.hash_chain ?? []
  const again = replay.manifest.hash_chain ?? []
  const length = Math.min(original.length, again.length)
  let firstDivergence = null
  for (let index = 0; index < length; index += 1) {
    if (original[index] !== again[index]) { firstDivergence = { index, original: original[index], replay: again[index] }; break }
  }
  return {
    equal: firstDivergence === null && original.length === again.length,
    weeks_compared: length,
    first_divergence: firstDivergence,
    replay_run: replay.runId
  }
}
