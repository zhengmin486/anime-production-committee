#!/usr/bin/env node
// 从每个已注册普通蓝图派生高规格方案；只改变项目工作量、外包边界与质量权重。
// 规则为 DEC-PROD-007 的 [M7_TEMP] 候选，不改员工资格、监督门槛或玩家命令。
import { readFileSync, writeFileSync } from 'node:fs'

const VARIANTS = [
  ['tv_standard', 'tv_high_spec'],
  ['ova_small', 'ova_small_high_spec'],
  ['ova_medium', 'ova_medium_high_spec'],
  ['ova_large', 'ova_large_high_spec'],
  ['short_small', 'short_small_high_spec'],
  ['short_medium', 'short_medium_high_spec'],
  ['short_large', 'short_large_high_spec'],
  ['tv_medium', 'tv_medium_high_spec'],
  ['tv_large', 'tv_large_high_spec'],
  ['movie_small', 'movie_small_high_spec'],
  ['movie_medium', 'movie_medium_high_spec'],
  ['movie_large', 'movie_large_high_spec'],
]
const TARGET = 'docs/blueprints'
const check = process.argv.includes('--check')

function normalizeWeights(items, total) {
  const raw = items.map((item) => item.quality_weight_permille * (item.core_aesthetic ? 1.15 : 1))
  const sum = raw.reduce((a, b) => a + b, 0)
  const values = raw.map((value) => Math.floor(value * total / sum))
  const order = raw.map((value, index) => ({ index, remainder: value * total / sum - values[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
  for (let remaining = total - values.reduce((a, b) => a + b, 0), i = 0; remaining > 0; i++, remaining--) values[order[i].index]++
  items.forEach((item, index) => { item.quality_weight_permille = values[index] })
}

function build(baseId, id) {
  const base = JSON.parse(readFileSync(TARGET + '/' + baseId + '.blueprint.json', 'utf8'))
  const doc = JSON.parse(JSON.stringify(base))
  doc.id = id
  doc.name = base.scale === 'movie' ? '高规格' + base.name : '高规格 ' + base.name.replace(/^常规\s*/, '')
  const label = base.scale === 'tv' ? 'TV' : base.scale === 'ova' ? 'OVA' : base.scale === 'movie' ? '剧场版' : '短篇'
  doc.notes = base.scale === 'movie'
    ? 'DEC-PROD-007 高规格剧场版候选：[M7_TEMP] 核心审美工作项工作量 ×1.4、其他工作项 ×1.1；一原与背景美术改为内制；核心审美质量权重按 1.15 上浮，并在原公共/整片质量权重分配中归一。预算 ×1.30、Q_min +5、渠道回报 ×1.15，待 M7 标定。'
    : '#182 高规格 ' + label + '：[M7_TEMP] 核心审美工序工作量 ×1.4、其他 ×1.1；一原与背景美术改为内制；核心审美质量权重按 1.15 上浮并在公共 200‰ / 单集 800‰ 内归一。企划侧制作费 ×1.30、Q_min +5、渠道收入潜力 ×1.15；不改监督资格或项目类型。'
  for (const group of ['common', 'episode']) {
    for (const item of doc[group]) {
      item.work_total = Math.round(item.work_total * (item.core_aesthetic ? 1.4 : 1.1))
      if (group === 'episode' && item.key === 'key_animation') {
        item.outsourceable = false
        item.name = base.scale === 'movie' ? '原画制作（内制）' : '一原（内制）'
      }
      if (group === 'episode' && ['background', 'background_art'].includes(item.key)) {
        item.outsourceable = false
        item.name = '背景美术（内制）'
      }
    }
    const targetWeight = base.scale === 'movie'
      ? base[group].reduce((sum, item) => sum + item.quality_weight_permille, 0)
      : (group === 'common' ? 200 : 800)
    normalizeWeights(doc[group], targetWeight)
  }
  return doc
}

let changed = 0
for (const [baseId, id] of VARIANTS) {
  const doc = build(baseId, id)
  const path = TARGET + '/' + id + '.blueprint.json'
  const content = JSON.stringify(doc, null, 2) + '\n'
  let current = null
  try { current = readFileSync(path, 'utf8').replace(/\r\n/g, '\n') } catch {}
  if (current === content) continue
  changed++
  if (check) console.error('差异 ' + path)
  else writeFileSync(path, content)
}
if (check && changed > 0) process.exit(1)
console.log('高规格蓝图派生检查完成：11 份（差异 ' + changed + '）')
