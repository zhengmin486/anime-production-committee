import { describe, expect, it } from 'vitest'

import { describeLoadError, isRetryableLoadError, loadWithRetry } from './loadRetry'

describe('规则核心载入重试', () => {
  it('暂态下载失败会自动重试，成功后返回结果', async () => {
    let calls = 0
    const result = await loadWithRetry(async () => {
      calls += 1
      if (calls < 3) throw new Error('Failed to fetch dynamically imported module')
      return 'ready'
    }, 3, () => 0)
    expect(result).toBe('ready')
    expect(calls).toBe(3)
  })

  it('确定性失败不重试', async () => {
    let calls = 0
    await expect(loadWithRetry(async () => {
      calls += 1
      throw new Error('缺少 validate_state 导出')
    }, 3, () => 0)).rejects.toThrow('缺少 validate_state 导出')
    expect(calls).toBe(1)
  })

  it('重试用尽后抛出最后一次错误', async () => {
    let calls = 0
    await expect(loadWithRetry(async () => {
      calls += 1
      throw new Error('NetworkError when attempting to fetch resource')
    }, 3, () => 0)).rejects.toThrow('NetworkError')
    expect(calls).toBe(3)
  })

  it('错误信息按原因分级，不把内部导出名直接抛给玩家', () => {
    expect(describeLoadError(new Error('Failed to fetch'))).toContain('下载中断')
    expect(describeLoadError(new Error('requires Chrome v90'))).toContain('浏览器版本过低')
    expect(describeLoadError(new Error('缺少 hash_state 导出'))).toContain('规则核心不完整')
    expect(describeLoadError(new Error('boom'))).toContain('boom')
  })

  it('只把网络与模块拉取类错误视为可重试', () => {
    expect(isRetryableLoadError(new Error('Failed to fetch'))).toBe(true)
    expect(isRetryableLoadError(new Error('Importing a module script failed'))).toBe(true)
    expect(isRetryableLoadError(new Error('缺少 hash_state 导出'))).toBe(false)
    expect(isRetryableLoadError(new Error('INVALID_STATE'))).toBe(false)
  })
})
