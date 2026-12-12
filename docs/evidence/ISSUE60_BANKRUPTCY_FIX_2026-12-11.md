---
title: "议题 #60 全操作策略破产修复：设施维护费纳入现金储备（2026-12-11）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-11
canonical_for: issue60-bankruptcy-fix-2026-12-11
supersedes: []
superseded_by: []
---

# 议题 #60 全操作策略破产修复：设施维护费纳入现金储备（2026-12-11）

## 0. 一句话结论

修复 SEP 策略 `weeklyFixedCost()` 写死 Lv0 运营费（200k）的缺陷：改为按设施等级读真实维护费表，
并给设施升级加「升级后 reserveWeeks 周固定支出」的储备闸门。
针对 run `48764317195` 的 3 组单开破产（第 69/188/194 周），以新正式模拟验证是否消除。

## 1. 根因（比初判更深）

初判是「设施升级没算升级后维护费」。检查后发现更根本的问题：

- Runtime `kernel.cpp:1224` `weekly_operations_cost(level)` 维护费表：
  `[200k, 350k, 550k, 850k, 1.25M, 1.75M, 2.45M]`（Lv0→Lv6）。
- SEP `sim/src/policies.mjs` 的 `weeklyFixedCost(obs)` 写死 `salaries + 200000`，**永远按 Lv0 算**。
  该函数是所有现金储备判断的基准：`reserve = weeklyFixedCost * reserveWeeks` 用于
  招聘核心/临时工、开工、设施升级等闸门。
- 后果：设施升到 Lv3–Lv6 后，策略以为每周运营只花 200k，实际花 850k–2.45M，
  低估 0.65M–2.25M/周。储备闸门全线失效，现金被逐步抽干直到破产。
- 证据：run `48764317195` 破产组 52 周 Lv3/现金 20M 仍继续升级到 Lv6，终局现金 <1M；
  成功组同期 Lv4/26M。

## 2. 修复内容（仅 `sim/src/policies.mjs`，+16/-2）

1. 新增 `FACILITY_MAINTENANCE` 表，与 `kernel.cpp:1224` 一致。
2. `weeklyFixedCost(obs)` 按 `obs.company.facilityLevel` 取真实维护费（不再写死 200k）。
   这一处同时修正所有依赖它的储备闸门（招聘/开工/升级）。
3. 新增 `weeklyFixedCostAfterUpgrade(obs)`：按升级后等级算固定支出。
4. 设施升级条件从 `balance >= cost * 1.5~2.0` 改为
   `balance >= cost * 1.5~2.0 + weeklyFixedCostAfterUpgrade * reserveWeeks`。

**不改 Runtime 经济公式、不改维护费数值、不改任何内容/场景配置**——只让策略读对已有的成本口径。
属 #60 执行授权第 3 条「参数/内容空白但不改变核心玩法：最小可逆决策」。

## 3. 验证

- `node --test sim/tests/sep.test.mjs` **14/14 通过**；`node --check sim/src/policies.mjs` 通过。
- 本地无法跑 fullPlay 正式场景：本地原生 CLI shim 缺 5 条 SEP 命令
  （`appoint_supervisor` / `assign_work_item` / `package_episode` / `request_release` / `review_staff_proposal`），
  会报 `core[name] is not a function`；CI 走 WASM 命令面完整。
- **以合并后自动触发的正式模拟 run 为准**：检查原 3 个破产 seed（20261207 / 20261243 / 20261273）
  是否跑满 520 周、其余组是否回归。若破产未消除或出现新回归，需继续迭代。

## 4. 边界

- 修复只影响策略决策，不改玩家规则或经济结算语义。
- 储备倍率 `reserveWeeks` 沿用各原型原值（4–12 周），未调参。
- 目标区间 `M7_REPUTATION_TARGETS` 在本 PR 中**未改**（另需按新路径数据裁决）。
