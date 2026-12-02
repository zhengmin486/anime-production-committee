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

> 状态：已完成内容资产转换、补齐、模板库构建与 Schema/Oracle 校验（已按边界在 M7 520 周模拟前停止）。
> 规则依据：`DEC-STAFF-011`（七维能力与监督 S 矩阵）、`DEC-PROD-006`（4×3 企划基准矩阵）、`DEC-MARKET-003`（随机企划可行性过滤）、`scripts/lib/event-schema.mjs`。

## 一、现有资产复核与处理结论

| 资产类别 | 路径 / 入口 | 原有状态 | 处理方式 | 交付结果 | 校验方式 |
| --- | --- | --- | --- | --- | --- |
| 人物卡 | `content/staff/*.json` | 12 张旧六维提案（缺 4 个 V4 字段；`lu_zhaoran` 职业为「后期」） | **转换 + 补齐**：全部 12 张转为七维 V4 结构；保留 `lu_zhaoran` 为 `pending_role_adjudication`；新增 1 张美术卡 `su_mian.json` | 13 张（12 张合法八职业可直接注入 + 1 张待裁决） | `scripts/validate-content-assets.mjs` |
| 历史四人名册 | `packages/game-core/src/v4/runtime.cpp`、`include/game_rules.hpp` | 林监督/陈原画/许动画/周摄影（旧六维及旧周薪） | **仅供参考**：保留角色功能启发与初始资金 `14,000,000` 口径，不直接沿用旧六维与旧四人名单 | 改用固定开局 4 人配置（`starting_team.json`） | `scripts/content-assets.test.mjs` |
| 通用简历模板 | `scripts/lib/recruit-oracle.mjs` + `content/templates/resume_templates.json` | 仅有七维坐标随机生成器，无独立模板库 | **复用生成器 + 新增模板**：保留 `generateCandidate` 兼容全部现有测试，新增 24 套八职业简历模板与 `generateCandidateFromTemplate` | 24 套（覆盖 8 职业 × 3 档位/背景） | `npm run validate:recruit`、`npm run test:recruit`、`scripts/content-assets.test.mjs` |
| 事件卡 | `content/events/*.json` | 13 张正式卡（7 张基础 + 6 张委员会诉求） | **复核保留**：全部已符合 `schema_version=1` 与七维契约 | 13 张（≥ 12） | `npm run validate:content`、`npm run validate:events` |
| 通用事件模板 | `content/templates/event_templates.json` + `scripts/lib/event-template-oracle.mjs` | 无独立模板库 | **新建模板 + 坐标实例化**：新建 32 套通用事件模板（4 类 × 正/负 × 普通/重大）及确定性实例化函数 | 32 套（≥ 30） | `scripts/lib/event-schema.mjs` (`validateCard`) |
| 企划卡 | `content/projects/*.json` | 0 张正式卡（`docs/blueprints/` 仅为生产蓝图） | **新建**：新建 12 张独立设定企划卡，覆盖 4 种规模、4 种来源、6 种题材 | 12 张（≥ 12） | `scripts/validate-content-assets.mjs` |
| 通用企划基准模板 | `content/templates/project_templates.json` + `scripts/lib/market-oracle.mjs` | `market-oracle.mjs` 仅有基础词表与单档规模 | **扩展生成器 + 新增模板**：按 `DEC-PROD-006` 4×3 矩阵建立 24 套模板（每格 2 套可区分变体），新增 `generateOfferFromMatrix` | 24 套（≥ 24，覆盖 4×3 全部 12 格） | `npm run validate:market`、`npm run test:market`、`scripts/content-assets.test.mjs` |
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
