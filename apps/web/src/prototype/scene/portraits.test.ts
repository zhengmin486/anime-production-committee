import { describe, expect, it } from 'vitest'
import { expressionSrc, portraitFor, type PortraitSpec } from './portraits'

describe('#369 立绘映射', () => {
  it('核心名册四人按 staff.id 稳定映射到各自立绘', () => {
    const expected: Record<string, string> = {
      staff_dir: '/assets/portraits/staff_dir.png',
      staff_ka: '/assets/portraits/staff_ka.png',
      staff_anim: '/assets/portraits/staff_anim.png',
      staff_post: '/assets/portraits/staff_post.png',
    }
    for (const [id, src] of Object.entries(expected)) {
      expect(portraitFor(id)?.src).toBe(src)
      // 同一 id 多次取结果一致：不随机漂移
      expect(portraitFor(id)?.src).toBe(portraitFor(id)?.src)
    }
  })

  it('未知员工没有专属立绘，返回 null 让调用方显示占位', () => {
    expect(portraitFor('staff_recruited_42')).toBeNull()
    expect(portraitFor('staff_kurokawa_rinta')).toBeNull()
    expect(portraitFor('')).toBeNull()
  })

  it('表情请求回落：未配置差分时一律用默认表情，不假装存在', () => {
    const spec: PortraitSpec = { src: '/assets/portraits/staff_dir.png' }
    expect(expressionSrc(spec, 'default')).toBe(spec.src)
    expect(expressionSrc(spec)).toBe(spec.src)
    const withDiff: PortraitSpec = { src: '/a.png', expressions: { default: '/b.png' } }
    expect(expressionSrc(withDiff, 'default')).toBe('/b.png')
  })
})
