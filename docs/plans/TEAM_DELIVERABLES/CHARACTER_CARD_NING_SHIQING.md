---
title: "人物卡转化稿｜宁世清"
kind: team-deliverable
status: snapshot
owner: project
updated: 2026-12-02
canonical_for: null
supersedes: []
superseded_by: []
---

# 人物卡转化稿｜宁世清

- 来源：团队空间「共享资料库」→ [宁世清_定稿](https://www.workbuddy.cn/space/d/SZRSd6BfIXphkSYtNjwHf3)，提交人 @笑歌自若
- 游戏侧数据文件：`content/staff/ning_shiqing.json`
- 状态：内容提案，**不可直接注入运行时**（薪资字段待计算、天赋值待系统裁决）；尚未接入招聘池。

## 提取了什么

| 来源内容 | 游戏内落点 | 处理方式 |
| --- | --- | --- |
| id / 姓名 / 基础职业 / 核心候选 | `staff.id/name/role/employment` | `role="监督"`，`employment="core"`；监督是 V4 合法职业且满足 INV-27 监督任职资格 |
| 六能力画像（强/中） | `staff.abilities` | 存档键只用 V4 六字段 `planning/direction/drawing/animation/management/postproduction`，中文名仅作显示；候选值 72/76/42/40/45/38 保留，不改回上一版 82/88/62 |
| 潜力方向 | `staff.potential` / `revealed_potential` | 84/88/55/52/62/50 仅表示成长空间方向；潜力是成长系统的上限/输入，不是入职即兑现的第二套能力，当前能力不变，全部保持未揭示 |
| 天赋类型 generalist 均衡 | `staff.talent_type="generalist"` | **保留原始内容提案，不做映射**。generalist 强调多维均衡，steady_floor 偏向稳定发挥，两者不等价；V4 当前枚举不含 generalist，不为通过 Schema 检查强行替换 |
| 薪资 | `staff.weekly_salary` / `staff.signing_fee` | 暂置 `null` 并标记 `contract_injection_ready=false`；不采用 `20000+主能力×300` 的推导结果，等能力综合值与薪酬曲线统一后计算 |
| 简历、性格、原话、视听提示 | `character_content` | 保留为风味文本；AC 社内部恩怨压缩成一句话，不扩成个人剧情 |
| 潜力线索 2 条、特性 2 条 | `content_proposals` | 不进存档：V4 Staff 无 `clues` / `traits` 字段，需系统侧决定是否新增或改由 UI 静态配置 |

## 数值快照（候选，非标定结论）

- 当前能力：企划 72 / 演出 76 / 作画 42 / 动画 40 / 管理 45 / 后期 38（总和 313）。
  - “强→72/76，中→38~45”只是人为映射，不是职业能力分布标定结果；这组值仅作为候选保留。
- 潜力：84 / 88 / 55 / 52 / 62 / 50；方向合理，但遵循成长系统定义，不代表入职拥有对应能力，也不直接参与入职能力计算。
- 薪资：`weekly_salary = null`、`signing_fee = null`。原推导值 42,800 与 313,000 不再作为候选。
- 初始：经验 0、疲劳 0、士气 60、无项目归属、潜力未揭示。

## 待采用的薪酬曲线

需先确定能力综合值 `S` 的口径，再套用数值目录中的待标定曲线（单位沿用数值目录定义，本卡不另行假定）：

| S 区间 | 计算式 |
| --- | --- |
| 30 ≤ S ≤ 45 | `3 + floor((S-30)/8)` |
| 46 ≤ S ≤ 69 | `5 + floor((S-46)/5)` |
| 70 ≤ S ≤ 84 | `10 + floor((S-70)/2)` |
| 85 ≤ S ≤ 100 | `18 + (S-85)` |

## 刻意舍弃

- AC 社前总经理侄子排挤、对手魔改、原著作者公开表态等具体恩怨：只保留“因高层亲属排挤离开、回请被拒”，不引入固定人物关系或剧情系统。
- 母亲治疗费用的具体病情与药费细节：压缩为兼职动机，避免把背景写成个人事件线。

## 待确认

1. `generalist` 是否加入 V4 天赋枚举；在裁决前保持原始提案，不用 `steady_floor` 替代。
2. 能力综合值 `S` 的口径，以及按上方曲线计算出的 `weekly_salary` / `signing_fee`；补齐后 `contract_injection_ready` 才能改为 `true`。
3. “多岗位协力兜底”“质量守门”两条特性的效果与幅度，以及是否新增 `traits` 契约字段。
4. 潜力线索的展示方式：V4 UI 当前不渲染 `clues`，需确认是扩展字段还是静态配置。
5. 六维候选值仍需以职业能力分布标定结果复核；在此之前不再回退或替换数值。
