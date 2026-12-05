---
title: "议题 #64：十二集 TV-medium 到期路径的真实账目核算（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue64-tv-medium-deadline-econ-2026-12-05
supersedes: []
superseded_by: []
---

# 十二集 TV-medium 到期路径的真实账目核算（2026-12-05）

基线：`main@56e2dcf`。固定 seed `20261128`，真实逐周 `advance_week` 排产，不用独立工作量估算（#63 A 裁决后十二集由「week 48 完成」变为「week 52 到期结算」，旧的完成态经济模型不再适用）。

## 1. 实测账目

| 项 | 金额（元） | 说明 |
|---|---|---|
| 合同款 `contract_received` | 200,000,000 | 承制合同预算，立项入账 |
| 商业分成 `commercial_share` / `bd_revenue` | 134,136 | 到期结算仍按渠道结算，量级极小 |
| 总成本 `total_costs` | 187,785,680 | 含工资、制作费、外包、运营、**违约金** |
| 其中违约金 `penalty` | 83,040,000 | = 合同款的 41.52%，已计入 `total_costs` |
| 项目归因利润 `profit` | **+12,348,456** | 合同款 + 分成 − 成本 |
| 失败合同 `failed_contracts` | 0 | 截止周内部署的合同全部按规则结清，没有转 failed |
| 交付门槛 | 5 / 12 | 核心欠产 964 点（#63 A 基线） |

## 2. 三条结论

1. **承制模式下「延期」不等于「亏钱」。** 合同款在立项时固定入账，到期失败只影响违约金与商业分成，本场景仍然是 +12,348,456 的正利润。因此任何「拖到截止就必然亏」的表述都不成立；判断项目好坏不能只看是否按时，要同时看合同款结构与违约金比例。
2. **违约金不是小数目。** 83,040,000 相当于把该规模的承制毛利压到 6.2%（12,348,456 / 200,000,000）。换句话说，到期失败的真实代价是「毛利被吃掉约四成合同款」，而不是零。
3. **`fixed_prelaunch_cost*` 三元组在承制路径不产生。** Runtime 的 `fixed_prelaunch_cost = m4_commercial && !aborted ? offer… : 0`，十二集走承制非 M4 商业路径，因此 archive 记录里没有 `fixed_prelaunch_cost` / `_paid` / `_waived`，INV-22 的「名义 = 实付 + 豁免」分支在本场景不触发。这一点已写成事实锁定断言，将来十二集改走商业路径时会先红。

## 3. 已落地的对拍（`scripts/v4.test.mjs` 十二集用例尾部）

- `finance_summary.penalty === record.penalty_paid`（罚金只记实付）。
- `finance_summary.total_costs === Σ costs`（类目合计无遗漏）。
- 项目侧 `costs.production` 与账本 `work_id = 项目 && category = production` 逐笔一致。
- `costs.outsourcing` 与 `memo = outsourcing_prepaid` 的签约预付逐笔一致。
- 收入/罚金/利润/失败合同数集中在 `econFacts` 一处校准，规则再变时失败信息带完整实测值。

## 4. 边界

- 本文件只是**记录实测**，不改任何规则或数值；违约金比例、商业分成口径仍按现有 DEC。
- 不是 M7 标定结论，不外推到其它规模或其它发行路径。
- 承制模式外的商业/委员会路径未在本轮跑，`fixed_prelaunch_cost` 的封顶拆分仍只有 `DEC-FINANCE-002` 的代码与用例覆盖。
