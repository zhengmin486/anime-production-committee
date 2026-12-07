---
title: "议题 #60 声望标定的模拟前取证（2026-12-04）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-04
canonical_for: issue60-reputation-prem7-2026-12-04
supersedes: []
superseded_by: []
---

# 议题 #60 声望标定的模拟前取证（2026-12-04）

> 基线 `origin/main@6483ae37`，分支 `feat/issue60-reputation-prem7-20261204`。
> 本文只登记**已实现的结算口径、候选值与模拟输入准备**，不构成 M7 平衡验收，也不产生调参结论。
> 按 #60 的执行口径：完成模拟器输入、指标、断言与回归后停止；520 周正式运行与据此调参尚未启动，
> 需负责人另行明确开启。

## 0. 一句话结论

#60 的声望结算此前只有占位实现：交付只按 `S/A/B/C/D → 8/5/2/0/-5` 加一次，中止只有顶格单一公式，
规模系数、四段阶段倍率、履约互斥层级均未进入 Runtime。本批把 DEC-REP-001 / DEC-REP-002 的
**可达履约状态**全部落到 `runtime.cpp`，补上逐位参考实现 `scripts/lib/reputation-oracle.mjs`
与 11 条打真实 WASM 的回归，并把声望指标、快照字段与 T6/T7 落点目标登记进 M7 输入包。
所有数值除四段阶段倍率外仍是 `[M7_TEMP]` 候选值；本批不跑 520 周、不调参、不关闭 #60。

## 1. 新增与修改产物

| 产物 | 作用 | 门禁 |
|---|---|---|
| `packages/game-core/src/v4/runtime.cpp` | 实现正负声望基准、规模系数、四段阶段倍率、履约分类与互斥结算；Q_min 扣分保持独立 | `test:v4`、`test:calibration` |
| `scripts/lib/reputation-oracle.mjs` | DEC-REP-001/002 逐位参考实现（评级基准、规模、履约比例、阶段倍率、分类、结算合并） | CI `v4-contract` 新 step |
| `scripts/reputation-calibration.test.mjs` | 11 条用例：5 条纯参考实现 + 6 条真实 WASM 对照 | 同上 |
| `scripts/lib/m7-scenarios.mjs` | 声望指标、里程碑快照字段、T6/T7/1M 运行前目标（`M7_REPUTATION_TARGETS`，全 `M7_TEMP`） | `m7-scenarios.test.mjs` |
| `docs/canon/NUMERICAL_PARAMETERS_CATALOG.md` §12 | 写进实现状态、取整候选、中度扣分比例、可达性与 M7 输入；作废正文早期“严重延期/强制交付 30%”表述 | `check:docs` |

跑法：

```bash
npm run build:v4 && node --test scripts/reputation-calibration.test.mjs
# 或随 #63/#64 一起：npm run test:calibration
node --test scripts/m7-scenarios.test.mjs   # 仅 12 周有界预演
```

## 2. 已实现的结算口径

### 2.1 正负基准与乘序

| 环节 | 现值 | 位置 |
|---|---|---|
| 正向基准（标准 TV） | C 550 / B 2,400 / A 9,000 / S 26,000 / D 0 | `runtime.cpp:4598` |
| 规模系数 | short 350‰ / ova 650‰ / tv 1,000‰ / movie 1,600‰；未知规模按 1,000 | `runtime.cpp` `scale_permille` |
| 履约比例 | normal 1,000‰ / slight 700‰ / severe met 0 / forced 0 / aborted 0 | `runtime.cpp:4630` 与结算分支 |
| 负向基准（标准 TV） | light -1,500 / heavy -12,000 / top -35,000 | `runtime.cpp:4616` |
| 阶段倍率 | 轻 0.03/0.25/0.75/1.50；重 0.08/0.50/1.15/2.00；顶 0.10/0.70/1.40/2.20 | `runtime.cpp:4606` |
| 最终下限 | 0（不因负向转负） | `change_reputation` |

乘序固定为 **评级/负面基准 × ScalePermille → × 履约或阶段倍率**，每段都做 C++ 向零截断。
参考实现用 `Math.trunc` 复刻；C/short/轻微延期一步是 `550×350/1000=192`、`192×700/1000=134`，
一次性乘除会差 1 点，已由回归守住。取整顺序仍是候选值，不是冻结规则。

### 2.2 履约互斥（DEC-REP-002）

`classify_fulfillment`（`runtime.cpp:4637`）按下列互斥层级返回唯一结果：

| 层级 | 判定 | 结算 |
|---|---|---|
| 中止 | `aborted` | 顶格重罚；不再计任何正向 |
| 强制 | 到期门槛未达，`forced` | 重罚；不再计正向 |
| 严重延期达标 | 超过原始死线 > 4 周但最终交付 | 中度负面；正向为 0 |
| 轻微延期 | 超过原始死线 ≤ 4 周 | 正向 × 70% |
| 正常 | 不晚于原始死线 | 正向 × 100% |

“原始死线”在用过 `request_extension` 时按 `当前死线 − 4` 回推。互斥保证同一交期事实只判一次；
重大事故若与交期无关才允许另记，Q_min 的质量扣分属于后者。

### 2.3 三项候选值（均 `[M7_TEMP]`）

1. **中度扣分 = 重扣基准的 500‰。** 标准 TV 为 -6,000，再乘规模与阶段倍率。
   这样“严重延期达标”严格轻于“强制交付的重罚”，满足 DEC-REP-002 的排序要求；
   绝对值仍需 M7 校准。
2. **取整 = 逐段整数截断。** 与 Runtime 一致，避免各语言舍入方向不同。
   DEC-REP-001 把取整规则委托给 #60，本批只登记候选，不宣称冻结。
3. **质量未达 Q_min 抑制正向。** 未达验收线时本条交付不再加正向，另按既有 DEC-QUALITY-001
   扣 5–10 点；两项在 `reputation_log` 中是两条记录。这样不会让高评级正向抵消应得的 Q_min 扣罚。

### 2.4 与议题正文的差异

议题正文（2026-11-26）写“轻微延期 70%、严重延期/强制交付 30%”，但 2026-12-02 的 zm 裁决
DEC-REP-002 已改为“严重延期 0% + 中度负面、强制交付 0% + 严重负面”。本实现以 DEC-REP-002 为准，
目录 §12 已同步作废旧 30% 表述，避免两个口径并存。

## 3. 可达性与机制缺口

| 状态 | 当前是否可达 | 说明 |
|---|---|---|
| 正常交付 | 可达 | 常规交付路径 |
| 轻微延期 | 可达 | 委员会项目 `request_extension`（一次性 4 周）后，在第 53–56 周交付 |
| 严重延期达标 | **不可达** | 已分类，但只有一次 4 周延期；超过原始死线 5 周时早已越过延长后死线而被强制交付 |
| 强制交付 | 可达 | 到期门槛未达时由 `advance_week` 自动结算 |
| 中止/违约 | 可达 | `abort_work` 路径 |

**严重延期达标不可达是机制缺口，不是数值结论。** 若要让它可达，需要新增延期机制（例如第二次延期、
更长的单次延期或“晚交但达标”状态）；这属于玩家控制/核心规则变更，超出本批授权，已登记为待裁决项，
不得为了跑通分类而在模拟器里伪造状态。

## 4. M7 输入准备

### 4.1 指标与快照

`M7_METRICS` 新增：

| 指标 | 口径 |
|---|---|
| `final_reputation` / `final_reputation_tier` | 终局声望与 T0–T7 档位 |
| `peak_reputation` | 初始值与日志 `after` 的最大值 |
| `reputation_gain_total` / `reputation_loss_total` | 日志正负增量累计（损失取绝对值） |
| `forced_deliveries` / `delayed_deliveries` | 日志中强制交付 / 轻微或严重延期的条数 |
| `q_min_penalty_events` | 质量未达 Q_min 的独立扣分条数 |
| `reputation_events_by_reason` | 按日志原因聚合，同时作为额外观测项 |

每个里程碑与终局快照新增 `reputation` 与 `reputation_tier`，与周、现金、作品数、设施等级、状态哈希并列。

### 4.2 运行前目标

`M7_REPUTATION_TARGETS` 按路线登记，只在 520 周正式运行判定，12 周预演不读取：

| 路线/变体 | 终局档位 | 峰值声望 | 依据 |
|---|---|---|---|
| `quality_single/single` | T7 | 300,000–1,000,000 | 熟练玩家高质量单线冲刺 T7 |
| `multi_project/asset_light_dual` | T6–T7 | 60,000–1,000,000 | 多开靠交付量累计 |
| `multi_project/in_house_triple` | T6–T7 | 60,000–1,000,000 | 同上 |
| `steady_normal/steady` | T6 | 60,000–299,999 | 普通玩家 520 周落点 T6；越级即为过快跃迁证据 |

1M 是长期巅峰标杆而非硬上限；目标区间上限取 1M 只用于记录“是否越过标杆”，不构成运行时截断。
所有目标均标 `M7_TEMP` 并在登记表冻结。

## 5. 验证

```bash
npm run build:v4
node --test scripts/reputation-calibration.test.mjs      # 11/11
node --test scripts/m7-scenarios.test.mjs                # 10/10，含 12 条真实 WASM 预演
node --test scripts/v4.test.mjs                          # 全量契约
node scripts/audit-v4-contract.mjs
python scripts/check_docs.py
npm run typecheck
```

本批实际结果（2026-12-04）：声望标定 11/11；M7 场景 10/10（含 12 条真实 WASM 预演）；真实 v4 契约 375/375；`audit:v4` 通过；`check_docs` 134 篇；`typecheck` 通过。

关键用例：

- 参考实现：档位边界、阶段分档、全部评级 × 规模 × 履约、负数截断方向、履约分类、结算合并与归零。
- 真实 WASM：正常 B 标准 TV +2,400（100 → 2,500）；short/ova 规模系数；一次性 4 周延期内轻微延期只计 70%；
  到期强制交付按重罚且 Q_min 另记一条；中止顶格重罚并 clamp 到 0；质量未达 Q_min 时无正向记录、只留扣分。
- M7：声望指标全部进入 `metrics`；快照含 `reputation`/`reputation_tier`；目标表覆盖四条路线/变体且冻结；`evaluateReputationTargets` 对 T6/T7 区间给出 pass/fail/missing_metric。

## 6. 边界与待裁决项

- 未启动 520 周模拟，未据任何模拟结果调参；最长观测仍是 M7 预演的 12 周。
- 未修改 DECISION_LOG / M0 / DATA_DICTIONARY / v4-contract-shape；未新增命令、字段、错误码或状态归属。
- **待裁决 1：取整规则冻结。** 当前候选为逐段向零截断；需在 M7 校准后确认，或由 zm 直接冻结。
- **待裁决 2：严重延期达标不可达。** 需要延期机制或“晚交但达标”状态的产品裁决；本批只登记缺口。
- **待裁决 3：候选基准导致档位跳变。** 按当前值，一部 B 级标准 TV 即把声望从 100 推到 2,500（T4），
  与“T4 约在第 4–6 年”的经验锚点冲突。这正是 #60 要校准的对象，本批不预先调低数值。
- **待裁决 4：D 级与低质量交付的负向映射。** 当前 D 正向为 0，正常交付不额外扣声望；是否应转为负向
  或只由 Q_min 处理，需与质量规则一并裁决。
- **待裁决 5：路线与玩家熟练度的对应。** T6/T7 目标目前按路线登记（稳健=T6、高质量单开=T7、
  多开=T6–T7）；若负责人对“普通/熟练玩家”的路线映射另有定义，需在正式运行前改登记表。


---

## 7. 2026-12-07 裁决同步与真实 Runtime 可达性复核

> 本节为后续修订，优先于本文 2026-12-04 快照中关于延期边界和严重延期可达性的旧结论。前文保留历史证据，不再代表当前实现。

依据 #60 负责人 2026-12-05 裁决，现有一次性 4 周延期窗口划分如下：

| 相对原始截止日 | 实际路径 | 履约结果 |
|---|---|---|
| 第 1–2 周 | 玩家在延长截止日前调用 `deliver_work` | 轻微延期，正向 × 70% |
| 第 3 周 | 玩家在延长截止日前调用 `deliver_work` | 严重延期达标，0% 正向 + 中度负面 |
| 第 4 周 | 延长截止周由 `advance_week` 自动结算，作品已达交付门槛 | 严重延期达标，0% 正向 + 中度负面 |
| 第 4 周 | 延长截止周由 `advance_week` 自动结算，作品未达交付门槛 | 强制交付，0% 正向 + 严重负面 |

不增加延期命令，不改变既有一次性延期 4 周、费用或玩家控制权。Runtime 以 `deadline_week - extension.weeks` 回推原始截止日，轻微延期上界改为 2 周（`kSlightDelayMaxWeeks = 2`）；TS Oracle 同步为 2。

### 真实 Runtime 回归覆盖

`scripts/reputation-calibration.test.mjs` 使用真实 V4 WASM 命令路径，不再通过直接修改 `state.company.week` 伪造延期日期：

1. 从真实 `initialize` / `start_work` 委员会项目开始，调用 `request_extension`。
2. 通过重复调用 `advance_week` 推进到原始截止日后第 1、2 周，再调用 `deliver_work`，核对 70% 轻微延期结算。
3. 同样推进到第 3 周后调用 `deliver_work`，核对严重延期达标只产生中度负面、不发正向。
4. 推进至延长截止周，由 `advance_week` 自动结算：已达标作品归为严重延期达标；未达标作品归为强制交付，并核对严重延期达标的负面结果优于强制交付。

### 本次验证状态

- Runtime：`packages/game-core/src/v4/runtime.cpp` 将轻微延期上界从 4 改为 2。
- Oracle：`scripts/lib/reputation-oracle.mjs` 同步为 2。
- 分类与结算参考用例：明确覆盖第 1、2、3、4 周边界及互斥关系。
- 真实 Runtime/WASM 用例：已改为真实周推进与实际交付/自动结算命令；待 PR CI 执行确认。
- 未调整任何声望奖励/扣分基准或其他 `M7_TEMP` 参数；未运行 520 周模拟。
