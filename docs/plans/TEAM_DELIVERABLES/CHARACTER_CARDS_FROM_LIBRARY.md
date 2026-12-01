---
title: "资料库人物卡批量转化总览"
kind: team-deliverable
status: snapshot
owner: project
updated: 2026-12-02
canonical_for: null
supersedes: []
superseded_by: []
---

# 资料库人物卡批量转化总览

- 来源：团队空间「共享资料库」→「共享资料」文件夹，提交人 @笑歌自若，共 12 份定稿人物卡。
- 转化结果：`content/staff/*.json`，12 张卡一张一文件；宁世清为上一轮已修订，其余 11 张为本次新增。
- 状态：**内容提案，不可直接注入运行时**（`contract_injection_ready: false`）。

## 人员清单

| 姓名 | 来源 | 基础职业 | 雇佣定位 | 天赋提案 | 六维候选（企划/演出/作画/动画/管理/后期） |
| --- | --- | --- | --- | --- | --- |
| 宁世清 | [定稿](https://www.workbuddy.cn/space/d/SZRSd6BfIXphkSYtNjwHf3) | 监督 | 核心 | generalist | 72 / 76 / 42 / 40 / 45 / 38 |
| 裴砚 | [定稿](https://www.workbuddy.cn/space/d/cax5pEWTmWql86g0NLzcmY) | 演出 | 核心 | uneven | 42 / 76 / 72 / 42 / 15 / 40 |
| 童一鸣 | [定稿](https://www.workbuddy.cn/space/d/S4m1MoGbtaB6hM4u5UQSQH) | 作画 | 核心 | uneven | 15 / 15 / 76 / 72 / 15 / 42 |
| 陆昭然 | [定稿](https://www.workbuddy.cn/space/d/ICGYzMDxtkffY4QMIyb3Rn) | 后期※ | 核心 | uneven | 15 / 15 / 42 / 40 / 15 / 76 |
| 夏晴 | [定稿](https://www.workbuddy.cn/space/d/XqV3phFAgr7VpRbP79Z4dW) | 演出 | 临时 | generalist | 42 / 76 / 42 / 40 / 72 / 15 |
| 江迟 | [定稿](https://www.workbuddy.cn/space/d/ao6uJQgzqVzZ3PfcFJcr6u) | 脚本 | 临时 | specialist | 76 / 15 / 15 / 15 / 15 / 15 |
| 宋弦 | [定稿](https://www.workbuddy.cn/space/d/kGWa78G2yHkMLvdmd1WdZz) | 音乐 | 临时 | specialist | 15 / 15 / 15 / 15 / 15 / 76 |
| 孟可 | [定稿](https://www.workbuddy.cn/space/d/6fSafKdFQZUIPoq0h5T99R) | 声优 | 临时 | specialist | 15 / 15 / 15 / 15 / 15 / 15 |
| 祁声 | [定稿](https://www.workbuddy.cn/space/d/uAKSAsdWwCqLptLDENV6Zn) | 音乐 | 临时 | specialist | 15 / 15 / 15 / 15 / 15 / 42 |
| 罗竞 | [定稿](https://www.workbuddy.cn/space/d/cpj6b4uAtwaZPt4ZQTxEos) | 摄影 | 临时 | specialist | 15 / 15 / 15 / 15 / 42 / 76 |
| 顾秀雯 | [定稿](https://www.workbuddy.cn/space/d/ebmvi4qhjLAHVhA9vTqpng) | 脚本 | 临时 | uneven | 42 / 15 / 15 / 15 / 42 / 15 |
| 程曦 | [定稿](https://www.workbuddy.cn/space/d/37V5p5VdxNbZhFD6G4GIfM) | 声优 | 临时 | ordinary | 15 / 15 / 15 / 15 / 15 / 15 |

※ 陆昭然的「后期」不在 V4 八个职业（作画/演出/脚本/摄影/监督/音乐/声优/美术）内，保留原文待裁决，见下方待确认事项。

## 统一转化口径

1. **存档键**：六能力只用 V4 字段 `planning / direction / drawing / animation / management / postproduction`，中文能力名仅作显示；原卡额外写的职业强项（声优、音乐、脚本、摄影）放入 `content_proposals.secondary_strength`，不进存档键。
2. **能力候选值**：沿用已定口径——强主能力 76、其他强 72、中 38~45、弱 15。这是人为映射，未经职业能力分布标定；不采用旧版数值（如童一鸣原卡提到的「后期 56」）。
3. **潜力**：按成长方向给出上限（强主 88、强 84、中 55~62、弱 30），不是第二套当前能力；员工入职不拥有潜力对应的能力，`revealed_potential` 全部为 `false`。
4. **天赋**：保留内容提案原始值 `ordinary / generalist / specialist / uneven`，不做 `steady_floor` 等 V4 枚举的强行映射。
5. **雇佣定位**：核心候选 → `employment="core"`，临时候选 → `employment="temporary"`。
6. **薪资**：`weekly_salary` 与 `signing_fee` 一律为 `null`，不采用 `20000+主能力×300` 或 `能力总和×1000` 的占位推导。
7. **不落库内容**：潜力线索、特性、简历与视听提示放在 `character_content` / `content_proposals`，不进存档——V4 Staff 没有 `clues` / `traits` 字段。
8. **初始状态**：经验 0、疲劳 0、士气 60、无项目归属、潜力未揭示。

## 待采用的薪酬曲线

先确定能力综合值 `S` 的口径，再套用数值目录中的待标定曲线（单位沿用数值目录定义）：

| S 区间 | 计算式 |
| --- | --- |
| 30 ≤ S ≤ 45 | `3 + floor((S-30)/8)` |
| 46 ≤ S ≤ 69 | `5 + floor((S-46)/5)` |
| 70 ≤ S ≤ 84 | `10 + floor((S-70)/2)` |
| 85 ≤ S ≤ 100 | `18 + (S-85)` |

## 校验结果

12 张卡全部通过：JSON 可解析；`staff` 键集与 `docs/v4-contract-shape.json` 的 `state.staff[]` 完全一致；六能力键固定；能力/潜力在 0~100 且潜力不低于当前能力；潜力全部未揭示；薪资字段为 `null`；无重复 id。

校验通过只代表**结构正确**，不代表数值已标定，故 `contract_injection_ready` 仍为 `false`。

## 待确认

1. 能力综合值 `S` 的口径，以及按薪酬曲线计算出的 `weekly_salary` / `signing_fee`；补齐后 `contract_injection_ready` 才能改为 `true`。
2. `ordinary / generalist / specialist / uneven` 是否加入 V4 天赋枚举；裁决前保持原始提案。
3. 陆昭然「后期」职业的归属：映射既有职业还是新增职业。
4. 两条特性的效果与幅度，以及是否新增 `traits` 契约字段；潜力线索的展示入口（V4 UI 当前不渲染 `clues`）。
5. 六维候选值仍需以职业能力分布标定结果复核；在此之前不再回退或替换。
