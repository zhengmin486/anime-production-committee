---
title: "V4 模块耦合度与增量更新接入检查（2026-12-02）"
kind: review
status: reviewed
owner: project
updated: 2026-12-03
canonical_for: null
supersedes: []
superseded_by: []
---

# V4 模块耦合度与增量更新接入检查（2026-12-02）

> 对应议题：[#189](https://github.com/zhengmin486/anime-production-committee/issues/189)。本文只做盘点与评估，不修改代码、不调整规则或 M0 契约。
> 基线：`main`（2026-12-02，含 #190 七维员工模型与 #196 的 WorkItem 主辅字段）。
> 证据以当前源码、测试与现行文档为准，行号随 main 变化可能漂移。

## 1. 结论摘要

**当前架构不妨碍后续增量更新，不需要为本议题做结构重构。** 领域职责在应用层内是清晰的：Kernel 保持纯函数，Event 只写 `events`，现金只有 Runtime 经手 Finance 写入，Archive 只追加，周结算以整周快照回滚保证原子性。

发现的问题集中在**弱类型共享状态**和**双实现维护成本**，属于黄色（未来扩展成本偏高，暂不要求修改），没有红色（已影响当前正确性/交付/M7 准备）问题。

| 等级 | 数量 | 说明 |
| --- | --- | --- |
| 绿色 | 6 | Kernel 纯函数、Event 边界、Finance 唯一现金、Archive 只追加、周结算原子性、前端读模型适配 |
| 黄色 | 5 | GameState 的 6 个 `Json` 字段、前端规则双实现、命令样板、Partnership 效果直写、阶段编号漂移（文档/注释表达） |
| 红色 | 0 | 未发现影响当前正确性、交付或 M7 模拟准备的结构性问题 |

现有旧档迁移链是 #190 的既有兼容代码，按 DEC-STAFF-012「已有兼容代码保留，不要求专门删除；不新增、扩展或专门维护旧格式迁移」处理，不构成当前架构缺陷，不列入重构计划。

**建议**：保持现状；只为后续更新预留接入点（见 §6 的暂定评估），不提前拆模块、不预先冻结新字段。唯一建议的小修是阶段编号的文档/注释一致性（Y5），不阻塞当前主线。

## 2. 方法与证据来源

- 阅读 `packages/game-core/src/v4/runtime.cpp`（7218 行）、`kernel.cpp`（894 行）、`event.cpp`（743 行）、`model.cpp`（1037 行）与对应头文件。
- 统计状态字段读写位置、命令入口、`decode_state`/`validate`/`error_body` 使用次数。
- 对照 `docs/canon/DOMAIN_ARCHITECTURE.md`、`M0_CONTRACT_FREEZE.md`、`DATA_DICTIONARY_V4.md` 与 `docs/plans/POST_RELEASE_UPDATE_CANDIDATES_2026-12-02.md`。
- 对照前端 `apps/web/src/types/gameV4State.ts`（827 行）、`gameV4.ts`（855 行）、`services/saveGameV4.ts`（366 行）、`prototype/v4Adapter.ts`（256 行）。
- 未运行模拟器；结论不涉及经济平衡与数值。

## 3. 实际模块依赖图

```
                     ┌─────────────────────────────┐
                     │        runtime.cpp          │
                     │  25 个命令入口 + 应用层编排   │
                     └───┬───────┬───────┬─────────┘
         只读/写入状态    │       │       │ 纯函数调用
                         ▼       ▼       ▼
              ┌──────────┐ ┌──────────┐ ┌──────────┐
              │ model.hpp│ │ event.cpp│ │ kernel.cpp│
              │ GameState│ │ 触发/冻结 │ │ 产能/质量 │
              │ + 序列化  │ │ 只写events│ │ 纯计算    │
              └──────────┘ └──────────┘ └──────────┘
                         ▲
                         │ 读状态（不写）
              ┌──────────┴──────────┐
              │ 前端 services/types  │
              │ 命令适配 + 形状守卫  │
              └─────────────────────┘
```

实际调用方向：

- `runtime.cpp` → `kernel::*`：单向，Kernel 不反向依赖 Runtime、Finance 或 UI（`kernel.cpp` 仅 include `kernel.hpp`/model，无 `GameState` 引用）。
- `runtime.cpp` → `event::catalog/draw/inspect`：Event 产出触发与冻结快照，`runtime` 的 `apply_event_effects` 把效果翻译成 `kernel::apply_project_effect` / `kernel::apply_staff_effect` / Finance 流水。
- `event.cpp` 读取 `state.staff`（疲劳/士气）、`state.finance.balance`、`state.committees` 做触发条件判断，但**不写**这些字段；写入仅限 `state.events`。
- 前端 `services/gameV4.ts` 是命令薄适配；`types/gameV4State.ts` 做形状守卫；`prototype/v4Adapter.ts` 把 `GameState` 映射为 UI 读模型 `PrototypeData`。

## 4. 状态所有权核查

| 领域 | 权威字段 | 写入位置 | 结论 |
| --- | --- | --- | --- |
| Company | `company.week/status/reputation/facility_expansion_level` | `runtime.cpp`（initialize、周结算阶段 8、end_company、升级设施） | 绿色：周数与状态只有 Runtime 写 |
| Staff | `staff[]` | `runtime.cpp`（招聘、分配、周结算阶段 6、事件效果经 kernel） | 绿色：能力成长经 `kernel::reveal_next_potential`，疲劳/士气经 `kernel::apply_staff_effect` |
| Project | `works[]`（含 `WorkItem`） | `runtime.cpp`（instantiate、周结算阶段 5、外包结算、事件经 kernel） | 绿色：进度与质量只经 `kernel::add_work_points`/`adjust_quality`/`apply_project_effect` |
| Finance | `finance.balance/entries` | `runtime.cpp`（阶段 2/3/4/5.5/6、事件、交付、升级） | 绿色：`balance` 全部在 Runtime 内改写，Event/Kernel 不直接写 |
| Archive | `archive.works/series/company_result` | `runtime.cpp`（`settle_project` 4626-4639、`finalize_company` 7153） | 绿色：只追加；其余路径只读 |
| Event | `events.pending/per_work` | `event.cpp`（触发/冻结）与 `runtime.cpp`（查看/处理/倒计时） | 绿色：边界与 `event.hpp` 注释一致 |
| Market | `market`（Json） | `runtime.cpp`（initialize、周结算阶段 8、报价/锁定/提案） | 黄色：弱类型，无独立领域函数 |
| Vendor | `suppliers`/`contracts`（Json） | `runtime.cpp`（签约、周结算阶段 4、失败释放） | 黄色：弱类型，`sign_outsource_internal` 集中但字段靠约定 |
| Partnership | `partners`/`committees`（Json） | `runtime.cpp`（start_work、事件 relationship、settle_project） | 黄色：无领域函数，事件效果直接改 `relationship` 字段 |

## 5. 高耦合点清单

### Y1. `GameState` 的 6 个 `Json` 字段（黄色）

`model.hpp:319-335`：

```cpp
Json suppliers, contracts, partners, committees, market, archive;
```

形成原因：这 6 个领域在 M2/M4 快速接入时以 JSON 保真落地，避免为每个领域建强类型结构。

影响：
- `validate()` 需要为 Archive 写大量手写校验（约 68 处 `archive*` 检查，含 INV-22 的 team 快照）；扩展 Archive 字段要同时改 Runtime 校验、`docs/fixtures/v4-contract-shape.json` 与前端 `gameV4.ts`。
- `Market`/`Vendor`/`Partnership` 的字段访问依赖字符串键（如 `offer.value("contract_budget")`、`committee.at("members")`），拼写错误只能在运行时暴露。
- 前端 `gameV4.ts`（855 行）与 `gameV4State.ts`（827 行）重复实现 Archive/Company 的严格形状校验，与 C++ 校验并行维护。

判断：**当前正确性由 INV 与测试保证，不构成缺陷**；但新增 Archive 字段或市场字段时，改动会横跨 4 个位置（model/validate/fixture/前端），属于真实的接入成本。

### Y2. 前端规则双实现（黄色）

- `apps/web/src/types/gameV4State.ts` 的 `companyResultMatchesState` 重算 team 的 `average_ability`/`current_experience`/`maxed_dimensions`，与 C++ INV-22 的 Archive 重算逻辑同构。
- `gameV4.ts` 的 `isV4Archive`/`isV4CompanyResult` 校验评级、分账、渠道费对账。
- `saveGameV4.ts` 还保留旧六维→七维的 Staff/WorkItem/供应商迁移链（#190 遗留），与 DEC-STAFF-012 的"不维护旧档兼容"方向相反。

影响：改一条 Archive/Company 规则需要同步 C++、TS 类型、TS 校验与测试；漏改会导致"前端能读、Runtime 拒绝"或反之。

判断：前端守卫有明确价值（存档读取前快速失败、类型安全），不建议删除；但应在后续改动中把"规则常量"集中到单一来源（例如 shared fixtures），避免公式级复制。

### Y3. 命令样板重复（黄色）

25 个命令入口统一采用：

```cpp
const Json request = Json::parse(input);
GameState state = decode_state(request);
const auto input_errors = validate(state);
if (!input_errors.empty()) return ...;
... 守卫 ...
... 领域调用 ...
const auto errors = validate(state);
...
```

统计：`decode_state(request)` 28 次、`validate(state)` 54 次、`error_body(` 320 次。

影响：新增命令需要复制约 10 行样板，且容易漏掉"执行前校验"或"执行后校验"。不影响正确性（现有命令都有两次校验），但增加审阅负担。

判断：可抽取 `CommandGuard`/`run_command` 模板减少样板；属于重构收益，不是当前阻塞项。

### Y4. 事件 `relationship` 效果直写 Partnership（黄色）

`runtime.cpp:6859-6866` 直接遍历 `state.partners` 并改 `relationship`：

```cpp
auto partner = std::find_if(state.partners.begin(), state.partners.end(), ...);
(*partner)["relationship"] = std::clamp(partner->value("relationship", 50) + effect.value, 0, 100);
```

影响：事件效果对伙伴关系的写入绕过了 Partnership 领域函数（当前也没有该函数）。若未来增加"关系衰减/合作冷却/委员会关系"规则，需要在 Runtime 与事件效果两处分别实现。

判断：当前只有一处写入，规则简单，可保持；建议在 Partnership 出现第二条写入规则时再抽函数。

### Y5. 周结算阶段编号漂移（黄色，文档/注释表达）

以 `DEC-TIME-003` 的八阶段定义为编号基准：1 计划冻结与快照 → 2 刚性支出原子预检 → 3 刚性支出扣款与流水 → 4 项目生产推进与阶段切换 → 5 人员经验/疲劳/红灯 → 6 商业窗口/交付收入 → 7 延迟状态倒计时与到期 → 8 随机事件抽取与周数 +1。

`advance_week` 的**实际执行顺序**（本次按当前 `runtime.cpp` 逐段核对）为：

1. 阶段 1 计划冻结与快照（`runtime.cpp:5806`）
2. 阶段 2 刚性支出预检（`:5826`）
3. 阶段 3 刚性支出扣款（`:5895`）
4. 阶段 4 外包周交付（`:5927`，先于社内生产）
5. 阶段 5 项目生产推进与阶段切换（`:5959`）
6. 阶段 6 人员经验、疲劳与红灯（`:6098`）
7. 阶段 5.5 WorkPlan 自动外包（`:6147`，#147 插入步骤，合同下周开始交付）
8. 阶段 6 商业窗口、完成与交付收入（`:6265`）
9. 阶段 7 延迟状态倒计时与到期默认分支（`:6286`）
10. 阶段 7 下一周开场状态步（`:6345`，先于阶段 8 抽取）
11. 阶段 8 随机事件抽取与周数 +1（`:6357`）

即顺序为 **5(项目生产) → 6(人员) → 5.5(自动外包) → 6(商业) → 7(倒计时) → 7(开场) → 8(事件)**；此前版本把 5.5 误置于 6(人员) 之前，与代码实际不符，本次据源码更正。

编号歧义有两处：阶段 5.5 是 #147 后插入的子步骤，位于 DEC-TIME-003 阶段 5 与阶段 6 之间；"阶段 6"与"阶段 7"各出现两次（人员/商业、倒计时/开场），`fail_stage` 分别用 `6`（`:6282`）与 `7`（`:6303` 等）编号，字面相同但语义不同，会让"阶段 7 失败"之类的错误信息产生歧义。

判断：只影响可读性与排障，**不改变实际执行顺序与结算行为**。建议后续在注释与 `fail_stage` 文案中用稳定阶段名（如 `6a 人员` / `6b 商业`、`7a 倒计时` / `7b 开场`）去歧义，并标注 5.5 为插入子步骤。**这是本议题唯一建议的小修（文档/注释级）；本次补正只更正报告表述，不改代码。**

### Y6. 旧档迁移链的边界说明（不构成缺陷，已移除原清理建议）

`saveGameV4.ts` 的 `migrateSevenDimensionStaffState` 会把旧六维 Staff、旧 WorkItem ability、旧供应商 specialty 迁移为七维，并为缺失的 `release_after_week` 补 null。这是 #190 的既有兼容代码。

DEC-STAFF-012 的准确要求是：**已有兼容代码保留，不要求专门删除；不新增、扩展或专门维护旧格式迁移**。本次补正删除此前版本"登记为待清理候选、出现冲突时优先删除迁移链"的建议——该表述超出了决策本意。

判断：现有迁移代码是既有兼容实现，不构成当前架构缺陷，不列入重构计划；同时后续不新增或扩展旧格式迁移链。本议题不对其排期处理。

## 6. 六类后续更新接入评估（暂定评估，非裁决结论）

> **性质说明**：下表的接入点、难度与独立交付判断，仅为**当前代码基础上的初步估算**，不是已裁决的字段定义、接口契约、领域归属或实现方案。任何实际更新仍须按对应议题与现行规则（M0 契约、DECISION_LOG）另行裁决后实施；本表不构成授权，也不冻结任何字段或接口。

| 候选 | 接入点 | 受影响模块 | 兼容风险 | 独立交付 | 难度（暂定） |
| --- | --- | --- | --- | --- | --- |
| 1. 作品质量与风格特征 | `Quality`（`model.hpp:104`）、`kernel::aggregate_work`（`kernel.cpp:828`）、`settle_project` 的 `q_final`（`runtime.cpp:4107`） | model、kernel、runtime 结算、Archive、前端 `V4QualityDimensions`/展示 | 中：Archive 质量字段与既有作品需保持可读；新增维度会改变 `mean` 计算 | 是（新增可空维度 + 默认权重） | 中低 |
| 2. 工作投入、产出与缺陷风险 | `WorkItem`（`model.hpp:108`，已有 `work_total/work_done/polish_*`）、外包 rework（`runtime.cpp:3931-3951`）、`kernel::add_work_points`（431） | model、kernel、周结算阶段 4/5、质量公式、前端工作项展示 | 中：缺陷若进入 `Quality` 会改变评级；建议独立字段，不改现有六维 | 是（WorkItem 新字段 + 事件/返工复用） | 中 |
| 3. 员工短期状态与爆发性表现 | `Staff.fatigue/morale`（`model.hpp:94-95`）、`kernel::capacity_permille`（136）、`kernel::apply_staff_effect`（476） | staff、kernel 产能、周结算阶段 5/6、事件 | 低：现有疲劳/士气已是每周状态，倍率可作为临时修正 | 是（状态字段 + 产能修正） | 低 |
| 4. 更灵活的资金与资源投入 | `Finance`/`LedgerEntry`（`model.hpp:206-229`）、`V4_WORK_COST_CATEGORIES`（前端） | finance、runtime 结算、前端账本/项目页 | 中低：新增 category 要同步 C++ 校验、fixture、前端枚举 | 是（新增一次性/专项流水类型） | 中低 |
| 5. 员工主动提出研究与经营机会 | `market.proposal`/`custom_offer`（`runtime.cpp:6020/6125/6183`）是现有企划提案；员工提案需新持久状态或复用 `events.pending` | staff、event、finance、命令面、前端 | 中高：若复用 `market.proposal` 会混淆"企划提案"与"员工提案"；建议独立队列 | 是（独立提案结构 + 审批命令） | 中高 |
| 6. 分阶段呈现人员安排与操作要求 | `Project.episodes[].stages`、`WorkItem.is_gate/deps`（`model.hpp`）、前端 `V4Workbench` | 主要是前端；Runtime 已有阶段与依赖 | 低：不需要复制生产状态机 | 是（前端按阶段组织操作） | 低 |

暂定共同结论：六类在当前代码基础上都不需要改动状态所有权，也不需要新建领域模块；接入方式以"新增可空字段/独立队列 + 局部规则"为主。第 1、5 类若实施可能需同时改 Archive/前端，建议单独更新包交付。**以上均为估算，最终形态以各自专项裁决为准。**

## 7. 必须处理与可延后

### 当前建议处理（低成本、纯一致性）

1. **Y5 阶段编号漂移**：按 DEC-TIME-003 八阶段基准，在 `advance_week` 注释与 `fail_stage` 文案中使用稳定阶段名（6a 人员 / 6b 商业、7a 倒计时 / 7b 开场，并标注 5.5 为插入子步骤）。只改表达，不改变实际执行顺序与结算行为。

### 可延后（记录，不排期）

2. Y1 Json 字段强类型化：只在新领域扩展真正需要时做，不为此重写现有 6 个字段。
3. Y2 前端规则双实现：先把共享常量/公式收敛到单一来源，不删除前端守卫。
4. Y3 命令样板：在新增第 26 个命令前抽 `run_command` helper。
5. Y4 Partnership 写入：等出现第二条关系规则时再抽领域函数。
6. Y6 旧档迁移：**不列入重构计划**；按 DEC-STAFF-012 保留既有兼容代码，不新增/扩展/专门维护旧格式迁移。

### 不建议处理

- 不因 `runtime.cpp` 7218 行而拆分文件；当前文件内分区（命令入口/内部编排/校验）清晰，拆分的收益低于合并冲突与调用链变长的成本。
- 不把 `GameState` 集中本身判为缺陷；它是应用层组合根，符合"一个事实一个所有者"的现行实现。
- 不为六类候选预建空模块、空字段或空命令。

## 8. 文档与实现差异

| 文档表述 | 实际实现 | 归类 |
| --- | --- | --- |
| `DOMAIN_ARCHITECTURE.md` 描述 Company/Staff/Project/Vendor/Partnership/Market/Finance/Event/Archive 为独立领域模块（§3.1/§4） | 只有 `kernel`/`event` 是独立编译单元；其余领域在 `model.hpp`（结构）+ `runtime.cpp`（规则）中实现 | 文档过期：描述目标分层，未标注当前是应用层单文件编排 |
| §8.3 "跨领域读取统一经应用层组装的不可变快照" | 应用层直接持有 `GameState&` 并传递可变引用；只有周结算用 `const GameState snapshot` 回滚 | 表述过强：实际是"应用层独占写入、领域不互相调用"，不是不可变快照 |
| `event.hpp` 注释"Event 只写 GameState.events" | `event.cpp` 读 `staff`/`finance`/`committees` 做触发判断，写仅限 `events` | 一致（"只写"不等于"只读"） |
| `M0_CONTRACT_FREEZE.md` 25 个命令、INV-01..INV-31 | `runtime.hpp` 导出 25 个玩家命令 + 6 个内部/诊断入口 | 一致（内部入口不计入命令面） |
| `DATA_DICTIONARY_V4.md` 的 `WorkItem` 字段 | 与 `model.hpp:108-138` 一致（含 `secondary_ability`/`polish_*`） | 一致 |
| `POST_RELEASE_UPDATE_CANDIDATES` 六类候选 | 当前均有可用接入点（§6） | 一致，无提前实现 |

## 9. 总结

- **保持现状**：Kernel 纯函数、Event 只写事件、Finance 唯一现金、Archive 只追加、周结算快照回滚，这五条边界是当前架构的真实资产，不应为"模块整洁"破坏。
- **值得改善的接口**：GameState 的 6 个 Json 字段与前端双实现是未来扩展的主要成本；改善方式是"新增时收敛"，不是一次性重写。
- **不应处理**：`runtime.cpp` 体量、`GameState` 集中、统一周结算本身都不是缺陷；没有证据表明需要重构。
- **唯一建议尽快做的小修**：周结算阶段编号/错误信息去歧义（Y5），纯注释与文案级。

> 本报告不构成重构授权。任何代码改动需另开议题或明确授权；六类候选的字段、公式与玩法规则仍待各自专项裁决。
