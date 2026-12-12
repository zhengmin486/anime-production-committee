import { useEffect, useMemo, useState } from 'react'
import { useGameStoreV4 } from '../stores/gameStoreV4'
import { commercialRecordsV4, previewNextWeekV4 } from '../services/gameV4'
import { companyReputationProfile, type V4CommercialRecords, type V4WeekPreview, type V4WeekPreviewCash, type V4WeekPreviewCashDriver, type V4CompanyResult, type V4CooperationMode, type V4PartnershipChannel, type V4TeamMember, type V4WorkRecord } from '../types/gameV4'
import { V4_ABILITIES, V4_FACILITY_EXPANSION_CAPACITIES, V4_FACILITY_EXPANSION_MAX_LEVEL, V4_FACILITY_EXPANSION_MAINTENANCE, V4_FACILITY_EXPANSION_UPGRADE_COSTS, facilityExpansionLevel, type V4GameState, type V4JsonObject, type V4Project, type V4Staff, type V4WeekReport, type V4WorkItem } from '../types/gameV4State'
import { genreHeatLevel, type HeatTable } from '../services/genreHeat'
import './V4Workbench.css'

const money = (value: number) => `¥${value.toLocaleString('zh-CN')}`
const number = (value: unknown) => Number(value ?? 0)
const text = (value: unknown, fallback = '—') => typeof value === 'string' && value ? value : fallback
const modeLabel = (mode: V4CooperationMode) => mode === 'committee' ? '委员会' : '承制'
const windowLabel: Record<V4PartnershipChannel, string> = {
  domestic_streaming: '国内流媒体', overseas: '海外', merchandise: '衍生品', music: '音乐', tv: '电视', bd_dvd: 'BD/DVD', publishing: '出版',
}
const abilityLabel: Record<string, string> = {
  planning: '企划', direction: '演出', original_art: '原画', animation: '动画',
  photography: '摄影', sound: '声音', coordination: '统筹',
}
const workStatus: Record<string, string> = { producing: '制作中', delivering: '待结清', delivered: '已交付', aborted: '已中止' }
const endReasonLabel: Record<V4CompanyResult['reason'], string> = { voluntary: '主动结束', time_limit: '十年期满', bankrupt: '破产清算' }
const stageLabel: Record<string, string> = {
  content_design: '内容设计', storyboard_key_animation: '分镜与原画', animation: '动画',
  art_visual: '美术与视觉', photography_editing: '摄影与剪辑', sound_delivery: '音响与交付',
}
const strategyLabel: Record<string, string> = { none: '不外包', gap_fill: '补缺', aggressive: '积极' }
const cashDriverLabel: Record<V4WeekPreviewCashDriver['category'], string> = {
  salary: '工资', temporary: '临时员工', operations: '运营', production: '制作费', overtime: '加班', polish: '专项打磨',
}
const cashBandLabel: Record<V4WeekPreviewCash['runway_band'], string> = {
  no_burn: '无刚性支出', under_one: '不足 1 周', one_to_three: '约 1–3 周', three_to_eight: '约 3–8 周', over_eight: '8 周以上',
}
const heatLabel: Record<string, string> = { boom: '火爆', high: '高热', mid: '平稳', low: '低迷' }
// C-17：题材经显式映射加权后取档位；未映射题材显示占位符，不默认成"平稳"。
const genreHeatText = (heat: HeatTable, genre: string) => {
  const level = genreHeatLevel(heat, genre)
  return level ? heatLabel[level] : '—'
}
const settlementLabel: Record<string, string> = { completed: '正常完成', deadline: '到期强制交付', aborted: '主动中止', company_closed: '关闭结清' }
const productionSpecTag = (blueprintId: string) => blueprintId.endsWith('_high_spec') ? '高规格制作' : null
// 续作继承读的是 BD 渠道明细里的候选档位结果；旧档缺字段按 1000‰ 中性显示，不反推补齐。
const bdLine = (work: V4WorkRecord) => work.channel_breakdown.find((line) => line.window === 'bd_dvd')
const seriesFactorLabel = (work: V4WorkRecord) => {
  const line = bdLine(work)
  if (!line) return '—'
  const factor = line.series_factor ?? 1000
  return `${factor === 1000 ? '中性' : '继承'} ×${(factor / 1000).toFixed(3)}`
}
const BdInheritanceNote = ({ work }: { work: V4WorkRecord }) => {
  const line = bdLine(work)
  if (!line || typeof line.quality_factor !== 'number') return null
  return <p className="v4-fineprint">{`BD 质量兑现率 ${line.quality_factor}‰ · 前作继承系数 ${line.series_factor ?? 1000}‰（候选档位，正式标定留给 M7）`}</p>
}
const objectsOf = (value: unknown): V4JsonObject[] => Array.isArray(value)
  ? value.filter((entry): entry is V4JsonObject => typeof entry === 'object' && entry !== null)
  : []
const experienceText = (value: number) => (value / 10).toFixed(1).replace(/\.0$/, '')
const potentialSummary = (member: V4Staff) => {
  const revealed = V4_ABILITIES.filter((ability) => member.revealed_potential[ability]).map((ability) => member.potential[ability])
  return revealed.length > 0 ? `已揭示潜力 ${Math.min(...revealed)}–${Math.max(...revealed)}` : '潜力未揭示'
}

function itemsOf(work: V4Project): V4WorkItem[] {
  return [...work.common.items, ...work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items))]
}

function productionUnitLabel(scale: string | undefined, episodeIndex: number, isCommon = false): string {
  if (scale === 'movie') return isCommon ? '前期准备' : '整片'
  return isCommon || episodeIndex <= 0 ? '公共制作' : `第 ${episodeIndex} 集`
}

// §11.2：人工指派锁只反映核心状态；已完结项仍列出，避免下拉框丢失当前值。
function lockableItemsOf(work: V4Project): V4WorkItem[] {
  const locked = new Set((work.plan.item_locks ?? []).map((lock) => lock.item_id))
  return itemsOf(work).filter((item) => item.work_done < item.work_total || locked.has(item.id))
}

const lockedItemOf = (work: V4Project, staffId: string) => (work.plan.item_locks ?? []).find((lock) => lock.staff_id === staffId)?.item_id ?? ''

const signedMoney = (value: number) => `${value < 0 ? '-' : '+'}${money(Math.abs(value))}`

function WeekReceiptPanel({ game, report }: { game: V4GameState; report: V4WeekReport | null }) {
  if (!report) return null
  const funds = (report.funds ?? {}) as V4JsonObject
  const costs = (funds.costs ?? {}) as V4JsonObject
  const works = objectsOf(report.works)
  const outsourcing = objectsOf(report.outsourcing)
  const outsourcingPlan = objectsOf(report.outsourcing_plan)
  const settlements = objectsOf(report.settlements)
  const staffLines = Array.isArray(report.staff) ? report.staff : []
  const expiredEvents = objectsOf(((report.events ?? {}) as V4JsonObject).expired)
  const bankrupt = report.bankrupt === true
  const gap = number(report.gap)
  // 交付结算发生在作品移出在制列表之后：先查在制，再查 Archive，避免结算表退化成显示 work_id。
  const workName = (id: unknown) => text(
    game.works.find((work) => work.id === id)?.offer.name
      ?? game.archive.works.find((work) => work.id === id)?.name,
    text(id),
  )
  const supplierName = (id: unknown) => text(game.suppliers.find((supplier) => supplier.id === id)?.name, text(id))
  const resultLabel: Record<string, string> = { normal: '正常交付', delivered: '正常交付', delay: '延误', rework: '返工' }

  // 工作项归属：核心回执只给 item_id，界面用当前项目结构还原到「作品 / 生产单元 / 阶段」。
  const itemMeta = new Map<string, { work: string; unit: string; stage: string | null; key: string }>()
  for (const work of game.works) {
    for (const item of work.common.items) itemMeta.set(item.id, { work: work.offer.name, unit: productionUnitLabel(work.offer.scale, 0, true), stage: null, key: item.key })
    for (const episode of work.episodes) {
      for (const stage of episode.stages) {
        for (const item of stage.items) itemMeta.set(item.id, { work: work.offer.name, unit: productionUnitLabel(work.offer.scale, episode.index), stage: stage.key, key: item.key })
      }
    }
  }
  const itemLines = works.flatMap((line) => objectsOf(line.items).map((item) => {
    const id = text(item.item_id)
    const meta = itemMeta.get(id)
    return {
      id, work: meta?.work ?? workName(line.work_id), unit: meta?.unit ?? '未知生产单元',
      stage: meta?.stage ?? null, key: meta?.key ?? id.split('.').pop() ?? id, points: number(item.points), qualityGain: number(item.quality_gain),
    }
  })).filter((line) => line.points !== 0 || line.qualityGain !== 0)
  const expiredLines = expiredEvents.map((entry) => {
    const active = game.works.find((candidate) => candidate.id === entry.work_id)
    const archived = game.archive.works.find((candidate) => candidate.id === entry.work_id)
    const pending = game.events.pending.find((event) => event.event_id === entry.event_id && event.work_id === entry.work_id)
    const option = pending?.options.find((candidate) => candidate.id === entry.option_id)
    return {
      key: `${text(entry.work_id)}.${text(entry.event_id)}`,
      work: active?.offer.name ?? archived?.name ?? text(entry.work_id),
      event: pending?.name ?? text(entry.event_id),
      option: option?.label ?? text(entry.option_id),
    }
  })
  return <section className="v4-subsection" aria-labelledby="week-receipt-title" data-testid="week-receipt">
    <div className="v4-subheading"><h3 id="week-receipt-title">本周结算</h3><span>第 {number(report.week)} 周核心回执</span></div>
    <p className="v4-fineprint">现金变化、六类支出、工作项产出、外包与交付结算都来自核心回执；界面不另算预测。其中的「制作费」只算本周项目侧制作消耗（周制作费 + 加班附加 + 打磨附加），不含公司级企划定金；公司账本里另有一个同名的现金类目，两者统计范围不同，不能相加。</p>
    {bankrupt && <div className="v4-danger" role="alert" data-testid="week-receipt-gap">
      <p>刚性支出预检失败，本周未提交：结算后现金 {money(number(funds.balance))}，下周刚性支出缺口 {money(gap)}。核心已按破产流程关闭公司。</p>
      <p>该周不提交、不记账、不生产，因此没有支出与产出流水；缺口由核心预检直接给出，不是界面推算。</p>
    </div>}
    <div className="v4-dashboard">
      <div className="v4-metric"><span>现金变化</span><strong className={number(funds.delta) < 0 ? 'v4-negative' : 'v4-positive'}>{signedMoney(number(funds.delta))}</strong><small>周结算后余额 {money(number(funds.balance))}</small></div>
      {([['salary', '工资'], ['temporary', '临时员工'], ['operations', '运营'], ['production', '制作费'], ['overtime', '加班'], ['polish', '专项打磨']] as const).map(([key, label]) =>
        <div className="v4-metric" key={key}><span>{label}</span><strong>{money(number(costs[key]))}</strong><small>本周支出</small></div>)}
    </div>
    <div className="v4-project-columns">
      <section aria-labelledby="week-works-title">
        <div className="v4-subheading"><h4 id="week-works-title">本周制作</h4><span>{works.length} 个项目有产出</span></div>
        {works.length === 0 ? <p className="v4-empty">本周没有项目产出。</p> : <div className="v4-item-list">{works.map((line) => {
          const quality = (line.quality ?? {}) as V4JsonObject
          return <div key={text(line.work_id)}><span>{workName(line.work_id)}<small>核心结算工作点</small></span><strong>{number(line.total_points)} 点 · 质量 {number(quality.mean)}</strong></div>
        })}</div>}
      </section>
      <section aria-labelledby="week-outsourcing-title">
        <div className="v4-subheading"><h4 id="week-outsourcing-title">外包周结果</h4><span>{outsourcing.length} 份合同有结果</span></div>
        {outsourcing.length === 0 ? <p className="v4-empty">本周没有外包交付或异常。</p> : <div className="v4-item-list">{outsourcing.map((line) => {
          const contract = game.contracts.find((entry) => entry.id === line.id)
          return <div key={text(line.id)}>
            <span>{supplierName(contract?.supplier_id)}<small>{text(line.id)}</small></span>
            <strong>{resultLabel[text(line.result, '')] ?? text(line.result)} · {number(line.points)} 点</strong>
          </div>
        })}</div>}
      </section>
    </div>
    {itemLines.length > 0 && <section aria-labelledby="week-item-title">
      <div className="v4-subheading"><h4 id="week-item-title">工作项产出明细</h4><span>{itemLines.length} 个工作项本周有变化</span></div>
      <div className="v4-table-wrap"><table data-testid="week-receipt-items">
        <caption>核心按工作项结算的周产出；只列出本周点数或质量有变化的工作项</caption>
        <thead><tr><th>作品</th><th>生产单元 / 阶段</th><th>工作项</th><th>本周点数</th><th>质量增量</th></tr></thead>
        <tbody>{itemLines.map((line) => <tr key={line.id}>
          <th>{line.work}</th><td>{line.unit}{line.stage ? ` · ${stageLabel[line.stage] ?? line.stage}` : ''}</td>
          <td>{line.key}</td><td>{line.points > 0 ? `+${line.points}` : line.points}</td><td>{line.qualityGain > 0 ? `+${line.qualityGain}` : line.qualityGain}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}
    {outsourcingPlan.length > 0 && <section aria-labelledby="week-auto-outsource-title">
      <div className="v4-subheading"><h4 id="week-auto-outsource-title">自动外包签约</h4><span>{outsourcingPlan.length} 份合同在阶段 5.5 签出</span></div>
      <div className="v4-table-wrap"><table data-testid="week-receipt-auto-outsourcing">
        <caption>按项目外包方针自动签出的合同；预付款已计入本周现金变化，下周开始交付</caption>
        <thead><tr><th>作品</th><th>工作项</th><th>策略</th><th>供应商</th><th>周预留</th><th>合同总量</th><th>预付</th></tr></thead>
        <tbody>{outsourcingPlan.map((line) => <tr key={text(line.contract_id, text(line.item_id))}>
          <th>{workName(line.work_id)}</th><td>{text(line.item_id)}</td>
          <td>{strategyLabel[text(line.strategy, '')] ?? text(line.strategy)}</td><td>{supplierName(line.supplier_id)}</td>
          <td>{number(line.weekly_cap)}</td><td>{number(line.work_total)} 点</td><td>{money(number(line.fee_total))}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}
    <div className="v4-project-columns">
      {staffLines.length > 0 && <section aria-labelledby="week-staff-title">
        <div className="v4-subheading"><h4 id="week-staff-title">员工周结算</h4><span>{staffLines.length} 条核心结算记录</span></div>
        <div className="v4-table-wrap"><table data-testid="week-receipt-staff">
          <caption>产出、加班与结算后的疲劳/士气；数值为核心结算结果，不是界面预测</caption>
          <thead><tr><th>员工</th><th>本周产出</th><th>加班</th><th>疲劳</th><th>士气</th><th>成长</th></tr></thead>
          <tbody>{staffLines.map((line) => {
            const growth = line.growth ?? { experience_gain: {}, ability_gain: {}, potential_revealed: [] }
            const experience = Object.values(growth.experience_gain).reduce((sum, value) => sum + Number(value ?? 0), 0)
            const upgrades = Object.keys(growth.ability_gain).length
            const reveals = growth.potential_revealed.length
            const growthText = [experience > 0 ? `经验 +${experienceText(experience)}` : '', upgrades > 0 ? `能力 +${upgrades} 项` : '', reveals > 0 ? `潜力揭示 ${reveals} 项` : ''].filter(Boolean).join(' · ') || '无变化'
            return <tr key={line.staff_id}>
              <th>{text(game.staff.find((member) => member.id === line.staff_id)?.name, line.staff_id)}</th>
              <td>{line.produced > 0 ? `${line.produced} 点` : '休息'}</td><td>{line.overtime ? '是' : '否'}</td>
              <td>{line.fatigue}</td><td>{line.morale}</td><td>{growthText}</td>
            </tr>
          })}</tbody>
        </table></div>
      </section>}
      {settlements.length > 0 && <section aria-labelledby="week-settlement-title">
        <div className="v4-subheading"><h4 id="week-settlement-title">交付结算</h4><span>{settlements.length} 部作品本周结项</span></div>
        <div className="v4-table-wrap"><table data-testid="week-receipt-settlements">
          <caption>到期、交付、中止与关闭结项的结算结果；已同步写入 Archive</caption>
          <thead><tr><th>作品</th><th>结果</th><th>评级</th><th>商业收入</th><th>罚金</th><th>净到账</th></tr></thead>
          <tbody>{settlements.map((line) => <tr key={text(line.work_id)}>
            <th>{workName(line.work_id)}</th>
            <td>{settlementLabel[text(line.end_reason, '')] ?? text(line.end_reason)}{line.forced === true ? ' · 强制' : ''}</td>
            <td>{text(line.rating)}</td><td>{money(number(line.commercial_revenue))}</td>
            <td>{money(number(line.penalty))}</td><td>{money(number(line.net_received))}</td>
          </tr>)}</tbody>
        </table></div>
      </section>}
    </div>
    {expiredLines.length > 0 && <section aria-labelledby="week-expired-title">
      <div className="v4-subheading"><h4 id="week-expired-title">到期事件自动执行</h4><span>{expiredLines.length} 项</span></div>
      <p className="v4-fineprint">限时事件到期后由核心按保守分支自动处理，不等待玩家确认。</p>
      <div className="v4-item-list" data-testid="week-receipt-expired">{expiredLines.map((line) => <div key={line.key}>
        <span>{line.work}<small>{line.event}</small></span><strong>{line.option}</strong>
      </div>)}</div>
    </section>}
  </section>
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

    {game.company.status === 'running' && <ReadinessPanel game={game} onGo={setTab} />}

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
      <div className="v4-section-title"><div><p className="v4-index">01 / INTAKE</p><h2 id="market-title">企划市场</h2></div><p>可同时承接多部作品；员工与供应商由全公司共享。</p></div>
      <div className="v4-offer-layout">
        <div className="v4-offer-list">{game.market.slots.length === 0 ? <p className="v4-empty">本周没有可接企划。推进周次以刷新市场。</p> : game.market.slots.map((offer) =>
          <article className={`v4-offer ${selectedOfferId === offer.id ? 'is-selected' : ''}`} key={offer.id}>
            <div><span className="v4-tag">{offer.offer_source_type === 'market' || offer.source === 'market' ? '市场企划' : offer.origin}</span>{productionSpecTag(offer.blueprint_id) && <span className="v4-tag">{productionSpecTag(offer.blueprint_id)}</span>}<h3>{offer.name}</h3><p>{offer.genre} · {offer.scale === 'movie' ? '剧场版整片' : `${offer.episode_count} 集`} · {offer.duration_weeks} 周</p>
              <p className="v4-fineprint">声望门槛 {offer.min_reputation}{game.company.reputation < offer.min_reputation ? `（当前 ${game.company.reputation}，未达标）` : ''} · 热度 {genreHeatText(game.market.heat, offer.genre)}{offer.locked_until ? ` · 锁定期至 W${offer.locked_until}` : ''}{offer.deposit_paid > 0 ? ` · 已付定金 ${money(offer.deposit_paid)}` : ''}</p>
            </div>
            <dl><div><dt>合同预算</dt><dd>{money(offer.contract_budget)}</dd></div><div><dt>目标质量</dt><dd>{offer.target_quality}</dd></div><div><dt>到期</dt><dd>W{offer.expires_week}</dd></div></dl>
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
    </section>}

    {tab === 'production' && <section className="v4-section" aria-labelledby="production-title">
      <div className="v4-section-title"><div><p className="v4-index">02 / PRODUCTION</p><h2 id="production-title">制作与外包</h2></div><p>监督必须专属一个项目；外包签约即预付并占用供应商共享周产能。</p></div>
      {game.works.length === 0 ? <p className="v4-empty">还没有项目。先到企划市场立项。</p> : <div className="v4-work-tabs" role="tablist" aria-label="选择项目">{game.works.map((work) => <button role="tab" aria-selected={selectedWork?.id === work.id} key={work.id} onClick={() => setSelectedWorkId(work.id)}>{work.offer.name}<small>{workStatus[work.status] ?? work.status}</small></button>)}</div>}
      <RecruitmentPanel game={game} busy={busy} run={store.command} />
      {selectedWork && <ProjectPanel game={game} work={selectedWork} busy={busy} run={store.command} />}
      <SupplierPanel game={game} work={selectedWork} busy={busy} run={store.command} />
      <section className="v4-subsection" aria-labelledby="event-title">
        <div className="v4-subheading"><h3 id="event-title">待处理事件</h3><span>{game.events.pending.length} 项</span></div>
        {game.events.pending.length === 0 ? <p className="v4-empty">本周没有待决事件。</p> : game.events.pending.map((event) => {
          const unaffordable = event.options.length > 0 && event.options.every((option) => option.cost > game.finance.balance)
          const sourcePartner = event.source_partner_id ? game.partners.find((partner) => partner.id === event.source_partner_id) : undefined
          return <article className="v4-event" key={`${event.work_id}.${event.event_id}`}>
            <div>
              <span className="v4-tag">{game.works.find((work) => work.id === event.work_id)?.offer.name}</span>
              <h4>{event.name}</h4>
              {sourcePartner && <p className="v4-fineprint">诉求来源：{text(sourcePartner.name)} · {windowLabel[event.source_channel as V4PartnershipChannel] ?? text(event.source_channel)}</p>}
              {event.description && <p>{event.description}</p>}
              <p>触发于 W{event.triggered_week}{event.expires_week !== null ? ` · W${event.expires_week} 前处理` : ''} · {event.viewed ? '已查看' : '未查看'}</p>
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
        return <article className="v4-committee" key={text(committee.id)}><div className="v4-subheading"><h3>{work ? ('offer' in work ? work.offer.name : work.name) : text(committee.work_id)}</h3><span>{text(committee.status)}</span></div><p>W{number(committee.formed_week)} 组建 · {text(committee.closed_week, '尚未关闭')}</p><ul>{members.map((member) => <li key={text(member.partner_id)}>{text(game.partners.find((partner) => partner.id === member.partner_id)?.name, text(member.partner_id))}<span>{windowLabel[member.channel as V4PartnershipChannel] ?? text(member.channel)}</span></li>)}</ul></article>
      })}</div>
      <CommercialRecordsPanel game={game} />
      <SeriesPanel game={game} />
      {game.archive.company_result && <CompanyResultPanel result={game.archive.company_result} works={game.archive.works} />}
      <div className="v4-archive-list">{game.archive.works.length === 0 ? <p className="v4-empty">交付后，作品报告、团队与逐渠道分账会归档在这里。</p> : [...game.archive.works].reverse().map((work) => <article className="v4-archive-card" key={work.id}>
        <header><div><span className="v4-tag">{modeLabel(work.mode)} · {work.source}</span><h3>{work.name}</h3></div><div className="v4-rating"><span>评级</span><strong>{work.rating}</strong></div></header>
        <dl><div><dt>结束周 / 原因</dt><dd>W{work.end_week} · {work.end_reason}</dd></div><div><dt>质量</dt><dd>{work.quality_score}</dd></div><div><dt>BD/DVD 公司净收</dt><dd>{money(work.bd_revenue)}</dd></div><div><dt>委员会池</dt><dd>{money(work.committee_pool)}</dd></div><div><dt>商业应收合计</dt><dd>{money(work.finance_summary.commercial_share)}</dd></div><div><dt>项目归因利润</dt><dd>{money(work.finance_summary.profit)}</dd></div></dl>
        <div className="v4-table-wrap"><table><caption>逐渠道结算对账</caption><thead><tr><th>渠道</th><th>总票房</th><th>净额</th><th>归属</th><th>公司实收</th></tr></thead><tbody>{work.channel_breakdown.map((channel) => <tr key={channel.window}><th>{windowLabel[channel.window]}</th><td>{money(channel.gross)}</td><td>{money(channel.net)}</td><td>{channel.owner === 'company' ? '公司' : '委员会池'}</td><td>{money(channel.company_received)}</td></tr>)}</tbody><tfoot><tr><th>合计</th><td>{money(work.commercial_revenue)}</td><td>{money(work.committee_pool + work.bd_revenue)}</td><td>—</td><td>{money(work.finance_summary.commercial_share)}</td></tr></tfoot></table></div><BdInheritanceNote work={work} />
        {work.episodes.some((episode) => episode.grade_cap) && <p className="v4-fineprint" data-testid="archive-grade-cap">评级上限：外包覆盖较高的{work.scale === 'movie' ? '整片' : '集数'}封顶 B。这是承包覆盖度带来的上限，想提高最终表现需要提高社内占比或由监督修型。</p>}
        <p className="v4-fineprint">Archive 为公司应收归因，不另设项目现金池。团队：{work.team.map((member) => member.name).join('、') || '无'}。</p>
        <TeamSnapshotTable team={work.team} caption={`${work.name} · 交付时团队快照`} />
      </article>)}</div>
    </section>}

    {tab === 'ledger' && <section className="v4-section" aria-labelledby="ledger-title">
      <div className="v4-section-title"><div><p className="v4-index">05 / RECONCILIATION</p><h2 id="ledger-title">公司账本</h2></div><p>按周追加的公司现金流水；项目字段仅用于归因。同名的「制作开销」是现金流水分类，含公司级企划定金预付款，不等于项目制作成本，也不能与回执里的制作费相加。</p></div>
      <WeekReceiptPanel game={game} report={lastReport} />
      <div className="v4-ledger-summary"><div><span>期初资金</span><strong>{money(game.finance.opening_funds)}</strong></div><span aria-hidden="true">＋</span><div><span>流水合计</span><strong>{money(ledgerTotal)}</strong></div><span aria-hidden="true">＝</span><div><span>当前现金</span><strong>{money(game.finance.balance)}</strong></div><b className={reconciled ? 'v4-ok' : 'v4-error'}>{reconciled ? '对账通过' : '对账失败'}</b></div>
      <div className="v4-supplier-strip">{reserved.map((supplier) => <div key={text(supplier.id)}><span>{text(supplier.name)}</span><strong>{supplier.used} / {number(supplier.capacity_per_week)}</strong><small>周产能预留</small></div>)}</div>
      <div className="v4-table-wrap"><table><caption>最近 80 笔公司现金流水</caption><thead><tr><th>周</th><th>类目</th><th>项目归因</th><th>对方</th><th>摘要</th><th>金额</th></tr></thead><tbody>{[...game.finance.entries].reverse().slice(0, 80).map((entry) => <tr key={entry.id}><th>W{entry.week}</th><td>{entry.category}</td><td>{entry.work_id ?? '公司'}</td><td>{entry.counterparty ?? '—'}</td><td>{entry.memo}</td><td className={entry.amount < 0 ? 'v4-negative' : 'v4-positive'}>{entry.amount > 0 ? '+' : ''}{money(entry.amount)}</td></tr>)}</tbody></table>{game.finance.entries.length === 0 && <p className="v4-empty">尚无现金流水。</p>}</div>
      <p className="v4-fineprint">渠道费在毛收入到账前扣留；固定前置成本仅记一条 distribution 流水。经济平衡仍待 M7 校准。</p>
    </section>}
    <footer className="v4-footer"><span>V4 / 本地 C++ + WASM</span><span>规则参数仍为 placeholder · 经济平衡未验收</span></footer>
  </main>
}

type Run = (method: Parameters<ReturnType<typeof useGameStoreV4.getState>['command']>[0], input?: Record<string, unknown>) => Promise<boolean>

function SeriesPanel({ game }: { game: V4GameState }) {
  const works = new Map(game.archive.works.map((work) => [work.id, work]))
  return <section className="v4-subsection" aria-labelledby="series-title" data-testid="series-panel">
    <div className="v4-subheading"><h3 id="series-title">系列谱系</h3><span>{game.archive.series.length} 个 IP</span></div>
    <p className="v4-fineprint">仅展示核心已归档的 IP 关系；不按标题猜测续作。同系列续作按已实现的候选档位继承商业基础，数值正式标定留给 M7。</p>
    {game.archive.series.length === 0 ? <p className="v4-empty">尚无已交付 IP 系列。无 IP 或已中止作品不会进入系列。</p> : <div className="v4-series-list">{game.archive.series.map((series) => <article className="v4-series-card" key={series.ip_id} data-testid="series-card">
      <header><div><span className="v4-tag">{series.ip_id}</span><h4>{series.title}</h4></div><p>{series.works.length} 部 · 最后交付 W{series.last_week}</p></header>
      <div className="v4-table-wrap"><table><caption>按 Archive 交付顺序排列</caption><thead><tr><th>作品</th><th>结束周</th><th>评级</th><th>质量</th><th>公司商业所得</th><th>项目归因利润</th><th>续作继承系数</th></tr></thead><tbody>{series.works.map((id) => {
        const work = works.get(id)
        return work ? <tr key={id}><th>{work.name}</th><td>W{work.end_week}</td><td>{work.rating}</td><td>{work.quality_score}</td><td>{money(work.finance_summary.commercial_share)}</td><td>{money(work.finance_summary.profit)}</td><td>{seriesFactorLabel(work)}</td></tr> : null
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
    <div className="v4-subheading"><h3 id="commercial-records-title">长期商业记录</h3><span>{records ? `截至 W${records.as_of_week}` : '只读投影'}</span></div>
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
          <th>{record.name}<small>{record.work_id} · {modeLabel(record.mode)}</small></th><td>W{record.end_week}</td>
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
      <strong>{lastReport ? `最近推进回执 · 结算周 W${String(lastReport.week).padStart(3, '0')}` : '尚无周结算回执'}</strong>
      <span>{lastReport ? ` · ${changedCount > 0 ? `${changedCount} 名员工获得经验或潜力揭示` : '本次推进没有员工成长变化'}` : '推进本周后，这里会显示经验、能力升级与潜力揭示。'}</span>
    </div>
    <div className="v4-growth-grid">{game.staff.map((member) => {
      const growth = reports.get(member.id)?.growth
      const project = game.works.find((work) => work.id === member.assignment_work_id)
      return <article className="v4-growth-card" key={member.id}>
        <header><div><span className="v4-tag">{member.employment === 'temporary' ? 'TEMPORARY' : member.role}</span><h3>{member.name}</h3><p>{project?.offer.name ?? '公司空闲'} · 疲劳 {member.fatigue} · 士气 {member.morale}{member.forced_rest_weeks > 0 ? ` · 强制休养 ${member.forced_rest_weeks} 周` : ''}</p></div><span className="v4-seal">{member.employment === 'temporary' ? '临时' : '核心'}</span></header>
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

// 只读预览：核心用与周结算同一套分派规则算出下一周安排，界面只展示，不改状态。
function WeekPreviewPanel({ game, work }: { game: V4GameState; work: V4Project }) {
  const [preview, setPreview] = useState<V4WeekPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    previewNextWeekV4(game).then((result) => {
      if (!cancelled) setPreview(result)
    }).catch((cause: unknown) => {
      if (cancelled) return
      setPreview(null)
      setError(cause instanceof Error ? cause.message : '下周安排预览失败。')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [game, work.id, nonce])
  // 2026-12-04 zm 裁决（#63）：status / forced_rest_weeks 属主界面反馈，推进前就要能看到。
  const restingNextWeek = (preview?.staff_fatigue ?? []).filter((entry) =>
    entry.status === 'forced_rest' || entry.forced_rest_weeks_next > 0)
  const line = preview?.works.find((entry) => entry.work_id === work.id) ?? null
  const outsourcing = line?.outsourcing ?? null
  const gapRows = (outsourcing?.items ?? []).filter((item) => item.gap > 0)
  // #170 D-1：默认只给影响分级与原因，精确缺口数字收进可展开明细，不在首屏暴露推算口径。
  const impact = outsourcing === null ? null
    : !outsourcing.staffed ? { level: '停摆风险', text: '本周没有员工归属本项目，核心也不会自动外包；若不先派驻人员，进度可能停摆。' }
      : outsourcing.strategy === 'none' ? { level: '进度风险', text: '外包方针为「不外包」，产能缺口只能靠社内消化；人员不足时进度会变慢。' }
        : outsourcing.remaining_weeks <= 0 ? { level: '按截止周结算', text: '已达截止周，核心不再自动外包，本周结算按阶段 6 处理。' }
          : outsourcing.gap_total > 0 ? { level: '进度偏紧', text: '仍有需要外购的工作点；若供应商产能或现金不足，可能拖慢进度。' }
            : { level: '按计划', text: '按当前安排与已签合同，下周没有需要外购的缺口。' }
  const gapNote = outsourcing === null ? null
    : gapRows.length === 0 ? '下周没有可展开的外购缺口；相关进度由社内产能与已签合同覆盖。'
      : null
  return <section className="v4-subsection" aria-labelledby={`preview-${work.id}`} data-testid="week-preview">
    <div className="v4-subheading">
      <h4 id={`preview-${work.id}`}>下周安排预览</h4>
      <span>{preview ? `预演 W${preview.next_week} · 团队产能 ${(line?.team_capacity_permille ?? 0) / 10}%${line?.overtime ? ' · 含加班' : ''} · 团队默契 ${(line?.synergy_permille ?? 0) / 10}%` : '核心计算中'}</span>
      <button className="v4-text-button" disabled={loading} onClick={() => setNonce((value) => value + 1)}>重算</button>
    </div>
    <p className="v4-fineprint">{preview?.basis ?? '按当前进度预演下一周分派；实际以周结算为准。'}</p>
    {line !== null && (line.auto_flow === false || (line.item_locks?.length ?? 0) > 0) && <p className="v4-fineprint" data-testid="week-preview-locks">人工指派 {line.item_locks?.length ?? 0} 人{line.auto_flow === false ? ' · 自动流转已关闭：未被指派的员工下周不产出，工资照结' : ' · 指派优先于自动流转，溢出产能仍按默认顺序投放'}</p>}
    {line !== null && (line.releasable?.length ?? 0) > 0 && <p className="v4-fineprint" data-testid="week-preview-releasable">本职已完结，可申请撤回：{line.releasable.map((entry) => entry.staff_name).join('、')}</p>}
    {restingNextWeek.length > 0 && <p className="v4-fineprint" data-testid="week-preview-rest">下周强制休养：{restingNextWeek.map((entry) => `${entry.staff_name}（${entry.forced_rest_weeks_next} 周）`).join('、')} · 照付周薪、不产出</p>}
    {error && <p className="v4-error" role="alert">{error}</p>}
    {line === null
      ? <p className="v4-empty">当前项目没有可预览的分派。</p>
      : line.assignments.length === 0
        ? <p className="v4-empty">本周没有员工归属本项目：先把人员归属切到本项目，再看下周安排。</p>
        : <div className="v4-table-wrap"><table data-testid="week-preview-table">
          <caption>由核心按同一套分派规则计算，只读展示，不写入状态</caption>
          <thead><tr><th>员工</th><th>工作项</th><th>预计点数</th><th>流转原因</th><th>排序档位</th></tr></thead>
          <tbody>{line.assignments.map((item, index) => <tr key={`${item.staff_id}.${item.item_id}.${index}`} className={item.polish ? 'is-polish' : ''}>
            <th>{item.staff_name}</th>
            <td>{productionUnitLabel(work.offer.scale, item.episode_index, item.stage == null)} · {stageLabel[item.stage] ?? (item.stage || '—')} · {item.item_key}</td>
            <td>{item.polish ? `打磨 ${item.points}` : item.points}</td>
            <td>{item.reason}{item.polish && item.polish_preview !== null && <small> · 预计 {item.polish_preview.recovery_milli > 0 ? `修复 +${item.polish_preview.recovery_milli / 1000}` : ''}{item.polish_preview.uplift_milli > 0 ? `${item.polish_preview.recovery_milli > 0 ? ' / ' : ''}拔高 +${item.polish_preview.uplift_milli / 1000}` : ''} 分</small>}{item.polish && item.polish_preview === null && <small> · 资格不符，本周不投入</small>}</td>
            <td>{item.priority}</td>
          </tr>)}</tbody>
        </table></div>}
    {outsourcing !== null && <div className="v4-gap-block" data-testid="week-preview-gap">
      <div className="v4-subheading">
        <h5>产能缺口</h5>
        <span>{`外包方针 ${strategyLabel[outsourcing.strategy] ?? outsourcing.strategy} · 剩余 ${outsourcing.remaining_weeks} 周`}</span>
      </div>
      {impact !== null && <p className="v4-fineprint" data-testid="week-preview-impact"><strong>{impact.level}</strong>：{impact.text}</p>}
      <details data-testid="week-preview-gap-detail">
        <summary>展开相关工作项与缺口明细</summary>
        {gapRows.length > 0 && <p className="v4-fineprint">{`按下周预演，需外购合计 ${outsourcing.gap_total} 点；数字来自核心同一套分派规则，实际签约与交付以周结算为准。`}</p>}
        {gapNote !== null
          ? <p className="v4-empty">{gapNote}</p>
          : <div className="v4-table-wrap"><table data-testid="week-preview-gap-table">
            <caption>核心只读预演明细，界面不另算缺口</caption>
            <thead><tr><th>工作项</th><th>剩余</th><th>需求·周</th><th>预计社内</th><th>已签覆盖</th><th>计划外购</th></tr></thead>
            <tbody>{gapRows.map((item) => <tr key={item.item_id}>
              <th>{productionUnitLabel(work.offer.scale, item.episode_index, item.episode_index <= 0)} · {stageLabel[item.stage] ?? (item.stage || '—')} · {item.item_key}</th>
              <td>{item.remaining}</td><td>{item.demand_per_week}</td><td>{item.inhouse_points}</td>
              <td>{item.committed_per_week}</td><td>{item.gap}</td>
            </tr>)}</tbody>
          </table></div>}
      </details>
    </div>}
  </section>
}

type WorkbenchTab = 'market' | 'production' | 'staff' | 'committee' | 'ledger'
interface ReadinessItem { key: string; tier: 0 | 1 | 2 | 3; order: number; title: string; detail: string; tab: WorkbenchTab }
const readinessTierLabel: Record<ReadinessItem['tier'], string> = { 0: '硬阻塞', 1: '停摆/延期', 2: '资金', 3: '进度' }

// #170 D-2/D-4：下周就绪提示——现金续航只给结论与压力来源，冲突按影响排序并可一键跳转。
function ReadinessPanel({ game, onGo }: { game: V4GameState; onGo: (tab: WorkbenchTab) => void }) {
  const [preview, setPreview] = useState<V4WeekPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    setError(null)
    previewNextWeekV4(game).then((result) => {
      if (!cancelled) setPreview(result)
    }).catch((cause: unknown) => {
      if (cancelled) return
      setPreview(null)
      setError(cause instanceof Error ? cause.message : '下周就绪提示不可用。')
    })
    return () => { cancelled = true }
  }, [game])
  const cash = preview?.cash ?? null
  const items: ReadinessItem[] = []
  const unviewed = game.events.pending.filter((event) => !event.viewed).length
  if (unviewed > 0) items.push({ key: 'events', tier: 0, order: 0, tab: 'production', title: '推进被阻塞', detail: `有 ${unviewed} 条事件未查看，本周无法推进；先查看再决定处理方式。` })
  for (const work of game.works.filter((entry) => entry.status === 'producing')) {
    if (!game.staff.some((member) => member.assignment_work_id === work.id)) items.push({ key: `${work.id}-staff`, tier: 1, order: work.deadline_week, tab: 'production', title: `《${work.offer.name}》可能停摆`, detail: '本周没有员工归属本项目，核心也不会自动外包；人员可能被其他项目占用或尚未指派。' })
    if (game.company.week >= work.deadline_week) items.push({ key: `${work.id}-deadline`, tier: 1, order: work.deadline_week, tab: 'production', title: `《${work.offer.name}》已到截止周`, detail: `W${work.deadline_week} 起按阶段 6 强制交付，质量与评级可能受损。` })
  }
  if (cash && !cash.sufficient) items.push({ key: 'cash', tier: 2, order: 0, tab: 'ledger', title: '下周刚性支出不足', detail: `结算后现金可能覆盖不了下周刚性支出（缺口 ${money(cash.shortfall)}），有进入破产流程的风险。` })
  for (const line of preview?.works ?? []) {
    const outsourcing = line.outsourcing
    if (outsourcing.staffed && outsourcing.strategy !== 'none' && outsourcing.remaining_weeks > 0 && outsourcing.gap_total > 0) {
      items.push({ key: `${line.work_id}-gap`, tier: 3, order: 0, tab: 'production', title: `《${line.title}》进度偏紧`, detail: '下周仍有需要外购的工作点；供应商产能或现金不足时会拖慢进度。' })
    }
  }
  items.sort((left, right) => left.tier - right.tier || left.order - right.order)
  return <section className="v4-subsection" aria-labelledby="readiness-title" data-testid="readiness">
    <div className="v4-subheading"><h3 id="readiness-title">下周就绪提示</h3><span>{items.length > 0 ? `${items.length} 项需要关注` : '暂无阻塞性风险'}</span></div>
    <p className="v4-fineprint">现金续航与风险提示由核心只读预演给出，只回答够不够、大概能撑多久、压力来自哪；内部公式与阈值不在这里展示。</p>
    {cash ? <div className="v4-dashboard" data-testid="readiness-cash">
      <div className="v4-metric"><span>下周刚性支出</span><strong>{money(cash.due_next_week)}</strong><small>核心口径合计</small></div>
      <div className="v4-metric"><span>当前现金</span><strong>{money(cash.balance)}</strong><small className={cash.sufficient ? '' : 'v4-error'}>{cash.sufficient ? '可覆盖下周刚性支出' : `缺口 ${money(cash.shortfall)}`}</small></div>
      <div className="v4-metric"><span>续航</span><strong>{cashBandLabel[cash.runway_band]}</strong><small>按当前刚性支出粗略估计</small></div>
      <div className="v4-metric"><span>主要压力来源</span><strong>{cash.drivers.length ? cash.drivers.map((driver) => cashDriverLabel[driver.category]).join(' · ') : '无明显单一压力'}</strong><small>{cash.drivers.some((driver) => driver.share === 'dominant') ? '含主导项' : '无主导项'}</small></div>
    </div> : error ? <p className="v4-error" role="alert">下周就绪提示不可用：{error}</p> : <p className="v4-empty">核心正在预演下周刚性支出…</p>}
    {items.length > 0 && <ol className="v4-readiness-list" data-testid="readiness-list">{items.map((item) => <li className="v4-readiness-item" key={item.key}>
      <span className="v4-tag">{readinessTierLabel[item.tier]}</span>
      <div><strong>{item.title}</strong><p>{item.detail}</p></div>
      <button className="v4-text-button" onClick={() => onGo(item.tab)}>前往处理</button>
    </li>)}</ol>}
  </section>
}

function ProjectPanel({ game, work, busy, run }: { game: V4GameState; work: V4Project; busy: boolean; run: Run }) {
  const [confirmAbort, setConfirmAbort] = useState(false)
  const progress = progressOf(work)
  const gates = itemsOf(work).filter((item) => item.is_gate)
  const ready = gates.length > 0 && gates.every((item) => item.work_done * 1000 >= item.deliver_at * item.work_total)
  const changePlan = (patch: Partial<V4Project['plan']>) => run('set_work_plan', { work_id: work.id, plan: { ...work.plan, ...patch } })
  const lockableItems = work.status === 'producing' ? lockableItemsOf(work) : []
  // §11.3 命令 28 的入口候选：核心、非在任监督、归属本项目或公司空闲。
  // 职业通道与类型×规模 S 门槛仍由核心判定，界面不复制第二套准入表，被拒时直接显示核心回执原因。
  const handoverCandidates = game.staff.filter((entry) => entry.employment === 'core'
    && entry.id !== work.supervisor_staff_id
    && (entry.assignment_work_id === work.id || entry.assignment_work_id === null))
  useEffect(() => setConfirmAbort(false), [work.id])
  return <article className="v4-project-panel">
    <header className="v4-project-heading"><div><span className="v4-tag">{modeLabel(work.mode)} · {work.id}</span>{productionSpecTag(work.offer.blueprint_id) && <span className="v4-tag">{productionSpecTag(work.offer.blueprint_id)}</span>}<h3>{work.offer.name}</h3><p>W{work.opened_week} 开工 · W{work.deadline_week} 截止 · 监督 {game.staff.find((member) => member.id === work.supervisor_staff_id)?.name ?? '空缺'}</p></div><div className="v4-progress"><strong>{progress.percent}%</strong><span>{progress.done} / {progress.total} 工作点</span></div></header>
    <progress max={100} value={progress.percent} aria-label={`${work.offer.name} 制作进度`} />
    <div className="v4-plan-grid"><label>强度<select value={work.plan.intensity} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ intensity: event.target.value })}><option value="low">低</option><option value="standard">标准</option><option value="high">高</option></select></label><label>取向<select value={work.plan.focus} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ focus: event.target.value })}><option value="quality">质量</option><option value="schedule">进度</option><option value="cost">成本</option></select></label><label>外包方针<select value={work.plan.outsourcing} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ outsourcing: event.target.value })}><option value="none">不外包</option><option value="gap_fill">补缺</option><option value="aggressive">积极</option></select></label><label className="v4-check"><input type="checkbox" checked={work.plan.overtime} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ overtime: event.target.checked })} />允许加班</label><label className="v4-check"><input type="checkbox" checked={work.plan.auto_flow !== false} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ auto_flow: event.target.checked })} />自动流转</label><label className="v4-check"><input type="checkbox" checked={work.plan.polish === true} disabled={busy || work.status !== 'producing'} onChange={(event) => changePlan({ polish: event.target.checked })} />专项打磨</label></div>
    {work.plan.auto_flow === false && <p className="v4-fineprint">自动流转已关闭：只有下方手工指派的工作项本周会投入产能，未指派员工本周闲置但工资照发。</p>}
    {work.plan.polish === true && <p className="v4-fineprint" data-testid="plan-polish-note">开启后，做完本职仍有剩余周产能的核心员工留在已完结工作项上投入真实额外工时（额外工时费按制作费计提）；先修复质量稀释、最多回到主责基准线，之后每周收益递减，单项最多再拔高 5 分，全片仍受 105 上限约束。数值待 M7 标定。</p>}
    {work.plan.polish === true && work.plan.auto_flow === false && <p className="v4-fineprint" data-testid="plan-polish-conflict">自动流转已关闭：本周产能只投人工指派项，专项打磨暂不会生效。</p>}
    {work.status === 'producing' && <WeekPreviewPanel game={game} work={work} />}
    <div className="v4-project-columns"><section aria-labelledby={`staff-${work.id}`}><div className="v4-subheading"><h4 id={`staff-${work.id}`}>人员归属</h4><span>专属占用</span></div>{game.staff.map((member) => {
      const supervisor = work.supervisor_staff_id === member.id
      const onThisWork = member.assignment_work_id === work.id && work.status === 'producing'
      const released = (work.released_staff_ids ?? []).includes(member.id)
      const releaseQueued = member.release_after_week !== null
      return <div className="v4-staff-row" key={member.id}><span><strong>{member.name}</strong><small>{member.role} · 疲劳 {member.fatigue} · {money(member.weekly_salary)}/周{member.forced_rest_weeks > 0 ? ` · 强制休养 ${member.forced_rest_weeks} 周（不产出、薪资照付）` : ''}</small></span><select aria-label={`${member.name} 所属项目`} value={member.assignment_work_id ?? ''} disabled={busy || supervisor || work.status !== 'producing'} onChange={(event) => run('assign_staff', { staff_id: member.id, work_id: event.target.value || null })}><option value="">公司空闲</option>{game.works.filter((entry) => entry.status === 'producing').map((entry) => <option value={entry.id} key={entry.id}>{entry.offer.name}</option>)}</select>{onThisWork && <select aria-label={`${member.name} 工作项指派`} value={lockedItemOf(work, member.id)} disabled={busy} onChange={(event) => run('assign_work_item', { staff_id: member.id, item_id: event.target.value || null })}><option value="">自动流转</option>{lockableItems.map((item) => <option value={item.id} key={item.id}>{item.key} · {abilityLabel[item.ability] ?? item.ability}</option>)}</select>}{onThisWork && <button className="v4-text-button" disabled={busy || supervisor || releaseQueued || released} title={supervisor ? '需先补位监督' : released ? '同一作品最多成功撤回一次' : releaseQueued ? '本周已登记撤回计划' : '本周照常结算，周末回到公司空闲池'} onClick={() => run('request_release', { staff_id: member.id })}>申请撤回</button>}{supervisor && <small className="v4-fineprint">监督岗位需先补位才能调离</small>}{supervisor && work.status === 'producing' && <select aria-label={`${member.name} 的监督交接对象`} value="" disabled={busy || handoverCandidates.length === 0} onChange={(event) => event.target.value !== '' && run('appoint_supervisor', { work_id: work.id, staff_id: event.target.value })}><option value="">{handoverCandidates.length === 0 ? '无可交接人选' : '交接监督给…'}</option>{handoverCandidates.map((entry) => <option value={entry.id} key={entry.id}>{entry.name} · {entry.role}</option>)}</select>}{supervisor && work.status === 'producing' && <small className="v4-fineprint">交接资格由核心按职业通道与项目 S 门槛判定</small>}{releaseQueued && <small className="v4-fineprint">已登记撤回，W{game.company.week} 结算后回到公司空闲</small>}{released && <small className="v4-fineprint">本作已撤回过一次，不可再次撤回</small>}</div>
    })}</section><section aria-labelledby={`items-${work.id}`}><div className="v4-subheading"><h4 id={`items-${work.id}`}>工作项</h4><span>{gates.filter((item) => item.work_done * 1000 >= item.deliver_at * item.work_total).length}/{gates.length} 门槛</span></div><div className="v4-item-list">{itemsOf(work).map((item) => <div key={item.id} className={item.is_gate ? 'is-gate' : ''}><span>{item.key}{item.is_gate ? ' / 门槛' : ''}<small>{abilityLabel[item.ability]} · {item.deliver_at / 10}% 交付阈值</small>{(item.polish_work_done ?? 0) > 0 && <small data-testid="item-polish">专项打磨 {item.polish_work_done} 工时 · {item.polish_weeks} 周 · 质量 +{(((item.polish_recovery_milli ?? 0) + (item.polish_quality_milli ?? 0)) / 1000).toFixed(2)} 分</small>}{item.contributors.length > 0 && <small>参与：{item.contributors.map((id) => game.staff.find((member) => member.id === id)?.name ?? id).join("、")}</small>}</span><strong>{item.work_done}/{item.work_total}</strong></div>)}</div></section></div>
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
  const reputationRequirements: Record<string, number> = {
    supplier_genga_elite: 2000,
    supplier_douga_elite: 10000,
    supplier_edit_elite: 60000,
    supplier_sound_elite: 100000,
  }
  const specialtyMatches = (entry: V4JsonObject) => (entry.specialties as string[] ?? []).includes(item?.ability)
  const suppliers = game.suppliers.filter((entry) => number(entry.unlocked_week) <= game.company.week
    && game.company.reputation >= (reputationRequirements[text(entry.id, '')] ?? 0))
  const reputationLockedSuppliers = game.suppliers.filter((entry) => number(entry.unlocked_week) <= game.company.week
    && (reputationRequirements[text(entry.id, '')] ?? 0) > game.company.reputation && specialtyMatches(entry))
  const supplier = suppliers.find((entry) => entry.id === supplierId && specialtyMatches(entry)) ?? suppliers.find(specialtyMatches)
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
      <label>供应商<select value={text(supplier?.id, '')} onChange={(event) => setSupplierId(event.target.value)}>{suppliers.filter(specialtyMatches).map((entry) => <option key={text(entry.id)} value={text(entry.id)}>{text(entry.name)} · 余 {number(entry.capacity_per_week) - game.contracts.filter((contract) => contract.status === 'active' && contract.supplier_id === entry.id).reduce((sum, contract) => sum + number(contract.weekly_cap), 0)}</option>)}</select></label>
      {reputationLockedSuppliers.length > 0 && <p className="v4-fineprint">高规格供应商尚未开放：{reputationLockedSuppliers.map((entry) => `${text(entry.name)}（声望达到 ${reputationRequirements[text(entry.id, '')].toLocaleString()}）`).join('、')}。</p>}
      <label>工作量<input type="number" min={1} max={Math.max(1, Math.min(room, capacity))} value={amount} onChange={(event) => setAmount(Number(event.target.value))} /></label>
      <label>模式<select value={mode} onChange={(event) => setMode(event.target.value as 'normal' | 'emergency')}><option value="normal">正常</option><option value="emergency">加急 ×1.4</option></select></label>
      <div className="v4-quote"><span>预付报价</span><strong>{money(fee)}</strong><small>可用产能 {capacity}</small></div>
      <button className="v4-button v4-primary" disabled={busy || !item || !supplier || amount < 1 || amount > Math.min(room, capacity) || fee > game.finance.balance}>签约并预留产能</button>
    </form>
    {supplier && <p className="v4-fineprint" data-testid="supplier-profile">当前供应商 {text(supplier.name)}：速度 {number(supplier.speed)} · 质量 {number(supplier.quality)} · 可靠性 {number(supplier.reliability)} · 单价 {money(number(supplier.price_per_unit))}/点 · 周产能 {number(supplier.capacity_per_week)}。以上为供应商目录中的核心字段。</p>}
    {supplier && <p className="v4-fineprint" data-testid="supplier-quality-note">{(() => {
      const target = number(work.offer?.target_quality)
      if (target <= 0) return '质量上限：外包质量由供应商档位与外包占比共同决定；占比越高，越可能限制最终表现。'
      return number(supplier.quality) >= target
        ? '质量上限：该供应商的质量档位可覆盖本作目标质量，主要风险在产能与可靠性，而不是质量天花板。'
        : '质量上限：该供应商的质量档位低于本作目标质量；外包占比越高，越可能限制最终表现。可降低外包占比，或依靠监督修型缓解。'
    })()}</p>}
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
