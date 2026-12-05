---
title: "议题 #63 疲劳红灯基线对齐证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue63-red-light-baseline-align-2026-12-05
supersedes: []
superseded_by: []
---

# #63 疲劳红灯基线对齐证据（2026-12-05）

基线：`main@87fd73a`。依据 2026-12-04 zm 裁决（[#63 评论](https://github.com/zhengmin486/anime-production-committee/issues/63)）：周末疲劳结算后 `F_end ≥ 90` 触发**连续 2 周**强制休养，看最终疲劳值，不额外限定「只有加班周才可能触发」；红灯是状态反馈，不另造疲劳状态机。

## 1. 核对结论：两处偏离裁决

| 项 | 裁决要求 | 裁决前实现 | 处理 |
|---|---|---|---|
| 阈值分档 | `≥90` 一律连续 2 周 | 90–94 → 1 周；`≥95` → 2 周（`kRedLightSevereThreshold` / `kForcedRestWeeksShort` / `kForcedRestWeeksLong`） | 改为单一 `kForcedRestWeeks = 2`，删除分档常量 |
| 触发前提 | 只看最终疲劳值，不限定加班周 | 两处判定都带 `overtime_assigned` / `overtime_next` 前置条件，常规周 `fatigue=95` 明确不触发 | 去掉加班前置条件，常规周同样触发 |

`advance_week` 与 `preview_next_week` 两处判定同步修改，保持「本周正常出活计薪、W+1 起休养、阶段 7 每周倒计时减 1、休养周不贡献产能」的既有语义不变。

## 2. 玩家可观察呈现

- 员工行与项目成员卡新增休养标注：`强制休养 N 周（不产出、薪资照付）`；`forced_rest_weeks` 归零后标注消失。
- 下周预览的 `status`（`work` / `idle` / `forced_rest`）与 `forced_rest_weeks_next` 此前已接入，本轮补齐常驻界面这一侧。

## 3. 验证

- 原生用例改写后覆盖两条新语义：
  - `V4StaffFlow.ForcedRestTriggersAfterOvertimeWeekAndKeepsSalaryAndAssignment`：91 分 → 2 周，休养一周后剩 1 周，归属与薪资保留。
  - `V4StaffFlow.NormalWeekHighFatigueAlsoTriggersRedLight`（原 `NormalWeekKeepsHighFatigueRecordedWithoutRedLight` 语义反转）：无加班、`fatigue=95` → 触发 2 周。
  - `V4StaffFlow.ForcedRestLastsTwoWeeksForSingleThreshold`：2 → 1 → 0 的倒计时与期满恢复。
  - `V4StaffFlow.RedLightBoundaryIsExactlyNinetyOnWeekendFatigue`（2026-12-06 补）：阈值边界落在 90 本身——`F_end = 89` 不触发、`= 90` 触发，且预览与实际结算同口径。此前只覆盖 91/95/96，90 与 89 两侧都没断言。
- `scripts/v4.test.mjs` 对应三条同步改写（`#63` 前缀），断言 91→2、常规周 95→2、倒计时序列 2/1/0。
- `apps/web` `tsc --noEmit` 通过；`check:docs` 通过。
- 原生本地可跑（2026-12-06）：`cmd //c .tools\native-test.bat` 164/164 通过；WASM 契约仍由 CI 覆盖（本机无 Emscripten）。

## 4. 文档同步

- 参数清单 §红灯：阈值改为「周末最终疲劳值 ≥90」，休养期改为「统一 K=2，不再分档」。
- `DATA_DICTIONARY_V4` 删除「首版仅由加班叠加触发」表述。
- `DOMAIN_ARCHITECTURE` 延迟生效操作表：`1–2 周` → `2 周`。
- `ISSUE57_FATIGUE_PREM7_INPUT_2026-12-04.md` 参数表标注被裁决取代。

## 5. 本轮未改

- 病假范围：按裁决不纳入首版，未新增状态、随机事件或扣薪规则。
- 关键路径表述：核对 `BLUEPRINT_SPEC` 已写「依赖关系（而非阶段编号）决定推进顺序」，未出现在 Runtime 已计算并优先最长路径的承诺，无需改写。
- 监督兼任五折、职业映射展示副本、主责/协力回显：属裁决第 4 条差异清理，已在 PR #267 落地（`DEC-FINANCE-003` 同批）。

## 6. 后续（2026-12-04 A 裁决）

本批实现完成后，CI 暴露两条 M2 长跑金值用例与「常规周也触发休养」冲突（十集差 1 点、十二集由 week 48 完成变为 week 52 到期）。zm 当日采纳方案 A：保留疲劳规则、接受产能影响、重核工期基准。金值改写、参数清单 §25.1.1 的产能三档与扩编时序见 `ISSUE63_A_PACING_REBASELINE_2026-12-05.md`；本文件只记录规则对齐本身。

## 7. 主界面呈现补齐（2026-12-06）

裁决要求「将 `status`、`forced_rest_weeks` 在主界面明确呈现」。此前只做到「已在休养」的事后回显（员工行与成员卡上的「强制休养 N 周」），推进前看不到谁会进休养——`preview_next_week.staff_fatigue` 在全前端零渲染（只有类型与校验）。本轮补齐：

| 界面 | 位置 | 呈现内容 |
|---|---|---|
| 游戏界面（`PrototypeApp` 默认入口） | 时间弹层「进入下一周」+ 周结算推进区 | 新增 `StaffRestPreview`：`第 N 周强制休养` + 人名与「休养 K 周」+「照付周薪、不产出」说明，无休养员工时不渲染 |
| 内测工作台（`?view=v4`） | 项目「下周安排预览」 | 新增 `week-preview-rest` 行：`下周强制休养：A（2 周）… · 照付周薪、不产出` |

数据只取核心 `preview_next_week`，界面不推算疲劳；`V4WeekPreviewStaffFatigue.status` / `forced_rest_weeks_next` 现在都有消费者。组件单测 4 条（无休养不渲染、预览为空不渲染、列出人名与周数、本周末仍在休养且下周归零的人也要出现）。
