---
title: "议题 #8 M5 收口证据（2026-12-04）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-04
canonical_for: issue8-m5-closeout-2026-12-04
supersedes: []
superseded_by: []
---

# 议题 #8 M5 收口证据（2026-12-04）

> 对应议题 #8 §7.1/§7.2 出口标准，按负责人 2026-12-04 选定的收口口径执行：**§7.1/§7.2 逐条给证据后关闭 #8；§7.3 的 5 条模拟标准整体移交 M7，本议题未评估**。
> 规则权威是在线议题评论与最新 `main`，本文件只是证据索引与缺口登记，不替代 [M0_CONTRACT_FREEZE.md](../canon/M0_CONTRACT_FREEZE.md) 与 [GAME_RULES.md](../canon/GAME_RULES.md)。
> 按 2026-12-02 在 #8 的裁决，员工成长运行时归 #171（已关闭），#8 拥有 Archive、系列谱系、`CompanyResult` 与长期经营事实。

## 交付载体

| 内容 | 载体 |
| --- | --- |
| 续作商业基础继承、Archive/`series_factor` 契约同步、M7 场景输入包与停止线 | PR #203（squash 合并为 main `b1499cf`） |
| 存档信封的真实 v4 WASM 往返证据、main 侧压力/打磨红灯修复、前端继承展示接入、文档收口 | 本收口批次（分支 `feat/issue8-m5-closeout-20261204`） |

## §7.1 代码出口逐条

| 出口标准 | 代码位置 | 归属与说明 |
| --- | --- | --- |
| 经验只从实际工作项/监督活动产生，七维独立升级、溢出保留、上限 MAX、临时员工隔离 | [kernel.cpp `experience_for_participation` / `experience_for_secondary` / `experience_for_coordination` / `experience_threshold`](../../packages/game-core/src/v4/kernel.cpp)、`reveal_next_potential` | #171 运行时；2026-12-05 随 #54 把辅能力/统筹经验拆为两个独立函数，初值不变；本批次仅复验，不改数值 |
| 潜力生成、区间展示、逐步揭示、未揭示不泄露 | `kernel.cpp reveal_next_potential` + [runtime.cpp `validate_state` 的潜力区间/泄露约束](../../packages/game-core/src/v4/runtime.cpp) | #171 运行时 |
| 疲劳/士气黄红灯、带薪强制休养、`departure_warning`，无随机离职或自动解雇 | `runtime.cpp` 阶段疲劳/士气更新（`kFatigueWorkGain`/`kFatigueRestLoss`/`kMoraleRestGain`）、`model.cpp departure_warning` 序列化 | **部分实现**：空闲周恢复与 `departure_warning` 已落地，随机离职/自动解雇不存在；红灯 `forced_rest` 的离散状态转换仍未接入 Runtime，已按 [PROGRESS.md 2026-12-02 章节](../status/PROGRESS.md) 与 [DATA_DICTIONARY_V4.md](../canon/DATA_DICTIONARY_V4.md) 的 `待实现` 登记，不在本议题补 |
| Archive 受控 append 与完整校验，已有条目不更新/删除/重排，系列可追加且支持分支 | [runtime.cpp `archive_work_record` / `archive_exact_fields` / INV-22 校验段](../../packages/game-core/src/v4/runtime.cpp)、`series_accumulation` | #8 交付 |
| 正常/到期/关闭/破产/主动结束按冻结顺序结清归档，终局只生成一个 `CompanyResult` | `runtime.cpp finalize_delivery` / `finalize_company` | #8 交付 |
| `CompanyResult` 用累计事实+最终状态+特殊评价生成，破产最高优先级，正负评价并存且不直接降档 | [runtime.cpp `build_company_result`](../../packages/game-core/src/v4/runtime.cpp) | #8 交付 |
| C++、契约文档、数据字典、前端类型一致；旧 v3 接口退出 | [gameV4.ts `seriesAccumulation` 与 `series_factor` Schema](../../apps/web/src/types/gameV4.ts)、[DATA_DICTIONARY_V4.md](../canon/DATA_DICTIONARY_V4.md)、[NUMERICAL_PARAMETERS_CATALOG.md §17.2.1](../canon/NUMERICAL_PARAMETERS_CATALOG.md) | `npm run audit:v4` 比形状/回执/命令三张表 |

## §7.2 测试出口逐条

用例名可在 `scripts/v4.test.mjs`（真实 v4 WASM）、`packages/game-core/tests/game_core_test.cpp`（C++ 原生）与 `apps/web/src/**` 中检索。

| 出口标准 | 证据用例 |
| --- | --- |
| 零产出/纯分配/纯外包/临时员工/空挂监督无经验；系数与舍入可手算 | WASM `M5 零产出不获取经验或揭示潜力`、`临时员工不积累长期经验，结项后退出名册但保留团队快照`、`M5 正产出按主责 100%、协力 75% [M7_TEMP] 获取经验，监督另获方向与管理经验`、`M5 纯外包正产出同样形成实际监督履职`、`DEC-STAFF-011：主责带有效协力获得 coordination 经验，协力按 75% 成长`；原生 `V4StaffGrowth.ParticipationUsesPrimaryAndAssistCoefficients`、`PositiveOutsourcingOffsetByReworkStillCountsAsSupervisorWork`。经验与产出绑定，故「空挂监督」由零产出用例同口径覆盖，未单列独立用例 |
| 分段阈值、单周多级、溢出保留、上下限、MAX 后停止、其他维继续成长 | 原生 `V4StaffGrowth.AppliesThresholdsAcrossMultipleLevelsAndKeepsRemainder`、`RevealsNearCapAndStopsOnlyTheMaxedDimension`、`UsesCandidateCurveThresholdBoundaries`、`HandlesExperienceAtIntegerLimitWithoutOverflow` |
| 第 1/2 部作品与接近上限时揭示、揭示不自动升能力、重载同 seed 一致 | 原生 `V4StaffGrowth.DeliveryRevealsOneDimensionInArrayOrder`、`ZeroGainDoesNotRevealCappedOrNearCappedPotential`；WASM `同 seed 同操作序列产生相同哈希` |
| 红灯当周计薪、休养 K 周、期间不可分配、连续低士气不离职 | **部分**：无随机离职与解雇守卫有 WASM `dismiss_staff：解雇后至少保留 1 名核心员工` 等用例；`forced_rest` 的 K 周锁定/恢复断言随实现缺口一起移交后续，本议题不声称已测 |
| 旧 Archive 前缀在交付、系列追加、终局、读档中不变；重复结算失败原子 | WASM `INV-22：同 IP 续作只追加作品和最后周，历史载荷与系列标题冻结`、`INV-22：Archive 载荷、系列引用和追加顺序损坏时整周拒绝`、`M5 长期商业记录：按 Archive 顺序累计并排除成功奖励，存档重放不变`、`M2 关闭路径：… finalize_company 只生成一次结局`、`M2 结清负余额：提交前原子拒绝，不写流水或 Archive`；读档侧见下 |
| 系列引用无自指/循环/未来引用，支持分支；续作只继承商业基础 | WASM `M5 系列分支：同 IP 同周并行交付只追加作品，自指与倒序引用被拒绝`、`INV-22：series_factor 与系列前缀不一致或整组缺项时拒绝`、`M5 系列继承：续作只继承商业基数，制作质量与评价独立计算`、`M5 系列继承：换题材续作在 Runtime 里降一档，差评前作不抹掉积累` |
| 三路径结局、空历史、最佳作品平分、非正常完成、正负评价并存 | WASM `M5 公司结局：空归档生成候选综合评价与核心员工终局快照`、`… S 级代表作跨多个档次且同分最佳保持首个`、`… 破产优先覆盖成就，正负特殊评价仍可并存`、`… 主动结束与十年期满使用同一评价标准`、`… 真实 WASM 拒绝 Archive 利润的 int64 下溢回绕`；原生 `V4CompanyEnding` |
| `test:v4`、类型检查、契约审计、受影响回归通过；固定 seed 哈希、保存/恢复、遍历顺序无关有证据 | 见下「闸门结果」与「存档证据」；顺序无关用例：`M3 外包合同数组顺序不影响同周交付与状态哈希`、`供应商、合同与专业数组顺序不影响规范化哈希`、`伙伴、委员会与成员数组顺序不影响规范化哈希`、`M3 同员工双项目争抢：唯一归属、两种胜者与输入顺序无关` |

## 存档证据（缺口 1）

[saveGameV4.wasm.test.ts](../../apps/web/src/services/saveGameV4.wasm.test.ts) 把前端存档服务接到**真实 v4 WASM**（与 `gameV4.test.ts` 同一 `doMock` 手法，非 mock 校验器），7 例覆盖 M0 §8.2 矩阵与 §8.3 硬规则：

- 合法 v4 信封：用真实命令推进 3 周后落盘，读档状态与原状态逐字段相等；读档后再推进一周的 `report` 与连续运行逐字段相等，`hash_state` 相同。
- 三类损坏形状（INV-16 余额恒等式、INV-02 员工 id 重复、INV-09 归属悬空）：核心 `validate_state` 给出具体 INV 结论，前端严格 Schema 在同一形状上同样拒绝，槽位原档不被改写。
- 派生字段（`risk`）与循环引用在解码阶段拒绝，不落到核心；失败后记录原样保留。
- `v1/v2/v3` 与未知高版本一律 `SAVE_VERSION_UNSUPPORTED`，`overwrite` 写入同样不得改写旧档。
- 旧 v4 缺 `temporary_candidates` 与旧六维员工形状：迁移后不仅前端通过，核心 `validate_state` 接受，且能与未迁移原档同周推进到相同 `hash_state`。
- `rules_version` 不一致仍允许加载，核心照旧接受状态（§8.3-3）。
- #231 之后带正数 `contract_refund` 流水的旧存档：核心按 `INV-17 流水方向与类目不符` 拒绝，前端 `SAVE_CORRUPT` 拒绝，两层口径一致。

## 闸门结果

基线 = `origin/main@28c33ab`（含 #231/#232/#233 等主线更新）。本批次随后已合并 `origin/main@3c8b627`（#238 决策登记、#241 M7 前置体系核对、#243 路径修正，均为文档改动），合并后重跑文档与契约审计闸门通过。

| 闸门 | 命令 | 结果 |
| --- | --- | --- |
| 真实 v4 WASM | `node --test scripts/v4.test.mjs` | **346/346 通过** |
| C++ 原生 | `npm run test:native` | **151/151 通过** |
| 契约形状审计 | `npm run audit:v4` | 通过（80 形状、30 回执、28 命令、M7 场景命令 10 条、26/31 不变式有断言） |
| 类型检查 | `npm run typecheck` | 通过 |
| 文档闸门 | `python scripts/check_docs.py` | 通过（合并 `origin/main@3c8b627` 后 131 篇 / 3 ADR / 33 canonical） |
| M7 场景输入包 | `node --test scripts/m7-scenarios.test.mjs` | **9/9 通过**（未启动 520 周正式运行） |
| Web 单测 | `npm run test:unit` | **459/459**：含新增 `saveGameV4.wasm.test.ts` 7 例、`V4Workbench.test.tsx` 35 例，以及修复 H 后转绿的 `PrototypeApp.test.tsx` 19 例 |
| v4 浏览器端到端 | `npm run test:browser:v4` | **8/8 通过**（Chromium） |
| v3 浏览器用例 | `npm run test:browser` | 本机不可跑：`scripts/build-core.mjs` 需要 Emscripten 4.0.23，本地 `.tools/emsdk` 未装该版本，v3 核心与 dist 无法本地构建；由 CI 的 `browser-verification` job 验证（见分账表 I） |
| 520 周压力 | `node --test scripts/v4-pressure.test.mjs` | **通过**（918s）：`week=520`、`reason=time_limit`、`starts=34`、`contracts=24`、`resolved=568`、`archive=34`、`saveReplayVerified=true`；周 260 的存档 JSON 往返重放与连续运行同哈希。属**状态不变量回归**，不是 M7 经营平衡证据 |

## main 侧红灯在本批次的处理

按负责人 2026-12-04「一起修」口径，本批次修复挡住 #8 证据的 main 侧红灯，登记见 [main 既有回归红灯分账](../reviews/MAIN_REGRESSION_TRIAGE_2026-12-03.md)：

- **C（压力夹具第 0 周 `INVALID_PHASE`）**：[v4-pressure.test.mjs](../../scripts/v4-pressure.test.mjs) 的开局剧本改为与 #233 收口后的 `browser-v4` 同一剧本——先断言临时员工即使职业为监督也不得接管在制项目、再断言空补位被「监督关键岗位锁定」守卫拒绝，然后用命令 25 `change_staff_profession` + 命令 28 `appoint_supervisor` 交接替补监督，之后才调离并解雇创始监督。夹具只改测试数据与命令序列，不改核心资格规则。
- **压力夹具的外包筛选**：`signDrawingContract` 的能力键从 `drawing` 跟随 DEC-STAFF-011/#226 改为 `original_art`（`content/vendors` 的 `supplier_genga.specialties` 已用新键），否则 520 周内一条外包合同都签不出去，`shared supplier contracts were reused` 断言失去意义。
- **G（`#171 专项打磨上界` 与事件 pending 守卫互锁）**：[v4.test.mjs](../../scripts/v4.test.mjs) 该用例的 16 周循环先按 M0 §14.1 查看并处理 pending 事件再推进，与同文件 `resolveTvEvents` 同一写法；不改核心。
- **F（`V4Workbench.test.tsx` 27 例缺 `blueprint_id`）**：已由 main 自行修复，本批次在 `28c33ab` 基线上复验该文件不再失败。
- **H（四场景 `PrototypeApp.test.tsx` 2 例，本批次修复）**：#232 把 `content/events/reference_bg_misuse.json` 接入 Runtime 事件 catalog 后，种子 `20261127` 的剧本第 1 周就有未查看事件，`推进本周` 置灰、周标签变为「事件待处理」，「连续 6 个干净周 + 第 6 周探班」的前提失效。用真实命令序列探针确认：把第 1 周事件按核心流程查看并处理后，`station_visit` 仍在第 6 周出现。故只在测试里加 `clearMidStoryEvents()` 走真实按钮清理中途事件，探班本身的断言原样保留，周标签期望改为真实状态；**不改核心、事件目录与数值**。修后 `npm run test:unit` 459/459。
- **I（CI `browser-verification` 的 v3 用例，本批次同步修复）**：同一根因让 `scripts/browser.test.mjs:416` 的 6 周剧本卡在同一处；main 自 #232 合并起该 job 即为 X（PR #236 同样失败）。本批次在循环里加入等价的 `clearMidStoryEvents(page, drawer)`。本机缺 Emscripten 4.0.23，v3 核心与 dist 无法本地构建，故该修复**由 PR #240 的 CI job 验证**，不声称本地已跑。

## §7.3 与遗留边界

- §7.3 的 5 条模拟标准**未在本议题评估**：M7 停止线仍然有效，场景输入包、12 条固定 seed 运行登记、指标口径与运行前 `M7_TEMP` 区间见 [M7_SCENARIO_INPUT_PREP_2026-12-03.md](M7_SCENARIO_INPUT_PREP_2026-12-03.md)；正式 520 周运行需显式设置 `APC_M7_FULL_RUN=1` 才放行，未据此调参。
- 续作继承的**数值标定**全部留给 M7：分档阈值 300/550/750/900‰、权重 600/300/100、系数 880/1000/1080/1180/1300‰ 均为 `[M7_TEMP]` 候选档位。
- 系列谱系仍依赖 #65 的 `ip_id`：#202 的「IP 上门」只以 `offer_source_type="ip_visit"` 表达，企划不带 `ip_id`，故长期模拟中续作场景尚未真实出现。
- main 的 [M7 前置体系核对](NUMERICAL_CALIBRATION_PREM7_AUDIT_2026-12-04.md) §10（PR #241，2026-12-04 合并）独立复核了本批继承参数：`kSeriesAccWeights`、`kSeriesBandRatioPermille`、`kSeriesTierBoundaries` 与换题材降档四项与代码**一致**且都标 `[M7_TEMP]`，同时登记 DEC-SERIES-001 的「继承系数仍未接入商业公式」为**决策条目滞后**。本批次据此在 [DECISION_LOG.md](../decisions/DECISION_LOG.md) 补 2026-12-04 接入状态更新取代该句，不改决策内容。同一核对也确认 IP 名册与 `ip_id` 填充仍未接入，与上一条边界一致。
- `forced_rest`（红灯强制休养）的 Runtime 状态转换与前端 1–2 周计划预览是独立缺口，按其登记归属后续处理，不由 #8 关闭动作消解。
- 10 张事件卡仍停在 `content/events/incoming/`（#232 交付），接入与否属内容线。
