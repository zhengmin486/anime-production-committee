---
title: "员工与外包系统交付说明（历史模块说明 / 新规则入口）"
kind: team-deliverable
status: snapshot
owner: project
updated: 2026-12-02
canonical_for: null
supersedes: []
superseded_by: []
---

# 员工与外包系统交付说明（历史模块说明 / 新规则入口）

> **规则权威已迁移：** 员工系统当前目标规则以 [员工系统正式设计基线](../../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)、[DECISION_LOG.md](../../decisions/DECISION_LOG.md) DEC-STAFF-011/012/013 和 [M0_CONTRACT_FREEZE.md](../../canon/M0_CONTRACT_FREEZE.md) §14.18 为准。
> 本文保留旧模块职责和仍然有效的用工边界；其中六维能力、旧监督双门槛、旧主责/协力经验倍率等描述属于历史契约，不得作为新七维规则使用。
> PR #196/#200 已合并：WorkItem 主辅与 polish Schema、主辅有效能力计算、主辅成长候选、release_after_week 周末消费已进入 main。经验算法暂按 DEC-STAFF-013 沿用 Runtime 现状，最终公式待定。运行时实现状态见 [PROGRESS.md](../../status/PROGRESS.md) 与当前 main 源码/测试。

## 模块职责

- Staff 域负责人：沿用当前模块分工，负责员工状态、招聘、职业资格与成长运行时；跨域 Schema/规则由系统负责人统一裁决。
- 内容协作者负责员工人物内容，不负责系统机制、运行时规则或 Schema 所有权。
- Staff 域负责公司员工资产、核心招聘候选池、临时员工合同生命周期、经验/潜力/职业和项目分配输入。
- Project/Production 域负责工作项主辅能力、工作项质量与打磨、项目监督岗位和生产结算。
- Archive 域保存交付时的团队身份与七维能力快照。

## 继续有效的既有规则

1. 核心员工属于公司长期资产，每周只能归属一个项目；周结算后可重新分配。
2. 核心员工签约即时入职；签约费即时记账，首周工资按既有周结算时序计提。
3. 临时员工绑定具体项目，交付/中止后退出；不参与长期成长。
4. 玩家可以招聘、调整和解雇核心员工；公司至少保留一名核心员工。
5. 每个 producing 项目恰有一名监督；替换监督必须原子 Swap/Replace，不能留下空缺。
6. 工资、签约费、Finance 分类与薪资公式本轮不调整。
7. 周结算仍是唯一生产/成长/财务提交边界；计划态操作不得提前产生工作量、经验、质量或磨合损失。

## 新规则实施入口

- 七维能力、S、监督资格、潜力、成长、招聘、主责/协力、团队默契、质量打磨、自动流转和撤回：见 [员工系统正式设计基线](../../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)。
- 七维字段迁移、WorkItem 主辅能力、打磨状态、周末撤回字段和存档迁移：见 [M0 §14.20](../../canon/M0_CONTRACT_FREEZE.md)。
- 具体数值：见 [NUMERICAL_PARAMETERS_CATALOG.md](../../canon/NUMERICAL_PARAMETERS_CATALOG.md) §23，交 M7 模拟器标定。

## 历史规则不得沿用

- 旧六维 `planning/direction/drawing/animation/management/postproduction`。
- 旧监督转任 `direction >= 70 && management >= 70`。
- 旧工作项单主能力和六维 `S_eff` 作为唯一能力计算。
- 旧主责 100% / 协力 60% 经验倍率作为新七维最终参数。
- 旧“职业不适配”第三档。

这些内容仅用于理解当前运行时与旧存档迁移来源；新规则实现完成前，必须在任务说明中明确区分“目标规则”和“当前运行时行为”。
