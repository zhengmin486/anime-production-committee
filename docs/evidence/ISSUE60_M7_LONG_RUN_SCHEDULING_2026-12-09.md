---
title: "议题 #60 M7 长跑排程错峰与事件解析修正（2026-12-09）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-09
canonical_for: issue60-m7-long-run-scheduling-2026-12-09
supersedes: []
superseded_by: []
---

# 议题 #60 M7 长跑排程错峰与事件解析修正（2026-12-09）

> 上游：`docs/evidence/ISSUE60_M7_STAFFING_TRAP_2026-12-09.md`（PR #313，归因）、
> `docs/evidence/ISSUE60_M7_STRATEGY_STAFFING_2026-12-09.md`（PR #315，Lv.0 接单与 Lv.1 补员）。
> 本文修 PR #315 收尾时登记的两条残留：**事件选项不可执行导致 520 周运行中断**、**并行路线同周开工导致收尾段重叠**。
> 仍然只改场景输入：不动 `M7_TEMP` 数值、路线、seed、预登记区间与声望目标，不动 Runtime / Oracle / fixture。
> 本文不构成 520 周正式模拟的结论，正式重跑仍需授权（见 §5）。

## 0. 一句话结论

520 周长跑此前在 7 / 30 组上直接抛异常中断，根因不是数值，而是**事件卡里两个 `kind=outsource` 选项没有 `vendor_request`**，
策略又固定取第一项，事件永远停在「未查看」，下一周 `advance_week` 按 INV-23 报 `INVALID_PHASE`。
修掉事件选项顺延后 7 个原失败 seed 全部跑满 520 周；再把并行路线改为**错峰开工**，同 seed 对照下
双开强制交付 21 → 7 次、稳健 16 → 8 次、三开（4 个 seed 合计）135 → 43 次。

## 1. 事件选项可执行性（520 周中断的根因）

### 1.1 现象

上一轮 30 组 520 周矩阵里有 7 组以 `INVALID_PHASE` 抛出，错误文案是「存在 N 条未查看事件」。
单开 seed=20261237 在第 21 周即可复现，与矩阵规模无关。

### 1.2 根因链

1. `content/events/supplier_delay.json` 的 `expedite`（以及 `version_handover_error.json` 的 `rework`）声明 `kind: "outsource"`，
   但没有 `vendor_request` 载荷。
2. `packages/game-core/src/v4/event.cpp:713-717` 按 #122 冻结规则对这种组合返回 `MODE_NOT_ALLOWED`——玩家侧表现是灰按钮。
3. 策略 `chooseEventOption` 固定取 `options[0]`，恰好命中该选项，`resolve_event` 失败后事件**既不落地也不标已查看**。
4. INV-23（`runtime.cpp:7041-7047`）规定未查看事件阻塞推进，于是下一周 `advance_week` 抛 `INVALID_PHASE`，长跑结束。

### 1.3 改法

`planWeek` 按事件登记顺序**逐个尝试可执行选项**：成功即落地并跳出；失败按错误码计数到 `event_option_rejections`；
全部不可执行时计 `unresolved_event_weeks` 并结束该事件的本周处理。不改 Runtime，不改内容卡。

```js
for (const option_id of eventOptionOrder(pending)) {
  const result = strategyCall('resolve_event', { state, work_id, event_id, option_id })
  if (!result.error) { state = result.state; settled = true; break }
  ctx.event_option_rejections[result.error.code] = (ctx.event_option_rejections[result.error.code] ?? 0) + 1
}
if (!settled) ctx.unresolved_event_weeks++
```

### 1.4 结果

7 个原失败 seed（单开 20261237 / 20261243 / 20261261、双开 20261231、三开 20261267、稳健 20261241 / 20261303）
全部跑满 520 周，`unresolved_event_weeks` 均为 0，`event_option_rejections` 各只记 1 次 `MODE_NOT_ALLOWED`（即命中灰按钮后顺延一次即成功）。

内容侧仍留一处未改的缺陷：22 张事件卡 45 个选项里有 2 个是灰按钮（`supplier_delay/expedite`、`version_handover_error/rework`）。
补 `vendor_request` 或改 `kind` 都会改变玩家可选项与产出，属内容裁定，本文不擅自修改（见 §5）。

## 2. 错峰开工（排程启发式）

### 2.1 机制

路线登记 `stagger_weeks`：同路线两次开工至少间隔 N 周。`planWeek` 用 `ctx.last_start_week` 判间隔，
不足则本周不开工并计 `stagger_skips`。双开 / 稳健 2 周，三开 3 周，单开不设（无并行档期）。

### 2.2 为什么是错峰而不是「按期预测」

PR #315 剩的 1 次强制交付是「双开同周开工、两部都差 5% 内到期」。同周开工会让两条线在完全相同的几周里同时进入收尾段，
产能摊薄后两部一起贴线。错峰把两条收尾段直接拉开，且档期本身随开工日推后，不需要额外改档期长度或产能数值。

### 2.3 A/B（520 周，同 seed，仅错峰参数不同）

双开与稳健（各 1 个 seed）：

| 变体 | seed | 错峰 | 开工 | 交付 | 强制交付 | 均质 | 峰值声望 | 终局档 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 双开 `asset_light_dual` | 20261231 | 0 周 | 42 | 40 | 21 | 55 | 840 | T3 |
| 双开 `asset_light_dual` | 20261231 | 2 周 | 31 | 30 | **7** | 57 | **7,143** | **T4** |
| 稳健 `steady` | 20261303 | 0 周 | 34 | 32 | 16 | 56 | 2,379 | T1 |
| 稳健 `steady` | 20261303 | 2 周 | 33 | 31 | **8** | 58 | 2,399 | T0 |

三开（4 个 seed，同 seed 两两对照）：

| seed | 错峰 | 开工 | 交付 | 强制交付 | 均质 | 峰值声望 | 终局档 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 20261267 | 0 周 | 55 | 52 | 50 | 39 | 100 | T0 |
| 20261267 | 2 周 | 54 | 52 | 44 | 44 | 714 | T0 |
| 20261267 | 3 周 | 31 | 30 | **3** | **60** | **8,832** | **T4** |
| 20261223 | 2 周 | 34 | 33 | 4 | 62 | 29,984 | T5 |
| 20261223 | 3 周 | 31 | 30 | 6 | 59 | 20,271 | T5 |
| 20261279 | 2 周 | 54 | 51 | 49 | 45 | 100 | T0 |
| 20261279 | 3 周 | 33 | 32 | **14** | **58** | **13,560** | **T5** |
| 20261271 | 2 周 | 43 | 40 | 38 | 40 | 100 | T0 |
| 20261271 | 3 周 | 34 | 33 | **20** | **50** | 763 | T2 |

三开 4 seed 合计：错峰 2 周交付 176 部、强制 135 部（77%）；错峰 3 周交付 125 部、强制 43 部（34%）。
`seed=20261223` 是唯一 2 周略优的点（强制 4 vs 6、峰值 29,984 vs 20,271），不推翻整体方向。
20261267 额外跑了「不错峰」基线：0 周时交付 52 部里 50 部强制（96%），错峰 2 周降到 44 部，3 周降到 3 部。

### 2.4 代价与读法

错峰会降低开工数（双开 42 → 31、三开 55 → 31），交付数随之下降；但强制交付下降得更快，
均质与峰值声望都是上升的。也就是说错峰不是「多产出」的优化，而是**把贴线交付换成按期交付**——
这正是 #60 声望落点关心的量。代价一侧需要在正式跑里按预登记区间复核（`started_projects` / `delivered_projects` 的下界）。

## 3. 与 #60 声望目标的距离（未解决）

即使修完上面两条，520 周落点仍与登记目标差两个数量级。单开 3 个 seed 的峰值声望是 1,785 / 3,048 / 2,329，
而 `M7_REPUTATION_TARGETS` 对 `quality_single/single` 登记的是 `peak_reputation ≥ 300,000`、`final_reputation_tier = 7`。
同一批运行里 `avg_quality` 为 55–60，也低于该变体登记的 `avg_quality ≥ 60`。

这说明瓶颈已经不在排程：**评级结构上不去**（B/C 为主，S 需 26,000 基准分），单靠接单顺序与错峰无法补两个数量级。
这属于数值标定（`M7_TEMP` 候选值）或路线设计问题，需要单独裁定，不在本文改动范围。

## 4. 验证

- `node --test scripts/m7-scenarios.test.mjs`（= `npm run test:m7:strategy`）17/17 通过，含新增：
  双开错峰 2 周（第 40 / 42 周各开一部、`stagger_skips = 2`）、三开错峰严格大于双开、单开不登记错峰、
  事件选项不可执行时顺延到下一个（`expedite` 报 `MODE_NOT_ALLOWED` → `reassign` 成功，`unresolved = 0`）。
- 30 组 52 周预演（同一条用例内的 `M7_STOP_LINE.prep_run_weeks`）全部通过，未改预登记区间。
- 520 周 A/B 全部带第 260 周分叉重放，`save_restore.replay.equal` 均为 `true`。
- 跨进程确定性：同一组输入（三开 `20261267` / 错峰 2 周）连跑两次，终局 `hash_state` 均为 `c5aeb9cc2e64bacf…`，
  30 项指标逐位相同；同一脚本给出的错峰 3 周结果是 `f7481cc7bf2ff6f1…`。表里的对照因此可复现，不是抽样噪声。
- 复核命令（本地原生 CLI，需 `build/tmp/run-native-v4.sh` 先编出 `build/tmp/v4_cli_local.exe`）：

```bash
APC_M7_FULL_RUN=1 node --test scripts/m7-scenarios.test.mjs
```

## 5. 请裁决

1. **是否授权 30 组 520 周正式重跑**（`APC_M7_FULL_RUN=1`，`m7-formal-simulation`）。重跑前不改预登记区间；
   按 §3，单开路线大概率仍达不到 T7 落点，正式跑会把差距量化成可裁决的数字。
2. **两个灰按钮选项**（`supplier_delay/expedite`、`version_handover_error/rework`）补 `vendor_request` 还是改 `kind`？
   前者会真的签一份供应商合同，后者只保留「付费加急」的效果语义，两者对玩家可见的产出不同。
3. **单开 520 周距 T7 两个数量级**：按数值标定（`M7_TEMP` 候选值）处理，还是先查评级/质量传导链？
   本文只确认「不是排程问题」，没有动任何数值。
