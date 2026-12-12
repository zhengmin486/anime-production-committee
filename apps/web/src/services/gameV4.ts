import { isV4State, isV4WeekResponse, V4_METHODS } from '../prototype/v4Types'
import { isV4CommercialRecords, isV4WeekPreview } from '../types/gameV4'
import { describeLoadError, loadWithRetry } from './loadRetry'
import type { V4GameState, V4Method, V4StateResponse, V4VendorReceipt, V4WeekResponse, V4WorkActionResponse } from '../prototype/v4Types'
import type { V4CommercialRecords, V4WeekPreview } from '../types/gameV4'
import type { V4GameState as V4TypedGameState } from '../types/gameV4State'

export type V4Module = Record<V4Method, (input: string) => string> & {
  hash_state: (input: string) => string
  commercial_records: (input: string) => string
  preview_next_week: (input: string) => string
  validate_state: (input: string) => string
}
export type V4ServiceErrorCode = 'LOAD_FAILED' | 'CALL_FAILED' | 'INVALID_RESPONSE' | 'INVALID_STATE' | 'INVALID_INPUT' | 'NOT_FOUND' | 'INVALID_PHASE' | 'INSUFFICIENT_FUNDS' | 'CAPACITY_EXCEEDED' | 'DEPENDENCY_UNMET' | 'COMPANY_ENDED' | 'MODE_NOT_ALLOWED' | 'GATE_UNMET' | 'NOT_IMPLEMENTED' | 'INTERNAL_ERROR'

export class GameV4Error extends Error {
  gap?: number
  constructor(public readonly code: V4ServiceErrorCode, message: string, options?: ErrorOptions) {
    super(message, { cause: options?.cause })
    this.name = 'GameV4Error'
  }
}

let modulePromise: Promise<V4Module> | undefined

async function loadGameV4Module(): Promise<V4Module> {
  const url = new URL(`${import.meta.env.BASE_URL}wasm/v4.mjs`, window.location.href)
  const { default: createGameCoreV4 } = await import(/* @vite-ignore */ url.href)
  const module: V4Module = await createGameCoreV4({ locateFile: (file: string) => new URL(file, url).href })
  for (const method of [...V4_METHODS, 'hash_state', 'commercial_records', 'validate_state'] as const) {
    if (typeof module?.[method] !== 'function') throw new Error(`缺少 ${method} 导出`)
  }
  return module
}

export function loadGameV4(): Promise<V4Module> {
  if (!modulePromise) {
    /* 暂态下载失败自动重试；确定性失败（版本过低、导出缺失）不重试，直接给出原因。 */
    modulePromise = loadWithRetry(() => loadGameV4Module()).catch((error: unknown) => {
      modulePromise = undefined
      throw new GameV4Error('LOAD_FAILED', describeLoadError(error), { cause: error })
    })
  }
  return modulePromise
}

async function call(method: V4Method | 'hash_state' | 'commercial_records' | 'preview_next_week' | 'validate_state', input: unknown): Promise<Record<string, unknown>> {
  const module = await loadGameV4()
  let raw: string
  try {
    raw = module[method](JSON.stringify(input))
  } catch (cause) {
    throw new GameV4Error('CALL_FAILED', '规则核心调用异常，当前经营状态未改变。', { cause })
  }
  let result: unknown
  try {
    result = JSON.parse(raw)
  } catch (cause) {
    throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了无效 JSON。', { cause })
  }
  if (typeof result !== 'object' || result === null || Array.isArray(result)) {
    throw new GameV4Error('INVALID_RESPONSE', '规则核心返回的数据结构无效。')
  }
  const response = result as Record<string, unknown>
  if ('error' in response) {
    const error = response.error
    if (typeof error !== 'object' || error === null || !('code' in error) || typeof error.code !== 'string' || !('message' in error) || typeof error.message !== 'string') {
      throw new GameV4Error('INVALID_RESPONSE', '规则核心返回的错误结构无效。')
    }
    const allowed: V4ServiceErrorCode[] = ['INVALID_STATE', 'INVALID_INPUT', 'NOT_FOUND', 'INVALID_PHASE', 'INSUFFICIENT_FUNDS', 'CAPACITY_EXCEEDED', 'DEPENDENCY_UNMET', 'COMPANY_ENDED', 'MODE_NOT_ALLOWED', 'GATE_UNMET', 'NOT_IMPLEMENTED', 'INTERNAL_ERROR']
    if (!allowed.includes(error.code as V4ServiceErrorCode)) throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了未知错误码。')
    // M0 §6：INSUFFICIENT_FUNDS 的可选 gap 是玩家可用的缺口金额，不得在此丢弃。
    const rawGap = (error as Record<string, unknown>).gap
    const gap = error.code === 'INSUFFICIENT_FUNDS' && typeof rawGap === 'number' && Number.isSafeInteger(rawGap) && rawGap >= 0 ? rawGap : undefined
    const serviceError = new GameV4Error(error.code as V4ServiceErrorCode,
      gap === undefined ? error.message : `${error.message}（缺口 ¥${gap.toLocaleString('zh-CN')}）`)
    serviceError.gap = gap
    throw serviceError
  }
  return response
}

async function stateResponse(method: V4Method, input: unknown): Promise<V4StateResponse> {
  const response = await call(method, input)
  if (!isV4State(response.state)) throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了无效 v4 状态。')
  return response as unknown as V4StateResponse
}

export function initializeGameV4(seed: number): Promise<V4StateResponse> {
  return stateResponse('initialize_game', { seed })
}

export function startWorkV4(state: V4GameState, offerId: string, mode: 'contract' | 'committee', percent = 0, committeePartnerIds: string[] = []): Promise<V4WorkActionResponse> {
  return stateResponse('start_work', { state, offer_id: offerId, mode, ...(mode === 'committee' ? { percent, committee_partner_ids: committeePartnerIds } : {}) })
}

export function lockOfferV4(state: V4GameState, offerId: string): Promise<V4StateResponse & { offer_id?: string; deposit_paid?: number }> {
  return stateResponse('lock_offer', { state, offer_id: offerId })
}

export interface V4FacilityExpansionReceipt {
  granted: boolean
  previous_level: number
  facility_expansion_level: number
  core_staff_capacity: number
  cost: number
  weekly_maintenance: number
  ledger_entry_id: string | null
}

export function upgradeFacilityExpansionV4(state: V4GameState): Promise<V4StateResponse & { facility_expansion: V4FacilityExpansionReceipt }> {
  return stateResponse('upgrade_facility_expansion', { state }) as Promise<V4StateResponse & { facility_expansion: V4FacilityExpansionReceipt }>
}

export function assignStaffV4(state: V4GameState, staffId: string, workId: string | null): Promise<V4StateResponse> {
  return stateResponse('assign_staff', { state, staff_id: staffId, work_id: workId })
}

// M0 命令 26：工作项级人工指派（设计基线 §11.2 的玩家覆盖权）。null 取消指派，回到自动流转。
export function assignWorkItemV4(state: V4GameState, staffId: string, itemId: string | null): Promise<V4StateResponse> {
  return stateResponse('assign_work_item', { state, staff_id: staffId, item_id: itemId })
}

// M0 命令 27：玩家侧撤回申请（§11.3）。本周仍按原归属结算，周结算后进入公司空闲池。
export function requestReleaseV4(state: V4GameState, staffId: string): Promise<V4StateResponse & { release_after_week?: number; message?: string }> {
  return stateResponse('request_release', { state, staff_id: staffId })
}

// M0 命令 28：监督替补交接（§11.3）。资格沿用开工定岗与 INV-27 的同一套职业通道 + S 门槛判定。
export function appointSupervisorV4(state: V4GameState, workId: string, staffId: string):
  Promise<V4StateResponse & { previous_supervisor_staff_id?: string; message?: string }> {
  return stateResponse('appoint_supervisor', { state, work_id: workId, staff_id: staffId })
}

export function changeStaffProfessionV4(state: V4GameState, staffId: string, profession: '监督' = '监督'): Promise<V4StateResponse> {
  return stateResponse('change_staff_profession', { state, staff_id: staffId, profession })
}

export function scoutV4(state: V4GameState): Promise<V4StateResponse & { added_ids?: string[] }> {
  return stateResponse('scout', { state })
}

export function hireCoreV4(state: V4GameState, staffId: string): Promise<V4StateResponse> {
  return stateResponse('hire_core', { state, staff_id: staffId })
}

export function hireTemporaryV4(state: V4GameState, workId: string, candidateId: string): Promise<V4StateResponse> {
  return stateResponse('hire_temporary', { state, work_id: workId, candidate_id: candidateId })
}

export function dismissStaffV4(state: V4GameState, staffId: string): Promise<V4StateResponse> {
  return stateResponse('dismiss_staff', { state, staff_id: staffId })
}

export async function signOutsourcingV4(state: V4GameState, input: { workId: string; itemId: string; supplierId: string; workTotal: number; mode: 'normal' | 'emergency' }): Promise<V4StateResponse & V4VendorReceipt & { message?: string }> {
  const result = await stateResponse('sign_outsourcing', {
    state, work_id: input.workId, item_id: input.itemId, supplier_id: input.supplierId,
    work_total: input.workTotal, mode: input.mode,
  }) as V4StateResponse & V4VendorReceipt & { message?: string }
  result.message = `核心外包签约成功：合同 ${result.contract_id}，预付 ¥${result.fee_total.toLocaleString('zh-CN')}，周产能 ${result.weekly_cap}。`
  return result
}

export function setWorkPlanV4(state: V4GameState, workId: string, plan: Record<string, unknown>): Promise<V4StateResponse> {
  return stateResponse('set_work_plan', { state, work_id: workId, plan })
}

/* 整话打包：把这一话剩下的活按工种分给几家外包商；传单个 id 时走老的单商路径。 */
export async function packageEpisodeV4(state: V4GameState, workId: string, episodeId: string, supplierIds: string | string[]): Promise<V4StateResponse & { contracts: unknown[]; fee_total: number; item_count: number; message?: string }> {
  const result = await stateResponse('package_episode', {
    state, work_id: workId, episode_id: episodeId,
    ...(Array.isArray(supplierIds) ? { supplier_ids: supplierIds } : { supplier_id: supplierIds }),
  }) as V4StateResponse & { contracts: unknown[]; fee_total: number; item_count: number; message?: string }
  result.message = `整话打包成功：${result.item_count} 件活，当场付款 ¥${result.fee_total.toLocaleString('zh-CN')}。`
  return result
}

export async function advanceWeekV4(state: V4GameState): Promise<V4WeekResponse> {
  const response = await call('advance_week', { state })
  if (!isV4WeekResponse(response)) throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了无效周报或状态。')
  return response as unknown as V4WeekResponse
}

export function viewEventV4(state: V4GameState, workId: string, eventId: string): Promise<V4StateResponse> {
  return stateResponse('view_event', { state, work_id: workId, event_id: eventId })
}

export async function resolveEventV4(state: V4GameState, workId: string, eventId: string, optionId: string): Promise<V4StateResponse & { message?: string; vendor?: V4VendorReceipt }> {
  const result = await stateResponse('resolve_event', { state, work_id: workId, event_id: eventId, option_id: optionId }) as V4StateResponse & { message?: string; vendor?: V4VendorReceipt }
  const vendor = result.vendor
  if (vendor) result.message = `核心已完成应急外包：合同 ${vendor.contract_id}，全额预付 ¥${vendor.fee_total.toLocaleString('zh-CN')}，周产能 ${vendor.weekly_cap}。`
  return result
}

export function createCustomOfferV4(state: V4GameState, name: string, source: 'manga' | 'light_novel' | 'game' | 'original', scale: 'ova' | 'short' | 'tv' | 'movie', style: 'normal' | 'meme' | 'ai'): Promise<V4StateResponse> {
  return stateResponse('create_custom_offer', { state, name, source, scale, style })
}

export function proposalActionV4(method: 'adopt_proposal' | 'reject_proposal', state: V4GameState): Promise<V4StateResponse> {
  return stateResponse(method, { state })
}

// 裁决二（issue #235）：员工原创提案的采纳 / 修改 / 拒绝。modify 只开放规模与风格两个自由度，
// 经济字段仍由核心按 DEC-PROD-006 矩阵与已注册蓝图现算，前端不传预算与工期。
export function reviewStaffProposalV4(
  state: V4GameState,
  action: 'adopt' | 'modify' | 'reject',
  overrides: { scale?: 'ova' | 'short' | 'tv' | 'movie'; style?: 'normal' | 'meme' | 'ai' } = {}
): Promise<V4StateResponse> {
  return stateResponse('review_staff_proposal', { state, action, ...overrides })
}

export async function workActionV4(method: 'deliver_work' | 'abort_work' | 'buy_tv_service' | 'request_extension' | 'end_company' | 'finalize_delivery' | 'finalize_company', state: V4GameState, workId?: string): Promise<V4WorkActionResponse> {
  const result = await stateResponse(method, { state, ...(workId === undefined ? {} : { work_id: workId }) }) as V4WorkActionResponse
  if (method === 'deliver_work' || method === 'abort_work') {
    const report = result.report ?? {}
    const work = result.state.archive.works.find((item) => item.id === report.work_id) ?? result.state.works.find((item) => item.id === report.work_id)
    const title = work ? ('offer' in work ? work.offer.name : work.name) : report.work_id ?? '作品'
    const rating = typeof report.rating === 'string' ? `评级 ${report.rating}` : '未评级'
    const revenue = typeof report.commercial_revenue === 'number' ? `商业收入 ¥${report.commercial_revenue.toLocaleString('zh-CN')}` : '无商业收入'
    const net = typeof report.net_received === 'number' ? `净到账 ¥${report.net_received.toLocaleString('zh-CN')}` : '净到账以核心流水为准'
    result.message = method === 'abort_work'
      ? `${title} 已由核心中止结算：${rating}，${net}。`
      : `${title} 已由核心交付并写入 Archive：${rating}，${revenue}，${net}。可在发行与市场 → 查看公司作品墙复核。`
  }
  return result
}

export async function commercialRecordsV4(state: V4TypedGameState): Promise<V4CommercialRecords> {
  const response = await call('commercial_records', { state })
  if (!isV4CommercialRecords(response)) throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了无效长期商业记录。')
  return response
}

/* 只读预演：界面拿到的是原型侧的状态快照，形状由 isV4WeekPreview 在运行时把关。 */
export async function previewNextWeekV4(state: unknown): Promise<V4WeekPreview> {
  const response = await call('preview_next_week', { state })
  if (!isV4WeekPreview(response)) throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了无效的下周安排预览。')
  return response
}

export async function hashStateV4(state: V4GameState): Promise<string> {
  const response = await call('hash_state', { state })
  if (typeof response.hash !== 'string') throw new GameV4Error('INVALID_RESPONSE', '规则核心返回了无效状态哈希。')
  return response.hash
}

export async function validateStateV4(state: unknown): Promise<void> {
  const response = await call('validate_state', { state })
  if (response.valid !== true) throw new GameV4Error('INVALID_RESPONSE', '规则核心未确认存档状态有效。')
}
