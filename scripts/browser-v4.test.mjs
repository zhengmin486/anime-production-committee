import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = resolve(root, 'apps/web/dist')
const screenshots = resolve(root, 'build/browser-tests')
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' }
let browser
let server
let baseUrl

before(async () => {
  await readFile(resolve(output, 'wasm/v4.wasm'))
  await mkdir(screenshots, { recursive: true })
  server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      const file = resolve(output, `.${pathname === '/' ? '/index.html' : pathname}`)
      if (!file.startsWith(`${output}${sep}`)) { response.writeHead(403).end(); return }
      const body = await readFile(file)
      response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' }).end(body)
    } catch { response.writeHead(404).end('Not found') }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  baseUrl = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch(process.env.BROWSER_EXECUTABLE
    ? { executablePath: process.env.BROWSER_EXECUTABLE, headless: true }
    : { channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
})
after(async () => {
  await browser?.close()
  if (server) await new Promise((done) => { server.close(done); server.closeAllConnections() })
})

async function open(page, seed = 3) {
  await page.goto(`${baseUrl}/index.html?view=v4&seed=${seed}`)
  await page.getByRole('button', { name: '开始新经营' }).click()
  try {
    await page.getByTestId('week').waitFor()
  } catch (error) {
    throw new Error(`v4 初始化失败：${await page.locator('body').innerText()}`, { cause: error })
  }
  assert.equal(await page.getByTestId('week').textContent(), '000')
}
async function chooseOffer(page, index = 0) {
  await page.getByRole('button', { name: '企划市场', exact: true }).click()
  await page.getByRole('button', { name: '审阅企划' }).nth(index).click()
}
async function startOffer(page, index = 0, committee = false) {
  await chooseOffer(page, index)
  await page.getByLabel('合作模式').selectOption(committee ? 'committee' : 'contract')
  await page.getByRole('button', { name: '确认立项' }).click()
  try {
    await page.getByRole('heading', { name: '制作与外包' }).waitFor({ timeout: 10000 })
  } catch (error) {
    throw new Error(`立项失败：${await page.locator('.v4-feedback').allTextContents()}`, { cause: error })
  }
}
async function resolveEvents(page) {
  const demandSources = []
  while (await page.locator('.v4-event').count() > 0) {
    const event = page.locator('.v4-event').first()
    const source = event.locator('.v4-event-source')
    if (await source.count() > 0) demandSources.push(await source.textContent())
    const view = event.getByRole('button', { name: '查看事件', exact: true })
    if (await view.count() > 0) {
      await view.click()
    } else {
      const refuse = event.getByRole('button', { name: /^拒绝/ })
      if (await refuse.count() > 0) await refuse.first().click()
      else await event.getByRole('button').first().click()
    }
    await page.waitForFunction(() => !document.querySelector('.v4-feedback .v4-button'))
  }
  return demandSources
}
async function advance(page) {
  const week = await page.getByTestId('week').textContent()
  const demandSources = await resolveEvents(page)
  await page.getByTestId('advance-week').click()
  try {
    await page.waitForFunction((previous) => document.querySelector('[data-testid="week"]')?.textContent !== previous, week)
  } catch (error) {
    throw new Error(`推进失败：${await page.locator('body').innerText()}`, { cause: error })
  }
  demandSources.push(...await resolveEvents(page))
  return demandSources
}
async function selectSettled(locator, value) {
  await locator.selectOption(value)
  await locator.evaluate((element, expected) => new Promise((done, fail) => {
    const started = performance.now()
    const check = () => {
      if (element.value === expected && !element.disabled) done()
      else if (performance.now() - started > 10000) fail(new Error(`选项未更新：${expected}`))
      else requestAnimationFrame(check)
    }
    check()
  }), value)
}
async function signAvailableOutsourcing(page, state) {
  const work = state.works.find((entry) => entry.status === 'producing')
  if (!work) return
  const items = work.common.items.concat(work.episodes.flatMap((episode) =>
    episode.stages.flatMap((stage) => stage.items)))
  const byId = new Map(items.map((item) => [item.id, item]))
  const active = state.contracts.filter((contract) => contract.status === 'active')
  const available = items.filter((item) => item.outsourceable && !item.is_gate && item.work_done < item.work_total
    && !active.some((contract) => contract.item_id === item.id)
    && item.deps.every((id) => byId.get(id) && byId.get(id).work_done * 1000 >= byId.get(id).deliver_at * byId.get(id).work_total))
  if (available.length === 0) return
  await page.getByRole('button', { name: /^制作与外包/ }).click()
  const form = page.locator('.v4-outsource-form')
  for (const item of available) {
    const suppliers = state.suppliers.filter((supplier) => supplier.unlocked_week <= state.company.week
      && supplier.specialties.includes(item.ability))
    for (const supplier of suppliers) {
      await selectSettled(form.getByLabel('工作项'), item.id)
      await selectSettled(form.getByLabel('供应商'), supplier.id)
      const amount = form.getByLabel('工作量')
      const maximum = Number(await amount.getAttribute('max'))
      if (maximum < 1) continue
      await amount.fill(String(maximum))
      const button = form.getByRole('button', { name: '签约并预留产能' })
      if (await button.isDisabled()) continue
      const before = await page.locator('.v4-contract-list > div').count()
      await button.click()
      try {
        await page.waitForFunction((count) => document.querySelectorAll('.v4-contract-list > div').length > count, before)
      } catch (error) {
        throw new Error(`外包签约失败：${await page.locator('.v4-feedback').allTextContents()}`, { cause: error })
      }
      break
    }
  }
}
async function readSave(page) {
  return page.evaluate(() => new Promise((done, fail) => {
    const request = indexedDB.open('anime-production-committee', 1)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('saves', 'readonly')
      const entry = transaction.objectStore('saves').get('current')
      transaction.oncomplete = () => { database.close(); done(entry.result) }
      transaction.onerror = () => { database.close(); fail(transaction.error) }
    }
    request.onerror = () => fail(request.error)
  }))
}
async function putSave(page, record) {
  await page.evaluate(async (record) => {
    await new Promise((done, fail) => {
      const request = indexedDB.open('anime-production-committee', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('saves')
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction('saves', 'readwrite')
        transaction.objectStore('saves').put(record, 'current')
        transaction.oncomplete = () => { database.close(); done() }
        transaction.onerror = () => { database.close(); fail(transaction.error) }
      }
      request.onerror = () => fail(request.error)
    })
  }, record)
}
async function save(page) {
  const confirm = page.getByRole('button', { name: '确认覆盖本地存档', exact: true })
  const saved = page.getByText('已保存到此浏览器。', { exact: true })
  await page.getByRole('button', { name: '保存进度', exact: true }).click()
  let outcome
  try {
    outcome = await Promise.race([
      confirm.waitFor().then(() => 'conflict'),
      saved.waitFor().then(() => 'saved'),
      page.locator('.v4-feedback.v4-error').waitFor().then(() => 'error'),
    ])
    if (outcome === 'conflict') {
      await confirm.click()
      await saved.waitFor()
    } else if (outcome === 'error') throw new Error('保存返回错误')
  } catch (error) {
    throw new Error(`保存失败：${await page.locator('body').innerText()}`, { cause: error })
  }
  return readSave(page)
}
async function settleClosing(page) {
  await resolveEvents(page)
  if (await page.getByTestId('company-status').filter({ hasText: '已结束' }).isVisible()) {
    const generate = page.getByRole('button', { name: '生成经营总结' })
    if (await generate.count() > 0) await generate.click()
    return
  }
  await page.getByRole('button', { name: '结束公司经营' }).click()
  await page.getByRole('button', { name: '确认结束经营' }).click()
  try {
    await page.getByTestId('company-status').filter({ hasText: /关闭中|已结束/ }).waitFor()
  } catch (error) {
    throw new Error(`关闭公司失败：${await page.locator('body').innerText()}`, { cause: error })
  }
  if (await page.getByTestId('company-status').filter({ hasText: '已结束' }).isVisible()) {
    const generate = page.getByRole('button', { name: '生成经营总结' })
    if (await generate.count() > 0) await generate.click()
    return
  }
  while (await page.getByRole('button', { name: '结清交付', exact: true }).count() > 0) {
    await page.getByRole('button', { name: '结清交付', exact: true }).first().click()
  }
  await page.getByRole('button', { name: '生成经营总结' }).click()
  await page.getByTestId('company-status').filter({ hasText: '已结束' }).waitFor()
}

test('v4 浏览器：委员会＋承制双项目、招聘竞争、外包、周结算、存档覆盖与关闭结清', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    const wasm = page.waitForResponse((response) => response.url().endsWith('/wasm/v4.wasm'))
    await open(page)
    assert.match((await wasm).headers()['content-type'], /application\/wasm/)
    await page.screenshot({ path: resolve(screenshots, 'v4-welcome-desktop.png'), fullPage: true })

    const fundedRecord = await save(page)
    fundedRecord.state.finance.opening_funds = 500000000
    fundedRecord.state.finance.balance = 500000000
    await putSave(page, fundedRecord)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()

    await startOffer(page, 0, true)
    await page.locator('.v4-recruit-list article').filter({ has: page.getByRole('button', { name: '签约临时' }) }).first().getByRole('button', { name: '签约临时' }).click()
    const initialSave = await save(page)
    const dual = await page.evaluate(async (record) => {
      const { default: create } = await import('/wasm/v4.mjs')
      const core = await create()
      const command = (name, payload) => {
        const result = JSON.parse(core[name](JSON.stringify(payload)))
        if (result.error) throw new Error(`${name}: ${result.error.code} ${result.error.message}`)
        return result
      }
      let { state } = record
      state = command('assign_staff', { state, staff_id: 'staff_dir', work_id: null }).state
      state = command('dismiss_staff', { state, staff_id: 'staff_dir' }).state
      const supervisor = state.recruitment.pool.find((entry) => entry.origin === 'regular' && entry.staff.role === '监督')
      state = command('hire_core', { state, staff_id: supervisor.staff.id }).state
      state = command('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
      const work01 = state.works.find((work) => work.id === 'work_01')
      for (const item of work01.common.items) {
        item.work_done = Math.ceil(item.work_total * item.deliver_at / 1000)
        item.in_house_points = item.work_done
        item.in_house_ability_centi_sum = item.work_done * 5000
        item.quality = { story: 50, direction: 50, drawing: 50, animation: 50, art: 50, sound: 50 }
      }
      for (const stage of work01.episodes[0].stages) {
        for (const item of stage.items) {
          if (!['script', 'episode_direction_plan', 'layout'].includes(item.key)) continue
          item.work_done = Math.ceil(item.work_total * item.deliver_at / 1000)
          item.in_house_points = item.work_done
          item.in_house_ability_centi_sum = item.work_done * 5000
          item.quality = { story: 50, direction: 50, drawing: 50, animation: 50, art: 50, sound: 50 }
        }
      }
      return { ...record, state }
    }, initialSave)
    await putSave(page, dual)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()
    await page.getByRole('button', { name: /^制作与外包/ }).click()
    assert.equal(await page.getByRole('tab').count(), 2)
    await page.getByLabel('陈原画 所属项目').selectOption('work_02')
    const itemSelect = page.getByRole('combobox', { name: /^工作项/ })
    assert.ok(await itemSelect.locator('option').count() > 0, '公共制作门槛完成后应解锁可外包工作项')
    await itemSelect.selectOption({ index: 0 })
    const outsourceState = await readSave(page)
    const outsourceWork = outsourceState.state.works.find((work) => work.id === 'work_01')
    const outsourceItems = outsourceWork.common.items.concat(outsourceWork.episodes.flatMap((episode) =>
      episode.stages.flatMap((stage) => stage.items)))
    const outsourceItemId = await itemSelect.inputValue()
    const outsourceItem = outsourceItems.find((item) => item.id === outsourceItemId)
    const outsourceSupplier = outsourceState.state.suppliers.find((supplier) =>
      supplier.specialties.includes(outsourceItem.ability))
    await page.getByLabel('供应商').selectOption(outsourceSupplier.id)
    await page.getByLabel('工作量').fill('20')
    await page.getByRole('button', { name: '签约并预留产能' }).click()
    await page.locator('.v4-contract-list strong').first().waitFor()
    const signedWeek = Number(await page.getByTestId('week').textContent())
    await advance(page)
    await advance(page)
    assert.equal(await page.getByTestId('week').textContent(), String(signedWeek + 2).padStart(3, '0'))
    const first = await save(page)
    assert.equal(first.version, 4)
    assert.equal(first.state.works.length, 2)
    assert.equal(first.state.contracts.length, 1)
    assert.equal(first.state.committees.length, 1)
    assert.equal(first.state.staff.find((member) => member.id === 'staff_ka').assignment_work_id, 'work_02')
    assert.ok(first.state.contracts[0].work_done > 0)
    assert.ok(first.state.staff.some((member) => member.employment === 'core' && Object.values(member.experience).some((value) => value > 0)))
    await page.screenshot({ path: resolve(screenshots, 'v4-production-desktop.png'), fullPage: true })

    await page.getByRole('button', { name: '员工成长' }).click()
    await page.getByRole('heading', { name: '员工成长' }).waitFor()
    const growthReceipt = await page.locator('.v4-growth-receipt').textContent()
    const receiptWeek = Number(growthReceipt.match(/结算周 W(\d+)/)?.[1])
    assert.ok(receiptWeek > signedWeek && receiptWeek <= signedWeek + 2, growthReceipt)
    assert.match(growthReceipt, /名员工获得经验或潜力揭示/)
    assert.ok(await page.locator('.v4-growth-badges').count() > 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: resolve(screenshots, 'v4-staff-growth-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: /^制作与外包/ }).click()

    await advance(page)
    await page.getByRole('button', { name: '保存进度', exact: true }).click()
    await page.getByRole('button', { name: '确认覆盖本地存档', exact: true }).waitFor()
    assert.deepEqual(await readSave(page), first)
    await page.getByRole('button', { name: '取消覆盖', exact: true }).click()
    assert.deepEqual(await readSave(page), first)
    await save(page)
    const overwritten = await readSave(page)
    assert.equal(overwritten.state.company.week, signedWeek + 3)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()
    assert.equal(await page.getByTestId('week').textContent(), String(signedWeek + 3).padStart(3, '0'))
    await page.getByRole('button', { name: '员工成长' }).click()
    assert.match(await page.locator('.v4-growth-receipt').textContent(), /尚无周结算回执/)
    await page.getByRole('button', { name: /^制作与外包/ }).click()
    assert.equal(await page.locator('.v4-work-tabs [role="tab"]').count(), 2)

    await settleClosing(page)
    await page.getByRole('button', { name: '委员会与 Archive', exact: true }).click()
    assert.equal(await page.locator('.v4-archive-card').count(), 2)
    assert.ok(await page.locator('.v4-committee').count() >= 1)
    const firstArchiveTeam = page.locator('.v4-archive-card').first()
      .getByRole('table', { name: /交付时团队快照/ })
    await firstArchiveTeam.waitFor()
    assert.ok(await firstArchiveTeam.locator('tbody tr').count() > 0)
    assert.match(await firstArchiveTeam.textContent(), /核心|临时/)
    assert.ok(await page.locator('.v4-archive-card').filter({ hasText: 'staff_dir' }).count() > 0)
    assert.match(await firstArchiveTeam.textContent(), /企划|演出|作画|动画|管理|后期/)
    const timeline = page.getByTestId('commercial-records-timeline')
    await timeline.waitFor()
    const final = await save(page)
    assert.equal(await timeline.locator('tbody tr').count(), final.state.archive.works.length)
    const expectedGross = final.state.archive.works.reduce((sum, work) => sum + work.commercial_revenue, 0)
    const expectedCompany = final.state.archive.works.reduce((sum, work) => sum + work.finance_summary.commercial_share, 0)
    const expectedProfit = final.state.archive.works.reduce((sum, work) => sum + work.finance_summary.profit, 0)
    const totals = page.getByTestId('commercial-records-totals')
    assert.ok((await totals.textContent()).includes(`¥${expectedGross.toLocaleString('zh-CN')}`))
    assert.ok((await totals.textContent()).includes(`¥${expectedCompany.toLocaleString('zh-CN')}`))
    assert.ok((await totals.textContent()).includes(`¥${expectedProfit.toLocaleString('zh-CN')}`))
    assert.ok((await totals.textContent()).includes(`¥${final.state.archive.company_result.net_cash_change.toLocaleString('zh-CN')}`))
    const report = page.getByRole('region', { name: '公司经营总结' })
    await report.waitFor()
    const bestTeam = report.getByRole('table', { name: /最佳作品团队快照/ })
    await bestTeam.waitFor()
    assert.ok(await bestTeam.locator('tbody tr').count() > 0)
    assert.match(await bestTeam.textContent(), /企划|演出|作画|动画|管理|后期/)
    assert.match((await report.getByTestId('company-ending').textContent()) ?? '', /^[SABCD]$/)
    assert.match((await report.getByTestId('portfolio-rating').textContent()) ?? '', /^[SABCD]$/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: resolve(screenshots, 'v4-company-ending-desktop.png'), fullPage: true })
    assert.equal(final.state.company.status, 'ended')
    assert.equal(final.state.archive.company_result.total_projects, 2)
    assert.ok(final.state.archive.works.some((work) => work.mode === 'committee' && work.channel_breakdown.length > 1))
    assert.ok(final.state.archive.works.some((work) => work.mode === 'contract'))
    assert.equal(final.state.finance.opening_funds + final.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0), final.state.finance.balance)
    await page.getByRole('button', { name: '公司账本', exact: true }).click()
    await page.getByText('对账通过', { exact: true }).waitFor()
    await page.screenshot({ path: resolve(screenshots, 'v4-final-ledger-desktop.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('v4 浏览器：委员会正常生产至六渠道交付并完成 Archive 与 Finance 对账', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await open(page, 1)
    const funded = await save(page)
    funded.state.finance.opening_funds = 500000000
    funded.state.finance.balance = 500000000
    await putSave(page, funded)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()

    await chooseOffer(page, 0)
    await page.getByLabel('合作模式').selectOption('committee')
    await page.getByLabel('公司投资比例').selectOption('50')
    await page.getByRole('checkbox', { name: /海流配信/ }).check()
    await page.getByRole('button', { name: '确认立项' }).click()
    await page.getByRole('heading', { name: '制作与外包' }).waitFor()
    await selectSettled(page.getByLabel('强度'), 'high')
    await selectSettled(page.getByLabel('取向'), 'schedule')
    await selectSettled(page.getByLabel('外包方针'), 'aggressive')
    await page.getByLabel('允许加班').check()
    await page.waitForFunction(() => {
      const checkbox = [...document.querySelectorAll('label')]
        .find((label) => label.textContent?.includes('允许加班'))?.querySelector('input')
      return checkbox?.checked === true && !checkbox.disabled
    })

    let record = await save(page)
    for (const member of record.state.staff) {
      if (member.assignment_work_id === 'work_01') continue
      await selectSettled(page.getByLabel(`${member.name} 所属项目`), 'work_01')
    }
    await advance(page)
    record = await save(page)
    const temporary = record.state.temporary_candidates[0]
    assert.ok(temporary, '第 1 周应生成临时候选')
    const temporaryPanel = page.getByRole('region', { name: '临时候选' })
    await temporaryPanel.getByRole('button', { name: /签约临时/ }).click()
    await temporaryPanel.getByText('暂无临时候选。核心会从独立供给源补充。').waitFor()
    record = await save(page)

    const demandSources = []
    let ready = false
    for (let week = record.state.company.week; week < 60; week += 1) {
      await signAvailableOutsourcing(page, record.state)
      demandSources.push(...await advance(page))
      record = await save(page)
      const work = record.state.works[0]
      const items = work.common.items.concat(work.episodes.flatMap((episode) =>
        episode.stages.flatMap((stage) => stage.items)))
      const gates = items.filter((item) => item.is_gate)
      ready = gates.every((item) => item.work_done * 1000 >= item.deliver_at * item.work_total)
      if (ready) break
    }
    assert.equal(ready, true, '正常生产应在 60 周内达成全部门槛')
    assert.ok(demandSources.some((source) => source?.includes('东都电视台（电视渠道）')), demandSources.join('\n'))
    assert.ok(record.state.staff.some((member) => Object.values(member.experience).some((value) => value > 0)))
    assert.ok(record.state.contracts.length > 0)

    await page.getByRole('button', { name: /交付作品/ }).click()
    await page.waitForFunction(() => document.querySelectorAll('.v4-work-tabs [role="tab"]').length === 0)
    record = await save(page)
    const work = record.state.archive.works[0]
    assert.equal(work.end_reason, 'completed')
    assert.equal(work.gate_completion_permille, 1000)
    assert.deepEqual(work.channel_breakdown.map((line) => line.window), [
      'domestic_streaming', 'overseas', 'merchandise', 'music', 'tv', 'bd_dvd'
    ])
    const bd = work.channel_breakdown.find((line) => line.window === 'bd_dvd')
    assert.equal(bd.net, Math.floor(bd.gross / 2))
    assert.equal(bd.owner, 'company')
    assert.equal(bd.company_received, bd.net)
    assert.equal(work.finance_summary.bd_revenue, bd.net)
    assert.equal(work.committee_pool, work.channel_breakdown
      .filter((line) => line.window !== 'bd_dvd').reduce((sum, line) => sum + line.net, 0))
    assert.equal(work.finance_summary.commercial_share, work.channel_breakdown
      .reduce((sum, line) => sum + line.company_received, 0))
    assert.equal(work.finance_summary.commercial_share, work.company_received)
    assert.equal(record.state.finance.opening_funds
      + record.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0), record.state.finance.balance)
    assert.ok(work.outsourcing_summary.contracts > 0)

    await page.getByRole('button', { name: '委员会与 Archive', exact: true }).click()
    const archive = page.locator('.v4-archive-card').first()
    await archive.waitFor()
    assert.equal(await archive.locator('table').first().locator('tbody tr').count(), 6)
    assert.match(await archive.textContent(), new RegExp(`BD/DVD 公司净收.*${bd.net.toLocaleString('zh-CN')}`))
    await page.screenshot({ path: resolve(screenshots, 'v4-m4-normal-production-archive.png'), fullPage: true })
    await page.getByRole('button', { name: '公司账本', exact: true }).click()
    await page.getByText('对账通过', { exact: true }).waitFor()
    assert.equal((await page.getByTestId('balance').textContent())?.replace(/[^\d-]/g, ''),
      String(record.state.finance.balance))
    await page.screenshot({ path: resolve(screenshots, 'v4-m4-normal-production-ledger.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('v4 浏览器：临时候选在开工当周与项目中周均通过界面签约', async () => {
  const runScenario = async (startWeek) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
    try {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
      await open(page, 42)
      await startOffer(page, 0, false)
      for (let week = 0; week < startWeek; week += 1) await advance(page)

      const before = await save(page)
      assert.equal(before.state.company.week, startWeek)
      assert.equal(before.state.works[0].status, 'producing')
      assert.equal(before.state.temporary_candidates.length, 1)
      const candidate = before.state.temporary_candidates[0]
      await page.getByRole('button', { name: /^制作与外包/ }).click()
      const panel = page.getByRole('region', { name: '临时候选' })
      await panel.getByRole('button', { name: /签约临时/ }).click()
      await panel.getByText('暂无临时候选。核心会从独立供给源补充。').waitFor()
      const after = await save(page)

      assert.equal(after.state.temporary_candidates.length, 0)
      assert.deepEqual(after.state.recruitment.pool, before.state.recruitment.pool)
      const member = after.state.staff.find((entry) => entry.id === candidate.staff.id)
      assert.equal(member.employment, 'temporary')
      assert.equal(member.assignment_work_id, 'work_01')
      assert.deepEqual(member.temporary_contract, {
        work_id: 'work_01', start_week: startWeek, end_week: after.state.works[0].deadline_week
      })
      assert.equal(after.state.finance.entries.filter((entry) => entry.category === 'temporary' && entry.id.endsWith('.signing')).length, 1)
      assert.equal(after.state.finance.balance,
        after.state.finance.opening_funds + after.state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0))
      if (startWeek === 3) {
        await page.screenshot({ path: resolve(screenshots, 'v4-temporary-mid-project.png'), fullPage: true })
      }
      assert.deepEqual(errors, [])
      return candidate.staff.id
    } finally { await context.close() }
  }

  const openingCandidate = await runScenario(0)
  const midProjectCandidate = await runScenario(3)
  assert.notEqual(midProjectCandidate, openingCandidate)
})

test('v4 浏览器：开局市场展示四种规模，OVA 可正常立项', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await open(page, 3)
    await page.getByRole('button', { name: '企划市场', exact: true }).click()
    const offers = page.locator('.v4-offer')
    assert.equal(await offers.count(), 4)
    const cards = await offers.allTextContents()
    assert.match(cards[0], /TV ·/)
    assert.match(cards[1], /OVA ·/)
    assert.match(cards[2], /短篇 ·/)
    assert.match(cards[3], /剧场版 ·/)
    await startOffer(page, 1)
    const saved = await save(page)
    assert.equal(saved.state.works[0].offer.scale, 'ova')
    assert.equal(saved.state.works[0].offer.blueprint_id, 'ova_standard')
    assert.equal(saved.state.works[0].episodes.length, 1)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('v4 浏览器：核心与临时候选显示可读中文名', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await open(page, 3)
    await page.getByRole('button', { name: '制作与外包', exact: true }).click()
    const coreNames = await page.locator('section[aria-labelledby="recruit-title"] .v4-recruit-list article strong').allTextContents()
    const temporaryNames = await page.locator('section[aria-labelledby="temporary-recruit-title"] .v4-recruit-list article strong').allTextContents()
    assert.equal(coreNames.length, 6)
    assert.equal(temporaryNames.length, 1)
    const names = [...coreNames, ...temporaryNames]
    assert.equal(new Set(names).size, names.length)
    assert.ok(names.every((name) => /^[\u4e00-\u9fff]{2,4}$/.test(name)))
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('v4 浏览器：自然市场企划可接手，合法临界存档通过界面正常交付', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await context.newPage()
    await open(page, 19)
    let marketOffer = page.locator('.v4-offer').filter({ hasText: '市场企划' }).first()
    for (let week = 0; week < 10 && await marketOffer.count() === 0; week++) await advance(page)
    assert.ok(await marketOffer.count() > 0, '10 周内应出现自然市场企划')
    const name = await marketOffer.getByRole('heading').textContent()
    assert.match(name, /^[\u4e00-\u9fff]{4,6}$/)
    assert.doesNotMatch(name, /_\d+_\d+$/)
    await marketOffer.getByRole('button', { name: '审阅企划' }).click()
    await page.getByRole('button', { name: '确认立项' }).click()
    await page.getByRole('tab', { name: new RegExp(name) }).waitFor()

    const ready = await page.evaluate(async () => {
      const { default: create } = await import('/wasm/v4.mjs')
      const core = await create()
      let initialization = JSON.parse(core.initialize_game(JSON.stringify({ seed: 19 })))
      const initialHidden = initialization.state.staff.every((member) => Object.values(member.revealed_potential).every((value) => !value))
      let state = initialization.state
      state = JSON.parse(core.start_work(JSON.stringify({ state, offer_id: 'offer_01', mode: 'contract' }))).state
      state.company.week = 1
      const work = state.works[0]
      for (const item of [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]) {
        item.work_done = item.work_total
        item.deliver_at = 1000
      }
      const delivered = JSON.parse(core.deliver_work(JSON.stringify({ state, work_id: work.id })))
      return {
        initialHidden,
        delivered: delivered.state,
        report: delivered.report,
        saved: { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state },
      }
    })
    assert.equal(ready.initialHidden, true)
    assert.ok(ready.report.growth.potential_revealed.length > 0)
    assert.ok(ready.delivered.staff.some((member) => Object.values(member.revealed_potential).some(Boolean)))
    await putSave(page, ready.saved)
    await page.getByRole('button', { name: '读取存档', exact: true }).click()
    await page.getByRole('button', { name: '确认读取并替换', exact: true }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()
    await page.getByRole('button', { name: /交付作品/ }).click()
    await page.getByRole('button', { name: '员工成长' }).click()
    assert.equal(await page.getByTestId('facility-level').textContent(), 'Lv.1')
    assert.equal(await page.getByTestId('facility-core-count').textContent(), '4 / 8')
    assert.ok(await page.locator('.v4-ability-row progress').count() > 0)
    assert.match(await page.locator('.v4-growth-grid').textContent(), /MAX|\/ \d+/)
    await page.getByRole('button', { name: '委员会与 Archive', exact: true }).click()
    const archive = page.locator('.v4-archive-card').first()
    try {
      await archive.waitFor({ timeout: 10000 })
    } catch (error) {
      throw new Error(`交付失败：${await page.locator('.v4-feedback').allTextContents()}`, { cause: error })
    }
    assert.match(await archive.textContent(), /completed/)
    assert.ok(Number((await archive.locator('dd').nth(4).textContent()).replace(/[^\d-]/g, '')) > 0)
    const timeline = page.getByTestId('commercial-records-timeline')
    await timeline.waitFor()
    assert.equal(await timeline.locator('tbody tr').count(), 1)
    assert.match(await timeline.locator('tbody tr').first().textContent(), /正常完成/)
  } finally { await context.close() }
})

test('v4 浏览器：设施扩建现金不足时锁定，付款后更新等级、余额与公司账本', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await open(page, 3)
    const initial = await save(page)
    const lowCash = structuredClone(initial)
    lowCash.state.company.facility_expansion_level = 1
    lowCash.state.finance.opening_funds = 1000000
    lowCash.state.finance.balance = 1000000
    lowCash.state.finance.entries = []
    await putSave(page, lowCash)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()
    await page.getByRole('button', { name: '员工成长' }).click()
    assert.equal(await page.getByTestId('facility-level').textContent(), 'Lv.1')
    assert.equal(await page.getByTestId('facility-upgrade').isDisabled(), true)
    assert.match((await page.getByTestId('facility-expansion-panel').textContent()) ?? '', /现金不足/)

    const funded = structuredClone(initial)
    funded.state.company.facility_expansion_level = 1
    funded.state.finance.opening_funds = 1000000000
    funded.state.finance.balance = 1000000000
    funded.state.finance.entries = []
    await putSave(page, funded)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()
    await page.getByRole('button', { name: '员工成长' }).click()
    assert.equal(await page.getByTestId('facility-upgrade').isEnabled(), true)
    await page.getByTestId('facility-upgrade').click()
    await page.getByTestId('facility-level').filter({ hasText: 'Lv.2' }).waitFor()
    assert.equal(await page.getByTestId('facility-core-count').textContent(), '4 / 12')
    assert.equal((await page.getByTestId('balance').textContent())?.replace(/[^\d-]/g, ''), '976000000')
    assert.match((await page.getByTestId('facility-expansion-panel').textContent()) ?? '', /下次推进周/)
    await page.screenshot({ path: resolve(screenshots, 'v4-facility-expansion-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: '公司账本', exact: true }).click()
    const upgradeEntry = page.locator('tbody tr').filter({ hasText: 'facility_expansion' })
    await upgradeEntry.waitFor()
    assert.match((await upgradeEntry.textContent()) ?? '', /operations/)
    assert.match((await upgradeEntry.textContent()) ?? '', /-24,000,000/)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('v4 浏览器：系列谱系按真实 IP 交付链展示同系列作品与移动端布局', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await open(page, 3)
    const ready = await page.evaluate(async () => {
      const { default: create } = await import('/wasm/v4.mjs')
      const core = await create()
      const command = (method, input) => {
        const result = JSON.parse(core[method](JSON.stringify(input)))
        if (result.error) throw new Error(result.error.message)
        return result
      }
      const completeCurrentWork = (state) => {
        const work = state.works.find((entry) => entry.status === 'producing') ?? state.works[0]
        for (const item of [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]) {
          item.work_done = item.work_total
          item.deliver_at = 1000
        }
        return work.id
      }
      let state = command('initialize_game', { seed: 3 }).state
      state.market.slots[0].ip_id = 'ip_series'
      state.market.slots[0].name = '星海邮差'
      state.market.slots[1].ip_id = 'ip_series'
      state.market.slots[1].name = '星海邮差 续篇'
      state = command('start_work', { state, offer_id: 'offer_01', mode: 'contract' }).state
      state = command('deliver_work', { state, work_id: completeCurrentWork(state) }).state
      state = command('start_work', { state, offer_id: 'offer_02', mode: 'contract' }).state
      state.company.week = 1
      state = command('deliver_work', { state, work_id: completeCurrentWork(state) }).state
      return { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state }
    })
    assert.deepEqual(ready.state.archive.series, [{
      ip_id: 'ip_series', title: '星海邮差', works: ['work_01', 'work_02'], last_week: 1,
    }])
    await putSave(page, ready)
    await page.reload()
    await page.getByRole('button', { name: '读取本地存档' }).click()
    await page.getByText('已读取本地存档。', { exact: true }).waitFor()
    await page.getByRole('button', { name: '委员会与 Archive', exact: true }).click()
    const panel = page.getByTestId('series-panel')
    await panel.waitFor()
    const cards = panel.getByTestId('series-card')
    assert.equal(await cards.count(), 1)
    assert.match(await cards.textContent(), /ip_series/)
    assert.match(await cards.textContent(), /2 部 · 最后交付 W1/)
    const rows = cards.locator('tbody tr')
    assert.equal(await rows.count(), 2)
    assert.match(await rows.nth(0).textContent(), /星海邮差/)
    assert.match(await rows.nth(0).textContent(), /W0/)
    assert.match(await rows.nth(1).textContent(), /星海邮差 续篇/)
    assert.match(await rows.nth(1).textContent(), /W1/)
    for (const [index, work] of ready.state.archive.works.entries()) {
      assert.ok((await rows.nth(index).textContent()).includes(work.finance_summary.commercial_share.toLocaleString('zh-CN')))
    }
    await page.screenshot({ path: resolve(screenshots, 'v4-series-genealogy-desktop.png'), fullPage: true })
    await page.setViewportSize({ width: 375, height: 812 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: resolve(screenshots, 'v4-series-genealogy-mobile.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('v4 浏览器：中止项目必须二次确认并写入 Archive', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  try {
    const page = await context.newPage()
    await open(page, 23)
    await startOffer(page, 0, false)
    await page.getByRole('button', { name: '中止项目', exact: true }).click()
    assert.match(await page.locator('.v4-abort-confirm').textContent(), /违约金/)
    await page.getByRole('button', { name: '确认中止', exact: true }).click()
    await page.getByRole('button', { name: '委员会与 Archive', exact: true }).click()
    const archive = page.locator('.v4-archive-card').first()
    await archive.waitFor()
    assert.match(await archive.textContent(), /aborted/)
    const timeline = page.getByTestId('commercial-records-timeline')
    await timeline.waitFor()
    assert.equal(await timeline.locator('tbody tr').count(), 1)
    assert.match(await timeline.locator('tbody tr').first().textContent(), /主动中止/)
  } finally { await context.close() }
})

test('v4 浏览器：375px 工作台无横向溢出且键盘可达', async () => {
  const context = await browser.newContext({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await open(page, 13)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(() => document.activeElement?.tagName === 'BUTTON'))
    await startOffer(page, 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: resolve(screenshots, 'v4-production-375.png'), fullPage: true })
    await page.getByRole('button', { name: '员工成长' }).click()
    assert.equal(await page.getByTestId('facility-upgrade').isDisabled(), true)
    assert.match((await page.getByTestId('facility-upgrade').textContent()) ?? '', /等待首作解锁/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: resolve(screenshots, 'v4-staff-growth-375.png'), fullPage: true })
    await page.getByRole('button', { name: '公司账本', exact: true }).click()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.getByRole('button', { name: /^制作与外包/ }).click()
    await page.getByRole('button', { name: '中止项目', exact: true }).click()
    await page.getByRole('button', { name: '确认中止', exact: true }).click()
    await settleClosing(page)
    await page.getByRole('button', { name: '委员会与 Archive', exact: true }).click()
    await page.getByTestId('commercial-records-timeline').waitFor()
    const report = page.getByRole('region', { name: '公司经营总结' })
    await report.waitFor()
    assert.match((await report.getByTestId('company-ending').textContent()) ?? '', /^[SABCD]$/)
    const layout = await page.evaluate(() => ({
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      offenders: [...document.querySelectorAll('*')]
        .filter((element) => element.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 20)
        .map((element) => ({ tag: element.tagName, className: element.className, right: element.getBoundingClientRect().right, text: element.textContent?.slice(0, 80) })),
    }))
    await page.screenshot({ path: resolve(screenshots, 'v4-company-ending-375.png'), fullPage: true })
    assert.ok(layout.scrollWidth <= layout.viewport, JSON.stringify(layout))
  } finally { await context.close() }
})
