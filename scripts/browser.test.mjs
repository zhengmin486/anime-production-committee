import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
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
const cloudSaves = new Map()

before(async () => {
  await readFile(resolve(output, 'wasm/game-core.wasm'))
  await mkdir(screenshots, { recursive: true })
  server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      // 浏览器契约只验证本地静态构建；云 API 由确定性内存桩替代，不把缺少后端误判为资源缺陷。
      const sendJson = (status, value, headers = {}) => {
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
          .end(JSON.stringify(value))
      }
      const segments = pathname.split('/').filter(Boolean)
      if (pathname === '/api/templates/active') {
        sendJson(200, { seasonId: 'season-2026', version: 1, etag: '"browser-test-templates-v1"', status: 'active', templateCount: 0, updatedAt: '2026-12-27T00:00:00.000Z', templates: [] }, { ETag: '"browser-test-templates-v1"' })
        return
      }
      if (segments[0] === 'api' && segments[1] === 'leaderboards'
        && segments.length === 5 && segments[4] === 'top') {
        sendJson(200, { season: segments[2], board: segments[3], totalPlayers: 0, entries: [] })
        return
      }
      if (segments[0] === 'api' && segments[1] === 'leaderboards'
        && segments.length === 6 && segments[4] === 'rank') {
        sendJson(200, { season: segments[2], board: segments[3], playerId: segments[5], ranked: false, rank: 0, score: 0, totalPlayers: 0 })
        return
      }
      if (segments[0] === 'api' && segments[1] === 'saves' && segments.length === 4) {
        const [, , playerId, slot] = segments
        const key = `${playerId}/${slot}`
        if (request.method === 'PUT') {
          const chunks = []
          for await (const chunk of request) chunks.push(Buffer.from(chunk))
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
          const payload = input.payload ?? null
          const record = {
            id: `browser-test-${key}`, playerId, slot,
            version: (cloudSaves.get(key)?.version ?? 0) + 1,
            deviceId: input.deviceId ?? 'browser-test-device',
            updatedAt: '2026-12-27T00:00:00.000Z',
            payloadSha256: '0'.repeat(64),
            payloadBytes: Buffer.byteLength(JSON.stringify(payload)),
            payload,
          }
          cloudSaves.set(key, record)
          sendJson(200, record)
          return
        }
        if (request.method === 'GET') {
          sendJson(200, cloudSaves.get(key) ?? {
            id: `browser-test-${key}`, playerId, slot, version: 0,
            deviceId: 'browser-test-device', updatedAt: '2026-12-27T00:00:00.000Z',
            payloadSha256: '0'.repeat(64), payloadBytes: 0, payload: null,
          })
          return
        }
        if (request.method === 'DELETE') {
          cloudSaves.delete(key)
          response.writeHead(204).end()
          return
        }
      }
      if (segments[0] === 'api' && segments[1] === 'leaderboards'
        && segments.length === 5 && segments[4] === 'scores' && request.method === 'POST') {
        const chunks = []
        for await (const chunk of request) chunks.push(Buffer.from(chunk))
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        sendJson(200, {
          season: segments[2], board: segments[3], playerId: input.playerId ?? 'browser-test-player',
          verified: true, accepted: true, score: input.claimedScore ?? 0, bestScore: input.claimedScore ?? 0,
          previousBest: null, rank: 1, totalPlayers: 1, seed: input.seed ?? 0,
          resultHash: input.clientResultHash ?? 'browser-test-result', protocol: input.protocol ?? 'apc-minimal-replay-v1',
          rulesVersion: input.rulesVersion ?? 'v4-minimal-1', week: 0,
        })
        return
      }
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

function watchErrors(page) {
  const errors = []
  const failedResponses = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`) })
  return {
    assertClean() {
      // 先输出 URL，避免浏览器的通用 404 console 文案掩盖真正失败的资源。
      assert.deepEqual(failedResponses, [])
      assert.deepEqual(errors, [])
    },
  }
}

const cashButton = (page) => page.getByRole('button', { name: '看公司现金' })
const weekButton = (page) => page.getByRole('button', { name: '看本周经营' })
const hudNumber = (text) => text.replace(/\s+/g, '')

// 开工首帧会挂两层引导：竖屏建议（竖屏视口才出现）和命名引导（一局只问一次）。
// 两者都是真弹层，不关掉会拦住后续点击；统一在这里等一小段窗口并依次关掉。
async function settleEntry(page) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const portrait = page.getByRole('dialog', { name: '画面方向建议' })
    if (await portrait.count() > 0) { await portrait.getByRole('button', { name: '仍要竖屏玩' }).click(); continue }
    const skip = page.getByRole('button', { name: '以后再说', exact: true })
    if (await skip.count() > 0) { await skip.click(); continue }
    /* 开局教程是真弹层，不关会拦住后面的 HUD 和菜单；契约用例不验收教程流程。 */
    const skipTutorial = page.getByRole('button', { name: '跳过教程', exact: true })
    if (await skipTutorial.count() > 0) { await skipTutorial.click(); continue }
    await page.waitForTimeout(100)
  }
}

// 标题页 → 开始经营 → 办公室。
async function openGame(page) {
  // 开局种子改成随机，界面数值随局面变；契约用例要固定局面，走 URL 指定种子。
  await page.goto(`${baseUrl}/?seed=20261127`)
  await page.getByRole('main', { name: '标题页' }).waitFor()
  await page.getByRole('button', { name: '开始经营', exact: true }).click()
  await cashButton(page).waitFor()
  await settleEntry(page)
  await cashButton(page).filter({ hasText: '¥10,600,000' }).waitFor()
}

async function openWorkspace(page, name) {
  /* 作品不在顶栏：从底部作品条进「本作」，再接制作班底 / 制作 / 本作账目。 */
  if (name === '作品') {
    await page.getByLabel('看在做几部片').getByRole('button').first().click()
    await page.getByRole('dialog', { name: '本作' }).waitFor()
    return
  }
  await page.getByRole('navigation', { name: '切换工作区' }).getByRole('button', { name, exact: true }).click()
  await page.getByRole('dialog', { name }).waitFor()
}

async function closeDetail(page) {
  await page.getByRole('button', { name: '关掉详情' }).click()
}

const noOverflow = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

test('标题页是唯一入口：读档明确置灰，开始经营后才加载真实 v4 WASM', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const watcher = watchErrors(page)
    const wasmResponse = page.waitForResponse((response) => response.url().endsWith('/wasm/v4.wasm'))
    await page.goto(`${baseUrl}/?seed=20261127`)
    await page.getByRole('main', { name: '标题页' }).waitFor()
    assert.equal(await page.getByRole('button', { name: '读取本地存档', exact: true }).isDisabled(), true)
    assert.equal(await page.getByRole('navigation', { name: '切换工作区' }).count(), 0)
    await page.screenshot({ path: resolve(screenshots, 'start-desktop.png'), fullPage: true, animations: 'disabled' })
    await page.getByRole('button', { name: '开始经营', exact: true }).click()
    const response = await wasmResponse
    assert.match(response.headers()['content-type'], /application\/wasm/)
    assert.deepEqual([...((await response.body()).subarray(0, 4))], [0, 97, 115, 109])
    await cashButton(page).filter({ hasText: '¥10,600,000' }).waitFor()
    await settleEntry(page)
    assert.match(hudNumber(await weekButton(page).innerText()), /0\/520/)
    await page.screenshot({ path: resolve(screenshots, 'office-desktop.png'), fullPage: true, animations: 'disabled' })
    watcher.assertClean()
  } finally { await context.close() }
})

test('轻松开始：推荐企划可一键采用，教程随真实选择推进', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const watcher = watchErrors(page)
    await page.goto(`${baseUrl}/?seed=20261127`)
    await page.getByRole('main', { name: '标题页' }).waitFor()
    await page.getByRole('button', { name: '开始经营', exact: true }).click()
    await cashButton(page).waitFor()
    /* 只关竖屏建议与起名，保留教程——本用例验收的正是教程这条线。 */
    const portrait = page.getByRole('dialog', { name: '画面方向建议' })
    if (await portrait.count() > 0) await portrait.getByRole('button', { name: '仍要竖屏玩' }).click()
    const later = page.getByRole('button', { name: '以后再说', exact: true })
    if (await later.count() > 0) await later.click()

    const coach = page.getByRole('region', { name: '开局教程' })
    await coach.waitFor()
    await coach.getByRole('button', { name: '下一步', exact: true }).click()
    await coach.getByRole('button', { name: '下一步', exact: true }).click()
    await page.getByRole('navigation', { name: '切换工作区' }).getByRole('button', { name: '业务', exact: true }).click()

    /* 进入企划页后应出现推荐企划；采用后教程进入承接方式。 */
    await coach.getByText(/^推荐企划：/).waitFor()
    await coach.getByRole('button', { name: '采用这个安排', exact: true }).click()
    await coach.getByText('选承接方式再立项').waitFor()
    await page.screenshot({ path: resolve(screenshots, 'tutorial-offer-recommend.png'), fullPage: true, animations: 'disabled' })
    watcher.assertClean()
  } finally { await context.close() }
})

test('自主经营：引导开关关掉气泡、切回后回到原步', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const watcher = watchErrors(page)
    await page.goto(`${baseUrl}/?seed=20261127`)
    await page.getByRole('main', { name: '标题页' }).waitFor()
    await page.getByRole('button', { name: '开始经营', exact: true }).click()
    await cashButton(page).waitFor()
    const portrait = page.getByRole('dialog', { name: '画面方向建议' })
    if (await portrait.count() > 0) await portrait.getByRole('button', { name: '仍要竖屏玩' }).click()
    const later = page.getByRole('button', { name: '以后再说', exact: true })
    if (await later.count() > 0) await later.click()

    const coach = page.getByRole('region', { name: '开局教程' })
    await coach.waitFor()
    const title = await coach.getByRole('heading', { level: 3 }).innerText()

    await page.getByRole('button', { name: '打开菜单' }).click()
    const menu = page.getByRole('dialog', { name: '设置' })
    await menu.getByRole('button', { name: '开局引导 轻松开始', exact: true }).click()
    await coach.waitFor({ state: 'detached' })
    await menu.getByRole('button', { name: '开局引导 自主经营', exact: true }).click()
    await coach.getByRole('heading', { level: 3 }).waitFor()
    assert.equal(await coach.getByRole('heading', { level: 3 }).innerText(), title)
    watcher.assertClean()
  } finally { await context.close() }
})

test('四个工作区各自开合，切换不推进周次且无资源错误', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const watcher = watchErrors(page)
    await openGame(page)
    for (const name of ['公司', '人事', '本周', '业务']) {
      await openWorkspace(page, name)
      const dialog = page.getByRole('dialog', { name })
      await dialog.getByRole('heading', { name, level: 2, exact: true }).waitFor()
      assert.match(hudNumber(await weekButton(page).innerText()), /0\/520/)
      await closeDetail(page)
      assert.equal(await dialog.count(), 0)
    }
    await page.screenshot({ path: resolve(screenshots, 'workspaces-desktop.png'), fullPage: true, animations: 'disabled' })
    watcher.assertClean()
  } finally { await context.close() }
})

test('业务按住并接下企划后进入在制，本周推进一周提交核心状态', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const watcher = watchErrors(page)
    await openGame(page)
    await openWorkspace(page, '业务')
    await page.getByRole('button', { name: '锁定企划' }).click()
    await cashButton(page).filter({ hasText: '¥1,250,000' }).waitFor()
    await page.getByRole('button', { name: '开始制作' }).click()
    /* #282：接片先定监督，确认后核心才立项并结算。 */
    const pick = page.getByRole('dialog', { name: '接企划' })
    await pick.waitFor()
    await pick.getByRole('button', { name: '接下并开工' }).click()
    await cashButton(page).filter({ hasText: '¥171,250,000' }).waitFor()
    await closeDetail(page)

    await openWorkspace(page, '作品')
    await page.getByRole('dialog', { name: '本作' }).getByRole('region', { name: '星海邮差' }).waitFor()
    await closeDetail(page)

    await openWorkspace(page, '本周')
    await page.getByRole('button', { name: '推进本周', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="hud-week"]')?.textContent?.includes('1 / 520')
      || /1\s*\/\s*520/.test(document.body.innerText))
    await cashButton(page).filter({ hasText: '¥170,812,800' }).waitFor()
    assert.match(hudNumber(await weekButton(page).innerText()), /1\/520/)
    await page.screenshot({ path: resolve(screenshots, 'week-desktop.png'), fullPage: true, animations: 'disabled' })
    watcher.assertClean()
  } finally { await context.close() }
})

test('菜单存档写进本机，回标题后读档接回同一周', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const watcher = watchErrors(page)
    await openGame(page)
    await openWorkspace(page, '本周')
    await page.getByRole('button', { name: '推进本周', exact: true }).click()
    await page.waitForFunction(() => /1\s*\/\s*520/.test(document.body.innerText))
    const cash = (await cashButton(page).innerText()).match(/¥[\d,]+/)?.[0]
    assert.ok(cash)
    await closeDetail(page)

    await page.getByRole('button', { name: '打开菜单' }).click()
    const menu = page.getByRole('dialog', { name: '设置' })
    await menu.waitFor()
    await menu.getByRole('button', { name: '保存进度', exact: true }).click()
    await menu.getByText('已经存到这台设备。').waitFor()
    await menu.getByRole('button', { name: '回到标题' }).click()

    await page.getByRole('main', { name: '标题页' }).waitFor()
    await page.getByText('本机存档 · 第 1 周').waitFor()
    await page.getByRole('button', { name: '读取本地存档', exact: true }).click()
    await cashButton(page).filter({ hasText: cash }).waitFor()
    assert.match(hudNumber(await weekButton(page).innerText()), /1\/520/)
    await settleEntry(page)
    await page.screenshot({ path: resolve(screenshots, 'save-load.png'), fullPage: true, animations: 'disabled' })
    watcher.assertClean()
  } finally { await context.close() }
})

test('v4 WASM 加载失败不给假界面，恢复资源后重载可真实初始化', async () => {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    const pattern = '**/wasm/v4.mjs*'
    await page.route(pattern, (route) => route.abort('failed'))
    await page.goto(baseUrl)
    await page.getByRole('button', { name: '开始经营', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: '工作室没能开起来' }).waitFor()
    assert.equal(await page.getByRole('navigation', { name: '切换工作区' }).count(), 0)
    await page.unroute(pattern)
    await page.reload()
    await page.getByRole('button', { name: '开始经营', exact: true }).click()
    await cashButton(page).filter({ hasText: '¥10,600,000' }).waitFor()
    await settleEntry(page)
    await page.getByRole('navigation', { name: '切换工作区' }).waitFor()
  } finally { await context.close() }
})

for (const width of [375, 1024]) {
  test(`${width}px 标题页、办公室与四个工作区无横向溢出`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' })
    try {
      const page = await context.newPage()
      await page.goto(baseUrl)
      await page.getByRole('main', { name: '标题页' }).waitFor()
      await noOverflow(page)
      await page.screenshot({ path: resolve(screenshots, `start-${width}.png`), fullPage: true, animations: 'disabled' })
      await openGame(page)
      await noOverflow(page)
      await page.getByRole('button', { name: '打开菜单' }).click()
      await page.getByRole('dialog', { name: '设置' }).waitFor()
      await noOverflow(page)
      await page.getByRole('button', { name: '关掉菜单' }).click()
      for (const name of ['公司', '人事', '本周', '业务']) {
        await openWorkspace(page, name)
        await noOverflow(page)
        await closeDetail(page)
      }
      await page.screenshot({ path: resolve(screenshots, `office-${width}.png`), fullPage: true, animations: 'disabled' })
    } finally { await context.close() }
  })
}
