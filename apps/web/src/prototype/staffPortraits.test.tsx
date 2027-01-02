import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { StaffProfile } from './StaffProfile'
import { PersonnelPage } from './PersonnelPage'
import type { PrototypeData, Staff } from './model'
import type { V4GameState } from './v4Types'

afterEach(cleanup)

function makeStaff(id: string, name: string): Staff {
  return {
    id, name, role: '监督', employment: 'core', fatigue: 20, morale: 80,
    weeklySalary: 100, statusNote: '', abilities: {}, experience: {}, potential: {},
  } as unknown as Staff
}

const data = {
  company: { week: 1, status: 'running' },
  staff: [makeStaff('staff_dir', '陆知远'), makeStaff('staff_recruited_42', '新同事')],
  projects: [], history: [], allocations: [], temporaryCandidates: [], contentCandidates: [],
  facilityExpansion: { capacity: 4 },
} as unknown as PrototypeData

const state = {
  company: { status: 'running' },
  staff: [{ employment: 'core' }],
  events: { pending: [] },
  recruitment: { last_scout_week: 0 },
} as unknown as V4GameState

describe('员工名册与档案立绘', () => {
  it('档案页按 staff.id 显示真实立绘，没有立绘的员工保持占位', () => {
    const { container, rerender } = render(
      <StaffProfile staff={data.staff[0]} data={data} onBack={() => {}} />,
    )
    expect(container.querySelector('.staff-portrait-art')?.getAttribute('src'))
      .toBe('/assets/portraits/staff_dir.png')
    expect(container.querySelector('.staff-portrait .staff-block')).toBeNull()

    rerender(<StaffProfile staff={data.staff[1]} data={data} onBack={() => {}} />)
    expect(container.querySelector('.staff-portrait-art')).toBeNull()
    expect(container.querySelector('.staff-portrait .staff-block')).toBeTruthy()
  })

  it('名册列表有立绘显示头像，其余保留图标占位', () => {
    const { container } = render(
      <PersonnelPage
        data={data}
        state={state}
        busy={false}
        execute={async () => true}
        selection={null}
        onSelect={() => {}}
        onOpenProfile={() => {}}
        focus="roster"
      />,
    )
    const rows = container.querySelectorAll('.staff-load-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].querySelector('.staff-block-art')?.getAttribute('src'))
      .toBe('/assets/portraits/staff_dir.png')
    expect(rows[1].querySelector('.staff-block-art')).toBeNull()
    expect(rows[1].querySelector('.staff-block svg')).toBeTruthy()
  })
})
