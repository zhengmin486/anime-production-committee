---
title: "main 既有回归红灯分账（2026-12-03）"
kind: review
status: snapshot
owner: project
updated: 2026-12-04
canonical_for: main-regression-triage-2026-12-03
supersedes: []
superseded_by: []
---

# main 既有回归红灯分账（2026-12-03）

> 依 2026-12-03 #8 评审意见：「main 上既有回归红灯单独登记和归因，不在 PR #203 中顺手扩大修复范围」。
> 本文件只做登记与归因，**不代表已修复**；每条红灯的修复应回到对应议题按 M0 §13 分级处理。

## 对照基线

对照副本 = `origin/main@3b79773` 的独立 worktree，仅补回 §A 的模块加载还原（为了能跑套件），不含 PR #203 的任何功能改动。同一命令在副本与分支上分别运行，逐条比对失败用例名。

## 现状（合并 `origin/main@4d825e6`，即 PR #202 与 #205–#216 交付后复验）

| 编号 | 合并后状态 | 复验证据 |
| --- | --- | --- |
| A | 已由 #202 修复 | `scripts/lib/market-oracle.mjs`、`scripts/lib/recruit-oracle.mjs` 由 main 提供完整导出；本分支合并后与 main 逐字节一致，早先的临时补回不再需要 |
| B | 已由 #202 修复 | `node --test scripts/v4.test.mjs` 从 299/311（12 失败）变为 **324/324 全通过**（合并 #205–#216 后用例数增至 324） |
| C | 仍存在 | `node --test scripts/v4-pressure.test.mjs` 第 0 周 `assign_staff INVALID_PHASE 监督关键岗位锁定：同项目与公司空闲名册中无合格替补`；#202 与 #205–#216（含 `abf8c6c` 员工/简历 Schema 对齐）均未消除该失败 |
| D | 已由 #213 修复 | `npm run test:native` 从 **122/125** 变为 **128/128 全通过**；`0e0b6da`「修正归档投影夹具并让原生测试进入 CI」正对着这三条 `INV-22 archive.works[].costs.distribution` 失败，本分支合并后原生用例数增至 128 |
| E | 已由 #202 修复 | `python scripts/check_docs.py` 通过：124 篇文档、3 条 ADR、33 条 active 规范项 |
| F | 新增，仍存在 | `npm run test --workspace @anime/web` 从合并前的 423/423 变为 **404/431**：`src/pages/V4Workbench.test.tsx` 27 例失败，首条错误 `TypeError: Cannot read properties of undefined (reading 'endsWith')`，位置 `apps/web/src/pages/V4Workbench.tsx:28 productionSpecTag(blueprintId)` ← `:338` 读 `offer.blueprint_id`。本分支合并后 `V4Workbench.tsx` 与 `V4Workbench.test.tsx` 与 main **逐字节一致**（`git diff origin/main -- <两文件>` 为空），且 `git show --stat 30bb44d` 只改了组件、没改测试夹具，夹具的市场槽位对象没有 `blueprint_id` 键。归因：main 的高规格企划变体改动，属 #171/#216 工作台线；该套件不在任何 CI workflow 中，故不阻塞 PR #203 的检查，但公开试玩入口不受影响（组件对真实 Runtime 状态工作，缺的是用例数据）。按 2026-12-03 裁决不在本 PR 顺手修。 |


## 红灯清单（登记时的原始归因）

| 编号 | 红灯 | 命令 | main 副本 | PR #203（合并 #202 前） | 归因 | 归属 |
| --- | --- | --- | --- | --- | --- | --- |
| A | 套件在模块加载期即 `SyntaxError`：`market-oracle.mjs` 不再导出 `generateProposal`、`recruit-oracle.mjs` 不再导出 `reputationTier`，而 `scripts/v4.test.mjs`、`scripts/lib/opportunity-oracle.mjs` 仍在导入 | `node --test scripts/v4.test.mjs`、`node --test scripts/opportunity.test.mjs` | 是 | 已按 `5b0613c` 原样恢复导出（不改公式、不改随机坐标），仅为让真实 WASM 验证可运行 | #186 v2 原样导入删除了导出但保留了调用方；同类导入断裂此前已由 #199 处理过一次 | #186 收尾 |
| B | 市场/招聘 oracle 与 Runtime 的逐字段一致性用例 12 例失败（`initialize 招聘池与 oracle 逐候选一致`、`scout *` ×4、`advance_week 市场/招聘池周步骤` ×3、`市场固定四槽`、`市场生成企划只使用已注册 TV 蓝图`、`start_work 抵扣上限`） | `node --test scripts/v4.test.mjs` | 12/305 失败 | 12/311 失败，用例名逐条相同；分支新增 6 例全通过 | #186 v2 把 `GENERATED_SCALES` 从 `['tv']` 扩为 `['tv','ova','short','movie']` 并改命名/矩阵，TS oracle 侧未与 Runtime 同步 | #186 内容/市场线，需按三重镜像规则同批修 |
| C | 520 周双项目压力用例在第 0 周失败：`assign_staff INVALID_PHASE 监督关键岗位锁定：同项目与公司空闲名册中无合格替补` | `node --test scripts/v4-pressure.test.mjs` | 是（同一错误） | 是（同一错误） | 员工卡七维规范化与监督资格矩阵变更后，压力夹具的开局名册不再含合格监督替补；夹具与规则未同步 | 员工系统 / 监督资格线（DEC-STAFF-011 后续） |
| D | 原生用例 3 例失败：`INV-22 archive.works[].costs.distribution 与流水不一致`（`V4CommercialRecords` ×2、`V4ArchiveTeamSnapshot` ×1） | `npm run test:native` | 122/125 | 122/125 | 在不含分支改动的 `origin/main` 基线构建中同样失败，属商业分账与团队快照归档侧的既有回归 | 商业分账 / Archive 线 |
| E | 文档闸门失败：`docs/CONTENT_ASSET_INVENTORY_ISSUE186.md`、`docs/ISSUE_186_REMEDIATION_AND_VERIFICATION.md` 直接放在 `docs/` 根且无 front matter | `python scripts/check_docs.py` | 是 | 是（分支未新增 `docs/` 根文件） | #186 交付时未按 `check_docs.py` 的目录分类归档 | #186 收尾，把两份文档移入 `docs/reference/` 或 `docs/reviews/` 并补 front matter |
| F | 工作台用例 27 例失败，首条 `TypeError: Cannot read properties of undefined (reading 'endsWith')` | `npm run test --workspace @anime/web` | 未登记（`30bb44d` 晚于本表首版基线） | 合并 `4d825e6` 后复现，两个涉事文件与 main 逐字节一致 | `30bb44d` 给市场卡与项目页头加了 `productionSpecTag(offer.blueprint_id)`，但 `V4Workbench.test.tsx` 的企划夹具没有 `blueprint_id` 键 | 高规格企划变体 / 工作台用例线（#171·#216 后续），不在 PR #203 修 |


## 收口批次复验（2026-12-04，基线 `origin/main@28c33ab`）

负责人 2026-12-04 就 #8 收口给出「一起修」口径：挡住 #8 验收证据的 main 侧红灯在同一批次修复，其余仍按归属议题分开处理。

| 编号 | 收口批次状态 | 证据与处理方式 |
| --- | --- | --- |
| C | **本批次修复** | [scripts/v4-pressure.test.mjs](../../scripts/v4-pressure.test.mjs) 的开局剧本按 #233 收口后的 `browser-v4` 同一剧本重写：先断言临时员工即使职业为监督也不得接管在制项目，再断言空补位被 `INVALID_PHASE 监督关键岗位锁定` 拒绝，随后用命令 25 `change_staff_profession` + 命令 28 `appoint_supervisor` 交接替补监督（并核对 `previous_supervisor_staff_id` 与归属原子写入），才调离并解雇创始监督。夹具只改测试数据与命令序列，**不改核心监督资格规则**。同时 `signDrawingContract` 的能力键跟随 DEC-STAFF-011/#226 从 `drawing` 改为 `original_art`，否则 520 周内签不出任何外包合同、`shared supplier contracts were reused` 断言失去意义。 |
| F | **已由 main 修复** | 在 `28c33ab` 基线上复验 `npm run test:unit`：`src/pages/V4Workbench.test.tsx` 35 例不再出现 `blueprint_id` 失败，main 已补齐工作台用例夹具。本批次不再另修。 |
| G | **新增并本批次修复** | `node --test scripts/v4.test.mjs` 在 `28c33ab` 基线为 345/346，唯一失败是 `#171 专项打磨上界`：其 16 周循环直接 `advance_week`，撞上 §14.1「有未查看事件不得推进」守卫。属既有测试与新守卫未同步，非核心缺陷。修复方式是循环内先 `view_event` 再 `resolve_event`，与同文件 `resolveTvEvents` 的既有写法一致，不改核心。登记为 G 而非并入 C，因其归因是 #171 打磨用例。 |

| H | **新增，本批次已修** | `npm run test:unit` 在 `28c33ab` 基线为 **457/459**，2 例失败在 `apps/web/src/prototype/PrototypeApp.test.tsx`。归因证据：`content/events/reference_bg_misuse.json` 由 `17d4515`（PR #232 = 议题 #13 内容接入运行时 + #186 开局现金流口径）首次进入 Runtime 事件 catalog，四场景剧本在种子 `20261127` 的第 1 周就抽到「参考素材滥用」，M0 §14.1 的未查看事件守卫使 `推进本周` 置灰、周标签状态变为「事件待处理」，于是「连续 6 个干净周 + 第 6 周电视台探班」的剧本前提失效。本分支与 main 在 `apps/web/src/prototype/PrototypeApp.tsx`、`packages/game-core/src/` 逐字节一致，故该红灯可在 main 复现。**处理**：只同步测试剧本——新增 `clearMidStoryEvents()` 按真实按钮把中途事件查看并处理掉，第 6 周探班的断言原样保留；周标签期望改为真实状态「事件待处理」。核心规则、事件目录与数值均未改动。修后 `npm run test:unit` **459/459**。 |
| I | **新增，本批次已修（本地不可跑，由 CI 验证）** | `asset-browser.yml` 的 `browser-verification` job 在 `npm run test:browser` 的 `scripts/browser.test.mjs:416`「真实 v4 招聘、锁定承接、周推进与事件确认均提交核心状态」超时：`locator.click` 等待 `推进本周` 可用 30s 超时，元素为 `<button disabled>推进本周</button>`。同一 job 在 main 上自 `47215586473`（#232 合并）起即为 X，PR #236 同样失败，属同一根因（§14.1 + #232 事件接入）。**处理**：在该用例的 6 周循环里加入与 H 等价的 `clearMidStoryEvents(page, drawer)`，探班断言不变。本机 `scripts/build-core.mjs` 需要的 Emscripten 4.0.23 不在 `.tools/emsdk`，v3 核心与 dist 无法本地构建，故该修复由 PR #240 的 CI job 验证，不声称本地已跑。 |

复验后的闸门数字见 [议题 #8 M5 收口证据](../evidence/ISSUE8_M5_CLOSEOUT_2026-12-04.md)。

## 与 PR #203 的关系

- 合并 #202 之后，PR #203 的两条 CI 检查（真实 WASM 契约测试、文档结构与链接）均已转绿；A/B/E 三类红灯的修复归属 main，不由本 PR 记账。
- C 类仍开放，本分支不修；D 类已由 #213 修复并在合并后复验为原生 128/128；F 类是合并 `4d825e6` 时新暴露的 main 侧工作台用例红灯，同样不在本 PR 修：避免在同一 PR 内混入压力夹具与高规格企划夹具两条不相关改动。
- 因此 PR #203 的验收口径是：`npm run audit:v4`、`node --test scripts/m7-scenarios.test.mjs`（9/9）、`node --test scripts/v4.test.mjs`（324/324）、`npm run typecheck`、`node --test scripts/opportunity.test.mjs`（7/7）、`python scripts/check_docs.py` 通过，`npm run test:native` 128/128；Web 单测为 404/431，27 例失败全部集中在本表 F 的 `V4Workbench.test.tsx`，属 main 侧既有红灯，本 PR 不声称 Web 全绿。520 周压力第 0 周失败按本表 C 归因，不沿用 `5b0613c` 基线的压力记录作为当前证据。
