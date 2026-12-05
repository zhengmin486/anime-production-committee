---
title: "议题 #63 裁决第 1/4 条清理证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue63-ruling-cleanup-2026-12-05
supersedes: []
superseded_by: []
---

# #63 裁决第 1/4 条清理证据（2026-12-05）

基线：`main@87fd73a`。依据 2026-12-04 zm 裁决（[#63 评论](https://github.com/zhengmin486/anime-production-committee/issues/63#issuecomment-7419087041)）第 1 条（关键路径表述）与第 4 条（按现行基线清理的差异）。这两条不涉及数值重新标定，与同批「疲劳红灯触发条件」的工期冲突（见 [#63 后续评论](https://github.com/zhengmin486/anime-production-committee/issues/63#issuecomment-7434063575)）相互独立。

## 1. 关键路径：从「调度优先级」改回「依赖派生度量」

核对结论：全仓不存在「关键路径优先」这类字面表述，也不存在「Runtime 计算最长路径」的实现；但有两处文档仍把关键路径写成分派依据，会让人以为调度器按最长链插队。

| 位置 | 原文 | 改后 |
|---|---|---|
| `DOMAIN_ARCHITECTURE` H5 假设 | 工作项自动分配（按门槛/关键路径/方针） | 工作项自动分配（依赖解锁 + 人工指派锁 + 自动流转 + 生产方针） |
| `DOMAIN_ARCHITECTURE` §23.2 | 仅写「项目内自动流转是生产分派的优先级策略」 | 追加一条：Runtime 不算最长路径 / CPM，可开工集合由 `kernel::is_unlocked` 决定，候选排序按稳定 id，蓝图「单集关键路径 N 点」只是派生度量 |

其余命中「关键路径」的位置（`BLUEPRINT_SPEC` 的单集关键路径点数、`M0_CONTRACT_FREEZE` 的最重链快照、数值清单里「需按关键路径验证 DAG 可行」的标定待办）都是对 DAG 的度量或未来验证要求，不是运行时行为承诺，保持原样。

## 2. 监督兼任 50%：清掉最后一处 60% 算术

`NUMERICAL_PARAMETERS_CATALOG` §25.1 路线B样例原先仍写「1名兼任监督（S=75，执行折算 60%）」，与同节上方「执行产能折算 50%、旧 60% 作废」自相矛盾。按裁决只重算百分比、不重新标定：

| 项 | 原（60%） | 现（50%） |
|---|---|---|
| 监督贡献 | 88×60% = 52.8 | 88×50% = 44 |
| 执行 6 人 | 511.2 | 511 |
| 理论周产能 | 564 点/周 | 555 点/周 |
| 85% 利用率后 | 479 点/周 | 472 点/周 |
| 40 周累计 | 19,160 点 | 18,880 点 |
| 标准 TV 需外包 | 10,840 点 | 11,120 点 |

路线A样例使用专职监督（不计执行产能），不受影响。其余「60%」命中集中在 `docs/archive/`、`docs/plans/` 的历史方案与 `PROGRESS` 的作废说明，均已显式标注被 DEC-STAFF-011 覆盖，不再作为现行口径。

## 3. 职业映射展示副本：800‰ → 750‰

`apps/web/src/copy/professionMap.generated.json` 的 `coefficients.support_permille` 是原型期（PR #249）留下的展示副本，值 800（协力 80% 时代），与 Runtime `kernel.cpp` 的 `kAssistExperiencePermille = 750`（DEC-STAFF-011 §7.2 候选区间 70–80%，取 75%）构成第二套口径。

处理：同步为 `750`，并在 `professionMap.ts` 注明该常量镜像内核、仅供文案回显、不参与结算，改这里必须同步改内核。

该模块的 `professionFit` / `professionFitCounts` / `supportPermille` 目前全仓无消费者（原型页已改用核心读模型），因此本轮只同步数值、不加新用法：一旦有人把它接进结算，就等于复活第二套职业规则。

## 4. 主责/协力回显核对

工作台员工成长区文案为「主责与协力系数由核心结算，潜力未揭示时不显示上限」，项目卡片只回显工作项的主能力标签与「参与」名单，全前端没有 `80%` / `75%` / `60%` 之类的倍率硬编码（`grep` 为空）。结论：回显链路已经只表达标签、不表达倍率，本轮无需改动。

## 5. 验证

- `npm run check:docs` 通过（文档结构、决定字段与链接）。
- `apps/web` `npx tsc --noEmit` 通过（确认没有消费者依赖被改动的常量类型）。
- 本轮只改文档与一个未被引用的展示常量，不涉及 C++ / WASM / 存档，原生与契约用例由 CI 覆盖。
