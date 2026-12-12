---
title: "议题 #281 通用随机内容卡 Runtime 接入证据（2026-12-13）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-13
canonical_for: issue281-generic-content-runtime-2026-12-13
supersedes: []
superseded_by: []
---

# #281 通用随机内容卡 Runtime 接入证据

日期：2026-12-13  
分支：`feat/281-generic-content-runtime`  
基线：`main@ee829a010d7a82aa8c7ab132ed1392edd3c4de5e`

## 本轮完成内容

#281 的前置生成器（PR #311）已经提供声明式通用卡规则、实例生成、独立随机流与基础校验。本轮将规则真正接入两个正式项目内容入口：

1. **员工原创提案**
   - 固定原创企划卡与通用卡生成的原创实例共同进入员工提案候选池。
   - 仍沿用现有员工提案槽、声望门槛、出现节奏、提案人抽取、采纳/修改/拒绝流程。
   - 不把改编卡混入原创提案。
   - 生成实例 ID 包含通用卡 ID、卡片 revision、seed、week、index，例如 `gpc_original_draft_r1_w2_i0_s<seed>`，现有 `staff_proposal.card_id` 可保存该来源标识。

2. **市场改编 Offer**
   - 固定市场企划卡继续保留；通用市场卡只在其声明蓝图对应的矩阵格内成为候选。
   - 对通用卡覆盖的矩阵格，使用独立 `misc/generic_content` 坐标进行固定卡/通用卡身份选择；通用卡命中时再按独立坐标选择具体实例。
   - 不改变 Offer 槽数量、矩阵规格、预算、工期、工作量、定金、产能过滤、Offer 生成机会或原有 `offer_gen` / `market_project_card` 随机坐标。
   - 开局四个固定市场 Offer 继续由既有开局配置提供，不被通用卡替换。

3. **来源隔离**
   - 事件和招聘继续使用各自独立内容目录与规则，不与企划卡混池。
   - 在线 AI 调用不属于本次 Runtime 生成器；本次仍为纯程序化生成，不依赖在线模型服务。
   - AI 创作辅助/发布流程仍由 #273 管理，不能把通用随机卡等同于 AI 生成内容。

## 随机与复现

- 通用字段槽位使用 `stream=misc`、`purpose=hash('generic_content')`、`index*64+slot`。
- 市场通用卡选择门控与多卡选择使用同一独立 purpose 的保留槽位，不占用 `offer_gen`、`market_project_card`、生产、质量或经济随机坐标。
- 员工原创提案的候选卡选择仍使用原有 `staff_proposal` 坐标；通用实例内容由独立 `generic_content` 坐标生成。
- 固定卡和通用卡规则在构建期一起嵌入 Runtime 目录；通用卡版本保留在实例 ID 中。员工提案直接保存实例 ID；市场 Offer 的生成来源可由存档 seed、Offer ID 中的 week/index、构建版本及通用卡 revision 重现。为遵守冻结的 M0 状态字段契约，本轮没有新增 Offer 持久化字段。

## 经济与 M7 影响

本轮没有修改经济公式或市场 Offer 生成率，但通用市场卡可能改变部分周更 Offer 的作品名称与题材。题材会参与既有热度/商业结算，因此**原有 M7 正式模拟结果不能自动视为接入后的新版本结果**。

按 #281 原有停止线，本轮不启动 520 周正式模拟，不根据未运行的模拟声称全局平衡通过。待本 PR 合并后，如需新的 M7 结论，应另行明确授权并以合并后的 main 作为模拟基线。

## 验证

新增/调整的定向验证：

- 通用卡实例 ID 包含 revision 与生成坐标。
- 固定卡与通用卡在市场内容池共存；通用实例满足对应矩阵格约束。
- C++ Runtime 员工原创提案与 JS Oracle 在确定性 seed/week 下的生成卡 ID、名称和蓝图一致。
- C++ Runtime 周更市场 Offer 与 JS Oracle 在相同 seed/week/index 下的名称和题材一致，并覆盖通用市场卡实际入池。
- 开局固定四槽保持原身份；市场 Offer 数量保持四槽。

本证据文件记录实现与验证范围；CI 结果以对应 PR 的实际 Actions 状态为准。
