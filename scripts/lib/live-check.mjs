// 线上发布验证的公共流程（issue #252）。
//
// 只做三件事：打开页面、收集浏览器错误、把结果写到 build/。
// 不绑定具体页面结构，也不写死构建哈希资源名；资源是否可用从实际请求响应判断。
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { chromium } from 'playwright-core'

export function requireLiveUrl() {
  const value = process.env.LIVE_URL
  if (!value) {
    console.error('缺少 LIVE_URL。示例：LIVE_URL=https://example.com npm run check:live')
    process.exit(1)
  }
  let url
  try {
    url = new URL(value)
  } catch {
    console.error(`LIVE_URL 不是合法地址：${value}`)
    process.exit(1)
  }
  if (!/^https?:$/.test(url.protocol)) {
    console.error(`LIVE_URL 只支持 http/https：${value}`)
    process.exit(1)
  }
  return url
}

/* 浏览器通过环境变量配置：BROWSER_EXECUTABLE 优先，其次 BROWSER_CHANNEL（默认 chromium）。
   不写死 Edge，也不要求本机装过某个特定通道。 */
export function launchBrowser() {
  const options = { headless: true }
  if (process.env.BROWSER_EXECUTABLE) options.executablePath = process.env.BROWSER_EXECUTABLE
  else options.channel = process.env.BROWSER_CHANNEL || 'chromium'
  return chromium.launch(options)
}

const IGNORED_REQUEST = /favicon\.ico$/i

export async function openCheckedPage(browser, baseUrl, { path = '/', viewport = { width: 1440, height: 900 }, isMobile = false } = {}) {
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(120_000)
  const record = { pageErrors: [], consoleErrors: [], requestFailures: [], badResponses: [], responses: [] }

  page.on('pageerror', (error) => record.pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const from = message.location()?.url ?? ''
    if (IGNORED_REQUEST.test(from)) return
    record.consoleErrors.push(message.text())
  })
  page.on('requestfailed', (request) => {
    if (IGNORED_REQUEST.test(request.url())) return
    record.requestFailures.push({ url: request.url(), reason: request.failure()?.errorText ?? 'unknown' })
  })
  page.on('response', (response) => {
    const url = new URL(response.url())
    record.responses.push({ url: response.url(), status: response.status(), contentType: response.headers()['content-type'] ?? '' })
    if (IGNORED_REQUEST.test(url.pathname)) return
    if (url.origin === new URL(baseUrl).origin && response.status() >= 400) {
      record.badResponses.push({ url: response.url(), status: response.status() })
    }
  })

  await page.goto(new URL(path, baseUrl).href)
  await page.waitForLoadState('domcontentloaded')
  /* 应用根节点是稳定入口；等不到也不在这里判死，交给下面的错误汇总。 */
  await page.locator('#root').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
  return { context, page, record }
}

export function summarize(record) {
  return {
    pageErrors: record.pageErrors,
    consoleErrors: record.consoleErrors,
    requestFailures: record.requestFailures,
    badResponses: record.badResponses,
    responses: record.responses.length,
  }
}

export function assertClean(record, label) {
  const problems = record.pageErrors.length + record.consoleErrors.length + record.requestFailures.length + record.badResponses.length
  if (problems === 0) return
  const lines = [`${label}: 发现 ${problems} 个问题`]
  for (const error of record.pageErrors) lines.push(`  pageerror: ${error}`)
  for (const error of record.consoleErrors) lines.push(`  console: ${error}`)
  for (const failure of record.requestFailures) lines.push(`  requestfailed: ${failure.url} (${failure.reason})`)
  for (const response of record.badResponses) lines.push(`  http ${response.status}: ${response.url}`)
  throw new Error(lines.join('\n'))
}

/* 页面入口与脚本必须真实返回成功；用于确认不是空壳或代理错误页。 */
export function assertEntryServed(record) {
  const scripts = record.responses.filter((item) => /javascript|ecmascript/.test(item.contentType))
  if (scripts.length === 0) throw new Error('没有任何脚本资源成功加载，页面可能只是静态空壳')
  if (!scripts.some((item) => item.status === 200)) throw new Error('脚本资源没有 200 响应')
}

export async function saveReport(dir, name, payload) {
  const target = resolve(dir)
  await mkdir(target, { recursive: true })
  await writeFile(resolve(target, `${name}.json`), `${JSON.stringify(payload, null, 2)}\n`)
  return target
}
