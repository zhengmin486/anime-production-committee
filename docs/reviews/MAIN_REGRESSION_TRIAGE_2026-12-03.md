---
title: "main 既有回归红灯分账（2026-12-03）"
kind: review
status: snapshot
owner: project
updated: 2026-12-03
canonical_for: main-regression-triage-2026-12-03
supersedes: []
superseded_by: []
---

# main 既有回归红灯分账（2026-12-03）

> 依 2026-12-03 #8 评审意见：「main 上既有回归红灯单独登记和归因，不在 PR #203 中顺手扩大修复范围」。
> 本文件只做登记与归因，**不代表已修复**；每条红灯的修复应回到对应议题按 M0 §13 分级处理。

## 对照基线

对照副本 = `origin/main@3b79773` 的独立 worktree，仅补回 §A 的模块加载还原（为了能跑套件），不含 PR #203 的任何功能改动。同一命令在副本与分支上分别运行，逐条比对失败用例名。

## 红灯清单

| 编号 | 红灯 | 命令 | main 副本 | PR #203 分支 | 归因 | 归属 |
| --- | --- | --- | --- | --- | --- | --- |
| A | 套件在模块加载期即 `SyntaxError`：`market-oracle.mjs` 不再导出 `generateProposal`、`recruit-oracle.mjs` 不再导出 `reputationTier`，而 `scripts/v4.test.mjs`、`scripts/lib/opportunity-oracle.mjs` 仍在导入 | `node --test scripts/v4.test.mjs`、`node --test scripts/opportunity.test.mjs` | 是 | 已按 `5b0613c` 原样恢复导出（不改公式、不改随机坐标），仅为让真实 WASM 验证可运行 | #186 v2 原样导入删除了导出但保留了调用方；同类导入断裂此前已由 #199 处理过一次 | #186 收尾 |
| B | 市场/招聘 oracle 与 Runtime 的逐字段一致性用例 12 例失败（`initialize 招聘池与 oracle 逐候选一致`、`scout *` ×4、`advance_week 市场/招聘池周步骤` ×3、`市场固定四槽`、`市场生成企划只使用已注册 TV 蓝图`、`start_work 抵扣上限`） | `node --test scripts/v4.test.mjs` | 12/305 失败 | 12/311 失败，用例名逐条相同；分支新增 6 例全通过 | #186 v2 把 `GENERATED_SCALES` 从 `['tv']` 扩为 `['tv','ova','short','movie']` 并改命名/矩阵，TS oracle 侧未与 Runtime 同步 | #186 内容/市场线，需按三重镜像规则同批修 |
| C | 520 周双项目压力用例在第 0 周失败：`assign_staff INVALID_PHASE 监督关键岗位锁定：同项目与公司空闲名册中无合格替补` | `node --test scripts/v4-pressure.test.mjs` | 是（同一错误） | 是（同一错误） | 员工卡七维规范化与监督资格矩阵变更后，压力夹具的开局名册不再含合格监督替补；夹具与规则未同步 | 员工系统 / 监督资格线（DEC-STAFF-011 后续） |
| D | 原生用例 3 例失败：`INV-22 archive.works[].costs.distribution 与流水不一致`（`V4CommercialRecords` ×2、`V4ArchiveTeamSnapshot` ×1） | `npm run test:native` | 122/125 | 122/125 | 在不含分支改动的 `origin/main` 基线构建中同样失败，属商业分账与团队快照归档侧的既有回归 | 商业分账 / Archive 线 |
| E | 文档闸门失败：`docs/CONTENT_ASSET_INVENTORY_ISSUE186.md`、`docs/ISSUE_186_REMEDIATION_AND_VERIFICATION.md` 直接放在 `docs/` 根且无 front matter | `python scripts/check_docs.py` | 是 | 是（分支未新增 `docs/` 根文件） | #186 交付时未按 `check_docs.py` 的目录分类归档 | #186 收尾，把两份文档移入 `docs/reference/` 或 `docs/reviews/` 并补 front matter |

## 与 PR #203 的关系

- 本分支的净效果是把 A 类“完全跑不了”恢复成“能跑且失败集合与 main 逐条相同”，并把结果记录在 [M7 场景输入预演证据](../evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md) 与 [项目进度](../status/PROGRESS.md)。
- B/C/D/E 四类本分支不修，避免在同一 PR 内混入市场内容矩阵、压力夹具、原生分账与文档归档四条不相关改动。
- 因此 PR #203 的验收口径只声明：`npm run audit:v4`、`node --test scripts/m7-scenarios.test.mjs`、`npm run typecheck`、Web 单测、oracle 校验与原生新增用例通过；不声明 WASM 全绿、压力全绿或 `check_docs.py` 全绿（后者受 E 阻塞）。
