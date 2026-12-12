---
title: "议题 #339 正式内容体系覆盖审查（2026-12-12）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-12
canonical_for: issue339-content-coverage-audit-2026-12-12
supersedes: []
superseded_by: []
---

# #339 正式内容体系覆盖审查（2026-12-12）

> 口径：按「源文件数 → 通过校验/可注入数 → 生成目录条数 → 运行时可用数」四层对账。
> 用途：登记覆盖缺口与数量差异的成因，不修改内容本身，不重复 #273/#281 的接入与生成机制。
> 基线：`origin/main` `b08b9463`。统计脚本为一次性临时脚本，未入库；结论可由下列构建日志与命令复核。

## 一、四层对账总表

| 内容类 | 源文件 | 通过校验/可注入 | 生成目录 | 运行时可用 | 差异说明 |
|---|---:|---:|---:|---:|---|
| 人物卡 | 104 | 103 | 103 | 103 可招聘（开局池 6+2） | 1 张 `staff_lu_zhaoran` 因 `contract_injection_ready=false` 有意排除 |
| 事件卡 | 22 | 22 | 22 | 22 | `event_catalog_info` 报 count=22、issues=0 |
| 制作蓝图 | 26 | 26 | 26 | 26 | 源为 `docs/blueprints/*.blueprint.json`，不是 `content/projects` |
| 企划卡 | 25 | 24 | 24（原创 9 + 市场 15） | 24 | 1 张 `proj_iron_vanguard` 因提案命令不支持档位有意排除 |
| 供应商 | 6 | 6 | 6 | 6 | initialize 状态 6 家 |
| 伙伴 | 6 | 6 | 6 | 6 | initialize 状态 6 家 |
| 履历模板 | 24 | 24 | — | 24 | 八职业各 3、无重复 id |

说明：
- 「源文件数」按 `content/<类>/*.json` 计；蓝图例外，权威源在 `docs/blueprints`。
- 人物「运行时可用」指目录内卡都能进入招聘候选表；开局实际同时只暴露 6 常规 + 2 内容人物卡，这是窗口设计不是覆盖缺失。
- 企划卡分轨：`cards`（原创提案）9 张、`market_cards`（改编市场身份）15 张，合计 24；DECISION_LOG §29 记载的 14 张改编卡 + TV-大注册后新增 1 张 = 15，一致。

## 二、两处排除项的成因（均为已登记裁决，不是漏接）

### 1. `staff_lu_zhaoran`（陆昭然）
- 来源：`content/staff/lu_zhaoran.json`，`status=pending_role_adjudication`。
- 排除原因：职业字段为「后期」，不在 V4 八职业（作画/演出/脚本/摄影/监督/音乐/声优/美术）内；卡内明确写「未裁决前不注入运行时」，`talent_type` 也不在 V4 枚举内，保留原始提案值不强转。
- 构建日志：`未入目录：staff_lu_zhaoran —— contract_injection_ready=false`。
- 待裁决：映射为「摄影」还是新增职业 + 天赋枚举。属第 4 类，需 zm 裁决，本次不擅自定。

### 2. `proj_iron_vanguard`（钢铁战线：零号协议）
- 来源：`content/projects/proj_iron_vanguard.json`，`source_type=original`、`tier=large`、`blueprint_id=tv_large`。
- 排除原因：当前 `review_staff_proposal` 只接 scale/style，`build_custom_draft` 把 `tv` 固定映射为 TV-小；在提案命令支持档位前，不得把该 TV-大原创卡标为已接入（DECISION_LOG §29 2026-12-11 后续条）。
- 构建日志：`跳过 content/projects/proj_iron_vanguard.json：原创卡只进入员工原创提案通道`。
- 注意：TV-大市场格已由 #345 注册，该卡的**市场侧**限制已解除；仍待的是**员工提案侧**档位能力，属引擎命令面扩展，另议。

## 三、八职业与履历模板分布

- 运行时人物目录职业分布：作画 12、演出 14、脚本 13、摄影 13、监督 13、音乐 13、声优 13、美术 12——八职业均衡（12–14），无空档。源文件多出的 1 张即「后期」待裁决卡。
- 履历模板 24 个（声明数与实际数一致），八职业各 3，`template_id` 无重复；天赋原型覆盖 fast_push 4、steady_floor 5、slow_polish 4、genre_specialist 4、mentor_boost 2、team_smooth 2、burst_drain 2、deadline_calm 1。
- 结论：职业分布与模板多样性不构成覆盖缺口。

## 四、发现的缺口与跟进

| 项 | 状态 | 归属 |
|---|---|---|
| 陆昭然职业/天赋映射 | 待 zm 裁决（第 4 类） | 内容 + 职业契约 |
| `proj_iron_vanguard` 员工提案档位 | 待命令面扩展 | 引擎/提案命令，非内容 |
| 人物卡能力梯度合理性（普通/成长/著名创作者）与薪酬/签约费分布 | 本次未逐卡审计，需单独核验 | #339 后续 |
| 事件卡适用条件与运行时触发入口逐项对账 | 目录已准入（22/22），触发条件未逐项审计 | #339 后续 |
| 通用内容生成体系能否支撑长期经营 | 本次未审（属 #281 范围） | #281 |

## 五、复核命令

```bash
node scripts/build-staff-catalog.mjs        # 103 张 + 1 张 blocked 及理由
node scripts/build-project-catalog.mjs      # 24 张分轨 + 排除日志
node -e "... event_catalog_info ..."        # count=22, issues=0
```

> 本次审查只做对账与登记；两张排除卡的处理都需裁决或命令面扩展，不在审查内擅自改动。
