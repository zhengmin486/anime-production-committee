---
title: "#51 Finance 工程契约审计与验收回读（2026-12-04）"
kind: review
status: reviewed
owner: project
updated: 2026-12-04
canonical_for: null
supersedes: []
superseded_by: []
---

# #51 Finance 工程契约审计与验收回读（2026-12-04）

> 对应议题：[#51 [工程契约][Finance] 统一收入、支出、应收款与现金流水模型](https://github.com/zhengmin486/anime-production-committee/issues/51)。
> 基线：`main`（`abf8c6c`），工作分支 `feat/issue51-finance-20261204`。
> 本文只做验收回读与缺口登记，不新增玩法、不改动 STATUS-18/STATUS-60 至 STATUS-66 的规则口径。
> **文档与本表存在不等于系统验收通过**：下列每条都绑定一个可在本机与 CI 重跑的实测命令。

## 1. 结论摘要

议题的工程工作 1–7 与四项交付物本轮全部落地，六条验收**全部具备可重跑的实测证据**。验收第 4 条“归因汇总与公司总流水可核对”通过显式桥接恒等式闭合；`contract_refund` 的符号矛盾本身属冻结文档内部冲突，已连同其余四项口径差异转移到独立跟踪议题，等待负责人裁决，不再构成 #51 的验收阻塞。

新增的强制点有三层，缺一层都挡不住回归：

1. **运行时**：`INV-17`（类目在冻结集合内 + 现金方向与类目一致）与 `INV-14`（合作模式与投资归属一致）从“只写在文档”变成 `validate()` 真断言。
2. **原生 C++**：`packages/game-core/tests/game_core_test.cpp:2003`、`:2037` 两个 `V4FinanceContract` 用例正/负向各打一遍。
3. **真实 v4 WASM + 契约形状审计**：`scripts/v4.test.mjs:5405`、`:5440`、`:5450`、`:2347` 四条用例，加上 `scripts/audit-v4-contract.mjs:1196` 起的记账责任矩阵审计。

## 2. 验收逐条回读

| 验收项 | 结论 | 证据（可重跑） |
| --- | --- | --- |
| 任意现金变动均可追溯到唯一流水 | 已闭环 | 运行时唯一入口 `spend()` 与逐条 `entries.push_back`；`INV-16 balance == opening_funds + Σ amount` 在 `validate()` 断言；`INV-02` 由 `claim_id` 保证 id 全局唯一。审计对闭环采集的每条流水比对矩阵 id 模式（`npm run audit:v4`）。 |
| 应收款不会增加可用现金 | 已闭环（首版口径） | FN-01：`start_work` 前 `finance.entries` 为空、余额等于期初 14,000,000；企划 `contract_budget` 只是契约金额，只有 `start_work` 才产生 `contract_received` 现金。FN-03：`lock_offer` 定金单独入账，锁定期内 `start_work` 按抵扣后差额记 `investment_paid`，断言“现金净变化为 0”且“定金抵扣不新增退款流水”。跨周分期应收按议题冻结口径不实现。 |
| 同一业务结果不会被多个领域重复记账 | 已闭环 | `assertNoDuplicateCategory` 对 `contract_received`/`contract_refund`/`investment_paid` 按 `(category, work_id)` 断言唯一；FN-03 断言恰好三笔；INV-17 拒绝矩阵外类目，杜绝旁路记账。 |
| 项目归因汇总与公司总流水可核对 | 已闭环（换算口径显式化，符号矛盾另案跟踪） | FN-06（违约金分支）与 FN-08（交付）断言 `Σ(work_id 流水) == archive.finance_summary.profit`。FN-07（退款分支）两视图相差 `2 × contract_refund`，测试把它写成**桥接恒等式断言** `Σ(该项目流水) == profit + 2×contract_refund`，并断言无退款项目第二项恒为 0——归因视图（现金净变化，与 INV-16 同口径）与 Archive 视图（M0 结算利润公式）由此唯一换算，可核对性不再依赖未裁决的符号口径。§3.7 已登记该桥接口径；`contract_refund` 符号本身的矛盾仍按 §4 T4-A 提交裁决，任何单方面改动都会变红。 |
| 投资本金、制作费、制作成本与商业分账互不混淆 | 已闭环 | 24 条记账矩阵把 `investment_paid`／`production`（含加班、定金、延播）／`salary`/`temporary`/`outsourcing`／`commercial_share_received`/`success_reward_received` 分属不同类目与不同来源命令；审计逐条比对方向符号，并断言归因所有权（`work`/`null`/`nullable`）：核心签约费、scout、公司运营、设施升级、定金锁定必须留在公司级，项目周薪/临时周薪按 `assignment_work_id` 可空归因（DEC-ECON-001、STATUS-66）。 |
| STATUS-18 及 STATUS-60 至 STATUS-66 口径一致 | 已核对，边界已登记 | `test('M4 交付：委员会按投资比例分账…')`（`scripts/v4.test.mjs:2369`）断言净池 Pro-rata、BD 不入池、无本金优先回收，对应 STATUS-18/STATUS-56；STATUS-60/61/62/63 对应 FN-01/FN-02 的“立项一次性全额到账 + 制作费与成本分开核算”；STATUS-64 对应 FN-06/FN-07 允许中止后余额上升或下降且不设盈利保证；STATUS-65 对应 FN-01/FN-03 的应收与现金分离。**未实现**：STATUS-56 的特殊商业机会（前置费用即时扣除、签约收益不提前进现金池）目前只有 TS Oracle 与内容目录，`packages/game-core/src/v4/runtime.cpp` 无 `opportunit` 记账入口，属后续议题范围，本轮不伪造覆盖。 |

## 3. 本轮变更与实测数字

变更文件（不含换行符抖动的生成目录）：

- `packages/game-core/src/v4/runtime.cpp`：`kLedgerCategories`/`kInflowCategories` 常量化 + `validate()` 内 INV-17/INV-14 断言。
- `packages/game-core/tests/game_core_test.cpp`：新增 `V4FinanceContract` 两个用例；既有溢出夹具改用 `contract_received`。
- `docs/fixtures/v4-contract-shape.json`：`invariants.asserted_in_validate` 补 `INV-14`/`INV-17`；新增 `ledger.bookings`（24 条）、`categories_frozen_but_unproduced`、`categories_observed_in_audit`、`categories_covered_only_in_wasm_tests`；删除零消费者的 `ledger.id_prefixes`。
- `docs/fixtures/v4_finance_cases.json`：**新增**手算对账 fixture，FN-01…FN-08 逐笔金额、id、类目、归因、余额全为人工推演值。
- `scripts/audit-v4-contract.mjs`：新增 §8.1 记账责任矩阵断言（矩阵自洽、冻结集合与 C++ 常量逐项相等、闭环流水逐条比对 id 模式/类目/方向/归因、未产出类目出现即红、非空转守卫）。
- `scripts/v4.test.mjs`：新增 4 条 #51 用例，修正既有夹具中 `success_reward` → `success_reward_received` 的类目漂移。
- `docs/canon/DATA_DICTIONARY_V4.md` §3.7 改写为记账命令责任矩阵；§9 机器校验补第 8/9 项。
- `package.json` + `.github/workflows/economic-simulator.yml`：把此前没有任何 runner 执行的 `scripts/tests/test_audit_ledger_consistency.mjs`（14 个 node:test 用例）接入 `npm run test:ledger-audit` 与 CI。
- `.github/workflows/v4-contract.yml`：路径过滤补 `docs/fixtures/v4_finance_cases.json`，避免只改手算表不触发门禁。

2026-12-04 在本机实跑（合并最新 main 之后重跑）：

```text
npm run test:v4        → tests 335 / pass 335 / fail 0
node scripts/build-core.mjs test → 100% tests passed, 0 tests failed out of 141
npm run audit:v4       → 通过：80 条形状、29 条可观测成功回执、27 条命令（含 #219 的 request_release）、M7 场景命令 10 条、26/31 条不变式有断言、9 个错误码在用
npm run test:ledger-audit → tests 14 / pass 14 / fail 0
npm run typecheck      → 无错误
npm run check:docs     → 通过（127 篇 Markdown）
```

未执行：`npm run test:v4:pressure`（520 周压力）。按 M7 停止线，模拟器输入与场景已准备，但本轮不启动 520 周模拟、不据模拟结果调参。

## 4. T4 待裁决项（改变经济结算语义 / M0 契约，不在可自决范围）

| 编号 | 事项 | 现状 | 若裁决变更的影响面 |
| --- | --- | --- | --- |
| T4-A | `contract_refund` 符号口径自相矛盾 | DA §7.5 把它列为流入（`amount>0`），同节符号约定又写“`finance_summary.profit` = 该项目全部 entry 之和”，而 M0 §Archive 与 DA §7.6 把 profit 冻结为 `contract_received − contract_refund + …`。FN-07 实测两视图相差 85,131,782 = 2×退款。 | 现金流、INV-16/INV-22 对账、Archive 利润、TS 读模型、FN-06/FN-07 手算表 |
| T4-B | 延播费记 `production` 而非冻结类目 `extension` | id 走 `w{week}.extension.{work_id}`，类目为 `production`，为保持周回执五桶口径 | 回执分桶、Archive `costs` 归因、`categories_frozen_but_unproduced` 登记 |
| T4-C | 事件正向现金无冻结类目 | 内容层禁止 `funds>0`，运行时只对 `funds<0` 记账，故当前无未捕获现金流入 | 若开放事件收入须先定类目与归属 |
| T4-D | BD 公司所得与委员会净池份额共用 `commercial_share_received` | 靠 id 段 `bd`/`commercial` 与 `memo` 区分 | 类目拆分将改变 INV-17 集合与归因视图 |
| T4-E | 应收款三态实体 / STATUS-66 回执桶只读视图 | 首版按约定时点直接到账，不实现跨周挂账；`report.funds` 仍是唯一周现金视图 | 属新增状态语义，须与 M0 命令表一并裁决 |

## 5. 下一步

1. 负责人裁决 T4-A 的符号口径（唯一会影响既有存档数值解释的项）。
2. 特殊商业机会的记账入口若进入实现范围，须先补类目与 `work_id` 归因，再接入 `ledger.bookings` 与手算表。
3. v3 WASM 面与 #51 无关但已无人把关：根 `test:wasm` 会先 `build:wasm` 再跑 `scripts/wasm.test.mjs`，而 `packages/game-core` 同名脚本不构建、直接导入 `apps/web/public/wasm/game-core.*`（在未跑过 v3 构建的检出里必然 `ERR_MODULE_NOT_FOUND`）；任何 workflow 都不跑根 `test`/`test:wasm`。本轮未执行 v3 构建，故只登记事实、不断言其通过。
