import { describe, expect, it } from 'vitest'
import { adaptReceipt } from './v4Adapter'
import type { V4GameState, V4WeekReport } from './v4Types'

/* 只验外包周反馈这一条：结果与自动签约分开成行，没有外包时不制造空行。 */
const state = {
  company: { week: 1, status: 'running' },
  finance: { balance: 1000, entries: [], loans: [] },
  staff: [],
  works: [],
  events: { pending: [] },
  archive: { works: [], series: [], company_result: null },
  suppliers: [{ id: 'supplier_a', name: '东云作画' }],
  contracts: [{ id: 'outsource_01', supplier_id: 'supplier_a', item_id: 'work_01.ep01.inbetween' }],
} as unknown as V4GameState

const report: V4WeekReport = {
  week: 0,
  funds: { delta: 0, balance: 1000, costs: { salary: 0, operations: 0, production: 0 } },
  works: [],
  staff: [],
  settlements: [],
  events: { drawn: false, count: 0, events: [], expired: [] },
  outsourcing: [{ id: 'outsource_01', result: 'delay', points: 0 }],
  outsourcing_plan: [{
    work_id: 'work_01', item_id: 'work_01.ep01.inbetween', strategy: 'gap_fill',
    supplier_id: 'supplier_a', work_total: 100, weekly_cap: 10, fee_total: 5000,
  }],
}

describe('外包周反馈', () => {
  it('把延误结果与自动签约计划转成可读行', () => {
    const receipt = adaptReceipt(state, report)
    expect(receipt.outsourcingLines).toHaveLength(2)
    expect(receipt.outsourcingLines?.[0]).toContain('东云作画')
    expect(receipt.outsourcingLines?.[0]).toContain('中割')
    expect(receipt.outsourcingLines?.[0]).toContain('延误')
    expect(receipt.outsourcingLines?.[1]).toContain('自动签约')
    expect(receipt.outsourcingLines?.[1]).toContain('100')
  })

  it('没有外包结果时不制造空行', () => {
    const receipt = adaptReceipt(state, { ...report, outsourcing: [], outsourcing_plan: [] })
    expect(receipt.outsourcingLines).toEqual([])
  })
})
