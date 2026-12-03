#!/usr/bin/env node
// 内容作者命令：校验 content/events/*.json 与暂存位 content/events/incoming/*.json，
// 错误定位到文件 / 卡片 / 字段。暂存卡同口径校验，但不会被 build-event-catalog 打进运行时。
import { STAGED_EVENT_ROOT, validateEventCardSets } from './lib/event-content.mjs'
import { formatIssue } from './lib/event-schema.mjs'

const { active, staged, issues } = validateEventCardSets()
if (issues.length > 0) {
  console.error(`事件内容校验失败（${issues.length} 项）：`)
  for (const issue of issues) console.error(`  ${formatIssue(issue)}`)
  process.exit(1)
}
console.log(`事件内容校验通过：激活 ${active.cards.length} 张 + 暂存 ${staged.cards.length} 张（schema_version=1）`)
if (staged.cards.length > 0) {
  console.log(`  暂存位于 ${STAGED_EVENT_ROOT}/，进内嵌目录前需先让契约测试不再假定固定卡数`)
}
