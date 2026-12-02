import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PrototypeApp from './PrototypeApp'
import { loadGameV4 } from '../services/gameV4'
import { rejectReason, studioText } from '../copy'
import type { V4GameState, V4WeekReport } from './v4Types'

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
  }
})

const prototypeDir = dirname(fileURLToPath(import.meta.url))
const mainSource = readFileSync(resolve(prototypeDir, '../main.tsx'), 'utf8')
const appSource = readFileSync(resolve(prototypeDir, 'PrototypeApp.tsx'), 'utf8')
const sceneNav = () => screen.getByRole('navigation', { name: '切换场景' })
const actionPanel = () => screen.getByRole('region', { name: '这一场景的操作清单' })
const sideInfo = (scene: string) => screen.getByRole('region', { name: `${scene}的操作` })

async function openScene(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(within(sceneNav()).getByRole('button', { name: new RegExp(name) }))
}

async function renderApp() {
  const core = await loadGameV4()
  expect(typeof core.initialize_game).toBe('function')
  render(<PrototypeApp />)
  await screen.findByRole('heading', { name: /新动画工作室/ })
}

async function startFirstProject(user: ReturnType<typeof userEvent.setup>) {
  await openScene(user, '营业与发行')
  await user.click(within(actionPanel()).getByRole('button', { name: /接企划/ }))
  const drawer = screen.getByRole('dialog', { name: '接企划' })
  const start = within(drawer).getByRole('button', { name: '接下来做这部' })
  expect(start).toBeEnabled()
  await user.click(start)
  await waitFor(() => expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent('¥184,000,000'))
  await user.click(within(drawer).getByRole('button', { name: '关掉详情' }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('v4 四场景接入', () => {
  it('从真实核心初始化，空项目不伪造在制作品', async () => {
    await renderApp()
    expect(screen.getByRole('img', { name: /工作室办公室/ })).toHaveAttribute('src', '/assets/pixel/office/2dpig/LargePixelOffice.png')
    expect(within(sceneNav()).getByRole('button', { name: /办公室/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent('¥14,000,000')
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
    expect(sideInfo('办公室')).toHaveTextContent('还没有在做的片子')
    expect(screen.queryByText(/Mock fixture|静态原型/)).not.toBeInTheDocument()
  })

  it('四个主场景可点击并可用 1—4 键切换，画面里的可点元素都有明确去处', async () => {
    const user = userEvent.setup()
    await renderApp()
    for (const [index, name] of ['办公室', '制作现场', '会议室', '营业与发行'].entries()) {
      await user.keyboard(String(index + 1))
      expect(within(sceneNav()).getByRole('button', { name: new RegExp(name) })).toHaveAttribute('aria-current', 'page')
      const frame = within(screen.getByRole('region', { name: `${name}画面` }))
      /* 场景允许承载可点元素（工位、热点、角色气泡），但必须是有名字的真实去处：
         禁止纯装饰按钮，也禁止一个画面里堆超过 8 个可点元素——那说明该拆层级了。 */
      const targets = frame.queryAllByRole('button')
      expect(targets.length, `${name}画面的可点元素`).toBeLessThanOrEqual(8)
      for (const target of targets) expect(target).toHaveAccessibleName(/\S/)
    }
    await openScene(user, '制作现场')
    expect(screen.getByRole('img', { name: /以办公室为蓝本的制作现场/ })).toBeVisible()
    await openScene(user, '会议室')
    expect(screen.getByRole('img', { name: /落地窗前的展示幕布/ })).toBeVisible()
    await openScene(user, '营业与发行')
    expect(screen.getByRole('img', { name: /营业与发行大厅.*业务公告板/ })).toBeVisible()
    expect(screen.queryByRole('img', { name: /宣传海报|宣传主视觉/ })).not.toBeInTheDocument()
  })

  it('生产入口只在 ?view=prototype 时进入原型，默认仍是原界面', () => {
    expect(mainSource).toMatch(/view === 'prototype'/)
    expect(mainSource).toMatch(/view === 'v4'/)
    expect(mainSource).toMatch(/lazy\(\(\) => import\('\.\/prototype\/PrototypeApp'\)\)/)
    expect(mainSource).toContain('<App />')
  })

  it('动作清单聚在场景右侧，切换场景不推进核心周次', async () => {
    const user = userEvent.setup()
    await renderApp()
    const expected: Array<[string, string[]]> = [
      ['办公室', ['看人手和场地', '看公司整体', '看办公室场地', '打开一部在做的片', '看公司现金', '看本周经营']],
      ['制作现场', ['看这一话', '看公共制作', '比较各话进度', '打开这部片', '看本周经营']],
      ['会议室', ['处理要拍板的事', '看决策文件', '看本周经营']],
      ['营业与发行', ['接企划', '看发行情况', '看业务公告板', '翻公司片单', '看业绩', '看本周经营']],
    ]
    for (const [name, labels] of expected) {
      await openScene(user, name)
      expect(within(actionPanel()).getAllByRole('button')).toHaveLength(labels.length)
      for (const label of labels) expect(within(actionPanel()).getByRole('button', { name: new RegExp(label) })).toBeVisible()
    }
    const sidebar = sideInfo('营业与发行')
    const frame = screen.getByRole('region', { name: '营业与发行画面' })
    expect(frame.compareDocumentPosition(sidebar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
  })

  it('承接企划由核心立项、入账并自动指定监督', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    await openScene(user, '制作现场')
    expect(sideInfo('制作现场')).toHaveTextContent('星海邮差')
    expect(sideInfo('制作现场')).toHaveTextContent('10 话 · 整部交片')
    await user.click(within(actionPanel()).getByRole('button', { name: /打开这部片/ }))
    const drawer = screen.getByRole('dialog', { name: '这部片' })
    expect(within(within(drawer).getByRole('region', { name: '整部片共用的那批活' })).getAllByRole('row')).toHaveLength(6)
    expect(within(drawer).getByRole('region', { name: '本话六个环节' })).toBeVisible()
    expect(within(drawer).getByText('林监督')).toBeVisible()
    expect(within(drawer).getByRole('button', { name: '交整部片' })).toBeDisabled()
    expect(within(drawer).queryByRole('button', { name: /交第.*话/ })).not.toBeInTheDocument()
  })

  it('锁定企划由核心扣定金，承接另行结算并显示锁定状态', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openScene(user, '营业与发行')
    await user.click(within(actionPanel()).getByRole('button', { name: /接企划/ }))
    const drawer = screen.getByRole('dialog', { name: '接企划' })
    await user.click(within(drawer).getByRole('button', { name: '先把企划按住' }))
    await waitFor(() => expect(within(drawer).getByRole('button', { name: '企划已按住' })).toBeDisabled())
    expect(within(drawer).getByText(/已经按到第 2 周/)).toBeVisible()
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent('¥14,000,000')
    await user.click(within(drawer).getByRole('button', { name: '接下来做这部' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent('¥174,650,000'))
  })

  it('计划修改和人员调配调用核心，成功后才更新界面', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    await openScene(user, '制作现场')
    await user.click(within(actionPanel()).getByRole('button', { name: /打开这部片/ }))
    let drawer = screen.getByRole('dialog', { name: '这部片' })
    const intensity = within(drawer).getByRole('combobox', { name: '投入强度' })
    await user.selectOptions(intensity, 'high')
    await waitFor(() => expect(intensity).toHaveValue('high'))
    await user.click(within(drawer).getByRole('button', { name: '关掉详情' }))
    await openScene(user, '办公室')
    await user.click(within(actionPanel()).getByRole('button', { name: /看人手和场地/ }))
    drawer = screen.getByRole('dialog', { name: '公司与人手' })
    await user.click(within(drawer).getByRole('button', { name: '看这个人 陈原画' }))
    const assignment = within(drawer).getByRole<HTMLSelectElement>('combobox', { name: '陈原画 这周在' })
    const workId = assignment.options[1].value
    await user.selectOptions(assignment, workId)
    await waitFor(() => expect(assignment).toHaveValue(workId))
    expect(within(drawer).getByText('要到下周才算数')).toBeVisible()
  })

  it('招募、签约和解雇经核心确认后更新名册与现金', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openScene(user, '办公室')
    await user.click(within(actionPanel()).getByRole('button', { name: /看人手和场地/ }))
    let drawer = screen.getByRole('dialog', { name: '公司与人手' })
    await user.click(within(drawer).getByRole('button', { name: '看这个人 周摄影' }))
    await user.click(within(drawer).getByRole('button', { name: '劝退' }))
    await user.click(within(drawer).getByRole('button', { name: '再点一次确认劝退' }))
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: '看这个人 周摄影' })).not.toBeInTheDocument())
    const beforeCash = screen.getByRole('button', { name: '看公司现金' }).textContent
    const beforeCandidates = within(drawer).getAllByRole('button', { name: '签下他' }).length
    await user.click(within(drawer).getByRole('button', { name: '本周招人' }))
    await waitFor(() => expect(within(drawer).getAllByRole('button', { name: '签下他' })).toHaveLength(beforeCandidates + 1))
    expect(within(drawer).getByRole('button', { name: '本周招人' })).toBeDisabled()
    await user.click(within(drawer).getAllByRole('button', { name: '签下他' })[0])
    await waitFor(() => expect(within(drawer).getAllByRole('button', { name: '签下他' })).toHaveLength(beforeCandidates))
    const hired = within(drawer).getAllByRole('button', { name: /看这个人/ }).at(-1)!
    const hiredName = hired.getAttribute('aria-label')!.replace('看这个人 ', '')
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent(beforeCash!)
    await user.click(hired)
    const dismiss = within(drawer).getByRole('button', { name: '劝退' })
    await user.click(dismiss)
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
    await user.click(within(drawer).getByRole('button', { name: '再点一次确认劝退' }))
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: `看这个人 ${hiredName}` })).not.toBeInTheDocument())
  })

  it('作品资源区签约外包后读取核心合同与预付流水', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    await openScene(user, '制作现场')
    await user.click(within(actionPanel()).getByRole('button', { name: /打开这部片/ }))
    const drawer = screen.getByRole('dialog', { name: '这部片' })
    const itemSelect = within(drawer).getByRole<HTMLSelectElement>('combobox', { name: '哪件活' })
    const supplierSelect = within(drawer).getByRole<HTMLSelectElement>('combobox', { name: '供应商' })
    const supplierOptions = Array.from(supplierSelect.options)
    const supplierId = supplierOptions.find((option) => option.value)?.value
    if (!supplierId) {
      expect(within(drawer).getByRole('button', { name: '下单并占住档期' })).toBeDisabled()
      expect(within(drawer).getByText(/对口的供应商还没开放/)).toBeVisible()
      return
    }
    await user.selectOptions(supplierSelect, supplierId)
    const selectedItem = itemSelect.value
    const beforeCash = screen.getByRole('button', { name: '看公司现金' }).textContent
    await user.click(within(drawer).getByRole('button', { name: '下单并占住档期' }))
    await waitFor(() => expect(within(drawer).getAllByRole('row').some((row) => row.textContent?.includes(supplierSelect.selectedOptions[0].textContent?.split(' · ')[0]))).toBe(true))
    expect(selectedItem).not.toBe('')
    expect(screen.getByRole('button', { name: '看公司现金' })).not.toHaveTextContent(beforeCash!)
  })

  it('周推进由核心原子结算并生成真实周报', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    await openScene(user, '会议室')
    await user.click(within(actionPanel()).getByRole('button', { name: /看本周经营/ }))
    const drawer = screen.getByRole('dialog', { name: '本周经营' })
    const advance = within(drawer).getByRole('button', { name: '推进一周' })
    expect(advance).toBeEnabled()
    await user.click(advance)
    await waitFor(() => expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('1'))
    expect(within(drawer).getByText(/第 0 周结清/)).toBeVisible()
    expect(within(drawer).getAllByText(/周薪/).length).toBeGreaterThan(0)
    expect(within(drawer).getAllByText(/日常开销/).length).toBeGreaterThan(0)
    expect(within(drawer).getAllByText(/制作开销/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent('¥182,954,000')
  })

  it('未查看事件阻塞推进，查看不处理状态，确认选项才移除事件', async () => {
    const user = userEvent.setup()
    await renderApp()
    await startFirstProject(user)
    await openScene(user, '会议室')
    await user.click(within(actionPanel()).getByRole('button', { name: /看本周经营/ }))
    const drawer = screen.getByRole('dialog', { name: '本周经营' })
    for (let week = 1; week <= 6; week += 1) {
      await user.click(within(drawer).getByRole('button', { name: '推进一周' }))
      await waitFor(() => expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent(String(week)))
    }
    expect(within(drawer).getByRole('heading', { name: /电视台探班/ })).toBeVisible()
    expect(within(drawer).getByRole('button', { name: '推进一周' })).toBeDisabled()
    const cash = screen.getByRole('button', { name: '看公司现金' }).textContent
    const option = within(drawer).getByRole('radio', { name: /婉拒，专注制作/ })
    expect(option).toBeDisabled()
    await user.click(within(drawer).getByRole('button', { name: '看看怎么回事' }))
    await waitFor(() => expect(option).toBeEnabled())
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(cash!)
    expect(within(drawer).getByRole('heading', { name: /电视台探班/ })).toBeVisible()
    expect(within(drawer).getByRole('button', { name: '推进一周' })).toBeEnabled()
    await user.click(option)
    await user.click(within(drawer).getByRole('button', { name: '就这么办' }))
    await waitFor(() => expect(within(drawer).queryByRole('heading', { name: /电视台探班/ })).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: '桌上已经备好本周的账' })).toBeVisible()
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent(cash!)
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('6')
  }, 15_000)

  it('助理给出本周唯一主行动，未看事件时推进按钮禁用', async () => {
    const user = userEvent.setup()
    await renderApp()
    const focus = screen.getByRole('region', { name: '助理' })
    expect(within(focus).getByRole('heading', { name: '这周没有要处理的事' })).toBeVisible()
    const advance = within(focus).getByRole('button', { name: '推进本周' })
    expect(advance).toBeEnabled()
    await startFirstProject(user)
    await openScene(user, '会议室')
    await user.click(within(actionPanel()).getByRole('button', { name: /看本周经营/ }))
    let drawer = screen.getByRole('dialog', { name: '本周经营' })
    for (let week = 1; week <= 6; week += 1) {
      await user.click(within(drawer).getByRole('button', { name: '推进一周' }))
      await waitFor(() => expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent(String(week)))
    }
    expect(within(focus).getByRole('heading', { name: '这周卡在一件事上' })).toBeVisible()
    expect(within(focus).getByText('有件事等你拍板')).toBeVisible()
    expect(within(focus).getByRole('button', { name: '推进本周' })).toBeDisabled()
    expect(within(focus).getByRole('button', { name: '看一眼这件事' })).toBeEnabled()
    await user.click(within(focus).getByRole('button', { name: '看一眼这件事' }))
    await waitFor(() => expect(within(focus).getByRole('button', { name: '推进本周' })).toBeEnabled())
    expect(within(focus).queryByRole('button', { name: '看一眼这件事' })).not.toBeInTheDocument()
    await user.click(within(focus).getByRole('button', { name: '去处理这件事' }))
    drawer = screen.getByRole('dialog', { name: '本周经营' })
    expect(within(drawer).getByRole('heading', { name: /电视台探班/ })).toBeVisible()
  }, 15_000)

  it('助理把待处理事项收成一个入口，并给出直达动作', async () => {
    const user = userEvent.setup()
    await renderApp()
    const assistant = screen.getByRole('region', { name: '助理' })
    expect(within(assistant).getByRole('heading', { name: '这周没有要处理的事' })).toBeVisible()
    expect(within(assistant).getByText('手上没有在做的片子')).toBeVisible()
    await user.click(within(assistant).getByRole('button', { name: '去接企划' }))
    expect(screen.getByRole('dialog', { name: '接企划' })).toBeVisible()
    expect(screen.getByRole('region', { name: '助理' })).toBeVisible()
  })

  it('办公室画面里的人物只是布景，唯一入口贴在画框边缘', async () => {
    const user = userEvent.setup()
    await renderApp()
    const frame = screen.getByRole('region', { name: '办公室画面' })
    /* 画面里的可点对象只允许是四角读数与名册：人不可点，也不挂名牌、不进无障碍树。 */
    expect(within(frame).getByRole('button', { name: '看公司现金' })).toBeVisible()
    expect(within(frame).getByRole('button', { name: '看公司声望' })).toBeVisible()
    expect(within(frame).getByRole('button', { name: '看本周经营' })).toBeVisible()
    const roster = within(frame).getByRole('button', { name: /^员工名册 · \d+ 人$/ })
    expect(within(frame).getAllByRole('button')).toHaveLength(4)
    expect(within(frame).queryByRole('button', { name: /^看.+的档案$/ })).not.toBeInTheDocument()
    expect(within(frame).queryByRole('img', { name: /看.+的档案/ })).not.toBeInTheDocument()
    await user.click(roster)
    const drawer = screen.getByRole('dialog', { name: '公司与人手' })
    expect(within(drawer).getByRole('button', { name: '看这个人 陈原画' })).toBeVisible()
  })

  it('低声望原创草稿由核心拒绝，显示错误且不改变经营状态', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openScene(user, '营业与发行')
    await user.click(within(actionPanel()).getByRole('button', { name: /接企划/ }))
    const drawer = screen.getByRole('dialog', { name: '接企划' })
    await user.type(within(drawer).getByRole('textbox', { name: '企划名' }), '测试原创')
    await user.click(within(drawer).getByRole('button', { name: '攒出这份草稿' }))
    await waitFor(() => expect(within(drawer).getByText(/这个要求不成立：声望不足，无法创建原创草稿/)).toBeVisible())
    expect(within(drawer).queryByRole('button', { name: /测试原创/ })).not.toBeInTheDocument()
    /* 在制卡是「有片才渲染」：0 部时容器不存在，这也是在制数没变的证据。 */
    expect(screen.queryByLabelText('看在做几部片')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看公司现金' })).toHaveTextContent('¥14,000,000')
    expect(screen.getByRole('button', { name: '看本周经营' })).toHaveTextContent('0')
  })

  it('空 Archive、发行筛选和业绩看板只展示核心事实', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openScene(user, '营业与发行')
    await user.click(within(actionPanel()).getByRole('button', { name: /翻公司片单/ }))
    let drawer = screen.getByRole('dialog', { name: '片单' })
    expect(within(drawer).getByText(/片单还是空的/)).toBeVisible()
    await user.click(within(drawer).getByRole('button', { name: '关掉详情' }))
    await user.click(within(actionPanel()).getByRole('button', { name: /^看发行情况/ }))
    drawer = screen.getByRole('dialog', { name: '发行情况' })
    expect(within(drawer).getByText(/这个筛选下没有片子/)).toBeVisible()
    await user.click(within(drawer).getByRole('button', { name: '关掉详情' }))
    await user.click(within(actionPanel()).getByRole('button', { name: /看业绩/ }))
    drawer = screen.getByRole('dialog', { name: '业绩与流水' })
    expect(within(drawer).getByRole('region', { name: '进账、声望与历史成绩' })).toHaveTextContent('累计进账')
  })

  it('名册里的人可以进独立档案看四层成长，再返回名册', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openScene(user, '办公室')
    await user.click(within(actionPanel()).getByRole('button', { name: /看人手和场地/ }))
    let drawer = screen.getByRole('dialog', { name: '公司与人手' })
    await user.click(within(drawer).getByRole('button', { name: '看这个人 陈原画' }))
    await user.click(within(drawer).getByRole('button', { name: '看完整档案' }))
    drawer = screen.getByRole('dialog', { name: '员工档案' })
    expect(within(drawer).getByRole('heading', { name: /陈原画/ })).toBeVisible()
    expect(within(drawer).getByRole('img', { name: /陈原画的立绘/ })).toBeVisible()
    const growth = within(drawer).getByRole('region', { name: '成长四层' })
    expect(within(growth).getAllByText('经验').length).toBeGreaterThan(0)
    expect(within(growth).getAllByText('潜力').length).toBeGreaterThan(0)
    await user.click(within(drawer).getByRole('button', { name: /回到名册/ }))
    expect(screen.getByRole('dialog', { name: '公司与人手' })).toBeVisible()
  })

  it('抽屉支持焦点恢复、Escape 和详情内层级定位', async () => {
    const user = userEvent.setup()
    await renderApp()
    const trigger = within(actionPanel()).getByRole('button', { name: /看人手和场地/ })
    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: '公司与人手' })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    await openScene(user, '制作现场')
    await user.click(within(actionPanel()).getByRole('button', { name: /看公共制作/ }))
    expect(screen.getByRole('dialog', { name: '接企划' })).toBeVisible()
  })

  it('生产入口保持隔离，源码不再把 Mock 当作运行状态', () => {
    expect(mainSource).toMatch(/view === 'prototype'/)
    expect(mainSource).toMatch(/lazy\(\(\) => import\('\.\/prototype\/PrototypeApp'\)\)/)
    expect(mainSource).toContain('<App />')
    expect(appSource).toContain('useV4Game()')
    expect(appSource).not.toContain('prototypeData')
    expect(appSource).not.toMatch(/Mock fixture|纯静态/)
  })

  it('玩家可见文案集中在 copy/，组件里不再留中文硬编码', () => {
    for (const file of ['PrototypeApp.tsx', 'CompanyOverview.tsx', 'WeeklyOperations.tsx', 'MarketBusiness.tsx', 'WorkDetail.tsx', 'FinanceArchive.tsx', 'AssetScenes.tsx', 'OfficeCast.tsx', 'StaffProfile.tsx', 'Assistant.tsx', 'useV4Game.ts', 'v4Adapter.ts', '../pages/V4Workbench.tsx', '../stores/gameStoreV4.ts']) {
      const source = readFileSync(resolve(prototypeDir, file), 'utf8')
      const body = source.split('\n').filter((line) => !line.trimStart().startsWith('/*') && !line.trimStart().startsWith('//')).join('\n')
      expect([file, body.match(/[\u4e00-\u9fff]+/g)]).toEqual([file, null])
    }
  })

  it('集中文案不夹带实现术语', () => {
    const banned = /核心|外包|归档|Archive|placeholder|WASM|C\+\+|契约|原子|Mock|\bv4\b|advance_week|投影|产能|pixel|teaser/i
    for (const file of ['wording.ts', 'labels.ts']) {
      const source = readFileSync(resolve(prototypeDir, '../copy', file), 'utf8')
      expect((source.match(/'[^']*'/g) ?? []).filter((text) => banned.test(text)), file).toEqual([])
    }
  })

  it('规则回执只在显示边界翻成社内说法', () => {
    expect(rejectReason('LOAD_FAILED：v4 规则核心加载失败，请确认 WASM 已编译并可访问。')).toBe('工作室没能开起来')
    expect(rejectReason('INVALID_INPUT：只有可外包的 episode 非门槛工作项可以外包')).toBe('这个要求不成立')
    expect(studioText('核心员工的外包产能与 Archive')).toBe('正式社员的外注档期与 片库')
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
