---
title: "M0 契约冻结（v4.0）"
kind: canon
status: active
owner: project
updated: 2026-12-07
canonical_for: doc-canon-m0-contract-freeze
supersedes: []
superseded_by: []
---

# M0 契约冻结（v4.0）

> 状态：**已建立并合入 main 的 v4 契约基线（2026-11-24）**。本文冻结的是当前可依赖的基线，不代表后续禁止修补或演进；契约变更按 §13 与[工程变更治理](ENGINEERING_CHANGE_GOVERNANCE.md)执行。
> 上位文档：[领域架构设计 v1.4](DOMAIN_ARCHITECTURE.md)、[制作蓝图规范](BLUEPRINT_SPEC.md)
> 权威玩法：[DECISION_LOG.md](../decisions/DECISION_LOG.md)
> 冻结基线提交：`9bee444`（本文所在提交为其子提交）
> 运行方式：`npm run validate:blueprint`、`npm run validate:handover`

---

## 1. 冻结声明

### 1.1 冻结什么

| 类别 | 内容 | 变更成本 |
| --- | --- | --- |
| 状态形状 | `GameState v4` 的聚合、字段、可空规则 | 高：影响校验器、存档、全部读模型 |
| 不变式 | INV-01 – INV-31 | 高：每条都要有对应断言 |
| 命令面 | 27 个命令的输入、守卫、错误码 | 中：影响 UI 与测试 |
| 回执形状 | 命令返回键与 `advance_week.report` 键树 | 中：UI 按回执渲染（字段级见数据字典 §5） |
| 错误码 | 16 个稳定码 | 中：UI 按码分支 |
| 旧版危机白名单 | 仅作为历史记录，不授权当前命令 | 历史契约；当前无危机状态或危机期命令集合 |
| 存档策略 | v4 信封、版本拒绝、单槽 | 高：影响老存档 |
| 蓝图契约 | schema、依赖语义、门槛语义 | 中：影响内容生产 |

### 1.2 不冻结什么

- 一切数值：工作量、系数、阈值、期限、概率。归 `[PLACEHOLDER]` 与模拟标定。
- UI 版式、文案、交互细节。
- 内容数量：蓝图份数、事件卡数量、员工样本数量。
- 领域内部的函数拆分与文件组织（只要不破坏 INV）。

### 1.3 冻结的含义

- M1 及之后不得为了实现便利、代码风格偏好或局部重构而擅自改变字段名、可空性、不变式或错误码语义。
- **冻结不等于永不修改**：后续发现缺陷、遗漏、跨模块冲突或新需求时，允许修补本契约；先判断能否通过兼容扩展、适配或局部修正解决，不得默认重做整个模块或架构。
- 需要改变既有字段、可空性、不变式、命令或错误码时，先证明现有形状无法合理表达目标，并按 §13 提交变更说明、迁移与回归方案；未经负责人批准，不得自行合入破坏性契约变更。
- 内部实现可在不改变对外行为和契约的前提下持续整理；无关模块不得搭车重构。
- **"文档冻结"不等于"功能实现"**：本文件不宣称任何运行时行为已经存在。

---

## 2. 根结构与版本

```text
GameState {
  version: 4
  seed: uint32                      // 唯一随机输入；不存计数器
  company: Company
  staff: Staff[]
  recruitment: Recruitment            // Staff 域：核心招聘池/自由池/内容候选/保底计数/每周 scout 事实（§14.13）
  temporary_candidates: PoolCandidate[] // Staff 域：独立临时候选，0..1 项（§14.13.1）
  works: Project[]                  // 活动项目；settled 后移出
  suppliers: Supplier[]
  contracts: OutsourceContract[]
  partners: Partner[]
  committees: Committee[]
  market: MarketState
  events: EventState
  finance: Finance
  archive: Archive
}

SaveRecord { version: 4, savedAt: ISO8601, rules_version: string, state: GameState }
```

**不存在的字段**（v3 遗产，禁止复活）：`phase`（全局经营阶段）、`project`（单数）、`pending_event`（顶层单槽）、`preview`（派生）、`last_project_id`、`company.finance`、`project.finance`、`StageResult`、`OfferSnapshot.previous_work_id`。V4 系列关系只使用 `ip_id` 来源链，不按标题猜测续作。

**派生值不入存档**：`risk`、`preview`、读模型（`company_overview` 等）、`week_receipt`、`target_effective`。加载时由核心重算。

---

## 3. 聚合契约

只列**必填/可空/关键约束**，完整字段语义见架构 §7；字段级展开、实现状态与分歧登记见 [DATA_DICTIONARY_V4.md](DATA_DICTIONARY_V4.md)（#53），字段唯一写入方与跨模块读写矩阵见其 §10。

| 对象 | 必填 | 可空 | 关键约束 |
| --- | --- | --- | --- |
| `Company` | id, name, founded_week, week, status, end_reason, reputation, reputation_log | facility_expansion_level（仅旧 v4 缺省 0）, facilities（可空数组，六设施已实现）, office_tier（整数 0/1/2，缺省 0） | week ∈ [0,520]；status=running ⇒ week<520；缺少其余必填键、含未知键或类型不符均拒绝；id/name 非空，founded_week ∈ [0,week]，reputation ≥ 0；reputation_log[] 每项固定为 `{week, reason, delta, after}`，week ∈ [0,company.week]、reason 非空、after 非负，非空日志的末项 after 必须等于 reputation；facility_expansion_level ∈ [0,6]，旧 v4 缺少时默认 0；office_tier/facilities 是设施槽位与效果轴，不是第二套编制权威；core_staff_capacity 由设施扩建等级派生，仅统计核心员工名册，不含临时员工 |
| `Staff` | id, name, role, employment, abilities(7维), experience, potential(7维), revealed_potential(7维), talent_type, signing_fee, weekly_salary, fatigue, morale, departure_warning, assignment_work_id, release_after_week | last_participation, temporary_contract | core/temp 均使用一次性 signing_fee + weekly_salary>0；不再使用 project_fee；core 的 temporary_contract=null；temp 的 assignment_work_id = 合同项目；公司至少保留 1 名 core |
| `Project` | id, offer, mode, investment, channels, opened_week, deadline_week, extension, status, supervisor_staff_id, common, episodes, plan | ip_id, committee_id, tv_service, delivery, released_staff_ids（缺省空数组） | committee 模式才可有 committee_id；episodes 长度 = offer.episode_count；`released_staff_ids` 记录本作品内已成功撤回过的员工（§14.20） |
| `CommonProduction` | id, items | — | items 非空 |
| `EpisodeProduction` | id, index, stages | — | stages 恰 6 个，顺序固定；实现为 6 元素数组，每元素带 `key`（非 JSON 对象键），见数据字典 §3.4 |
| `WorkItem` | id, key, ability(主能力), secondary_ability, work_total, work_done, deliver_at, deps, is_gate, outsourceable, quality_weight_permille, core_aesthetic, in_house_points, in_house_ability_centi_sum, external_points, external_quality_milli_sum, external_min_quality, quality, contributors, polish_work_done, polish_weeks, polish_recovery_milli, polish_uplift_weeks, polish_quality_milli | polish_recovery_milli / polish_uplift_weeks / polish_quality_milli 旧档缺省 `0` | 0 ≤ work_done ≤ work_total；deliver_at ∈ [1,1000]；outsourceable 为布尔值，公共制作与门槛项不得外包；quality_weight_permille ∈ [0,1000] 且满足 INV-30；三个打磨账本字段非负、`polish_uplift_weeks ≤ polish_weeks`、`polish_quality_milli ≤ 5000`，未完成工作项必须全为 0（§14.20 与设计基线 §10.2/§10.3） |
| `WorkPlan` | intensity, focus, outsourcing, overtime, target, auto_flow, item_locks, polish | auto_flow 缺省 `true`；item_locks 缺省空数组；polish 缺省 `false` | target 至多一个，引用本项目单集/阶段；`item_locks[]` 每项固定 `{staff_id, item_id}`，INV-01 校验 id 非空、同一员工同一项目至多一条、员工在名册内、工作项属于本项目；「员工已归属本项目、工作项依赖已解锁且未完成」由命令 26 的入口守卫保证，存档侧允许锁随进度变为惰性（该项完工后不再被指派，不视为非法）（§14.20）；`polish` 为 §10.3 项目级专项打磨开关，仅在 `auto_flow` 为真时参与本周分派 |
| `Supplier` | id, name, specialties, capacity_per_week, quality, speed, price_per_unit, reliability, unlocked_week | — | 目录只增不改 |
| `OutsourceContract` | id, supplier_id, work_id, episode_id, item_id, ability, mode, work_total, work_done, weekly_cap, fee_total, fee_paid, signed_week, due_week, status | — | item 属于同一 work，且只能是 `outsourceable=true` 的 episode 非 gate 项；Σactive weekly_cap ≤ supplier 容量 |
| `Partner` | id, name, type, channels, prestige, relationship, history, status | — | 渠道唯一；名册与解锁门槛属内容层 `content/partners/*.json`，state 只保留这 8 个权威字段；`unavailable → known` 仅在周结算按 `company.reputation` 门槛翻转，未解锁伙伴由既有 `start_work` 的 `MODE_NOT_ALLOWED` 守卫拦截（issue #6 B/R1，门槛数值 [M7_TEMP]） |
| `Committee` | id, work_id, members, formed_week, status | closed_week；成员 share_bps | 一成员一渠道，bd 不挂成员；新成员 share_bps∈[0,10000]，外部份额+公司 percent×100=10000；旧成员仅可全体同时缺省 |
| `MarketState` | heat, slots, refresh_week, competitors, last_competition_round | custom_offer, proposal, staff_proposal | `market.slots ≤ 4`；初始生成 4 个企划，每周只补空槽；自定/提案为独立槽；`staff_proposal` 是裁决二（issue #235）的员工原创提案槽，与 `proposal` 并列、只投影 `source_type="original"` 的企划卡设定，不进四槽；Offer 生命周期字段见 §14.13；`competitors` 为当轮竞品名册（每项 `{id,name,focus_genre,pressure_permille}`，最多 2 家，由 (seed,week) 坐标派生），`last_competition_round` 为最近一次有竞品出场的周；竞争只抬高同赛道企划的 `min_reputation`（≤120），不改预算/工期/工作量（issue #6 A/R1，数值 [M7_TEMP]） |
| `Recruitment` | pool, free_pool, content_candidates, pity, last_scout_week | `content_candidates` 旧存档缺省为空 | Staff 唯一持有；pool 只含 `origin="regular"\|"scout"` 的核心候选，free_pool 仅含 `origin="regular"` 的回池核心候选，content_candidates 仅含 `origin="content"` 的人物卡候选（上限/窗口 `[M7_TEMP]`）；详见 §14.13 |
| `temporary_candidates`（根数组） | PoolCandidate[] | 数组可为空 | Staff 唯一持有；0..1 项，每项 `{staff, expires_week:null, origin:"temporary"}` 且 `staff.employment="temporary"`；独立展示、每周刷新；旧 v4 存档迁移见 §8.3 |
| `Finance` | opening_funds, balance, entries, loans, solvency | — | balance = opening + Σentries；running 时 balance ≥ 0，bankrupt 的 closing/ended 允许负余额；当前 `loans=[]`、`solvency.state="normal"`；两字段仅作后续更新预留，不授权危机或融资 |
| `EventState` | pending[], last_event_week, per_work | pending 数组可为空 | 每条待处理事件带 work_id/event_id/triggered_week/viewed；viewed 缺失即非法输入，不静默当未查看（§14.12）；pending 中每项目至多一条；不同项目可同周各有事件；last_event_week 不得充当全局单槽 |
| `Archive` | works: WorkRecord[], series: Series[] | company_result | WorkRecord 只追加；系列按 IP 追加作品并单调推进 last_week |

**Archive 当前冻结口径**：`WorkRecord` 有 32 个必填根字段；M4 新结算可再成组出现 `commercial_allocations/fixed_prelaunch_cost/fixed_prelaunch_cost_paid/fixed_prelaunch_cost_waived` 四个可选根字段，旧 Archive 保持 32 字段。根字段及嵌套 `quality/channel_breakdown/finance_summary/episodes/team` 形状以 `docs/v4-contract-shape.json` 与 `docs/canon/DATA_DICTIONARY_V4.md` §3.9 为准。`team[]` 必填 `{id,name,role}`；新记录可同时携带 `{employment,abilities,is_supervisor}`，其中 `abilities` 为七维能力、`is_supervisor` 表示曾任或当前监督，旧三字段记录合法且三个详情字段不得部分出现。已离岗贡献者沿用 `Project.contributor_snapshots` 中离岗时冻结的完整详情，旧快照缺详情时不补猜。系列来源链为 `OfferSnapshot.ip_id → Project.ip_id → WorkRecord.ip_id → Archive.series`；`completed/deadline/company_closed` 交付结算与 WorkRecord 同次原子写入系列，`aborted` 保留 WorkRecord 但不写系列。首次交付冻结系列标题，后续同 IP 交付只追加 `works` 并更新 `last_week`；不同 IP 不按标题合并。`finance_summary.profit = contract_received - contract_refund + commercial_share + success_reward - investment_paid - total_costs`，不重复扣除已计入 `costs.penalty` 的扣罚。

---

## 4. 不变式清单（必须断言）

| # | 不变式 | 违反时的码 |
| --- | --- | --- |
| INV-01 | 根对象字段齐全，`version=4`，类型与取值范围合法；`temporary_candidates` 为 0..1 个规范临时候选，`recruitment.pool` 只含 regular/scout 核心候选、`free_pool` 仅含 regular 回池候选、`content_candidates` 仅含人物卡目录白名单内的 `origin="content"` 核心候选且必带签约窗口，三者不混放（旧 v4 缺 `temporary_candidates` 仅按 §8.3 迁移，缺 `content_candidates` 按空数组处理） | INVALID_STATE |
| INV-02 | 全部实体 id 全局唯一（work/staff/supplier/contract/partner/committee/offer/item/archive） | INVALID_STATE |
| INV-03 | `0 ≤ work_done ≤ work_total`；`deliver_at ∈ [1,1000]` | INVALID_STATE |
| INV-04 | `deps` 无环、不自指、只引用本项目工作项（可跨容器，不跨项目） | INVALID_STATE |
| INV-05 | 工作项无 `status` 字段；`unlocked/delivered/complete` 全部派生 | INVALID_STATE |
| INV-06 | 每个单集恰有 6 个阶段，键固定为 `content_design / storyboard_key_animation / animation / art_visual / photography_editing / sound_delivery`，顺序固定 | INVALID_STATE |
| INV-07 | 每集至少一个 `is_gate`，且只出现在 `sound_delivery` | INVALID_STATE |
| INV-08 | 作品可交付 ⇔ 所有 `is_gate` 项 `delivered`（派生，不存字段） | — |
| INV-09 | `assignment_work_id` 为 null 或指向 `producing` 项目 | INVALID_STATE |
| INV-10 | 同一周一名员工只有一个归属；临时人员归属恒等于合同项目 | INVALID_STATE |
| INV-11 | `last_participation.week` ∈ {`week-1`, null} | INVALID_STATE |
| INV-12 | `contributors` 只增不删、无重复、只含历史上实际参与过该工作项的员工；历史引用不要求其仍在当前 Staff 名册 | INVALID_STATE |
| INV-13 | 委员会成员不重复、渠道不重复、`bd` 不挂成员；成员 share_bps 只能全体同时携带或同时缺省，携带时外部份额与公司 percent×100 合计 10000 bps | INVALID_STATE |
| INV-14 | contract ⇒ `investment.percent=0 ∧ paid=0 ∧ committee_id=null`；committee ⇒ percent ∈ {10..100} 且 committee_id≠null | INVALID_STATE |
| INV-15 | `allowed_modes`：普通企划含 contract 与 committee；原创仅 committee | INVALID_STATE |
| INV-16 | `balance = opening_funds + Σ entries.amount` | INVALID_STATE |
| INV-17 | 每笔 entry 只属一个 category；`commercial_share_received` 与 `success_reward_received` 只能由交付结算写入，`contract_received` 按 `start_work` 立项契约写入 | INVALID_STATE |
| INV-18 | 当前 Finance 保留 `loans=[]` 与 `solvency.state="normal"` 作为后续更新预留；不得出现 `Loan` 实体、非空 loans 或 `solvency.state="crisis"`；融资与危机周机制不属于当前状态契约 | INVALID_STATE |
| INV-19 | 同一供应商 `Σ active 合同 weekly_cap ≤ capacity_per_week` | CAPACITY_EXCEEDED |
| INV-20 | 合同 `item_id` 属于同一 `work_id`；累计交付不超过该项 `work_total` | INVALID_STATE |
| INV-21 | `running ⇒ week < 520`；`week` 只由 `advance_week` 改变 | INVALID_PHASE |
| INV-22 | Archive 根字段齐全；WorkRecord 32 必填字段（含 outsourcing_summary）+4 可选 M4 字段整组校验、逐伙伴分账/固定成本已付豁免/渠道费/质量/评级/财务对账合法且按结束周追加、id 唯一；team 与 contributor_snapshots 的详情字段须整体出现或整体缺失，能力必须为七键且取值 0–100；aborted 记录 status=ABORTED、aborted_week=end_week、penalty_paid 与 finance_summary.penalty 一致，且不进入 Series；Series 的 ip_id 唯一，作品引用存在且 IP 一致、仅归属一个系列、按交付周追加，last_week 等于最后交付周；带 ip_id 的已交付作品必须归属系列；company_result 与公司状态及 Archive 统计一致 | INVALID_STATE |
| INV-23 | `events.pending[]` 可同时包含多个项目事件；每条带 `work_id/event_id/triggered_week/viewed`，pending 中每项目至多一条；同一项目每周最多触发一个；未查看事件阻塞推进，已查看未处理事件不阻塞；`last_event_week` 不得全局限流；事件不得覆盖/丢弃 | INVALID_STATE |
| INV-24 | `market.slots ≤ 4`，初始生成 4；每周只补空槽且至少 2 个可立即承接；自定/提案槽与市场槽、历史 id 互斥；同一企划 id 终身唯一，不得删除后再生成绕过锁定历史 | INVALID_STATE |
| INV-25 | `running` 时 `Finance.balance ≥ 0`；`bankrupt` 的 `closing/ended` 允许负余额以保留未豁免债务。刚性支出预检不足时回滚并直接破产，不记录负现金欠付，不得以 `solvency.state="crisis"` 绕过 | INVALID_STATE |
| INV-26 | 存档中不含派生值（§2 列表）；加载时重算 | SAVE_CORRUPT |
| INV-27 | 每个 producing 项目恰有一名已通过任职资格校验并已分配到该项目的监督；资格仅在任职/分配时校验，任职后不因属性波动撤销；不得出现监督空缺或重复 | INVALID_STATE |
| INV-28 | forced_rest 员工保留原项目归属与岗位占位但不贡献产能；满期次周开局恢复原岗位；监督已被替补时原监督回归不得顶替现任监督 | INVALID_STATE |
| INV-29 | 限时事件触发周计入有效期；仅已查看且仍未处理的限时事件可随周推进倒计时，阶段 7 到期执行默认分支或一次性升级；升级事件再次超时执行违约分支；未查看事件阻塞推进；超时处理不得丢失其他项目 pending | INVALID_STATE |
| INV-30 | 每个工作项 `quality_weight_permille ∈ [0,1000]`；`Σcommon + Σepisode = 1000‰`，且各单集的权重和必须相同（DEC-STAFF-008 的全片质量权重） | INVALID_STATE |
| INV-31 | WorkItem.secondary_ability 为 null 或合法七维且不等于 ability；polish_work_done/polish_weeks/polish_recovery_milli/polish_uplift_weeks/polish_quality_milli 非负且 `polish_uplift_weeks ≤ polish_weeks`、`polish_quality_milli ≤ 5000`，work_done<work_total 时五者必须为 0；Staff.release_after_week 仅核心员工可用，非空时等于当前周且 assignment_work_id 非空 | INVALID_STATE |

---

## 5. 命令契约

命令是**用例级**的：每个命令独立 schema、独立守卫、独立错误码，不存在"万能 decision 联合类型"。

32 个现行命令，每行一条命令。旧版 `arrange_financing` 不属于当前 v4 命令面；命令 22 `view_event` 由 #50 追加，语义见 §14.12；命令 23 `lock_offer` 的 Q4 语义见 §14.13；命令 24 `upgrade_facility_expansion` 的设施阶梯与兼容边界见 §14.9；命令 25 `change_staff_profession` 按 DEC-STAFF-011 开放监督转职；命令 26 `assign_work_item` 与命令 27 `request_release` 按员工系统设计基线 §11.2/§11.3 开放玩家覆盖权与周末撤回，语义见 §14.20；命令 28 `appoint_supervisor` 按 §11.3「先指定合格替补、完成原子交接后才能撤回」开放玩家侧监督交接，语义见 §14.22；命令 29 `review_staff_proposal` 按裁决二开放员工原创提案；命令 30–32 `build_facility`/`upgrade_facility`/`expand_office` 按 DEC-FACILITY-002 开放六设施与场地扩容，语义见 §14.24。命令的入口实现状态、输入必填与回执键见 [DATA_DICTIONARY_V4.md](DATA_DICTIONARY_V4.md) §4/§5（#53）。

| # | 命令 | 关键守卫 | 主要失败码 | 原子范围 |
| --- | --- | --- | --- | --- |
| 1 | `initialize_game(seed)` | 无（唯一不带 state 的命令） | INVALID_INPUT | 建立公司/名册/供应商/合作方/市场首轮；生成核心招聘池与 1 张独立临时候选 |
| 2 | `start_work(offer_id, mode, percent, committee_partner_ids)` | running ∧ 企划存在且有效 ∧ 模式合法 ∧（普通企划满足 `min_reputation/required_works` ∨ 有效原创草稿存在）∧ 现金 ≥ 全部应付款 − deposit_paid（仅锁定期内有效企划可按 §14.13 抵扣） | NOT_FOUND / MODE_NOT_ALLOWED / INSUFFICIENT_FUNDS | 项目+委员会+Finance 投资/合同预算两笔账（定金已付部分按 §14.13 抵扣，不重复计支出）+消费企划，一次提交；原创在此正式开工 |
| 3 | `set_work_plan(work_id, plan)` | 项目 producing ∧ target 引用本项目单集/阶段且至多一个 | NOT_FOUND / INVALID_INPUT | 仅更新计划 |
| 4 | `assign_staff(staff_id, work_id \| null)` | 项目 producing ∧ 员工存在 ∧ 不违反单项目 ∧ 监督更换须原子 Swap/Replace ∧ 调整后所有 producing 项目仍满足 INV-27 | NOT_FOUND / INVALID_PHASE | 更新归属；监督更换不得留下空缺或重复 |
| 5 | `hire_core(staff_id)` | running ∧ `staff_id` 命中 `recruitment.pool` 中 `origin="regular"\|"scout"` 或 `recruitment.content_candidates` 中 `origin="content"` 且 `employment="core"` 的未过期候选（议题 #234）∧ 现金 ≥ signing_fee ∧ 当前核心员工数 < 已解锁 core_staff_capacity | NOT_FOUND / INSUFFICIENT_FUNDS / CAPACITY_EXCEEDED | 从核心招聘池解包并加入核心名册，当周可分配；临时员工不占核心编制；signing_fee 通过 Finance 即时入账，首周周薪计入本周下一次周结算 |
| 6 | `scout(role?, focus_ability?)` | running ∧ `events.pending[]` 为空 ∧ 现金 ≥ 本次费用 ∧ `recruitment.last_scout_week ≠ week`（每周至多一次）∧ role 与 focus_ability 至多传一个 | INVALID_INPUT / INVALID_PHASE / INSUFFICIENT_FUNDS | 池+保底计数+last_scout_week+Finance 费用流水；scout 候选带签约窗口（§14.13） |
| 7 | `dismiss_staff(staff_id)` | running ∧ core 员工存在 ∧ 解雇后 core 数 ≥1 ∧ 若为监督须先原子替换；无同项目/空闲合格替补则关键岗位锁定 | NOT_FOUND / INVALID_INPUT / INVALID_PHASE | 移出名册+清空归属；不预付遣散费 |
| 8 | `hire_temporary(work_id, candidate_id)` | running ∧ 项目 producing ∧ `candidate_id` 只命中根 `state.temporary_candidates` 中 `origin="temporary"` 且 `staff.employment="temporary"` 的候选（不得查 `recruitment.pool`）∧ 现金 ≥ signing_fee ∧ 弹性工位有空位 | NOT_FOUND / INVALID_INPUT / INSUFFICIENT_FUNDS / CAPACITY_EXCEEDED | 从 `temporary_candidates` 解包并移除候选项（数组可空），写入 `temporary_contract={work_id,start_week=week,end_week=project.deadline_week}`、`assignment_work_id=work_id`；Finance `temporary` 类别即时扣签约费；weekly_salary 从后续周结算计提；一次提交 |
| 9 | `sign_outsourcing(work_id, item_id, supplier_id, work_total, mode)` | 工作项已解锁 ∧ 专业匹配 ∧ 供应商已解锁 ∧ 产能余量 ∧ 现金 | DEPENDENCY_UNMET / CAPACITY_EXCEEDED / INSUFFICIENT_FUNDS | 合同+费用+占用；`weekly_cap` 按 DEC-VENDOR-003，`due_week` 按 DEC-VENDOR-003 的缓冲推导 |
| 10 | `deliver_work(work_id)` | 全部门槛项 delivered ∧ 未过截止 ∧ 项目 producing | GATE_UNMET / INVALID_PHASE | 当次完成交付结算（周数不变）；首个正常直接交付成功时按 §14.9 的 ASSUMPTION 免费发放设施 Lv.1 |
| 11 | `abort_work(work_id)` | running ∧ 项目 producing ∧ 未过截止 ∧ 本项目无 pending | NOT_FOUND / INVALID_PHASE / COMPANY_ENDED | 中止结算、退款/违约金入账、声望重罚、委员会关闭、Archive 履历、人员/外包释放；负余额复用破产关闭 |
| 12 | `create_custom_offer(name, source, scale, style, tier?)` | running ∧ 基础声望等草稿资格满足 ∧ 原创草稿槽可用；不检查全部投资资金 | INVALID_INPUT | 只创建原创草稿，不建立 Project、不扣全部投资资金；草稿开发费时点待确认；`tier` 仅剧场版可指定，回执含 `tier/blueprint_id` |
| 13 | `adopt_proposal()` | 存在提案 ∧ running | NOT_FOUND | 提案→自定槽 |
| 14 | `reject_proposal()` | 存在提案 | NOT_FOUND | 清空提案 |
| 15 | `buy_tv_service(work_id)` | 委员会模式 ∧ 未购买 ∧ 现金 | MODE_NOT_ALLOWED / INSUFFICIENT_FUNDS | 渠道+发行费 |
| 16 | `request_extension(work_id)` | 委员会模式 ∧ 未用过 ∧ 未过截止 ∧ 现金 | MODE_NOT_ALLOWED / INSUFFICIENT_FUNDS | 延期+费用；在同一原子提交中同步更新该项目所有在聘临时员工 `temporary_contract.end_week` 为新的 `deadline_week` |
| 17 | `advance_week()` | running ∧ 不存在 `viewed=false` 的 pending 事件 ∧ week<520 ∧ 非 closing | INVALID_PHASE | 八阶段原子周结算；阶段 7 为下一周开局刷新 1 张临时候选并替换旧候选，签空时同样补 1 张；刚性支出预检失败则回滚并直接破产终局 |
| 18 | `resolve_event(work_id, event_id, option_id)` | 该 work 存在对应 pending 事件 ∧ 选项合法 ∧ 现金充足（若需付款） | NOT_FOUND / INVALID_INPUT / INSUFFICIENT_FUNDS | 效果分派；只移除 `(work_id,event_id)` 对应事件 |
| 19 | `end_company()` | running | INVALID_PHASE | 锁 closing，未交付转 delivering |
| 20 | `finalize_delivery(work_id)` | 项目 delivering（关闭路径） | INVALID_PHASE | 交付结算 |
| 21 | `finalize_company()` | 公司 ended 且项目已结清 | INVALID_PHASE | 生成结局，只执行一次 |
| 22 | `view_event(work_id, event_id)` | 该 work 存在对应 pending 事件 ∧ 事件未查看（已查看按幂等成功） | NOT_FOUND / INVALID_INPUT / COMPANY_ENDED | 只把目标事件标记为已查看，解除它对命令 17 的阻塞；不结算、不扣款、不移除（语义见 §14.12） |
| 23 | `lock_offer(offer_id)` | running ∧ `events.pending[]` 为空 ∧ 企划存在且未过期 ∧ `lock_used=false`（终身一次）∧ 现金 ≥ 定金 | NOT_FOUND / INVALID_INPUT / INSUFFICIENT_FUNDS | Finance 定金流水 + `locked_until=week+2` + `lock_used=true` + `deposit_paid` 对账快照，一次提交；语义见 §14.13 |
| 24 | `upgrade_facility_expansion()` | running ∧ 设施 Lv.1..5 ∧ 现金 ≥ 本级升级费；Lv.0 未完成首作、Lv.6 已满级均拒绝 | INVALID_INPUT / INVALID_PHASE / COMPANY_ENDED / INSUFFICIENT_FUNDS | 现金扣减、设施等级、核心编制派生值与 `operations` 流水一次提交；回执 `{state, facility_expansion}`；新维护费从下一次 `advance_week` 起计提 |
| 25 | `change_staff_profession(staff_id, profession)` | running ∧ 核心员工存在 ∧ profession=`监督` ∧ 员工当前职业为作画/脚本/摄影/音乐/声优/美术 ∧ 综合 S≥60；演出保留短篇/OVA 特别监督通道，无需转职 | INVALID_INPUT / INVALID_STATE / INVALID_PHASE / NOT_FOUND / GATE_UNMET | 只修改员工职业身份；能力、经验、潜力、薪资和项目归属保持不变；回执 `{state, staff_id, profession, supervisor_s_centi}` |
| 26 | `assign_work_item(staff_id, item_id|null)` | 员工存在 ∧ `item_id` 必填（取消指派显式传 `null`）∧ 员工已归属项目 ∧ 该项目 producing ∧ 工作项属于该项目 ∧ 依赖已解锁 ∧ 未完成；`null` 分支幂等 | INVALID_INPUT / NOT_FOUND / INVALID_PHASE / INVALID_STATE | 只写 `plan.item_locks`（每名员工在同一项目至多一条锁）；不改工作量、质量、经验、磨合与资金，提交边界仍是 `advance_week`；回执 `{state, work_id, staff_id, item_id, item_key, auto_flow}`，取消指派只回 `{state, staff_id, item_id: null}`；跨项目调动、解雇、中止与撤回结算清除旧锁；语义见 §14.20 |
| 27 | `request_release(staff_id)` | running ∧ 核心员工 ∧ 已归属某 producing 项目 ∧ 非在任监督 ∧ 本周已无有效工作（自动流转与指派锁都排不到他，开启 `plan.polish` 时有效打磨安排同样算有效工作）∧ 未登记本周撤回 ∧ 本作品未撤回过 | INVALID_INPUT / NOT_FOUND / INVALID_PHASE / INVALID_STATE | 只写 `staff[].release_after_week=company.week`；本周仍按原归属结算产能、成长与工资，周结算后进入公司空闲池并记入 `works[].released_staff_ids`；同一员工同一作品最多成功一次；回执 `{state, staff_id, work_id, release_after_week, message}`；语义见 §14.20 |
| 28 | `appoint_supervisor(work_id, staff_id)` | running ∧ 项目存在且 producing ∧ 员工存在且为核心 ∧ 不是本项目在任监督 ∧ 未归属其他项目 ∧ 未监督其他在制项目 ∧ 通过该项目职业通道与类型×规模 S 门槛（复用 §14.8 开工定岗同一判定） | INVALID_INPUT / NOT_FOUND / INVALID_PHASE / INVALID_STATE | 原子写 `works[].supervisor_staff_id=staff_id` 与 `staff[].assignment_work_id=work_id`，并清除该员工的 `plan.item_locks`；不动资金、进度与质量；旧监督降为普通成员，此后才可 `request_release`；回执 `{state, work_id, staff_id, previous_supervisor_staff_id, message}`；语义见 §14.22 |
| 29 | `review_staff_proposal(action, scale?, style?)` | running ∧ 存在待处理员工原创提案 ∧ action ∈ adopt/modify/reject ∧（adopt/modify 时原创草稿槽空闲 ∧ scale ∈ ova/short/tv ∧ style ∈ normal/meme/ai ∧ 声望 ≥ 草稿门槛） | NOT_FOUND / INVALID_INPUT / INVALID_PHASE / COMPANY_ENDED / INTERNAL_ERROR | adopt/modify：按 DEC-PROD-006 矩阵行与已注册蓝图现算经济字段，把提案转成 `market.custom_offer` 原创草稿并保留 `proposed_by` 快照，清空提案槽；reject：只清空提案槽。提案来源固定为 `source_type="original"` 的内嵌企划卡（裁决二：改编与外部商业合作一律走市场 Offer，不进此通道） |
| 30 | `build_facility(facility_type)` | running ∧ 类型合法 ∧ 同类未建 ∧ `office_tier` 槽位未满 ∧ 现金 ≥ 建造费 | INVALID_INPUT / INVALID_STATE / INVALID_PHASE / COMPANY_ENDED / INSUFFICIENT_FUNDS / NOT_FOUND | 原子占槽、写 `company.facilities[]`（Lv.1、建设期）、扣建造费并记 operations 流水；建设期不生效、不收维护，完成后从下一周开局启用；回执 `{state, facility}` |
| 31 | `upgrade_facility(facility_type)` | running ∧ 类型合法 ∧ 已建设 ∧ Lv.1 ∧ 现金 ≥ 升级费 | INVALID_INPUT / INVALID_PHASE / COMPANY_ENDED / INSUFFICIENT_FUNDS / NOT_FOUND | 原子升 Lv.2、扣升级费并记 operations 流水；效果与周维护按 1.8× 放大，下一周结算起计提；回执 `{state, facility}` |
| 32 | `expand_office(target_tier)` | running ∧ target_tier ∈ {1,2} ∧ 高于当前档 ∧ 现金 ≥ 搬迁费 | INVALID_INPUT / INVALID_PHASE / COMPANY_ENDED / INSUFFICIENT_FUNDS | 原子扣搬迁费、更新 `company.office_tier` 并记 operations 流水；槽位立即生效，房租增量下一周结算起计提；回执 `{state, office_tier}` |


**通用原子性**：除 `initialize_game` 外，所有命令都是"工作副本 + 一次提交"。任一守卫或内部步骤失败 ⇒ 状态与调用前逐字段一致。

**通用幂等性**：命令不保证幂等；重复提交同一命令按新一次业务动作校验（例如重复 `deliver_work` 因项目已 settled 而失败）。

**内部只读工具**：`validate_state({state})` 不属于上述 32 条玩家命令；它严格解码存档并校验不变量，成功返回 `{valid: true}`，失败返回既有错误信封，不修改状态或产生经营效果。

---

## 6. 错误码登记

| 码 | 含义 | 触发 | 可重试 | UI 处理 |
| --- | --- | --- | --- | --- |
| `INVALID_INPUT` | 请求形状或取值非法 | 字段缺失、越界、枚举非法 | 否（改输入） | 高亮出错字段 |
| `INVALID_STATE` | 传入状态自身不合法 | 不变式被破坏 | 否 | 提示"存档或状态异常"，不解锁继续 |
| `INVALID_PHASE` | 当前公司/项目状态不允许 | 事件未处理、公司关闭、项目非 producing | 否（先处理前置） | 指向应做的事 |
| `NOT_FOUND` | 引用的实体不存在 | id 打错或已被消费 | 否 | 刷新列表 |
| `MODE_NOT_ALLOWED` | 合作模式/玩法未开放或不适用 | 承制买电视服务、原创走承制 | 否 | 说明可用模式 |
| `INSUFFICIENT_FUNDS` | 现金不足 | 立项、签约或需即时付款的命令 | 否 | 显示缺口 |
| `CAPACITY_EXCEEDED` | 供应商产能不足 | 周承诺超容量 | 否 | 显示剩余产能 |
| `DEPENDENCY_UNMET` | 工作项未解锁 | 上游未达门槛 | 否 | 指向阻塞项 |
| `GATE_UNMET` | 门槛项未全部交付 | 提前交付被拒 | 否 | 列出缺口项 |
| `CRISIS_COMMITMENT_BLOCKED` | **已废弃占位码**；当前没有危机状态或危机期承诺白名单 | — | — | 不由现行命令产生，保留字符串只用于兼容诊断 |
| `COMPANY_ENDED` | 公司已结束 | 关闭后调非结清命令 | 否 | 只留结清与总结 |
| `SAVE_VERSION_UNSUPPORTED` | 存档版本不支持 | 读到 v1/v2/v3 或未来版本 | 否 | 提示新开，不覆盖原档 |
| `SAVE_CORRUPT` | 存档结构损坏 | JSON 非法、必填缺失、含派生字段 | 否 | 提示保留原档 |
| `NOT_IMPLEMENTED` | 契约已冻结、行为未实现 | M0 阶段的占位命令 | 是（换版本后） | 明确"尚未开放" |
| `INTERNAL_ERROR` | 内部异常 | 未预期 | 是（一次） | 记录上下文 |
| `STAGE_LOCKED` | **已废弃**，v4 不再产生 | — | — | 保留字符串占位，禁止复用 |

**错误体信封与已登记的可选键**：失败信封固定为 `{ "error": { "code", "message", …已登记可选键 } }`，`code` 与 `message` 必填。截至 #225 裁决，唯一登记的可选键是 `INSUFFICIENT_FUNDS.gap`（int ≥ 0，当前命令的现金缺口）：核心在 `start_work` 投资额与 `lock_offer` 定金两条即时付款路径返回它，前端必须把它当作合法错误体解析并把缺口显示给玩家，不得因多出该键判定为契约违规；其他码携带额外键、`gap` 为负数或非整数同样属于契约违规。注意与周结算区分：`advance_week` 的刚性支出预检按 §14.2/§14.7 走**成功回执**的 `report.mode="bankrupt"` 与 `report.gap`，不是错误信封（详表见 [DATA_DICTIONARY_V4.md](DATA_DICTIONARY_V4.md) §4.3）。

**产生层**：`SAVE_VERSION_UNSUPPORTED` 与 `SAVE_CORRUPT` 由**存储层**（前端存档读写，§8.2）产生；v4 核心在收到结构非法的状态时返回 `INVALID_INPUT`（缺字段/类型不符）或 `INVALID_STATE`（不变式被破坏），不代管存档版本判定。当前核心实际产出的码、各命令的错误码分布见 [DATA_DICTIONARY_V4.md](DATA_DICTIONARY_V4.md) §4/§6。

---

## 7. 危机期白名单

历史规则，已由 §14.7 覆盖；不得实现危机周推进、负现金欠付或危机救济窗口。本节历史白名单不再授权危机周推进、负现金欠付或额外救济窗口；当前资金预检失败语义以 §14.2、§14.7 为准。

| 动作 | 危机中 | 理由 |
| --- | --- | --- |
| `arrange_financing` | ✅ 允许 | 旧版命令，已不属于当前 v4 命令面（§14.6）；本行仅作历史记录 |
| `dismiss_staff` | ✅ 允许 | 减少承诺 |
| `abort_work` | ✅ 允许 | 减少承诺 |
| `set_work_plan` | ✅ 允许 | 不产生支出，只调优先级 |
| `assign_staff` | ✅ 允许 | 不产生支出 |
| `deliver_work` | ✅ 允许（若已达门槛） | 回款，不是新增承诺 |
| `advance_week` | ✅ 允许 | 走危机结算（只计固定成本、不生产） |
| `end_company` | ✅ 允许 | 放弃经营，不是新增承诺；结局记为 voluntary |
| `start_work` | ❌ 禁止 | 新增项目支出 |
| `sign_outsourcing` | ❌ 禁止 | 新增外包支出（签约即付清，费用沉没） |
| `hire_core` / `scout` / `hire_temporary` | ❌ 禁止 | 新增薪酬承诺 |
| `buy_tv_service` | ❌ 禁止 | 新增发行支出 |
| `create_custom_offer` | ❌ 禁止 | 维持 DEC-FIN-003 的危机承诺边界；草稿资金分段不改变该守卫 |
| `adopt_proposal` / `reject_proposal` | ❌ 禁止 | 采纳会引向立项支出 |
| `request_extension` | ❌ 禁止 | 新增延期费用 |
| `resolve_event(work_id,event_id,option_id)` | ✅ 允许既有 pending | 危机前已生成的事件仍可逐条处理；选项效果不得绕过危机白名单 |
| `finalize_delivery` / `finalize_company` | — 仅 closing | 关闭后才有意义 |

**事件边界**：危机期间不抽取新事件；既有 `events.pending[]` 不因进入危机而清空。临时员工没有通用提前解约命令，只有特定危机/裁减事件明确提供的选项才可提前解约；解约停止后续周薪，已发生的 signing_fee 与周薪不追溯退还，不新增买断费、欠款、递延费用或借贷机制。

**实现要求**：白名单在应用层统一判定，不得散落到各命令内部自行判断。`resolve_event` 只移除目标事件，不得清空其他项目事件。

---

## 8. 存档与版本拒绝策略

### 8.1 信封

```text
SaveRecord { version: 4, savedAt: ISO8601, rules_version: string, state: GameState }
```

- IndexedDB：库 `anime-production-committee`、schema 1、仓库 `saves`、键 `current`（沿用，不改库版本）。
- 单槽；覆盖需显式确认，读取-判断-写入在同一事务内完成。

### 8.2 版本矩阵

| 读到 | 行为 | 文案要点 |
| --- | --- | --- |
| `version=4` 且结构合法 | 正常加载，重算派生值 | — |
| `version=4` 但结构非法 / 含派生字段 | 拒绝，`SAVE_CORRUPT` | 保留原档，提示损坏 |
| `version=1/2/3` | 拒绝，`SAVE_VERSION_UNSUPPORTED` | "旧版存档不兼容多项目 v4，请新开游戏；原存档未被覆盖。" |
| 未知更高版本 | 拒绝，`SAVE_VERSION_UNSUPPORTED` | 提示客户端过旧 |
| 无存档 | 返回 null，不报错 | — |

`version=4` 的兼容判定以 §8.3 的临时候选迁移完成为前提：仅旧 v4 缺 `temporary_candidates` 时先迁移，再按新根形状校验；根字段已存在的新存档不享受该迁移，混放即拒绝。

### 8.3 硬性规则

1. **不做任何迁移**：v1–v3 一律拒绝，不转换、不修复、不删除。
2. **失败不破坏**：任何读取失败都不得覆盖或删除原记录，不得改动当前会话。
3. `rules_version` 不一致：**允许加载**并标记"规则已更新，数值可能与存档时不同"，不拒绝（避免每次调参废档）。
4. 存档不含派生值；加载后由核心重算 `risk`、`preview` 与读模型。
5. `savedAt` 只用于展示，不参与规则。
6. 必须完整保存并恢复 `events.pending[]`、员工 `signing_fee/weekly_salary/temporary_contract/assignment_work_id`、`recruitment` 与 `temporary_candidates`、财务流水与随机状态；读取不推进周、不结算；除下一条授权的兼容迁移外不补字段。
7. **v4 临时候选兼容迁移（zm 裁决 7238468997）**：仅当旧 v4 根缺少 `temporary_candidates` 时，在加载校验前把 `recruitment.pool` 中 `origin="temporary"` 或 `staff.employment="temporary"` 的候选全部迁入该根数组并从 `pool` 移除。迁入项保留原字段，并须逐项满足 `{staff,expires_week:null,origin:"temporary"}` 且 `staff.employment="temporary"`；不得通过改写字段掩盖非法旧档。迁移后仍须满足 0..1 项，不得截断、丢弃或以空数组掩盖多项；迁移失败拒绝加载且保留原档。根字段已存在时不得迁移：`recruitment.pool/free_pool` 含临时候选、`temporary_candidates` 含非临时候选或形状不合法，均按 `INVALID_STATE` 拒绝；根字段存在但类型非法按 `INVALID_INPUT` 拒绝。v1–v3 仍一律拒绝，本条不授权跨版本迁移。

---

## 9. 磨合契约测试（工作项粒度）

规则：非监督人员接手"他人已开工、自己未参与过"的工作项 → 该工作项本周产出一次性扣减；监督人员切换项目 → 团队级一次性损失；无产出不算参与。

**参考实现**：`scripts/check-handover-cases.mjs`（规则 oracle）
**用例**：`docs/fixtures/handover_cases.json`（12 条）

```text
PASS  HO-01  非监督人员接手他人已开工的工作项，应扣一次
PASS  HO-02  同一单集内接手尚未开始的工作项，不应扣（容器级判定的假阳性）
PASS  HO-03  员工回到自己参与过的工作项，不重复扣
PASS  HO-04  员工在本集做过别的工作项，但接手他人已开工的另一个工作项，应扣（容器级判定的假阴性）
PASS  HO-05  两人同周从零开始同一工作项，双方都不扣
PASS  HO-06  临时人员接手已开工工作项，与核心员工同规则
PASS  HO-07  监督人员切换项目，产生团队级一次性损失，且不重复计算个人项损失
PASS  HO-08  监督人员留在同一项目，不产生团队级损失
PASS  HO-09  经历数周未生产后恢复，继续做自己参与过的工作项，不扣
PASS  HO-10  工作项已完成，分配不到该工作项，不产生损失
PASS  HO-11  本周在该工作项上没有产出（产能被别处占满），不算参与，不扣
PASS  HO-12  监督人员切换项目但当周无产出，不产生团队级损失

磨合用例通过: 12 条全部符合期望
```

**用例有效性反证**：把 HO-02 的期望改成"应扣"，校验器立即报错：

```text
错误 HO-02 不符（同一单集内接手尚未开始的工作项，不应扣（容器级判定的假阳性））: item_loss 期望 true 实际 false
磨合用例失败: 1 条不符 / 共 12 条
```

**交接给 M1 的要求**：领域实现必须给出同一 12 条结论；若实现与用例冲突，以用例为准，除非先走 §13 改规则。

---

## 10. 蓝图契约

- 规范：[BLUEPRINT_SPEC.md](BLUEPRINT_SPEC.md)；样例：[blueprints/tv_standard.blueprint.json](../blueprints/tv_standard.blueprint.json)、[blueprints/tv_medium.blueprint.json](../blueprints/tv_medium.blueprint.json)。
- 校验：`npm run validate:blueprint`，逐份检查结构、六阶段覆盖、门槛存在性、依赖可解析、无环、可达性、量级。

```text
蓝图: tv_standard (常规 TV 季番（10 集）)
规模: tv / 10 集

单集工作项: 12 个, 2100 点 (30.00 人周)，核心 580 / 可外包 1520
公共制作项: 5 个, 4800 点 (68.57 人周)，全部不可外包
实例化后: 125 个工作项, 25800 点 (368.6 人周)
公共制作占总量: 18.6%
关键路径最重链: 1780 点 (25.43 人周，单集内)

阶段分布:
  content_design              2 项   200 点
  storyboard_key_animation    2 项   480 点
  animation                   1 项   650 点
  art_visual                  2 项   530 点
  photography_editing         2 项   100 点
  sound_delivery              3 项   140 点

校验通过: 0 个错误, 0 个警告
```

**反证**（五类人为破坏全部被拒）：成环、删除门槛、悬空依赖、缺阶段、孤立项。

---

## 11. 校验执行记录

下表首行是 M0 初始历史记录，保留原基线；当前 `tv_standard` 十集锚点与新增 `tv_medium` 十二集验收蓝图分别记录，不用历史旧结果覆盖当前样例。

| 项 | 值 |
| --- | --- |
| M0 初始执行时间 | 2026-11-24 19:45（UTC+8） |
| M0 初始基线提交 | `9bee444` |
| M0 初始 `validate:blueprint` | 历史通过记录：0 错误 0 警告；174 项 / 7477 点 |
| v0.5 复核 | 2026-11-27；`validate:blueprint` 通过，0 错误 0 警告；125 项 / 25,800 点 |
| TV-中 12 集复核 | 2026-11-28；`tv_medium` 通过同一校验器，0 错误 0 警告；149 项 / 30,000 点 |
| `npm run validate:handover` | 2026-11-28；16/16，含 D-03 70/70 转任与在任身份边界 |
| `npm run test:v4` / `test:v4:pressure` | 2026-11-28；219/219 与 1/1；520 周终局、存档重放与不变量通过 |
| 破坏用例（蓝图 5 类 / 磨合 1 类） | M0 初始全部被拒绝，见 §9、§10 |

复现命令：

```bash
npm run validate:blueprint
npm run validate:handover
```

---

## 12. M0 完成判定

| 交付 | 状态 | 证据 |
| --- | --- | --- |
| 制作蓝图规范 | ✅ | `docs/canon/BLUEPRINT_SPEC.md` |
| 蓝图样例（10 集 / 125 项；12 集 / 149 项） | ✅ | `docs/blueprints/tv_standard.blueprint.json`、`docs/blueprints/tv_medium.blueprint.json` |
| 蓝图校验器 + 运行记录 | ✅ | `scripts/validate-blueprint.mjs`、§10 |
| 工作项级磨合用例 + 运行记录 | ✅ | `docs/fixtures/handover_cases.json`、§9 |
| 状态契约与不变式（29 条） | ✅ | §3、§4 |
| 命令表（27 个） | ✅ | §5 |
| 错误码（16 个，2 个废弃） | ✅ | §6 |
| 危机期白名单 | 历史保留 | §7；当前不授权任何危机命令 |
| 存档版本拒绝策略 | ✅ | §8 |
| 实现代码 | ⛔ 不在 M0 范围 | M1 起 |

**M0 冻结后，M1 可以开始**：M1 的目标是“能跑一周”，实现 v4 状态骨架、校验、核心规则内核、坐标式随机与最小周结算。状态结构从第一天采用多项目形状（`works[]`）；M1 只用单项目纵向切片验证一周，不得实现成单项目架构。单项目从立项到交付的完整链路属于 M2。阶段出口标准见 [DEVELOPMENT_ROADMAP.md](../plans/DEVELOPMENT_ROADMAP.md)。M1 不得为了实现便利擅自改动 §4 的 29 条不变式与 §5 的现行 27 个命令语义；如发现缺陷、遗漏或必须调整的契约，仍可按 §13 的变更分级与审批流程修补，不得绕过流程直接改变。

---

## 13. 变更与持续修补流程

本节管理冻结基线之后的契约演进。冻结的目的是让团队有稳定参照，不是把 M0/M1 变成只能推倒重来的历史包袱。

### 13.1 变更分级

| 级别 | 典型情况 | 要求 |
| --- | --- | --- |
| A. 内部修补 | 缺陷修复、实现遗漏、内部函数/文件调整；不改变外部可观察行为、契约或存档语义 | 可按普通缺陷 PR 增量修复；补充针对性测试，不需要重新冻结 M0 |
| B. 兼容扩展 | 新增可选字段、扩展读模型/接口、增加能力；旧调用方和既有合法存档仍按原语义工作 | 说明默认/缺省语义、兼容边界和回归范围；更新契约文档与测试 |
| C. 契约修订 | 改变既有字段含义/可空性、不变式、命令签名/守卫、错误码语义、结算顺序或失败行为 | 必须提交变更说明并由负责人裁决；更新所有依赖方与回归测试 |
| D. 破坏性迁移/架构重构 | 既有数据或调用方不再兼容、替换模块边界/状态所有权、重写已有阶段成果 | 先提交独立方案并获负责人明确批准；必须给出迁移/拒绝策略、回滚或隔离方案、完整回归证据 |

### 13.2 变更说明

B–D 级变更，以及任何可能影响已确认玩法的 A 级修复，PR/Issue 至少说明：

1. 要解决的具体缺陷、遗漏或需求，以及可复现证据；
2. 现有实现/契约为什么不足；评估过哪些更小的修补方式；
3. 修改范围、受影响模块、接口、状态字段、存档、UI、内容资产和下游任务；
4. 是否向后兼容；如不兼容，提供迁移、拒绝旧数据或版本升级策略；
5. 需要新增/调整的测试、回归范围和验收标准；
6. 是否改变已确认决策；若是，明确标记为“决策变更”，由负责人裁决。

### 13.3 实施约束

- 默认选择**最小充分改动**：修复问题所需的最小文件和模块范围，不顺手重写无关代码。
- 先检查当前 main、相关实现、契约和测试；不得基于过期本地副本或历史讨论直接改造。
- 先复用现有模块和接口；只有证据表明现有边界无法承载需求时，才提出拆分、替换或重构。
- 内部重构不得悄悄改变对外行为；若行为变化，按 C 级处理。
- 不得以“架构更优雅”“代码更清晰”“进入新里程碑”为单独理由推翻已有实现。
- 跨模块改动要同步更新权威契约、调用方、测试和相关文档；不得只改代码或只改文档。
- 不得借修补之名扩大范围、改变无关接口或夹带依赖升级/格式化全仓等无关操作。

### 13.4 审批与验收

- A 级由模块负责人按普通 PR 流程评审；涉及共享契约或跨模块行为时升级为 B/C 级。
- B 级由相关模块负责人评审；触及已确认玩法、共享状态或跨领域事务时由负责人确认。
- C 级必须由负责人明确批准后实施；D 级必须先批准独立重构方案，再开实施 PR。
- 所有级别均需提供与改动相称的测试；涉及状态、命令、财务、随机性或原子性时，必须覆盖正常路径、边界/错误路径和失败后状态不变性。
- 阶段出口已通过的能力若被后续修改影响，必须补跑受影响的出口验收；不能仅凭旧阶段曾通过而继续宣称有效。

### 13.5 不需要重新冻结 M0 的事项

纯文案、内容新增、数值标定、内部函数拆分，以及不改变既有契约的实现修复，不需要重新召开 M0 冻结；仍须遵守普通 PR、测试和文档要求。读模型字段扩展通常属于 B 级，不得因其“不在 GameState”而忽略对 UI/调用方的兼容影响。

---

## 附记：与 v3 的关系（历史参照）

v3 的单项目、五阶段、全局 phase、单事件槽、双份财务汇总全部废止（见架构 §19.2 C1–C13）。v3 代码与文档保留为历史与迁移参照，**不得**作为 v4 的实现起点。

本文件不宣称 v3 行为正确，也不为其提供兼容层。

---

## 14. 2026-11-25 规则补充修订（不改变 v4 根版本）

本节是对冻结基线的正式增补。玩法权威来源为 [DECISION_LOG.md](../decisions/DECISION_LOG.md)；本节将其已确认语义落实到 v4 工程契约。若本节与旧表格冲突，以本节修订后的语义为准。

### 14.1 事件状态与仲裁（覆盖旧 INV-23）

- `EventState.pending` 是待处理事件数组，不是全局单槽。
- 每条待处理事件必须包含项目标识 `work_id`，并指向仍有效的项目。
- 每个项目每周最多触发一个事件；多个项目可以在同一周分别触发事件。
- 未处理事件必须留在数组中；新事件不得覆盖、丢弃或自动合并旧事件。
- 玩家可以按任意顺序查看和处理待处理事件；不要求全局 FIFO。
- 每条事件具有独立的 `viewed` 状态，初始为 false。玩家打开事件详情时，必须原子地将目标事件标记为已查看；该动作不应用事件选项、不扣款、不改变事件效果，也不移除 pending。
- **推进守卫只检查是否存在未查看事件**：只要有任意 pending 事件的 `viewed=false`，禁止 `advance_week()`；所有 pending 均已查看后，即使仍未选择，仍允许推进。
- 已查看未选择的事件继续留在 pending；玩家可随后选择选项，或明确放弃处理。放弃处理不等于结算，不移除 pending，也不暂停其期限倒计时。
- 处理命令为 `resolve_event(work_id, event_id, option_id)`，成功后只移除目标事件，其他项目事件原样保留。放弃处理是独立的显式动作，不得伪装成 resolve_event 的有效选项，除非该事件内容明确配置了对应选项。
- 未查看事件阻塞玩家推进，因此其期限不会在玩家未查看时通过正常周推进而超时；已查看未处理事件可随周推进倒计时，并在阶段 7 到期时执行默认分支或升级。
- 本次规则不再存在可持续推进的资金危机周；若周结算预检失败，按 §14.7 直接破产。
- 校验器必须覆盖：同周多个项目各一事件合法、同一项目同周第二事件非法、查看一条只更新该事件 viewed、查看不等于处理、已查看未处理事件允许推进、任一未查看事件阻止推进、处理一条不清除其他项目事件、已查看事件超时不影响其他项目 pending。

### 14.2 资金预检失败与破产语义（覆盖旧危机规则）

- 周结算刚性支出预检失败时，整周结算回滚至计划冻结快照，不发生部分扣款或制作推进，并直接触发破产终局。
- 不允许以负现金欠付、危机周推进或额外救济窗口延续经营；旧版限时危机结算流程不再是目标行为。
- advance_week 的八阶段顺序、预检支出范围、回滚边界与延迟状态时序以 DEC-TIME-003 及 DECISION_LOG 第 18 节为准。
- 既有 INV-25 和危机期命令白名单中涉及 solvency.state="crisis" 的字段/守卫必须按本次 C 级契约修订同步调整，不得继续据此实现旧危机周推进。

### 14.3 版本与实现状态

本次修订不把文档契约等同于已实现功能。M1 已将 v4 runtime 基础切片合入 main；事件完整闭环、跨项目事件数组校验、原创草稿/正式开工分段、`signing_fee + weekly_salary` 员工账务及 v4 完整存档恢复仍须按 M2/工程契约任务实现并验收。不得继续以旧版“全局单事件槽”或 `project_fee` 作为目标行为。

### 14.4 核心员工招聘即时入职时序（DEC-PLAY-003 补充）

- `hire_core(staff_id)` 成功后，候选人立即从招聘池转入核心员工名册，招聘签约与入职在同一次命令提交中完成。
- 新员工从签约确认时起即可参与当周人员分配；不设置“待入职”状态，也不等待下一周才开放分配。
- 签约费在签约确认时立即入账；首周周薪从签约后当前经营周的下一次周结算起计提。若本周结算已经完成，则自然从下一周结算起计薪；不追溯已经完成的结算。
- 本补充只明确既有命令的生效时点，不新增状态字段、不改变存档根结构与版本，也不改变 `hire_core` 的资金、公司状态和正常经营守卫。

### 14.5 DISC-01 后续玩法的工程契约边界（2026-11-25）

以下规则方向已进入 DECISION_LOG，但不属于当前 M0 冻结命令表/字段表已完整表达的能力。它们必须在 M2 数据契约审查（Issue #53）中补齐状态形状、命令签名、错误码、资金流水、失败原子性和测试，不得由实现者各自猜测字段或接口：

- **Q2 外派**：需要显式区分员工本社项目、外派、待命三种互斥周归属，并定义外派周结算的现金、工作类型经验、疲劳及红灯守卫。
- **Q3 Scout**：需要表达每周使用次数限制、候选人限时签约窗口和招聘池部分轮换；Scout 每周最多一次。
- **Q4 定金锁定**：需要锁定/到期/消费状态、同一企划终身仅锁定一次的历史记录、定金支付与正式接单抵扣的财务语义；普通企划 5%、IP 上门企划 10%，DEC-PROD-006 的 TV-小按 5.5% 分档，统一按企划生成时固定的基础立项费用计算并冻结金额快照。
- **Q10 整集协力打包**：需要应用层批量预检与全有或全无的事务边界；不得把多次独立签约伪装成原子批量操作。已依 `DEC-Q10-001` 回填：新增 M0 命令面**向后兼容增量** `package_episode({state, work_id, episode_id, supplier_id?, supplier_ids?}) -> {state, contracts, episode_id, item_count, fee_total}`，在副本上复用 `sign_outsource_internal` 对单集第 2–5 阶段可外包非门槛项逐项签约，全成功才提交、失败零副作用；打包单价＝逐项 normal 的 1200‰；批内依赖同批并行、批外依赖须已交付。2026-12-11 负责人澄清：整集外包可由多家供应商协作，不要求单一供应商包办——`supplier_id` 保留单商路径，`supplier_ids` 为可选非空字符串数组，按工作项工种分配，二者互斥且必须提供其一；每家参与的供应商 `capacity_per_week ≥ 40`，组合的 `specialties` 覆盖该集全部所需工种即可，任一项无人承接则整批拒绝（零副作用）。此澄清把命令实现口径对齐 Q10 原文的「分子跨供应商累计／多供应商拆分不同工序」；不新增错误码、不改合同形状与结算顺序。既有 `sign_outsourcing` 命令/字段/错误码/合同形状不变。单集"封顶 B"的 Archive 标注（可选 `external_coverage_permille` / `grade_cap`，阈值 700‰ `[M7_TEMP]`）已随本批落地：交付时按单集第 2–5 阶段可外包项的实际交付点数计算 `R_ext`，`elig > 0 && ext > 0` 才写 `external_coverage_permille`，达阈值追加 `grade_cap='B'`；未外包单集仍为 `{id, quality}`。共享契约审计夹具已扩展一段全覆盖外包集以观测该可选归档字段。协同损耗幅度 `[M7_TEMP]` 标定前不施加。
- **Q11 计划预览**：预览是非持久化派生读模型；周内修改只更新计划态。既有 HO-03 等磨合契约用例应覆盖“离开后重新接手曾参与工作项不重复扣损”，并补齐监督减免上限 50% 的边界用例。

本节是待补工程契约清单，不代表上述命令、字段或 UI 已实现，也不擅自冻结其具体 API 名称。实现前须由 #53 收敛契约并回填本文件。Q3/Q4 的字段契约已依 #53 裁决回填至 §14.13；Q10 的打包命令与覆盖率封顶的 Archive 标注已依 `DEC-Q10-001` 回填并落地；Q2/Q11 仍待补。

### 14.6 2026-11-25 契约收敛（字段、命令与危机白名单）

- **原创两级准入（DEC-PLAN-001）**：`create_custom_offer` 只创建草稿并检查基础声望等草稿资格，不检查全部投资资金；`start_work` 才正式建立项目并检查全部应付款。普通企划继续按 `min_reputation/required_works` 准入，不再合并为笼统的“声望与成绩达标”。草稿开发费金额与扣费时点仍待确认，不得提前收取全部投资额。
- **员工报酬字段**：`project_fee` 的旧语义由 `signing_fee + weekly_salary` 取代。核心与临时员工均保留一次性签约费和周薪；临时员工的费用与归属明确指向合同项目。该变更是 v4 目标契约，不宣称现行 v3 代码或存档已经支持，也不为 v3 增加迁移层。
- **核心解雇**：`dismiss_staff` 可在正常经营期间执行，不要求公司空闲或现金，不设预付遣散费；但不得因解雇使 producing 项目失去唯一监督。解雇后公司至少保留 1 名核心员工。29 条不变式中新增监督唯一性、休养回归与事件超时约束，最低保有量仍由 Staff 约束与命令守卫共同落实。
- **临时合同提前解约**：临时员工只有特定裁减/解约事件明确提供选项时才可提前解约；停止后续周薪，已发生费用不退，不新增通用买断、欠款、递延费用或借贷机制。该规则不再依赖资金危机状态。
- **待确认参数**：基础声望阈值、原创草稿开发费金额/扣费时点、`signing_fee/weekly_salary` 具体数值仍待标定；本次只冻结字段、资格分段、命令守卫与费用归属，不冻结数值。


> 资金预检失败语义以新增 14.7 为准；旧 14.2 的危机周推进描述已被覆盖。

### 14.7 2026-11-25 单周结算原子流水线（覆盖旧正常/危机结算）

- advance_week 统一采用八阶段：计划冻结与快照 → 刚性支出预检 → 刚性支出扣款 → 项目生产推进/阶段切换 → 人员经验疲劳/红灯判定 → 商业窗口与交付收入 → 延迟状态倒计时/到期 → 随机事件与周数递增。
- 刚性支出包含核心员工周薪、临时员工周薪、基础房租、设施维护费、生效中的制作/外包固定周费及到期承诺付款；阶段 6 的收入不得计入阶段 2 预检。
- 若阶段 2 现金不足，阶段 3–8 全部跳过，状态回滚至阶段 1 快照，现金不发生部分扣款，项目/人员/延迟状态/事件/周数均不变化，并直接触发破产终局。
- 不设置额外危机拯救窗口；旧版危机 7 步、负现金欠付、危机周推进和相关命令白名单均由本条覆盖。相关字段、守卫、错误码与终局处理属于 C 级契约修订，必须同步实现和测试。第 7 节危机期白名单仅作历史记录，不再作为命令授权依据。
- 延迟状态统一按“第 W 周触发即占当周计数，每周末阶段 7 减 1，归零后下一周开局生效”。设施建设期不计维护费，启用周阶段 2 起计费；红灯触发周照常工作和计薪，下一周开始休养，满期后再下一周恢复；企划定金/机会有效 M 周覆盖 W 至 W+M-1，最后有效周末未确认则失效且定金不退。同一阶段 7 还为下一周开局刷新 `state.temporary_candidates`：生成 1 张并替换旧候选，签空后同样补 1 张，不增加核心槽；内容候选同阶段先按窗口清理再按坐标补至上限，不触碰常规池与保底计数；预检失败时该刷新与其他阶段 3–8 改动一并回滚。
- 周内计划态允许反复撤销、覆盖和调整，推进时使用推进前最后一次确认的计划快照；计划态变更不提前产生实际效果。
- 所有即时操作均须整条命令原子提交；任何校验或执行失败都必须回滚该命令全部状态变化，不得留下部分扣款、名额占用、合同或人员状态。
- 只读预演接口至少返回刚性周支出、岗位硬资格、预计疲劳变化区间、预计完工周数；不得剧透随机波动实际结果或未触发事件。

### 14.8 监督统筹兼任与工作项多人协作（DEC-STAFF-008）

- 每个 producing 项目必须恰有一名监督；监督任职资格只在任职/分配时校验，任职后不因员工状态或属性波动被动撤销。
- D-03 首版资格：基础职业「监督」天然具备资格；「演出、作画、脚本」转任须分别达到 `direction >= 70 && management >= 70`，不得以加权平均替代。现有英文岗位别名 `key_animator/scriptwriter` 分别按作画/脚本处理；`director/animation_director/production_manager` 为天然监督岗位。70/70 为集中配置的 `[M7_TEMP]` 首版基线，由 M7 校准，不是永久数值定稿。
- 主动解雇、调离或外派监督必须先指定具备监督硬资格的替补执行原子 Swap/Replace；替补仅限同项目员工或公司空闲员工，禁止从其他项目强行抽调。无合格替补时原监督关键岗位锁定至项目完结/中止。
- 被动离岗时，系统按“同项目合格员工优先、公司空闲合格员工其次”选择能力最高者临时代理；并列时按稳定员工 ID 顺序。代理触发交接/效率修正。无替补时项目进入监督缺位停工状态，本周不推进该项目制作进度。
- assign_staff、dismiss_staff、外派及监督替换等人员命令必须保证提交后的所有 producing 项目均满足 INV-27；监督替换不得出现中间可观察的无监督状态。
- 监督统筹占用固定比例的本周精力；剩余精力可参与本项目中职业适配的普通工作项。监督岗位不改变 Staff.role，也不改变普通工作项资格。
- 工作项允许多名主责共同承担，不设人数上限；具备主责硬资格者均计为主责。协力是具备协力资格但不具备主责资格的参与者，贡献进度并按工作项基准线拉近/稳定质量下限，但不得突破主责团队决定的质量上限。
- 不具备主责职业资格的员工按协力参与，不存在「不适配」第三档；协力同样计入该工作项的正常产能与质量贡献，但不得突破主责团队决定的质量上限。
- 监督统筹占比与剩余精力产能折算、多主责质量聚合、协力质量下限贡献、主责质量上限、代理交接损失及代理效率修正均为待标定参数。本节冻结资格和结果边界，不冻结公式。



### 14.9 核心编制、设施扩建与办公场地扩容时序（DEC-COMPANY-003 / DEC-COMPANY-004 / #63 2026-11-27 归档）

- 开局正式编制上限为 4 人；`core_staff_capacity` 只统计核心员工，不包含项目临时员工。
- 核心编制由 `company.facility_expansion_level` 派生，取代旧“公司成长里程碑独立解锁编制”规则；后续扩建完全自愿，不是所有经营路线的必经门槛。新存档始终序列化该整数字段；旧 v4 存档缺少该字段时按 Level B 兼容扩展默认 Lv.0，前端不得静默补写或新增迁移。
- **ASSUMPTION（首作触发边界尚未在线冻结）：** 仅在直接 `deliver_work` 成功完成正常交付且 `forced=false` 时免费赠送 Lv.1；主动中止、强制交付、关闭路径 `finalize_delivery` 均不触发，即使关闭交付本身未强制。首作赠送不写入现金流水。
- 已确认阶梯如下；升级费按“当前等级 → 下一等级”收取，Lv.1 至 Lv.6 累计付费投入 502,000,000。

| 设施等级 | 核心员工编制上限 | 升级费 | 每周维护费 |
| --- | ---: | ---: | ---: |
| Lv.0 | 4 | 开局 included | 200,000 |
| Lv.1 | 8 | 首作免费赠送 | 350,000 |
| Lv.2 | 12 | 24,000,000 | 550,000 |
| Lv.3 | 16 | 48,000,000 | 850,000 |
| Lv.4 | 20 | 85,000,000 | 1,250,000 |
| Lv.5 | 24 | 135,000,000 | 1,750,000 |
| Lv.6 | 30 | 已达最高等级 | 2,450,000 |

- 设施升级无声望、公司经验、公司等级或管理负荷要求；`upgrade_facility_expansion` 在现金校验通过后原子扣款并立即提升等级，等待期 0 周，不中断或改变在制项目排班。升级费与维护费均归入现有 `operations` 财务口径，不新增账本类目。
- 升级后的维护费从下一次 `advance_week` 周结算起计提，不追溯确认当周。超编状态合法且不强制解雇；未降至上限以下前禁止新增核心招聘。
- 8 人核心团队加项目临时员工应足以支撑高质量路线；玩家可长期停留在 8 人，继续扩建主要服务更大规模、更多项目并行的路线。
- 办公场地扩容仍允许跨级，不以声望作为硬性门槛；玩家满足目标规模的资金与槽位条件即可直接扩至目标规模，不要求逐级经过中间规模。办公场地扩容确认时即时扣除一次性搬迁费并立即开放目标规模槽位；新增基础房租增量从确认后的下一次 `advance_week` 周结算起计提，不追溯确认当周。`expand_office` 命令已按 DEC-FACILITY-002 实现（§5 命令 32 / §14.24），参数仍为 `[M7_TEMP]`。
- 本节落实设施扩建等级、核心编制与维护费；六项具体设施效果已按 §14.24 接入，但投资回收平衡仍待 M7 精细调整，不得把首版 `[M7_TEMP]` 值写成冻结数值或 M5 完成。

### 14.10 红灯强制休养期间的归属与回归（DEC-TIME-003）

- 员工进入 `forced_rest` 期间挂起保留原项目归属与岗位占位；玩家仍可在周内主动将其调走。
- 强制休养期间员工不参与制作、不贡献产能；原归属/岗位占位仅用于恢复定位，不视为有效出勤。
- 休养计时满期后，于次周开局自动回归原岗位并恢复工作，不重新计算入组磨合损失。
- 若休养期间原监督位已由代理/替补接任，原监督回归后自动转为该项目普通/协力参与位，不得强行顶替现任监督。

**实现登记（#57 首版，`[M7_TEMP]`）**：`Staff.forced_rest_weeks` 为 0–2 的离散剩余周数。首版触发口径为本周加班叠加后的疲劳 ≥ 90：90–94 进入 K=1，≥95 进入 K=2；常规周疲劳只记录/展示，不触发红灯。触发周照常工作与计薪，倒计时创建周不递减；休养周每周末阶段 7 减 1，疲劳 −25。休养期禁止新分配、工作项指派和接任监督，取消归属与已有监督交接仍允许。阈值、K 映射和恢复量均待 M7 校准。

### 14.11 限时事件超时与升级（DEC-EVENT-002）

- 限时事件触发当周计入有效期；每周末阶段 7 统一倒计时减 1 周。
- 未查看事件阻塞周推进，不会在玩家完全未查看的状态下随正常推进超时；玩家查看后，即使未作选择或明确放弃处理，仍可推进周数并继续倒计时。
- 到期仍未处理时，在阶段 7 末尾自动执行事件预设的默认消极/保守分支，并移出 `events.pending[]`。
- 高权重关键事件可配置一次超时升级；升级沿用同一事件身份替换原 pending 条目，升级事件再次超时才触发预设硬性违约惩罚。最多升级一次，不得循环延期。
- 超时处理按事件身份执行，不得覆盖或清除其他项目 pending；超时自动处理不需要玩家确认。
- 首次超时升级一次并执行轻罚；升级后的处理期限固定为2周。升级事件二次超时自动执行其预设强制处理/硬罚并移除 pending。最多升级一次，不循环延期；不采用双倍处罚或运行时自行推导的固定倍数，硬罚数值由事件预设效果提供。

### 14.12 事件查看命令的工程登记（#50 落地增补）

- 命令 22 `view_event(work_id, event_id)` 承载 §14.1"查看与处理分离"的查看动作：`work_id`、`event_id` 均为必填字符串，缺失或类型不符返回 `INVALID_INPUT`；pending 中无匹配项返回 `NOT_FOUND`；公司非 `running` 返回 `COMPANY_ENDED`。
- 查看只把命中条目的 `viewed` 置为 `true`：不应用选项效果、不扣款、不记账、不写冷却、不改周数、不移除 pending；重复查看按幂等成功返回，回执 `{state, viewed, already_viewed}`。
- 命令 17（`advance_week`）的推进守卫只统计 `viewed=false` 的条目，`INVALID_PHASE` 消息给出未查看条数；已查看未处理事件原样保留在 `events.pending[]` 并可随周推进继续存在。
- `events.pending[]` 每条必须带 `work_id/event_id/triggered_week/viewed`（INV-23）。`viewed` 缺失按非法输入拒绝，不静默当作未查看，避免旧形状存档被默认值放行推进。
- 委员会诉求事件可在 pending 快照中携带可选 `description`、`source_partner_id`、`source_channel`；三字段仅用于冻结展示正文与来源，不回查后续变化的内容目录。`source_partner_id` 与 `source_channel` 必须同时提供或同时缺省；若事件选项包含 `relationship` 效果，必须提供来源。带来源的事件必须归属委员会模式项目，且来源伙伴与渠道必须匹配该项目当前有效委员会成员；关系变化只作用于该来源伙伴。无来源的一般事件不得包含 `relationship` 效果。
- 同一事件选项的 `cost` 与 `funds` 效果在同周产生多条流水时，账本条目 id 必须互不相同（INV-02）；事件强制支出以当前余额封顶，不得让现金转负。
- 本条登记已实现语义：内容卡 `expires_weeks` 允许 0..8；非 0 卡必须为负面事件并带 `abandon`，运行时以该冻结快照作为默认消极/保守分支。触发周计入期限，`expires_week = triggered_week + expires_weeks - 1`；仅已查看事件在阶段 7 到期处理，自动支出按当前现金封顶，只移除目标 `(work_id,event_id)`。§14.11 的升级规则已由 DEC-EVENT-003 冻结：首次超时执行轻罚并升级一次，沿用原事件身份替换 pending，标记已升级，升级后期限固定2周；二次超时自动执行升级事件预设的强制处理/硬罚并移除 pending，不采用双倍处罚。内容字段与 PendingEvent 快照已按 #13/#53/#49 对齐并落地：`timeout_option_id` / `escalated` / `escalation` 三字段随 pending 持久化，旧存档缺字段按「无升级」处理；合法升级配置在加载期放行，非法配置整卡拒绝。运行时语义与对账见 `docs/canon/events/EVENT_ESCALATION.md`。
- **裁决三（2026-12-04）· 事件作用范围随快照冻结**：内容卡 `scope`（`project` / `company`）不再是只参与校验的死字段，触发时写入 `PendingEvent`，处理、到期默认分支与升级后的强制处理一律按冻结值选人。`scope="project"` 只作用于该项目当前在册员工，**项目无人在册时效果零命中**，不再回落到「全体核心员工」；`scope="company"` 作用于公司名册全员（含未分配员工与在任临时员工）。存档形状保持向后兼容：`scope` 为可选键，`project` 不回写该键，旧存档缺键按 `project` 解码且哈希不变；出现该键时必须是 `project`/`company`，否则按非法输入拒绝，不用默认值洗白。`funds`、`relationship` 效果的现金封顶与来源伙伴约束口径不变。

### 14.13 Q3 招聘池与 Q4 定金锁定的字段契约（2026-11-25，依 #53 裁决）

本节把 DECISION_LOG §17 Q3/Q4 已确认语义落成 v4 字段与命令契约。DEC-MARKET-001 确认企划市场固定 4 槽、初始生成 4 个、每周只补空槽、至少 2 个企划可立即承接；招聘市场另有固定 4 个核心候选人展示槽，两套槽位独立。Scout 每周至多一次、锁定两周、同一企划终身仅锁定一次、到期定金不退、正式签约 100% 抵扣均为已确认规则；定金比例与计算基数已冻结：普通企划 5%、IP 上门企划 10%，DEC-PROD-006 的 TV-小按 5.5% 分档，统一按企划生成时固定的基础立项费用计算并冻结金额快照。核心候选供给权重、轮换/补位参数、冷却重现概率与保底阈值等仍为 `[PLACEHOLDER]`，由 #59/#58/M7 标定。临时候选已按 zm 裁决 7238468997 拆到根字段 `state.temporary_candidates`，不再是待裁决冲突。运行时实现边界以 DATA_DICTIONARY §3.12 与契约形状审计为准；本节不授权未冻结参数、未实现命令，也不授权 `solvency.state="crisis"`、危机周推进或融资命令。

> **2026-11-28 规则收口：** #59 评论 7207555137 已撤销“3 个企划槽＋1 个短期外援槽”；DEC-MARKET-001 同时取代企划市场 cap10 与每周固定补 2 个的旧提案。IP 上门企划占企划槽，自定企划走独立入口；核心四槽与 `recruitment.pool` 只放 regular/scout 候选，`free_pool` 仅放 regular 回池候选，临时候选只从根 `temporary_candidates` 供给和展示（zm 裁决 7238468997）。

#### 14.13.1 Recruitment 聚合与独立临时候选（Staff 域唯一持有）

```text
PoolCandidate =
  | { staff: Staff, expires_week: uint | null, origin: "regular" | "scout" }
  | { staff: Staff, expires_week: null,         origin: "temporary" }
  | { staff: Staff, expires_week: uint,         origin: "content" }   // 议题 #234，窗口必填

Recruitment {
  pool: PoolCandidate[]              // 仅允许 origin=regular/scout 的核心候选
  free_pool: PoolCandidate[]         // 仅允许 origin=regular 的回池核心候选
  content_candidates: PoolCandidate[] // 仅允许 origin=content 的人物卡候选，旧存档缺省为 []
  pity: { since_sr: uint, since_ssr: uint }   // 保底计数语义与阈值 [PLACEHOLDER]
  last_scout_week: uint | null                // null = 从未 scout
}

GameState.temporary_candidates: PoolCandidate[] // 仅允许 origin=temporary，0..1 项
```

- `PoolCandidate.origin` 按来源拆分：核心分支只为 `"regular" | "scout"`，临时分支固定为 `"temporary"` 且 `expires_week=null`、`staff.employment="temporary"`。`recruitment.pool/free_pool` 与根 `temporary_candidates` 不得混放；人才市场固定四槽只展示核心分支。
- `recruitment` 与 `temporary_candidates` 均挂在 GameState 根（§2），与 `staff` 名册分离：两类候选都**不是**公司员工，不参与周结算、不计薪、不计入 INV-09/10/11 的名册约束；候选 id 仍纳入 INV-02 唯一性。
- `hire_core(staff_id)` 只从 `recruitment.pool` 解包 regular/scout 核心候选，或从 `recruitment.content_candidates` 解包 `origin="content"` 的核心候选（议题 #234，见下条）；`hire_temporary(work_id,candidate_id)` 只从根 `temporary_candidates` 解包临时候选并移除该包装项。`expires_week/origin` 是包装字段，**不得**残留在名册 Staff 上。员工报酬统一使用 `signing_fee + weekly_salary`，不再使用 `project_fee`；签约费只通过 Finance 流水入账。
- 核心签约窗口：`expires_week` 是首个不可签约周；进入该周开局时候选失效并移除，到期不产生费用、不退款、不惩罚。窗口周数 `[PLACEHOLDER]`（讨论范围 1–2 周）。临时候选不使用该窗口。
- 常规池**部分轮换**：周结算固定步骤只替换部分核心候选，不整池清空重生成；轮换比例 `[PLACEHOLDER]`。scout 候选不参与常规轮换，只按各自窗口到期。
- 招聘市场固定 4 个核心候选人展示槽；通用随机简历招聘后成为正式核心员工，正常占编制并参与长期成长。展示窗口暂按 2 周，到期回自由人才池并进入冷却，冷却后可同身份重现。临时候选在独立区域展示，不占四槽、不进入核心自由池。
- **2026-11-27 核心落地形态**：`recruitment.free_pool[]` 保存回池核心候选，条目复用 `PoolCandidate` 的核心分支，其中 `expires_week` 在该池内表示**冷却结束周**（常规候选在展示槽上仍必须为 `null`，INV-01 不变）。v0.5 用"每周轮换 2 个展示槽"作为刷新节奏而非硬 2 周窗口；被换下者入池冷却 2 周，冷却结束后优先同身份重返，池空才生成新人。展示槽数、轮换数、冷却周数与自由池上限均为 `[PLACEHOLDER]`。
- **临时候选生成与补位（zm 裁决 7238468997）**：`initialize_game` 必须生成 1 张真实临时候选并供 UI 独立展示；根数组始终满足 0..1 项。候选在签走前不是名册员工，不建立临时合同；命令 8 签约时首次写入三字段合同。`hire_temporary` 签走后允许为空；每次 `advance_week` 在阶段 7 为下一周开局刷新 1 张并替换旧候选，签空时同样补 1 张，不随机是否出现。能力档、薪资/签约费、三字段合同与弹性工位规则不变，生成参数仍归 `[M7_TEMP]`，不在此冻结数值。
- **首版行为验收**：必须从真实初始化状态执行 `start_work → hire_temporary`，证明项目启动后首次招聘可用；随后签空并推进一周，以新生成的 `candidate_id` 在同一 `producing` 项目再次执行 `hire_temporary`，证明项目中途补位可用；测试状态须满足既有现金与弹性工位守卫，不得为通过验收放宽容量。注入候选、只测合同/归属/计薪，或把临时候选放回核心池，均不满足验收。
- **存档边界**：旧 v4 缺根字段时只按 §8.3 从 `recruitment.pool` 迁移临时候选；根字段已存在的新存档混放即按 INV-01 拒绝，不做静默搬迁。
- Scout 每周至多一次：以 `last_scout_week ≠ company.week` 判定，不引入额外计数器字段；`last_scout_week` 只由 `scout` 命令写入。
- 随机坐标（沿用坐标式随机，无计数器入档）：候选生成 `draw(seed, week, "staff/recruit", purpose, index)`；常规轮换 `"staff/recruit_regular"`；保底抽取结果由 pity 计数参与 purpose/index 派生，具体映射由实现提出并经测试固定。

- **内容候选供给源（议题 #234 / zm 裁决一）**：`content/staff/*.json` 中 `contract_injection_ready=true` 且 `pending_fields` 为空的合法人物卡，在构建期打包成运行时目录，作为与常规 6 槽、scout、临时候选物理分离的第三条候选来源，挂在 `recruitment.content_candidates`。它不占常规槽、不参与 `rotatePool`、不读也不推进保底计数；`initialize_game` 生成至多 2 项，`advance_week` 在临时刷新同一阶段先按窗口清理再按坐标补位。抽取坐标 `draw(seed, week, "staff/recruit_content", slot)`，可用卡表按 `staff.id` 升序、排除已在候选表或名册的卡，保证同 seed 同操作序列可复现；窗口 3 周、上限 2 项均为 `[M7_TEMP]`。候选 id 直接使用卡内 `staff.id`（非 seed 派生的 `cand_*`），进入 INV-02 全局唯一集合。
- **内容候选的薪资裁决**：卡上 `weekly_salary/signing_fee` 直接作为候选与入职值（`M7_TEMP`），优先于 `salary_base + primary × salary_per_primary` 的 `[PLACEHOLDER]` 公式；卡内 `employment` 仅作文档提案，注入时统一投影为 `core`（临时候选受 INV-01 的「周薪=(base+主能力×300)×120%、签约费=两周薪资」公式约束，卡值必然不符），`card_employment` 保留在构建产物中供内容侧追溯。缺失 `contract_injection_ready` 或带 `pending_fields` 的卡（当前 `staff_lu_zhaoran`）没有进入目录的路径，读档时也不在运行时白名单内。
- **内容候选合法性**：INV-01 要求 `origin="content"`、`employment="core"`、`expires_week` 非空、id 属于人物卡目录白名单，并复用核心候选的 Staff 边界校验；卡值与目录允许不同（内容标定会更新，存档以自身为准），但越界仍拒绝。旧 v4 存档缺 `content_candidates` 时按空数组读取，下一次周结算补位；不得为旧档伪造候选。

> **2026-11-28 裁决收口：** “临时候选留在 recruitment pool”与“项目临时员工不进入招聘候选池”的旧冲突已由 zm 裁决 7238468997 解决：核心池/四槽与根 `temporary_candidates` 是完全分离的供给来源。命令 8 的既有合同、归属、计薪与弹性工位规则保持不变；本变更已接入真实生成、独立展示、取得及两类招聘场景回归，不再标记为来源阻塞，也不得仅凭旧夹具宣称完成。

#### 14.13.2 Offer 生命周期字段（Market 域）

`Offer`（市场槽/自定槽/提案槽中的企划）在既有字段外新增：

| 字段 | 类型 | 语义 |
| --- | --- | --- |
| `expires_week` | uint | 自然失效周；到达该周开局后槽位释放，企划 id 进入历史 |
| `locked_until` | uint \| null | 锁定失效周；`lock_offer` 成功时 = week+2。第 W 周锁定覆盖 W 与 W+1，W+2 周开局失效 |
| `lock_used` | bool | 该企划 id 是否已用过定金锁定；**终身一次**，置 true 后永不复位 |
| `deposit_paid` | uint | 已付定金快照，用于正式接单时 100% 抵扣展示与对账 |
| `deposit_rate_permille` / `deposit_amount` | uint / uint | Offer 生成时冻结的定金档位与金额快照；DEC-PROD-006 矩阵分档适用，普通企划 5%、IP 上门 10%、TV-小 5.5% |
| `offer_source_type` / `deposit_basis` | source classification / uint | 保留企划来源分类及企划生成时固定的基础立项费用；缺金额快照时按来源规则推导，后续预算调整不得改变基数 |

- **定金档位与基数**：普通企划按 `deposit_basis × 5%`，IP 上门企划按 `deposit_basis × 10%`；DEC-PROD-006 矩阵中的 TV-小按 `deposit_basis × 5.5%`。生成时同时冻结 `deposit_rate_permille` 与 `deposit_amount`，已支付定金优先使用金额快照，不随后续档位、来源或预算字段改变。`offer_source_type` 与 `deposit_basis` 必须随 Offer 快照保存，不允许玩家自行选择或切换档位。
- **现金权威唯一**：定金的实际扣款、签约抵扣只发生在 `Finance.entries` 流水；`deposit_paid` 是企划侧快照/对账字段，不得作为第二本账。`lock_used=true` 必须唯一对应规范流水 `w{week}.production.{offer_id}.deposit`，其周、项目归因、类目、金额、交易对手和备注须与快照一致；缺失、重复或篡改均判 `INVALID_STATE`。INV-16/17 照常约束。
- 签约抵扣：锁定期内 `start_work` 该市场槽企划时，定金 100% 抵扣对应立项保证金或前期费用（经济语义等同返还预付款，但不是额外成本）；现金守卫按“全部应付款 − 已对账定金”计算，已对账定金从规范 Finance 流水推导，不直接信任 `deposit_paid` 快照。Finance 保留 `investment_paid`（若委员会）与 `contract_received`（合同预算）两笔账，定金已付部分从对应本次现金金额中抵扣，不得把定金再次计为支出，也不新增重复退款/收入流水。
- 锁定保护：锁定期间（`week < locked_until`）该企划不受市场补充与自然过期影响（STATUS-49/51）；`expires_week` 的自然过期在锁定期内不生效。
- 到期语义：第 W 周锁定后的最后有效周为 W+1；该周周末阶段 7 结束时进入 `locked_until`（W+2），未接单企划锁定自动失效、释放市场槽位、定金不退；`lock_used` 保持 true，不允许续锁，W+2 开局不再可见。
- 临期提示：`locked_until − week == 1` 表示进入最后一周；周回执与市场槽位提示剩余时间及到期损失，不新增持久化字段。
- **终身一次不可绕过**：同一企划 id 的 `lock_used` 历史必须可校验；规范 Finance 定金流水是追加式历史，删除槽位后重新插入同 id 或重置生命周期字段均不得绕过。历史识别同时检查定金 ID 标记与 `production/counterparty/memo` 语义，单独改写流水 ID 不得绕过；不得通过“删除企划再重新生成同 id”或槽位刷新洗掉锁定历史（并入 INV-24）。
- 互斥约束：同一企划同一时刻至多处于一个槽（市场/自定/提案）；已签约、已过期和已锁定状态互斥，锁定状态不改变槽位归属。
- 随机坐标：企划生成 `draw(seed, week, "market/offer_gen", purpose, index)`；市场热度 `"market/heat"`。

#### 14.13.3 校验器必须覆盖

1. scout 同周第二次 ⇒ 拒绝；跨周可再次 scout。
2. scout 候选到达 `expires_week` 后被移除；regular 候选不受窗口影响。
3. 部分轮换后池内未轮换候选逐字段不变。
4. 池中候选人不出现在名册约束里；hire 后包装字段不残留，签约费只出现于 Finance。
5. `lock_offer` 对 `lock_used=true` 或 Finance 已有该 id 定金流水的企划 ⇒ 拒绝，即使企划曾离开市场后回归。
6. 第 W 周锁定后 W/W+1 有效、W+2 开局失效；`start_work` 对自然到期或锁定到期的市场槽返回 `NOT_FOUND`；最后一周提示可由 `locked_until − week == 1` 派生。
7. 定金锁定与签约抵扣后 `balance = opening + Σentries` 仍成立；`deposit_paid/locked_until` 必须与唯一规范定金流水对账，抵扣额从流水推导，定金不被计两次支出。
8. 锁定到期未接单：定金不退、无自动退款流水，`lock_used` 仍为 true。
9. 当前状态 `loans=[]`、`solvency.state="normal"`；非空 loans、`solvency.state="crisis"` 均被拒绝。`running` 状态负余额被拒绝；`bankrupt` 的 `closing/ended` 允许负余额，任何命令不得借此绕过现金预检或破产规则。
10. 企划市场固定4个槽位，开局4个；每周只补空槽，最多补至4。未过期企划保留，锁定企划继续占用原槽；企划过期或锁定释放后补充。至少2个企划可立即承接。IP上门企划占普通企划槽，自定企划独立入口不占市场槽。人才市场另有固定4个核心招聘候选槽位，只允许 regular/scout，二者独立。企划 id 终身唯一，市场/自定/提案槽不得重复。
11. `initialize_game` 后 `temporary_candidates` 恰有 1 张规范临时候选，`recruitment.pool/free_pool` 不含 `origin="temporary"` 或 `staff.employment="temporary"`；四槽展示不得占用临时候选。
12. `hire_temporary` 使用根 `temporary_candidates` 的真实 id 成功后，该包装项移除且数组可为空；仅存在于 `recruitment.pool` 的临时 id 必须返回 `NOT_FOUND`，不得回退查找。
13. 每次 `advance_week` 在下一周开局刷新 1 张临时候选并替换旧候选，签空时同样补 1 张；从真实初始化状态验证项目启动后首次招聘，并在同一项目 `producing` 期间、既有现金与弹性工位守卫满足时验证刷新后再次招聘成功。
14. 旧 v4 缺 `temporary_candidates` 时按 §8.3 迁移 `origin="temporary"` 或 `employment="temporary"` 的池候选；根字段已存在的新存档混放、多项或形状不合法必须拒绝，不得静默补字段或丢弃候选。
15. 内容候选：`initialize_game` 后 `content_candidates` 恰为目录白名单内的规范核心候选（上限 `[M7_TEMP]`），`staff_lu_zhaoran` 等未就绪卡不出现；`recruitment.pool` 仍为 6 个 regular 候选且与 oracle 逐候选一致（议题 #234）。
16. 内容候选：窗口到期在 `advance_week` 中被移除并按 `draw(seed, week, "staff/recruit_content", slot)` 补位，结果与 `scripts/lib/recruit-oracle.mjs` 的 `refreshContentCandidates` 逐项一致；常规轮换、自由池与 `pity` 不得被内容候选改动。
17. 内容候选：来源非 `content`、`employment` 非 core、缺窗口、id 不在目录内均为 `INVALID_STATE`；`hire_core` 可从内容候选解包入册、移除包装项、签约费入账，过期后与 scout 同规则返回 `NOT_FOUND`。
18. 内容候选：目录内全部合法卡都能经 `hire_core` 进入名册；初始 4 人不变；同 seed 同操作序列状态哈希一致，旧存档（缺该字段）可读并在下一周按空数组补位。

### 14.14 项目中止（DEC-PROJECT-001 / DEC-REP-001）

- `abort_work(work_id)` 是唯一中止入口；项目必须处于 `producing`、公司必须 `running`、不得晚于 `deadline_week`，且本项目不得有 pending 事件。失败时状态、账本、归属与 Archive 均不变。
- 完成进度由项目全部权威工作项的 `Σwork_done / Σwork_total` 计算，不接受 UI 或调用方传入。承制项目进度 ≤50% 时收取合同制作费 15% 违约金；进度 >50% 时按 `contract_budget × (Σwork_total − Σwork_done) / Σwork_total` 退款，不再收 15% 违约金。当前整数除法向下截断，最终整数化仍由 #60 标定。
- 委员会项目不收取中止违约金、不退款；已支付投资本金与已发生成本沉没。退款使用 `contract_refund` 账本类目，违约金使用 `penalty`。
- 中止统一保留 `WorkRecord`：`end_reason="aborted"`、`status="ABORTED"`、`aborted_week=end_week`、`penalty_paid=finance_summary.penalty`；aborted 作品不进入 `Archive.series`。
- 中止声望按变更前声望档位执行顶格重罚：标准 TV 基准 −35,000；`<600` 为 10%，`600–9,999` 为 70%，`10,000–59,999` 为 140%，`≥60,000` 为 220%；作品规模系数 short=350、ova=650、tv=1000、movie=1600。
- 中止后临时员工解绑退出，核心员工只解绑；该项目外包合同移除并释放供应商产能，已发生费用不退。
- 中止结算后现金 <0 时不封顶、不豁免，先按稳定顺序对其他项目 pending 执行默认保守分支，再复用 M2.5 破产关闭路径；不为中止新建独立破产分支。

---

## 15. 与 v3 的关系（历史参照）

v3 的单项目、五阶段、全局 phase、单事件槽、双份财务汇总全部废止（见架构 §19.2 C1–C13）。v3 代码与文档保留为历史与迁移参照，**不得**作为 v4 的实现起点。

本文件不宣称 v3 行为正确，也不为其提供兼容层。


### 14.14 2026-11-27 中止清算与商业分账规则补充

#### 14.14.1 abort_work 中止清算

- 中止声望处罚继续使用 DEC-REP-001 既有公式，不改为固定扣15点。
- 承制项目完成进度不超过50%：退还制作费，并按制作费基数收取15%违约金。
- 承制项目完成进度超过50%：只退还未完成进度对应比例的制作费，不再额外收取15%违约金。
- 委员会项目按已发生沉没成本核销，并按既有委员会清算规则关闭。
- 中止须在单一原子事务内完成项目状态变更、员工/临时员工解绑、合同及委员会清理、Finance与Archive记录。现金违约金不足时的行为、完整Archive字段和特殊商业机会清算仍待契约补齐；不得新增借贷或负现金通道。
- 本节冻结规则，不代表 abort_work 已实现。

#### 14.14.2 商业结算整数分配与前置成本

- 净商业池采用最大余数法：先按 floor(net_pool * share_bps / 10000) 分配底数，再按小数余数降序分配剩余整数；余数相同按 partner_id 字典序升序。总分配必须严格等于净商业池。
- 新增概念输入 fixed_prelaunch_cost（开播前固定宣发/母版等前置费用）与 channel_overhead_bps（通用渠道抽成，万分比）。
- 非BD渠道毛收入扣除适用前置商业成本与渠道费用后形成净商业池，再按投资比例分配；通用渠道抽成与逐渠道代理费不得重复计取同一费用。
- BD/DVD继续按 DEC-BD-001 独立处理，不重复扣作委员会前置成本。
- 新立项在 `start_work` 将 `fixed_prelaunch_cost`（默认制作费 10%）与完整六渠道 `channel_overhead_bps` 成对冻结进 `Project.offer`；两个字段同时缺省的旧快照保留迁移前两份额、无新增成本行为，不追溯补扣；只缺一个字段属于非法快照。
- 新委员会成员全部携带 `share_bps`，外部份额与公司 `investment.percent×100` 合计 10000；旧委员会成员全体缺省时继续公司/委员会聚合两份额，不允许混合形状。委员会份额形状必须与所属 Project.offer 或 Archive 的 M4 商业输入版本一致；新项目配旧委员会、旧项目配新委员会均拒绝。
- 固定成本进入发行准备时只记一条 `distribution` 负流水，同时从非 BD 净池扣除一次；代理费替代通用抽成，不叠加。到期周自动结算与破产/第 520 周终局现金不足时记录名义、已付、豁免金额，池成本只扣已付部分，不产生负现金（局部 ASSUMPTION，沿用 #120；deadline 口径见 DEC-FINANCE-002）；玩家主动 `deliver_work` 与 voluntary 主动关闭现金不足仍原子拒绝。
- 回执与 Archive 记录 `commercial_allocations{participant_id,share_bps,amount}`、固定成本三额，以及渠道 `channel_fee_permille/channel_fee`。分配按 participant_id 排序，Σamount=committee_pool、Σshare_bps=10000；已付+豁免=名义成本；旧 Archive 可整体缺省四个 M4 根字段。

> **M4 实现边界：** 新委员会按逐伙伴最大余数法，旧委员会保留 `company.id/committee_id` 两份额；公司所得再按非 BD 渠道净额权重与上限拆分，逐渠道不超过净额且合计精确回到公司份额，BD 所得独立保留。固定成本按非 BD 净额权重和上限拆分到渠道，`gross=channel_fee+fixed_cost_share+net`；现金与池使用同一笔实付成本，不建平行账本。

#### 14.14.3 企划市场槽位边界

- 企划市场固定4个企划槽位，开局生成4个；每周只补充空槽，最多补至4个。
- 未过期企划保留；已锁定企划继续占用原槽位；企划过期或锁定释放后补充空槽。
- 任一时点至少保证2个企划可立即承接。IP上门企划占普通企划槽；自定企划独立入口，不占市场槽。
- 人才市场另有固定4个核心候选人展示槽位，只允许 `origin="regular"` 或 `"scout"`；临时候选由根 `temporary_candidates` 独立供给和展示，不进入人才市场或 `recruitment.pool`（zm 裁决 7238468997）。
- 本规则取代企划市场旧10槽位/每周补充2个方案。企划市场与人才市场不得合并计数。


#### 14.16 2026-11-27 员工有效能力、产能倍率与质量闭环（DEC-STAFF-008）

**工作项能力映射与质量权重**

| 层级/阶段 | 工作项 | 主能力映射 | 核心审美工序 | 全片质量权重 |
|---|---|---|---|---:|
| 公共层（4,800点） | 系列构成 / 剧本规划 | `planning` | 是 | 公共层合计20% |
| 公共层（4,800点） | 分集构成 / 分镜 / 演出规划 | `direction` | 是 | 同上，不重复计权 |
| 公共层（4,800点） | 总设 / 角色设计 / 美术设定 | `drawing` | 是 | 同上，不重复计权 |
| 阶段1（200点） | 剧本 | `planning` | 是 | 阶段合计20% |
| 阶段1（200点） | 分镜 / 演出 | `direction` | 是 | 同上，不重复计权 |
| 阶段2（260+220点） | Layout / 一原 | `drawing` | 是 | 22% |
| 阶段3（650点） | 二原 / 中割动画 | `animation` | 否 | 10% |
| 阶段4（300点） | 背景美术 / 美术设定 | `drawing` | 是 | 13% |
| 阶段5（230点） | 上色 / 色彩指定 | `drawing` | 否 | 5% |
| 阶段6（120+120点） | 终审检查 / 作画检查（animation_check，120点） | `drawing` | 是 | 阶段合计10%中的核心审美工序 |
| 阶段6（120+120点） | 剪辑 / 音控 / 特效合成 / 配音 / 音乐 / OP·ED / 母版交付 | `postproduction` | 否 | 同上，不重复计权 |

**公共层聚合能力口径**：公共制作整体的有效能力仍按 `planning` 与 `direction` 各50%作为主能力组合，其余四维（`drawing`、`animation`、`management`、`postproduction`）作为辅助能力均值；使用既定整数公式，不改变 S_eff 数值口径。阶段内子工作项质量按各自 `work_total` 加权汇总，再进入对应阶段/公共层的全片质量权重。

全片质量权重合计100%。阶段6只有不可外包的终审试片音控120点属于核心审美工序；特效合成120点不享受核心审美奖励。

**能力与产能**

- 工序有效能力：S_eff = floor((85*S_primary + 15*avg(other5))/100)。计算 avg(other5) 时不得先截断平均值；等价整数形式为 floor((85*S_primary + 3*sum(other5))/100)。能力输入范围30–100，越界视为非法状态。
- 产能倍率采用整数千分比：30≤S_eff≤60时 cap_permille=650+floor((S_eff-30)*350/30)；60<S_eff≤100时 cap_permille=1000+floor((S_eff-60)*300/40)。周产能=70*cap_permille/1000点。锚点 S=30/60/100 分别为45.50/70/91点每周。
- 监督统筹固定占用监督员工本周50%可用执行产能；剩余50%可用于本项目职业适配的普通工作项，折算作用于该员工本周全部普通工作项执行产能。

**监督能力**

- 天然监督系（监督/演出）：S_sup=floor((70*direction+30*management)/100)。
- 转任系（作画/脚本）：S_sup=floor((50*direction+25*management+25*S_role_primary)/100)。
- S_role_primary 为该员工对应职业的主能力；不得用六项能力最高值代替 S_sup。监督任职资格仍按 DEC-STAFF-006 独立校验，能力公式不授予任职资格。

**质量计算闭环**

- Q_inhouse：工作项社内核心员工贡献按实际有效产出点数加权的质量均值。
- Q_cap=min(100,round_half_up(0.60*max(Q_inhouse,S_sup)+0.40*Q_inhouse+8))。监督修型和核心审美奖励均不得突破 Q_cap。
- Q_base：社内贡献使用对应工作项 S_eff，外包贡献使用 Supplier.quality，按全部实际有效完成点数加权平均；无有效产出的贡献者不参与计算。
- Q_sup=Q_base+0.35*max(0,S_sup-Q_base)。
- 删除旧 Q_floor。存在外部协力时，r_ext=外包实际有效完成点数/工作项实际有效完成总点数；Q_ext_min 为有实际有效交付的外部供应商中最低 Supplier.quality；Q_ext_cap=Q_ext_min+0.25*max(0,S_sup-Q_ext_min)+(1-r_ext)*12。Q_item=min(Q_sup,Q_cap,Q_ext_cap)。无外部协力时 Q_item=min(Q_sup,Q_cap)，不计算 Q_ext_cap。
- r_ext 按实际完成点数计算，不按合同金额、合同数量或计划外包量计算；无实际交付点数的供应商不参与 Q_ext_min。Q_ext_cap 是质量上限，不是下限。
- 核心审美工序奖励仅对映射表中标记“是”的工作项计算，且 S_sup>70、Q_item>70 同时成立：bonus_item=min(5,5*max(0,min(S_sup,Q_item)-70)/30)。阶段6仅不可外包的终审试片音控120点可获得奖励。
- 全片最终质量先按表中全片质量权重加权汇总各工作项 Q_item，再加核心审美工序 bonus_item 按其对应全片质量权重加权平均后的奖励；阶段6的10%权重中，仅5%（不可外包120/总240）计入核心审美奖励权重。全片最终质量范围为[0,105]，对接 quality_factor(105)=1040‰。

**定点数实现约束**

- 能力与监督能力采用百分之一分精度（1分=100存储单位）；质量与奖励采用千分之一分精度（1分=1000存储单位）；比例采用万分比（100%=10000）；产能倍率采用千分比。
- S_eff 等价整数计算：`floor((85*S_primary_centi+3*sum(other5_centi))/100)`；S_sup 两类映射在百分之一分精度下计算并向下取整；不得先截断五项平均值。
- 质量贡献加权均值：`floor(sum(output_points*quality_milli)/sum(output_points))`。监督修型：`Q_sup_milli=Q_base_milli+floor(35*max(0,S_sup_milli-Q_base_milli)/100)`，其中 `S_sup_milli=S_sup_centi*10`。
- 外包上限：`Q_ext_cap_milli=Q_ext_min_milli+floor(25*max(0,S_sup_milli-Q_ext_min_milli)/100)+floor((10000-r_ext_bp)*12000/10000)`；`r_ext_bp=floor(10000*external_points/total_points)`。
- 主责上限按整数分 half-up：`Q_cap_milli=min(100000,1000*floor((60*max(Q_inhouse_milli,S_sup_milli)+40*Q_inhouse_milli+50000)/100000)+8000)`。核心审美奖励：`bonus_milli=floor(5*max(0,min(S_sup_milli,Q_item_milli)-70000)/30)`。
- 全片基础分：`floor(sum(weight_pct*Q_item_milli)/100)`；核心审美奖励按核心审美权重加权平均后相加。所有中间乘法使用 int64，先乘后除，除法统一向下取整；只有 Q_cap 的整数分舍入使用上述 half-up。
- C++ Runtime 与 TS Oracle 必须统一精度、乘法顺序、除法顺序和边界处理。

以上为目标规则契约，不代表 Runtime、TS Oracle、全片质量结算或回归测试已经实现/验收。

### 14.15 2026-11-27 供应商、商业收入、特殊机会与设施契约补充

#### 14.15.1 供应商周产能与可靠性

- 供应商 `capacity_per_week` 是全平台 active 合同共享总池；`speed` 计算单合同基础上限：`max(1, floor(capacity_per_week * speed / 100))`。
- normal 模式速度/价格倍率均100%；emergency 模式速度135%、价格140%。签约时按 `weekly_cap=min(avail_cap, work_total, max(1, floor(base_contract_cap*mode_speed_mult/100)))` 计算并冻结；`avail_cap=capacity_per_week-sum(active.weekly_cap)`。
- 签约预检、预留与合同创建原子提交；active 合同预留总量不得超过供应商总池。跨项目按各自 weekly_cap 独立推进；同一工作项内合同争用 item_room 时按剩余需求比例分配并使用最大余数法。不设工序独立产能限制。
- 每周按 `(week, contract.id, "outsource_tick")` 生成确定性 roll。roll<reliability 正常交付；`r<=roll<1-0.2*(1-r)` 为当周0交付的常规延误；其余为质量返工，当周0交付并将 work_done 倒扣 `max(1,weekly_cap//4)`，结果不得低于0。
- 签约即付清；延误、返工、失败均无退款或额外扣款。每周先处理随机结果和 work_done，再检查完成；若本周结算后的已结算周 `week >= due_week` 且仍未完成，转 failed 并释放 weekly_cap。剩余缺口由玩家内部补齐或重新签约。

> **2026-11-27 实现边界：** 命令 9、INV-19/20、四供应商目录、签约预付、共享容量预留、周交付、延误/返工、终态与项目终止释放均已实现。外包与临时合同有效结束周统一为 `min(project.deadline_week,520)`，延期命令同步临时合同，不允许合同越过公司硬终局。供应商 `quality` 对 §14.16 中 `Q_base/Q_ext_cap/Q_item` 的质量贡献仍未实现；目录数值与经济平衡也未验收。

#### 14.15.2 六渠道收入模型与成本口径

- 六渠道统一使用 `ChannelGross=min(Cap_c, BasePool(type,scale)*w_c*TV_Mult_c*QualityFactor*RepFactor*HeatFactor*GenreWeight_c)`。渠道封顶以 `ChannelBase_c=BasePool*w_c` 为基准，`Cap_c=ChannelBase_c*CapMultiplier_c`。
- 标准12集TV制作费200M、BasePool 280M。类型倍率：OVA 0.90、短篇1.15、TV小/中/大1.35/1.40/1.45、剧场版1.60。
- 六渠道参数详见 DECISION_LOG §22.3；TV倍率只作用国内配信、玩具/周边、音乐、BD/DVD。OVA电视播出收入为0；剧场版不计算电视播出版权收入，改按独立票房收入结算，票房公式待标定。
- RepFactor T0 0.90至T7 1.25；HeatFactor 0.75–1.45；GenreWeight 0.80–1.30。具体曲线与题材矩阵待标定。
- fixed_prelaunch_cost 默认制作费10%，按类型×规模可固定覆盖；项目交付通过进入发行准备时一次性扣除，取消/中止不退。Finance现金扣款与净商业池成本扣除是同一笔成本的两个视角，不得重复扣款。
- 电视播出、BD/DVD 的 Offer 渠道抽成均 0 bps；BD/DVD 毛收入 50% 直接归制作公司。外部代理费率替代对应渠道 channel_overhead_bps，二者互斥；TV 外部代理费可以非零。

> **M4 实现边界：** 自然补位企划已提供六个合法渠道潜力，`channels_baseline=["bd_dvd"]`，并允许承制/委员会模式；潜力比例 2000/1200/1000/500/500/400‰ 沿用原创草稿占位基线，待 #59/M7 标定，不代表六渠道收入模型或经济平衡已完成。`fixed_prelaunch_cost`、通用渠道抽成、代理费互斥及财务映射已按 §14.14.2 实现；完整六渠道参数曲线与经济平衡仍待标定。

#### 14.15.3 特殊商业机会与设施阶梯

- 五类特殊商业机会的门槛、触发概率、前置费、收入区间、履约工作量与期限以 DECISION_LOG §22.5 为准。接受即锁定收入并扣前置费；按期完成全额取得，原期限后2周宽限期内完成收入折减25%，超过宽限期或项目中止收入归0；前置费沉没，彻底违约/中止声望处罚5–10点，避免与既有中止处罚重复。
- 特殊机会按作品规模进行触发检查；标准12集TV每4集一次。不同类型的规模映射及同一检查点多机会抽取互斥规则仍需实现前补齐。
- 设施核心编制阶梯、升级费与维护费以 DECISION_LOG §22.6 为准，运行时命令与 Level B 存档兼容已按 §14.9 实现。弹性工位按 T0–T7 为1/1/2/2/3/3/4/4，不收费；设施升级无声望限制，扣款后即时生效，不影响在制项目，维护费从下一次周结算起计提。超编员工不强制解雇，未降至上限以下前禁止新增招聘。六项具体设施效果与办公场地扩容经济仍未实现。

本节记录目标契约与数值基线，不代表相关运行时命令、财务映射、Archive或完整回归已实现。

#### 14.17 质量验收、特殊商业机会与项目临时员工补充契约

**质量验收（DEC-QUALITY-001）**
- Q_min 与全片最终质量 Q_final 比较，包含核心审美奖励，范围[0,105]，与玩家最终评分同标尺。它是合同验收线，不阻止交付。
- 承制与委员会项目均执行现金扣罚：penalty = contract_fee * min(0.30, (Q_min - Q_final) * 0.02)。每低1分扣合同制作费2%，最高30%；委员会项目的 contract_fee 为该项目约定制作费，扣罚从公司现金池扣除。
- 未达标扣声望5–10点、降低委员会合作好感度，并取消承制成功奖励；承制成功奖励仅适用于承制项目。具体声望扣分由预设提供。
- 未达标不满足高阶特殊商业机会质量门槛。

**工作项质量汇总（DEC-QUALITY-002）**
- Q_inhouse 只计正式核心员工有效产出；项目临时员工不计入。临时员工与外部供应商计入 Q_base 及协力计算。
- inhouse_done == 0 时，以 Q_base 替代 Q_inhouse 计算 Q_cap：min(100, round_half_up(0.60*max(Q_base,S_sup)+0.40*Q_base+8))。
- 阶段内子工作项按 work_total 加权；制作中每周实时预览，work_done == work_total 时冻结工作项质量。
- 核心审美奖励归一化：Bonus_final = sum(w_i * Bonus_i) / 80。

**特殊商业机会检查（DEC-MARKET-004）**
- 检查次数：OVA小/中/大=1/1/2；短篇=2/2/2；TV=3/3/4；剧场版=2/2/2。剧场版检查点为进度60%及交付/上映前。
- 每检查点最多触发1个机会；同一作品同一机会类型最多触发1次。
- 各达标类型分别以坐标 (work_id, checkpoint_idx, opp_type) 判定命中；多个命中时按剩余可用机会固定权重轮盘赌抽取1个。具体轮盘权重作为待配置参数，不在此处虚构。

**项目临时员工（DEC-STAFF-009）**
- 能力档：T0–T1为42–52，T2–T4为56–65，T5–T7为66–74；不参与长期成长，exp=0。
- 周薪为同能力正式员工标准周薪1.20倍，周结算扣除；签约费为周薪2倍，签约时立即扣除。两类支出均走 Finance `temporary` 类目并通过 `work_id` 归因合同项目，不复用核心员工 `salary` 类目。
- 合同跟随绑定项目，直到交付或中止，不采用固定13周一期。
- `temporary_contract={work_id,start_week,end_week}`；签约时 `start_week=company.week`，`end_week=project.deadline_week`。`end_week` 是名义预计结束周快照，仅用于展示/审计，不触发自动解约。
- `request_extension` 成功时，必须在同一原子命令中把该项目全部在聘临时员工合同的 `end_week` 更新为新的 `deadline_week`；延期失败不得改动任何合同。
- 实际退出仍只由项目交付或中止触发。主动解约或项目中止时，签约费与已发周薪不退；下周起停发周薪并退出项目，不另收违约金。
- 临时员工不占核心编制，仍受公司弹性工位总人数上限约束。


**历史六维字段名说明（仅作历史追溯，不作为当前格式或迁移输入）**
- 历史文档与旧数据中的员工字段可能出现 planning、direction、drawing、animation、management、postproduction；这些字段名只用于解释旧规则，不代表当前 V4 Schema 支持旧格式，也不授权新增迁移逻辑。当前七维字段以 §14.20 为准。
- script、art、post 等不是 Schema 字段，不得进入数据结构、接口、运行时或正式能力映射表。
- 既有工作项能力映射中的别名必须逐项按负责人确认的正式映射修正；未取得正式映射前不得自行猜测替换，也不得改变既有数值结果。

### 14.18 单集外包覆盖率与 B 级封顶口径（Q10，2026-11-27）

- 统计粒度为单集，不含项目级公共制作。
- 分母为该单集第 2–5 阶段中所有允许外包 `WorkItem.work_total` 的总和；第 1/6 阶段工作项不计入。
- 分子为上述允许外包工作项上，所有外部供应商实际有效交付点数之和，跨供应商累计。只统计实际有效交付；合同金额、合同数、签约工作量和计划外包量均不计入。
- `R_ext = external_delivered_points / eligible_work_total`。全部允许外包工作项均由外部完成时直接触发该集 B 级封顶。
- 覆盖率阈值 ≥70% 仅为 `[M7_TEMP]` 首版临时参数，不是最终冻结值；M7 统一校准。拆单、一键打包及供应商数量不得改变同一实际覆盖率结果。

### 14.19 2026-11-27 v0.5 M2 实现锚点（2026-12-07 M7 输入确认）

> **M7 输入状态：已由负责人确认。** 本节的 10,600,000 元开局现金、固定四人名册、监督 / 演出 / 作画 / 脚本职业组合及 177,200 元/周合计周薪，作为 M7 正式模拟的开局输入基准。此确认不代表工资、现金储备或长期经济平衡已经完成标定；仍标记为 `[M7_TEMP]` 的数值须在模拟后评估，不得在模拟前自行换回历史口径。

- 开局现金 10,600,000，核心编制 4。开局名册按开局需要定制为 监督 / 作画 / 演出 / 脚本 四人：陆知远、程野、温以宁、苏迟；周薪走招聘同一公式 `20,000 + 主能力 × 300`，依次 44,600 / 45,200 / 42,800 / 44,600，合计 177,200 元/周。
- 期初现金的取值规则：必须够付开局四槽里最贵企划的定金（TV-小 170,000,000 × 55‰ = 9,350,000），并在扣完定金后留下与原设计相当的缓冲。2026-12-06 按 10,600,000 落地：扣 TV-小 定金后余 1,250,000，按 377,200/周 约 3.3 周；接 OVA/短篇时缓冲更长。
- 旧口径（14,000,000 期初 + 238,000/208,000/170,000/170,000 手写周薪 = 786,000）已作废；内容侧 `starting_team.json` 的 880,000 候选口径同步作废，两处与运行时同一套数。
- 在任监督执行产能乘 0.5，绑定 `Project.supervisor_staff_id`，不修改 Staff.role；监督换项目的团队级系数另行叠乘。
- `tv_standard` 固定 10 集：公共制作 4,800 点且不可外包；每集 2,100 点，其中不可外包 580、可外包 1,520；全集 25,800 点，不可外包 10,600、可外包 15,200。
- `tv_medium` 固定 12 集，沿用相同公共制作与单集工序：实例化 149 个工作项、30,000 点，其中不可外包 11,760、可外包 18,240（2026-12-04 #182 把单集工作项由 12 增至 13，实例化工作项随之由 149 增至 161；总量 30,000、不可外包 11,760、可外包 18,240 均不变，见 `BLUEPRINT_SPEC` §蓝图总量）；制作费 200,000,000、定金 20,000,000（10%）、工期 52 周、Q_min 68。该蓝图用于完整 12 集生产验收，不覆盖 TV-小市场基线。**2026-12-06 口径补充（不改变本节冻结的规格与数值）**：该蓝图只说明 12 集规模的实例化形态，不代表开局四人编制能在 52 周内完成——真实逐周排产实测为 week 52 到期自动结算、核心 10,796/11,760、交付门槛 5/12（#63 A 裁决保留该结果）。该规模应作为第二部作品：首作交付后免费获得设施 Lv.1，核心编制 4→8。产能三档与工期基准见 `NUMERICAL_PARAMETERS_CATALOG` §25.1.1 与 `docs/evidence/ISSUE63_A_PACING_REBASELINE_2026-12-05.md`。
- TV-小市场基线为制作费 170,000,000、工期 52 周、目标质量 65、定金率 55‰、定金 9,350,000；该金额在 Offer 生成时冻结。
- 外包候选标准价为 4,000/点，仅对应 #64 的 0.40 万元/点用途；DEC-MARKET-003 保底利润公式中的 0.46 万元/点是另一候选成本输入，不得合并成单一报价。
- 开局四人 52 周有效核心产能以 11,045.6–11,281.3 点为验收区间——该区间是**无强制休养上界**；疲劳与休养规则生效后，52 周实际有效核心产能约 8,284–8,461 点（稳态每 8 周休 2 周，折损约 25%），三档口径与实测见 `NUMERICAL_PARAMETERS_CATALOG` §25.1.1。旧模型 11,324.9 点仅保留为历史推导。
- 以上是当前实现验收锚点。供应商目录与 `due_week` 推导已于 2026-11-27 由负责人拍板实现；`outsourcing_summary` 是 2026-11-27 明确授权的 Archive 扩展字段。招聘冷却随机方式仍不在此授权范围。


#### 14.20 2026-12-02 员工系统七维目标契约（DEC-STAFF-011）

本节是员工系统当前 Schema 与规则契约，覆盖 §3 中历史六维能力键、旧单能力工作项字段语义、旧监督资格双门槛，以及 §14.16 中相冲突的旧计算规则。玩法权威见 [DECISION_LOG.md](../decisions/DECISION_LOG.md) DEC-STAFF-011；存档边界同时遵循 DEC-STAFF-012；完整设计见 [员工系统正式设计基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)。

**七维能力字段**
- `Staff.abilities`、`Staff.potential`、`Staff.revealed_potential` 均固定使用七键：`planning/direction/original_art/animation/photography/sound/coordination`。
- 每个 abilities/potential 值为 0–100；每维 potential 不低于当前 ability；revealed_potential 对应七维布尔值。
- 综合 S 为派生值，不写入 Staff 存档。作品质量对象仍保留既有六个质量维度，不与员工七维能力混用。
- `role` 继续保存八职业之一；职业转换修改 role，不修改七维 abilities、experience、potential 或 revealed_potential。

**WorkItem**
- 保留既有 `ability` 字段，语义固定为主能力；新增必填 `secondary_ability: string|null`，只能是七维之一且不得与主能力相同。
- 新增必填 `polish_work_done: int>=0` 与 `polish_weeks: int>=0`，记录工作项完成 100% 后的额外有效打磨投入与有效打磨周数；它们不改变 `work_done/work_total` 的 0–100% 正常完成语义。
- 新蓝图工作项必须明确主辅能力；仅当工序确实没有合理辅助能力时 secondary_ability 才可为 null。外包合同的 ability 仍引用目标工作项主能力。

**Staff 撤回计划**
- 新增必填 `release_after_week: int|null`。仅核心员工可设置；非空时必须等于当前公司周，且员工仍归属当前 producing 项目。
- 设置后员工仍参与本周计划、产能、成长与工资结算；周结算完成后才清除项目归属并在下一周开局进入公司空闲池。监督释放仍必须先原子替换合格监督。
- 该字段只表达已确认的周末撤回计划，不允许在周内提前清空 assignment。

**职业资格与监督**
- 每个工作项职业适配只有主责、协力两档；无第三种不适配状态。工作项主责职业来自员工系统正式设计基线，其他职业可协力。
- 监督资格按职业通道 + 项目类型/规模 S 矩阵；旧 direction/management 双门槛不再作为新规则。监督职业仍需满足项目 S 门槛；演出可不转职监督短篇/OVA；其他六职业达到转职 S 门槛后可转职监督。
- S 矩阵具体阈值是 M7 参数，不在 Schema 中写死。资格在上任时校验；任职后不因属性/疲劳波动撤销。

**质量与打磨**
- 既有 WorkItem.quality、quality_weight_permille、core_aesthetic、in_house/external 贡献账本与全片 Q_final 聚合继续保留。
- 新规则将监督 S 映射为项目级质量天花板；统筹影响协同稳态；专项打磨使用真实额外工作量，先修复至主责基准，再有限拔高。监督与打磨独立，最终 Q_final clamp 到 105。
- 质量六维、作品质量权重和已结算历史质量不因七维员工迁移而重算。
- 打磨具体算法、有效工作量与递减参数由 M7 标定。

**当前格式与存档边界（DEC-STAFF-012）**
- 当前七维员工模型是唯一正式 V4 员工数据格式。Staff 的 abilities、experience、potential、revealed_potential 及员工历史快照中的 abilities 均使用七维字段；WorkItem 使用主能力与 secondary_ability。
- 不保证读取当前格式以外的旧存档。读取必须按当前 Schema 严格校验；缺失、未知或类型不符的字段按既有错误边界拒绝，不猜测、不补默认、不静默修复。
- 不再新增旧六维能力映射、旧职业别名、旧 Archive/历史团队快照转换或旧快照汇总重算。已有兼容代码保留，不要求专门清理；不得为其新增迁移步骤、专门测试、扩展或维护工作。若既有兼容逻辑与当前功能冲突，只修复当前格式与功能。
- 新建、保存和运行时状态始终使用七维字段，不写入 drawing、management、postproduction 等旧能力键；历史决策与历史文档中的旧字段仅作追溯，不构成当前格式支持承诺。
- 新蓝图工作项必须提供主能力与合法辅能力；无法确定辅能力的工作项可明确使用 null。质量六维、作品质量权重和已结算历史质量不因员工模型变化重算。

**新增不变式（INV-31）**
- Staff abilities/potential/revealed_potential 必须且只允许七个正式键；能力与潜力范围 0–100 且 potential≥ability；WorkItem.secondary_ability 为 null 或合法七维且不等于 ability；polish_work_done/polish_weeks 非负，work_done<work_total 时两者必须为 0；Staff.release_after_week 仅核心员工可用，非空时等于当前周且 assignment_work_id 非空。违反返回 INVALID_STATE。

**实现边界**
- 本节冻结当前员工 Schema 与规则边界。七维能力、工作项主辅能力、职业与监督资格、成长及招聘组织的已实现范围以 Runtime、TS 类型、蓝图、Archive、前端和回归测试为准；后续未实现机制按专项议题增量推进。
- 既有 DEC-STAFF-010 的交付团队快照语义保留；当前格式的能力详情字段为七维。旧快照不作兼容承诺，不新增迁移或专门维护。

**下周安排只读预览（2026-12-03 实现记录，非新玩法）**
- 新增只读查询 `preview_next_week(state)`：按当前进度调用与周结算阶段 5 相同的 `order_candidates` + `allocate`，预演下一周「员工 → 工作项」投入，返回每项点数、流转原因（继续本职/跨集同岗/同阶段补位/下游协力/回补上游/转入本项目/首次投入/补位）与排序档位（定向目标/未达门槛/阶段推进）。
- 该查询不修改 `GameState`、不消耗随机数、不进入 M0 §5 的 32 条玩家命令；输入只接受 `state`，非法状态返回 `INVALID_STATE`，额外参数返回 `INVALID_INPUT`。
- 预览是**预测值**：界面必须标注「按当前进度预演，实际以周结算为准」，不得把预览点数当作已结算事实。
- 产能缺口（2026-12-03 实现记录）：预览的每个在制项目附带 `outsourcing`，复用阶段 5.5 的同一份缺口口径（`compute_outsourcing_needs`：`pace = ceil(剩余量 / 剩余生产周)`、`aggressive ×2`、缺口 = `pace × 倍率 − 预计社内投入 − 已签合同周覆盖`，按未交付量封顶），把「本周已产出」替换为「预计社内投入」。`strategy=none` 或无人归属时核心不会自动外购，`items` 为空、`gap_total=0`，界面不得用缺口暗示会签约。`gap` 只是「本策略下计划外购量」，实际签约还受现金与供应商剩余产能限制；已签合同下周的交付含可靠性随机（延误/返工），缺口可能偏保守。该字段同样是预测值，不改玩法、不新增命令。
- 团队默契（2026-12-03 实现记录）：按设计基线 §9.3「复用实际参与/Archive 履历、不新建复杂社交模拟」的要求，首版改为**派生计算**，不新增存档字段——统计当前团队成员在同一部 Archive 作品中共同出现的次数，每部 +50‰、统一上限 200‰（`[M7_TEMP]`），仅用于降低「接手他人已开工工作项」的一次性磨合损失（`kHandoverLoss` 由 250‰ 按默契等比下调），不增加能力、不提高基础质量、不突破质量上限。预览查询通过 `synergy_permille` 暴露该值。作者评级过滤、关键主创判定与逐对计算留待 M7 标定。
- 玩家覆盖权与撤回命令（2026-12-04 实现记录，issue #171 授权范围）：原「自动流转的『关闭』开关仍未实现」缺口已按设计基线 §11.2/§11.3 补齐，命令面见 §5 命令 26/27。
  - `WorkPlan` 新增 `auto_flow: bool`（缺省 `true`）与 `item_locks[]: {staff_id, item_id}`；`assign_work_item` 与 `set_work_plan({...,auto_flow})` 只改计划态，不改工作量、质量、经验、磨合与资金，提交边界仍是 `advance_week`。
  - 优先级按 §11.2：`auto_flow=true` 时指派锁把该工作项提到这名员工候选序列最前，剩余产能仍按默认流转顺序投放；`auto_flow=false` 时只投被指派的工作项，未指派员工本周闲置但工资照结。判定与结算共用 `kernel::allocate`，预览与实投同源。
  - 跨项目调动、解雇、项目中止与撤回结算都会清除该员工的指派锁；旧锁不得跟到新归属下静默生效。
  - `request_release` 落实 §11.3 玩家侧撤回入口：只写 `staff[].release_after_week=company.week`，本周仍按原归属结算产能、成长与工资，周结算后清空归属并记入 `works[].released_staff_ids`（同一员工同一作品最多成功一次）。有效性判定复用同一份 `kernel::allocate`，本周仍能排到工作即拒绝。
  - 2026-12-04 同日第二批补齐：专项打磨见 §14.22（`WorkPlan.polish` 项目级开关 + 核心自动留人），监督替补交接见 §14.22（命令 28 `appoint_supervisor`）。仍留待 M7 的只有数值标定：流转优先级权重、候选排序倍率、打磨每周有效工时换算、尾部递减与拔高封顶等，见设计基线 §12；本次不冻结任何参数。

### 14.21 2026-12-03 M7 长期经营模拟的场景命令范围（#8 负责人裁决）

负责人 2026-12-03 在议题 #8 裁决：允许为满足 #8 的真实长期经营模拟要求，按 §13 正式修订命令契约，将 `start_work`、`deliver_work`、`upgrade_facility_expansion` 纳入必要的命令范围；只扩充这三个经核实确属正常经营操作的命令，同步更新 M0、命令校验、模拟器和相关契约测试；若某条不属于正式玩家操作则单独论证是否由模拟器内部流程承担，不得直接作为玩家命令放行，也不得借此扩大其他调试或管理权限。

**命令归属核实**

三条命令均为 §5 已冻结的正式玩家命令，本节不新增任何玩家权限，只把 #8 §6.1 的场景白名单补齐到"路线可达成"所需的最小集合：

- 命令 2 `start_work(offer_id, mode, percent, committee_partner_ids)`——开工，正常经营操作；
- 命令 10 `deliver_work(work_id)`——交付，正常经营操作；
- 命令 24 `upgrade_facility_expansion()`——设施扩建，语义与阶梯见 §14.9，正常经营操作。

**场景命令契约**

- M7 场景输入包的命令范围 = #8 §6.1 的七条（`initialize`、`assign_staff`、`hire_core`、`hire_temporary`、`sign_outsourcing`、`advance_week`、`resolve_event`）+ 上述三条，共十条。
- 三条补齐命令只能用于正常经营路径，且每次调用仍必须通过 Runtime 原有守卫与错误边界；越权必须表现为被拒绝，而不是被模拟器绕过。
- `hash_state`、`validate_state`、`commercial_records` 等只读入口仅用于快照对照与证据采集，不构成策略选择，也不得用于推进路线。
- §5 其余命令与任何调试/管理入口（含注资、强制收尾、中止等）不在本范围内；新的命令需求必须回到 #8 由负责人裁决，模拟器不得自行放行。
- 机器校验：`docs/fixtures/v4-contract-shape.json` 的 `m7_scenario_commands` 是本节的期望表，`scripts/audit-v4-contract.mjs` 据此比对模拟器注册表；三者不一致即审计失败。

**§13.2 变更说明**

1. 需求与证据：#8 §6.1 的白名单无法表达"开工/交付/扩建"，而同一节要求双开/三开路线、Archive 追加序列与设施阶梯；2026-12-03 的预演（见 `docs/evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md`）显示 12 条路线全部只能完成单次开工，路线可达成性无法验证。
2. 现有契约为什么不足与更小方案：曾评估只登记单开路线、或让模拟器直接调用 Runtime 内部函数绕过命令层；前者牺牲 §6.2 的多开指标，后者会让模拟路径脱离玩家真实可达状态，两者都不足以支撑 #8 的长期模拟要求。补齐三条既有命令是最小充分改动。
3. 影响范围：仅 M0 本节、`docs/fixtures/v4-contract-shape.json` 的 `m7_scenario_commands`、`scripts/audit-v4-contract.mjs` 的比对项、`scripts/lib/m7-scenarios.mjs` 与其测试、`docs/evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md` 的登记说明；不触及 Runtime、存档字段、UI、内容资产与结算顺序。
4. 兼容性：完全向后兼容。§5 既有命令的编号、签名、错误码与 GameState 均未变化，既有合法存档与调用方按原语义工作。
5. 测试与验收：`node --test scripts/m7-scenarios.test.mjs` 断言命令范围恰为十条、越权命令仍被 `M7_WHITELIST` 拒绝；`npm run audit:v4` 断言 M0、期望表与模拟器注册表三方一致。
6. 决策状态：本节是负责人 2026-12-03 裁决的直接落地，属于对已确认决策的执行细化，不改变 §5 玩家命令集合，也不构成新的玩家权限。

### 14.21.1 2026-12-11 M7 正式场景覆盖玩家全操作的裁决落地

负责人 2026-12-11 裁决：M7 正式场景不再以 §14.21 的十条子集代表玩家操作。模拟器里已经跑通、但正式场景从未下发过的操作（中止、延期、换监督、转职、撤回、工序指派、计划、提案/原创、定金、电视服务等），不能继续留在"正式 M7 只看十条"的范围外；否则长期模拟无法证明玩家真实可选的路线。证据见 `docs/evidence/SEP_FLOW_AUDIT_2026-12-09.md` §2/§7：该审计逐条列出缺口并补齐了 SEP 驱动，但正式场景仍停在旧白名单。

**范围与边界**

- §14.21 的原十条裁决原文保留，仍是历史登记；本节是叠加的新执行方式，不改写原裁决。
- 正式运行命令面 = SEP 驱动器 `POLICY_COMMANDS` 的 26 条玩家命令：开工/交付/扩建/推进/事件裁决、派工/工序指派/临时工/解聘/换监督/转职/撤回、计划/外包/整集协力、中止/延期/定金/电视服务、原创草稿与提案采纳修改拒绝、关公司。逐条清单以 `docs/fixtures/v4-contract-shape.json` 的 `m7_scenario_commands.full_play_commands` 为机器期望表。
- 只读命令仍只有 `hash_state`、`validate_state`、`commercial_records`，不构成策略选择；注资、强制收尾、直接改状态等调试与管理入口仍不在范围内。
- 除 `initialize` 是引擎入口、`package_episode` 是 §14.5 已登记的向后兼容增量外，其余新增命令都是 §5 既有玩家命令；本节不新增权限、不改签名与错误码，越权仍由 Runtime 守卫拒绝并记账，模拟器不得绕过。

**执行与编制口径**

- 正式入口 `scripts/m7-full-run.mjs` 持有引擎会话，按 SEP 周循环（事件→承诺→分配→推进→收尾）驱动；`scripts/lib/m7-scenarios.mjs` 的原 `planWeek` 保留为登记模式回归，不再代表正式运行。
- "单开不招人"是策略配置，不是编制限制。各路线按登记保持并发度、接单模式与外包风格，设施上限统一放开到 Lv6=30 人；员工可替换，玩家可以把全部员工集中到一个项目。
- 多开路线必须按 INV-27 起算真实监督席位：留空闲监督给下一部作品，按职业通道与类型×规模 S 门槛选可接企划，不把监督派去当普通工序。修的是策略的席位计算，不改引擎守卫；三开路线三个固定 seed 均在 52 周内达到同时三开。
- 策略带记忆，第 260 周分叉对照前先快照再恢复，保证分支与主线从同一决策状态起步。

**§13.2 变更说明**

1. 需求与证据：SEP 审计证明 16 个玩家入口在原正式场景里从未被下发；本地实验又证明满编换人和工序指派会改变质量上界，属于玩法结论，不能只留在实验脚本里。
2. 为什么不是继续用十条：缩小命令面等于替玩家固定策略，无法验证"安稳、随缘、高质量、合同、委员会、多开中等作品"都能玩；直接让模拟器调用内部函数则脱离玩家可达状态，两者都否掉。
3. 影响范围：仅场景命令登记、正式运行入口、SEP 驱动器策略快照、期望表与审计/测试；不改 Runtime、结算顺序、存档字段、命令编号与 UI。
4. 兼容性：原十条常量与历史断言不变；已登记指标、M7_TEMP 区间和 520 周停止线不变。旧登记模式仍可回归。
5. 测试与验收：`node --test scripts/m7-scenarios.test.mjs` 新增全操作契约与执行用例；`npm run audit:v4` 校验 M0、期望表、场景模块三方一致；正式运行按原 opt-in 停止线执行。
6. 决策状态：负责人 2026-12-11 裁决，属于场景范围的正式修订，不改变 §5 玩家命令集合。

### 14.22 2026-12-04 专项打磨与监督替补交接的工程契约（issue #171 第 4 类裁决落地）

负责人 2026-12-04 在议题 #171 给出三条裁决：打磨入口按「项目级开关 + 核心自动留人」、打磨收益「按设计基线候选全做，数值一律标 `[M7_TEMP]`」、撤回前置「新增指定交接命令」。本节把这三条落到命令、字段与错误边界；玩法权威见 [员工系统正式设计基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) §10.2/§10.3/§11.1/§11.3。

**专项打磨（§10.3）**

- `WorkPlan.polish: bool`，缺省 `false`；旧存档缺键即关闭，不改历史语义。只能经 `set_work_plan` 修改，非布尔值返回 `INVALID_INPUT`。
- 生效前提：`polish=true` ∧ `auto_flow=true` ∧ 该项目 producing ∧ 本周仍有剩余周产能。关闭任一开关时，做完本职的员工本周闲置并进入预览的 `releasable` 名单，不再产生打磨工时。
- 对象与额度：只作用于 `work_done == work_total` 的工作项（含已交付项），按阶段靠前、工作项 id 的稳定顺序投放；单个工作项每周最多吸收 `kPolishItemWeeklyPoints` 点额外工时（多人共享该额度），个人仍受工序周产能上限约束。打磨点数不进入 `work_done`，不改变 0–100% 完成语义。
- 资格：`item.contributors` 内的原主责按 1000‰ 效率记账；非原主责必须是核心员工，且该工序 `S_eff` 高于该项当前社内基准线，按 `kPolishGuestPermille` 折扣记账；临时员工与抬不动基准线的员工不构成打磨安排。
- 收益分两段，全部写进工作项账本，不改六维展示值：
  - `polish_recovery_milli`：把社内基准线向上补齐，上限为本周实际打磨者中最高的 `S_eff` 应有基准线，只进不退，绝不越过该线（§10.3「最多恢复到主责当前能力应有基准线」）。
  - `polish_quality_milli`：基准线补齐后的额外拔高，按拔高周次 `polish_uplift_weeks` 递减（第 1 周全额、第 2 周 50%、第 3 周起尾部值），单项累计封顶 `kPolishUpliftCapMilli = 5000`（+5 分）；同一周内多名员工打磨同一项只推进一个周次。
  - 二者与 `item_quality_milli` 相加参与全片质量合成，仍受 105 硬上限 clamp；与监督质量突破相互独立、互不替代。
- 成本与疲劳：`polish=true` 且该项目本周有人归属时，按本周制作费的 `kPolishCostPermille` 计提额外工时费，与刚性支出一起在阶段 2 预检、阶段 3 入账（`category=production`，流水 id 以 `.polish` 结尾）；打磨者按「本周有产出」计入疲劳与士气，不额外发明一套惩罚。
- 只读投影：`preview_next_week` 的 assignments 行新增 `polish: bool` 与 `polish_preview: {eligibility_permille, points, recovery_milli, uplift_milli, recovered} | null`，work 节点新增 `polish: bool` 与 `releasable[]`；预估在状态副本上跑同一份 `kernel::apply_polish`，不写状态、不消耗随机数。周回执 `report.works[].items[]` 对打磨行追加 `polish: {points, recovery_milli, uplift_milli, staff[]}`，其中 `points` 仍只统计正常产出。
- 存档边界：`polish_work_done/polish_weeks` 沿用 §14.20 的蓝图必填；`polish_recovery_milli/polish_uplift_weeks/polish_quality_milli` 为本节新增的运行时账本，蓝图不声明、旧档可缺省为 0，出现即必须是非负整数，`polish_uplift_weeks ≤ polish_weeks`、`polish_quality_milli ≤ 5000`，未完成工作项五者必须为 0（INV-31，违反返回 `INVALID_STATE`）。

**监督替补交接（§11.3）**

- 新增命令 28 `appoint_supervisor(work_id, staff_id)`，回执 `{state, work_id, staff_id, previous_supervisor_staff_id, message}`。
- 资格判定与开工定岗、INV-27 共用同一份 `supervisor_candidate_eligible`（职业通道 + 项目类型×规模 S 门槛，临时员工一律拒绝），不在命令层另立第二套准入表；候选必须未归属其他项目、且未监督其他在制项目，否则 `INVALID_PHASE`。
- 交接是原子的：`works[].supervisor_staff_id` 与替补的 `staff[].assignment_work_id` 必须同时落定并整体通过 `validate`，任一步失败只返回错误、不写状态；同时清除该替补原先的 `plan.item_locks`（监督岗按半产能投入，旧工位锁不得跟到任上生效）。
- 交接后旧监督降为普通成员：保留项目归属，此后才可 `request_release`；在任监督仍受「不能直接撤空」保护，`request_release` 会指向本命令。交接本身不动资金、进度与质量，团队磨合继续由 `kernel::supervisor_switched` 的既有口径处理。

**§13.2 变更说明**

1. 需求与证据：设计基线 §11.1 第 3 档要求「玩家开启打磨时核心员工继续留在原工作项，未开启时标记为可申请撤回」，§11.3 要求「在任监督不能直接撤空，必须先指定符合职业通道和 S 门槛的替补完成原子交接」。§14.20 只登记了 `polish_work_done/polish_weeks` 两个字段和 `request_release` 对监督的拒绝分支，两条规则在运行时都无实现路径。
2. 现有契约为什么不足与更小方案：曾评估复用 `assign_staff` 兼任监督交接、或用 `change_staff_profession` 转职后重开工——前者无法在不破坏 INV-27 原子性的前提下表达"新旧监督一次性换位"，后者会把玩家控制权变成职业改造成本。新增一条只改计划/岗位归属的命令是最小充分改动；打磨入口沿用既有 `set_work_plan` 而不是新增第 29 条命令。
3. 影响范围：`WorkPlan` 一个布尔字段、`WorkItem` 三个整数字段、§5 一条命令与其错误码复用（`INVALID_INPUT / NOT_FOUND / INVALID_PHASE / INVALID_STATE`，无新错误码）、`preview_next_week` 与周回执的只读投影、`docs/fixtures/v4-contract-shape.json` 的期望表、`scripts/audit-v4-contract.mjs` 的样本与比对项、前端类型与工作台界面。不改变随机流坐标、结算阶段顺序、薪资与 Finance 分类。
4. 兼容性：向后兼容。旧存档缺 `plan.polish` 与三个新账本一律按关闭/零解释，§5 命令 1–27 的编号、签名与错误码不变；`auto_flow` 关闭时打磨不生效，保持 §11.2 的玩家控制权优先。
5. 测试与验收：原生 `npm run test:native` 的 `V4StaffPolish`/`V4StaffHandover` 与真实 WASM `npm run test:v4` 的 #171 打磨/交接用例给出同一批断言（开关缺省、预览与结算同源、账本边界、撤回前置、交接原子性与 fail-closed 守卫）；`npm run audit:v4` 断言 §5 二十第八条、命令总数 28、绑定入口与回执键三方一致。
6. 决策状态：本节实现负责人 2026-12-04 的三条第 4 类裁决；所有数值（每周点数、每点修复量、递减档、折扣、费用千分比、拔高封顶）均为 `[M7_TEMP]` 候选，待「开启 M7 模拟器验证」后标定，不得当作冻结规则引用。

### 14.23 2026-12-04 跨系统反馈可解释性（issue #170 D 类裁决落地）

**负责人裁决（2026-12-03，issue #170）：展示经营信息、风险后果与可采取的行动，不暴露底层公式、内部阈值和没有决策价值的冗余精度；优先复用 Runtime 已有事实与状态，不另建平行预测公式；提示必须能说明风险原因和玩家可采取的行动。**

- 数据面只补一处只读投影：`preview_next_week` 根节点新增 `cash`（`balance/due_next_week/sufficient/shortfall/runway_band/drivers`）。它与 `advance_week` 阶段 2 的刚性支出预检共用同一份 `compute_rigid_weekly_costs`（DEC-FIN-003 口径），不是第二套预测公式；`runway_band` 五档仅供界面分级，`drivers` 只给占比 ≥200‰ 的支出类目（≥500‰ 记 `dominant`）。不新增字段、不新增命令、不新增错误码、不改随机流与结算顺序。形状与取值边界见 [DATA_DICTIONARY §3.9](../canon/DATA_DICTIONARY_V4.md)。
- 回执对账：`report.funds.costs` 由五桶补为六桶，新增 `polish`（#171 专项打磨额外工时费）。此前打磨费已入账并写流水但未进回执分桶，导致「现金变化 ≠ 各桶之和」；本次只补展示分桶，不改变记账类目（仍为 `production`）与金额。
- 其余三项不新增核心契约，全部复用既有事实：瓶颈提示用 `preview_next_week.works[].outsourcing`（`strategy/staffed/remaining_weeks/gap_total/items`）分级为停摆/进度/按计划，精确缺口表收进可展开明细；外包质量上限用供应商目录 `quality` 与本作目标质量做定性比较，单集封顶沿用既有 `archive.works[].episodes[].grade_cap`/`external_coverage_permille`（DEC-Q10-001），不显示 700‰ 阈值；冲突提示按 Q7 三档排序（硬阻塞 → 停摆/延期 → 资金 → 进度），同档按发生/截止周次排序，并给出去向动作。
- 玩家控制权：四项均为只读展示或界面排序，不写入状态、不新增可执行命令；`advance_week` 的准入与结算规则不变。
- 验证：真实 WASM `npm run test:v4` 与原生 `npm run test:native` 覆盖 `cash` 与六桶对账；`npm run audit:v4` 的形状表包含 `report.funds.costs.polish` 与 `preview_next_week.cash`；前端 `npm run test:unit` 覆盖就绪排序、分级文案与不暴露阈值。**本批未运行 520 周模拟，未据预演调参**，全部数值口径仍归 M7 标定。

### 14.24 2026-12-13 六设施与场地扩容命令登记（DEC-FACILITY-001/002/003 落地）

负责人裁决走 A，本版把天赋八特性与六项设施真正接上；§5 追加命令 30–32，`Company` 增加可选 `facilities[]`（每项 `{type, level, build_week}`）与 `office_tier`（0/1/2 = 2/4/6 设施槽），`schema_version` 保持 2，旧档缺字段按缺省值反序列化。

- **权威边界**：`facilities`/`office_tier` 只描述设施槽位与效果，不改变 DEC-COMPANY-004 的编制权威；核心编制仍只由 `facility_expansion_level` 派生（4/8/12/16/20/24/30），临时工另计，玩家可把核心与临时工集中到一个项目。
- **效果注入**：每次 `advance_week` 从 `company.facilities` 派生 `FacilityEffects`，与 `preview_next_week` 共用：休息角改疲劳恢复/红灯阈值；作画室、摄影室只改对应工种社内产能上限；资料库抬企划工序样本下限；试片室提高声音工序打磨修复；会议室改到期企划续期与原创筹备预算。维护费并入 `compute_rigid_weekly_costs`，Lv.2 效果与维护按 1.8×，整数截断。
- **错误与原子性**：沿用 `INVALID_INPUT/INVALID_STATE/INVALID_PHASE/INSUFFICIENT_FUNDS/COMPANY_ENDED/NOT_FOUND`，不新造码；decode→validate→守卫→扣款与状态变更→再 validate 一次提交，任一失败零副作用。
- **M7 命令面**：三条命令加入 SEP `POLICY_COMMANDS` 与 M7 全操作契约，正式场景可达；本批未下发 520 周正式模拟，设施首版值全部 `[M7_TEMP]`，不据此声称 S 档已可达。
- **验证与回滚**：原生 C++、WASM 定向用例与形状审计必须同批通过；回滚时按提交拆分撤销「状态盘点/参数登记」「效果注入」「测试锚点同步」「契约登记」，不影响既有 §5 命令与字段语义。参数目录见 [NUMERICAL_PARAMETERS_CATALOG §13.1](../canon/NUMERICAL_PARAMETERS_CATALOG.md)，执行记录见 [DECISION_LOG §36](../decisions/DECISION_LOG.md)。
