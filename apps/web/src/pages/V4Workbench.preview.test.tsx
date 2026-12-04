import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { V4WeekPreview } from '../types/weekPreview'
import type { V4GameState } from '../types/gameV4State'
import V4Workbench from './V4Workbench'

const mocks = vi.hoisted(() => ({
  store: {
    game: null as V4GameState | null,
    lastReport: null,
    busy: false,
    error: null,
    notice: null,
    rulesWarning: false,
    saveConflict: false,
    start: vi.fn(),
    load: vi.fn(),
    save: vi.fn(),
    cancelOverwrite: vi.fn(),
    command: vi.fn(),
    clearMessage: vi.fn(),
  },
  previewWeekV4: vi.fn(),
  commercialRecordsV4: vi.fn(),
}))
vi.mock('../stores/gameStoreV4', () => ({ useGameStoreV4: () => mocks.store }))
vi.mock('../services/gameV4', () => ({
  previewWeekV4: mocks.previewWeekV4,
  commercialRecordsV4: mocks.commercialRecordsV4,
}))

const game = () => ({
  version: 4, seed: 3,
  company: { id: 'company_01', name: '第七帧社', founded_week: 0, week: 3, status: 'running', end_reason: null, reputation: 20, reputation_log: [], facility_expansion_level: 0 },
  staff: [], recruitment: { pool: [], free_pool: [], pity: { since_sr: 0, since_ssr: 0 }, last_scout_week: null }, temporary_candidates: [], works: [], suppliers: [], contracts: [],
  partners: [], committees: [],
  market: { heat: {}, slots: [], custom_offer: null, proposal: null, refresh_week: null, last_competition_round: 0, competitors: [] },
  events: { pending: [], last_event_week: null, per_work: {} },
  finance: { opening_funds: 2000000, balance: 2000000, entries: [], loans: [], solvency: { state: 'solvent', since_week: null, deadline_week: null, gap: 0 } },
  archive: { works: [], series: [], company_result: null },
}) as unknown as V4GameState

const preview = (): V4WeekPreview => ({
  schema_version: 'v4-week-preview-1',
  week: 3,
  finance: {
    salary_total: 700, temporary_total: 100, operations_total: 200, production_total: 60,
    dispatch_income_total: 0, rigid_total: 1060, balance_after: 1000, affordable: true, gap: 0,
  },
  qualification: { ok: true, issues: [] },
  projects: [], staff: [],
  not_modeled: [{ key: 'overtime_fatigue', label: '加班疲劳尚未进入周结算' }],
})

beforeEach(() => {
  mocks.store.game = game()
  mocks.previewWeekV4.mockReset().mockResolvedValue(preview())
  mocks.commercialRecordsV4.mockReset().mockResolvedValue({ as_of_week: 0, records: [], totals: {}, net_cash_change: 0 })
})

it('工作台展示 C++ 只读预览并标注未计入项', async () => {
  render(<V4Workbench />)
  await waitFor(() => expect(screen.getByText('本周计划预览')).toBeInTheDocument())
  expect(screen.getByText('现金够付本周刚性支出')).toBeInTheDocument()
  expect(screen.getByText(/加班疲劳尚未进入周结算/)).toBeInTheDocument()
  expect(mocks.previewWeekV4).toHaveBeenCalledWith(mocks.store.game)
  expect(mocks.store.command).not.toHaveBeenCalled()
})
