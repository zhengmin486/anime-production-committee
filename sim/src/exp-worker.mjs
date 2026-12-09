// SEP 实验 worker：一个 worker 持有一个引擎实例，连续跑多格，避免重复加载。

import { parentPort, workerData } from 'node:worker_threads'
import { join } from 'node:path'
import { loadEngine } from './core.mjs'
import { runOne } from './run.mjs'

const engine = await loadEngine({ entry: workerData.entry })

parentPort.on('message', async (message) => {
  if (message.type === 'stop') {
    parentPort.close()
    return
  }
  if (message.type !== 'cell') return
  const cell = message.cell
  try {
    const result = await runOne({
      engine,
      entry: workerData.entry,
      policyId: cell.policy,
      seed: cell.seed,
      weeks: cell.weeks,
      scenarioId: cell.scenario_id,
      outDir: join(workerData.outRoot, cell.run_id),
      keepFacts: true,
      verifyChain: true
    })
    parentPort.postMessage({
      type: 'cell',
      record: {
        cell_id: cell.cell_id,
        run_id: result.runId,
        policy: cell.policy,
        seed: cell.seed,
        weeks: cell.weeks,
        scenario_id: cell.scenario_id,
        status: result.manifest.status,
        metrics: result.metrics,
        hash_chain_root: result.manifest.hash_chain_root
      }
    })
  } catch (error) {
    parentPort.postMessage({
      type: 'cell',
      record: {
        cell_id: cell.cell_id,
        run_id: cell.runId ?? null,
        policy: cell.policy,
        seed: cell.seed,
        status: 'failed',
        metrics: {},
        error: { code: error.code ?? 'SEP_RUN_FAILED', message: error.message }
      }
    })
  }
})

parentPort.postMessage({ type: 'ready' })
