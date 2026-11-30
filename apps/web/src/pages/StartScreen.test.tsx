import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import StartScreen from './StartScreen'

it('shows the game start screen and enters the scene view', () => {
  render(<StartScreen />)
  expect(screen.getByRole('heading', { name: '动画制作委员会' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '开始创作' })).toHaveAttribute('href', '?view=prototype')
  expect(screen.getByText('V4 规则核心 · 单人经营')).toBeInTheDocument()
})
