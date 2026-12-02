---
title: "Issue #186 首发内容资产复核清单与补齐说明"
kind: status
status: active
owner: content
updated: 2026-12-02
canonical_for: content-asset-inventory-issue186
supersedes: []
superseded_by: []
---

# Issue #186 首发内容资产复核清单与补齐说明

> 状态：已完成内容资产转换、补齐、模板库构建与 Schema/Oracle 校验（已按边界在 M7 520 周模拟前停止）。2026-12-03 按主持人裁决补齐四项遗留：资金事件模板改支出型、未注册蓝图全量补齐、6 张历史人物卡转七维、事件卡补至 12 张；全量校验已通过并接入 CI。
> 规则依据：`DEC-STAFF-011`（七维能力与监督 S 矩阵）、`DEC-PROD-006`（4×3 企划基准矩阵）、`DEC-MARKET-003`（随机企划可行性过滤）、`scripts/lib/event-schema.mjs`。

## 一、现有资产复核与处理结论

| 资产类别 | 路径 / 入口 | 原有状态 | 处理方式 | 交付结果 | 校验方式 |
| --- | --- | --- | --- | --- | --- |
| 人物卡 | `content/staff/*.json` | 13 张已完成七维转换 + 6 张历史旧六维卡（缺 4 个 V4 字段） | **转换 + 补齐**：13 张已完成卡保留；6 张历史卡按旧六维→七维映射（drawing→original_art、management→coordination、postproduction→photography，sound 按角色定位补 M7_TEMP 候选值）转换并补 V4 字段；保留 `lu_zhaoran` 为 `pending_role_adjudication` | 19 张（18 张合法八职业 + 1 张待裁决） | `scripts/validate-content-assets.mjs` |
| 历史四人名册 | `packages/game-core/src/v4/runtime.cpp`、`include/game_rules.hpp` | 林监督/陈原画/许动画/周摄影（旧六维及旧周薪） | **仅供参考**：保留角色功能启发与初始资金 `14,000,000` 口径，不直接沿用旧六维与旧四人名单 | 改用固定开局 4 人配置（`starting_team.json`） | `scripts/content-assets.test.mjs` |
| 通用简历模板 | `scripts/lib/recruit-oracle.mjs` + `content/templates/resume_templates.json` | 仅有七维坐标随机生成器，无独立模板库 | **复用生成器 + 新增模板**：保留 `generateCandidate` 兼容全部现有测试，新增 24 套八职业简历模板与 `generateCandidateFromTemplate` | 24 套（覆盖 8 职业 × 3 档位/背景） | `npm run validate:recruit`、`npm run test:recruit`、`scripts/content-assets.test.mjs` |
| 事件卡 | `content/events/*.json` | main 实际 8 张（7 张基础 + 1 张委员会诉求），清单原记 13 张与实际不符 | **复核 + 补齐**：保留 8 张已合规卡；新增 4 张（配音档期冲突、版本交接错版、供应商延期、关键素材迟交）并全部通过事件 Schema | 12 张（≥ 12） | `npm run validate:content`、`npm run validate:events` |
| 通用事件模板 | `content/templates/event_templates.json` + `scripts/lib/event-template-oracle.mjs` | 32 套模板，其中 4 套正向资金事件违反 funds 只能为负 | **改支出型**：4 套赞助/补贴/预付/追加预算模板改为公司配套出资（funds 负），保留触发/选项结构与正向士气/质量收益；32 套全部通过 `validateCard` | 32 套（≥ 30） | `node --test scripts/content-assets.test.mjs`、`scripts/lib/event-schema.mjs` |
| 企划卡 | `content/projects/*.json` | 0 张正式卡（`docs/blueprints/` 仅为生产蓝图） | **新建**：新建 12 张独立设定企划卡，覆盖 4 种规模、4 种来源、6 种题材 | 12 张（≥ 12） | `scripts/validate-content-assets.mjs` |
| 通用企划基准模板 | `content/templates/project_templates.json` + `scripts/lib/market-oracle.mjs` | `market-oracle.mjs` 仅有基础词表与单档规模；15 套模板引用未注册蓝图 | **扩展生成器 + 新增模板 + 补蓝图**：按 `DEC-PROD-006` 4×3 矩阵建立 24 套模板（每格 2 套可区分变体）；补齐 7 份蓝图（`ova_standard`、`ova_high_spec`、`short_standard`、`short_high_spec`、`tv_high_spec`、`movie_standard`、`movie_high_spec`），内嵌目录共 9 份 | 24 套（≥ 24，覆盖 4×3 全部 12 格）+ 9 份蓝图 | `npm run validate:market`、`npm run test:market`、`node scripts/validate-blueprint.mjs`、`scripts/content-assets.test.mjs` |
| 固定初始团队 | `content/opening/starting_team.json` | 无定稿配置 | **新建 + 手算校验**：1 监督（宁世清）+ 1 演出（裴砚）+ 1 作画（童一鸣）+ 1 美术（苏眠） | 1 套完整配置 | `scripts/content-assets.test.mjs` |

> **历史素材去重与分支说明**：当前 `dev` 分支压缩包中未包含 `main` 上的 `docs/reference/japanese_animation_creators_catalog.md`、`content/staff/staff_shantian_xiangzi.json` 及 PR `#20` 实验夹具；本清单已将仓库内现存人物卡与新增 `su_mian` 去重登记，未发生跨文件重复计数。近期 13 张人物卡中摄影/声音定性已按实际经历拆分；历史人物卡的七维数值仍标记 M7_TEMP。

## 二、固定初始团队与首作手算闭环校验

- **团队配置（固定 4 人）**：宁世清（监督，`S=70.08`）、裴砚（演出，`S=69.60`）、童一鸣（作画，`S=69.60`）、苏眠（美术，`S=62.96`）。
- **既定约束满足**：人数固定 4 人；含 1 名监督 + 1 名演出；宁世清满足 `DEC-STAFF-011` 全规格监督准入，裴砚可在双开时通过演出通道兼任短篇/OVA 监督。
- **真实短板**：团队 `sound` 最高仅 38、`photography` 最高 48、`coordination` 最高 45，首作声音与后期合成环节必须依赖临时招募或供应商外包。
- **首作闭环验证（以 `OVA-小` `proj_abyss_archive` 为例，`M7_TEMP` 数值）**：
  - 开局现金：`14,000,000`；4 人周薪合计：`880,000/周`（14 周合计 `12,320,000`）。
  - 合同预算：`28,000,000`；定金（5%）：`1,400,000`。
  - 产能核算：按 `DEC-MARKET-003` 开局参考产能 `92.01 点/周`，14 周社内可产出 `1,288.14 点 > 1,180 点` 不可外包总量（余量 `108.14 点`）。
  - 现金核算：剩余 `1,411.86 点` 按外包 `4,600/点` 约需 `6,494,556`，总直接成本约 `18,814,556`，14 周合同回款后净现金约 `23,185,444`（开局 `14.0M` 亦足以垫付前置工资与定金）。
