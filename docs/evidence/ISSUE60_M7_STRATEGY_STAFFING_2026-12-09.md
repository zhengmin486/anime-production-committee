---
title: "议题 #60 M7 场景输入修正：Lv.0 按负载接单与 Lv.1 编制补满（2026-12-09）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-09
canonical_for: issue60-m7-strategy-staffing-2026-12-09
supersedes: []
superseded_by: []
---

# 议题 #60 M7 场景输入修正（2026-12-09）

> 上游归因：`docs/evidence/ISSUE60_M7_STAFFING_TRAP_2026-12-09.md`（PR #313）。
> 本文落地该文档「建议下一步」里的两条残留，**只改场景输入**：
> 不改 `M7_TEMP` 数值、不改路线/seed/预登记区间与声望目标、不改 Runtime/WASM 契约、不启动 520 周正式模拟。
> 改动后矩阵仍为 30 组，先用 52 周预演（`prep_run_max_weeks` 内）对照改动前后。

## 0. 一句话结论

两条场景输入修完后，同一 seed 的 52 周预演里，**双开从「首作被强制交付、编制锁死 4 人」变成「首作正常交付、Lv.1 + 8 人编制、真实双开」**；
三开与稳健路线的到期强制交付各减少 1 次，均质分别从 34 → 50、41 → 49。剩余 1 次强制交付来自「双开同时开工、两部都差 5% 内到期」，
属于排程启发式缺口，不在本次改动范围，已列为后续观察项。

## 1. 改动内容

### 1.1 Lv.0 所有路线按档期工作量接单（残留 A）

`pickOffer` 原来只在 `in_house_triple` 且 Lv.0 时按 `openingWorkload` 排序；`asset_light_dual` / `steady_normal`
的 `commitment` 在契约模式下恒为 0，实际按 offer id 先接 TV-小（每周 203.8 点 ≈ 216 点产能的 94%，余量 6%）。

现在 `facility_expansion_level === 0` 时任何路线都先接可承接且工作量最小的档期：

```js
const atOpeningLevel = (state.company.facility_expansion_level ?? 0) === 0
pool.sort((a, b) => Number(hasIdleSupervisor(state, b.offer)) - Number(hasIdleSupervisor(state, a.offer)) ||
  (atOpeningLevel ? openingWorkload(a.offer) - openingWorkload(b.offer) : 0) ||
  a.commitment - b.commitment || a.offer.id.localeCompare(b.offer.id))
```

单开路线结果不变（委员会的 `offer_03` OVA-小 2,700 本来就是最轻档期）。

### 1.2 Lv.1 把空席位补成真实产能（残留 B）

策略原来只在「要开新作又没有空闲监督」时调 `hire_core`，普通执行员工永远不会出现；
Lv.1 即使有 8 个席位，双开仍只有 4 核心 + 1 弹性 ≈ 216 点/周，对 295 点/周的需求仍是 73%。

新增 `coreTopUp`，按路线登记 `staffing.core_topup_to_capacity`：

- 只在 Lv.1 起、且在制项目 > 0 时补人；每周最多 2 人；
- 每笔先过 `签约费扣完、按签约后周薪重算的现金储备周数`（沿用 `cash_reserve_weeks`），不足即停；
- 还没开满并发时，给缺的监督留席位（`supervisor_target` − 能过 TV 项目矩阵的核心人数）；
  开满并发后监督可随项目结束复用，不再留席；
- 候选人只来自 Runtime 当周给出的 `recruitment.pool` / `content_candidates`，不读取未来刷新。

登记为：单开 `false`，双开 / 三开 / 稳健 `true`。

### 1.3 额外观测项

`M7_EXTRA_OBSERVATIONS` 增加 `core_topup_hires`、`core_topup_skipped_by_cash_gate`、`core_topup_rejections`；
第 260 周分叉上下文的计数独立重置，不把对照分支的补员算进主指标。

## 2. 验证

### 2.1 定向用例

`npm run test:m7:strategy` 15/15 通过（本机；`build/tmp/v4_cli_local.exe` 由当前 C++ 源重编，CI 走 WASM 同一套用例）：

- 新增「Lv.0 所有路线按档期工作量接单」：双开/稳健选 `offer_02`（OVA-大），单开仍选 `offer_03`（OVA-小）；
- 新增「Lv.1 按编制补执行席位」：两周补 3 人、留 1 席给第二监督、现金门槛拒绝时零补员、单开不补；
- 既有 13 条（含真实 Runtime 12 周预演、跨首作交付三开、第 260 周分叉重放）全部保持通过。

### 2.2 52 周预演对照（同一 seed、`save_restore_week=8`，三次分叉重放均 `equal`）

| 变体 / seed | 方案 | 交付 | 强制 | 均质 | 开工 | 同时 | Lv | 核心 | 补员 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 双开 `20261223` | 改动前 | 1 | 1 | 42 | 1 | 1 | 0 | 4 | — |
| 双开 `20261223` | 仅排序 | 1 | 0 | 57 | 3 | 2 | 1 | 5 | — |
| 双开 `20261223` | 排序 + 补员 | 1 | **0** | **57** | 3 | 2 | 1 | **8** | 3 |
| 稳健 `20261241` | 改动前 | 1 | 1 | 41 | 1 | 1 | 0 | 4 | — |
| 稳健 `20261241` | 仅排序 | 3 | 2 | 46 | 5 | 2 | 1 | 5 | — |
| 稳健 `20261241` | 排序 + 补员 | 3 | **1** | **49** | 5 | 2 | 1 | **8** | 3 |
| 三开 `20261267` | 改动前 | 3 | 2 | 34 | 6 | 3 | 1 | 5 | — |
| 三开 `20261267` | 仅排序 | 3 | 2 | 34 | 6 | 3 | 1 | 5 | — |
| 三开 `20261267` | 排序 + 补员 | 3 | **1** | **50** | 6 | 3 | 1 | **8** | 3 |

改动前双开/稳健的 `facility_expansion_level = 0`、`salaried_staff_peak = 4`，与 #60 正式运行 10/12 组工件一致；
修完后三条路线都能走到 Lv.1 并把 8 个席位用满，`core_topup_rejections` 为空、`core_topup_skipped_by_cash_gate = 0`。

### 2.3 剩余问题（不在本次范围）

52 周预演里稳健/三开各有 1 次强制交付：两部作品在 Lv.1 解锁的同一周同时开工，各自分到 4–5 人，
到第 41 周分别只差 131 点（5.2%）与 25 点到期。这说明下一步该给「开新作」加排程启发式
（用已实现周速预测在制项目能否按期，不抢在旧作收尾前再开一部），而不是继续调数值。
本次不改，避免把排程设计与两条输入修正混在一个 PR 里。

## 3. 边界与后续

- 本文数字来自 52 周预演，**不是 520 周正式结果**；声望落点、质量基准仍以正式运行为准。
- 30 组矩阵、固定 seed、预登记区间与 `M7_REPUTATION_TARGETS` 未改；历史工件（12 组 `47938641219`、
  #312 的 30 组）与本文不可直接比较，正式重跑需负责人另行授权。
- 未改任何 Runtime / Oracle / fixture / 前端文案。
