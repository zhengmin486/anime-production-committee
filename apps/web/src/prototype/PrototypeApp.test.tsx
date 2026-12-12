import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PrototypeApp from './PrototypeApp'
import { MarketOffers } from './MarketBusiness'
import { adaptV4State } from './v4Adapter'
import { clearGuideSeen } from './guideSeen'
import { clearTutorial } from './tutorial'
import { loadGameV4 } from '../services/gameV4'
import { money, rejectReason, studioText } from '../copy'
import type { V4GameState, V4WeekReport } from './v4Types'

/* 开发者黑话与实现细节；行业术语不在此列（2026-12-06 #263 裁决）。 */
const IMPLEMENTATION_TERMS = /核心|归档|Archive|placeholder|WASM|C\+\+|契约|原子|Mock|\bv4\b|advance_week|投影|pixel|teaser/i

vi.mock('../services/gameV4', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/gameV4')>()
  const require = createRequire(import.meta.url)
  const createV4 = require('../../../../build/v4/v4.mjs').default as (options?: Record<string, unknown>) => Promise<Record<string, (input: string) => string>>
  const core = await createV4()
  const initialized = JSON.parse(core.initialize_game(JSON.stringify({ seed: 20261127 })))
  if (initialized.error) throw new Error(JSON.stringify(initialized.error))
  const invoke = async (method: string, input: unknown): Promise<{ state: V4GameState; report?: V4WeekReport; message?: string }> => {
    const response = JSON.parse(core[method](JSON.stringify(input)))
    if (response.error) throw new actual.GameV4Error(response.error.code, response.error.message)
    return response
  }
  return {
    ...actual,
    loadGameV4: async () => core,
    initializeGameV4: (seed: number) => invoke('initialize_game', { seed }),
    startWorkV4: (state: V4GameState, offerId: string, mode: 'contract' | 'committee', percent = 0, committeePartnerIds: string[] = []) => invoke('start_work', { state, offer_id: offerId, mode, ...(mode === 'committee' ? { percent, committee_partner_ids: committeePartnerIds } : {}) }),
    lockOfferV4: (state: V4GameState, offerId: string) => invoke('lock_offer', { state, offer_id: offerId }),
    assignStaffV4: (state: V4GameState, staffId: string, workId: string | null) => invoke('assign_staff', { state, staff_id: staffId, work_id: workId }),
    scoutV4: (state: V4GameState) => invoke('scout', { state }),
    hireCoreV4: (state: V4GameState, staffId: string) => invoke('hire_core', { state, staff_id: staffId }),
    dismissStaffV4: (state: V4GameState, staffId: string) => invoke('dismiss_staff', { state, staff_id: staffId }),
    signOutsourcingV4: (state: V4GameState, input: { workId: string; itemId: string; supplierId: string; workTotal: number; mode: 'normal' | 'emergency' }) => invoke('sign_outsourcing', { state, work_id: input.workId, item_id: input.itemId, supplier_id: input.supplierId, work_total: input.workTotal, mode: input.mode }),
    setWorkPlanV4: (state: V4GameState, workId: string, plan: Record<string, unknown>) => invoke('set_work_plan', { state, work_id: workId, plan }),
    advanceWeekV4: (state: V4GameState) => invoke('advance_week', { state }),
    viewEventV4: (state: V4GameState, workId: string, eventId: string) => invoke('view_event', { state, work_id: workId, event_id: eventId }),
    resolveEventV4: (state: V4GameState, workId: string, eventId: string, optionId: string) => invoke('resolve_event', { state, work_id: workId, event_id: eventId, option_id: optionId }),
    createCustomOfferV4: (state: V4GameState, name: string, source: string, scale: string, style: string) => invoke('create_custom_offer', { state, name, source, scale, style }),
    hireTemporaryV4: (state: V4GameState, workId: string, candidateId: string) => invoke('hire_temporary', { state, work_id: workId, candidate_id: candidateId }),
    packageEpisodeV4: (state: V4GameState, workId: string, episodeId: string, supplierIds: string | string[]) => invoke('package_episode', { state, work_id: workId, episode_id: episodeId, ...(Array.isArray(supplierIds) ? { supplier_ids: supplierIds } : { supplier_id: supplierIds }) }),
    upgradeFacilityExpansionV4: (state: V4GameState) => invoke('upgrade_facility_expansion', { state }),
    reviewStaffProposalV4: (state: V4GameState, action: 'adopt' | 'modify' | 'reject', overrides: { scale?: string; style?: string } = {}) => invoke('review_staff_proposal', { state, action, ...overrides }),
    /* 存档要过核心校验：这里也走同一份内存核心，别让真 WASM 加载器在测试里拦路。 */
    validateStateV4: async (state: unknown) => {
      const response = JSON.parse(core.validate_state(JSON.stringify({ state })))
      if (response.error) throw new actual.GameV4Error(response.error.code, response.error.message)
    },
    /* 预览是只读纯函数，测试里同样走真实核心，别让界面读不到预览。 */
    previewNextWeekV4: async (state: unknown) => {
      const response = JSON.parse(core.preview_next_week(JSON.stringify({ state })))
      if (response.error) throw new actual.GameV4Error(response.error.code, response.error.message)
      return response
    },
  }
})

const prototypeDir = dirname(fileURLToPath(import.meta.url))
const mainSource = readFileSync(resolve(prototypeDir, '../main.tsx'), 'utf8')
const appSource = readFileSync(resolve(prototypeDir, 'PrototypeApp.tsx'), 'utf8')
const sceneNav = () => screen.getByRole('navigation', { name: '切换工作区' })

/* 开局现金、承接后的余额、下周刚性支出和员工岗种都取自真核心：
   规则一调这些数就变，断言不该各写一份死数。 */
const factCore = await (createRequire(import.meta.url)('../../../../build/v4/v4.mjs').default as (options?: Record<string, unknown>) => Promise<Record<string, (input: string) => string>>)()
const factCall = (method: string, input: unknown) => JSON.parse(factCore[method](JSON.stringify(input))) as { state: V4GameState }
const factInit = factCall('initialize_game', { seed: 20261127 }).state
const firstOfferId = factInit.market.slots[0].id
const factStarted = factCall('start_work', { state: factInit, offer_id: firstOfferId, mode: 'contract' }).state
/* 锁定要先付定金，再从锁定状态承接；两个数都由核心结算，界面只负责显示。 */
const factLockedStarted = factCall('start_work', {
  state: factCall('lock_offer', { state: factInit, offer_id: firstOfferId }).state,
  offer_id: firstOfferId,
  mode: 'contract',
}).state
const factPreview = JSON.parse(factCore.preview_next_week(JSON.stringify({ state: factInit }))) as { cash: { due_next_week: number; balance: number } }
const openingCash = money(factInit.finance.balance)
const startedCash = money(factStarted.finance.balance)
const lockedStartedCash = money(factLockedStarted.finance.balance)
const staffIn = (role: string) => factInit.staff.find((member) => member.role === role)!
const supervisorName = staffIn('监督').name
const painterName = staffIn('作画').name
const writerName = staffIn('脚本').name
/* 现金卡后面会跟「本周变化」的飘字，只认第一个金额。 */
const cashText = () => Number((screen.getByRole('button', { name: '看公司现金' }).textContent ?? '').match(/¥[\d,]+/)?.[0].replace(/[^\d]/g, '') ?? '0')

type User = ReturnType<typeof userEvent.setup>
/* 点工作区导航直接打开卡片；可选切到某个视图 tab。
   作品不在顶栏：底部作品条进「本作」，里面再分制作班底 / 制作 / 本作账目（#282）。 */
async function openWorkspace(user: User, name: string, view?: string) {
  if (name === '作品') {
    const strip = screen.getByLabelText('看在做几部片')
    await user.click(within(strip).getAllByRole('button')[0])
    const home = await screen.findByRole('dialog', { name: '本作' })
    if (view) await user.click(within(home).getByRole('button', { name: new RegExp(view) }))
    return screen.getByRole('dialog')
  }
  await user.click(within(sceneNav()).getByRole('button', { name: new RegExp(name) }))
  const drawer = screen.getByRole('dialog', { name })
  if (view) await user.click(within(drawer).getByRole('button', { name: view }))
  return drawer
}
/* 抽屉里的长名单默认只摆前几条，数人头/候选前先把「还有 N 条」全部点开。 */
async function expandLists(user: User, scope: HTMLElement) {
  for (let guard = 0; guard < 10; guard += 1) {
    const more = within(scope).queryAllByRole('button', { name: /^(?:还有|另有) \d+ 条$/ })
    if (more.length === 0) return
    for (const button of more) await user.click(button)
  }
}

const closeDrawer = async (user: User, drawer?: HTMLElement) => {
  const target = drawer ?? screen.getByRole('dialog')
  /* 各类卡片的关闭名不同（详情 / 菜单 / 助理），这里只认「关掉」这一动作。 */
  await user.click(within(target).getByRole('button', { name: /^关掉/ }))
}

/* 全员派进唯一在制作品：不派人的话核心不会产出，外包永远等不到上游过线。 */
async function assignEveryone(user: User) {
  const drawer = await openWorkspace(user, '人事')
  const names = within(drawer).getAllByRole('button', { name: /看这个人/ })
    .map((button) => (button.getAttribute('aria-label') ?? '').replace('看这个人 ', ''))
    .filter(Boolean)
  for (const name of names) {
    await user.click(within(drawer).getByRole('button', { name: `看这个人 ${name}` }))
    const select = within(drawer).getByRole<HTMLSelectElement>('combobox', { name: `${name} 这周在` })
    const option = Array.from(select.options).find((entry) => entry.value)
    if (!option) continue
    await user.selectOptions(select, option.value)
    await waitFor(() => expect(select).toHaveValue(option.value))
  }
  await closeDrawer(user, drawer)
}

async function renderApp() {
  const core = await loadGameV4()
  expect(typeof core.initialize_game).toBe('function')
  render(<PrototypeApp />)
  /* 游戏从标题页进入：先点开始经营，才渲染办公室。 */
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /开始经营/ }))
  await screen.findByRole('button', { name: '看公司现金' })
  /* 开场起名卡会挡在底边上；测试不关心起名，见到就跳过。 */
  const skip = screen.queryByRole('button', { name: '以后再说' })
  if (skip) await user.click(skip)
}

/* 接企划先定监督（#282）：不选人就没有立项，这一步在正式接片路径上绕不过去。 */
async function confirmSupervisorPick(user: User) {
  const pick = await screen.findByRole('dialog', { name: '接企划' })
  await user.click(within(pick).getByRole('button', { name: '接下并开工' }))
}

async function startFirstProject(user: User) {
  const drawer = await openWorkspace(user, '业务')
  const start = within(drawer).getByRole('button', { name: '开始制作' })
  expect(start).toBeEnabled()
  await user.click(start)
  await confirmSupervisorPick(user)
  await waitFor(() => expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(startedCash))
  await closeDrawer(user)
}

/* 推进一周；默认把途中冒出来的事件就地了结，好让循环能走到目标周。
   要看「看过还没处理」的用例传 clear: false，把事件留给调用方处理。 */
async function advanceWeeks(user: User, count: number, options: { clear?: boolean } = {}) {
  const drawer = await openWorkspace(user, '本周')
  for (let week = 1; week <= count; week += 1) {
    await user.click(within(drawer).getByRole('button', { name: '本周回执' }))
    await user.click(within(drawer).getByRole('button', { name: '推进本周' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent(String(week)))
    await user.click(within(drawer).getByRole('button', { name: '现场异常' }))
    if (options.clear === false) continue
    const view = within(drawer).queryByRole('button', { name: '查看' })
    if (!view) continue
    await user.click(view)
    const option = within(drawer).getAllByRole('radio')[0]
    if (option) await user.click(option)
    const proceed = within(drawer).getByRole('button', { name: '确认处理' })
    await waitFor(() => expect(proceed).toBeEnabled())
    await user.click(proceed)
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: '查看' })).not.toBeInTheDocument())
  }
  return drawer
}

beforeEach(async () => {
  vi.clearAllMocks()
  /* 引导去重存在本地：不重置的话，起名卡只在文件里的第一条用例出现一次。 */
  clearGuideSeen()
  clearTutorial()
  /* 开局种子改由 URL 决定：不给 ?seed= 就是随机局，这套断言要的是固定局面。 */
  window.history.replaceState({}, '', '/?seed=20261127')
  /* 存档走的是真 IndexedDB（fake-indexeddb），文件内多个用例共用一份库，先清掉。 */
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('anime-production-committee')
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
    request.onblocked = () => resolve()
  })
})

describe('v4 四工作区接入', () => {
  it('从真实核心初始化，空项目不伪造在制作品', async () => {
    await renderApp()
    // 场景位空白：素材重制中，画框内不渲染办公室底图，HUD 直接压在平涂场上
    expect(screen.queryByRole('img', { name: /工作室办公室/ })).not.toBeInTheDocument()
    expect(within(sceneNav()).getByRole('button', { name: /公司/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(openingCash)
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
    expect(screen.queryByText(/Mock fixture|静态原型/)).not.toBeInTheDocument()
  })

  it('四个工作区可用 1—4 键切换，卡片里是可点入口，画面里不放可点对象', async () => {
    const user = userEvent.setup()
    await renderApp()
    for (const [index, name] of ['公司', '人事', '本周', '业务'].entries()) {
      await user.keyboard(String(index + 1))
      expect(within(sceneNav()).getByRole('button', { name: new RegExp(name) })).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('dialog', { name })).toBeVisible()
      await closeDrawer(user)
    }
    const frame = screen.getByRole('region', { name: '办公室画面' })
    const targets = within(frame).queryAllByRole('button')
    for (const target of targets) expect(target).toHaveAccessibleName(/\S/)
    expect(within(frame).queryByRole('button', { name: /^看.+的档案$/ })).not.toBeInTheDocument()
  })

  it('游戏只从标题页进入，默认入口就是游戏，旧界面已删除', async () => {
    const user = userEvent.setup()
    render(<PrototypeApp />)
    const begin = await screen.findByRole('button', { name: /开始经营/ })
    expect(screen.getByRole('button', { name: '读取本地存档' })).toBeDisabled()
    expect(screen.queryByRole('navigation', { name: '切换工作区' })).not.toBeInTheDocument()
    await user.click(begin)
    expect(await screen.findByRole('navigation', { name: '切换工作区' })).toBeVisible()
    await screen.findByRole('textbox', { name: '工作室名字' })
    expect(mainSource).toMatch(/lazy\(\(\) => import\('\.\/prototype\/PrototypeApp'\)\)/)
    expect(mainSource).toMatch(/view === 'v4'/)
    expect(mainSource).not.toMatch(/from '\.\/App'/)
    expect(mainSource).not.toMatch(/<App \/>/)
  })

  it('菜单存档写进本机，重新进入标题页能从存档接着经营', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    const week = await advanceWeeks(user, 1, { clear: false })
    await closeDrawer(user, week)
    await user.click(screen.getByRole('button', { name: '打开菜单' }))
    const menu = screen.getByRole('dialog', { name: '设置' })
    await user.click(within(menu).getByRole('button', { name: '保存进度' }))
    await waitFor(() => expect(within(menu).getByText('已经存到这台设备。')).toBeVisible())
    const savedCash = cashText()

    cleanup()
    render(<PrototypeApp />)
    const load = await screen.findByRole('button', { name: '读取本地存档' })
    await waitFor(() => expect(load).toBeEnabled())
    expect(screen.getByText('本机存档 · 第 1 周')).toBeVisible()
    await user.click(load)
    await waitFor(() => expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('1'))
    expect(cashText()).toBe(savedCash)
  }, 20_000)

  it('没有本机存档时标题页读档置灰，并写明原因', async () => {
    render(<PrototypeApp />)
    expect(await screen.findByRole('button', { name: '读取本地存档' })).toBeDisabled()
    expect(screen.getByText('这台设备还没有存档，开始就是新的一局。')).toBeVisible()
  })

  it('工作区切换只换卡片入口，不推进核心周次', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openWorkspace(user, '业务')
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
    await closeDrawer(user)
    await openWorkspace(user, '公司')
    expect(screen.getByRole('dialog', { name: '公司' })).toBeVisible()
    await closeDrawer(user)
    await openWorkspace(user, '人事')
    expect(screen.getByRole('dialog', { name: '人事' })).toBeVisible()
    await closeDrawer(user)
    await openWorkspace(user, '本周')
    expect(screen.getByRole('dialog', { name: '本周' })).toBeVisible()
  })

  it('承接企划由核心立项、入账并自动指定监督', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    const home = await openWorkspace(user, '作品')
    expect(within(home).getByRole('button', { name: '交片' })).toBeDisabled()
    /* 三级结构（#282）：本作 → 制作班底 / 制作 / 本作账目，公共制作与六阶段已收进这三页。
       分区按钮的可访问名带一句说明，按前缀认。 */
    expect(within(home).getByRole('button', { name: /制作班底/ })).toBeVisible()
    expect(within(home).getByRole('button', { name: /^制作公共制作/ })).toBeVisible()
    expect(within(home).getByRole('button', { name: /本作账目/ })).toBeVisible()
    await user.click(within(home).getByRole('button', { name: /制作班底/ }))
    const crew = screen.getByRole('dialog')
    expect(within(crew).getByText(new RegExp(supervisorName))).toBeVisible()
  })

  it('锁定企划由核心扣定金，承接另行结算并显示锁定状态', async () => {
    const user = userEvent.setup()
    await renderApp()
    const drawer = await openWorkspace(user, '业务')
    await user.click(within(drawer).getByRole('button', { name: '锁定企划' }))
    await waitFor(() => expect(within(drawer).getByRole('button', { name: '已锁定' })).toBeDisabled())
    expect(within(drawer).getByText(/已锁定至第 2 周/)).toBeVisible()
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent(openingCash)
    await user.click(within(drawer).getByRole('button', { name: '开始制作' }))
    await confirmSupervisorPick(user)
    await waitFor(() => expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(lockedStartedCash))
  })

  it('计划修改和人员调配调用核心，成功后才更新界面', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    let drawer = await openWorkspace(user, '作品', '制作班底')
    const intensity = within(drawer).getByRole('combobox', { name: '投入强度' })
    await user.selectOptions(intensity, 'high')
    await waitFor(() => expect(intensity).toHaveValue('high'))
    await closeDrawer(user)
    drawer = await openWorkspace(user, '人事')
    await user.click(within(drawer).getByRole('button', { name: `看这个人 ${painterName}` }))
    const assignment = within(drawer).getByRole<HTMLSelectElement>('combobox', { name: `${painterName} 这周在` })
    const workId = assignment.options[1].value
    await user.selectOptions(assignment, workId)
    await waitFor(() => expect(assignment).toHaveValue(workId))
    /* 调人的回执是全局提示条，不挂在人事卡片里。 */
    await waitFor(() => expect(screen.getByText('这笔已经办妥。')).toBeVisible())
  })

  it('招募、签约和解雇经核心确认后更新名册与现金', async () => {
    const user = userEvent.setup()
    await renderApp()
    const drawer = await openWorkspace(user, '人事')
    await user.click(within(drawer).getByRole('button', { name: `看这个人 ${writerName}` }))
    await user.click(within(drawer).getByRole('button', { name: '解聘' }))
    await user.click(within(drawer).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: `看这个人 ${writerName}` })).not.toBeInTheDocument())
    const beforeCash = screen.getByRole('button', { name: '看公司现金' }).textContent
    await user.click(within(drawer).getByRole('button', { name: '招聘' }))
    await expandLists(user, drawer)
    const beforeCandidates = within(drawer).getAllByRole('button', { name: '签约' }).length
    await user.click(within(drawer).getByRole('button', { name: '委托猎头' }))
    await waitFor(() => expect(within(drawer).getAllByRole('button', { name: '签约' })).toHaveLength(beforeCandidates + 1))
    expect(within(drawer).getByRole('button', { name: '委托猎头' })).toBeDisabled()
    await user.click(within(drawer).getAllByRole('button', { name: '签约' })[0])
    await waitFor(() => expect(within(drawer).getAllByRole('button', { name: '签约' })).toHaveLength(beforeCandidates))
    await user.click(within(drawer).getByRole('button', { name: '团队' }))
    await expandLists(user, drawer)
    const hired = within(drawer).getAllByRole('button', { name: /看这个人/ }).at(-1)!
    const hiredName = hired.getAttribute('aria-label')!.replace('看这个人 ', '')
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent(beforeCash!)
    await user.click(hired)
    await user.click(within(drawer).getByRole('button', { name: '解聘' }))
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
    await user.click(within(drawer).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: `看这个人 ${hiredName}` })).not.toBeInTheDocument())
  })

  it('外包候选先过上游门槛：开局全卡在上游就写明原因并禁用', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    const drawer = await openWorkspace(user, '作品', '制作班底')
    /* 首作的活都要等前面几步到交付门槛，核心会回 DEPENDENCY_UNMET；界面提前说清，不列假候选。 */
    expect(within(drawer).getByRole('button', { name: '下外包单' })).toBeDisabled()
    expect(within(drawer).getByText(/等上游到交付门槛才接得出去/)).toBeVisible()
  })

  it('上游过线后外包下单进合同与预付流水', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    /* 全员派进这部片，推到第 12 周才有第一件过线、能整件外包的活；
       进度由核心产能决定，测试不预设更早。 */
    await assignEveryone(user)
    await advanceWeeks(user, 12)
    const drawer = await openWorkspace(user, '作品', '制作班底')
    const supplierSelect = within(drawer).getByRole<HTMLSelectElement>('combobox', { name: '供应商' })
    const supplierId = Array.from(supplierSelect.options).find((option) => option.value)?.value
    expect(supplierId).toBeTruthy()
    await user.selectOptions(supplierSelect, supplierId!)
    const beforeCash = screen.getByRole('button', { name: '看公司现金' }).textContent
    await user.click(within(drawer).getByRole('button', { name: '下外包单' }))
    await waitFor(() => expect(within(drawer).getAllByRole('row').some((row) => row.textContent?.includes(supplierSelect.selectedOptions[0].textContent?.split(' · ')[0]))).toBe(true))
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent(beforeCash!)
  }, 40_000)

  it('周推进由核心原子结算并生成真实周报', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    const drawer = await openWorkspace(user, '本周')
    const advance = within(drawer).getByRole('button', { name: '推进本周' })
    expect(advance).toBeEnabled()
    await user.click(advance)
    await waitFor(() => expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('1'))
    await user.click(within(drawer).getByRole('button', { name: '本周产出' }))
    expect(within(drawer).getByText(/第 0 周结清/)).toBeVisible()
    expect(within(drawer).getAllByText(/周薪/).length).toBeGreaterThan(0)
    expect(within(drawer).getAllByText(/日常开销/).length).toBeGreaterThan(0)
    expect(within(drawer).getAllByText(/制作开销/).length).toBeGreaterThan(0)
    /* 周薪和日常开销从账上扣走，余额只会比承接那天少。 */
    expect(cashText()).toBeLessThan(factStarted.finance.balance)
  })

  it('未查看事件阻塞推进，查看不处理状态，确认选项才移除事件', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    /* 合并 #355 事件卡扩容后，该种子第 1 周触发「导演审片效率爆发」；数值或内容再调时以实际首条待处理事件为准。 */
    const drawer = await advanceWeeks(user, 1, { clear: false })
    expect((drawer.textContent ?? '').slice(0, 400)).toContain('导演审片效率爆发')
    /* 现金卡会带一个「本周变化」的飘字，只比金额本身。 */
    const cash = screen.getByRole('button', { name: '看公司现金' }).textContent?.match(/¥[\d,]+/)?.[0]
    const option = within(drawer).getByRole('radio', { name: /见好就收让大家早点下班/ })
    expect(option).toBeDisabled()
    /* 事件没看过时推进被挡住：回执页的按钮是禁用的。 */
    await user.click(within(drawer).getByRole('button', { name: '本周回执' }))
    expect(within(drawer).getByRole('button', { name: '推进本周' })).toBeDisabled()
    await user.click(within(drawer).getByRole('button', { name: '现场异常' }))
    await user.click(within(drawer).getByRole('button', { name: '查看' }))
    await waitFor(() => expect(within(drawer).getByRole('radio', { name: /见好就收让大家早点下班/ })).toBeEnabled())
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(cash!)
    await user.click(within(drawer).getByRole('button', { name: '本周回执' }))
    expect(within(drawer).getByRole('button', { name: '推进本周' })).toBeEnabled()
    await user.click(within(drawer).getByRole('button', { name: '现场异常' }))
    await user.click(within(drawer).getByRole('radio', { name: /见好就收让大家早点下班/ }))
    await user.click(within(drawer).getByRole('button', { name: '确认处理' }))
    await waitFor(() => expect(within(drawer).queryByRole('radio', { name: /见好就收让大家早点下班/ })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(cash!)
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('1')
  }, 30_000)

  it('时间弹层两步推进：未看事件时禁用，推进后周次前进', async () => {
    const user = userEvent.setup()
    await renderApp()
    const time = screen.getByRole('button', { name: '看本周经营' })
    await user.click(time)
    const pop = screen.getByRole('group', { name: '推进到下一周' })
    expect(within(pop).getByRole('button', { name: '进入下一周' })).toBeEnabled()
    await user.click(within(pop).getByRole('button', { name: '进入下一周' }))
    await waitFor(() => expect(time).toHaveTextContent('1'))
  })

  it('下周开销预览取核心真算的刚性支出，不再写死开销', async () => {
    const user = userEvent.setup()
    await renderApp()
    await user.click(screen.getByRole('button', { name: '看本周经营' }))
    const pop = screen.getByRole('group', { name: '推进到下一周' })
    await waitFor(() => expect(within(pop).getByText(money(factPreview.cash.due_next_week))).toBeVisible())
    expect(within(pop).getByText('下周要付')).toBeVisible()
    expect(within(pop).getByText('付完还剩')).toBeVisible()
    expect(within(pop).getByText(money(factPreview.cash.balance - factPreview.cash.due_next_week))).toBeVisible()
  })

  it('临时借调经核心签约后才进入名册并扣签约费', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    let drawer = await openWorkspace(user, '人事')
    await expandLists(user, drawer)
    const before = within(drawer).getAllByRole('button', { name: /看这个人/ }).length
    const cashBefore = screen.getByRole('button', { name: '看公司现金' }).textContent
    await user.click(within(drawer).getByRole('button', { name: '临时用工' }))
    await user.click(within(drawer).getByRole('button', { name: '借调进组' }))
    await user.click(within(drawer).getByRole('button', { name: '团队' }))
    await expandLists(user, drawer)
    await waitFor(() => expect(within(drawer).getAllByRole('button', { name: /看这个人/ })).toHaveLength(before + 1))
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent(cashBefore!)
  })

  it('合作方推荐简历单独成组，开局编制已满时按核心口径禁用签约', async () => {
    const user = userEvent.setup()
    await renderApp()
    const drawer = await openWorkspace(user, '人事', '推荐人选')
    const group = within(drawer).getByRole('heading', { name: /^合作方推荐简历/ }).closest('.proto-panel') as HTMLElement
    /* 核心开局就供两份合作方推荐简历，与猎头池分开列，名字照实显示。 */
    expect(within(group).getByText('石川小甫')).toBeVisible()
    expect(within(group).getByText('神谷高志')).toBeVisible()
    /* 0 级编制 4 人、开局已有 4 名核心：核心会回 CAPACITY_EXCEEDED，界面提前禁用。 */
    expect(within(group).getAllByRole('button', { name: '签约' })[0]).toBeDisabled()
    expect(within(drawer).getByText('正式员工编制已满，扩建场地后才能继续签约')).toBeVisible()
  })

  it('整话打包在没勾齐工种时写明原因并禁用', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    const drawer = await openWorkspace(user, '作品', '制作班底')
    expect(within(drawer).getByRole('button', { name: '整话打包' })).toBeDisabled()
    expect(within(drawer).getByText('勾选的外包商合起来要覆盖这一话全部工种，每家每周能交 40 点以上')).toBeVisible()
  })

  it('场地等级读核心的编制表，首作交付前不能付费扩建', async () => {
    const user = userEvent.setup()
    await renderApp()
    /* 场地已从人事搬到公司页：编制表与扩建跟公司账目放在一起。 */
    const drawer = await openWorkspace(user, '公司', '场地')
    expect(within(drawer).getByText('0 级 / 共 6 级')).toBeVisible()
    expect(within(drawer).getByRole('button', { name: '扩建' })).toBeDisabled()
    expect(within(drawer).getAllByText(/首部作品正常交片后免费/).length).toBeGreaterThan(0)
  })

  it('场景位空白时入口仍贴在画框四角，画面里不放可点对象', async () => {
    const user = userEvent.setup()
    await renderApp()
    const frame = screen.getByRole('region', { name: '办公室画面' })
    expect(within(frame).getByRole('button', { name: '看公司现金' })).toBeVisible()
    expect(within(frame).getByRole('button', { name: '看公司声望' })).toBeVisible()
    expect(within(frame).getByRole('button', { name: '看本周经营' })).toBeVisible()
    expect(within(frame).getByRole('button', { name: '打开菜单' })).toBeVisible()
    expect(within(frame).getByRole('button', { name: '助理' })).toBeVisible()
    expect(within(frame).queryByRole('button', { name: /^员工名册 · / })).not.toBeInTheDocument()
    expect(within(frame).queryByRole('button', { name: /^看.+的档案$/ })).not.toBeInTheDocument()
    expect(within(frame).queryByRole('img', { name: /看.+的档案/ })).not.toBeInTheDocument()
    await user.click(within(frame).getByRole('button', { name: '看公司声望' }))
    const drawer = screen.getByRole('dialog', { name: '人事' })
    expect(within(drawer).getByRole('button', { name: `看这个人 ${painterName}` })).toBeVisible()
  })

  it('菜单是居中卡片：可打开、有分组、可关闭', async () => {
    const user = userEvent.setup()
    await renderApp()
    await user.click(screen.getByRole('button', { name: '打开菜单' }))
    const menu = screen.getByRole('dialog', { name: '设置' })
    expect(within(menu).getByRole('heading', { name: '设置' })).toBeVisible()
    await closeDrawer(user)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('助理页列出所有已看未处理事件，点条目重开事件卡', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    await advanceWeeks(user, 1, { clear: false })
    /* 合并 #355 事件卡扩容后第 1 周的事件卡自动浮出：看一眼解除阻塞，事件进入「看过还没处理」。 */
    const eventCard = screen.getByRole('dialog', { name: '要拍板的事' })
    await user.click(within(eventCard).getByRole('button', { name: '查看' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '要拍板的事' })).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: '助理' }))
    const page = screen.getByRole('dialog', { name: '助理' })
    expect(within(page).getByRole('heading', { name: '看过了还没处理' })).toBeVisible()
    expect(within(page).getByRole('button', { name: '重新打开这件事' })).toBeVisible()
    await user.click(within(page).getByRole('button', { name: '重新打开这件事' }))
    expect(screen.getByRole('dialog', { name: '要拍板的事' })).toBeVisible()
  }, 30_000)

  it('低声望原创草稿由核心拒绝，显示错误且不改变经营状态', async () => {
    const user = userEvent.setup()
    await renderApp()
    const drawer = await openWorkspace(user, '业务', '原创与提案')
    await user.type(within(drawer).getByRole('textbox', { name: '企划名' }), '测试原创')
    await user.click(within(drawer).getByRole('button', { name: '建立草稿' }))
    await waitFor(() => expect(within(drawer).getByText(/这个要求不成立：声望不足，无法创建原创草稿/)).toBeVisible())
    expect(within(drawer).queryByRole('button', { name: /测试原创/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('看在做几部片')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(openingCash)
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
  })

  it('发行与业绩视图只展示核心事实', async () => {
    const user = userEvent.setup()
    await renderApp()
    /* 历史片库已并入发行与业绩，作品页不再单开一屏空列表。 */
    const drawer = await openWorkspace(user, '业务', '发行与业绩')
    expect(within(drawer).getByText(/这个筛选下没有作品/)).toBeVisible()
    expect(within(drawer).getByRole('region', { name: '进账、声望与历史成绩' })).toHaveTextContent('累计进账')
  })

  it('名册里的人可以进独立档案看四层成长，再返回名册', async () => {
    const user = userEvent.setup()
    await renderApp()
    let drawer = await openWorkspace(user, '人事')
    await user.click(within(drawer).getByRole('button', { name: `看这个人 ${painterName}` }))
    await user.click(within(drawer).getByRole('button', { name: '看完整档案' }))
    drawer = screen.getByRole('dialog', { name: '员工档案' })
    expect(within(drawer).getByRole('heading', { name: new RegExp(painterName) })).toBeVisible()
    expect(within(drawer).getByRole('img', { name: new RegExp(`${painterName}的立绘`) })).toBeVisible()
    const growth = within(drawer).getByRole('region', { name: '成长四层' })
    expect(within(growth).getAllByText('经验').length).toBeGreaterThan(0)
    expect(within(growth).getAllByText('潜力').length).toBeGreaterThan(0)
    await user.click(within(drawer).getByRole('button', { name: /回到名册/ }))
    expect(screen.getByRole('dialog', { name: '人事' })).toBeVisible()
  })

  it('卡片支持焦点恢复与 Escape，视图 tab 不进返回栈', async () => {
    const user = userEvent.setup()
    await renderApp()
    const trigger = within(sceneNav()).getByRole('button', { name: /人事/ })
    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: '人事' })).toBeVisible()
    await user.click(within(screen.getByRole('dialog', { name: '人事' })).getByRole('button', { name: '招聘' }))
    expect(screen.getByRole('dialog', { name: '人事' })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await openWorkspace(user, '业务')
    expect(screen.getByRole('dialog', { name: '业务' })).toBeVisible()
  })

  it('入口只认游戏本体，源码不再把 Mock 当作运行状态', () => {
    expect(mainSource).toMatch(/lazy\(\(\) => import\('\.\/prototype\/PrototypeApp'\)\)/)
    expect(mainSource).not.toMatch(/from '\.\/App'/)
    expect(mainSource).not.toMatch(/<App \/>/)
    expect(appSource).toContain('useV4Game()')
    expect(appSource).not.toContain('prototypeData')
    expect(appSource).not.toMatch(/Mock fixture|纯静态/)
  })

  /* 守卫只管原型壳自己：内测工作台（?view=v4）与 main 线的 gameStoreV4 还没本地化，不进这条。 */
  it('玩家可见文案集中在 copy/，组件里不再留中文硬编码', () => {
    for (const file of ['PrototypeApp.tsx', 'StartScreen.tsx', 'WeekSpendPreview.tsx', 'CompanyOverview.tsx', 'WeeklyOperations.tsx', 'MarketBusiness.tsx', 'WorkDetail.tsx', 'FinanceArchive.tsx', 'AssetScenes.tsx', 'OfficeCast.tsx', 'PlaceholderScene.tsx', 'castManifest.ts', 'StaffProfile.tsx', 'Assistant.tsx', 'AssistantPage.tsx', 'useV4Game.ts', 'v4Adapter.ts', 'TutorialCoach.tsx', 'useTutorial.ts', 'tutorial.ts']) {
      const source = readFileSync(resolve(prototypeDir, file), 'utf8')
      const body = source.split('\n').filter((line) => {
        const trimmed = line.trimStart()
        /* `{/* … *\/}` 是 JSX 里的注释，同样不算硬编码；只禁真正出现在代码位置的中文。 */
        return !trimmed.startsWith('/*') && !trimmed.startsWith('//') && !trimmed.startsWith('{/*')
      }).join('\n')
      expect([file, body.match(/[\u4e00-\u9fff]+/g)]).toEqual([file, null])
    }
  })

  it('集中文案不夹带实现术语', () => {
    /* 只拦开发者黑话与实现细节；行业词（见下一条）不在此列。 */
    for (const file of ['wording.ts', 'labels.ts']) {
      const source = readFileSync(resolve(prototypeDir, '../copy', file), 'utf8')
      expect((source.match(/'[^']*'/g) ?? []).filter((text) => IMPLEMENTATION_TERMS.test(text)), file).toEqual([])
    }
  })

  it('行业术语原样保留，不替换成自造说法', () => {
    /* 2026-12-06 裁决（#263 评论 7462534673）：屏蔽开发者黑话，不屏蔽行业语言。 */
    const industryWords = ['外包', '产能', '监督', '原画', '演出', '摄影', '制作周期', '工作量', '交付', '委员会', '档期']
    for (const word of industryWords) {
      expect([word, studioText(word)]).toEqual([word, word])
      expect([word, IMPLEMENTATION_TERMS.test(word)]).toEqual([word, false])
    }
    expect(studioText('核心员工负责外包排期')).toBe('正式员工负责外包排期')
  })

  it('规则回执只在显示边界翻成社内说法', () => {
    expect(rejectReason('LOAD_FAILED：v4 规则核心加载失败，请确认 WASM 已编译并可访问。')).toBe('工作室没能开起来')
    expect(rejectReason('INVALID_INPUT：只有可外包的 episode 非门槛工作项可以外包')).toBe('这个要求不成立')
    expect(studioText('核心员工的外包产能与 Archive')).toBe('正式员工的外包产能与 片库')
    expect(studioText('核心团队使用外包产能安排制作')).toBe('正式团队使用外包产能安排制作')
    expect(studioText('teaser 与 pixel')).toBe('先行宣传片 与 像素画面')
  })

  it('紧凑 SVG 场景的内嵌像素图铺满外层画布', () => {
    for (const name of ['studio/ProductionStudio.svg', 'market/DistributionMarket.svg']) {
      const source = readFileSync(resolve(prototypeDir, '../../public/assets/pixel', name), 'utf8')
      expect(source).toMatch(/<svg[^>]+width="1280" height="1120" viewBox="0 0 1280 1120"/)
      expect(source).toMatch(/<image width="1280" height="1120"/)
    }
  })
})

describe('员工原创提案', () => {
  /* 提案由核心按周抽取，声望门槛 120；这里不手造字段，走真核心推到它自己冒出来。 */
  const buildProposalState = async () => {
    const core = await loadGameV4()
    const call = (method: string, input: unknown) =>
      JSON.parse((core as unknown as Record<string, (text: string) => string>)[method](JSON.stringify(input)))
    let state = call('initialize_game', { seed: 20261127 }).state as V4GameState
    state = call('start_work', { state, offer_id: state.market.slots[0].id, mode: 'contract' }).state
    for (let week = 0; week < 6 && !state.market.staff_proposal; week += 1) {
      state.company.reputation = 130
      let next = call('advance_week', { state })
      if (next.error) {
        /* 现场有事时核心会挡住推进：先查看并把第一条选项了结，再推。 */
        const event = state.events.pending[0]
        if (!event) throw new Error(next.error.message)
        const viewed = call('view_event', { state, work_id: event.work_id, event_id: event.event_id })
        state = (viewed.state ?? state) as V4GameState
        state = call('resolve_event', {
          state, work_id: event.work_id, event_id: event.event_id, option_id: event.options[0].id,
        }).state
        next = call('advance_week', { state })
      }
      if (next.error) throw new Error(next.error.message)
      state = next.state as V4GameState
      state.company.reputation = 130
    }
    return state
  }

  it('提案卡写明提案人、规模与到期，采纳前说清只转成草稿', async () => {
    const state = await buildProposalState()
    const proposal = state.market.staff_proposal
    expect(proposal).not.toBeNull()
    const proposer = state.staff.find((member) => member.id === proposal?.proposed_by)
    render(<MarketOffers data={adaptV4State(state)} state={state} selectedId="" onSelect={vi.fn()} busy={false} execute={async () => true} onOpenDetail={vi.fn()} view="draft" />)
    const card = screen.getByRole('region', { name: proposal!.name })
    expect(within(card).getByText(proposal!.logline)).toBeVisible()
    expect(within(card).getByText(new RegExp(proposer!.name))).toBeVisible()
    expect(within(card).getByText(`第 ${proposal!.expires_week} 周前有效`)).toBeVisible()
    /* 默认沿用提案原定规模，所以按钮是「采纳」而不是改规模那一档。 */
    expect(within(card).getByRole('button', { name: '采纳' })).toBeEnabled()
  })

  it('草稿槽被占时不给采纳，并写明原因', async () => {
    const state = await buildProposalState()
    const proposal = state.market.staff_proposal
    state.market.custom_offer = { ...state.market.slots[0], id: 'draft_busy', name: '手上这份还没立项' }
    render(<MarketOffers data={adaptV4State(state)} state={state} selectedId="" onSelect={vi.fn()} busy={false} execute={async () => true} onOpenDetail={vi.fn()} view="draft" />)
    const card = screen.getByRole('region', { name: proposal!.name })
    expect(within(card).getByRole('button', { name: '采纳' })).toBeDisabled()
    expect(within(card).getByText('草稿位已被占用，请先处理手头这份')).toBeVisible()
    /* 婉拒不受草稿槽影响，仍然可点。 */
    expect(within(card).getByRole('button', { name: '婉拒' })).toBeEnabled()
  })
})

describe('开局教程', () => {
  it('从欢迎步开始，手动翻页，跳过以后不再挡路', async () => {
    const user = userEvent.setup()
    await renderApp()
    const coach = await screen.findByRole('region', { name: '开局教程' })
    expect(within(coach).getByText('先做出一部片')).toBeVisible()
    await user.click(within(coach).getByRole('button', { name: '下一步' }))
    expect(within(coach).getByText('这就是开局的四个人')).toBeVisible()
    await user.click(within(coach).getByRole('button', { name: '跳过教程' }))
    expect(screen.queryByRole('region', { name: '开局教程' })).not.toBeInTheDocument()
  })
})
