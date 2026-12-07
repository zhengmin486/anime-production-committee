---
title: "数值标定议题 #54–#65 的 M7 前置体系核对（2026-12-04）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-07
canonical_for: numerical-calibration-pre-m7-audit-2026-12-04
supersedes: []
superseded_by: []
---

# 数值标定议题 #54–#65 的 M7 前置体系核对（2026-12-04）

> **口径更新（2026-12-07，#263 裁决）：** 本文使用的四人周薪 786,000 已被 2026-12-07 #263 裁决取代。M7 正式输入为开局现金 10,600,000、四人周薪合计 177,200/周（监督 / 作画 / 演出 / 脚本），以 `M0_CONTRACT_FREEZE` §14.19 与 `content/opening/starting_team.json` 为准；本文按旧工资体系推导的现金流、产能与工期结论只作历史证据，不再作为验收基线。

> 本文只登记**逐参数核对结果与体系缺口**，不构成 M7 平衡验收，也不产生任何调参结论。
> 依 [M7 停止线](M7_SCENARIO_INPUT_PREP_2026-12-03.md)：不启动 520 周模拟、不据模拟结果改数。
> 议题侧的授权边界见各议题 2026-12-02「执行口径补充」评论第 3 条：参数空白处只做**最小可逆记录**，
> 触及玩家控制权、核心规则、经济结算语义、状态所有权、M0 契约时才提交 zm 裁决（见 §12）。

## 0. 核对基线与复现

- 基线：`origin/main@5129102`。
- Runtime：`packages/game-core/src/v4/runtime.cpp`、`kernel.cpp`、`model.cpp`、`include/apc/v4/*.hpp`。
- TS Oracle：`scripts/lib/quality-oracle.mjs`、`market-oracle.mjs`、`recruit-oracle.mjs`、`supplier-oracle.mjs`、`opportunity-oracle.mjs`、`coordinate-random.mjs`。
- 清单：[数值参数目录](../canon/NUMERICAL_PARAMETERS_CATALOG.md)；规则权威：[DECISION_LOG](../decisions/DECISION_LOG.md)；契约：[M0](../canon/M0_CONTRACT_FREEZE.md)。
- 判定只取五值：**一致** / **文档与代码不一致** / **文档有代码无** / **代码有文档无** / **语义或单位缺失**。
- 「代码有文档无」指清单未登记该数值，违反 [§24 交付要求](../canon/NUMERICAL_PARAMETERS_CATALOG.md) 第 1/2/5 条，是本轮最主要的可完成缺口。

## 1. 就绪度摘要

| 议题 | 领域 | 体系就绪度 | 一句话结论 |
|---|---|---|---|
| #54 | 成长 | **基本成立，有 2 处口径未定** | 分段 EXP 曲线与经验倍率已落地且与 DEC-STAFF-011 一致；辅能力经验的「主责基准」语义与潜力生成坐标是一处未定口径 |
| #55 | 职业 | **不成立** | 职业—工作项映射在数据模型层缺字段，主责/协力只是产出排序的事后命名 |
| #56 | 标签 | **不成立** | 八特性零效果实现，全部属内容提案；无标签可标定 |
| #57 | 加班/疲劳 | **部分成立** | 加班四参数已进周结算（旧「加班疲劳未进结算」缺口已闭合）；红灯 `forced_rest`、病假、投入强度仍未接入 |
| #58 | 随机性 | **部分成立** | 统一坐标随机接口成立且可复现；工作量波动与市场热度无实现，purpose 哈希有第二份实现 |
| #59 | 市场 | **基本成立，登记严重滞后** | 市场/竞品/打包参数与 DEC-MARKET 一致，但 20+ 个已实现值从未写进清单、招聘 15 个值零登记，且热度机制键名不对集导致整条链空转 |
| #61 | 公司 | **成立** | 三张公司表与 DEC-COMPANY-003/004 逐值一致；清单 §22 仍写 30,000 是过期值 |
| #62 | 设施 | **不成立** | 六项设施无实体、无建设命令、无槽位字段，**不存在可标定对象** |
| #65 | IP | **不成立** | 缺 `ip_id` 身份字段；IP 门槛/改编难度/授权成本零实现 |

## 2. #54 成长

| 参数 | 位置 | 实际值/公式 | 单位 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|---|
| 七维能力集合 | model.cpp:9；model.hpp:31,36 | planning/direction/original_art/animation/photography/sound/coordination | 枚举 | DEC-STAFF-011、清单 §26.1 | 一致 | — |
| 能力范围 | runtime.cpp:3145（INV-01） | 0–100 | 点 | 清单 §3.1 | 一致 | — |
| 每周经验基数 | kernel.cpp:13 | `kWeeklyExperience = 10` | 0.1 EXP | 清单 §4 | 一致 | 未标 |
| 主责经验倍率 | kernel.cpp:14 | 1000‰ | ‰ | 清单 §4「100%」 | 一致 | 未标 |
| 协力经验倍率 | kernel.cpp:16 | 750‰ | ‰ | 清单 §4、基线 §7.2 候选 70–80% | 一致 | `[M7_TEMP]` |
| 辅能力经验倍率 | kernel.cpp `kSecondaryAbilityExperiencePermille`；runtime.cpp:7136 | 280‰，**主责路与协力路同值平铺** | ‰ | 清单 §4「主责基准 ×28%，协力侧再乘」 | 2026-12-05 已从共用常量拆出独立常量；取值仍待 M7 | `[M7_TEMP]` |
| 统筹经验 | kernel.cpp `kCoordinationExperiencePermille`；runtime.cpp:7146 | 280‰（独立常量，初值沿用旧共用值） | ‰ | DECISION_LOG:1477「主责带有效协力统筹 28%」 | 2026-12-05 已拆成独立常量，与辅能力可分别标定 | `[M7_TEMP]` |
| 分段升级阈值 | kernel.cpp:218-224 | <30→10；30–59→10~16；60–74→35~65；75–89→100~200；90–99→250~450 | 0.1 EXP | 清单 §4 | 一致 | 清单未标 |
| 潜力揭示 gap | kernel.cpp:24；:242 | `≤ 5` | 点 | 清单 §4 | 一致 | 未标 |
| 交付揭示一维 | runtime.cpp:5077-5092；kernel.cpp:269-277 | 非中止/非强制，含监督，取数组首个未揭示维 | 次 | 清单 §4 | 一致 | ASSUMPTION |
| 跨作品 1–2 部计数 | 无 | — | — | 清单 §4 自认未实现 | 文档有代码无 | — |
| 带新加速 135% | 无（`talent_type` 零效果消费者） | — | % | DEC-STAFF-004、清单 §4 | 文档有代码无 | — |
| 触顶处理 | kernel.cpp:235-241,249 | `while < cap`，溢出经验保留 | 0.1 EXP | 清单 §4 | 一致 | — |
| 老搭档默契 | kernel.cpp `kSynergyPerVeteranPairPermille`/`kSynergyCapPermille`；runtime.cpp `veteran_pairs_for` | +50‰/对（A/S 级成功交付、同对不叠加），上限 200‰，作用于 `kHandoverLoss=250` | ‰ | DEC-STAFF-004 老搭档效应、设计基线 §9.3 | 2026-12-05 已按负责人裁决收窄为监督+脚本/作画职业逐对；按职业近似主责属 `[M7_TEMP]` | `[M7_TEMP]` |
| 临时员工不成长 | runtime.cpp:6792；1022-1027 | `potential = ability`，跳过 `apply_growth` | — | DEC-STAFF-004 | 一致 | — |
| 创始人潜力 | runtime.cpp:65,5394 | `min(100, a+15)` | 点 | 清单 §3.2 | 一致 | ASSUMPTION |
| 招聘潜力生成 | runtime.cpp `generate_candidate` | 主能力 `10+sub(11)%31`，非主 `sub(12)%41`（2026-12-05 #261 拆分，旧共用 k=9 与第 7 维能力抽样重叠） | 点 | 清单 §3.1「待标定」 | 主/非主随机坐标已分离；两路区间仍待 M7 标定 | `[M7_TEMP]` |

**阻塞**：辅能力经验与统筹经验共用一个常量，二者候选区间不同（25–30% / 只确认方向），M7 无法独立校准；潜力主/非主共用随机坐标，两路分布不可分离；跨作品揭示与 135% 带新无实现，清单里对应的「已确认」表述无代码支撑。

## 3. #55 职业

| 参数 | 位置 | 实际值/公式 | 单位 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|---|
| 八职业 | runtime.cpp:186 | 作画/演出/脚本/摄影/监督/音乐/声优/美术 | 枚举 | 清单 §3.1 | 一致 | — |
| 职业→主能力 | kernel.cpp:126-144；recruit-oracle.mjs:42-50 | 监督→direction；作画/美术→original_art | 枚举 | 基线 §3 | 一致（**两份实现无对拍**） | — |
| 主能力 + 最多一辅 | model.hpp:111-113；blueprint_catalog_generated.cpp | 蓝图工作项均 1 主 1 辅 | 枚举 | DEC-STAFF-011 | 一致 | — |
| **职业—工作项映射表** | **无**：`WorkItem` 无 role 字段，`allocate()`（kernel.cpp:364-450）不读 `staff.role` | — | — | 基线 §3、清单 §3.2 | **文档有代码无** | — |
| 「不适配」第三档 | **代码不存在** | — | — | DEC-STAFF-011 已废止；DOMAIN_ARCHITECTURE.md:635/638/640、M0:532、清单:992 仍在册（M0:879 已写正确的两档） | 文档与代码不一致 | — |
| 协力产能适配系数 | **无**（只有 `S_eff` 曲线） | — | % | 清单 §3.2「已确认锚点 60%」 | 文档有代码无，且文档口径过期 | — |
| 主/协判定 | runtime.cpp:6723-6731 | 本周正产出降序，rank0=主责，ID 兜底 | — | 清单 §5 | 一致 | ASSUMPTION |
| 综合 S 权重 | kernel.cpp:782-797 | 600/240/160‰ | centi | DEC-STAFF-011 | 一致 | — |
| 综合 S 不进普通项 | kernel.cpp:170-198,904-930 | 只读主/辅能力 | — | DEC-STAFF-011 | 一致 | — |
| 监督资格 S 矩阵 | kernel.cpp:812-823 | short{25,40,50}/ova{0,45,55}/tv{45,55,65}/movie{50,62,72} | 分 | DEC-STAFF-011、M0 §14.20 | 一致 | `[M7_TEMP]` |
| 规模分桶 | kernel.cpp:806-810 | <900 / ≤1100 / >1100 | ‰ | 清单 §26.1 | 一致 | 未标 |
| 转职门槛 | kernel.cpp:36,825；runtime.cpp:8404 | `S ≥ 60` | 分 | DEC-STAFF-011；清单 §3.2 仍写 direction/management ≥70 | 文档与代码不一致（清单过期） | `[M7_TEMP]` |
| 天然监督通道 | kernel.cpp:775-778,829 | 含 director/animation_director/production_manager 英文别名 | 枚举 | 文档只列监督 + 演出 | 代码有文档无 | 未标 |
| 监督兼任产能 | kernel.cpp:407-409 | `budget / 2` | % | DECISION_LOG:833 = 50%；清单:993 写 60% | 清单与代码不一致（代码从决策） | — |
| 六类打磨 ↔ 六展示维 | **无**：polish 只作用 item 标量 milli | — | — | 议题 #55 口径 | 文档有代码无 | — |
| Q_base/Q_sup/Q_cap/Q_ext_cap | kernel.cpp:936-962 | `q_sup=q_base+35%Δ`；`q_cap=min(1e5,1000·⌊(60·max(Q_in,S_sup)+40·Q_in+5e4)/1e5⌋)+8000` | milli | DEC-STAFF-008、DEC-QUALITY-002 | 一致 | — |
| 质量上限 105 | kernel.hpp:131；kernel.cpp:1025；runtime.cpp:4640 | clamp 105000 | 分 | DEC-STAFF-011、基线 §10.2 | 一致，但与 INV-22 存档校验冲突（§12 C-3） | — |
| 核心审美奖励 | kernel.cpp:979-985 | `⌊5·(min(S_sup,Q)−70)/30⌋`，需双双 >70 | milli | DEC-STAFF-008 | 一致 | — |

**阻塞**：职业维度在当前实现里**不参与产能与分配的资格判定**，任何核心员工可被分到任何已解锁工作项。议题要求的「主责/协力两档适配」「职业差异是否形成明确分工」「跨职业能力折损」三者都没有可执行的计算落点，因此本领域参数无法标定。这是体系缺口而非取值缺口，需 #63/#171 侧补数据模型后才能进入标定。

## 4. #56 标签

| 参数 | 位置 | 实际值/公式 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|
| 八特性枚举 | runtime.cpp:843-844,907 | `sub(15)%8` 均匀指派 | 清单 §6、DEC-STAFF-007 | 一致（仅命名与分布，无效果） | 未标 |
| 任一特性的效果幅度 | **无消费者**（`talent_type` 全库仅用于展示与校验） | — | 清单 §6 全部「待标定」 | 文档有代码无 | — |
| team_smooth 减免 / 慢工 / 死线 / 题材专精 | 无 | — | 清单 §4/§5/§6 | 文档有代码无 | — |
| 里程碑领悟 ≤ 2 | 无字段 | — | 清单 §4「已确认」 | 文档有代码无 | — |
| 主创相性 | 无 | — | 清单 §6 | 文档有代码无 | — |
| traits 内容卡 | `content/staff/*.json` 的 `content_proposals.traits`；`validate-content-assets.mjs:18` 的 `V4_STAFF_KEYS` 不含 `traits` | 纯文本提案 | 卡片自标 `status:"v4_7d_converted_m7_temp"`、`talent_type_mapping:"不映射"` | 一致（已正确登记为内容提案） | 已标 |
| `talent_type` 取值域 | runtime.cpp:5398 创始写 `"specialist"` | 旧 v3 四类 | 与 `kTalentArchetypes`、基线 §6.2 冲突；`validate-content-assets.mjs:80` 会拒 | **语义缺失** | 无 |

**阻塞**：八个特性零效果实现 → 没有数值可标定。议题验收要求「标签效果必须写明作用对象、触发条件、作用层、数值单位、叠加顺序、上限」六要素，当前一条都无处落地。
**正面结论**：因特性零实现，**当前不存在任何 tag→质量的旁路**，「标签不绕过 Q_cap/Q_ext_cap/105 上限」这条验收在现状下自动成立。风险在于后续接入时复用 §12 C-1/C-2 两条既有缺口。

## 5. #57 加班与疲劳

| 参数 | 位置 | 实际值 | 单位 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|---|
| `kFatigueWorkGain` | runtime.cpp:63，消费 6807 | +8 | 疲劳点 | 清单 §5 待标定、§22 | 一致 | **无标记** |
| `kFatigueRestLoss` | runtime.cpp:64，6812 | −4 | 疲劳点 | 同上 | 一致 | **无标记** |
| `kMoraleWorkPenalty` | runtime.cpp:61，6809 | −2 | 士气点 | 清单 §22 | 一致 | **无标记** |
| `kMoraleRestGain` | runtime.cpp:62，6813 | +1 | 士气点 | 清单 §22 | 一致 | **无标记** |
| `kOvertimeBoostPermille` | runtime.cpp:72，6649/5751/8091 | ×(1000+300)/1000 | ‰ | 清单 §8 | 一致 | `[PLACEHOLDER]` |
| `kOvertimeCostPermille` | runtime.cpp:73，6492/6566 | 周制作费 ×500‰ | ‰ | 清单 §8 | 一致 | `[PLACEHOLDER]` |
| `kOvertimeFatigueGain` | runtime.cpp:74，6807-6808 | 加班出活 +6 | 疲劳点 | 清单 §8 | **一致——议题旧缺口「加班疲劳未进周结算」已闭合** | `[PLACEHOLDER]` |
| `kOvertimeMoralePenalty` | runtime.cpp:75，6810 | −4 | 士气点 | 清单 §8 无「连续加班/士气」项 | **代码有文档无** | `[PLACEHOLDER]` |
| `F_start` 参与当周产能/质量 | 无（kernel.cpp:200-202、405-406 不读 fatigue） | 疲劳零乘数 | — | 议题归档 vs DECISION_LOG:827「不作为连续乘数」 | 文档与代码不一致（**文档内部自相冲突，代码从 DECISION_LOG**） | — |
| 红灯阈值 `F_end ≥ 90` | 无（`>=90` 零命中） | — | — | 议题；DECISION_LOG:827 `K∈{1,2}` 待标定 | 文档有代码无 | 清单 §5 已标待标定 |
| `forced_rest` 状态机 | model.hpp `Staff` 无字段，runtime 零命中 | — | 周 | M0 INV-28、DOMAIN 645/1746/1810 | 文档有代码无 | **DECISION_LOG:827 已如实登记为实现缺口** |
| 病假判定 | 无（`sick` 零命中） | — | — | 议题 §病假判定 | 文档有代码无 | — |
| 恢复分支归并 | runtime.cpp:6811-6813 | 仅按 `produced==0` 二分，恢复量恒定 | — | 议题「休假/病假/闲置同进恢复分支」 | 语义或单位缺失（未分档） | 无 |
| 休息与保健角恢复加成 | 无设施实体 | — | — | 清单 §13 | 文档有代码无（见 §9） | — |
| 外派疲劳倍率 1.15 | 无（`dispatch` 零命中） | — | 倍率 | 清单 §5 临时参考 | 文档有代码无 | — |
| 投入强度 low 0.8 / high 1.3 | kernel.cpp:1114-1119 | **只作用于周制作费** | 元 | 清单 §8「产能、制作费和疲劳变化」 | 文档与代码不一致（三项只落一项） | 无 |
| `preview_next_week` 疲劳投影 | runtime.cpp:8069-8230 | 输出 `overtime`、`team_capacity_permille`，无疲劳投影 | — | DECISION_LOG:1039 预览须返回「预计疲劳变化区间」 | 文档有代码无 | 无 |
| UI 疲劳展示阈值 | apps/web/src/prototype/CompanyOverview.tsx:108 | `fatigue ≥ 70 → behind` | 点 | 清单 §20.4 | 代码有文档无 | 无 |

### 5.1 周结算实际顺序（`advance_week`）

| 序 | 位置 | 内容 | 与 DECISION_LOG:1024-1032 八阶段 |
|---|---|---|---|
| 1 | 6445 | 冻结快照 | 一致 |
| 2 | 6465 | 刚性预检（含 6492 加班补贴、6496 打磨费） | 一致 |
| 3 | 6540 | 扣款（6566 流水文案 `加班补贴 [PLACEHOLDER #147]`） | 一致 |
| 4 | 6579 | 外包周交付（含 4460-4486 rework/delay 随机） | **文档 4 = 生产推进**，错位一档 |
| 5 | 6611 | 生产推进（6649 加班产能加成、6651 登记 overtime_staff） | 错位 |
| 6 | 6784 | 人员经验、疲劳与「红灯」（6807-6813 疲劳/士气；**无任何红灯判定**） | 文档 5 = 疲劳 + 红灯 → 红灯步骤不存在 |
| — | 6842 | 注释「阶段 5.5」WorkPlan 外包策略，编号回退且排在疲劳之后 | **文档无此阶段** |
| 6 | 6923 | 商业/交付（注释第二次出现「阶段 6」） | 一致 |
| 7 | 6944 / 7003 | 倒计时到期 / 下周开场步（7006 rotate_pool、7007 refresh_temporary_slot、7009 weekly_market_step） | 注释两次「阶段 7」 |
| 8 | 7015 | 事件抽取 + 周数 +1 | 一致 |

「F_end 周末在生产推进之后叠加」这一点与议题归档一致；不一致的是阶段编号整体错位、缺红灯、多出阶段 5.5。

## 6. #58 随机性

**统一接口成立**：`kernel::draw / draw_below`（kernel.hpp:28-29，impl kernel.cpp:111-124，splitmix64 kernel.cpp:55-60）、`Stream` 八值（kernel.hpp:17-26）、`hash_text` FNV-1a32（kernel.cpp:100-109）；JS 镜像 `scripts/lib/coordinate-random.mjs:9-38`。全库无 `rand()` / `mt19937` / `Math.random` 参与结算。

| 位置 | 用途 | 走统一接口 | 受 seed |
|---|---|---|---|
| kernel.cpp:288 | 质量抖动 `bound=11 → −5..+5`，purpose=hash(item\|staff) | 是 | 是 |
| kernel.cpp:594/600 | 外包质量落维（bound=700/300）＋抖动 | 是 | 是 |
| kernel.cpp:736 | 社内质量落维抽取 | 是 | 是 |
| runtime.cpp:873 | 候选生成子坐标 `index*16+k(0..15)` | 是 | 是 |
| runtime.cpp:949 | 常规招聘轮换（staff 流） | 是 | 是 |
| runtime.cpp:1305/1531 | 企划生成（market/offer_gen） | 是 | 是 |
| runtime.cpp:1413/1613 | 员工提案槽（market/proposal_gen） | 是 | 是 |
| runtime.cpp:4412 | 外包 tick roll `0..9999`，阈值 4461/4483 | 是（production 流唯一使用者） | 是 |
| event.cpp:672 | 事件触发 `bound=1000 < random_weight` | 是 | 是 |
| event.cpp:573 | 事件来源伙伴抽取 | 是 | 是 |

| 参数 | 位置 | 实际值 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|
| 工作量围绕预期产能随机波动 | **无**（`points_from_capacity` kernel.cpp:200-202 与 `allocate` 405-406 全确定性） | — | 清单 §18 首行、research 文档 §2.1 | **文档有代码无** | — |
| 市场热度随机刷新 | **无**：`market.heat` 为硬编码四题材初值（runtime.cpp:4086-4089，`changed_week` 恒 0），且键名与企划题材无交集 | — | M0 声明的 `"market/heat"` 坐标 | **文档有代码无** | 见 §12 C-17 |
| 稀有度概率与保底 | runtime.cpp:835-838 | SSR 30‰、SR 150‰、保底 SR 10 / SSR 50 | 清单 §11.2 全「待标定」 | 代码有文档无 | `[PLACEHOLDER]` |
| 分布形状 | 全部为 splitmix64 取模均匀分布 | 无正态/截断/衰减 | 清单 §18 多处写「分布」 | 语义或单位缺失 | — |
| 事件 purpose 哈希 | event.cpp:18 自建 `fnv1a()` | 与 `kernel::hash_text` 重复实现 | 单一哈希入口 | **代码有文档无（第二份实现）** | — |
| `Stream::competition / partner / misc` | C++ 侧零调用 | — | kernel.hpp:17-26 定义八值 | 代码有文档无（三值空转） | — |
| 特殊商业机会 `trigger_permille` | `content/opportunities.json` 120/180/220/280/350；`opportunity-oracle.mjs:77,92` 用 `Stream.misc` + 浮点比对 | **runtime 零消费者** | 清单 §16 | 文档有代码无；且 TS 浮点口径与 C++ 整数口径不同 | — |

**可复现性证据**：同 seed 复现由 `scripts/v4.test.mjs`:138、768、780（项目遍历顺序不改变结果）、1222、2124、6129、8249、8303、9899、8021、8101 与 `scripts/lib/coordinate-random.test.mjs`:12,17 覆盖；存档往返后仍复现由 v4.test.mjs:2136、3227、5856、5944、6141、8166、`v4-pressure.test.mjs:88`、`m7-scenarios.test.mjs:171` 覆盖。
**证据不足**：走真实写盘路径 `apps/web/src/services/saveGameV4.ts` 的「写盘→读档→继续推进多周仍复现」**没有用例**（`saveGameV4.test.ts` 15 例只测信封/校验/迁移/覆盖保护）；无疲劳/加班链在存档往返后复现的专项用例。

## 7. #59 市场

路径缩写：RT=`packages/game-core/src/v4/runtime.cpp`，CAT=数值参数目录。

| 参数 | 位置 | 实际值 | 单位 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|---|
| `kMarketCap` | RT:1114 | 4 | 槽 | DEC-MARKET-001/002 | 一致 | — |
| `kMinimumAcceptableOffers` | RT:1115 | 2 | 个 | DEC-MARKET-001 | 一致 | — |
| 补位规则 | RT:1599 | `max(0, 4−slots)` 只补空槽 | — | DEC-MARKET-002 | 一致 | — |
| `kLockWeeks` | RT:1118 | 2 | 周 | CAT §11.3 | 一致 | — |
| `kExpiryMin/Max` | RT:1116-1117，RT:1402 随机 | 1–3 | 周 | CAT §11.1 只列问题未给值 | 代码有文档无 | `[PLACEHOLDER]` |
| `kFixtureExpiresWeek` | RT:1121，4051 | 3 | 周 | 与 `kExpiryMin/Max` 并存两套到期口径 | **语义或单位缺失**（口径冲突风险） | `[PLACEHOLDER]` |
| `kDepositRegular/IpPermille` | RT:1119-1120 | 50 / 100 | ‰ | CAT §11.3、DL:925 | 一致 | — |
| 矩阵定金档 | RT:1150-1157 `kScaleSpecs` | 50/50/50/60/60/70/**55**/100 | ‰ | DEC-PROD-006「TV-小 5.5%」 | 一致 | — |
| 定金快照/100% 抵扣/终身一次 | RT:1404-1406, 7258, 7271, 7449 | `lock_used` 永不复位；仅 `offer_in_lock` 期抵扣 | 元 | CAT §11.3 | 一致 | — |
| 坐标微扰 | RT:1165-1169 | ±8% 量 / ±10% 费 / ±2 周（`[920,1080]‰`） | %/周 | DEC-MARKET-003/005 | 一致 | — |
| 不可外包比例 ±5% | **无** | — | — | DEC-MARKET-003 第 4 条 | 文档有代码无 | DL:1569 已登记缺口（移交本议题） |
| 产能校验 | RT:1174-1176, 1194 | 9201 厘点/周 ÷4 槽 ×0.90 | 厘点/周 | DEC-MARKET-003 校验 1 | 一致 | `[M7_TEMP]` |
| 保底利润 | RT:1177-1179 | `≥ (内 3000 + 外 4600)/0.80` | 元/点 | DEC-MARKET-003 校验 2 | 一致 | `[M7_TEMP]` |
| 高规格四参数 | RT:1181-1184 | 15% / 1300‰ / +5 / 1150‰ | %/‰/点 | DEC-PROD-007 | 一致 | `[M7_TEMP]` |
| 竞品席位/出场率/强度/折算 | RT:1126-1131 | 2 家 / 65% / 200+100k‰（k<4） / ÷100 / 门槛上界 120 | %/‰ | DEC-MARKET-006 | 一致 | `[M7_TEMP]` |
| `kCompetitorNames` | RT:1132-1136 | 6 个中文名硬编码在 .cpp | — | DEC-PARTNER-001 要求伙伴走 `content/` 目录 | **代码有文档无**，且与同议题目录化取向相悖 | 未标 |
| `kOfferGenres` | RT:1138 | 6 题材等概率 `sub%6` | — | CAT §11.1「题材权重」无值 | 代码有文档无（分布未登记） | 未标 |
| `kProposalChancePercent` | RT:1123 | 40 | % | CAT §11.1 仅列条目 | 代码有文档无 | `[PLACEHOLDER]` |
| `kIpVisitChancePercent` | RT:1192 | 15 | % | M7_PREP 已登记 | 一致（值），CAT 未落值 | `[M7_TEMP]` |
| 热度档 | RT:4296-4305；market-oracle.mjs:30,427 | boom 1200 / high 1100 / mid 1000 / low 900 | ‰ | CAT §15.2/§17.1 提「热度系数」无值 | 代码有文档无 | 未标 |
| **热度机制是否真的生效** | RT:4086-4089 唯一写入点、RT:4296-4300 读取、RT:1138 抽取 | **空转**：`market.heat` 只有 `sf/drama/family/romance` 四键且仅在初始化写入（`changed_week` 恒 0，全库无更新点）；随机企划用 `kOfferGenres` = `action/fantasy/scifi/daily/idol/sports`，与热度键名**无交集** → `heat_factor()` 对每一条随机企划恒返回默认 1000‰，只有开局固定槽 `offer_01`（RT:4066，genre `sf`）命中 high | — | CAT §11.1「市场题材热度对企划供给的影响」列为待标定 | **文档有代码无（机制不可达）** | 见 §12 C-17 |
| 应急外包 | RT:4012-4015 | 速度 135‰、价 140‰ | ‰ | CAT §14.2 无值；`supplier.test.mjs:75` 断言 40% | 代码有文档无 | 未标 |
| 整集打包 | RT:1188-1190 | 1200‰ / 40 点周产能门槛 / 覆盖 700‰ | ‰/点 | DEC-Q10-001；CAT §14.3 **仅 700‰ 登记为 M7_TEMP** | 价格与产能门槛：代码有文档无 | 仅 700‰ |
| 开局四槽结构 | RT:4058-4075；MO:237 同序 | tv_small, ova_large, ova_small, short_small | — | DEC-MARKET-005「1 短篇 + 2 OVA + 1 TV」 | 一致 | `[M7_TEMP]` |
| 招聘全组 15 值 | RT:828-840 | 见清单 §11.2 新登记 | 元/周/‰/次 | CAT §11.2 **全部写「待标定」，零数值** | 代码有文档无 | 全 `[PLACEHOLDER]` |
| Scout 每周一次 | RT:5859 | `last_scout_week == week` 拒绝 | 次/周 | CAT §11.2 | 一致 | — |
| Scout 窗口 | RT:5882 | `week + 2` 固定 | 周 | CAT §11.2「1–2 周」 | 语义缺失（取上限常数，范围未落地） | — |

## 8. #61 公司

| 参数 | 位置 | 实际值 | 单位 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|---|
| 初始现金 | runtime.cpp:5414-5415 | `14000000`（两处同值，无注释） | 游戏元 | M0:848、DATA_DICTIONARY_V4:140、PLAYER_OPENING:106 | 一致 | 未标 |
| 核心编制阶梯 | kernel.cpp:1099-1101 | {4,8,12,16,20,24,30}[level] | 人 | DEC-COMPANY-003/004 | 一致 | 未标 |
| 扩编升级费 | kernel.cpp:1104-1106 | {0,24M,48M,85M,135M,210M,0}（以**前一级**为下标，累计 502M） | 元 | DEC-COMPANY-004 | 一致（下标语义由 7670 守卫兜住） | 未标 |
| 周固定维护费 | kernel.cpp:1109-1111 | {200k,350k,550k,850k,1250k,1750k,2450k} | 元/周 | DEC-COMPANY-004 同值；**清单 §22:896 写 30,000** | 清单与代码不一致 | 未标 |
| 维护费计提点 | runtime.cpp:6482 → 6557 | 每次 advance_week 阶段 3 按当周 level 计提（`operations`，work_id=null） | 元/周 | DEC-COMPANY-004「下一次周结算起计提」 | 一致 | — |
| 弹性工位阈值/席位 | runtime.cpp:1076-1081 | {100,250,600,2000,10000,60000,300000} → {1,1,2,2,3,3,4,4} | 席位 | DEC-COMPANY-004、M0:800 | 一致 | 未标 |
| 弹性工位作用域 | runtime.cpp:5980 | 公司级 `temporary_staff_count`，不按项目、不占核心编制 | 人 | DEC-COMPANY-004 | 一致 | — |
| 首作免费升 Lv.1 | runtime.cpp:7597-7606 | 仅 `deliver_work`→`settle_project(forced=false)` 后，cost=0 无流水 | 级 | DEC-COMPANY-004 | 一致 | 文档 ASSUMPTION，代码无标记 |
| Lv.0 调 `upgrade_facility_expansion` | runtime.cpp:7670-7672 | `INVALID_PHASE` | — | 议题口径 | 一致 | — |
| 统一现金池 | runtime.cpp:111-116（15 类目）+ 3786-3806（INV-16） | 唯一 `finance.balance`；项目账由 `entry.work_id` 派生（5098-5109） | 元 | DEC-FIN-001、清单 §9.2 | 一致 | — |
| 现金危机 / 融资 / solvency | runtime.cpp:3810-3818（INV-18 强制 `loans=[]`、`solvency="normal"`） | 危机机制关闭；预检失败直接破产（6500-6538） | — | DEC-FIN-002/003、清单 §10 | 一致 | 清单 §10 标未来候选 |
| 现金覆盖 4–6 周提醒 | 无（v4Adapter.ts:253 `runwayWeeks:null`） | 未实现 | 周 | 清单 §20.2 临时参考 | 文档有代码无 | 文档已标非硬门槛 |
| 开局四人周薪 | runtime.cpp:5407-5410 | 238k/208k/170k/170k = 786,000 | 元/周 | M0:848 逐项相同 | 一致 | 未标 |
| `economic_simulator.py` 基线 | scripts/economic_simulator.py:11-12 | `initial_cash=50_000_000`、`weekly_fixed_cost=200_000`、`weekly_salary_per_employee=50_000` | 元 | Runtime 14M / 786k | 值与核心脱钩；**已按 #61 明确标为 HISTORICAL / NON-V4，不再作为 V4 结论来源** | 文件头 + scripts/README |

**记账核查**：项目成本聚合（5098-5109）**排除 `operations`**，`salary` 仅在 `work_id` 存在时计入项目 → 闲置员工工资留公司级，与 DEC-ECON-001 一致，**未发现重复计提**。
三处缺口已按 #61/#64 2026-12-04 收口（详见 §17）：① `lock_offer` 定金记 `production`、`work_id=null`、`counterparty=offer_id`，是公司级预付款，不进项目成本，接单时按 §14.13 抵扣、不重复支出；② `extension`/`development` 保持冻结未产出，延播费实记 `production`/`detail_type=extension`，不另造类目；③ `weekly_production_cost` 已由 DEC-ECON-001 补充明确为项目直接成本第五项，DEC-ECON-001 的目标比例不变。

## 9. #62 设施

| 参数 | 位置 | 实现 | 文档口径 | 判定 |
|---|---|---|---|---|
| 设施种类枚举 / 建设命令 / 槽位字段 | **不存在**（runtime.hpp:22-69 无 `build_facility`；model.hpp:56-63 Company 只有 `facility_expansion_level`） | 无 | DEC-COMPANY-002 六项清单；清单 §13「初始槽 2，扩容至 4/6」 | 文档有代码无 |
| 建设费用 / 建设时间 / 升级收益 / 投资回收 / 边际递减 / 叠加上限 / 同类限一座 | 无 | — | 清单 §13、DEC-COMPANY-001 | 文档有代码无 |
| 设施周维护费 | 无独立项 | `weekly_operations_cost` 把办公扩建维护当唯一 operations | DEC-FIN-003 要求「基础房租」与「设施维护费」分别入预检 | **文档与代码不一致（合成一个数）** |
| 建设期 | 升级即时生效（runtime.cpp:7682） | 0 周 | DEC-COMPANY-004「等待期 0 周」vs DEC-COMPANY-001/清单 §13「暂定 2 周」 | **文档之间不一致**，代码按 0 周 |
| 「设施不得直接篡改定金/外包单价/合同报价」 | 定金 RT:1482-1495 只读 `deposit_rate_permille`；外包 6103-6115 只读 `supplier.price_per_unit × mode × premium`；报价 1359/1424-1460 由蓝图+seed 扰动 | 无第三方乘子入口 | DEC-COMPANY-001/002 边界 | **一致（无绕过路径）** |
| 前端 `facilities` 数组 | v4Adapter.ts:224-229 | 「制作工位/会议室/接待柜台/作品档案」纯场景入口，无成本无数值 | 与清单 §13 六项名称/数量完全不同 | **代码有文档无**，易被误读为设施已实现 |

六项设施逐项（休息与保健角 / 作画工作室扩建 / 创作资料库 / 社内摄影与合成室 / 企划与委员会会议室 / 社内试片与音控室）：**建设费、周维护费、效果接入全部为「无」**。疲劳链只有 runtime.cpp:63-75 四个常量、产能链只随核心编制线性放大（1194-1196）、质量链 `kQualityFactorMax=1040`（66）均无设施修正项。

**定性**：这是**整体缺失**，不是断链也不是 M7_TEMP——代码里不存在任何设施标记，kernel.cpp:1094-1112 三张表连待标定注释都没有。DEC-COMPANY-003 末条与 M0:800 已如实登记「六项具体设施效果与办公场地扩容经济仍未实现」。因此议题预设的「无脑必买」与「完全不值得购买」两个风险当前**均不成立，因为根本没有购买对象**：#62 唯一可付费动作是 `upgrade_facility_expansion`，买到的是编制上限而非设施效果。

## 10. #65 IP

| 参数 | 位置 | 实际值 | 文档口径 | 判定 | 标记 |
|---|---|---|---|---|---|
| IP 上门标记 | RT:1309-1310, 1398 | 仅写 `offer_source_type="ip_visit"` | 同左 | 一致 | `[M7_TEMP]` |
| **`ip_id` 生成** | RT:1380-1406 字段列表 | 生成对象**不含 `ip_id` 键** | M7_PREP:70 | 文档有代码无 | 已登记 |
| 系列系数键 | RT:2499-2500 | `if(!ip_id) return 1000` | M7_PREP:63 | 一致（阻塞仍在） | — |
| `kSeriesTierPermille` | RT:2454 | 880/1000/1080/1180/1300 | 清单 §17.2.1 | 一致 | `[M7_TEMP]` |
| `kSeriesAccWeights` | RT:2455 | 600/300/100 | 清单 §17.2.1 | 一致 | `[M7_TEMP]` |
| `kSeriesBandRatioPermille` | RT:2456 | 300/550/750/900 | 清单 §17.2.1 | 一致 | `[M7_TEMP]` |
| `kSeriesTierBoundaries` | RT:2457 | 800/1600/2400/3200 | 清单 §17.2.1 | 一致 | `[M7_TEMP]` |
| 换题材降档 | RT:2490-2495 | 下限 −1（≥880‰） | DEC-SERIES-001 | 一致 | `[M7_TEMP]` |
| IP 获取门槛 / 受众规模 / 改编难度 / 授权成本 / IP 加成 | **RT 无**（`adapt\|改编` 零命中） | — | 清单 §17.1 列 10 项 | 文档有代码无 | — |
| IP 资源目录 | `content/` 无 ips 目录；`content/projects/*.json` 20 卡 **0 个 `ip_id`**，只有 `source_type`（original 9 / light_novel 4 / manga 4 / game 3） | 未接入运行时，仅 `validate-content-assets.mjs` 读 | 清单 §17.1 | 文档有代码无 | — |
| DEC-SERIES-001「继承系数仍未接入商业公式」 | DL:723 vs RT:4653 已在结算调用 `series_base_factor` | 已接入 | — | **文档与代码不一致（决策条目滞后）** | — |
| M7_PREP 行号引用 | 文档称 runtime.cpp:1158，实际 1192 | — | — | 文档与代码不一致（引用漂移） | — |

**阻塞边界**：缺的是**身份字段，不是数值**。M0:92 已把 `ip_id` 列为 Project 可选字段、M0:108 已冻结来源链 `OfferSnapshot.ip_id → Project.ip_id → WorkRecord.ip_id → Archive.series`，因此契约侧**只需在 Offer 生成时填充**、无需新增字段定义；真正的前置是需要一处 IP 名册（现无 `content/ips`，20 张企划卡也无 `ip_id`）。门槛/改编难度/授权成本另需新命令或新守卫，与 DEC-PARTNER-001「零新增 M0 字段」的取向构成流程约束。本轮不实现，仅登记。

## 11. 跨领域：同一公式的多份实现登记册

议题验收要求「Runtime/Oracle 对同一输入得到一致结果」。实际存在八处重复实现，其中两处已漂移：

| # | 公式 | 位置 A | 位置 B | 是否对拍 | 状态 |
|---|---|---|---|---|---|
| 1 | 综合 S | kernel.cpp:782 `composite_s_centi`（命名常数） | kernel.cpp:892 `supervisor_ability_centi`（**字面 60/24/16，绕过命名常数**） | 否 | 数值等价，改一处必漂移 |
| 2 | Q_final | kernel.cpp:932/966 | quality-oracle.mjs:49/96 | 名义上有（v4.test.mjs:2703） | **已漂移**：oracle `ABILITIES` 仍是旧六维（:17-19），`supervisorAbilityCenti` 仍是 70/30 与 50/25/25（:35-46），且**完全没有 polish**。git 显示该文件末次改动 2026-11-28，七维落地在 12-03、打磨在 12-04；DECISION_LOG:825 自认「TS Oracle 仍待完成」 |
| 3 | 职业→主能力 | kernel.cpp:126 | recruit-oracle.mjs:42-50 | 否 | 内容一致，无对拍 |
| 4 | 特性枚举 | runtime.cpp:843 | recruit-oracle.mjs:53-55 | 否 | 同上 |
| 5 | 候选生成 | runtime.cpp:871-911 | recruit-oracle.mjs:120-150 | **是**（v4.test.mjs:6530/6554/6573/6600/7137） | 正面样本 |
| 6 | 默契/磨合派生 | runtime.cpp:6654-6655（结算） | runtime.cpp:8092-8093（预览） | 否 | 同文件两份 |
| 7 | 公司三张表 | kernel.cpp:1099-1111 | apps/web/src/types/gameV4State.ts:21-25 | **是（2026-12-04 新增逐值用例）** | 值一致，前端仍是第二权威源；`economy-calibration.test.mjs` 已守卫 kernel/Oracle/前端三处同值，改数必须三处同改。`apps/web/src/types/gameV4.ts:758-785` 又用 tier 独立重写弹性工位（`flexible_staff_capacity` 与 `runtime.cpp:1077` 语义一致而实现独立） |
| 8 | purpose 哈希 | kernel.cpp:100-109 `hash_text` | event.cpp:18 `fnv1a()` | 否 | 任一改动即事件流漂移 |

**对拍粒度不足（关键）**：v4.test.mjs:2703 的「逐位一致」只比 `floor(/1000)` 的整数分。以 staff_dir 基线 {60,80,45,40,40,40,70}（runtime.cpp:5407）为例，把 direction 改为 88/coordination 改为 74 后，C++ `S_sup=6100` centi 而 oracle `=6160` centi，差 600 milli 落在三个低能力工作项上，**被取整合并吞掉——用例通过 ≠ 规则一致**。

**纯 TS 侧自测、无 WASM 对拍**：`market.test.mjs`、`recruit.test.mjs`（:7-9 自述「本机无 em++，无法与 C++ 逐位对拍」）、`supplier.test.mjs`、`opportunity.test.mjs` 均不 import WASM；`check-market-cases.mjs:5`、`check-recruit-cases.mjs:5` 自述「规则样本，不是运行时」→ `docs/fixtures/market_cases.json` 的 MC-25~MC-31（含 DEC-MARKET-006 点名的竞品坐标手算）**只在 oracle 侧校验**；`supplier-oracle.mjs` 与 `opportunity-oracle.mjs` **从未被 v4.test.mjs 导入**，故清单 §14 外包九字段公式、应急 135/140‰、DEC-MARKET-004 轮盘权重与 §16 `trigger_permille` **完全没有 C++/TS 对拍**。RT:4269 只比对外包随机坐标，不比价。

## 12. 提交 zm 裁决清单（本轮不暗改）

以下各项都触及 DECISION_LOG:827 所列边界之一（核心规则、经济结算语义、状态所有权、M0 字段/不变式），按执行授权第 4 条只做登记与描述，**不改代码、不改 canon 契约文档**。例外：C-12/C-13 已由 #61/#64 的 2026-12-04 收口批次按议题明确口径处理，结果见 §17；其余条目仍按第 4 条登记。

| 编号 | 议题 | 事实 | 位置 | 为什么需要裁决 |
|---|---|---|---|---|
| C-1 | #56/#55/#63 | 事件效果 `target="quality"` 直接对 `item.quality.dims` 加减，**不经 Q_base/Q_sup/Q_cap/Q_ext_cap 四段修型**，只 clamp 0–105，且放行 `\|value\|≤105` | kernel.cpp:618-631、665-668 | 这是当前唯一能让质量越过主责上限的现存通道，与 #56 验收「标签不会绕过 Q_cap」直接冲突 |
| C-2 | #55/#63 | 打磨后质量 `item_quality + polish_recovery + polish_quality` **仅 clamp 105000，不受 Q_cap 约束** | kernel.cpp:545-549 | 基线 §10.2 只说打磨「提高可达上限」，未授权越过 Q_cap |
| C-3 | #55/#63 | `kQualityMax=105` 与 INV-22 存档 `dims` 必须 0..100 冲突 | kernel.hpp:131、runtime.cpp:1699、kernel.cpp:289 | 高打磨或正事件修正的作品会写出非法 Archive；改哪一侧都动 M0 不变式 |
| C-4 | #54 | 辅能力经验与统筹经验共用 `kSecondaryExperiencePermille=280` | kernel.cpp:18 | 二者文档候选区间不同，合并成一常量违反 §24 第 1 条「一字段一义」；拆分需定第二个值。**2026-12-05 已处理（#54）**：拆成 `kSecondaryAbilityExperiencePermille` 与 `kCoordinationExperiencePermille`，初值均沿用 280‰ 标 M7_TEMP，未定新值 |
| C-5 | #54 | 老搭档默契的判定对象：文档=三人关键主创 + A 级 + 逐对；代码=本周全体 assigned、无评级过滤、非逐对 | kernel.cpp:865-873、runtime.cpp:6355-6370 | 属规则语义差异，不是取值差异。**2026-12-05 已按负责人裁决处理（#54）**：按职业认人（监督 + 脚本/作画职业），逐对 + A/S 级成功交付 + 同对不叠加；最终精确主责身份留 M7 |
| C-6 | #55/#56 | TS `quality-oracle.mjs` 仍是旧六维且无 polish | quality-oracle.mjs:17-19,35-46 | 迁移属 #63 归档工作（DECISION_LOG:825 已列「TS Oracle 仍待完成」），本轮不跨议题代做 |
| C-7 | #55/#56 | 「逐位一致」用例只比整数分，会吞掉 600 milli 级差异 | v4.test.mjs:2703 | 收紧粒度会让当前 oracle 漂移立刻变红，等于替 C-6 定解法 |
| C-8 | #57 | 疲劳结算阶段编号与 DECISION_LOG:1024-1032 八阶段整体错位一档，且多出未登记的「阶段 5.5 外包策略」 | runtime.cpp:6445-7045 | 周结算顺序属 M0 契约语义（本文 §5.1） |
| C-9 | #58 | `v4-pressure.test.mjs:88` 无条件跑满 520 周并注资 5 亿，不在 `APC_M7_FULL_RUN=1` 放行机制内 | v4-pressure.test.mjs:88 | 与 M7 停止线直接冲突，需决定是纳入放行开关还是改判据 |
| C-10 | #59/#58 | 市场/招聘用 `[PLACEHOLDER]`、IP/系列用 `[M7_TEMP]`，M7_PREP 只登记 `[M7_TEMP]` 集合 → 招聘 15 值等**未进入 M7 已登记区间** | runtime.cpp:828-840 等 | 标记体系收口会影响 M7 登记与 CI 断言 |
| C-11 | #59 | `kFixtureExpiresWeek=3` 与 `kExpiryMin/Max=1..3` 并存两套到期口径；`kCompetitorNames` 6 家硬编码在 .cpp | runtime.cpp:1121/4051、1132-1136 | 是否与 DEC-PARTNER-001 的目录化取向统一 |
| C-12 | #61 | `scripts/economic_simulator.py:11-12` 用 50M 初始现金 / 200k 周固定 / 50k 周薪，与核心 14M / 786k 完全脱钩 | economic_simulator.py:11-12 | 这是历史标定工具；作废或对齐都会改写既有经济报告的结论来源 |
| C-13 | #61 | 定金归因丢失、`extension`/`development` 僵尸类目、`weekly_production_cost` 未列入 DEC-ECON-001 四类直接成本 | runtime.cpp:7274-7277、111-116、kernel.cpp:1114-1118 | 属经济结算语义与项目成本归因 |
| C-14 | #62 | 六项设施整体未实现；`v4Adapter.ts:224-229` 的四个 `facilities` 场景入口与清单 §13 六项名称不一致 | 见 §9 | 是「先实现设施实体」还是「首版明确不做并把 #62 改为暂缓」需负责人定 |
| C-15 | #65 | `ip_id` 填充 + IP 名册缺失 | runtime.cpp:1380-1406 | M0:108 来源链已冻结，填充本身不需新增字段；但 IP 名册与门槛/授权成本需新内容目录，可能触碰 DEC-PARTNER-001「零新增命令」 |
| C-16 | #55 | 清单/契约侧的「不适配」第三档残留 | DOMAIN_ARCHITECTURE.md:635/638/640、M0_CONTRACT_FREEZE.md:532（同文档 879 已写正确的两档）、清单:992 | 已按负责人 2026-12-04 授权修正（PR #255）：M0 与架构文档统一主责/协力两档，清单不再登记第三档 |
| C-17 | #59/#58 | 市场热度机制不可达：热度键集 `sf/drama/family/romance` 与企划题材 `action/fantasy/scifi/daily/idol/sports` 无交集，且无任何写入点，`heat_factor` 对随机企划恒为 1000‰ | runtime.cpp:4086-4089、4296-4300、1138 | 统一两套题材命名会同时影响企划生成、`focus_genre`（RT:1540）、商业窗口与 Archive 校验（RT:3676-3679），属枚举语义变更，须先定「热度作用于哪套题材名」再动 |

## 13. 本轮已落地的文档修正

只动 [数值参数目录](../canon/NUMERICAL_PARAMETERS_CATALOG.md)（该文件自述「不冻结任何新参数」，且 §25 要求新增/调整参数时同步本文件）。M0、DECISION_LOG、DATA_DICTIONARY、DATA_MODEL、API、contract-shape 一律未改。

| 位置 | 修正 | 依据 |
|---|---|---|
| §3.2 | 协力产能适配系数、监督资格 ≥70、转职门槛改为代码实际口径 | DEC-STAFF-011、kernel.cpp:812-825 |
| §11.2 | 补登招聘与 Scout 的 15 个已实现常量，逐项标 `[PLACEHOLDER]` | runtime.cpp:828-840 |
| §11.1 | 补登市场/竞品/打包/热度的未登记值 | runtime.cpp:1113-1195、4296-4305 |
| §22:896 | 周运营成本 30,000 → 按等级的七值表（Lv.0 = 200,000） | kernel.cpp:1109-1111 |
| §25.1 | 协力 60% / 不适配不得分配 / 监督兼任 60% 三处过期口径 | DEC-STAFF-008:833、DEC-STAFF-011 |
| §23 | 增加指向本文的行 | — |

## 14. 各领域下一步（M7 前）

- **#54**：拆 C-4 的双义常量、定辅能力经验与统筹经验各自的候选值；把潜力生成的主/非主子坐标拆开（runtime.cpp:900-902 共用 `sub(9)`）；登记 C-5。
- **#55**：等 #63/#171 侧补出工作项职业字段后，才能建立映射表；本轮先按 §3 把「无映射」登记为体系缺口。
- **#56**：在 C-1/C-2 收口**之前**不要接入任何特性效果，否则八个特性会立刻复用两条绕过面。
- **#57**：`forced_rest` 属实现缺口（DECISION_LOG:827 已承认），归 #63 主流程；数值侧只需登记 K∈{1,2} 的候选映射表。
- **#58**：决定工作量波动与市场热度是实现还是正式从清单删除；收口 event.cpp 的 `fnv1a` 重复实现。
- **#59**：DEC-MARKET-003 的不可外包比例 ±5% 是唯一未接入轴（DL:1569 已点名移交本议题）；先解 C-17 的题材命名分家，否则四档热度值属于**无法验证的死参数**，标定无意义。
- **#61**：C-12/C-13 已收口（见 §17）；下一步只剩 M7 商业分账与 #7/#8 开局名册落地。
- **#62**：等 C-14 定性。首版若确认不做设施实体，本议题应转为暂缓而非继续找参数。
- **#65**：等 C-15。IP 名册是前置，无名册即无可标定对象。

## 15. 未执行的检查

- 未跑 520 周模拟、未跑 M7 场景、未据任何模拟结果改数（M7 停止线）。
- 未重建 WASM/原生核心，未跑 `npm run test:v4`、`test:native`、`audit:v4`：本轮为纯文档变更，不含代码改动。
- 已执行：`python scripts/check_docs.py`（见 PR 说明）。

## 16. 后续收口（同日，#63/#55）

本节不回改上文快照结论，只登记当日后续分支的状态：

- **C-1 / C-2 / C-3 已收口**：事件正修正与打磨统一受工作项 Q_cap/Q_ext_cap 约束；Archive 六维固定 0–100，全片终评保留 105。
- **C-6 / C-7 已收口**：`quality-oracle.mjs` 迁移为七维与打磨后质量；对拍改用 `q_final_milli` 精确相等。
- **#55 职业映射已接入**：蓝图 `item.key` 驱动主责职业，能力维兜底，无新增持久字段。
- 本轮双运行时结果：`test:v4` 376/376、`test:native` 157/157、`check:docs` 通过。
- 仍未处理：C-4/C-5（#54）、C-8（#57）、C-9–C-17；M7 停止线未动。

详见 [议题 #63/#55 收口记录](ISSUE63_55_QUALITY_PROFESSION_CLOSEOUT_2026-12-04.md)。

## 17. 后续收口（同日，#61/#64）

本节不回改上文快照结论，只登记 #61/#64 经济/公司收口批次的结果：

- **C-12 已收口（按“历史参考”而非对齐旧模型）**：`economic_simulator.py` 与 `run_sensitivity.py` 文件头已明确标为 `HISTORICAL / NON-V4`，并指向 V4 Runtime、`economy-oracle.mjs`、`economy-calibration.test.mjs`；其 50M/200k/50k 旧默认值保留为历史实验输入，不再作为 V4 结论来源。
- **C-13 已收口（口径澄清 + 防回归）**： `DEC-ECON-001` 补充明确 `weekly_production_cost`、加班附加、打磨附加属于项目直接成本；定金记 `production`、`work_id=null`、`counterparty=offer_id`，是公司级预付款，接单抵扣、不重复计入项目成本；`extension`/`development` 保持冻结未产出。`economy-calibration.test.mjs` 新增用例同时断言：项目 `production` 只含周制作费、公司级 `production` 只含定金、`report.funds.costs.production` 不含定金、`counterparty` 保留 Offer 归因。
- **开局名册已定口径**：当前经济基线以 V4 Runtime / M0 的 786,000 元/周为准；`starting_team.json` 的 880,000 元/周保留为 #7/#8 开局名册的 `[M7_TEMP]` 候选，不改内容数值。
- **公司三张表**：新增 kernel/Oracle/前端 `gameV4State.ts` 三处逐值一致性用例；前端仍属第二权威源，改数必须三处同改。弹性工位在 `gameV4.ts` 的独立 tier 实现仍登记在本轮 §11 第 7 条。
- **参数补登**：电视服务 600,000 元、固定前置商业成本 制作费×10%、延播费常量名、整集打包 1200‰/40 点、草稿声望 120 与 `draft_budget/weeks`、`development_fee=0` 已补入数值参数目录。
- **验收**：`test:v4` 380/380、`test:native` 161/161、`test:calibration` 32/32、`test:ledger-audit` 14/14、`audit:v4` 通过、`validate:content-assets` 通过、`typecheck` 通过、`check:docs` 通过（137 文件）。未启动 520 周模拟，未据模拟结果调参。

详见 [议题 #61/#64 经济/公司收口记录](ISSUE61_64_ECON_COMPANY_CLOSEOUT_2026-12-04.md)。
