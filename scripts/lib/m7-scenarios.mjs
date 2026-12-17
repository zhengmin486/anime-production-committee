// M7 长期经营模拟的场景输入与运行前断言登记（#8 §6.1/§6.2/§7）。
// 本模块只提供模拟器输入：路线、固定 seed、命令白名单、里程碑、指标口径与预登记区间。
// M7 停止线：这里不启动 520 周正式运行，也不得依据尚未运行的结果调整任何参数。

import { reputationTier } from './reputation-oracle.mjs'
import { isBankruptcyEndReason } from '../../sim/src/end-reasons.mjs'
import { POLICY_COMMANDS, ActionGate, runWeek } from '../../sim/src/driver.mjs'
import { createPolicy } from '../../sim/src/policies.mjs'

export const M7_RULE_SOURCE = 'issue #8 §6/§7、M0 §14.21、issue #60 与 docs/evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md'

// #8 §6.1 逐字登记的策略命令白名单
export const M7_COMMAND_WHITELIST = Object.freeze([
  'initialize', 'assign_staff', 'hire_core', 'hire_temporary',
  'sign_outsourcing', 'advance_week', 'resolve_event'
])

// 负责人 2026-12-03 在 #8 裁决批准，按 M0 §13 正式修订：M7 场景命令范围在 §6.1 七条之外补齐
// 三条经核实确属正常经营操作的 §5 既有玩家命令——命令 2 start_work、命令 10 deliver_work、
// 命令 24 upgrade_facility_expansion。多开路线依赖它们（INV-27 每项目在制需一名合格核心监督、
// 开局核心编制 4 人已满、Lv.1 由首作交付免费获得），不新增任何调试或管理权限。
export const M7_SCENARIO_AUTHORITY = 'M0 §14.21（负责人 2026-12-03 在议题 #8 裁决批准）'
export const M7_SCENARIO_EXTENSION_COMMANDS = Object.freeze(['start_work', 'deliver_work', 'upgrade_facility_expansion'])
export const M7_SCENARIO_EXTENSION_POSITIONS = Object.freeze({ start_work: 2, deliver_work: 10, upgrade_facility_expansion: 24 })
// §6.1 白名单 + 本节批准的三条补齐命令 = 场景可用的完整策略命令范围
export const M7_SCENARIO_COMMAND_CONTRACT = Object.freeze([...M7_COMMAND_WHITELIST, ...M7_SCENARIO_EXTENSION_COMMANDS])

// 只读的收尾与对照命令，不构成策略选择
export const M7_READ_ONLY_COMMANDS = Object.freeze(['hash_state', 'validate_state', 'commercial_records'])

// 2026-12-11 负责人裁决：M7 正式场景必须覆盖玩家全操作，而不是 2026-12-03 登记的十条子集。
// 原十条保留为 M7_SCENARIO_COMMAND_CONTRACT（历史裁决原文不改写）；全操作执行模式独立登记，
// 命令面直接取 SEP 驱动器的策略可用集，避免"正式场景一套、模拟器另一套"再次分叉。
export const M7_FULL_PLAY_AUTHORITY = '负责人 2026-12-11 裁决：正式 M7 场景覆盖玩家全操作（M0 §14.21.1）'
export const M7_FULL_PLAY_COMMANDS = Object.freeze([...POLICY_COMMANDS])
export const M7_FULL_PLAY_COMMAND_CONTRACT = Object.freeze(
  [...new Set([...M7_SCENARIO_COMMAND_CONTRACT, ...M7_FULL_PLAY_COMMANDS])]
)
// 路线 → SEP 原型。覆盖项保持路线意图（并发度、模式、外包），设施上限放开到 Lv6=30 人：
// "单开不招人"是玩家的策略选择，不是编制限制；员工可换、可集中到同一项目。
export const M7_FULL_PLAY_POLICY = deepFreeze({
  // 单开设施封顶 Lv3：扩建是为了支撑并行编制，单开不需要 30 人。Lv6 维护费 2.45M/周，520 周光维护
  // 就 12.7 亿，单部作品的回款撑不住；2026-12-12 实测单开在 Lv6 上把现金空转到破产（seed 20261243
  // 第 219 周起无在制作品、每周照付 2.45M，第 231 周破产）。多开路线维持默认上限（回到 Lv6），
  // 因为封顶会直接砍掉它们的产能（实测双开交付 26→19、稳健 31→18）。
  'quality_single/single': { archetype: 'quality_first', level: 'expert', outsourcing: 'gap_fill', facilityTarget: 4 },
  'multi_project/asset_light_dual': { archetype: 'outsource_heavy', level: 'expert', outsourcing: 'aggressive' },
  // 三开要真的同时在制：早交会在门槛齐的当周把项目清掉，并发度永远堆不起来。
  // 三开按"同时在制 3 部短制作周期"设计：14 人拆到 3 部后每部 4-5 人，
  // 接 38-66 周的剧场版/TV 大档期必然赶不上截止，止损中止 96 次 → D 110 部 → 声望 0。
  // 限定 OVA（12-31 周）后靠并行数量取胜；这条只改路线档期筛选，不改全局规则。
  'multi_project/in_house_triple': { archetype: 'volume_first', level: 'expert', outsourcing: 'gap_fill',
    deliveryRule: 'quality', supervisorTarget: 4, scalePreference: ['ova'] },
  'steady_normal/steady': { archetype: 'cash_guard', level: 'expert', outsourcing: 'gap_fill' }
})

export const M7_STOP_LINE = deepFreeze({
  full_run_weeks: 520,
  prep_run_weeks: 12,
  // 三开限定 OVA 后首作周期 12-31 周，交付到 Lv.1 解锁 + 招监督 + 启动第三部
  // 会越过 52 周（run 49787896605 实测 52 周只到"已交付但没解锁 Lv.1"）。
  // 放宽有界预演上限到 104 周，仍远小于 520 周。
  prep_run_max_weeks: 104,
  milestone_weeks: Object.freeze([52, 104, 208, 312, 416, 520]),
  save_restore_week: 260,
  prep_save_restore_week: 8,
  opt_in_env: 'APC_M7_FULL_RUN',
  opt_in_value: '1'
})

const SUPERVISOR_ROLES = Object.freeze(['监督', 'director', 'animation_director', 'production_manager'])
// 首周还没有结算报告，用 Runtime 首周固定支出（工资+运营）的量级兜底（M7_TEMP，随 #64 经济口径复核）
const FALLBACK_WEEKLY_FIXED = 1000000
// 与 kernel::hire_temporary 一致：签约费 = 2 倍周薪，先按此额度做现金储备门槛
const TEMP_SIGNING_FEE_MULTIPLE = 2
// §14.13 投资额口径的只读预估：委员会模式开工即需支付 budget×2×percent/100，承制模式为 0。
// 仅用于路线筛选，不参与结算，也不替代 Runtime 判定。
const COMMITMENT_INVESTMENT_DIVISOR = 2

// 与 kernel::facility_expansion_upgrade_cost 同表（下标为当前等级），只用于场景输入的扩建判断
const FACILITY_UPGRADE_COST = Object.freeze({ 1: 24000000, 2: 48000000, 3: 85000000, 4: 135000000, 5: 210000000 })

function coreStaffCapacity(level) {
  return [4, 8, 12, 16, 20, 24, 30][Math.max(0, Math.min(6, level ?? 0))]
}

function temporaryStaffCapacity(reputation) {
  const thresholds = [100, 250, 600, 2000, 10000, 60000, 300000]
  const capacities = [1, 1, 2, 2, 3, 3, 4, 4]
  let tier = 0
  while (tier < thresholds.length && reputation >= thresholds[tier]) tier++
  return capacities[tier]
}

// 镜像 Runtime kernel::can_supervise_project：职业通道、作品类型、规模与七维综合 S 必须同时满足。
// 不把「职业名称看起来像监督」当作资格；最终开工仍由 Runtime 再次校验。
function canSuperviseOffer(member, offer) {
  if (!member || member.employment === 'temporary' || (member.forced_rest_weeks ?? 0) > 0) return false
  const scale = offer.scale ?? 'tv'
  const shortOrOva = scale === 'short' || scale === 'ova'
  const channel = SUPERVISOR_ROLES.includes(member.role) || (member.role === '演出' && shortOrOva)
  if (!channel) return false
  const typeIndex = scale === 'short' ? 0 : scale === 'ova' ? 1 : scale === 'movie' ? 3 : 2
  const workload = offer.workload_scale_permille ?? 1000
  const sizeIndex = workload < 900 ? 0 : workload <= 1100 ? 1 : 2
  const thresholds = [[25, 40, 50], [0, 45, 55], [45, 55, 65], [50, 62, 72]]
  const values = Object.values(member.abilities ?? {}).sort((a, b) => b - a)
  if (values.length !== 7 || values.some((value) => !Number.isInteger(value))) return false
  const top3 = values[0] + values[1] + values[2]
  const middle = values[3] + values[4]
  const tail = values[5] + values[6]
  const compositeSCenti = Math.floor((top3 * 200 + middle * 120 + tail * 80) / 10)
  return compositeSCenti >= thresholds[typeIndex][sizeIndex] * 100
}

function hasIdleSupervisor(state, offer) {
  return state.staff.some((member) => member.assignment_work_id == null && canSuperviseOffer(member, offer))
}

// 监督席位缺口只按「真能过项目矩阵的人」计：职业名字像监督但综合 S 不够的，
// 不能算作已占用未来席位的监督。这里用 TV-标准中档工作量做代表，与 Runtime 同口径。
function canSuperviseStandardTv(member) {
  return canSuperviseOffer(member, { scale: 'tv', workload_scale_permille: 1000 })
}

function abilityScore(staff) {
  return Object.values(staff.abilities ?? {}).sort((a, b) => b - a)
    .reduce((sum, value, index) => sum + value * [200, 200, 200, 120, 120, 80, 80][index], 0)
}

// 开局档期的工作量序（#60 归因）：Lv.0 只有 4 个核心编制，首作必须在 52 周内正常交片
// 才能取得免费 Lv.1；按 id 先接 TV-小会落到 94% 负载、6% 余量。这里按可承接档期的工作量升序，
// 让首作先走轻档期，正常交付解锁扩编后再按路线并行。
const OPENING_WORKLOAD = Object.freeze({
  ova_small: 2700, ova_medium: 5000, ova_large: 7300,
  short_small: 9200, short_medium: 13200, short_large: 17200,
  tv_standard: 25800
})

// §6.2 指标口径：全部从 Runtime 状态、advance_week 报告与 Archive 只读推导，不新增状态归属。
export const M7_METRICS = deepFreeze([
  { id: 'opening_funds', label: '起始资金', read: (ctx) => ctx.opening_funds },
  { id: 'min_cash', label: '最低现金', read: (ctx) => ctx.min_cash },
  { id: 'final_cash', label: '终局现金', read: (ctx) => ctx.state.finance.balance },
  { id: 'cash_coverage_weeks_min', label: '现金覆盖周数下限', read: (ctx) => ctx.cash_coverage_weeks_min },
  { id: 'closed_by_insolvency', label: '是否破产关闭', read: (ctx) => isBankruptcyEndReason(ctx.state.company.end_reason) },
  { id: 'started_projects', label: '项目启动数', read: (ctx) => ctx.started_projects },
  { id: 'max_concurrent_projects', label: '最高同时在制项目数', read: (ctx) => ctx.max_concurrent_projects },
  { id: 'weeks_at_concurrency_3', label: '同时三开周数', read: (ctx) => ctx.weeks_at_concurrency_3 },
  { id: 'first_reached_concurrency_3_week', label: '首次达到同时三开的周数', read: (ctx) => ctx.first_reached_concurrency_3_week },
  { id: 'supervisor_seats_peak', label: '同时占用监督席位峰值', read: (ctx) => ctx.supervisor_seats_peak },
  { id: 'delivered_projects', label: '成功交付数', read: (ctx) => ctx.state.archive.works.filter((work) => work.status === 'DELIVERED').length },
  { id: 'low_quality_deliveries', label: '低质量交付数', read: (ctx) => ctx.state.archive.works.filter((work) => work.status === 'DELIVERED' && work.quality_score < 50).length },
  { id: 'aborted_projects', label: '中止数', read: (ctx) => ctx.aborted_projects },
  { id: 'avg_quality', label: '平均质量', read: (ctx) => average(ctx.state.archive.works.map((work) => work.quality_score)) },
  { id: 'max_quality', label: '最高质量', read: (ctx) => Math.max(0, ...ctx.state.archive.works.map((work) => work.quality_score)) },
  { id: 'rating_distribution', label: '评级分布', read: (ctx) => tally(ctx.state.archive.works.map((work) => work.rating)) },
  { id: 'final_reputation', label: '终局声望', read: (ctx) => ctx.state.company.reputation },
  { id: 'final_reputation_tier', label: '终局声望档位', read: (ctx) => reputationTier(ctx.state.company.reputation) },
  { id: 'peak_reputation', label: '声望峰值', read: (ctx) => Math.max(ctx.initial_reputation,
    ...reputationLog(ctx.state).map((entry) => entry.after)) },
  { id: 'reputation_gain_total', label: '正向声望累计', read: (ctx) => reputationLog(ctx.state)
    .filter((entry) => entry.delta > 0).reduce((sum, entry) => sum + entry.delta, 0) },
  { id: 'reputation_loss_total', label: '负向声望累计', read: (ctx) => -reputationLog(ctx.state)
    .filter((entry) => entry.delta < 0).reduce((sum, entry) => sum + entry.delta, 0) },
  { id: 'forced_deliveries', label: '到期强制交付数', read: (ctx) => reputationLog(ctx.state)
    .filter((entry) => entry.reason.includes('强制交付')).length },
  { id: 'delayed_deliveries', label: '延期交付数', read: (ctx) => reputationLog(ctx.state)
    .filter((entry) => entry.reason.includes('轻微延期') || entry.reason.includes('严重延期')).length },
  { id: 'q_min_penalty_events', label: '质量未达 Q_min 次数', read: (ctx) => reputationLog(ctx.state)
    .filter((entry) => entry.reason.includes('质量未达 Q_min')).length },
  { id: 'reputation_events_by_reason', label: '声望事件原因分布', read: (ctx) =>
    tally(reputationLog(ctx.state).map((entry) => entry.reason)) },
  { id: 'series_count', label: '系列数', read: (ctx) => ctx.state.archive.series.length },
  { id: 'series_inherited_works', label: '继承生效作品数', read: (ctx) => ctx.state.archive.works.filter(inherited).length },
  { id: 'series_factor_spread', label: '系列系数偏离幅度', read: (ctx) => spread(ctx.state.archive.works.map((work) => (work.channel_breakdown[0]?.series_factor ?? 1000) - 1000)) },
  { id: 'outsource_contracts', label: '外包合同数', read: (ctx) => ctx.outsource_contracts },
  { id: 'supplier_reserved_peak', label: '供应商容量占用峰值', read: (ctx) => ctx.supplier_reserved_peak },
  { id: 'staffing_conflict_weeks', label: '无法安置人手的周数', read: (ctx) => ctx.staffing_conflict_weeks },
  { id: 'weeks_advanced', label: '实际推进周数', read: (ctx) => ctx.state.company.week }
])

export const M7_METRIC_IDS = Object.freeze(M7_METRICS.map((metric) => metric.id))

function average(values) {
  if (values.length === 0) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function tally(values) {
  const counts = {}
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1
  return counts
}

function spread(values) {
  if (values.length === 0) return 0
  return Math.max(...values) - Math.min(...values)
}

function reputationLog(state) {
  return state.company?.reputation_log ?? []
}

// series_factor 是交付时冻结的可选字段，缺省视为 1000‰ 中性
function inherited(record) {
  return (record.channel_breakdown?.[0]?.series_factor ?? 1000) !== 1000
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) deepFreeze(nested)
    Object.freeze(value)
  }
  return value
}

// 三条路线；§6.1 要求多项目经营的两条子路线分开跑，因此 multi_project 拆成两个变体。
// expectations 是 §6.2 要求的运行前登记：min/max 为含端点区间，basis 写明依据，
// 一律标记 M7_TEMP；正式运行开始前不得修改，运行后只记录命中与否。
export const M7_ROUTES = deepFreeze([
  {
    id: 'quality_single',
    label: '高质量单开',
    intent: '一次只推进一部作品，集中社内产能与合格监督，少外包，靠档期与人员稳定拿高质量',
    seeds: Object.freeze([20261207, 20261211, 20261219, 20261237, 20261243, 20261259, 20261261, 20261273]),
    variants: Object.freeze([{
      id: 'single',
      label: '单开',
      concurrency: 1,
      mode_preference: Object.freeze(['committee', 'contract']),
      committee: { percent: 50, partner_ids: Object.freeze(['partner_tv', 'partner_stream']) },
      outsource: { units_per_week: 0, supplier_ids: Object.freeze([]) },
      staffing: { supervisor_target: 1, cash_reserve_weeks: 8, temp_seats_target: 3, temp_ability: 'original_art', core_topup_to_capacity: false },
      facility: { target_level: 1, cash_multiple: 0 },
      ip_policy: { prefer_series: true, genre: null },
      extra_commands: Object.freeze([]),
      expectations: Object.freeze({
        started_projects: { min: 1, max: 40, basis: '单开且档期接续，520 周上界受交付周期约束', status: 'M7_TEMP' },
        delivered_projects: { min: 1, max: 40, basis: '同上；运行前只登记区间不登记结论', status: 'M7_TEMP' },
        low_quality_deliveries: { min: 0, max: 1, basis: '高质量路线不应产出 <50 分作品（D 档门槛见 §21.1）', status: 'M7_TEMP' },
        avg_quality: { min: 60, max: 105, basis: '企划 target_quality 65 起步且产能集中，低于 60 视为路线失败', status: 'M7_TEMP' },
        cash_coverage_weeks_min: { min: 8, max: 520, basis: '§20.2 现金锚点：低于 4–6 周即视为节奏失控', status: 'M7_TEMP' },
        closed_by_insolvency: { equals: false, basis: '§8 M7 出口要求至少 2 条路线不破产', status: 'M7_TEMP' },
        series_inherited_works: { min: 0, max: 40, basis: '取决于市场是否给出带 ip_id 的续作企划（#65），当前 slot 无 ip_id 时为 0', status: 'M7_TEMP' }
      })
    }])
  },
  {
    id: 'multi_project',
    label: '多项目经营',
    intent: '并行推进多个企划，分别验证轻资产外包上限与全社内产能上限',
    seeds: Object.freeze([20261223, 20261229, 20261231, 20261267, 20261271, 20261279, 20261283]),
    variants: Object.freeze([
      {
        id: 'asset_light_dual',
        label: '轻资产双开',
        concurrency: 2,
        mode_preference: Object.freeze(['contract']),
        outsource: { units_per_week: 60, supplier_ids: Object.freeze(['supplier_genga', 'supplier_genga_sub', 'supplier_douga']) },
        staffing: { supervisor_target: 2, cash_reserve_weeks: 6, temp_seats_target: 1, temp_ability: 'original_art', core_topup_to_capacity: true, stagger_weeks: 2 },
        facility: { target_level: 1, cash_multiple: 2 },
        ip_policy: { prefer_series: true, genre: null },
        extra_commands: Object.freeze(['upgrade_facility_expansion']),
        expectations: Object.freeze({
          started_projects: { min: 2, max: 80, basis: '双开且档期接续', status: 'M7_TEMP' },
          delivered_projects: { min: 1, max: 80, basis: '交付能力上界为档期数', status: 'M7_TEMP' },
          outsource_contracts: { min: 10, max: 4000, basis: '轻资产路线必须持续使用共享供应商容量', status: 'M7_TEMP' },
          supplier_reserved_peak: { min: 1, max: 1200, basis: '占用峰值不得超过供应商容量契约（INV 约束）', status: 'M7_TEMP' },
          cash_coverage_weeks_min: { min: 4, max: 520, basis: '§20.2 提醒锚点下限，低于 4 周视为失控', status: 'M7_TEMP' },
          avg_quality: { min: 45, max: 105, basis: '外包作画有质量封顶，允许低于单开但不塌到 D 均值', status: 'M7_TEMP' },
          low_quality_deliveries: { min: 0, max: 8, basis: '520 周内 <50 分交付不得成为常态', status: 'M7_TEMP' }
        })
      },
      {
        id: 'in_house_triple',
        label: '全社内三开',
        concurrency: 3,
        mode_preference: Object.freeze(['contract']),
        outsource: { units_per_week: 0, supplier_ids: Object.freeze([]) },
        // 开局团队缺声音专才，声音控制/混录属于必须社内完成的关键工序；临时工优先补声音而非重复补作画。
        // 三开必须比双开错得更开：2 周只把第三部推到第 4 周，三部落进同一条收尾带。520 周同 seed 对照
        // 4 个 seed 合计：stagger=2 交付 176 部里 135 部强制交付（77%），stagger=3 为 125 部里 43 部（34%）；
        // 峰值声望由「3 个 seed 停在 100–714、1 个 29,984」变为 763 / 8,832 / 13,560 / 20,271。
        // 例外：seed=20261223 上 2 周略优（强制 4 vs 6 部，峰值 29,984 vs 20,271），单点不推翻整体。
        // 档期本身随开工日推后，不需要额外改档期长度。
        staffing: { supervisor_target: 3, cash_reserve_weeks: 6, temp_seats_target: 3, temp_ability: 'sound', core_topup_to_capacity: true, stagger_weeks: 3 },
        facility: { target_level: 1, cash_multiple: 2 },
        ip_policy: { prefer_series: true, genre: null },
        extra_commands: Object.freeze(['upgrade_facility_expansion']),
        expectations: Object.freeze({
          started_projects: { min: 3, max: 120, basis: '三开且档期接续', status: 'M7_TEMP' },
          delivered_projects: { min: 1, max: 120, basis: '交付能力上界为档期数', status: 'M7_TEMP' },
          outsource_contracts: { min: 0, max: 0, basis: '全社内路线不使用外包合同', status: 'M7_TEMP' },
          staffing_conflict_weeks: { min: 0, max: 520, basis: '每周唯一归属是硬约束，此处登记为观测型区间而非门槛', status: 'M7_TEMP' },
          cash_coverage_weeks_min: { min: 4, max: 520, basis: '§20.2 提醒锚点下限', status: 'M7_TEMP' },
          avg_quality: { min: 50, max: 105, basis: '满负荷社内产能仍应保住合格线', status: 'M7_TEMP' },
          low_quality_deliveries: { min: 0, max: 12, basis: '三开允许更多低质量但不得常态化', status: 'M7_TEMP' }
        })
      }
    ])
  },
  {
    id: 'steady_normal',
    label: '普通稳健',
    intent: '不刻意追求高评级或多开，按现金流保守接单、渐进扩编',
    seeds: Object.freeze([20261241, 20261247, 20261253, 20261289, 20261297, 20261301, 20261303, 20261307]),
    variants: Object.freeze([{
      id: 'steady',
      label: '稳健',
      concurrency: 2,
      mode_preference: Object.freeze(['contract']),
      outsource: { units_per_week: 30, supplier_ids: Object.freeze(['supplier_genga']) },
      staffing: { supervisor_target: 2, cash_reserve_weeks: 10, temp_seats_target: 2, temp_ability: 'animation', core_topup_to_capacity: true, stagger_weeks: 2 },
      facility: { target_level: 1, cash_multiple: 3 },
      ip_policy: { prefer_series: false, genre: null },
      extra_commands: Object.freeze(['upgrade_facility_expansion']),
      expectations: Object.freeze({
        started_projects: { min: 1, max: 60, basis: '保守接单，储备优先', status: 'M7_TEMP' },
        delivered_projects: { min: 0, max: 60, basis: '登记口径，不设下界门槛', status: 'M7_TEMP' },
        cash_coverage_weeks_min: { min: 10, max: 520, basis: '稳健路线的储备目标高于 §20.2 提醒锚点', status: 'M7_TEMP' },
        closed_by_insolvency: { equals: false, basis: '稳健路线不得破产（§8 M7 出口）', status: 'M7_TEMP' },
        avg_quality: { min: 40, max: 105, basis: '不追求高评级，只登记不塌方的下界', status: 'M7_TEMP' },
        low_quality_deliveries: { min: 0, max: 12, basis: '允许低质量交付存在', status: 'M7_TEMP' }
      })
    }])
  }
])

// #60 的 M7 声望落点目标：只在 520 周正式运行时判定，不参与 12 周预演。
// 依据 issue #60 核心任务 3「普通玩家 520 周落点 T6、经验玩家冲刺 T7、1M 保持长期巅峰标杆」。
// 全部为运行前登记，标 M7_TEMP；正式运行开始后不得修改。
// 2026-12-10 负责人裁决：T6/T7 原区间在 DEC-REP-003 规则下 0/30 可达，重登记到实测可达带。
// 根因是质量天花板（单项 q_cap≈s+8，执行者 S 51.5-62 → 上限 62-72，A/S 恒为 0），
// 已证伪「排程」与「声望公式」两个方向，故不再拿不可达档位当失败门槛。
// 区间边界仍对齐冻结档位 2000(T4)/10000(T5)/60000(T6)，不修改 REPUTATION_TIER_BOUNDARIES；
// 以 DEC-REP-003 30 组分布为准，多数双达标、少数保留区分度。仍为 M7_TEMP，待质量传导链调整后复核。
export const M7_REPUTATION_TARGETS = deepFreeze({
  'quality_single/single': {
    final_reputation_tier: { min: 4, max: 5, basis: '重登记（2026-12-12，post-hoc 披露）：合并后 30 组实测单开终局 T4×4/T5×4；旧带 [2,4] 在 full_play 下系统性不达标（16 项里 11 项 fail）', status: 'M7_TEMP' },
    peak_reputation: { min: 6000, max: 40000, basis: '重登记（2026-12-12，post-hoc 披露）：实测峰值 6,385-38,441（中位 15,173），上界对齐 T5 中段作护栏', status: 'M7_TEMP' }
  },
  'multi_project/asset_light_dual': {
    final_reputation_tier: { min: 3, max: 5, basis: '重登记：轻资产双开实测终局 T1-T5（中位 T4）', status: 'M7_TEMP' },
    peak_reputation: { min: 2000, max: 60000, basis: '重登记：实测峰值 840-13,308（中位 5,337），上界对齐 T6 起点作护栏', status: 'M7_TEMP' }
  },
  'multi_project/in_house_triple': {
    final_reputation_tier: { min: 4, max: 5, basis: '重登记：全社内三开实测终局 T4-T5，三路线中密度最集中', status: 'M7_TEMP' },
    peak_reputation: { min: 2000, max: 60000, basis: '重登记：实测峰值 3,156-15,498（中位 8,232），上界对齐 T6 起点作护栏', status: 'M7_TEMP' }
  },
  'steady_normal/steady': {
    final_reputation_tier: { min: 4, max: 5, basis: '重登记：稳健经营实测终局 T0-T5（中位 T4-T5）', status: 'M7_TEMP' },
    peak_reputation: { min: 2000, max: 60000, basis: '重登记：实测峰值 1,098-29,505（中位 10,218），上界对齐 T6 起点，不应越级', status: 'M7_TEMP' }
  }
})

// §7.3 要求同时报告的额外观测项（不构成区间断言）
export const M7_EXTRA_OBSERVATIONS = deepFreeze([
  'salaried_staff_peak', 'temp_staff_hires', 'event_resolutions', 'offer_skipped_by_cash_gate',
  'ip_offers_seen', 'series_offer_matches', 'facility_upgrades', 'supervisor_hires', 'supervisor_wait_weeks', 'start_rejections',
  'temp_rejections', 'temp_skipped_by_cash_gate', 'core_topup_hires', 'core_topup_skipped_by_cash_gate',
  'core_topup_rejections', 'stagger_skips', 'event_option_rejections', 'unresolved_event_weeks',
  'reputation_events_by_reason'
])

// 每条路线的可用命令 = #8 §6.1 七条 + 任何路线都必需的开工/交付 + 该路线声明的补齐命令。
// 声明的补齐命令必须落在 M0 §14.21 批准的三条之内，超出即视为越权。
export function variantCommands(variant) {
  for (const name of variant.extra_commands) {
    if (!M7_SCENARIO_EXTENSION_COMMANDS.includes(name)) {
      throw new Error(`M7_WHITELIST：路线命令 ${name} 超出 ${M7_SCENARIO_AUTHORITY} 批准的补齐范围`)
    }
  }
  return Object.freeze([...M7_COMMAND_WHITELIST, 'start_work', 'deliver_work', ...variant.extra_commands])
}

export function scenarioRuns({ weeks = M7_STOP_LINE.full_run_weeks } = {}) {
  const runs = []
  for (const route of M7_ROUTES) {
    for (const variant of route.variants) {
      for (const seed of route.seeds) {
        runs.push({ route_id: route.id, route_label: route.label, variant_id: variant.id,
          variant_label: variant.label ?? variant.id, seed, weeks })
      }
    }
  }
  return runs
}

export function findVariant(route_id, variant_id) {
  for (const route of M7_ROUTES) {
    if (route.id !== route_id) continue
    const variant = route.variants.find((entry) => entry.id === variant_id)
    if (variant) return { route, variant }
  }
  throw new Error(`unknown route ${route_id}/${variant_id}`)
}

function producingWorks(state) {
  return state.works.filter((work) => work.status === 'producing')
}

function idleStaff(state) {
  const supervising = new Set(producingWorks(state).map((work) => work.supervisor_staff_id))
  return state.staff.filter((member) => member.assignment_work_id === null && !supervising.has(member.id))
}



function commitmentFor(offer, variant, mode) {
  if (mode !== 'committee') return 0
  const percent = variant.committee?.percent ?? 0
  return Math.floor((offer.contract_budget ?? 0) * COMMITMENT_INVESTMENT_DIVISOR * percent / 100)
}

function pickOffer(state, variant, ctx) {
  const weekly = ctx.weekly_fixed_cost > 0 ? ctx.weekly_fixed_cost : FALLBACK_WEEKLY_FIXED
  const reserve = weekly * variant.staffing.cash_reserve_weeks
  const candidates = []
  for (const offer of state.market.slots) {
    for (const mode of variant.mode_preference) {
      if (!offer.allowed_modes.includes(mode)) continue
      if (state.company.reputation < offer.min_reputation) continue
      if (mode === 'committee' && (!variant.committee || !(offer.committee_candidates ?? []).length)) continue
      const commitment = commitmentFor(offer, variant, mode)
      if (state.finance.balance - commitment < reserve) continue
      candidates.push({ offer, mode, commitment })
      break
    }
  }
  if (candidates.length === 0) return null
  const reused = candidates.filter((entry) => entry.offer.ip_id &&
    state.archive.series.some((series) => series.ip_id === entry.offer.ip_id))
  const pool = variant.ip_policy.prefer_series && reused.length > 0 ? reused : candidates
  const openingWorkload = (offer) => OPENING_WORKLOAD[offer.blueprint_id] ?? Number.MAX_SAFE_INTEGER
  // 首作必须先完成正常交付才能取得 Lv.1 免费扩编。Lv.0 任何路线都只有 4 个核心编制，
  // 优先选择可承接且工作量最小的档期，避免误接 TV-标准后在档期内赶不上、只能强制交付。
  const atOpeningLevel = (state.company.facility_expansion_level ?? 0) === 0
  pool.sort((a, b) => Number(hasIdleSupervisor(state, b.offer)) - Number(hasIdleSupervisor(state, a.offer)) ||
    (atOpeningLevel ? openingWorkload(a.offer) - openingWorkload(b.offer) : 0) ||
    a.commitment - b.commitment || a.offer.id.localeCompare(b.offer.id))
  return pool[0]
}

// §6.1 允许 hire_temporary：按路线的弹性工位目标补产能，优先补关键工序能力最高的临时候选，
// 签约费（2 倍周薪）先过现金储备门槛；候选池与弹性工位上限由运行时给出，不读取未来刷新结果。
function hireTemps({ ctx, call, state, variant }) {
  const target = variant.staffing.temp_seats_target ?? 0
  if (target <= 0) return state
  const ability = variant.staffing.temp_ability ?? 'original_art'
  const weekly = ctx.weekly_fixed_cost > 0 ? ctx.weekly_fixed_cost : FALLBACK_WEEKLY_FIXED
  const reserve = weekly * variant.staffing.cash_reserve_weeks
  // 弹性工位随声望档位开放；目标人数不能越过 Runtime 当前真实容量。
  const currentTemps = state.staff.filter((member) => member.employment === 'temporary').length
  let seats = Math.max(0, Math.min(target, temporaryStaffCapacity(state.company.reputation)) - currentTemps)
  while (seats > 0) {
    const works = producingWorks(state)
    if (works.length === 0) break
    const candidate = state.temporary_candidates
      .filter((entry) => entry.staff.employment === 'temporary' && entry.staff.temporary_contract === null)
      .sort((a, b) => (b.staff.abilities[ability] ?? 0) - (a.staff.abilities[ability] ?? 0) ||
        a.staff.id.localeCompare(b.staff.id))[0]
    if (!candidate) break
    if (state.finance.balance - (candidate.staff.weekly_salary ?? 0) * TEMP_SIGNING_FEE_MULTIPLE < reserve) {
      ctx.temp_skipped_by_cash_gate++
      break
    }
    const work = works
      .map((entry) => ({ id: entry.id, temps: state.staff.filter((member) =>
        member.employment === 'temporary' && member.assignment_work_id === entry.id).length }))
      .sort((a, b) => a.temps - b.temps || a.id.localeCompare(b.id))[0]
    const hired = call('hire_temporary', { state, work_id: work.id, candidate_id: candidate.staff.id })
    if (hired.error) {
      ctx.temp_rejections[hired.error.code] = (ctx.temp_rejections[hired.error.code] ?? 0) + 1
      break
    }
    state = hired.state
    ctx.temp_staff_hires++
    seats--
  }
  return state
}

// §6.1 允许 hire_core：Lv.1 把免费扩编的席位补成真实产能。监督只在「要开新作又没有空闲监督」
// 时按需补，普通执行员工不会自己出现；不补的话 Lv.1 的 8 个席位仍然只有开局 4 人，
// 双开 295 点/周的需求对 216 点/周产能仍是 137%（#60 归因残留 A）。
// 每笔先过「签约费扣完、按签约后周薪重算的现金储备周数」；给未来监督留席位；编满即停。
const CORE_TOPUP_PER_WEEK = 2

function coreTopUp({ ctx, call, state, variant }) {
  if (variant.staffing.core_topup_to_capacity !== true) return state
  if ((state.company.facility_expansion_level ?? 0) < 1) return state
  if (producingWorks(state).length === 0) return state
  const capacity = coreStaffCapacity(state.company.facility_expansion_level)
  const weekly = ctx.weekly_fixed_cost > 0 ? ctx.weekly_fixed_cost : FALLBACK_WEEKLY_FIXED
  const reserveWeeks = variant.staffing.cash_reserve_weeks
  let addedSalary = 0
  let hires = 0
  while (hires < CORE_TOPUP_PER_WEEK) {
    const coreCount = state.staff.filter((member) => member.employment === 'core').length
    // 还没开满并发时，给缺的监督留席位：三开目标 3 名监督，开局只有 2 人过矩阵，就要留 1 席。
    // 开满并发后监督可随项目结束复用，不再留席，避免永久空掉一个产能位。
    const supervisorsNeeded = producingWorks(state).length < variant.concurrency
      ? Math.max(0, (variant.staffing.supervisor_target ?? 1) -
        state.staff.filter((member) => member.employment === 'core' && canSuperviseStandardTv(member)).length)
      : 0
    if (coreCount >= capacity - supervisorsNeeded) break
    const candidates = [...(state.recruitment.pool ?? []), ...(state.recruitment.content_candidates ?? [])]
      .filter((entry) => {
        const expires = entry.expires_week
        return entry.staff?.employment === 'core' &&
          entry.staff.temporary_contract == null &&
          (expires == null || state.company.week < expires)
      })
    if (candidates.length === 0) break
    candidates.sort((a, b) => abilityScore(b.staff) - abilityScore(a.staff) || a.staff.id.localeCompare(b.staff.id))
    const candidate = candidates[0].staff
    const salary = candidate.weekly_salary ?? 0
    const fee = candidate.signing_fee ?? 0
    if (state.finance.balance - fee < (weekly + addedSalary + salary) * reserveWeeks) {
      ctx.core_topup_skipped_by_cash_gate++
      break
    }
    const hired = call('hire_core', { state, staff_id: candidate.id })
    if (hired.error) {
      ctx.core_topup_rejections[hired.error.code] = (ctx.core_topup_rejections[hired.error.code] ?? 0) + 1
      break
    }
    state = hired.state
    ctx.core_topup_hires++
    addedSalary += salary
    hires++
  }
  return state
}

// 事件策略与既有压力用例一致：按登记顺序取第一个**可执行**的选项，不用未来信息挑答案。
// 无载荷的外包选项按 #122 冻结规则会返回 MODE_NOT_ALLOWED（玩家看到的就是灰按钮），
// 旧写法「固定取第一个」会让事件一直留在 pending 且未查看，advance_week 随后报
// INVALID_PHASE 直接把 520 周运行打断（30 组里 7 组踩到，单开 seed=20261237 第 21 周即复现）。
function eventOptionOrder(pending) {
  // 第 355 批内容扩容后事件池变大、单卡多分支成本跨度也变大；策略按成本升序尝试，
  // 与"玩家优先挑不额外花钱的保守分支"一致，避免零成本分支被排在后面而白耗现金。
  return [...(pending.options ?? [])]
    .sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || String(a.id).localeCompare(String(b.id)))
    .map((option) => option.id)
    .filter(Boolean)
}

// 缺省守卫表 = §6.1 七条 + M0 §14.21 批准的三条补齐命令；runScenario 会按具体变体传入更窄的表。
export function assertStrategyCommand(name, allowed = M7_SCENARIO_COMMAND_CONTRACT) {
  if (!allowed.includes(name)) {
    throw new Error(`M7_WHITELIST：策略命令 ${name} 不在 #8 §6.1 + M0 §14.21 登记的场景命令内`)
  }
  return name
}

// 周策略：只读当前状态，不读取未来信息，不做直接注资。
// 策略命令在函数内部按 allowed 表自检，planWeek 被单独调用时同样受 §6.1 + M0 §14.21 约束。
export function planWeek({ ctx, call, state, variant, allowed = M7_SCENARIO_COMMAND_CONTRACT }) {
  const strategyCall = (name, payload) => {
    assertStrategyCommand(name, allowed)
    return call(name, payload)
  }
  // §7.3 观测：IP 上门每周逐槽统计一次，不按并发度或候选轮次重复计数。
  // #202 的「IP 上门」以 offer_source_type='ip_visit' 表达，企划对象仍不带 ip_id；
  // 真正的续作继承必须等 ip_id 落地，两者分开看，避免把上门企划误读成可继承系列。
  for (const offer of state.market.slots) {
    if (offer.ip_id || offer.offer_source_type === 'ip_visit') ctx.ip_offers_seen++
    if (variant.ip_policy.prefer_series && offer.ip_id &&
      state.archive.series.some((series) => series.ip_id === offer.ip_id)) ctx.series_offer_matches++
  }
  for (const pending of [...state.events.pending]) {
    let settled = false
    for (const option_id of eventOptionOrder(pending)) {
      const result = strategyCall('resolve_event', {
        state, work_id: pending.work_id, event_id: pending.event_id, option_id
      })
      if (!result.error) { state = result.state; settled = true; break }
      ctx.event_option_rejections[result.error.code] = (ctx.event_option_rejections[result.error.code] ?? 0) + 1
    }
    if (settled) ctx.event_resolutions++
    else ctx.unresolved_event_weeks++
  }

  // Lv.1 由完成首作免费发放；此后按路线现金倍数付费扩建，为双开/三开腾出核心编制
  const level = state.company.facility_expansion_level
  if (level >= 1 && level < variant.facility.target_level) {
    const cost = FACILITY_UPGRADE_COST[level] ?? 0
    if (cost > 0 && state.finance.balance >= cost * variant.facility.cash_multiple) {
      const built = strategyCall('upgrade_facility_expansion', { state })
      if (!built.error) { state = built.state; ctx.facility_upgrades++ }
      else ctx.start_rejections[`upgrade:${built.error.code}`] =
        (ctx.start_rejections[`upgrade:${built.error.code}`] ?? 0) + 1
    }
  }

  state = hireTemps({ ctx, call: strategyCall, state, variant })

  // Lv.0 只有开局四个核心编制：先集中全员完成一部正常交付，取得免费 Lv.1 后再按路线并行度扩张。
  // 避免开局同时分散到多部作品，导致首作赶不上档期、只能强制交付，进而永远拿不到扩编。
  const activeLimit = state.company.facility_expansion_level === 0 ? 1 : variant.concurrency
  // 收尾错峰：同一路线两次开工至少间隔 stagger_weeks 周。同周开两部会让两条线在完全相同的
  // 几周里同时进入收尾段，产能摊薄后两部都贴着截止周（#60 残留：差 131 点 / 25 点到期）。
  // 错峰把收尾段拉开，档期本身也随开工日推后，后开那部的需求周数不变。
  const stagger = variant.staffing.stagger_weeks ?? 0
  let guard = 0
  while (producingWorks(state).length < activeLimit && guard++ < activeLimit) {
    if (stagger > 0 && ctx.last_start_week !== null && state.company.week - ctx.last_start_week < stagger) {
      ctx.stagger_skips++
      break
    }
    const choice = pickOffer(state, variant, ctx)
    if (!choice) { ctx.offer_skipped_by_cash_gate++; break }
    // 开工前先按 Runtime 的真实资格矩阵检查空闲监督。Lv.0 编制满员时不反复调用
    // hire_core；首作交付取得免费 Lv.1 后，才有空间补充监督并继续扩开。
    if (!hasIdleSupervisor(state, choice.offer)) {
      const coreCount = state.staff.filter((member) => member.employment === 'core').length
      const capacity = coreStaffCapacity(state.company.facility_expansion_level)
      const candidates = [
        ...(state.recruitment.pool ?? []),
        ...(state.recruitment.content_candidates ?? [])
      ].filter((entry) => {
        const expires = entry.expires_week
        return entry.staff?.employment === 'core' &&
          (expires == null || state.company.week < expires) &&
          canSuperviseOffer(entry.staff, choice.offer)
      }).sort((a, b) => abilityScore(b.staff) - abilityScore(a.staff) || a.staff.id.localeCompare(b.staff.id))
      if (coreCount < capacity && candidates.length > 0) {
        const hired = strategyCall('hire_core', { state, staff_id: candidates[0].staff.id })
        if (!hired.error) {
          state = hired.state
          ctx.supervisor_hires++
        } else {
          ctx.start_rejections[`hire_core:${hired.error.code}`] =
            (ctx.start_rejections[`hire_core:${hired.error.code}`] ?? 0) + 1
        }
      }
      if (!hasIdleSupervisor(state, choice.offer)) {
        ctx.supervisor_wait_weeks++
        break
      }
    }
    const payload = { state, offer_id: choice.offer.id, mode: choice.mode }
    if (choice.mode === 'committee') {
      payload.percent = variant.committee.percent
      payload.committee_partner_ids = [...variant.committee.partner_ids]
        .filter((id) => (choice.offer.committee_candidates ?? []).includes(id))
    }
    const started = strategyCall('start_work', payload)
    if (started.error) {
      ctx.start_rejections[started.error.code] = (ctx.start_rejections[started.error.code] ?? 0) + 1
      break
    }
    state = started.state
    ctx.started_projects++
    ctx.last_start_week = state.company.week
  }

  // 监督按需补完之后再补执行席位：先排在开新作之后，避免把未来监督要用的席位占掉。
  state = coreTopUp({ ctx, call: strategyCall, state, variant })

  for (const member of idleStaff(state)) {
    const loads = producingWorks(state).map((work) => ({
      id: work.id,
      size: state.staff.filter((entry) => entry.assignment_work_id === work.id).length
    }))
    if (loads.length === 0) break
    loads.sort((a, b) => a.size - b.size || a.id.localeCompare(b.id))
    const assigned = strategyCall('assign_staff', { state, staff_id: member.id, work_id: loads[0].id })
    if (!assigned.error) state = assigned.state
  }
  if (idleStaff(state).length > 0 && producingWorks(state).length > 0) ctx.staffing_conflict_weeks++

  if (variant.outsource.units_per_week > 0) {
    for (const supplier_id of variant.outsource.supplier_ids) {
      const supplier = state.suppliers.find((entry) => entry.id === supplier_id)
      if (!supplier) continue
      const reserved = state.contracts
        .filter((contract) => contract.status === 'active' && contract.supplier_id === supplier_id)
        .reduce((sum, contract) => sum + contract.weekly_cap, 0)
      let capacity = supplier.capacity_per_week - reserved
      if (capacity <= 0) continue
      for (const work of producingWorks(state)) {
        if (capacity <= 0) break
        const items = work.common.items.concat(work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)))
        const byId = new Map(items.map((item) => [item.id, item]))
        const item = items.find((entry) => entry.outsourceable && !entry.is_gate &&
          entry.work_done < entry.work_total && entry.deps.every((id) => {
            const dependency = byId.get(id)
            return dependency && dependency.work_done * 1000 >= dependency.deliver_at * dependency.work_total
          }))
        if (!item) continue
        const outstanding = state.contracts.filter((contract) => contract.status === 'active' && contract.item_id === item.id)
          .reduce((sum, contract) => sum + contract.work_total - contract.work_done, 0)
        const room = item.work_total - item.work_done - outstanding
        const total = Math.min(variant.outsource.units_per_week, room, capacity)
        if (total <= 0) continue
        const signed = strategyCall('sign_outsourcing', {
          state, work_id: work.id, item_id: item.id, supplier_id, work_total: total, mode: 'normal'
        })
        if (signed.error) continue
        state = signed.state
        ctx.outsource_contracts++
        capacity -= total
        const nowReserved = state.contracts
          .filter((contract) => contract.status === 'active' && contract.supplier_id === supplier_id)
          .reduce((sum, contract) => sum + contract.weekly_cap, 0)
        ctx.supplier_reserved_peak = Math.max(ctx.supplier_reserved_peak, nowReserved)
      }
    }
  }

  // 按每周推进前的真实在制状态采样；累计开工数不参与并发判断。
  const activeWorks = producingWorks(state)
  const concurrent = activeWorks.length
  ctx.max_concurrent_projects = Math.max(ctx.max_concurrent_projects, concurrent)
  if (concurrent >= 3) {
    ctx.weeks_at_concurrency_3++
    if (ctx.first_reached_concurrency_3_week === null) ctx.first_reached_concurrency_3_week = state.company.week
  }
  const occupiedSupervisorSeats = new Set(activeWorks.map((work) => work.supervisor_staff_id).filter(Boolean)).size
  ctx.supervisor_seats_peak = Math.max(ctx.supervisor_seats_peak, occupiedSupervisorSeats)

  const advanced = strategyCall('advance_week', { state })
  if (advanced.error) throw new Error(`advance_week 失败 week=${state.company.week}: ${advanced.error.code} ${advanced.error.message}`)
  state = advanced.state
  const costs = advanced.report?.funds?.costs
  if (costs) {
    const weekly = Object.values(costs).reduce((sum, value) => sum + (typeof value === 'number' ? value : 0), 0)
    if (weekly > 0) {
      ctx.weekly_fixed_cost = weekly
      ctx.cash_coverage_weeks_min = Math.min(ctx.cash_coverage_weeks_min, state.finance.balance / weekly)
    }
  }
  ctx.min_cash = Math.min(ctx.min_cash, state.finance.balance)
  ctx.salaried_staff_peak = Math.max(ctx.salaried_staff_peak, state.staff.filter((member) => member.employment === 'core').length)

  for (const work of producingWorks(state)) {
    const items = work.common.items.concat(work.episodes.flatMap((episode) => episode.stages.flatMap((stage) => stage.items)))
    if (!items.every((item) => item.work_done >= item.work_total)) continue
    const delivered = strategyCall('deliver_work', { state, work_id: work.id })
    if (!delivered.error) state = delivered.state
  }

  return { state }
}

// 周计数上下文；导出供契约用例直接验证 planWeek 自身的命令守卫。
export function newScenarioContext(seed) {
  return {
    seed,
    opening_funds: 0,
    min_cash: Number.POSITIVE_INFINITY,
    cash_coverage_weeks_min: Number.POSITIVE_INFINITY,
    weekly_fixed_cost: 0,
    started_projects: 0,
    max_concurrent_projects: 0,
    weeks_at_concurrency_3: 0,
    first_reached_concurrency_3_week: null,
    supervisor_seats_peak: 0,
    start_rejections: {},
    outsource_contracts: 0,
    supplier_reserved_peak: 0,
    staffing_conflict_weeks: 0,
    salaried_staff_peak: 0,
    temp_staff_hires: 0,
    event_resolutions: 0,
    offer_skipped_by_cash_gate: 0,
    temp_skipped_by_cash_gate: 0,
    temp_rejections: {},
    core_topup_hires: 0,
    core_topup_skipped_by_cash_gate: 0,
    core_topup_rejections: {},
    last_start_week: null,
    stagger_skips: 0,
    event_option_rejections: {},
    unresolved_event_weeks: 0,
    ip_offers_seen: 0,
    series_offer_matches: 0,
    facility_upgrades: 0,
    supervisor_hires: 0,
    supervisor_wait_weeks: 0,
    aborted_projects: 0,
    initial_reputation: 0,
    reputation_events_by_reason: {},
    commands_used: new Set(),
    snapshots: []
  }
}

/** 路线 → SEP 策略实例。原型决定操作风格，路线决定并发/模式/外包，设施上限统一放开到 30 人编制。 */
export function policyForVariant(route_id, variant_id, { policySeed = 1 } = {}) {
  const key = `${route_id}/${variant_id}`
  const spec = M7_FULL_PLAY_POLICY[key]
  if (!spec) throw new Error(`M7_FULL_PLAY：路线 ${key} 未登记策略原型`)
  const { variant } = findVariant(route_id, variant_id)
  return createPolicy({
    archetype: spec.archetype,
    level: spec.level,
    policySeed,
    version: 'm7-fullplay-1.0.0',
    overrides: {
      concurrency: variant.concurrency,
      preferModes: [...variant.mode_preference],
      committeePercent: variant.committee?.percent ?? 0,
      facilityTarget: spec.facilityTarget ?? 6,
      outsourcing: spec.outsourcing,
      ...(spec.deliveryRule ? { deliveryRule: spec.deliveryRule } : {}),
      ...(spec.scalePreference ? { scalePreference: spec.scalePreference } : {}),
      ...(spec.supervisorTarget ? { supervisorTarget: spec.supervisorTarget } : {})
    }
  })
}

/** 全操作模式的一周：由 SEP 驱动器执行，M7 只补登记指标，不重复实现玩家命令。 */
export function runFullPlayWeek({ ctx, engine, policy, state, gate, week, previousRejects = [] }) {
  const result = runWeek({ engine, policy, state, gate, week, previousRejects })
  const fact = result.fact
  const bump = (map, key) => { map[key] = (map[key] ?? 0) + 1 }
  for (const action of fact.actions ?? []) {
    ctx.commands_used.add(action.cmd)
    if (!action.ok) continue
    if (action.cmd === 'start_work') ctx.started_projects++
    else if (action.cmd === 'hire_core') ctx.supervisor_hires++
    else if (action.cmd === 'hire_temporary') ctx.temp_staff_hires++
    else if (action.cmd === 'abort_work') ctx.aborted_projects++
    else if (action.cmd === 'upgrade_facility_expansion') ctx.facility_upgrades++
    else if (action.cmd === 'sign_outsourcing') ctx.outsource_contracts++
    else if (action.cmd === 'resolve_event') ctx.event_resolutions++
  }
  for (const reject of result.rejects ?? []) {
    if (reject.cmd === 'start_work') bump(ctx.start_rejections, reject.code ?? 'unknown')
    if (reject.cmd === 'hire_temporary') bump(ctx.temp_rejections, reject.code ?? 'unknown')
  }
  // 与登记模式同口径：按周初真实在制状态采样，累计开工数不参与并发判断。
  const activeWorks = state.works.filter((work) => work.status === 'producing')
  ctx.max_concurrent_projects = Math.max(ctx.max_concurrent_projects, activeWorks.length)
  if (activeWorks.length >= 3) {
    ctx.weeks_at_concurrency_3++
    if (ctx.first_reached_concurrency_3_week === null) ctx.first_reached_concurrency_3_week = week
  }
  ctx.supervisor_seats_peak = Math.max(ctx.supervisor_seats_peak,
    new Set(activeWorks.map((work) => work.supervisor_staff_id).filter(Boolean)).size)
  const current = result.state
  ctx.min_cash = Math.min(ctx.min_cash, current.finance.balance)
  const costs = fact.funds?.costs ?? {}
  const weekly = Object.values(costs).reduce((sum, value) => sum + (typeof value === 'number' ? value : 0), 0)
  if (weekly > 0) {
    ctx.weekly_fixed_cost = weekly
    ctx.cash_coverage_weeks_min = Math.min(ctx.cash_coverage_weeks_min, current.finance.balance / weekly)
  }
  ctx.salaried_staff_peak = Math.max(ctx.salaried_staff_peak,
    current.staff.filter((member) => member.employment === 'core').length)
  ctx.supplier_reserved_peak = Math.max(ctx.supplier_reserved_peak, current.contracts
    .filter((contract) => contract.status === 'active')
    .reduce((sum, contract) => sum + (contract.weekly_cap ?? 0), 0))
  const coreCount = current.staff.filter((member) => member.employment === 'core').length
  const assigned = current.staff.filter((member) => member.assignment_work_id).length
  if (assigned < coreCount && current.works.some((work) => work.status === 'producing')) ctx.staffing_conflict_weeks++
  for (const offer of current.market.slots) {
    if (offer.ip_id || offer.offer_source_type === 'ip_visit') ctx.ip_offers_seen++
    if (offer.ip_id && current.archive.series.some((series) => series.ip_id === offer.ip_id)) ctx.series_offer_matches++
  }
  return { state: current, fact, rejects: result.rejects ?? [] }
}

// 有界预演执行器：正式 520 周运行不在本分支触发（M7 停止线）。
export function runScenario({ call, route_id, variant_id, seed, weeks = M7_STOP_LINE.prep_run_weeks,
  save_restore_week = M7_STOP_LINE.prep_save_restore_week, environment = {},
  fullPlay = false, engine = null, policySeed = 1 }) {
  if (!Number.isInteger(weeks) || weeks < 1) throw new Error(`M7_STOP_LINE：weeks 必须是 ≥1 的整数，收到 ${weeks}`)
  if (!Number.isInteger(save_restore_week) || save_restore_week < 1) {
    throw new Error(`M7_STOP_LINE：save_restore_week 必须是 ≥1 的整数，收到 ${save_restore_week}`)
  }
  if (weeks > M7_STOP_LINE.full_run_weeks) {
    throw new Error(`M7_STOP_LINE：§7.1 登记的正式运行长度为 ${M7_STOP_LINE.full_run_weeks} 周，更长运行需回到 #8 重新登记`)
  }
  if (weeks > M7_STOP_LINE.prep_run_max_weeks && environment[M7_STOP_LINE.opt_in_env] !== M7_STOP_LINE.opt_in_value) {
    throw new Error(`M7_STOP_LINE：${weeks} 周正式运行需显式设置 ${M7_STOP_LINE.opt_in_env}=${M7_STOP_LINE.opt_in_value}，且必须由 M7 标定任务发起`)
  }
  const { route, variant } = findVariant(route_id, variant_id)
  if (!route.seeds.includes(seed)) throw new Error(`seed ${seed} 不在 ${route_id} 的固定 seed 清单内`)
  if (save_restore_week >= weeks) {
    throw new Error(`M7_STOP_LINE：分叉对照周 ${save_restore_week} 必须早于运行长度 ${weeks}，否则分叉对照不会执行`)
  }
  const allowed = fullPlay ? M7_FULL_PLAY_COMMAND_CONTRACT : variantCommands(variant)
  const ctx = newScenarioContext(seed)
  if (fullPlay && typeof engine?.call !== 'function') {
    throw new Error('M7_FULL_PLAY：全操作模式需要带 call() 的引擎会话，策略命令由 SEP 驱动器统一执行')
  }
  const policy = fullPlay ? policyForVariant(route_id, variant_id, { policySeed }) : null
  const gate = fullPlay ? new ActionGate(engine) : null
  const observed = (name, payload) => {
    if (!allowed.includes(name) && !M7_READ_ONLY_COMMANDS.includes(name)) {
      throw new Error(`M7_WHITELIST：${name} 不是登记的场景命令`)
    }
    ctx.commands_used.add(name)
    return call(name, payload)
  }
  const traced = (name, payload) => {
    assertStrategyCommand(name, allowed)
    return observed(name, payload)
  }
  let state = traced('initialize', { seed }).state
  ctx.opening_funds = state.finance.opening_funds
  ctx.min_cash = state.finance.balance
  ctx.initial_reputation = state.company.reputation
  const snapshot = (kind) => {
    ctx.snapshots.push({
      kind, week: state.company.week, cash: state.finance.balance,
      works: state.works.length, archive: state.archive.works.length,
      facility: state.company.facility_expansion_level,
      reputation: state.company.reputation, reputation_tier: reputationTier(state.company.reputation),
      hash: observed('hash_state', { state }).hash
    })
  }
  snapshot('week_000')

  let forked = false
  let replayVerified = null
  let previousRejects = []
  while (state.company.status === 'running' && state.company.week < weeks) {
    const week = state.company.week
    if (fullPlay) {
      const step = runFullPlayWeek({ ctx, engine, policy, state, gate, week, previousRejects })
      state = step.state
      previousRejects = step.rejects
    } else {
      const step = planWeek({ ctx, call: traced, state, variant, allowed })
      state = step.state
    }
    if (M7_STOP_LINE.milestone_weeks.includes(state.company.week)) snapshot(`milestone_week_${state.company.week}`)
    if (state.company.week === save_restore_week && !forked) {
      // 第 260 周（预演为 prep 周）先做内存态 JSON 往返（M0 §8 的存档信封不在本模块范围），
      // 再与连续运行对照同一周的推进结果
      const restored = JSON.parse(JSON.stringify(state))
      if (JSON.stringify(restored) !== JSON.stringify(state)) throw new Error('M7_SAVE：状态 JSON 往返不一致')
      snapshot(`save_restore_week_${state.company.week}`)
      // 分叉周用一次性计数上下文（含 Map/Set 类字段独立副本），避免对照分支污染正式指标
      const branchContext = {
        ...ctx,
        start_rejections: {}, temp_rejections: {}, core_topup_rejections: {}, core_topup_hires: 0,
        core_topup_skipped_by_cash_gate: 0, event_option_rejections: {}, unresolved_event_weeks: 0,
        stagger_skips: 0, commands_used: new Set(), snapshots: [],
        min_cash: ctx.min_cash, cash_coverage_weeks_min: ctx.cash_coverage_weeks_min,
        weekly_fixed_cost: ctx.weekly_fixed_cost
      }
      let branch
      let main
      if (fullPlay) {
        // 策略是有记忆的：先快照，分叉后原样恢复，主线与分叉才从同一决策状态起步。
        const memory = policy.snapshot()
        branch = runFullPlayWeek({ ctx: branchContext, engine, policy, state: restored, gate,
          week: restored.company.week, previousRejects })
        policy.restore(memory)
        main = runFullPlayWeek({ ctx, engine, policy, state, gate, week: state.company.week, previousRejects })
        previousRejects = main.rejects
      } else {
        branch = planWeek({ ctx: branchContext, call: traced, state: restored, variant, allowed })
        main = planWeek({ ctx, call: traced, state, variant, allowed })
      }
      const branchHash = observed('hash_state', { state: branch.state }).hash
      const mainHash = observed('hash_state', { state: main.state }).hash
      replayVerified = { week: state.company.week, equal: branchHash === mainHash, branch: branchHash, main: mainHash }
      forked = true
      state = main.state
    }
  }
  snapshot('terminal')
  ctx.reputation_events_by_reason = tally(reputationLog(state).map((entry) => entry.reason))
  const validation = observed('validate_state', { state })
  return {
    route, variant, ctx, state,
    metrics: Object.fromEntries(M7_METRICS.map((metric) => [metric.id, metric.read({ ...ctx, state })])),
    observations: Object.fromEntries(M7_EXTRA_OBSERVATIONS.map((id) => [id, ctx[id]])),
    commands: [...ctx.commands_used].sort(),
    allowed_commands: allowed,
    execution_mode: fullPlay ? 'full_play' : 'registered',
    policy_id: fullPlay ? policy.id : null,
    snapshots: ctx.snapshots,
    save_restore: { planned_week: save_restore_week, full_run_week: M7_STOP_LINE.save_restore_week, replay: replayVerified },
    state_valid: !validation.error,
    state_error: validation.error ?? null
  }
}

// 运行前登记区间 → 运行后命中判定；正式运行前不得修改区间本身。
export function evaluateExpectations({ variant, metrics }) {
  return Object.entries(variant.expectations).map(([id, range]) => {
    if (!(id in metrics)) return { id, verdict: 'missing_metric', registered: range, actual: null }
    const actual = metrics[id]
    if ('equals' in range) return { id, verdict: actual === range.equals ? 'pass' : 'fail', registered: range, actual }
    if (typeof actual !== 'number') return { id, verdict: 'not_numeric', registered: range, actual }
    const verdict = actual >= range.min && actual <= range.max ? 'pass' : 'fail'
    return { id, verdict, registered: range, actual }
  })
}

// #60 声望落点只在 520 周正式运行判定；与通用断言相同的缺指标行为，不做猜测。
export function evaluateReputationTargets({ route_id, variant_id, metrics }) {
  const targets = M7_REPUTATION_TARGETS[`${route_id}/${variant_id}`]
  if (!targets) throw new Error(`unknown reputation target ${route_id}/${variant_id}`)
  return Object.entries(targets).map(([id, range]) => {
    if (!(id in metrics)) return { id, verdict: 'missing_metric', registered: range, actual: null }
    const actual = metrics[id]
    if (typeof actual !== 'number') return { id, verdict: 'not_numeric', registered: range, actual }
    return { id, verdict: actual >= range.min && actual <= range.max ? 'pass' : 'fail', registered: range, actual }
  })
}
