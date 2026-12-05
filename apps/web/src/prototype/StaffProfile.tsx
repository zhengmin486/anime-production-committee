import { ABILITIES } from './model'
import type { Allocation, PrototypeData, Staff } from './model'
import { abilityNames, amount, employmentNames, fmt, pick, roleNames, shortTalentNames } from '../copy'
import { shell } from '../copy'
import { Bar, Panel } from './bits'
import { castEntryFor } from './castManifest'
import { PixelIcon } from './PixelIcons'

// 员工素材排在最后：详情页这里只留一块纯色占位，等「8 职业 x 性别」的半身像到位后替换块内容即可。
// 场景里的 32x32 走动小人同样留空，两套图各自服务一个尺度，不做同一张脸。

function Portrait({ staff }: { staff: Staff }) {
  // 立绘与小人同源：同一条 cast 条目决定这两处，缺立绘的职业继续用色块占位。
  const portrait = castEntryFor(staff.id).portrait
  return <div className="staff-portrait" role="img" aria-label={fmt(shell.staffProfile.portraitAria, { name: staff.name })}>
    {portrait
      ? <img className="staff-portrait-art" src={portrait} alt="" width={128} height={160} />
      : <span className="staff-block"><PixelIcon name="person" size={32} /></span>}
    <p>{shell.staffProfile.portraitNote}</p>
  </div>
}

export function StaffProfile({ staff, data, allocation, onBack, backLabel = shell.staffProfile.back }: {
  staff: Staff
  data: PrototypeData
  allocation?: Allocation
  onBack: () => void
  backLabel?: string
}) {
  const titleOf = (workId: string | null) => workId
    ? data.projects.find((project) => project.id === workId)?.title ?? data.history.find((work) => work.id === workId)?.title ?? ''
    : ''
  const assignedTitle = titleOf(allocation?.projectId ?? null)
  const lastTitle = staff.lastParticipation ? titleOf(staff.lastParticipation.workId) : ''
  return <div className="proto-screen staff-profile">
    <div className="staff-profile-hero">
      <Portrait staff={staff} />
      <div className="staff-profile-identity">
        <button className="link-button staff-profile-back" onClick={onBack}><PixelIcon name="back" size={16} />{backLabel}</button>
        <p className="eyebrow">{shell.staffProfile.kicker}</p>
        <h2>{staff.name}</h2>
        <p className="staff-profile-role">{pick(roleNames, staff.role, staff.role)} · {pick(employmentNames, staff.employment)}</p>
        <dl className="staff-profile-facts">
          <div><dt>{shell.staffProfile.assignment}</dt><dd>{assignedTitle || shell.staffProfile.idle}</dd></div>
          <div><dt>{shell.staffProfile.lastWork}</dt><dd>{lastTitle ? `${lastTitle} · ${fmt(shell.transaction.weekChip, { week: staff.lastParticipation!.week })}` : shell.staffProfile.lastWorkNone}</dd></div>
          <div><dt>{shell.staffProfile.fatigue} / {shell.staffProfile.morale}</dt><dd>{staff.fatigue} / {staff.morale}</dd></div>
          <div><dt>{shell.staffProfile.pay}</dt><dd>{staff.employment === 'temporary' ? fmt(shell.staffProfile.payProject, { amount: amount(staff.projectFee) }) : fmt(shell.staffProfile.payWeekly, { amount: amount(staff.weeklySalary) })}</dd></div>
        </dl>
        <p className="staff-profile-status">{staff.statusNote}</p>
        <p className="staff-profile-flags">
          {staff.departureWarning && <span className="warn-tag">{shell.staffProfile.departure}</span>}
          {staff.temporaryContract && <span className="chip">{fmt(shell.staffProfile.temporaryUntil, { week: staff.temporaryContract.endWeek })}</span>}
          {staff.signingFee !== undefined && <span className="chip">{fmt(shell.staffProfile.signFee, { amount: amount(staff.signingFee) })}</span>}
        </p>
      </div>
    </div>

    <Panel eyebrow={shell.staffProfile.growth} title={shell.staffProfile.growth} note={shell.staffProfile.growthNote}>
      <div className="growth-grid">
        {ABILITIES.map((ability) => {
          const revealed = staff.revealedPotential?.[ability] ?? false
          const level = staff.abilities?.[ability] ?? 0
          return <div className="growth-cell" key={ability}>
            <strong>{pick(abilityNames, ability)}</strong>
            <span className="growth-layer"><i>{shell.staffProfile.ability}</i><b>{level}</b><Bar value={level} /></span>
            <span className="growth-layer"><i>{shell.staffProfile.experience}</i><b>{staff.experience?.[ability] ?? 0}</b></span>
            <span className="growth-layer"><i>{shell.staffProfile.potential}</i><b>{revealed ? staff.potential?.[ability] ?? 0 : shell.staffProfile.potentialHidden}</b></span>
          </div>
        })}
      </div>
      <p className="growth-talent"><span>{shell.staffProfile.talent}</span><strong>{pick(shortTalentNames, staff.talentType ?? null, shell.staffProfile.noTalent)}</strong></p>
    </Panel>

    <Panel eyebrow={shell.staffProfile.actions} title={shell.staffProfile.actions} note={shell.staffProfile.assignHint}>
      <p className="staff-profile-status">{staff.statusNote}</p>
    </Panel>
  </div>
}
