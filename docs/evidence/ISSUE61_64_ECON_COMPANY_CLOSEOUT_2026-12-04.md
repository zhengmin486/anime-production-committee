---
title: "议题 #61 公司 / #64 经济收口取证（2026-12-04）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-07
canonical_for: issue61-64-econ-company-closeout-2026-12-04
supersedes: []
superseded_by: []
---

# 议题 #61 公司 / #64 经济收口取证（2026-12-04）

> **口径更新（2026-12-07，#263 裁决）：** 本文使用的四人周薪 786,000 已被 2026-12-07 #263 裁决取代。M7 正式输入为开局现金 10,600,000、四人周薪合计 177,200/周（监督 / 作画 / 演出 / 脚本），以 `M0_CONTRACT_FREEZE` §14.19 与 `content/opening/starting_team.json` 为准；本文按旧工资体系推导的现金流、产能与工期结论只作历史证据，不再作为验收基线。

> 基线 `origin/main@4064f222`。本文只登记 C-12/C-13 与相关参数目录的收口结果，
> 不构成 M7 平衡验收，也不产生调参结论。停止线未动：未启动 520 周模拟，
> 未据任何模拟结果改数，最长观测仍为单项目 12 周。

## 0. 一句话结论

本轮把 #64 的 C-13（定金归因与周制作费成本分类）和 #61 的 C-12（旧 Python 模拟器与 V4 不同源）从“登记缺口”推进到“口径写入契约 + 双运行时防回归”：

- 定金是公司级预付款：`production` / `work_id=null` / `counterparty=offer_id`，接单抵扣，不重复进项目成本。
- 周制作费、加班附加、打磨附加属于项目直接成本：`production` / `work_id=项目`。
- 旧 `economic_simulator.py` / `run_sensitivity.py` 明确标为 `HISTORICAL / NON-V4`，不再作为 V4 结论来源。
- 开局名册以 Runtime/M0 的 786,000 元/周为当前基线；内容卡的 880,000 元/周保留为 #7/#8 的 `[M7_TEMP]` 候选。
- 公司三张表新增 kernel/Oracle/前端逐值一致性用例，防止第二权威源静默漂移。

## 1. C-13 的账目边界

| 流水 | category | work_id | counterparty | 处理 |
|---|---|---|---|---|
| `w{week}.production.{offer_id}.deposit` | `production` | `null` | `offer_id` | 公司级预付款；锁定期内接单按 §14.13 抵扣投资额，不退款、不重复计支出 |
| `w{week}.production.{work_id}` | `production` | 项目 | `null` | 项目周制作消耗；有成员在制才计提，进入项目成本与 `finance_summary` |
| 加班 / 专项打磨附加 | `production` | 项目 | `null` | 随项目周制作费计提，进入同一项目成本 |
| 延播费 | `production` | 项目 | `null` | `detail_type=extension`，250,000 元一次 + 4 周；不新增 `extension` category |
| 电视服务费 | `distribution` | 项目 | `null` | 600,000 × 投资比例一次支付；有电视台委员会成员时免费 |

因此：

- `report.funds.costs.production` 只含项目周制作消耗等，不含定金。
- 账本 `category=production` 的全量之和含定金，与回执桶是两个口径；该边界仍按 D-13 登记，不能相互冒充。
- 项目成本聚合按 `work_id` 过滤，定金天然被排除；定金抵扣只在 `start_work` 的应付额差额中体现，不会二次流入或流出。
- Offer 归因不靠新增字段，而由 `counterparty=offer_id` + 规范流水 ID 承担；`validate` 已对重复、错周、错类目、错金额、错 counterparty 做 fail-closed 校验。

## 2. 开局名册与工资

| 来源 | 四人周薪合计 | 当前定位 |
|---|---:|---|
| V4 Runtime `initialize` / M0_CONTRACT_FREEZE | 786,000 元/周（238,000 + 208,000 + 170,000 + 170,000） | 当前经济基线与现金流结论唯一依据 |
| `content/opening/starting_team.json` | 880,000 元/周（225,000 + 224,000 + 224,000 + 207,000） | #7/#8 开局名册候选，`[M7_TEMP]`；不得表述为 Runtime 现值 |

`starting_team.json` 已显式标注与 M0 名册不等同，`economy-calibration.test.mjs` 保留断言防止“全部来自 Runtime 现值”的假声明回归。内容卡数值本轮未改。

## 3. 公司阶梯与第二权威源

前端 `apps/web/src/types/gameV4State.ts` 复制了编制上限、扩建费、周维护费三张表。它继续作为前端展示所需副本存在，但不是新权威源：

- 新增用例逐值比对 `kernel.cpp`、`economy-oracle.mjs`、`gameV4State.ts`。
- 任一处改数而其余未同步时，用例先失败。
- 弹性工位在 `apps/web/src/types/gameV4.ts` 仍以 tier 条件独立重写；其语义与 Runtime 阈值/席位一致，本轮只登记，不合并实现。

## 4. 参数目录补登

`docs/canon/NUMERICAL_PARAMETERS_CATALOG.md` 本轮补入：

- §9.2：项目直接成本增加“周制作消耗（含加班/打磨附加）”；定金归因边界；延播费常量名与 `detail_type`；电视服务费 600,000 元及按投资比例支付；固定前置商业成本 制作费×10%。
- §11.1：整集打包 1200‰ / 40 点 / 700‰ 改为已登记，前两项仍 `[PLACEHOLDER]`。
- §11.4：`kDraftMinReputation=120`、`draft_budget/draft_weeks` 四档、`development_fee=0`。
- §15.3：电视服务 600,000 元、1300‰ 购买倍率、1250‰ 委员会成员免费、1150‰ 外部代理。
- §9.1：开局名册口径改为 Runtime/M0 基线，内容卡保留 `[M7_TEMP]` 候选。

这些补登只记录运行时已有值，不冻结参数，也不改变 M7 标定职责。

## 5. 验收命令与结果

| 命令 | 结果 |
|---|---|
| `npm run build:v4` | 生成 `build/v4/v4.mjs` 成功 |
| `node --test scripts/economy-calibration.test.mjs` | 11/11 通过（新增 C-13 与公司三表用例） |
| `npm run test:v4` | 380/380 通过（真实 WASM） |
| `npm run test:native` | 161/161 通过（原生 C++） |
| `npm run test:calibration` | 32/32 通过（生产/经济/声望） |
| `npm run test:ledger-audit` | 14/14 通过 |
| `npm run audit:v4` | 通过：86 条形状、30 条成功回执、29 条命令、27/31 不变式断言、9 个错误码 |
| `npm run validate:content-assets` | 通过：人物卡 27、模板 24、事件 22、企划 20、伙伴 6 |
| `npm run typecheck` | 通过 |
| `npm run check:docs` | 通过：137 个 Markdown、3 ADR、34 个活跃 canonical |

未执行：520 周模拟、M7 场景运行、据模拟结果调参。

## 6. 剩余边界

- **#64**：商业分账与多项目长期现金流仍属 M7；本轮只收口 C-13 与短期真实账目。承制模式定金无应付投资额可抵的缺口仍由 #6 跟踪。
- **#61**：旧模拟器已标历史，但不删除、不对齐；M7 若要用它，必须先明确它只提供历史敏感性参考。开局内容名册的最终归属仍属 #7/#8。
- **D-13**：`report.funds.costs.production` 与账本全量 `production` 的口径差是登记边界，不是缺陷；任何 UI 或报告不得把两者相加后宣称“项目制作成本”。
- **前端第二权威源**：三张表已有守卫；弹性工位与其它前端派生仍有独立实现，后续改规则时需同步检查。
