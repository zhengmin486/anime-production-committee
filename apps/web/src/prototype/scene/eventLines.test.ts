import { readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { hasEventLines, linesForEvent, speakerForEvent } from './eventLines'
import generated from '../../copy/eventLines.generated.json'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const sourceDir = resolve(repoRoot, 'content/events')

describe('#369 事件台词复用冻结文案', () => {
  it('前端台词索引与 content/events 权威源逐条一致', () => {
    const files = readdirSync(sourceDir).filter((f) => f.endsWith('.json')).sort()
    const expected = files.map((f) => {
      const card = JSON.parse(readFileSync(resolve(sourceDir, f), 'utf8'))
      return { id: card.id, foreshadow: card.foreshadow ?? null, description: card.description ?? null }
    })
    expect(generated).toEqual(expected)
  })

  it('台词只由 foreshadow + description 组成，不杜撰内容', () => {
    const speaker = { id: 'staff_dir', name: '陆知远' }
    const events = readdirSync(sourceDir).filter((f) => f.endsWith('.json')).map((f) =>
      JSON.parse(readFileSync(resolve(sourceDir, f), 'utf8')),
    )
    for (const card of events) {
      const lines = linesForEvent(card.id, speaker)
      expect(lines.map((l) => l.text)).toEqual([card.foreshadow, card.description].filter(Boolean))
      for (const line of lines) expect(line.speakerId).toBe('staff_dir')
    }
  })

  it('未知事件没有台词，调用方回落原有描述', () => {
    expect(hasEventLines('nonexistent_event')).toBe(false)
    expect(linesForEvent('nonexistent_event', { id: 'staff_dir', name: '陆知远' })).toEqual([])
  })

  it('说话人优先取事件所属项目在岗且有立绘的员工，否则回落名册首位', () => {
    const staff = [
      { id: 'staff_dir', name: '陆知远' },
      { id: 'staff_ka', name: '程野' },
      { id: 'staff_recruited', name: '新同事' },
    ]
    const allocations = [
      { staffId: 'staff_recruited', projectId: 'work_a' },
      { staffId: 'staff_ka', projectId: 'work_a' },
    ]
    expect(speakerForEvent(staff, allocations, 'work_a')?.id).toBe('staff_ka')
    expect(speakerForEvent(staff, allocations, 'work_b')?.id).toBe('staff_dir')
    expect(speakerForEvent(staff, allocations, null)?.id).toBe('staff_dir')
    expect(speakerForEvent([], allocations, null)).toBeNull()
  })
})
