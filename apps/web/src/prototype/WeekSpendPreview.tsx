import { amount, shell } from '../copy'
import type { V4WeekPreview } from '../types/gameV4'

// 下周开销预览：只读核心 preview_next_week 给的现金投影，界面上不做第二种估算。
// 钱不够时不拦按钮——真正打回的那一步在核心，这里只提前把结果说明白。
export function WeekSpendPreview({ preview, compact = false }: { preview: V4WeekPreview | null; compact?: boolean }) {
  if (!preview) return null
  const { due_next_week: due, balance, sufficient, shortfall } = preview.cash
  return <dl className={`week-spend${compact ? ' is-compact' : ''}`} aria-label={shell.weekShow.previewAria}>
    <div><dt>{shell.weekShow.previewRigid}</dt><dd>{amount(due)}</dd></div>
    <div><dt>{shell.weekShow.previewBalance}</dt><dd className={sufficient ? '' : 'cell-behind'}>{amount(balance - due)}</dd></div>
    {!sufficient && <div><dt>{shell.weekShow.previewShort}</dt><dd className="cell-behind">{amount(shortfall)} · {shell.weekShow.previewBlocked}</dd></div>}
  </dl>
}
