---
title: "《动画制作委员会》员工与组织系统 · 历史决策审计"
kind: review
status: reviewed
owner: project
updated: 2026-12-02
canonical_for: null
supersedes: []
superseded_by: []
---

# 《动画制作委员会》员工与组织系统 · 历史决策审计

> 审计日期：2026-11-24
> 审计对象：`zhengmin486/anime-production-committee`，main @ `a74c23a`（205 commits，2026-11-20 ~ 24）
> 证据来源：正式文档、DATA_MODEL/API 契约、核心 C++ 代码、Issue #7 全部 17 条评论、提交历史、未合入分支 `research/core-gameplay-architecture` 与 `sim/staff-scheduling-v0.1`
> 文档性质：历史审计报告（审计产物，非项目正式规则）。本文关于旧契约和员工跨项目能力的描述是审计时点事实；当前核心员工每周严格单项目分配已由 [DECISION_LOG.md](../decisions/DECISION_LOG.md) 确认，不能再据此提出支援机制作为待决问题。
> 历史对话库无该项目记录（检索返回 0），故结论全部以仓库证据为准

## 审计方法与证据等级

- **A** = 文档/契约明载，或用户本人拍板
- **B** = 代码已实现且有佐证
- **C** = 讨论/commit 有强倾向但未标注确认
- **D** = 仅研究或建议、未定案
- **E** = 无直接证据

> **一句话结论**：V1.0 已把"员工六能力/潜力分离/经验来自实际工作/岗位-专业-阶段三分/核心+临时/外包供应商"写成规则且部分入契约，**但招聘、成长、外包等行为在代码里全部未实现（返回 INVALID_INPUT）**；而"固定核心团队＋临时招募"经查证是 owner 写入文档的 V1.0 前提假设，**不是一条经过独立拍板的确定规则**，且已被 2026-11-24 最新研究整体降级为"审计对象"；本次新增的"多项目并行"方向与现有"一次只做一部"的冻结规则正面冲突。

---

## 1. 已确认决定

| 结论 | 等级 | 证据 |
|---|---|---|
| 员工有六项专业能力：企划/演出/作画/动画/管理/后期（契约名 planning/direction/drawing/animation/management/postproduction） | A | docs/archive/legacy/DATA_MODEL.md:29,44；docs/archive/legacy/GAME_DESIGN.md:110；STAFF_MODULE.md:15 |
| **能力与潜力明确分离**：当前能力可见；潜力隐藏（≥当前能力），仅通过 revealed_potential 布尔与 clues 线索逐步揭示；天赋 talent_type 可能与强项不同、不保证潜力兑现 | A | docs/archive/legacy/GAME_DESIGN.md:110；STAFF_MODULE.md:21；docs/archive/legacy/DATA_MODEL.md:29,44；game_core.cpp:337-342 |
| 岗位、专业能力、制作阶段三者独立，不能把阶段当职业（"制作进行≠导演"）。岗位7种/专业6种/阶段5种 | A | docs/archive/legacy/DATA_MODEL.md:44；docs/archive/legacy/GAME_DESIGN.md:109-110；Issue#7 正文第2点 |
| 经验来自实际参与相关专业工作；跨专业成长慢于本专业、有个人上限；临时员工不培养；空耗时间不发经验 | A | docs/archive/legacy/GAME_DESIGN.md:111；STAFF_MODULE.md:22；GAME_RULES.md:15；docs/archive/legacy/DATA_MODEL.md:44 |
| 疲劳/士气影响效率，严重时影响质量；**只做离职预警，不做随机离职** | A | docs/archive/legacy/GAME_DESIGN.md:112；GAME_RULES.md:6(V3已冻结段)；STAFF_MODULE.md:23-24 |
| 员工属性字段集已冻结（id/name/role/employment/abilities/experience/potential/revealed_potential/talent_type/clues/traits/weekly_salary/project_fee/fatigue/morale/departure_warning） | A | docs/archive/legacy/DATA_MODEL.md:29；game_core.cpp `check_staff_fields`:332-351 |
| 雇佣类型两种：core（周薪/长期/可成长）与 temporary（project_fee/项目结束释放/不进核心名册/不参与离职/不培养） | A | Issue#7 正文第3点；GAME_RULES.md:91,95；docs/archive/legacy/DATA_MODEL.md:29,44 |
| 外包供应商仅六属性（专业方向/可承接工作量/质量/速度/报价/可靠性），不建内部员工、工资、成长、疲劳 | A | STAFF_MODULE.md:25；docs/archive/legacy/GAME_DESIGN.md:114；Issue#7 正文第5点 |
| 供应商池开局少量、声望/项目经历解锁、解锁后长期保留；主动/应急复用同一套数据 | A | STAFF_MODULE.md:26-27；docs/archive/legacy/GAME_DESIGN.md:114 |
| 可靠性**完全公开**（废止隐藏方案）；应急外包下周生效+速度×1.5、失败退50%、不保证成功 | A | Issue#7 comment `7064608830`（负责人撤回隐藏机制）、`7064550214` Q1-Q3 |
| 抽卡招募契约已冻结：scout/targeted_scout 决策、共享 scout_pity 保底、二选一参数、仅 idle/project_settled 窗口、稀有度由能力和推导（不新增 rarity 字段） | A | Issue#7 comment `7077296499`(owner 批准)、`7077610886`；docs/archive/legacy/DATA_MODEL.md:78；commit `02e4cde` |
| 公司同一时间只推进一个项目；阶段串行不并行 | A | docs/archive/legacy/GAME_DESIGN.md:20；GAME_RULES.md:507；docs/archive/legacy/DATA_MODEL.md:48；docs/archive/legacy/PRODUCT.md:12 |

---

## 2. 已被后续决定覆盖或废止的旧规则

| 旧规则 | 被什么取代 | 等级/证据 |
|---|---|---|
| V2 固定4人名册、skill 固定不成长、三工序、按天推进 | V1.0 周制+六能力+可成长；旧 T02"固定名册排班验证"作废 | A；GAME_RULES.md:282-293,404；TEAM_PLAN.md:5；commit `998be6e` |
| 临时员工周薪=核心×1.3 | project_fee（周薪=0，一次性项目费） | A；Issue#7 comment `7064608830` 明确"撤回" |
| 供应商 reliability 可隐藏/半公开/隐藏默认75 | 完全公开、必填 0–100 | A；comment `7064550214` Q3 → `7064608830` 撤回 |
| 应急外包"当周插队" | 下周生效+speed×1.5 | A；comment `7064550214` Q2 |
| scout 种子协议 42 步 | 48 步（模板库+随机名字） | A；comment `7103418119`"上一条 42 步口径作废" |
| 制作预算=总投资50% | 合同预算即制作预算，委员会投资=合同预算×2 | A；GAME_RULES.md:563(V3.12)；commit `9ea8e5e` |
| "game_core.cpp 由 zm 单点集成" | 负责人可在自己分支改核心文件，zm 只做跨模块审查与集成 | A；Issue#7 comment `7104223489` |

---

## 3. 已讨论但未定案的事项

| 事项 | 状态 | 等级/证据 |
|---|---|---|
| **具体员工数量、初始名册、开局选人方式、未入选员工去向** | 反复声明"仍未定案" | A；STAFF_MODULE.md:47；Issue#7 comment `7081858889`；Issue#13 |
| 全部数值参数（招募费/稀有度阈值/保底次数/疲劳士气系数/边际递减/薪资公式） | TODO 待定，明确"不得把提案示例数值当已确认规则" | A；STAFF_MODULE.md:37；GAME_RULES.md:100+；comment `7104223489` |
| 抽卡、彩蛋目录（葬送/咒法/日常/义妹/咕咕嘎嘎/大肥鱼）纳入 M2 还是移 M3 | 契约已冻结，实现排期未定 | C；comment `7077296499` |
| 动态排班是否成为正式玩法 | 实验结论：当前为"贪心基线，不是最终排班 AI" | D；STAFF_SCHEDULING_SIMULATION_REPORT_V0.2.md 结论4、"下一轮建议"（分支） |
| warning_weeks 字段 vs 单周阈值退化方案 | "两种方案请评审选一"，未见裁定 | D；comment `7064648697` |
| 培训/导师/设施/职业体系/多项目并行 | 最新研究列为"现阶段不做的设计决定"，待游戏性研究+原型测试决定 | D；CORE_GAMEPLAY_ARCHITECTURE_RESEARCH.md §7（commit `6f08458`，research 分支） |

---

## 4. 仓库文档、代码与历史决定之间的差异

1. **契约先行 ≠ 行为已实现**【A】。文档自认："契约字段已存在不代表招聘、外包等行为已实现"（STAFF_MODULE.md:7）。代码中 `hire_core`/`hire_temporary`/`outsource` 均直接 `invalid()`，`scout` 亦未实现（game_core.cpp:941-955）；PROGRESS.md:59 标"M2 开发中、行为待实现"。
2. **经验只记录、无成长公式**【A,B】。game_core.cpp:1089 仅计算 experience 的 delta；经验→能力提升的公式未找到，归 #8（M3，PROGRESS.md:61）。所以"成长"目前是设计意图而非可运行行为。
3. **"核心员工可跨项目成长"（STAFF_MODULE.md:18）与"至多一个项目"（docs/archive/legacy/DATA_MODEL.md:48）矛盾**【A】——前者是继承的讨论假设，后者是冻结契约。
4. **"固定核心团队+临时招募"的定性存疑**（见第 6、7 节重点查证）。
5. **文档版本分层**：GAME_RULES.md 中 V2 历史公式与 V3 现行规则并存（文档开头明确"V2 不能混入 V3"），审计时若误引 V2 会得出错误结论【A】。

---

## 5. 与其他系统的依赖和冲突

**依赖**（员工是连接"作品制作"与"公司经营"的关键资源，与用户最新方向第5点一致）：

- **财务/周结算（#3）**【A】：工资进 salary、临时进 temporary、外包进 outsourcing 八类账；疲劳士气挂周结算第4步（GAME_RULES.md:9-24）。
- **阶段配置/产能（#4）**【A】：configuration 引用 staff_id；能力×权重→阶段工作量；边际递减与校准依赖 #4 参数（docs/archive/legacy/DATA_MODEL.md:32；Issue#7 草案）。
- **履历/结局（#8，M3）**【A】：team 快照、成长、离职预警输入、结局评价（docs/archive/legacy/GAME_DESIGN.md:160,167）。
- **声望**【A】：影响招募候选人质量分布，但不直接影响能力/疲劳/士气/效率（docs/archive/legacy/GAME_DESIGN.md:153-155）。
- **事件（#11）**【A】：personnel 类事件、应急外包复用供应商（EVENT_MODULE_DESIGN.md；docs/archive/legacy/GAME_DESIGN.md:124）。

**冲突**（多项目并行引入后）：

- **人员分配**【A 推 E】：现有 `company.staff` + `project.temporary_staff` 二元结构绑定单项目（docs/archive/legacy/DATA_MODEL.md:26,31），多项目下核心员工如何在多个 project 间分配、临时是否可复用，无任何规则。
- **疲劳/士气归属**【A】：周结算针对"当前项目"，多项目共享员工时疲劳是全局还是按项目计，未定义（GAME_RULES.md:9-15）。
- **管理能力**【E】：六能力中的 management 只是阶段权重系数（企划300‰、后期150‰），没有独立"管理容量/管理跨度"概念；实验分支有"多能力与管理 scheduling v0.3"（commit `1fe60de`）但未引入管理约束。
- **产能竞争**【A】：调度报告结论4明示当前贪心算法"没考虑跨阶段培养、临时费用、未来人力储备"；经济模拟 V0.6 明确"没有临时员工/复杂招聘决策"（ECONOMIC_SIMULATION_REPORT_V0.6.md:80）。
- **事件归属**【A】：事件"依附当前项目、不设跨项目永久效果"（docs/archive/legacy/GAME_DESIGN.md:118,121），多项目下事件归属冲突。
- **结算顺序与破产判定**【A】：V3.2 固定顺序是单项目假设，多项目需重定费用预检/结算/破产优先级。
- **协作层**【A】：game_core.cpp/game_rules.hpp 多模块共改，须串行集成（TEAM_ASYNC_COLLABORATION.md:63-66）——多项目改造会加剧共享文件冲突。

---

## 6. 新架构需要重新讨论的问题

以下均因新增方向（多项目、长期能力、员工连接两系统）与 V1.0 冻结规则冲突而必须重议：

1. **是否支持多项目并行**——V1.0 明令不做（docs/archive/legacy/GAME_DESIGN.md:20,171；GAME_RULES.md:507），最新研究方向要求支持；研究文档 §7 也列为未定【A】。这是所有员工规则的**前置决策**。
2. **"固定核心团队＋临时招募"是否保留**——见第 7 节查证结论【A/C】。
3. 多项目下核心员工分配规则、疲劳共享口径、是否需要"管理容量"资源【E】。
4. 六能力模型与岗位/专业/阶段三分是否保留——研究文档把"是否使用员工技能树、职业体系或团队属性"重新列为未定【D】。
5. 经验→成长的触发与上限（#8 未实现）；成长如何真正提高"长期制作能力"而非只堆数值【A/D】。
6. 培训、导师、设施、团队关系是否引入——V1.0 明确不做，研究文档建议"抽象为长期成长，不必模拟培训课程/岗位晋升/技能树"【A/D】。
7. 全部数值参数与招聘具体机制的方向确认（本次不重新设计）【A】。

---

## 7. 有证据支持的改进建议

> 遵守限制：以下均为"决策与方案层面的建议"，不涉及重新设计员工生成/职业体系/招聘机制，不给出数量、数值或成长公式。

1. **将"固定核心团队＋项目临时招募"从"已确认规则"降级标注为"V1.0 工作流假设，待新架构确认"**【A】。依据：它是 owner 于 2026-11-22 随 V1.0 文档整体写入（commit `998be6e`/`34efc62`/`a97d77e`/`de2aaf7`），但 Issue #7 全 17 条评论中，owner 对招募、彩蛋、契约、渠道都有逐条"批准/裁定"，**唯独对这条基础假设没有独立拍板记录**；且 owner 本人在 2026-11-24 的研究文档中声明现有设计"仅作为审计对象，不构成新架构约束"，并重开相关方向。**按委托要求，不应认定为已确认规则，应视为被重新打开的讨论方向。**
2. **先定"多项目并行"决策，再细化任何员工规则**【A】。人员分配、疲劳口径、招聘时机、临时绑定、事件归属、结算顺序全部依赖它；否则细化出的规则会随该决策推翻而返工（依据第 5 节冲突清单）。
3. **明确"经验→成长"链路归 #8 并承认当前无成长行为**【A,B】。避免文档造成"成长已实现"的误读（game_core.cpp:1089 只有 delta；PROGRESS.md:61 标 M3）。
4. **招聘数值参数在落地前一律保持 TODO**【A】。STAFF_MODULE.md:37 与 comment `7104223489` 都禁止把提案值说成已冻结；避免重蹈 V2 固定数值被废止的覆辙。
5. **稳固且可复用的部分予以保留**【A】：能力/潜力分离、岗位-专业-阶段三分、只预警不随机离职、供应商六属性、临时与外包区分——这些在多份文档高度一致且已入契约，无重议必要。
6. **动态排班先定位为"玩家手动配置的辅助推荐"，而非正式玩法 AI**【D】。依据调度报告结论4与"下一轮建议"，且 STAFF_MODULE.md:20 已定"系统推荐+玩家可手动调整，不做全自动"。
7. **培训/导师/设施/团队关系先按研究建议处理**【D】：不急于落地，可抽象为"公司长期制作能力/稳定性"，与"提升长期制作能力"的目标对齐，同时遵守"不做独立养成游戏"的红线。

---

## 审计边界声明

本次未修改任何代码、文档或正式规则；未重新设计员工生成/职业体系/招聘机制；未制定任何员工数量、属性数值或成长公式。报告基于线上仓库快照与公开 Issue 证据，历史对话库无相关记录可提供额外确认。
