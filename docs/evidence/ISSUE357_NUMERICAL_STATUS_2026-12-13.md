---
title: "议题 #357 数值状态矩阵：V1 落地盘点与设施效果缺口（2026-12-13）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-13
canonical_for: issue357-numerical-status-2026-12-13
supersedes: []
superseded_by: []
---

# 议题 #357 数值状态矩阵

> 本文是 [议题 #357 数值平衡总纲](https://github.com/zhengmin486/anime-production-committee/issues/357) §9 交付物之一：全部数值议题与权威规则的状态矩阵。
> 只盘点事实与定位缺口，不在此处标定新参数。按 #357 §8，未经负责人明确授权不启动 520 周正式模拟。
> 基线：`balance/numerical-system-v1@1d33a95`（V1 内核传导 + 天赋 + 设施命令面），已合入 `origin/main` 的 #353/#354 设施储备修复。

## 0. 一句话结论

数值体系 V1 的三层改动里，**传导链常量与天赋八特性已完整接入并各有消费者**；盘点时唯一未落地的是 **六项设施的效果没有进入任何结算函数**——设施当时只有建设/升级/扩容命令、账本扣款、状态字段与周维护占位，属"付费但无效果"。本轮已按首版值补齐该缺口，不是已冻结规则被推翻。

## 1. 权威与分级口径

- 现行规则权威：[DECISION_LOG](../decisions/DECISION_LOG.md)，冲突时以它为准。
- 参数状态：TEMP / CANDIDATE / FROZEN，见 [NUMERICAL_PARAMETERS_CATALOG](../canon/NUMERICAL_PARAMETERS_CATALOG.md)。未验证值不得写成冻结规则。
- 调整分级：#357 §7 的 1–4 级。**1–3 级直接执行**（参数成组、公式与规则边界调整但不动核心经营目标），报告与回滚是交付责任、不是开工前置；**4 级先裁决**。
- 停止线：#357 §8.7 —— 520 周正式模拟仍需单独授权，本文与后续设施接入均不触发。

## 2. 数值议题状态矩阵

| 议题 | 主题 | 当前状态 | 本轮动作 |
|---|---|---|---|
| #357 | 数值平衡总纲 | open（总入口） | 本文 = 状态矩阵交付物 |
| #54 | 员工成长/经验曲线 | 已有 M7_TEMP 候选系数并接运行时 | 精细调整议题承接 |
| #55 | 职业与主辅能力参数 | 80/20 与 85/15 已接 | 精细调整议题承接 |
| #56 | 员工/作品/企划标签 | 无 Runtime 效果对象，暂缓 | 保持暂缓 |
| #57 | 加班/疲劳/恢复 | +8/−4、红灯 90、休养 2 周已接 | 精细调整议题承接 |
| #58 | 确定性随机/seed 复现 | run_id 身份已修（SEG 指纹） | 保持 |
| #59 | 市场供给/报价/热度 | 已关闭，只追未解缺口 | 热度权重仍 M7_TEMP |
| #60 | 声望/评级分布/下游门槛 | 已关闭，以最新证据为准 | 目标重登记已完成 |
| #61 | 公司规模/固定运营 | 与 #64 联合，不重复建模 | 设施阶梯已冻结口径 |
| #62 | 设施参数 | 六项零实现 → V1 加了命令面 | **本轮补效果注入** |
| #63 | 工期/工作量/产能/质量闭环 | 生产侧中心，传导链本轮已改 | 传导常量转正式值验证 |
| #64 | 工资/外包/成本/收入/现金流 | 经济侧中心 | 设施维护费本轮并入 |
| #65 | IP/系列经营 | 依赖完整 Runtime 身份，已具备 | 系列系数仍 M7_TEMP |
| #166 | 特色经营路线候选 | 纳入长期比较 | 旧提案数值不当冻结参数 |

> GitHub 议题状态以仓库实时为准；上表"当前状态"描述的是数值实现口径，不是 issue 开关状态。

## 3. V1 三层落地核对（代码事实）

| 层 | 内容 | 落点 | 状态 |
|---|---|---|---|
| 传导链 | 分段专精 850/150→高段 900/100（主能力≥70）；监督修型 35%→强监督 50%；核心审美阈值 >70→>60、≤5→≤6 分；依赖传递 0.6→0.7 | `kernel.cpp:26-41,1066-1160,910` | ✅ 已接 |
| 天赋八特性 | `genre_specialist` fit+2 / `steady_floor` 样本下限 / `deadline_calm` 高疲劳减免 / `fast_push` 产能+10% / `burst_drain` 加班+15%(团队近似+5%) / `slow_polish` 打磨封顶+2 / `mentor_boost` 经验+35% / `team_smooth` 磨合减免 | `kernel.cpp:63-137,282,396-398,663,1013-1014`；`runtime.cpp:7402-7415,7496-7509,9139-9147` | ✅ 八个均有消费者 |
| 设施命令面 | `build_facility`/`upgrade_facility`/`expand_office`；六类型、错误码、原子性、Level B 存档兼容 | `runtime.cpp:8614-8730`；`model.hpp:55-73`；`v4_bindings.cpp:44-47` | ✅ 已接 |
| **设施效果** | 六项设施定向效果 + 维护费 | 收盘时由 `company.facilities` 派生 `FacilityEffects`，注入 `advance_week` / `preview_next_week` 与周刚性支出 | ✅ 本轮已补 |

## 4. 缺口根因与证据

`runtime.cpp` 中 `state.company.facilities` 的全部引用只在三处：反序列化校验（534-540）、三条设施命令（8629-8717）。生产结算段（7350-7620）与成本段（7105 `weekly_operations_cost`）都不读取设施状态。

- 维护费：`kernel.cpp:1318 weekly_operations_cost(facility_expansion_level)` 只按扩建等级取数组，未加 `kFacilityWeeklyMaintenance`。
- 疲劳：`runtime.cpp:7596-7611` 只用工人的 fatigue 与固定阈值 90，无 rest_corner 恢复/阈值加成。
- 产能：`kernel.cpp:474 allocate` 只按 `team_permille` 与 `capacity_permille`，无按工作项工种的设施加成。
- 样本下限：`kernel.cpp:388 quality_sample` 只有天赋修正，无 reference_library 题材命中下限。
- 返修：`kernel.cpp:627 apply_polish` 无 screening_room 风险降低入口。
- 市场/筹备：`make_offer` 与原创筹备消耗无 planning_room 入口。

**已核验存在的注入机制**（不是零实现，不需要造新系统）：题材热度 `heat_factor`（runtime.cpp:4748）、返修 `polish_recovery_milli`（kernel.cpp:627-651）、磨合 `synergy_with_team_smooth`（kernel.cpp:1014）、红灯 `forced_rest_weeks_for_fatigue`（runtime.cpp:96）。

## 5. 冲突与重复口径核对

1. **编制权威唯一性**：DEC-COMPANY-004 规定核心编制由 `facility_expansion_level` 派生（4/8/12/16/20/24/30），DEC-M7-001  clarified 玩家可 30 人集中一个项目。V1 的 `company.facilities` / `office_tier` 是**设施槽位与效果**轴，不是第二套编制权威——`office_tier` 2/4/6 是设施槽位，编制仍只看 `facility_expansion_level`。本轮不改这条边界。
2. **临时工归属**：核心编制不含临时工；弹性工位按声望 T0/T1=1…T6=4，公司总量限制、不按项目分。设施效果不得扩大编制或工位上限。
3. **质量升级链**：#350 已把质量天花板列为 S 档主因；V1 传导链 + 天赋是主修，设施是定向补充，不得把设施做成全员通用百分比（DEC-FACILITY-001）。
4. **存档兼容**：`facilities`/`office_tier` 是可选字段，缺省 `[]`/0，`schema_version` 保持 2。本轮效果注入只读这两个字段，不改字段形状。

## 6. 本轮执行分级

六设施效果注入属 **#357 §7 第 3 级**：改变数值公式与规则边界，但不改变核心经营目标（作品→金钱/声望→投入→扩大经营），且已在 DEC-FACILITY-001/002/003 裁决范围内。可直接执行，需交付：调整报告（本文随实施补全）、回滚路径（git 分支回退到 `1d33a95`）、受影响场景验证（定向用例 + 策略契约；不跑 520 周）。

## 7. 验证边界

- 轻度验证：`npm run build:v4`（已通过，新 wasm 含三命令）；`npm run test:m7:strategy` 21/22 pass（1 skip）；契约/SEP/flow 交 CI。
- 效果验证：为每项设施加定向原生 + WASM 用例，断言"有设施 vs 无设施"结算差异方向正确、量级可解释。
- 不验证：520 周正式平衡（无授权）、全 30 seed 分布（无授权）。

## 8. 本轮执行结果（2026-12-13）

- **已落地**：六设施效果进入 `advance_week` 与 `preview_next_week` 共用路径；维护费并入 `compute_rigid_weekly_costs`；首版值全部登记在 [NUMERICAL_PARAMETERS_CATALOG §13.1](../canon/NUMERICAL_PARAMETERS_CATALOG.md)，仍为 `[M7_TEMP]`。
- **锚点债**：干净 V1 提交 `1d33a95` 复现同 8 个失败，确认是 V1 自身遗留；同步 TS Oracle 并重锁受影响锚点后，`scripts/v4.test.mjs` 全量通过（本分支 328/328，并入 `origin/main` 后重建 333/333）。`test:m7:strategy` 21/22 pass（1 skip），`sim:test` 30/30 通过。
- **原生用例**：`game_core_test.cpp` 已补 `M7FacilityEffects.*`（中性、定向、升级放大、产能只作用对应工种）；本地 Windows 工具链缺 `rc.exe`，交 CI 执行。CI 首轮暴露 Linux 严格签名与 V1 分段锚点两处问题，已改为 `v4_call`/`GameState` 解码并把低段样例改为主能力 65。
- **契约与前端**：三条设施命令已登记进 M0 §5/§14.24、数据字典、形状夹具和 SEP 全操作白名单，`audit:v4` 通过；前端类型补充可选 `facilities`/`office_tier`，原型事件用例按 V1 数值下的实际触发周（第 6 周）重锁。`test:unit` 533/533、`m7:strategy` 21/22（1 skip）、`sim:test` 30/30 通过。
- **未做**：520 周正式模拟与 30 seed 分布仍未授权、未启动；因此本轮**不声称 S 档已可达**，只说明设施已能按设定影响结算。
