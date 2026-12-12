# SEP：数值平衡模拟平台

驱动真实 v4 Runtime（`packages/game-core`）做长期经营实验，记录全过程，输出可复核的统计结论。
**不重写规则、不改数值、不改契约**：所有规则判定都发生在 WASM 里的 `game-core`，这里只负责"发命令、看结果、记账、统计"。

设计文档：[`docs/plans/SIMULATION_PLATFORM_ARCHITECTURE.md`](../docs/plans/SIMULATION_PLATFORM_ARCHITECTURE.md)

## 快速开始

```bash
npm run sim:build        # 编译优化产物到 build/v4-opt（-O2，比默认产物快约 7 倍，结果逐位一致）
npm run sim:doctor       # 26 周端到端冒烟 + 不变量/终局/吞吐门禁

node sim/src/cli.mjs run --policy generalist/expert --seed 20261207 --weeks 120
node sim/src/cli.mjs exp plan --spec sim/experiments/e01-opening.json
node sim/src/cli.mjs exp run  --spec sim/experiments/e01-opening.json --workers 4 --out experiments/e01
node sim/src/cli.mjs analyze  --dir experiments/e01
node sim/src/cli.mjs replay   --dir experiments/e01/runs/<run_id>
```

没有 `build/v4-opt` 时会退回 `build/v4/v4.mjs`（`-O0`），只是慢，不影响结果。

## 分层与文件

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 引擎适配 | `src/core.mjs` | 加载 WASM、命令调用、耗时/字节计量、构建指纹 |
| 驱动 | `src/driver.mjs` | 周时序、动作门（命令白名单）、事件生命周期、终局清场、不变量 |
| 策略 | `src/policies.mjs` | 10 原型 × 3 水平 + 3 基线 |
| 记录 | `src/run.mjs` | 单局执行、NDJSON 落盘、manifest/result |
| 指标 | `src/metrics.mjs` | 口径唯一来源 |
| 实验 | `src/experiment.mjs` + `src/exp-worker.mjs` | spec/矩阵/调度/缓存/续跑 |
| 分析 | `src/analysis.mjs` | 分布、配对差、效应量、生存曲线、解释力、漏斗、Pareto |

层间约束（写代码时请守住）：

- **目标约束**：策略只读取玩家可见 Observation，只返回 `{cmd, args, reason}`，由 `ActionGate` 执行。**当前实现尚未满足此约束**：Driver 仍把原始 `state` 与 `engine` 传入策略，信息隔离不是结构性保证；详见架构文档 §20.1。
- **目标约束**：指标只读周事实与终局状态，不在分析层重算规则；当前指标实现仍需审查口径和来源唯一性。
- 分析**只读数据集**。

## 一周怎么过

1. 事件：`resolve_event` 会自己清 pending，所以只有"打算等它到期"时才先 `view_event`（未查看会阻塞 `advance_week`）。
2. 承诺：补监督 / 扩建 / 开工。
3. 分配：派工 / 临时工 / `set_work_plan`（只在计划变化时下发）。
4. `advance_week`（唯一推进点）。
5. 收尾：门槛项齐了就 `deliver_work`。

终局：清空 pending 事件（`end_company` 要求）→ `end_company` → 逐个 `finalize_delivery` → `finalize_company`。

## 策略模型

**原型（偏好）× 水平（执行力）**，同一套初版策略逻辑按偏好原型与执行水平组合，共 30 种策略配置：

- 原型：`quality_first` / `volume_first` / `cash_guard` / `outsource_heavy` / `committee_heavy` / `generalist` / `tv_specialist` / `ova_specialist` / `short_specialist` / `staff_investor`
- 水平：`novice`（只看预算、不补监督、不用预览）/ `competent`（算可行性、会补监督）/ `expert`（管疲劳、补临时工、按期望损失选事件分支）
- 基线：`baseline/idle`、`baseline/random_legal`、`baseline/legacy`。它们是当前实现的三种参照策略，不代表架构设计要求的基线集合已经完整（`oracle_lite` 尚未实现）。

三条已经踩过的坑，改策略时别再踩：

1. **可行性要按并发分摊产能**，否则每个企划单独看都可行、合起来必然逾期。
2. **可交付只算单集门槛项**（`Project::deliverable`），把"所有工作项都满"当条件会一直拖到强制交付。
3. **高强度是自毁**：小队编制下加压 → 疲劳 → 强制休养 → 产能塌方。只有编制够轮换时才用 `high`。

## 产物

```
runs/<run_id>/
  manifest.json      身份、指纹、命令计数、逐周 hash 链、引擎耗时
  commands.ndjson    每条命令：周、命令、是否成功、错误码、理由码、耗时
  weekly.ndjson      周事实：资金、逐项点数（社内/外包拆分）、阶段进度、事件、决策、实体命运
  result.json        指标 + 终局
```

`<run_id>` 由 `(build_id, sep_source_hash, scenario, policy, policy_seed, seed, weeks)` 计算：`build_id` 覆盖引擎源码/内容/产物，`sep_source_hash` 覆盖 `sim/src` 全部 `.mjs`（策略、驱动、指标、执行器）。两者任一变化都会换 id，因此**同 id 可跨版本逐位复现**；manifest 里同时落了这两份指纹便于核对。`sim replay` 会逐周比对哈希链。

## 指标（首批）

生存：`final_cash` `min_cash` `cash_coverage_weeks_min` `closed_by_insolvency` `weeks_used`
项目：`started_projects` `delivered_projects` `aborted_projects` `forced_deliveries` `delivery_outcomes`
质量：`avg_quality` `max_quality` `low_quality_deliveries` `rating_distribution`
声望：`final_reputation` `peak_reputation` `reputation_gain_total` `reputation_loss_total` `reputation_reasons`
经济：`profit_total` `profit_per_work` `total_cost` `cost_mix` `outsourced_spend` `outsourced_point_share`
产能：`capacity_utilization` `idle_staff_weeks` `overtime_weeks` `outsource_contracts` `outsource_rework_points`
内容：`events_drawn` `events_expired` `event_backlog_weeks` `offers_seen` `offers_started` `offer_conversion` `offer_skip_reasons`
健康：`invariant_issues`

## 统计口径

- 分布优先：中位 + P10/P90，不用均值描述金额。
- 配对优先：同 seed 的两组相减；同时报非配对结论由使用方决定。
- 效应量优先：Cliff's δ + 中位差；p 值只用于"是否可区分"。
- **决策解释力** `1 - 组内方差/总方差`：接近 0 说明结果主要由随机决定，策略无关。
- 破产用 Kaplan–Meier（非破产局按删失处理），不只看破产率。
- Pareto 前沿：多目标下若只有一个点在前沿，说明存在"唯一正确答案"。

## 已经发现的事

记录在 [`docs/evidence/SEP_BALANCE_FINDINGS_2026-12-09.md`](../docs/evidence/SEP_BALANCE_FINDINGS_2026-12-09.md)，这里只留结论：

1. **外包是主产能**。不外包时 4 人只能做小活，质量 51–54、罚金占成本 35–43%、声望归零；按项签满外包后（占比 24–40%），质量 53–60、罚金 15–34%、利润约翻倍，40% 外包那条能攒到声望 271。
2. **质量违约是最大单项成本**：Q_final 每低于 `target_quality` 1 分扣预算 2%（上限 30%），并取消 20% 成功奖励。开局名册能力 40–55 vs 目标 55–68，差多少就扣多少。
3. **投入强度是纯成本旋钮**：low/standard/high 产出完全相同，只有制作费差 ±3–4%，所以 low 严格占优。
4. **设施 Lv.1 只在 `deliver_work` 发放**：到期自动结算（即使 `completed`）不发，Lv.0 又不能付费扩建——一旦踩到就永久锁在 4 人编制。
5. **疲劳是同相位的**：小队单项目时全员同步涨、同步休养，每 12 周约 2 周停摆，有效产能按 82% 折算。

第 1 条是前一轮结论被推翻的原因：早期策略几乎不买外包（6–10%），于是所有"平衡问题"都是策略缺口放大的。改策略前先确认外包占比，否则会得出错误结论。

## 已知限制

- 策略是 v1 基线，目标是"能区分、可解释"，不是最优解。
- 策略当前没有实际使用 `preview_next_week`；`needsPreview` 配置与预览能力尚未形成有效决策链。
- 没有参数注入：所有数值是编译期常量。要比较参数只能做变体构建（见架构文档 §17 D2）。
- 会话句柄（状态留引擎内存）尚未实现，所以单命令成本仍是 O(存档大小)；520 周单局 50–140s（取决于作品数与状态体积：20 部作品约 50s，43 部约 140s）。
- 不校验 M0 存档信封；`sim replay` 是"同命令序列重放"，不是"读档重放"。
- 实验断点续跑的运行目录标识与实际 run_id、已完成结果回载仍有缺陷；不要依赖当前续跑实现作为正式实验恢复保障。
- 周事实与实体命运记录尚不完整，现有日志不足以覆盖每个实体从创建到终局的完整生命周期。

## 测试

```bash
npm run sim:test     # SEP 单元测试 + 真实 WASM 流程复刻验收
npm run sim:doctor   # 26 周端到端冒烟；失败、不变量问题、终局清理或吞吐超预算均返回非零
```


## CI 门禁

`.github/workflows/sep-validation.yml` 在 SEP、V4 Runtime、内容资产、构建脚本或依赖变化时运行：先构建优化版 V4 WASM，再执行 `npm run sim:test` 和 `npm run sim:doctor`。该门禁不启动 520 周多策略正式实验；它只验证当前测试集、端到端基础流程和 520 周吞吐预算。CI 通过不等于 SEP 已完成完整架构验收。
