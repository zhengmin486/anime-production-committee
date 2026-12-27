#!/usr/bin/env node
// 议题 #376 的可复现负载：云存档读写 + 排行榜提交/查询。
// 仅依赖 Node 18+ 内置 fetch，不向仓库写入任何数据。
// 用法：
//   BASE_URL=http://127.0.0.1:18080 node scripts/jvm-load.mjs
// 可选环境变量：RUN_ID、WARMUP_MS、STEADY_MS、PEAK_MS、*_CONCURRENCY、PAYLOAD_PADDING_BYTES、OUT_FILE。

import fs from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:18080';
const RUN_ID = process.env.RUN_ID ?? `jvm-${Date.now()}`;
const OUT_FILE = process.env.OUT_FILE ?? '';

const PHASES = [
  {
    name: 'warmup',
    durationMs: Number(process.env.WARMUP_MS ?? 3000),
    concurrency: Number(process.env.WARMUP_CONCURRENCY ?? 4),
  },
  {
    name: 'steady',
    durationMs: Number(process.env.STEADY_MS ?? 12000),
    concurrency: Number(process.env.STEADY_CONCURRENCY ?? 12),
  },
  {
    name: 'peak',
    durationMs: Number(process.env.PEAK_MS ?? 8000),
    concurrency: Number(process.env.PEAK_CONCURRENCY ?? 24),
  },
];

const PAYLOAD_PADDING = 'x'.repeat(Number(process.env.PAYLOAD_PADDING_BYTES ?? 4096));
const REFERENCE_ACTIONS = [
  'produce', 'train', 'produce', 'market', 'produce', 'rest',
  'produce', 'train', 'market', 'produce', 'rest', 'produce',
];
const REFERENCE_OPS = REFERENCE_ACTIONS.map((action, index) => ({
  op: 'advance_week',
  week: index + 1,
  action,
}));
const REFERENCE_HASH = '64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b';
const REFERENCE_SCORE = 2812;
const BOARD = `jvm-${RUN_ID}`;

const saveStates = new Map();

async function call(method, path, body) {
  const started = performance.now();
  let status = 0;
  let json = null;
  let error = null;
  try {
    const response = await fetch(BASE + path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    status = response.status;
    const text = await response.text();
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        // 非 JSON 响应仅保留状态码
      }
    }
  } catch (cause) {
    error = cause?.name ?? 'FETCH_ERROR';
  }
  return { status, json, error, ms: performance.now() - started };
}

function createStats(phase) {
  return {
    phase: phase.name,
    concurrency: phase.concurrency,
    plannedDurationMs: phase.durationMs,
    startedAt: Date.now(),
    requests: 0,
    errors: 0,
    statuses: {},
    latencies: [],
  };
}

function record(stats, result) {
  stats.requests += 1;
  if (result.error) {
    stats.errors += 1;
  }
  const key = result.error ? `ERR:${result.error}` : String(result.status);
  stats.statuses[key] = (stats.statuses[key] ?? 0) + 1;
  stats.latencies.push(result.ms);
}

function percentile(sorted, p) {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[index].toFixed(2));
}

function summarize(stats) {
  const elapsedSeconds = Math.max(0.001, (Date.now() - stats.startedAt) / 1000);
  const sorted = [...stats.latencies].sort((a, b) => a - b);
  return {
    phase: stats.phase,
    concurrencyPerLoopPair: stats.concurrency,
    durationSeconds: Number(elapsedSeconds.toFixed(2)),
    requests: stats.requests,
    errors: stats.errors,
    statuses: stats.statuses,
    rps: Number((stats.requests / elapsedSeconds).toFixed(2)),
    latencyMs: {
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: percentile(sorted, 100),
    },
  };
}

async function saveWorker(index, deadline, stats) {
  const playerId = `${RUN_ID}-save-${index}`;
  let state = saveStates.get(playerId);
  if (!state) {
    state = { baseVersion: 0 };
    saveStates.set(playerId, state);
  }
  let iteration = 0;
  while (Date.now() < deadline) {
    const body = {
      baseVersion: state.baseVersion,
      deviceId: `jvm-load-${index}`,
      payload: {
        version: 4,
        seed: 42,
        company: { week: iteration + 1 },
        padding: PAYLOAD_PADDING,
      },
    };
    const writeResult = await call('PUT', `/api/saves/${encodeURIComponent(playerId)}/main`, body);
    record(stats, writeResult);
    if (writeResult.status === 200 && typeof writeResult.json?.version === 'number') {
      state.baseVersion = writeResult.json.version;
    } else if (writeResult.status === 409 && typeof writeResult.json?.error?.server?.version === 'number') {
      state.baseVersion = writeResult.json.error.server.version;
    }
    record(stats, await call('GET', `/api/saves/${encodeURIComponent(playerId)}/main`));
    record(stats, await call('GET', `/api/saves/${encodeURIComponent(playerId)}?includePayload=false`));
    iteration += 1;
  }
}

async function leaderboardWorker(index, deadline, stats) {
  const playerId = `${RUN_ID}-lb-${index}`;
  const submitBody = {
    playerId,
    seed: 42,
    operations: REFERENCE_OPS,
    clientResultHash: REFERENCE_HASH,
    claimedScore: REFERENCE_SCORE,
    protocol: 'apc-minimal-replay-v1',
    rulesVersion: 'v4-minimal-1',
  };
  while (Date.now() < deadline) {
    record(stats, await call('POST', `/api/leaderboards/season-2026/${BOARD}/scores`, submitBody));
    record(stats, await call('GET', `/api/leaderboards/season-2026/${BOARD}/top?limit=50`));
    record(stats, await call('GET', `/api/leaderboards/season-2026/${BOARD}/rank/${encodeURIComponent(playerId)}`));
  }
}

async function runPhase(phase) {
  const stats = createStats(phase);
  const deadline = Date.now() + phase.durationMs;
  const workers = [];
  for (let i = 0; i < phase.concurrency; i++) {
    workers.push(saveWorker(i, deadline, stats));
    workers.push(leaderboardWorker(i, deadline, stats));
  }
  await Promise.all(workers);
  return summarize(stats);
}

async function main() {
  const health = await call('GET', '/api/health');
  if (health.status !== 200) {
    throw new Error(`服务未就绪: GET /api/health -> ${health.status} ${health.error ?? ''}`);
  }
  const results = [];
  for (const phase of PHASES) {
    const summary = await runPhase(phase);
    results.push(summary);
    console.log(JSON.stringify(summary));
  }
  const output = {
    baseUrl: BASE,
    runId: RUN_ID,
    nodeVersion: process.version,
    payloadPaddingBytes: PAYLOAD_PADDING.length,
    phases: results,
    totals: {
      requests: results.reduce((sum, item) => sum + item.requests, 0),
      errors: results.reduce((sum, item) => sum + item.errors, 0),
    },
  };
  if (OUT_FILE) {
    fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  }
  console.log(JSON.stringify({ totals: output.totals }));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
