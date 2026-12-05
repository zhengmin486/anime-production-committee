import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { V4WeekPreview } from '../types/gameV4'
import { StaffRestPreview } from './StaffRestPreview'

const previewOf = (lines: Array<Partial<V4WeekPreview['staff_fatigue'][number]>>) => ({
  week: 11,
  next_week: 12,
  staff_fatigue: lines.map((line) => ({
    staff_id: 'staff_dir',
    staff_name: '监督',
    fatigue: 95,
    fatigue_delta_min: 8,
    fatigue_delta_max: 8,
    fatigue_after_min: 100,
    fatigue_after_max: 100,
    status: 'work',
    forced_rest_weeks: 0,
    forced_rest_weeks_next: 0,
    ...line
  }))
}) as unknown as V4WeekPreview

describe('StaffRestPreview', () => {
  it('没有员工进入休养时不渲染', () => {
    const { container } = render(<StaffRestPreview preview={previewOf([{}])} />)
    expect(container.firstChild).toBeNull()
  })

  it('预览为空时不渲染', () => {
    const { container } = render(<StaffRestPreview preview={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('列出下周进入强制休养的人与周数', () => {
    render(<StaffRestPreview preview={previewOf([{ staff_name: '监督', forced_rest_weeks_next: 2 }])} />)
    const block = screen.getByTestId('staff-rest-preview')
    expect(block).toHaveTextContent('第 12 周强制休养')
    expect(block).toHaveTextContent('监督')
    expect(block).toHaveTextContent('休养 2 周')
    expect(block).toHaveTextContent('照付周薪')
  })

  it('本周末正在休养的员工（下周倒计时将归零）也要出现', () => {
    render(<StaffRestPreview preview={previewOf([
      { staff_name: '作画', status: 'forced_rest', forced_rest_weeks: 1, forced_rest_weeks_next: 0 }
    ])} />)
    expect(screen.getByTestId('staff-rest-preview')).toHaveTextContent('作画')
  })
})
