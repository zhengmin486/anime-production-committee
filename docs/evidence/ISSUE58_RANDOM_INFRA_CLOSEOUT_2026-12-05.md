---
title: "议题 #58 随机基础设施收口证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue58-random-infra-closeout-2026-12-05
supersedes: []
superseded_by: []
---

# #58 随机基础设施收口证据（2026-12-05）

基线：`main@bdea2fe`。本轮只收口确定性随机基础设施与复现证据；未启动 520 周模拟、未据模拟调参、未新增玩法。

## 1. purpose 哈希第二实现已收敛（已完成）

- 旧 `packages/game-core/src/v4/event.cpp:18` 自带 `fnv1a()`，与 `kernel::hash_text()` 是同一 FNV-1a32 算法的两份实现；任一改动都会让事件 purpose 坐标漂移并改变既有 seed 的事件流。
- 现删除本地实现，两处事件 purpose 派生（`event.cpp` 的 source 判定与事件卡抽样）统一调用 `kernel::hash_text()`。算法逐行相同，行为不变；保留注释说明为何不得再恢复第二份实现。
- 验证：`npm run test:native` 162/162。事件随机仍由 `v4.test.mjs` 在 CI 用真实 WASM 覆盖。

## 2. 真实写盘→读档→继续推进多周的复现证据（已完成）

- `apps/web/src/services/saveGameV4.wasm.test.ts` 已有真实 IndexedDB 写盘/读档 + 真实 WASM 推进的骨架；本轮补专用用例：开局 seed 7 → 承制立项 → 3 名核心员工真实归属 → `set_plan(overtime:true)` → `saveGameV4` → `loadGameV4` → 继续推进 3 周。
- 断言：读回状态与写盘前逐字段相等、加班计划保留；读档后推进与连续运行的状态、`hash_state` 逐字段一致；周数 +3；至少一名员工疲劳发生变化——证明比对覆盖加班/疲劳链，而不只是静态信封往返。
- 这是真实服务路径（IndexedDB + 核心 `validate_state`/`advance_week`），不是内存态 JSON 往返；本机无 Emscripten，WASM 用例由 CI 覆盖。

## 3. 本议题不扩大实现的部分（维持 12-04 审查口径）

- **工作量随机波动**：Runtime 的 `points_from_capacity` / `allocate` 仍为确定性；按 12-04 裁决不作为 M7 前置阻塞，生产工作量继续由蓝图与产能规则决定，研究文档中的设想标为后续提案。本轮未加 RNG。
- **市场热度坐标与题材映射（C-17）**：归 #59；两套题材枚举不在本议题统一或改名。
- **特殊商业机会 `trigger_permille`**：目前仅 TS Oracle 消费、无 Runtime 消费者，在 Runtime 真正接入前不视为已生效概率参数；由 #59 跟踪。
- **分布形状**：现有抽样仍是 splitmix64 取模的均匀分布，正态/截断/保底衰减未定义；不在本轮凭直觉补造分布。
- **520 周压力脚本**：仍按 PR #246 的 L3 显式专项，不进入默认测试入口；本轮未运行。

## 4. 验证

- `npm run test:native`：162/162。
- `npm run typecheck`（apps/web）：通过。
- `test:v4` 与 `saveGameV4.wasm.test.ts`：本机无 Emscripten 无法重编核心，由 CI 覆盖；不宣称本地通过。
- 未运行 520 周模拟、未据模拟结果调参。
