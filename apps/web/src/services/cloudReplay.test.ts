import { describe, expect, it } from 'vitest'
import {
  MINIMAL_REPLAY_PROTOCOL,
  MINIMAL_REPLAY_RULES_VERSION,
  canonicalJson,
  minimalReplay,
  operationsFromActions,
  sha256Hex,
} from './cloudReplay'

describe('客户端最小回放', () => {
  it('参考向量与服务端 Java 回放一致', () => {
    const actions = [
      'produce', 'train', 'produce', 'market', 'produce', 'rest',
      'produce', 'train', 'market', 'produce', 'rest', 'produce',
    ] as const
    const result = minimalReplay(42, operationsFromActions(actions))
    expect(result.score).toBe(2812)
    expect(result.week).toBe(12)
    expect(result.resultHash).toBe('64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b')
    expect(result.state.protocol).toBe(MINIMAL_REPLAY_PROTOCOL)
    expect(result.state.rules_version).toBe(MINIMAL_REPLAY_RULES_VERSION)
  })

  it('规范化 JSON 按 UTF-16 键序输出且紧凑无空白', () => {
    expect(canonicalJson({ week: 12, actions: ['produce'], protocol: 'apc' }))
      .toBe('{"actions":["produce"],"protocol":"apc","week":12}')
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('拒绝不足 12 周的操作序列', () => {
    expect(() => minimalReplay(42, operationsFromActions(['produce']))).toThrow('12 周')
  })
})