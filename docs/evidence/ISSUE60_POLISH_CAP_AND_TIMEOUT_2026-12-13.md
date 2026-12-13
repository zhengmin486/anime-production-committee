---
title: "议题 #60 run 49058863643：INV-31 打磨上限与 WASM 超时误报（2026-12-13）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-13
canonical_for: issue60-polish-cap-and-timeout-2026-12-13
supersedes: []
superseded_by: []
---

# run `49058863643` 的两类失败（2026-12-13）

## 0. 背景

合并 `balance/numerical-system-v1`（#359）后，`c5dd94a2` 触发的 30 组 run `49058863643` 有 4 组失败。
它们**不是策略回归**，而是两个独立的工程问题：一个 Runtime 校验口径没跟上规则，一个 CI 超时太短。

## 1. INV-31：合法 +7 打磨被自己的校验拒掉

失败组：单开 `20261237`（第 234 周）、`20261261`（第 269 周）。

```
advance_week 失败 week=234: INTERNAL_ERROR 阶段 8 失败:
INV-31 polish_quality_milli 超过单项 +5 上限: work_08.common.art_setting
```

根因：`kernel::apply_polish` 按 DEC-FACILITY-003 允许 `slow_polish` 慢工天赋在单项 +5 基础上再拔 **+2**
（`uplift_cap = kPolishUpliftCapMilli + 2000`，见 `kernel.cpp:681`）；
但 `runtime.cpp:4038` 的 `validate_state` 仍按 **+5** 校验。
于是慢工打磨过的**合法状态**被自己的校验拦下，导出状态检查失败 → `advance_week` 抛 `INTERNAL_ERROR`。

修法：校验上限与 kernel 对齐到 `kPolishUpliftCapMilli + 2000`，错误信息改为"+7 上限（含 slow_polish +2）"。
原生用例 `V4StaffPolish.MalformedPolishFieldsFailClosed` 的越界样本从 6000 调到 8000。

验证：原生 **171/171** 通过；重建本地 CLI 后 `20261237` / `20261261` 均**跑满 520 周**。

## 2. CI 超时：两组三开被 120 分钟上限取消

失败组：三开 `20261231`、`20261279` —— 均无模拟错误，日志只有 `The operation was canceled`，
起点到取消正好 120 分钟。长档期注册（#345/#348）后三开单组 WASM 长跑已能超过 2 小时，
旧注释里"最长 53 分钟、取 120"的样本不再适用。

修法：`m7-formal-simulation.yml` 的 `timeout-minutes` 120 → **180**，并把依据写进注释。

## 3. 与上一轮结果的对照

run `49058863643` 的其余 26 组可用样本（`#359` 数值重平衡后）：

| 变体 | 组 | 成年 | 交付 | A | D | 中止 | 声望中位 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 单开 | 6 | 6 | 96 | 16 | 0 | 0 | 25,865 |
| 轻资产双开 | 7 | 7 | 139 | 46 | 0 | 0 | 31,068 |
| 全社内三开 | 5 | 5 | 147 | 33 | 75 | 67 | 0 |
| 稳健 | 6 | 6 | 126 | 31 | 0 | 0 | 33,952 |

数值重平衡把 A 档显著抬高（双开 19→46、稳健 10→31），但**三开仍是唯一病灶**：
D 75 部、中止 67 次、声望中位 0，与修不修这两个工程问题无关。

## 4. 下一步

1. 合并后重跑 30 组，确认 s4/s7 不再 `INTERNAL_ERROR`、s18/s21 不再被超时取消。
2. 三开排程重写（按"档期 × 并行度 × 单部团队"限档期）——仍未动。
3. `chooseMode` 的 committee 退款闸门（按"失败时要退的钱"算）——仍未动。
