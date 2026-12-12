---
title: "数值参数总清单与标定查阅索引"
kind: canon
status: active
owner: project
updated: 2026-12-02
canonical_for: doc-canon-numerical-parameters-catalog
supersedes: []
superseded_by: []
---

# 数值参数总清单与标定查阅索引

> 状态：数值工作盘点清单，不是新的玩法决策或数值定稿。  
> 建立日期：2026-11-25  
> 适用范围：首版 v4 全部需要填写、计算、配置、抽样或验证的数值。  
> 维护原则：玩法规则以 [DECISION_LOG.md](../decisions/DECISION_LOG.md) 为准；本文件只盘点数值对象、类型、状态和决策前应查阅的文件。不得因为本文件列出某个数值，就推断该机制已实现或该数值已获批准。
> **员工系统专项状态（2026-12-02）：** 本清单中原有六维能力、旧监督阈值、旧成长倍率和旧单能力映射均为历史参数/旧运行时输入，不是七维系统的现行参数。员工系统新规则见 DEC-STAFF-011 与 [员工系统正式设计基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)；具体权重、阈值、曲线仍按该基线列明的 M7 待标定项处理。

> 四层数值锚点中与现行决策无冲突的已确认规则汇总见 [NUMERICAL_ANCHORS_BASELINE_2026-11-25.md](NUMERICAL_ANCHORS_BASELINE_2026-11-25.md)。该文件不新增规则或冻结待标定参数。

## 1. 如何使用这份清单

本清单不按优先级或开发顺序排列。它按数值类型和所属系统列出应当检查的参数，便于负责人、模块负责人和数值标定人员逐项认领、讨论和补充。

每一项的状态采用以下标记：

- **已确认**：数字或数量边界已由正式决策冻结。标定时只核对实现是否遵守，不得擅自改值。
- **待标定**：玩法方向已确认，具体数字、公式、范围、曲线或分布尚未确定。
- **临时参考**：当前代码、样例或历史提案中出现过数字，但这些数字只供运行、手算或研究，不构成最终平衡结论。
- **待细化**：需要先明确参数的定义、计算口径、字段归属或内容规则，再进入数值标定。
- **暂缓**：首版暂不确定或不实现；只保留必要的事实记录和扩展空间。

### 决定数字前的查阅原则

1. **先查正式规则**：[DECISION_LOG.md](../decisions/DECISION_LOG.md)。确认该数字是已冻结常量、待标定参数，还是已经被后续决策覆盖。
2. **再查规则如何进入系统**：[DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md)、[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)。确认公式的输入、输出、单位、字段所有权、命令时序、不变式和财务归属。
3. **再查样例与当前实现**：[BLUEPRINT_SPEC.md](BLUEPRINT_SPEC.md)、[blueprints/tv_standard.blueprint.json](../blueprints/tv_standard.blueprint.json)、[M1_RUNTIME_SLICE.md](../plans/M1_RUNTIME_SLICE.md) 及对应 v4 源码、测试。区分目标规则与临时占位值。
4. **最后查研究和模拟证据**：[DESIGN_BACKLOG_2026-11-25.md](../status/DESIGN_BACKLOG_2026-11-25.md)、相关系统审计、行业研究和实验报告。它们用于提供候选范围和证据，不得覆盖正式决策。
5. 发现资料冲突时，以 DECISION_LOG 的现行决策为准；若确实需要改变已确认数字或规则，按 [ENGINEERING_CHANGE_GOVERNANCE.md](ENGINEERING_CHANGE_GOVERNANCE.md) 和 DECISION_LOG 的决策变更流程处理。

### 数值类型说明

| 类型 | 含义 | 常见形式 |
|---|---|---|
| 固定数量 / 边界 | 已冻结的数量、上下限、档位和计数限制 | 520 周、6 个阶段、2 个设施槽位 |
| 基础值 | 初始化时生成或每次计算采用的起点 | 初始现金、基础周薪、基础工作量 |
| 比例 / 系数 | 一个数值对另一个数值的乘算或折算 | 主责适配率、收入分成、质量传递系数 |
| 阈值 / 门槛 | 达到某条件后改变状态、解锁或触发 | 声望门槛、疲劳红灯、交付门槛 |
| 曲线 / 映射 | 随属性、规模、周数、评级或历史数据变化 | 能力成长曲线、声望档位映射、声望阶段倍率 |
| 概率 / 分布 | 随机生成或触发的可能性与取值范围 | 招聘候选分布、事件概率、收入波动 |
| 内容实例值 | 某张企划、员工、供应商、合作方或事件卡自己的数值 | 报价、能力、工作量、事件效果 |
| 体验验证指标 | 用于判断节奏与可玩性的观测指标，不直接作为运行时规则 | 经营机会密度、纯死水期占比 |

---

## 2. 时间、周期、数量与容量

| 数值项 | 需要确定的内容 | 状态 | 决定前应查阅 |
|---|---|---|---|
| 公司经营总周期 | 总周数、年度换算 | **已确认**：520 周、10 年 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md) |
| 单周时间步 | 周结算的推进单位 | **已确认**：每次推进 1 周 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md) |
| 项目制作周期 | 各规模、题材、目标质量的制作周数 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[蓝图规范](BLUEPRINT_SPEC.md)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 合同期限 | 不同企划的合同死线、交付日期 | **待标定 / 内容实例值** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 不同作品规模的集数 | TV、短篇、OVA、剧场版等集数范围 | **已确认**：TV-小/中/大为 10/12/16 集；短篇小/中/大为 4/6/8 集；OVA 小/中/大为 1/2/3 集；剧场版固定 `episode_count=1`，该特殊单集承载整片，不按 TV 集数组织 | [蓝图规范](BLUEPRINT_SPEC.md)、[TV 蓝图样例](../blueprints/tv_standard.blueprint.json)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 公共制作工作项数量 | 不同蓝图的公共制作项数量和拆分粒度 | **待细化 / 临时样例** | [蓝图规范](BLUEPRINT_SPEC.md)、[TV 蓝图样例](../blueprints/tv_standard.blueprint.json)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md) |
| 单集工作项数量 | 六阶段下各工作项数量及拆分粒度 | **待细化 / 临时样例** | [蓝图规范](BLUEPRINT_SPEC.md)、[TV 蓝图样例](../blueprints/tv_standard.blueprint.json) |
| 核心员工编制上限 | 设施扩建等级允许的核心员工人数 | **部分确认**：开局 4 人；首部作品后暂定免费升至 8 人，后续 8→12→16→20→24→30；只统计核心员工、不含临时工。升级费用、维护费与精确触发时点待标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#63 产能](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 同时经营项目数 | 是否存在项目槽位硬上限 | **已确认**：不设置固定项目数上限 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md) |
| 市场企划槽位 | 固定槽位与最低可承接数 | **已确认**：固定 4 槽、初始生成 4 个、至少 2 个可立即承接 | [DECISION_LOG](../decisions/DECISION_LOG.md) DEC-MARKET-001、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 市场每周刷新数量 | 空槽补位与旧企划保留 | **规则已确认**：每周只补空槽至 4，存活/锁定企划保留；供给权重与个体参数待 M7 标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 招聘候选展示槽 | 展示槽数与系统边界 | **已确认**：固定 4 个候选人展示槽，与企划市场独立；具体轮换/补位与冷却重现参数待实现和 M7 标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)、[#118](https://github.com/zhengmin486/anime-production-committee/pull/118) |
| 招聘候选池容量 | 普通候选池人数、每周轮换人数 | **待标定**；不得与四个展示槽混为企划槽 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 外派机会容量 | 每次市场刷新出现的外派机会数 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 供应商目录规模 | 初始供应商数量、解锁数量与分布 | **待标定 / 内容实例值** | [M0 契约](M0_CONTRACT_FREEZE.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 事件内容容量 | 事件卡数量、每类事件样本数量 | **内容工作，不等同于触发概率** | [事件模块设计](events/EVENT_MODULE_DESIGN.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md) |

---

## 3. 员工基础属性、能力与职业适配

### 3.1 属性范围与生成

| 数值项 | 需要确定的内容 | 状态 | 决定前应查阅 |
|---|---|---|---|
| 七项专业能力范围 | planning、direction、original_art、animation、photography、sound、coordination 的数值范围（旧 drawing/management/postproduction 为别名） | **已确认**：0–100 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 八种基础职业 | 作画、演出、脚本、摄影、监督、音乐、声优、美术 | **已确认**：8 类 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 职业—能力映射 | 每种职业的主能力、副能力以及能力分布 | **待细化 / 待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 职业—工作项映射 | 每种工作项允许哪些主责职业和协力职业 | **已接入首版映射**（蓝图 `item.key` 驱动，能力维兜底；无新增持久字段；见 [收口证据](../evidence/ISSUE63_55_QUALITY_PROFESSION_CLOSEOUT_2026-12-04.md)） | [DECISION_LOG](../decisions/DECISION_LOG.md)、[蓝图规范](BLUEPRINT_SPEC.md)、[TV 蓝图样例](../blueprints/tv_standard.blueprint.json)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 初始能力分布 | 不同职业员工的能力起点、范围、偏科程度 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 副能力分布 | 多面手、专才和复合能力员工的比例及能力差异 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 潜力上限分布 | 各能力独立 potential_cap 的生成范围与职业差异 | **待标定**；主能力/非主能力使用不同稳定随机子坐标（`k=11` / `k=12`，各自按 31 / 41 取模，主能力另加 10），与招聘 Oracle 同口径；旧实现共用 `k=9` 且与第 7 维能力抽样重叠 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 潜力展示档位 | 综合潜力档位/区间如何映射到各能力潜力 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 候选人的初始薪资 | 能力、职业、潜力、特性和雇佣形态对应的报酬 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 合作方关系值范围 | relationship 的取值范围 | **已确认**：0–100 | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[DECISION_LOG](../decisions/DECISION_LOG.md) |

### 3.2 职业适配和监督资格

**M5 当前接入假设（ASSUMPTION，2026-11-28）**：创始员工七维潜力统一为 `min(100, 当前能力 + 15)`，避免开局即触顶；该值仅用于让成长链路可运行，不代表正式创始人优势或潜力分布。标定后可改生成函数与初始化测试回退，现有员工存档不做自动迁移。

- 各工作项的主责职业映射表。**首版已接入（2026-12-04，#55/#63）**：不新增持久字段，按蓝图 `item.key` 判定主责职业，未命中时回落到工作项主能力维；`allocate()` 在同等排班条件下优先主责职业员工，并据此标记 `primary`。映射表与别名归一在 [v4 内核](../../packages/game-core/src/v4/kernel.cpp) 的 `lead_professions` / `is_lead_profession`，逐项对照见 [收口证据](../evidence/ISSUE63_55_QUALITY_PROFESSION_CLOSEOUT_2026-12-04.md) §1。
- 各工作项的协力职业映射表。**未单独建表**：DEC-STAFF-011 只保留主责/协力两档，非主责职业不因职业被禁止协力；协力仍按 `S_eff` 贡献产能与质量。
- 主责职业对产能的适配系数。**已确认锚点：100%**；其余配套公式待标定。
- 协力职业对产能的适配系数。**当前实现不存在独立协力产能系数**：产能一律由 `S_eff` 曲线决定，能力按 DEC-STAFF-011 的有辅 80/20、无辅 85/15 合成（`kernel.cpp` 的 `kPrimaryWithSecondaryPermille` 等）。旧「协力 60%」属 DEC-STAFF-011 之前的历史值，不得再作为已确认锚点引用。
- 不具备职业资格时的参与限制。**DEC-STAFF-011 已废止「不适配」第三档**，工作适配只有主责、协力两档；契约与架构文档的残留措辞已按 C-16 对齐为两档，本清单不再登记第三档。
- 六项专业能力分别对工作量、质量和监督统筹的贡献函数。**待标定**。
- 监督岗位资格阈值。**现行口径已改**：不再使用 direction/management 双 `>=70` 门槛，而按「职业通道 + 项目类型×规模 S 矩阵」判定，候选值 short{25,40,50}/ova{0,45,55}/tv{45,55,65}/movie{50,62,72}（`kernel.cpp` 的 `supervisor_threshold_centi`），标记 `[M7_TEMP]`；规模分桶为 <900‰ / ≤1100‰ / >1100‰。旧双门槛见 DEC-STAFF-011 覆盖说明。
- 主责与协力的质量贡献基准、协力质量上限及按实际完成工作量加权的参数。**待标定**。
- 监督统筹占用员工本周精力的比例。**待标定**。
- 监督剩余精力折算为本项目普通工作项产能的方式。**待标定**。
- 多名主责员工共同承担同一工作项时的质量聚合方式。**待标定**。
- 协力质量贡献如何按工作项基准线拉近/稳定质量下限。**待标定**。
- 主责团队决定的工作项质量上限计算公式。**待标定**；协力不得突破该上限。
- 监督对项目团队统筹、协调的其他数值贡献。**待标定**，不得把管理负荷作为隐性惩罚重新引入。
- 被动离岗时临时代理监督的交接损失/代理效率修正。**待标定**。
- 代理能力并列时的候选排序属于确定性工程规则，按稳定员工 ID 顺序，不做随机抽取。
- 监督缺位停工时该项目本周制作进度为零，属于规则边界，不是可调平衡参数。

**参考文件：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md)、[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55)。

---

## 4. 员工经验、成长、潜力与履历

| 数值项 | 需要确定的内容 | 状态 | 决定前应查阅 |
|---|---|---|---|
| 主责经验系数 | 有效主责产出对应的经验倍率 | **已确认**：100% | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 协力经验系数 | 有效协力产出对应的经验倍率 | **首版候选接入 [M7_TEMP]**：75%（[STAFF 基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) §7.2 给出 70–80% 初始候选，不在此冻结；旧 60% 已废弃） | [DECISION_LOG](../decisions/DECISION_LOG.md)、[STAFF 基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 辅能力经验系数 | 工作项辅助能力获得的经验占主责基准的比例 | **首版候选接入 [M7_TEMP]**：28%（基线 §7.1 候选 25–30%，不在此冻结）；Runtime 独立常量 `kSecondaryAbilityExperiencePermille`，经 `experience_for_secondary()` 生效 | [STAFF 基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)、[DECISION_LOG](../decisions/DECISION_LOG.md) |
| 主责统筹经验 | 主责在同一工作项带领有效协力时额外获得的 coordination 经验 | **首版候选接入 [M7_TEMP]**：主责基准的 28%（基线 §7.2 只确认"额外获得统筹经验"，倍率待标定）；Runtime 独立常量 `kCoordinationExperiencePermille`，经 `experience_for_coordination()` 生效，不再与辅能力经验共用常量 | [STAFF 基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)、[DECISION_LOG](../decisions/DECISION_LOG.md) |
| 主辅能力有效权重 | 工作项声明辅助能力时主/辅能力的有效能力权重 | **首版候选接入 [M7_TEMP]**：有辅能力 80/20；无辅能力 85% 主 + 15% 其余六维均值（基线 §2 只确认主辅影响有效能力，未锁公式） | [STAFF 基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)、[DECISION_LOG](../decisions/DECISION_LOG.md) |
| 外派经验系数 | 外派实际参与工作带来的对应能力经验 | **临时参考**：常规产出的 50% | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 基础经验增量 | 每点有效产出或每周工作如何转化为经验 | **首版候选接入**：每个有正产出的活跃制作周主责 1.0 EXP、协力 0.75 EXP [M7_TEMP]；内部以 0.1 EXP 整数存储；仍待 M7 标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 能力升级阈值 | 不同能力值升 1 点分别需要多少经验 | **首版候选接入**：能力 <30 为 1.0 EXP；30–59 为 1.0→1.6；60–74 为 3.5→6.5；75–89 为 10→20；90–99 为 25→45（整数插值，单位 EXP） | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 分段成长曲线 | 新手、骨干、大师阶段的经验成本函数 | **已确认分段方向**：低于 40、40–69、70 及以上；首版按 #54 的 520 周候选成本接入，边界取 30/60/75/90，仍待 M7 标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 经验溢出处理 | 一周跨越多个升级阈值时的经验扣除和剩余经验 | **规则已确认**；整数和舍入细节待细化 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 潜力揭示节奏 | 完整交付作品数、接近潜力上限时的揭示条件 | **方向已确认**：完整交付 1–2 部作品可逐步揭示；当前假设为周结算 `potential - ability ≤ 5` 时揭示，非中止/非强制完整交付每名实际核心贡献者（含监督）再揭示一维，按能力数组顺序取首个未揭示维度。**跨作品 1–2 部计数为零实现，不列为可标定参数**；上述两处已实现假设标记为 ASSUMPTION，不是已确认规则 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 带新加速 | 带新加速型特性对新人的经验倍率 | **零实现，不列为可标定参数**：`talent_type` 全库无效果消费者，135% 仅为设计候选（临时参考），不得当作已实现倍率 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)、[#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56) |
| 监督专项经验 | 实际履职带来的 direction、management 经验 | **规则已确认**：项目实际正产出且监督为核心员工时获得；当前按主责 1.0 EXP/周接入，空挂不成长，倍率待标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 成长触顶后的处理 | 单项能力触顶是否停止累计经验、其他能力是否继续成长 | **规则已确认**；实现细节核验 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 老搭档磨合减免 | 共同成功交付作品的关键主创带来的减免值 | **首版候选接入 [M7_TEMP]**：本次监督 + 脚本/作画职业主创逐对判定，每对 +5%、统一上限 20%（`kSynergyPerVeteranPairPermille=50`/`kSynergyCapPermille=200`）；只认 A/S 级成功交付，同一对多次交付不叠加；合计不得超过普通磨合 50% 减免上限。[M7_TEMP] 按职业近似关键主创，产出第一的精确主责身份待 M7 标定 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)、[#57 加班/状态](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 代表作履历背书 | A/S 级委员会作品署名对谈判或伙伴匹配的权重 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)、[#60 声望](https://github.com/zhengmin486/anime-production-committee/issues/60) |
| 后天领悟特性数量 | 员工里程碑后可领悟的特性上限 | **已确认**：至多 2 个 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56) |

---

## 5. 员工疲劳、士气、磨合和外派

| 数值项 | 需要确定的内容 | 状态 | 决定前应查阅 |
|---|---|---|---|
| 疲劳取值范围 | 疲劳状态的上下限 | **已确认**：0–100 | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M0 契约](M0_CONTRACT_FREEZE.md) |
| 士气取值范围 | 士气状态的上下限 | **已确认**：0–100 | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M0 契约](M0_CONTRACT_FREEZE.md) |
| 正常工作疲劳增长 | 有产出一周增加多少疲劳 | **`[M7_TEMP]` 首版**：+8；只记录/展示，不参与产能或质量乘数，也不作为红灯触发依据 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[M1 临时公式](../plans/M1_RUNTIME_SLICE.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 无产出疲劳恢复 | 待命、休息一周降低多少疲劳 | **`[M7_TEMP]` 首版**：−4 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[M1 临时公式](../plans/M1_RUNTIME_SLICE.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 外派疲劳倍率 | 外派工作比普通工作增加多少疲劳 | **临时参考**：1.15 倍 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 加班疲劳增量 | 不同加班强度对疲劳的额外影响 | **`[M7_TEMP]` 首版**：+6/周（叠加在正常工作 +8 之上）；加班同时 −4 士气 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 疲劳对产能的影响 | 疲劳值到产能倍率的映射 | **已确认：不接连续乘数**（0）；疲惫只通过离散红灯休养改变工作资格 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 士气变化 | 工作、待命、休息对士气的增减 | **待标定** | [M1 临时公式](../plans/M1_RUNTIME_SLICE.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 士气对产能的影响 | 士气值到产能倍率的映射 | **待标定** | [M1 临时公式](../plans/M1_RUNTIME_SLICE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp) |
| 黄灯阈值 | 疲劳或士气何时进入轻提醒 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[事件/提醒规则](../decisions/DECISION_LOG.md) |
| 红灯阈值 | 进入强制休养状态的条件 | **`[M7_TEMP]` 首版**：周末疲劳结算后 `fatigue ≥ 90` 即触发，看最终疲劳值，常规周同样可触发（2026-12-04 zm 裁决，#63） | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 红灯休养期 | 强制休养持续几周 | **`[M7_TEMP]` 首版**：统一 K=2 周（裁决基线），不再按 90–94/≥95 分档。触发周照常工作/计薪，下一周开局生效，阶段 7 每周末减 1；休养周疲劳 −25、士气 +1 | [DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[DECISION_LOG](../decisions/DECISION_LOG.md)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 限时事件有效期 | 事件从触发周起可响应的周数 | **待标定**；触发当周计入，阶段 7 末到期 | [DECISION_LOG](../decisions/DECISION_LOG.md)、事件模块设计 |
| 关键事件升级门槛 | 哪些事件可配置一次超时升级 | **待标定/内容配置**；最多一次 | [DECISION_LOG](../decisions/DECISION_LOG.md)、事件内容指南 |
| 超时默认分支效果 | 普通事件首次超时自动执行的保守/消极分支效果 | **逐事件配置**；不得统一假设同一惩罚 | [DECISION_LOG](../decisions/DECISION_LOG.md)、事件内容指南 |
| 升级事件违约惩罚 | 升级后再次超时触发的硬性违约效果 | **逐事件配置/待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、事件内容指南 |
| 普通员工磨合损失 | 接手他人已开工工作项时，一次性扣除的产出比例 | **待标定** | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M1 临时公式](../plans/M1_RUNTIME_SLICE.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55)、[#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56) |
| 监督换项目损失 | 监督人员切换项目时的团队级产能损失 | **待标定** | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M1 临时公式](../plans/M1_RUNTIME_SLICE.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| management 磨合减免 | management 能力如何缩放普通人员磨合损失 | **待标定** | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) |
| 团队润滑特性减免 | 团队润滑型特性带来的磨合减免 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56) |
| 磨合总减免上限 | management、团队特性、老搭档减免的合计上限 | **已确认**：普通人员磨合合计最多减免 50% | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md) |
| 团队默契每部加成 | 每多一部共同交付作品带来的磨合减免 | **`[M7_TEMP]` 候选**：50‰/部 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[STAFF_SYSTEM_DESIGN_BASELINE](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) |
| 团队默契统一上限 | 默契对磨合损失的合计减免上限 | **`[M7_TEMP]` 候选**：200‰，低于普通磨合 50% 总上限 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[STAFF_SYSTEM_DESIGN_BASELINE](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) |
| 外派收入 | 外派一周为公司带来多少现金 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 外派经验 | 外派工作对应的能力经验增量 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) |
| 外派持续时间 | 每个外派机会的合同周数 | **临时参考**：约 1–2 周 | [DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[DECISION_LOG](../decisions/DECISION_LOG.md) |

**M5 当前成长口径（ASSUMPTION，2026-12-04 更新）**：

- 主责/协力不新增持久字段：主责由工作项职业映射判定（蓝图 `item.key` 优先、主能力维兜底，见 §3.2），同职业多人时 `allocate()` 用既定排序稳定选出；其余正产出者为协力。
- 同一员工同一能力本周参与多个工作项时取最高系数，不重复叠加，以保持“每个活跃制作周 1.0 EXP”的候选口径；不同能力可分别增长。
- 经验只在 `delta_work > 0` 时产生；临时员工不进入长期成长。升级逐级扣阈值并保留余量，可连续跨级；触顶后停止接收该维度新经验，但保留最后升级余量，其他维度继续。
- 创始员工 +15 潜力、gap≤5 揭示、每次完整交付揭示一维，以及上述主责推导均为局部、可逆、待 #54/M7 标定的实现假设；可通过改 `kernel.cpp`/`runtime.cpp` 常数与对应测试回退，不改变存档字段。

**边界提醒：** 红灯员工本人强制休养，不阻塞公司和其他项目周推进；磨合只影响工作量产出，不直接影响质量；监督换项目的团队级损失与普通人员磨合减免分开计算。

---

## 6. 员工特性、主创相性与标签数值

首版已有八种特性原型：高爆发高消耗型、低波动保底型、带新加速型、团队润滑型、高效率推进型、死线抗压型、慢工打磨型、特定题材专精型。

需要确定的数值包括：

- 每种特性的基础效果幅度、效果对象和作用上限。
- 高爆发高消耗型：产出/质量波动上调幅度、疲劳或其他消耗增幅。
- 低波动保底型：随机波动压缩比例、保底效果强度。
- 带新加速型：新人经验倍率及适用条件。
- 团队润滑型：磨合损失减免幅度及适用人员。
- 高效率推进型：有效工作量提升幅度，以及是否存在明确的质量取舍。
- 死线抗压型：临近期限时的效率、风险或疲劳变化。
- 慢工打磨型：额外打磨投入、质量收益和时间/成本代价。
- 特定题材专精型：题材命中条件、加成幅度和未命中时是否有副作用。
- 里程碑领悟特性的触发条件、概率或确定性规则。
- 八种特性的初始生成概率、职业/能力相关分布。
- 特性之间的组合限制、叠加规则和冲突处理。
- 关键主创相性判定条件、单一主相性效果幅度。
- 理念冲突事件的触发概率、时间范围及选项效果。

**已确认边界：** 立项时只检查监督、脚本主责、作画主责三人；锁定单一主相性，不叠加多个相性。资料库设施与主创相性正交。特性效果不得越过自身作用对象，擅自变成全局加成。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md)、[#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)、[事件模块设计](events/EVENT_MODULE_DESIGN.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md)。

---

## 7. 制作工作量、产能、方针和质量

### 7.1 工作量与生产力

- 各公共制作工作项基础工作量。
- 单集六阶段各工作项基础工作量。
- 不同作品规模的工作量总量和人周需求。
- 目标质量、制作难度、题材和项目规模对应的工作量缩放系数。
- 单人基础周产能及“人周—工作点”换算。
- 六项专业能力对应的产能函数。
- 主责、协力适配后的产能换算。
- 多员工共同制作一个工作项时的分派、取整和剩余量处理。
- 多项目员工竞争时的产能分配边界。
- 不同工作项的制作效率差异。
- 低、标准、高三档投入强度的产能系数。
- 工作量随机波动范围、分布及上下限。
- 工作项完成度、最低交付门槛和关键路径长度。
- 公共制作工作量在项目总工作量中的占比。
- 不同蓝图的总工作量、阶段工作量和依赖图可达性。

**当前实现值登记（2026-12-04，#63）：** 下表是 v4 Runtime 的现值，全部可在 `kernel.cpp` / 蓝图 JSON 逐位核到；对拍基准是新增的 [production-oracle](../../scripts/lib/production-oracle.mjs)，回归是 [production-calibration.test.mjs](../../scripts/production-calibration.test.mjs)（10 条，真实 WASM 逐周对拍）。标定只改代码与本文，不代表已获批准。

| 参数 | 实现值 | 单位 | 生效位置 | 标记 |
|---|---|---|---|---|
| `kPointsPerStaffWeek` | 70 | 工作点/人周 | `kernel.cpp:12` `points_from_capacity` | DEC-STAFF-008 锚点 |
| 产能倍率低档 | S_eff ≤ 60：`650 + trunc((S_eff−30)×350/30)` | ‰ | `kernel.cpp:182-183/196-197` | 除法是 C++ 向零截断，不是向下取整 |
| 产能倍率高档 | S_eff > 60：`1000 + trunc((S_eff−60)×300/40)` | ‰ | 同上 | S_eff=30/60/100 → 650/1000/1300‰ → **45/70/91 点** |
| S_eff 合成 | 有辅 80/20、无辅 85/15（其余六维整除均值） | 点 | `kernel.cpp:21-25` | 与质量账本的百分之一分口径**取整次数不同，不得互推** |
| 周预算口径 | 用**专精工序**能力算预算；每个工作项另按**该工序能力**算周上限 | 点 | `kernel.cpp:405-409 / 417-421` | 两条曲线同名不同输入，是产能折损的主因 |
| 监督执行占用 | 在任监督周预算 `budget / 2` | — | `kernel.cpp:407-409` | DEC-STAFF-008 的 50%，与团队系数独立叠乘 |
| 接手磨合 | 250‰，按老搭档减免抵减：合格主创每对 50‰、封顶 200‰（A/S 级成功交付，同一对不叠加） | ‰ | `kernel.cpp:kSynergyPerVeteranPairPermille/kSynergyCapPermille`、`runtime.cpp:veteran_pairs_for` | `[M7_TEMP]` |
| 监督换项目 | 团队产能 900‰ | ‰ | `kernel.cpp:26/861-863` | `[M7_TEMP]` |
| 加班产能加成 | `kOvertimeBoostPermille` 300‰（费用侧 500‰ 见 §9.3） | ‰ | `runtime.cpp:72-73` | `[PLACEHOLDER]` 待 #59 |
| 交付门槛 | `work_done×1000 ≥ deliver_at×work_total`，`deliver_at` 缺省 1000 | ‰ | `model.hpp:148`、`runtime.cpp:347/386` | 已冻结语义 |
| 标准 TV 工作量 | 公共 4,800 + 单集 2,100（不可外包 580 / 可外包 1,520） | 点 | `docs/blueprints/tv_standard.blueprint.json` | **C++ 侧无常量**，唯一事实源是蓝图 |
| 规模总量 | 10 集 25,800（核心 10,600）／12 集 30,000（核心 11,760）／16 集 38,400 | 点 | 同上 + `tv_medium` / `tv_large` | 由 `scripts/validate-blueprint.mjs` 与本用例双向钉住 |

**#63 的三条实测结论（真实 `advance_week`，seed 20261207，开局四人，非手算）：**

1. **裸产能 ≠ 有效产能。** 开局四人专精裸产能合计 **248 点/周**（77/79/58/73，监督五折后 38），但在只啃不可外包核心项、外包关闭的 12 周排产里实测周产出在 **75–236 点**之间摆动、12 周合计 **1,859 点**。折损来自"周预算用专精能力、单项上限用工序能力"这条双口径，不是疲劳或士气。任何按 `常数 × 周数` 写的产能估算都不成立。
2. **"不可外包 10,600 点"不等于"纯社内可达 10,600 点"。** 标准 TV 单集 580 点核心量里，`composite(80)` 依赖 `coloring`+`background`、`sound_mix(20)` 依赖 `editing`、`delivery_master(20)` 依赖 `sound_control`——四个上游全是可外包项。即 **120 点/集、全片 1,200 点核心量位于可外包项下游**；完全不外包时核心项的可排产上界只有 **9,400 点**（公共 4,800 + 每集 460）。议题正文的"10 集核心量 10,600 当前模型下可达但余量有限"须按此改写。
3. **`plan.outsourcing` 缺省是 `gap_fill`，不是 `none`。** 玩家不签任何外包合同时，阶段 5.5 会自动签约并扣款。因此旧口径里"开局四人 52 周有效核心产能 11,045.6–11,281.3 点"这个区间，既不是纯社内读数（纯社内 12 周实测周均 155 点），也不是含自动外包读数（51 周累计 18,420 点），M7 模拟输入必须按外包开关分成两条序列重新登记。`[M7_TEMP]`

**决定前应查阅：** [蓝图规范](BLUEPRINT_SPEC.md)、[TV 蓝图样例](../blueprints/tv_standard.blueprint.json)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核声明](../../packages/game-core/include/apc/v4/kernel.hpp)、[v4 内核实现](../../packages/game-core/src/v4/kernel.cpp)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55)。

### 7.2 质量样本、聚合与作品评价

- 员工能力对质量样本均值的影响公式。
- 主责/协力/专业适配对质量样本的影响。
- 质量随机波动的范围与分布。
- 不同工作项允许提升的质量维度。
- 六个质量维度在不同阶段的抽样权重。
- 首次接触工作项时质量样本如何写入。
- 后续质量向新样本靠拢的速度。
- 工作项质量传递上限系数和偏移量。
- 工作项按工作量加权时的质量聚合规则。
- 阶段、单集、作品之间的聚合权重。
- 六阶段是否均权及其最终权重。
- 各单集是否均权及特殊规模的权重。
- 六维综合评分到最终质量分的计算方法。
- S/A/B/C/D 评级分数线。
- 企划适配度对评级的加减分或门槛修正。
- 强制交付完成度对最终评价的修正。
- 质量下限、质量封顶、质量上限及异常值处理。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md)、[M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核实现](../../packages/game-core/src/v4/kernel.cpp)、[v4 内核测试](../../scripts/v4.test.mjs)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63)。

### 7.3 交付、延期和打磨

- 每个工作项的最低交付比例。
- 各类工作项的交付门槛是否不同。
- 项目整体可交付的门槛完成度。
- 未达最低交付时强制交付的扣罚比例。
- 不同延期周数对应的商业收入折损。
- 合同违约金比例、固定金额或封顶规则。
- 购买档期的费用、可选档期周期和期限。
- 延期对公司声望的影响。
- 延期对特殊授权、活动收入的影响。
- 额外打磨消耗的工作量、时间和现金。
- 打磨带来的质量收益区间。
- 各工作项达到 100% 后是否仍允许继续投入（遵循工作项完成边界）。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[蓝图规范](BLUEPRINT_SPEC.md)、[TV 蓝图样例](../blueprints/tv_standard.blueprint.json)、[#60 声望](https://github.com/zhengmin486/anime-production-committee/issues/60)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 8. 加班、投入强度与制作计划

| 数值项 | 需要确定的内容 | 状态 | 决定前应查阅 |
|---|---|---|---|
| 加班产出增益 | 加班后增加多少工作量 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 加班费用 | 加班补贴、按人/周/项目/工作量计费的口径 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 加班疲劳 | 加班强度对应的疲劳增量 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 连续加班惩罚 | 连续加班时额外疲劳、效率或风险幅度 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 加班质量风险 | 疲劳如何影响质量波动或失误风险 | **待标定** | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58) |
| low 投入系数 | 低强度的产能、制作费和疲劳变化 | **临时参考**：M1 0.8 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核实现](../../packages/game-core/src/v4/kernel.cpp)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| standard 投入系数 | 标准强度的产能和成本基准 | **临时参考**：M1 1.0 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核实现](../../packages/game-core/src/v4/kernel.cpp) |
| high 投入系数 | 高强度的产能、制作费和疲劳变化 | **临时参考**：M1 1.3 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核实现](../../packages/game-core/src/v4/kernel.cpp)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 方针取向数值效果 | quality、schedule、cost 是否只有排序作用，是否存在其他数值 | **待验证**；不得凭空叠加隐藏加成 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md) |
| 项目内定向系数 | 定向目标是否额外改变产能 | **已确认**：不增加额外系数、不增加费用 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md) |

---

## 9. 项目经济、薪资和公司固定成本

### 9.1 员工报酬

- 不同职业核心员工的签约费。
- 不同能力、潜力和履历对应的核心员工周薪。
- 高潜力、稀有特性或高能力候选人的薪资溢价。
- 不同职业的平均工资差异。
- 临时项目员工签约费。
- 临时项目员工周薪。
- 临时员工相对同等核心员工的成本溢价。
- 外派员工报酬、结算方式和到账时点。
- 招聘和签约时的费用支付规则及金额。
- 员工签约费和周薪的金额精度、取整和记账分类。

**已确认**：核心员工签约即入职，当周即可分配；签约费立即入账，首周周薪从签约后的下一次周结算起计提。临时员工绑定项目，签约费和周薪均归属合同项目。

**当前实现值登记（2026-12-04，#64）：** 对拍基准是新增的 [economy-oracle](../../scripts/lib/economy-oracle.mjs)，回归是 [economy-calibration.test.mjs](../../scripts/economy-calibration.test.mjs)（9 条，真实 WASM 逐条流水对账）。

| 参数 | 实现值 | 单位 | 生效位置 | 标记 |
|---|---|---|---|---|
| 开局现金 | 10,600,000 | 元 | `runtime.cpp` initialize | M0 冻结（2026-12-06 由 14,000,000 调整） |
| 开局四人周薪 | 44,600 / 45,200 / 42,800 / 44,600，合计 **177,200** | 元/周 | `runtime.cpp` initialize | 走招聘同一公式，不再手写档位 |
| 招聘核心周薪 | `20,000 + 主能力 × 300` | 元/周 | `runtime.cpp:840-841/909` | `[PLACEHOLDER]` |
| 临时员工周薪 | 上式 × 120% | 元/周 | `runtime.cpp:1030` | 相对核心的 20% 溢价，未登记过 |
| 临时员工签约费 | 周薪 × 2 | 元 | `runtime.cpp:1030` 附近 | 即时入账 |
| 工资分桶 | 核心进 `salary`、临时进 `temporary`；分配到项目的按 `assignment_work_id` 归项目账 | — | `runtime.cpp:6548-6556` | DEC-ECON-001 |

**口径统一（2026-12-06）：** `content/opening/starting_team.json` 的四人与 V4 Runtime 开局名册同一批（陆知远 / 程野 / 温以宁 / 苏迟），周薪合计 177,200 元/周、期初现金 10,600,000，均与 Runtime 逐值一致；内容侧 880,000 元/周的旧候选与 M0 的 786,000 手写口径一并作废。`validate-content-assets.mjs` 复核该文件自身现金流与 `kernel.cpp` 三张表，`economy-calibration.test.mjs` 额外守住"内容侧与运行时同数"。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)、[DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

### 9.2 项目直接制作成本

- 核心员工周薪分摊到项目的计算方式。
- 临时员工签约费和周薪的项目成本。
- 外包费用。
- 加班附加费用。
- 不同投入强度的每周制作费。
- 不同工作项、不同规模作品的基础制作成本。
- 项目因延期产生的额外工资和制作成本。
- 项目级商业/档期支出。
- 特殊商业机会前置费用。
- 自主原创草稿开发费及扣费时点。
- 制作费收入与实际制作成本的差额、制作毛利及亏损幅度。

**已确认成本分类**：项目直接制作成本包括核心员工分摊周薪、临时员工签约费及周薪、供应商外包费用、加班溢价，以及有成员在制项目的周制作消耗（含加班/打磨附加）；电视服务等项目级商业/档期费用另列；闲置员工工资、公司固定租金和维护费属于公司级成本。2026-12-04 的 DEC-ECON-001 补充同时确认：定金是公司级预付款，接单时抵扣投资额，不进入项目直接成本、不重复计支出。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

**当前实现值登记（2026-12-04，#64）：** 下表全部经真实 `advance_week` 逐周流水逐条对拍，单位一律**元**、频率一律**按周计提**。

| 参数 | 实现值 | 单位 | 生效位置 |
|---|---|---|---|
| 周运营维护 Lv.0–Lv.6 | 200,000 / 350,000 / 550,000 / 850,000 / 1,250,000 / 1,750,000 / 2,450,000 | 元/周 | `kernel.cpp:1110` |
| 周制作费 | base 60,000；`low` 800‰、`standard` 1000‰、`high` 1300‰ | 元/周·项目 | `kernel.cpp:1114-1119`；枚举只有 low/standard/high，其它值静默落回 base |
| 加班附加 | 本周该项目制作费 × **500‰** | 元/周 | `runtime.cpp:73/6492`（产能侧另有 `kOvertimeBoostPermille` 300‰，两者不是一回事） |
| 专项打磨附加 | 本周该项目制作费 × **300‰** | 元/周 | `runtime.cpp:79/6496` `[M7_TEMP]` |
| Lv.0 周固定支出锚点 | 177,200 + 200,000 + 60,000 = **437,200** | 元/周 | 开局四人单项目在制 |
| 设施扩建费 Lv.0→1→… | 0 / 24,000,000 / 48,000,000 / 85,000,000 / 135,000,000 / 210,000,000 / 0 | 元（一次性） | `kernel.cpp:1105`；Lv.1 由首部作品正常直接交付免费发放 |
| 延播费 `request_extension::kExtensionFee/kExtensionWeeks` | 250,000 元一次 + 4 周，仅委员会模式；记 `production`/`detail_type=extension`/`work_id=项目` | 元 | `runtime.cpp:7765-7766` |
| 电视服务费 `kTvServiceFeeTotal` | 600,000 元总额；玩家按投资比例实付 `600,000 × percent / 100`，仅委员会模式；记 `distribution`/`work_id=项目`；已有电视台委员会成员时免费 | 元（一次性） | `runtime.cpp:112/8259-8270`；DEC-COMM-002 |
| 固定前置商业成本 `fixed_prelaunch_cost` | 缺省 = 制作费 × 10%（企划可显式覆盖）；结算时按可支付额记 `distribution`，超出记 `*_waived` | 元 | `runtime.cpp:186-187`；DEC-COMM-008、DEC-FINANCE-002 |
| 强制交付扣罚 | 制作费 × (1 − 门槛完成度) × **300‰** ＋ 质量违约（每低 1 分 20‰，封顶 300‰） | 元 | `runtime.cpp:4335/4768-4775` |
| 中止（承制、已完成 >50%） | 退款 = 制作费 × 剩余比例；≤50% 时改罚 150‰ | 元 | `runtime.cpp:4860-4866` |

**归因边界（2026-12-04 收口）：** 上表周制作费、加班附加、打磨附加均记 `category=production`、`work_id=项目`，进入项目成本聚合与 `finance_summary`；定金同样借 `production` 类目，但 `work_id=null`，只作公司级预付款，接单时抵扣投资额，不进入项目直接成本、不重复计支出。因此 `report.funds.costs.production`（只含项目周制作消耗等）与账本 `category=production` 的全量之和仍是两个口径，按 D-13 登记、由 DEC-FINANCE-003 长期保留，不得相互冒充，也不得相加后称为项目制作成本。

**#64 的登记项（第 1、3 条已修复，第 2 条按 D-13 保留登记）：**

1. ~~**打磨是阶段 2 预检的第六项刚性支出，却没有回执桶。**~~ **已修复（#170，2026-12-04）**：`report.funds.costs` 由五桶补为六桶，新增 `polish`，与阶段 2 预检共用同一份 `compute_rigid_weekly_costs`；DATA_DICTIONARY §3.6 同步改为六桶之和，回归用例改为断言两者恒等。
2. **定金借用 `production` 类目且不带项目归属。** `lock_offer` 记 `w{week}.production.{offer_id}.deposit`、category=`production`、`work_id=null`，于是回执的 `costs.production`（只含周制作费）与账本 `category=production` 之和不同口径。体系核对已把完整 category 对账边界登记为 D-13，本批不重复开项。
3. ~~**截止周强制交付的扣罚没有可支付额封顶，会把公司永久卡在同一周。**~~ **已修复（DEC-FINANCE-002，2026-12-04，issue #63/#64）**：`settle_project` 的现金封顶参数改为 `cash_capped`，`advance_week` 到期周的自动结算（`completed` 与 `deadline`）与 `bankrupt/time_limit` 终局共用「现有现金 + 本次商业收入」上限；固定前置成本与扣罚只收可支付部分，超出分别记 `*_waived`，公司按真实周推进，零现金的下一周走 §14.7 破产终局。玩家主动 `deliver_work` 与 voluntary 主动关闭仍原子拒绝。回归见 `scripts/economy-calibration.test.mjs` 的两条「#64 …封顶，公司不再卡死」用例。

### 9.3 公司固定成本

- 初始现金。
- 初始核心员工人数及总周薪。
- 公司固定运营成本。
- 办公场地租金。
- 办公场地扩容的一次性搬迁费（2→4 槽、4→6 槽；不设置声望硬门槛，允许跨级直达目标规模）及扩容后的每周基础房租增量；租金增量从扩容确认后的下一次周结算起计提。
- 行政、人事及其他固定支出。
- 不同公司规模下的固定成本增长。
- 闲置员工工资。
- 设施维护费（需与各设施参数表保持一致）。
- 固定费用按现行八阶段正常周结算口径计提；当前版本不存在危机周计提规则。
- 公司规模改变时的费用变化。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[#61 公司](https://github.com/zhengmin486/anime-production-committee/issues/61)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

### 9.4 经济模型目标指标

以下是经济标定目标或讨论基准，不是每个项目的固定结算公式：

| 指标 | 当前目标/讨论范围 | 状态与查阅 |
|---|---:|---|
| 标准顺利承制项目直接制作成本 / 制作费 | 65%–75% | **目标区间**；[DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 承制项目制作毛利率 | 25%–35% | **目标区间**；[DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 扣除公司固定开支后项目净现金增长 | 15%–25% | **目标区间**；[DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 表现不佳委员会项目投资本金损失 | 30%–60% | **风险目标范围**；[DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| A+/S 级委员会项目目标净收益 | 同规模承制路线净回报的 4–8 倍 | **头部目标，不是保证值**；[DECISION_LOG](../decisions/DECISION_LOG.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |

---

## 10. 未来更新候选：融资与限时资金危机机制

> 本节仅保存未来可能重新评估的参数方向，不属于首版规则、当前 M2.5 验收或现阶段平衡标定。当前执行 DEC-FIN-002/003：预检不足直接破产。

- 危机触发条件与强制费用缺口判定。
- 危机期限：进入危机后允许自救的周数。
- 初次危机期限与再次进入危机是否相同。
- 融资额度上限计算公式。
- 声望、作品履历、当前负债对融资额度的影响权重。
- 不同融资来源的基础额度和额外条件。
- 贷款利率及利率单位。
- 贷款期限。
- 每周固定还款额的计算方式。
- 还款开始周及还款周期。
- 利息按本金、剩余本金还是其他基数计提。
- 多笔贷款的还款和利息合计规则。
- 资金恢复正常的预检阈值。
- 危机期限届满后的破产判定参数。
- 危机期间固定成本变化（工资、运营、还款与利息）。
- 交付结算后余额为负时进入危机的判定方式。

**本节状态：未来候选而非已确认规则。** 危机期限、负现金语义、融资、自救动作与危机周固定成本计提均未纳入当前版本；任何恢复方案必须重新提交规则变更并通过原子性与经济平衡审查。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md) 的 Finance/危机章节、[M0 契约](M0_CONTRACT_FREEZE.md)、[#61 公司](https://github.com/zhengmin486/anime-production-committee/issues/61)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 11. 市场、企划生成、招聘和 Scout

### 11.1 市场企划池与生成分布

- 每周生成多少新企划。
- 每周保留、替换多少旧企划。
- 不同规模企划的出现权重。
- 不同题材的出现权重。
- 不同目标质量等级的出现权重。
- 不同预算、工期和工作量的分布。
- 不同企划来源（市场、原创、IP 上门、员工提案）的生成比例。
- 公司声望对企划质量、规模和数量的影响。
- 公司资金对可出现企划规模和预算的影响。
- 市场题材热度对企划供给的影响。
- 普通企划自然有效期。
- 急单、稀缺项目的短有效期。
- 市场竞争公司对企划的抢单概率或竞争强度。
- IP 上门企划出现概率。
- 市场候选的重复率和题材多样性。

**已确认边界：** 企划市场固定 4 槽、初始生成 4 个，每周只补空槽且至少 2 个可立即承接；未过期企划保留，锁定企划继续占原槽。普通企划有效期等细节应以最新正式决策与 Market 契约为准，不直接照搬历史提案。招聘市场的四个候选人展示槽与企划市场独立。

**当前实现值登记（2026-12-04）：** 下列数值已在运行时生效但本节此前未登记取值，位置见 `runtime.cpp:1113-1195`。

| 参数 | 实现值 | 单位 | 标记 |
|---|---|---|---|
| `kExpiryMin` / `kExpiryMax` | 1–3 | 周 | `[PLACEHOLDER]`（STATUS-49 确认范围） |
| `kFixtureExpiresWeek` | 3 | 周 | `[PLACEHOLDER]`；**与上一条并存两套到期口径**，见体系核对 C-11 |
| `kProposalChancePercent` | 40 | % | `[PLACEHOLDER]`（#146 外部提案槽每周生成概率） |
| `kOfferGenres` | action/fantasy/scifi/daily/idol/sports 六题材**等概率** `sub%6` | — | 未标；题材权重分布从未登记 |
| `kCompetitorSeats` / `kCompetitorSeatChancePercent` | 2 / 65 | 家 / % | `[M7_TEMP]`（DEC-MARKET-006） |
| `kCompetitorPressureBase/StepPermille` | 200 + 100k，k<4 → 200..500 | ‰ | `[M7_TEMP]` |
| `kReputationSqueezeDivisor` / `kMarketReputationCeiling` | 100（2..5 点/轮）/ 120 | 声望点 | `[M7_TEMP]` |
| `kCompetitorNames` | 6 个名称硬编码于 .cpp | — | 未标，与 DEC-PARTNER-001 目录化取向不一致 |
| 热度档 `heat_factor` | **已改为加权**：`heat_factor` 按题材映射权重对四维度加权求均值，档位值 boom 1200 / high 1100 / mid 1000 / low 900；维度缺失或档位非法时剔除该权重后归一化，未映射题材返回中性 1000（`runtime.cpp` `heat_level_permille` / `heat_factor`） | ‰ | `[M7_TEMP]`；C-17 落地后不再用同名兜底 |
| 题材 ↔ 热度显式映射 `kGenreHeatWeights` | 见 §11.1.1（每组权重和 1000‰，六题材全覆盖、四维度全被引用） | ‰ | `[M7_TEMP]` 候选权重，未冻结 |
| 市场热度刷新 | **已接入**：`weekly_market_step` 每轮按 `(seed, week, 维度)` 坐标抽四档（`Stream::market` + `purpose=hash('heat')` + `index=hash_text(维度)`），与 `market-oracle.heatLevel`/`nextHeat` 同式同坐标；档位未变的维度保留原 `changed_week` | — | C-17 落地；M0 声明的 `"market/heat"` 坐标已有 Runtime 消费者 |
| `initial_market` 开局题材 | 四个开局企划改为合法题材：星海邮差 `scifi`、雨夜食堂 `daily`、机甲夏令营 `action`、无声的告白 `idol`（原先误用热度维度名当题材） | — | `[M7_TEMP]` 内容基线；两个社区（题材/热度）自此不混用 |
| 应急外包 `kOutsourceModeEmergency` | 速度 135‰、价格 140‰ | ‰ | 未标；`supplier.test.mjs:75` 断言的是 40% 加价 |
| 整集打包 `kPackagePricePermille/kPackageMinCapacity/kPackageCoverageThresholdPermille` | 单价 1200‰、供应商周产能门槛 40 点、覆盖率阈值 700‰ | ‰ / 点 | `runtime.cpp:1317-1319`；700‰ 为 `[M7_TEMP]`，单价与门槛仍为 `[PLACEHOLDER]` |
| 不可外包比例 ±5% 微扰 | **已接入**：`generate_offer` 独立稳定子坐标 k=11，`signed_delta(sub(11), 5)` → 基准点数 ×(100±5)/100 四舍五入，钳到 [100, total_work]；`market-oracle.generateOffer` 同式（内容模板路径原有 k=8 微扰保留） | % | `[M7_TEMP]`；DEC-MARKET-003 原唯一未接入轴，#59 已接入，待 M7 标定幅度 |

#### 11.1.1 题材 ↔ 热度显式映射（C-17，2026-12-04 zm 裁决落地）

两套分类不合并、不改名：`kOfferGenres`（`action/fantasy/scifi/daily/idol/sports`）表示作品题材，`market.heat` 的 `sf/drama/family/romance` 表示市场需求维度。两者只经下表关联，禁止依赖字符串同名、默认值或隐式 fallback。权重为 `[M7_TEMP]` 候选内容，不构成本轮市场平衡结论。

| Offer 题材 | 热度维度权重（‰） | 代表性作品例子 |
|---|---|---|
| action 动作 | sf 600 + drama 400 | 机甲夏令营（开局 OVA-small） |
| fantasy 奇幻 | family 500 + drama 300 + romance 200 | 内容目录覆盖，暂无固定开局样本 |
| scifi 科幻 | sf 800 + drama 200 | 星海邮差（开局 TV-小） |
| daily 日常 | family 400 + romance 400 + drama 200 | 雨夜食堂（开局 OVA-large） |
| idol 偶像/青春 | romance 600 + drama 200 + family 200 | 无声的告白（开局短篇-small） |
| sports 体育 | drama 600 + family 400 | 内容目录覆盖，暂无固定开局样本 |

**覆盖检查：** 六个题材全部有非空映射；四个维度全部被至少一个题材引用；每组权重和均为 1000‰。运行时 `INV-01 market.heat 含非热度维度键` 拒绝把题材名写进 heat，前端 `isV4Market` 同口径。

**未完成项：** fantasy 与 sports 尚无固定开局样例，仅由生成器与内容目录覆盖；权重是候选值，M7 统一标定时按市场受众数据再调整，当前不得作为已生效的市场平衡证据。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)。

### 11.2 招聘池与 Scout

- 常规招聘池容量。
- 常规招聘池每周轮换人数。
- 常规候选人职业分布。
- 候选人能力分布。
- 潜力分布。
- 特性分布。
- 不同稀有程度候选人的出现概率。
- Scout 单次费用。
- Scout 对能力、职业或潜力分布的定向修正幅度。
- 定向职业和定向能力对候选池分布的影响。
- 候选人签约窗口长度。
- 保底计数起点、触发阈值、重置条件和共享规则。
- 员工提案的生成数量、触发节点和出现概率。
- 员工提案与常规招聘池之间的候选人重复控制。

**已确认边界：** 常规招聘池每周部分轮换；Scout 为付费即时服务，首版每周最多一次，候选人有 1–2 周限时签约窗口；员工提案不成为免费人才生成渠道。具体池容量、概率和费用待标定。

**当前实现值登记（2026-12-04，全部 `[PLACEHOLDER]`，未冻结）：** 下列数值已在 `runtime.cpp:828-840` 集中配置并已进运行时，但本节此前只写「待标定」而无任何取值，按 §24 第 1/2/5 条补登。标定只改代码与本文，不代表已获批准。

| 参数 | 实现值 | 单位 | 生效位置 |
|---|---|---|---|
| `kScoutFee` | 50,000 | 元/次 | `scout` |
| `kScoutCount` | 1 | 人/次 | `scout` |
| `kScoutWindowWeeks` | 2（取「1–2 周」讨论范围上限） | 周 | `scout` 签约窗口 |
| `kPoolCap` | 6 | 人 | 常规池上限 |
| `kRotateCount` | 2 | 人/周 | 每周部分轮换 |
| `kReappearCooldownWeeks` | 2 | 周 | 被换下后回自由池冷却 |
| `kFreePoolCap` | 8 | 人 | 自由池写回上限，超出丢最旧 |
| `kSsrRate` / `kSrRate` | 30 / 150 | ‰ | 稀有度概率 |
| `kPitySr` / `kPitySsr` | 10 / 50 | 次 | 保底计数；只存 `recruitment.pity`，无计数器入档 |
| `kSigningFeePerAbility` | 1,000 × 能力值 | 元 | 签约费 |
| `kSalaryBase` / `kSalaryPerPrimary` | 20,000 基础 + 300 × 主能力 | 元/周 | 周薪 |

**未收口项**：Scout 窗口只取了上限常数，「1–2 周」的范围未落地为可调参数；上述 15 个值使用 `[PLACEHOLDER]` 而非 `[M7_TEMP]` 标记，因此**未进入** [M7 场景输入包](../evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md) 的已登记区间，见 [体系核对](../evidence/NUMERICAL_CALIBRATION_PREM7_AUDIT_2026-12-04.md) §12 C-10。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)。

### 11.3 企划定金锁定

- 定金金额的取整规则。
- 同时存在多项对应前期费用时的抵扣顺序。

**已确认：** 锁定期 2 周；提前 1 周提醒；接单时定金 100% 抵扣对应立项保证金或前期费用；逾期不退；同一企划终身最多锁定一次，不允许续锁。

**已冻结：** 普通企划定金 5%、IP 上门企划 10%；DEC-PROD-006 的 TV-小另按 5.5% 分档。计算基数为企划生成时固定的基础立项费用，不随后续预算调整变化。`deposit_rate_permille` 与 `deposit_amount` 是生成时冻结的快照，适用于按矩阵分档的定金，不以统一 5% 覆盖 TV-小。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)。

### 11.4 自主原创企划

- 创建原创草稿所需的基础声望门槛。
- 草稿开发费金额。
- 草稿开发费扣费时点。
- 原创正式立项所需的制作预算、投资本金和其他应付款。
- 原创企划的题材、规模、目标质量和工作量生成分布。
- 企划会议室等设施对原创筹备消耗的降低幅度。

**已确认：** 草稿创建与正式开工分两级准入；创建草稿不检查全部投资资金；正式开工时检查全部应付款。草稿开发费金额和扣费时点仍待标定。

**当前实现值登记（2026-12-04，全部 `[PLACEHOLDER]`）：** 下列常量已在运行时集中配置，但此前只在正文写“待标定”。`draft_budget/draft_weeks` 是草稿生成时的合同预算与工期，不是草稿开发费；草稿开发费当前记 `development_fee=0`。

| 参数 | 实现值 | 单位 | 生效位置 |
|---|---|---|---|
| `kDraftMinReputation` | 120 | 声望点 | 原创草稿创建、员工原创提案采纳 |
| 草稿合同预算 | OVA/短篇/TV 仍按 `draft_budget(scale)`；电影按所选正式矩阵档位取 140M/256M/444M，默认中型 256M | 元 | `runtime.cpp` `build_custom_draft` |
| 草稿工期 | OVA/短篇/TV 仍按 `draft_weeks(scale)`；电影按所选正式矩阵档位取 36/48/64 周，默认中型 48 周 | 周 | `runtime.cpp` `build_custom_draft` |
| 草稿开发费 `development_fee` | 0（未冻结，也未扣费） | 元 | `runtime.cpp:1605/7571` |

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[PRODUCT.md](../archive/legacy/PRODUCT.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)、[#60 声望](https://github.com/zhengmin486/anime-production-committee/issues/60)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 12. 公司声望与组织成长

- T0–T7 八档声望区间与行业定位（T0 0–99、T1 100–249、T2 250–599、T3 600–1,999、T4 2,000–9,999、T5 10,000–59,999、T6 60,000–299,999、T7 300,000–1,000,000+）。
- 1,000,000（1M）作为长期巅峰标杆；声望无硬上限。
- 作品评级 C/B/A/S 的标准 TV 正向基准值：550 / 2,400 / 9,000 / 26,000；当前为校准基准，须经 520 周多项目模拟调整。
- 微型/短篇、小型/迷你、标准 TV、大型/长篇的 ScalePermille：350 / 650 / 1000 / 1600。
- 准时交付、轻微延期、严重延期达标、强制交付的履约修正比例与判定边界；DEC-REP-002 已冻结互斥层级，具体比例仍待 M7 模拟验证。轻微延期为原始截止日后第 1–2 周，严重延期达标为第 3–4 周，四周延期结束仍未达标则强制交付（边界为 `[M7_TEMP]`）。
- 正向与负向声望增量按“基准 × 规模系数 / 1000，再 × 履约比例或阶段倍率 / 1000”逐段向零截断；该取整规则已由 2026-12-05 裁决冻结。
- 严重延期与强制交付的负面基准、中度扣分相对重扣的比例，以及一次事故的可恢复周期。
- **不设置高声望正向收益递减**：同一作品按评级、规模和履约状态计算出的正向收益，不因当前声望高而打折。
- 轻扣、重扣、顶格重罚的标准 TV 基准扣分：-1,500 / -12,000 / -35,000。
- 四段式扣分倍率：早期 0.03/0.08/0.10；中期 0.25/0.50/0.70；成熟期 0.75/1.15/1.40；巨头期 1.50/2.00/2.20。
- 重大行业事件、合作履历里程碑等额外声望来源的触发条件、数值和频率。
- 声望对人才招募、商业/IP 项目、合作机会、媒体关注与作品初期曝光的影响阈值和曲线。
- 市场企划质量/规模、供应商目录、原创草稿等待标定声望门槛；应与新八档尺度对齐。DEC-COMM-001 已冻结的代理声望门槛继续有效，是否调整须另行裁决。
- 公司规模、核心员工编制成长节点及其与声望的关系；规模与声望解耦，规模本身不直接兑换声望。
- 多项目经营下的十年作品总交付量与声望落点：12–18 部仅作为单条制作线的原估算，不作为公司总产量目标；分别模拟单线、轻资产多开、全社内多开。
- 普通经营路线 520 周落入 T6、优秀玩家冲击 T7/1M 的节奏是否成立；通过多线产能、作品评级分布、作品规模、事件/里程碑收益和负面事故频率共同校准。

**已确认结构：** T0–T7 八档、1M 巅峰标杆与作品规模系数 350/650/1000/1600。

**已确认边界：** 初始声望 100、最低 0、无自然衰减、无硬上限；公司规模与声望解耦；商业亏损和成本超支本身不直接扣声望；商业收入/热度暂不作为声望收益乘数；不设置高声望正向收益递减；设施购买、建设、升级和办公场地扩容不以声望作为硬性门槛；合作伙伴好感度与合作次数/历史均保留。

**当前校准基准（非最终平衡值）：** C +550、B +2,400、A +9,000、S +26,000（标准 TV）；DEC-REP-002 互斥履约层级为正常 100%、轻微延期 70%、严重延期达标 0% 且中度负面、强制交付 0% 且严重负面、中止/违约顶格重罚；轻扣/重扣/顶格重罚 -1,500/-12,000/-35,000 及四段式倍率。议题正文早期登记的“严重延期/强制交付 30%”已被 2026-12-02 的 DEC-REP-002 取代，不再作为实现依据。

**实现状态（2026-12-07，M7 模拟前收口）：** Runtime 与参考实现已对齐；履约边界按 2026-12-05 裁决修正，数值仍保留 M7 候选状态。

- 公式：`packages/game-core/src/v4/runtime.cpp` 的 `positive_reputation_delta` / `negative_reputation_delta` / `classify_fulfillment`；逐位参考 `scripts/lib/reputation-oracle.mjs`。
- 规模系数：short 350、ova 650、tv 1000、movie 1600；未知规模按 1000。
- 正向：评级基准 × ScalePermille，再乘履约比例（正常 1000‰、轻微延期 700‰、其余 0），逐段整数截断。
- 负向：轻扣/重扣/顶格重罚基准 × ScalePermille × 四段阶段倍率，逐段整数截断；最终声望不低于 0。中度扣分（严重延期达标）当前取重扣基准的 500‰，标准 TV 为 -6,000，`[M7_TEMP]`，并须始终轻于强制交付的重罚。
- 质量未达 Q_min：抑制本条交付的正向收益，并另记 -5～-10 的 Q_min 扣分；不把同一交期事实再次作为事故扣分。
- 履约可达性：委员会 `request_extension` 一次性增加 4 周；原始截止日后第 1–2 周经 `deliver_work` 交付为轻微延期，第 3 周可经 `deliver_work` 严重延期达标，第 4 周可由到期周自动结算为严重延期达标；同一到期周门槛未达则由 `advance_week` 强制交付。对应真实 Runtime/WASM 路径由 `scripts/reputation-calibration.test.mjs` 覆盖。
- 取整规则（已冻结）：`base × scale / 1000` 后再次 `× 修正 / 1000`，全部向零截断。该顺序与一次性乘除可能差 1 点，已由 `scripts/reputation-calibration.test.mjs` 的 C/short/700‰ 样例守住；各实现不得自行改为四舍五入。
- M7 输入：`scripts/lib/m7-scenarios.mjs` 已登记终局/峰值声望、档位、正负累计、强制/延期/Q_min 事件计数，以及普通路线 T6、熟练路线 T7、1M 长期标杆的运行前目标，全部 `M7_TEMP`。12 周预演不判定这些目标；正式 520 周模拟须在负责人授权后执行。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[#60 声望](https://github.com/zhengmin486/anime-production-committee/issues/60)、[#61 公司](https://github.com/zhengmin486/anime-production-committee/issues/61)。

---

## 13. 六项设施的成本、效果和升级数值

| 设施 | 需要标定的数值 | 决定前应查阅 |
|---|---|---|
| 休息与保健角 | 建设成本、周维护费、疲劳恢复量、高强度工作耐受加成、触发条件和上限 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#62 设施](https://github.com/zhengmin486/anime-production-committee/issues/62) |
| 作画工作室扩建 | 建设成本、周维护费、行政/工位摊销降低量、社内作画协同收益和规模适用范围 | 同上 |
| 创作资料库 | 建设成本、维护费、趋势情报刷新周期、命中概率、质量下限兜底幅度、效率辅助幅度 | 同上、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 社内摄影与合成室 | 建设成本、维护费、每周社内产能、外包替代收益、适用工作项 | 同上、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 企划与委员会会议室 | 建设成本、维护费、额外企划强留名额、原创筹备消耗降低幅度、伙伴匹配加成 | 同上、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 社内试片与音控室 | 建设成本、维护费、声音/母版品控收益、返修风险降低幅度、供应商波动降低幅度 | 同上、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |

通用设施参数还包括：

- 建设周期。
- 升级成本。
- 升级后效果强度。
- 升级的开放条件。
- 是否存在升级带来的维护费变化。
- 投资回收周期。
- 同类设施投资收益是否存在边际递减。
- 设施效果的上限和叠加限制。
- 不建设设施时的替代路线成本与产能。

**已确认边界：** 首版六项设施；同类每家公司最多一座；初始设施槽 2 个，办公场地扩容后可扩至 4/6 槽，不设置声望硬门槛；建设期间占槽，升级不额外占槽；设施不垄断基础玩法资格、不形成全员通用百分比加成；建设和升级均为可选长期投资。建设期曾以 2 周作为暂定值，须在设施标定中核定。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[#62 设施](https://github.com/zhengmin486/anime-production-committee/issues/62)。

### 13.1 M7 V1 设施效果首版值（2026-12-13，全部 `[M7_TEMP]`，未冻结）

按 DEC-FACILITY-001/002 走 A 接入，六设施各有确定作用对象，统一走有效能力/效率入口，不做全员通用乘数。
成本与周维护见 `runtime.cpp:kFacilityBuildCost/kFacilityWeeklyMaintenance`；Lv.2 效果与维护按 `kFacilityEffectUpgradePermille=1800`（1.8×）放大，整数截断。

| 设施 | 建设费 / 周维护 | V1 定向效果（Lv.1，全部 `[M7_TEMP]`） | Runtime 消费者 |
|---|---|---|---|
| `rest_corner` 休息与保健角 | 15M / 1.2M | 常规周疲劳额外恢复 −2、红灯阈值 90→95 | `runtime.cpp:compute_facility_effects` → 阶段 5 疲劳结算 / `forced_rest_weeks_for_fatigue` |
| `animation_studio` 作画工作室 | 30M / 2.0M | 作画/动画工序社内产能上限 +100‰，须核心编制 ≥8 人才生效 | `kernel.cpp:facility_capacity_permille` → `allocate` 的 `weekly_cap` |
| `reference_library` 创作资料库 | 25M / 1.8M | 脚本/企划（planning）工序样本下限 +3 分 | `kernel.cpp:quality_sample` 的 `sample_floor_delta` → `apply_production` |
| `inhouse_photography` 社内摄影合成室 | 35M / 2.5M | 摄影/剪辑工序社内产能上限 +100‰ | 同 `animation_studio` 入口，按 `photography` 工种 |
| `planning_room` 企划与委员会会议室 | 40M / 2.8M | 本周到期企划确定性续期 +1 周、原创筹备预算 −200‰ | `runtime.cpp:weekly_market_step` / `create_custom_draft` |
| `screening_room` 社内试片音控室 | 50M / 3.0M | 声音工序打磨修复系数 80‰→120‰ | `kernel.cpp:apply_polish` 的 `recovery_permille` |

- 维护费并入 `compute_rigid_weekly_costs` 的 `operations`，与工资/制作费一起受 DEC-FIN-003 周原子预检。
- `facilities`/`office_tier` 为可选字段（缺省 `[]`/0），`schema_version` 保持 2；效果只读这两个字段，不改字段形状。
- 预览 `preview_next_week` 与周结算共用 `compute_facility_effects`，玩家看到的分派/打磨预测与实际一致。
- 数值来源：[数值体系 V1 方案](../plans/NUMERICAL_SYSTEM_V1_2026-12-12.md) §4；状态盘点：[议题 #357](../evidence/ISSUE357_NUMERICAL_STATUS_2026-12-13.md)。
- **未标定**：升级开放条件、建设周期的实际等待、同类叠加边际递减、投资回收周期均仍未标定，交精细调整议题；本节值不得写成冻结规则。

---

## 14. 供应商、外包和整集协力

### 14.1 供应商目录数值

- 供应商初始专业能力。
- 供应商质量水平。
- 供应商制作速度。
- 供应商每周总产能。
- 供应商报价单价。
- 供应商可靠性。
- 不同供应商档次的属性分布。
- 供应商专业方向和可承接工作项范围。
- 供应商目录解锁周或声望门槛。
- 供应商稀有度及出现概率。

### 14.2 外包合同数值

- 不同工作项的外包基础单价。
- 普通外包费用。
- 紧急外包溢价。
- 外包合同总工作量。
- 外包每周承诺产能。
- 合同交付期限。
- 供应商产能在多个合同之间的占用和释放。
- 供应商能力对工作项产出和质量的贡献函数。
- 外包交付可靠性、延期概率和失败概率。
- 失败或逾期后已支付费用的损失规则。
- 多供应商拆分工作项时的协同损耗。
- 整集打包相对分项外包的价格溢价。
- 整集打包要求的最低能力和周产能。
- 外包项目在交付、中止、公司关闭时的成本处理。

### 14.3 外包覆盖度与质量边界

- 外包覆盖比例的分母定义。
- 工作量如何归一化为覆盖比例。
- 第 2–5 阶段可外包工作项的覆盖统计。
- 达到何种实际外包比例触发整集 B 级封顶。
- 多供应商拆分工序协同损耗的触发条件和幅度。
- 外包质量贡献与供应商质量上限。
- 整集打包成本相对分项外包的差额。

**已确认边界：** 整集协力只覆盖单集第 2–5 阶段；第 1 阶段核心创作和第 6 阶段最终母版把关留在社内；整集打包必须完整预检、一次性成功或失败；质量封顶按实际外包覆盖程度判断，不得因拆单规避。

**已确认覆盖率算法：** 对单集第 2–5 阶段内所有允许外包 WorkItem，分母为其 `work_total` 总和；分子为这些工作项上外部供应商实际有效交付点数总和（跨供应商累计）。公共制作与第 1/6 阶段不计入分母；未交付的签约量、合同金额和合同数量均不计入分子。覆盖率 = 外部实际有效交付点数 / 允许外包工作项总量。全部允许外包工作项均由外部完成时直接触发 B 级封顶。

**临时参数：** ≥70% 作为 `[M7_TEMP]` 首版候选阈值使用；不是最终冻结值，交由 M7 统一校准。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 15. 委员会投资、渠道与常规商业收入

### 15.1 已确认的结构性数字

| 数值项 | 当前值 | 状态 |
|---|---:|---|
| 委员会总投资池 / 制作费 | 2 倍 | **已确认** |
| 制作费 / 总投资池 | 50% | **已确认**，为游戏参数，不是行业定律 |
| 玩家投资比例 | 10%–100%，按 10% 递增 | **已确认** |
| 委员会商业收益分配 | 按投资比例 Pro-rata | **已确认** |
| 电视无播出倍率 | 100% | **已确认** |
| 普通电视播出倍率 | 115% | **已确认** |
| 电视台成员强力播出倍率 | 125% | **已确认** |
| 购买优质/黄金档倍率 | 130% | **已确认** |

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)。

### 15.2 六个商业窗口的收入模型

六个窗口分别需要确定：

- 国内配信：基准收入、作品评价权重、大众人气权重、题材适配、热度系数。
- 海外发行：基准收入、硬质量权重、动作/奇幻/科幻等题材适配、海外市场规模。
- 玩具/周边：基准收入、题材适配、热度影响、波动幅度。
- 音乐：基准收入、音乐/演出质量权重、偶像/音乐题材加成。
- 电视播出：基础版权收入、档期费用、曝光带来的其他窗口增益。
- BD/DVD：基准收入、核心受众口碑权重、硬质量权重、制作公司实际留存比例。

六个窗口共同需要确定：

- 各窗口基准收入的相对体量。
- 每个窗口使用的质量维度和权重。
- 作品评价等级对收入的映射函数。
- 大众人气、核心口碑、硬质量的不同作用。
- 题材适配加减成。
- 市场热度四档对各窗口的不同影响。
- 公司声望对收入的影响。
- 商业潜力和受众基础的计算。
- 收入随机波动范围和分布。
- 收入是否存在最低值、封顶或边际递减。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[委员会商业审计](../reviews/COMMITTEE_BUSINESS_AUDIT.md)、[行业研究](../research/INDUSTRY_RESEARCH.md)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)、[#65 IP](https://github.com/zhengmin486/anime-production-committee/issues/65)。

### 15.3 渠道开放、代理与电视服务

- 电视服务购买价格。
- 电视服务的费用与曝光回报。
- 自带电视台委员会成员时的免费播出价值。
- 电视倍率适用窗口的计算边界。
- 项目电视服务费用按玩家投资比例承担的金额计算。

**已确认：** 有委员会对应成员时渠道手续费 0%；无对应成员时按公司声望或该类渠道历史成功合作次数取较高档位：声望≥100 或合作≥1 次为普通代理（45%），声望≥190 或合作≥3 次为优质代理（40%），声望≥350 或合作≥5 次为核心代理（35%）。两项条件均不满足时渠道关闭、收入为 0；合作次数按渠道类型独立累计。电视倍率 100/115/125/130 已冻结。

**当前实现值登记（2026-12-04，`[PLACEHOLDER]`）：** 电视服务总额 `kTvServiceFeeTotal=600,000` 元；玩家按投资比例实付 `600,000 × percent / 100`，其余视为委员会共同出资，结算不重复扣款。购买后倍率 1300‰；已有电视台委员会成员时默认强力播出 1250‰ 且免费；外部代理普通播出 1150‰。流水记 `category=distribution`、`work_id=项目`（`runtime.cpp:112/8259-8270`，DEC-COMM-002）。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[委员会商业审计](../reviews/COMMITTEE_BUSINESS_AUDIT.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#60 声望](https://github.com/zhengmin486/anime-production-committee/issues/60)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

### 15.4 委员会中期诉求

- 每部委员会作品实际触发次数。
- 每周/每阶段触发概率。
- 触发时间分布。
- 不同委员会成员诉求的权重。
- 妥协选项增加的工作量、工期、成本和质量影响。
- 妥协选项对商业预期或委员会压力的改善幅度。
- 拒绝选项对合作机会、渠道预期或合作方关系的影响。
- 诉求选项之间的风险和收益差异。

**已确认边界：** 仅委员会项目触发，复用项目事件系统；每部委员会作品最多触发 1–2 次；不设置委员会成员投票或独立复杂政治系统。次数具体选择、时间和概率待标定。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[事件模块设计](events/EVENT_MODULE_DESIGN.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 16. 特殊商业机会

- 不同特殊机会类型的基础出现概率。
- 作品进度达到多少后允许触发。
- 质量/热度预测达到什么门槛后允许触发。
- IP 伙伴主动接洽时的例外概率或条件。
- 游戏联动、活动/演出/先行上映、弹珠机、品牌联名等类型的收益分布。
- 接受机会需要增加的制作工作量。
- 前置费用金额和计算基数。
- 固定授权款和浮动收入的结构。
- 延期导致的固定授权款折损。
- 延期对活动/票房类浮动收入的影响。
- 质量不达标时授权款的折损或归零门槛。
- 中止项目造成的合作方好感变化。
- 特殊商业机会在委员会项目中的投资比例分配口径。

**临时参考：** 普通项目约 50% 制作进度或进入播出期后出现；A 级以上可作为质量门槛起点；延期后固定授权款可能保留约 50%–70%；质量不达标时可能降至约 20%–30% 或归零。这些均不是冻结值。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[委员会商业审计](../reviews/COMMITTEE_BUSINESS_AUDIT.md)、[事件模块设计](events/EVENT_MODULE_DESIGN.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 17. IP、原作适配与系列继承

### 17.1 IP/原作资源数值

- 不同 IP 的基础受众规模。
- IP 初始关注度或商业潜力。
- 题材与目标受众适配系数。
- 原作粉丝基础对国内配信、海外发行、商品化、音乐、BD/DVD 的影响。
- 改编难度和基础工作量修正。
- 改编难度对工期、成本和质量风险的影响。
- IP 授权费用或合作条件。
- IP 企划出现概率、稀有度和供给权重。
- 出版社/IP 伙伴的声望、合作关系和合作条件。
- 原作类型、规模、题材的生成分布。

### 17.2 系列继承

- 前作商业基础对续作的继承系数。
- 更早系列作品对后续作品的长期积累权重。
- 多部前作同时存在时的汇总方法。
- 前作商业表现的衰减曲线。
- 不同续作类型（续作、前传、外传）的继承差异。
- 系列继承与当前热度、声望和题材适配的耦合方式。

**已确认边界：** 首版保留系列关联字段和前作商业基础继承关系；继承制作质量、评级不允许；不加入系列市场疲劳；独立衍生企划、商品化任务及授权开发不纳入首版。

#### 17.2.1 M5 续作商业基数候选参数（M7_TEMP，2026-12-03）

规则口径来自 GAME_RULES「前作积累与续作系数」与 DEC-SERIES-001：每部前作按**只受质量影响的 BD 兑现程度**（`bd_dvd` 渠道的 `quality_factor`）区间换算固定积累值（GAME_RULES 同时规定「BD 销量独立计算，只受作品质量影响；不直接套用商业渠道、题材热度、公司声望或前作商业收入系数」，因此不使用毛收入/潜力之比，否则热度、声望与前作系数会被复利进续作）；最近三部按固定比例加权，加权累计值映射为五档系数；更换主要题材降一档且不低于 -1；作品形式变化不影响；无市场疲劳；制作品质与作品评价独立计算。因此本节数值只进入 `settle_project` 的渠道毛收入，不进入质量、评级或工期。

| 参数 | 候选值 | 单位与位置 | 边界 | 来源 | 不确定性 |
| --- | --- | --- | --- | --- | --- |
| BD 质量兑现率区间门槛 | 300 / 550 / 750 / 900 | ‰；`series_accumulation` 与 `seriesAccumulation`（TS 侧 `SERIES_BAND_RATIO_PERMILLE`） | 门槛递增；输入为 `quality_factor∈[200,1040]`，产出档位 0..4 | GAME_RULES 只固定"按 BD 兑现程度分档"这一结构；具体门槛为 M7_TEMP 工程候选 | 未按 #65 IP 标定，也未在 520 周分布上验证各档命中率（900‰ 需质量均值≥87.5） |
| 前作固定积累值 | 0 / 1 / 2 / 3 / 4 | 无量纲整数；派生量，不落盘 | 由上表区间唯一决定 | GAME_RULES 区间结构 | 直接读 `bd_dvd` 渠道 `quality_factor`；若 #65/#64 改用销量口径需同步四侧 |
| 最近三部权重 | 600 / 300 / 100 | ‰（相对权重，求和后归一）；`SERIES_ACC_WEIGHTS` | 只取最近三部，超出部分不参与 | M7_TEMP 候选（近期主导） | 权重比例、是否应随系列长度变化均未标定 |
| 加权累计→档位门槛 | 800 / 1600 / 2400 / 3200 | ‰（加权平均积累值，四舍五入）；`SERIES_TIER_BOUNDARIES` | 产出档位 -1..3 | M7_TEMP 候选 | 与积累值档位联动，需与 #65 的 IP 生命周期一并复核 |
| 五档系列系数 | 880 / 1000 / 1080 / 1180 / 1300 | ‰；落盘字段 `archive.works[].channel_breakdown[].series_factor` 与结算 `channels[].series_factor` | 校验范围 0..2000‰；`series_factor` 整组（含 `channel_fee_permille`/`channel_fee`）必须整组存在或整体缺省 | M7_TEMP 候选 | 档间跨度（约 8%–10%）未经经济平衡验收；INV-22 只保证可重算，不保证平衡 |
| 主要题材变更 | 降一档，下限 -1 | 规则修正；`series_base_factor` 与 `seriesBaseFactor` | 不会低于 880‰ | GAME_RULES 明确"更换主要题材降一档" | "主要题材"以当次 `offer.genre` 为准，外传/前传分类未实现（首版不做） |
| 无系列 / 旧档缺省 | 1000‰ | 缺省语义；已发布 Archive 不迁移 | 首作恒为 1000‰ | DEC-SERIES-001 与 M0 存档兼容要求 | 若 #65 要求"IP 热度"参与，需重新定义缺省 |

数值改动必须同时更新 C++ `runtime.cpp`、TS `gameV4.ts`、测试侧 `scripts/lib/series-oracle.mjs` 与原生用例，并由 `scripts/v4.test.mjs`（真实 v4 WASM）和 `packages/game-core/tests/game_core_test.cpp` 双运行时验证；单侧通过不得视为系统验收。M7 需按三条主路径的 520 周分布复核以上门槛命中率、系数跨度和降档触发频率，届时本节 M7_TEMP 标记才能移除。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[PRODUCT.md](../archive/legacy/PRODUCT.md)、[行业研究](../research/INDUSTRY_RESEARCH.md)、[#65 IP](https://github.com/zhengmin486/anime-production-committee/issues/65)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

---

## 18. 随机性、概率与生成分布

随机性不只是一个独立领域。以下系统都需要各自的概率、分布或波动参数：

| 系统 | 需要确定的随机参数 | 决定前应查阅 |
|---|---|---|
| 制作工作量 | 每周产出波动、工作量修正范围、随机上下限 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 质量 | 随机质量偏移、维度抽取权重、极端结果概率 | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp)、[v4 测试](../../scripts/v4.test.mjs)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58) |
| 员工 | 能力、潜力、职业、特性的生成分布 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54)、[#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55)、[#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56) |
| 招聘 | 高潜力出现率、稀有候选人概率、保底阈值 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 市场 | 企划来源、规模、题材、质量、预算的生成权重 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) |
| 事件 | 事件类别权重、每项目每周触发概率、冷却和触发窗口 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[事件模块设计](events/EVENT_MODULE_DESIGN.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58) |
| 委员会诉求 | 诉求触发概率、时间分布、类型权重 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58) |
| 商业收入 | 各窗口收入波动、热度变化、特殊商业机会概率 | [DECISION_LOG](../decisions/DECISION_LOG.md)、[委员会商业审计](../reviews/COMMITTEE_BUSINESS_AUDIT.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 供应商 | 可靠性、延期概率、交付失败概率 | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) |
| 竞争公司 | 竞争行为、企划竞争概率、竞争项目规模和收入分布 | [DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[DECISION_LOG](../decisions/DECISION_LOG.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58) |
| IP | IP 题材、受众、商业潜力、上门企划生成分布 | [行业研究](../research/INDUSTRY_RESEARCH.md)、[#65 IP](https://github.com/zhengmin486/anime-production-committee/issues/65) |

随机模型还需要明确：

- 每个随机用途的取值范围、分布形状和离散化方法。
- 概率参数使用整数千分比或其他统一单位的规则。
- 极端结果和保底结果的概率。
- 随机流、purpose 和 index 的隔离规则。
- 参数变更是否改变历史回放；如改变，如何更新 rules_version 和回放基线。
- 多项目同时结算时，项目遍历顺序是否影响结果（不得影响）。
- 固定 seed 下如何复现结果。

**已确认边界：** 中等随机性；玩家决策影响期望和风险区间；随机结果在周结算揭晓；固定 seed 可复现；不同用途、项目随机流隔离。不得通过数值标定公开未来精确随机结果或破坏回放确定性。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp)、[v4 测试](../../scripts/v4.test.mjs)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)。

---

## 19. 事件卡具体数值

每张事件卡应根据其真实效果填写，不设一个适用于所有事件的统一数值模板。可能涉及：

- 事件的触发条件、基础概率、冷却周期。
- 事件可出现的项目阶段、进度区间或周数窗口。
- 选项增加或减少的工作量。
- 对合同期限、延期周数的影响。
- 对 story、direction、drawing、animation、art、sound 六维质量的变化。
- 对员工疲劳、士气和经验的影响。
- 对公司现金、项目成本和前置费用的影响。
- 对公司声望的增减。
- 对合作方关系值的变化。
- 对市场热度、商业预期和已签特殊商业收入的影响。
- 对供应商可靠性、合同期限或费用的影响。
- 效果延迟几周生效、持续几周或是否为一次性。
- 事件链下一张卡的触发概率和条件。

**内容作者负责表达事件内容、选项与具体效果提案；数值边界和跨模块规则由对应模块与数值标定确认。** 不得在 JSON 卡片中自创未登记效果类型、跨领域状态写入或概率规则。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[事件模块设计](events/EVENT_MODULE_DESIGN.md)、[事件内容指南](events/EVENT_CONTENT_GUIDE.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58)。

---

## 20. 风险预警、预测和经营节奏指标

这些数字主要用于风险计算、读模型和试玩验收。必须区分“展示指标”和“影响玩法的运行时参数”。

### 20.1 项目风险与预测

- 项目风险值的计算权重。
- 期限余量对风险的贡献。
- 未达交付门槛工作项数量对风险的贡献。
- 质量缺口对风险的贡献。
- 疲劳、士气对风险的贡献。
- 外包可靠性对风险的贡献。
- 待处理事件或事件历史对风险的贡献。
- 黄/红风险分界阈值。
- 距合同期限多少周进入风险预警。
- 预计交付周的预测算法。
- 预计交付区间上下界和置信/覆盖口径。
- 计划态预览的随机不确定性区间。
- 现金安全余量和未来固定费用预测窗口。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[M0 契约](M0_CONTRACT_FREEZE.md)、[#61 公司](https://github.com/zhengmin486/anime-production-committee/issues/61)、[#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63)。

### 20.2 现金和经营判断锚点

- 当前现金能覆盖几周固定成本时提醒风险。
- 新项目启动成本和安全垫的预测口径。
- 扩编后固定周薪的可承受区间。
- 项目逼近死线时的工期安全余量。
- 项目收尾释放人员产能的判断阈值。

**临时参考：** 现金储备仅覆盖约 4–6 周固定支出时，应呈现等待、外派或调整节奏的判断依据。这是提醒锚点，不是禁止接单的硬门槛。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[#61 公司](https://github.com/zhengmin486/anime-production-committee/issues/61)、[#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64)。

### 20.3 经营机会密度与试玩指标

- 普通周平均每 1–2 周出现 1–2 个有实际意义的经营判断机会。
- 连续 3 周以上没有实质线索、变化或可用判断机会的纯死水期占比。
- 每周可行动线索的价值分布和重复率。
- 项目数增加后，玩家需要处理的提醒数量和实际操作量。
- 玩家是否能在不进行高频微操的情况下维持基本经营。
- 计划态预览与真实周结算结果的偏差。
- 玩家在接单、外包、扩编和委员会投资之间的实际选择比例。

这些是 M2/M3 试玩观察指标，不应直接转化为强制弹窗、行动点或每周事件硬上限。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[PRODUCT.md](../archive/legacy/PRODUCT.md)、[DESIGN_BACKLOG](../status/DESIGN_BACKLOG_2026-11-25.md)、[M0–M7 路线](../plans/DEVELOPMENT_ROADMAP.md)。

### 20.4 UI 展示数字

- 概览默认突出几个最重要的瓶颈。
- 每个阶段展开显示多少个工作项。
- 预计交付安全余量的绿/黄/红分界。
- 员工疲劳红黄灯展示阈值。
- 周回执普通线索的默认突出数量。
- 当前周预期质量走势的展示区间。
- 数字舍入、百分比、货币、工作量和周数的展示精度。

已确认的展示约束包括：默认高亮最多 1–2 个核心瓶颈；普通可行动线索默认突出 2–3 条，但这只是视觉焦点数量，不是实际事项数量上限；工作明细按需展开。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[PRODUCT.md](../archive/legacy/PRODUCT.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[前端方向文档 PR #93](https://github.com/zhengmin486/anime-production-committee/pull/93)。

---

## 21. 竞争公司、排名和终局评价

- 竞争公司数量、初始规模和初始声望。
- 竞争公司员工能力、人员规模和生产力分布。
- 竞争公司可承接项目的预算、规模和质量分布。
- 竞争公司的企划竞争行为和概率。
- 竞争公司作品交付率、延期率和评级分布。
- 竞争公司的商业表现和收入生成方式。
- 玩家与竞争公司的排名计算方法。
- 排名是否按单部作品、年度或全周期统计。
- 公司终局评价的维度、权重和分数线。
- 财务、作品履历、员工成长、合作关系和声望如何进入终局评价。

**状态：** 竞争模拟与排名参数仍需结合实际首版范围确认。2026-11-28 已按线上 #8 评论方向接入可运行的公司终局候选模型，用于结构化经营总结；它不是冻结规则，也不得据此宣称 M5 或经济平衡完成。

### 21.1 M5 公司终局候选模型（ASSUMPTION，2026-11-28）

模型标识固定为 `m5_company_v1`，状态固定为 `candidate`。输入只使用 Archive、Finance、Company 与当前 Staff 快照；不引入竞争公司、设施或虚构个人命运。

| 参数 | 候选值 / 公式 | 状态与边界 |
| --- | --- | --- |
| 总分与权重 | 70＝质量 20＋财务 20＋影响 15＋团队 15 | ASSUMPTION；团队 15 再拆为能力 10＋经验成熟度 5 |
| 作品平均质量 | `floor(Σquality_score / Archive.works.length)`；空归档为 0 | 全部作品（含中止/强制）参与旧 `rating`；评级阈值仍为 S≥85/A≥75/B≥65/C≥50/D |
| 质量分 | `floor(average_quality × 20 / 100)` | 0..20 |
| 财务基础分 | 净现金变化为 0 时得 10 | 净现金变化＝最终资金－期初资金 |
| 财务收益 | 再加 `floor(net_change / opening_funds × 10)`，封顶 10 | 期初资金≤0 且正收益时直接满分；整除/余数实现避免大额溢出 |
| 财务损失 | 扣 `floor(loss / opening_funds × 10)`，最低 0 | 期初资金≤0 且净损失时为 0 |
| 影响分 | `5 + min(5, reputation_tier) + min(5, ceil(completed_projects / 4))` | 0..15；声望档位沿用现有 T0–T7 阈值 |
| 团队能力分 | `floor(average_ability × 10 / 100)` | 0..10；平均能力为当前核心员工六维能力算术平均向下取整 |
| 团队成熟分 | `min(5, ceil(floor(current_experience / core_count) / 200))` | 0..5；无核心员工为 0；current_experience 不是终身经验 |
| 基础结局 | ≥56 S、≥48 A、≥36 B、≥24 C、否则 D | ASSUMPTION；破产强制 base_ending=D |
| 正常完成 | `end_reason≠aborted && !forced` | 其余作品计入 unfinished_projects；company_closed 的正常交付仍算完成 |

成就跨档均为 ASSUMPTION：正常完成作品最高质量 ≥90 加 2 档；累计公司商业收入 `>0` 且 `floor(company_revenue/5)≥opening_funds` 加 1 档；累计项目利润 `>0` 且 `floor(project_profit/2)≥opening_funds` 加 1 档；声望 T5 及以上加 1 档。晋升总数封顶 5，最终结局封顶 S；破产优先强制 D。积极与消极特殊评价可并存；成就评价按上表跨档，风险评价不直接降档，评价文本不另加减分。

最佳作品与员工代表作均取全部 Archive 中质量最高者，同分保持 Archive 顺序中的首条；S 级代表作成就只看正常完成作品。当前 v4 运行时以 `M0_CONTRACT_FREEZE` 冻结的开局现金 14,000,000 为准（#61 的评论是该数值确认的过程记录，不作为数值来源）；设施成本、维护费与编制阶梯已有设计基线，但建造、升级和每周维护尚未在运行时实现，当前核心编制仍为开局 4 人。本模型直接读取 `opening_funds`，财务分与商业/利润成就按实际终局期初资金重算，不另存 2M 口径；14M 与后续设施参数仍须经过 M7 经济平衡验收。

终局输入完整性属于工程约束而非数值候选：`reason/weeks/final_funds/net_cash_change/reputation` 必须与当前 Company、Finance 一致且 `company.reputation` 非负，团队聚合和每名核心成员快照必须与当前 Staff、Archive 重算一致；`time_limit` 必须为第 520 周，running 不得携带终局原因，closing/ended 必须携带终局原因，非空 `company_result` 只能存在于 ended 状态。Archive 利润对账与 Finance 流水求和均禁止有符号整数中间溢出/回绕，前端安全整数边界不得反推替代真实 `opening_funds`。

**决定前应查阅：** [DECISION_LOG.md](../decisions/DECISION_LOG.md)、[DOMAIN_ARCHITECTURE](DOMAIN_ARCHITECTURE.md)、[DEVELOPMENT_ROADMAP.md](../plans/DEVELOPMENT_ROADMAP.md)、[设计建议总清单](../status/DESIGN_BACKLOG_2026-11-25.md)。

---

## 22. M1 已存在但不得直接当作平衡定稿的临时数值

当前 v4 M1 切片已经使用部分数字，供单周结算、手算和回归测试。它们的存在不代表已经完成数值平衡。

| 参数 | M1 当前临时值 | 使用位置/核查文件 |
|---|---:|---|
| 工序有效能力倍率 | 30≤S≤60：650 + ⌊(S−30)×350/30⌋；S>60：1000 + ⌊(S−60)×300/40⌋ | [DECISION_LOG](../decisions/DECISION_LOG.md) DEC-STAFF-008、[v4 内核](../../packages/game-core/src/v4/kernel.cpp) |
| 工序有效能力 S_eff | ⌊(85×S_primary + 3×Σ其他5维)/100⌋ | 同上 |
| 工作点换算 | 1 人周 = 70 工作点 | [v4 内核声明](../../packages/game-core/include/apc/v4/kernel.hpp) |
| M1 旧版产能系数（已停用） | 能力 500+5×、士气 600+4×、疲劳 1000−4×、适配 1000/800 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)（历史记录）；v0.5 起不参与产能计算 |
| M1 旧版不匹配适配系数 | 800/1000 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp)；须与正式主责 100%、协力 60% 规则分开核验 |
| 质量样本适配偏移 | ±4 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp) |
| 质量随机偏移 | -5 至 +5 | 同上 |
| 质量样本靠拢比例 | 30% | 同上 |
| 质量传递系数 | 600‰ + 40 | 同上 |
| 质量维度抽样示例 | 700/300 | 同上 |
| 普通磨合损失 | 当前 M1 公式/实现中存在 25% 扣减 | [v4 内核](../../packages/game-core/src/v4/kernel.cpp)；架构文档和旧 M1 叙述中出现过其他值，必须以正式规则和最新实现审计为准 |
| 监督切换损失 | 当前 M1 实现 10% | [v4 内核](../../packages/game-core/src/v4/kernel.cpp) |
| 疲劳变化 | 有产出 +8、无产出 -4；本周加班再 +6 | [M1 运行切片](../plans/M1_RUNTIME_SLICE.md)、[v4 内核](../../packages/game-core/src/v4/kernel.cpp) |
| 士气变化 | 有产出 -2、无产出 +1；本周加班再 -4 | 同上 |
| 红灯阈值 | 本周加班叠加后 `fatigue ≥ 90`（`[M7_TEMP]`） | [v4 运行时代码](../../packages/game-core/src/v4/runtime.cpp)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 强制休养周数 K | 90–94 → 1 周；≥95 → 2 周（`[M7_TEMP]`） | 同上 |
| 强制休养疲劳恢复 | 每休养周 −25（下限 0），士气 +1（`[M7_TEMP]`） | 同上 |
| 加班产能/费用 | 产能 ×1.3；本周制作费加收 500‰（`[M7_TEMP]`） | [v4 运行时代码](../../packages/game-core/src/v4/runtime.cpp)、[#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) |
| 周运营成本 | 按扩编等级计提：Lv.0–Lv.6 = 200,000 / 350,000 / 550,000 / 850,000 / 1,250,000 / 1,750,000 / 2,450,000 元/周（`kernel.cpp` 的 `weekly_operations_cost`）。**旧记录「30,000」为 M1 占位值，已废止** | [v4 内核](../../packages/game-core/src/v4/kernel.cpp)、[DECISION_LOG](../decisions/DECISION_LOG.md) DEC-COMPANY-004 |
| 周制作费 | 60,000 × 强度系数（`kernel.cpp` 的 `weekly_production_cost`）；**只影响费用，不影响产能与疲劳** | 同上、[体系核对](../evidence/NUMERICAL_CALIBRATION_PREM7_AUDIT_2026-12-04.md) §5 |
| 投入强度系数 | low 0.8 / standard 1.0 / high 1.3 | 同上 |

**重要核验事项：**

- M1 文档、源码注释和源码实现可能存在不同时间的参数表述；遇到差异时，不得自行挑选一个数字当作正式决定，应先对照当前 main 的实现与正式决策。
- M1 运行切片明确声明这些值属于占位参数。数值标定后，必须同步配置、公式说明、针对性测试和模拟基线。
- v4 当前模型/代码仍可能保留部分旧字段或未完成的领域切片。决定参数时应先确认字段和命令契约是否已按 M0 最新修订落地，不能只看代码中存在的旧数值。

查阅：[M1_RUNTIME_SLICE.md](../plans/M1_RUNTIME_SLICE.md)、[M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)、[v4 kernel.hpp](../../packages/game-core/include/apc/v4/kernel.hpp)、[v4 kernel.cpp](../../packages/game-core/src/v4/kernel.cpp)、[v4 model.hpp](../../packages/game-core/include/apc/v4/model.hpp)、[v4 model.cpp](../../packages/game-core/src/v4/model.cpp)、[v4 测试](../../scripts/v4.test.mjs)。

---

## 23. 十二个既有数值标定议题的覆盖映射

本表用于将完整参数清单映射回现有 GitHub Issue。议题仍按原有领域存在，不代表其覆盖范围之外的交叉参数可以无人负责。

| Issue | 领域 | 应覆盖的参数内容 |
|---|---|---|
| [#54 成长](https://github.com/zhengmin486/anime-production-committee/issues/54) | 成长 | 基础经验、经验获取、能力升级阈值、分段成长曲线、潜力分布和揭示、成长节奏、履历权重 |
| [#55 职业](https://github.com/zhengmin486/anime-production-committee/issues/55) | 职业 | 职业能力分布、主责/协力映射、能力贡献函数、监督资格阈值、职业适配效果 |
| [#56 标签](https://github.com/zhengmin486/anime-production-committee/issues/56) | 标签 | 八种特性效果、触发条件、叠加上限、主创相性、里程碑领悟参数 |
| [#57 加班](https://github.com/zhengmin486/anime-production-committee/issues/57) | 加班 | 加班产出、成本、疲劳、连续加班、质量风险和恢复速度 |
| [#58 随机性](https://github.com/zhengmin486/anime-production-committee/issues/58) | 随机性 | 工作量与质量波动、概率分布、随机权重、极端范围、事件触发随机参数 |
| [#59 市场](https://github.com/zhengmin486/anime-production-committee/issues/59) | 市场 | 企划供给、刷新、招聘池、Scout、候选分布、热度和机会概率 |
| [#60 声望](https://github.com/zhengmin486/anime-production-committee/issues/60) | 声望 | 声望增减、评级映射、履约修正、负向风险、声望门槛、多项目成长节奏 |
| [#61 公司](https://github.com/zhengmin486/anime-production-committee/issues/61) | 公司 | 固定运营成本、组织规模、编制成长、现金压力、危机阈值 |
| [#62 设施](https://github.com/zhengmin486/anime-production-committee/issues/62) | 设施 | 六项设施成本、维护、效果、建设时间、升级和投资回收 |
| [#63 工期](https://github.com/zhengmin486/anime-production-committee/issues/63) | 工期 | 工作量、产能、集数、阶段/工作项参数、交付门槛、工期和延期 |
| [#64 经济](https://github.com/zhengmin486/anime-production-committee/issues/64) | 经济 | 薪资、项目成本、外包价格、投资、六窗口收入、现金流和融资参数；代理费率已冻结，仅核对实现 |
| [#65 IP](https://github.com/zhengmin486/anime-production-committee/issues/65) | IP | IP 受众、商业潜力、改编难度、授权条件、系列继承系数 |

**逐参数核对结果（2026-12-04）：** #54–#59、#61–#62、#65 的 M7 前置体系核对已按代码逐值登记于 [数值标定议题 M7 前置体系核对](../evidence/NUMERICAL_CALIBRATION_PREM7_AUDIT_2026-12-04.md)，含「文档有代码无」「代码有文档无」「语义或单位缺失」三类差异、同一公式的多份实现登记册与提交 zm 裁决清单。本清单中标为「待标定」但运行时已有取值的参数，以该文档与 §3.2/§11.1/§11.2/§22/§25.1 的新登记为准。

目前明确需要跨议题协作的内容：

- **事件效果数值**：由事件内容作者提供具体效果提案；触发概率归 #58，财务效果与商业收益分别由 #61/#64 校核，成长和员工状态效果由 #54/#55/#57 校核。
- **特殊商业机会**：触发概率归 #58，触发来源和供给归 #59/#65，收益及前置费用归 #64，声望与关系反馈由 #60 和相关模块校核。
- **竞争公司**：若进入首版模拟，需明确其范围和规则归属，再将生成概率、项目能力、收入分布分派给相应标定领域；不得因为没人负责就默认塞入 #58。
- **风险和经营体验指标**：运行时风险阈值由对应系统和 #61/#63/#64 协同；试玩验收指标由产品负责人确认，不应自动成为新玩法规则。
- **终局评分和长期公司价值**：已有 §21.1 的可运行候选模型，但权重、门槛与成就倍率仍待 M7 标定；不得把候选值混入 #60 声望或 #61 公司成长的冻结参数。

---

## 24. 标定结果必须交付的内容

每个数值参数至少记录：

1. **参数名称与唯一语义**：一个字段/常量只表示一个明确含义。
2. **类型与单位**：金额、周数、工作点、百分比、千分比、能力点、质量分、概率等。
3. **状态**：已确认、待标定、临时参考、待细化或暂缓。
4. **作用位置**：领域、字段、纯函数、配置项、企划/员工/供应商/事件内容。
5. **候选值或区间**：无法定值时，给出有依据的候选区间；无证据则明确说明。
6. **计算公式**：说明输入、输出、舍入、截断、上下限和边界条件。
7. **规则依据**：关联 DECISION_LOG 中的现行决策；不能仅引用旧提案。
8. **证据来源**：行业事实、现有项目数据、手算样例、模拟结果或试玩观察。
9. **耦合关系**：指出会改变哪些其他数值、经济指标、风险或体验。
10. **验证场景**：典型值、边界值、极端值、不同 seed 和多项目场景。
11. **版本记录**：参数配置版本、代码/规则版本、随机 seed、样本量和运行命令。
12. **推荐结论**：建议采用值、备选方案及剩余不确定性。

参数调整后，需要同步受影响的配置、公式文档、数据样例、回归测试、模拟报告和玩家可见说明。若参数变更改变玩法规则、字段语义、命令守卫、结算顺序或存档含义，不能只提交数值 PR，必须按正式决策/契约变更流程处理。

## 25. 文档权威与历史资料边界

- [DECISION_LOG.md](../decisions/DECISION_LOG.md)：现行玩法规则和已确认数值的唯一权威入口。
- [DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md)：公式职责、领域边界、字段归属和跨模块计算路径。
- [M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md)：状态字段、命令、错误、不变式和契约。
- [M1_RUNTIME_SLICE.md](../plans/M1_RUNTIME_SLICE.md)：当前 M1 可运行的临时参数与公式说明；其中标有 PLACEHOLDER 的数字不是平衡定稿。
- [BLUEPRINT_SPEC.md](BLUEPRINT_SPEC.md) 和 [blueprints/tv_standard.blueprint.json](../blueprints/tv_standard.blueprint.json)：工作项结构、工作量样例和最低交付门槛样例；当前样例值不是平衡定稿。
- [DESIGN_BACKLOG_2026-11-25.md](../status/DESIGN_BACKLOG_2026-11-25.md)：历史候选值、讨论区间与待标定记录；须重新核对 DECISION_LOG，不可直接视作现行规则。
- [PROGRESS.md](../status/PROGRESS.md)：当前阶段、实现状态和待集成缺口。
- [ENGINEERING_CHANGE_GOVERNANCE.md](ENGINEERING_CHANGE_GOVERNANCE.md)：已验收阶段的持续修补和变更分级规则。

本清单本身不冻结任何新参数。新增或删除参数、改变类型、调整责任归属时，应同步本文件和对应标定议题；最终数值只有在正式决策或标定结果被负责人确认、且工程与测试完成相应同步后，才能标记为已确定。


---

## 25. M2 跨领域联合标定候选包（2026-11-26）

> **状态：候选基线，未冻结。** 本节把 M2 生产、人员、薪酬、项目成本、质量、交付和事件安全的联合标定结果纳入索引，供 #54–#65 对应领域协同查阅。这里的候选数字不因写入本清单而自动成为正式规则；须经过模块对拍、模拟与边界测试，并由负责人确认后才能转为“已确认”。跨领域实现不得各自复制一套公式。

### 25.1 人员产能与工期（#55、#57、#63）

**基础周产能候选公式**，能力 (S\in[1,100])，单位为工作点/周：

\[
BaseWP(S)=
\begin{cases}
34+\lfloor 6S/10\rfloor,&S\le60\\
70+\lfloor5(S-60)/4\rfloor,&S>60
\end{cases}
\]

参考点：S=30→52、45→61、60→70、65→76、70→82、75→88、80→95、90→107、100→120。

> **与运行时的关系（2026-12-04，#63）：** 上面的 `BaseWP(S)` 是 M2 遗留候选，**除 S=60 外与 Runtime 现值全线不一致**（S=30：候选 52 vs 实现 45；S=75：候选 88 vs 实现 77；S=100：候选 120 vs 实现 91）。实现曲线是 DEC-STAFF-008 的两档定点倍率，见 §7.1 登记表。M7 模拟输入一律取实现曲线，不得再引用 `BaseWP(S)` 推工期；要把候选曲线扶正，需负责人裁决后改 `kernel.cpp` 并重录锚点。

- 工作项主责适配率：100%。**协力不再有独立适配率、也不存在「不适配」档**：DEC-STAFF-011 只保留主责/协力两档，产能统一由上文的 `BaseWP(S)` 曲线给出，能力按有辅 80/20、无辅 85/15 合成。旧「协力 60%」与「不适配不得分配」是 DEC-STAFF-011 之前的口径，本节路线样例中的 60% 折算随之作废，仅作历史推算留档。具体职业—工作项映射由 #55 给出，**首版已接入**：按蓝图 `item.key` 判定、能力维兜底，不新增存档字段（见 [收口证据](../evidence/ISSUE63_55_QUALITY_PROFESSION_CLOSEOUT_2026-12-04.md) §1）。
- 监督兼任执行时，执行产能折算为 **50%**（DEC-STAFF-008：监督统筹固定占用该员工本周 50% 可用执行产能；实现为 `kernel.cpp` 的 `budget / 2`）；专职监督不计执行产能。旧「60%」表述作废。
- 路线测算采用全周期综合有效利用率85%，暂含爬坡、磨合和疲劳损耗。**模拟实现不得在85%之外再次重复扣除已经包含在该综合系数中的同一类损耗**；若改为逐周模拟疲劳/磨合，则应拆解或取消综合折算。
- 路线A样例：1专职监督+13执行人员（8人S=65、5人S=60），理论958点/周，85%后814点/周，40周累计32,560点；按总量计算约37周完成30,000点。
- 路线B样例：1名兼任监督（S=75，执行折算 **50%**）+6名执行人员，理论 555 点/周（监督 88×50% = 44 + 执行 511），85% 后 472 点/周，40 周累计 18,880 点；标准 TV 剩余 11,120 点由外包承担。2026-12-05 按 #63 裁决把原「执行折算 60%」的样例算术改为 50%，只重算百分比，不重新标定任何参数。
- 上述路线仅是总量可行性样例，不证明岗位产能与依赖DAG可行。#63 必须按工作项职业需求、阶段关键路径、并行限制、供应商交期验证36–44周目标；外包路线还须验证外包平均每周交付约271点。
- 85%利用率、36–44周理想工期、52周标准TV死线均需联合模拟验证；不得以理论总产能代替岗位瓶颈验收。

### 25.1.1 疲劳节奏下的工期基线（2026-12-05，#63 A 裁决实测）

2026-12-04 zm 裁决（#63 A）确认疲劳与强制休养照规则执行、接受它对产能的影响，不为了通过旧测试而削弱机制。因此工期基准必须按「有休养」重算，不能沿用「疲劳不产生产能成本」的旧估算。

- **基础产能上界（无休养）**：开局四人 52 周有效核心产能 11,045.6–11,281.3 点，见上文归档基线。
- **疲劳损失**：`fatigue +8/工作周`、阈值 90、休养周 `−25`、无自然衰减 → 稳态约「6 周工作 + 2 周休养」，单人体力周期折损约 **25%**；按上界折算，52 周有效核心产能约 **8,284–8,461 点**（估算，待 M7 逐周模拟复核）。
- **扩编增量**：核心编制随设施扩建等级 `{4, 8, 12, 16, 20, 24, 30}` 线性放大，`capacity_centiper_week` 同步按编制槽位线性放大。但 **Lv.1 是首作交付后免费发放**（`runtime.cpp` 交付分支），开局 10,600,000 现金也付不起 Lv.1→Lv.2 的 24,000,000：**十二集作为首部作品时玩家无法用编制改善产能**。
- **实测（固定 seed 真实逐周排产，2026-12-05）**：

| 场景 | 核心工作量 | 结果 | 产能说明 |
|---|---|---|---|
| 十集 TV-standard（seed 20261127） | 10,600 | week 49 交付，核心 10,599（≤1 点残差落在工作项上限） | 余量由旧基线的 4 周压缩到 3 周，仍在可完成区间 |
| 十二集 TV-medium（seed 20261128） | 11,760 | **week 52 到期结算，核心 10,796（欠 964），门槛交付 5/12** | 4 核心 + 1 弹性工位已达开局编制上限 |

- **结论**：十二集 TV-medium 不适合作为开局首作；作为第二部作品时，首作交付后 Lv.1 把核心编制从 4 提到 8，产能上界随之翻倍，52 周工期仍有大量余量。十集 TV 仍是可玩的首作规模，但「余量有限」的定性比旧基线更强。
- 以上为 2026-12-05 的真实排产基线，**不是 M7 冻结值**；疲劳阈值、休养周期与 K 值仍按 DEC/裁决执行，不在本表重新标定。

### 25.2 工作量规模与任务树（#55、#63、#65）

标准规模候选公式：

\[
W(N)=W_{base}+N\times W_{ep}
\]

| 规模 | 公共工作量 | 单集工作量 | 总工作量 | 理想工期 | 合同死线 |
|---|---:|---:|---:|---:|---:|
| 历史候选：1集短篇（非当前规格） | 2,000 | 2,100 | 4,100 | 6–8周 | 12周 |
| 历史候选：4集迷你剧（非当前规格矩阵） | 3,200 | 2,100 | 11,600 | 16–20周 | 26周 |
| 12集标准TV | 4,800 | 2,100 | 30,000 | 36–44周 | 52周 |
| 24集半年番 | 6,000 | 2,050 | 55,200 | 68–78周 | 92周 |

标准TV任务树候选拆分：

- SharedAssets：4,800点，只制作一次；企划/系列构成1,500点、角色/世界观美术设定1,500点、OP/ED分镜演出900点、主题曲与主音效库900点。
- EpisodeTasks：每集2,100点，共25,200点；单集脚本125、分镜演出275、背景175、作画1,050、摄影合成250、配音剪辑225点。
- 六阶段比例候选：企划脚本10%、分镜演出14%、美术背景12%、作画42%、摄影特效10%、音响后期12%；蓝图任务树汇总必须与阶段总量一致，不得重复计入公共成果。
- 续作复用候选：同IP正统续作且核心世界观未大改时，仅复用角色/世界观美术设定1,500点与主音效库中的450点可复用部分；减免80%，合计1,560点。主音效库900点中450点可复用、450点为新作适配；新篇章剧本和新OP/ED不减免。
- 以上规模、工作量和工期仍为历史候选估算，不是当前规格矩阵；其中 1 集短篇、4 集迷你剧仅保留为旧模型计算样例。当前生产单元边界以 DECISION_LOG 为准：短篇 4/6/8 个单集、OVA 1/2/3 个单集、TV 10/12/16 个单集；剧场版使用一个特殊单集承载整片。本表不覆盖已确认规则。

### 25.3 薪酬、项目成本与公司费用（#54、#55、#61、#64）

**周薪候选公式**，单位万日元/周：

\[
Salary(S)=
\begin{cases}
3+\lfloor(S-30)/8\rfloor,&30\le S\le45\\
5+\lfloor(S-46)/5\rfloor,&46\le S\le69\\
10+\lfloor(S-70)/2\rfloor,&70\le S\le84\\
18+(S-85),&85\le S\le100
\end{cases}
\]

- 参考点：S=35→3万、45→4万、60→7万、65→8万、70→10万、75→12万、80→15万、90→23万。
- 路线A样例：监督S=75一人、S=65八人、S=60五人；111万/周，40周44.4M。
- 路线B样例：S=75两人、S=80两人、S=70一人、S=65两人；80万/周，40周32.0M。
- 签约费候选倍率、跨档/年度调薪仍需与成长及招聘规则联动验证；不能只标周薪而忽略签约成本。
- 标准TV合同收入候选200M；路线A直接人工44.4M、外包0、基础制作消耗32M，直接成本76.4M、项目毛利123.6M；路线B直接人工32M、外包43.4M（10,840点×0.40万/点）、基础制作消耗32M，直接成本107.4M、项目毛利92.6M。
- 基础制作消耗候选80万日元/实际开工周。外包单价0.40万日元/点是普通质量基线候选，须进一步验证供应商报价、质量、返工、交期和付款节点。
- 公司固定运营费与项目直接成本分账：路线A样例150万/周、路线B样例80万/周，仅作不同公司规模的测算输入，不是按项目重复扣除的成本。公司固定运营费用由公司状态/规模决定。
- 三层账目：Project P&L统计项目直接人工、外包、基础制作消耗及项目毛利；Company P&L另计公司固定运营费用；Finance现金流水按实际收付款记账。工资只从公司现金池支付一次，项目人工仅作成本归因。
- 按40周样例，公司经营净贡献分别为63.6M和60.6M。若实际提前完工，工资、制作消耗及固定运营费用按真实发生周数计算；不得为了匹配40周样例而继续计提未发生费用。
- 其他规模合同额/直接成本的比例缩放值（1集28M/11M、4集80M/32M、24集380M/145M）均为临时参考，必须由成本公式推导，不得硬编码为普适比例。

### 25.4 质量评价与专项打磨（#55、#56、#63）

- 六项质量权重候选：作画28%、演出22%、剧本20%、美术12%、摄影10%、音响8%；每项质量值限制在0–100整数。
- 单集质量由加权质量与短板惩罚构成；最低维度低于50时触发短板惩罚。全片质量还涉及首尾集权重、单集波动惩罚、监督托底和上限突破。完整顺序与取整规则须在同一质量结算函数中定义，不允许模块分别近似计算。
- 监督托底仅作用于演出节奏、剧本叙事、作画表现三项；托底后钳制0–100。监督上限突破候选：六项均不低于75且监督能力高于70时，\(Bonus=\min(5,\lfloor(S_{dir}-70)/6\rfloor)\)。
- 打磨使用六个独立专项槽位，类型为 \(PolishTask<QualityDimension>\)：作画精修、分镜演出调整、剧本台词润色、背景美术重绘、摄影特效精调、音画同步与重录。每项只影响绑定维度，且须满足该任务主责/协力职业资格。
- 执行人员专业能力按该打磨任务的有效工作点加权平均，记为 \(S_{exec}(d)\)。监督指导上限候选：
\[
Q_{cap}(d)=\min(100,S_{exec}(d)+\max(0,\lfloor(S_{dir}-S_{exec}(d))/3\rfloor))
\]
- 单维度累计300点有效打磨工作量触发一次结算；不足300点的余量跨周累计。人员更换后已完成工作量保留，但后续工作点按新团队能力计算。达到上限后不得继续消耗该维度的无效打磨产能。
- 若当前维度分低于上限：
\[
\Delta Q(d)=\max(1,\lfloor(Q_{cap}(d)-Q_{cur}(d))/5\rfloor)
\]
每次结算后以更新后的维度质量重算；质量达到或超过上限时停止提升。
- 打磨工作量必须计入员工产能、疲劳、工资、项目制作消耗和工期；不可免费加分。每个任务绑定质量维度，300点是全片精修包门槛（12集均摊25点/集）的候选口径。
- 维度提升后必须更新受影响的单集质量数据，再按统一质量函数重算全片评级；不得直接把 \(\lfloor\Delta Q\times weight\rfloor\) 当作总评增量。短板惩罚解除、首尾集权重和波动惩罚都可能改变最终增量。
- 打磨上限公式、300点门槛、质量权重和短板惩罚均待模拟验证；“执行能力80即可达到85分”不成立，实际上限还取决于监督能力加成。
- **现行实现口径（2026-12-04，DEC-STAFF-014 / M0 §14.22）：** 当前 Runtime 落地的不是上面这套「六个独立维度槽位 + 300 点触发结算」，而是设计基线 §10.3 的**工作项级两段账本**：`polish_recovery_milli` 把社内基准线补到实际打磨者的应有 \(S_{eff}\)（只进不退、不越线），`polish_quality_milli` 是补齐之后按拔高周次递减的基准线以上拔高（单项累计 ≤ +5000‰），两者与 `Q_item` 相加参与全片合成，并**先受工作项 Q_cap/Q_ext_cap 约束、最终再受全片 105 clamp**（#63 C-2，2026-12-04）；六维展示账本不被打磨改写。上面的槽位方案保留为历史候选，是否与现行两段账本合并由 M7 标定决定，不得据此认为六槽已实现。
- 现行实现的候选参数（全部 `[M7_TEMP]`，`packages/game-core/src/v4/kernel.cpp` / `runtime.cpp`）：单个工作项每周打磨额度 70 点（多人共享）、每点有效工时最多修复 80‰、拔高换算 40 点 = 1000‰、拔高周次递减 1000‰/500‰/100‰、单项拔高封顶 5000‰、非原主责效率折扣 800‰、额外工时费为本周制作费的 300‰。逐项待 M7 模拟器标定。

### 25.5 交付、延期、中止与财务清算（#60、#61、#63、#64）

标准TV合同结算候选顺序：

1. 合同基准应收 \(R_{base}\)。
2. 延期扣款：超过52周死线后，每完整延期周扣合同额4%，最多4周（最高16%）。
3. 仅强制交付时计算未完成工作量折减，按未完成比例1:1折减合同价值。
4. 质量低于合同门槛时，每差1分扣合同额1.5%，最多30%。
5. 总责任上限：\(P_{total}=\min(60\%\times R_{base},P_{late}+P_{incomplete}+P_{quality})\)。
6. 净应收与已收款对账；多收部分退款、少收部分补付，所有变化经Finance流水。

- 合同回款候选节点：签约30%、中期30%、交付尾款40%；触发条件与对应工作进度须另行明确。
- 主动中止候选：承制退还累计已收合同款100%，另付合同额10%解约违约金；自主企划无甲方退款及合同违约金。已支付工资、已发生制作消耗、已付外包款沉没；未付外包尾款免付；项目进度清零。
- 中止原因豁免、已收款范围、退款与违约金的交易顺序、现金不足时的危机处理，须在Project/Finance契约中明确。
- 评级阈值、合同质量门槛、延期/强制交付状态和声望影响应分别建模，不能将一个评级阈值自动当作所有合同的质量门槛。

### 25.6 事件资金承诺与作用域去重（#58、#61、#64）

- Finance 增加冻结准备金候选字段 \(reserved\_cash\)，可用现金为 \(available\_cash=cash-reserved\_cash\)。建造、招聘、签约、外包等可支配资金预检必须使用 available_cash。
- COMMITMENT_RESERVED：选项确认时冻结未来承诺总额；每期支付时同步释放对应准备金并扣减cash；取消/失败时按明确规则释放未支付余额。
- CONDITIONAL_FUTURE：到期时重新检查可用现金；不足时执行配置好的安全降级分支，不形成未记账负债。
- 事件历史按作用域去重：GLOBAL_ONCE、PROJECT_ONCE、STAFF_ONCE、REPEATABLE_COOLDOWN。冷却键统一为 \((event\_id,scope\_type,scope\_target\_id)\)，并随存档持久化。
- 事件效果必须以整数快照写入状态；所有现金变化走Finance流水；随机结果使用可复现的坐标式随机，不得使用 std::rand()。
- 以上属于M2事件最小闭环的候选契约约束；事件内容数量、概率与效果强度仍由 #58 及相关领域分别标定。

### 25.7 联合验收边界与责任映射

| 验收主题 | 主要领域 | 必须提供的证据 |
|---|---|---|
| 能力→周产能→岗位瓶颈→工期 | #55、#57、#63 | 路线A/B同蓝图模拟、关键路径和逐周人员产出 |
| 周薪→项目人工→公司固定费用→现金 | #54、#55、#61、#64 | 项目P&L、公司P&L、Finance流水三账对拍 |
| 工作量树与续作复用 | #63、#65 | SharedAssets/单集任务树合计、复用前后差异 |
| 质量与专项打磨 | #55、#56、#63 | 六维质量重算、打磨任务工作点与人员能力边界测试 |
| 延期/强制交付/中止 | #60、#61、#63、#64 | 责任上限、退款、尾款冲抵和现金不足测试 |
| 事件承诺资金/作用域/随机 | #58、#61、#64 | 冻结资金不被重复花费、作用域去重、存档往返和同seed复现 |

**冻结条件：** 本节所有候选值必须先完成公式级单元测试、路线A/B模拟、岗位关键路径验证、三账对拍、边界结算测试和存档往返测试。通过后由负责人逐项确认；不得因某一条路线的样例算术成立，就推断整套系统已平衡。


## 26. 员工系统七维模型与 M7 标定覆盖（2026-12-02）

本节覆盖本清单早期“六项专业能力”、旧 direction/management 监督门槛、旧单能力工作项公式及旧成长系数的目标规则解释。玩法方向以 DEC-STAFF-011 为准；本清单只列 M7 需要标定的参数。

### 26.1 七维基础参数
- 七维能力范围与潜力上限范围。
- 四类人才原型的生成概率、当前能力分布、七维潜力分布和职业相关性。
- S 梯队内部权重、人才评级区间和列表展示阈值。
- 监督转职门槛与短篇/OVA/TV/剧场版 × 小/中/大 S 准入矩阵。

### 26.2 成长与潜力参数
- 主辅经验分配比例、主责/协力经验倍率、旁支随机经验预算与每维上限。
- 经验转化曲线、接近潜力上限的成长递减、数值成长随机范围。
- 潜力三段式揭示的有效参与量、近顶距离、档位和复盘事件。
- 潜力突破的事件触发、代价、概率、增量、单人单维次数限制。

### 26.3 招聘与组织参数
- 常规市场候选构成、每周轮换、稀缺人才出现权重、声望/作品口碑条件、星探成本与限时窗口。
- 主辅能力工作表现权重、多协力边际递减、主责/协力质量双向修正。
- 统筹经验、老带新加速、团队默契积累/衰减与高压风险减免。
- 自动流转优先级、撤回节奏和人员调度预览误差。

### 26.4 质量与打磨参数
- 监督 S 到项目级质量天花板的映射与监督质量突破上限。
- 专项打磨有效工时、主责质量基准修复、超基准递减、额外拔高上限与工时成本。
- 监督与打磨独立生效但最终 Q_final ≤105；不另建平行质量账本。

所有模拟须以同一规则版本、单位、工作项蓝图、Runtime/TS Oracle 公式和周结算时序运行；旧单项目模拟器结果不能作为当前 V4 平衡证据。具体参数不得从历史实现值或现实行业工资/产能直接照搬。

## 高规格企划候选参数（DEC-PROD-007，均为 [M7_TEMP]）

| 参数 | 当前候选值 | 作用范围 | 状态 |
|---|---:|---|---|
| 高规格市场出现率 | 15% | 随机市场候选；产能不可达时优先回退同格普通方案 | [M7_TEMP] |
| 制作费基准倍率 | ×1.30 | 相同类型×规模的高规格企划 | [M7_TEMP] |
| 最低验收质量线 Q_min | +5 | 在普通矩阵格目标质量上增加 5，最高不超过 100 | [M7_TEMP] |
| 渠道收入潜力倍率 | ×1.15 | 仅作用于高规格企划的各渠道潜力基准，不改变结算分账公式 | [M7_TEMP] |
| 核心审美工序工作量 | ×1.40 | 高规格蓝图的核心审美工作项 | [M7_TEMP] |
| 其他工作项工作量 | ×1.10 | 高规格蓝图的非核心审美工作项 | [M7_TEMP] |
| 关键工序外包边界 | 一原、背景美术内制 | 高规格蓝图；其他工作项外包边界沿用普通方案 | [M7_TEMP] |
| 核心审美质量权重 | ×1.15 后分层归一 | 公共层仍为 200‰，单集层仍为 800‰ | [M7_TEMP] |

以上只区分企划/项目规格，不增加员工等级、监督资格或 Offer/Project 存档字段；全部参数须在 M7 场景中标定，不视为冻结平衡值。
