---
title: "Issue #186 审查反馈修正与闭环验证报告"
kind: status
status: snapshot
owner: content
updated: 2026-12-03
canonical_for: issue-186-remediation-and-verification
supersedes: []
superseded_by: []
---

# Issue #186 审查反馈修正与闭环验证报告

> 本报告逐条回应针对首发内容资产增量包的审查意见，并记录已在本地仓库修正落地的状态一致性、七维口径清理、14 周逐周现金流重算及加强版校验结果。

## 一、审查问题逐项修正状态

| 审查项 | 原问题 | 修正方案与结果 | 
| ----- | ----- | ----- | 
| **1. 员工卡状态自相矛盾** | `contract_injection_ready: true` 且已填 `weekly_salary` / `signing_fee`，但 `tuning.salary_status` 仍写“待计算/置 null/false” | 已统一全部 13 张 `content/staff/*.json`：12 张合法八职业卡移除旧 `salary_curve_pending` 与“置 null”文本，改为 `M7_TEMP: 已按临时标定公式填入正整数周薪与签约费，contract_injection_ready=true`；`lu_zhaoran.json` 保持 `contract_injection_ready=false` 与 `pending_fields` 一致。 | 
| **2. 七维说明残留旧六维口径** | `ability_key_policy`、`integration_gaps`、`secondary_strength` 仍写旧六维键名或“六字段/无摄影音乐字段” | 已清理全部 13 张人物卡说明字段，统一为 `planning/direction/original_art/animation/photography/sound/coordination`（V4 七维），并同步 `content_proposals.ability_qualitative` 键名。 | 
| **3. 校验脚本缺口** | 未校验状态一致性、旧六维残留、企划完整字段、监督/演出人数上限及逐周现金流 | 已升级 `scripts/validate-content-assets.mjs`：新增 6 项硬校验（详见第四节），并通过实测。 | 
| **4. 开局财务闭环缺乏逐周现金流** | 仅看项目总收益，未解释 `14M - 1.4M - 12.32M - 6.49M = -6.21M` 垫资疑点与付款时点 | 已对照 `packages/game-core/src/v4/runtime.cpp` 核实真实结算时点，并在 `content/opening/starting_team.json` 补全 0–14 周逐周现金流模型（详见第三节）。 | 

## 二、关于 `main` 分支两项阻塞问题的说明

审查中指出的两项环境阻塞，源于 **`dev` 分支快照与 `main` 主线之间的资产进度差异**：

1. **事件卡数量（`dev` 13 张 vs `main` 8 张）**：

   * 本次基准压缩包（`dev`）的 `content/events/` 已包含 13 张正式卡（7 张基础卡 + 6 张委员会诉求卡 `committee_*_demand.json`），因此本地校验通过。

   * 若直接将增量合入当前只有 8 张事件卡的 `main`，`main` 仍缺 4 张。**合入建议**：将 `dev` 的 `committee_*.json`（6 张）同步至 `main`，或合入前补充 4 张以上新事件卡。

2. **生产蓝图引用（`dev` 8 套 vs `main` 2 套）**：

   * `dev` 的 `docs/blueprints/` 已包含全部 8 套蓝图（`movie_high_spec`、`movie_standard`、`ova_high_spec`、`ova_standard`、`short_high_spec`、`short_standard`、`tv_high_spec`、`tv_standard`），企划卡与 4×3 模板均与之匹配。

   * `main` 目前仅有 `tv_standard` 与 `tv_medium`。**合入建议**：向 `main` 提交修正 PR 时，必须连同 `docs/blueprints/` 下缺失的 7 个蓝图文件一并合入，不能降级脚本校验。

## 三、开局 4 人首作 14 周逐周现金流重算（`OVA-小`：`proj_abyss_archive`）

### 1. 运行时真实扣款/入账时点（依据 `packages/game-core/src/v4/runtime.cpp`）

* **第 0 周（`lock_offer`）**：立即扣除锁定定金 `-1,400,000`（`deposit_paid = 1,400,000`）。

* **第 1 周（`sign_project`，第 6331–6343 行）**：

  * 合同预算 `contract_budget`（`+28,000,000`）在**立项当周立即入账**（`contract_received`）；

  * **承制模式（`contract`）**：无投资出资（`cash_due = 0`）；

  * **10% 委员会模式（`committee`, `percent=10`）**：总投资 `56,000,000`，10% 应付 `5,600,000`，锁定期内定金全额抵扣 `1,400,000`，立项实付 `-4,200,000`；

  * **100% 委员会模式（`committee`, `percent=100`）**：立项需实付 `54,600,000 > 14,000,000`，在扣款前即触发 `INSUFFICIENT_FUNDS` 拦截（属预期风控边界）。

* **第 1–14 周周结算**：每周固定扣除 4 人核心周薪 `-880,000/周`（14 周合计 `12,320,000`）；外包工作量（约 `1,411.86` 点，按 `4,600/点` 计 `6,494,556`）分两批于第 6 周、第 10 周签约扣除（每批约 `3,247,278`）。

### 2. 逐周现金流表（单位：日元/资金单位）

| 节点 | 变动说明 | 承制模式变动 | 承制模式余额 | 10% 委员会变动 | 10% 委员会余额 | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| 初始 | 开局资金（`runtime.cpp:4508`） | — | 14,000,000 | — | 14,000,000 | 
| W0 | `lock_offer` 支付定金 | \-1,400,000 | **12,600,000** | \-1,400,000 | **12,600,000** | 
| W1 开工 | `sign_project` 合同预算入账 / 投资抵扣实付 | +28,000,000 | 40,600,000 | +23,800,000 | 36,400,000 | 
| W1 周末 | 核心 4 人周薪 | \-880,000 | 39,720,000 | \-880,000 | 35,520,000 | 
| W2–W5 | 每周核心周薪（-880,000/周） | \-3,520,000 | 36,200,000 | \-3,520,000 | 32,000,000 | 
| W6 | 核心周薪 + 外包首期（3,247,278） | \-4,127,278 | 32,072,722 | \-4,127,278 | 27,872,722 | 
| W7–W9 | 每周核心周薪（-880,000/周） | \-2,640,000 | 29,432,722 | \-2,640,000 | 25,232,722 | 
| W10 | 核心周薪 + 外包尾款（3,247,278） | \-4,127,278 | 25,305,444 | \-4,127,278 | 21,105,444 | 
| W11–W14 | 每周核心周薪（-880,000/周） | \-3,520,000 | **21,785,444** | \-3,520,000 | **17,585,444** | 

> **关键结论**：在 V4 运行时真实结算顺序下，全周期最低余额出现在 W0 支付定金后（`12,600,000`），全程不触发 `INSUFFICIENT_FUNDS`。若脱离立项入账口径按“交付后才收款”全额垫资计算，则会出现 `-6,214,556` 缺口——此前 `starting_team.json` 未写明立项即入账时点，现已补充明确。

## 四、加强后的校验脚本与实测结果

`scripts/validate-content-assets.mjs` 已新增以下 6 项强制校验：

1. `contract_injection_ready === true` 时，强制要求 `weekly_salary` / `signing_fee` 为正整数、`pending_fields` 为空、且 `tuning.salary_status` 不含“置 null”残留。

2. 检查 `ability_key_policy`、`secondary_strength`、`integration_gaps`，禁止残留旧六维键名（`drawing` / `management` / `postproduction`）或“六字段/六能力”过期口径。

3. 企划卡完整字段校验：`source_type`、`genre`、`scale`、`episode_count > 0`、`contract_budget > 0`、`duration_weeks > 0`、`deposit_rate_permille ∈ [0, 200]`、`allowed_cooperation` 非空且原创禁止 `contract`。

4. 开局团队校验：强制检查 `监督 === 1` 且 `演出 === 1`（各恰好 1 人）。

5. 开局逐周现金流校验：验证承制与 10% 委员会模式下第 0–14 周最低余额均 `> 0`。

6. 全模板多种子边界随机校验：遍历 24 套简历模板与 32 套事件模板的多种子实例化结果。

### 实测命令与输出

* `node scripts/validate-content-assets.mjs`：通过（人物卡 13 张 / 简历模板 24 套 / 事件卡 13 张 / 事件模板 32 套 / 企划卡 12 张 / 企划模板 24 套 / 开局团队 4 人，承制与 10% 委员会逐周现金流均 `> 0`）。

* `node --test scripts/content-assets.test.mjs`：4/4 通过。