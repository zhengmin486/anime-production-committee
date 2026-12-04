// 规则核心载入的容错公共逻辑（issue #252，提取自旧分支 f2ccb1c）。
//
// 只处理「暂态下载失败」：网络中断、模块脚本拉取失败等可以重试；
// 版本过低、导出缺失这类确定性问题不重试，只把原因说清楚。

const RETRYABLE = /Failed to fetch|failed to fetch|dynamically imported module|NetworkError|Importing a module script failed|Load failed|net::ERR_/i
const OUTDATED_BROWSER = /requires (?:Chrome|Firefox|Safari) v/i
const MISSING_EXPORT = /缺少 .* 导出/

export function isRetryableLoadError(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : String(cause ?? '')
  return RETRYABLE.test(message)
}

export function describeLoadError(cause: unknown, fallback = 'WASM 模块未能初始化。'): string {
  const message = cause instanceof Error ? cause.message : String(cause ?? '')
  if (OUTDATED_BROWSER.test(message)) return '当前浏览器版本过低，请使用 Chrome、Edge 85+ 或 Safari 15+ 重新打开。'
  if (MISSING_EXPORT.test(message)) return `规则核心不完整：${message}`
  if (RETRYABLE.test(message)) return '规则核心文件下载中断，请检查网络后重试。'
  return `规则核心加载失败：${message || fallback}`
}

export async function loadWithRetry<T>(load: (attempt: number) => Promise<T>, attempts = 3, wait: (attempt: number) => number = (attempt) => 300 * (attempt + 1)): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await load(attempt)
    } catch (cause) {
      lastError = cause
      if (!isRetryableLoadError(cause) || attempt === attempts - 1) break
      await new Promise((resolve) => setTimeout(resolve, wait(attempt)))
    }
  }
  throw lastError
}
