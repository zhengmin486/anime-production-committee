#!/usr/bin/env node
// 校验 docs/blueprints 下全部蓝图；供 npm run validate:blueprint 使用。
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const root = 'docs/blueprints'
const files = readdirSync(root).filter((name) => name.endsWith('.blueprint.json')).sort()
if (files.length === 0) {
  console.error(`${root} 下没有蓝图`)
  process.exit(1)
}
let failed = 0
for (const file of files) {
  const path = `${root}/${file}`
  const result = spawnSync(process.execPath, ['scripts/validate-blueprint.mjs', path], { encoding: 'utf8' })
  if (result.status !== 0) {
    failed += 1
    console.error(`校验失败：${path}`)
    if (result.stdout) console.error(result.stdout)
    if (result.stderr) console.error(result.stderr)
  } else {
    console.log(`校验通过：${path}`)
  }
}
if (failed > 0) process.exit(1)
console.log(`全部蓝图校验通过：${files.length} 份`)
