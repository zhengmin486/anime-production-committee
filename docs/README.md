# 项目文档地图与维护规则

> 整理基线：2026-12-02；第一阶段迁移稿见 Draft PR #187，尚未合入 main。本文是全仓库文档导航和资料分层说明，不是新的玩法或工程权威文件。文档修改时间、文件名版本号和目录位置都不能单独决定权威等级。
>
> 整理原则：保留现有文件路径，避免破坏历史链接；明确区分现行决定、目标设计、实现快照、草案和历史材料；不把文档存在、代码合并或单项测试结果误写成阶段验收完成。

## 1. 最短阅读路径

| 目标 | 首选文档 | 用途 |
|---|---|---|
| 了解项目当前状态 | [当前进度](PROGRESS.md) | main 的实现、测试证据、未完成项与里程碑状态 |
| 了解接下来做什么 | [开发路线 M0–M7](DEVELOPMENT_ROADMAP.md) | 阶段目标、依赖和出口标准；实时任务看 GitHub Issues/PR |
| 了解正式玩法规则 | [核心决策登记册](DECISION_LOG.md) | 负责人明确确认的玩法规则与参数口径 |
| 了解产品方向 | [游戏愿景](GAME_VISION.md) | 产品定位、设计支柱、复杂度边界和成功标准 |
| 了解系统如何组织 | [领域架构 v1.4](DOMAIN_ARCHITECTURE.md) | 领域边界、数据所有权、接口依赖、周结算和存档 |
| 了解状态和命令契约 | [M0 契约冻结](M0_CONTRACT_FREEZE.md) | V4 状态、命令、错误码、不变式、回执和存档约束 |
| 查询 V4 字段 | [V4 数据字典](DATA_DICTIONARY_V4.md) | 字段定义、类型、可空性和所有权 |
| 查询制作蓝图 | [制作蓝图规范](BLUEPRINT_SPEC.md) | 工作项、依赖、门槛和内容校验 |
| 了解数值状态 | [数值参数总清单](NUMERICAL_PARAMETERS_CATALOG.md) | 参数盘点与标定索引，不是参数批准书 |
| 了解第一局体验 | [开局体验与新手教程依据](PLAYER_OPENING_EXPERIENCE_AND_TUTORIAL_BASELINE_2026-11-30.md) | 开局构想、当前开局事实、教程结构和体验验收关注点 |
| 修改正式决定 | [ADR 索引](decisions/INDEX.md) | 流程、治理和契约级决定的记录入口 |

## 2. 权威关系：冲突时以什么为准

| 内容类型 | 首要来源 | 边界 |
|---|---|---|
| 已确认玩法规则 | [DECISION_LOG.md](DECISION_LOG.md) | 普通研究、审计或架构建议不能重新打开已确认决定 |
| 目标领域结构和状态所有权 | [DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md) | 不得越过玩法决策改变产品规则 |
| 状态、命令、错误码、回执和存档契约 | [M0_CONTRACT_FREEZE.md](M0_CONTRACT_FREEZE.md) | 契约可持续修补，变更按工程变更治理执行 |
| V4 字段解释 | [DATA_DICTIONARY_V4.md](DATA_DICTIONARY_V4.md) | 与 M0 契约冲突时应按契约修正字典 |
| 制作蓝图内容契约 | [BLUEPRINT_SPEC.md](BLUEPRINT_SPEC.md) | 与实际蓝图、校验器和测试共同核对 |
| 工程阶段目标和出口 | [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | 当前完成状态看 PROGRESS；实时任务看 GitHub Issues/PR |
| 当前代码行为 | main 源码、自动化测试和可复现验收 | 文档描述不能替代实际执行证据 |
| 当前整体进度快照 | [PROGRESS.md](PROGRESS.md) | 有日期的状态快照，不自动取代最新代码和 Issue 状态 |
| 员工系统目标规则 | [员工系统正式设计基线](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) | DEC-STAFF-011 的目标规则权威入口；实现状态仍以 main、迁移清单和测试为准 |
| 流程与治理 | accepted ADR、[工程变更治理](ENGINEERING_CHANGE_GOVERNANCE.md) | 不得通过普通文档摘要改写已接受的流程决定 |

### 2.1 文档状态标签

- **现行权威**：在明确范围内直接约束后续设计和实现。
- **当前工作基线**：指导当前实现、验收或体验设计，但不能覆盖上位规则。
- **实现/验收快照**：记录特定日期、提交、环境和测试结果；只对该基线负责。
- **草案/待验证**：候选方案或实验输入，不等同于负责人批准。
- **历史/归档**：保存旧架构、旧运行时、研究和被覆盖方案；引用前核对其日期、分支、commit 和覆盖关系。

不要仅凭文件名中的 V1/V2/V3/V4、日期、baseline 或 canon 字样推断当前权威性；先读文首状态说明和对应正式决定。

## 3. 产品、玩法与玩家体验

| 文档 | 职责与使用边界 |
|---|---|
| [GAME_VISION.md](GAME_VISION.md) | 产品愿景、核心体验、设计支柱和复杂度预算 |
| [PRODUCT.md](archive/legacy/PRODUCT.md) | 产品定位、核心循环、系统范围和非目标边界 |
| [GAME_DESIGN.md](archive/legacy/GAME_DESIGN.md) | V1 目标玩法的整体说明；具体规则以 DECISION_LOG 为准 |
| [GAME_RULES.md](GAME_RULES.md) | 混合档案：开头含目标玩法摘要，主体保留 V3 历史规则；不要把 V3 条目当作 V4 规则 |
| [PLAYER_OPENING_EXPERIENCE_AND_TUTORIAL_BASELINE_2026-11-30.md](PLAYER_OPENING_EXPERIENCE_AND_TUTORIAL_BASELINE_2026-11-30.md) | 开局路线、当前初始化事实、新手教程建议和首局体验验收关注点；不新增玩法规则 |
| [FRONTEND_DIRECTION_DRAFT_2026-11-24.md](FRONTEND_DIRECTION_DRAFT_2026-11-24.md) | V4 前端信息架构、场景职责和视觉方向；不定义玩法规则 |
| [VISUAL_REVIEW_2026-11-28.md](VISUAL_REVIEW_2026-11-28.md) | 四场景视觉审查快照；未采用样板只作历史参考 |

## 4. 架构、契约、数据与工程

### 4.1 当前主干依据

- [核心决策登记册](DECISION_LOG.md)：玩法决策唯一权威登记册。
- [领域架构](DOMAIN_ARCHITECTURE.md)：当前目标领域架构 v1.4。
- [M0 契约冻结](M0_CONTRACT_FREEZE.md)：V4 状态、命令、错误码、不变式、回执和存档基线。
- [V4 数据字典](DATA_DICTIONARY_V4.md)：字段级定义。
- [制作蓝图规范](BLUEPRINT_SPEC.md)：蓝图结构、依赖与交付门槛。
- [工程变更治理](ENGINEERING_CHANGE_GOVERNANCE.md)：缺陷修复、兼容扩展、契约修订和破坏性重构的分级。
- [开放式增量开发原则](OPEN_INCREMENTAL_DEVELOPMENT_POLICY.md)：首版范围是最低交付目标，不是功能禁区。

### 4.2 实现、集成和验收记录

| 文档 | 主要用途 | 状态提醒 |
|---|---|---|
| [M1_RUNTIME_SLICE.md](M1_RUNTIME_SLICE.md) | M1 V4 runtime 切片与验收记录 | 里程碑历史记录；旧公式和占位参数不能作为当前数值来源 |
| [M2_M4_PROJECT_LOOP.md](M2_M4_PROJECT_LOOP.md) | 项目生命周期、M2 全链路和 M4 商业实现说明 | M2 已验收；M4 状态以 PROGRESS 和最新 Issue 为准 |
| [M3_INTEGRATION_FIXTURES.md](M3_INTEGRATION_FIXTURES.md) | 多项目归属、供应商共享产能和项目隔离的手算 Fixture | Fixture 不是平衡基准 |
| [M3_M4_INTEGRATION_CONTRACT.md](M3_M4_INTEGRATION_CONTRACT.md) | M3/M4 跨模块交接、集成顺序与验收边界 | 协作基线快照；需对照当前代码和 Issue |
| [M4_COMMERCE_RECONCILIATION_FIXTURES.md](M4_COMMERCE_RECONCILIATION_FIXTURES.md) | 委员会投资、制作费、制作成本、BD 与非 BD 分账对账 | 人工构造样例，不是收益预测 |
| [M6_FRONTEND_ACCEPTANCE_2026-11-28.md](M6_FRONTEND_ACCEPTANCE_2026-11-28.md) | 四场景接入、默认入口和浏览器验收 | 含 2026-12-01 主线更新；早期测试数字仍只对应原测试时点 |
| [M2_INTEGRATION_CHECKLIST.md](M2_INTEGRATION_CHECKLIST.md)、[M2_INTEGRATION_REVIEW.md](reviews/M2_INTEGRATION_REVIEW.md) | 早期 M2 集成检查材料 | 基线为 2026-11-22/23，属于历史工作底稿，不作为现行集成清单 |
| [FRONTEND_WP10_PROTOTYPE.md](FRONTEND_WP10_PROTOTYPE.md) | WP10 展示原型说明 | 历史原型入口，不代表默认 V4 Workbench |

### 4.3 事件系统

- [EVENT_MODULE_DESIGN.md](EVENT_MODULE_DESIGN.md)：事件模块设计和领域边界。
- [EVENT_CONTENT_PIPELINE.md](EVENT_CONTENT_PIPELINE.md)：事件内容从编写到校验、入库的流程。
- [EVENT_CONTENT_GUIDE.md](EVENT_CONTENT_GUIDE.md)：内容协作者填写指南；字段 schema 以当前代码和验证器为准。
- [EVENT_ESCALATION.md](EVENT_ESCALATION.md)：事件限时升级专项记录。
- [EVENT_TERMINAL_SETTLEMENT.md](EVENT_TERMINAL_SETTLEMENT.md)：终局 pending 事件结清专项记录。
- [EVENT_VENDOR_ORCHESTRATION.md](EVENT_VENDOR_ORCHESTRATION.md)：事件应急外包与 Vendor 合同链专项记录。

## 5. 数值、经济与 M7 验证

| 文档 | 定位与使用边界 |
|---|---|
| [NUMERICAL_PARAMETERS_CATALOG.md](NUMERICAL_PARAMETERS_CATALOG.md) | 全系统参数盘点和标定查阅索引；列出参数不等于参数已批准或已实现 |
| [CORE_BOTTLENECK_PRODUCTION_MODEL_2026-11-26.md](CORE_BOTTLENECK_PRODUCTION_MODEL_2026-11-26.md) | 生产瓶颈与经济统一模型草案；即使带 canonical_for 元数据，status=draft 仍表示未冻结 |
| [NUMERICAL_ANCHORS_BASELINE_2026-11-25.md](NUMERICAL_ANCHORS_BASELINE_2026-11-25.md) | 已有数值锚点汇总；不新增规则、不冻结待标定参数 |
| [ECONOMY_NUMERICAL_BASELINE_AND_STAGE_GATES_2026-11-26.md](ECONOMY_NUMERICAL_BASELINE_AND_STAGE_GATES_2026-11-26.md) | 归一化货币、人日模型和阶段分工的早期参考草案 |
| [TV_STANDARD_CAPACITY_ECONOMY_LINKAGE_2026-11-26.md](TV_STANDARD_CAPACITY_ECONOMY_LINKAGE_2026-11-26.md) | #63/#64 早期联合标定方向；文中 7,477 点是旧 placeholder，不是当前 TV 生产基准 |
| [OPENING_4_STAFF_WAGE_OUTSOURCING_BOUNDARY_2026-11-26.md](OPENING_4_STAFF_WAGE_OUTSOURCING_BOUNDARY_2026-11-26.md) | 开局工资和外包价格边界建模题；待求解，不是冻结数值 |
| [MONEY_SYSTEM_DRAFT_2026-11-26.md](MONEY_SYSTEM_DRAFT_2026-11-26.md)、[MONEY_SYSTEM_V1_1_DRAFT_2026-11-26.md](MONEY_SYSTEM_V1_1_DRAFT_2026-11-26.md) | 金钱体系候选方案；须与当前决策、Runtime 和 M7 模型核对 |
| [V1_BALANCE_PROPOSAL.md](archive/legacy/V1_BALANCE_PROPOSAL.md) | 早期平衡参考值，不代表当前参数或已经通过平衡测试 |
| [ECONOMIC_SIMULATION_REPORT_V0.2.md](archive/reports/ECONOMIC_SIMULATION_REPORT_V0.2.md) 至 [V0.6](ECONOMIC_SIMULATION_REPORT_V0.6.md) | 旧模拟器分阶段实验记录；旧模型结果不代表当前多项目 V4 经营策略 |

M7 已于首版提交后恢复推进。验证前先确保 Runtime、TS Oracle、Fixture 和模拟器使用同一套公式、单位与周结算口径，再进行 520 周路径比较、策略支配性、随机性、操作负担和终局节奏验证。最新状态看 [PROGRESS.md](PROGRESS.md) 与 [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md)，不要直接沿用旧模拟报告结论。

## 6. 研究、行业资料与系统审计

### 6.1 研究入口

- [研究资料总入口](research/README.md)：资料分类、研究流程和存放规则。
- [研究成果目录](RESEARCH_CATALOG.md)：2026-11-24 研究/审计材料登记快照，不是实时任务列表。
- [论文资料索引](research/papers/README.md)、[文献综述](research/papers/LITERATURE_REVIEW.md)、[论文精读笔记](research/papers/REVIEW_NOTES.md)。
- [日本动画产业研究](INDUSTRY_RESEARCH.md)：现实产业资料和统计；其中的游戏启示属于研究建议，不自动成为参数。
- [核心玩法架构研究](research/CORE_GAMEPLAY_ARCHITECTURE_RESEARCH.md)、[开罗游戏专项研究档案](research/KAIROSOFT_NARROW_RESEARCH_ARCHIVE_2026-11-24.md)、[补充研究档案](research/SUPPLEMENTARY_RESEARCH_ARCHIVE_2026-11-24.md)。
- [可玩性研究与制作随机性提案](PLAYABILITY_RESEARCH_AND_RANDOMNESS.md)、[可玩性竞品研究](PLAYABILITY_COMPETITOR_RESEARCH_V0.1.md)、[玩法痛点专项研究计划](PLAYABILITY_FOCUSED_RESEARCH_AND_VALIDATION_2026-11-24.md)。
- [开源项目借鉴调研](REFERENCE_PROJECT_REVIEW.md)、[开源项目源码深读](REFERENCE_SOURCE_REVIEW_ROUND2.md)、[参考项目与 V3 差距审查](reviews/REFERENCE_TO_V3_GAP_REVIEW.md)。

### 6.2 历史系统审计

以下审计保留各自的历史基线、证据和差异，不构成当前系统规则：

- [作品与制作系统审计](reviews/WORKS_PRODUCTION_SYSTEM_AUDIT.md)。
- [员工与组织系统审计](reviews/STAFF_ORG_AUDIT.md)。
- [公司经营与成长系统审计](reviews/COMPANY_ECONOMY_GROWTH_AUDIT.md)。
- [制作委员会与商业系统审计](reviews/COMMITTEE_BUSINESS_AUDIT.md)。
- [架构评审材料](reviews/ARCHITECTURE_REVIEW_2026-11-24.md)。
- [统一重构审查清单](reviews/UNIFIED_REBUILD_REVIEW_CHECKLIST_2026-11-24.md)。

## 7. 决策、协作、团队交付和内容资产

### 7.1 ADR 与治理

- [ADR 索引](decisions/INDEX.md)。
- [ADR-0001 决策记录流程](decisions/ADR-0001-decision-record-process.md)。
- [ADR-0004 Agent 决策权与局部阻塞](decisions/ADR-0004-agent-decision-authority-and-local-blocking.md)。
- [ADR-0005 文档权威与冲突处理](decisions/ADR-0005-document-conflict-resolution.md)。
- [ADR、研究和审查模板](templates/)。

### 7.2 团队与工程协作

- [贡献指南](../CONTRIBUTING.md)：开发环境、分支、PR、测试和提交规范。
- [团队异步协作约定](TEAM_ASYNC_COLLABORATION.md)：执行摘要；Agent 权限和文档冲突以 ADR-0004/0005 为准。
- [开放式增量开发原则](OPEN_INCREMENTAL_DEVELOPMENT_POLICY.md)。
- [工程变更治理](ENGINEERING_CHANGE_GOVERNANCE.md)。
- [2026-11 重构复盘](REBUILD_RETROSPECTIVE_AND_WORKING_RULES_2026-11-25.md)：历史复盘；当前协作流程以 ADR 和现行政策为准。
- [本轮分工记录](TEAM_PLAN.md)：V1 迁移时的分工快照；当前责任看 GitHub Issues/PR。
- [模块交付物目录](TEAM_DELIVERABLES/)：协作产物与验收说明，不替代当前源码。

### 7.3 素材与内容资产

- [素材目录](ASSET_CATALOG.md) 与 [素材盘点快照](ASSET_INVENTORY_2026-11-24.md)。
- [像素素材目录](../apps/web/public/assets/pixel/ASSET_CATALOG.md)。
- [像素素材许可记录](../apps/web/public/assets/pixel/LICENSES/)；具体使用限制以素材包原始 License 文件为准。
- [员工人物卡转化规范与宁世清样例](STAFF_CHARACTER_CARD_CONVERSION.md)：样例仍为候选内容，未因归档而自动进入运行时。
- [六类内容资产设计样例](CONTENT_ASSET_SAMPLE_DESIGNS_2026-12-02.md)：人物卡、简历、事件、企划及通用模板的质量参考；不代表达到最低数量或通过运行时验收。
- [日本动画创作者历史资料目录](reference/japanese_animation_creators_catalog.md)：80 位创作者的历史素材底稿；复用前须核对内容授权、变形规则和当前员工 Schema。
- 事件目录、Fixture 和其他 JSON 内容以仓库中的 schema、验证脚本和测试为准。

## 8. 历史文档与旧版本边界

尚未归类或仍有引用/权威关系风险的历史文档先保留，不为“整洁”而批量移动或删除。第一阶段已迁移的材料见下表及对应目录；以下材料不再是新功能的默认开工依据：

| 文档 | 历史定位 |
|---|---|
| [ARCHITECTURE.md](archive/legacy/ARCHITECTURE.md) | 旧 V2 工程架构；当前目标架构见 DOMAIN_ARCHITECTURE |
| [DATA_MODEL.md](archive/legacy/DATA_MODEL.md)、[API.md](archive/legacy/API.md) | V3 历史数据与 API 契约；V4 以 M0 契约和 V4 数据字典为准 |
| [CORE_GAMEPLAY_REBUILD_FRAMEWORK.md](CORE_GAMEPLAY_REBUILD_FRAMEWORK.md) | 2026-11-24 重构框架背景；后续规则和架构分别落在 DECISION_LOG / DOMAIN_ARCHITECTURE |
| [CORE_GAMEPLAY_WORKSTREAM_BREAKDOWN_2026-11-24.md](CORE_GAMEPLAY_WORKSTREAM_BREAKDOWN_2026-11-24.md) | 早期 WP 拆分；当前依赖和任务状态以 Roadmap 与 Issues 为准 |
| [DOMAIN_BOUNDARIES_AND_DATA_OWNERSHIP_DRAFT_2026-11-24.md](DOMAIN_BOUNDARIES_AND_DATA_OWNERSHIP_DRAFT_2026-11-24.md) | 已由 DOMAIN_ARCHITECTURE v1.3+ 取代的边界草案 |
| [CORE_VALIDATOR_REFACTOR_DESIGN.md](CORE_VALIDATOR_REFACTOR_DESIGN.md) | 旧 V2/V3 校验器改造设计，不是 V4 校验器规范 |
| [DESIGN_BACKLOG_2026-11-25.md](DESIGN_BACKLOG_2026-11-25.md) | 首轮建议归类与决策回填快照，不是当前任务队列 |
| [PLAYABILITY_FOCUSED_RESEARCH_AND_VALIDATION_2026-11-24.md](PLAYABILITY_FOCUSED_RESEARCH_AND_VALIDATION_2026-11-24.md) | 已完成阶段的研究任务书，不是当前 M7 执行计划 |
| [REBUILD_REVIEW_AND_MERGE_REGISTER_2026-11-24.md](reviews/REBUILD_REVIEW_AND_MERGE_REGISTER_2026-11-24.md) | 2026-11-24 仓库审查与迁移登记快照 |
| [TEAM_PLAN.md](TEAM_PLAN.md) | 旧分工快照，不代表当前人员责任 |
| [V1_GAP_REVIEW.md](reviews/V1_GAP_REVIEW.md) | 旧版本差距审查 |
| [archive/reviews/](archive/reviews/) | 已归档独立评审、系统设计讨论和历史建议；不作为现行规则入口 |
| [research/](research/) | 研究、论文和证据档案，不自动升级为规则 |

## 9. 仓库其他文档入口

| 路径 | 内容 |
|---|---|
| [根目录 README](../README.md) | 项目介绍、当前状态和本地快速开始 |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | 环境、协作、分支、PR 和提交规范 |
| [GitHub Issue 模板](../.github/ISSUE_TEMPLATE/) | Bug、功能请求和任务模板 |
| [GitHub PR 模板](../.github/pull_request_template.md) | PR 自检与变更说明 |
| [scripts/README.md](../scripts/README.md) | V0.6 独立经济模拟器使用说明；旧实验假设不是当前 M7 结论 |
| [docs/evidence/](evidence/) | 日期化截图和验收证据；必须注明对应版本和场景 |
| [apps/web/public/assets/](../apps/web/public/assets/) | 前端素材、素材包与许可文件 |

## 10. 新增与修改文档的规则

1. 玩法规则写入 DECISION_LOG；架构/契约更新到对应权威文件；流程和治理级变化采用 ADR；研究与审计只记录证据、分析和建议。
2. 每份状态性文档写清状态、日期、分支/commit 基线和验证范围；草案不得使用会使读者误认为已冻结的措辞。
3. 不重复抄写上位规则。必须摘要时标明“摘要/非权威”，并链接权威条目。
4. 严格区分已决定、代码已接通、测试通过和里程碑验收完成。
5. 不为目录整齐随意搬文件；移动前检查仓库内引用、Issue/PR 链接和外部共享链接。
6. 不静默删除历史材料；被覆盖的规则或方案应注明替代来源和时间。
7. 提交前运行 `npm run check:docs`；代码、契约或运行时行为有变化时，另运行对应 typecheck、测试、审计或浏览器验收。未运行的检查不得标成通过。

---
本索引只负责帮助读者找到正确资料。发生规则冲突时回到 DECISION_LOG；发生契约冲突时回到 M0 和 DOMAIN_ARCHITECTURE；发生实现状态冲突时回到当前 main 和可复现测试。