#!/usr/bin/env node
// 从每个已注册普通蓝图派生高规格方案；只改变项目工作量、外包边界与质量权重。
// 规则为 DEC-PROD-007 的 [M7_TEMP] 候选，不改员工资格、监督门槛或玩家命令。
import { readFileSync, writeFileSync } from 'node:fs'

const VARIANTS = [
  ['tv_standard', 'tv_high_spec', '高规格 TV 季番（10 集）'],
  ['ova_small', 'ova_small_high_spec', '高规格 OVA 短篇（1 集）'],
  ['ova_medium', 'ova_medium_high_spec', '高规格 OVA 中篇（2 集）'],
  ['ova_large', 'ova_large_high_spec', '高规格 OVA 长篇（3 集）'],
  ['short_small', 'short_small_high_spec', '高规格短篇动画（4 集）'],
  ['short_medium', 'short_medium_high_spec', '高规格短篇动画（6 集）'],
  ['short_large', 'short_large_high_spec', '高规格短篇动画（8 集）'],
  ['tv_medium', 'tv_medium_high_spec', '高规格 TV 季番（12 集）'],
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

function build(baseId, id, name) {
  const base = JSON.parse(readFileSync(TARGET + '/' + baseId + '.blueprint.json', 'utf8'))
  const doc = JSON.parse(JSON.stringify(base))
  doc.id = id
  doc.name = name
  const label = base.scale === 'tv' ? 'TV' : base.scale === 'ova' ? 'OVA' : '短篇'
  doc.notes = '#182 高规格 ' + label + '：[M7_TEMP] 核心审美工序工作量 ×1.4、其他 ×1.1；一原与背景美术改为内制；核心审美质量权重按 1.15 上浮并在公共 200‰ / 单集 800‰ 内归一。企划侧制作费 ×1.30、Q_min +5、渠道收入潜力 ×1.15；不改监督资格或项目类型。'
  for (const group of ['common', 'episode']) {
    for (const item of doc[group]) {
      item.work_total = Math.round(item.work_total * (item.core_aesthetic ? 1.4 : 1.1))
      if (group === 'episode' && item.key === 'key_animation') { item.outsourceable = false; item.name = '一原（内制）' }
      if (group === 'episode' && item.key === 'background') { item.outsourceable = false; item.name = '背景美术（内制）' }
    }
    normalizeWeights(doc[group], group === 'common' ? 200 : 800)
  }
  return doc
}

let changed = 0
for (const [baseId, id, name] of VARIANTS) {
  const doc = build(baseId, id, name)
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
console.log('高规格蓝图派生检查完成：8 份（差异 ' + changed + '）')
