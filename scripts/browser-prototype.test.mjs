import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { generateOffer } from './lib/market-oracle.mjs'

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

async function openPrototype(page, seed = 20261127) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  const wasm = page.waitForResponse((response) => response.url().endsWith('/wasm/v4.wasm'))
  await page.goto(`${baseUrl}/?view=prototype&seed=${seed}`)
  await page.getByRole('button', { name: '查看经营周' }).waitFor()
  assert.match((await wasm).headers()['content-type'], /application\/wasm/)
  return errors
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
async function loadSave(page) {
  await page.getByRole('button', { name: '读取存档', exact: true }).click()
  await page.getByRole('button', { name: '确认读取并替换' }).click()
  await page.getByText('已读取本地存档。', { exact: true }).waitFor()
}
async function advance(page) {
  const previous = await page.getByRole('button', { name: '查看经营周' }).textContent()
  await page.getByRole('button', { name: '推进本周', exact: true }).click()
  await page.waitForFunction((previous) => document.querySelector('[aria-label="查看经营周"]')?.textContent !== previous, previous)
}
async function makeRecord(page, kind) {
  return page.evaluate(async (kind) => {
    const { default: create } = await import('/wasm/v4.mjs')
    const core = await create()
    const command = (name, payload) => {
      const result = JSON.parse(core[name](JSON.stringify(payload)))
      if (result.error) throw new Error(`${name}: ${result.error.code} ${result.error.message}`)
      return result
    }
    let { state } = command('initialize_game', { seed: 20261127 })
    if (kind === 'ready') {
      state = command('start_work', { state, offer_id: state.market.slots[0].id, mode: 'contract' }).state
      state = command('hire_temporary', { state, work_id: state.works[0].id, candidate_id: state.temporary_candidates[0].staff.id }).state
      for (const staff of state.staff) {
        if (staff.assignment_work_id !== state.works[0].id) {
          state = command('assign_staff', { state, staff_id: staff.id, work_id: state.works[0].id }).state
        }
      }
      for (let week = 0; week < 60 && state.works.length > 0; week += 1) {
        for (const event of [...state.events.pending]) {
          state = command('view_event', { state, work_id: event.work_id, event_id: event.event_id }).state
          const pending = state.events.pending.find((entry) => entry.event_id === event.event_id)
          state = command('resolve_event', { state, work_id: event.work_id, event_id: event.event_id, option_id: pending.options[0].id }).state
        }
        const work = state.works[0]
        const items = [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
        const byId = new Map(items.map((item) => [item.id, item]))
        for (const item of items.filter((entry) => entry.outsourceable && !entry.is_gate && entry.work_done < entry.work_total)) {
          const unlocked = item.deps.every((id) => {
            const dependency = byId.get(id)
            return dependency && BigInt(dependency.work_done) * 1000n >= BigInt(dependency.deliver_at) * BigInt(dependency.work_total)
          })
          if (!unlocked) continue
          for (const supplier of state.suppliers.filter((entry) => entry.unlocked_week <= state.company.week && entry.specialties.includes(item.ability))) {
            const reserved = state.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === supplier.id).reduce((sum, contract) => sum + contract.weekly_cap, 0)
            const capacity = supplier.capacity_per_week - reserved
            const itemReserved = state.contracts.filter((contract) => contract.status === 'active' && contract.item_id === item.id).reduce((sum, contract) => sum + contract.work_total - contract.work_done, 0)
            const remaining = item.work_total - item.work_done - itemReserved
            if (capacity <= 0 || remaining <= 0) continue
            const result = JSON.parse(core.sign_outsourcing(JSON.stringify({ state, work_id: work.id, item_id: item.id, supplier_id: supplier.id, work_total: Math.min(capacity, remaining), mode: 'emergency' })))
            if (!result.error) state = result.state
          }
        }
        state = command('advance_week', { state }).state
        const current = state.works[0]
        const currentItems = [...current.common.items, ...current.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
        const gates = currentItems.filter((item) => item.is_gate)
        if (gates.every((item) => BigInt(item.work_done) * 1000n >= BigInt(item.deliver_at) * BigInt(item.work_total))) break
      }
      if (!state.works[0]) throw new Error('真实生产链未保留可交付作品')
    } else if (kind === 'original-ready') {
      state.company.reputation = 150
      state = command('create_custom_offer', {
        state, name: '浏览器原创企划', source: 'original', scale: 'tv', style: 'normal',
      }).state
    } else {
      state.finance.entries.push({ id: 'browser.bankrupt.adjustment', week: 0, work_id: null, category: 'operations', amount: -1_900_000, counterparty: null, memo: '浏览器破产验收现金调整' })
      state.finance.balance = 100_000
      state.finance.opening_funds = state.finance.balance - state.finance.entries.reduce((sum, entry) => sum + entry.amount, 0)
    }
    return { version: 4, savedAt: new Date().toISOString(), rules_version: 'v4', state }
  }, kind)
}

test('默认入口：开始创作进入四场景视图', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await page.goto(`${baseUrl}/`)
    await page.getByRole('heading', { name: '动画制作委员会' }).waitFor()
    assert.equal(await page.getByRole('button', { name: '开始新经营' }).count(), 0)
    assert.ok(await page.locator('.start-screen-backdrop').evaluate((image) => image.complete && image.naturalWidth > 0))
    await page.screenshot({ path: resolve(screenshots, 'start-screen-desktop.png'), fullPage: true })
    const wasm = page.waitForResponse((response) => response.url().endsWith('/wasm/v4.wasm'))
    await page.getByRole('link', { name: '开始创作' }).click()
    await page.getByRole('button', { name: '查看经营周' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('view'), 'prototype')
    assert.match((await wasm).headers()['content-type'], /application\/wasm/)
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-entry-desktop.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('手机入口：开始页无横向溢出并进入四场景视图', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await page.goto(`${baseUrl}/`)
    await page.getByRole('heading', { name: '动画制作委员会' }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    assert.equal(await page.getByRole('heading', { name: '动画制作委员会' }).evaluate((heading) => {
      const range = document.createRange()
      range.selectNodeContents(heading)
      return range.getClientRects().length
    }), 1)
    await page.screenshot({ path: resolve(screenshots, 'start-screen-mobile.png'), fullPage: true })
    const wasm = page.waitForResponse((response) => response.url().endsWith('/wasm/v4.wasm'))
    await page.getByRole('link', { name: '开始创作' }).click()
    await page.getByRole('navigation', { name: '场景切换' }).waitFor()
    await page.getByRole('region', { name: '办公室画面' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('view'), 'prototype')
    assert.match((await wasm).headers()['content-type'], /application\/wasm/)
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-entry-mobile.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('四场景浏览器：补位企划显示随机预算、工期和工作量', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = await openPrototype(page)
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /会议室/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /打开周经营/ }).click()
    await advance(page)
    await page.getByRole('button', { name: '关闭详情' }).click()
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /发行与市场/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /企划承接/ }).click()
    const replacement = generateOffer(20261127, 1, 0)
    const market = page.getByRole('dialog', { name: '市场企划' })
    await market.getByRole('group', { name: '企划列表' }).getByRole('button', { name: new RegExp(replacement.name) }).click()
    const detail = market.getByRole('article', { name: `${replacement.name}企划详情` })
    await detail.waitFor()
    assert.ok((await detail.innerText()).includes(`¥${replacement.contract_budget.toLocaleString('zh-CN')}`))
    assert.ok((await detail.innerText()).includes(`${replacement.duration_weeks} 周`))
    assert.match(await detail.innerText(), /工作量 [+-]?[\d.]+%/)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})

test('四场景浏览器：真实周推进、存档覆盖确认与读取回滚', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = await openPrototype(page)
    await page.getByRole('button', { name: '保存进度', exact: true }).click()
    await page.getByText('已保存到此浏览器。', { exact: true }).waitFor()
    const first = await readSave(page)
    assert.equal(first.version, 4)
    assert.equal(first.state.company.week, 0)

    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /会议室/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /打开周经营/ }).click()
    await advance(page)
    await page.getByRole('button', { name: '关闭详情' }).click()
    assert.equal((await readSave(page)).state.company.week, 0)
    await page.getByRole('button', { name: '保存进度', exact: true }).click()
    await page.getByRole('button', { name: '确认覆盖本地存档', exact: true }).waitFor()
    await page.getByRole('button', { name: '取消覆盖' }).click()
    assert.deepEqual(await readSave(page), first)
    await loadSave(page)
    assert.match(await page.getByRole('button', { name: '查看经营周' }).textContent(), /经营周0/)

    await page.getByRole('button', { name: '保存进度', exact: true }).click()
    await page.getByRole('button', { name: '确认覆盖本地存档', exact: true }).waitFor()
    await page.getByRole('button', { name: '确认覆盖本地存档', exact: true }).click()
    await page.getByText('已保存到此浏览器。', { exact: true }).waitFor()
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-save-desktop.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('四场景浏览器：企划锁定承接、人员调配与真实事件处理', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = await openPrototype(page)
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /发行与市场/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /企划承接/ }).click()
    const market = page.getByRole('dialog', { name: '市场企划' })
    await market.getByRole('button', { name: '锁定企划（核心）' }).click()
    await market.getByRole('button', { name: '企划已锁定' }).waitFor()
    await market.getByRole('button', { name: '承接企划（核心）' }).click()
    await page.getByRole('button', { name: '查看在制作品' }).filter({ hasText: '1' }).waitFor()
    await market.getByRole('button', { name: '关闭详情' }).click()

    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /办公室/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /查看员工与设施/ }).click()
    const company = page.getByRole('dialog', { name: '公司详情' })
    await company.getByRole('button', { name: '查看员工 陈原画' }).click()
    await company.getByRole('combobox', { name: '陈原画本周归属' }).selectOption({ label: '星海邮差' })
    await company.getByRole('combobox', { name: '陈原画本周归属' }).waitFor()
    await company.getByRole('button', { name: '关闭详情' }).click()

    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /会议室/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /打开周经营/ }).click()
    const week = page.getByRole('dialog', { name: '每周经营' })
    for (let index = 0; index < 6; index += 1) await advance(page)
    await week.getByRole('button', { name: '查看事件（核心）' }).click()
    await week.getByRole('radio', { name: '选择婉拒，专注制作' }).check()
    await week.getByRole('button', { name: '确认处理（核心）' }).click()
    await week.getByRole('heading', { name: /本周没有需要处理的事件/ }).waitFor()
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-event-desktop.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('四场景浏览器：原创草稿使用核心伙伴候选完成委员会立项', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = await openPrototype(page)
    await putSave(page, await makeRecord(page, 'original-ready'))
    await loadSave(page)
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /发行与市场/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /企划承接/ }).click()
    const market = page.getByRole('dialog', { name: '市场企划' })
    await market.getByRole('group', { name: '企划列表' }).getByRole('button', { name: /浏览器原创企划/ }).click()
    await market.getByRole('checkbox', { name: /东都电视台/ }).check()
    await market.getByRole('button', { name: '承接企划（核心）' }).click()
    await page.getByRole('button', { name: '查看在制作品' }).filter({ hasText: '1' }).waitFor()
    await market.getByRole('button', { name: '关闭详情' }).click()
    await page.getByRole('button', { name: '保存进度', exact: true }).click()
    await page.getByRole('button', { name: '确认覆盖本地存档', exact: true }).click()
    await page.getByText('已保存到此浏览器。', { exact: true }).waitFor()

    const saved = await readSave(page)
    assert.equal(saved.state.market.custom_offer, null)
    assert.equal(saved.state.works.length, 1)
    assert.equal(saved.state.works[0].mode, 'committee')
    assert.deepEqual(saved.state.committees[0].members, [{ partner_id: 'partner_tv', channel: 'tv', share_bps: 9000 }])
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-original-committee-desktop.png'), fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('四场景浏览器：合法待交付状态经界面交付并进入 Archive', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = await openPrototype(page)
    await putSave(page, await makeRecord(page, 'ready'))
    await loadSave(page)
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /制作现场/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /打开作品详情/ }).click()
    const drawer = page.getByRole('dialog', { name: '作品详情' })
    await drawer.getByRole('button', { name: '交付整部作品' }).click()
    await page.getByRole('dialog', { name: '作品详情' }).waitFor({ state: 'hidden' })
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /发行与市场/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /查看公司作品墙/ }).click()
    await page.getByRole('dialog', { name: '作品 Archive' }).getByRole('heading', { name: '星海邮差' }).waitFor()
    await page.locator('.scene-market .scene-backdrop').evaluate(async (image) => {
      if (!image.complete) await new Promise((done) => image.addEventListener('load', done, { once: true }))
      if (image.naturalWidth === 0) throw new Error('发行与市场场景资源未加载')
    })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-archive-desktop.png') })
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test('四场景浏览器：破产预检回滚、关闭结清与核心经营总结', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const errors = await openPrototype(page)
    await putSave(page, await makeRecord(page, 'bankrupt'))
    await loadSave(page)
    await page.getByRole('navigation', { name: '场景切换' }).getByRole('button', { name: /会议室/ }).click()
    await page.getByRole('region', { name: '场景交互选项' }).getByRole('button', { name: /打开周经营/ }).click()
    const drawer = page.getByRole('dialog', { name: '每周经营' })
    await drawer.getByRole('button', { name: '推进本周', exact: true }).click()
    await drawer.getByText('回滚前现金', { exact: true }).waitFor()
    await drawer.getByText('核心状态：ended（bankrupt）', { exact: true }).waitFor()
    await page.getByRole('region', { name: '事务中心' }).getByText('周结算已回滚', { exact: true }).waitFor()
    await drawer.getByRole('button', { name: '生成核心经营总结' }).click()
    await page.getByRole('button', { name: '查看经营状态' }).filter({ hasText: '已结束' }).waitFor()
    await page.screenshot({ path: resolve(screenshots, 'v4-prototype-bankruptcy-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: '关闭详情' }).click()
    await page.getByRole('button', { name: '保存进度', exact: true }).click()
    await page.getByRole('button', { name: '确认覆盖本地存档', exact: true }).click()
    await page.getByText('已保存到此浏览器。', { exact: true }).waitFor()
    const saved = await readSave(page)
    assert.equal(saved.state.company.status, 'ended')
    assert.equal(saved.state.company.end_reason, 'bankrupt')
    assert.equal(saved.state.company.week, 0)
    assert.equal(saved.state.finance.balance, 100_000)
    assert.notEqual(saved.state.archive.company_result, null)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})
