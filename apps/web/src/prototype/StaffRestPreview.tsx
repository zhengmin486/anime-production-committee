import { fmt, shell } from '../copy'
import type { V4WeekPreview } from '../types/gameV4'

// 下周强制休养预览：只读核心 preview_next_week 的 staff_fatigue，界面不推算疲劳。
// 2026-12-04 zm 裁决（#63）：`status` / `forced_rest_weeks` 必须在主界面明确呈现——
// 只在员工卡片回显「已休养 N 周」属于事后信息，玩家在推进前看不到谁会进休养。
export function StaffRestPreview({ preview, compact = false }: { preview: V4WeekPreview | null; compact?: boolean }) {
  if (!preview) return null
  const resting = preview.staff_fatigue.filter((line) =>
    line.status === 'forced_rest' || line.forced_rest_weeks_next > 0)
  if (resting.length === 0) return null
  return <div className={`staff-rest-preview${compact ? ' is-compact' : ''}`}
    aria-label={shell.weekShow.restPreviewAria} data-testid="staff-rest-preview">
    <span className="staff-rest-lead">{fmt(shell.weekShow.restPreviewLead, { week: preview.next_week })}</span>
    <ul>{resting.map((line) => <li key={line.staff_id}>
      {line.staff_name}
      <small>{fmt(shell.weekShow.restPreviewWeeks, { weeks: line.forced_rest_weeks_next })}</small>
    </li>)}</ul>
    <p className="proto-inline-note">{shell.weekShow.restPreviewNote}</p>
  </div>
}
