---
title: "Issue #273 正式内容体系运行时接入审查（2026-12-06）"
kind: status
status: active
owner: content
updated: 2026-12-06
canonical_for: issue-273-runtime-content-integration-audit
supersedes: []
superseded_by: []
---

# #273 正式内容体系运行时接入审查（2026-12-06）

## 本次审查结论

#273 原描述把“正式内容卡”“通用内容卡”“AI 生成链”和“旧 Demo 临时生成”放在一起，但仓库中其实已经有多条不同业务通道。不能把它们合并成一个通用卡池，也不能把存在于 JSON/校验器中的模板误写成已经被 Runtime 消费。

本次先处理一个明确、能从现有规则唯一推导的缺口：**改编类固定企划卡没有进入四槽市场 Offer；市场运行时仍用题材和规模拼接临时标题。** 已经存在的原创员工提案通道保持不变。

## 正式内容通道盘点

| 资产 | 当前 Runtime 状态 | 本次处理 |
|---|---|---|
| 固定员工人物卡（content/staff） | 已由 staff catalog 打包；员工内容候选刷新消费 | 保留，不重复接入 |
| 固定事件卡（content/events） | 已由 event catalog 打包；事件系统按 scope/条件抽取 | 保留，不改事件机制 |
| 固定原创企划卡（source_type=original） | 已打包到 project catalog，进入 staff_proposal 员工原创提案槽 | 保留，与市场分轨 |
| 改编企划卡（manga/light_novel/game） | 原先只存在于 content/projects，未进入四槽市场目录 | 本次接入市场 Offer |
| 通用企划模板（project_templates.json） | 被市场 Oracle 和资产校验使用；本次用于约束 AI 内容卡的来源、题材、矩阵格与蓝图 | 增加模板来源校验和 provenance |
| 通用简历模板 | 有 JS 生成/验证逻辑；Runtime 正常招聘机制另有既定逻辑，人物卡候选也独立 | 本次不改 |
| 通用事件模板 | 供事件卡实例化/校验使用；Runtime 消费的是固定事件卡目录 | 本次不改 |
| 伙伴、外包供应商目录 | 已分别打包并由 Runtime 初始化名册消费 | 保留，不重复接入 |

## 本次落地范围

1. 将 project catalog 升级为 schema v2，保留原 `cards`（原创员工提案），新增独立 `market_cards`（改编市场企划）。
2. 市场卡只提供作品身份字段：卡 ID、标题、来源、题材、规模档位、简介和蓝图引用。运行时市场 Offer 仍由 DEC-PROD-006 / DEC-MARKET-003 计算工作量、预算、工期、定金、产能可达性、质量门槛和渠道潜力。
3. 市场卡按八个当前已注册矩阵格提供内容覆盖；随机选择使用独立的 `market_project_card` purpose 坐标，不挪动既有 Offer 数值随机坐标。
4. 开局四槽保持 M0 冻结的名称、题材、数量、顺序、来源类型、矩阵规格、金额、渠道与其它数值不变；正式改编卡仅用于后续市场生成/刷新。
5. 新增两个具体企划卡，分别由通用模板 `pt_ova_medium_a` 和 `pt_short_medium_a` 驱动。卡片通过 `content_generation.template_id` 与 revision 记录来源；构建前校验模板矩阵格、蓝图、source_pool 和 genre_pool。
6. 项目目录构建与内容验证要求八个市场矩阵格均有已注册改编卡。缺卡时构建失败，不再悄悄退回“genre_scale_week_index”式临时标题。
7. C++ Runtime 与 JS Market Oracle 使用相同的卡片排序、过滤条件和 seed/week/slot 独立随机坐标。

## AI 生成能力边界

当前仓库没有在线 LLM Provider、AI API 凭证管理、服务端生成端点或可在运行时调用的模型适配层。因此本次**没有伪造一个“游戏内 AI 已经接通”的结论**。

当前可落实且已建立的生产方式是：通用企划模板作为 AI 创作约束，AI 产出的具体企划卡以 JSON 固化，并通过 `content_generation` 记录模板来源；构建器对其进行结构、模板约束和蓝图校验，合格后打包给 Runtime。新增的两张卡是这一方式的首批样例，不代表游戏进程会在运行时调用模型。

如果项目确实要求玩家运行时触发 AI 生成具体企划卡，还需要单独确定模型服务/连接器、调用时机、失败处理、生成结果持久化和安全校验。这些不是当前 Runtime 可凭仓库现有代码完成的工作。

## 尚未擅自处理的边界

- M0 的 Offer 实体目前没有 `content_card_id`、logline、selling_points 或 production_challenges 字段。本次只写入已有 Offer 字段中的标题和题材，不扩展冻结存档/命令契约。完整企划介绍在内容卡资产中保留，但未进入当前 Offer UI/read model。
- #146 的 `market.proposal` 是独立于四槽 Market Offer、也独立于员工原创提案 `staff_proposal` 的外部提案通道。其生成方式仍为程序化样例。本次没有删除或改写它，避免把独立玩法误判成旧 Demo fallback。
- 通用简历、通用事件模板目前并不等于一个在线 AI 服务。不要因为模板文件存在，就将 Runtime 的招聘/事件流程描述为已在线调用 AI。
- 当前固定事件卡、员工卡、原创提案卡的已接入通道不应再被重复开发。

## 当前结论

本次改造先打通了“正式改编企划卡 → 市场 Offer 标题/题材”的一条真实 Runtime 链路，保留原原创提案通道和市场数值规则。#273 仍需要在 PR 验证后由 #274 独立验收；本报告不把未接入的在线 AI、完整卡片展示和 #146 外部提案改造标记为完成。

未运行 520 周正式模拟，未进行数值平衡调整。
