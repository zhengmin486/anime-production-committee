---
title: "议题 #64 D-13 production 双口径展示落地证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue64-d13-production-dual-caliber-2026-12-05
supersedes: []
superseded_by: []
---

# #64 D-13 `production` 双口径展示落地证据（2026-12-05）

基线：`main@779b3a1`。依据 2026-12-04 zm 裁决（[#64 评论](https://github.com/zhengmin486/anime-production-committee/issues/64#issuecomment-7419087908)）：两个口径长期保留不合并，**展示、报表和文档必须注明统计范围，不得相加，不得把含定金的账本总额称为项目制作成本**。本批按「更新必要说明即可，不需要新增一套账本或重复测试」执行。

## 1. 两个口径的既有事实（未改代码语义）

| 口径 | 字段 | 组成 | 用途 |
|---|---|---|---|
| 项目侧 | `report.funds.costs.production` | 周制作费 + 加班附加 + 打磨附加 | 项目成本、毛利归因、Archive `finance_summary.costs.production` |
| 公司现金流 | Finance `entries[category=production]` 全量 | 上述制作支出 + 公司级企划定金预付款（`work_id=null`、`counterparty=offer_id`） | 现金流水对账 |

定金仍按已合入的 C-13 规则：锁定企划时扣一次现金，接单时 `applied=min(deposit, paid)` 抵扣投资额，不退款、不再次进入项目直接成本。

## 2. 展示层补的口径说明

玩家默认入口是 `PrototypeApp`（`main.tsx` 无 `?view=v4` 时渲染），内测工作台是 `?view=v4` 的 `V4Workbench`，两个面都补齐：

| 位置 | 补的内容 |
|---|---|
| 游戏界面 · 周报成本块（`WeeklyOperations.tsx`，`data-testid="cost-scope-note"`） | 「制作开销」只算本周项目侧制作消耗，不含公司级企划定金；公司账本另有同名现金类目，统计范围不同，不能相加 |
| 游戏界面 · 现金流水面板（`FinanceArchive.tsx` 的 `panels.financeFlow.note`） | 同名「制作开销」是现金流水分类，含定金预付款，统计范围大于项目制作成本，不能相加 |
| 内测工作台 · 周结算回执（`V4Workbench.tsx`） | 回执 fineprint 补同样的范围声明 |
| 内测工作台 · 公司账本页（`V4Workbench.tsx`） | 页头说明补：账本「制作开销」含公司级定金，不等于项目制作成本，不可与回执制作费相加 |

`StudioPage`（旧界面，`main.tsx` 已不再路由）未改，避免在废弃入口上扩大改动面。

## 3. 报表与文档

- Archive 的 `finance_summary.costs.production` 本来只汇总 `work_id = 该项目` 的 `production` 流水，口径与回执一致；玩家界面在作品详情只展示利润与分账，不把账本总额当项目成本。
- 新增 `DEC-FINANCE-003`（DECISION_LOG §31）登记裁决本身，作为唯一引用锚点。
- `DATA_DICTIONARY_V4` §3.6 的 `funds.costs` 说明补上两个口径与「不得相加」的硬约束。
- `NUMERICAL_PARAMETERS_CATALOG` 的周制作费归因边界补注 `DEC-FINANCE-003`。

## 4. 未做的事（按裁决边界）

- 不新增账本、持久字段或错误码；不改 `validate`；不把定金拆成新类目（C-13 已裁定它借用 `production` 类目）。
- 不为该口径重复堆断言。既有覆盖已足够：`economy-calibration.test.mjs` 的「#64 定金、合同款、投资额分开记账」「#64 C-13 定金留在公司级」两条用例，以及 `v4.test.mjs` 的 Archive `finance_summary.costs.production` 对账断言。
- 账本表格的「类目」列仍显示原始 category id（与既有 e2e/单测一致），未在本批改成人话标签，避免把口径修正和文案重构混在一个 PR。

## 5. 验证

- `apps/web` `npx tsc --noEmit` 通过（新增 `panels.weeklyReport.costNote` 字段类型一致）。
- `npm run check:docs` 通过。
- 原型界面单测 `PrototypeApp.test.tsx`：8 failed / 26 passed，与 `git stash` 回基线后逐条一致（本机缺 WASM 产物导致），与本次文案改动无关。
- 无 C++/WASM/存档改动，`test:v4`、`test:native` 由 CI 覆盖。
