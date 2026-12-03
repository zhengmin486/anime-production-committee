---
title: "Issue #186 首发内容资产复核清单与补齐说明"
kind: status
status: active
owner: content
updated: 2026-12-04
canonical_for: content-asset-inventory-issue186
supersedes: []
superseded_by: []
---

# Issue #186 首发内容资产复核清单与补齐说明

> 状态：已完成内容资产转换、补齐、模板库构建与 Schema/Oracle 校验（已按边界在 M7 520 周模拟前停止）。2026-12-03 依 #186 四项裁决补齐遗留项：4 套正向资金模板改为配套出资（funds 负）、6 张历史人物卡转 V4 七维、补 4 张事件卡至 12 张、补齐 TV-大与剧场版 3 份蓝图，并将内容资产全量校验接入 CI。
> 规则依据：`DEC-STAFF-011`（七维能力与监督 S 矩阵）、`DEC-PROD-006`（4×3 企划基准矩阵）、`DEC-MARKET-003`（随机企划可行性过滤）、`scripts/lib/event-schema.mjs`。

## 一、现有资产复核与处理结论

| 资产类别 | 路径 / 入口 | 原有状态 | 处理方式 | 交付结果 | 校验方式 |
| --- | --- | --- | --- | --- | --- |
| 人物卡 | `content/staff/*.json` | 12 张旧六维提案（缺 4 个 V4 字段；`lu_zhaoran` 职业为「后期」）；另有 6 张历史人物卡仍为旧六维 | **转换 + 补齐**：全部转为七维 V4 结构；保留 `lu_zhaoran` 为 `pending_role_adjudication`；新增 1 张美术卡 `su_mian.json`；6 张历史卡按 drawing→original_art、management→coordination、postproduction→photography 映射并补听觉 M7_TEMP 候选值 | 19 张（18 张合法八职业可直接注入 + 1 张待裁决） | `scripts/validate-content-assets.mjs` |
| 历史四人名册 | `packages/game-core/src/v4/runtime.cpp`、`include/game_rules.hpp` | 林监督/陈原画/许动画/周摄影（旧六维及旧周薪） | **仅供参考**：保留角色功能启发与初始资金 `14,000,000` 口径，不直接沿用旧六维与旧四人名单 | 改用固定开局 4 人配置（`starting_team.json`） | `scripts/content-assets.test.mjs` |
| 通用简历模板 | `scripts/lib/recruit-oracle.mjs` + `content/templates/resume_templates.json` | 仅有七维坐标随机生成器，无独立模板库 | **复用生成器 + 新增模板**：保留 `generateCandidate` 兼容全部现有测试，新增 24 套八职业简历模板与 `generateCandidateFromTemplate` | 24 套（覆盖 8 职业 × 3 档位/背景） | `npm run validate:recruit`、`npm run test:recruit`、`scripts/content-assets.test.mjs` |
| 事件卡 | `content/events/*.json` | 8 张正式卡（main 基线） | **补齐**：新增 4 张低频概率触发卡（配音档期冲突、版本交接错版、供应商延期、关键素材迟交）至 12 张最低线；均为 `schema_version=1` 七维契约且不改变固定 seed 基线 | 12 张（≥ 12） | `npm run validate:content`、`npm run validate:events`、`npm run validate:content-assets` |
| 通用事件模板 | `content/templates/event_templates.json` + `scripts/lib/event-template-oracle.mjs` | 无独立模板库；main 上 4 套资金模板为正向收入 | **新建模板 + 裁决修正**：新建 32 套通用事件模板（4 类 × 正/负 × 普通/重大）；4 套正向资金模板改为配套支出（funds 负，保留士气/质量正收益） | 32 套（≥ 30），funds 违规 0 项 | `scripts/lib/event-schema.mjs` (`validateCard`)、`npm run validate:content-assets` |
| 企划卡 | `content/projects/*.json` | 0 张正式卡（`docs/blueprints/` 仅为生产蓝图） | **新建**：新建 12 张独立设定企划卡，覆盖 4 种规模、4 种来源、6 种题材 | 12 张（≥ 12） | `scripts/validate-content-assets.mjs` |
| 通用企划基准模板 | `content/templates/project_templates.json` + `scripts/lib/market-oracle.mjs` | `market-oracle.mjs` 仅有基础词表与单档规模 | **扩展生成器 + 新增模板**：按 `DEC-PROD-006` 4×3 矩阵建立 24 套模板（每格 2 套可区分变体），新增 `generateOfferFromMatrix` | 24 套（≥ 24，覆盖 4×3 全部 12 格） | `npm run validate:market`、`npm run test:market`、`scripts/content-assets.test.mjs` |
| 生产蓝图 | `docs/blueprints/*.blueprint.json` | main 上 9 份（DEC-PROD-006 矩阵 8 格 + 高规格样例），TV-大与剧场版三格无蓝图 | **补齐**：新增 `tv_large`（16 集，4800+16×2100）、`movie_standard`（剧场版小/中）、`movie_high_spec`（剧场版大）；TV-大按矩阵锚点派生，剧场版沿用结构合法样例（含不可外包 gate）；市场随机候选池仍为 8 格不变 | 12 份（全部通过 `validate:blueprint`） | `npm run validate:blueprint`、`npm run build:blueprints` |
| 固定初始团队 | `content/opening/starting_team.json` | 无定稿配置 | **新建 + 手算校验**：1 监督（宁世清）+ 1 演出（裴砚）+ 1 作画（童一鸣）+ 1 美术（苏眠） | 1 套完整配置 | `scripts/content-assets.test.mjs` |

> **历史素材去重与分支说明**：当前 `dev` 分支压缩包中未包含 `main` 上的 `docs/reference/japanese_animation_creators_catalog.md`、`content/staff/staff_shantian_xiangzi.json` 及 PR `#20` 实验夹具；本清单已将仓库内现存 12 张人物卡与新增 `su_mian` 去重登记，未发生跨文件重复计数。

## 二、固定初始团队与首作手算闭环校验

- **团队配置（固定 4 人）**：宁世清（监督，`S=70.08`）、裴砚（演出，`S=69.60`）、童一鸣（作画，`S=69.60`）、苏眠（美术，`S=62.96`）。
- **既定约束满足**：人数固定 4 人；含 1 名监督 + 1 名演出；宁世清满足 `DEC-STAFF-011` 全规格监督准入，裴砚可在双开时通过演出通道兼任短篇/OVA 监督。
- **真实短板**：团队 `sound` 最高仅 38、`photography` 最高 48、`coordination` 最高 45，首作声音与后期合成环节必须依赖临时招募或供应商外包。
- **首作闭环验证（以 `OVA-小` `proj_abyss_archive` 为例，`M7_TEMP` 数值）**：
  - 开局现金：`14,000,000`；4 人周薪合计：`880,000/周`（14 周合计 `12,320,000`）。
  - 合同预算：`28,000,000`；定金（5%）：`1,400,000`。
  - 产能核算：按 `DEC-MARKET-003` 开局参考产能 `92.01 点/周`，14 周社内可产出 `1,288.14 点 > 1,180 点` 不可外包总量（余量 `108.14 点`）。
  - 现金核算：剩余 `1,411.86 点` 按外包 `4,600/点` 约需 `6,494,556`，总直接成本约 `18,814,556`，14 周合同回款后净现金约 `23,185,444`（开局 `14.0M` 亦足以垫付前置工资与定金）。

## 三、2026-12-04 议题 #13 批次增量（内容接入运行时）

> 上面 §一 的表格是 **2026-12-03 那一批的快照**，未随后续批次回写；本节只记录本次议题 #13 的增量与「已接入 / 未接入」边界，避免把"文件存在"读成"运行时可用"。

| 资产类别 | 2026-12-03 快照 | 当前仓库实测 | 本次处理 | 是否进入运行时 |
| --- | --- | --- | --- | --- |
| 事件卡 | 12 张 | **22 张（激活 22 / 暂存 0）** | 依 `docs/content-submissions/2026-12-04-original-content-expansion.md` 落地 10 张新卡，并把 3 张重大卡、7 张卡的数值收进既有包络 | **是**：`npm run build:events` → `packages/game-core/src/v4/event_catalog_generated.cpp`，触发 / 前兆 / 查看 / 限时 / 升级 / 结算全链在 `test:v4` 中有用例 |
| 人物卡 | 19 张 | **27 张（26 张合法八职业 + 1 张待裁决）** | 新增 8 张，按 #171 新 Schema 产出，`contract_injection_ready: true` | **否**：开局四人仍在 `packages/game-core/src/v4/runtime.cpp` 的 `make_staff(...)` 硬编码，属 M0 命令-字段契约面，未擅自改注入点 |
| 企划卡 | 12 张 | **20 张** | 新增 8 张设定企划卡 | **否**：缺 `audience_base` / `commercial_potential` / 六渠道数值，且 genre 词表与 `initial_market()` 的 heat 键（`sf/drama/family/romance`）不同源，接线需系统侧先定映射 |
| 供应商目录 | 6 家（硬编码） | 6 家 | 外提为 `content/vendors/*.json` + `npm run build:vendors` → `vendor_catalog_generated.cpp` | **是**：运行时改读内嵌目录，`validate:content-assets` 与契约测试逐项比对 |
| 生产蓝图 | 12 份 | **19 份** | 本次未新增（增量来自 main 上的高规格批次） | 是：`npm run build:blueprints` → `blueprint_catalog_generated.cpp` |

**本次未改动但 §一 数字已过时的项**：通用企划基准模板实测 **40 套**（§一 记 24）、生产蓝图实测 **19 份**（§一 记 12），两者均为 main 侧后续批次所致；通用简历模板 24 套、通用事件模板 32 套与 §一 记录一致。

**校验口径前移**：负向 `work_done` 与越界 `quality`（超出 `-105..105`）原先只在周结算时被领域层拒绝，现由 `scripts/lib/event-schema.mjs` 与 `packages/game-core/src/v4/event.cpp` 双侧同口径在内容校验阶段直接拒绝，杜绝"字段合法但结算不了"的卡进入目录。

**M2 出口回归基线位移（已复核，非档位变化）**：固定 seed 下事件目录 12→22 张导致同 seed 事件链重排，诊断量 `quality_mean` 由 `56` 变为 `41`；决定档位的 `quality_score=61`、`rating=C`、结束周 `48` 与合同/交付门槛逐项不变，外包与内制点数基线取 main 值。该断言已在 `scripts/v4.test.mjs` 标注 `M7_TEMP`，待数值平衡后回收，**不等同于品质平衡验收通过**。

**本地全量校验（合并 origin/main 后）**：`test:v4` 342/342、`validate:content` 激活 22 / 暂存 0、`validate:content-assets`、`validate:blueprint` 19 份、`validate:market`、`validate:recruit`、`audit:v4`、生成物无漂移；以 CI 复跑为准。

**已知未生效项（不伪装为可运行内容）**：
- `scope: "company"` 的事件效果在结算层未按公司范围展开，本批仅在内容校验放行，效果范围待系统侧裁决。
- 事件「低频」语义：`probability_trigger` 走 `roll(0..999) < random_weight`，即 `weight=1` 实际约千分之一，与"低频触发"设计意图不同，需系统侧先确认口径再统一调参。

