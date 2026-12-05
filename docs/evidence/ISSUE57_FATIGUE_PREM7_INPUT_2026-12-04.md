---
title: "议题 #57 加班疲劳首版参数输入（2026-12-04）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-04
canonical_for: issue57-fatigue-prem7-input-2026-12-04
supersedes: []
superseded_by: []
---

# 议题 #57 加班疲劳首版参数输入（2026-12-04）

> 对应议题 #57 负责人 2026-12-04 评论口径：**本议题负责给出参数输入与行为验收**；`forced_rest`、红灯阈值、休养时长、病假的完整生产流程归 #63，本文件不替代 #63 的设计裁决。
> 规则权威是最新 `main` 与在线议题评论。本文件是参数登记、验收记录与缺口索引；所有数值若标注 `[M7_TEMP]`，均不是最终平衡值。
> 加班倍率、恢复速度与疲劳成本的最终比较留给 M7，本议题不据此调参，也未运行 520 周模拟器。

## 1. 范围与边界

| 项 | 本议题结论 |
| --- | --- |
| 疲劳/士气 | 只记录、只展示；**不作为连续产能或质量乘数**。疲劳高低不改变单点产出、质量分或收入。 |
| 强度 | 只影响每周制作成本：低 0.8 / 标准 1.0 / 高 1.3（既有实现，不在本次改动内）。 |
| `forced_rest` 状态机 | #57 首版落离散状态与行为门槛；完整生产流程（含病假）归 #63。 |
| 红灯触发口径 | 首版只在**本周存在加班且结算后疲劳达到阈值**时触发；常规周疲劳继续只记录/展示，不触发红灯。 |
| 数值终局 | 阈值、休养周数、恢复量、加班倍率与成本比较全部 `[M7_TEMP]`，待 M7 标定。 |

触发口径收窄的原因：#57 的标题与负责人口径均为 `[加班]`；DECISION_LOG 828 明确疲劳无连续乘数；若常规周也触发，会静默改写全部 M2 固定种子基线（十集/十二集从 `completed` 变为 `deadline`）。因此首版把离散红灯限定在加班周，不调常数、不改写既有基线。

## 2. 参数输入表

代码常量位于 `packages/game-core/src/v4/runtime.cpp`，除已存在的工作/加班/士气常量外，新增项均带 `[M7_TEMP]` 注释。

| 参数 | 常量 | 首版值 | 状态 |
| --- | --- | --- | --- |
| 常规工作疲劳增量 | `kFatigueWorkGain` | +8/周 | 既有，记录/展示 |
| 无产出周疲劳恢复 | `kFatigueRestLoss` | −4/周 | 既有 |
| 加班疲劳增量 | `kOvertimeFatigueGain` | +6/周 | 既有，叠加在 +8 之上 |
| 加班士气惩罚 | `kOvertimeMoralePenalty` | −4/周 | 既有，叠加在 −2 之上 |
| 红灯阈值 | `kRedLightFatigueThreshold` | 90 | `[M7_TEMP]` |
| 休养 K | `kForcedRestWeeks` | 2 周 | `[M7_TEMP]`（2026-12-05 按 #63 裁决取消 90–94/≥95 分档） |
| ~~重度阈值 / 分档 K~~ | ~~`kRedLightSevereThreshold`~~ / ~~`kForcedRestWeeksShort`~~ | 已删除 | 本文 §2 原为 #57 首版快照；裁决见 [#63](https://github.com/zhengmin486/anime-production-committee/issues/63) |
| 休养周疲劳恢复 | `kForcedRestFatigueLoss` | −25/周 | `[M7_TEMP]` |
| 休养周士气恢复 | `kMoraleRestGain` | +1/周 | 既有 |
| 加班产能加成 | `kOvertimeBoostPermille` | +300‰ | 既有，最终倍率比较留 M7 |
| 加班成本倍率 | `kOvertimeCostPermille` | +500‰ | 既有，最终倍率比较留 M7 |
| 疲劳→产能 | — | 0 | 已确认：无连续乘数 |

## 3. 行为口径（DEC-TIME-003 / DECISION_LOG 828 / M0 INV-28）

1. **触发周 W**：照常工作、照常计薪；本周产出与质量不受影响。疲劳结算后若达阈值，写入 `forced_rest_weeks=K`。
2. **休养周 W+1..W+K**：不贡献产能（阶段 2 刚性成本人数与阶段 4 生产循环均跳过），不可新分配项目、不可指派工作项、不得接任监督；薪资照发；取消归属（`assign_staff(null)`）与既有监督交接仍允许。
3. **倒计时**：触发周阶段 7 不递减；每个休养周在阶段 7 减 1；到期恢复普通调度。
4. **预览**：`preview_next_week` 返回 `staff_fatigue[]`，含 `fatigue_delta_min/max`、`fatigue_after_min/max`、`status`（`work`/`idle`/`forced_rest`）、`forced_rest_weeks` 与 `forced_rest_weeks_next`；只读投影不改变状态哈希，不泄露随机事件。
5. **存档**：`Staff.forced_rest_weeks` 为 0..2 的整数字段，越界报 INV-01。命令入口 `decode_state` 与 `departure_warning` 同口径要求该键显式存在，缺键按坏存档 `INVALID_INPUT` 拒绝；`from_json` 的默认 0 只服务内部快照/旧结构反序列化，不用于掩盖缺字段。

八阶段 `advance_week` 顺序（阶段 6 商业/交付、阶段 7 延迟状态倒计时）已按权威顺序对齐注释；`forced_rest` 倒计时放在阶段 7，与“触发周跳过”一致。

## 4. 验收矩阵

| 场景 | 断言 | C++ 原生 | 真实 v4 WASM |
| --- | --- | --- | --- |
| 加班触发 K=1 | 预览 `work`/增量 14/after 91/next 1；当周有产出且计薪；休养周产出 0、薪资照发、归属保留、倒计时归 0 | `ForcedRestTriggersAfterOvertimeWeekAndKeepsSalaryAndAssignment` | `#57 加班周触发 1 周强制休养：预览、当周计薪、休养零产出与倒计时` |
| 加班触发 K=2 | 82 疲劳 + 加班 → 96，2→1→0 周，休养期零产出，期满恢复产出 | `ForcedRestSevereOvertimeFatigueLastsTwoWeeks` | `#57 严重加班疲劳触发 2 周强制休养并在期满后恢复调度` |
| 常规高疲劳不触发 | 95 疲劳、无加班 → 100，`forced_rest_weeks_next=0`，仅记录 | `NormalWeekKeepsHighFatigueRecordedWithoutRedLight` | `#57 常规周高疲劳只记录，不触发红灯` |
| 调度门槛 | 休养期拒绝新分配/工作项/接任监督；允许取消归属与既有监督交接 | `ForcedRestBlocksNewAssignmentButAllowsReleaseAndSupervisorHandoff` | `#57 强制休养阻止新分配、工作项指派与接任监督，但允许取消归属和交接` |
| 存档契约 | 字段必填（缺键 INVALID_INPUT）；0..2 之外报 INV-01；契约夹具 `docs/fixtures/v4-contract-shape.json` 已登记 staff 键与 required 探针 | 既有 staff serde/INV 测试覆盖 | `audit:v4` required_on_parse 探针 |

预览只读性通过比较预览前后状态哈希断言；WASM 用例均调用真实编译产物，不以 TS 模拟。

## 5. M7 比较方案（参数输入，未验证）

以下三组仅作为 M7 比较的输入假设，**本议题未据此调参，也未跑模拟**。三组都保持“疲劳无连续乘数、红灯离散、触发周照常工作”的结构。

| 方案 | 阈值 | K 映射 | 休养疲劳恢复 | 适用描述 |
| --- | --- | --- | --- | --- |
| 保守 | 95 单档 | K=2 | −20 | 少触发、每次代价重，降低玩家频繁撞红灯的挫败 |
| 基线（首版） | 90 / 95 | K=1 / K=2 | −25 | 与 +8/+6 叠加节奏对齐，约连续加班 2–3 周触发 |
| 激进 | 85 / 92 | K=1 / K=2 | −30 | 更早介入，强调排班压力，但可能显著拉长交付周期 |

M7 需要回答的比较问题：加班倍率 300‰/500‰ 与实际加班收益是否匹配；−25 与 +6 的恢复/累积节奏是否让玩家有可读的 2–3 周窗口；1 周与 2 周休养对十集/十二集交付窗口的影响是否可接受。

## 6. 未决与阻塞

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 病假 | 未实现 | 无正式裁决文本，仅登记为 #63 参数输入，不得据本文件实现。 |
| #63 完整流程 | 外部依赖 | 本议题只交付参数输入与行为验收；生产流程裁决权在 #63。 |
| C-8 阶段编号 | 未消解 | 历史证据中的阶段编号差异保留原样，本文件按权威八阶段描述。 |
| M7 标定 | 停止线内 | 未运行 520 周模拟，未依据模拟结果调参。 |

历史文档 `ISSUE8_M5_CLOSEOUT_2026-12-04.md` 与 `NUMERICAL_CALIBRATION_PREM7_AUDIT_2026-12-04.md` 中“`forced_rest` 仍是实现缺口”的表述是当日快照，以本文件与当前 `main` 代码为准。

## 7. 复现命令

```bash
npm run test:native   # C++ 原生套件
npm run test:v4       # emscripten WASM 真实运行
npm run check:docs    # 文档检查
npm run audit:v4      # 契约审计
npm run typecheck     # 前端类型
```

本批次实测（2026-12-04）：

| 命令 | 结果 |
| --- | --- |
| `npm run test:native` | 160/160 通过 |
| `npm run test:v4` | 379/379 通过（真实 WASM，约 339s） |
| `npm run test:unit` | 18 个文件 / 473 个测试通过 |
| `npm run check:docs` | 135 篇文档、3 篇 ADR、34 条 active canonical 通过 |
| `npm run audit:v4` | 86 条形状、29 条命令、27/31 条不变式有断言（INV-28 已登记）通过 |
| `npm run typecheck` | 通过 |

任何未重跑的命令不得写成已通过。
