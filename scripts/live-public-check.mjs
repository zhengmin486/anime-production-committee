// 直接访问线上站点的发布验证（issue #252）。
//
// 用法：LIVE_URL=https://example.com npm run check:live
// 可选：BROWSER_CHANNEL=chromium（默认）或 BROWSER_EXECUTABLE=/path/to/chrome
//
// 只检查页面错误、Console error、网络请求失败与入口资源是否成功，不做玩法断言。
import { resolve } from 'node:path'

import { assertClean, assertEntryServed, launchBrowser, openCheckedPage, requireLiveUrl, saveReport, summarize } from './lib/live-check.mjs'

const liveUrl = requireLiveUrl()
const outDir = resolve('build/live-public-check')
const cases = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true },
]

const browser = await launchBrowser()
const result = { url: liveUrl.href, checkedAt: new Date().toISOString(), cases: {} }
try {
  for (const entry of cases) {
    const { context, page, record } = await openCheckedPage(browser, liveUrl.href, entry)
    try {
      await page.screenshot({ path: resolve(outDir, `${entry.name}.png`), fullPage: true })
      assertEntryServed(record)
      assertClean(record, `${entry.name} ${liveUrl.href}`)
      result.cases[entry.name] = { ok: true, ...summarize(record) }
      console.log(`ok ${entry.name}: ${liveUrl.href}`)
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
await saveReport(outDir, 'result', result)
console.log(`live checks passed: ${liveUrl.href} -> ${outDir}`)
