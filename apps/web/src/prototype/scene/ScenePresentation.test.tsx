import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ScenePresentation } from './ScenePresentation'
import { OFFICE_BACKGROUND } from './SceneBackground'
import { OFFICE_SLOTS } from './CharacterLayer'

afterEach(cleanup)

const config = { background: OFFICE_BACKGROUND, slots: OFFICE_SLOTS }
const controls = { continue: '继续', skip: '跳过', history: '记录', closeHistory: '收起' }

describe('#369 办公室场景表现层', () => {
  it('默认渲染纯场景背景，不渲染常驻人物层与对话层', () => {
    const { container } = render(
      <ScenePresentation config={config} members={[]} sceneKey="office-0" />,
    )
    expect(container.querySelector('.scene-presentation-bg img')).toBeTruthy()
    expect(container.querySelector('.scene-character-layer')).toBeNull()
    expect(container.querySelector('.scene-dialogue')).toBeNull()
  })

  it('核心员工显示立绘，未知员工显示明确占位，不用别人的脸顶替', () => {
    const { container } = render(
      <ScenePresentation
        config={config}
        members={[
          { id: 'staff_dir', name: '陆知远' },
          { id: 'staff_recruited_42', name: '新同事' },
        ]}
        sceneKey="office-0"
        showCharacters={true}
      />,
    )
    const imgs = Array.from(container.querySelectorAll('.scene-portrait img')) as HTMLImageElement[]
    expect(imgs).toHaveLength(1)
    expect(imgs[0].getAttribute('src')).toBe('/assets/portraits/staff_dir.png')
    expect(container.querySelector('[data-portrait-missing="新同事"]')).toBeTruthy()
    expect(container.textContent).toContain('新同事')
  })

  it('立绘文件加载失败时回落到占位，不显示裂图、不阻塞', () => {
    const { container } = render(
      <ScenePresentation
        config={config}
        members={[{ id: 'staff_dir', name: '陆知远' }]}
        sceneKey="office-0"
        showCharacters={true}
      />,
    )
    const img = container.querySelector('.scene-portrait img') as HTMLImageElement
    expect(img).toBeTruthy()
    // 触发加载失败
    act(() => { img.dispatchEvent(new Event('error')) })
    expect(container.querySelector('.scene-portrait img')).toBeNull()
    expect(container.querySelector('[data-portrait-missing="陆知远"]')).toBeTruthy()
  })

  it('天气氛围：背景层带 data-weather，三种天气都能渲染', () => {
    for (const weather of ['day', 'overcast', 'rain'] as const) {
      const { container, unmount } = render(
        <ScenePresentation config={config} members={[]} sceneKey="office-0" weather={weather} />,
      )
      expect(container.querySelector('.scene-presentation-bg')?.getAttribute('data-weather')).toBe(weather)
      unmount()
    }
  })

  it('纯场景模式：关闭人物层后只显示背景，立绘与占位都不渲染', () => {
    const { container } = render(
      <ScenePresentation
        config={config}
        members={[{ id: 'staff_dir', name: '陆知远' }, { id: 'staff_recruited_42', name: '新同事' }]}
        sceneKey="office-0"
        showCharacters={false}
      />,
    )
    expect(container.querySelector('.scene-presentation-bg img')).toBeTruthy()
    expect(container.querySelector('.scene-character-layer')).toBeNull()
    expect(container.querySelector('.scene-portrait')).toBeNull()
    expect(container.querySelector('[data-portrait-missing]')).toBeNull()
  })

  it('人物数量超过站位时不溢出', () => {
    const { container } = render(
      <ScenePresentation
        config={config}
        members={Array.from({ length: OFFICE_SLOTS.length + 3 }, (_, i) => ({ id: `s${i}`, name: `人${i}` }))}
        sceneKey="office-0"
        showCharacters={true}
      />,
    )
    expect(container.querySelectorAll('.scene-character-slot')).toHaveLength(OFFICE_SLOTS.length)
  })

  it('对话可选：提供时显示文本并可跳过，不提供时正常经营画面', () => {
    const { container, rerender } = render(
      <ScenePresentation config={config} members={[]} sceneKey="office-0" />,
    )
    expect(container.querySelector('.scene-dialogue')).toBeNull()
    rerender(
      <ScenePresentation
        config={config}
        members={[]}
        sceneKey="office-0"
        dialogue={[{ speakerId: 'staff_dir', speakerName: '陆知远', text: '本周的分工确定了。' }]}
        dialogueControls={controls}
      />,
    )
    expect(screen.getByRole('button', { name: '跳过' })).toBeTruthy()
  })
})
