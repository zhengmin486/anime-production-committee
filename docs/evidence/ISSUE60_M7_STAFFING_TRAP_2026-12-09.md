---
title: "议题 #60 M7 正式结果的输入侧归因：编制负载与首作扩建死锁（2026-12-09）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-09
canonical_for: issue60-m7-staffing-trap-2026-12-09
supersedes: []
superseded_by: []
---

# 议题 #60 M7 正式结果的输入侧归因（2026-12-09）

> 归因对象：正式运行 `47938641219`（源提交 `d269826`、基线 `8f5e1d0`）的 12 份工件。
> 核对基线：main `fbc65786`（PR #312 已合并）。**#312 已修掉本文 §1.1 的大部分问题**，本文保留完整归因，
> 因为那 12 组数字仍在被当作「声望曲线不可达」的证据引用。
> 本文只做**只读归因**：不改 `M7_TEMP` 参数、不改路线/seed/预登记区间、不改 Runtime 契约、不重跑正式模拟。

## 0. 一句话结论

那 12 组终局声望为 0，**主因不在数值平衡，而是当时的场景输入把 4 人编制按 136%–176% 的负载排产**：
契约模式下排序键恒为 0，场景实际按 offer id 顺序接下最重的 TV-小；两个以上项目并行后每个项目都赶不上档期，
到期强制交付又拿不到免费 Lv.1（该边界在 DEC-COMPANY-004 里仍是「待裁决假设」），
编制永久停在 4 人。**这批结果不能作为声望曲线或质量基准的数值证据。**

## 0.1 与 PR #312 的关系

`fbc65786`（#312）已做三件事，方向与本文 §4 的第 1、2 条一致：

- `activeLimit = facility_expansion_level === 0 ? 1 : variant.concurrency`：**Lv.0 只允许一开**，先把首作正常交付、拿到 Lv.1 再按路线并行；
- `in_house_triple` 在 Lv.0 按 `openingWorkload`（OVA-小 2,700 → TV-标准 25,800）接最轻档期；
- 弹性工位按 `temporaryStaffCapacity(声望)` 封顶，不再按 `temp_seats_target` 硬冲容量。

仍未覆盖的：`asset_light_dual` 与 `steady_normal` 在 Lv.0 仍走 `commitment → offer.id`，
会先接 `offer_01`（TV-小，每周 203.8 点 ≈ 216 点产能的 94%），余量只有 6%；
以及 §1.3 的扩建死锁边界本身还没有裁决。

## 1. 三个可直接复核的事实（以运行提交 `8f5e1d0` 为准）

### 1.1 场景按 id 顺序接单，不按负载

`scripts/lib/m7-scenarios.mjs` 的 `pickOffer` 排序键是 `commitment → offer.id`：

```js
pool.sort((a, b) => a.commitment - b.commitment || a.offer.id.localeCompare(b.offer.id))
```

`commitmentFor` 只对 `committee` 模式返回预算，`contract` 模式恒为 0（第 310–314 行）。
因此 `multi_project/*` 与 `steady_normal/*`（`mode_preference: ['contract']`）的候选**全部并列 0**，
实际排序完全由 id 决定。开局四槽中 `offer_03` 只允许 committee，被过滤；剩下 `offer_01 / 02 / 04` 按 id 升序被依次接走。
（#312 已给三开加 `openingWorkload` 前置键，并给 Lv.0 加了单开上限；`asset_light_dual` 与 `steady_normal` 未改。）

### 1.2 开局四槽的核心负载

`non_outsourceable_total` 是「必须自己做完」的量，除以工期就是每周必须交出的核心工作量
（数字取自 `content/templates/project_templates.json` 的 registered baseline，与 `ScaleSpec` 一致）：

| 槽位 | 规格 | 集数 | 不可外包 | 工期 | 每周核心 | 占 216 点/周 |
|---|---|---:|---:|---:|---:|---:|
| offer_01 星海邮差 | TV-小 | 10 | 10,600 | 52 | 203.8 | **94%** |
| offer_02 雨夜食堂 | OVA-大 | 3 | 2,740 | 30 | 91.3 | 42% |
| offer_03 机甲夏令营 | OVA-小 | 1 | 1,180 | 14 | 84.3 | 39% |
| offer_04 无声的告白 | 短篇-小 | 4 | 3,920 | 46 | 85.2 | 39% |

216 点/周不是新规则，是 `ISSUE63_A_PACING_REBASELINE_2026-12-05.md` 的实测折算：
十集 TV-standard 用「4 核心 + 1 弹性工位」在 week 49 交出 10,599 点核心工作量，`10,599 / 49 ≈ 216`。

按运行当时登记的并行度相加：

| 路线 / 变体 | 并行度 | 实际接下的槽（按 §1.1 的排序） | 每周核心需求 | 相对 216 |
|---|---:|---|---:|---:|
| quality_single/single | 1 | offer_03（committee 承诺最低 = 预算 28M） | 84 | 39% |
| multi_project/asset_light_dual | 2 | offer_01 + offer_02 | 295 | **137%** |
| steady_normal/steady | 2 | offer_01 + offer_02 | 295 | **137%** |
| multi_project/in_house_triple | 3 | offer_01 + offer_02 + offer_04 | 380 | **176%** |

**三条多开/稳健路线从第一周起就在做一件产能上不可能完成的事**；只有单开路线因为 committee 排序键
恰好把它带到最轻的 OVA-小，才落在 39% 的可完成区间。

### 1.3 强制交付拿不到免费 Lv.1，编制永久停在 4 人

`M0_CONTRACT_FREEZE.md` §14.9 与 `DECISION_LOG.md` DEC-COMPANY-004 写的是**待裁决假设**：
「仅在直接 `deliver_work` 成功完成正常交付且 `forced=false` 时免费赠送 Lv.1；强制交付、中止、关闭路径均不触发」
（实现见 `runtime.cpp` 交付分支，唯一写入点 `facility_expansion_level = 1`）。
而到期强制交付走的是 `advance_week` 内的 `settle_project(..., "deadline", forced)`，不经过该分支。

于是：**首作一旦被强制交付，`upgrade_facility_expansion` 也会因 `previous_level == 0` 拒绝，
公司没有任何付费扩编手段，4 人编制被永久锁死。** 唯一的出路是「用这 4 人再正常交一部」——
而这 4 人正是刚刚赶不上档期的那 4 人。

## 2. 与 12 组工件的一致性

| 观测（12 组工件） | 与 §1 的对应 |
|---|---|
| `salaried_staff_peak = 4`（10/12 组） | Lv.1 从未发放，编制停在上限 4 |
| `facility_upgrades = 0`（12/12 组） | 同上：`previous_level == 0` 时扩建命令直接 INVALID_PHASE |
| `in_house_triple` 的 `hire_core:CAPACITY_EXCEEDED` 331–518 次/520 周 | 每周都想补第 3 名监督，每周都被 4 人上限挡回 |
| `temp_rejections: CAPACITY_EXCEEDED` 396–497 次 | 弹性工位在 T0 只有 1 个，场景却按 2–3 个目标补员 |
| 多开/稳健路线 `forced_deliveries / delivered` ≈ 34/34、40/41、47/47 | 并行负载 137%–176% → 必然到期结算 |
| 单开路线 `forced 7–14 / delivered 28–30`，峰值声望 1,620–3,208 | 39% 负载可完成，只在接进重档企划时被迫交付 |
| 仅 2 组出现 `salaried_staff_peak = 5`（asset_light_dual/20261223、steady/20261253） | 这两组各有 1–3 部**正常**交付，触发 Lv.1 后才签得下第 5 人 |

即：**「12 组全塌」不是 12 个独立失败，而是同一条输入错误在三条路线上的三种表现。**

## 3. 这对 #60 的待裁决项意味着什么

原证据文档列的待裁决项中，第 2 项（质量塌到 D 应优先从排产/产能、企划工作量还是外包质量上限处理）
现在有了方向性答案：**先别动数值**。当时质量塌方是「人均产能被并行度摊薄 + 强制交付」的算术结果，
在外包质量上限、企划工作量这些杠杆之前，还有两个更靠前的输入错误（§1.1 的接单顺序、§1.3 的扩建死锁）。
在外包侧调参只会把 39% 的单开路线改坏，改不动 176% 的三开路线。

## 4. 建议与现状

1. **接单顺序按负载**（#312 已对三开落地）：`openingWorkload` 在 Lv.0 优先最轻档期。
   残留：`asset_light_dual` / `steady_normal` 在 Lv.0 仍会先接 TV-小（94% 负载、6% 余量），
   建议把同一前置键推广到这两条路线，避免首作被单个事件推过截止线。
2. **并行度受编制约束**（#312 已落地）：Lv.0 单开、Lv.1 起才按路线并行。
   残留 A：策略只在「没有空闲监督」时调 `hire_core`，从不补普通执行员工；Lv.1 即使有 8 个席位，
   双开仍只有 4 核心 + 1 弹性 ≈ 216 点/周，对 295 点/周的需求仍是 73%。
   残留 B：路线仍登记 `facility.target_level: 1`（8 人），三开需求约 380 点/周 ≈ 8.8 人，
   即使 Lv.1 满编也只剩不到 1 人的余量；若要验证「多开靠产量累计」，需要 Lv.2 或更高的登记目标。
3. **裁决 DEC-COMPANY-004 的触发边界**（C 级，未动）：现状是「首作强制交付 → 无法付费扩编」。
   三个选项：(a) 保持现状，作为难度惩罚但要写进玩家可见说明；(b) 首次交付无论是否强制都发 Lv.1；
   (c) 保留现状但给出其它解锁路径（例如付费 Lv.0→Lv.1）。**本文只提供证据，不预设选项。**
4. 在上述残留处理完、并由负责人授权后重跑 520 周；在那之前，
   `ISSUE60_M7_FORMAL_RUN_2026-12-07.md` 的声望结论只应读作「场景输入不可行」，不应读作「声望曲线过陡」。

## 5. 未做

- 未改任何数值、路线、seed、预登记区间、`M7_TEMP` 参数；未改 Runtime/WASM 契约。
- 未重跑正式模拟（须负责人授权），未用 12 周预演冒充正式结果。
- 未把 §1.2 的产能折算写成代码里的第二条平衡规则；它只是对 #63 A 实测值的除法。
- 未修改 `request_extension` 相关策略；「延期分层不可达」的结论沿用原证据文档，本文不重复论证。
