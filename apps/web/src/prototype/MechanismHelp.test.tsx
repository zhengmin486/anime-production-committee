import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { shell } from '../copy'
import { MechanismHelp } from './MechanismHelp'

describe('规则速查', () => {
  it('每个主题先给一句话，细节收在默认折叠里', () => {
    const { container } = render(<MechanismHelp />)
    const items = container.querySelectorAll('details.help-item')
    expect(items).toHaveLength(shell.help.items.length)
    for (const item of shell.help.items) {
      expect(screen.getByText(item.title)).toBeVisible()
      expect(screen.getByText(item.brief)).toBeVisible()
      expect(screen.getByText(item.detail)).toBeInTheDocument()
    }
    expect(Array.from(items).every((item) => !item.hasAttribute('open'))).toBe(true)
  })

  it('五个主题覆盖审查点名的机制，题目不重复', () => {
    const titles = shell.help.items.map((item) => item.title)
    expect(new Set(titles).size).toBe(titles.length)
    expect(titles).toEqual(['监督', '工作项流转', '制作方针', '外包', '财务'])
  })
})
