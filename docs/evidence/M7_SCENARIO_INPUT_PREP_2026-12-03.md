---
title: "M7 长期模拟输入包与有界预演证据（2026-12-03）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-03
canonical_for: m7-scenario-input-prep-2026-12-03
supersedes: []
superseded_by: []
---

# M7 长期模拟输入包与有界预演证据（2026-12-03）

> 对应议题 #8 §6.1/§6.2/§7.5 与 [DEVELOPMENT_ROADMAP.md](../plans/DEVELOPMENT_ROADMAP.md) 的 M7 恢复边界。
> 本文件只登记**场景输入与有界预演**，不构成 M7 平衡验收结论；520 周正式运行与据此调参按 §7.5 停止线尚未启动。

## 产物与复现命令

- 场景登记：[scripts/lib/m7-scenarios.mjs](../../scripts/lib/m7-scenarios.mjs)（路线、固定 seed、命令白名单、§6.2 指标口径、运行前登记的 `M7_TEMP` 区间）
- 场景用例：[scripts/m7-scenarios.test.mjs](../../scripts/m7-scenarios.test.mjs)
- 复现：`npm run build:v4` 后执行 `node --test scripts/m7-scenarios.test.mjs`
- 正式运行入口需显式放行：`APC_M7_FULL_RUN=1`（未设置时 `runScenario` 抛 `M7_STOP_LINE`，且 `weeks > 24` 一律拒绝）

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

| 运行 | 开工数 | 期末现金 | 现金覆盖周数下限 | 外包合同 | 核心编制峰值 | 状态 | 拒绝计数 | 储备门槛跳过 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| quality_single/single/seed=20261207 | 1 | 170,837,320 | 156.97 | 0 | 4 | running | 无 | 0 |
| quality_single/single/seed=20261211 | 1 | 170,856,040 | 157.19 | 0 | 4 | running | 无 | 0 |
| quality_single/single/seed=20261219 | 1 | 170,860,720 | 157.25 | 0 | 4 | running | 无 | 0 |
| multi_project/asset_light_dual/seed=20261223 | 1 | 170,851,360 | 157.14 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×12 | 0 |
| multi_project/asset_light_dual/seed=20261229 | 1 | 170,860,720 | 157.25 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×7 | 0 |
| multi_project/asset_light_dual/seed=20261231 | 1 | 170,851,360 | 157.14 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×10 | 0 |
| multi_project/in_house_triple/seed=20261223 | 1 | 170,851,360 | 157.14 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×12 | 0 |
| multi_project/in_house_triple/seed=20261229 | 1 | 170,860,720 | 157.25 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×7 | 0 |
| multi_project/in_house_triple/seed=20261231 | 1 | 170,851,360 | 157.14 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×10 | 0 |
| steady_normal/steady/seed=20261241 | 1 | 170,846,680 | 157.08 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×9 | 0 |
| steady_normal/steady/seed=20261247 | 1 | 170,860,720 | 157.25 | 0 | 4 | running | INVALID_STATE×13 | 0 |
| steady_normal/steady/seed=20261253 | 1 | 170,732,640 | 156.82 | 0 | 4 | running | INVALID_STATE×13、hire_core:CAPACITY_EXCEEDED×11 | 0 |

预演用例断言并全部通过：12 条运行终局 `validate_state` 合法；出现的命令全部在登记表内；起始资金恒为 Runtime 的 14,000,000（无注资）；预演期内最低现金 > 0；推进周数跑满 12 周；第 8 周存档往返 + 分叉推进与连续运行 `hash_state` 一致；每条路线首个固定 seed 的同 seed 重放快照逐项相等。

## 预演暴露的三道真实门槛（不是实现缺陷，且不得用调试命令绕过）

1. **多开受“首作完成”前置。** INV-27 要求每个在制项目有一名合格核心监督，Lv.0 核心编制上限 4 已占满，`hire_core` 返回 `CAPACITY_EXCEEDED`；设施 Lv.1 由完成首作免费发放（`packages/game-core/src/v4/runtime.cpp:6742`），而 TV 企划工期 52 周，因此双开/三开只能在 52 周之后的正式运行里观测。
2. **弹性工位受声望档位。** `temporary_staff_capacity`（`runtime.cpp:1045`）在声望 < 100 时只给 1 席，预演期每条路线实际只能签 1 名临时员工。
3. **可外包工序解锁很慢。** 外包要求前序依赖达到 `deliver_at` 阈值（示例：第 1 集 layout 需推进到 85% 才放开原画外包），12 周内没有任何工序达到可外包条件，故预演 `outsource_contracts = 0`；轻资产路线的外包指标只能在正式 520 周运行中评价。

结论：有界预演只能证明**输入可表达、可复现、存档一致**，不能证明路线差异。§8 的 M7 出口（三条路线×≥3 seed 跑满 520 周、至少 2 条不破产、路线差异明显、存档恢复与连续运行一致）按 §7.5 停止线留待 M7 正式运行，本分支未启动，也不据预演结果调参。

## 裁决落地与仍待处理项

1. **§6.1 七命令白名单跑不通 §6.1 自己的路线——已裁决并落地。** 负责人 2026-12-03 在 #8 批准按 M0 §13 正式修订命令契约，将 `start_work`（§5 命令 2）、`deliver_work`（命令 10）、`upgrade_facility_expansion`（命令 24）纳入 M7 场景命令范围，并同步更新 M0 §14.21、`docs/fixtures/v4-contract-shape.json`、`scripts/audit-v4-contract.mjs`、模拟器与契约测试。裁决同时要求不得借此扩大其他调试或管理权限：用例逐条遍历 `shape.commands.exported`，凡不在十条范围内的入口（含注资、强制收尾、中止等）都必须被 `assertStrategyCommand` 拒绝。
2. **市场企划没有 `ip_id`，续作继承在长局暂不可达——仍依赖 #6/#65。** 实测固定 seed 的四个市场槽位全部为 `tv_standard` 原创企划且无 `ip_id`，因此本次实现的续作商业基础继承只能在 M5 单测/原生用例中验证，520 周运行的 `series_inherited_works` 预期仍为 0，直到 #65 IP 企划生成落地。该区间已按 `M7_TEMP` 登记为 `min: 0`，不作为路线门槛，也不由本 PR 伪造 IP 资源。

## 为让 WASM 套件可运行而做的最小还原（非本议题功能）

`origin/main@3b79773`（#186 v2 原样导入）删掉了 `scripts/lib/market-oracle.mjs` 的 `generateProposal` / `weeklyProposalSlot` / `PURPOSE.proposal_gen` 与 `scripts/lib/recruit-oracle.mjs` 的 `reputationTier`，但仓库自身的 `scripts/v4.test.mjs`、`scripts/lib/opportunity-oracle.mjs` 仍在导入它们，导致 `npm run test:v4` 与 `node --test scripts/opportunity.test.mjs` 在模块加载期即报 `SyntaxError`。本分支按 `5b0613c` 原样恢复这些导出（不改公式、不改随机坐标），使真实 WASM 验证可以运行；同类导入回归此前已由 #199 处理过一次。

对照实验：在只补回上述导出、不含本分支任何功能改动的 `origin/main@3b79773` 副本上运行同一套件，得到 **12/305 失败**；本分支为 **12/311 失败**，失败用例名逐条相同，本分支新增的 6 例系列继承/Archive 用例全部通过。这 12 例是市场与招聘 oracle 同 Runtime 的逐字段一致性用例（`initialize 招聘池与 oracle 逐候选一致`、`scout *` ×4、`advance_week 市场/招聘池周步骤` ×3、`市场固定四槽`、`市场生成企划只使用已注册 TV 蓝图`、`start_work 抵扣上限`），根因是 #186 v2 把 `GENERATED_SCALES` 从 `['tv']` 扩为 `['tv','ova','short','movie']` 并改了命名/矩阵，Runtime 侧未同步。

`scripts/v4-pressure.test.mjs`（520 周双项目压力）同样在第 0 周失败：`assign_staff INVALID_PHASE 监督关键岗位锁定：同项目与公司空闲名册中无合格替补`，在 `origin/main@3b79773` 副本上以相同错误失败，属员工卡七维规范化后的既有回归；因此本分支沿用 `5b0613c` 基线的 520 周压力记录不再作为当前证据。

仍留在 main 侧、本分支未改动的问题：`python scripts/check_docs.py` 因 `docs/CONTENT_ASSET_INVENTORY_ISSUE186.md`、`docs/ISSUE_186_REMEDIATION_AND_VERIFICATION.md` 放在 `docs/` 根且无 front matter 而失败；原生套件仍有 3 例 `INV-22 archive.works[].costs.distribution 与流水不一致` 失败（`V4CommercialRecords` ×2、`V4ArchiveTeamSnapshot` ×1），在未含本分支改动的 `origin/main` 基线构建中同样失败。
