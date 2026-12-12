---
title: 待接入事件提案：正向资金结算
kind: content-submission
status: reference
owner: content
updated: 2026-12-13
canonical_for: creator-event-pack-2-pending-income
supersedes: none
superseded_by: none
---

# 待接入事件提案：正向资金结算

本文件归档源文件中的两张收入事件。当前 `scripts/lib/event-schema.mjs` 明确拒绝正向 `funds` 效果；公司级事件也禁止正向加钱。因此两张卡不进入 `content/events/*.json`，不伪造为士气、质量或进度收益。

## 周边厂商看中吉祥物角色提前支付授权保证金
- 原始设计：玩偶厂商看中主角的歪脖子黑猫，提出先行立项授权费。
- 选项意图：补交三视图设定稿并即时收取授权金；或等正片口碑形成后再谈更高分成。
- 阻塞原因：当前事件效果不支持正向 `funds` 结算。
- 状态：`pending_runtime_income_effect`
- 金额：待经济规则定义，不在本次转化中臆造。

## 行业青年动画扶持基金意外评中本作
- 原始设计：此前递交的创意扶持申报通过公示，协会拟拨付无需偿还的创作补助。
- 选项意图：提交阶段报告领取全额补助；或仅领取基础宣传支持。
- 阻塞原因：当前事件效果不支持正向 `funds` 结算，公司级事件亦明确禁止正向加钱。
- 状态：`pending_runtime_income_effect`
- 金额：待经济规则定义，不在本次转化中臆造。
