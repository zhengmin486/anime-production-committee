---
title: M7 现有模拟器完整审查归档
kind: evidence
status: archived
owner: project
updated: 2026-12-09
canonical_for: m7-simulator-full-audit-2026-12-09
supersedes: none
superseded_by: none
---

# M7 现有模拟器完整审查归档

审查基线：`main`（2026-12-09）
审查范围：M7 场景策略、正式运行器、V4 Runtime 关键路径、事件内容、测试和 CI。
审查方式：源码静态审查。**本报告不代表本轮重新执行了完整动态模拟。** 未经动态复现的因果关系均标注为待验证。

## 1. 总体结论

现有 M7 是调用真实 V4 Runtime/WASM 的脚本化场景运行器，但不是成熟、完整的数值平衡实验平台。它保留了真实规则执行路径、固定 Seed、长期周推进和部分存档分叉验证等有价值基础；但策略覆盖、规则控制、数据采集、实验设计、结果分类和批次分析存在明显不足。

建议：
- 保留 V4 Runtime 作为游戏规则的权威执行内核，先审查其领域边界和数据模型，不预设整个 Runtime 必须重写。
- 保留旧 M7 输入、脚本、结果和历史结论，作为历史实验与回归参考。
- 新建模拟实验平台，重新设计策略代理、实验配置、运行编排、过程遥测、结果存储和统计分析。
- 在新平台通过规则一致性与场景验证之前，不把旧 M7 汇总结果作为新一轮数值平衡的唯一依据。

## 2. 已确认的高优先级问题

### 2.1 “全社内”路线没有关闭 Runtime 自动外包

证据：
- `packages/game-core/include/apc/v4/model.hpp`：`WorkPlan::outsourcing` 默认值为 `gap_fill`。
- `packages/game-core/src/v4/runtime.cpp`：周结算阶段会按项目缺口、剩余周数、供应商专业和容量执行自动外包（约 7468 行起）。
- `scripts/lib/m7-scenarios.mjs`：策略变体的 `outsource.units_per_week = 0` 和空供应商列表，只约束策略自己的手动签约逻辑；场景命令范围没有提供 `set_work_plan`。
- M7 的 `outsource_contracts`、`supplier_reserved_peak` 等计数基于策略手动签约，不等价于 Runtime 实际合同与容量使用。

结论：现有“全社内三开”路线不能证明无外包；其他路线的外包行为也可能被低估。需要从项目计划、Runtime 合同、实际交付工作量和费用流水核算外包。

### 2.2 事件处理器只选第一个选项，错误后没有恢复

证据：
- `scripts/lib/m7-scenarios.mjs`：`chooseEventOption(pending)` 直接返回 `pending.options[0]?.id`。
- `planWeek` 在事件解决失败时保留旧状态继续执行，没有尝试下一个合法选项，也没有明确失败分类。
- `event_resolutions` 在尝试解决之前按 pending 数量增加，不代表成功解决数。
- `packages/game-core/src/v4/event.cpp` 对事件选项类型及其必要载荷有校验。
- `packages/game-core/src/v4/runtime.cpp` 的周推进会阻止存在未查看事件的状态继续推进。
- 已检查的事件内容中，`supplier_delay`、`version_handover_error` 等首选项属于 outsource 类型，但缺少相应 vendor_request，首选项并非可执行选项。

第一轮正式模拟曾出现 9 组 `INVALID_PHASE`。事件处理缺陷与此现象高度相关，但尚未逐个恢复失败轨迹，不能将 9 组失败全部归因于单一原因。

### 2.3 M7 未保存 Runtime 已产生的完整过程数据

证据：
- V4 周结算会产生员工产出/疲劳/士气/成长、项目工作项产出、外包计划及财务等报告。
- `scripts/lib/m7-scenarios.mjs` 的周推进主要读取资金成本并更新少量聚合计数。
- `scripts/m7-full-run.mjs` 的正式结果主要保存 metrics、observations、snapshots、命令计数、状态和重放判定，没有保存完整项目生命周期、逐周报告、员工与工作项轨迹及最终完整状态。

影响：无法稳定地从结果中归因质量缺口、延期/强制交付、员工疲劳、监督安排、外包贡献、项目成本和声望变化之间的关系。

### 2.4 多项指标与其名称/语义不一致

- `event_resolutions` 统计尝试前 pending 数量，而非成功解决数量。
- `outsource_contracts`、`supplier_reserved_peak` 未完整覆盖 Runtime 自动外包。
- `aborted_projects` 暴露为指标，但当前策略上下文中未发现可靠递增路径；M7 不提供 abort 命令。需要用 Runtime archive 的最终状态核实。
- `cash_coverage_weeks_min` 由余额与历史周支出计算，不能直接解释为未来现金流续航周数。
- `facility_upgrades` 的付费升级统计不能覆盖免费升级。
- `ip_offers_seen` 逐槽累计，不能直接解释为唯一企划数。

这些指标应重新定义，使用 Runtime 权威状态与账本核算，并为每项指标提供公式、来源、单位、统计窗口和缺失值语义。

### 2.5 正式运行状态把技术有效性与经营终局混为一谈

`scripts/m7-full-run.mjs` 当前主要以 `state_valid && replayEqual` 标记 completed，没有把达到 520 周作为完成条件；同时策略可能在公司合法终止后提前停止。

建议至少区分：
- `reached_520`
- `bankruptcy`
- `other_terminal`
- `strategy_blocked`
- `runtime_error`
- `invalid_state`
- `cancelled`

合法破产是游戏结果，不应自动等同技术错误；策略阻塞也不应与 Runtime 非法状态混为一谈。

## 3. 实验设计问题

### 3.1 Seed 对照不完整
不同路线的 Seed 列表并非完全一致。部分路线有共同 Seed，但不能构成所有路线统一的配对矩阵。不同随机环境的影响可能混入路线差异。

新平台应支持共同随机数/配对 Seed、重复实验、随机流审计，并检查策略分支是否改变随机调用坐标或事件路径。

### 3.2 策略空间过窄
现有路线是有限的固定启发式脚本，不代表完整玩家策略空间。当前动作覆盖不足，未系统支持项目计划、强度/重点、外包模式、工作项指派、延期、终止、设施扩张、人员培养和多阶段招聘等经营决策。

不要求每种代理都使用所有动作；要求平台能表达这些决策，并能验证代理实际执行了什么。

### 3.3 缺少完整批次分析
当前工作流按场景/变体执行，缺少统一的跨任务批次汇总与分析层。尚未形成自动化的分布统计、配对差值、置信区间、失败率、策略支配、参数敏感性和交互效应分析。

### 3.4 存档测试范围有限
现有第 260 周分叉主要验证内存状态 JSON 往返与单周分叉重放；不能替代正式文件持久化、存档 envelope、版本迁移和多周恢复一致性测试。

## 4. 规则重复与工程风险

M7 策略脚本镜像了一部分监督资格、编制容量、扩建成本、工作量和现金估算规则。Runtime 再次校验虽可阻止部分非法操作，但不能避免策略选择依据与 Runtime 规则漂移。

应优先考虑 Runtime 暴露正式规则查询/预览能力，或从同一权威规则源生成策略可读数据，避免 M7 自己维护第二份规则。

V4 的 `runtime.cpp` 体量较大、周结算集中，且部分领域数据使用动态 JSON。它们是长期维护风险，需要专项审查领域边界、状态不变式、事务边界和测试覆盖；但不能仅凭文件长度决定重写。

## 5. CI 与可复现性风险

- M7 工作流的路径触发范围需要覆盖其所有直接/间接依赖，包括内容、构建脚本和 Oracle。
- 工作流使用 `emsdk install latest`，工具链版本未固定，可能造成跨日期构建差异。
- 正式实验需要固定 Runtime 构建身份、内容版本、实验配置版本、代理版本、Seed、工具链版本和数据 schema 版本。

## 6. 推荐的新模拟器目标架构

新平台至少分为以下边界：

1. **Runtime Adapter**：唯一调用 V4 命令与周推进的适配层；统一输入输出、错误分类、状态校验和版本信息。
2. **Agent/Policy Layer**：玩家动作决策层，支持规则策略、参数化策略、脚本代理和人工录制策略；所有动作必须走真实 Runtime 命令。
3. **Scenario & Experiment Spec**：声明初始状态、Seed、内容版本、策略组合、实验参数、运行长度、重复次数和停止条件。
4. **Experiment Orchestrator**：执行矩阵、并行调度、超时、取消、重试、失败隔离和运行清单；技术失败不能静默重试成成功样本。
5. **Telemetry/Event Journal**：记录每个动作、命令结果、事件查看/选项、周结算、项目/员工/工作项变化、财务与声望账本，支持重放和因果追踪。
6. **Result Store**：保存原始输入、逐周轨迹、项目生命周期、员工轨迹、合同、账本、最终状态、运行元数据和校验摘要；支持 schema 版本化及压缩/分层存储。
7. **Metrics & Analytics**：由原始事实派生指标；统一定义公式、口径、单位和统计窗口；支持配对比较、分布、置信区间、敏感性、交互效应和策略支配分析。
8. **Validation & Replay**：规则契约、命令合法性、状态不变式、持久化恢复、多周重放、随机流一致性、结果完整性和 Runtime 版本一致性。
9. **Reporting**：生成实验总览、路线对比、异常清单、项目案例、员工/工序归因和可追溯证据链接。

建议的数据实体至少包括：
- Experiment / Run / Scenario / Agent
- Command / CommandResult / EventResolution
- WeekSnapshot / WeekReport
- ProjectLifecycle / WorkItemTrace
- StaffAssignment / StaffWeeklyTrace
- OutsourcingContract / SupplierWeeklyTrace
- FinanceLedgerEntry / ReputationLedgerEntry
- DeliveryArchive / TerminalOutcome
- MetricDefinition / MetricValue
- RuntimeBuild / ContentVersion / SchemaVersion

关键原则：
- 原始事实与派生指标分离。
- 任何汇总值都能回溯到原始记录。
- 项目、员工、工作项、合同、事件和账本使用稳定 ID 关联。
- 运行终局与运行有效性分开。
- Seed 可复现不等于跨策略自动配对，需验证随机流对照条件。
- 数据量、运行速度和保留策略需通过实际基准测试决定，不预先假定全部逐周 JSON 永久保留。

## 7. 下一阶段应由架构设计任务回答的问题

完整架构设计不能只画模块图，还必须给出：
- 各模块职责、依赖方向、接口契约和错误语义；
- Agent 动作模型与 Runtime 命令映射；
- 实验配置 schema 和版本兼容策略；
- 遥测事件 schema、关联 ID 与采样/完整性规则；
- 结果存储布局、查询方式、压缩和保留策略；
- 指标目录、公式、数据来源及缺失值规则；
- 配对 Seed、重复实验、随机流控制和统计分析方案；
- 并发、性能、超时、恢复、重放与失败隔离方案；
- CI 分层与验收矩阵；
- 旧 M7 的迁移、冻结、对照和退役策略；
- 分阶段交付计划及每阶段可验证的完成标准。

## 8. 尚未完成的验证

本次静态审查没有完成以下工作：
- 逐条恢复首轮 9 组 INVALID_PHASE 失败轨迹并确认具体失败命令/事件。
- 动态证明每条路线的实际自动外包数量、工作量和费用。
- 对所有 M7 指标执行静态引用与动态数值核算。
- 全面审查 V4 各领域系统（市场、招聘、监督、制作、疲劳、财务、声望、事件、存档）的规则正确性。
- 测量 30×520 周运行性能、并发扩展和数据体积。
- 逐项审查所有 CI 触发路径和依赖版本。

这些项目应作为新模拟器架构设计前的明确待验证项，不得在后续文档中描述为已经完成。

## 9. 审查原则

这是游戏开发项目，不采用“最小改动”作为目标约束。完整性、规则正确性、可扩展性、可解释性和验证质量优先。允许重构或重做 M7；是否重做 V4 的某个领域模块，应由专项审查和证据决定。
