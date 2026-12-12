// SEP 引擎适配层：只做三件事——加载 WASM、调用命令、计量成本。
// 不解释任何游戏规则；规则只在 packages/game-core 里。

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const SIM_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const REPO_ROOT = resolve(SIM_ROOT, '..')

export const DEFAULT_ENTRY = join(REPO_ROOT, 'build', 'v4', 'v4.mjs')
export const OPT_ENTRY = join(REPO_ROOT, 'build', 'v4-opt', 'v4.mjs')

export const sha256 = (value) => createHash('sha256').update(value).digest('hex')
export const shortHash = (value, length = 12) => sha256(value).slice(0, length)

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value, null, 2))
}

export function ensureDir(path) {
  mkdirSync(path, { recursive: true })
  return path
}

/** 与 build-v4.mjs 一致的指纹口径：源文件 + 内容 + 工具链 + flags。 */
export function buildFingerprint(entry = DEFAULT_ENTRY, extra = {}) {
  const files = [
    'packages/game-core/src/v4/model.cpp',
    'packages/game-core/src/v4/kernel.cpp',
    'packages/game-core/src/v4/runtime.cpp',
    'packages/game-core/src/v4/event.cpp',
    'packages/game-core/src/v4/event_catalog_generated.cpp',
    'packages/game-core/src/v4/blueprint.cpp',
    'packages/game-core/src/v4/blueprint_catalog_generated.cpp',
    'packages/game-core/src/v4/partner_catalog_generated.cpp',
    'packages/game-core/src/v4/vendor_catalog_generated.cpp',
    'packages/game-core/src/v4/project_catalog_generated.cpp',
    'packages/game-core/src/v4/staff_catalog_generated.cpp',
    'packages/game-core/bindings/v4_bindings.cpp'
  ]
  const digest = createHash('sha256')
  for (const file of files) {
    const path = join(REPO_ROOT, file)
    digest.update(file)
    digest.update(existsSync(path) ? readFileSync(path) : 'missing')
  }
  const contentDir = join(REPO_ROOT, 'content')
  const walk = (dir) => {
    if (!existsSync(dir)) return []
    const out = []
    for (const name of readFileSyncDir(dir)) {
      const path = join(dir, name)
      if (isDir(path)) out.push(...walk(path))
      else if (name.endsWith('.json')) out.push(path)
    }
    return out.sort()
  }
  for (const path of walk(contentDir)) {
    digest.update(path.slice(REPO_ROOT.length))
    digest.update(readFileSync(path))
  }
  const artifact = existsSync(entry) ? readFileSync(entry) : Buffer.alloc(0)
  digest.update(artifact)
  const sourceHash = digest.digest('hex')
  const buildId = `b_${sourceHash.slice(0, 12)}`
  return {
    build_id: buildId,
    engine: 'wasm',
    entry: entry.slice(REPO_ROOT.length + 1),
    source_hash: `sha256:${sourceHash}`,
    artifact_bytes: artifact.length,
    toolchain: { emscripten: 'local', flags: extra.flags ?? [] },
    contract_version: 4,
    created_at: new Date().toISOString()
  }
}

/**
 * SEP 自身源码指纹：sim/src 下所有 .mjs（策略、驱动、指标、执行器）的内容摘要。
 * buildFingerprint 只覆盖引擎/内容/产物，不含 SEP 代码；同一 build 上改了策略或指标规则，
 * 结果会变但 run_id 不变。把这份指纹并入 run_id，才能让「同身份逐位一致」的承诺成立。
 */
export function sepSourceFingerprint() {
  const srcDir = join(SIM_ROOT, 'src')
  const files = readdirSync(srcDir).filter((name) => name.endsWith('.mjs')).sort()
  if (files.length === 0) throw new Error('SEP 源码指纹找不到 sim/src/*.mjs')
  const digest = createHash('sha256')
  for (const name of files) {
    digest.update(name)
    digest.update(readFileSync(join(srcDir, name)))
  }
  return digest.digest('hex')
}

function readFileSyncDir(dir) {
  return readdirSync(dir)
}
function isDir(path) {
  return statSync(path).isDirectory()
}

/**
 * 打开一个引擎会话。返回的 call() 不抛异常，错误以 {error} 形式返回，
 * 调用方必须显式处理（禁止静默吞错）。
 */
export async function loadEngine({ entry = DEFAULT_ENTRY, hashOutputs = true } = {}) {
  if (!existsSync(entry)) throw new Error(`引擎产物不存在: ${entry}`)
  const mod = await import(pathToFileURL(entry).href)
  const core = await mod.default()
  const stats = { calls: 0, ms: 0, inBytes: 0, outBytes: 0, byCommand: new Map() }

  function call(name, payload) {
    const fn = core[name]
    if (typeof fn !== 'function') throw new Error(`引擎未导出命令: ${name}`)
    const input = JSON.stringify(payload)
    const t0 = performance.now()
    const raw = fn(input)
    const ms = performance.now() - t0
    let out
    try {
      out = JSON.parse(raw)
    } catch (error) {
      throw new Error(`命令 ${name} 返回非 JSON: ${String(raw).slice(0, 200)}`)
    }
    stats.calls += 1
    stats.ms += ms
    stats.inBytes += input.length
    stats.outBytes += raw.length
    const bucket = stats.byCommand.get(name) ?? { calls: 0, ms: 0 }
    bucket.calls += 1
    bucket.ms += ms
    stats.byCommand.set(name, bucket)
    out.__ms = ms
    if (hashOutputs) out.__hash = sha256(raw).slice(0, 16)
    return out
  }

  return {
    entry,
    call,
    stats,
    raw: core,
    fingerprint: buildFingerprint(entry),
    summary() {
      return {
        calls: stats.calls,
        seconds: Number((stats.ms / 1000).toFixed(2)),
        in_mb: Number((stats.inBytes / 1048576).toFixed(1)),
        out_mb: Number((stats.outBytes / 1048576).toFixed(1)),
        by_command: [...stats.byCommand].map(([cmd, v]) => ({
          cmd, calls: v.calls, total_ms: Math.round(v.ms), avg_ms: Number((v.ms / v.calls).toFixed(2))
        })).sort((a, b) => b.total_ms - a.total_ms)
      }
    }
  }
}

/** 统计工具：分位数用线性插值，与常见报表口径一致。 */
export function percentile(values, p) {
  if (values.length === 0) return NaN
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 1) return sorted[0]
  const pos = (sorted.length - 1) * p
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

export const median = (values) => percentile(values, 0.5)
export const mean = (values) => (values.length === 0 ? NaN : values.reduce((a, b) => a + b, 0) / values.length)
