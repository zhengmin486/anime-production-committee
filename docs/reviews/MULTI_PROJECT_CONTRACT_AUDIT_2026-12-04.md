---
title: "#52 Multi-Project 工程契约审计与验收回读（2026-12-04）"
kind: review
status: reviewed
owner: project
updated: 2026-12-04
canonical_for: []
supersedes: []
superseded_by: []
---

# #52 Multi-Project 工程契约审计与验收回读（2026-12-04）

> 对应议题：[#52 [工程契约][Multi-Project] 多项目并行、周结算与状态隔离契约](https://github.com/zhengmin486/anime-production-committee/issues/52)。
> 基线：`main`（`abf8c6c`），工作分支 `feat/issue51-finance-20261204`。
> 本文只做验收证据回读与缺口登记，不新增玩法、不改动已冻结规则口径。
> **文档与本表存在不等于系统验收通过**：议题正文明确要求负责人按当前 main 逐项回读，本轮不代填远端勾选项。

## 1. 结论摘要

议题的 7 项工程工作与 4 项交付物本轮全部有落点，六条验收中 **五条具备可直接重跑的实测证据**（原生 C++ 与真实 v4 WASM 两侧各一遍）；第六条（阶段范围一致）已给出 M1/M2/M2.5/M3 逐项对照表（见 §2.1），只待负责人签署，本议题侧无未决实现缺口。原 52-T4-A 的所有权口径差异已按第 2 类授权（INV-27 唯一推导）收口为文档同步。

本轮补齐的缺口是三件事：

1. **机器可读的多项目场景表**：新增 `docs/fixtures/v4_multi_project_cases.json`（MP-01…MP-06），由 `scripts/v4.test.mjs:9653` 在真实 WASM 上逐条复现；此前顺序无关性与隔离只有零散的硬编码用例，没有可审计的声明层。
2. **DA §22.5 权威章节**：新增 `docs/canon/DOMAIN_ARCHITECTURE.md` §22.5「多项目遍历与顺序无关性」，把 §6.1/§6.2/§11.2/§22.1/§22.2 投影到多项目情形，给出规范遍历序、哈希顺序无关、随机坐标不共享游标、单周跨域写入责任表与结项隔离口径；fixture 的 `authority.rules` 指向该章节，`npm run audit:v4` 校验章节真实存在。
3. **原生侧对等验证**：新增 `packages/game-core/tests/game_core_test.cpp:3188`、`:3261` 两个 `V4MultiProject` 用例，把 MP-02 的数组排列断言与 MP-05/MP-06 的结项隔离断言在原生核心上也跑一遍（此前原生只有 `V4M3:3139` 的单员工争抢排列）。

## 2. 验收逐条回读

| 验收项 | 结论 | 证据（可重跑） |
| --- | --- | --- |
| 多个项目可同时存在，项目状态无串写 | 已闭环 | MP-01/MP-04（2 与 3 项目并行）断言 `disjoint_contributors`：任一工作项的每个 `contributors` 成员，其 `assignment_work_id` 必须等于该项目 id；MP-05/MP-06 的 `unchanged_work` 用逐项指纹（`status/deadline_week/plan/每个工作项的 work_done/work_total/contributors/quality/in_house_points/external_points`）比对别项目在结项前后完全一致。原生对等：`V4MultiProject.WeeklySettlementIsIndependentOfArrayOrder` 的 contributors 集合断言 + `SettlementIsolationKeepsOtherProjectsAndPendingEvents` 的 `EXPECT_EQ(mp_work(state,"work_b"), mp_work(before,"work_b"))`。命令：`npm run test:v4`、`node scripts/build-core.mjs test`。 |
| 项目遍历顺序变化不影响最终状态和结算结果 | 已闭环 | MP-02 对同一状态生成 5 种数组排列（`as_is`/`works_reverse`/`staff_reverse`/`works_sorted`/`staff_sorted`）后重放同一步骤，断言 `advance_week` 回执逐字段相等且 `hash_state` 相等；既有专项用例 `scripts/v4.test.mjs:777`、`:799`、`:767` 继续覆盖。原生对等：`game_core_test.cpp:3139`（争抢双胜者）与 `:3188`（4 种排列）。实现锚点：`packages/game-core/src/v4/runtime.cpp:6375`–`:6381` 在阶段 1 之后构造按 id 排序的 `ordered`/`ordered_staff`，`:3798`–`:3879` 的 `state_hash` 先把各类数组排序再散列。非空转守卫：`:3212`–`:3223` 断言两个项目本周 `work_done` 之和均 >0，否则排列相等毫无意义。 |
| 员工唯一项目归属等共享资源约束被统一执行 | 已闭环 | MP-03 断言改派是移动而非共享：`staff_ka` 改派到 `work_b` 后 `work_a` 的全部工作项都不再含该贡献者（`contributors_absent`），且 `staff_assignment` 只有一个归属值。MP-02 在整周结算**之后**断言四名员工的归属仍等于玩家命令与立项绑定（INV-27）的结果——该状态未登记 `request_release`，因此把「结算不凭空改写 `assignment_work_id`」变成断言而非说明；撤回消费路径由 `DEC-STAFF-011：release_after_week 在周末结算消费…` 与 `#171 撤回边界…` 两条用例覆盖。`npm run audit:v4` 进一步要求 fixture 的每个 op/断言键都有实现，声明层不能空转。供应商共享产能与外包失败原子性按议题边界由 Vendor 用例覆盖（见 fixture `not_covered`）。 |
| 公司级与项目级财务/事件状态边界清晰 | 已闭环 | 财务侧：MP-01/MP-04 断言 `operations` 全部 `work_id=null`、`production` 必须逐项目出现且不越界，叠加 INV-16 恒等式与 `balance>=0`；#51 的记账命令责任矩阵（`DATA_DICTIONARY_V4.md` §3.7 + `audit-v4-contract.mjs` §8.1）把归因所有权变成 CI 门禁。事件侧：MP-06 先断言 `abort_work(work_a)` 因本项目 pending 被拒（`INVALID_PHASE`，且响应不含 `state`），再断言 `resolve_event(work_id,event_id,option_id)` 只移除目标事件——同 `event_id` 挂在 `work_b` 的事件仍在 pending（`pending_events_works` + `pending_event_ids`）。既有 `scripts/v4.test.mjs:2496` 覆盖交付/关闭同口径。 |
| 项目交付或终止不会留下错误的活动引用 | 已闭环 | MP-05（交付）与 MP-06（中止）断言：目标项目从 `state.works` 消失且 `archive.works` 恰追加 1 条；被结项员工的 `assignment_work_id` 回到 `null`；`no_dangling_references` 逐项扫描员工归属、pending 事件 `work_id`、`contracts[].work_id`、`committees[status=open].work_id` 都必须指向仍在活动集合的项目；终态 `validate_state == {valid:true}`。 |
| M1、M2、M3 各阶段范围与路线一致 | 口径已登记，待负责人签署 | fixture `not_covered` 明确三处不在本议题证据内：供应商共享产能/外包失败原子性（Vendor 用例）、委员会跨项目分账（#6/#51）、520 周长期并行（M7 停止线，本轮不执行）。M1 只要求多空项目并存与隔离、M3 才要求完整经营闭环，与议题「已确认规则」和 `docs/status/PROGRESS.md` M3 本地出口记录一致。本行不含新增压测证据。 |

## 2.1 阶段范围对照（供验收第 6 条签署）

路线权威口径为 `docs/plans/DEVELOPMENT_ROADMAP.md` §阶段边界与防止重复劳动（M1 与 M2、M2 与 M3）：M1 数据结构与周结算编排从一开始就支持 `works[]`，出口只要求两个空项目并存与隔离；M2 负责单部作品纵向切片；M3 必须补上正常玩法可获得的项目来源（企划槽）与基础供应商目录/外包能力，且不得只用手工夹具证明多项目经营成立。

| 阶段 | 路线要求 | #52 契约落点 | 当前证据 |
| --- | --- | --- | --- |
| M1 | `works[]` 状态形状、多空项目并存与隔离、顺序无关 | §6.1 所有权矩阵 + §22.5 规范遍历序 | 路线 §M1 完成记录（PR #66/#111）已登记“双空项目隔离、遍历顺序无关”；本轮 `scripts/v4.test.mjs:777`、`:767` 与 MP-01…MP-04 继续重放 |
| M2 | 单项目全链路 + 交付隔离、存档 round-trip | §6.2 生命周期与结算后处置、§22.5 结项隔离 | `scripts/v4.test.mjs:3226`（两部并存、交付一部不影响另一部、round-trip 哈希一致）、`:1191`（产出与作者不串项目） |
| M2.5 | 刚性支出预检、整周原子回滚、未结项目清算 | §22.2 + §22.5 的“失败不回传被改写状态” | MP-06 `blocked_settlement` 断言 + `scripts/v4.test.mjs:946`、`:2054`（多项目 pending 稳定顺序/到期不丢事件） |
| M3 | 真实企划槽来源的多项目经营、供应商共享产能与外包 | §22.5 跨域写入责任表 | 真实 `start_work` 双项目：`scripts/v4.test.mjs:799`（M3 争抢）、`:1800`（同周各自触发事件）、`:6494`（INV-27 跨项目调动不破坏两个项目的监督）；供应商共享产能与外包失败原子性由 Vendor 用例覆盖，**不在本 fixture 内**（见 `not_covered`） |
| M3 之后 | 跨项目支援、共享工时、委员会跨项目分账 | 议题边界明确“不新增跨项目协作玩法” | 未实现，也不应在 #51/#52 内实现；委员会跨项目分账属 #6 与 #51 范围 |

结论：本议题冻结的是工程边界与可验证契约，四档阶段的“当前必须支持的状态形状”与“后续才启用的玩法行为”已按上表分列，与路线一致；520 周长期并行证据仍归 M7 模拟器阶段（本轮按停止线未执行）。

## 3. 本轮变更与实测数字

变更文件：

- `docs/fixtures/v4_multi_project_cases.json`：**新增**多项目场景声明表（MP-01…MP-06），含 `authority.rules`、`primitives.ops` 声明、`variants` 定义、`notes` 与 `not_covered`。
- `scripts/v4.test.mjs`：新增 `#52 多项目 fixture` 驱动（`mpPermuted`/`mpSteps`/`mpRun`/`mpFingerprint`/`mpExpect`）与该用例；驱动只解释 fixture 声明的 op，遇到未实现 op 直接失败。
- `docs/canon/DOMAIN_ARCHITECTURE.md`：新增 §22.5；同时把 §6.1「待处理事件」生命周期格从旧描述“全部清空后才可推进”改为与 §7.6／DEC-EVENT-001 一致的“仅未查看事件阻塞周推进，结项前须逐项处理”（见 §4 52-D1）。
- `docs/canon/DATA_DICTIONARY_V4.md` §9：机器校验清单补第 10 项（多项目场景表）与第 11 项（两张 fixture 的自洽性）。
- `scripts/audit-v4-contract.mjs` §1.1：新增 fixture 自洽性断言——用例 id 唯一、每个 op 必须在 `primitives.ops` 声明、每个 `expect` 键必须有实现、`variants` 必须成对、引用的 `§章节`/`INV`/`DEC` 编号必须真实存在，外加 `runtime.cpp` 规范遍历序锚点检查。
- `packages/game-core/tests/game_core_test.cpp`：新增 `V4MultiProject` 两个用例与 `mp_pair_state`/`mp_pending_event`/`mp_view_pending`/`mp_cash_identity` 夹具。
- `.github/workflows/v4-contract.yml`：push/PR 路径过滤补 `docs/fixtures/v4_multi_project_cases.json`。

2026-12-04 在本机实跑（合并最新 main 与 #51/#225 变更后重建 v4 重跑）：

```text
npm run test:v4                  → tests 342 / pass 342 / fail 0（含 #52 fixture 用例）
node scripts/build-core.mjs test → 100% tests passed, 0 tests failed out of 141（含 V4MultiProject 两条）
npm run audit:v4                 → 通过：80 条形状、29 条可观测成功回执、27 条命令（含 #219 的 request_release）、M7 场景命令 10 条、2 个 reserved 字段、26/31 条不变式有断言、9 个错误码在用
npm run test:ledger-audit        → tests 14 / pass 14 / fail 0
npm run typecheck                → 无错误
npm run test:unit（web）       → tests 446 / pass 446 / fail 0
npm run test:unit（web）       → tests 446 / pass 446 / fail 0
npm run check:docs               → 通过：129 篇 Markdown、3 ADR、33 条 active canonical
```

负向验证（证明新增审计断言不是空转）：临时把 MP-01 的 `advance_week` 改成未声明 op、把 `no_dangling_references` 改成不存在的键、把 `variants.works_reverse` 改名、把 `authority.rules` 的 §22.5 改成 §22.9，`npm run audit:v4` 精确报出 4 项失败；还原后恢复通过。

未执行：`npm run test:v4:pressure`（520 周）。按 M7 停止线，本轮不启动长周期模拟、不据模拟结果调参；历史 M3 出口记录中的 520 周不变量证据不在本轮复现范围内。

## 4. 待裁决与已登记的口径差异

| 编号 | 事项 | 现状 | 处置 |
| --- | --- | --- | --- |
| M-1（原 52-T4-A） | 立项时的监督绑定会写入 `Staff.assignment_work_id`，而 DA §6.1 该行「允许的写入方」只登记 `Staff（玩家命令）` | 实测（真实 WASM，seed 3，`tv_standard` 蓝图 3 个并行项目，连续 4 周结算）：`instantiate_work` 之后各项目监督的 `assignment_work_id` 立即指向新项目（含非“监督” role 的 `staff_anim` 被绑定为 work_c 监督），而整周结算从不改写归属——未分配的 `staff_post` 四周后仍为 `null`，三个项目分别推进 468/152/116 点。即归属的第二写入者是**立项/替补的 INV-27 绑定路径**，此外 `hire_temporary` 让临时员工签约即归属合同项目，`advance_week` 仅在消费本周 `release_after_week`（M0 §14.20／INV-31，#219 的 `request_release`）时清空归属，别处不改写。 | **已按第 2 类授权收口并经负责人确认（#227 M-1 选方案①）**：M0 INV-27 冻结「每个 producing 项目必须恰有一名监督，且监督本周须归属该项目」，立项命令绑定监督是该规则的必然结果而非第二条归属规则，故 §6.1 该行写入方补全为「`assign_staff`／临时员工签约归属／立项与替补的 INV-27 绑定＋周结算消费本周 `release_after_week`＋结项与关闭清理」，生命周期格改为「每周有效；除上述时机外不变，结项时清空」。§22.5 的跨域写入责任表同步标注阶段 5 的这一消费点。备选方案（监督归属改为 Project 侧派生字段）会改动存档形状与 Archive team 快照，未采纳；若负责人选该方案须另立议题。 |
| 52-D0（本轮新增） | `request_release`（#219）上线后，§6.1 归属行的写入方清单需要把「周结算消费撤回计划」列进去 | 已同步 §6.1 与 §22.5，并把 MP-02 的断言限定为「未登记撤回时归属不变」；撤回消费本身由 #171 的用例覆盖。 | 若负责人认为归属字段应只由玩家命令写入、撤回改为结算外即时生效，属**结算语义**变更，需另案裁决。 |
| M-2（本议题侧） | `release_after_week` 的释放时点 | 归属在本周结算末尾消费后清空，不改为即时释放（#227 M-2 裁决）。该裁决只定时点，不代表批准 #219 的 `request_release` 命令与 WASM 导出——命令接口按各自授权边界单独处理。 | 无代码改动；§6.1/§22.5 措辞与 DECISION_LOG §26 的 M-2 结论一致 |
| 52-D1 | DA §6.1 与 §7.6 关于 pending 事件是否阻塞周推进曾互相矛盾 | 本轮按更新的冻结口径（§7.6 + DECISION_LOG DEC-EVENT-001）修正 §6.1 生命周期格；运行时行为（`runtime.cpp:6355`–`:6361` 只对未查看事件报 `INVALID_PHASE`、`:4601`–`:4606` 结项前必须逐项处理）与该格一致。 | 属文档一致性同步（授权第 2 类，可由权威规则唯一推导）。若负责人认为旧格是有意保留，请回滚该单元格。 |
| 52-D2 | 多项目场景表用 `instantiate_work`（内部夹具入口）而非 `start_work` | 该入口无契约金与委员会，只验证状态形状、产能归属与引用清理；带契约的跨项目财务口径由 `v4_finance_cases.json` 覆盖。 | 已在 fixture `notes` 写明，不冒充商业闭环覆盖。 |
| 52-D3 | 长期并行（520 周）证据缺口 | 见 §3「未执行」。 | M7 停止线解除后补跑，再更新本行。 |

## 5. 下一步

1. 负责人按 §2 表格在 main 上逐条回读并自行勾选/关闭 #52；本轮未改动远端勾选项，也未发表远端评论。
2. 若负责人改选「监督归属作为 Project 侧派生字段」方案，需另立议题同步 M0 §2、§6.1、§22.5 与 Archive `team[]` 快照；本轮的文档同步可用一次 revert 撤回。
3. 若 M3 阶段要开放“跨项目支援”或共享工时，属新增玩法，须先立规则议题再改归属约束；本议题边界明确不做。
