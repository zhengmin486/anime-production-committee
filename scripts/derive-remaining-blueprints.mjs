#!/usr/bin/env node
// 补齐 DEC-PROD-006 剩余三档蓝图：TV-大、剧场版小/中（movie_standard）、剧场版大（movie_high_spec）。
// 与 derive-scale-blueprints.mjs 同口径：从 tv_standard 结构派生，按质量权重比例分配公共层，
// 单集层按核心/可外包两组分别按原组内比例分配（最大余数法），保证可复现。
// 剧场版 episode_count=1，单集总量=矩阵"单集"列，core=0（独立建模，不折算集数）。
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const SOURCE = 'docs/blueprints/tv_standard.blueprint.json'
const OUT = 'docs/blueprints'

// 剧场版按「独立建模、不折算集数」保留不可外包 gate 结构（BLUEPRINT_SPEC §7）：
// core 取内容侧已定稿的内制组总量，而不是矩阵 baseline 的 0——core=0 会把脚本/演出/分镜/
// 摄影合成/音控/母版六项清零，蓝图校验器直接拒绝。两个数值与 30bb44d 落盘文件逐字节一致，
// 本脚本据此可复现再生成，不再存在磁盘与派生结果的漂移。
const SPECS = [
  { id: 'tv_large', name: 'TV 大长篇（16 集）', scale: 'tv', episodes: 16, common: 4800, episode: 2100, core: 580 },
  { id: 'movie_standard', name: '常规剧场版（单作品）', scale: 'movie', episodes: 1, common: 5500, episode: 4500, core: 1243 },
  { id: 'movie_high_spec', name: '高规格剧场版（单作品）', scale: 'movie', episodes: 1, common: 15600, episode: 8400, core: 2320 },
]

function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0)
  const raw = weights.map(w => total * w / sum)
  const out = raw.map(v => Math.floor(v))
  let rest = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((v, i) => ({ frac: v - Math.floor(v), weight: weights[i], i }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.i - b.i)
  for (let k = 0; k < order.length && rest > 0; k += 1, rest -= 1) out[order[k].i] += 1
  if (rest !== 0) throw new Error('分配未收敛')
  return out
}

const tv = JSON.parse(readFileSync(SOURCE, 'utf8'))
const commonW = tv.common.map(x => x.quality_weight_permille)
const coreItems = tv.episode.filter(x => !x.outsourceable)
const outItems = tv.episode.filter(x => x.outsourceable)

function build(spec) {
  const common = tv.common.map((x, i) => ({ ...x }))
  const cw = allocate(spec.common, commonW)
  common.forEach((x, i) => { x.work_total = cw[i] })

  const coreVals = allocate(spec.core, coreItems.map(x => x.work_total))
  const outVals = allocate(spec.episode - spec.core, outItems.map(x => x.work_total))
  let ci = 0, oi = 0
  const episode = tv.episode.map(x => {
    const y = { ...x }
    y.work_total = x.outsourceable ? outVals[oi++] : coreVals[ci++]
    return y
  })
  return {
    schema_version: 1,
    id: spec.id,
    name: spec.name,
    scale: spec.scale,
    episode_count: spec.episodes,
    work_unit: 'centi_staff_week',
    notes: `${spec.name}：按 DEC-PROD-006 矩阵值派生（公共 ${spec.common} 点；单作品/单集 ${spec.episode} 点，其中不可外包 ${spec.core} 点）。公共层按 tv_standard 质量权重比例、单集层按核心/可外包组内比例用最大余数法分配；工作项级拆分是 [ASSUMPTION] 候选结构，非内容侧已确认工序拆分。`,
    common,
    episode,
  }
}

const check = process.argv.includes('--check')
let changed = 0
for (const spec of SPECS) {
  const doc = build(spec)
  const file = `${OUT}/${spec.id}.blueprint.json`
  const text = `${JSON.stringify(doc, null, 2)}\n`
  const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null
  if (current === text) { console.log(`未变化 ${file}`); continue }
  changed += 1
  if (check) console.error(`差异 ${file}`)
  else { writeFileSync(file, text); console.log(`已生成 ${file}`) }
}
if (check && changed > 0) process.exit(1)
