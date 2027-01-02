/**
 * 从 content/events/*.json 提取冻结的事件叙事文案，供前端表现层使用（#369）。
 * 唯一权威源是 content/events，本脚本只做投影，不生成新台词、不改核心。
 *
 * 用法：node scripts/build-event-lines.mjs
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const sourceDir = resolve(root, 'content/events')
const target = resolve(root, 'apps/web/src/copy/eventLines.generated.json')

const files = readdirSync(sourceDir).filter((f) => f.endsWith('.json')).sort()
const lines = files.map((file) => {
  const card = JSON.parse(readFileSync(resolve(sourceDir, file), 'utf8'))
  return { id: card.id, foreshadow: card.foreshadow ?? null, description: card.description ?? null }
})
writeFileSync(target, `${JSON.stringify(lines, null, 2)}\n`, 'utf8')
console.log(`已生成 ${lines.length} 条事件台词 -> ${target}`)
