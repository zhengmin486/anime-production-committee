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

  it('周结果同时给出结构化形态，供合同列表挂回外注件（#170 收尾）', () => {
    const receipt = adaptReceipt(state, {
      ...report,
      outsourcing: [
        { id: 'outsource_01', result: 'delay', points: 0 },
        { id: 'outsource_02', result: 'delivered', points: 40 },
        { id: 'outsource_03', points: -15 },
      ],
    })
    expect(receipt.outsourcingResults).toEqual([
      { id: 'outsource_01', result: 'delay', points: 0 },
      { id: 'outsource_02', result: 'delivered', points: 40 },
      { id: 'outsource_03', result: 'delivered', points: -15 },
    ])
  })

  it('没有周报时不制造结构化结果', () => {
    expect(adaptReceipt(state).outsourcingResults).toEqual([])
  })
})

describe('成本回执对账（#170 收尾）', () => {
  it('六桶成本都进入回执、金额为负，现金变化与回执口径一致', () => {
    const receipt = adaptReceipt(state, {
      ...report,
      funds: {
        delta: -180_000, balance: 820_000,
        costs: { salary: 100_000, operations: 30_000, production: 20_000, temporary: 10_000, overtime: 15_000, polish: 5_000 },
      },
    })
    const buckets = receipt.costLines.map((line) => ({ category: line.category, amount: line.amount }))
    expect(buckets).toEqual([
      { category: 'salary', amount: -100_000 },
      { category: 'temporary', amount: -10_000 },
      { category: 'operations', amount: -30_000 },
      { category: 'production', amount: -20_000 },
      { category: 'overtime', amount: -15_000 },
      { category: 'polish', amount: -5_000 },
    ])
    expect(receipt.cashDelta).toBe(-180_000)
  })

  it('零金额的桶不制造空行，成本桶缺省时不伪装有支出', () => {
    const receipt = adaptReceipt(state, {
      ...report,
      funds: { delta: 0, balance: 1000, costs: { salary: 50_000, operations: 0, production: 0 } },
    })
    expect(receipt.costLines).toEqual([{ category: 'salary', label: expect.any(String), amount: -50_000 }])
    expect(adaptReceipt(state, { ...report, funds: { delta: 0, balance: 1000 } }).costLines).toEqual([])
  })
})
