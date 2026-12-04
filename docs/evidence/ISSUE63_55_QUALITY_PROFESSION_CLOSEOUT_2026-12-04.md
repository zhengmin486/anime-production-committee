---
title: "议题 #63/#55 质量边界与职业映射收口记录（2026-12-04）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-04
canonical_for: issue63-55-quality-profession-closeout-2026-12-04
supersedes: []
superseded_by: []
---

# 议题 #63/#55 质量边界与职业映射收口记录（2026-12-04）

> 本文记录 #63「模块收口、模拟输入准备」与 #55「职业资格—分配链路」在本轮的落地范围和验证结果。
> 不构成 M7 平衡验收：未跑 520 周模拟、未据任何模拟结果改数。参数值仍按 `[M7_TEMP]` / 待标定处理。

## 0. 基线

- 分支：`feat/issue63-55-mapping-20261204`（基于 2026-12-04 最新 `main`）。
- 权威：议题 #63 / #55 的 2026-12-04 负责人评论；DEC-STAFF-008、DEC-STAFF-011、DEC-QUALITY-002；M0 契约。
- 双运行时要求：核心规则同时经 C++ 原生（ctest）与真实 v4 WASM（`test:v4`）验证，未用 TS 冒充 WASM。

## 1. 职业资格—分配链路（#55）

**结论：不新增持久字段，不建平行职业评分。** 工作项主责职业由蓝图 `item.key` 决定，未命中时回落到工作项主能力维；协力不建独立职业表，非主责职业不因职业被禁赛（DEC-STAFF-011 只有主责/协力两档）。

主责映射（`kernel.cpp` 的 `lead_professions`）：

| 工作项 key | 主责职业 |
|---|---|
| `series_composition` / `series_comp` / `script` | 脚本 |
| `character_design` / `art_setting` | 美术、作画 |
| `op_ed` / `episode_direction_plan` / `storyboard` | 演出 |
| `layout` / `key_animation` / `inbetween` / `coloring` | 作画 |
| `background` / `color_design` | 美术 |
| `composite` / `editing` | 摄影 |
| `sound_control` / `sound_mix` | 声优、音乐 |
| `music` | 音乐 |
| `delivery_master` / `master` | 监督 |

能力维兜底：planning→脚本；direction→演出；original_art→作画/美术；animation→作画；photography→摄影；sound→声优/音乐；coordination→监督。职业别名（director/production_manager→监督、animation_director→演出、key_animator/animator→作画、scriptwriter→脚本、postproduction/后期→摄影）在 `normalized_profession` 归一。

分配与成长接线：

- `allocate()` 保持锁定工作项优先，其余按目标命中、交付状态、阶段顺序排序后，**同等条件下主责职业优先**，并以 `ItemAssignment::primary` 记录。
- 经验归属改按该标记：主责 100%，协力 75%；辅能力经验不变；主责带有效协力时，统筹经验给到主责（不再按产出排名事后命名）。
- 对照用例：`game_core_test.cpp` 的 `V4StaffProfession.WorkItemLeadProfessionMapping`；`v4.test.mjs` 的 M5 经验用例改为角色语义。

## 2. 质量边界收口（#63 C-1/C-2/C-3/C-6/C-7）

| 编号 | 原缺口 | 本轮处理 |
|---|---|---|
| C-1 | 事件 `target="quality"` 直接改 `dims`，只 clamp 0–105，可绕过 Q_cap | 正/负事件都经 `item_quality_ceiling_milli`：正修正封顶 `min(Q_cap, Q_ext_cap)`，负修正仍可下降但不低于 0；事件不再能越过主责上限 |
| C-2 | 打磨后质量只 clamp 105000 | 恢复与拔高均以工作项 ceiling 为目标：`target = min(polisher_line, ceiling)`，`polished_item_quality_milli` 再夹到 `min(ceiling, 105000)`；105 只留给全片终评 |
| C-3 | `kQualityMax=105` 与 Archive 六维 0–100 冲突 | Archive 单集/作品六维 clamp 到 0–100 并按 `(sum+3)/6` 重算均值；交付报告新增 `q_final_milli`，全片终评保留 105 上限 |
| C-6 | TS `quality-oracle.mjs` 仍是旧六维、无 polish | Oracle 迁移为七维 + 别名、80/20 与 85/15 `S_eff`、Top3/中二/末二 `S_sup`、Q_base/Q_sup/Q_cap/Q_ext_cap、polish 与核心审美加成、全片分层加权 |
| C-7 | 对拍只比整数分，吞 milli 级差异 | 对拍改用 `q_final_milli` 精确相等，并注入 polish 字段 |

C-1/C-2 的取舍按保守口径实现（不得越过 Q_cap），未新增规则参数；C-3 只改展示/存档侧，不改变全片终评 105 的既有裁决。

## 3. 验证结果

| 检查 | 命令 | 结果 |
|---|---|---|
| 真实 v4 WASM 全量 | `node --test scripts/v4.test.mjs` | 376 tests / 376 pass / 0 fail |
| C++ 原生 | `npm run test:native` | 157/157 pass |
| 文档 | `npm run check:docs` | 135 篇 Markdown、3 篇 ADR、34 条有效 canon，通过 |

M2 TV 中等项目黄金基线因职业优先分配、经验归属和事件链变化而更新：`contract_work_total/done=16254`、`inhousePoints=13746`、`inhouseOutsourcePoints=1986`、`outsourcePoints=16254`、`outsourceSpend=65016000`、`quality_mean=56`（`quality_score=61`，评级仍为 C）。`core_total` / `outsourceable_total` / 门槛 / 周期未变，变化来自分配顺序而非规则参数。

## 4. 未纳入本轮

- **疲劳与 `forced_rest` 和 #57 的整合**（#63 第 2 项）：`forced_rest` 仍是已知实现缺口，涉及周结算阶段语义，未在本轮改动。
- **C-16 契约残留**：「不适配」第三档仍出现在 M0 / DOMAIN_ARCHITECTURE，属契约负责人专属，未编辑。
- **数值标定**：主责映射本身已接入，但职业适配倍率、多协力边际递减、打磨数值仍待 M7；本轮未提交任何职业乘数或模拟结论。
- **M7 停止线**：未跑 520 周、未据模拟结果调参。

## 5. 关键实现位置

- 职业映射与分配：`packages/game-core/src/v4/kernel.cpp`（`normalized_profession`、`lead_professions`、`is_lead_profession`、`allocate`）。
- 质量 ceiling / 打磨 / 事件：`packages/game-core/src/v4/kernel.cpp`（`ledger_quality`、`item_quality_ceiling_milli`、`apply_polish`、`adjust_quality`、`apply_project_effect`）。
- 运行时归属与 Archive：`packages/game-core/src/v4/runtime.cpp`（贡献 `primary`、经验归属、Archive clamp、`q_final_milli`）。
- Oracle 与对拍：`scripts/lib/quality-oracle.mjs`、`scripts/v4.test.mjs`。
