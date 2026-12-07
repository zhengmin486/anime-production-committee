---
title: "M7 长期模拟输入包与有界预演证据（2026-12-03）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-07
canonical_for: m7-scenario-input-prep-2026-12-03
supersedes: []
superseded_by: []
---

# M7 长期模拟输入包与有界预演证据（2026-12-03）

> **口径更新（2026-12-07，#263 裁决）：** 本文使用的开局现金 14,000,000 已被 2026-12-07 #263 裁决取代。M7 正式输入为开局现金 10,600,000、四人周薪合计 177,200/周（监督 / 作画 / 演出 / 脚本），以 `M0_CONTRACT_FREEZE` §14.19 与 `content/opening/starting_team.json` 为准；本文按旧工资体系推导的现金流、产能与工期结论只作历史证据，不再作为验收基线。

> 对应议题 #8 §6.1/§6.2/§7.5 与 [DEVELOPMENT_ROADMAP.md](../plans/DEVELOPMENT_ROADMAP.md) 的 M7 恢复边界。
> 本文件只登记**场景输入与有界预演**，不构成 M7 平衡验收结论；520 周正式运行与据此调参按 §7.5 停止线尚未启动。

## 产物与复现命令

- 场景登记：[scripts/lib/m7-scenarios.mjs](../../scripts/lib/m7-scenarios.mjs)（路线、固定 seed、命令白名单、§6.2 指标口径、运行前登记的 `M7_TEMP` 区间）
- 场景用例：[scripts/m7-scenarios.test.mjs](../../scripts/m7-scenarios.test.mjs)
- 复现：`npm run build:v4` 后执行 `node --test scripts/m7-scenarios.test.mjs`
- 正式运行入口需显式放行：`APC_M7_FULL_RUN=1`（未设置时 `runScenario` 抛 `M7_STOP_LINE`，且 `weeks > 24` 一律拒绝）
- 声望指标（终局/峰值/档位、正负累计、强制/延期/Q_min 计数）、里程碑快照字段与 T6/T7 落点目标见 [ISSUE60_REPUTATION_PREM7_2026-12-04.md](ISSUE60_REPUTATION_PREM7_2026-12-04.md)；这些字段不改变下表路线输入。

## 登记范围

| 路线 | 变体 | 固定 seed | 并发 | 接单模式 | 外包 | 弹性工位目标 |
| --- | --- | --- | --- | --- | --- | --- |
| `quality_single` 高质量单开 | `single` | 20261207 / 20261211 / 20261219 | 1 | committee→contract 回退 | 0/周 | 3 |
| `multi_project` 多项目经营 | `asset_light_dual` 轻资产双开 | 20261223 / 20261229 / 20261231 | 2 | contract | 60/周（东云作画等） | 1 |
| `multi_project` 多项目经营 | `in_house_triple` 全社内三开 | 20261223 / 20261229 / 20261231 | 3 | contract | 0/周 | 3 |
| `steady_normal` 普通稳健 | `steady` | 20261241 / 20261247 / 20261253 | 2 | contract | 30/周 | 2 |

轻资产双开与全社内三开按 §6.1 要求分开登记、分开跑；每条变体都登记企划选择、员工与监督配置、外包选择、资金储备规则四段策略，且周策略只读当前状态（事件固定取第一个选项），不读取未来事件或隐藏状态。

§6.1 白名单逐字保留为 `M7_COMMAND_WHITELIST`（`initialize`、`assign_staff`、`hire_core`、`hire_temporary`、`sign_outsourcing`、`advance_week`、`resolve_event`）。执行器另外使用的三条命令 `start_work / deliver_work / upgrade_facility_expansion` 已于 2026-12-03 由负责人在 #8 裁决批准，正式登记为 [M0 §14.21](../canon/M0_CONTRACT_FREEZE.md) 的场景命令范围（三条都是 M0 §5 既有玩家命令 2/10/24，不新增调试或管理权限）；期望表在 `docs/fixtures/v4-contract-shape.json` 的 `m7_scenario_commands`，由 `npm run audit:v4` 与 `node --test scripts/m7-scenarios.test.mjs` 双向比对。**没有**引入注资、强制满质量或删除成本类调试命令。

## 有界预演结果（真实 v4 WASM，12 周，非正式结论）

| 运行 | 开工数 | 期末现金 | 现金覆盖周数下限 | 外包合同 | 核心编制峰值 | 状态 | 拒绝计数 | 储备门槛跳过 | IP 上门计数 | 系列命中 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| quality_single/single/seed=20261207 | 1 | 170,837,320 | 156.97 | 0 | 4 | running | 无 | 0 | 0 | 0 |
| quality_single/single/seed=20261211 | 1 | 170,856,040 | 157.19 | 0 | 4 | running | 无 | 0 | 9 | 0 |
| quality_single/single/seed=20261219 | 1 | 170,860,720 | 157.25 | 0 | 4 | running | 无 | 0 | 8 | 0 |
| multi_project/asset_light_dual/seed=20261223 | 2 | 254,071,360 | 221.46 | 0 | 4 | running | 无 | 0 | 5 | 0 |
| multi_project/asset_light_dual/seed=20261229 | 2 | 254,080,720 | 221.60 | 0 | 4 | running | 无 | 0 | 6 | 0 |
| multi_project/asset_light_dual/seed=20261231 | 2 | 254,071,360 | 221.46 | 0 | 4 | running | 无 | 0 | 6 | 0 |
| multi_project/in_house_triple/seed=20261223 | 2 | 254,071,360 | 221.46 | 0 | 4 | running | INVALID_STATE×12、hire_core:CAPACITY_EXCEEDED×11 | 0 | 5 | 0 |
| multi_project/in_house_triple/seed=20261229 | 2 | 254,080,720 | 221.60 | 0 | 4 | running | INVALID_STATE×12、hire_core:CAPACITY_EXCEEDED×7 | 0 | 6 | 0 |
| multi_project/in_house_triple/seed=20261231 | 2 | 254,071,360 | 221.46 | 0 | 4 | running | INVALID_STATE×12、hire_core:CAPACITY_EXCEEDED×10 | 0 | 6 | 0 |
| steady_normal/steady/seed=20261241 | 2 | 254,066,680 | 221.38 | 0 | 4 | running | 无 | 0 | 10 | 0 |
| steady_normal/steady/seed=20261247 | 2 | 254,080,720 | 221.60 | 0 | 4 | running | 无 | 0 | 3 | 0 |
| steady_normal/steady/seed=20261253 | 2 | 253,952,640 | 221.07 | 0 | 4 | running | 无 | 0 | 5 | 0 |

上表是 PR #203 评审修复之后重跑 `node --test scripts/m7-scenarios.test.mjs` 的结果（9 个用例全绿，表由该用例的 `console.log` 直接打印，含新增的 IP 观测列）。加入 #60 声望指标与快照字段后，在 `origin/main@6483ae37` 基线重跑：12 条预演仍全部通过，声望字段为新增观测；预演期内没有交付，声望保持初始 100。由于该基线晚于本表登记时的 main，现金数值与本表历史快照不同，正式数值以 M7 运行记录为准，本表不据新结果调整区间。此前版本基于合并 `origin/main@0a5d332`（PR #202，#6 的市场矩阵生成/IP 上门/竞品挤压/伙伴目录化交付）的早期代码登记，差异集中在拒绝计数的计数点与新增列，现金与覆盖率结论未变（`254,071,360` / `221.46` 等逐值相同）。再合并 `origin/main@4d825e6`（#205–#216）并重建 WASM 后重跑，12 行数值逐项不变，说明这批 main 改动（下周预览、团队默契、高规格变体、员工 Schema 对齐）未触及预演输入。市场槽位不再只有 `tv_standard`（170M/52 周），开始出现 `ova_small`（28M/15 周）等短档企划，因此双开在 12 周预演窗口内即可达成。**预登记区间未据新数字调整**（§7.5 停止线）：`started_projects` 等仍保持原 `min/max` 与 `M7_TEMP` 标记。

预演用例断言并全部通过：12 条运行终局 `validate_state` 合法；出现的命令全部在登记表内；起始资金恒为 Runtime 的 14,000,000（无注资）；预演期内最低现金 > 0；推进周数跑满 12 周；第 8 周把状态做一次内存态 JSON 往返（`JSON.parse(JSON.stringify(state))`），从该副本继续推进与连续运行在同一周得到相同 `hash_state`；每条路线首个固定 seed 的同 seed 重放快照逐项相等。此处验证的是**状态内存往返后推进结果可复现**，不是 M0 §8 存档信封的写入/读取，三种存档格式的往返一致性仍是缺口 1。

## 预演暴露的真实门槛（不是实现缺陷，且不得用调试命令绕过）

1. **三开仍受“先交付再扩编”前置。** INV-27 要求每个在制项目有一名合格核心监督，Lv.0 核心编制上限 4 已被开局四人占满，`hire_core` 返回 `CAPACITY_EXCEEDED`；设施 Lv.1 由首个正常直接交付免费发放，Lv.0 直接调用 `upgrade_facility_expansion` 会返回 `INVALID_PHASE`（“完成首作后可免费获得 Lv.1，之后才能付费扩建”，`packages/game-core/src/v4/runtime.cpp:7133`）。合并 #202 后短档企划（如 `ova_small` 15 周）让双开在 12 周内可达，但三开必须等到首作交付与扩编，只能在正式 520 周运行观测。
2. **弹性工位受声望档位。** `temporary_staff_capacity`（`runtime.cpp:1051`，阈值 `{100,250,600,2000,10000,60000,300000}` → 席位 `{1,1,2,2,3,3,4,4}`）在声望 < 100 时只给 1 席，预演期每条路线实际最多签 1 名临时员工。
3. **可外包工序解锁很慢。** 外包要求前序依赖达到 `deliver_at` 阈值（示例：第 1 集 layout 需推进到 85% 才放开原画外包），12 周内没有任何工序达到可外包条件，故预演 `outsource_contracts = 0`；轻资产路线的外包指标只能在正式 520 周运行中评价。
4. **IP 上门已出现，但企划仍无 `ip_id`。** #202 以 `offer_source_type = "ip_visit"` 表达 IP 上门（出现率 `kIpVisitChancePercent = 15`，标注 `[M7_TEMP]`，`runtime.cpp:1158`）。上表的「IP 上门计数」是 `ip_offers_seen`，口径为**每周逐槽统计一次**（12 周 × 并发槽位），12 条预演里有 11 条 ≥ 3、seed 20261207 为 0，只说明上门确实出现，不代表任何一次具体出现的周次；本节不登记「某 seed 第 N 周出现」这种无法由该命令复现的点状结论。该企划对象不含 `ip_id` 键，而 Runtime 的系列谱系与续作系数都以 `ip_id` 为键（`series_base_factor`），所以模拟器把观测拆成「上门企划出现」与「可继承系列命中」两个计数，后者 12 条全为 0，直到 #65 的 IP 身份落地。

结论：有界预演只能证明**输入可表达、可复现、内存态状态往返一致**，不能证明路线差异，也不能替代 M0 §8 的存档读写验收。§8 的 M7 出口（三条路线×≥3 seed 跑满 520 周、至少 2 条不破产、路线差异明显、存档恢复与连续运行一致）按 §7.5 停止线留待 M7 正式运行，本分支未启动，也不据预演结果调参。

## 裁决落地与仍待处理项

1. **§6.1 七命令白名单跑不通 §6.1 自己的路线——已裁决并落地。** 负责人 2026-12-03 在 #8 批准按 M0 §13 正式修订命令契约，将 `start_work`（§5 命令 2）、`deliver_work`（命令 10）、`upgrade_facility_expansion`（命令 24）纳入 M7 场景命令范围，并同步更新 M0 §14.21、`docs/fixtures/v4-contract-shape.json`、`scripts/audit-v4-contract.mjs`、模拟器与契约测试。裁决同时要求不得借此扩大其他调试或管理权限：用例逐条遍历 `shape.commands.exported`，凡不在十条范围内的入口（含注资、强制收尾、中止等）都必须被 `assertStrategyCommand` 拒绝。
2. **市场企划仍无 `ip_id`，续作继承在长局暂不可达——依赖 #65。** #202 已交付「IP 上门」（`offer_source_type = "ip_visit"`），但上门企划不带 `ip_id`，Runtime 的 `archive.series[].ip_id` 与续作系数无法被命中，因此本次实现的续作商业基础继承只能在 M5 单测/原生用例中验证，520 周运行的 `series_inherited_works` 预期仍为 0。该区间已按 `M7_TEMP` 登记为 `min: 0`，不作为路线门槛，也不由本 PR 伪造 IP 资源。

## 与 main 侧回归的关系（合并 `4d825e6` 后的现状）

本分支早期为了让真实 WASM 套件能加载，曾按 `5b0613c` 原样补回 `origin/main@3b79773` 在 #186 v2 导入中丢失的 `market-oracle` 的 `generateProposal`/`weeklyProposalSlot`/`PURPOSE.proposal_gen` 与 `recruit-oracle` 的 `reputationTier`。PR #202 已经把这三条 main 回归正式修好（矩阵生成与 oracle 同步、招聘池逐位一致、`docs/` 根文件归位），因此合并后本分支的 `scripts/lib/market-oracle.mjs` 与 `scripts/lib/recruit-oracle.mjs` 与 main 逐字节一致，早先的补回不再出现在 PR 差异中。

合并后的重跑结果：

- 真实 v4 WASM `node --test scripts/v4.test.mjs`：**324/324 全通过**，首版登记的 12 例市场/招聘 oracle 一致性失败已由 #202 消除，本分支新增的系列继承/Archive 用例包含在内。
- `python scripts/check_docs.py`：**通过**（124 篇文档、3 条 ADR、33 条 active 规范项）。
- `npm run audit:v4`、`node --test scripts/m7-scenarios.test.mjs` 9/9、`node --test scripts/opportunity.test.mjs` 7/7、`npm run typecheck`：通过。
- 原生 `npm run test:native`：**128/128 全通过**。首版登记的 3 条 `INV-22 archive.works[].costs.distribution` 失败（分账表 D）由 `0e0b6da`（PR #213「修正归档投影夹具并让原生测试进入 CI」）解决，本分支不再持有该红灯。
- `scripts/v4-pressure.test.mjs`（520 周双项目压力）仍在第 0 周失败：`assign_staff INVALID_PHASE 监督关键岗位锁定：同项目与公司空闲名册中无合格替补`，#202 与 `abf8c6c` 的员工 Schema 对齐都未消除（分账表 C）；因此 `5b0613c` 基线的 520 周压力记录不能沿用为当前证据。
- 前端 `npm run test --workspace @anime/web`：404/431，27 例失败全在 `apps/web/src/pages/V4Workbench.test.tsx`（分账表 F）。`V4Workbench.tsx` 与 `V4Workbench.test.tsx` 在本分支与 main 逐字节一致，失败源自 `30bb44d` 新增的 `productionSpecTag(offer.blueprint_id)` 未同步测试夹具，与 M7 输入包无关，按 2026-12-03 裁决不在本 PR 修。
