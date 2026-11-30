import { useEffect, useMemo, useState } from 'react'
import { useGameStoreV4 } from '../stores/gameStoreV4'
import { commercialRecordsV4 } from '../services/gameV4'
import { companyReputationProfile, type V4CommercialRecords, type V4CommercialWindow, type V4CompanyResult, type V4CooperationMode, type V4PartnershipChannel, type V4TeamMember, type V4WorkRecord } from '../types/gameV4'
import { V4_ABILITIES, V4_FACILITY_EXPANSION_CAPACITIES, V4_FACILITY_EXPANSION_MAX_LEVEL, V4_FACILITY_EXPANSION_MAINTENANCE, V4_FACILITY_EXPANSION_UPGRADE_COSTS, facilityExpansionLevel, type V4GameState, type V4JsonObject, type V4Project, type V4Staff, type V4WeekReport, type V4WorkItem } from '../types/gameV4State'
import './V4Workbench.css'

const money = (value: number) => `¥${value.toLocaleString('zh-CN')}`
const weekLabel = (value: number) => `第 ${value} 周`
const workloadLabel = (permille: number) => `工作量 ${permille > 1000 ? '+' : ''}${Number(((permille - 1000) / 10).toFixed(1))}%`
const number = (value: unknown) => Number(value ?? 0)
const text = (value: unknown, fallback = '—') => typeof value === 'string' && value ? value : fallback
const modeLabel = (mode: V4CooperationMode) => mode === 'committee' ? '委员会' : '承制'
const windowLabel: Record<V4PartnershipChannel | V4CommercialWindow, string> = {
  domestic_streaming: '国内流媒体', overseas: '海外', merchandise: '衍生品', music: '音乐', tv: '电视', bd_dvd: 'BD/DVD', publishing: '出版',
  special_brand: '品牌联名', special_event: '活动演出', special_screening: '先行上映', special_game: '游戏联动', special_pachinko: '弹珠机联动',
}
const specialTypeLabel: Record<string, string> = { brand: '品牌联名', event: '活动演出', screening: '先行上映', game: '游戏联动', pachinko: '弹珠机联动' }
const fulfillmentLabel: Record<string, string> = { fulfilled: '按期履约', grace: '宽限履约', failed: '履约失败' }
const abilityLabel: Record<string, string> = {
  planning: '企划', direction: '演出', drawing: '作画', animation: '动画', management: '管理', postproduction: '后期',
}
const workStatus: Record<string, string> = { producing: '制作中', delivering: '待结清', delivered: '已交付', aborted: '已中止' }
const endReasonLabel: Record<V4CompanyResult['reason'], string> = { voluntary: '主动结束', time_limit: '十年期满', bankrupt: '破产清算' }
const experienceText = (value: number) => (value / 10).toFixed(1).replace(/\.0$/, '')
const potentialSummary = (member: V4Staff) => {
  const revealed = V4_ABILITIES.filter((ability) => member.revealed_potential[ability]).map((ability) => member.potential[ability])
  return revealed.length > 0 ? `已揭示潜力 ${Math.min(...revealed)}–${Math.max(...revealed)}` : '潜力未揭示'
}

function itemsOf(work: V4Project): V4WorkItem[] {
  return [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
}

function TeamSnapshotTable({ team, caption }: { team: V4TeamMember[]; caption: string }) {
  return <div className="v4-table-wrap v4-team-snapshot"><table>
    <caption>{caption}</caption>
    <thead><tr><th>成员</th><th>岗位</th><th>雇佣</th><th>监督</th>{V4_ABILITIES.map((ability) => <th key={ability}>{abilityLabel[ability]}</th>)}</tr></thead>
    <tbody>{team.map((member) => <tr key={member.id}>
      <th>{member.name}<small>{member.id}</small></th><td>{member.role}</td>
      <td>{member.employment === 'core' ? '核心' : member.employment === 'temporary' ? '临时' : '旧档未记录'}</td>
      <td>{member.is_supervisor === undefined ? '旧档未记录' : member.is_supervisor ? '是' : '否'}</td>
      {V4_ABILITIES.map((ability) => <td key={ability}>{member.abilities?.[ability] ?? '—'}</td>)}
    </tr>)}</tbody>
  </table></div>
}

function progressOf(work: V4Project) {
  const items = itemsOf(work)
  const total = items.reduce((sum, item) => sum + item.work_total, 0)
  const done = items.reduce((sum, item) => sum + item.work_done, 0)
  return { total, done, percent: total ? Math.floor(done * 100 / total) : 0 }
}
export default function V4Workbench() {
  const store = useGameStoreV4()
  const { game, lastReport, busy, error, notice, rulesWarning, saveConflict } = store
  const [tab, setTab] = useState<'market' | 'production' | 'staff' | 'committee' | 'ledger'>('market')
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null)
  const [mode, setMode] = useState<V4CooperationMode>('contract')
  const [percent, setPercent] = useState(50)
  const [partners, setPartners] = useState<string[]>([])
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [confirmLoad, setConfirmLoad] = useState(false)

  const selectedOffer = game?.market.slots.find((offer) => offer.id === selectedOfferId) ?? null
  const selectedWork = game?.works.find((work) => work.id === selectedWorkId) ?? game?.works[0] ?? null
  const candidatePartners = selectedOffer?.committee_candidates.filter((id): id is string => typeof id === 'string' && id.length > 0) ?? []

  useEffect(() => {
    if (!selectedWork && game?.works[0]) setSelectedWorkId(game.works[0].id)
    if (selectedWorkId && game && !game.works.some((work) => work.id === selectedWorkId)) setSelectedWorkId(game.works[0]?.id ?? null)
  }, [game, selectedWork, selectedWorkId])
  useEffect(() => {
    if (game && selectedOfferId && !game.market.slots.some((offer) => offer.id === selectedOfferId)) {
      setSelectedOfferId(game.market.slots[0]?.id ?? null)
    }
  }, [game, selectedOfferId])
  useEffect(() => {
    if (!selectedOffer) return
    setMode(selectedOffer.allowed_modes[0])
    setPartners(candidatePartners.slice(0, 2))
  }, [selectedOfferId])

  const ledgerTotal = game?.finance.entries.reduce((sum, entry) => sum + entry.amount, 0) ?? 0
  const reconciled = game ? game.finance.opening_funds + ledgerTotal === game.finance.balance : false

  async function start() {
    if (!selectedOffer || partners.length === 0 && mode === 'committee') return
    const success = await store.command('start_work', {
      offer_id: selectedOffer.id, mode, ...(mode === 'committee' ? { percent, committee_partner_ids: partners } : {}),
    })
    if (success) {
      setSelectedOfferId(null)
      setTab('production')
    }
  }

  function requestLoad() {
    if (game) setConfirmLoad(true)
    else void store.load()
  }

  async function replaceFromSave() {
    setConfirmLoad(false)
    await store.load()
  }

  if (!game) {
    return <main className="v4-shell v4-welcome">
      <header className="v4-masthead"><div><span className="v4-kicker">ANIME PRODUCTION COMMITTEE / RULES V4</span><h1>周制经营工作台</h1></div><span className="v4-seal">未开局</span></header>
      <section className="v4-welcome-grid" aria-labelledby="welcome-title">
        <div>
          <p className="v4-index">M3 × M4 / 本地真实核心</p>
          <h2 id="welcome-title">同时开两部，<br />把每一笔钱对上。</h2>
          <p className="v4-lead">从企划市场立项，竞争员工与供应商产能；每周推进制作、处理事件，交付后核对 Archive 与公司现金流水。</p>
          <div className="v4-welcome-actions">
            <button className="v4-button v4-primary" disabled={busy} onClick={() => store.start()}>{busy ? '正在初始化…' : '开始新经营'}</button>
            <button className="v4-button" disabled={busy} onClick={requestLoad}>{busy ? '正在读取…' : '读取本地存档'}</button>
          </div>
          <p className="v4-fineprint">所有数据保存在此浏览器。不会自动初始化、自动保存或访问网络。</p>
        </div>
        <ol className="v4-manifest">
          <li><span>01</span><div><strong>真实 WASM 驱动</strong><p>界面操作直接调用 C++ v4 核心，不使用样本数值。</p></div></li>
          <li><span>02</span><div><strong>公司现金只有一本账</strong><p>项目账用于归因；Balance 必须等于期初资金加全部流水。</p></div></li>
          <li><span>03</span><div><strong>边界尚未伪装成完成</strong><p>商业参数仍为占位规则，工程闭环不代表经济平衡验收。</p></div></li>
        </ol>
      </section>
      {(error || notice || rulesWarning) && <div className={`v4-feedback ${error ? 'v4-error' : ''}`} role={error ? 'alert' : 'status'}>{error ?? notice}{rulesWarning && !error ? ' 规则版本与当前核心不同，请谨慎继续。' : ''}</div>}
    </main>
  }

  const activeWorks = game.works.filter((work) => work.status === 'producing')
  const unviewedEvents = game.events.pending.filter((event) => !event.viewed).length
  const reputationProfile = companyReputationProfile(game.company.reputation)
  const temporaryStaffCount = game.staff.filter((member) => member.employment === 'temporary').length
  const reserved: (V4JsonObject & { used: number })[] = game.suppliers.map((supplier) => ({
    ...supplier,
    used: game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === supplier.id)
      .reduce((sum, contract) => sum + number(contract.weekly_cap), 0),
  }))

  return <main className="v4-shell">
    <header className="v4-masthead v4-running-head">
      <div><span className="v4-kicker">{game.company.name} / SEED {game.seed}</span><h1>周制经营工作台</h1></div>
      <div className="v4-head-actions">
        <span className="v4-status" data-testid="company-status">{game.company.status === 'running' ? '经营中' : game.company.status === 'closing' ? '关闭中' : '已结束'}</span>
        <button className="v4-text-button" disabled={busy} onClick={requestLoad}>读取存档</button>
        <button className="v4-button" disabled={busy} onClick={() => store.save()}>保存进度</button>
      </div>
    </header>

    <section className="v4-dashboard" aria-label="公司概览">
      <div className="v4-week"><span>当前周</span><strong data-testid="week">{String(game.company.week).padStart(3, '0')}</strong><small>/ 520</small></div>
      <div className="v4-metric"><span>公司现金</span><strong data-testid="balance">{money(game.finance.balance)}</strong><small className={reconciled ? '' : 'v4-error'}>{reconciled ? '流水对账一致' : '流水对账异常'}</small></div>
      <div className="v4-metric"><span>制作项目</span><strong>{activeWorks.length}</strong><small>累计交付 {game.archive.works.length} 部</small></div>
      <div className="v4-metric v4-reputation"><span>声望</span><strong>{game.company.reputation}</strong><div className="v4-reputation-profile">
        <small>{reputationProfile.tier_label} · {reputationProfile.industry_position}</small>
        <small>{reputationProfile.next_tier ? `距 T${reputationProfile.next_tier.tier} ${(reputationProfile.next_tier.min_reputation - game.company.reputation).toLocaleString('zh-CN')}` : '1M 为巅峰标杆，仍可增长'}</small>
        <small>临时候选能力 {reputationProfile.temporary_ability_range.min}–{reputationProfile.temporary_ability_range.max} · 弹性工位 {temporaryStaffCount}/{reputationProfile.flexible_staff_capacity}</small>
        <small>市场热度 {Object.values(game.market.heat).map((heat) => heat.level).join(' / ') || '—'}</small>
      </div></div>
      <div className="v4-week-control"><button className="v4-button v4-primary" data-testid="advance-week" disabled={busy || game.company.status !== 'running' || unviewedEvents > 0} onClick={() => store.command('advance_week')}>推进本周 <span aria-hidden="true">→</span></button><small>{unviewedEvents ? '请先在制作与外包中查看待办事件' : game.events.pending.length ? '已查看事件可继续推进，未处理事件将保留' : '人员周薪与外包在推进时结算'}</small></div>
    </section>

    <nav className="v4-tabs" aria-label="工作台分区">
      {([['market', '企划市场'], ['production', '制作与外包'], ['staff', '员工成长'], ['committee', '委员会与 Archive'], ['ledger', '公司账本']] as const).map(([id, label]) =>
        <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}{id === 'production' && activeWorks.length > 0 ? <span>{activeWorks.length}</span> : null}{id === 'committee' && game.committees.some((entry) => entry.status === 'active') ? <span>委员会</span> : null}</button>)}
    </nav>

    {(error || notice || saveConflict) && <div className={`v4-feedback ${error ? 'v4-error' : ''}`} role={error ? 'alert' : 'status'}>
      <span>{error ?? notice}</span>
      {saveConflict && !busy ? <div className="v4-feedback-actions">{!error && <button className="v4-button" onClick={() => store.save(true)}>确认覆盖本地存档</button>}<button className="v4-text-button" onClick={store.cancelOverwrite}>取消覆盖</button></div> : null}
    </div>}
    {confirmLoad && <div className="v4-feedback" role="alert">
      <span>读取存档会替换当前经营进度；未保存的内容将丢失。</span>
      <div className="v4-feedback-actions"><button className="v4-button" disabled={busy} onClick={replaceFromSave}>确认读取并替换</button><button className="v4-text-button" disabled={busy} onClick={() => setConfirmLoad(false)}>取消读取</button></div>
    </div>}

    {tab === 'market' && <section className="v4-section" aria-labelledby="market-title">
      <div className="v4-section-title"><div><p className="v4-index">01 / INTAKE</p><h2 id="market-title">企划市场</h2></div><p>{weekLabel(game.market.refresh_week ?? game.company.week)}已刷新；每周只补空槽，未到期企划保留。</p></div>
      <div className="v4-offer-layout">
        <div className="v4-offer-list">{game.market.slots.length === 0 ? <p className="v4-empty">本周没有可接企划。推进周次以刷新市场。</p> : game.market.slots.map((offer) =>
          <article className={`v4-offer ${selectedOfferId === offer.id ? 'is-selected' : ''}`} key={offer.id}>
            <div><span className="v4-tag">{offer.offer_source_type === 'ip_visit' ? 'IP 上门' : offer.offer_source_type === 'staff_proposal' ? '员工提案' : offer.offer_source_type === 'market' || offer.source === 'market' ? '市场企划' : offer.origin}</span><h3>{offer.name}</h3><p>{offer.genre} · {offer.episode_count} 集 · {offer.duration_weeks} 周 · 热度 {game.market.heat[offer.genre]?.level ?? '—'}{offer.workload_scale_permille !== 1000 ? ` · ${workloadLabel(offer.workload_scale_permille)}` : ''}</p></div>
            <dl><div><dt>合同预算</dt><dd>{money(offer.contract_budget)}</dd></div><div><dt>目标质量</dt><dd>{offer.target_quality}</dd></div><div><dt>锁定定金</dt><dd>{money(offer.deposit_amount ?? 0)}</dd></div><div><dt>到期</dt><dd>{weekLabel(offer.expires_week)}</dd></div></dl>
            <button className="v4-button" disabled={game.company.status !== 'running'} onClick={() => setSelectedOfferId(offer.id)}>审阅企划</button>
          </article>)}</div>
        <aside className="v4-intake-sheet" aria-label="立项审批单">
          {!selectedOffer ? <div className="v4-empty"><strong>立项审批单</strong><p>选择一份企划，确认合作模式与委员会成员。</p></div> : <>
            <div className="v4-sheet-heading"><span>立项审批 / {selectedOffer.id}</span><span className="v4-seal">待批</span></div>
            <h3>{selectedOffer.name}</h3>
            <p>{text(selectedOffer.style)} · 商业潜力 {selectedOffer.commercial_potential / 10}%</p>
            <label>合作模式<select value={mode} onChange={(event) => setMode(event.target.value as V4CooperationMode)}>{selectedOffer.allowed_modes.map((entry) => <option value={entry} key={entry}>{modeLabel(entry)}</option>)}</select></label>
            {mode === 'committee' ? <>
              <label>公司投资比例<select value={percent} onChange={(event) => setPercent(Number(event.target.value))}>{[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((value) => <option key={value} value={value}>{value}%</option>)}</select></label>
              <fieldset><legend>委员会成员</legend>{game.partners.filter((partner) => candidatePartners.includes(text(partner.id))).map((partner) => <label className="v4-check" key={text(partner.id)}><input type="checkbox" checked={partners.includes(text(partner.id))} onChange={() => setPartners((current) => current.includes(text(partner.id)) ? current.filter((id) => id !== partner.id) : [...current, text(partner.id)])} />{text(partner.name)}<small>{Array.isArray(partner.channels) ? text(partner.channels[0]) : '—'}</small></label>)}</fieldset>
              <p className="v4-fineprint">总池为合同预算 × 2；本次现金支出 {money(selectedOffer.contract_budget * 2 * percent / 100)}，锁定期内定金按规则抵扣。</p>
            </> : <p className="v4-fineprint">承制不支付投资比例；合同预算在立项时入账，商业收入在交付时结算。</p>}
            <button className="v4-button v4-primary v4-full" disabled={busy || mode === 'committee' && partners.length === 0} onClick={start}>确认立项</button>
          </>}
        </aside>
      </div>
      {game.market.proposal && <section className="v4-subsection" aria-labelledby="proposal-title">
        <div className="v4-subheading"><h3 id="proposal-title">员工提案</h3><span>独立槽位 · 不占市场四槽</span></div>
        <article className="v4-event"><div>
          <span className="v4-tag">{game.market.proposal.staff_name ?? game.market.proposal.staff_id ?? '员工'}</span>
          <h4>{game.market.proposal.name}</h4>
          <p>{game.market.proposal.scale} · {game.market.proposal.style} · {money(game.market.proposal.contract_budget)} · {game.market.proposal.duration_weeks} 周</p>
          <p className="v4-fineprint">来源作品 {game.works.find((work) => work.id === game.market.proposal?.source_work_id)?.offer.name ?? game.market.proposal.source_work_id ?? '—'} · 里程碑 {game.market.proposal.milestone_episode_id ?? '—'} · {weekLabel(game.market.proposal.expires_week)}前有效</p>
        </div><div className="v4-event-options">
          <button className="v4-button v4-primary" disabled={busy || game.company.status !== 'running' || game.market.custom_offer !== null} onClick={() => store.command('adopt_proposal')}>采纳为草稿</button>
          <button className="v4-button" disabled={busy || game.company.status !== 'running'} onClick={() => store.command('reject_proposal')}>拒绝提案</button>
        </div></article>
      </section>}
    </section>}

    {tab === 'production' && <section className="v4-section" aria-labelledby="production-title">
      <div className="v4-section-title"><div><p className="v4-index">02 / PRODUCTION</p><h2 id="production-title">制作与外包</h2></div><p>监督必须专属一个项目；外包签约即预付并占用供应商共享周产能。</p></div>
      {game.works.length === 0 ? <p className="v4-empty">还没有项目。先到企划市场立项。</p> : <div className="v4-work-tabs" role="tablist" aria-label="选择项目">{game.works.map((work) => <button role="tab" aria-selected={selectedWork?.id === work.id} key={work.id} onClick={() => setSelectedWorkId(work.id)}>{work.offer.name}<small>{workStatus[work.status] ?? work.status}</small></button>)}</div>}
      <RecruitmentPanel game={game} busy={busy} run={store.command} />
      {selectedWork && <ProjectPanel game={game} work={selectedWork} busy={busy} run={store.command} />}
      <WeekRandomReport game={game} report={lastReport} />
      <SupplierPanel game={game} work={selectedWork} busy={busy} run={store.command} />
      <section className="v4-subsection" aria-labelledby="event-title">
        <div className="v4-subheading"><h3 id="event-title">待处理事件</h3><span>{game.events.pending.length} 项</span></div>
        {game.events.pending.length === 0 ? <p className="v4-empty">本周没有待决事件。</p> : game.events.pending.map((event) => {
          const unaffordable = event.options.length > 0 && event.options.every((option) => option.cost > game.finance.balance)
          return <article className="v4-event" key={`${event.work_id}.${event.event_id}`}>
            <div>
              <span className="v4-tag">{game.works.find((work) => work.id === event.work_id)?.offer.name}</span>
              <h4>{event.name}</h4>
              <p>触发于{weekLabel(event.triggered_week)}{event.expires_week !== null ? ` · ${weekLabel(event.expires_week)}前处理` : ''} · {event.viewed ? '已查看' : '未查看'}</p>
              {!event.viewed && <button className="v4-button" disabled={busy || game.company.status !== 'running'} onClick={() => store.command('view_event', { work_id: event.work_id, event_id: event.event_id })}>查看事件</button>}
              {event.viewed && unaffordable && <p className="v4-fineprint">当前现金不足以支付任何选项；可继续推进，但未处理事件仍会保留。</p>}
            </div>
            <div className="v4-event-options">{event.options.map((option) => {
              const insufficient = option.cost > game.finance.balance
              return <button className="v4-button" key={option.id} disabled={busy || insufficient} onClick={() => store.command('resolve_event', { work_id: event.work_id, event_id: event.event_id, option_id: option.id })}>{option.label}<small>{insufficient ? '现金不足' : text(option.risk_hint, '无风险说明')}{option.cost ? ` · ${money(option.cost)}` : ''}</small></button>
            })}</div>
          </article>
        })}
      </section>
      <ClosingPanel game={game} busy={busy} run={store.command} confirmClose={confirmClose} setConfirmClose={setConfirmClose} />
    </section>}

    {tab === 'staff' && <StaffGrowthPanel game={game} lastReport={lastReport} busy={busy} run={store.command} />}

    {tab === 'committee' && <section className="v4-section" aria-labelledby="archive-title">
      <div className="v4-section-title"><div><p className="v4-index">04 / PARTNERSHIP</p><h2 id="archive-title">委员会与 Archive</h2></div><p>最大余数法分配整数收益；渠道展示拆分不改变公司应收总额。</p></div>
      <div className="v4-committee-grid">{game.committees.length === 0 ? <p className="v4-empty">尚未组建委员会。</p> : game.committees.map((committee) => {
        const work = game.works.find((entry) => entry.id === committee.work_id) ?? game.archive.works.find((entry) => entry.id === committee.work_id)
        const members = Array.isArray(committee.members) ? committee.members : []
        return <article className="v4-committee" key={text(committee.id)}><div className="v4-subheading"><h3>{work ? ('offer' in work ? work.offer.name : work.name) : text(committee.work_id)}</h3><span>{text(committee.status)}</span></div><p>{weekLabel(number(committee.formed_week))} 组建 · {text(committee.closed_week, '尚未关闭')}</p><ul>{members.map((member) => <li key={text(member.partner_id)}>{text(game.partners.find((partner) => partner.id === member.partner_id)?.name, text(member.partner_id))}<span>{windowLabel[member.channel as V4PartnershipChannel] ?? text(member.channel)}</span></li>)}</ul></article>
      })}</div>
      <CommercialRecordsPanel game={game} />
      <SeriesPanel game={game} />
      {game.archive.company_result && <CompanyResultPanel result={game.archive.company_result} works={game.archive.works} />}
      <div className="v4-archive-list">{game.archive.works.length === 0 ? <p className="v4-empty">交付后，作品报告、团队与逐渠道分账会归档在这里。</p> : [...game.archive.works].reverse().map((work) => <article className="v4-archive-card" key={work.id}>
        <header><div><span className="v4-tag">{modeLabel(work.mode)} · {work.source}</span><h3>{work.name}</h3></div><div className="v4-rating"><span>评级</span><strong>{work.rating}</strong></div></header>
        <dl><div><dt>结束周 / 原因</dt><dd>{weekLabel(work.end_week)} · {work.end_reason}</dd></div><div><dt>质量</dt><dd>{work.quality_score}</dd></div><div><dt>BD/DVD 公司净收</dt><dd>{money(work.bd_revenue)}</dd></div><div><dt>委员会池</dt><dd>{money(work.committee_pool)}</dd></div><div><dt>商业应收合计</dt><dd>{money(work.finance_summary.commercial_share)}</dd></div><div><dt>项目归因利润</dt><dd>{money(work.finance_summary.profit)}</dd></div></dl>
        <div className="v4-table-wrap"><table><caption>逐渠道结算对账</caption><thead><tr><th>渠道</th><th>总票房</th><th>净额</th><th>归属</th><th>公司实收</th></tr></thead><tbody>{work.channel_breakdown.map((channel) => <tr key={channel.window}><th>{windowLabel[channel.window]}{channel.fulfillment ? <small>{fulfillmentLabel[channel.fulfillment]}</small> : null}</th><td>{money(channel.gross)}</td><td>{money(channel.net)}</td><td>{channel.owner === 'company' ? '公司' : '委员会池'}</td><td>{money(channel.company_received)}</td></tr>)}</tbody><tfoot><tr><th>合计</th><td>{money(work.commercial_revenue)}</td><td>{money(work.committee_pool + work.bd_revenue)}</td><td>—</td><td>{money(work.finance_summary.commercial_share)}</td></tr></tfoot></table></div>
        {work.meme_hit !== undefined && <p className={work.meme_hit ? 'v4-positive' : 'v4-fineprint'}>{work.meme_hit ? 'meme 爆款：原创短篇渠道毛收入 ×5 后进入 BD 与委员会分账。' : 'meme 判定未命中：原创短篇按常规渠道收入结算。'}</p>}
        {(work.special_commercial?.length ?? 0) > 0 && <ul className="quiet-list">{work.special_commercial?.map((special) => <li key={special.offer_id}>{specialTypeLabel[special.type]} · {fulfillmentLabel[special.fulfillment]} · 锁定收入结算 {money(special.revenue)} · 前置费 {money(special.prepay_paid)}</li>)}</ul>}
        <p className="v4-fineprint">Archive 为公司应收归因，不另设项目现金池。团队：{work.team.map((member) => member.name).join('、') || '无'}。</p>
        <TeamSnapshotTable team={work.team} caption={`${work.name} · 交付时团队快照`} />
      </article>)}</div>
    </section>}

    {tab === 'ledger' && <section className="v4-section" aria-labelledby="ledger-title">
      <div className="v4-section-title"><div><p className="v4-index">05 / RECONCILIATION</p><h2 id="ledger-title">公司账本</h2></div><p>按周追加的公司现金流水；项目字段仅用于归因。</p></div>
      <div className="v4-ledger-summary"><div><span>期初资金</span><strong>{money(game.finance.opening_funds)}</strong></div><span aria-hidden="true">＋</span><div><span>流水合计</span><strong>{money(ledgerTotal)}</strong></div><span aria-hidden="true">＝</span><div><span>当前现金</span><strong>{money(game.finance.balance)}</strong></div><b className={reconciled ? 'v4-ok' : 'v4-error'}>{reconciled ? '对账通过' : '对账失败'}</b></div>
      <div className="v4-supplier-strip">{reserved.map((supplier) => <div key={text(supplier.id)}><span>{text(supplier.name)}</span><strong>{supplier.used} / {number(supplier.capacity_per_week)}</strong><small>周产能预留</small></div>)}</div>
      <div className="v4-table-wrap"><table><caption>最近 80 笔公司现金流水</caption><thead><tr><th>周</th><th>类目</th><th>项目归因</th><th>对方</th><th>摘要</th><th>金额</th></tr></thead><tbody>{[...game.finance.entries].reverse().slice(0, 80).map((entry) => <tr key={entry.id}><th>{weekLabel(entry.week)}</th><td>{entry.category}</td><td>{entry.work_id ?? '公司'}</td><td>{entry.counterparty ?? '—'}</td><td>{entry.memo}</td><td className={entry.amount < 0 ? 'v4-negative' : 'v4-positive'}>{entry.amount > 0 ? '+' : ''}{money(entry.amount)}</td></tr>)}</tbody></table>{game.finance.entries.length === 0 && <p className="v4-empty">尚无现金流水。</p>}</div>
      <p className="v4-fineprint">渠道费在毛收入到账前扣留；固定前置成本仅记一条 distribution 流水。经济平衡仍待 M7 校准。</p>
    </section>}
    <footer className="v4-footer"><span>V4 / 本地 C++ + WASM</span><span>规则参数仍为 placeholder · 经济平衡未验收</span></footer>
  </main>
}

type Run = (method: Parameters<ReturnType<typeof useGameStoreV4.getState>['command']>[0], input?: Record<string, unknown>) => Promise<boolean>

function WeekRandomReport({ game, report }: { game: V4GameState; report: V4WeekReport | null }) {
  const triggers = report?.project_triggers ?? []
  const workloads = report?.works?.flatMap((work) => (work.assignments ?? []).map((assignment) => ({ work, assignment }))) ?? []
  if (triggers.length === 0 && workloads.length === 0) return null
  return <section className="v4-subsection" aria-labelledby="random-report-title" data-testid="random-report">
    <div className="v4-subheading"><h3 id="random-report-title">本周随机结果</h3><span>{report ? weekLabel(report.week) : ''}</span></div>
    {triggers.length > 0 && <ul className="v4-final-evaluations">
      {triggers.map((trigger, index) => <li key={`${trigger.kind}-${trigger.work_id}-${index}`}>
        {trigger.kind === 'staff_proposal' ? `员工提案：${game.staff.find((member) => member.id === trigger.staff_id)?.name ?? trigger.staff_id} 基于《${game.works.find((work) => work.id === trigger.work_id)?.offer.name ?? trigger.work_id}》第 ${game.works.find((work) => work.id === trigger.work_id)?.episodes.find((episode) => episode.id === trigger.episode_id)?.index ?? '—'} 集完成里程碑提出原创企划。`
          : trigger.kind === 'committee_appeal' ? `委员会诉求：${game.partners.find((partner) => partner.id === trigger.partner_id)?.name ?? trigger.partner_id} 在 ${trigger.checkpoint === 0 ? '50%' : '80%'} 检查点提出中期要求。`
            : `特殊商业机会：${trigger.offer.name}，锁定收入 ${money(trigger.offer.revenue)}，${weekLabel(trigger.offer.expires_week)}前答复。`}
      </li>)}
    </ul>}
    {workloads.length > 0 && <div className="v4-table-wrap"><table>
      <caption>同项目、同员工、同周共享一个工作量波动；实际产出仍受能力、依赖与状态约束</caption>
      <thead><tr><th>作品</th><th>员工</th><th>工作项</th><th>计划</th><th>分配</th><th>实际</th><th>波动</th></tr></thead>
      <tbody>{workloads.map(({ work, assignment }) => <tr key={`${work.work_id}-${assignment.staff_id}-${assignment.item_id}`}>
        <th>{game.works.find((entry) => entry.id === work.work_id)?.offer.name ?? work.work_id}</th>
        <td>{game.staff.find((member) => member.id === assignment.staff_id)?.name ?? assignment.staff_id}</td>
        <td>{assignment.item_id}</td><td>{assignment.planned_points}</td><td>{assignment.allocated_points}</td><td>{assignment.applied_points}</td>
        <td className={assignment.workload_permille >= 1000 ? 'v4-positive' : 'v4-negative'}>{workloadLabel(assignment.workload_permille)}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}

function SeriesPanel({ game }: { game: V4GameState }) {
  const works = new Map(game.archive.works.map((work) => [work.id, work]))
  return <section className="v4-subsection" aria-labelledby="series-title" data-testid="series-panel">
    <div className="v4-subheading"><h3 id="series-title">系列谱系</h3><span>{game.archive.series.length} 个 IP</span></div>
    <p className="v4-fineprint">仅展示核心已归档的 IP 关系；不按标题猜测续作，也不应用尚未标定的继承系数。</p>
    {game.archive.series.length === 0 ? <p className="v4-empty">尚无已交付 IP 系列。无 IP 或已中止作品不会进入系列。</p> : <div className="v4-series-list">{game.archive.series.map((series) => <article className="v4-series-card" key={series.ip_id} data-testid="series-card">
      <header><div><span className="v4-tag">{series.ip_id}</span><h4>{series.title}</h4></div><p>{series.works.length} 部 · 最后交付{weekLabel(series.last_week)}</p></header>
      <div className="v4-table-wrap"><table><caption>按 Archive 交付顺序排列</caption><thead><tr><th>作品</th><th>结束周</th><th>评级</th><th>质量</th><th>公司商业所得</th><th>项目归因利润</th></tr></thead><tbody>{series.works.map((id) => {
        const work = works.get(id)
        return work ? <tr key={id}><th>{work.name}</th><td>{weekLabel(work.end_week)}</td><td>{work.rating}</td><td>{work.quality_score}</td><td>{money(work.finance_summary.commercial_share)}</td><td>{money(work.finance_summary.profit)}</td></tr> : null
      })}</tbody></table></div>
    </article>)}</div>}
  </section>
}

function CommercialRecordsPanel({ game }: { game: V4GameState }) {
  const [records, setRecords] = useState<V4CommercialRecords | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    setRecords(null)
    void commercialRecordsV4(game).then((result) => {
      if (active) setRecords(result)
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : '长期商业记录查询失败。')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [game])

  return <section className="v4-subsection" aria-labelledby="commercial-records-title">
    <div className="v4-subheading"><h3 id="commercial-records-title">长期商业记录</h3><span>{records ? `截至${weekLabel(records.as_of_week)}` : '只读投影'}</span></div>
    <p className="v4-fineprint">按 Archive 顺序累计毛商业收入、公司商业所得和项目归因利润；公司所得不含成功奖励，现金净变化是全周期公司指标，不伪造逐作品现金余额。</p>
    {loading && <p className="v4-empty">正在向真实 WASM 核心查询商业记录…</p>}
    {error && <p className="v4-error" role="alert">长期商业记录不可用：{error}</p>}
    {records && <>
      <div className="v4-ledger-summary" data-testid="commercial-records-totals">
        <div><span>累计毛商业收入</span><strong>{money(records.totals.gross_revenue)}</strong></div>
        <span aria-hidden="true">·</span>
        <div><span>累计公司商业所得</span><strong>{money(records.totals.company_revenue)}</strong></div>
        <span aria-hidden="true">·</span>
        <div><span>累计项目利润</span><strong>{money(records.totals.project_profit)}</strong></div>
        <span aria-hidden="true">·</span>
        <div><span>全周期现金净变化</span><strong>{money(records.net_cash_change)}</strong></div>
      </div>
      <div className="v4-table-wrap"><table data-testid="commercial-records-timeline">
        <caption>逐作品累计时间线 · Archive 顺序 · 正常完成 {records.totals.completed_projects} / 未完成或中止 {records.totals.unfinished_projects}</caption>
        <thead><tr><th>作品</th><th>结束周</th><th>结果</th><th>毛商业收入</th><th>公司商业所得</th><th>项目利润</th><th>累计毛收入</th><th>累计公司所得</th><th>累计项目利润</th></tr></thead>
        <tbody>{records.records.map((record) => <tr key={record.work_id}>
          <th>{record.name}<small>{record.work_id} · {modeLabel(record.mode)}</small></th><td>{weekLabel(record.end_week)}</td>
          <td>{record.completed ? '正常完成' : record.end_reason === 'aborted' ? '主动中止' : '未完成'}{record.forced ? ' · 强制' : ''}</td>
          <td>{money(record.gross_revenue)}</td><td>{money(record.company_revenue)}</td><td>{money(record.project_profit)}</td>
          <td>{money(record.cumulative_gross_revenue)}</td><td>{money(record.cumulative_company_revenue)}</td><td>{money(record.cumulative_project_profit)}</td>
        </tr>)}</tbody>
      </table>{records.records.length === 0 && <p className="v4-empty">尚无 Archive 记录；空档查询不会改变经营状态。</p>}</div>
    </>}
  </section>
}

function FacilityExpansionPanel({ game, busy, run }: { game: V4GameState; busy: boolean; run: Run }) {
  const [feedback, setFeedback] = useState<string | null>(null)
  const level = facilityExpansionLevel(game.company)
  const coreCount = game.staff.filter((member) => member.employment === 'core').length
  const capacity = V4_FACILITY_EXPANSION_CAPACITIES[level]
  const maintenance = V4_FACILITY_EXPANSION_MAINTENANCE[level]
  const maxed = level >= V4_FACILITY_EXPANSION_MAX_LEVEL
  const cost = maxed ? 0 : V4_FACILITY_EXPANSION_UPGRADE_COSTS[level]
  const insufficient = !maxed && level > 0 && game.finance.balance < cost
  const disabled = busy || game.company.status !== 'running' || level === 0 || maxed || insufficient
  const reason = game.company.status !== 'running' ? '公司已停止经营，不能扩建。'
    : level === 0 ? '完成首个正常交付作品后免费解锁 Lv.1。'
      : maxed ? '设施扩建已达到最高等级。'
        : insufficient ? `现金不足，还需 ${money(cost - game.finance.balance)}。` : ''

  useEffect(() => setFeedback(null), [level])

  async function upgrade() {
    if (disabled) return
    const success = await run('upgrade_facility_expansion')
    setFeedback(success ? '设施扩建已生效；新维护费从下次推进周开始结算。' : null)
  }

  return <section className="v4-subsection v4-facility-panel" aria-labelledby="facility-title" data-testid="facility-expansion-panel">
    <div className="v4-subheading"><h3 id="facility-title">设施扩建</h3><span>核心容量 / 升级费用 / 周维护费</span></div>
    <div className="v4-facility-summary">
      <div><span>当前等级</span><strong data-testid="facility-level">Lv.{level}</strong></div>
      <div><span>核心员工</span><strong data-testid="facility-core-count">{coreCount} / {capacity}</strong></div>
      <div><span>当前周维护费</span><strong>{money(maintenance)}</strong></div>
      <div><span>下一级容量</span><strong>{maxed ? '已满级' : V4_FACILITY_EXPANSION_CAPACITIES[level + 1]}</strong></div>
    </div>
    <div className="v4-facility-next">
      <p>{level === 0 ? '首作正常直接交付后免费获得 Lv.1，核心容量提升至 8 人。'
        : maxed ? '所有设施扩建等级已解锁。'
          : `升级至 Lv.${level + 1} 需支付 ${money(cost)}，周维护费变为 ${money(V4_FACILITY_EXPANSION_MAINTENANCE[level + 1])}。`}</p>
      <button className="v4-button v4-primary" data-testid="facility-upgrade" disabled={disabled} onClick={() => void upgrade()}>{level === 0 ? '等待首作解锁' : maxed ? '已达最高等级' : `支付 ${money(cost)} 升级`}</button>
    </div>
    {(reason || feedback) && <p className="v4-fineprint" role="status">{feedback ?? reason}</p>}
    {coreCount > capacity && <p className="v4-error">当前核心员工超出容量；扩建不会强制裁员，但超额时不能新增核心员工。</p>}
    <p className="v4-fineprint">扩建立即生效，不打断进行中的项目，也不要求等待。本切片仅接入容量、升级费用与维护费；具体设施效果尚未实现。</p>
  </section>
}

function StaffGrowthPanel({ game, lastReport, busy, run }: { game: V4GameState; lastReport: V4WeekReport | null; busy: boolean; run: Run }) {
  const reports = new Map(lastReport?.staff.map((entry) => [entry.staff_id, entry]) ?? [])
  const changedCount = lastReport?.staff.filter((entry) => Object.keys(entry.growth.experience_gain).length > 0
    || Object.keys(entry.growth.ability_gain).length > 0 || entry.growth.potential_revealed.length > 0).length ?? 0
  return <section className="v4-section" aria-labelledby="staff-growth-title">
    <div className="v4-section-title"><div><p className="v4-index">03 / STAFF GROWTH</p><h2 id="staff-growth-title">员工成长</h2></div><p>只有实际正产出才获得经验；主责与协力系数由核心结算，潜力未揭示时不显示上限。</p></div>
    <FacilityExpansionPanel game={game} busy={busy} run={run} />
    <div className="v4-growth-receipt" role="status" aria-live="polite">
      <strong>{lastReport ? `最近推进回执 · ${weekLabel(lastReport.week)}结算` : '尚无周结算回执'}</strong>
      <span>{lastReport ? ` · ${changedCount > 0 ? `${changedCount} 名员工获得经验或潜力揭示` : '本次推进没有员工成长变化'}` : '推进本周后，这里会显示经验、能力升级与潜力揭示。'}</span>
    </div>
    <div className="v4-growth-grid">{game.staff.map((member) => {
      const growth = reports.get(member.id)?.growth
      const project = game.works.find((work) => work.id === member.assignment_work_id)
      return <article className="v4-growth-card" key={member.id}>
        <header><div><span className="v4-tag">{member.employment === 'temporary' ? 'TEMPORARY' : member.role}</span><h3>{member.name}</h3><p>{project?.offer.name ?? '公司空闲'} · 疲劳 {member.fatigue} · 士气 {member.morale}</p></div><span className="v4-seal">{member.employment === 'temporary' ? '临时' : '核心'}</span></header>
        {member.employment === 'temporary' && <p className="v4-fineprint">临时员工不进入长期成长，结项后退出名册。</p>}
        <div className="v4-ability-list">{V4_ABILITIES.map((ability) => {
          const current = member.abilities[ability]
          const revealed = member.revealed_potential[ability]
          const potential = member.potential[ability]
          const maxed = revealed && current >= potential
          const experienceGain = growth?.experience_gain[ability] ?? 0
          const abilityGain = growth?.ability_gain[ability] ?? 0
          const justRevealed = growth?.potential_revealed.includes(ability) ?? false
          return <div className={`v4-ability-row ${maxed ? 'is-maxed' : ''}`} key={ability}>
            <div className="v4-ability-heading"><span>{abilityLabel[ability]}</span><strong>{current}{revealed ? ` / ${potential}` : ''}{maxed ? ' MAX' : ''}</strong></div>
            {revealed ? <progress max={100} value={current} aria-label={`${member.name} ${abilityLabel[ability]} 潜力进度`} /> : <div className="v4-growth-hidden" aria-hidden="true" />}
            <small>经验 {experienceText(member.experience[ability])}{revealed ? maxed ? ' · 已触顶' : '' : ' · 潜力未揭示'}</small>
            {(experienceGain > 0 || abilityGain > 0 || justRevealed) && <div className="v4-growth-badges">
              {experienceGain > 0 && <span>EXP +{experienceText(experienceGain)}</span>}
              {abilityGain > 0 && <span>能力 +{abilityGain}</span>}
              {justRevealed && <span>潜力揭示</span>}
            </div>}
          </div>
        })}</div>
      </article>
    })}</div>
    {game.staff.length === 0 && <p className="v4-empty">当前没有在册员工。</p>}
  </section>
}

function CompanyResultPanel({ result, works }: { result: V4CompanyResult; works: V4WorkRecord[] }) {
  const workNames = new Map(works.map((work) => [work.id, work.name]))
  const workName = (id: string | null) => id === null ? '暂无代表作' : workNames.get(id) ?? id
  const positive = result.evaluations.filter((entry) => entry.polarity === 'positive')
  const negative = result.evaluations.filter((entry) => entry.polarity === 'negative')
  const revealedMaxed = result.team.core_members.reduce((sum, member) => sum
    + member.maxed_dimensions.filter((ability) => member.revealed_potential[ability]).length, 0)
  const scores = [
    { label: '作品质量', value: result.overall.quality, max: 20, note: '全部归档作品平均质量' },
    { label: '公司财务', value: result.overall.finance, max: 20, note: '期初资金与净现金变化' },
    { label: '行业影响', value: result.overall.influence, max: 15, note: '最终声望与正常完成作品数' },
    { label: '核心团队', value: result.overall.team, max: 15, note: '能力 10 分＋经验成熟度 5 分' },
  ]
  return <section className="v4-company-result" aria-labelledby="company-result-title" data-testid="company-result">
    <header className="v4-final-heading">
      <div>
        <p className="v4-index">FINAL REPORT / M5</p>
        <span className="v4-tag">{endReasonLabel[result.reason]}</span>
        <h2 id="company-result-title">公司经营总结</h2>
        <p>经营 {result.weeks} 周 · 归档 {result.total_projects} 部作品 · 净现金变化 {money(result.net_cash_change)}</p>
      </div>
      <div className="v4-final-ending">
        <span>公司综合结局</span>
        <strong data-testid="company-ending">{result.overall.ending}</strong>
        <small>基础结局 {result.overall.base_ending} · 成就晋升 +{result.overall.achievement_promotions}</small>
      </div>
    </header>

    <div className="v4-candidate-model">
      <div><strong>候选评价模型</strong><span>{result.overall.evaluation_model.id} · {result.overall.evaluation_model.status}</span></div>
      <p>质量 20＋财务 20＋影响 15＋团队 15，满分 70。权重、门槛与成就倍率尚未冻结，不代表经济平衡验收。</p>
    </div>

    <dl className="v4-final-stats">
      <div><dt>最终资金</dt><dd>{money(result.final_funds)}</dd></div>
      <div><dt>最终声望</dt><dd>{result.reputation}</dd></div>
      <div><dt>正常完成</dt><dd>{result.commercial.completed_projects} 部</dd></div>
      <div><dt>未正常完成</dt><dd>{result.commercial.unfinished_projects} 部</dd></div>
      <div><dt>累计毛商业收入</dt><dd>{money(result.commercial.gross_revenue)}</dd></div>
      <div><dt>累计公司商业所得</dt><dd>{money(result.commercial.company_revenue)}</dd></div>
      <div><dt>累计项目利润</dt><dd>{money(result.commercial.project_profit)}</dd></div>
      <div><dt>归档作品</dt><dd>{result.total_projects} 部</dd></div>
    </dl>

    <section className="v4-final-section" aria-labelledby="company-score-title">
      <div className="v4-subheading"><h3 id="company-score-title">四维评价</h3><span>{result.overall.score} / {result.overall.max_score}</span></div>
      <div className="v4-final-score-layout">
        <div className="v4-final-score-grid">{scores.map((item) => <article className="v4-final-score" key={item.label}>
          <div><span>{item.label}</span><strong>{item.value}<small> / {item.max}</small></strong></div>
          <progress max={item.max} value={item.value} aria-label={`${item.label}得分`} />
          <p>{item.note}</p>
        </article>)}</div>
        <aside className="v4-portfolio-rating">
          <span>作品平均质量评级</span>
          <strong data-testid="portfolio-rating">{result.rating}</strong>
          <p>仅按全部 Archive 作品质量均值计算，与左侧公司综合结局不是同一指标。</p>
        </aside>
      </div>
    </section>

    <section className="v4-final-section" aria-labelledby="company-best-title">
      <div className="v4-subheading"><h3 id="company-best-title">最佳作品</h3><span>全部归档最高质量 · 同分取最先归档</span></div>
      {result.best_work ? <article className="v4-final-best">
        <div className="v4-rating"><span>作品评级</span><strong>{result.best_work.rating}</strong></div>
        <div><h4>{result.best_work.name}</h4><p>质量 {result.best_work.quality_score} · {result.best_work.id}</p></div>
        <div className="v4-final-best-team"><span>当时团队</span><p>{result.best_work.team.map((member) => member.name).join('、') || '无团队成员记录'}</p></div>
        <div className="v4-final-best-team-details"><TeamSnapshotTable team={result.best_work.team} caption={`${result.best_work.name} · 最佳作品团队快照`} /></div>
      </article> : <p className="v4-empty">没有形成作品归档，暂无最佳作品。</p>}
    </section>

    <section className="v4-final-section" aria-labelledby="company-evaluations-title">
      <div className="v4-subheading"><h3 id="company-evaluations-title">经营评价</h3><span>正负评价可并存；仅成就评价按候选模型跨档，风险评价不直接降档</span></div>
      <div className="v4-final-evaluations">
        <article className="v4-final-evaluation is-positive"><h4>积极评价</h4>{positive.length > 0 ? <ul>{positive.map((entry) => <li key={entry.code}>{entry.label}</li>)}</ul> : <p>本次没有积极评价。</p>}</article>
        <article className="v4-final-evaluation is-negative"><h4>风险与遗憾</h4>{negative.length > 0 ? <ul>{negative.map((entry) => <li key={entry.code}>{entry.label}</li>)}</ul> : <p>本次没有负面评价。</p>}</article>
      </div>
    </section>

    <section className="v4-final-section" aria-labelledby="company-team-title">
      <div className="v4-subheading"><h3 id="company-team-title">核心员工终局</h3><span>终局仍在册快照</span></div>
      <dl className="v4-final-stats v4-final-staff-summary">
        <div><dt>核心员工</dt><dd>{result.team.core_staff_count} 人</dd></div>
        <div><dt>临时员工</dt><dd>{result.team.temporary_staff_count} 人</dd></div>
        <div><dt>平均能力</dt><dd>{result.team.average_ability}</dd></div>
        <div><dt>当前等级经验进度</dt><dd>{experienceText(result.team.current_experience)}</dd></div>
        <div><dt>已揭示潜力维度</dt><dd>{result.team.revealed_potential_dimensions}</dd></div>
        <div><dt>触顶维度</dt><dd>{revealedMaxed}</dd></div>
      </dl>
      <p className="v4-fineprint">当前等级经验仅是升级阈值内的进度总和，不是终身累计经验；潜力数值未写入终局契约，已揭示维度不补猜上限。</p>
      {result.team.core_members.length === 0 ? <p className="v4-empty">终局时没有在册核心员工。</p> : <div className="v4-final-staff-grid">{result.team.core_members.map((member) => <article className="v4-final-staff-card" key={member.id}>
        <header><div><span className="v4-tag">{member.role}</span><h4>{member.name}</h4><p>代表作：{workName(member.representative_work_id)}</p></div><span className="v4-seal">核心</span></header>
        <p className="v4-final-works">参与作品：{member.works.length > 0 ? member.works.map(workName).join('、') : '无'}</p>
        <div className="v4-ability-list">{V4_ABILITIES.map((ability) => {
          const revealed = member.revealed_potential[ability]
          const maxed = revealed && member.maxed_dimensions.includes(ability)
          return <div className={`v4-ability-row ${maxed ? 'is-maxed' : ''}`} key={ability}>
            <div className="v4-ability-heading"><span>{abilityLabel[ability]}</span><strong>{member.abilities[ability]}{maxed ? ' MAX' : ''}</strong></div>
            {revealed ? <progress max={100} value={member.abilities[ability]} aria-label={`${member.name} ${abilityLabel[ability]} 终局能力`} /> : <div className="v4-growth-hidden" aria-hidden="true" />}
            <small>当前经验 {experienceText(member.experience[ability])} · {revealed ? '潜力已揭示' : '潜力未揭示'}</small>
          </div>
        })}</div>
      </article>)}</div>}
      <p className="v4-fineprint">快照仅覆盖终局仍在公司的核心员工，不虚构已离职员工的最终状态或个人命运。</p>
    </section>
  </section>
}

function ProjectPanel({ game, work, busy, run }: { game: V4GameState; work: V4Project; busy: boolean; run: Run }) {
  const [confirmAbort, setConfirmAbort] = useState(false)
  const progress = progressOf(work)
  const gates = itemsOf(work).filter((item) => item.is_gate)
  const ready = gates.length > 0 && gates.every((item) => item.work_done * 1000 >= item.deliver_at * item.work_total)
  const changePlan = (patch: Partial<V4Project['plan']>) => run('set_work_plan', { work_id: work.id, plan: { ...work.plan, ...patch } })
  useEffect(() => setConfirmAbort(false), [work.id])
  return <article className="v4-project-panel">
    <header className="v4-project-heading"><div><span className="v4-tag">{modeLabel(work.mode)} · {work.id}</span><h3>{work.offer.name}</h3><p>{weekLabel(work.opened_week)}开工 · {weekLabel(work.deadline_week)}截止 · 监督 {game.staff.find((member) => member.id === work.supervisor_staff_id)?.name ?? '空缺'}</p></div><div className="v4-progress"><strong>{progress.percent}%</strong><span>{progress.done} / {progress.total} 工作点</span></div></header>
    <progress max={100} value={progress.percent} aria-label={`${work.offer.name} 制作进度`} />
    <div className="v4-plan-grid"><label>强度<select value={work.plan.intensity} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ intensity: event.target.value })}><option value="low">低</option><option value="standard">标准</option><option value="high">高</option></select></label><label>取向<select value={work.plan.focus} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ focus: event.target.value })}><option value="quality">质量</option><option value="schedule">进度</option><option value="cost">成本</option></select></label><label>外包方针<select value={work.plan.outsourcing} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ outsourcing: event.target.value })}><option value="none">不外包</option><option value="gap_fill">补缺</option><option value="aggressive">积极</option></select></label><label className="v4-check"><input type="checkbox" checked={work.plan.overtime} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ overtime: event.target.checked })} />允许加班</label></div>
    {work.special_commercial_offer && <section className="v4-subsection v4-special-commercial" aria-labelledby={`special-${work.id}`} data-testid="special-commercial-offer">
      <div className="v4-subheading"><h4 id={`special-${work.id}`}>特殊商业机会 · {work.special_commercial_offer.name}</h4><span>{weekLabel(work.special_commercial_offer.expires_week)}前答复</span></div>
      <dl className="v4-final-stats">
        <div><dt>锁定收入</dt><dd>{money(work.special_commercial_offer.revenue)}</dd></div>
        <div><dt>前置费</dt><dd>{money(work.special_commercial_offer.upfront_cost)}</dd></div>
        <div><dt>履约工作</dt><dd>{work.special_commercial_offer.work_points} 点</dd></div>
        <div><dt>宽限期</dt><dd>截止后 {work.special_commercial_offer.grace_weeks} 周</dd></div>
      </dl>
      <div className="v4-event-options">
        <button className="v4-button v4-primary" disabled={busy || work.status !== 'producing' || game.company.status !== 'running' || game.finance.balance < work.special_commercial_offer.upfront_cost} onClick={() => run('respond_special_commercial', { work_id: work.id, accept: true })}>接受并支付前置费</button>
        <button className="v4-button" disabled={busy || work.status !== 'producing' || game.company.status !== 'running'} onClick={() => run('respond_special_commercial', { work_id: work.id, accept: false })}>拒绝机会</button>
      </div>
      <p className="v4-fineprint">接受后冻结收入并增加履约工作项；不阻塞经营周。按期完成拿满锁定收入，宽限完成拿 75%，中止或超宽限为 0。</p>
    </section>}
    {(work.special_commercial_contracts?.length ?? 0) > 0 && <section className="v4-subsection" aria-labelledby={`special-contracts-${work.id}`}>
      <div className="v4-subheading"><h4 id={`special-contracts-${work.id}`}>已接受特殊商业履约</h4><span>{work.special_commercial_contracts?.length} 项</span></div>
      <ul className="quiet-list">{work.special_commercial_contracts?.map((contract) => <li key={contract.item_id}>{specialTypeLabel[contract.offer.type]} · {weekLabel(contract.accepted_week)}接受 · 前置费 {money(contract.prepay_paid)} · 工作项 {contract.item_id}</li>)}</ul>
    </section>}
    <div className="v4-project-columns"><section aria-labelledby={`staff-${work.id}`}><div className="v4-subheading"><h4 id={`staff-${work.id}`}>人员归属</h4><span>专属占用</span></div>{game.staff.map((member) => {
      const supervisor = work.supervisor_staff_id === member.id
      return <label className="v4-staff-row" key={member.id}><span><strong>{member.name}</strong><small>{member.role} · 疲劳 {member.fatigue} · {money(member.weekly_salary)}/周</small></span><select aria-label={`${member.name} 所属项目`} value={member.assignment_work_id ?? ''} disabled={busy || supervisor || work.status !== 'producing'} onChange={(event) => run('assign_staff', { staff_id: member.id, work_id: event.target.value || null })}><option value="">公司空闲</option>{game.works.filter((entry) => entry.status === 'producing').map((entry) => <option value={entry.id} key={entry.id}>{entry.offer.name}</option>)}</select>{supervisor && <small className="v4-fineprint">监督岗位需先补位才能调离</small>}</label>
    })}</section><section aria-labelledby={`items-${work.id}`}><div className="v4-subheading"><h4 id={`items-${work.id}`}>工作项</h4><span>{gates.filter((item) => item.work_done * 1000 >= item.deliver_at * item.work_total).length}/{gates.length} 门槛</span></div><div className="v4-item-list">{itemsOf(work).map((item) => <div key={item.id} className={item.is_gate ? 'is-gate' : ''}><span>{item.key}{item.is_gate ? ' / 门槛' : ''}<small>{abilityLabel[item.ability]} · {item.deliver_at / 10}% 交付阈值</small></span><strong>{item.work_done}/{item.work_total}</strong></div>)}</div></section></div>
    {work.status === 'producing' && <div className="v4-project-actions">
      <button className="v4-button v4-primary" disabled={busy || !ready || game.company.status !== 'running'} onClick={() => run('deliver_work', { work_id: work.id })}>交付作品<small>{ready ? '门槛已达成' : '仍有门槛未达成'}</small></button>
      <button className="v4-button v4-abort" disabled={busy || game.company.status !== 'running' || game.company.week > work.deadline_week} onClick={() => setConfirmAbort(true)}>中止项目</button>
    </div>}
    {confirmAbort && work.status === 'producing' && <div className="v4-danger v4-abort-confirm">
      <p>中止会立即结算退款、违约金与声望惩罚并写入 Archive；若结算导致现金不足，将进入破产终局。</p>
      <button className="v4-button" disabled={busy} onClick={async () => {
        const success = await run('abort_work', { work_id: work.id })
        if (success) setConfirmAbort(false)
      }}>确认中止</button>
      <button className="v4-text-button" disabled={busy} onClick={() => setConfirmAbort(false)}>取消中止</button>
    </div>}
  </article>
}

function RecruitmentPanel({ game, busy, run }: { game: V4GameState; busy: boolean; run: Run }) {
  const temporaryWork = game.works.find((work) => work.status === 'producing')
  return <>
    <section className="v4-subsection" aria-labelledby="recruit-title"><div className="v4-subheading"><h3 id="recruit-title">核心招聘</h3><button className="v4-text-button" disabled={busy || game.company.status !== 'running' || game.recruitment.last_scout_week === game.company.week} onClick={() => run('scout')}>本周招募</button></div>
      {game.recruitment.pool.length === 0 ? <p className="v4-empty">核心招聘池为空。每周可招募一次候选人。</p> : <div className="v4-recruit-list">{game.recruitment.pool.map((candidate) => <article key={candidate.staff.id}><div><strong>{candidate.staff.name}</strong><span>{candidate.staff.role} · {candidate.staff.talent_type}</span><small>主能力 {Math.max(...Object.values(candidate.staff.abilities))} · {potentialSummary(candidate.staff)} · 签约费 {money(candidate.staff.signing_fee)}{candidate.expires_week !== null ? ` · W${candidate.expires_week} 到期` : ''}</small></div><button className="v4-button" disabled={busy || game.company.status !== 'running'} onClick={() => run('hire_core', { staff_id: candidate.staff.id })}>签约核心</button></article>)}</div>}
      <p className="v4-fineprint">核心候选只通过核心招聘池签约；临时候选不会进入此池。</p>
    </section>
    <section className="v4-subsection" aria-labelledby="temporary-recruit-title"><div className="v4-subheading"><h3 id="temporary-recruit-title">临时候选</h3><span>独立供给源</span></div>
      {game.temporary_candidates.length === 0 ? <p className="v4-empty">暂无临时候选。核心会从独立供给源补充。</p> : <div className="v4-recruit-list">{game.temporary_candidates.map((candidate) => <article key={candidate.staff.id}><div><strong>{candidate.staff.name}</strong><span>{candidate.staff.role} · {candidate.staff.talent_type}</span><small>主能力 {Math.max(...Object.values(candidate.staff.abilities))} · 签约费 {money(candidate.staff.signing_fee)}</small></div><button className="v4-button" disabled={busy || !temporaryWork || game.company.status !== 'running'} onClick={() => { if (temporaryWork) void run('hire_temporary', { work_id: temporaryWork.id, candidate_id: candidate.staff.id }) }}>签约临时<small>{temporaryWork ? `加入 ${temporaryWork.offer.name}` : '需先在制项目'}</small></button></article>)}</div>}
      <p className="v4-fineprint">临时员工绑定首个在制项目，占用公司弹性工位；合同结束周随项目延期同步。</p>
    </section>
  </>
}

function SupplierPanel({ game, work, busy, run }: { game: V4GameState; work: V4Project | null; busy: boolean; run: Run }) {
  const items = useMemo(() => {
    if (!work) return []
    const all = new Map(itemsOf(work).map((item) => [item.id, item]))
    return [...all.values()].filter((item) => item.outsourceable && !item.is_gate && item.work_done < item.work_total && item.deps.every((id) => {
      const dependency = all.get(id)
      return dependency && dependency.work_done * 1000 >= dependency.deliver_at * dependency.work_total
    }))
  }, [work])
  const [itemId, setItemId] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [amount, setAmount] = useState(1)
  const [mode, setMode] = useState<'normal' | 'emergency'>('normal')
  const item = items.find((entry) => entry.id === itemId) ?? items[0]
  const suppliers = game.suppliers.filter((supplier) => number(supplier.unlocked_week) <= game.company.week)
  const supplier = suppliers.find((entry) => entry.id === supplierId && (entry.specialties as string[] ?? []).includes(item?.ability)) ?? suppliers.find((entry) => (entry.specialties as string[] ?? []).includes(item?.ability))
  useEffect(() => {
    setItemId(items[0]?.id ?? '')
    setSupplierId('')
    setAmount(1)
  }, [work?.id])
  const reserved = game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === supplier?.id).reduce((sum, contract) => sum + number(contract.weekly_cap), 0)
  const room = item ? item.work_total - item.work_done - game.contracts.filter((contract) => contract.status === 'active' && contract.item_id === item.id).reduce((sum, contract) => sum + number(contract.work_total) - number(contract.work_done), 0) : 0
  const capacity = supplier ? number(supplier.capacity_per_week) - reserved : 0
  const fee = supplier && amount > 0 ? Math.floor(amount * number(supplier.price_per_unit) * (mode === 'emergency' ? 1.4 : 1)) : 0
  if (!work || work.status !== 'producing') return null
  return <section className="v4-subsection" aria-labelledby="outsource-title"><div className="v4-section-title"><div><p className="v4-index">SHARED CAPACITY</p><h3 id="outsource-title">外包签约</h3></div><p>签约时全额预付；正常与加急共用供应商周产能。</p></div>
    <form className="v4-outsource-form" onSubmit={(event) => { event.preventDefault(); if (item && supplier) run('sign_outsourcing', { work_id: work.id, item_id: item.id, supplier_id: supplier.id, work_total: amount, mode }) }}>
      <label>工作项<select value={item?.id ?? ''} onChange={(event) => { setItemId(event.target.value); setSupplierId('') }}>{items.map((entry) => <option key={entry.id} value={entry.id}>{entry.id} · {abilityLabel[entry.ability]} · 余 {entry.work_total - entry.work_done}</option>)}</select></label>
      <label>供应商<select value={text(supplier?.id, '')} onChange={(event) => setSupplierId(event.target.value)}>{suppliers.filter((entry) => (entry.specialties as string[] ?? []).includes(item?.ability)).map((entry) => <option key={text(entry.id)} value={text(entry.id)}>{text(entry.name)} · 余 {number(entry.capacity_per_week) - game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === entry.id).reduce((sum, contract) => sum + number(contract.weekly_cap), 0)}</option>)}</select></label>
      <label>工作量<input type="number" min={1} max={Math.max(1, Math.min(room, capacity))} value={amount} onChange={(event) => setAmount(Number(event.target.value))} /></label>
      <label>模式<select value={mode} onChange={(event) => setMode(event.target.value as 'normal' | 'emergency')}><option value="normal">正常</option><option value="emergency">加急 ×1.4</option></select></label>
      <div className="v4-quote"><span>预付报价</span><strong>{money(fee)}</strong><small>可用产能 {capacity}</small></div>
      <button className="v4-button v4-primary" disabled={busy || !item || !supplier || amount < 1 || amount > Math.min(room, capacity) || fee > game.finance.balance}>签约并预留产能</button>
    </form>
    <div className="v4-contract-list">{game.contracts.filter((contract) => contract.status === 'active').map((contract) => <div key={text(contract.id)}><strong>{text(game.suppliers.find((supplier) => supplier.id === contract.supplier_id)?.name)}</strong><span>{text(game.works.find((entry) => entry.id === contract.work_id)?.offer.name)} · {text(contract.item_id)}</span><span>{number(contract.work_done)}/{number(contract.work_total)} · 周预留 {number(contract.weekly_cap)}</span></div>)}</div>
  </section>
}

function ClosingPanel({ game, busy, run, confirmClose, setConfirmClose }: { game: V4GameState; busy: boolean; run: Run; confirmClose: boolean; setConfirmClose: (value: boolean) => void }) {
  return <section className="v4-subsection" aria-labelledby="closing-title"><div className="v4-subheading"><h3 id="closing-title">交付与终局</h3><span>{game.company.status}</span></div>
    {game.company.status === 'running' && (confirmClose ? <div className="v4-danger"><p>关闭后不能再制作，所有未交付项目将进入结清流程。</p><button className="v4-button" disabled={busy} onClick={() => { run('end_company'); setConfirmClose(false) }}>确认结束经营</button><button className="v4-text-button" onClick={() => setConfirmClose(false)}>继续经营</button></div> : <button className="v4-text-button" disabled={busy || game.events.pending.length > 0} onClick={() => setConfirmClose(true)}>结束公司经营</button>)}
    {game.works.filter((work) => work.status === 'delivering').map((work) => <div className="v4-delivery-row" key={work.id}><span>{work.offer.name} · 待结清</span><button className="v4-button" disabled={busy} onClick={() => run('finalize_delivery', { work_id: work.id })}>结清交付</button></div>)}
    {game.company.status === 'ended' && !game.archive.company_result && <button className="v4-button v4-primary" disabled={busy} onClick={() => run('finalize_company')}>生成经营总结</button>}
  </section>
}
