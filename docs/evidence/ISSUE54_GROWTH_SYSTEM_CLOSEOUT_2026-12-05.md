---
title: "议题 #54 成长参数体系收口证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue54-growth-system-closeout-2026-12-05
supersedes: []
superseded_by: []
---

# #54 成长参数体系收口证据（2026-12-05）

基线：`main@bdea2fe`。本轮只做 M7 前置体系修正，未启动 520 周模拟、未据模拟调参，未改变经验获取规则本身。

## 1. C-4：辅能力经验与统筹经验拆成独立常量（已完成）

- 原先 `kernel.cpp` 只有一个 `kSecondaryExperiencePermille = 280`，同时服务于「工作项辅能力次要经验」与「主责带有效协力的 coordination 经验」，一个常量承担两种语义，M7 无法分别标定。
- 现拆为：
  - `kSecondaryAbilityExperiencePermille = 280` → `kernel::experience_for_secondary()`，用于工作项声明 `secondary_ability` 时的次要经验（`runtime.cpp:7142`）。
  - `kCoordinationExperiencePermille = 280` → `kernel::experience_for_coordination()`，用于主责与有效协力同项产出时的 coordination 经验（`runtime.cpp:7152`）。
- 两者初值都沿用当前 280‰，只是为了避免本次修复改变现有行为；均标 `[M7_TEMP]`，分别交给 M7 标定。参数清单 §4 已同步登记两个独立常量及生效函数。
- 证据：原生用例 `V4StaffGrowth.SecondaryAbilityAndCoordinationExperienceAreSeparateParameters`（两函数均为 2 个内部经验单位）。

## 2. 潜力生成主/非主随机子坐标拆开（已完成）

- 旧实现 `runtime.cpp:951` 主能力与非主能力潜力都取 `sub(9)`，且 `sub(9)` 同时是第 7 维能力自身的抽样坐标，两路分布不可分离。
- 现主能力用 `sub(11) % 31 + 10`，非主能力用 `sub(12) % 41`，仍为稳定坐标（seed/week/purpose/index 决定），不引入全局顺序依赖；招聘 Oracle `scripts/lib/recruit-oracle.mjs` 同步为 `subBelow(11,31)` / `subBelow(12,41)`，保持 C++/TS 同口径。
- 参数清单「潜力上限分布」已登记坐标与取模范围。
- 证据：纯 TS 用例 `候选潜力主/非主使用独立稳定子坐标 k=11 / k=12（#54）`（`scripts/recruit.test.mjs` 23/23 通过）；招聘流程仍由 WASM 契约用例在 CI 覆盖，本机无 Emscripten 不做逐位对拍宣称。

## 3. C-5：老搭档默契逐对规则（确认缺口，需 zm 裁决后另 PR）

- 权威规则 `docs/decisions/DECISION_LOG.md:694`：立项配班只检查监督、脚本主责、作画主责三人；其中至少两人曾共同成功交付 A 级以上作品；同一对搭档历史不重复叠加；受 50% 总磨合减免上限约束。
- 当前实现 `runtime.cpp:6702-6717` 的 `shared_deliveries_for()`：取本周全体 assigned 员工，任意 Archive 作品中同现 ≥2 人即记 1 次，不检查三项关键角色、不看 A/S 评级、不按「对」去重，同一对合作多部会重复累加；`kernel::synergy_permille()` 按次数 +50‰、封顶 200‰，`handover_loss = 250‰ × (1000 − 默契) / 1000`。
- 这属于规则语义差异而非取值差异：按权威规则改成逐对后会改变玩家可观察的接手磨合减免幅度（最多 3 对 = 150‰，低于现行可达 200‰），并牵涉「脚本主责/作画主责」在当前工作项映射中的判定口径。按四类授权第 4 类，未擅自改写规则，登记为需裁决项。
- 本轮没有把旧实现写回文档冒充已实现；`docs/canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md` §9.3 与参数清单的 `[M7_TEMP]` 标记保持现状。

## 4. 未列为已实现参数（沿用 12-04 审查结论）

- 跨作品 1–2 部揭示计数、带新加速 135% 在 Runtime 无消费者，不作为已实现参数登记；本轮未新增相关字段或断言。

## 5. 验证与边界

- `npm run test:native`：162/162（新增 1 条常量拆分用例）。
- `node --test scripts/recruit.test.mjs`：23/23（新增 1 条潜力坐标用例）。
- `npm run check:docs`：通过。
- 未运行 `test:v4`（本机无 Emscripten，WASM 用例由 CI 覆盖）；未运行任何 520 周模拟；未改变经验获取规则、成长阈值或存档契约。
