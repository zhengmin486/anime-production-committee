/* 数字与单位的统一写法，避免同一个界面里既出现「W12」又出现「第 12 周」。 */

export const money = (value: number) => `¥${Math.abs(Math.trunc(value)).toLocaleString('zh-CN')}`

export const signedMoney = (value: number) => `${value > 0 ? '+' : value < 0 ? '-' : '±'}${money(value)}`

export const amount = (value: number) => `${value < 0 ? '-' : ''}${money(value)}`

export const wan = (value: number) => {
  const abs = Math.abs(value)
  if (abs < 10_000) return money(value)
  const scaled = abs / 10_000
  const text = scaled >= 100 ? String(Math.round(scaled)) : scaled.toFixed(1).replace(/\.0$/, '')
  return `${value < 0 ? '-' : ''}${text} 万`
}

export const week = (value: number | null | undefined) => value === null || value === undefined ? '未定' : `第 ${value} 周`

export const weekChip = (value: number) => `${value} 周`

export const percent = (value: number) => `${Math.round(value)}%`

export const points = (done: number, total: number) => `${done} / ${total}`

export const riskLevel = (value: string): 'low' | 'medium' | 'high' =>
  /高|重大|high/i.test(value) ? 'high' : /中|medium/i.test(value) ? 'medium' : 'low'

export const signedPoint = (value: number) => `${value > 0 ? '+' : value < 0 ? '-' : '±'}${Math.abs(value)}`

/* 经验阈值以 10 为单位存储，界面只露出一位小数 */
export const experience = (value: number) => (value / 10).toFixed(1).replace(/\.0$/, '')

export const thousandRate = (permille: number) => `${permille / 10}%`

/* 文案里的 {占位} 统一在这里填，组件与数据层不再各自拼句子 */
export const fmt = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder))
