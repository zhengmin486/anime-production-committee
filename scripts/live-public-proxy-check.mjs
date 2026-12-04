// 经本地代理访问线上站点的发布验证（issue #252）。
//
// 用法：LIVE_URL=https://example.com npm run check:live:proxy
// 可选：BROWSER_CHANNEL=chromium（默认）或 BROWSER_EXECUTABLE=/path/to/chrome
//
// 代理只转发到 LIVE_URL 的固定 origin，不做通用代理；浏览器启动或检查失败时也会关闭代理。
import { createServer } from 'node:http'
import { resolve } from 'node:path'

import { assertClean, assertEntryServed, launchBrowser, openCheckedPage, requireLiveUrl, saveReport, summarize } from './lib/live-check.mjs'

const liveUrl = requireLiveUrl()
const origin = liveUrl.origin
const outDir = resolve('build/live-public-proxy-check')
const served = []

const server = createServer(async (request, response) => {
  try {
    /* 固定目标 origin：只拼接路径与查询串，避免代理被当成任意转发器。 */
    const target = new URL(request.url ?? '/', origin)
    if (target.origin !== origin) throw new Error(`拒绝转发到 ${target.origin}`)
    const upstream = await fetch(target, {
      headers: { accept: request.headers.accept || '*/*', 'user-agent': 'anime-production-committee-live-check/1.0' },
      cache: 'no-store',
    })
    const body = Buffer.from(await upstream.arrayBuffer())
    served.push({ pathname: target.pathname, status: upstream.status, contentType: upstream.headers.get('content-type') ?? '', bytes: body.length })
    response.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/octet-stream',
      'cache-control': 'no-store',
    })
    response.end(body)
  } catch (error) {
    served.push({ pathname: request.url ?? '/', status: 502, error: String(error?.message ?? error) })
    response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(`live proxy error: ${error?.message ?? error}`)
  }
})

await new Promise((done) => server.listen(0, '127.0.0.1', done))
const baseUrl = `http://127.0.0.1:${server.address().port}`

try {
  const browser = await launchBrowser()
  try {
    const result = { url: origin, proxy: baseUrl, checkedAt: new Date().toISOString(), cases: {} }
    const { context, page, record } = await openCheckedPage(browser, baseUrl, { viewport: { width: 1440, height: 900 } })
    try {
      await page.screenshot({ path: resolve(outDir, 'desktop.png'), fullPage: true })
      assertEntryServed(record)
      assertClean(record, `proxy ${origin}`)
      result.cases.desktop = { ok: true, ...summarize(record) }
      result.served = served
    } finally {
      await context.close()
    }
    await saveReport(outDir, 'result', result)
    console.log(`live proxy checks passed: ${origin} via ${baseUrl} -> ${outDir}`)
  } finally {
    await browser.close()
  }
} finally {
  await new Promise((done) => {
    server.close(done)
    server.closeAllConnections()
  })
}
