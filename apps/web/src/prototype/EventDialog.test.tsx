import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EventDialog } from './EventDialog'
import type { EventCard } from './model'
import { linesForEvent } from './scene/eventLines'

afterEach(cleanup)

const event: EventCard = {
  id: 'animator_exhaustion',
  scope: 'project',
  projectId: 'work_a',
  tier: 'normal',
  title: '原画师体力透支',
  description: '第 1 周冒出来的事，2 种处理方式各自有代价和风险。',
  signals: [],
  options: [
    { id: 'accept', label: '再撑一阵', cost: 0, gain: '士气 -6', risk: 'low', riskNote: '士气下滑', fits: '保守' },
    { id: 'replace', label: '临时换人顶班', cost: 320000, gain: '动画质量 -2', risk: 'medium', riskNote: '交接损耗', fits: '加班' },
  ],
  outcomes: {},
  deadlineWeek: null,
  viewed: true,
}

const speaker = { id: 'staff_dir', name: '陆知远' }
const lines = linesForEvent(event.id, speaker)

describe('#369 事件弹窗对话呈现', () => {
  it('有冻结台词时显示说话人、台词与全部原选项，选项不被对话阻塞', () => {
    const resolve = vi.fn()
    const { container } = render(
      <EventDialog event={event} projectTitle="测试作品" busy={false} lines={lines}
        onClose={vi.fn()} onView={vi.fn()} onResolve={resolve} />,
    )
    expect(container.querySelector('.event-dialog-scene .scene-dialogue-head strong')?.textContent).toBe('陆知远')
    expect(container.querySelector('.event-dialog .scene-dialogue-face')?.getAttribute('src')).toBe('/assets/portraits/staff_dir.png')
    expect(screen.getByRole('button', { name: '跳过' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /再撑一阵/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /临时换人顶班/ })).toBeTruthy()
    // 台词未播完也能直接选选项，演出不阻塞经营
    fireEvent.click(screen.getByRole('button', { name: /再撑一阵/ }))
    fireEvent.click(screen.getByRole('button', { name: '确认处理' }))
    expect(resolve).toHaveBeenCalledWith('accept')
  })

  it('跳过立即显示末句台词，历史可展开', () => {
    const { container } = render(
      <EventDialog event={event} projectTitle="测试作品" busy={false} lines={lines}
        onClose={vi.fn()} onView={vi.fn()} onResolve={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '跳过' }))
    expect(container.querySelector('.scene-dialogue-body')?.textContent).toContain('原画师的疲劳已经逼近极限')
    fireEvent.click(screen.getByRole('button', { name: '记录' }))
    expect(container.querySelector('.scene-dialogue-history')?.textContent).toContain('最近两周的加班记录持续攀升')
  })

  it('没有冻结台词时回落到原有描述，选项照常', () => {
    const { container } = render(
      <EventDialog event={event} projectTitle="测试作品" busy={false} lines={[]}
        onClose={vi.fn()} onView={vi.fn()} onResolve={vi.fn()} />,
    )
    expect(container.querySelector('.event-dialog-body')?.textContent).toBe(event.description)
    expect(container.querySelector('.scene-dialogue')).toBeNull()
    expect(screen.getByRole('button', { name: /再撑一阵/ })).toBeTruthy()
  })
})
