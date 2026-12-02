---
title: "员工系统 V4 迁移清单（历史执行方案）"
kind: plan
status: archived
owner: project
updated: 2026-12-02
canonical_for: historical-staff-migration-plan
supersedes: []
superseded_by: ["../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md", "../decisions/DECISION_LOG.md"]
---

# 员工系统 V4 迁移清单（历史执行方案）

> **已归档，不再作为现行实施清单。** 本文件保留 2026-12-02 早期迁移拆分的历史记录，不能据此继续派发任务、要求旧格式迁移，或判断当前实现进度。

## 当前权威与状态

- 规则以 [DECISION_LOG.md](../decisions/DECISION_LOG.md) 中 DEC-STAFF-011 / DEC-STAFF-012、[员工系统正式设计基线](../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) 和 [M0_CONTRACT_FREEZE.md](../canon/M0_CONTRACT_FREEZE.md) 为准。
- 实施状态以 [PROGRESS.md](../status/PROGRESS.md)、[员工系统议题 #171](https://github.com/zhengmin486/anime-production-committee/issues/171) 和最新 main 为准。
- PR #190 已合并，完成其范围内的七维 Staff Runtime/TS、招聘与候选池、主辅能力、监督转任、蓝图、贡献者/Archive 快照及成长反馈集成。
- PR #194 与 #190 有明显重复，已暂停作为完整实现继续推进；只允许基于最新 main 提取真正未覆盖的增量，不得重新实现已合并范围。
- 存档遵循 DEC-STAFF-012：旧格式不保证读取；已有兼容代码保留，但不新增、扩展或专门维护旧六维能力、旧职业别名或旧 Archive 快照迁移。
- 当前剩余工作按 #171 阶段四出口和 M7 标定拆分。专项打磨字段/行为、严格 Schema/INV-31 未覆盖部分、自动流转/撤回、监督质量与团队协作验收、长期路径回归均须以 main 实测为准。

## 归档说明

原清单中关于旧六维存档必须迁移、旧 Archive 快照必须迁移、旧格式兼容必须作为验收条件的条目，已被 DEC-STAFF-012 明确取代。原工作包也因 PR #190 合并而失去作为待办清单的有效性。不得将这些历史任务继续列入当前进度或要求队友按原清单补做。
