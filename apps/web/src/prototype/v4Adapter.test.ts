import { describe, expect, it } from 'vitest'
import { adaptReceipt } from './v4Adapter'
import type { V4GameState, V4WeekReport } from './v4Types'

const state = {
  company: { week: 1, status: 'running' },
  finance: { opening_funds: 0, balance: 1000, entries: [], loans: [], solvency: { state: 'solvent', since_week: null, deadline_week: null, gap: 0 } },
  staff: [],
  works: [],
  events: { pending: [] },
  archive: { works: [], series: [], company_result: null },
  suppliers: [{ id: 'supplier_a', name: '东云作画' }],
  contracts: [{ id: 'outsource_01', supplier_id: 'supplier_a', item_id: 'work_01.ep01.inbetween' }],
} as unknown as V4GameState

const report: V4WeekReport = {
  week: 0,
  funds: { delta: 0, balance: 1000, costs: { salary: 0, operations: 0, production: 0, temporary: 0, overtime: 0 } },
  works: [],
  staff: [],
  settlements: [],
  events: { drawn: false, count: 0, events: [], expired: [] },
  outsourcing: [{ id: 'outsource_01', result: 'delay', points: 0 }],
  outsourcing_plan: [{
    work_id: 'work_01', item_id: 'work_01.ep01.inbetween', strategy: 'gap_fill',
    supplier_id: 'supplier_a', contract_id: 'outsource_02', work_total: 100, weekly_cap: 10, fee_total: 5000,
  }],
}

describe('外包周反馈', () => {
  it('把延误结果与自动签约计划转成可读行', () => {
    const receipt = adaptReceipt(state, report)
    expect(receipt.outsourcingLines).toEqual([
      '东云作画 · 动画（中割）：延误 0 点',
      '自动签约（gap_fill）：东云作画 · 动画（中割） · 100 点 / 周预留 10 · 预付 ¥5,000',
    ])
  })

  it('没有外包结果时不制造空行', () => {
    const receipt = adaptReceipt(state, { ...report, outsourcing: [], outsourcing_plan: [] })
    expect(receipt.outsourcingLines).toEqual([])
  })
})
