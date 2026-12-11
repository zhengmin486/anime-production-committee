import { useEffect, useState } from 'react'
import { PixelIcon } from './PixelIcons'
import { abilityNames, amount, buttons, channelNames, effortNames, episodeStageNames, episodeStatusNames, fmt, ledgerNames, modeNames, narration, outsourceModeNames, outsourcePolicyNames, outsourceTaskStatusNames, panels, percent, pick, points, priorityNames, roleNames, rushNames, scaleNames, signedMoney, thousandRate, ui, workItemNames, workStateNames, workStateShortNames } from '../copy'
import { EPISODE_STAGES, itemsByStage } from './model'
import type { Episode, Project, PrototypeData } from './model'
import { Bar, FoldList, Panel, RiskTag, Stat } from './bits'
import type { V4GameState } from './v4Types'
import { packageEpisodeV4, setWorkPlanV4, signOutsourcingV4, workActionV4 } from '../services/gameV4'

export type WorkFocus = 'overview' | 'common' | 'episodes' | 'pipeline' | 'resources' | 'account'

export function WorkDetail({ project, data, state, busy, execute, onBack, focus, episodeIndex, onEpisodeChange }: {
  project: Project
  data: PrototypeData
  state: V4GameState
  busy: boolean
  execute: (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>
  onBack: () => void
  focus: WorkFocus
  episodeIndex: number
  onEpisodeChange: (index: number) => void
}) {
  const { company, staff, allocations, suppliers, outsourcing, ledger, receipts } = data
  /* 外包周结果回到合同行（#170 收尾）：进度列不再只有累计数，本周交付/延误直接标在对应外包件上。 */
  const weekResults = new Map((receipts.at(-1)?.outsourcingResults ?? []).map((entry) => [entry.id, entry]))
  const [expandedItems, setExpandedItems] = useState<string[]>([])
  const [confirmAbort, setConfirmAbort] = useState(false)
  const [outsourceItemId, setOutsourceItemId] = useState('')
  const [outsourceSupplierId, setOutsourceSupplierId] = useState('')
  const [outsourceAmount, setOutsourceAmount] = useState(1)
  const [outsourceMode, setOutsourceMode] = useState<'normal' | 'emergency'>('normal')
  const [packageEpisodeId, setPackageEpisodeId] = useState('')
  const [packageSupplierIds, setPackageSupplierIds] = useState<string[]>([])
  const episode: Episode = project.episodes.find((item) => item.index === episodeIndex) ?? project.episodes[0]
  const allItems = [...project.commonItems, ...project.episodes.flatMap((item) => item.workItems)]
  const itemOf = (key: string) => allItems.find((item) => item.key === key)
  const people = staff.filter((person) => allocations.find((item) => item.staffId === person.id)?.projectId === project.id)
  const tasks = outsourcing.filter((task) => task.projectId === project.id)
  const entries = ledger.filter((entry) => entry.projectId === project.id)
  const weeksLeft = project.deadlineWeek - company.week
  const coreProject = state.works.find((work) => work.id === project.id)!
  const coreItems = [...coreProject.common.items, ...coreProject.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
  // 外包准入照核心的 sign_outsourcing：可外包、非门槛、没做完、上游已到交付门槛。
  // 界面先筛一遍，让列出来的项基本都能被核心接受；核心校验仍是最终权威。
  const outsourceItems = coreItems.filter((item) => {
    if (!item.outsourceable || item.is_gate || item.work_done >= item.work_total) return false
    return item.deps.every((id) => {
      const dependency = coreItems.find((entry) => entry.id === id)
      return dependency !== undefined && BigInt(dependency.work_done) * 1000n >= BigInt(dependency.deliver_at) * BigInt(dependency.work_total)
    })
  })
  const outsourceItem = outsourceItems.find((item) => item.id === outsourceItemId) ?? outsourceItems[0]
  /* 供应商要还留着周产能：签约时正常与加急共用同一份额度。 */
  const activeContracts = state.contracts.filter((contract) => contract.status === 'active')
  const supplierRoom = (supplierId: string) => {
    const supplier = state.suppliers.find((entry) => entry.id === supplierId)
    if (!supplier) return 0
    const reserved = activeContracts.filter((contract) => contract.supplier_id === supplierId)
      .reduce((sum, contract) => sum + contract.weekly_cap, 0)
    return supplier.capacity_per_week - reserved
  }
  const outsourceSuppliers = state.suppliers.filter((supplier) => supplier.unlocked_week <= company.week
    && supplier.specialties.includes(outsourceItem?.ability ?? 'planning') && supplierRoom(supplier.id) > 0)
  const outsourceSupplier = outsourceSuppliers.find((supplier) => supplier.id === outsourceSupplierId) ?? outsourceSuppliers[0]
  /* 剩余工作量要扣掉已经在跑的外包合同，否则会重复承诺同一段活。 */
  /* 有可外包的活、但都卡在上游：这是开局最常见的情况，别笼统说成「没有活」。 */
  const waitingOnUpstream = outsourceItems.length === 0
    && coreItems.some((item) => item.outsourceable && !item.is_gate && item.work_done < item.work_total)
  const outsourceRemaining = outsourceItem
    ? outsourceItem.work_total - outsourceItem.work_done - activeContracts
        .filter((contract) => contract.item_id === outsourceItem.id)
        .reduce((sum, contract) => sum + (contract.work_total - contract.work_done), 0)
    : 0
  /* 整话打包：勾选的外包商合起来覆盖这一话工种即可，每家都要有 40 点以上的可用档期。 */
  const packageEpisode = coreProject.episodes.find((item) => item.id === packageEpisodeId) ?? coreProject.episodes[0]
  const packageAbilities = packageEpisode ? [...new Set(packageEpisode.stages.flatMap((stage) => stage.items)
    .filter((item) => item.outsourceable && !item.is_gate).map((item) => item.ability))] : []
  const packageSuppliers = state.suppliers.filter((supplier) => supplier.unlocked_week <= company.week
    && supplier.capacity_per_week >= 40 && supplierRoom(supplier.id) >= 40
    && supplier.specialties.some((ability) => packageAbilities.includes(ability)))
  const packageChosen = packageSuppliers.filter((supplier) => packageSupplierIds.includes(supplier.id))
  const packageCovered = packageAbilities.length > 0
    && packageAbilities.every((ability) => packageChosen.some((supplier) => supplier.specialties.includes(ability)))
  const deliverable = [...coreProject.common.items, ...coreProject.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))].filter((item) => item.is_gate).every((item) => BigInt(item.work_done) * 1000n >= BigInt(item.deliver_at) * BigInt(item.work_total))
  const gateItems = episode.workItems.filter((item) => item.isGate)

  useEffect(() => {
    setOutsourceItemId('')
    setOutsourceSupplierId('')
    setOutsourceAmount(1)
    setOutsourceMode('normal')
    setPackageEpisodeId('')
    setPackageSupplierIds([])
  }, [project.id])

  useEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-work-focus="${focus}"]`)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start' })
  }, [focus, project.id])

  const toggleItem = (key: string) => setExpandedItems((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])

  return <div className="proto-screen">
    {focus === 'overview' && <section className="proto-focus-target" data-work-focus="overview" tabIndex={-1} aria-label={`${project.title} ${panels.workOverview.kicker}`}>
      <Panel eyebrow={`${pick(scaleNames, project.scale)} · ${pick(modeNames, project.mode)} · ${panels.workOverview.kicker}`} title={project.title}
        marks={project.marks}
        aside={<button className="text-button" onClick={onBack}><PixelIcon name="back" size={16} />{buttons.back}</button>}
        note={fmt(panels.workOverview.timeline, { start: project.startWeek, deadline: project.deadlineWeek, left: weeksLeft, count: project.episodeCount })}>
        <dl className="proto-stats">
          <Stat strong label={panels.workOverview.fields.completion} value={percent(project.completion)} hint={fmt(panels.workOverview.completionHint, { done: project.work.done, total: project.work.total })} />
          <Stat label={panels.workOverview.fields.episodes} value={fmt(panels.workOverview.episodesValue, { count: project.episodeCount })} hint={panels.workOverview.hints.episodes} />
          <Stat label={panels.workOverview.fields.common} value={fmt(panels.workOverview.commonValue, { done: project.commonWork.done, total: project.commonWork.total })} hint={panels.workOverview.hints.common} />
          <Stat label={panels.workOverview.fields.quality} value={fmt(panels.workOverview.qualityValue, { quality: project.quality, potential: project.commercialPotential })} hint={panels.workOverview.hints.quality} />
        </dl>
        <Bar value={project.completion} tone="lead" />
        <div className="closing-actions"><button className="button primary" disabled={busy || !deliverable || coreProject.status !== 'producing' || state.company.status !== 'running'} onClick={() => execute(() => workActionV4('deliver_work', state, project.id))}>{busy ? panels.workOverview.busy : buttons.deliverAll}</button><span>{deliverable ? panels.workOverview.deliverReady : panels.workOverview.deliverBlocked}</span></div>
        {project.mode === 'committee' && <div className="closing-actions"><button className="button secondary" disabled={busy || !!coreProject.tv_service || state.company.status !== 'running'} onClick={() => execute(() => workActionV4('buy_tv_service', state, project.id))}>{panels.workOverview.tvAction}</button><button className="button secondary" disabled={busy || !!coreProject.extension.used || state.company.status !== 'running'} onClick={() => execute(() => workActionV4('request_extension', state, project.id))}>{panels.workOverview.extensionAction}</button></div>}
        <div className="closing-actions"><button className="button secondary" disabled={busy || coreProject.status !== 'producing' || state.company.status !== 'running'} onClick={() => { if (confirmAbort) void execute(() => workActionV4('abort_work', state, project.id)); else setConfirmAbort(true) }}>{confirmAbort ? buttons.abortAgain : buttons.abort}</button><span>{confirmAbort ? panels.workOverview.abortWarn : panels.workOverview.abortNeedConfirm}</span></div>
        {project.focusLabel && <p className="proto-inline-note">{panels.workOverview.focusNote} {project.focusLabel}</p>}
        {project.series && <p className="proto-inline-note">{fmt(panels.workOverview.seriesLine, { parent: project.series.parentTitle, relation: project.series.relation, carried: project.series.carried })}</p>}
      </Panel>
    </section>}

    {focus === 'common' && <section className="proto-focus-target" data-work-focus="common" tabIndex={-1} aria-label={panels.commonWork.kicker}>
      <Panel eyebrow={panels.commonWork.kicker} title={panels.commonWork.title} marks={['confirmed']}
        note={panels.commonWork.note}>
        <table className="proto-table">
          <thead><tr><th>{panels.commonWork.table.item}</th><th>{panels.commonWork.table.ability}</th><th>{panels.commonWork.table.workload}</th><th>{panels.commonWork.table.gate}</th><th>{panels.commonWork.table.deps}</th><th>{panels.commonWork.table.state}</th></tr></thead>
          <tbody>{project.commonItems.map((item) => <tr key={item.key}>
            <th scope="row">{item.name}</th>
            <td><span className="chip">{pick(abilityNames, item.ability)}</span></td>
            <td>{points(item.workDone, item.workTotal)}</td>
            <td>{thousandRate(item.deliverAt)}<small className="cell-sub">{fmt(panels.commonWork.gateNeed, { points: item.deliverPoints })}</small></td>
            <td>{item.deps.length === 0 ? <span className="cell-sub">{ui.none}</span> : item.deps.map((dep) => <span className="chip" key={dep}>{itemOf(dep)?.name ?? ui.unknown}</span>)}</td>
            <td className={`state-${item.state}`}>{pick(workStateNames, item.state)}</td>
          </tr>)}</tbody>
        </table>
        <p className="proto-footnote">{panels.commonWork.footnote}</p>
      </Panel>
    </section>}

    {focus === 'episodes' && <section className="proto-focus-target" data-work-focus="episodes" tabIndex={-1} aria-label={panels.episodeList.kicker}>
      <Panel eyebrow={panels.episodeList.kicker} title={panels.episodeList.title} marks={['confirmed']}
        note={panels.episodeList.note}>
        <div className="episode-list" role="group" aria-label={panels.episodeList.pickerLabel}><FoldList initial={6}>
          {project.episodes.map((item) => <button key={item.index} className={`episode-row${item.index === episode.index ? ' is-active' : ''}`} onClick={() => onEpisodeChange(item.index)} aria-pressed={item.index === episode.index}>
            <span className="episode-no">{fmt(panels.episodeList.noLabel, { no: item.index })}</span>
            {/* 核心给的话名本身就是「第 N 话」，别在行里重复一遍。 */}
            <span className="episode-title">{item.title === fmt(panels.episodeList.noLabel, { no: item.index }) ? '' : item.title}</span>
            <span className={`episode-state state-${item.status}`}>{pick(episodeStatusNames, item.status)}</span>
            <span className="episode-bar"><Bar value={item.work.percent} tone={item.status === 'not_started' ? 'neutral' : 'lead'} /></span>
            <span className="episode-week">{fmt(panels.episodeList.targetNote, { week: item.targetWeek })}</span>
            {item.isFocus && <span className="focus-tag">{panels.episodeList.focusTag}</span>}
          </button>)}
        </FoldList></div>
        <p className="proto-footnote">{panels.episodeList.footnote}</p>
      </Panel>
    </section>}

    {focus === 'pipeline' && <section className="proto-focus-target" data-work-focus="pipeline" tabIndex={-1} aria-label={panels.pipeline.kicker}>
      <Panel eyebrow={panels.pipeline.kicker} title={fmt(panels.episodeList.noLabel, { no: episode.index })} marks={['confirmed']}
        aside={<p className="proto-since">{fmt(panels.pipeline.titleNote, { status: pick(episodeStatusNames, episode.status), week: episode.targetWeek })}</p>}
        note={episode.note}>
        <div className="stage-rail" aria-label={panels.pipeline.pickerLabel}>{EPISODE_STAGES.map((stage) => {
          const items = itemsByStage(episode.workItems, stage)
          const stageWork = episode.stages[stage]
          const blocked = items.some((item) => item.state === 'blocked')
          return <article className={`stage-node${blocked ? ' is-blocked' : ''}`} key={stage}>
            <header><h3>{pick(episodeStageNames, stage)}</h3><span className="stage-state">{fmt(panels.pipeline.reachedNote, { done: items.filter((item) => item.state === 'delivered' || item.state === 'completed').length, total: items.length })}</span></header>
            <Bar value={stageWork.percent} tone={blocked ? 'behind' : 'lead'} />
            <p className="stage-line">{fmt(panels.pipeline.workloadNote, { done: stageWork.done, total: stageWork.total })}</p>
            <ul className="item-list"><FoldList initial={2}>{items.map((item) => {
              const expanded = expandedItems.includes(item.key)
              return <li className={`item-row item-${item.state}`} key={item.key}>
                <button className="item-disclosure" aria-expanded={expanded} aria-controls={`details-${item.key}`} aria-label={`${expanded ? ui.collapse : ui.expand}${item.name}`} onClick={() => toggleItem(item.key)}>
                  <span className="item-head"><strong>{item.name}</strong>{item.isGate && <span className="gate-tag">{panels.pipeline.gateTag}</span>}<span className={`state-tag state-${item.state}`}>{pick(workStateShortNames, item.state)}</span></span>
                  <span className="item-meta"><span className="chip">{pick(abilityNames, item.ability)}</span> {points(item.workDone, item.workTotal)} · {panels.pipeline.fields.gate} {thousandRate(item.deliverAt)}</span>
                  <span className="item-toggle" aria-hidden="true">{expanded ? ui.collapse : ui.expand}</span>
                </button>
                {expanded && <div className="item-details" id={`details-${item.key}`}>
                  {item.deps.length > 0 ? <p className="item-deps">{panels.pipeline.depsLabel}{item.deps.map((dep) => <span className="dep" key={dep}>{itemOf(dep)?.name ?? ui.unknown}</span>)}</p> : <p className="item-deps">{panels.pipeline.noDeps}</p>}
                  <p className="item-deps">{panels.pipeline.detail}</p>
                </div>}
              </li>
            })}</FoldList></ul>
          </article>
        })}</div>
        <div className="gate-summary">
          <p>{panels.pipeline.gateSummary}{gateItems.length === 0 ? panels.pipeline.noGate : gateItems.map((item) => fmt(panels.pipeline.gateLine, {
            name: item.name, done: item.workDone, total: item.workTotal, rate: thousandRate(item.deliverAt),
            verdict: item.state === 'delivered' || item.state === 'completed' ? panels.pipeline.gateVerdicts.pass : panels.pipeline.gateVerdicts.fail,
          })).join('；')}</p>
          <p className="proto-footnote">{panels.pipeline.gateReady}</p>
        </div>
        <p className="proto-footnote">{fmt(panels.pipeline.episodeTotal, { done: episode.work.done, total: episode.work.total })}{panels.pipeline.parallel}</p>
      </Panel>
    </section>}

    {focus === 'resources' && <div className="proto-two-col">
      <Panel eyebrow={panels.plan.kicker} title={panels.plan.title} marks={['confirmed', 'pending']}
        aside={<p className="proto-since">{fmt(panels.plan.values.since, { week: project.plan.sinceWeek })}</p>}
        note={panels.plan.note}>
        <dl className="plan-setting">
          <div><dt>{panels.plan.fields.effort}</dt><dd><select aria-label={panels.plan.fields.effort} value={coreProject.plan.intensity} disabled={busy || coreProject.status !== 'producing'} onChange={(event) => execute(() => setWorkPlanV4(state, project.id, { intensity: event.target.value }))}><option value="low">{pick(effortNames, 'low')}</option><option value="standard">{pick(effortNames, 'standard')}</option><option value="high">{pick(effortNames, 'high')}</option></select></dd></div>
          <div><dt>{panels.plan.fields.priority}</dt><dd><select aria-label={panels.plan.fields.priority} value={coreProject.plan.focus} disabled={busy || coreProject.status !== 'producing'} onChange={(event) => execute(() => setWorkPlanV4(state, project.id, { focus: event.target.value }))}><option value="quality">{pick(priorityNames, 'quality')}</option><option value="schedule">{pick(priorityNames, 'schedule')}</option><option value="cost">{pick(priorityNames, 'cost')}</option></select></dd></div>
          <div><dt>{panels.plan.fields.focus}</dt><dd><select aria-label={panels.plan.fields.focus} value={coreProject.plan.target ? `${coreProject.plan.target.kind}:${coreProject.plan.target.id}` : ''} disabled={busy || coreProject.status !== 'producing'} onChange={(event) => { const [kind, id] = event.target.value.split(':'); execute(() => setWorkPlanV4(state, project.id, { target: kind ? { kind, id } : null })) }}><option value="">{panels.plan.values.noFocus}</option>{coreProject.episodes.map((episode) => <option key={episode.id} value={`episode:${episode.id}`}>{fmt(panels.episodeList.noLabel, { no: episode.index })}</option>)}{EPISODE_STAGES.map((stage) => <option key={stage} value={`stage:${stage}`}>{pick(episodeStageNames, stage)}</option>)}</select></dd></div>
          <div><dt>{panels.plan.fields.outsource}</dt><dd>{pick(outsourcePolicyNames, project.plan.outsource)}（{panels.resources.footnotes.planSaved}）</dd></div>
          <div><dt>{panels.plan.fields.rush}</dt><dd>{pick(rushNames, project.plan.rush)}（{panels.resources.footnotes.planSaved}）</dd></div>
        </dl>
        <p className="proto-footnote">{panels.plan.footnote}</p>
      </Panel>

      <section className="proto-focus-target" data-work-focus="resources" tabIndex={-1} aria-label={panels.resources.kicker}>
        <Panel eyebrow={panels.resources.kicker} title={panels.resources.title} marks={['confirmed']}
          note={panels.resources.note}>
          <ul className="people-list"><FoldList initial={2}>{people.map((person) => {
            const allocation = allocations.find((item) => item.staffId === person.id)
            const switched = (allocation?.previousProjectId ?? null) !== null && allocation?.previousProjectId !== project.id
            return <li key={person.id}>
              <div className="people-head"><strong>{person.name}</strong><span>{pick(roleNames, person.role, person.role)} · {switched ? panels.people.values.switched : panels.people.fields.belongs}</span></div>
              <p className="people-meta">{panels.people.fields.specialty} {pick(abilityNames, allocation?.focus ?? 'planning')} · {panels.people.fields.fatigue} {person.fatigue} · {panels.people.fields.morale} {person.morale}{person.employment === 'temporary' ? ` · ${panels.people.payLabels.project} ${amount(person.projectFee)}` : ` · ${panels.people.payLabels.weekly} ${amount(person.weeklySalary)}`}</p>
              <p className="people-note">{person.statusNote}</p>
            </li>
          })}</FoldList></ul>
          <ul className="conflict-list">{project.conflicts.map((text) => <li key={text}>{text}</li>)}</ul>
          <table className="proto-table">
            <thead><tr><th>{panels.resources.fields.outsourceTask}</th><th>{panels.resources.fields.supplier}</th><th>{panels.resources.fields.progress}</th><th>{panels.resources.fields.paid}</th><th>{panels.resources.fields.due}</th><th>{panels.resources.fields.state}</th></tr></thead>
            <tbody>{tasks.map((task) => {
              const supplier = suppliers.find((item) => item.id === task.supplierId)
              const target = itemOf(task.itemKey)
              const weekResult = weekResults.get(task.id)
              return <tr key={task.id}>
                <th scope="row">{task.episodeIndex === null ? panels.commonWork.kicker : fmt(panels.episodeList.noLabel, { no: task.episodeIndex })}<small className="cell-sub">{target?.name ?? ui.unknown}</small></th>
                <td>{supplier?.name ?? ui.unknown}<small className="cell-sub">{panels.resources.hints.reliability} {supplier?.reliability ?? ui.unknown}</small></td>
                <td>{points(task.workDone, task.workTotal)}{weekResult && <small className="cell-sub">{fmt(panels.resources.weekNote, { text: `${weekResult.points > 0 ? '+' : ''}${weekResult.points} · ${pick(narration.outsourceResults, weekResult.result)}` })}</small>}</td>
                <td>{amount(task.feePaid)}</td>
                <td>{fmt(panels.financeFlow.values.weekOption, { week: task.dueWeek })}</td>
                <td className={task.status === 'at_risk' ? 'cell-behind' : undefined}>{pick(outsourceTaskStatusNames, task.status)}</td>
              </tr>
            })}</tbody>
          </table>
          <form className="proto-outsource-form" onSubmit={async (event) => {
            event.preventDefault()
            if (!outsourceItem || !outsourceSupplier) return
            if (await execute(() => signOutsourcingV4(state, { workId: project.id, itemId: outsourceItem.id, supplierId: outsourceSupplier.id, workTotal: outsourceAmount, mode: outsourceMode }))) setOutsourceAmount(1)
          }}>
            <label>{panels.outsourceDesk.fields.item}<select aria-label={panels.outsourceDesk.fields.item} value={outsourceItem?.id ?? ''} onChange={(event) => { setOutsourceItemId(event.target.value); setOutsourceSupplierId('') }}>{outsourceItems.map((item) => <option key={item.id} value={item.id}>{itemOf(item.key)?.name ?? pick(workItemNames, item.key)} · {fmt(panels.outsourceDesk.remainingNote, { points: item.work_total - item.work_done })}</option>)}</select></label>
            <label>{panels.outsourceDesk.fields.supplier}<select aria-label={panels.outsourceDesk.fields.supplier} value={outsourceSupplier?.id ?? ''} onChange={(event) => setOutsourceSupplierId(event.target.value)}>{outsourceSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {fmt(panels.outsourceDesk.weeklyCapNote, { points: supplier.capacity_per_week })}</option>)}</select></label>
            <label>{panels.outsourceDesk.fields.amount}<input aria-label={panels.outsourceDesk.fields.amount} type="number" min={1} max={Math.max(1, outsourceRemaining)} value={outsourceAmount} onChange={(event) => setOutsourceAmount(Number(event.target.value))} /></label>
            <label>{panels.outsourceDesk.fields.mode}<select aria-label={panels.outsourceDesk.fields.mode} value={outsourceMode} onChange={(event) => setOutsourceMode(event.target.value as 'normal' | 'emergency')}><option value="normal">{pick(outsourceModeNames, 'normal')}</option><option value="emergency">{pick(outsourceModeNames, 'emergency')}</option></select></label>
            <button className="button primary" disabled={busy || !outsourceItem || !outsourceSupplier || !Number.isInteger(outsourceAmount) || outsourceAmount < 1 || outsourceAmount > outsourceRemaining || coreProject.status !== 'producing' || state.company.status !== 'running'}>{panels.outsourceDesk.action}</button>
          </form>
          <p className="proto-footnote">{outsourceItems.length === 0 ? (waitingOnUpstream ? panels.resources.footnotes.waiting : panels.resources.footnotes.nothing) : outsourceSuppliers.length === 0 ? panels.resources.footnotes.noSupplier : panels.resources.footnotes.normal}</p>
          <h4 className="sub-heading">{panels.outsourceDesk.packageTitle}</h4>
          <p className="proto-footnote">{panels.outsourceDesk.packageNote}</p>
          <form className="proto-outsource-form is-package" onSubmit={async (event) => {
            event.preventDefault()
            if (!packageEpisode || !packageCovered) return
            await execute(() => packageEpisodeV4(state, project.id, packageEpisode.id, packageChosen.map((supplier) => supplier.id)))
          }}>
            <label>{panels.outsourceDesk.packageEpisode}<select aria-label={panels.outsourceDesk.packageEpisode} value={packageEpisode?.id ?? ''} onChange={(event) => { setPackageEpisodeId(event.target.value); setPackageSupplierIds([]) }}>{coreProject.episodes.map((item) => <option key={item.id} value={item.id}>{fmt(panels.episodeList.noLabel, { no: item.index })}</option>)}</select></label>
            <div className="package-supplier-picks">
              <span className="field-label">{panels.outsourceDesk.packageSupplier}</span>
              <div className="package-supplier-list">
                {packageSuppliers.length === 0 && <span className="package-supplier-empty">{ui.none}</span>}
                {packageSuppliers.map((supplier) => <label key={supplier.id} className="package-supplier-pick">
                  <input type="checkbox" checked={packageSupplierIds.includes(supplier.id)} onChange={(event) => setPackageSupplierIds((current) => event.target.checked ? [...current, supplier.id] : current.filter((id) => id !== supplier.id))} />
                  <span>{supplier.name}</span>
                </label>)}
              </div>
            </div>
            <button className="button primary" disabled={busy || !packageEpisode || !packageCovered || coreProject.status !== 'producing' || state.company.status !== 'running'}>{panels.outsourceDesk.packageAction}</button>
          </form>
          <p className="proto-footnote">{packageSuppliers.length === 0 ? panels.outsourceDesk.packageEmpty : panels.outsourceDesk.packageNeed}</p>
        </Panel>
      </section>
    </div>}

    {focus === 'account' && <><Panel eyebrow={panels.risk.work.kicker} title={panels.risk.work.title} marks={['confirmed']}
      note={panels.risk.work.note}>
      {project.risks.length === 0 && <p className="proto-inline-note">{panels.risk.work.empty}</p>}
      <ul className="risk-list">{project.risks.map((risk) => <li key={risk.label}>
        <RiskTag level={risk.level} />
        <div><strong>{risk.label}</strong><p>{risk.signal}</p><span className="risk-meta">{fmt(panels.risk.sinceNote, { week: risk.sinceWeek })}</span></div>
      </li>)}</ul>
    </Panel>

    <Panel eyebrow={panels.projectAccount.kicker} title={fmt(panels.projectAccount.title, { title: project.title })} marks={['confirmed']}
      note={panels.projectAccount.note}>
      <div className="proto-two-col">
        <dl className="proto-stats proto-stats-tight">
          <Stat label={panels.projectAccount.fields.budget} value={amount(project.account.contractBudget)} hint={fmt(panels.projectAccount.hints.received, { value: amount(project.account.received) })} />
          <Stat label={panels.projectAccount.fields.invest} value={project.account.investmentTotal === 0 ? panels.projectAccount.values.notApplicable : amount(project.account.investmentTotal)} hint={fmt(panels.projectAccount.values.companyCovers, { percent: project.account.companyInvestPercent })} />
          <Stat label={panels.projectAccount.fields.cost} value={`${amount(project.account.productionCost)} / ${amount(project.account.outsourcingCost)}`} />
          <Stat label={panels.projectAccount.fields.balance} value={signedMoney(project.account.balance)} hint={panels.projectAccount.hints.balance} />
        </dl>
        <div className="proto-stack">
          <table className="proto-table">
            <thead><tr><th>{panels.projectAccount.table.week}</th><th>{panels.projectAccount.table.category}</th><th>{panels.projectAccount.table.detail}</th><th>{panels.financeFlow.table.amount}</th></tr></thead>
            <tbody>{entries.map((entry) => <tr key={entry.id}>
              <td>{fmt(panels.financeFlow.values.weekOption, { week: entry.week })}</td><td>{pick(ledgerNames, entry.category)}</td><td>{entry.label}</td><td className={entry.amount < 0 ? 'cell-behind' : 'cell-ahead'}>{signedMoney(entry.amount)}</td>
            </tr>)}</tbody>
          </table>
          {project.mode === 'committee' ? <table className="proto-table">
            <thead><tr><th>{panels.projectAccount.table.member}</th><th>{panels.projectAccount.table.channel}</th><th>{panels.projectAccount.table.investNote}</th><th>{panels.projectAccount.table.since}</th></tr></thead>
            <tbody>{project.committee.map((member) => <tr key={member.id}>
              <th scope="row">{member.name}</th><td>{pick(channelNames, member.channel)}</td><td>{member.investPercent === null ? panels.projectAccount.values.sharedRemainder : `${member.investPercent}%`}</td><td>{fmt(panels.financeFlow.values.weekOption, { week: member.since })}</td>
            </tr>)}</tbody>
          </table> : <p className="proto-inline-note">{panels.projectAccount.footnotes.contract}</p>}
          <p className="proto-footnote">{project.mode === 'committee' ? panels.projectAccount.footnotes.committee : panels.projectAccount.footnotes.noCommittee}</p>
        </div>
      </div>
    </Panel></>}
  </div>
}
