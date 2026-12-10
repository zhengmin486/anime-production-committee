---
title: "数值平衡模拟平台（SEP）架构设计"
kind: plan
status: mixed
owner: project
updated: 2026-12-10
canonical_for: null
supersedes: []
superseded_by: []
---

# 数值平衡模拟平台（SEP）架构设计

> 范围：本文定义 SEP 的目标架构与验收基线，并记录实际实现状态。实现代码位于 `sim/`；本文不授权模拟器绕过 V4 Runtime、不修改 M0 命令契约，也不把平台验证结果直接视为平衡结论。
> 规则权威：[DECISION_LOG.md](../decisions/DECISION_LOG.md)、[M0_CONTRACT_FREEZE.md](../canon/M0_CONTRACT_FREEZE.md)；领域与状态契约见 [DOMAIN_ARCHITECTURE.md](../canon/DOMAIN_ARCHITECTURE.md) 与 [DATA_DICTIONARY_V4.md](../canon/DATA_DICTIONARY_V4.md)。
> 本文结论分三档：**可直接实现**（由现行权威唯一推出）、**实验性设计**（有多种合理做法，本文选定并说明理由，标记 `[SEP_TEMP]`）、**需裁决**（涉及契约/控制权/经济语义，见 §17）。
> 文中所有实测数字来自本地临时脚本（`.tmp/`，不入库），方法与复现命令见 §14.5。

---

## 0. 一句话结论

现有 M7 模拟器证明了「真实 v4 Runtime 可以用命令驱动出 12 周预演」，但没有证明「经营策略的长期结果可以被测量、比较和解释」。差距不在能否跑通，而在四件事：**决策空间太窄**（单一路线族 + 固定启发式）、**事件被当成开关**（恒取第一个选项、忽略查看/到期/升级生命周期）、**过程数据缺失**（只有终局指标与 6 个快照，没有实体命运）、**没有统计层**（单 seed、无区间、无效应量、无多重比较）。SEP 的设计因此不是"把 520 周跑起来"，而是把 Runtime 包装成一个**可复现、可审计、可统计的实验操作系统**。

---

## 1. 现状审计

### 1.1 现有资产与真实职责

| 资产 | 规模 | 实际职责 | 与真实 Runtime 的关系 |
| --- | --- | --- | --- |
| `packages/game-core/src/v4/runtime.cpp` | 9,258 行 | 命令入口、周结算八阶段、状态校验、序列化 | 就是 Runtime 本体 |
| `packages/game-core/src/v4/kernel.cpp` | 1,236 行 | 产能/质量/成本/招聘/市场规则 | 规则实现 |
| `packages/game-core/bindings/v4_bindings.cpp` | 52 行 | 导出 39 个 JSON 字符串函数 | 唯一可用接口面 |
| `scripts/lib/m7-scenarios.mjs` | 682 行 | 三条路线、命令白名单、指标口径、预登记区间、周策略 | 跑在上面的 JSON 接口 |
| `scripts/m7-scenarios.test.mjs` | 325 行 | 12 条 12 周预演、守卫、判定器用例 | 同上 |
| `scripts/v4-pressure.test.mjs` | 242 行 | 520 周双项目压力 + 不变量 + 存档重放 | 同上，但**注资 5 亿** |
| `scripts/economic_simulator.py` | 283 行 | 旧 520 周蒙特卡洛（自标 `HISTORICAL / NON-V4`） | **完全独立的重写模型**，与 v4 无关 |
| `scripts/lib/*-oracle.mjs` | 11 个模块 | 经济/质量/声望/市场/产能/招聘/供应商/伙伴/系列的纯函数参考实现 | 与 C++ 逐位对拍 |
| `scripts/build-v4.mjs` | 183 行 | em++ 打包 WASM（node / web 两种产物） | 决定吞吐 |

### 1.2 现有模拟器能回答与不能回答的问题

`scripts/lib/m7-scenarios.mjs` 的 `runScenario` 是当前唯一的"长期经营驱动"。它的能力边界很清晰：

- **周策略只有一层**：`planWeek` 里硬编码了"先处理事件 → 扩建 → 补监督 → 补临时工 → 开工 → 派工 → 外包 → 推进 → 交付"，路线差异只体现在 `concurrency`、`mode_preference`、`outsource.units_per_week`、`cash_reserve_weeks` 四个旋钮上。它回答的是"这条固定剧本能不能活"，不是"哪类经营判断更好"。
- **事件只取 `options[0]`**，且 `if (!result.error)` 静默吞掉失败。实测该系统会给出 `MODE_NOT_ALLOWED`（原文："供应商外包载荷缺失或延期尚未接入，该选项不可用"），此时事件留在 pending，`planWeek` 继续推进——错误既不计数也不报警。
- **完全忽略事件生命周期**：不调用 `view_event`，不读 `expires_week`，不认识 `escalated` / `escalation` / `timeout_option_id`。
- **过程数据只有终局**：`M7_METRICS` 28 项里绝大多数是终局存量（终局现金、交付数、评级分布…），逐周只留 6 个里程碑快照（`{week, cash, works, archive, facility, reputation, tier, hash}`）。没有"哪个工作项在本周推进了多少点""哪次外包返工了""哪个企划因为现金门槛被跳过"的逐周事实。
- **无统计**：12 条运行、3 个 seed、只对每条路线首个 seed 做同 seed 重放；`evaluateExpectations` 只做区间命中，不做区间估计、不做差异检验、不做多重比较。
- **预演上限写死**：`weeks > 24` 需 `APC_M7_FULL_RUN=1`，正式 520 周运行从未启动（[M7_SCENARIO_INPUT_PREP_2026-12-03.md](../evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md) §"有界预演结果"）。

### 1.3 三个决定性实测

这三项直接决定架构选型，因此先给数据再给设计。

**(a) 吞吐：当前产物慢了 8.4 倍，原因是编译没开优化。**

`scripts/build-v4.mjs` 与 `packages/game-core/CMakeLists.txt` 的 WASM 目标都没有传 `-O` 级别，em++ 默认 `-O0`。

| 构建 | 104 周耗时 | 每周耗时 | 终局现金 | 终局状态体积 |
| --- | ---: | ---: | ---: | ---: |
| 现有 `build/v4/v4.mjs`（`-O0`） | 46.25 s | 444.7 ms | 98,794,451 | 207,872 B |
| 同源码 `-O2` 重编（临时目录） | 5.50 s | 52.8 ms | 98,794,451 | 207,872 B |

同一份代码、同一 seed、同一策略，**结果逐位相同**，只有耗时差 8.4 倍。这一项不需要改任何游戏代码，只改构建参数。

**(b) 单命令成本被 JSON 往返吃掉，且随存档线性增长。**

在 260 周、状态 289 KB、1,776 条流水时：

| 调用 | 平均耗时 | 说明 |
| --- | ---: | --- |
| `validate_state`（解析 + 校验，回执极小） | 24.7 ms | 基本等于 nlohmann 解析 289 KB 的成本 |
| `hash_state`（解析 + 规范化序列化 + 哈希） | 40.1 ms | 多出的一次全量序列化约 15 ms |
| `advance_week`（解析 + 八阶段结算 + 输出全量状态） | 34.3 ms | 规则计算本身只占 ~10 ms |

状态体积随周数近似线性增长（104 周 208 KB → 260 周 479 KB），因此单命令成本随周数上升，整局总成本近似 O(周数²)。

| 周数 | 耗时 | 每周 | 状态体积 |
| --- | ---: | ---: | ---: |
| 104 | 5.5 s | 52.8 ms | 208 KB |
| 260 | 19.4 s | 74.6 ms | 479 KB |

**(c) 并行接近线性，但内存是硬成本。**

Node `worker_threads` + 独立 WASM 实例，各跑 52 周：

| 并发 | 总周数 | 墙钟 | 吞吐 | 单实例 RSS |
| --- | ---: | ---: | ---: | --- |
| 1 | 52 | 2.63 s | 19.8 周/s | 88 MB |
| 4 | 208 | 3.04 s | 68.4 周/s（3.46×） | 88–191 MB |

按 520 周约 60–75 s/局、8 并发的量级估算：12 局正式运行约 2 分钟；3,500 局（7 策略 × 500 seed）约 7 小时。**这个量级可用，但要求每一局都产出尽可能多的信息，而不是靠堆局数。**

### 1.4 其他影响设计的硬事实

1. **没有参数注入面**：`initialize` 只接受 `seed` 与 `company_name`（`runtime.cpp:5848`）。所有数值都是编译期常量。想比较"不同参数"，只有变体构建一条路，或先改契约。
2. **未查看事件阻塞推进**：`advance_week` 在存在未查看事件时返回 `INVALID_PHASE`（`runtime.cpp:7041`）；已查看未处理则允许推进，到期走阶段 7 默认分支，可升级一次、二次超时硬罚（`runtime.cpp:7560`–`7620`）。这是一套完整状态机，当前模拟器完全没用。
3. **事件目录里存在不可执行选项**：22 张卡共 47 个选项，`kind` 分布为 abandon 17 / overtime 15 / accept 7 / decline 6 / outsource 2；`outsource` 类实测返回 `MODE_NOT_ALLOWED`。
4. **校验只覆盖 24/30 条不变式**（[DATA_DICTIONARY_V4.md](../canon/DATA_DICTIONARY_V4.md) §6），因此"状态合法"不等于"规则正确"；`v4-pressure.test.mjs` 里的 `assertInvariants` 是**外部补充检查**，不是重复劳动。
5. **`commercial_records` 与 `preview_next_week` 是只读投影**，不消耗随机数、不写状态。这两个入口决定了"玩家可见信息"的可实现边界。

---

## 2. 设计目标与非目标

### 2.1 目标（可验证）

| 编号 | 目标 | 验收方式 |
| --- | --- | --- |
| G1 | 只用真实 v4 命令驱动 520 周，结果与玩家操作同源 | 无注资、无调试命令；命令白名单审计 100% 通过 |
| G2 | 任何结论可从清单重放，逐位一致 | 重放 hash 链相等率 100% |
| G3 | 过程事实完整：每个生成实体都有命运记录 | 实体命运覆盖率 ≥ 99%，未记录即视为缺陷 |
| G4 | 策略可组合、可消融、理由可追溯 | 每个动作带理由码；消融实验可用同一 seed 集 |
| G5 | 能定位失衡成因，而不只是报"失败了" | 1 个工作日内产出证据链（见 §12.4） |
| G6 | 统计结论有区间、有效应量、有多重比较控制 | 报告模板强制字段（见 §11） |
| G7 | 扩展成本低：加一条策略/一个指标不改引擎 | 新增策略只写一个文件 + 注册 |
| G8 | 长期可运行：断点续跑、结果缓存、失败隔离 | 100 格实验中断后恢复不重跑已完成格 |

### 2.2 非目标

- **不重写或简化规则**。任何 TS/Python 侧的经济、产能、质量公式都只允许出现在 `scripts/lib/*-oracle.mjs`（对拍用），不得成为模拟器的一部分。
- **不替代人工判断**。平台输出证据与候选解释，不自动改数值。
- **不追求"最优策略"**。目标是测量策略空间与系统响应，不是解出一个最优解。
- **本次不实现**。本文只交付设计与验证方案。

---

## 3. 总体架构

### 3.1 分层

自上而下六层，每层只能依赖下一层，不得跨层取数（跨层是失衡分析失真的主要来源）：

- **L6 Analysis**：统计、诊断、报告。只读数据集，不碰引擎。
- **L5 Experiment**：spec / matrix / scheduler / cache / resume。
- **L4 Metrics**：指标注册表，口径的唯一来源。
- **L3 Recorder**：决策轨迹、周事实、锚点、hash 链。
- **L2 Policy**：子策略插件 + 组合 + 原型×水平。
- **L1 Driver**：周编排、动作门、事件生命周期、不变量监控。
- **L0 Engine Adapter**：WASM/native 会话、命令调用、错误归一、构建指纹。
- **底座（不可跨越）**：`packages/game-core`，真实 Runtime，只读调用。

几条把"层"变成约束的具体规则：

- **Policy 不能调用引擎**。它返回声明式动作列表，由 Driver 的 ActionGate 执行。这样命令白名单审计是结构性保证，不是靠 code review。
- **Metrics 不能读原始状态**。它只读 `WeekFact` 与 `RunResult`（Recorder 产出）。避免"分析脚本里重新实现规则"。
- **Analysis 不能读引擎**。它只读列式数据集与标注好的元数据。保证同一份数据可以被不同方法重算，结论可复核。
- **Engine Adapter 是唯一知道命令形状的地方**。其余层只认 `ActionResult`。

### 3.2 为什么不用"一个大脚本"

`m7-scenarios.mjs` 的形态是「策略 + 指标 + 断言 + 执行」混在一个文件里。它跑 12 条预演没问题，但一旦要做 5 因子 × 3 水平 × 50 seed，必然出现三类问题：策略改了没法只重跑受影响的格子、指标口径散落在各处无法复核、某条运行崩了整批丢失。分层不是洁癖，是为了**让每一格实验都可单独重算、单独作废、单独比较**。

### 3.3 数据流

1. `ExperimentSpec`（不可变，带哈希）→ `Matrix`：`Cell[] = {factors, scenario, policy_ref, seed, replicates}`。
2. `Scheduler` → `Worker(×N)` → `Driver` → `Policy` → `Engine`。
3. `Recorder` 落盘 `runs/<run_id>/{manifest, commands.ndjson, weekly.ndjson, hashes.bin, result.json}`。
4. 失败隔离：`failures/<run_id>.json`，保留已产出的半成品轨迹，不整批丢失。
5. `DatasetBuilder` → 列式表 `cells / weekly / works / fates`（parquet）。
6. `Analysis` → `tables/*.csv` + `figures/*.svg` + `report.md`（含 CI、效应量、效力）。

一个关键取舍：**不逐周存全量状态**。按 520 周 × 平均 500 KB 估算，单局 250 MB，3,500 局 875 GB，不可行。改为「周事实（投影）+ 命令摘要链 + 按需锚点」，单局压到 1–3 MB（见 §7.4）。

---

## 4. 旧模块继承判定

| 资产 | 判定 | 理由与做法 |
| --- | --- | --- |
| `scripts/economic_simulator.py` | **不继承**（仅作历史工具保留） | 五阶段/50M 起始资金/浮点模型的独立重写，文件头已自标非 V4。可留作"旧参数敏感性"对照，**不得**用于 V4 结论。其 `summarize` 的百分位写法可作为统计层参考。 |
| `scripts/lib/m7-scenarios.mjs` | **部分继承 + 重构** | 继承：路线登记表、`M7_COMMAND_WHITELIST` 守卫、`M7_METRICS` 口径、`evaluateExpectations` 预登记判定、`deepFreeze` 不可变约定。重写：`planWeek` 拆为子策略；`ctx` 改为显式类型；错误不再静默（进入 `ActionResult`）。 |
| `scripts/m7-scenarios.test.mjs` | **继承测试意图** | 守卫/停止线/判定器/不可变性四组用例直接搬；运行用例按新驱动重写。 |
| `scripts/v4-pressure.test.mjs` | **提炼后继承** | `assertInvariants` 提炼为共享 `driver/invariants.ts`（不含注资）；520 周跑通路径保留为夹具级回归。**注资 5 亿的跑法不得作为经济证据。** |
| `scripts/lib/*-oracle.mjs`（11 个） | **全继承** | 独立的第二实现，是交付结算字段的对拍基准（V4 验证层）。 |
| `scripts/build-v4.mjs` | **继承并修正** | 加 `-O2`、输出构建指纹（含 emsdk 版本、源文件哈希、内容哈希、flags）。实测 8.4×。 |
| `docs/fixtures/v4-contract-shape.json` + `scripts/audit-v4-contract.mjs` | **继承** | 作为契约漂移闸门：命令面一变，模拟器启动即失败。 |
| `docs/evidence/M7_*.md` 的方法论 | **继承** | "运行前登记区间、运行后只记命中"是防止事后合理化的重要纪律，SEP 把它升级为 spec 哈希冻结。 |
| `apps/web/**` | **不参与** | 不依赖前端。但 UI 读模型是"玩家可见信息"的参考口径（见 §5.3.2）。 |

---

## 5. 模块设计

### 5.1 L0 Engine Adapter

职责：把"一个引擎实例"抽象成会话，屏蔽 WASM/native 差异，统一错误与计时。

```ts
export interface EngineAdapter {
  readonly fingerprint: BuildFingerprint   // 见 §7.1
  open(seed: number, opts?: { companyName?: string }): Session
  call(session: Session, cmd: CommandName, payload: object): RawResult
  close(session: Session): void
}

export interface Session {
  readonly id: string
  readonly week: number          // 引擎侧冗余缓存，权威仍以 state 为准
  readonly stateBytes: number    // 当前状态 JSON 字节数，用于成本归因
}
```

实现要点：

1. **两种后端、一个接口**：`adapter-wasm.ts`（Node + `build/v4/v4.mjs`）与 `adapter-native.ts`（原生可执行文件，走 stdin/stdout JSON 行协议）。native 不是性能选项，而是**交叉校验手段**（见 §13 V3）：同一命令序列在两个编译器产物上必须给出相同 `hash_state`。
2. **指纹必须包含四类输入**：源码哈希（含生成目录 `*_catalog_generated.cpp`）、内容资产哈希（`content/**/*.json`）、工具链版本（emsdk / clang）、构建 flags。任何一项变化都必须让历史结论失效——这是唯一能防"结论漂移"的机制。
3. **错误归一化**：引擎错误码原样保留（`INVALID_PHASE` / `CAPACITY_EXCEEDED` / `MODE_NOT_ALLOWED` / `INSUFFICIENT_FUNDS`…），并附加调用上下文（周、命令、目标）。**禁止**把错误转成异常中断整局——除 `INTERNAL_ERROR`。
4. **成本计量**：每次调用记录 `{cmd, ms, inBytes, outBytes}`。这既是性能回归的基线，也是"这条策略是不是命令开销过大"的证据。

### 5.2 L1 Driver

Driver 是唯一"知道一周该怎么过"的地方。它把运行时阶段与玩家操作窗口对齐，产出一个**规范化的周时序**：

| 步 | 阶段 | 允许动作 | 约束来源 |
| --- | --- | --- | --- |
| 1 | 观测 | 构建 `Observation`（只读命令 + 状态投影） | 玩家界面可见范围 |
| 2 | 事件查看 | `view_event`（必须，否则阻塞） | `runtime.cpp:7041` |
| 3 | 事件裁决 | `resolve_event`（或选择不处理，等待到期） | 阶段 7 到期/升级语义 |
| 4 | 组合 | `start_work`、`lock_offer`、`abort_work`、`request_extension` | 现金/声望/监督前置 |
| 5 | 人事 | `hire_core`、`hire_temporary`、`dismiss_staff`、`assign_staff`、`appoint_supervisor`、`change_staff_profession`、`request_release` | INV-27、编制上限、临时工位 |
| 6 | 计划 | `set_work_plan`（强度/焦点/外包策略/加班/打磨/自动流转/指派锁） | `WorkPlan` 语义 |
| 7 | 外包 | `sign_outsourcing`、`package_episode` | 供应商周容量、依赖门槛 |
| 8 | 推进 | `advance_week` | 单周原子 |
| 9 | 收尾 | `deliver_work`、`finalize_delivery`、`end_company` | 交付窗口 |

三条硬性设计决定：

- **动作是声明式的，不是过程式的**。Policy 返回 `Action[]`，Driver 按固定顺序执行并回填结果。避免策略里写 `if (result.error) return` 这类流程控制，把流程控制集中在一处。
- **非法动作是数据，不是异常**。`start_work` 因缺监督被拒 → 记 `{action:'start_work', code:'INVALID_PHASE', hint:'INV-27'}` 并触发策略的补位分支；会计入 `start_rejections` 统计。
- **不变量抽样校验**：每周跑一遍 JS 侧廉价检查（账本恒等式、供应商容量、监督唯一、周界、余额非负），成本约 1 ms；`validate_state`（24.7 ms）改为每 8 周 + 异常时 + 终局。理由是 `validate` 只覆盖 24/30 条，外部检查不能省，但也不必每周全量。

#### 5.2.1 事件生命周期（当前最大缺口）

运行时的事件是一台状态机，Driver 必须显式建模，而不是"取第一个选项"：

1. 抽出事件：`drawn(week) → pending(unviewed)`。
2. 未查看：`advance_week` 被拒（`INVALID_PHASE`）。
3. 查看后：`view_event ⇒ pending(viewed)`，此后本周可以推进。
4. 三种结局，只能走其中一条：
   - `resolve_event(option)` ⇒ 结算 `{option, cost, effects}`；
   - 到期（`expires_week`）⇒ 默认分支轻罚；若该卡有 `escalation`，则原地升级、期限再 +2 周，二次到期执行 `timeout_option_id` 硬罚并移除；
   - 选项不可执行（`MODE_NOT_ALLOWED`）⇒ 该选项视为不存在，需换分支或等它到期。

`EventResolver` 因此需要三样东西：

1. **可执行性表**（静态，绑定构建指纹）：按 `kind` 标注是否可执行。当前 `outsource` 不可执行；这张表要由一条"探针用例"定期验证（枚举目录里所有 `kind`，在夹具状态下试调用，记录可用性）。
2. **策略**：`conservative`（永远选代价最低的可执行分支 / 等它到期）/ `neutral`（按期望损失最小）/ `aggressive`（选收益最高、接受罚款风险）。三者都是玩家可获得的行为，不是新能力。
3. **生命周期记账**：每个事件记 `{event_id, work_id, drawn_week, viewed_week, resolved_week|null, closed_by: resolve|expiry|escalation_hard, option_id, cost_paid, effects[], latency_weeks, dead_options[]}`。没有这份账，就无法回答"事件系统的实际压力有多大"和"哪些卡从未生效"。

### 5.3 L2 Policy

#### 5.3.1 决策分解

一条"策略"= 若干子策略的组合，每个子策略只回答一个问题。这是能做消融实验的前提。

| 子策略 | 决策 | 典型输入 |
| --- | --- | --- |
| `PortfolioPolicy` | 接哪个企划、什么模式、委员会比例、几开并行 | `market.slots`、现金、声望、在制项目 |
| `FinanceGuard` | 现金储备下限、是否允许承诺投资、何时扩建 | `finance.balance`、周刚性支出 |
| `StaffingPolicy` | 招谁、签几个临时工、谁做监督、人往哪个项目派 | 名册、编制上限、`preview_next_week.releasable` |
| `PlanPolicy` | 强度 / 焦点 / 加班 / 打磨 / 外包策略 / 自动流转 | 项目进度、剩余周、缺口 |
| `OutsourcePolicy` | 签哪项、给谁、签多少、是否整集打包 | `preview_next_week.outsourcing.items`、供应商容量 |
| `EventPolicy` | 接受 / 拒绝 / 等待到期 | 事件快照、当前现金与士气 |
| `ExitPolicy` | 何时交付、何时中止、是否结束公司 | 可交付性、违约成本 |

#### 5.3.2 信息边界（防止策略作弊）

`Observation` 只包含**玩家在界面上能看到的**内容，并且每条都标注来源：

```ts
export interface Observation {
  week: number
  company: { reputation: number; facilityLevel: number; status: string }
  finance: { balance: number; openingFunds: number; lastWeekCosts: Costs }
  market: OfferView[]          // 状态里已展示的 4 个槽位
  recruitment: CandidateView[] // 展示中的候选
  staff: StaffView[]           // 名册（能力/疲劳/士气/归属）
  works: WorkView[]            // 在制项目：各单集各阶段进度、质量、依赖
  events: PendingEventView[]   // 待处理事件（含选项与风险提示）
  preview: PreviewNextWeek | null   // 只读查询结果，标注 derived
  archiveSummary: CommercialRecordTotals | null // 只读查询结果，标注 derived
  memory: PolicyMemory         // 策略自己的历史（只允许来自它自己过去的动作与观测）
}
```

禁止项（违反即视为作弊，需静态检查）：读 `state.seed` 反推随机序列、读事件目录的 `trigger` 规则、读未揭示的潜力值、读其他 run 的结果、读 `archive.works[].channel_breakdown` 中 UI 未展示的内部系数做选品决策。

#### 5.3.3 原型 × 水平（这是"不同类型玩家"的落地方式）

把"玩家类型"拆成两个正交维度，避免把偏好和能力混成一个旋钮：

- **原型（偏好）**：`quality_first`（长期口碑）/ `volume_first`（走量）/ `cash_guard`（保守现金流）/ `outsource_heavy`（轻资产）/ `committee_heavy`（押委员会分成）/ `generalist`（均衡）。
- **水平（执行力）**：`novice`（只看眼前、频繁漏事件、不做计划）/ `competent`（会用预览、会补监督）/ `expert`（会用外包缺口、会择时扩建、会做事件期望判断）。

6 × 3 = 18 个 agent，每个 agent 是同一套子策略的不同参数化。这比"7 个固定策略"能回答的问题多一个量级，而且能直接测"决策是否重要"（水平维度上的结果差异 = 技巧价值）。

#### 5.3.4 基线（没有基线就没有"失衡"）

必须同时存在四类基线，否则任何结论都缺少参照：

| 基线 | 定义 | 用途 |
| --- | --- | --- |
| `idle` | 不开工、只付固定成本 | 破产时间的下界基准（用于标定"什么都不做能撑多久"） |
| `random_legal` | 在所有合法动作上均匀随机（独立策略 RNG） | 检验"是否存在明显更差的策略"、测策略空间的噪声底 |
| `legacy_m7` | 现 `planWeek` 原样封装 | 与历史预演可比，作为迁移对照 |
| `oracle_lite` | 仅用 `preview_next_week` 做一步前瞻的贪心 | 上界近似，用于判断"还有多少空间" |

`random_legal` 尤其重要：如果随机策略与"专家"策略的结果分布重叠，说明**决策不影响结果**，这本身就是最严重的一类失衡。

### 5.4 L3 Recorder

三层记录，按信息价值分层，避免存储爆炸：

| 层 | 内容 | 粒度 | 单局体积（估） |
| --- | --- | --- | --- |
| T1 命令摘要链 | `{seq, week, cmd, args_hash, code, ms, state_hash}` | 每命令 | ~500 行 × 200 B ≈ 100 KB |
| T2 周事实 | 归一化的 `WeekFact`（见 §7.3） | 每周 | 3–8 MB（文本）/ 0.5–1 MB（zstd） |
| T3 锚点快照 | 全量 `state` JSON | 里程碑 + 异常 + 抽样 | 300–800 KB/个 |

默认策略：T1 + T2 全量；T3 只在 6 个里程碑、`hash` 链断裂、以及 10% 抽样局上开启。**不做"每周存全量状态"**（见 §3.3）。

### 5.5 L4 Metrics Registry

指标是**可注册的纯函数**，不是散落的 `ctx.xxx++`：

```ts
export interface MetricDef<TOut = number> {
  id: string
  family: 'survival' | 'economy' | 'quality' | 'content' | 'people' | 'risk'
  unit: 'yen' | 'week' | 'count' | 'permille' | 'score' | 'ratio'
  /** 口径：从哪个字段读、怎么聚合，必须是可复核的一句话 */
  basis: string
  /** 逐局聚合 */
  reduce(run: RunFacts): TOut
  /** 期望方向，用于判定"变好/变坏"；'none' 表示只观测 */
  direction: 'higher' | 'lower' | 'none'
}
```

现有 `M7_METRICS` 的 28 项可直接注册为第一批（它们已经过审查），新增过程类指标（利用率、闲置周、返工率、事件积压、命运覆盖率…）作为第二批。**口径冲突时以本文 §18.2 的映射表为准，且必须回头核对 `data_dictionary`**，不得在分析层自行解释字段。

### 5.6 L5 Experiment Manager

三件事：冻结输入、生成矩阵、保证可续跑。

```ts
export interface ExperimentSpec {
  id: string
  version: number
  hypothesis: string            // 人可读，强制填写
  builds: BuildSelector         // 单一 build_id 或 build 集合（参数变体）
  scenarios: ScenarioRef[]      // 路线/开始条件
  factors: Factor[]             // {id, levels: Level[]}
  design: 'full_factorial' | 'fractional' | 'ofat' | 'grid' | 'lhs'
  seeds: number[]               // 显式列举，不用随机生成
  replicatesPerCell: number
  policies: PolicyRef[]         // 原型×水平组合
  metrics: string[]             // 引用 registry id
  analysis: AnalysisPlan        // 检验、alpha、多重比较族、预登记区间
  createdAt: string
}
```

- **矩阵生成**：`design` 决定 cell 集合；`seeds` 作为 block，同 block 内所有 cell 共用同一 seed 集（共同随机数，见 §11.2）。
- **结果缓存**：`cacheKey = hash(build_id, scenario_id, policy_id+version, seed, replicate)`。命中即跳过。这让"只改了报告模板"或"加了一个指标"的重算成本接近零。
- **断点续跑**：每个 cell 完成后立即落盘 `status.json`（原子写）。中断后按 `pending → running(超时视为 pending) → done/failed` 重建队列。
- **失败隔离**：cell 失败不阻断批次，失败记录带完整 T1 轨迹与最后一周状态锚点，便于单独复现。
- **预算护栏**：spec 里带 `maxRunSeconds`、`maxTotalCpuHours`，超限停止并报告（而不是把机器拖死）。

### 5.7 L6 Analysis

四类产出，全部由 `AnalysisPlan` 驱动，不做"看情况再算"：

1. **分布报告**（每 cell 一列）：中位、P10/P90、IQR、破产生存曲线。
2. **比较报告**（cell 对 cell）：配对差的中位数与 bootstrap CI、Cliff's δ、Holm 修正后的显著性。
3. **诊断报告**：漏斗、支配关系、方差分解、死内容清单、效率分解。
4. **证据链**：每个 finding 附带 `{run_ids, table, figure, counterfactual_run_ids}`，便于复核。

---

## 6. 关键接口（对外）

### 6.1 策略接口

```ts
export interface Policy {
  readonly id: string
  readonly version: string          // 语义变更必须升版本，spec 引用它
  readonly infoLevel: 'novice' | 'competent' | 'expert'
  /** 纯函数：同样的 ctx 必须给出同样的动作序列 */
  decide(ctx: WeekContext): Action[]
  /** 关键周的记忆写入（只允许存自己的观测与决策） */
  remember(ctx: WeekContext, actions: ActionResult[], after: Observation): PolicyMemory
}

export interface Action {
  cmd: CommandName
  args: Record<string, unknown>     // 不含 state
  reason: ReasonCode                // 必填，进轨迹
  priority?: number                 // 抢位用（如现金只能供一个项目开工）
  onReject?: 'abort' | 'fallback' | 'record'
}
```

`reason` 是这套设计里最容易被低估的字段。没有它，回放一万行轨迹也看不出"为什么这周没开工"；有它，所有异常都能归到有限的理由码上，直接做频次统计（`start_rejections` 就是这么来的）。

### 6.2 命令行

```bash
# 单局
sim run --spec scenarios/m7-routes.json --route quality_single --policy quality_first/expert --seed 20261207 --weeks 520 --out runs/

# 重放并逐周比对 hash
sim replay --manifest runs/<id>/manifest.json --verify

# 实验
sim exp plan  --spec experiments/e01.json --dry-run     # 只打印矩阵与预算估算
sim exp run   --spec experiments/e01.json --workers 8 --resume
sim exp stat  --exp e01 --out analysis/e01/

# 诊断
sim diagnose --exp e01 --finding bankruptcy_up --counterfactual levers.json
sim doctor   --build build/v4/v4.mjs                    # 指纹、探针、事件可执行性、性能基线
```

### 6.3 引擎调用契约（不新增命令）

SEA 只使用 `v4_bindings.cpp` 已导出的 33 个入口。每次调用都遵循：

```
输入  = JSON.stringify({ state, ...args })   // 或 initialize: { seed, company_name? }
输出  = JSON.parse(string)                   // {state, report?} 或 {error:{code,message}}
```

两条硬约束：一是绝不修改 `state` 对象后再喂给引擎而不记录（就地改写会让 T1 轨迹与实际输入不一致）；二是绝不跳过 `error` 字段判断（当前 M7 的静默吞错是明确的反例）。

---

## 7. 核心数据结构

### 7.1 `BuildFingerprint`

```json
{
  "build_id": "b_7f3a91c2",
  "engine": "wasm",
  "source_hash": "sha256:...",
  "content_hash": "sha256:...",
  "toolchain": { "emscripten": "4.0.x", "flags": ["-O2"] },
  "contract_version": 4,
  "created_at": "2026-12-09T10:00:00+08:00"
}
```

`build_id` 必须进入每个 `RunManifest`。跨 build 的结论比较需显式声明 `cross_build: true` 并单独报告差异来源。

### 7.2 `RunManifest`

```json
{
  "run_id": "r_20261209_0001",
  "build_id": "b_7f3a91c2",
  "scenario_id": "m7/quality_single",
  "policy": { "id": "quality_first/expert", "version": "1.3.0" },
  "engine_seed": 20261207,
  "policy_seed": 90001,
  "weeks_target": 520,
  "started_at": "...", "finished_at": "...",
  "status": "completed",
  "terminal": { "reason": "time_limit", "week": 520, "cash": 123456789 },
  "hash_chain_root": "9c1f...",
  "counts": { "commands": 612, "events_resolved": 37, "events_expired": 9, "works_started": 11, "works_delivered": 9 },
  "perf": { "cpu_ms": 61234, "max_state_bytes": 812334 }
}
```

### 7.3 `WeekFact`（T2 的核心）

一行一周，嵌套实体数组。字段全部来自 `advance_week.report` + 状态投影，**不重新计算规则**：

| 字段 | 来源 | 用途 |
| --- | --- | --- |
| `week` | `report.week` | 主轴 |
| `funds` | `report.funds` | 现金、六类成本、周净变化 |
| `balance_after` | `state.finance.balance` | 覆盖周数、破产前轨迹 |
| `works[]` | `report.works` + 状态 | `{work_id, total_points, points, quality_mean, per_item[]}` |
| `staff[]` | `report.staff` | `{staff_id, produced, fatigue, morale, growth}` |
| `outsourcing[]` | `report.outsourcing` | `{contract_id, item_id, result(normal/delay/rework), points}` |
| `settlements[]` | `report.settlements` | 交付/结清：`{end_reason, rating, penalty, penalty_waived, q_final_milli}` |
| `events` | `report.events` | `drawn/expired` 明细 |
| `decisions[]` | Driver | 本周动作、理由码、结果码 |
| `fates[]` | Recorder | 本周新产生的实体命运（见 §7.5） |
| `state_hash` | `hash_state` | 链式校验 |

`per_item[]` 是"过程数据"的关键：`{item_id, episode_id, stage, points_inhouse, points_external, work_done, work_total, quality_milli_delta}`。有了它才能回答"瓶颈在哪一段""外包补了多少""打磨有没有生效"。

### 7.4 存储体积与保留策略

| 项 | 单局 | 3,500 局 | 说明 |
| --- | --- | --- | --- |
| T1 命令链 | ~100 KB | 0.35 GB | 全量保留 |
| T2 周事实（zstd） | 0.5–1 MB | 2–3.5 GB | 全量保留（列式后更小） |
| T3 锚点（默认关） | 0–5 MB | 0–17 GB | 仅里程碑/异常/抽样 |
| 汇总 `result.json` | ~20 KB | 70 MB | 全量保留 |

结论：默认配置下 3,500 局约 **3–4 GB**，可长期保留。锚点必须显式开启，否则会失控。

### 7.5 实体命运表（`fates`）

这是"发现死内容"和"解释漏斗"的数据基础。每类实体一条生命周期记录：

| 实体 | 命运取值 | 附加信息 |
| --- | --- | --- |
| 市场企划 | `started` / `expired` / `skipped_cash` / `skipped_reputation` / `skipped_mode` / `skipped_capacity` | 当时现金、当前在制数、承诺额 |
| 招聘候选 | `hired` / `expired` / `skipped_cash` / `skipped_capacity` / `ignored` | 能力、薪资、拟任岗位 |
| 临时候选 | `hired` / `expired` / `skipped_cash` / `skipped_seat` / `ignored` | 工位上限、声望档位 |
| 员工提案 | `adopted` / `rejected` / `expired` | 提案规模/题材、采纳成本 |
| 外包合同 | `delivered` / `delayed` / `reworked` / `failed` / `cancelled` | 供应商、点数、返工点数 |
| 事件 | `resolved` / `expired_default` / `escalated_then_hard` / `unresolvable` | 选项、代价、延迟周数 |
| 工作项 | `completed` / `polished` / `outsourced` / `never_touched` | 点数来源拆分 |

`never_touched` 是最有价值的一类：它直接暴露"某些工序在整局中从未被玩家/策略碰过"——可能是依赖永远不满足，也可能是排序永远排在最后。

---

## 8. 数据流与一周时序

单周流水线（`[Scheduler] → [Worker] → [Driver.week()]`）：

1. `Observation.build(state, preview_next_week, commercial_records)`：只读，成本 2 次调用。
2. `Policy.decide(ctx) → Action[]`：纯函数，不调用引擎。
3. `ActionGate.run(actions)`：命令白名单 + 顺序 + 结果回填。
4. `advance_week`：唯一的推进点。
5. `WeekFact.assemble(report, state, actions)`：写记录。
6. `Invariants.check(state)`：每周廉价检查。
7. `Policy.remember(...)`：更新记忆。

顺序约束（不可交换）：事件查看必须先于裁决（否则阻塞）；开工必须先于派工（项目得存在）；派工必须先于计划（`item_locks` 指向已存在的归属）；外包签约必须晚于工作项可外包（依赖门槛）；交付必须晚于推进（当周产出的门槛项要能被交付）。

成本约束：第 1 步的两次只读查询各约 20–40 ms（等于一次状态往返）。因此 `Observation` **不每周重建 `preview`**，改为按需（策略声明 `needsPreview: 'weekly' | 'onRisk' | 'never'`）。这一条在 520 周 × 数千局下能省掉相当可观的时间。

---

## 9. 策略模拟机制

### 9.1 决策不是"选一个动作"，而是四段式

真实玩家的一周是：**看局面 → 调整阵容与计划 → 逐项执行 → 承后果**。SEA 按此拆分，并要求每段产出可审计结论：

1. `assess`：生成风险清单（现金覆盖周数、临期里程碑、缺监督、缺口工作项、事件积压）。
2. `commit`：做出**不可逆承诺**（开工、签约、雇人、扩建）。承诺一旦发出就进入 `FinanceGuard` 的预算约束。
3. `allocate`：在约束内分配（派工、计划强度、外包量）。
4. `review`：读 `advance_week.report` 与 rejected 动作，更新记忆与下一周风险。

这四段的划分让"策略失败"可以被定位到阶段（是没看见风险？还是承诺过度？还是分配失误？），而不是笼统的"策略不好"。

### 9.2 随机性纪律

- **引擎随机**由 `state.seed` 决定，不可控也不该控。
- **策略随机**（`random_legal` 的抽样、平局打破）必须用独立 `policy_seed`，与引擎 seed 组合派生，**同一 cell 在不同 build 下保持一致**，这是配对比较的前提。
- **平局必须确定性打破**（按 id 字典序），否则同 seed 重放也会漂移。当前 `m7-scenarios.mjs` 已经这么做（`localeCompare`），要保留。

### 9.3 共同随机数（CRN）能做到什么、做不到什么

- **能做到**：同一 seed 集下，不同策略面对同样的市场刷新序列与同样的随机结算。前提是两组 run 的随机数消耗序列一致。
- **做不到**：一旦策略行为分叉（开了不同数量的项目、触发了不同数量的事件），引擎内部的随机流就会错位，之后不再是"同一批随机数"。
- **因此**：把 CRN 当作**方差缩减手段**，不当作"精确配对"。分析层必须报告"分叉周"（首次状态哈希不同的周）的分布，并同时给出配对与非配对两种估计；两者差异过大时，配对结论作废。

这一条是对现有认识的重要修正：M7 的做法（同 seed 重放比较快照）只能验证确定性，不能被当成配对实验。

### 9.4 策略空间（因子化）

把可比较的经营选择整理成因子，而不是"7 个固定策略"：

| 因子 | 水平示例 | 影响 |
| --- | --- | --- |
| 并发度 | 1 / 2 / 3 | 产能、监督稀缺、现金压力 |
| 接单模式 | contract / committee 50 / committee 100 | 现金流形态、上限收益 |
| 外包强度 | 0 / 30 / 60 点每周 | 质量封顶、成本、供应商容量 |
| 加班策略 | never / onRisk / always | 疲劳、成本、产能 |
| 打磨策略 | off / onFinish / onRisk | 质量、成本、交付延迟 |
| 扩建时机 | 立即 / 现金 2× / 现金 3× / 不扩建 | 编制上限、固定成本 |
| 事件态度 | conservative / neutral / aggressive | 罚金、士气、质量 |
| 现金储备 | 4 / 6 / 8 / 10 周 | 破产率、接单能力 |

8 个因子若全因子是 4×3×3×3×3×4×3×4 = 5,184 格 × seed 数，不可行。设计上分两阶段（见 §10.1）。

---

## 10. 实验管理

### 10.1 两阶段设计

- **阶段 A：筛查（fractional factorial）**。8 因子取 2 水平，`2^(8-4)`=16 格 + 3 中心点，每格 10 seed。目的是筛出"主效应显著"的 3–4 个因子。成本 190 局 ≈ 3.5 CPU 小时。
- **阶段 B：确认（全因子/网格）**。对筛出的 3–4 个因子做全因子（或数值因子做 3–5 点网格），每格 50–100 seed。目的是给出响应面与阈值，供数值标定使用。

只有阶段 B 的结论允许写成"某因子在某区间内单调/有拐点"，阶段 A 只允许写"值得进一步测"。

### 10.2 样本量与效力

用阶段 A 的方差做试点，按配对或独立两样本公式估 n：

- 独立：`n ≈ 2 (z_{1-α/2} + z_{1-β})² σ² / δ²`
- 配对：`n ≈ (z_{1-α/2} + z_{1-β})² σ_d² / δ²`

由于现金类指标强偏态（长尾），一律在 log 尺度估 σ，或用 bootstrap 直接估"达到稳定 CI 半宽所需 n"。**报告必须写明 δ（最小可关心差异）、α、power 和实际 n**，否则结论不可复核。

### 10.3 预登记与不可变

`ExperimentSpec` 一经 `plan` 就计算哈希并落盘；`run` 阶段发现 spec 哈希变化即拒绝执行。预登记区间（沿用 M7 的 `expectations` 形态）在运行前写入，运行后只记录命中。这条纪律是防止"跑完再挑指标"的唯一有效手段。

### 10.4 预算与调度

```json
{ "workers": 8, "maxRunSeconds": 180, "maxTotalCpuHours": 12, "anchorSampling": 0.1,
  "priority": ["steady_normal", "quality_single"], "stopOnFailureRate": 0.05 }
```

失败率超过阈值即停批（通常是引擎/内容改动导致全线崩），避免烧完预算拿到一堆废数据。

---

## 11. 统计与判定

### 11.1 指标族与报告形态

| 族 | 代表指标 | 报告形态 |
| --- | --- | --- |
| 生存 | 破产率、生存周数、52/104/260/520 周生存率 | Kaplan–Meier 曲线 + 中位生存周 + log-rank |
| 经济 | 终局现金、周净现金流、每作品利润、成本结构 | 中位 + P10/P90 + 对数比中位数 |
| 质量 | 平均质量、评级分布、低质量交付率、105 上限触顶率 | 分布直方图 + 门槛超出概率 |
| 产能 | 产能利用率、闲置周数、加班周数、打磨点数 | 时间序列 + 分位数 |
| 内容 | 作品数、事件触发频次、选项分布、死内容清单 | 频次表 + 覆盖率 |
| 人员 | 编制、临时工峰值、疲劳/士气分布、成长速度 | 分布 + 轨迹 |
| 风险 | 事件积压、强制交付、违约、罚金、豁免 | 频次 + 分布 |

破产率不能只用点估计：它是时间到事件，用生存曲线才能看出"是开局就死"还是"第 300 周才死"，这对定位失衡完全不同。

### 11.2 比较方法

1. **配对优先**：同 seed 配对差 + Wilcoxon signed-rank；同时报告非配对 Mann–Whitney。
2. **效应量优先于 p 值**：Cliff's δ（有序）+ 中位数比（金额）。p 值只用于"是否可区分"。
3. **多重比较**：按族分组，族内 Holm；跨族不合并（避免把 60 个指标压成一个 α）。
4. **区间**：bootstrap（10,000 次，按 run 重采样），不用正态近似。
5. **决策解释力**（新指标，见 §12.3）：`1 - E[组内方差] / 总方差`，按指标族汇报。

### 11.3 禁止事项

- 不用均值描述金额（偏态）。
- 不在同一批数据上反复试策略再报告最好的一个（选择性报告）。
- 不把"p<0.05"当结论，必须同时给效应量与业务含义（例如"中位现金少 12%，但破产率从 3% 升到 18%"）。
- 不跨 build 比较而不声明。

---

## 12. 失衡检测与归因

### 12.1 七个可机检信号

| 信号 | 判定 | 说明 |
| --- | --- | --- |
| S1 策略支配 | 某 cell 在全部目标上不劣于且至少一项严格优于其他 cell（Pareto 前沿只有一个点） | 存在"唯一正确答案"，选择失去意义 |
| S2 杠杆失灵 | 某因子在全部水平间的主效应 CI 覆盖 0 | 该选择是假选择（dead lever） |
| S3 悬崖 | 某因子小幅变动导致破产率跃迁 > 20 个百分点 | 无梯度、不可学习 |
| S4 内容死区 | 事件/选项/蓝图/岗位在全部 run 中触发或选择率为 0 | 内容浪费或门槛不可达 |
| S5 漏斗泄漏 | 某环节转化率 < 10%（如企划出现→开工） | 前端摩擦过大 |
| S6 反馈反转 | 高质量反而低利润（配对差符号稳定为负） | 激励方向错误 |
| S7 随机主导 | 决策解释力 < 0.2 | 结果主要由随机决定，策略无关 |

S1–S7 全部可由数据集直接算出，不需要人工判断，适合进 CI 做"平衡回归"。

### 12.2 归因四法

1. **结构分解**：现金变动 = 收入（BD/非BD/成功奖励）− 成本（工资/运营/制作/外包/加班/打磨/罚金）。逐局求和，误差为 0（账本恒等式保证）。直接指出"钱从哪来、到哪去"。
2. **漏斗归因**：企划出现 → 满足门槛 → 承诺 → 开工 → 达门槛 → 交付 → 盈利。找最大流失环节。
3. **消融（ablation）**：同 seed 集，关掉一个子策略（外包→none、加班→never、打磨→off），配对差即该策略的边际贡献。
4. **参数敏感性**：变体构建扫参数（见 §17 D2），报 ∂结果/∂参数 的局部斜率与拐点。

### 12.3 决策解释力（核心判据）

对某个指标 `y`，把总方差拆成"策略间"与"策略内（seed 造成）"：

```
ICC_like = 1 - mean_g( Var(y | g) ) / Var(y)
```

- `ICC_like` 接近 1：结果由策略决定 → 选择有意义。
- 接近 0：结果由随机决定 → 数值设计或随机幅度有问题（S7）。
- 中间：需要看是哪些策略区分不开（可继续做 pairwise 解释力）。

这个指标比"破产率是否 0"更能说明问题，也直接回答"不同类型玩家的长期经营行为是否有差异"。

### 12.4 从"发现问题"到"证据链"的固定流程

```
1. 信号触发（S1–S7）→ 生成 finding（自动，带指标与 run 集合）
2. 构造对照实验（同 seed 集，单因子变动；spec 落盘）
3. 运行 → 配对差 + CI + 效应量
4. 归因（结构分解 / 漏斗 / 消融 / 敏感性）
5. 输出证据链：finding → 数据表 → 图 → run_id 列表 → 反事实 run 列表
6. 交由人判断：改规则（需裁决）/ 改数值（走标定）/ 不改（记录为设计意图）
```

第 6 步必须留在人手上。平台只负责把"哪里不对、影响多大、为什么"讲清楚。

---

## 13. 验证方案

分八层，越往下越贵，按层抽样执行（与 [TESTING_AND_CI_POLICY.md](../canon/TESTING_AND_CI_POLICY.md) 的 L1–L3 对齐）。

| 层 | 内容 | 频率 | 通过标准 |
| --- | --- | --- | --- |
| V1 可复现 | 同 manifest 重放，逐周比 `state_hash` | 每局终局校验 + 2% 全重放 | 链完全一致 |
| V2 契约 | `validate_state` | 每 8 周 + 异常 + 终局 | 无 error |
| V3 跨引擎 | native 与 wasm 同命令序列 | 每 build 3 局 | hash 链一致 |
| V4 Oracle 对拍 | 交付结算的 `q_final_milli`、`bd_*`、`channel_breakdown`、`company_result` | 每 build 抽样 20 个作品 | 与 `scripts/lib/*-oracle.mjs` 一致 |
| V5 不变量 | JS 侧廉价检查（账本恒等式、供应商容量、监督唯一、余额非负、周界） | 每周 | 全部通过 |
| V6 覆盖 | 命令覆盖、事件 kind 覆盖、子策略分支覆盖、指标非空率 | 每实验 | 关键分支 100%，其余 ≥80% 并登记缺口 |
| V7 标定 | 预登记区间命中 | 每实验 | 只记录命中，不调整区间 |
| V8 性能 | 520 周单局耗时、单 worker RSS、命令数 | 每 build | < 90 s / < 300 MB / 命令数在预算内 |

### 13.1 "模拟器合格"的定义（回应"固定脚本能跑不算合格"）

必须同时满足六条，缺一条即不合格：

1. **可运行且合法**：18 个 agent × 3 seed × 520 周全部完成，终局 `validate_state` 合法，命令 100% 在白名单内，无注资。
2. **可复现**：重放 hash 链一致率 100%；`policy_seed` 与 `engine_seed` 分离且记录完整。
3. **可观测**：实体命运覆盖率 ≥ 99%（每个企划/候选/合同/事件都有结局），逐周事实无空洞。
4. **可比较**：同场景下策略族间差异可被统计检验检出，且报告效应量、CI 与效力。
5. **可解释**：对一个已知的人为植入失衡（例如把外包质量封顶改坏），平台能在 1 个工作日内给出成因与证据链。
6. **可维护**：新增一条策略 / 一个指标不改引擎、不改 Driver；引擎升级后 `sim doctor` 能定位差异。

第 5 条是真正的验收关键：**能被验证的模拟器，是能复现已知缺陷的模拟器**。建议在 P2 结束前做一次"故障注入"演练（不改游戏代码，只改测试用的变体构建，例如把某常量改成 0）来证明平台有诊断力。

---

## 14. 性能与容量规划

### 14.1 实测基线

| 场景 | 配置 | 结果 |
| --- | --- | --- |
| 104 周 | `-O0`（现有产物） | 46.3 s / 444.7 ms 每周 |
| 104 周 | `-O2` | 5.5 s / 52.8 ms 每周 |
| 260 周 | `-O2` | 19.4 s / 74.6 ms 每周 / 状态 479 KB |
| 4 并发 × 52 周 | `-O2` | 3.04 s（3.46× 加速）/ 88–191 MB 每实例 |

### 14.2 预算

| 目标 | 单局 | 并发 8 | 说明 |
| --- | --- | --- | --- |
| 12 局（M7 正式） | ~65 s | ~2 min | 可直接进 CI 夜间任务 |
| 190 局（阶段 A 筛查） | ~65 s | ~26 min | 每周一次可行 |
| 3,500 局（全量标定） | ~65 s | ~8 h | 需独立机器或夜间批次 |

### 14.3 三档优化（按侵入性排序）

| 档 | 手段 | 预期收益 | 侵入性 |
| --- | --- | --- | --- |
| 1 | 构建开 `-O2`、worker 池、减少每周命令数（只在需要时派工/查预览） | 8.4× + 3.5×（已在实测中验证前两项） | 零（不动引擎） |
| 2 | 会话句柄：状态留在引擎内存，按 handle 发命令 | 预计再 3–6×（消除 ~85% 的 JSON 往返） | 需新增命令，**需裁决**（§17 D1） |
| 3 | 二进制状态 / 增量状态传输 | 预计再 2× | 需改契约，收益/风险比不如档 2 |

建议：P0–P3 只做档 1（完全不动引擎），把档 2 的最小裁决包放到 P4 之前提交。

### 14.4 存储

默认 3–4 GB / 3,500 局（§7.4）。列式化（Parquet）后 T2 还可再压 3–5 倍。锚点必须显式开启。

### 14.5 实测方法（可复现）

三步，全程不动仓库文件与构建脚本：

1. **另编一份 `-O2` 产物**：用 `em++` 按 `scripts/build-v4.mjs` 的同一参数（同一 12 个源文件、同一 `-s` 选项）追加 `-O2`，输出到 `.tmp/v4opt/v4.mjs`。与现有 `build/v4/v4.mjs` 并列，不改后者。
2. **驱动循环**：`initialize{seed}` → 每周 `resolve_event`（逐个试选项直至成功）→ 无可承接项目时 `start_work(contract)` → 给空闲员工 `assign_staff` → `advance_week`；同时记录每命令耗时、`JSON.stringify(state).length` 与终局现金。
3. **并发**：`worker_threads`，每个 worker 独立 `import` 同一 `.mjs` 并各自 `initialize`，用总周数 / 墙钟得到吞吐，用 `process.memoryUsage().rss` 取单实例内存。

关键校验：`-O0` 与 `-O2` 两次运行必须给出相同的终局现金与相同的状态字节数（实测均为 98,794,451 / 207,872），否则优化不可信。

---

## 15. 实施阶段

| 阶段 | 交付 | 出口标准 | 依赖 |
| --- | --- | --- | --- |
| **P0 引擎会话与记录** | L0/L1/L3 最小闭环：单策略 520 周、T1+T2 记录、hash 链、不变量监控 | 同 manifest 重放一致；520 周 < 90 s；终局合法 | 无 |
| **P1 策略库** | 子策略插件、18 个 agent、4 类基线、ActionGate 审计、事件生命周期 | 18 agent × 3 seed 全部跑完且合法；动作理由码覆盖 ≥ 95% | P0 |
| **P2 实验管理** | spec/matrix/scheduler/cache/resume/失败隔离 | 100 格实验中断后恢复不重跑；缓存命中率可观测 | P1 |
| **P3 分析与诊断** | 指标注册表、统计引擎、S1–S7 检测、归因四法、报告生成 | 能对一个植入缺陷产出完整证据链 | P2 |
| **P4 参数与规则对照** | 变体构建 + 指纹 + 敏感性扫描 | 同一 spec 在 2 个 build 上可比较，差异可归因 | P3 + 裁决 D2 |
| **P5 持续化** | 夜间批次、金标基线、平衡回归 CI、看板 | 每个合并后的 build 自动产出基线对比 | P4 |

阶段之间的边界是**能力边界**，不是时间盒：P3 没做完就做 P4 的敏感性扫描，拿到的只是"数字变了"，解释不了为什么。

---

## 16. 风险与缓解

| # | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R1 | 引擎/内容漂移让历史结论失效 | 高 | 构建指纹 + 结论绑定 `build_id` + 每 build 金标基线 |
| R2 | 实验结论被当成规则 | 高 | 报告模板强制"结论非规则"；任何规则改动走 `DECISION_LOG` |
| R3 | 策略过拟合到模拟器缺陷 | 中 | 策略只读 Observation；禁止读内部系数；V4 oracle 对拍 |
| R4 | 统计滥用（事后挑指标） | 高 | spec 哈希冻结 + 预登记区间 + 族内 Holm |
| R5 | 存储/算力失控 | 中 | 列式 + 投影记录 + 锚点按需 + 预算护栏 |
| R6 | 事件内容改版改变在途语义 | 中 | 内容哈希入指纹；事件快照冻结（运行时已做） |
| R7 | 长局极端状态（溢出、死锁）静默失败 | 高 | 错误不吞、失败隔离、`hash` 链断裂即停该局并留锚点 |
| R8 | 策略与引擎版本错配 | 中 | `Policy.version` + `build_id` 双绑定；缓存键含两者 |
| R9 | bot 与人差异导致结论外推过度 | 高 | 报告固定声明"系统响应≠玩家体验"；后续接真实存档回放（`peekSave` 路径）作为校准 |
| R10 | 并行下的不确定性（时间、GC 影响策略） | 低 | 策略禁止读时钟/随机（除 `policy_seed`）；评测在 `--deterministic` 下跑 |

---

## 17. 需裁决问题

以下六项涉及契约、控制权或经济语义，本文**不擅自决定**，只给方案与推荐。

### D1 是否为模拟新增会话句柄命令

- **A 不改契约**：worker 池 + `-O2` + 命令精简。现状可行，520 周 ~65 s/局，8 并发下 3,500 局 ~8 h。
- **B 新增 `open_session` / `run_week` / `snapshot` / `close_session`**（状态留引擎内存）。预计 3–6× 提速，但这是 M0 命令面的扩容。
- **C 二进制状态编码**：收益约 2×，改动面大，不推荐。
- **推荐**：P0–P3 走 A；P4 前提交 B 的最小裁决包（只新增会话类命令，不改任何既有命令语义与数值）。理由：A 已能支撑阶段 A/B 实验，B 的价值在"全量标定"和"参数扫描"，届时再评估更划算。

### D2 参数与规则对照如何注入

- **A 编译期变体构建**：改常量 → 重新编译 → `build_id` 区分。现在就能做，缺点是每次变体一次构建（约 1–2 分钟），且变体不进主分支。
- **B `initialize` 接受参数覆盖**（如 `{seed, overrides:{...}}`）：最干净，但改 M0 契约，且要防止"参数表变成第二套规则"。
- **C 外置参数表 + 代码生成**：把数值常量迁到生成代码（仓库已有 `*_catalog_generated.cpp` 的先例）。最长期，但工程量大。
- **推荐**：先 A（配指纹与参数清单），把 B 作为长期目标并单独立项。**不建议**在模拟器里"就地改 state 里的数值"来模拟参数变化——那会绕过规则。

### D3 事件目录中不可执行选项的性质

目录里 `kind=outsource` 的选项共 2 个。实测选中该类选项时返回 `MODE_NOT_ALLOWED`（"供应商外包载荷缺失或延期尚未接入"），另一个未逐一验证。这是内容缺陷、待接入功能，还是有意禁用？

- **推荐**：由内容负责人确认后写入事件目录的显式标记（例如 `available: false` + 原因），模拟器据此生成"可执行性表"。在此之前策略层把这些选项视为不存在，并计入 S4 死内容报告。**不建议**在模拟器里硬编码排除列表（会与内容漂移脱节）。

### D4 "玩家可见信息"是否包含只读投影

`preview_next_week` 与 `commercial_records` 在界面上可见（见 [DATA_DICTIONARY_V4.md](../canon/DATA_DICTIONARY_V4.md) §3.9.4/§3.9.5）。

- **推荐**：允许使用，但 `Observation` 必须标注 `derived`，且策略不得使用界面未展示的内部字段（如 `channel_breakdown` 的内部系数）。理由：这些投影是玩家决策的一部分，禁用它反而让"专家"策略不可能存在。
- 替代方案：只允许 `expert` 水平使用。**不推荐**——同一水平的策略应能在同一信息面上比较。

### D5 指标口径是否升格为 canon

当前指标口径散落在 `m7-scenarios.mjs` 与分析脚本中，存在"两处解释同一字段"的风险。

- **推荐**：把 Metrics Registry 的字段映射表登记为独立 canon 文档（或并入 `DATA_DICTIONARY_V4.md` 的读模型章节），并在 CI 里校验注册表与文档一致。这是"分析不重算规则"的制度保证。

### D6 锚点分叉是否可作为正式实验手段

从第 N 周锚点分叉重跑（改一个决策）成本极低，但结论只对"从该点起"有效。

- **推荐**：允许用于**归因**（问"如果当时不签这个外包会怎样"），不允许作为**策略对比**的结论来源。报告中必须标注 `branch_from_week`，且同一 finding 至少有一条完整运行作为支撑。

---

## 18. 附录

### 18.1 命令面清单（不新增）

只读：`hash_state`、`validate_state`、`commercial_records`、`preview_next_week`、`event_catalog_info`、`validate_event_catalog`。
推进与操作：`initialize(_game)`、`start_work`、`set_work_plan`、`assign_staff`、`assign_work_item`、`appoint_supervisor`、`request_release`、`change_staff_profession`、`hire_core`、`hire_temporary`、`scout`、`dismiss_staff`、`sign_outsourcing`、`package_episode`、`deliver_work`、`abort_work`、`buy_tv_service`、`request_extension`、`advance_week`、`finalize_delivery`、`end_company`、`finalize_company`、`view_event`、`resolve_event`、`lock_offer`、`upgrade_facility_expansion`、`create_custom_offer`、`adopt_proposal`、`reject_proposal`、`review_staff_proposal`。
内部/测试（模拟器不使用）：`initialize`（非 `_game`）、`instantiate_work`、`set_plan`。

> 说明：`m7-scenarios.mjs` 的场景白名单是"策略可用命令"，比全命令面窄。SEP 保留同样的分级：**策略可用集**（玩家能做的）与**只读观测集**分开，任何不在策略可用集里的命令只能由 Driver 内部调用（如 `view_event`）。

### 18.2 首批指标口径对照

| 指标 | 读法 | 单位 | 族 |
| --- | --- | --- | --- |
| `opening_funds` | `state.finance.opening_funds` | 日元 | 经济 |
| `final_cash` | `state.finance.balance` | 日元 | 经济 |
| `min_cash` | 逐周 `report.funds.balance` 最小值 | 日元 | 生存 |
| `cash_coverage_weeks_min` | `balance / 上周 report.funds.costs 合计` 的最小值 | 周 | 生存 |
| `bankrupt` | `state.company.end_reason === 'bankruptcy'` | 布尔 | 生存 |
| `delivered` / `aborted` | `state.archive.works` 按 `status`/`end_reason` 计数 | 个 | 内容 |
| `avg_quality` / `max_quality` | `archive.works[].quality_score` 聚合 | 分 | 质量 |
| `rating_distribution` | `archive.works[].rating` 频次 | 分档 | 质量 |
| `final_reputation` / `peak_reputation` | `company.reputation` 与 `reputation_log[].after` 最大值 | 点 | 内容 |
| `forced_deliveries` / `delayed_deliveries` / `q_min_penalty_events` | `reputation_log[].reason` 匹配计数 | 次 | 风险 |
| `outsource_contracts` / `supplier_reserved_peak` | 契约数与 `contracts[].weekly_cap` 峰值 | 个 / 点 | 产能 |
| `staffing_conflict_weeks` | 有在册但无归属员工、且仍有在制项目的周数 | 周 | 人员 |
| `capacity_utilization` | `Σ report.staff[].produced / Σ 理论产能` | 千分比 | 产能 |
| `idle_staff_weeks` | 在册且本周 `produced=0` 的人周 | 人周 | 人员 |
| `outsource_rework_rate` | `report.outsourcing[].result==='rework'` 占比 | 比率 | 风险 |
| `event_backlog_weeks` | `events.pending` 非空的周数 | 周 | 风险 |
| `event_option_mix` | 已结算事件的 `kind` 频次 | 频次 | 内容 |
| `dead_entity_rate` | 命运为 `never_touched`/`ignored`/`expired` 的实体占比 | 比率 | 内容 |

### 18.3 `[SEP_TEMP]` 假设清单（待标定，不是规则）

1. 事件可执行性表按 `kind` 静态判定（可能需按卡片细化）。
2. `Observation` 默认包含 `preview_next_week`（D4 未定）。
3. 锚点抽样率默认 10%。
4. `validate_state` 采样间隔 8 周。
5. 阶段 A/B 的样本量（10 / 50–100）为估计值，需按实测方差调整。
6. `ICC_like < 0.2` 作为"随机主导"的初值门槛，需在多组场景上校准。
7. 性能预算（520 周 < 90 s）基于 `-O2` 实测外推，长局状态增长可能使该预算偏紧（260 周已到 74.6 ms/周）。

---

## 19. 与现有路线的关系

- 本设计不改变 [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) 的 M0–M7 里程碑，而是在 M7 内部把"跑通"升级为"可测量"。
- M7 现存的 12 条预演、命令白名单、预登记区间、声望落点目标全部保留，作为 P1 的回归夹具；它们证明输入可表达、可复现，这一点依然有效。
- 正式 520 周运行（`APC_M7_FULL_RUN=1`）应在 P0 出口后启动，且第一批结论只用于校准平台自身（方差、样本量、预算），不作为平衡结论——与 M7 停止线的纪律一致。

---

## 20. 实现状态（2026-12-10）

SEP 已有可运行首版，入口 `sim/`，但**尚未满足本文全部 P0–P3 出口标准**。本节区分已实现能力、已知偏差和 CI 验收边界；不得将“首版可运行”解释为“架构全部落地”。

### 20.1 与设计的对应

| 设计层 | 实现 | 差异 |
| --- | --- | --- |
| L0 Engine Adapter | `sim/src/core.mjs` | WASM 调用与优化构建可用；Runtime/SEP/策略/工具链指纹尚未完整绑定，native 适配未形成统一接口 |
| L1 Driver | `sim/src/driver.mjs` | 周时序与两段式决策已实现；策略仍可收到原始 state/engine，错误恢复、Runtime 周期校验与终局分类未达到设计要求 |
| L2 Policy | `sim/src/policies.mjs` | 10 原型 × 3 水平 + 3 基线已存在；Observation 信息隔离、子策略插件化、oracle_lite 基线及动作空间覆盖仍不完整 |
| L3 Recorder | `sim/src/run.mjs` | NDJSON、周哈希链与重放基础已实现；实体命运、命令参数摘要、状态哈希和完整周事实尚未达到设计覆盖率 |
| L4 Metrics | `sim/src/metrics.mjs` | 首批指标已实现；尚无 Metrics Registry，成本和现金续航等口径仍需核验 |
| L5 Experiment | `sim/src/experiment.mjs` + `exp-worker.mjs` | 基础策略×seed矩阵与 Worker 已实现；完整因子设计、运行身份一致性、断点续跑和全量结果汇总仍有缺陷 |
| L6 Analysis | `sim/src/analysis.mjs` | 探索性统计工具已实现；多重比较、参数效应/交互、效力分析和指标方向治理未完成 |

### 20.2 实测（本机，Windows，emsdk 本地）

| 场景 | 结果 |
| --- | --- |
| `-O0` vs `-O2` 同一命令序列 60 周 | 逐周哈希链完全相同；6.9× 加速 |
| 单局 120 周 | 约 2–4 s（受状态体积影响） |
| 单局 520 周 | 50–140 s，1,000–2,500 次命令（取决于作品数与状态体积） |
| 18 局 × 120 周（4 worker） | 35.8 s |
| 重放一致性 | 120 周逐周哈希完全一致 |

### 20.3 首次实验的可复核结论

`sim/experiments/e01-opening.json`（6 策略 × 3 seed × 120 周）：

1. 六条策略全部 0% 破产、终局现金 119M–201M，但**声望全部归零**。声望原因明细显示一次强制交付的代价是 −624 ~ −2208，而开局声望只有 100、C 级正常交付约 +192。这不属于模拟器缺陷，是可从 `reputation_reasons` 直接复核的规则响应。
2. **首次交付逾期会锁死产能**：设施 Lv.1 只在 `deliver_work`（runtime.cpp:8320）里免费发放，到期自动结算不给；Lv.0 又不能付费扩建。于是"第一次没赶上"= 永久 4 人编制。
3. 决策解释力：现金 0.55、最低现金 0.90、利润 0.66、强制交付 0.68（策略主导）；质量 0.11、交付数 0.15（3 seed 下随机主导）。**质量差异当前测不出来**，需要更多 seed 或更长运行，不应据此下结论。

### 20.4 已知偏差与后续

- 策略当前未实际使用 `preview_next_week`：虽然策略配置中存在预览相关字段，但 `needsPreview` 固定为 `never`，也没有策略消费预览结果；这不是已接通但暂缓启用的能力。
- 单命令成本仍 O(存档大小)。520 周单局 50–140s（作品越多状态越大），实验设计应按"少格数、多信息量"安排（§10.1 的两阶段设计因此更重要）。
- 参数注入仍未解决：实验只能比较策略，不能比较数值。要做参数扫描必须先落 §17 D2。

### 20.5 当前验收边界与 CI 门禁（2026-12-10）

SEP 的自动化门禁由 `.github/workflows/sep-validation.yml` 提供，在 SEP 代码、V4 Runtime、内容资产、构建脚本或依赖清单变化时触发 PR 与 main 检查。

- `npm run sim:test`：运行 SEP 单元测试与真实 WASM 流程复刻测试。它不是纯 JS 单测，必须先构建 V4 Node/WASM 模块。
- `npm run sim:doctor`：构建优化版 Runtime 后执行 26 周端到端冒烟，并作为门禁检查运行状态、Runtime 不变量、终局清理和 520 周吞吐预算（预计耗时必须低于 120 秒）。任何一项失败均返回非零退出码。
- CI 不运行 520 周多策略大样本实验；长周期实验应由单独的实验工作流执行并保存原始结果与报告。

该门禁只证明基础流程、当前测试集和性能预算通过，不代表 SEP 已满足完整架构验收。以下项目仍未关闭：策略信息隔离、完整构建与运行指纹、实体命运覆盖、实验续跑正确性、全因子实验设计、完整统计检验以及新 SEP 的 520 周专项验证。实现审查和后续整改应以这些缺口为准，不得因 CI 通过而将本文状态改为“全部完成”。
