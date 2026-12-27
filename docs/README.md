---
title: "项目文档地图与维护规则"
kind: index
status: active
owner: project
updated: 2026-12-02
canonical_for: documentation-map
supersedes: []
superseded_by: []
---

# 项目文档地图与维护规则

> 本文件是 `docs/` 唯一导航入口。目录按资料身份组织：规范、决定、研究、审查、状态、计划与历史材料分开存放。  
> 规则内容以决定登记册为准；架构、契约与实现状态分别以对应规范文件和当前代码/测试为准。

## 1. 最短阅读路径

| 目标 | 首选文档 | 用途 |
|---|---|---|
| 了解当前产品方向 | [游戏愿景](canon/GAME_VISION.md) | 产品定位、核心体验、设计支柱和复杂度边界 |
| 查询已确认玩法规则 | [核心决策登记册](decisions/DECISION_LOG.md) | 现行 DEC-* 决定；历史版本保留为被覆盖记录 |
| 了解目标领域架构 | [领域架构](canon/DOMAIN_ARCHITECTURE.md) | 领域边界、状态所有权、接口依赖、周结算和存档 |
| 查询底层状态与命令契约 | [M0 契约冻结](canon/M0_CONTRACT_FREEZE.md) | V4 状态、命令、错误码、不变式、回执和存档约束 |
| 查询 V4 字段 | [数据字典](canon/DATA_DICTIONARY_V4.md) | 字段定义、类型、可空性、所有权和实现状态 |
| 查询制作蓝图 | [蓝图规范](canon/BLUEPRINT_SPEC.md) | 工作项、依赖、门槛和内容校验 |
| 查询参数状态 | [数值参数目录](canon/NUMERICAL_PARAMETERS_CATALOG.md) | 数值对象盘点和 M7 标定入口，不是参数批准书 |
| 查看当前进度 | [进度快照](status/PROGRESS.md) | main 的实现、测试证据、未完成项与里程碑状态 |
| 查看接下来工作 | [开发路线 M0–M7](plans/DEVELOPMENT_ROADMAP.md) | 阶段目标、依赖和出口标准；实时任务看 GitHub Issues/PR |
| 查询员工系统目标规则 | [员工系统基线](canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) | DEC-STAFF-011 七维员工系统目标规则 |
| 查询员工系统迁移工作包 | [员工系统 V4 迁移清单](plans/STAFF_SYSTEM_V4_MIGRATION_CHECKLIST_2026-12-02.md) | Schema、旧档、蓝图、Runtime、Oracle、UI、回归迁移 |
| 查询 Bug 分诊与发版门禁 | [Bug 分诊、状态流转与发版门禁](canon/BUG_TRIAGE_AND_RELEASE_GATE.md) | Severity/Priority、复现概率、状态流转、P0/P1 门禁与回归通过率口径 |
| 查找内容资产样例 | [六类内容资产样例](reference/CONTENT_ASSET_SAMPLE_DESIGNS_2026-12-02.md) | 人物卡、简历、事件、企划与通用模板质量参考 |
| 查询首发内容资产清单 | [Issue #186 资产复核清单](status/CONTENT_ASSET_INVENTORY_ISSUE186.md) | 现有资产复核、补齐结果与首作手算闭环 |
| 复核 Issue #186 审查意见处理 | [Issue #186 修正与闭环验证报告](status/ISSUE_186_REMEDIATION_AND_VERIFICATION.md) | 逐条修正状态、七维口径清理与 0–14 周现金流重算 |

## 2. 目录结构与资料身份

| 目录 | 身份与用途 |
|---|---|
| [canon/](canon) | 当前有效的产品规范、架构、契约、数据字典、规则解释和治理政策；玩法规则仍以 decisions 中的登记册为准 |
| [decisions/](decisions) | DECISION_LOG 与 accepted ADR；决定采用追加式记录 |
| [research/](research) | 竞品、行业、学术研究、资料目录和模拟报告；研究结论不是玩法决定 |
| [reviews/](reviews) | 有明确审查基线的系统审计、代码/体验审查和复盘结论；不能替代当前规则或代码 |
| [status/](status) | 进度快照和设计待办快照；实时状态以 main 和 GitHub Issues/PR 为准 |
| [plans/](plans) | 里程碑、集成契约、团队交付物、实施清单及尚在变化的方案草案 |
| [reference/](reference) | 内容参考、素材目录、外部资料转化稿和样例 |
| [templates/](templates) | ADR、研究和审查模板 |
| [archive/legacy/](archive/legacy) | 已被替代的 V1/V2/V3 产品、设计、架构、数据模型、API 和校验器材料 |
| [archive/reviews/](archive/reviews) | 过期审查、历史设计提案和被现行决定覆盖的讨论记录 |
| [archive/reports/](archive/reports) | 已被新模型替代的旧版本模拟/实验报告 |
| [fixtures/](fixtures) | 自动化测试输入、契约形状和固定样例 |
| [blueprints/](blueprints) | 可校验的项目制作蓝图实例 |
| [evidence/](evidence) | 日期化截图、操作录屏和验收证据，必须注明版本、场景和验证范围 |
| [content-submissions/](content-submissions) | 尚未落地为 JSON 卡片的原创内容投稿存档，只作素材来源，不承载规则 |

## 3. 权威关系：冲突时以什么为准

| 信息类型 | 首要来源 | 其他材料的边界 |
|---|---|---|
| 已确认玩法规则、参数和玩家可见行为 | [DECISION_LOG.md](decisions/DECISION_LOG.md) 中现行有效的 DEC-* | 研究、审计、设计提案不得单独改写规则 |
| 领域边界、状态所有权和系统结构 | [DOMAIN_ARCHITECTURE.md](canon/DOMAIN_ARCHITECTURE.md) | 模块设计稿不得自行改变领域所有权 |
| 状态、命令、错误码、事务、回执和存档契约 | [M0_CONTRACT_FREEZE.md](canon/M0_CONTRACT_FREEZE.md) 及其明确登记的后续修订 | 数据字典和实现必须与契约同步 |
| 字段解释与实现状态 | [DATA_DICTIONARY_V4.md](canon/DATA_DICTIONARY_V4.md) | 与 M0 冲突时以 M0 为准；“已实现”须有当前 main/测试证据 |
| 蓝图结构、工作项和依赖 | [BLUEPRINT_SPEC.md](canon/BLUEPRINT_SPEC.md) 与当前蓝图 Schema/校验器 | 样例或草案不能覆盖运行时校验 |
| 流程、协作权限和治理 | [accepted ADR](decisions/INDEX.md) | 团队说明和任务说明只负责引用 ADR |
| 当前实现行为 | main 源码、自动化测试和可复现验收 | 文档描述不能替代运行证据 |
| 当前里程碑状态 | [PROGRESS.md](status/PROGRESS.md) 与 [DEVELOPMENT_ROADMAP.md](plans/DEVELOPMENT_ROADMAP.md) | 历史快照不自动代表最新状态 |

### 3.1 文档状态标签

- **现行权威**：在明确范围内约束后续设计和实现。
- **当前工作基线**：指导当前实施、验收或体验设计，但不能覆盖上位规则。
- **实现/验收快照**：记录特定日期、提交、环境和测试结果。
- **草案/待验证**：候选方案或实验输入，不等同于负责人批准。
- **历史/归档**：保存旧架构、旧运行时、研究或被覆盖方案；引用前核对日期、分支、commit 和覆盖关系。

不要仅凭文件名中的版本号、日期或 baseline/canonical 字样判断权威性；先读 front matter 和上位决定。

## 4. 研究与审查入口

- [研究成果目录](research/CATALOG.md)：已合并研究、审计、模拟与设计参考材料。
- [研究资料说明](research/README.md)：研究类别、来源和证据使用方法。
- [日本动画产业研究](research/INDUSTRY_RESEARCH.md)：现实产业资料、制作公司、委员会、渠道、收入和外包。
- [核心玩法架构研究](research/CORE_GAMEPLAY_ARCHITECTURE_RESEARCH.md)：经营模拟和竞品机制研究。
- [员工系统审计](reviews/STAFF_ORG_AUDIT.md)：旧员工系统实现与历史决策差异；员工现行规则以 DEC-STAFF-011 为准。
- [作品制作系统审计](reviews/WORKS_PRODUCTION_SYSTEM_AUDIT.md)：旧作品制作系统审计快照；五阶段内容不是当前六阶段规则。
- [架构评审](reviews/ARCHITECTURE_REVIEW_2026-11-24.md)：M0/目标领域架构的历史评审记录。
- [跨系统反馈审查](reviews/CROSS_SYSTEM_FEEDBACK_AUDIT_2026-12-01.md)：旧 main 基线审查快照；后续修复状态看 #170 和当前 main。
- [main 既有回归红灯分账](reviews/MAIN_REGRESSION_TRIAGE_2026-12-03.md)：2026-12-03 对照实验登记的 main 侧红灯与归因，只登记不修复。

## 5. 计划、进度与团队交付

- [开发路线](plans/DEVELOPMENT_ROADMAP.md)：M0–M7 目标和出口。
- [员工系统迁移计划](plans/STAFF_SYSTEM_V4_MIGRATION_CHECKLIST_2026-12-02.md)：员工七维迁移的实施工作包和验收矩阵。
- [数值平衡模拟平台架构](plans/SIMULATION_PLATFORM_ARCHITECTURE.md)：驱动真实 v4 Runtime 的长期策略实验平台设计；只做设计，不改规则与数值。
- [集成计划与交接契约](plans)：项目循环、周结算、M3/M4 集成、前端验收等。
- [团队交付物](plans/TEAM_DELIVERABLES)：模块交接、自审和验收说明，不替代当前源码。
- [当前进度](status/PROGRESS.md)：已实现、待实现、测试和里程碑状态。
- [设计待办快照](status/DESIGN_BACKLOG_2026-11-25.md)：历史建议归类快照，不是当前任务队列。

## 6. 旧版本与历史材料

历史资料保留用于追溯，不是新功能的默认开工依据：
- [旧架构、产品与 V3 契约](archive/legacy)：V1/V2/V3 历史材料。
- [历史审查与旧设计提案](archive/reviews)：过期评审、历史提案和被覆盖的员工系统讨论。
- [旧版本模拟报告](archive/reports)：V0.2–V0.5；V0.6 已保留在 research。
- 历史文件内容不得因归档而被视为当前规则。引用前必须确认其 superseding DEC/ADR 和当前 main 状态。

## 7. 文档新增、迁移与验收规则

1. 玩法规则写入 DECISION_LOG；架构/契约写入 canon 对应文件；流程和治理级变化采用 ADR。
2. 研究、审查、计划、状态和参考材料不得冒充规则权威。
3. 每份 docs Markdown 文件必须有完整 front matter：`title`、`kind`、`status`、`owner`、`updated`、`canonical_for`、`supersedes`、`superseded_by`。
4. 只有 `status: active/accepted` 的文件可以占用唯一 `canonical_for`；其他状态应使用空值。
5. 新文档按目录身份放置，不向 `docs/` 根目录添加文件；根目录只保留本导航文件。
6. 移动文件前检查仓库内相对链接、代码注释、Issue/PR 引用和外部共享链接；移动后运行全量 docs 检查。
7. 提交前运行 `npm run check:docs`；若修改实现、契约或运行时行为，另运行对应测试。未运行的检查不得标为通过。

本索引只负责帮助读者找到正确资料。出现规则冲突时回到 DECISION_LOG；契约冲突回到 M0；实现状态冲突回到当前 main 和可复现测试。
