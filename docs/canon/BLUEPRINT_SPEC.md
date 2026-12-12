---
title: "制作蓝图规范（Blueprint Spec）"
kind: canon
status: active
owner: project
updated: 2026-12-11
canonical_for: doc-canon-blueprint-spec
supersedes: []
superseded_by: []
---

# 制作蓝图规范（Blueprint Spec）

> 状态：v0.5 内容契约与运行时样例；`docs/blueprints/` 当前有 20 份蓝图文件：9 个普通市场矩阵格、9 个对应高规格变体，以及剧场版 2 份 pending 文件，见 [`blueprints/`](../blueprints/)
> 上位文档：[领域架构设计](DOMAIN_ARCHITECTURE.md) §7.3；权威玩法：[DECISION_LOG](../decisions/DECISION_LOG.md) DEC-PROD-001/002/003/006
> 校验命令：`npm run validate:blueprint`
> **员工字段迁移状态（2026-12-02）：** 本文 v0.5 样例中的单一 `ability` 字段是当前旧蓝图/运行时形状；新目标规则要求 `ability` 表示主能力，并新增 `secondary_ability` 表示辅助能力（见 DEC-STAFF-011、M0 §14.20）。蓝图 Schema、样例与校验器尚未完成迁移前，现有样例只作为旧运行时验收 fixture，不得把它当成七维主辅映射已实现的证明。
>
> 公共制作 + 单集 + 跨容器依赖 + 交付门槛是制作结构的核心。蓝图必须能被实例化、依赖无环、门槛可达、粒度可读；字段清单本身不能替代这些可检查证据。

---

## 1. 蓝图是什么，不是什么

| 是 | 不是 |
| --- | --- |
| 一部作品的工作项模板：公共制作项 + 单集项 + 依赖 + 门槛 | 一部具体作品的状态（状态在 Project 里，立项时实例化） |
| 内容配置，可按规模/题材制作多份 | 平衡表（结构校验不证明经济与工期平衡） |
| 立项时展开为 N 个单集的依据 | 运行时可变对象（实例化后冻结，改蓝图不影响在制项目） |

一份蓝图只描述**一部作品**。公司可以同时持有多个项目，每个项目用自己的蓝图实例。

---

## 2. 结构

```json
{
  "schema_version": 1,
  "id": "tv_standard",
  "name": "常规 TV 季番（10 集）",
  "scale": "tv",
  "episode_count": 10,
  "work_unit": "centi_staff_week",
  "common": [],
  "episode": []
}
```

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `schema_version` | 必须为 `1` | 结构变更时升版，不与存档版本混用 |
| `id` | 小写 snake_case，全局唯一 | 企划通过 `blueprint_id` 引用 |
| `scale` | `ova` / `short` / `tv` / `movie` | 与企划规模一致；不一致直接拒绝 |
| `episode_count` | 正整数；必须等于所属 DEC-PROD-006 矩阵格集数（OVA 1/2/3、短篇 4/6/8、TV 10/12） | `start_work` 以企划 `episode_count == 蓝图 episode_count` 为硬门，矩阵格与蓝图必须同值 |
| `work_unit` | 固定 `centi_staff_week` | 冻结枚举名；当前 v0.5 runtime 按 **1 人周 = 70 工作点** 换算，不按枚举名字面作 1/100 换算 |
| `common[]` | 非空 | 项目级公共制作，无阶段，全部不可外包 |
| `episode[]` | 非空，六阶段全覆盖 | 单集模板，实例化时复制 N 份 |

### 2.1 工作项字段

| 字段 | 适用 | 约束 |
| --- | --- | --- |
| `key` | 全部 | 小写 snake_case，同容器内唯一；实例化后变成 `ep01.script` 这类 id |
| `name` | 全部 | 展示文案 |
| `stage` | 仅单集项 | 必须是六阶段键之一 |
| `ability` | 全部 | 驱动该工作项的专业能力（六项之一） |
| `work_total` | 全部 | 正整数，单位见 `work_unit` |
| `deliver_at` | 全部 | 1–1000，最低交付门槛占 `work_total` 的千分比 |
| `deps` | 全部 | 依赖 key 数组；跨容器写 `common:<key>` |
| `is_gate` | 仅单集项 | 是否为作品交付门槛项；至少一个，且建议 `deliver_at=1000` |
| `outsourceable` | 全部，必填布尔 | 公共制作与 gate 必须为 false；只有 episode 非 gate 项可外包 |
| `quality_weight_permille` | 全部，必填整数 | 全片质量权重，0–1000‰；`Σcommon + Σepisode = 1000‰`，且每个单集的权重和必须相同（DEC-STAFF-008） |
| `core_aesthetic` | 全部，必填布尔 | 是否为核心审美工序；只有 true 且 `S_sup>70、Q_item>70` 才获得核心审美奖励（DEC-STAFF-008） |

`WorkItem.outsourceable` 在实例化时写入 Project，并随存档序列化；不能用阶段名或 gate 状态在运行时临时替代该字段。

`WorkItem.quality_weight_permille` 决定这个工作项在"作品分"里占多大权重：公共层与单集层各自归一后再按层权重合成（v0.5 为公共 200‰ / 单集 800‰），所以单集数量变化不需要重写权重。实例化写入 Project 并随存档序列化，运行时不按阶段名硬编码权重。

### 2.2 阶段键（顺序固定）

```text
content_design → storyboard_key_animation → animation
→ art_visual → photography_editing → sound_delivery
```

阶段顺序只用于**分派排序的兜底优先级**与 UI 分组，**不是门禁**。真正的先后关系全部由 `deps` 表达。

---

## 3. 依赖与门槛的语义

```text
delivered(item)  ⇔  work_done × 1000 >= deliver_at × work_total
unlocked(item)   ⇔  ∀ dep ∈ deps: delivered(dep)
```

- **门槛解锁，完成不解锁**：A 达到 `deliver_at` 就解锁 B；A 仍可继续做到 100% 只提质量。
- **跨容器**：公共项是单集项的上游（`common:character_design` → `layout`），不需要额外的“公共阶段”。
- **跨单集不允许**：TV 的多集并行靠“每集独立成链”实现，不把第 2 集挂到第 1 集后面。
- **门槛项**：作品可交付 = 全部 `is_gate` 项 `delivered`。强制交付时用 `gate_completion_permille` 计算扣罚与评价修正。
- **外包边界**：只有 `outsourceable=true` 的 episode 非 gate 项可接受外包合同；公共制作与最终母版把关留在社内。

---

## 4. 校验器检查什么

`npm run validate:blueprint`（`scripts/validate-all-blueprints.mjs`）逐份校验 `docs/blueprints/` 下全部蓝图；构建蓝图目录时也会逐份调用同一校验器。

| 类别 | 检查 | 级别 |
| --- | --- | --- |
| 结构 | 必填字段、类型、取值范围、key 格式与唯一性 | 错误 |
| 单位 | `work_unit` 必须声明 | 错误 |
| 外包 | `outsourceable` 必填且为布尔；公共项与 gate 不可外包 | 错误 |
| DEC-PROD-006 矩阵格锚点 | 九格的集数、公共制作、单集总量、核心 580/480、总工作量与不可外包总量 | 错误 |
| v0.5 TV-小 `tv_standard` | 10 集、公共 4,800、单集 2,100、核心 580、可外包 1,520 | 错误 |
| v0.5 TV-中 `tv_medium` | 12 集，工作量与核心/可外包拆分同上 | 错误 |
| #182 高规格变体（9 份） | 集数/主辅映射、依赖与六阶段结构不变；核心审美 ×1.4、其他 ×1.1；一原与背景内制；核心审美权重上浮；总工作量不超过普通方案 40%；公共/单集质量权重仍 200/800 | 错误 |
| 阶段 | 六阶段必须全部有工作项 | 错误 |
| 门槛 | 至少一个 `is_gate`；门槛项 `deliver_at≠1000` 给警告 | 错误 / 警告 |
| 依赖 | key 可解析、不自指、不重复、公共项不得依赖单集项 | 错误 |
| 图 | 公共图与单集图分别检测环 | 错误 |
| 可达性 | 每个工作项都在某条通往门槛项的链上；公共项必须被引用 | 警告 |
| 量级 | 单集工作量在 1–30 人周之外、公共制作占比 > 30% | 警告 |

校验器**不判定平衡**。它只回答“这份蓝图能不能被安全实例化和推进”，以及当前 `tv_standard` 是否符合 v0.5 硬锚点。

---

## 5. 当前样例读数（`tv_standard`，10 集）

```text
单集工作项      13 个   2,100 点（30.00 人周）
  不可外包       6 个     580 点
  可外包         7 个   1,520 点
公共制作项       5 个   4,800 点（68.57 人周），全部不可外包
实例化后       135 个  25,800 点（368.57 人周）
公共制作占比            18.6%
单集关键路径          1,754 点（25.06 人周）
```

阶段分布：内容设计 2 项 / 分镜与原画 2 项 / 动画 2 项 / 美术与视觉 2 项 / 摄影与剪辑 2 项 / 声音交付 3 项。

工序归属按 [STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02](STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) §3 的主辅映射基线对齐（#182）：上色归入动画阶段（主能力 `animation`、协力 `original_art`），色彩指定从上色拆出 20% 独立成项并归入美术视觉阶段（主能力 `original_art`、协力 `coordination`、核心审美工序），剪辑归入摄影与剪辑阶段，音控与试片归入声音交付阶段并依赖剪辑与公共音乐。主辅能力字段同样按 §3 收口：完成母版（`delivery_master`）辅能力由 `sound` 改为 `photography`，音控与试片（`sound_mix`）辅能力由 `coordination` 改为 `direction`。拆分只在工作项内部进行：单集总量 2,100、不可外包 580、可外包 1,520 与单集质量权重 800‰ 全部不变；色彩指定保持可外包，以免抬高 DEC-PROD-006 的不可外包总量锚点。依赖关系（而非阶段编号）决定推进顺序：`color_design → coloring → composite`，
`coloring` 的显示名同步收窄为「上色外包」，因为色彩指定已独立成项；`sound_mix`、`sound_control` 的既有名称与 §3 一致，保持不变。且 `composite` 同时依赖 `background`。

公共制作包含系列构成 1,500、角色设计 1,000、美术设定 500、片头片尾 900、音乐 900 点。单集核心 580 点覆盖脚本、演出、分镜 Layout、摄影合成、音控试片与最终母版把关；可外包 1,520 点覆盖原画、二原与中割、背景、色彩指定、上色、剪辑与声音控制。

`tv_medium` 使用相同工序与单集拆分，实例化为 **161 个工作项 / 30,000 点**，其中不可外包 11,760、可外包 18,240；公共层与单集层仍分别按 200‰/800‰ 归一，不因集数放大单集权重。其市场基线为制作费 200,000,000、定金 20,000,000、52 周、Q_min 62。
`tv_large` 沿用相同工作项结构，实例化为 **213 个工作项 / 38,400 点**，其中不可外包 14,080、可外包 24,320；市场基线为制作费 269,000,000、定金 32,280,000、64 周、Q_min 70。高规格 `tv_large_high_spec` 按 DEC-PROD-007 派生为 48,060 点，其中不可外包 30,252；企划预算 ×1.30、Q_min +5，均仍为 `[M7_TEMP]`。

---

## 6. 必须用这套结构证明什么

| 待证明 | 怎么证 |
| --- | --- |
| 蓝图能实例化为合法项目 | 用样例跑 `start_work`，校验器 + 状态校验双通过 |
| 依赖与门槛语义正确 | 手算：把某集推到 `deliver_at`，确认误报/漏报为零；下游解锁、上游仍可继续 |
| 跨容器依赖成立 | 公共项未达标时，依赖它的单集项不可开工 |
| 门槛与交付一致 | 门槛全集达标后 `deliver_work` 通过；缺一项则拒绝 |
| 外包边界成立 | 公共项与 gate 即使被标记可外包也拒绝；合法 episode 项按合同推进 |
| 粒度可读 | 用 12 项/集跑一集，检查周回执是否还能读懂 |
| 数量可控 | 10/12 集实例化后的状态体积与单次推进耗时 |

**当前样例的定位**：`tv_standard`、`tv_medium` 与 `tv_large` 分别覆盖 10/12/16 集；三者沿用相同工作项结构与单集核心/可外包拆分，均作为当前矩阵锚点，经济、产能与最终平衡仍由对应模拟和人工试玩验证。

---

## 7. 待定与边界

- 不同规模是否共用同一份阶段模板：当前 `movie`/`ova` 复用 episode 模板、`episode_count=1`，暂不为剧场版单独设计公共制作结构。
- 是否需要“未开工单集”的懒实例化：当前全量实例化，`tv_standard` 为 125 项、`tv_medium` 为 149 项。
- 非 TV 蓝图（OVA-小/中/大、短篇-小/中/大）由 `scripts/derive-scale-blueprints.mjs` 从 `tv_standard` 按 DEC-PROD-006 矩阵总量派生：矩阵只冻结集数与总量，**工作项级拆分是 `[ASSUMPTION]` 候选结构**，按公共项质量权重比例和单集核心/可外包分组用最大余数法分配，可复现再生成（`--check` 比对磁盘）。不得把它当成内容侧已确认的工序拆分。
- TV-大普通蓝图 `tv_large` 已于 2026-12-11 注册为第九个市场格；高规格 `tv_large_high_spec` 按 DEC-PROD-007 派生并注册。剧场版 `movie_standard` / `movie_high_spec` 仍按「独立建模、不折算集数」保留待重设计状态；矩阵 baseline 的 `non_outsourceable_total=公共` 与 gate 必选约束冲突，当前两份蓝图仍标 `blueprint_status=pending`，不进入随机候选池。市场随机候选池现为 9 格，剧场版三格仍未开放。
- `derive-remaining-blueprints.mjs` 的剧场版两档 `core` 由 0 改为内容侧已定稿的内制组总量（`movie_standard` 1,243 / `movie_high_spec` 2,320，#182 工序重映射批次）：`core: 0` 会把脚本/演出/Layout/摄影合成/音控/母版六项清零并被校验器拒绝，此前磁盘上的两份文件与脚本输出不一致。改动后单集总量、公共总量与内制组总量与定稿一致，`--check` 可逐字节复现，消除了这条既有漂移；工作项级分配仍属 `[ASSUMPTION]` 候选结构。
- 工作项命名与数量是内容工作，需与企划样本对齐。
- 蓝图不承载美术/文案资源，只承载生产结构。
- DEC-PROD-007 高规格变体现覆盖 9 个已注册市场矩阵格（OVA/短篇各三档、TV 小/中）。蓝图只承载工作量、外包边界与质量画像；企划侧制作费 ×1.30、`Q_min` +5、渠道收入潜力 ×1.15 和 15% 候选出现率均为 `[M7_TEMP]`，由市场生成层应用，仍待 M7 标定。
