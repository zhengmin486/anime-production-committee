import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DialogueLayer, type DialogueLine } from './DialogueLayer'

afterEach(cleanup)

const controls = { continue: '继续', skip: '跳过', history: '记录', closeHistory: '收起' }
const lines: readonly DialogueLine[] = [
  { speakerId: 'staff_dir', speakerName: '陆知远', text: '第一句铺垫。' },
  { speakerId: 'staff_dir', speakerName: '陆知远', text: '第二句事件。' },
]

describe('#369 对话交互', () => {
  it('speedMs=0 时立即显示全文，点击继续推进到下一句', () => {
    const { container } = render(<DialogueLayer lines={lines} controls={controls} speedMs={0} />)
    expect(container.querySelector('.scene-dialogue-body')?.textContent).toContain('第一句铺垫。')
    fireEvent.click(container.querySelector('.scene-dialogue-body')!)
    expect(container.querySelector('.scene-dialogue-body')?.textContent).toContain('第二句事件。')
  })

  it('打字机按字推进，点击立即补全当前句', () => {
    vi.useFakeTimers()
    try {
      const { container } = render(<DialogueLayer lines={lines} controls={controls} speedMs={20} />)
      const body = container.querySelector('.scene-dialogue-body')!
      expect(body.textContent).not.toContain('第一句铺垫。')
      act(() => { vi.advanceTimersByTime(200) })
      expect(body.textContent).not.toBe('第一句铺垫。')
      fireEvent.click(body)
      expect(body.textContent).toContain('第一句铺垫。')
    } finally {
      vi.useRealTimers()
    }
  })

  it('点击继续播完最后一句后触发 onComplete，不阻塞任何操作', () => {
    const done = vi.fn()
    const { container } = render(<DialogueLayer lines={lines} controls={controls} speedMs={0} onComplete={done} />)
    const body = container.querySelector('.scene-dialogue-body')!
    fireEvent.click(body)
    expect(done).not.toHaveBeenCalled()
    fireEvent.click(body)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('跳过立即显示末句并触发完成回调', () => {
    const done = vi.fn()
    const { container } = render(<DialogueLayer lines={lines} controls={controls} speedMs={20} onComplete={done} />)
    fireEvent.click(screen.getByRole('button', { name: '跳过' }))
    expect(container.querySelector('.scene-dialogue-body')?.textContent).toContain('第二句事件。')
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('历史可展开查看已播台词', () => {
    const { container } = render(<DialogueLayer lines={lines} controls={controls} speedMs={0} />)
    fireEvent.click(screen.getByRole('button', { name: '记录' }))
    fireEvent.click(container.querySelector('.scene-dialogue-body')!)
    expect(container.querySelector('.scene-dialogue-history')?.textContent).toContain('第一句铺垫。')
    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(container.querySelector('.scene-dialogue-history')).toBeNull()
  })

  it('没有台词时不渲染任何元素', () => {
    const { container } = render(<DialogueLayer lines={[]} controls={controls} />)
    expect(container.querySelector('.scene-dialogue')).toBeNull()
  })

  it('对话框旁只浮现当前说话人的立绘，换说话人时切换', () => {
    const { container } = render(
      <DialogueLayer
        lines={[
          { speakerId: 'staff_dir', speakerName: '陆知远', text: '第一句。' },
          { speakerId: 'staff_ka', speakerName: '程野', text: '第二句。' },
          { speakerId: 'staff_recruited_42', speakerName: '新同事', text: '第三句。' },
        ]}
        controls={controls}
        speedMs={0}
      />,
    )
    expect(container.querySelector('.scene-dialogue-portrait img')?.getAttribute('src'))
      .toBe('/assets/portraits/staff_dir.png')
    fireEvent.click(container.querySelector('.scene-dialogue-body')!)
    expect(container.querySelector('.scene-dialogue-portrait img')?.getAttribute('src'))
      .toBe('/assets/portraits/staff_ka.png')
    fireEvent.click(container.querySelector('.scene-dialogue-body')!)
    expect(container.querySelector('.scene-dialogue-portrait')).toBeNull()
  })
})
