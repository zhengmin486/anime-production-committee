#!/usr/bin/env node
// 从 tv_standard 派生 OVA / 短篇蓝图。
//
// 依据：DECISION_LOG DEC-PROD-006 的 4×3 矩阵（集数、公共制作、单集总量、
// 无可外包总量）。矩阵只冻结总量，工作项级拆分尚未冻结；本脚本用可复现的
// 比例分配生成临时候选结构，供开局市场（DEC-MARKET-005）使用，并在 PR 中
// 标记 ASSUMPTION。矩阵数值调整后重跑本脚本即可再生成。
//
// 分配规则：
//   1. 公共制作：沿用 tv_standard 五个公共项的 quality_weight_permille 比例，
//      用最大余数法落到矩阵给定的公共制作总量。
//   2. OVA 单集：直接复用 tv_standard 单集模板（DEC-PROD-006 的 OVA 单集
//      2,100 点 / 不可外包 580 点与 TV 相同）。
//   3. 短篇单集：保留 tv_standard 的工作项键、阶段、依赖与质量权重，把
//      1,800 点按“不可外包 480 / 可外包 1,320”两组分别按原组内比例分配。
//   4. 取整：最大余数法，余数相同按权重降序、再按键序（tv_standard 中的
//      原始顺序）决定，保证同一输入永远得到同一结果。
//
// 用法：node scripts/derive-scale-blueprints.mjs [--check]
//   --check 只比较生成结果与磁盘文件，不写入；有差异时以退出码 1 结束。
import { readFileSync, writeFileSync } from 'node:fs'

const SOURCE = 'docs/blueprints/tv_standard.blueprint.json'
const TARGET_DIR = 'docs/blueprints'
const POINTS = { ova: { episode: 2100, core: 580 }, short: { episode: 1800, core: 480 } }

const MATRIX = {
  ova_small: { scale: 'ova', episodes: 1, common: 600, name: 'OVA 短篇（1 集）', tier: 'OVA-小' },
  ova_medium: { scale: 'ova', episodes: 2, common: 800, name: 'OVA 中篇（2 集）', tier: 'OVA-中' },
  ova_large: { scale: 'ova', episodes: 3, common: 1000, name: 'OVA 长篇（3 集）', tier: 'OVA-大' },
  short_small: { scale: 'short', episodes: 4, common: 2000, name: '短篇动画（4 集）', tier: '短篇-小' },
  short_medium: { scale: 'short', episodes: 6, common: 2400, name: '短篇动画（6 集）', tier: '短篇-中' },
  short_large: { scale: 'short', episodes: 8, common: 2800, name: '短篇动画（8 集）', tier: '短篇-大' },
}

// 最大余数法：weights 与 total 都为正整数；返回与 weights 等长的整数数组。
function allocate(total, weights) {
  const weightSum = weights.reduce((sum, value) => sum + value, 0)
  const raw = weights.map((value) => (total * value) / weightSum)
  const result = raw.map((value) => Math.floor(value))
  let remainder = total - result.reduce((sum, value) => sum + value, 0)
  const order = raw
    .map((value, index) => ({ fraction: value - Math.floor(value), weight: weights[index], index }))
    .sort((a, b) => b.fraction - a.fraction || b.weight - a.weight || a.index - b.index)
  for (let cursor = 0; cursor < order.length && remainder > 0; cursor += 1, remainder -= 1) {
    result[order[cursor].index] += 1
  }
  if (remainder !== 0) throw new Error(`分配失败: total=${total} 剩余 ${remainder}`)
  return result
}

function scaleItems(items, total, weightsOf) {
  const weights = items.map(weightsOf)
  const values = allocate(total, weights)
  return items.map((item, index) => ({ ...item, work_total: values[index] }))
}

const tv = JSON.parse(readFileSync(SOURCE, 'utf8'))
const commonWeights = tv.common.map((item) => item.quality_weight_permille)
const shortCoreItems = tv.episode.filter((item) => !item.outsourceable)
const shortOutsourceItems = tv.episode.filter((item) => item.outsourceable)

function build(id, spec) {
  const episode = POINTS[spec.scale]
  const common = scaleItems(tv.common, spec.common, (item) => item.quality_weight_permille)
  let episodeItems
  if (spec.scale === 'ova') {
    episodeItems = tv.episode.map((item) => ({ ...item }))
  } else {
    const coreValues = allocate(episode.core, shortCoreItems.map((item) => item.work_total))
    const outsourceValues = allocate(episode.episode - episode.core, shortOutsourceItems.map((item) => item.work_total))
    let coreCursor = 0
    let outsourceCursor = 0
    episodeItems = tv.episode.map((item) => {
      const value = item.outsourceable ? outsourceValues[outsourceCursor++] : coreValues[coreCursor++]
      return { ...item, work_total: value }
    })
  }
  const commonTotal = common.reduce((sum, item) => sum + item.work_total, 0)
  const episodeTotal = episodeItems.reduce((sum, item) => sum + item.work_total, 0)
  const coreTotal = episodeItems.filter((item) => !item.outsourceable).reduce((sum, item) => sum + item.work_total, 0)
  if (commonTotal !== spec.common) throw new Error(`${id}: 公共制作 ${commonTotal} != ${spec.common}`)
  if (episodeTotal !== episode.episode) throw new Error(`${id}: 单集 ${episodeTotal} != ${episode.episode}`)
  if (coreTotal !== episode.core) throw new Error(`${id}: 不可外包 ${coreTotal} != ${episode.core}`)
  if (commonWeights.reduce((sum, value) => sum + value, 0) !== 200) throw new Error('公共质量权重口径变化，需重新确认派生假设')
  return {
    schema_version: 1,
    id,
    name: spec.name,
    scale: spec.scale,
    episode_count: spec.episodes,
    work_unit: 'centi_staff_week',
    notes: `${spec.tier}：DEC-PROD-006 矩阵值（公共 ${spec.common} 点；单集 ${episode.episode} 点，其中不可外包 ${episode.core} 点）。工作项级拆分为派生候选：公共层按 tv_standard 质量权重比例分配，单集层按 tv_standard 组内比例分配；矩阵调整后由 scripts/derive-scale-blueprints.mjs 重跑。`,
    common,
    episode: episodeItems,
  }
}

const check = process.argv.includes('--check')
let changed = 0
for (const [id, spec] of Object.entries(MATRIX)) {
  const doc = build(id, spec)
  const path = `${TARGET_DIR}/${id}.blueprint.json`
  const text = `${JSON.stringify(doc, null, 2)}\n`
  let current = null
  try {
    current = readFileSync(path, 'utf8')
  } catch {
    current = null
  }
  if (current === text) {
    console.log(`未变化 ${path}`)
    continue
  }
  changed += 1
  if (check) {
    console.error(`差异 ${path}`)
  } else {
    writeFileSync(path, text)
    console.log(`已生成 ${path}`)
  }
}
if (check && changed > 0) process.exit(1)
