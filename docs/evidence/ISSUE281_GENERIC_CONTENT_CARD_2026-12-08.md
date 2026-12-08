---
title: "议题 #281 通用随机内容卡首版落地（2026-12-08）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-08
canonical_for: issue281-generic-content-card-2026-12-08
supersedes: []
superseded_by: []
---

# 议题 #281 通用随机内容卡首版落地（2026-12-08）

> 本批只落地**通用卡的声明式规则、程序化实例生成、独立随机流与定向校验**，不改 Runtime 命令/状态契约，
> 不改固定卡目录、冻结开局市场或 M0 随机坐标，也不把生成实例直接注入业务内容池。
> 按 #281「按业务入口逐步接入」的边界，运行时入池需单独确定入口并评估对 M7 既有结果的影响。

## 0. 一句话结论

新增 `scripts/lib/generic-content.mjs` 与 `content/generic/project_cards.json`：通用卡用「固定值 / 候选集合 /
范围随机 / 条件依赖 / 推导字段」五类声明式规则描述一类内容，程序按独立随机坐标 `(seed, week, index,
stream=misc, purpose=hashText('generic_content'))` 生成具体实例，先经自身完整性校验，再经现有
`project-content.mjs` 正式加载器校验；空池、约束冲突、重复 id 均显式失败，不静默回退。
7 条定向测试已接入 `content assets validation` 门禁，12/12 通过。

## 1. 与既有内容形态的区分

| 形态 | 路径 | 职责 |
|---|---|---|
| 固定内容卡 | `content/projects/*.json` | 作品身份已确定，按来源分轨进入 Runtime 提案/市场目录 |
| 通用企划模板 | `content/templates/project_templates.json` | 只给基准值、扰动边界与来源/题材池，用于市场数值生成与固定卡校验 |
| **通用随机内容卡** | `content/generic/project_cards.json` | 声明一类内容的生成边界与字段依赖，程序化产出具体实例 |
| 通用事件/简历模板 | `content/templates/{event,resume}_templates.json` | 分别是事件卡与招聘候选的模板化生成，不承载企划身份 |

## 2. 规则表达

- `fixed`：字段固定值（如 `source_type='original'`）。
- `candidates`：候选集合，按独立坐标取模选择。
- `ranges`：`[min,max]` 闭区间整数随机（本批用于 `target_quality`）。
- `depends`：条件依赖，先决字段先抽，依赖字段的候选池**在抽取前**按 `allow` 收窄；池空直接失败。
- `blueprint_specs` + `derive.spec_from`：蓝图 id 推导 `scale`/`tier`/`episode_count`，避免另立一套规模口径。
- `derive.name` / `derive.logline`：由命名字段拼接成作品身份文案，不含模板外的创作假设。

## 3. 随机流隔离

```text
stream = Stream.misc (8)
purpose = hashText('generic_content')
index  = instance_index * 64 + field_slot
```

字段槽位固定绑定，增删字段不会挤占其他字段坐标；与 `offer_gen`、`market_project_card`、`staff_proposal`、
`heat`、`event_template` 等既有 purpose 同名不同值，测试断言既有市场坐标不因通用卡生成而改变。

## 4. 校验与失败处理

1. `validateCard`：卡本身的 schema、字段集合、依赖规则、蓝图规格完整性。
2. `instantiate`：候选池空 / 依赖收窄后池空 / 坐标非法 / 推导缺字段均抛 `GenericCardError`，带稳定错误码。
3. `validateInstance`：实例必需字段、生成来源、整数与取值范围。
4. `generateBatch`：逐项校验 + id 去重，任何失败整批拒绝。
5. 测试把生成实例映射为正式企划卡，写入临时目录后交 `loadOriginalProjectCards` /
   `loadMarketProjectCards` 校验，确认实例本身零问题（市场加载器的 8 格目录覆盖提示与实例无关）。

## 5. 验证

- `npm run test:content-assets`：12/12 通过（含本批 7 条）。
- `npm run validate:content-assets`、`npm run check:docs`、`npm run typecheck`：通过。
- CI：`content assets validation` 的 push/PR 路径已加入 `content/generic/**`、
  `scripts/lib/generic-content.mjs`、`scripts/generic-content.test.mjs`。

## 6. 未做与边界

- 未把生成实例注入 Runtime 业务内容池：这会改变固定 seed 下的提案/市场卡序列，影响刚完成的 M7 正式结果，
  属需裁决的行为变更。待负责人确定先开放哪个入口（原创提案 / 市场改编 / 事件 / 招聘）。
- 未加入在线 AI 调用：本批是纯程序化生成，不依赖模型服务。
- 未调整内容丰富度、抽取概率、预算/工期经济平衡：`target_quality` 只是实例字段，经济数值仍由 Runtime 矩阵计算。
- 未改 Runtime C++/WASM、命令签名、存档结构或冻结开局市场。
