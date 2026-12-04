import { amount, shell } from '../copy'
import type { V4WeekPreview } from '../types/weekPreview'

// 下周开销预览：只读核心算出来的刚性支出与付完余额，界面上不做第二种估算。
// 钱不够时不拦按钮——真正打回的那一步在核心，这里只提前把结果说明白。
export function WeekSpendPreview({ preview, compact = false }: { preview: V4WeekPreview | null; compact?: boolean }) {
  if (!preview) return null
  const { rigid_total: rigid, balance_after: balance, affordable, gap } = preview.finance
  return <dl className={`week-spend${compact ? ' is-compact' : ''}`} aria-label={shell.weekShow.previewAria}>
    <div><dt>{shell.weekShow.previewRigid}</dt><dd>{amount(rigid)}</dd></div>
    <div><dt>{shell.weekShow.previewBalance}</dt><dd className={affordable ? '' : 'cell-behind'}>{amount(balance)}</dd></div>
    {!affordable && <div><dt>{shell.weekShow.previewShort}</dt><dd className="cell-behind">{amount(gap)} · {shell.weekShow.previewBlocked}</dd></div>}
  </dl>
}
