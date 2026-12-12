---
title: "v4 数据字典（字段 / 命令 / 回执矩阵）"
kind: canon
status: active
owner: project
updated: 2026-12-11
canonical_for: doc-canon-data-dictionary-v4
supersedes: []
superseded_by: []
---

# v4 数据字典（字段 / 命令 / 回执矩阵）

> 状态：**当前主线可执行的契约审计基线**。M0、DECISION_LOG 与领域架构是规范权威；本文展开字段、实现状态和版本边界，不自行新增或改写规则。
> #53 交付项对应：接口矩阵 = §3/§4/§5；字段所有权与读写权限表 = §10；冲突与缺口清单 = §7/§8/§11.1；端到端 fixture 与验证记录 = §9/§11.2；逐条验收自查 = §11.3。
> 上位文档：[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)（规则与不变式权威）、[DECISION_LOG.md](../decisions/DECISION_LOG.md)（玩法权威）、[DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md) §7（字段语义权威）。
> 证据基线：2026-11-30 M5 集成工作树，基于当时 main 并包含员工成长、公司结局、声望剖面、长期商业记录、设施扩建、系列谱系、交付团队快照、十二集 TV-medium、P1-G2、D-03 与 M4/M6 增量。既有实测结论来自真实 WASM、原生与本地 Edge 构建；本次 Company 与声望日志严格校验切片按用户要求未重新运行验证，不得记为通过。
> **员工系统当前格式（2026-12-02）：** 当前 V4 员工运行时、TypeScript 类型和新存档使用七维能力字段及当前职业/监督规则，具体以 DEC-STAFF-011、DEC-STAFF-012、[员工系统正式设计基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) 和 [M0 §14.20](M0_CONTRACT_FREEZE.md#1420-2026-12-02-员工系统七维目标契约dec-staff-011) 为准。旧六维字段和旧资格规则只保留作历史追溯；当前格式以外的旧存档不保证读取，已存在的兼容代码保留但不新增、不扩展、不专门维护。

---

## 1. 读法

### 1.1 状态标记

| 标记 | 含义 | 变更门槛 |
| --- | --- | --- |
| `实现` | 契约已冻结，v4 代码已产出该字段/行为 | 改它 = C 级 |
| `待实现` | 契约已冻结，代码尚无该字段/行为 | 补它 = B 级（新增） |
| `reserved_fields` | 为后续更新保留的字段；当前必须存在且满足固定默认值和禁用边界 | 删除、改类或启用 = C 级 |
| `historical_fields` | 仅历史 v3 使用的字段；不得进入 V4 当前 Schema | 不得复活到 V4 |
| `future_contract` | 已确认但尚未实现的 Q3/Q4 目标契约 | 实现前不得进入当前 `paths` |
| `待裁决` | 文档之间存在真实冲突或字段载荷未冻结 | 按 §8 走负责人裁决 |

`超契约` 不再作为 `loans/solvency` 的分类。它们是 M0 §3、INV-18 与 DECISION_LOG §7 明确保留的未来扩展字段。

### 1.2 “已冻结”的判据

一个字段/命令/回执只有在满足以下三条时才标 `实现`：

1. M0（含 §14 修订）或 DECISION_LOG 已给出确定语义；
2. v4 代码在真实 WASM 构建下可观察该形状；
3. `scripts/audit-v4-contract.mjs` 的期望表已登记它（§9）。

三者缺一即不得称“已冻结可用”。`future_contract` 可以冻结目标规则，但不能冒充当前运行能力。

### 1.3 裁决顺序

`DECISION_LOG.md`（玩法）> `M0_CONTRACT_FREEZE.md`（工程契约，含 §14）> `DOMAIN_ARCHITECTURE.md` §7（字段语义）> 本文（展开与状态）> 代码（现状证据，不是规范）。

代码与文档冲突时默认改代码，除非文档侧违反 §1.3 上位权威。已由负责人确认的事项不得重新包装成待裁决项。

---

## 2. 根结构

```text
GameState {
  version: 4
  seed: uint32
  company: Company
  staff: Staff[]
  recruitment: Recruitment        // Staff 域核心招聘聚合，含内容候选供给源（M0 §14.13.1）
  temporary_candidates: PoolCandidate[] // Staff 域独立临时候选，0..1 项
  works: Project[]
  suppliers: Supplier[]
  contracts: OutsourceContract[]
  partners: Partner[]
  committees: Committee[]
  market: MarketState
  events: EventState
  finance: Finance
  archive: Archive
}
```

| 字段 | 类型 | 解析必填（`decode_state`） | 缺失时 | 状态 |
| --- | --- | --- | --- | --- |
| `version` | int | 否 | 默认 `0` → `validate()` 报 `INV-01 version 必须为 4` | `实现` |
| `seed` | uint32 | **是** | 缺失或非 uint32 → `INVALID_INPUT`；不得补默认值 | `实现`：必填 uint32，D-05 已关闭 |
| `company` | Company | **是** | `INVALID_INPUT` | `实现` |
| `staff` | Staff[] | **是** | `INVALID_INPUT` | `实现` |
| `recruitment` | Recruitment | **是**（`pool`/`free_pool` 数组、`pity` 双计数、`last_scout_week` 必填；两类池候选均按 Staff 必填键检查；`content_candidates` 可选，缺省按空数组处理） | `INVALID_INPUT` | `实现`：pool 仅 regular/scout，free_pool 仅 regular，content_candidates 仅 content 且 id 属人物卡目录白名单；旧存档缺其他必填键不得补默认 |
| `temporary_candidates` | PoolCandidate[] | **是**（0..1 项，每项 `expires_week=null`、`origin="temporary"`、`staff.employment="temporary"`） | 旧 v4 缺字段先按 M0 §8.3 迁移；根字段存在但类型非法为 `INVALID_INPUT`，已存在新档混放为 `INVALID_STATE` | `实现`：独立生成、展示、取得、每周刷新与旧档迁移（zm 裁决 7238468997） |
| `works` | Project[] | **是** | `INVALID_INPUT` | `实现` |
| `finance` | Finance | **是** | `INVALID_INPUT` | `实现`；含 reserved fields |
| `events` | EventState | **是**（且 `events.pending` 必须是数组） | `INVALID_INPUT` | `实现` |
| `suppliers` `contracts` `partners` `committees` | Supplier[] / OutsourceContract[] / Partner[] / Committee[] | **是** | `INVALID_INPUT` | `实现`（见 §3.10） |
| `market` | Json | 否 | 缺失取 `{}` | `实现`（固定企划四槽、生命周期与周补充见 §3.12） |
| `archive` | Json | **是** | `INVALID_INPUT` | `实现`（见 §3.9/§3.11） |

`recruitment`、`state.recruitment.content_candidates[]` 与 `state.temporary_candidates` 均登记进当前 `paths`，解析必填探针覆盖聚合、池包装与临时候选字段；`content_candidates` 不是解析必填字段，旧存档缺省为空数组。三类候选都不是员工，不进名册约束（INV-09/10/11），但 id 走全局唯一集合（INV-02）。`recruitment.pool` 只接受 regular/scout 核心分支，`free_pool` 仅接受 regular 回池分支，`content_candidates` 仅接受 content 分支且 id 必须在人物卡目录白名单内；根 `temporary_candidates` 只接受 temporary 分支，旧 v4 兼容迁移是 M0 §8.3 的唯一缺字段例外。

**不存在的字段**（v3 遗产，禁止复活）与派生值不入存档清单，见 M0 §2。`project_fee` 属于 `historical_fields`，不是 V4 reserved field。

---

## 3. 聚合字段表

### 3.1 `Company`

实测键：`end_reason, facilities, facility_expansion_level, founded_week, id, name, office_tier, reputation, reputation_log, status, week`；`facilities`/`office_tier` 对旧档缺省。

| 字段 | 类型 | 可空 | 说明 | 状态 |
| --- | --- | --- | --- | --- |
| `id` `name` `founded_week` `week` `status` `reputation` `reputation_log` | — | 否 | M0 §3 必填 | `实现` |
| `end_reason` | string\|null | 是 | `voluntary/time_limit/bankrupt`；`time_limit` 必须发生在第 520 周；running 必须为 null，closing/ended 必须填写，主动关闭路径写 voluntary | `实现` |
| `facilities` | Facility[] | 是（可空数组，旧档缺省 `[]`） | `{type, level:1\|2, build_week}`；六项设施定向效果见 M0 §14.24 / NUMERICAL_PARAMETERS_CATALOG §13.1；不是编制权威 | `实现`；Level B 兼容，同类最多一座 |
| `office_tier` | int | 是（旧档缺省 0） | 0/1/2 = 小型 2 槽、中型 4 槽、大型 6 槽；仅决定设施槽位，与 `facility_expansion_level` 的编制阶梯分离 | `实现`；`expand_office` 即时更新槽位，房租增量下一周结算起计提 |
| `facility_expansion_level` | int | 否；旧 v4 缺省 0 | §14.9 / DEC-COMPANY-004；新存档始终序列化，解析接受整数 0..6 | `实现`；Level B 兼容扩展，前端不新增静默迁移 |
| `core_staff_capacity` | int（派生） | — | §14.9 / #63：由设施扩建等级派生，仅统计核心员工 | `实现`；Lv.0..6 对应 4/8/12/16/20/24/30，不存入存档 |
| `status` 取值 | `running/closing/ended` | — | `runtime.cpp` 校验 | `实现` |
| `week` ∈ [0,520] ∧ `running ⇒ week<520` | — | — | INV-21 | `实现` |
| `reputation` ≥ 0 | int64 | 否 | 公司声望快照；负值在状态入口拒绝 | `实现` |
| `reputation_log[]` | `{week, reason, delta, after}` | — | DA §7.2 | `实现` |

前端 `companyReputationProfile` 是按 DEC-REP-001 / DEC-COMPANY-004 / DEC-STAFF-009 派生的只读剖面，不写入存档或改变 hash：展示 T0–T7、行业定位、下一档门槛、临时候选能力区间及弹性工位上限。T7 无下一档，1M 只是巅峰标杆而非数值上限；临时工用量按当前在册 `employment=temporary` 人数统计。

`Company` 与 `reputation_log[]` 采用严格结构契约：除旧 v4 可缺省的 `facility_expansion_level=0` 外，任何必填键缺失、未知键或字段类型错误都在命令边界以 `INVALID_INPUT` 拒绝；`INVALID_STATE` 只报告状态不变式。语义上 `id/name` 非空、`founded_week ∈ [0,company.week]`、`reputation ≥ 0`；日志每项恰为 `{week, reason, delta, after}`，`week ∈ [0,company.week]`、`reason` 非空、`after ≥ 0`，非空日志末项 `after` 必须等于 `company.reputation`。初始 `reputation=100` 且空日志仍为合法存档，不为空日志伪造历史记录。

设施扩建维护费按 Lv.0..6 为 200,000 / 350,000 / 550,000 / 850,000 / 1,250,000 / 1,750,000 / 2,450,000，计入既有 `report.funds.costs.operations` 与周账本 `w{week}.operations`，不新增账本类目。付费升级费按当前等级到下一等级为 0 / 24M / 48M / 85M / 135M / 210M / 0，Lv.0 不可付费升级、Lv.6 为满级。

### 3.2 `Staff`

实测键：`abilities, assignment_work_id, departure_warning, employment, experience, fatigue, forced_rest_weeks, id, last_participation, morale, name, potential, release_after_week, revealed_potential, role, signing_fee, talent_type, temporary_contract, weekly_salary`。

| 字段 | 类型 | 可空/默认 | 状态 | 备注 |
| --- | --- | --- | --- | --- |
| `id name role employment fatigue morale departure_warning assignment_work_id` | — | 必填 | `实现` | 与 M0 §3 一致 |
| `abilities` `experience` `potential` `revealed_potential` | **对象**（非数组） | 必填 | `实现` | 七键固定为 `planning/direction/original_art/animation/photography/sound/coordination`；C++ 使用固定维度数组，JSON 使用对象；能力/潜力为 0..100，经验为非负 int32。不得在当前格式写入旧六维能力键 |
| `talent_type` `weekly_salary` `signing_fee` | string / int | 必填 | `实现` | `signing_fee` 默认 0；V4 不再使用 project_fee，历史 v3 字段按 `historical_fields` 隔离 |
| `project_fee` | int | — | `historical_fields` | 仅 v3 历史字段；M0 §3/§14.6 已由 `signing_fee + weekly_salary` 取代，V4 Schema 禁止出现 |
| `assignment_work_id` | string\|null | 是 | `实现` | INV-09/10；核心员工单项目归属，临时员工归属必须与合同项目一致；临时员工职业必须是八招聘职业之一，周薪按 `(20,000+主能力×300)×120%`、签约费 = 两周薪资硬校验（挡坏存档注入低价临时工） |
| `last_participation` | `{work_id,item_id,week}\|null` | 是 | `实现` | INV-11 |
| `temporary_contract` | `{work_id,start_week,end_week}\|null` | 是 | `形状校验、签约与延期联动实现` | core 必须为 null；temp 必须指向 producing 项目且 `end_week=project.deadline_week`；签约时快照、成功延期时同步更新，仅作预计结束周，不触发自动解约；`closing/delivering` 过渡态保留合同，`finalize_delivery` 实际结清时退出；临时员工不积累长期经验，团队快照保留贡献 |
| `forced_rest_weeks` | int 0..2 | 必填（旧字段默认 0 仅服务内部快照） | `实现`（#57 首版） | 红灯后的离散休养剩余周数；0 表示不在休养期。触发周照常工作/计薪，下一周开局进入 K 周休养；休养期不贡献产能、不可被分配新项目或工作项、不得接任监督，取消归属仍允许。触发口径当前仅统计本周加班叠加的疲劳，常规周疲劳仍只记录/展示；阈值与 K 映射为 M7_TEMP |
| 监督岗位 | `Project.supervisor_staff_id` | string\|null | `实现`（D-03 双门槛） | 项目内岗位，不修改 `Staff.role`；任职/分配时校验资格，INV-27 校验唯一性与 `assignment_work_id` 归属 |

**监督岗位当前实现**：`Project.supervisor_staff_id` 在 producing 项目上严格校验；PR #190 已集成职业通道与项目类型/规模 S 门槛分离判定、显式监督转职命令及演出职业短篇/OVA 特殊通道。具体准入矩阵以 DEC-STAFF-011 与员工正式设计基线为准；旧 `direction/management` 70/70 双门槛仅作历史记录。

**开局员工与能力口径**：现金 `opening_funds=balance=10,600,000`，核心编制 4；员工当前能力按七维 Schema 保存。历史资料中的 S=75/70/60/60 是综合能力梯队锚点，不等于七维能力值，也不用于反推能力字段。任一在任监督的执行预算按普通预算的 50% 计算，与监督换项目的团队系数独立叠乘。

**疲劳与士气当前没有连续产能/质量乘数**：DEC-STAFF-008 的产能只读 `abilities`（S_eff），`fatigue`/`morale` 仍每周记账、仍可在事件里被修改、仍出现在周回执 `report.staff[]`，但不参与产能也不参与质量。红灯强制休养是独立离散状态，`forced_rest_weeks` 已接入 Runtime：触发周照常工作/计薪，下一周开局进入 1–2 个完整周休养，休养期不贡献产能并在阶段 7 倒计时；按 2026-12-04 zm 裁决（#63），触发只看周末最终疲劳值：`fatigue ≥ 90` 即进入连续 2 周休养，常规周同样可触发，不另造疲劳状态机。事件卡文案与前端不得暗示疲劳会连续拖慢产量。

**S_eff 值域边界**：DEC-STAFF-008 的产能公式域为 S_eff 30–100，而当前招聘允许更低的有效能力，runtime 仍沿用既有线性外推。该数值/映射问题转入 #55 与 M7 跟踪，不属于十二集结构出口；在正式收口前不得把外推行为写成已冻结公式。

### 3.3 `Project`

实测键：`channels, committee_id, common, contributor_snapshots, deadline_week, delivery, episodes, extension, id, investment, ip_id, mode, offer, opened_week, plan, status, supervisor_staff_id, tv_service`。

| 字段 | 类型 | 可空 | 状态 | 备注 |
| --- | --- | --- | --- | --- |
| `id mode investment channels opened_week deadline_week extension status common episodes plan` | — | 必填 | `实现` | `status ∈ planning/producing/delivering/settled`；`channels` 为企划基线、委员会成员与已购电视服务的稳定并集 |
| `delivery` | Json\|null | 是 | `实现` | 关闭/交付路径写入；完整载荷尚未冻结 |
| `offer` | Json\|null | 是 | `实现` | 正式立项保存企划快照；内部实例化夹具可为 null |
| `offer.fixed_prelaunch_cost` | int≥0 | 新立项成对必填 | `实现` | `start_work` 冻结；缺省企划按制作费 10% 向下取整，可由企划显式覆盖；旧快照须与 channel_overhead_bps 同时缺省，不追溯补扣 |
| `offer.channel_overhead_bps` | `{domestic_streaming,overseas,merchandise,music,tv,bd_dvd}: int` | 新立项成对必填 | `实现` | 六键万分比，默认 1500/2500/2000/1500/0/0；tv/bd_dvd 必须为 0；外部代理费替代对应抽成，不叠加 |
| `ip_id` | string\|null | 是 | `实现`（透传） | M0 §3 字段保留 |
| `committee_id` | string\|null | 是 | `实现` | 委员会项目必填；承制项目必须为 null |
| `tv_service` | Json\|null | 是 | `实现` | `{purchased, channel, paid_week, fee_total, paid, multiplier}` |
| `supervisor_staff_id` | string\|null | producing 时必填 | `实现` | INV-27；解析时缺键即拒绝，不默认为 null |
| `contributor_snapshots` | `{id,name,role,employment?,abilities?,is_supervisor?}[]` | 必填 | `实现` | 解雇历史贡献者前持久化身份；新快照同时保留雇佣形态、七维能力与监督履历，Archive.team 优先回退到该快照，避免员工移出名册后丢人。旧三字段快照合法，三个详情字段必须同时出现或同时缺失，缺失时不补猜 |
| `plan` | `{intensity, focus, outsourcing, overtime, target, auto_flow, item_locks, polish}` | `target: null`；`auto_flow` 缺省 `true`；`item_locks` 缺省 `[]`；`polish` 缺省 `false` | `实现` | `target` 为 `{kind,id}\|null`；`item_locks[]` 为 `{staff_id,item_id}`，把员工本周投向指定工作项并压过自动流转默认排序；`auto_flow=false` 时只投被指派的工作项（M0 §14.20）。`polish` 为 M0 §14.22 的项目级专项打磨开关，只在 `auto_flow=true` 时参与本周分派。三个玩家控制键沿用 `plan` 既有的缺省补齐口径，旧 v4 存档缺省即按"默认自动流转 + 不打磨"解释，不做其他猜测修复 |
| `released_staff_ids` | string[] | 是（缺省 `[]`） | `实现` | §11.3 撤回上限台账：记录在本作品内已成功撤回过的员工 id，重新加入同一作品不清空；旧 v4 存档缺省按空数组解释 |
| 可交付性 | — | — | `实现`（派生） | `Project::deliverable()`；INV-08 无独立断言 |

### 3.4 `CommonProduction` / `EpisodeProduction` / Stage

实测：`common = {id, items[]}`；`episodes[] = {id, index, stages}`；`stages` 是长度为 6 的数组，元素为 `{key, items[]}`。
- M0 §3/INV-06 的“键固定有序”在实现中表示为数组 + `key` 字段，不是 JSON 对象映射。
- `episodes` 与 `stages[].items` 在哈希前排序，数组顺序不影响 `hash_state`。

### 3.5 `WorkItem`

实测 WorkItem 必填字段包含 `id, key, ability, secondary_ability, polish_work_done, polish_weeks, work_total, work_done, deliver_at, deps, is_gate, outsourceable, quality_weight_permille, core_aesthetic, in_house_points, in_house_ability_centi_sum, external_points, external_quality_milli_sum, external_min_quality, quality, contributors`（21 个键）。PR #196/#200 已将 `polish_work_done` / `polish_weeks` 纳入 Runtime Schema、严格解析/存档校验、蓝图初始化与前端类型。

- 以上 21 个键在公共制作与单集工作项中均为解析必填；旧 v4 存档缺少 `outsourceable`、`quality_weight_permille`、`core_aesthetic`、五个贡献账本字段或其他任一必填键时明确返回 `INVALID_INPUT`，不得补 `false/0` 后继续。
- `quality` 是对象，固定 6 键 `story/direction/drawing/animation/art/sound`，每维取值 0..105。
- 贡献账本（DEC-STAFF-008 / DEC-QUALITY-002）：`in_house_points`/`in_house_ability_centi_sum` **只记正式核心员工**的点数与 Σ(点数×S_eff_centi)；`external_points`/`external_quality_milli_sum` 记"协力"点数与 Σ(点数×质量_milli)，**临时员工与外部供应商都进这一桶**；`external_min_quality` 记实际交付过点数的协力方最低质量。`Q_base` 由这些字段按点数加权得出，`Q_item = min(Q_sup, Q_cap, Q_ext_cap)`。返工不回滚账本。
- 四段修型与全片合成逐位镜像 `scripts/lib/quality-oracle.mjs`（规则样本）；`test:v4` 里有 C++ 与 Oracle 的对拍用例，改公式必须两边同时改。
- `core_aesthetic` 标记该工作项是否为核心审美工序（DEC-STAFF-008）。只有标记为 true 且 `S_sup>70、Q_item>70` 的工作项参与核心审美奖励，奖励按核心审美权重加权平均后加到基础分，最高 +5 分。
- `quality_weight_permille` 是全片质量权重（INV-30）。作品分 = 公共层 × Σcommon + 单集均分 × Σepisode，两层各自归一后再合成；v0.5 为 200‰ / 800‰，与 DEC-STAFF-008 的 20 / 20 / 22 / 10 / 13 / 5 / 10 对应。
- 六维 `quality` 仅用于展示与逐维复盘；**作品验收与评级走 `Q_final`**（四段修型 + 权重加权 + 核心审美奖励），归档里 `quality.mean` 与 `quality_score` 因此可以不同，两者不是同一把尺。
- 质量写入语义：**首次接触**把整项基准铺满六维（样本以能力或供应商 quality 为准，逐维受依赖上限约束），之后每次投入只精修一个维度（700/300 加权抽取、30% 靠拢）。外包交付同样写质量，样本取 `Supplier.quality`，不写会让"多数工作量由协力完成"在作品分里消失。
- `contributors` 是员工 id 字符串数组；`deps` 是工作项 id 字符串数组。
- `WorkItem.ability` 是能力名字符串，不是下标。
- `secondary_ability` 已随 PR #190 接入当前 Runtime/蓝图，必填且为七维能力名或 null；非 null 时不得与主能力相同。
- `polish_work_done` / `polish_weeks` 已由 PR #196/#200 纳入当前 WorkItem Schema，均为必填非负整数并纳入 INV-31。
- 专项打磨结算自 2026-12-04（issue #171）起已在核心实现：`set_work_plan({polish:true})` 开启后，做完本职仍有剩余周产能的核心员工把额外工时投入已完结工作项，写 `polish_work_done/polish_weeks` 与下面三个新账本，并在周回执与预览里回显；`quality` 六维展示值不被打磨改写，`work_done` 完成度语义不变。
- `polish_recovery_milli` / `polish_uplift_weeks` / `polish_quality_milli` 是 M0 §14.22 新增的运行时账本：蓝图侧**不声明**、旧 v4 存档缺键按 `0` 解释，出现即必须是非负整数，且 `polish_uplift_weeks ≤ polish_weeks`、`polish_quality_milli ≤ 5000`。`polish_recovery_milli` 是"恢复到打磨者应有基准线"的修复量（只进不退、不越过该线），`polish_quality_milli` 是基准线以上的递减拔高（单项累计 ≤ +5 分）；两者相加后与 `Q_item` 一起参与全片合成，仍受 105 硬上限 clamp。数值全部 `[M7_TEMP]`，待 M7 标定。

| 约束 | 实现 | 状态 |
| --- | --- | --- |
| `0 ≤ work_done ≤ work_total`、`deliver_at ∈ [1,1000]` | INV-03 | `实现` |
| `outsourceable` 为布尔；公共制作与 gate 不可外包 | 蓝图校验；Vendor 周结算守卫 | `实现`（`outsourceable` 随实例化与存档持久化） |
| `deps` 无环/不自指/不跨项目 | INV-04 | `实现` |
| 无 `status` 字段（全派生） | INV-05 | `待实现`（无断言） |
| `contributors` 只增不删、无重复、只含参与过者 | INV-12 | `实现` |
| 工作项 id 前缀 `<work_id>.<key>` | 保证 INV-02 唯一 | `实现` |
| 主责/协力档位与经验倍率 | 由 kernel 按本周同工作项实际正产出派生；主责/协力两档规则已冻结，具体经验倍率不再沿用旧 100%/60% 作为最终值 | `部分实现 / 待 M7 标定`；旧倍率仅为历史实现参数，档位是否回显仍登记 D-04 |

### 3.6 `Finance`

实测键：`opening_funds, balance, entries, loans, solvency`。

| 字段 | 分类 | 当前约束 | 说明 |
| --- | --- | --- | --- |
| `opening_funds` `balance` `entries[]` | `实现` | `balance = opening_funds + Σentries.amount`；流水求和与期初相加均拒绝 int64 溢出/回绕；running 时 ≥0，bankrupt 的 closing/ended 允许负余额 | INV-16/INV-25；Finance 是现金唯一权威 |
| `loans` | `reserved_fields` | 必填，当前恒为 `[]` | M0 §3/INV-18/DECISION_LOG §7 明确保留；非空数组或错误类型拒绝 |
| `solvency{state,since_week,deadline_week,gap}` | `reserved_fields` | 必填；`state="normal"`、`since_week=null`、`deadline_week=null`、`gap=0` | `state="crisis"` 拒绝；不得绕过 INV-25 |
| `entries[]` 形状 | `实现` | `{id, week, work_id\|null, category, amount, counterparty\|null, memo}` | 与 DA §7.5 一致 |

**版本边界**：`loans/solvency` 是后续更新预留，不是废弃设计，也不是非法扩展。当前不产生 `Loan` 实体，不启用借款、利息、还款、`arrange_financing`、危机周推进或危机结算。`financing_in/loan_repayment/loan_interest` 属于未来机制候选，不是当前冻结账本类目。未来恢复融资必须作为独立规则变更重新评审。

**周回执 `report.funds.costs` 口径**：固定六桶 `{salary, temporary, operations, production, overtime, polish}`；前四桶与账本类目一一对应——核心员工周薪进 `salary`，项目临时员工周薪进 `temporary`，不再把临时工资并进 `salary`；第五桶 `overtime` 是 #147 加班开关带来的制作费加成 [PLACEHOLDER]，第六桶 `polish` 是 #171 专项打磨额外工时费（#170 起补入；两者同走 `production` 账本类目，仅供回拆展示）。刚性预检用的合计数是六桶之和；`delta` 仍取余额差，因此与六桶之和的差额只能来自结算、事件等非刚性收支。

### 3.7 `LedgerEntry.id` 与 `category` 约定（记账命令责任矩阵）

机器可读版本见 `docs/fixtures/v4-contract-shape.json` 的 `ledger.bookings`，由 `npm run audit:v4` 逐条断言（id 模式、类目、现金方向、归因所有权，以及冻结集合与 `runtime.cpp` 的 `kLedgerCategories`/`kInflowCategories` 一致）。下表 `work_id` 列即 fixture 的 `attribution` 字段：`work_id` = `work`（必须归因项目）、`null` = `null`（必须留在公司级）、`归属项目或 null` = `nullable`。审计同时要求闭环里至少各出现一条 `work` 与 `null` 流水，避免断言空转。

| 来源命令 | id 模式 | category | 方向 | work_id | memo |
| --- | --- | --- | --- | --- | --- |
| `start_work` 契约金 | `w{week}.contract.{work_id}` | `contract_received` | 流入 | work_id | offer_id |
| `start_work` 投资款（抵扣定金后的差额） | `w{week}.investment.{work_id}` | `investment_paid` | 流出 | work_id | offer_id |
| `abort_work` 未完成退款 | `w{week}.refund.{work_id}` | `contract_refund` | 流出 | work_id | abort refund for incomplete work（#227 F-1 裁决：退款按现金流出入账，`amount<0`） |
| 交付结算 BD 公司所得 | `w{week}.bd.{work_id}` | `commercial_share_received` | 流入 | work_id | bd_dvd (company 50% share) |
| 交付结算委员会净池份额 | `w{week}.commercial.{work_id}` | `commercial_share_received` | 流入 | work_id | committee net pool share |
| 交付结算承制成功奖励 | `w{week}.reward.{work_id}` | `success_reward_received` | 流入 | work_id | contract success reward |
| 交付/中止扣罚 | `w{week}.penalty.{work_id}` | `penalty` | 流出 | work_id | abort/forced/plain penalty |
| 交付结算固定前置成本实付 | `w{week}.distribution.{work_id}.prelaunch` | `distribution` | 流出 | work_id | fixed prelaunch cost |
| `buy_tv_service` | `w{week}.tv_service.{work_id}` | `distribution` | 流出 | work_id | tv_service |
| 核心员工周薪 | `w{week}.salary.{staff_id}` | `salary` | 流出 | 归属项目或 null | staff_id |
| 核心签约费（`hire_core`） | `w{week}.salary.{staff_id}.signing` | `salary` | 流出 | null | signing_fee |
| 临时员工周薪 | `w{week}.temporary.{staff_id}.salary` | `temporary` | 流出 | 签约项目 | staff_id |
| 临时签约费（`hire_temporary`） | `w{week}.temporary.{staff_id}.signing` | `temporary` | 流出 | 签约项目 | signing_fee |
| 公司运营 | `w{week}.operations` | `operations` | 流出 | null | 公司运营 |
| 设施付费升级 | `w{week}.operations.facility_expansion.lv{level}` | `operations` | 流出 | null | facility_expansion |
| Scout 费用 | `w{week}.operations.scout` | `operations` | 流出 | null | scout |
| 项目制作费 | `w{week}.production.{work_id}` | `production` | 流出 | work_id | 强度值 |
| 加班补贴 | `w{week}.production.{work_id}.overtime` | `production` | 流出 | work_id | 加班补贴 [PLACEHOLDER #147] |
| 定金锁定（`lock_offer`） | `w{week}.production.{offer_id}.deposit` | `production` | 流出 | null | 定金锁定（到期不退） |
| 延播费（`request_extension`） | `w{week}.extension.{work_id}` | `production` | 流出 | work_id | extension |
| 外包预付（`sign_outsourcing`） | `w{week}.outsourcing.{contract_id}` | `outsourcing` | 流出 | work_id | outsourcing_prepaid |
| 事件选项 `cost` | `w{week}.event.{event_id}.{work_id}` | `events` | 流出 | work_id | 事件 id |
| 事件 `funds` 效果 | `w{week}.event.{event_id}.{work_id}.e{index}` | `events` | 流出 | work_id | 事件 id |

- 同一命令内所有 id 全局唯一（INV-02，`claim_id`）。
- 路径段用单数 `event`，category 用复数 `events`，登记 D-08。
- DA §7.5 冻结 **15** 个当前 category：3 个流入（`contract_received`/`commercial_share_received`/`success_reward_received`）+ 12 个流出（含 `contract_refund`，见 DEC-FINANCE-001）。INV-17 断言每条流水的类目落在这 15 个内，且符号与方向一致（流入 `amount>0`、流出 `amount<0`）；`financing_in`/`loan_repayment`/`loan_interest` 属未来机制候选，出现即拒绝。
- 当前 v4 实际产出 13 个类目；`extension` 与 `development` 已冻结但尚无产出：延播费走 id `w{week}.extension.{work_id}` 但 category 记 `production`（为保持周回执 `report.funds.costs` 的六桶口径，见 §3.6），改记 `extension` 需要同时调整回执分桶、Archive `costs` 归因与 TS 读模型，属 #51 提交 zm 的待裁决项；`development` 只在 Archive `costs` 允许类目中占位，当前无记账命令。
- 临时员工签约费与周薪走 `temporary` 并通过 `work_id` 归因合同项目，不复用核心 `salary`。BD 公司所得与委员会净池份额均记 `commercial_share_received`，靠 id 段 `bd`/`commercial` 与 `memo` 区分。
- 事件正向现金收入无冻结类目：内容目录校验拒绝 `funds>0`（`event.cpp`），运行时也只对 `funds<0` 记账，因此不存在无流水的现金增加（INV-16）。事件收入若要做成玩法，须先定类目与归属，属 #51 待裁决项。
- `contract_refund` 的符号口径已由 #227 F-1 裁决收口（DEC-FINANCE-001，方案②）：退款是还给合作方的现金，流水按 `amount<0` 出账，流入集合收窄为三类。裁决前 DA §7.5 的「流入」标注与 M0 §Archive 的 `profit = contract_received − contract_refund + …` 相差 2×退款（FN-07 原实测差 85,131,782），现两口径合一。
- 归因与结算视图在 #51 验收第 4 条下是同一个数：`Σ(该项目全部流水 amount) == archive.finance_summary.profit`，过渡期的 `+ 2 × contract_refund` 桥接恒等式随 F-1 裁决删除。`finance_summary.contract_refund` 与 `report.contract_refund` 仍为非负规模值，只有流水 `amount` 带符号；FN-07 余额由 226,565,891 改为 141,434,109。断言见 `scripts/v4.test.mjs` 的 `#51 手算对账 fixture` 与 `DEC-PROJECT-001：超过 50% 按未完成进度退款且不收违约金`。
- 定金锁定与签约抵扣必须继续使用 `investment_paid` 与 `contract_received` 两笔立项账，`deposit_paid` 只是 Market 对账快照，不是第二本账。定金在 `lock_offer` 时以 `production` 流水一次性入账；锁定期内 `start_work` 的 `investment_paid` 流水按抵扣后差额入账，不重复计支出、不新增退款流水。

### 3.8 `EventState`

实测键：`pending[], last_event_week, per_work`；`per_work[<work_id>] = {cooldowns: {<event_id>: until_week}, major_seen: [<event_id>]}`。`per_work` 与 `cooldowns` 的键是业务 id，审计归一化为 `*`。

`pending[]` 必需键：`event_id, name, work_id, triggered_week, expires_week, cooldown_weeks, once_per_project, viewed, timeout_option_id, escalated, escalation, options[]`；委员会诉求事件可选携带 `description`、`source_partner_id`、`source_channel`，其中来源伙伴与渠道必须成对出现，且关系效果事件必须有来源。裁决三（2026-12-04）后 `pending[]` 还可选携带 `scope`（`project`/`company`，触发时冻结的员工效果作用范围）：`project` 不回写该键、旧存档缺键按 `project` 解码，出现该键时必须是两个枚举值之一，否则按非法输入拒绝。`options[] = {id, label, kind, risk_hint, cost, effects[]}`；`effects[] = {scope, target, stage, value}`；`escalation=null | {description, expires_weeks, triggered_week, options[], timeout_option_id}`。有来源的 pending 只能属于委员会模式项目，来源伙伴/渠道必须匹配该项目仍有效的委员会成员。`scope=instant` 的即时效果允许 `stage=""`。

| 项 | 状态 | 说明 |
| --- | --- | --- |
| `work_id/event_id/triggered_week/viewed` | `实现` | INV-23；`viewed` 必填且必须布尔 |
| 触发时冻结 `name/cooldown_weeks/once_per_project/options/effects` | `实现` | `resolve_event` 不回查内容目录 |
| `expires_week` / `timeout_option_id` | `实现` | 首次到期执行冻结的轻罚分支，再原地升级；二次到期执行升级快照的硬罚分支并移除事件 |
| `escalated` / `escalation` | `实现` | 最多升级一次；升级后沿用身份与 `triggered_week/viewed`，`escalation.expires_weeks=2`；载荷与选项形状已冻结，见 `EVENT_ESCALATION.md` |
| `episode_id` / `stage` / `item_id` | 不属于当前 pending 根契约 | 当前精确键树不包含这些字段；不得自行扩展 pending |
| `scope`（pending） | `实现` | 裁决三：事件效果作用范围随 pending 冻结；`project` 无人在册时零命中，`company` 作用于公司名册全员，不再回落全体核心。|
| `description` | `实现` | 委员会诉求正文在 pending 中冻结；普通事件可缺省。`source_partner_id` 与 `source_channel` 是委员会诉求的可选成对来源快照；`foreshadow/category/polarity/tier` 尚未进入 pending 快照 |
| 内容目录 `event_catalog_info` | `实现` | 卡片 schema 见 EVENT_CONTENT_PIPELINE §2 |

### 3.9 `Archive`

初始化实测：`{company_result: null, series: [], works: []}`。`archive/works/series/company_result` 均为解析必填；交付结算与中止结算写入 `works`，仅交付结算按 IP 写可选 `series`，关闭路径可生成 `company_result`。每条 WorkRecord 的 `outsourcing_summary` 及其四个子字段也为解析必填，旧存档缺失时明确拒绝。INV-22 已独立断言完整载荷、系列引用、追加顺序和终局统计。

#### 3.9.1 当前冻结的 `WorkRecord`（32 个必填根字段 + 4 个 M4 可选根字段）

| 分组 | 字段 | 约束 |
| --- | --- | --- |
| 身份与企划 | `id, ip_id, offer_id, name, source, genre, scale, mode, investment_percent` | `ip_id` 为非空字符串或 null；source 为 publisher/studio/manga/light_novel/game/original/market（market 为正常生成的企划来源）；scale 为 ova/short/tv/movie；contract 投资比例为 0，committee 为 10..100 的 10 倍数 |
| 时间与结论 | `start_week, end_week, end_reason, status, forced, gate_completion_permille, aborted_week, penalty_paid` | 0..520 且不倒退；end_reason 为 completed/deadline/company_closed/aborted；status 为 DELIVERED/ABORTED；completed 必须 forced=false 且完成度=1000；aborted 必须 status=ABORTED、aborted_week=end_week，非 aborted 的 aborted_week=null；penalty_paid 必须等于 finance_summary.penalty |
| 质量 | `quality, quality_score, rating` | quality 为 `{dims{六维}, mean}`，六维与均值均为 0..105 整数，均值四舍五入；`quality_score=Q_final`，范围 0..105；rating 按 S≥85/A≥75/B≥65/C≥50/D 分档 |
| 商业汇总 | `commercial_revenue, bd_gross, bd_revenue, committee_pool, investor_share, company_received` | 非负整数；由 `channel_breakdown` 精确对账 |
| 财务 | `finance_summary` | 根字段为 contract_received/contract_refund/investment_paid/commercial_share/bd_revenue/success_reward/penalty/costs/total_costs/profit；costs 是允许类目的动态子集 |
| 明细与快照 | `channel_breakdown, episodes, team, outsourcing_summary, rules_status` | channel 窗口不重复；episodes 非空且 id 不重复；team 的 id/name/role 快照 id 不重复；outsourcing_summary 固定 `{contracts,failed,points,spend}` 且 `failed≤contracts`、`spend=costs.outsourcing`；rules_status 当前固定 placeholder |
| M4 商业对账（可选整组） | `commercial_allocations, fixed_prelaunch_cost, fixed_prelaunch_cost_paid, fixed_prelaunch_cost_waived` | 新结算四字段同时出现，旧 Archive 可整体缺省；allocations 按 participant_id 升序，委员会份额合计 10000 bps、金额合计 committee_pool；已付+豁免=名义固定成本 |

**105 分边界已实现**：`quality_score=Q_final∈[0,105]` 与 `quality_factor≤1040` 在 Runtime、Archive 校验、TypeScript exactFields 和浏览器读模型中一致；`CompanyResult.best_work.quality_score` 使用同一标尺，超过 105 拒绝。Archive 展示分按契约截顶 100，内部质量分不截断。

`channel_breakdown[]` 固定包含 `window/potential/quality_factor/heat_factor/reputation_factor/tv_multiplier/agency_fee_permille/gross/net/revenue/company_received/owner`；M4 新结算还同时包含 `channel_fee_permille/channel_fee`，M5 新结算还包含 `series_factor`（续作商业基数，‰），两者在旧 Archive 里可整组缺省。窗口为 domestic_streaming/overseas/merchandise/music/tv/bd_dvd；BD 的 owner=company，其余 owner=committee_pool。`quality_factor=clamp(200+quality_score×8,200,1040)`，即 `quality_score=105` 时允许 1040‰；`series_factor` 缺省视为 1000‰ 中性，存在时等于该作品之前同系列作品的 BD 质量兑现率（`bd_dvd` 渠道 `quality_factor`）加权档位派生值，不使用评级也不使用毛收入，取值 880–1300（校验范围 0–2000）；`revenue=gross`、`0≤net≤gross`、`0≤company_received≤net`，且：

- `Σrevenue = commercial_revenue`，`Σcompany_received = finance_summary.commercial_share`。
- BD 的 `Σgross=bd_gross`、`Σnet=bd_revenue`；非 BD 的 `Σnet=committee_pool`。
- `investor_share = committee_pool - (commercial_share - bd_revenue)`。
- `company_received = commercial_share + success_reward`。
- M4 非 BD 渠道满足 `gross = channel_fee + fixed_cost_share + net`，其中 `fixed_cost_share = gross - channel_fee - net`；全部非 BD 的 fixed_cost_share 合计等于 `min(fixed_prelaunch_cost_paid, Σ(gross-channel_fee))`。外部代理存在时 `channel_fee_permille = agency_fee_permille × 10`，否则读取快照 channel_overhead_bps；BD 的渠道费恒为 0，TV 仅在没有外部代理费时恒为 0，BD 的 `net=gross/2`。
- `commercial_allocations[]` 固定为 `{participant_id,share_bps,amount}`；`Σamount=committee_pool`、`Σshare_bps=10000`，公司 amount 等于 `commercial_share-bd_revenue`，其余 amount 合计等于 investor_share。承制项目为空数组。
- `Σcosts = total_costs`；允许类目为 salary/production/temporary/outsourcing/events/extension/distribution/penalty/development，不要求全部出现。`costs.distribution` 汇总该作品电视服务与 M4 前置成本两类流水；全状态校验另按 `.prelaunch` 流水核对固定成本实付，不把整个 distribution 类目等同于固定成本。
- `profit = contract_received - contract_refund + commercial_share + success_reward - investment_paid - total_costs`。penalty 已计入 costs 时不再重复扣除。C++ 以有符号 int64 安全逐次减法对账，拒绝中间下溢或回绕；TypeScript 以 BigInt 计算中间值，但只接受 JS 安全整数载荷。

`episodes[]` 默认为 `{id, quality}`；依 DEC-Q10-001，当该单集第 2–5 阶段可外包项确有外部交付（`elig > 0 && ext > 0`）时追加可选 `external_coverage_permille`（`R_ext`，0–1000 整数），达 `≥700‰ [M7_TEMP]` 再追加可选 `grade_cap='B'`；未外包单集仍严格为 `{id, quality}`，前端 `isV4EpisodeRecord` 与 INV-22 归档校验一致放行这两个可选键。`team[]` 必填 `{id,name,role}`，并可带完整的 `{employment,abilities,is_supervisor}` 详情，角色枚举与项目岗位快照一致，接受旧七岗位代码以及 DEC-STAFF-006 的八职业身份（作画/演出/脚本/摄影/监督/音乐/声优/美术），id 不重复。`employment` 仅 `core/temporary`，`abilities` 使用七键 `planning/direction/original_art/animation/photography/sound/coordination` 且取值 0–100；`is_supervisor` 表示“曾任或当前担任该项目监督”，因此允许多名历史成员为 true。现行新快照写入七维能力、雇佣形态与监督履历。历史三字段快照/既有兼容解析代码可因保留实现而继续存在，但 DEC-STAFF-012 不承诺旧格式读取，不新增、扩展或专门维护其兼容；缺失历史详情不得反推补齐。完整键树见 `docs/v4-contract-shape.json`，TypeScript 守卫见 `apps/web/src/types/gameV4.ts`，不得用 v3 WorkRecord 代替。

#### 3.9.2 系列写入时机与来源

- 唯一来源链：`OfferSnapshot.ip_id → Project.ip_id → WorkRecord.ip_id → Archive.series`；不按标题猜测续作，不恢复 v3 的线性 `previous_work_id`。
- `Series = {ip_id, title, works[], last_week}`。仅在 completed/deadline/company_closed 交付结算时与 WorkRecord 同次原子提交；aborted 保留 WorkRecord 但不写 Archive.series。
- 首次带 IP 的交付创建系列，`title` 冻结为该作品名，`works=[work_id]`，`last_week=end_week`。
- 后续同 IP 交付只向 `works` 追加并推进 `last_week`，不改标题和既有 WorkRecord；不同 IP 即使同名也各自成系列。
- 系列 ip_id 唯一；works 引用必须存在、IP 一致、按交付周追加且不重复归属；last_week 等于系列最后交付周。无 IP 作品不创建系列。
- 单状态校验不能证明历史前缀从未被改写；命令前后快照回归测试负责证明既有 WorkRecord 与系列标题不变。
- 续作商业基础只读冻结事实：交付结算时按同系列**前缀**（该作品之前的作品引用顺序）取每部前作 `bd_dvd` 渠道的 `quality_factor`（只受质量影响的兑现程度，符合 GAME_RULES「BD 销量独立计算，只受作品质量影响」），按“最近一部权重最大、更早作品权重递减、只取最近三部”加权成档位，再乘入渠道毛收入；题材热度、公司声望、评级与此前的系列系数都不进入积累，避免复利。制作质量、评级、成本与市场疲劳不受影响。首作或无系列作品为 1000‰ 中性，差评只降低派生值不清零积累。档位与权重是 M7_TEMP 候选，正式数值由 #65 IP 标定；旧 Archive 记录不迁移，缺省按 1000‰ 读取。INV-22 对存在该字段的记录精确重算并要求整组一致。
- 工作台“委员会与 Archive”按 `Archive.series` 顺序提供只读系列谱系，展示冻结标题、IP、作品引用、结束周、评级、质量、公司商业所得、项目归因利润与 `last_week`；不新增命令或状态字段，不按标题推断续作，也不在只读投影里重算继承系数。

#### 3.9.3 `CompanyResult` 与 v3 隔离

v4 `CompanyResult` 固定 15 个根字段：`reason/weeks/final_funds/net_cash_change/total_projects/best_work_id/rating/overall/commercial/reputation/team/best_work/evaluations/highlights/negatives`。reason 为 time_limit/bankrupt/voluntary；time_limit 的 weeks 必须为 520。bankrupt 的 final_funds 允许为负，其余原因必须非负。`archive.company_result` 非空时公司必须为 ended；ended 尚未调用 finalize_company 时允许为空。v3 的七字段结果与 renowned/stable/small/failed 评级只保留在 `gameV3.ts`。

| 分组 | 固定字段 | 语义与约束 |
| --- | --- | --- |
| 终局身份 | `reason, weeks, final_funds, net_cash_change, total_projects` | 现金变化等于最终资金减期初资金；作品数等于 Archive.works 长度 |
| 旧质量评级 | `rating` | 全部 Archive 作品平均质量的 S/A/B/C/D；空归档为 D，不是公司综合结局 |
| 综合评价 | `overall` | `score/max_score/quality/finance/influence/team/base_ending/achievement_promotions/ending/evaluation_model`；满分 70，模型固定 `m5_company_v1 / candidate` |
| 商业累计 | `commercial` | `completed_projects/unfinished_projects/gross_revenue/company_revenue/project_profit`；正常完成指 `end_reason≠aborted && !forced`，两类项目数之和等于总作品数 |
| 声望 | `reputation` | 终局公司声望快照 |
| 团队 | `team` | `core_staff_count/temporary_staff_count/average_ability/current_experience/revealed_potential_dimensions/maxed_dimensions/core_members`；聚合值由核心成员精确重算 |
| 核心成员 | `team.core_members[]` | `id/name/role/abilities/experience/revealed_potential/maxed_dimensions/representative_work_id/works`；只覆盖终局仍在册核心员工，works 按 Archive 顺序，代表作为其中质量最高且同分取首条 |
| 最佳作品 | `best_work_id, best_work` | 全部 Archive 中质量最高且同分取首条；`best_work={id,name,rating,quality_score,team}`，team 是交付时快照；无作品时两者均为 null |
| 特殊评价 | `evaluations` | `{code,label,polarity}`；code 唯一，positive/negative 可并存；旧 `highlights/negatives` 保留兼容文案 |

`overall.ending` 是公司综合结局，`rating` 仍只表示作品平均质量，两者不得混用。基础档按 56/48/36/24 分界为 S/A/B/C/D；正常完成作品出现质量 ≥90 的代表作、商业/利润达到期初资金倍率、声望达到 T5 可跨档，破产强制 D。所有权重、门槛和倍率均为 **ASSUMPTION / candidate**，完整公式见数值总清单 §21.1，不代表经济平衡验收。

`team.current_experience` 是核心成员当前升级阈值内经验的总和，不是终身累计经验。终局快照不包含潜力数值，只记录潜力是否揭示与触顶维度，不补猜上限，也不生成离职员工命运；工作台只对已揭示维度显示 MAX，聚合展示也排除未揭示触顶事实。C++ INV-22 从有效状态与 Archive 精确重算整个 `CompanyResult`；TypeScript 在结构校验后重算累计值、分数、评价和员工作品引用，并在 GameState 层比对当前 Company、Finance、Staff 与终局快照。两端共同拒绝未知终局原因、非 520 周的 time_limit、running 携带终局原因、closing/ended 缺少终局原因、非 ended 状态携带 company_result，以及当前员工/公司/资金被篡改而总结未同步更新的存档。

#### 3.9.4 长期商业记录只读投影

`commercial_records(state)` 是独立只读查询，不是 M0 §5 的第 24 条玩家命令，不进入 `V4_METHODS`，不修改 `GameState` 或 Archive。输入必须只有 `state`，核心先执行完整状态校验；非法状态返回 `INVALID_STATE`，额外参数返回 `INVALID_INPUT`，累计溢出原子失败且不返回部分 `records`。running、closing、ended 与空 Archive 均可查询。

返回根固定为 `{as_of_week, records, totals, net_cash_change}`。`records` 严格保持 Archive 顺序，每项固定 14 字段：`work_id/name/mode/start_week/end_week/end_reason/forced/completed/gross_revenue/company_revenue/project_profit/cumulative_gross_revenue/cumulative_company_revenue/cumulative_project_profit`；`totals` 固定 6 字段：`total_projects/completed_projects/unfinished_projects/gross_revenue/company_revenue/project_profit`。

- `gross_revenue = Σ WorkRecord.commercial_revenue`；`company_revenue = Σ finance_summary.commercial_share`，**不得**使用含成功奖励的 `company_received`。
- `project_profit = Σ finance_summary.profit`；正常完成口径与 `CompanyResult.commercial` 相同，即 `end_reason != "aborted" && !forced`。
- 三个 `cumulative_*` 字段是截至该 Archive 条目的精确整数累计；最后一条等于 `totals`，空档全部为 0。累计使用 C++ checked add，任一级 int64 溢出即整次拒绝。
- `net_cash_change = finance.balance - finance.opening_funds`，只是全周期公司现金指标，不虚构逐作品现金余额。Archive 仍是项目归因，Finance 仍是唯一现金权威。
- 查询结果与 `finalize_company.result.commercial` 共用同一累计 helper；TypeScript 严格校验根字段、逐作品字段、完成分类、唯一作品 id、累计链、总数和最终对账。工作台在委员会与 Archive 区展示时间线，不产生玩家命令。

#### 3.9.5 下周安排只读预览

`preview_next_week(state)` 是独立只读查询，不是 M0 §5 玩家命令，不进入 `V4_METHODS`，不修改 `GameState`、不消耗随机数。输入必须只有 `state`；非法状态返回 `INVALID_STATE`，额外参数返回 `INVALID_INPUT`。

返回根固定为 `{week, next_week, basis, cash, staff_fatigue, works}`；`cash` 固定 6 字段 `balance/due_next_week/sufficient/shortfall/runway_band/drivers`，`drivers[]` 固定 2 字段 `category/share`（`category` 取 `salary/temporary/operations/production/overtime/polish`，`share` 取 `dominant/notable`，按金额降序、同额按类目名排序、最多 3 条）；`works[]` 固定 12 字段 `work_id/title/overtime/auto_flow/polish/item_locks/releasable/supervisor_switch/team_capacity_permille/synergy_permille/outsourcing/assignments`，`item_locks[]` 固定 3 字段 `staff_id/item_id/item_key`（无指派时为空数组），`releasable[]` 固定 3 字段 `staff_id/staff_name/reason`（本周排不到任何投入的核心员工名单，§11.1 第 3 档的「本职已完结，可申请撤回」；在任监督不进该名单），`assignments[]` 固定 14 字段 `staff_id/staff_name/item_id/item_key/episode_id/episode_index/stage/ability/points/reason/locked/polish/polish_preview/priority`，`polish_preview` 为对象或 `null`，对象固定 5 字段 `eligibility_permille/points/recovery_milli/uplift_milli/recovered`，`outsourcing` 固定 5 字段 `strategy/remaining_weeks/staffed/gap_total/items`，`outsourcing.items[]` 固定 11 字段 `item_id/item_key/episode_id/episode_index/stage/ability/remaining/inhouse_points/committed_per_week/demand_per_week/gap`。

- 分派口径与周结算阶段 5 完全同源：`team_capacity_permille(supervisor_switch)`、加班 `×1.3`、`kernel::order_candidates` 排序、`kernel::allocate` 分配；不另写预测公式。
- `reason` 只解释既有分派结果：人工指派 / 继续本职 / 跨集同岗 / 同阶段补位 / 下游协力 / 回补上游 / 转入本项目 / 首次投入 / 补位 / 专项打磨；`priority` 取定向目标 / 未达门槛 / 阶段推进。
- `auto_flow` 与 `item_locks` 只回显项目计划态（§11.2 玩家覆盖权），不是新的预测公式：`auto_flow=true` 时指派锁只把该工作项提到这名员工候选序列最前，溢出产能仍按默认顺序投放；`auto_flow=false` 时只投被指派的工作项，未指派员工本周不产出但工资照结。`locked=true` 标记该行来自玩家指派；被指派项已完工或尚不可分配时该员工本周不出现在 `assignments[]`。
- `polish` 与 `polish_preview` 回显 §10.3 的打磨安排（M0 §14.22），同样不另写预测公式：预估在状态副本上调用与结算同一份 `kernel::apply_polish`。`polish=true` 的行表示本周剩余产能投入已完结工作项，`points` 是额外工时点数（不计入完成度），`polish_preview.recovery_milli` / `uplift_milli` 分别是"补回主责基准线"与"基准线以上拔高"的千分之一分预估；资格不足时 `polish_preview` 为 `null`。`recovered` 表示本周结束时该项是否已补齐到打磨者基准线。开启打磨且员工本周有打磨安排时，他不再出现在 `releasable[]`，`request_release` 也会按 §11.3「有有效打磨安排」拒绝撤回。
- `synergy_permille` 是由 Archive 共同交付履历派生的团队默契（每部 +50‰、上限 200‰，`[M7_TEMP]`），只降低接手磨合损失，不写入存档。
- `outsourcing` 复用周结算阶段 5.5 的同一份缺口口径（`compute_outsourcing_needs`）：需求 `pace = ceil(剩余量 / 剩余生产周)`、`aggressive ×2`、缺口 `= pace × 倍率 − 预计社内投入 − 已签合同周覆盖`，并按同工作项未交付量封顶。`inhouse_points` 与 `apply_production` 同口径（接手磨合扣减 + 剩余量封顶），但不计入已签合同下周的随机交付（延误/返工），因此缺口可能偏保守。
- `strategy` 为 `none` 或 `staffed=false` 时核心不会自动外购，`items` 必须为空数组、`gap_total=0`，界面不得用缺口暗示会签约。`gap` 是「本策略下计划外购量」，不是承诺；实际签约还受现金与供应商剩余产能限制。
- `cash` 是 #170 D-2 的只读现金续航投影，与 `advance_week` 阶段 2 的刚性支出预检同源（`compute_rigid_weekly_costs` + `DEC-FIN-003` 口径），不另写预测公式：`due_next_week` 为下周刚性支出合计，`shortfall = max(0, due_next_week − balance)`，`sufficient` 等价于 `shortfall == 0`；`runway_band` 取 `no_burn/under_one/one_to_three/three_to_eight/over_eight` 五档，只用于界面分级（「够不够、大概撑多久」），不承诺逐项现金流预测。`drivers` 只给支出占比不低于 200‰ 的类目（≥500‰ 记 `dominant`，其余记 `notable`），用于回答「压力主要来自哪」。界面不得展示内部千分比阈值或逐项换算公式。
- `staff_fatigue[]` 固定 10 字段 `staff_id/staff_name/fatigue/fatigue_delta_min/fatigue_delta_max/fatigue_after_min/fatigue_after_max/status/forced_rest_weeks/forced_rest_weeks_next`，覆盖 M0 §14.7 要求的预计疲劳变化区间。当前结算确定性，故 `min=max`；`status` 取 `idle/work/forced_rest`。`forced_rest_weeks_next` 为下周开局后的预计剩余休养周数：休养员工按周末阶段 7 减 1，常规周保持 0，仅本周加班叠加后达到阈值的员工给出 K。预览只投影，不写入状态。
- `basis` 固定提示这是预测值；界面必须同时展示「实际以周结算为准」。终局或已结束公司没有在制项目，`works` 为空数组。

### 3.10 `Supplier` / `OutsourceContract` / `Partner` / `Committee` / `MarketState`

`initialize_game` 实测输出：`suppliers` 含东云作画/三河作画/白鲸中割/音匠 Studio/剪辑工房/御影动画六家供应商，其中前四家开局可用，剪辑工房第 8 周、御影动画第 16 周解锁；`contracts=[]`、`committees=[]`、`market` 含 4 个初始槽位与四类热度、`partners` 含 `content/partners/` 目录的六家合作方（电视台/配信/出版开局 `known`，音乐/周边/海外为 `unavailable`，随公司声望门槛解锁）。

| 聚合 | 契约形状 | 代码 | 缺口影响 |
| --- | --- | --- | --- |
| `Supplier` | DA §7.4 + M0 §3 | `Json` 强形状校验 | 9 字段精确载荷、专业枚举/唯一性、数值边界与全局 id 已校验；`initialize` 初始化 6 家基础目录（4 家开局、剪辑工房第 8 周、御影动画第 16 周解锁），数值为 `[PLACEHOLDER]` |
| `OutsourceContract` | DA §7.4 | `Json` 强形状校验 | 15 字段精确载荷、供应商/项目/工作项/单集/能力引用、费用与生命周期已校验；INV-19/20 已断言；签约、全额预付、周交付、可靠性延误/返工、截止失败与容量释放已实现；供应商质量通过 `external_quality_milli_sum/external_min_quality` 贡献工作项质量 |
| `Partner` / `Committee` | DA §7.4 + M0 §3 | `Json` 强形状校验 | Partner 8 字段、history 4 字段、Committee 6 字段与成员 2 个必填字段已精确校验；新成员全体必带 share_bps，旧成员可整体缺省，份额形状须与 Project/Archive 商业输入版本一致；INV-13 已断言份额合计、渠道归属、项目双向引用、active/closed 生命周期与 Archive 一致性 |
| `MarketState` | M0 §3 / DEC-MARKET-001；固定 4 个企划槽 | **槽位/生命周期/周补充/热度/合作方候选/竞品挤压已实现** | 初始目录与热度内容仍为 fixture（#59 标定）；自定/提案槽生命周期透传；`competitors`/`last_competition_round` 自 issue #6 A/R1 起写入 |

`suppliers` / `contracts` / `partners` / `committees` 根数组是解析必填项；四类元素分别精确包含 9 / 15 / 8 / 6 个字段，未知字段与缺失字段均拒绝。active 合同必须指向 producing 项目。项目结清时合同实体仍随项目删除，但必须以 `archive.works[].outsourcing_summary{contracts,failed,points,spend}` 快照保留外包履历；逐份合同的归档形状仍未定。规范化哈希按 id 排序 suppliers / contracts / partners / committees，并按集合语义排序 specialties、Partner.channels 与 Committee.members，因此目录遍历顺序不改变状态哈希。

**Vendor 运行时现状（2026-11-27）**：`sign_outsourcing` 原子完成解锁/专业/依赖/工作项余量/公司共享产能/现金预检、合同创建与 `outsourcing` 全额预付流水。`weekly_cap` 按供应商总池、speed 与 normal/emergency 倍率冻结；active 合同按供应商汇总占用产能，同一工作项按剩余需求比例、weekly_cap 与最大余数法分配，封顶后余量在未封顶合同间重分配。每周按合同 id 稳定顺序产出 normal/delay/rework，返工倒扣已交付量；完成或到 `due_week` 转终态并释放预留。`due_week=min(project.deadline_week,520)`，避免公司硬终局之后产生非法合同。周回执 `report.outsourcing[]` 固定为 `{id,contract_id,item_id,result,kind,points,weekly_cap,work_done,status}`。

**整集协力打包（`DEC-Q10-001`，2026-12-04；2026-12-11 多家协作澄清）**：新增 M0 命令面**向后兼容增量** `package_episode({state, work_id, episode_id, supplier_id?, supplier_ids?}) -> {state, contracts, episode_id, item_count, fee_total}`（已实现，进入 `V4_METHODS`/WASM 绑定，但非 §5 编号玩家命令，登记于 §14.5）。在副本上复用 `sign_outsource_internal` 逐项签约单集第 2–5 阶段可外包非门槛项，全成功才提交、任一失败零副作用；打包单价＝逐项 normal 的 1200‰；批内依赖同批并行、批外依赖须已交付。2026-12-11 澄清：整集可由多家供应商协作，`supplier_ids` 为可选非空字符串数组、与 `supplier_id` 互斥且二选一；引擎按工种顺序选第一家覆盖的供应商，每家 `capacity_per_week ≥ 40`、组合覆盖全部所需工种即可，任一项无人承接整批拒绝。原 `supplier_id` 单商路径与错误码不变。合同/账本/`report.outsourcing` 形状与 `sign_outsourcing` 完全一致，不新增状态字段或错误码。单集"封顶 B"的 Archive 标注（可选 `external_coverage_permille` / `grade_cap`）已随 #230 落地，口径见 §3.2 的 `episodes[]` 行（阈值 700‰ 为 `[M7_TEMP]`）；经济质量上限仍由既有逐工作项 `Q_ext_cap` 提供，协同损耗幅度继续留给 M7 标定。

**Partnership 运行时现状（M4 批次）**：`Partner.history[]` 固定为 `{week, work_id, delta, reason}`，只能引用已归档作品且 `week` 必须等于对应 WorkRecord 的 `end_week`；`Committee.members[]` 固定为 `{partner_id, channel, share_bps?}`，成员与渠道均不得重复，渠道必须属于该伙伴，`bd_dvd` 不挂成员。新委员会成员全部携带 `share_bps`（0..10000），外部份额与公司 `investment.percent×100` 合计 10000；旧委员会仅允许全体成员同时缺省该字段，继续公司/委员会聚合两份额，不允许部分成员携带。active Committee 必须与同一 `mode=committee` 项目双向引用，项目可处于 `producing` 或 `delivering`（公司关闭后等待结清），且 `formed_week=opened_week`；closed Committee 不得继续引用活动项目，其 `formed_week/closed_week` 必须与对应 Archive WorkRecord 的 `start_week/end_week` 一致。以上均纳入 INV-13；单状态校验不能证明 history 历史前缀从未被改写，追加顺序由命令前后快照测试约束。

**伙伴目录与声望门槛（issue #6 B/R1，2026-12-03）**：名册从代码常量迁到内容层 `content/partners/*.json`，由 `scripts/build-partner-catalog.mjs` 打包成 `partner_catalog_generated.cpp`（WASM 无文件系统，沿用事件/蓝图目录同一构建路径）。目录额外字段 `schema_version/catalog_order/unlock/note` 只在构建期使用，**不进入** `state.partners`；运行时逐条只投影 M0 §3 的 8 个权威字段，`history` 恒为 `[]`，顺序按 `catalog_order`（前三家保持历史位置，哈希与既有断言不受影响）。`unlock.min_company_reputation` 是 `unavailable` 伙伴的解锁门槛（音乐 105 / 周边 115 / 海外 130，`[M7_TEMP]`）：`advance_week` 阶段 7 在市场步之前把门槛已达的伙伴翻为 `known`，**不新增命令、状态字段与错误码**，可合作性仍由 `start_work` 既有的 `MODE_NOT_ALLOWED` 守卫判定；`create_custom_offer`/外部提案的 `committee_candidates` 因按 `status=="known"` 过滤而自动增长。门槛以公司声望为轴（而非 relationship）的原因见 §8：`relationship` 在事件效果与交付沉淀两处都 clamp 到 0..100（M0:577 的事件 `relationship` 效果也要求带来源伙伴），封顶 100 以下无法排出"成长后才可选"的梯队，且交付沉淀只发给已在该项目委员会里的伙伴——未解锁伙伴进不了委员会，以关系分为门槛会自锁。

**市场竞争挤压（issue #6 A/R1，2026-12-03）**：`weekly_market_step` 在补满空槽之后注入竞品。竞品名册是 `market.competitors`（最多 2 项，每项 `{id, name, focus_genre, pressure_permille}`），由坐标 `(seed, week, stream=market, purpose=hash('offer_gen'), index=market_cap*16+seat*4+field)` 派生——索引落在企划槽位域之外，因此不新增 purpose 也不与企划坐标冲突，符合 DA §891 的"由 seed 派生"。挤压**只抬高同赛道未锁定企划的 `min_reputation`**（`ceil(pressure_permille/100)`＝2..5 点，封顶 120），预算/工期/工作量/定金一律不动；把"已可承接"压成"暂不可承接"前先复核 DEC-MARKET-001 的两槽下限，守不住就跳过该次挤压。本轮无竞品时 `competitors` 与 `last_competition_round` 沿用上一轮（不清空），有竞品时 `last_competition_round=week`。DA §2.3 H1 的"30 家竞争公司"规模与竞品 bidding/分账对抗不在本批范围，属后续 M7 标定与扩展。


### 3.11 未冻结的形状

`WorkRecord` 基础载荷为 32 个必填根字段（§3.9 的 31 字段 + `outsourcing_summary`）；M4 新结算再成组追加 4 个可选根字段，形成 36 字段形态。旧 Archive 可保持 32 字段，四字段只允许整体存在或整体缺省。`episode_count/occurrence_issues/commercial_rank/episode_summary/committee_snapshot/major_events` 等未来扩展字段尚未实现，不得提前写入当前载荷。`Facility` 仍按 D-07/D-10 跟踪；`temporary_contract{work_id,start_week,end_week}` 已由命令 8 与 INV-10 冻结并实现，`end_week` 跟随项目 `deadline_week` 且延期时同步。`Project.investment{percent,total,paid}`、`Project.extension`、`Project.delivery` 已由当前命令写入并实际使用，但其完整长期契约仍随对应批次收敛，不再标记为“命令未实现”。

### 3.12 Q3/Q4 契约与临时候选来源

**Recruitment（M0 §14.13.1，核心池与来源拆分已实现）与 `temporary_candidates`（独立供给已实现）**，内容候选随议题 #234 接入：

```text
PoolCandidate =
  | { staff: Staff, expires_week: uint | null, origin: "regular" | "scout" }
  | { staff: Staff, expires_week: null,         origin: "temporary" }
  | { staff: Staff, expires_week: uint,         origin: "content" }   // 人物卡，窗口必填

Recruitment {
  pool: PoolCandidate[]               // 仅 regular/scout 核心候选
  free_pool: PoolCandidate[]          // 仅 regular 回池核心候选
  content_candidates: PoolCandidate[] // 仅 content 人物卡候选，缺省 []
  pity: { since_sr: uint, since_ssr: uint }
  last_scout_week: uint | null
}
GameState.temporary_candidates: PoolCandidate[] // 仅 temporary，0..1 项
```

- `pool`、`free_pool`、`pity`、`last_scout_week` 均为解析必填；旧 v4 存档缺少 `free_pool` 或其候选包装字段时必须明确返回 `INVALID_INPUT`，不得静默视为空池。新增根 `temporary_candidates` 是必填字段，但旧 v4 缺字段时只按 M0 §8.3 做一次来源迁移，不适用普通补空数组。
- 旧 v4 迁移必须在严格根校验前执行：从 `recruitment.pool` 取出 `origin="temporary"` 或 `staff.employment="temporary"` 的全部候选，移入根数组并从池移除；迁入项保留原字段并须满足 `{staff,expires_week:null,origin:"temporary"}` 且 `staff.employment="temporary"`，不得改写字段掩盖非法旧档、截断或丢弃，迁移后超过 1 项即拒绝。根字段已存在的新存档若核心池含临时候选、根数组含核心候选或形状不合法，按 `INVALID_STATE` 拒绝。
- 两类池候选都不是公司员工，不参与周结算、不计薪；hire 解包后 `expires_week/origin` 不得残留在 Staff。候选 id 仍走 INV-02 全局唯一集合。
- 内容候选（议题 #234）：`content/staff/*.json` 中 `contract_injection_ready=true` 且 `pending_fields` 为空的卡经构建期目录进入运行时；`origin="content"`、`employment="core"`、`expires_week` 必填（窗口 3 周 `[M7_TEMP]`），同屏上限 2 项 `[M7_TEMP]`。它们在 `initialize_game` 与 `advance_week` 阶段 7 按坐标 `draw(seed, week, "staff/recruit_content", slot)` 从「未在候选表、未在名册」的卡中抽取补位，不占常规槽、不参与轮换、不推进保底。候选 id 用卡内 `staff.id`；卡上 `weekly_salary/signing_fee` 直接生效（`M7_TEMP`），卡内 `employment` 仅作提案、统一投影为 core。`staff_lu_zhaoran` 等未就绪卡没有进入目录的路径；旧存档缺 `content_candidates` 按空数组读取。
- 常规招聘池每周部分轮换（周结算固定步骤，先清理到期窗口再替换部分常规核心槽）；scout 候选不参与常规轮换，只按各自窗口到期。Scout 每周至多一次（`last_scout_week ≠ week`）；核心候选 `expires_week` 是首个不可签约周，regular 候选为 `null`。临时候选恒为 `expires_week=null`。
- DEC-MARKET-001/#59 已确认招聘市场固定 4 个核心候选人展示槽，与企划市场完全独立；当前运行时仍使用 6 个常规槽，pool 内不再保留临时卡。四槽只允许 regular/scout，供给权重和冷却参数仍由 #58/#59/M7 标定，不得把当前槽位数写成最终平衡值。
- 核心生成逻辑与随机坐标逐位镜像 `scripts/lib/recruit-oracle.mjs`（规则样本）；池容量、轮换数、窗口周数、概率与费用全部 `[PLACEHOLDER]`，由 #59/#58 标定。职业→主能力映射沿用 DEC-STAFF-006 提案（DISC-11 细化前不改）。
- 2026-11-27 招聘市场设计归档要求通用随机简历按声望 Tier 生成，周薪由同能力全职工资公式乘 1.20 得出；常备池仍用稀有度/保底生成与 `salary_base + primary × salary_per_primary`（#99 `[PLACEHOLDER]`）。临时候选改由根 `temporary_candidates` 独立生成和展示，不占核心槽、不参与常规轮换，按声望 Tier 定能力档并乘 1.20 计薪。来源边界已由 zm 裁决 7238468997 收口；运行时、契约形状、迁移校验与对应回归已在本次实现中同步。
- 员工报酬统一 `signing_fee + weekly_salary`，不再使用 `project_fee`；核心签约费走 Finance `salary` 流水（`w{week}.salary.{staff_id}.signing`），临时签约费与周薪走 `temporary`，scout 费用走 `operations`（`w{week}.operations.scout`），见 §3.7。
- `dismiss_staff` 历史贡献者解雇语义已按 2026-11-27 负责人裁决收口：INV-12 的 contributors 是历史事实引用，不要求员工仍在当前 Staff 名册；允许满足命令 7 其他守卫的历史参与者解雇，历史 contributors 与既有 Archive 团队快照保持不变。对应 validator 与命令回归已随本次实现完成。
- `hire_core` 接受 `recruitment.pool` 中 `origin="regular"|"scout"` 或 `recruitment.content_candidates` 中 `origin="content"`、`employment=core` 且 `temporary_contract=null` 的候选；scout/content 候选在 `week >= expires_week` 后即使仍留在输入状态中也返回 `NOT_FOUND`，不得签约。
- `recruitment.free_pool[]` 是核心自由人才池：被轮换换下的常规候选进池冷却（条目 `expires_week` 表示冷却结束周），冷却结束后优先以同一身份重返展示槽，池里没有可用者才生成新人；上限 8 条，超出丢最旧。展示槽 6、每周轮换 2、冷却 2 周均为 `[PLACEHOLDER]`。
- **临时候选生命周期（zm 裁决 7238468997）**：`initialize_game` 真实生成并展示 1 项；候选在签走前不是名册员工、不建立临时合同，命令 8 签约时首次写入三字段合同。`hire_temporary` 只从根数组取得并移除候选项，签走后允许 `[]`；每次 `advance_week` 在下一周开局刷新 1 项并替换旧候选，签空时同样补 1 项。能力档（42–52 / 56–65 / 66–74）、单主能力生成、周薪 `(20,000 + 主能力×300)×120%`、两周薪资签约费、合同与弹性工位规则不变；相关数值仍是 `[M7_TEMP]`，不冻结。
- **首版验收（本地真实 WASM 已覆盖，CI 待执行）**：从真实初始化状态验证 `start_work` 后首次 `hire_temporary` 使用根数组真实 id 成功；签空并推进一周后，在项目仍 `producing` 时用新候选 id 再次招聘成功，测试状态须满足既有现金与弹性工位守卫，不得放宽容量。仅注入候选、复用 pool id 或只验证合同/计薪链路不算通过。

**Offer 生命周期（M0 §14.13.2，市场槽已实现）**：

```text
Offer 新增：expires_week, locked_until, lock_used, deposit_paid, offer_source_type, deposit_basis, deposit_rate_permille, deposit_amount
Offer 矩阵字段：tier, matrix_cell, blueprint_id, episode_count, workload_scale_permille, total_work, non_outsourceable_work
```

> **2026-11-27 规则收口：** DEC-MARKET-001 与 #59 评论 7207555137 已撤销“3 个企划槽＋1 个短期外援槽”及 cap10 旧提案。企划市场固定 4 槽、初始生成 4 个、每周只补空槽；至少 2 个企划可立即承接，未过期与锁定企划保留。招聘市场另有固定 4 个候选人展示槽，两套槽位独立。

- 企划市场固定 4 槽，初始生成 4 个；同一企划 id 终身唯一（坐标 id 含 week+index，正常生成不重复）；终身锁定历史由 Finance 追加流水兜底，删除槽位后重新插入同 id 不得复位或再次收费。
- `lock_offer(offer_id)` 是命令 23（已实现）；第 W 周成功锁定后覆盖 W/W+1，W+2 开局失效。守卫：running ∧ pending 空 ∧ 市场槽存在且未过期 ∧ `lock_used=false` ∧ Finance 无该 id 的锁定历史 ∧ 现金 ≥ 定金；回执 `{state, offer_id, deposit_paid}`。
- 同一企划终身只能锁定一次；到期释放槽位、定金不退，Finance 定金流水保留，`lock_used` 保持 true。历史识别同时检查定金 ID 标记与 `production/counterparty/memo` 语义，单独改写流水 ID 不得绕过。
- 普通企划定金 5%、IP 上门企划 10%；DEC-PROD-006 的 TV-小按 5.5% 分档。`deposit_rate_permille` 与 `deposit_amount` 在 Offer 生成时冻结，后续预算、档位或来源字段被改写时不追溯重算已支付定金；缺快照的旧 fixture 才按 `deposit_basis` 与来源规则推导。`offer_source_type` 与 `deposit_basis` 必须随 Offer 快照保存。
- `lock_used=true` 的企划必须唯一对应规范 Finance 定金流水 `w{week}.production.{offer_id}.deposit`：`week/work_id/category/amount/counterparty/memo` 与 `locked_until=week+2`、`deposit_paid` 全部对账；缺失、重复或篡改均判 `INVALID_STATE`。
- 正式签约时定金 100% 抵扣（仅市场槽且锁定期内 `week < locked_until`）：抵扣额从已对账的 Finance 定金流水推导，不直接信任 `deposit_paid` 快照；`start_work` 现金守卫与 `investment_paid` 流水按 `应付款 − min(已对账定金, 应付款)` 计算。Finance 保留 `investment_paid/contract_received` 两笔账，不重复记录定金。
- 周结算阶段 7 先执行下一周开场的招聘/市场步（释放到期锁定 → 自然过期，锁定期内受保护 → 补满全部空槽），再进入阶段 8 抽取事件；存活企划逐字段不变，不是清空重抽。补位时优先保证至少 2 个企划的 `min_reputation` 不高于公司声望。生成坐标 `draw(seed, week, market/offer_gen, index*16+k)` 逐位镜像 `scripts/lib/market-oracle.mjs`；有效期分布仍为 `[PLACEHOLDER]`（#59/M7）。
- **矩阵驱动生成（DEC-PROD-006 + DEC-MARKET-003，#6 已实现）**：补位生成器先按 `MATRIX_CELLS`（十二格已注册蓝图：OVA-小/中/大、短篇-小/中/大、TV-小=`tv_standard`、TV-中=`tv_medium`、TV-大=`tv_large`、电影小/中/大）等概率抽一格作为 `[M7_TEMP]` 权重基线，再施加坐标微扰：工作量 ±8%（`workload_scale_permille ∈ [920,1080]`，步长 10‰）、制作费 ±10%（万元取整）、工期 ±2 周。写入市场前两道硬过滤：①产能可达——`不可外包总量 ≤ 工期 × 阶段参考满载产能 × 90%`，参考产能取开局 4 核心工位 92.01 点/周（`content/opening/starting_team.json`）按工位数线性放大，故 TV 格在 4 工位阶段不可能进入随机市场；②保底利润——制作费不低于 `(不可外包 × 3,000 円 + 可外包 × 4,600 円) ÷ 80% 毛利` 的万元向上取整。矩阵格候选按不可外包总量升序回退，越界时先降工作量再退到更小格，保证小团队阶段总能产出可行企划。`tier/matrix_cell/blueprint_id/episode_count/total_work/non_outsourceable_work` 随 Offer 落盘，C++ `generate_offer` 与 `scripts/lib/market-oracle.mjs` 逐位一致。
- **IP 上门（DEC-MARKET-002/§14.13.2）**：随机补位以 15% `[M7_TEMP]` 坐标概率生成 `offer_source_type="ip_visit"` 的企划，占用普通市场槽并按 10% 档冻结定金；矩阵格分档（OVA 5%、短篇 6–7%、TV-小 5.5%、TV-中 10%、TV-大 12%、电影 15%）优先于旧的统一 5%。
- 现行边界（缺口登记 #6）：初始 4 槽沿用 M1 fixture 目录（内容与到期窗口待 #59 标定，`expires_week=3` 为 PLACEHOLDER）；热度仍为静态 fixture，坐标热度生成随内容标定迁移；承制模式无应付投资额，按冻结公式抵扣为 0，定金是否随 `contract_received` 返还待裁决；自定/提案槽生命周期字段透传不强制，`lock_offer` 仅作用于市场槽；TV-大与剧场版小/中/大均已注册为正式矩阵格，剧场版以唯一特殊单集承载整片。原创草稿与外部提案的 `scale="movie"` 映射到 `movie_medium` 单集整片基准；市场 Offer 则按小/中/大矩阵格选择。
- **员工原创提案槽（裁决二，2026-12-04）**：`market.staff_proposal` 是 `market` 下的可选键，形状为 `null | {id, card_id, name, source:"original", scale, genre, logline, proposed_by, proposed_week, expires_week}`，与 #146 的外部提案槽 `market.proposal` 并列、互不堆叠；`advance_week` 阶段 7 先清过期再按坐标（`stream=market`、`purpose=hash("staff_proposal")`、子坐标 0=节奏门/1=卡片/2=提案人）确定性补位，节奏 `1/3` 与窗口 4 周为 `[M7_TEMP]`（归 #59/M7）。采纳写进既有的 `market.custom_offer`，并只在员工来源上追加可选键 `proposed_by`（提案人 id 快照，采纳后不随解雇回查）。改编与其他商业合作一律走市场 Offer，不进本通道；卡片来源目录见 `scripts/build-project-catalog.mjs`。
- 自然企划（M3 修复，2026-11-27）：周补位生成器现提供六个合法 `channel_potentials`，比例沿用原创草稿占位基线 2000/1200/1000/500/500/400‰（国内配信/海外/周边/音乐/电视/BD），`channels_baseline=["bd_dvd"]`，`allowed_modes=["contract","committee"]`，候选合作方为 `partner_tv/partner_stream/partner_pub`；C++ 与 `scripts/lib/market-oracle.mjs` 坐标逐位一致。自然 `source=market` 企划可经正常命令完成 BD 收入与 Archive，但这些比例、有效期和热度仍是占位内容，不代表经济平衡已验收。

---

## 4. 命令矩阵

M0 §5 冻结 **32 条命令**。核心实际导出 **42 个绑定入口**：32 个 §5 命令均已接入、3 个测试/内部别名、6 个状态/内容工具（含 `commercial_records`、`preview_next_week` 只读查询与 `validate_state` 存档校验）、1 个 §14.5 命令面向后兼容增量 `package_episode`（非 §5 编号玩家命令）。临时员工由 §3.12 的根 `state.temporary_candidates` 提供正常候选来源，不再使用 pool 内固定用工卡。文档命令数与实现覆盖度必须分开，不能继续使用旧的 22/23 条基线；只读查询与存档校验不得计入 §5 玩家命令面。

| # | 命令 | 入口 | 输入（实测必填） | 主要错误码（实测） | 回执（实测） | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `initialize_game(seed)` | ✅ | `seed`（非负整数） | `INVALID_INPUT` | `{state}` | `实现` |
| 2 | `start_work(offer_id, mode, percent, committee_partner_ids)` | ✅ | `state` + 命令参数 | `NOT_FOUND/INVALID_INPUT/INVALID_PHASE/INVALID_STATE/INSUFFICIENT_FUNDS` | `{state, work_id, committee_id}` | `实现`；锁定期内定金 100% 抵扣已实现（§3.12） |
| 3 | `set_work_plan(work_id, plan)` | ✅ | `state, work_id, plan` | `INVALID_INPUT/NOT_FOUND/INVALID_PHASE` | `{state}` | `实现` |
| 4 | `assign_staff(staff_id, work_id\|null)` | ✅ | `state, staff_id, work_id` | `NOT_FOUND/INVALID_PHASE/INVALID_STATE` | `{state}` | `实现`；监督原子 Swap/Replace |
| 5 | `hire_core(staff_id)` | ✅ | `state, staff_id`（池中或内容候选 id） | `NOT_FOUND/INVALID_PHASE/INSUFFICIENT_FUNDS/CAPACITY_EXCEEDED` | `{state, staff_id}` | `实现`；从 Recruitment 的 pool 或 content_candidates 解包（议题 #234），当周可分配（§14.4）；编制由设施等级派生 |
| 6 | `scout(role?, focus_ability?)` | ✅ | `state`；`role/focus_ability` 至多一个 | `INVALID_INPUT/INVALID_PHASE/INSUFFICIENT_FUNDS` | `{state, added_ids}` | `实现`；每周至多一次；窗口/费用 [PLACEHOLDER] |
| 7 | `dismiss_staff(staff_id)` | ✅ | `state, staff_id` | `NOT_FOUND/INVALID_INPUT/INVALID_PHASE` | `{state}` | `实现`；监督原子替换；历史 contributors 不阻止解雇且保持不变 |
| 8 | `hire_temporary(work_id, candidate_id)` | ✅ | `state, work_id, candidate_id` | `NOT_FOUND/INVALID_INPUT/INVALID_PHASE/INSUFFICIENT_FUNDS/CAPACITY_EXCEEDED/COMPANY_ENDED` | `{state, staff_id, signing_fee, weekly_salary}` | `实现`：候选只取根 `temporary_candidates`；既有入口、三字段合同、公司级弹性工位、Finance `temporary` 类目与延期联动保持不变 |
| 9 | `sign_outsourcing(work_id, item_id, supplier_id, work_total, mode)` | ✅ | `state, work_id, item_id, supplier_id, work_total, mode` | `NOT_FOUND/INVALID_INPUT/INVALID_PHASE/DEPENDENCY_UNMET/CAPACITY_EXCEEDED/INSUFFICIENT_FUNDS/COMPANY_ENDED` | `{state, contract_id, weekly_cap, due_week, fee_total}` | `实现`；建合同、签约费入 `outsourcing` 流水、`weekly_cap` 占供应商共享池、`due_week` 随合同持久化 |
| 10 | `deliver_work(work_id)` | ✅ | `state, work_id` | `NOT_FOUND/INVALID_PHASE/GATE_UNMET/INVALID_STATE` | `{state, report}`；`report.facility_expansion` 仅首作正常直接交付出现 | `实现`；pending 守卫拒绝交付；首作赠送按 §14.9 ASSUMPTION |
| 11 | `abort_work(work_id)` | ✅ | `state, work_id` | `NOT_FOUND/INVALID_PHASE/COMPANY_ENDED/INVALID_STATE` | `{state, report}` | `实现`；50% 违约金/退款、声望重罚、Archive 履历、负余额破产见 §3.9/M0 §14.14 |
| 12 | `create_custom_offer(name, source, scale, style, tier?)` | ✅ | `state` + 命令参数（`tier` 仅剧场版可显式指定 small/medium/large） | `INVALID_INPUT/INVALID_PHASE` | `{state, offer_id, tier, blueprint_id, contract_budget, rules_status}` | `实现`；回执回显落盘的档位与蓝图，供 UI 直接展示矩阵落点 |
| 13 | `adopt_proposal()` | ✅ | `state` | `NOT_FOUND/INVALID_PHASE` | `{state}` | `实现` |
| 14 | `reject_proposal()` | ✅ | `state` | `NOT_FOUND` | `{state}` | `实现` |
| 15 | `buy_tv_service(work_id)` | ✅ | `state, work_id` | `NOT_FOUND/MODE_NOT_ALLOWED/INVALID_PHASE/INSUFFICIENT_FUNDS` | `{state}` | `实现` |
| 16 | `request_extension(work_id)` | ✅ | `state, work_id` | `NOT_FOUND/MODE_NOT_ALLOWED/INVALID_PHASE/INSUFFICIENT_FUNDS` | `{state}` | `实现` |
| 17 | `advance_week()` | ✅ | `state` | `INVALID_PHASE/INVALID_STATE/INTERNAL_ERROR` | `{state, report}` | `实现`；pending 终局与一次事件升级/二次超时均已覆盖 |
| 18 | `resolve_event(work_id, event_id, option_id)` | ✅ | `state, work_id, event_id, option_id` | `NOT_FOUND/INVALID_INPUT/INSUFFICIENT_FUNDS/INVALID_STATE` | `{state, message}` | `实现` |
| 19 | `end_company()` | ✅ | `state` | `INVALID_PHASE/INVALID_STATE` | `{state}` | `实现` |
| 20 | `finalize_delivery(work_id)` | ✅ | `state, work_id` | `NOT_FOUND/INVALID_PHASE/INVALID_STATE` | `{state, report, company_status}` | `实现` |
| 21 | `finalize_company()` | ✅ | `state` | `INVALID_PHASE/INVALID_STATE` | `{state, result}` | `实现` |
| 22 | `view_event(work_id, event_id)` | ✅ | `state, work_id, event_id` | `INVALID_INPUT/NOT_FOUND/COMPANY_ENDED` | `{state, viewed, already_viewed}` | `实现` |
| 23 | `lock_offer(offer_id)` | ✅ | `state, offer_id` | `NOT_FOUND/INVALID_INPUT/INVALID_PHASE/INSUFFICIENT_FUNDS` | `{state, offer_id, deposit_paid}` | `实现`；W/W+1 有效、W+2 开局失效、终身锁定一次、定金不退（§3.12） |
| 24 | `upgrade_facility_expansion()` | ✅ | `state` | `INVALID_INPUT/INVALID_PHASE/COMPANY_ENDED/INSUFFICIENT_FUNDS` | `{state, facility_expansion}` | `实现`；Lv.1..5 付费升级，现金/等级/operations 流水原子提交；新维护费下次周结算起计 |
| 25 | `change_staff_profession(staff_id, profession)` | ✅ | `state, staff_id, profession` | `INVALID_INPUT/INVALID_STATE/INVALID_PHASE/NOT_FOUND/GATE_UNMET` | `{state, staff_id, profession, supervisor_s_centi}` | `实现`；只允许核心员工从作画/脚本/摄影/音乐/声优/美术转为监督，综合 S≥60；演出保留短篇/OVA 特别监督通道；不改变能力、经验、潜力、薪资或项目归属 |
| 26 | `assign_work_item(staff_id, item_id)` | ✅ | `state, staff_id, item_id`（`item_id` 必填，取消传 `null`） | `INVALID_INPUT/NOT_FOUND/INVALID_PHASE/INVALID_STATE` | `{state, work_id, staff_id, item_id, item_key, auto_flow}`；取消分支 `{state, staff_id, item_id: null}` | `实现`；只写 `plan.item_locks`，每名员工同一项目至多一条锁；不改工作量/质量/经验/磨合/资金，提交边界仍是 `advance_week`；跨项目调动、解雇、项目中止与撤回结算清除旧锁（M0 §14.20） |
| 27 | `request_release(staff_id)` | ✅ | `state, staff_id` | `INVALID_INPUT/NOT_FOUND/INVALID_PHASE/INVALID_STATE` | `{state, staff_id, work_id, release_after_week, message}` | `实现`；§11.3 周末撤回，本周仍按原归属结算产能、成长与工资，周结算后进入公司空闲池并记入 `works[].released_staff_ids`；在任监督与本周仍有有效工作（含 §10.3 有效打磨安排）的员工拒绝；同一员工同一作品最多成功一次 |
| 28 | `appoint_supervisor(work_id, staff_id)` | ✅ | `state, work_id, staff_id` | `INVALID_INPUT/NOT_FOUND/INVALID_PHASE/INVALID_STATE` | `{state, work_id, staff_id, previous_supervisor_staff_id, message}` | `实现`；§11.3「先指定合格替补再原子交接」。资格复用 §14.8 开工定岗与 INV-27 的同一份判定（职业通道 + 项目类型×规模 S 门槛，临时员工一律拒绝），候选不得归属其他项目或监督其他在制项目；成功时原子写 `works[].supervisor_staff_id` 与替补的 `staff[].assignment_work_id` 并清除其 `plan.item_locks`，不动资金、进度与质量；旧监督降为普通成员后才可 `request_release`（M0 §14.22） |
| 29 | `review_staff_proposal(action, scale?, style?)` | ✅ | `state, action` + 可选 `scale/style` | `NOT_FOUND/INVALID_INPUT/INVALID_PHASE/COMPANY_ENDED/INTERNAL_ERROR` | adopt/modify：`{state, proposal_id, action, accepted, offer_id, scale, style, contract_budget, proposed_by, rules_status}`；reject：`{state, proposal_id, action, accepted}` | `实现`（裁决二，issue #235）；只处理 `source_type="original"` 的员工原创提案 |
| 30 | `build_facility(facility_type)` | ✅ | `state, facility_type` | `INVALID_INPUT/INVALID_STATE/INVALID_PHASE/COMPANY_ENDED/INSUFFICIENT_FUNDS/NOT_FOUND` | `{state, facility}` | `实现`；六类设施同类限一座，扣建造费后立即占槽，建设期不生效 |
| 31 | `upgrade_facility(facility_type)` | ✅ | `state, facility_type` | `INVALID_INPUT/INVALID_PHASE/COMPANY_ENDED/INSUFFICIENT_FUNDS/NOT_FOUND` | `{state, facility}` | `实现`；Lv.1→2 原子扣费，效果与维护 1.8×，下一周结算起生效 |
| 32 | `expand_office(target_tier)` | ✅ | `state, target_tier` | `INVALID_INPUT/INVALID_PHASE/COMPANY_ENDED/INSUFFICIENT_FUNDS` | `{state, office_tier}` | `实现`；即时扣搬迁费并扩槽，房租增量下一周结算起计提 |

非 §5 命令：`hash_state(state)`（工具）、`validate_state({state})`（只读存档校验工具）、`validate_event_catalog` / `event_catalog_info`（内容工具）、`initialize` / `instantiate_work` / `set_plan`（别名）。

### 4.1 未实现行为的回执

M0 §5 的 32 条命令均已有入口。`NOT_IMPLEMENTED` 不再用于非整除委员会净池分配；该路径已按 M0 §14.14.2 的最大余数法原子结算。当前核心不产生 `NOT_IMPLEMENTED`；事件升级使用 §3.8 的冻结快照，不得伪造升级效果。失败信封不携带 `state`，不清事件、不关闭项目、不伪造处罚或归档。破产/第 520 周携带 pending 时已按稳定顺序执行默认保守分支后进入强制终局。

### 4.2 通用信封

```text
成功: { ...命令专属键, "state": GameState }
失败: { "error": { "code": "<§6 码>", "message": "<中文诊断>" } }
```

- 即时付款命令的 `INSUFFICIENT_FUNDS` 可额外带非负整数 `gap`（M0 §6 与 DEC-CONTRACT-001 已正式登记为唯一允许的可选键，前端 Schema 与 `audit:v4` 两侧都有正反用例）；`advance_week` 的刚性支出预检按 M0 §14.7 直接进入破产终局，缺口在成功回执的 `report.gap`。
- 解码精确消息在命令入口被统一替换为“JSON 或字段类型无效”，定位能力损失登记 F-13。
- `SAVE_CORRUPT/SAVE_VERSION_UNSUPPORTED` 属于存储层，不由 v4 核心产生。

### 4.3 `INSUFFICIENT_FUNDS.gap` 与周预检 `report.gap`

| 键 | 类型 | 语义 |
| --- | --- | --- |
| `error.code` | string | 即时付款命令的 `INSUFFICIENT_FUNDS` |
| `error.message` | string | 中文诊断 |
| `error.gap` | int ≥0 | 当前命令的现金缺口；已实现的立项路径返回该键 |
| `report.mode` | string | 周预检不足时为 `bankrupt` |
| `report.gap` | int ≥0 | 周刚性支出现金缺口；不扣款、不写流水、不推进周数 |

### 4.4 `hash_state`

`{hash: string}`：对 canonicalize 后的状态做确定性哈希，数组顺序无关；不参与规则。

### 4.5 `validate_state`

`{state}`：只读校验工具，不属于 §5 的 32 条玩家命令。先按存档结构严格 `decode_state`，再执行 `validate` 不变量校验；成功返回 `{valid: true}`，结构/类型错误返回 `INVALID_INPUT`，不变量错误返回 `INVALID_STATE`。不修改输入状态，不返回新状态，不推进周次，不产生经营效果。

---

## 5. 回执契约

### 5.1 `advance_week.report`

```text
report {
  week: int
  works[]: { work_id, total_points, items[]{item_id, points, quality_gain}, quality{dims, mean} }
  staff[]: {
    staff_id, produced, fatigue, morale,
    growth: { experience_gain{ability: int}, ability_gain{ability: int}, potential_revealed[ability] }
  }
  settlements[]: { work_id, end_reason, archived, rating, penalty, ... }
  events: { drawn, count, events[]{event_id, work_id}, expired[]{work_id, event_id, option_id, automatic} }
  funds:  { delta, balance, costs{salary, temporary, operations, production} }
  outsourcing[]: { id, contract_id, item_id, result, kind, points, weekly_cap, work_done, status }
}
```

- 破产回执使用 `mode="bankrupt"`、`bankrupt=true`、`skipped=true`、`gap`，`works/staff/settlements` 为空，`funds.delta=0`。
- `works[].items[].points` 是本周工作项净推进，包含社内生产与外包交付；外包返工倒扣时可为负数。`staff[].produced` 仍只统计社内生产，`quality_gain` 记录社内生产引起的质量变化。
- `funds.costs` 固定为 `salary/temporary/operations/production/overtime/polish` 六个键；核心与临时工资分桶，`overtime` 与 `polish` 同走 `production` 账本类目，完整 category 对账边界仍登记 D-13，按 [DEC-FINANCE-003](../decisions/DECISION_LOG.md)（DECISION_LOG §31）长期保留两个口径：`funds.costs.production` 是项目侧本周制作消耗（周制作费 + 加班附加 + 打磨附加），账本 `category=production` 的全量还含公司级企划定金预付款。展示、报表与文档必须注明统计范围，**不得相加，也不得把含定金的账本总额称为项目制作成本**。
- `report.staff[].growth` 是周成长增量快照：`experience_gain` 与 `ability_gain` 只含正增长能力键，内部经验单位为 **0.1 EXP**（`10` = `1.0 EXP`）；`potential_revealed` 只含本周新揭示的能力。临时员工仍返回三键，但增长为空。该回执不持久化，新游戏和读档后前端清空。
- 同一员工本周参与多个工作项时，同一能力取最高经验系数，不重复叠加；监督仅在本项目发生实际正产出、且为核心员工时按主责系数获得 `direction/coordination` 经验。社内或外包任一合同出现正交付即构成实际活动，即使同周返工使项目净增量归零；空挂监督不成长。这是待 M7 标定的模块内假设，不是新增冻结规则。
- `report.settlements[].growth.potential_revealed[]` 在非中止且非强制交付时返回 `{staff_id, potential_revealed[]}`，记录本次完整交付实际核心贡献者（含监督）新揭示的潜力维度；中止与强制交付为空数组。当前每次完整交付按能力数组顺序揭示首个未揭示维度，尚未记录跨作品的 1–2 部计数。
- `report` 不是 DA §9.4 的 `WeekReceipt`；后者是前端派生读模型，边界见 D-14。
- `report.outsourcing[]` 在正常周回执中恒存在，无活动合同时为空数组；每项固定九字段。`result` 为 normal/delay/rework，`kind` 为 normal/delay/rework/delivered/failed，`points` 是合同本周正交付或返工倒扣，`status` 为结算后的合同状态；`id` 与 `contract_id` 同源，`item_id` 标明交付工作项。`report.outsourcing_plan[]` 记录 #147 外包策略当周新签合同（策略/供应商/工作量/费用），与手动签约的 tick 回执分开，不影响 `report` 根字段。
- 交付/结清的 `report.settlements[]` 同时记录 `q_final`（0–105 整数）与 `q_final_milli`（0–105000 千分制精确值，供 oracle 精确对拍）；`bd_gross`（BD/DVD 毛收入）与 `bd_revenue`（公司 50% 所得）同理入账；`commercial_revenue` 为全部开放窗口毛收入，`committee_pool` 为非 BD 净池，`commercial_share + investor_share = committee_pool`。
- `report.settlements[].penalty_waived`（#120 裁决 B1，DEC-FINANCE-002 扩展）：在 `advance_week` 到期周自动结算（`end_reason` 为 `completed` 或 `deadline`）与 `bankrupt` / `time_limit` 终局清算中可能出现，等于名义扣罚与实付扣罚之差，语义为「因本次可支付现金不足而未能收取的部分」，不是规则豁免、不改变名义扣罚金额；玩家主动 `deliver_work` 与主动 `voluntary` 关闭不封顶、该字段恒为 0（现金不足原子拒绝，无回执）。归档 `archive.works[].finance_summary.penalty` 只记实付，与账本一致。
- 外部代理按 DEC-COMM-001 使用 450/400/350‰；当前“同类成功合作”从 Archive 中 `end_reason=completed` 且 `channel_breakdown[]` 对应渠道 `net>0` 的已完成作品派生，不新增持久化计数字段。
- 非整除净池按 M0 §14.14.2 最大余数法分配：新委员会按公司和各外部伙伴的 `share_bps` 先取 floor，再按余数降序补发，并列时按 participant_id 字典序；`commercial_allocations` 持久化逐伙伴结果并严格对账净池。旧委员会继续使用 `company.id/committee_id` 两份额，不猜外部伙伴比例。公司所得再按非 BD 渠道净额权重、净额上限和稳定索引拆分，BD 所得独立保留；逐渠道 `0 ≤ company_received ≤ net`，非 BD 展示拆分之和必须等于 `report.settlements[].commercial_share`。
- `fixed_prelaunch_cost/channel_overhead_bps` 在 `start_work` 成对冻结进 Project.offer；结算时非 BD 毛收入先扣渠道费，再按非 BD 净额权重和上限扣除已付固定成本形成净池。固定成本只产生一条 `distribution` 负流水，现金扣款与池扣除是同一笔成本的两种视角；到期周自动结算与破产/第 520 周终局现金不足时按可支付额记录已付与豁免（DEC-FINANCE-002），池只扣已付部分。`net_received=公司收入+合同退款-固定成本实付-扣罚实付`。取消/中止不进入发行，不产生该成本支出，也不把未发生成本记为已发生费用。

### 5.2 其余命令与只读工具回执

| 命令 | 键 | 备注 |
| --- | --- | --- |
| `view_event` | `state, viewed, already_viewed` | 无 `message` |
| `resolve_event` | `state, message` | 不回显已应用效果 |
| `create_custom_offer` | `state, offer_id, tier, blueprint_id, contract_budget, rules_status` | 只创建草稿；`tier/blueprint_id` 回显矩阵落点 |
| `adopt_proposal` / `reject_proposal` | `state, offer_id` / `state` | 采纳转草稿；拒绝只清提案 |
| `buy_tv_service` | `state, paid, multiplier` | 电视台成员不可重复购买 |
| `request_extension` | `state, deadline_week` | 延期费记 production |
| `hire_temporary` | `state, staff_id, signing_fee, weekly_salary` | 合同截止 `min(project.deadline_week,520)`；候选只来自根 `temporary_candidates`，签走移除包装项 |
| `sign_outsourcing` | `state, contract_id, weekly_cap, due_week, fee_total` | 费用全额预付；截止 `min(project.deadline_week,520)` |
| `end_company` | `state, report` | `report` 含 status/end_reason/closing_projects |
| `initialize_game/set_work_plan/assign_staff` | `state` | 无附加回执 |
| `assign_work_item` | `state, staff_id, item_id`；加锁分支另带 `work_id, item_key, auto_flow` | 取消指派（`item_id: null`）幂等，只回 `state, staff_id, item_id`；只写 `plan.item_locks`，不改工作量与资金（§11.2） |
| `request_release` | `state, staff_id, work_id, release_after_week, message` | 当周只登记，周末结算才清空归属并写 `works[].released_staff_ids`（§11.3）；开启 `plan.polish` 且有有效打磨安排时同样算"本周仍有工作" |
| `appoint_supervisor` | `state, work_id, staff_id, previous_supervisor_staff_id, message` | 只换监督岗与单项目归属并清该替补的 `item_locks`，不改工作量、质量、经验与资金；资格、跨项目与双监督一律 `INVALID_PHASE`，交接失败不写状态（§11.3 / M0 §14.22） |
| `start_work` | `state, work_id, committee_id` | 承制项目 `committee_id=null` |
| `deliver_work` | `state, report`；`report.facility_expansion` 仅首作正常直接交付出现 | 赠送回执固定 `{granted, previous_level, facility_expansion_level, core_staff_capacity, cost, weekly_maintenance, ledger_entry_id}` |
| `upgrade_facility_expansion` | `state, facility_expansion` | `facility_expansion` 字段与首作赠送回执相同；付费时 `granted=false`、`ledger_entry_id` 指向 operations 流水 |
| `build_facility` | `state, facility` | `facility={type, level:1, build_week}`；建设期占槽不生效，不收维护费 |
| `upgrade_facility` | `state, facility` | `facility.level=2`；效果与维护 1.8×，下一周结算起计提 |
| `expand_office` | `state, office_tier` | 搬迁费即时扣款并扩槽；房租增量下一周结算起计提 |
| `finalize_delivery` | `state, report, company_status` | 关闭路径逐项目结清 |
| `finalize_company` | `state, result` | 结局只生成一次 |
| `instantiate_work`（别名） | `state, work_id` | 当前别名入口 |
| `hash_state` | `hash` | §4.4 |
| `commercial_records`（只读查询） | `as_of_week, records, totals, net_cash_change` | §3.9.4；不是玩家命令，不返回 `state` |
| `preview_next_week`（只读查询） | `week, next_week, basis, cash, staff_fatigue, works` | §3.9.5；不是玩家命令，不返回 `state` |
| `validate_state` | `valid` | §4.5；只读内部工具，不是玩家命令 |

### 5.3 原子性与失败后状态

M0 §5 的“工作副本 + 一次提交”在已实现命令上成立：守卫失败不返回 `state`，输入状态逐字段不变。`advance_week` 预检不足按 §14.2/§14.7 回滚并直接破产，不产生部分流水或制作推进；若仍有 pending，则按 `(work_id,event_id)` 顺序执行冻结快照中的默认保守分支并移除后再关闭。自动分支成本按现金封顶，非法配置使整周原子失败且不误删事件。

### 5.4 八阶段与 v4 实现对照

| §14.7 阶段 | 内容 | v4 实现 |
| --- | --- | --- |
| 1 | 计划冻结与快照 | `实现`；失败回到快照 |
| 2 | 刚性支出预检 | `实现`；不足直接破产，pending 按冻结默认分支结清 |
| 3 | 刚性支出扣款 | `实现`；核心/临时员工周薪均走唯一流水 |
| 4 | 项目生产推进 | `实现` |
| 5 | 经验/疲劳/红灯 | 正产出经验、成长回执与潜力揭示已有实现；主辅经验倍率、旁支成长预算及长期曲线仍待 M7 标定；疲劳/士气不参与连续产能与质量乘数；`forced_rest_weeks` 离散状态转换已实现（首版仅加班周触发，阈值与 K 为 M7_TEMP） |
| 6 | 商业窗口与交付收入 | `实现`；含委员会分账与强制交付扣罚 |
| 7 | 延迟状态倒计时 | 限时事件默认分支与一次升级/二次超时 `实现`；升级载荷见 `EVENT_ESCALATION.md` |
| 8 | 随机事件与周数递增 | `实现`；第 520 周 pending 按冻结默认分支结清后关闭 |

---

## 6. 不变式实现对照

M0 §4 共 **30 条**。当前 `validate()` 实际断言 **24 条**：`INV-01/02/03/04/06/07/09/10/11/12/13/16/18/19/20/21/22/23/24/25/27/28/29/30`；部分覆盖另计，未断言条目不因命令入口存在而自动视为完成。

| INV | 断言 | 位置/缺口 |
| --- | --- | --- |
| 01 根字段/版本/取值 | ✅ | 分散校验 |
| 02 id 全局唯一 | ✅ | `claim_id` |
| 03 work_done/deliver_at 边界 | ✅ | |
| 04 deps 无环/不跨项目 | ✅ | |
| 05 无 `status` 派生字段 | ❌ | 无断言 |
| 06 六阶段固定 | ✅ | `kStages` |
| 07 每集门槛项 | ✅ | |
| 08 可交付 ⇔ 门槛项全交付 | ❌ | 派生函数存在，无断言 |
| 09 assignment 合法 | ✅ | |
| 10 同周单归属 / 临时=合同项目 | ✅ | 临时合同三字段、归属项目、结束周上限与 core 空合同已校验；根 `temporary_candidates` 提供独立来源 |
| 11 last_participation.week | ✅ | |
| 12 contributors | ✅ | |
| 13 委员会成员/渠道唯一 | ✅ | 成员/渠道/项目双向引用、生命周期及 Archive 一致性 |
| 14 投资与 committee_id | 🔶 部分 | `Project.committee_id` 已实现；立项/结算使用，validate 未完整断言 |
| 15 allowed_modes | ❌ | 无 Offer 数据 |
| 16 余额恒等式 | ✅ | |
| 17 单笔单 category / 收入边界 | 🔶 部分 | 交付收入已走 Finance；完整类别边界未独立断言 |
| 18 reserved loans/solvency 默认值与禁用状态 | ✅ | `loans=[]`、`solvency.state="normal"`、时间字段为 null、`gap=0`；crisis/非空 loans/非默认 reserved 子字段拒绝 |
| 19 供应商周承诺 | ✅ | validate 按 supplier_id 汇总 active weekly_cap，超过容量或 int64 汇总溢出即拒绝；`sign_outsourcing` 签约前用同一口径预检可用余量，终态释放已实现 |
| 20 合同项归属/累计交付 | ✅ | validate 校验供应商、项目、工作项、episode 容器与能力引用；按 item_id 汇总全部合同 work_done，不得超过工作项 work_total；终态释放容量 |
| 21 week 只由 advance_week 改 | ✅ | |
| 22 Archive 载荷/系列/终局一致性 | ✅ | INV-22 校验 32 字段 WorkRecord（含 outsourcing_summary）、aborted 状态与退款对账、渠道财务对账、IP 系列引用与追加顺序；命令前后快照测试验证历史前缀不变 |
| 23 事件仲裁 | ✅ | |
| 24 市场固定 4 槽/至少 2 个可承接/终身唯一 | 🔶 部分 | 初始 4/固定上限 4 与当前槽 id 唯一已断言；Finance 定金历史防删除后重插；周补位保障至少 2 个可承接，跨槽历史互斥未完整断言 |
| 25 balance ≥0 / 预检失败破产 | 🔶 部分 | running 非负余额、无 pending 破产与 pending 终局默认分支已实现；bankrupt closing/ended 允许负余额，融资/贷款仍为未来预留 |
| 26 存档无派生值 | ❌ | 无黑名单检查 |
| 27 每项目恰一名监督 | ✅ | `Project.supervisor_staff_id` + 资格/归属/重复校验 |
| 28 forced_rest | ✅ | `Staff.forced_rest_weeks∈[0,2]`；休养期不贡献产能、不可新分配/指派/接任监督，取消归属与监督交接仍允许 |
| 29 限时事件 | ✅ | 期限、默认分支、稳定顺序、一次升级与二次硬罚移除均已实现 |
| 30 全片质量权重 | ✅ | 工作项 `quality_weight_permille∈[0,1000]`；公共层与各单集权重和一致，总计 1000‰ |

---

## 7. 已修正分歧与后续代码缺口

| # | 位置 | 问题 | 处置 |
| --- | --- | --- | --- |
| C-01/C-02 | M0 §12 | INV/命令/错误码计数陈旧 | 同步为 29 INV、23 命令、16 码（2 废弃） |
| C-03/C-04 | M0 §1/§5 | 21/22 条旧命令口径 | 同步 24 条，逐行一命令 |
| C-05 | M0 §3 | EventState 缺 `viewed` | 已补 |
| C-06 | M0 §7 | 历史 `arrange_financing` 授权误读 | 明确历史记录，不授权当前命令 |
| C-07/C-08 | M0 | 重复 §14 标题与孤立危机横幅 | 保留历史语义，消除结构歧义 |
| C-09 | M0 §6 | `SAVE_*` 产生层不明 | 明确存储层产生 |
| C-10 | M0 §3 | stages “键”易误读 | 明确数组 + `key` |
| F-11 | DA 命令数 | 21/22 条旧口径 | 同步 24 条 |
| F-12 | M1 | report 回执引用 | 引本文 §5.1 |
| F-13 | runtime | 解码消息被吞 | A 级代码修复，待后续 PR |
| F-14 | 前端 | 仍走 v3 | M2 接入任务 |
| F-15 | runtime | 旧阶段编号注释 | 已按八阶段修正 |

---

## 8. 待负责人裁决项

| # | 项 | 级别 | 证据 | 建议/边界 |
| --- | --- | --- | --- | --- |
| D-01 | `loans/solvency` 删除议题 | **已确认保留** | §3.6；M0 §3/INV-18；DECISION_LOG §7 | 归入 `reserved_fields`；审计存在性、默认值和行为边界，不再建议删除 |
| D-02 | `project_fee → signing_fee` | **已确认** | §3.2；M0 §3/§14.6 | V4 仅 `signing_fee`；v3 `project_fee` 保留为 `historical_fields` |
| D-03 | 监督岗位数据形状与转任资格 | **已更新并实现** | §3.2；DEC-STAFF-011；员工正式设计基线 | 职业通道与项目类型/规模 S 门槛分离校验；旧 direction/management 70/70 双门槛不再作为当前规则 |
| D-04 | 主责/协力档位是否进回执 | B/C | §3.5 | 当前按同工作项本周正产出最高者派生且不回显；并列按 staff id；跨工作项同能力取最高系数；读模型建议与 #54 标定仍待收口 |
| D-05 | 根 version/seed 必填 | **已关闭** | §2；M0 §2；Runtime `decode_state` | `seed` 必填 uint32；缺失、负数、浮点、字符串、对象/布尔及超上限均拒绝 |
| D-06 | Project.offer 缺失/{}/null | C | §3.3 | 建议统一为 null |
| D-07 | 未冻结载荷 | B | §3.11 | 随对应命令冻结 |
| D-08 | event/events 单复数 | B | §3.7 | 可统一，需同步测试 |
| D-09 | pending 扩展字段 | **已确认并实现** | §3.8 / EVENT_ESCALATION.md | `expires_week/timeout_option_id/escalated/escalation` 已冻结；当前 pending 不含 `episode_id/stage/item_id` |
| D-10 | 未实现形状冻结节奏 | B | §3.10/§4.1 | 随实现批次冻结 |
| D-11 | 别名是否保留 | B | §4 | 命令实现后评估移除 |
| D-12 | 未实现行为 NOT_IMPLEMENTED 占位 | B | §4.1 | 32 条命令均已有入口，当前核心不产生该码；非整除分配与事件升级均已实现，不得伪造成功回执 |
| D-13 | report 成本分解 | B | §5.1 | 建议按 category 汇总 |
| D-14 | report/WeekReceipt 边界 | B/C | §5.1 | report 为结算回执，WeekReceipt 为前端派生 |
| D-15 | resolve_event 回执效果 | B | §5.2 | 建议增补，不改变业务规则 |
| D-16 | 前置商业成本输入与净池分配舍入 | 已收口 | §5.1；M0 §14.14.2；#53 7241886963/7241966517 | 逐伙伴/旧两份额最大余数法、成对冻结成本输入、单条 distribution 现金映射、净池与 Archive 对账已实现；终局可支付额处理为局部 ASSUMPTION，参数仍归 M7 |
| D-17 | 市场竞争如何落地（issue #6 ④类包 A） | **负责人已选 R1** | §3.10 市场竞争挤压；#6 | 只做机会挤压（抬 `min_reputation`，封顶 120，受 DEC-MARKET-001 下限保护），不碰预算与分账；席位概率 65%、强度 200–500‰ 为 `[M7_TEMP]`；DA H1 的 30 家竞品规模留待后续 |
| D-18 | 伙伴获取路径与门槛轴（issue #6 ④类包 B） | **负责人已选 R1** | §3.10 伙伴目录与声望门槛；M0:67/99/577 | 目录化到 `content/partners/`＋周结算按公司声望门槛翻 `known`；零新增命令/字段/错误码。原建议的关系分门槛在 M0:577/655 封顶 100 且只随交付质量沉淀，不可达，故改用声望；伙伴主动邀请、诉求事件仍未实现，属后续 M4 缺口 |

---

## 9. 机器校验

```bash
npm run test:v4 && npm run audit:v4
```

`scripts/audit-v4-contract.mjs` 加载真实 WASM，跑固定 seed 闭环，并与 `docs/v4-contract-shape.json` 双向比对：

1. **命令面**：绑定源与导出清单精确一致；M0 命令表 32 条、编号连续；`view_event=22`、`lock_offer=23`、`upgrade_facility_expansion=24`、`assign_work_item=26`、`request_release=27`、`appoint_supervisor=28`、`review_staff_proposal=29`、`build_facility=30`、`upgrade_facility=31`、`expand_office=32`；未实现命令出现入口即红。
2. **键树**：逐路径断言字段集合完全相等；动态业务 id 映射归一化；可选路径存在即校验；`optional_fields` 只允许已登记的可选附字段。
3. **解析必填**：逐个删除字段，必须 `INVALID_INPUT`；包括 reserved fields 与 `signing_fee/weekly_salary`。
4. **回执键**：30 个成功回执逐项校验必填键；`assign_work_item` 的 `work_id/item_key/auto_flow` 为加锁分支的可选中附字段；`report.works[].items[].polish` 与 `polish.staff[]` 为 §10.3 打磨行的可选中附形状，出现时按固定四/五字段校验；`report.settlements[].facility_expansion` 为可选中附字段，存在时按固定七字段校验。
5. **初始化形状**：锁定初始化时各聚合的实际形状；`suppliers/partners/market.slots` 非空，`contracts/committees/finance.entries` 为空。
6. **字段分类**：`reserved_fields` 必须存在；`historical_fields` 不得进入 V4；`contract_required_missing` 与 `future_contract` 不得悄悄实现。
7. **当前行为**：reserved 默认值、非空 loans、crisis、非默认 solvency 子字段、负余额、未来融资类目与 `arrange_financing` 边界。
8. **账本**：产出类目、冻结类目、INV-02 唯一性，以及 §3.7 记账命令责任矩阵——闭环内每条流水的 id 必须匹配矩阵中的某个模式、类目与现金方向逐条一致；`kLedgerCategories`/`kInflowCategories` 与 fixture 的冻结集合逐项相等；已冻结但无产出的类目若被产出即红。
9. **手算对账**：`npm run test:v4` 内的 `docs/fixtures/v4_finance_cases.json` 用例逐笔复现立项、委员会出资、定金抵扣、延播费、周结算六桶、中止违约金/退款与交付奖励的期望金额与余额。
10. **多项目场景表**：`docs/fixtures/v4_multi_project_cases.json` 由同一测试用真实 WASM 复现 MP-01…MP-06，覆盖归属唯一性、并行贡献集合、五种数组顺序的周回执与哈希一致、结项后别项目零扰动，以及待处理事件只阻塞本项目结项；断言口径见领域架构 §22.5。
11. **fixture 自洽性**：两张场景表的 op、变体、断言键必须都有实现，权威引用的 `§章节` 与 `INV/DEC` 编号必须在 DOMAIN_ARCHITECTURE、M0、DECISION_LOG 中真实存在（由 `npm run audit:v4` 校验）。
12. **源码口径**：INV 标签与错误码登记。
13. **资金预检路径**：`report.mode="bankrupt"`、非负 `report.gap`、无流水/扣款/周推进、公司进入 bankrupt 终局。

审计失败必须指出字段、文件或命令以及原因。不得通过删除 reserved fields、恢复 22/23 条基线或放宽危机边界来消除真实冲突。

解析必填同时覆盖 `fatigue/morale/departure_warning/forced_rest_weeks/assignment_work_id`：删除任一字段都必须返回 `INVALID_INPUT`，避免反序列化默认值掩盖坏存档。

旧 v4 存档兼容边界：WorkItem 的 `outsourceable/quality_weight_permille/core_aesthetic/in_house_points/in_house_ability_centi_sum/external_points/external_quality_milli_sum/external_min_quality`、`recruitment.free_pool` 及其条目字段、WorkRecord 的 `outsourcing_summary` 及其子字段均为必填项。缺少时必须明确返回 `INVALID_INPUT`，不得静默补 `false/0/null/[]`；TypeScript exactFields 与 C++ 解码均有回归。兼容例外只有两项：M0 §8.3 允许旧 v4 缺 `temporary_candidates` 时先迁移 pool 内临时候选，再按 0..1 项与来源分支严格校验，根字段已存在的新档不得迁移；Level B 允许旧 v4 缺 `company.facility_expansion_level` 时默认 0，字段存在时仍严格校验整数 0..6，新存档始终序列化，前端不新增静默迁移。

---

## 10. 字段所有权与读写矩阵

### 10.1 口径

规范权威是 DA §6.1。本节只把所有权落到 v4 的具体写入点并标出实现分歧。行号会随实现变化，审计以函数名和 INV 标签为主，不把陈旧行号当作契约。

### 10.2 根与 Company

| 字段 | 所有者 | 写入点 | 唯一性 | 读取/生命周期 |
| --- | --- | --- | --- | --- |
| `version` | 内核 | initialize | 唯一 | INV-01；立项后不变 |
| `seed` | 内核 | initialize；解析必填 uint32 | 唯一 | 随机输入；不得缺失、补默认或静默改写 |
| `company.week` | Company | advance_week | 唯一 | INV-21 |
| `company.status/end_reason` | Company | initialize；周预检破产、主动关闭与结清完成 | 同一写入器族 | INV-25；closing→ended 由无在制项目驱动 |
| `company.reputation/reputation_log` | Company | initialize；交付结算 | 同一写入器族 | DEC-ECON-001；唯一入口 change_reputation |
| `company.facility_expansion_level` | Company | initialize=0；首个正常直接交付赠送 Lv.1；upgrade_facility_expansion 付费升级 | Company 唯一 | Level B；旧档缺省 0；升级与维护费均归 operations，超编不强制解雇 |

### 10.3 Staff

| 字段 | 写入点 | 唯一性 | 备注 |
| --- | --- | --- | --- |
| Staff 静态字段与 `signing_fee/weekly_salary` | initialize；hire_core 解包入册 | 唯一 | 不再使用 `project_fee` |
| `recruitment.pool/free_pool/pity/last_scout_week` | initialize；scout/hire_core；advance_week 核心池轮换与冷却 | Staff 域唯一 | M0 §14.13.1；pool 只含 regular/scout，free_pool 仅含 regular；hire_temporary 不读写该聚合 |
| `temporary_candidates` | initialize 生成 1 项；hire_temporary 移除签走项；advance_week 阶段 7 每周刷新并替换；旧 v4 加载迁移 | Staff 域唯一 | M0 §8.3/§14.13.1；0..1 项，独立展示，不占核心槽；迁移不静默改写旧 pool |
| `recruitment.content_candidates` | initialize 生成至多 2 项；advance_week 阶段 7 按窗口清理并补位；hire_core 签走移除；旧 v4 缺省为空 | Staff 域唯一 | M0 §14.13.1（议题 #234）；目录白名单、窗口必填、不占常规槽/不推进保底；上限与窗口 `[M7_TEMP]` |
| `fatigue/morale` | advance_week 与事件效果 | 领域 helper | P1-G2 已裁决方案 B；事件经 `apply_staff_effect` 提交 |
| `abilities/experience/potential/revealed_potential` | initialize/recruit；advance_week 写能力与经验；advance_week/完整交付写揭示 | Staff 成长函数唯一 | 七维独立；临时员工不成长；gap≤5 与完整交付一维揭示为候选实现假设，最终标定归 M7 |
| `experience` | advance_week | 唯一 | 事件效果不包含 exp |
| `assignment_work_id` | start_work/assign_staff；事件替换；交付/关闭释放 | 唯一 | INV-09/INV-27 |
| `last_participation` | advance_week | 唯一 | INV-11 |

### 10.4 Project

| 字段 | 写入点 | 唯一性 | 备注 |
| --- | --- | --- | --- |
| 立项静态字段与 `offer` 快照 | start_work；instantiate_work 仅内部夹具 | 唯一 | M0 命令 2 已实现 |
| `investment/tv_service/extension/delivery` | start_work、购买电视、延期、关闭/到期 | 同一写入器族 | 委员会投资与交付状态 |
| `plan.*` | set_work_plan | 唯一 | 周结算只读 |
| `items[].work_done` | advance_week 与事件效果 | 领域 helper | P1-G2 已裁决方案 B；事件经 `apply_project_effect` 提交 |
| `items[].quality` | advance_week 与事件效果 | 领域 helper | P1-G2 已裁决方案 B；六维取值 0..105 |
| `items[].outsourceable/quality_weight_permille/core_aesthetic` | 蓝图实例化 | 唯一 | 随 Project 持久化；INV-30 校验权重 |
| `items[].in_house_*/external_*` 贡献账本 | advance_week 的社内、临时与供应商生产 | 多写累加 | DEC-QUALITY-002；返工不回滚历史贡献 |
| `items[].secondary_ability/polish_*` | 蓝图实例化、后续打磨流程 | 唯一/累加 | INV-31；主辅字段随蓝图冻结，polish 未完成时为 0；字段 Schema 已实现，打磨收益/流程仍待专项 |
| `items[].contributors` | advance_week | 唯一 | INV-12 |

### 10.5 Finance

| 字段 | 写入点 | 唯一性 | 备注 |
| --- | --- | --- | --- |
| `opening_funds` | initialize | 唯一 | INV-16 |
| `balance/entries` | 立项、周结算、事件、交付/中止/结清，经账本提交器 | 同一写入器族 | 收入与支出均已实现；INV-16/INV-25；contract_refund 仅由中止退款写入 |
| `loans/solvency` | initialize 默认值；运行时只校验 | reserved，不授权写入 | 未来机制必须重新评审 |

### 10.6 EventState

| 字段 | 写入点 | 唯一性 | 备注 |
| --- | --- | --- | --- |
| `pending[]` | event::draw | 唯一 | resolve 只移除目标 |
| `pending[].viewed` | view_event | 唯一 | 幂等 |
| `per_work` | event::draw | 唯一 | 业务 id 映射 |
| `last_event_week` | event::draw | 唯一 | 不承担全局单槽 |

### 10.7 聚合写入现状

| 聚合 | 当前写入点 | 边界 |
| --- | --- | --- |
| `partners` | 初始化；交付后关系与 history | 商业分账与关系沉淀已实现；邀请/接受、诉求事件及更多长期关系玩法仍属后续 M4 缺口 |
| `committees` | start_work 成立；交付后关闭 | 当前仅单项目委员会主链 |
| `market` | 初始化；原创草稿、采纳/拒绝、start_work 消费企划；lock_offer 锁定快照；advance_week 周补充/过期/释放 | 初始目录与热度内容待 #59 标定；竞争仍属 M3 缺口 |
| `archive` | 交付/中止追加 works；交付按 IP 写 series；finalize_company 写 company_result | 只追加；aborted 不写 series；终局 pending 按冻结快照执行默认保守分支后结清 |
| `suppliers/contracts` | initialize 写六供应商；sign_outsourcing 写合同；advance_week 写进度/状态与质量贡献；deliver_work/abort_work 释放合同并写 outsourcing_summary | 目录、共享产能、签约预付、周交付、可靠性失败、质量贡献与项目终止释放已实现；逐份合同归档形状、数值与经济平衡未验收 |

### 10.8 跨模块共享值

| 共享值 | 唯一事实源 | 禁止 |
| --- | --- | --- |
| work_id | 立项命令 | 用标题/索引代替 |
| staff_id | 初始化/招聘 | 存姓名副本 |
| counterparty | 供应商/合作方 id | 用员工 id/名称混填 |
| event_id | 内容目录 | 运行时改名 |
| 阶段键/工作项 id | 蓝图 | 自造第 7 阶段 |
| 能力/质量维度 | 两套固定枚举 | 混用 postproduction/sound |
| 周 | company.week | 存真实日期 |
| 金额 | 整数円，带符号流水 | 浮点或千円缩写 |
| 可空性 | 显式 null | 用缺省掩盖未知 |

---

## 11. 冲突与缺口清单

### 11.1 分级

| 级 | 项 |
| --- | --- |
| P0 | initialize 原子范围不足；report/WeekReceipt 边界；未实现行为不得伪造成功回执 |
| P1 | 已收口：事件效果经 Staff/Project owner helper，Finance 保持唯一账本；失败整次回滚 |
| P2 | market 竞争与热度内容标定；Archive 扩展履历；前置商业成本输入；委员会邀请/接受与诉求事件；更多伙伴/关系玩法；M4 数值与六渠道收入曲线标定 |
| P3 | 逐份外包合同归档形状；Facility；系列续作玩法（Archive 系列写入已完成）；临时候选能力/薪资参数与四槽核心招聘生命周期；其余未冻结载荷 |

`loans/solvency` 不再列入删除阻塞；其当前约束由 INV-18/INV-25 与 reserved 审计保证。`project_fee` 不再列入 V4 待改名项；历史 v3 字段保留，V4 统一使用 `signing_fee`。

### 11.2 端到端 fixture 现状

当前可执行链路：`initialize_game → start_work → assign_staff → set_work_plan → sign_outsourcing → 多周 advance_week（report.outsourcing）→ view_event → resolve_event → deliver_work → end_company/finalize_delivery → finalize_company`。自然 Market Offer 可经 `start_work` 建立 `source=market` 项目；承制与委员会模式均可贯通“交付 → Archive → Finance/Partnership”。`abort_work` 可按权威进度完成承制退款/违约金、委员会沉没核销、声望重罚、WorkRecord/Finance 归档和人员/合同释放；破产或第 520 周携带 pending 时，按 `(work_id,event_id)` 顺序只执行冻结快照中的默认保守分支并移除对应 pending，再进入既有终局结清路径。`scripts/v4-pressure.test.mjs` 用真实 WASM 命令验证双项目 520 周、存档确定性重放、终局结清与合同释放；该脚本注入高额开局资金仅隔离状态不变量，不构成经济平衡证据。临时用工卡、自由人才池、供应商质量贡献、事件一次升级与 `outsourcing_summary` 已进入此前契约；临时卡现已迁往根 `temporary_candidates`，独立生成、展示、取得与旧档迁移已接入本变更。M5 员工成长、公司结局、声望剖面、长期商业记录、设施扩建与系列谱系已进入本批契约；M4 逐伙伴分账与前置商业成本已进入本批契约；委员会邀请/接受与诉求事件仍有明确缺口，详见 `M2_M4_PROJECT_LOOP.md`。

**2026-11-27 本地分层验收记录**：

- **真实 v4 WASM 核心**：`npm run test:v4` 219/219 通过，覆盖双项目人员隔离、共享供应商产能、外包周结算、委员会分账、Archive/Finance 不变量、事件、中止、关闭与第 520 周终局；`npm run audit:v4` 通过 66 条形状、24 条回执、23 条命令、2 个 reserved 字段与 9 个错误码。最终 520 周压力达到 `week=520 / reason=time_limit / starts=11 / contracts=207 / resolved=181 / archive=11`，存档重放与终局不变量通过；高额资金夹具只证明确定性，不证明经济平衡。
- **前端单元与类型**：`npm run typecheck` 通过；`npm run test:unit` 343/343 通过，含企划契约、合作渠道 `publishing`、切换企划恢复默认合作模式、委员会参数与存档覆盖确认。
- **真实 Edge 浏览器（Playwright Core，本地静态服务）**：`npm run test:browser:v4` 4/4 通过。用例分别覆盖委员会＋承制双项目、招聘竞争、外包、周结算/事件、覆盖保存、刷新读档、主动关闭逐项结清、Archive/Finance 对账；自然市场企划经合法临界存档在界面正常交付；375px 工作台无横向溢出且键盘可达。截图位于 `build/browser-tests/v4-welcome-desktop.png`、`v4-production-desktop.png`、`v4-final-ledger-desktop.png`、`v4-production-375.png`，已实际查看。
- **既有 v3/原型浏览器回归**：在现有 WASM 产物上直接运行 `node --test scripts/browser.test.mjs`，14/14 通过，含真实 WASM 重放、IndexedDB、加载失败、强制交付、原型事件/关闭/财务及 375px/768px 响应式验收；完整 `npm run test:browser` 重建另需本机 Emscripten 4.0.23，不以缺少该旧工具链冒充代码失败。
- **既有原生基线**：`npm run test:native` 86/88 通过；`Validation.NumericBoundsAndSchema` 与 `ValidatorCompatibility.DynamicOffersAndTheirOwnFields` 两项仍使用旧断言，把当前合法的动态员工 ID 与大额安全整数预算误判为非法。本次未放宽核心或改写旧测试，不能把原生基线称为全绿。

以上证据证明已实现链路可操作且状态/现金对账一致；规则数值仍为 placeholder，不能据此宣称经济平衡、M3 市场竞争或全部 M4 合作玩法已完成。
2026-11-28 更新：固定 seed `20261127` 的十集 fixture 已改用真实 `sign_outsourcing` 签约与预付款，不再手工写入合同/Finance；TV-小仍在第 52 周自动结算，核心 10,600 点、可外包项 15,200 点与 10 个 gate 全部完成，同 seed diagnostics 与状态哈希一致。（2026-12-05 #63 A 裁决后：核心实为 10,599，≤1 点残差落在工作项 `work_done` 上限，门槛与交付不受影响。）

新增固定 seed `20261128` 的十二集 `tv_medium` fixture：经真实 `hire_temporary` 补员、`assign_staff` 归属和 `sign_outsourcing` 签约。**2026-12-05 更新（#63 A 裁决）**：疲劳与两周强制休养按规则执行后，开局四人编制（4 核心 + 1 弹性工位）在 52 周内无法完成该规模——实测第 52 周 `automatic_deadline` 到期结算，核心 10,796/11,760、门槛 5/12；原先「第 48 周手动交付 12/12 gate、68 份合同、外部 15,999 点、外包支出 63,996,000」是「疲劳不产生产能成本」前提下的旧基线，已作废。该 fixture 现在锁定「按规则到期失败」的事实，仍断言 Archive/Finance、存档往返、失败原子性与同 seed 重放；扩编（首作交付后免费 Lv.1，编制 4→8）的产能对照见十集用例。合法固定 fixture 证明 M2 纵向出口与失败路径，不证明 M3 供应商经济平衡、M7 数值或完整人工试玩。

2026-11-30 集成更新：M5 员工成长、公司结局、声望剖面、长期商业记录、设施扩建、系列谱系与交付团队快照已合入最新 main；本次同时补齐 Company 与声望日志的严格字段/类型/不变量校验。严格 Company 切片及合并后回归按用户要求未重新运行，既有通过记录不代表该切片已验证。
2026-11-28 zm 裁决 7238468997 新增验收要求：在根 `temporary_candidates` 迁移后，从真实初始化状态验证项目启动后首次招聘，以及签空、周刷新后在同一项目中途再次招聘；对应回归已加入 `scripts/v4.test.mjs`，旧 pool 来源夹具不能替代该验收。

### 11.3 #53 验收项自查

| 验收项 | 结论 | 依据 |
| --- | --- | --- |
| 字段唯一写入权威 | 满足 | §10；P1-G2 事件效果经 Staff/Project owner helper，Finance 保持唯一现金权威 |
| 共享 ID/枚举/可空/时间/金额一致 | 满足已冻结范围 | §10.8；D-05/D-06 保留当前兼容边界，不新增字段语义 |
| 命令输入/输出/错误码/原子性 | 满足已冻结范围 | §4/§5/§9；helper 失败整次回滚 |
| 无未解释重复事实源 | 满足 | Finance 唯一现金权威；deposit_paid 仅快照 |
| 端到端至交付/Archive | 满足 | §11.2；10/12 集、中止及终局 pending 均已覆盖 |
| M2 与远期分层 | 满足 | §3.12/§11.1；市场竞争、经济平衡与人工试玩归 M3/M7 |
| 裁决项含证据与边界 | 满足 | §8；D-03/P1-G2 已按 #53 裁决落地 |


## 12. 员工七维当前规则与实现状态（2026-12-02）

> 权威依据：DECISION_LOG DEC-STAFF-011/012 与 M0 §14.20。以下内容是当前七维员工格式与规则；历史六维字段和旧监督双门槛不构成当前存档兼容承诺。运行时实现状态以当前源码和测试为准。

- Staff `abilities`、`experience`、`potential`、`revealed_potential` 当前键固定为 `planning/direction/original_art/animation/photography/sound/coordination`；新存档不得写入 `drawing/management/postproduction`。
- `S` 是七维排序梯队加权的派生值，不写入状态；用途为监督准入、项目级质量天花板与人才评级，不参与普通工作项计算。
- WorkItem `ability` 保留为主能力，`secondary_ability`（七维键或 null）已随 PR #190 接入当前 Runtime/蓝图；非 null 时不得与主能力相同。
- M0 §14.20 已冻结 `polish_work_done`、`polish_weeks` 作为专项打磨状态字段；PR #196/#200 已将其纳入 WorkItem 实测 Schema、INV-31 校验、蓝图初始化与前端类型。2026-12-04 起（M0 §14.22，issue #171）打磨的分派、结算、只读预览与工作台入口已在核心与界面落地，并新增 `polish_recovery_milli/polish_uplift_weeks/polish_quality_milli` 三个运行时账本；但每周有效工时换算、递减档与拔高封顶等数值仍全部是 `[M7_TEMP]` 候选，未经 M7 模拟器标定不得当作冻结规则。
- Staff 新增 `release_after_week` 表示本周结算后生效的撤回计划；设置后本周仍保留项目归属。
- Archive.team 与 Project.contributor_snapshots 的 abilities 使用七维；不保证旧六维快照兼容，已有兼容代码不作新增维护。历史质量不重算。
- `WorkItem.quality` 仍为原六个作品质量展示维度；不得将其误认为员工能力字段。
- 监督资格由职业通道和项目类型 × 规模 S 矩阵决定；旧 direction/management 70/70 是历史实现值，不是新目标规则。
- 已接入 Runtime、TS 类型、员工成长、职业/监督规则及前端反馈的能力，以当前源码和回归测试为“实现”依据；设计基线中尚未接入的其他机制仍按专项议题标记，不得扩大声称范围。

### 12.1 当前格式与验收关注点

- 覆盖名册、核心招聘池、临时候选、项目离岗快照、Archive 团队快照。
- 当前 Staff 与历史团队快照只使用七维字段；当前格式以外的旧存档不保证读取，已有兼容代码保留但不新增迁移和专门测试。
- 新蓝图逐项配置主辅能力；无法确定辅能力时明确置 null，不从旧工作项字段猜测新事实。
- 验收目标覆盖七维新档 round-trip、Archive/团队快照、工作项主辅能力、S 资格矩阵、周末撤回、打磨状态和同 seed 回放；其中 polish 字段/INV-31 已由 PR #196/#200 合并；完整打磨玩法与收益仍需独立验收。
