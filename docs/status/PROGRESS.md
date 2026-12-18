---
title: "当前进度与方向（2026-12-11）"
kind: status
status: active
owner: project
updated: 2026-12-12
canonical_for: project-progress
supersedes: []
superseded_by: []
---

# 当前进度与方向（2026-12-04）

> 玩法规则以 [DECISION_LOG.md](../decisions/DECISION_LOG.md) 为唯一权威；目标领域架构以 [DOMAIN_ARCHITECTURE.md](../canon/DOMAIN_ARCHITECTURE.md) 为准；M0 工程契约及其 2026-11-25 修订见 [M0_CONTRACT_FREEZE.md](../canon/M0_CONTRACT_FREEZE.md)。规则确认、契约冻结、代码实现和验收是不同状态，不得混写。
## TV-大型市场矩阵接入（2026-12-11）

- TV-大型已作为第九个已注册市场矩阵格接入 Runtime 与 TypeScript Oracle；普通蓝图 `tv_large` 与高规格蓝图 `tv_large_high_spec` 均已注册。
- 市场模板扩至 42 套，其中已注册高规格模板 18 套；市场改编卡池新增 1 张 TV-大型轻小说改编卡「风暴边境的第七航路」。
- TV-大型普通基准为 16 集、64 周、2.69 亿元、Q_min 70、定金 12%；普通蓝图总工作量 38,400、不可外包 14,080。高规格蓝图总工作量 48,060、不可外包 30,252，相关倍率仍为 `[M7_TEMP]`。
- `proj_iron_vanguard` 的 TV-大型原创卡仍待员工提案通道支持 tier；当前提案命令只接受 scale/style 且 `tv` 映射 TV-小，因此不把它误标为已接入。剧场版小/中/大保持 pending，按独立规格重新设计。
- 本次只做内容/蓝图/市场链路与定向验证，不启动 520 周正式经营模拟。

## M7 正式开局输入确认（2026-12-07）

- 负责人已在 [#263](https://github.com/zhengmin486/anime-production-committee/issues/263#issuecomment-7463334361) 确认当前 Runtime 与 `content/opening/starting_team.json` 对齐后的开局配置，作为 M7 正式模拟输入：期初现金 **10,600,000 元**；固定四人（监督、演出、作画、脚本）；周薪依次 **44,600 / 45,200 / 42,800 / 44,600 元**，合计 **177,200 元/周**。
- #64 的旧独立审查与 2026-12-04 经济取证中出现的 **786,000 元/周 Runtime**、**880,000 元/周内容卡**均为历史口径，已由本次开局输入裁决取代，不得作为 M7 初始条件。历史逐周证据仍保留为当时样本，不追改其历史记录。
- 开局现金流样本的首作摘要、成员卡、现金流输入统一按 177,200 元/周；最高开局市场定金仍按 TV-小 170,000,000 × 55‰ = 9,350,000 元核算。M0 §14.19 为当前权威入口。
- 本次同步不等于长期经济平衡通过；相关工资、现金缓冲及经营参数仍按 [M7_TEMP] 处理，待获准的模拟校准。未启动 520 周正式模拟。

> 下方 2026-12-04 经济审查记录保留为历史快照；其中旧开局工资基线与当前 M7 正式输入不一致的部分，以本节和 M0 §14.19 为准。

## 首版交付窗口调整（历史决策，2026-11-27）

> 以下冻结记录仅反映首版提交前的资源安排，已被 2026-11-30 的 M7 恢复决策取代。

**首版交付截止为 2026-11-30 18:00。M7 暂时冻结，不纳入本次首版交付范围；首版交付前不启动正式 M7 验收。**

- 暂停 520 周全局模拟、路线比较、经济平衡、随机性体验校准、策略支配性、操作负担与终局体验的精细验收。
- #54–#65 数值议题继续推进，但首版前以体系完整、公式链路可运行、单位和口径一致为标准；允许暂定参数和占位区间，不因追求精确平衡阻塞交付。
- 当前开发与验收优先级转为：核心玩法闭环、关键经营流程、四场景前端可操作性、浏览器运行稳定性与发布验证。
- M7 的设计、Issue、模拟工具和未完成工作保留；首版交付后再恢复并确定正式模拟/平衡计划。冻结 M7 不代表取消，也不代表 M2–M6 自动完成。

## 首版提交后 M7 恢复（2026-11-30）

- 参赛帖已于 2026-11-30 发布并冻结：[《动画制作委员会》正式参赛帖](https://tianchi.aliyun.com/forum/post/1119515)。游戏可以继续更新，但不得与参赛帖中的作品定位、创作动机、玩法说明、使用说明和开发过程描述产生实质矛盾。
- 首个公开可玩的参赛版本已经提交。该提交建立公开体验基线，不等于 M6 全部出口标准通过；当前仍需按实际情况修复主流程、状态/财务正确性、存档和运行稳定性。
- **M7 已恢复推进**：立即开展公开版本基线审计、#63/#64 统一生产与经济模型校验、模拟场景准备和 M7_TEMP 参数盘点；在真实 Runtime/Oracle 输入一致后推进单线、轻资产多开、全社内多开三条 520 周路径比较与全局平衡。
- M7 继续覆盖策略支配性、随机体验、每周操作负担、长期成长和终局差异；模拟、自动化回归与人工试玩共同构成验收证据。不得用旧估算或 Mock 冒充真实经营结果，也不得暗改 DECISION_LOG / M0 已确认规则。
- M3 的 520 周压力测试证明长跑稳定性与状态不变量；M7 的 520 周模拟验证经营策略、经济和成长节奏，两者不可互相替代。限时资金危机周仍为独立未来候选，不因 M7 恢复自动纳入。

## #63 工期 / #64 经济的双运行时标定取证（2026-12-04）

- 按 2026-12-02 执行口径收口这两条议题**现在能做的部分**：不是调参，而是把"Runtime 与 TS Oracle 对同一输入结果一致"变成机器可执行。此前工期/产能链（70 点/人周、DEC-STAFF-008 两档定点倍率、4,800/2,100/580/1,520 锚点、监督五折、接手磨合）与经济链（阶段 2 刚性预检、阶段 3 流水、定金/投资/扣罚公式）**各自只有 C++ 一份实现**，JS 侧没有任何可独立复算的副本，验收只能靠人读代码。
- 新增两份逐位参考实现 `scripts/lib/production-oracle.mjs`、`scripts/lib/economy-oracle.mjs`，以及打真实 WASM 的 `scripts/production-calibration.test.mjs`（10 条）与 `scripts/economy-calibration.test.mjs`（8 条），已接进 `.github/workflows/v4-contract.yml` 的 `v4-contract` job（复用同一次 em++ 构建）与 `npm run test:calibration`。
- 关键取证（真实 `advance_week`，seed 20261207，开局四人）：专精裸产能 **248 点/周**；只啃不可外包核心项且关闭外包时 12 周实测逐周 **75–236 点**、合计 1,859 点，且**逐周逐工作项与同状态预览全等**（含接手扣减与剩余量钳制）。折损来自"周预算用专精能力、单项上限用工序能力"这条双口径，不是疲劳士气——任何 `常数 × 周数` 的产能估算都不成立。
- 推翻一条既有表述：标准 TV 的 10,600 点不可外包核心量里，**1,200 点位于可外包项的下游**（`composite`←`coloring`/`background`、`sound_mix`←`editing`、`delivery_master`←`sound_control`），完全不外包时核心项可排产上界只有 **9,400 点**。议题正文"10 集核心量 10,600 当前模型下可达但余量有限"在依赖链上不成立；正文归档的"开局四人 52 周 11,045.6–11,281.3 点"与两条实测序列都对不上，M7 输入须按 `outsourcing` 开关拆成两条重录。另记 `plan.outsourcing` 缺省是 `gap_fill` 而非 `none`：玩家不签约也会自动外包并扣款。
- 精度取证：`kernel.cpp` 全是 C++ 整除（向零截断），JS 写成 `Math.floor` 在 S_eff<30 的外推分支会多截 1——`S_eff=11` 处 429‰/428‰ 对应 **30 点 vs 29 点**，已用该样例守住截断方向；同时核实 `effective_ability_centi`（百分之一分）与 `capacity_permille` 内联的整点 `S_eff` **不是 ×100 关系**，不得互推。S_eff<30 的收口属 #55，本批不补造公式。
- 经济侧逐周对账全等：五桶回执 + 阶段 3 每条流水的 id/类目/金额/项目归属逐条吻合；Lv.0 锚点 786,000 + 200,000 + 60,000 = **1,046,000 元/周**；承制定金不抵扣不退款、委员会 10% 应付 5,600,000 抵扣定金后实付 4,200,000、外包只在签约周记一条负数预付流水，均无重复计入。核实 0.40（`supplier_douga_hi` 档）与 0.46（企划过滤保守价）确为两个并存常量，目录价区间 3,200–4,600 元/点。
- 登记三项待裁决（只取证、不改语义、不动契约文档）：① 专项打磨是阶段 2 预检的**第六项**刚性支出却没有回执桶，按 DATA_DICTIONARY §3.6"五桶之和＝预检合计"规划现金会少算 制作费×300‰；② 定金借用 `production` 类目且 `work_id=null`，回执 `costs.production` 与账本同类目之和不同口径（D-13 已登记）；③ **截止周强制交付没有可支付额封顶**，`runtime.cpp:4886` 的原子拒绝在现金不足时让公司**永久卡在同一周**——实测构造在余额 11,754,000 元即触发，重试两次同因、`status` 仍 `running`、一分未扣，同时落空 #63"完成或按规则失败"与 #64"失败路径原子"两条验收。
- 内容侧修正：`content/opening/starting_team.json` 原写"周薪等常量全部来自 Runtime 现值"，但它是四名员工卡口径 880,000 元/周，M0_CONTRACT_FREEZE:848 冻结的运行时名册是 786,000 元/周。本批只删掉这条假声明、写明分歧并加断言防回归；把哪套扶正属 #7/#8 开局名册归属。
- 清单同步：§7.1/§9.1/§9.3 补运行时现值登记表，§25.1 的 `BaseWP(S)` 候选曲线除 S=60 外与实现全线不一致（S=30：52 vs 45；S=100：120 vs 91），已标注作废、M7 输入一律取实现曲线。证据汇总见 [ISSUE63_64_PRODUCTION_ECONOMY_CALIBRATION_2026-12-04.md](../evidence/ISSUE63_64_PRODUCTION_ECONOMY_CALIBRATION_2026-12-04.md)。
- 验证：`node --test scripts/production-calibration.test.mjs` 10/10、`node --test scripts/economy-calibration.test.mjs` 8/8（真实 em++ 构建的 WASM）；`npm run test:v4` 346 例中 345 通过、1 例为 main 既有红灯（`#171 专项打磨上界`，main 推送 CI 同样失败，由 PR #239/#240 各自处置，本批未改 `scripts/v4.test.mjs` 以免撞车）；`validate:content-assets`、`test:content-assets` 4/4、`test:ledger-audit` 14/14、`check:docs` 通过（130 篇）。
- 停止线：未启动 520 周模拟、未据模拟结果调参、未改 M0/DECISION_LOG/DATA_DICTIONARY/契约形状 fixture、未新增命令或字段。#63/#64 保持 open——剩余是 M7 调参与 #6/#7 前置实现。

### 到期强制交付死锁修复（#63/#64，2026-12-04）

- 负责人 2026-12-04 选定「沿用 #120 封顶」口径，入册 DEC-FINANCE-002。`settle_project` 的 `forced_terminal` 更名 `cash_capped`；`advance_week` 到期周的自动结算（含已达门槛的 `completed` 与未达门槛的 `deadline`）与 `bankrupt/time_limit` 共用「现有现金 + 本次商业收入」上限：固定前置成本先封顶（超出记 `fixed_prelaunch_cost_waived`），剩余额度再收扣罚（超出记 `penalty_waived`），不产生欠款、递延或负现金；玩家主动 `deliver_work` 与 voluntary 主动关闭仍原子拒绝。
- 回归：`scripts/economy-calibration.test.mjs` 的「登记待裁决」死锁用例改为正向断言——结算周余额归零且非负、实付+豁免=名义扣罚、项目归档移出在制、下一周按 §14.7 破产终局而非重复 `INSUFFICIENT_FUNDS`；另补一条可达门槛项目在到期周自动交付时同样封顶的用例。
- 验证：`npm run test:v4` 375/375、`production-calibration` 10/10、`economy-calibration` 9/9；其余门禁（native/docs/content/ledger/audit）见 PR。
- 文档：DECISION_LOG §26 新增 DEC-FINANCE-002；DATA_DICTIONARY §3.6、EVENT_TERMINAL_SETTLEMENT §5–§7、NUMERICAL_PARAMETERS_CATALOG §9.2 与证据文档 §3.3/§7 同步；三项待裁决中 ① 由 #170 修复、③ 由本批修复，②（定金类目，D-13）继续保留登记。
- 停止线未越：#63/#64 的 M7 调参与 #59/#60 后置标定仍不在本批。

## 专项打磨、监督替补交接与 #171 收尾（issue #171，2026-12-04）

- 本节是 #171「员工系统重新设计」在 M7 模拟前的最后一批，按负责人同日四条裁决落地：打磨入口＝项目级开关 + 核心自动留人；打磨收益＝按设计基线候选全做、数值一律 `[M7_TEMP]`；撤回前置＝新增指定交接命令；统筹稳态＝视为既有机制已覆盖、只把数值留给 M7。决策记 DEC-STAFF-014，工程契约记 M0 §14.22。
- 专项打磨（设计基线 §10.3 / §11.1 第 3 档）：`works[].plan.polish: bool`（缺省 `false`，旧档不改语义）开启后，做完本职仍有剩余周产能的核心员工把额外工时投入已完结工作项；关闭时任一员工本周闲置并进入预览的 `releasable` 名单。`auto_flow=false` 时打磨不生效，玩家控制权优先。
- 新增 WorkItem 运行时账本 `polish_recovery_milli` / `polish_uplift_weeks` / `polish_quality_milli`（蓝图不声明、旧档缺省 0、出现即校验）：先修复赶工/低质协力/外包造成的质量稀释，最多恢复到实际打磨者的应有基准线（只进不退、不越线）；补齐后的下一周起才产生基准线以上拔高，按拔高周次 1000‰/500‰/100‰ 递减，单项累计封顶 +5000‰（+5 分）；两者与 `Q_item` 一起参与全片合成，仍受 105 硬上限 clamp，六维展示账本不被打磨改写。INV-31 扩充为五条账本非负、`polish_uplift_weeks ≤ polish_weeks`、`polish_quality_milli ≤ 5000`、未完成项必须全为 0。
- 成本与疲劳：打磨工时按本周制作费 `kPolishCostPermille`（300‰，`[M7_TEMP]`）计提，与刚性支出一起在阶段 2 预检、阶段 3 以 `category=production` 单独立账（流水 id 以 `.polish` 结尾，保持 INV-22 归因口径）；打磨者按「本周有产出」计入疲劳/士气，不另造惩罚；§12 未授权前不改动薪资与 Finance 分类。
- 只读投影与界面：`preview_next_week` 的 work 节点新增 `polish` 与 `releasable[]`，assignments 行新增 `polish` 与 `polish_preview{eligibility_permille,points,recovery_milli,uplift_milli,recovered}`，预估在状态副本上调用与结算同一份 `kernel::apply_polish`，不写状态；周回执 `report.works[].items[]` 对打磨行追加 `polish{points,recovery_milli,uplift_milli,staff[]}` 且 `points` 仍只统计正常产出。工作台新增「专项打磨」开关（含与自动流转冲突的提示）、预览表把打磨行标为「专项打磨 · 修复/拔高 +X 分」、已完结工作项显示打磨工时与质量增益、并列出「本职已完结，可申请撤回」名单。
- 监督替补交接（§11.3）：新增 M0 §5 命令 28 `appoint_supervisor(work_id, staff_id)`，命令面由 27 条增至 28 条（锚点仍保持 `view_event=22 / lock_offer=23 / upgrade_facility_expansion=24 / assign_work_item=26 / request_release=27`，新命令追加末尾）。资格判定复用开工定岗与 INV-27 的同一份 `supervisor_candidate_eligible`（职业通道 + 项目类型×规模 S 门槛，临时员工一律拒绝），不另立第二套准入表；交接原子写 `supervisor_staff_id` 与替补的 `assignment_work_id` 并清除该替补的 `item_locks`，失败只返回错误不写状态；旧监督降为普通成员后才可 `request_release`，在任监督仍受「不能直接撤空」保护。开启打磨且有有效安排时按 §11.3 视为「本周仍有有效工作」，撤回被拒。
- 统筹稳态（§10.1）按裁决「视为既有机制已覆盖，只留数值给 M7」：现行由监督岗半产能、主责带协力的统筹经验、团队默契降低接手磨合损失与 `S_sup` 参与质量修型表达，本批不新增独立的统筹波动字段。
- 既有缺陷 #224 收口（按 2026-12-04 负责人裁决的两条执行要求）：`scripts/browser-v4.test.mjs` 的双项目用例原先「先 detach 唯一监督再招替补」违反 M0 §14.8 的岗位锁定守卫，属测试剧本过期而非运行时缺陷，守卫语义保持不变。现已改为裁决要求的顺序——先断言无合格替补时调离在任监督被 `INVALID_PHASE 监督关键岗位锁定` 拒绝（保留独立反面场景），再按命令 25 转职 + 命令 28 `appoint_supervisor` 完成 work_01 的合格替补补位，之后才 `assign_staff(null)` + `dismiss_staff` 调走并解雇原监督，随后从招聘池补一名监督并开工承制企划；命令失败信息统一附带周次、公司状态、各项目 `status/监督` 与员工 `职业/雇佣/归属` 的状态摘要。浏览器状态里没有现成满足 tv 门槛的第二名监督，夹具把转职候选的七维抬到 75、潜力 100 作为「高能力候选」的等价前提，职业通道与 S 门槛判定仍由核心执行（与原生/WASM 用例同一做法）；创始监督在解雇前真实参与一周制作，交付团队快照才会留名。该套件由长期 7/8 恢复为 8/8，第二条裁决（接入 CI、显式 Chromium）见下一节「Finance、多项目契约与资金错误信封收口」的 #224 条目。
- 验证（合并 main 至 `359ba83`，含 #226 六阶段映射、#229 `package_episode`、#230 `grade_cap` 与 #231 契约裁决后的最终计数；最后两个 main 提交仅改文档）：原生 `npm run test:native` 151/151（新增 `V4StaffPolish` 8 条 + `V4StaffHandover` 2 条）；真实 em++ 构建后 `npm run test:v4` 346/346 通过（含新增 4 条 WASM 用例：开关与撤回前提、上界与封顶、存档边界与畸形输入、命令 28 原子性）；`npm run audit:v4` 通过（80 形状 / 30 条可观测成功回执 / 28 条命令，新增 `appoint_supervisor=28` 编号断言与打磨样本；§5 仍 28 条，绑定入口因 #229 的 `package_episode` 兼容增量增至 38 个）；`npm run typecheck` 无错；`npm run test:unit` 451/451、17 个文件（`gameV4.test.ts` 新增 2 条真实 WASM 走前端严格 Schema 的用例、`V4Workbench.test.tsx` 新增 3 条界面用例）；`npm run check:docs` 通过；`npm run test:browser:v4` 8/8（Edge 与 `BROWSER_CHANNEL=chromium` 各跑一次）。本机未跑 `npm run build` / `verify:dist` / `test:browser`（v3）—— 本机 `.tools/emsdk` 缺 `scripts/build-core.mjs` 期望的 Emscripten 4.0.23，本批未改 v3 核心与素材，由 CI 的 `browser-verification` job 覆盖。
- 留给 M7（不得对外宣称已定稿）：每周有效工时换算、修复每点系数、拔高递减与尾部值、外岗折扣、费用千分比、单项封顶、§11.1 流转优先级权重等全部 `[M7_TEMP]` 数值，以及四名单独的设计（§13「四名初始员工继续按 #171 原边界暂缓」的其余项）。模拟器运行与调参须待负责人明确「开启 M7 模拟器验证」。

## 项目来源分轨：员工原创提案卡与市场 Offer（issue #235，2026-12-04）

- 按负责人 2026-12-04「裁决二」落地，决策记 DEC-PLAN-002：员工原创提案走原创企划卡通道（新增 `market.staff_proposal` 槽与 M0 命令 29 `review_staff_proposal`），玩家自主原创继续走 `create_custom_offer`，改编与其他外部商业合作一律走市场 Offer。两条原创来源共用 `build_custom_draft` 同一段经济口径，采纳后由既有 `start_work` 委员会模式立项，制作/交付/归档路径不分叉。
- 内容侧新增 `scripts/build-project-catalog.mjs` + `scripts/lib/project-content.mjs`，只打包 `source_type="original"` 且规模有已注册蓝图的企划卡（当前 6 张）；11 张改编卡与 3 张 `blueprint_status=pending`（TV-大、剧场版）在构建期显式排除并打印原因，不进四槽市场。
- 提案供给予 `(seed, week)` 坐标确定性：`stream=market`、`purpose=hash("staff_proposal")`、子坐标 0=节奏门 / 1=卡片 / 2=提案人；提案人取在册核心员工按 id 定序。节奏 1/3、窗口 4 周与 `kDraftMinReputation=120` 均为 `[M7_TEMP]`，归 #59/M7；`scripts/lib/project-content.mjs` 的 `staffProposalFor` 是同一式的 TS 镜像。
- 待确定设计点的结论：①提案人由在册核心员工确定性产生；`content/opening/starting_team.json#recommended_opening_projects` 指向改编卡，属市场 Offer 轨，不接入本通道。②企划卡只投影作品设定，卡上 `contract_budget` / `deposit_rate_permille` / `target_quality` 不作为数值权威——采纳时一律按 DEC-PROD-006 矩阵行与已注册蓝图现算；改编卡接线进 Offer 时同样以矩阵为权威，卡值只作设定展示。③`genre` ↔ `heat` 词表不扩列也不新增映射表：企划卡题材（daily/scifi/sports）不在 `market.heat` 的四键（sf/drama/family/romance）内，未命中时沿用既有 `heat_factor` 的中性 1000‰，口味映射待内容标定。④`modify` 只开放规模与风格，采纳时按新规模重算预算、工期、定金与工作量。
- 验证（合并 main `27f32d0` 后重建真实 WASM 实测）：`test:v4` 373/373（含 9 条 `裁决二：…`）、原生 ctest 156/156（含 `V4StaffProposal.AdoptModifyRejectShareTheCustomDraftEconomy`）、`test:calibration` 18/18、`audit:v4` 通过（86 形状 / 30 回执 / 29 命令）、`validate:market` 35/35、`test:market` 35/35、`validate:recruit` 19/19、`validate:content-assets` 通过、`test:ledger-audit` 14/14、`typecheck` 无错、`check:docs` 通过（133 篇）。

## Finance、多项目契约与资金错误信封收口（#225、#227，2026-12-04）

- **#225 已关闭**：PR [#231](https://github.com/zhengmin486/anime-production-committee/pull/231)（合并提交 `96579d7`）将 `INSUFFICIENT_FUNDS.gap` 正式登记为失败信封唯一可选键。前端现在透传缺口金额并显示于工作台；`audit:v4` 校验合法 `gap` 及非法额外键，避免合法业务失败被误报为 `INVALID_RESPONSE`。
- **#227 已关闭**：同一 PR 将七项 Finance / 多项目裁决落地。退款流水改为负数现金流出，项目流水净额与 Archive profit 对齐；延播费继续归入 `production`，事件不产生正向现金，商业分成共用类目，首版不建跨周应收状态；`Staff` 继续作为员工项目归属唯一所有者，撤回仍在本周结算末尾生效。
- 权威文档、fixture、Runtime、WASM/原生测试及审计脚本已同步；决策登记见 DECISION_LOG §26（`DEC-FINANCE-001`、`DEC-CONTRACT-001`）。合并后实测：`test:v4` 342/342、原生 C++ 141/141、`audit:v4` 通过、`test:ledger-audit` 14/14、`typecheck` 无错、`check:docs` 通过（129 篇）。
- 旧存档影响：带正数 `contract_refund` 流水的存档会被新 INV-17 方向校验拒绝；按 DEC-STAFF-012，不新增兼容迁移。
- **#224 已收口（PR #233，同日）**：M0 §14.8 监督补位守卫保持不变；`scripts/browser-v4.test.mjs` 改为「先断言无合格替补时调离被拒 → 转职 + 命令 28 安排合格替补 → 再调走/解雇原监督」并保留正反两面用例，命令失败附状态摘要；`npm run test:browser:v4` 已接入 `.github/workflows/asset-browser.yml` 的新 job，通过 `BROWSER_CHANNEL=chromium` 显式使用 Playwright Chromium。本地 Edge 与 Chromium 两种内核均 8/8；PR #233 的 Chromium 浏览器端到端 job 已通过，8 项 CI 全绿，#224 已关闭。
- PR [#233](https://github.com/zhengmin486/anime-production-committee/pull/233) 已 squash 合并（main `dabd158`），#171 已关闭；8 项 CI 全绿，本地 `test:native` 151/151、`test:v4` 346/346、`test:unit` 451/451、`test:browser:v4` Edge/Chromium 各 8/8。命令 28 `appoint_supervisor`、专项打磨与预览/回执已落地，M0 §14.22 / DEC-STAFF-014 为权威记录。
- 本批未启动 520 周正式模拟，继续遵守 M7 停止线。

## 工作项级人工指派、自动流转开关与玩家侧撤回（issue #171，2026-12-04）

- 按员工系统设计基线 §11.2/§11.3 补齐此前唯一登记的运行时缺口：新增 M0 §5 命令 26 `assign_work_item(staff_id, item_id|null)` 与命令 27 `request_release(staff_id)`，命令面由 25 条增至 27 条（编号锚点 `view_event=22 / lock_offer=23 / upgrade_facility_expansion=24` 不变，新命令追加在末尾以免重排既有行）。
- 新增字段：`works[].plan.auto_flow: bool`（缺省 `true`）、`works[].plan.item_locks[]: {staff_id, item_id}`、`works[].released_staff_ids: string[]`。三者都只在读取缺省时补默认（沿用 `plan` 既有缺省口径），类型不符直接拒绝。
- 优先级实现口径：`auto_flow=true` 时指派锁把该工作项提到这名员工候选序列最前，溢出产能仍按 §11.1 默认顺序投放；`auto_flow=false` 时只投被指派的工作项，未指派员工本周闲置但周薪照结。预览与结算共用 `kernel::allocate`，不存在两套排序。
- 锁的一致性：跨项目调动、解雇、项目中止与撤回结算都会清除该员工的锁；INV-01 拒绝空 id、同一员工两条锁、幽灵员工与跨项目工作项。
- 撤回按 §11.3 只做「登记」：命令当周仅写 `release_after_week`，产能/成长/工资仍按原归属结算，周末结算清空归属并写入 `works[].released_staff_ids`；在任监督、临时员工、未归属、本周仍有有效工作、同作品已撤回过均拒绝。
- 前端工作台：制作中项目的员工行新增工作项下拉（含「自动流转」即清除指派）与「申请撤回」按钮，计划行新增「自动流转」开关；关闭后给出「未指派员工本周闲置但工资照发」的说明，下周预览同步显示指派人数与锁状态。
- 当时仍未实现，不得对外宣称完成：专项打磨与下游协力对撤回判定的完整影响、监督替补交接流程、§11.1 流转优先级权重与各类产能/成长数值——数值继续标 `[M7_TEMP]`，留待 M7 标定。其中前两项已在同日的「专项打磨、监督替补交接与 #171 收尾（issue #171，2026-12-04）」一节补齐。
- 验证（合并 main 后的最终计数）：原生 C++ 用例新增 7 条，`npm run test:native` 141/141 通过；用 `.tools/emsdk` 的真实 em++ 构建 v4 WASM 后，`npm run test:v4` 335/335 通过（含本批 5 条新用例）、`npm run audit:v4` 通过（80 形状 / 27 命令 / 29 条可观测成功回执 / M7 场景命令 10 条 / 26 条不变式有断言，命令编号断言含 `assign_work_item=26 / request_release=27`）；`npm run typecheck` 无错、`npm run test:unit` 434/434（`V4Workbench.test.tsx` 31 条，新增指派下拉、自动流转开关与撤回状态 3 条界面用例）、`npm run check:docs` 通过。
- 界面实机验证（Edge headless + `build:v4 web` 真实 WASM 包）：委员会立项后 4 名在册员工均出现「工作项指派」下拉与「申请撤回」按钮；关闭自动流转后预览面板标注「人工指派 N 人 · 自动流转已关闭…」，指派后预览表把该员工的流转原因显示为「人工指派」；对未指派员工点撤回出现「已登记撤回」，存档回读 `plan.auto_flow=false`、`item_locks=[staff_ka → work_01.common.series_composition]`、`staff_anim.release_after_week=0`；推进一周后 `released_staff_ids=["staff_anim"]`、该员工回到公司空闲且指派保留，控制台无报错。
- 本批发现的两项既有缺陷后续分别跟踪：① `npm run test:browser:v4` 的监督补位用例过期，已拆为 Issue #224，其测试重排与 CI 接入随同日的「专项打磨、监督替补交接与 #171 收尾（issue #171，2026-12-04）」一节（PR #233）落地收口；② `INSUFFICIENT_FUNDS.gap` 错误体与前端 Schema 不兼容，已由 Issue #225 / PR #231 修复并关闭，不再作为当前缺陷。

## 企划市场矩阵驱动生成（issue #6，2026-12-03）

- 按 DEC-PROD-006 矩阵补齐 6 份非 TV 蓝图（OVA-小/中/大、短篇-小/中/大），`validate:blueprint` 现逐份校验 `docs/blueprints/` 全部 9 份。矩阵原表 OVA-中 的公共制作 2,800 与同行总量 5,000、不可外包 1,960 互相矛盾，本批按该行自身算术取 800 点（800 + 2×2,100 = 5,000、800 + 2×580 = 1,960）并写进提交说明与蓝图锚点；**DECISION_LOG 表格数值仍待负责人裁决同步**。工作项级拆分是由 `scripts/derive-scale-blueprints.mjs` 按总量派生的 `[ASSUMPTION]` 候选，不是内容侧已确认的工序拆分。
- 运行时 `generate_offer`/`weekly_market_step` 不再硬编码 TV-小：改为消费矩阵格 + DEC-MARKET-003 坐标微扰（工作量 ±8%、制作费 ±10%、工期 ±2 周）与写入前两道硬过滤（阶段产能可达 90% 上界、80% 毛利保底制作费），Offer 落盘新增 `tier/matrix_cell/total_work/non_outsourceable_work`；C++ 与 `scripts/lib/market-oracle.mjs` 逐位一致，市场用例 `MC-22~MC-24` 固化该口径。
- IP 上门企划按 15% `[M7_TEMP]` 坐标概率进入四个市场槽位并冻结 10% 档定金；提案与原创草稿按 `scale` 映射到已注册代表格，`create_custom_offer(scale="movie")` 在剧场版蓝图未注册前返回 `INVALID_INPUT`。
- 内容目录同步：`content/templates/project_templates.json` 24 套与 `content/projects/` 12 张企划卡的 `blueprint_id` 归位到矩阵格，无蓝图可引用的 TV-大/剧场版三格显式标 `blueprint_status="pending"`，`scripts/validate-content-assets.mjs` 改为按状态校验并核对集数与基线工作量。
- 变基到 `origin/main@3b79773` 时的口径取舍：该提交把语料命名写进了 `market-oracle.mjs` 的 `generateOffer`，而 `generateOffer` 的定义是 runtime `make_offer` 的逐位镜像（`main@3b79773` 的 `runtime.cpp:1125` 仍是 `genre_scale_week_index` 合成名），本批保留合成名以免镜像失真，语料命名继续只用于内容侧 `generateOfferFromMatrix`；该提交同时删除了 oracle 的 `generateProposal`/`proposalChance` 导出，使 main 上 `scripts/v4.test.mjs` 直接 `SyntaxError` 无法加载，本批恢复该导出。若要让运行时也用企业语料名，需要一次独立的 runtime 改动加等价测试。
- 市场竞争按 ④类包 A 的 R1 路线落地（负责人 2026-12-03 口头确认）：`weekly_market_step` 补满空槽后注入竞品名册 `market.competitors`（≤2 家，`{id,name,focus_genre,pressure_permille}`，由 `(seed, week, market, offer_gen, index ≥ market_cap*16)` 坐标派生，不新增 purpose、不与企划坐标冲突）+ `last_competition_round` 游标。挤压**只抬同赛道未锁定企划的 `min_reputation`**（2..5 点/轮，封顶 120），预算/工期/工作量/定金不动；抬升前先复核 DEC-MARKET-001 两槽下限，守不住就跳过。席位概率 65%、强度 200–500‰ 全部 `[M7_TEMP]`，DA §2.3 H1 的"30 家竞争公司"与竞品对抗结算不在本批。
- 伙伴获取按 ④类包 B 的 R1 路线落地：名册从代码常量迁到 `content/partners/*.json`（6 家），`scripts/build-partner-catalog.mjs` 打包成 `partner_catalog_generated.cpp`；state 仍只投影 M0:99 的 8 个权威字段，目录元数据 `catalog_order/unlock/note` 不入档。**门槛轴从"关系分"改为"公司声望"**：`relationship` 在事件效果与交付沉淀两处都 clamp 到 0..100（M0:577 的事件关系效果还要求带来源伙伴），且交付沉淀只发给已在委员会中的伙伴——未解锁伙伴进不了委员会，以关系分为门槛既不可达又自锁，原建议的关系分梯队落不了地，改用声望 105/115/130（`[M7_TEMP]`），周结算阶段 7 翻 `unavailable → known`，零新增命令/字段/错误码，可合作性沿用既有 `start_work` 的 `MODE_NOT_ALLOWED` 守卫；`create_custom_offer` 与外部提案的 `committee_candidates` 因按 `status=="known"` 过滤而自动增长。伙伴主动邀请、诉求事件仍未实现。
- 等价与用例：新增 `scripts/lib/partner-oracle.mjs`（名册投影 + 解锁参考实现），`scripts/v4.test.mjs` 增 4 条（名册与 oracle 逐字段一致且不泄漏目录字段、未解锁伙伴被 `MODE_NOT_ALLOWED` 拒绝且哈希零变化、门槛在周结算时生效并解锁候选/委员会成员、seed 42 逐周市场步与 oracle 竞品挤压逐字段一致——该存档第 15 周破产走阶段 2 提前返回，故比对 14 周后收尾）；`scripts/market.test.mjs` 增 5 条竞品属性用例；`docs/fixtures/market_cases.json` 增 `MC-25~MC-27`（坐标 (42,7) 手算门槛 5/12/0/0/120、DEC-MARKET-001 下限守卫、空轮次沿用名册）；`validate-content-assets.mjs` 补伙伴目录渠道唯一与门槛可达性检查。
- 构建接线两处补修（跑 `test:wasm`/`test:native` 才暴露，`build:v4` 的单文件列表掩盖了它们）：`packages/game-core/CMakeLists.txt` 的 `game_core_v4` 源列表缺 `partner_catalog_generated.cpp`，em++ 链接期报 `undefined symbol: apc::v4::partner::embedded_partners()`，已补；`scripts/build-blueprint-catalog.mjs` 改为按码点切成 ≤8000 字符的相邻原始字面量输出（MSVC 对单个字面量有隐式长度上限，超限报 C2026"字符串太大，已截断尾部字符"，非 TV 蓝图入库后体量已越界，native 构建因此红），拼接后的 JSON 内容与分段前逐字节相同。
- 契约文档同步（待负责人复核）：M0 §3 的 `MarketState` 把 `last_competition_round` 从 reserved 移到 authoritative 并写明竞品名册形状与"只抬门槛"边界，`Partner` 行写明目录化与声望门槛；`DATA_DICTIONARY_V4.md` §3.10 增两段现状说明、§8 登记 D-17/D-18；`docs/fixtures/v4-contract-shape.json` 的 `empty_at_initialize['state.partners']` 从 3 家改 6 家。DECISION_LOG 条目未擅自补写，草案见 PR 正文（两条拟号已于 2026-12-04 收口时补写为 §27，见下一小节）。
- 本地验证（`.tools/emsdk` 真实 WASM/node 构建，修复 `3b79773` 的 oracle 回归后重跑）：`npm run test:v4` **313/313**、`npm run test:market` 32/32、`npm run validate:market` 27/27、`npm run validate:opportunities` 通过（5 类）、`npm run test:opportunities` 7/7、`npm run test:suppliers` 4/4、`npm run test:recruit` 19/19、`npm run validate:recruit` 16/16、`npm run validate:blueprint` 9/9、`npm run validate:content` 通过、`npm run audit:v4` 通过（80 形状 / 25 命令 / 2 reserved）、`npm run typecheck` 无错、`npm run test:unit` 422/422、`npm run test:wasm` 21/21、`npm run check:docs` 通过（121 篇 / 3 ADR / 33 唯一 canonical）。`validate-content-assets.mjs` 仍为 115 项既有错误（事件模板正向 `funds` 等，属 #186 内容侧），无伙伴目录与蓝图相关新增。
- 修掉三条 CI 红（都是 `3b79773` "as-is" 导入 #186 v2 归档时打回的 main 回归，非 #6 引入，但挡住了本 PR 的门禁）：
  1. `scripts/lib/recruit-oracle.mjs` 恢复 `reputationTier` 导出（阈值与 `runtime.cpp` 的 `reputation_tier` 同源），`scripts/lib/opportunity-oracle.mjs:2` 的导入不再 `SyntaxError`。
  2. 招聘池 oracle 回到与 runtime 逐位一致：`generateCandidate` 姓名恢复 `role_week_index`（人名池只在 `generateCandidateFromTemplate` 内容侧保留——接进招聘池需要新增 `sub(10..12)` 坐标，属随机协议变化且无契约与决策依据）、补回 M0:869 必填的 `release_after_week: null`、`rotatePool` 输出恢复 `[...regularPool, ...scouts]`（M0 规定 pool 只含 regular/scout），并清理随之失效的 `takenNames` 传参。此改动只动参考实现，运行时行为与存档不变。
  3. `docs/` 根目录回归文件归位：删除与 `docs/status/CONTENT_ASSET_INVENTORY_ISSUE186.md` 正文逐字重复的根副本，`ISSUE_186_REMEDIATION_AND_VERIFICATION.md` 移入 `docs/status/` 并补 front matter，`docs/README.md` 索引补一行。
- 仍红的 native 单测（不在 CI 内）：本批 `npm run test:native` 为 **121/124**，失败 3 条 `V4CommercialRecords.TimelineUsesArchiveOrderAndExcludesSuccessRewardFromCompanyRevenue`（`packages/game-core/tests/game_core_test.cpp:2459`）、`V4CommercialRecords.RejectsMalformedArchiveAndAtomicOverflow`（:2597）、`V4ArchiveTeamSnapshot.AcceptsLegacyShapeAndRejectsMalformedDetails`（:2504）。在只 checkout `origin/main@3b79773` 的临时 worktree 重跑，ctest 失败清单与断言行号逐条相同（同样 3/124），前、后两条都是同一条 INV-22 `archive.works[].costs.distribution 与流水不一致: work_01` 溢出到不同用例，第三条则是该不一致让 `commercial_records` 先返回别的 `INVALID_STATE` 文案；属他人模块既有债务，本批不代改。
- 仍属第④类裁决、未擅自实现：不可外包比例 ±5% 的可表示性、剧场版独立建模、TV-大 是否注册、竞品规模到 DA H1（30 家）的对抗式分账。

- CI（PR #202，merge commit `5996f92` = `f807eb8` 合入 `3b79773`）与本机一致：`test-and-simulate`、事件内容校验、招聘 Oracle 测试 pass；`v4 契约测试（WASM）` 报 `# tests 313 / # pass 306 / # fail 7`，7 条即 `not ok 225/226/227/229/256/257/258` 招聘池既有漂移，本批 4 条用例 `ok 310~313` 全绿；`市场规则 Oracle 与契约用例` 在 `validate:market` 27 条全 PASS 后挂于 `validate:opportunities`（`scripts/lib/opportunity-oracle.mjs:2` 导入 main 未导出的 `reputationTier`，main 同一步骤同样红）；`文档结构与链接` 为上述 #186 两份文档的 3 条既有违规。main 侧对照：`v4 contract tests` 在 `3b79773` 的推送运行里是 `not ok 1 - scripts/v4.test.mjs / # tests 1 / # fail 1`（套件无法加载），`docs check` 同样失败。`d9b747e` 的重跑仍是同样 3 项红（`v4 契约测试（WASM）`、`市场规则 Oracle 与契约用例`、`文档结构与链接`）/ 3 项绿，确认与那条 docs-only 提交无关；三条红已按上一节修复并转为本 PR 绿灯，合并前以新一轮 CI 为准。
- 议题 #6 已按"分支 + PR + 议题评论"交付：<https://github.com/zhengmin486/anime-production-committee/issues/6#issuecomment-7356648170>（含 A/R1、B/R1 实现要点、竞品坐标域与企划域不相交论证、门槛轴由 relationship 改公司声望的实测依据、真实验证结果与第④类残留裁决包）。

### 议题 #6 收口与关闭（2026-12-04）

- 规则入册：负责人 2026-12-04 裁决由本批补写 [DECISION_LOG §27](../decisions/DECISION_LOG.md)——`DEC-MARKET-006`（同赛道竞品只挤压 `min_reputation`，不参与资金与制作结算）与 `DEC-PARTNER-001`（伙伴名册目录化、解锁门槛建在公司声望）。M0 §3 `MarketState` 的 `competitors`/`last_competition_round` 口径已随 PR #202 上档，本批不再改 M0 措辞。
- **不可外包比例 ±5% 移交 #59**：DEC-MARKET-003 的四条微扰里已接入工作量 ±8%、制作费 ±10%、工期 ±2 周，第四条未接入——当前不可外包量随总工作量同比例缩放，比例本身无独立随机。已在 DECISION_LOG §27 的"未接入轴登记"记录实现缺口与阻塞条件：接入需为比例分配独立坐标，且必须与 #182 高规格夹具 `MC-28~MC-31` 的既有期望值同批重算，故留待 #59 市场数值标定一次改完，避免两次动基线。本轮不改 runtime、不改 oracle、不改夹具。
- 合作关系生命周期判定为已满足验收：获取（声望门槛 `unlock_partners`）→ 可进入项目委员会（`start_work` 的 `MODE_NOT_ALLOWED` 守卫）→ 交付后关闭委员会 → 关系与作品记录按所有权沉淀（Archive 与伙伴 `history` 同源）。**伙伴主动邀请、诉求事件、流失/解约**需要新 M0 命令、`Partner.status` 枚举扩展与新存档字段，属新的契约变更，另立 [#237](https://github.com/zhengmin486/anime-production-committee/issues/237) 跟踪，不作为 #6 的未竟项。
- 主线同步复验（`main@28c33ab`，已含 #182 高规格矩阵变体 `30bb44d`、#231 契约裁决、#232 内容接入、#233 打磨交接）：`test:v4` **345/346**、`npm run test:native` **151/151**、`npm run audit:v4` 通过（80 形状 / 28 命令 / 2 reserved）、`test:wasm` 21/21、`validate:market` 35/35（含 MC-25~27 竞品用例）、`test:market` 35/35、`test:suppliers` 16/16、`validate:content-assets` 通过、`check:docs` 通过（129 篇）。#6 的 4 条用例与伙伴/竞品用例全绿，本批未新增红灯。
- 该 1 条红与 #6 无关：`#171 专项打磨上界：修复不超过主责基准线、拔高封顶 +5 分、多周仍稳定`（`scripts/v4.test.mjs:9385`）在 `advance_week` 处收到 `INVALID_PHASE 存在 1 条未查看事件`——#232 事件扩容后该种子会弹出事件，而用例未先查看。main 的代码头 `17d4515` 上 CI 同样报 `v4 契约测试（WASM）` 与 `browser-verification` 两项失败，属 #171/#13 交接后的既有回归，本批按归属不代改，只做记录。
- 上一节记录的 `test:native` 121/124 三条 INV-22 红已由 #51/#52 的账本收口（`f75daae`/`96579d7`）修掉，且原生测试已进 CI（`0e0b6da`）。

## 预览扩展：产能缺口与外包计划量（issue #171，2026-12-03）

- `preview_next_week` 每个在制项目新增 `outsourcing {strategy, remaining_weeks, staffed, gap_total, items[]}`；`items[]` 逐项给出剩余量、周需求（`pace × 策略倍率`）、预计社内投入、已签合同周覆盖与计划外购量。
- 缺口公式从阶段 5.5 抽成 `compute_outsourcing_needs`，**周结算与预览共用一份**，避免各写一套导致玩家看到的缺口与实际签约漂移。预览只把「本周已产出」替换为「预计社内投入」，预计投入与 `apply_production` 同口径（接手磨合扣减 + 剩余量封顶）。
- 边界：`strategy=none` 或无人归属时核心不会自动外购，`items=[]`、`gap_total=0`，界面给出口径说明而不是伪造缺口；`gap` 是「本策略下计划外购量」，实际签约还受现金与供应商剩余产能限制，且已签合同下周交付含可靠性随机（延误/返工），因此缺口可能偏保守。
- 界面：「下周安排预览」新增「产能缺口」表，仅列 `gap>0` 的工作项，标题显示外包方针、剩余周数与计划外购合计。
- 验证：原生 127/127（新增用例覆盖只读、公式逐项对齐、`none` 时为空、实际签约量不超过预览缺口）；`V4Workbench.test.tsx` 28/28；契约用例新增 1 条，`v4 contract tests (WASM)` 与 `audit:v4` 由 CI 执行。

## 团队默契首版（issue #171，2026-12-03）

- 按设计基线 §9.3 的「复用实际参与/Archive 履历、不建复杂社交模拟」，首版用**派生计算**实现，不新增存档字段：统计当前团队成员在同一部 Archive 作品中共同出现的次数，`synergy_permille = min(200, 共同交付数 × 50)`（`[M7_TEMP]`）。
- 效果只作用于「接手他人已开工工作项」的一次性磨合损失：`handover_loss = 250‰ × (1000 − 默契) / 1000`，不增加能力、不提高基础质量、不突破质量上限，也不与磨合扣减重复计奖。
- 未做：作者评级（A 级以上）过滤、关键主创判定、逐对计算、默契衰减与高压风险减免，均留待 M7 标定；当前不按评级过滤已在数值目录标注为候选差异。
- 暴露：`preview_next_week` 每个项目新增 `synergy_permille`，工作台「下周安排预览」显示「团队默契 N%」。
- 验证：内核映射与上限、真实流程「两人共同交付一部 → 新项目默契 5%」由原生用例覆盖；契约用例断言无履历时默契为 0。

## 下周安排预览与自动流转可解释（issue #171，2026-12-03）

- 新增只读查询 `preview_next_week(state)`：核心用与周结算阶段 5 **同一套** `order_candidates` + `allocate` 预演下一周「员工 → 工作项」投入，返回点数、流转原因与排序档位；不修改状态、不消耗随机数、不进入 M0 §5 玩家命令面。
- 流转原因限定为：继续本职 / 跨集同岗 / 同阶段补位 / 下游协力 / 回补上游 / 转入本项目 / 首次投入 / 补位；排序档位为：定向目标 / 未达门槛 / 阶段推进。界面在同一处标注「按当前进度预演，实际以周结算为准」，预测值与结算值分开。
- 工作台「制作与外包」的项目面板新增「下周安排预览」：展示员工、工作项、预计点数、流转原因与排序档位，并提供「重算」。
- 本节当时未实现「关闭自动流转」开关（缺少工作项级人工指派命令，单独加开关会产生无意义指派状态）；该缺口已在 2026-12-04 按员工系统设计基线 §11.2/§11.3 的裁决范围补齐，见上文「工作项级人工指派、自动流转开关与玩家侧撤回（issue #171，2026-12-04）」。
- 验证：`npm run typecheck` 通过；`V4Workbench.test.tsx` 27/27（新增预览面板用例）；契约用例新增 2 条（只读且与结算同源、跨集同岗原因），由 `v4 contract tests (WASM)` 执行。

## 原生 C++ 测试夹具修正与 CI 接入（2026-12-03）

- 修复长期红色的 3 条 native 用例：`V4CommercialRecords.TimelineUsesArchiveOrderAndExcludesSuccessRewardFromCompanyRevenue`、`V4CommercialRecords.RejectsMalformedArchiveAndAtomicOverflow`、`V4ArchiveTeamSnapshot.AcceptsLegacyShapeAndRejectsMalformedDetails`。
- 根因是夹具自身不自洽：它们把真实交付产生的 Archive 记录搬进 `v4_empty_ended()`，而该状态没有对应的 Finance 发行成本流水；INV-22 要求 `archive.works[].costs.distribution` 与流水逐笔对应并校验 M4 分账/渠道形状，因此拒绝读取。运行时校验本身没有问题。
- 改法：投影与快照类用例改为用真实交付/中止 + `end_company` 构造状态；需要多条归档时用 `v4_clone_archive_record` 连同发行成本流水一起克隆并同步余额；溢出用例改用自洽的「bd 渠道 + 合同模式」记录推到 int64 上限，保持 `costs.distribution` 与账本一致。
- 结果：`npm run test:native` **124/124** 通过（修正前 121/124）。
- 新增 `.github/workflows/native-tests.yml`（Ubuntu + g++ + Ninja），把这套原生用例接入 CI。此前 CI 只跑 WASM 契约，原生套件无人执行，夹具与新增 INV-22 校验脱节后长期未被发现。

## 默认工作台与原型差异审查（issue #170，2026-12-03）

- 审查报告 `docs/reviews/WORKBENCH_PROTOTYPE_DIFF_2026-12-03.md` 完成默认 V4 工作台与原型逐面差异对照，基线 `main@af50a37`，只做反馈可见性与读模型衔接。
- 补齐 8 项核心已有但工作台未消费的字段：工作项周产出明细（`works[].items`）、自动外包签约（`outsourcing_plan`）、员工周结算（`staff`）、交付结算（`settlements`）、到期事件自动执行（`events.expired`）、破产预检缺口（`bankrupt`/`gap`）、供应商目录字段、市场卡片声望门槛/热度/锁定期/定金。
- 明确不实现 8 项占位字段：`runwayWeeks`、`committedNextWeek`、`plannedCompletion`、`audienceExpectation`、`planGaps`、`conflicts`、`risks`、`departure_warning`（恒为 null/[]，或核心从未置真）。
- 修正原型一处缺陷：员工周回执的疲劳/士气增量用当前状态自减恒为 0；工作台改为展示核心结算后的绝对值并标注口径。
- D 类 4 项（瓶颈预测阈值、现金可支撑周数明细、外包质量上限展示、冲突提示优先级）仍需先统一口径，裁决前不实现前端派生预测，避免另造公式。
- 验证：`npm run typecheck` 通过；`V4Workbench.test.tsx` 25/25 通过（新增 3 条）。

## 跨系统反馈可解释性（issue #170 D 类裁决落地，2026-12-04）

- 负责人 2026-12-03 在 #170 的 D 类裁决给出统一口径：展示经营信息、风险后果与可采取的行动，不暴露底层公式、内部阈值和冗余精度；复用 Runtime 既有事实，不另建平行预测公式。本批只做到「M7 模拟前」：实现、验收与文档齐备，未运行 520 周模拟、未据预演调参。
- 核心只改两处：① `preview_next_week` 新增只读 `cash` 节点（充足性、粗略续航档、主要压力来源），与 `advance_week` 阶段 2 刚性预检共用同一份 `compute_rigid_weekly_costs`（DEC-FIN-003），不是第二套公式；② `report.funds.costs` 由五桶补为六桶，新增 `polish`——此前专项打磨费已入账写流水但没进回执分桶，导致现金变化与各桶之和对不上，属既有对账缺陷，本批同批修复。
- 工作台消费：新增「下周就绪提示」面板（现金续航结论 + 按影响排序的冲突列表，可一键跳到对应分区）；瓶颈预览改为默认只给影响分级、精确缺口表收进可展开明细并移除公式说明；外包面板增加按供应商质量档位与本作目标质量的定性说明，不显示 700‰ 封顶阈值；Archive 卡标注外包覆盖较高集数的封顶 B 与改善方向；本周结算补「专项打磨」桶。
- 零新增玩家命令、零新增存档字段、零新增错误码；规则记录见 [M0 §14.23](../canon/M0_CONTRACT_FREEZE.md)，决策见 [DEC-FEEDBACK-001](../decisions/DECISION_LOG.md)，字段形状见 [DATA_DICTIONARY §3.9](../canon/DATA_DICTIONARY_V4.md) 与 `docs/fixtures/v4-contract-shape.json`。
- 验证：真实 WASM `npm run test:v4` 374/374（含六桶对账与 `cash` 用例）、原生 `npm run test:native` 156/156、前端 `npm run test:unit` 462/462、`npm run typecheck`、`npm run check:docs`（133 篇）、`npm run audit:v4` 全通过。**未运行 520 周模拟**；续航档位、缺口占位阈值等仍为 `[M7_TEMP]`。

## V4 模块耦合度审查补正与验收（issue #189，2026-12-03）

- 审查报告 `docs/reviews/ARCHITECTURE_COUPLING_REVIEW_2026-12-02.md` 已按复核意见补正，结论维持：Runtime 继续承担应用层编排、GameState 继续作为组合根、Kernel 保持纯计算边界；不因 JSON 字段、命令样板或单点写入提前抽象模块，不拆分 Runtime、不重构 GameState。
- 补正一（Y5）：按 DEC-TIME-003 八阶段基准核对 `advance_week`，将实际执行顺序更正为 5(项目生产) → 6(人员) → 5.5(WorkPlan 自动外包，#147 插入子步骤) → 6(商业) → 7(倒计时) → 7(开场) → 8(事件)；此前版本把 5.5 误置于 6(人员) 之前。只更正报告表述，不改代码、不改实际执行顺序与结算行为。
- 补正二（Y6）：删除"旧档迁移登记为待清理候选、冲突时优先删除迁移链"建议。DEC-STAFF-012 的准确要求是已有兼容代码保留、不要求专门删除，不新增/扩展/专门维护旧格式迁移；现有迁移代码不构成架构缺陷，不列入重构计划。
- 补正三（§6）：六类后续更新接入评估明确标注为当前代码基础上的暂定估算，不是已裁决的字段、接口、领域归属或实现方案，后续按对应议题与现行规则裁决。
- 黄色项由 6 项调整为 5 项（移除旧档迁移冲突项）；绿色 6、红色 0 与其余结论不变。报告本次为文档级补正，不涉及代码改动与规则裁决。

## 员工主辅能力、成长候选与高规格 TV 蓝图（2026-12-03，PR #200 已合并）

- PR #200 在 #196 基线上补齐主辅能力有效值计算、周末消费 `release_after_week`、主辅成长候选接入，以及首张 `tv_high_spec` 高规格 TV 蓝图；高规格蓝图的工作量倍率、质量权重和内制范围均为 `[M7_TEMP]`，不是最终平衡结论。
- 成长经验算法暂不冻结（DEC-STAFF-013）：设计方向为实际投入工时为主，较高难度工作未来可能带来额外成长；难度量化与公式留待后续。当前先沿用 Runtime 已实现的经验结算逻辑，作为阶段性候选，不反向推导为最终规则。
- 本次只修正既有测试预期与撤回状态断言，不新增测试断言：原生 C++ 协力经验预期同步为当前实现值；JS 撤回测试直接核对空闲归属值。
- PR #200 已于 2026-12-03 合并（合并提交 `5b0613c7f248ef878bd7c2fd22deef8103fee306`）。同步最新 main 后本次未重新运行全量测试；此前验证记录不作为本次合并后的新验证。主辅产能/质量的完整标定、高规格排产工期与最终质量平衡仍留待 #171/#182 与 M7 后续验收。

## 议题 #8：续作商业基础继承与 M7 场景输入包（2026-12-03，PR #203 已合并）

- 按 GAME_RULES「前作积累与续作系数」与 DEC-SERIES-001 落地续作继承：前作 BD 质量兑现率（`bd_dvd` 渠道 `quality_factor`，只受质量影响）分档（300/550/750/900‰）→ 最近三部按 600/300/100 加权 → 五档系数 880/1000/1080/1180/1300‰，题材变更降一档且下限 -1；**只继承商业/受众基础，质量与评级仍由本作独立计算**，热度/声望/前作系数不进入积累以免复利，分支关系不改写历史 Archive 记录。
- 同一套档位逻辑三侧同表：C++ `runtime.cpp`、TS 只读投影 `apps/web/src/types/gameV4.ts`、测试 oracle `scripts/lib/series-oracle.mjs`，原生用例另按冻结口径独立重写；`archive.works[].channel_breakdown[].series_factor` 为可选字段，整组存在或整体缺省，INV-22 只对已带该字段的记录重算核对，旧档按 1000‰ 中性处理且不迁移。
- 参数候选区间登记在 [NUMERICAL_PARAMETERS_CATALOG.md §17.2.1](../canon/NUMERICAL_PARAMETERS_CATALOG.md)（`M7_TEMP`），改动必须同步四侧并同时通过真实 WASM 与原生验证，单侧通过不算验收。
- M7 场景输入包按 §6.1/§6.2 登记（三条路线、四个变体、12 条固定 seed 运行、指标口径与运行前 `M7_TEMP` 区间），并硬编码 §7.5 停止线：未显式设置 `APC_M7_FULL_RUN=1` 时拒绝 >24 周运行。**本分支未启动 520 周正式模拟，未据预演结果调参**；预演暴露的多开/外包/临时席位前置与仍依赖 #6/#65 的 `ip_id` 缺口见 [M7_SCENARIO_INPUT_PREP_2026-12-03.md](../evidence/M7_SCENARIO_INPUT_PREP_2026-12-03.md)。
- 场景命令范围按负责人 2026-12-03 在 #8 的裁决正式落地为 [M0 §14.21](../canon/M0_CONTRACT_FREEZE.md)：#8 §6.1 的七条 + §5 既有玩家命令 `start_work`(2)/`deliver_work`(10)/`upgrade_facility_expansion`(24)，共十条，不新增调试或管理权限。期望表登记在 `docs/fixtures/v4-contract-shape.json` 的 `m7_scenario_commands`，由 `npm run audit:v4` 的 1b 节与 M7 用例双向比对 M0、期望表和模拟器。
- main 侧既有红灯已按 2026-12-03 评审意见单独登记与归因，本分支不顺手扩大修复范围，见 [main 既有回归红灯分账](../reviews/MAIN_REGRESSION_TRIAGE_2026-12-03.md)：oracle 导出缺失（A）、12 例市场/招聘一致性（B）、压力用例第 0 周 `INVALID_PHASE`（C）、原生 3 例 INV-22（D）、`check_docs.py` 因 `docs/` 根两个 #186 文档失败（E）、`V4Workbench.test.tsx` 27 例 `blueprint_id` 夹具缺字段（F，合并 `4d825e6` 时新暴露）。
- 合并 `origin/main@0a5d332`（PR #202 = 议题 #6 交付）后，A/B/E 三类由 main 修复并在本分支复验转绿：早先的临时 oracle 补回已被 main 版本取代（两文件与 main 逐字节一致，PR 差异不再包含它们），`docs/` 根文件已归位。再合并 `origin/main@4d825e6`（#205–#216）后 D 类由 `0e0b6da`（PR #213）修复，本分支复验为原生 128/128；C 与 F 仍开放，本分支不改。
- 本轮验证（合并 `origin/main@4d825e6` 后重跑，`npm run build:v4` 重新生成 WASM）：真实 v4 WASM `scripts/v4.test.mjs` **324/324 全通过**（含本分支新增的系列继承/Archive 用例）、`npm run audit:v4` 通过（含 M7 场景命令十条比对）、`python scripts/check_docs.py` 通过（124 篇 / 3 ADR / 33 canonical）、M7 场景用例 **9/9**、`node --test scripts/opportunity.test.mjs` 7/7、`npm run typecheck` 通过、原生 `npm run test:native` **128/128**。前端单元 **404/431**，27 例失败集中在 `src/pages/V4Workbench.test.tsx`，即分账表 F 的 main 侧既有红灯（两个涉事文件与 main 逐字节一致），不记在本 PR 头上，也不声称 Web 全绿。
- 合并后的重跑同时刷新了 M7 预演事实：#202 的矩阵生成让市场槽位不再只有 `tv_standard`，短档企划（`ova_small` 28M/15 周）使双开在 12 周窗口内可达，多开路线期末现金约 254M（单开约 170.8M）；三开变体仍为 `INVALID_STATE`×12 加 `hire_core:CAPACITY_EXCEEDED`。**预登记区间未据此调整**；#202 的「IP 上门」以 `offer_source_type="ip_visit"` 表达但企划不带 `ip_id`，续作继承仍需 #65。合并 #205–#216 后 12 条预演数值逐项不变，证据表已按新口径补上 IP 观测列。
- `scripts/v4-pressure.test.mjs`（520 周双项目压力）在两次合并后仍于第 0 周失败：`assign_staff INVALID_PHASE 监督关键岗位锁定：同项目与公司空闲名册中无合格替补`，#202 与 `abf8c6c` 的员工 Schema 对齐都未消除，属员工卡七维规范化后的既有回归（分账表 C）。此前的真实 520 周压力通过记录属于 `5b0613c` 基线，不能沿用为本次结论。
- 原生 `npm run test:native`：合并 `4d825e6` 后为 **128/128 全通过**，早先的 3 条 `INV-22 archive.works[].costs.distribution` 失败由 #213 的归档投影夹具修正解决（分账表 D）；本分支新增的 `V4SeriesInheritance` 与 `v4_series_accumulation` 用例通过。
- PR #203 自查评审已修：系列积累改为直接读 `bd_dvd` 渠道的 `quality_factor`（原先用 `bd_gross / potential` 毛利比，与 GAME_RULES「BD 销量只受作品质量影响」冲突，会让热度/声望复利进续作系数），四侧实现、两处测试与三份规范文档同步；M7 模拟器补上登记表深冻结、`planWeek` 自带命令守卫、分叉周独立计数上下文、周数与分叉周越界拒绝、IP 观测按周逐槽计数；`audit-v4-contract.mjs` 的 M0 命令行扫描限定在 §5，§14.21 的登记检查真正读到该小节；证据文档撤掉不可复现的点状结论，并把「存档往返」改写为内存态 JSON 往返（真实三种存档格式仍是缺口 1）。
- 状态：PR #203 已于 2026-12-04 自查评审后 squash 合并为 main `b1499cf`（CI 7/7 绿），功能分支 `feat/issue8-m5-archive-20261203` 的验收已完成；本节的验证数字属合并前基线，保留为历史事实。

## 议题 #8 收口批次（2026-12-04，M5 切片口径）

- 负责人 2026-12-04 定口径：**按 M5 切片收口后关闭 #8**——§7.1/§7.2 逐条给证据，§7.3 的 5 条模拟标准整体移交 M7，本议题不评估；挡住证据的 main 侧既有红灯**一起修**。逐条对照见 [议题 #8 M5 收口证据](../evidence/ISSUE8_M5_CLOSEOUT_2026-12-04.md)。
- 缺口 1 已补：新增 [apps/web/src/services/saveGameV4.wasm.test.ts](../../apps/web/src/services/saveGameV4.wasm.test.ts)，把前端存档服务接到**真实 v4 WASM**（非 mock 校验器），7 例覆盖 M0 §8.2 矩阵与 §8.3 硬规则——合法信封读档后继续推进与连续运行逐字段一致（含 `hash_state`）、INV-16/INV-02/INV-09 与正数 `contract_refund` 在核心与前端两层同口径拒绝且原档不被改写、派生字段/循环引用在解码阶段拒绝、v1/v2/v3 与未知高版本 `SAVE_VERSION_UNSUPPORTED`、旧六维与缺 `temporary_candidates` 形状迁移后被核心接受且与未迁移原档同周同哈希。此前的三套形状用例仅用 mock 的 `validateStateV4`，等于只证明前端自身判断，已不再是存档证据的全部。
- 前端接入（缺口 3/5）：工作台系列谱系表新增「续作继承系数」列、Archive 卡补 BD 质量兑现率与前作继承系数说明，并对旧档缺 `series_factor` 按 1000‰ 中性显示；文案明确数值正式标定留给 M7。`CompanyResultPanel` 的四维评价、正负经营评价与终局快照沿用 #203 已合并实现，本批次只补继承展示。
- main 侧红灯按「一起修」处理：C（压力夹具第 0 周 `INVALID_PHASE`）与 G（`#171 专项打磨上界` 撞 §14.1 未查看事件守卫）在本批次改夹具/用例，不动核心规则与数值；F（工作台 27 例缺 `blueprint_id`）已由 main 自行修复并在本基线复验转绿。归因与处理见 [main 既有回归红灯分账](../reviews/MAIN_REGRESSION_TRIAGE_2026-12-03.md) 的 2026-12-04 复验小节。
- 数据字典口径修正：`DATA_DICTIONARY_V4.md` 中「`grade_cap`/外部覆盖率尚未接入校验器与前端」一句已被 #230 落地推翻，改为指向 §3.2 `episodes[]` 行并标注 700‰ 阈值为 `[M7_TEMP]`，避免文档超前于代码。同一方向的滞后还有 `DECISION_LOG.md` 的 DEC-SERIES-001（2026-11-30 行末仍写「继承系数仍未接入商业公式」），main 的 [M7 前置体系核对](../evidence/NUMERICAL_CALIBRATION_PREM7_AUDIT_2026-12-04.md) §10 已把它登记为决策条目滞后；本批次补 2026-12-04 接入状态更新取代该句，决策内容不变。
- 收口基线（`origin/main@28c33ab`，含 #231/#232/#233）复验：真实 v4 WASM **346/346**、C++ 原生 **151/151**、M7 场景 **9/9**、`npm run audit:v4`、`npm run typecheck`、`python scripts/check_docs.py`（130 篇）全通过；`node --test scripts/v4-pressure.test.mjs` 520 周双项目长跑**通过**（约 918s，`starts=34 / contracts=24 / resolved=568 / archive=34 / saveReplayVerified=true`），属**状态不变量回归**，不作为 M7 平衡证据，也不改变 §7.3 移交口径。
- Web 单测在收口批次为 **459/459**：新增的 `saveGameV4.wasm.test.ts` 7 例与 `V4Workbench.test.tsx` 35 例全通过；`src/prototype/PrototypeApp.test.tsx` 的 2 例失败（main 侧新红灯 H）已随测试剧本同步转绿。
- H 与 I 同根因（均登记于 [main 既有回归红灯分账](../reviews/MAIN_REGRESSION_TRIAGE_2026-12-03.md)）：#232 把 `content/events/reference_bg_misuse.json` 接入 Runtime 事件 catalog 后，种子 `20261127` 的开局剧本第 1 周即出现未查看事件，被 M0 §14.1 挡住推进，「连续 6 个干净周 + 第 6 周电视台探班」的剧本前提失效；`asset-browser.yml` 的 `browser-verification` job 自 #232 合并起在 main 上就是 X（PR #236 同样失败）。本批次只在 `PrototypeApp.test.tsx` 与 `scripts/browser.test.mjs` 的测试剧本里按真实按钮补事件清理，探班断言、核心规则、事件目录与数值一律不动。v3 用例本机缺 Emscripten 4.0.23 无法构建 dist，故由 PR #240 的 CI job 验证，不声称本地已跑。
- 仍未收口且不由 #8 关闭动作消解：`forced_rest` 的 Runtime 状态转换（按 2026-12-02 章节登记为独立缺口）、续作场景所需的 #65 `ip_id`、10 张待接入事件卡（#232 停在 `content/events/incoming/`）、以及 M5 的设施效果/办公场地经济/完整声望校准/排名/竞争公司结算与全部数值标定（归 M7）。

## WorkItem 主辅能力与 polish 字段（2026-12-02，PR #196/#200 已合并）

- 按 M0 §14.20 落地 WorkItem 主辅 Schema：`ability`（主能力）、`secondary_ability`（七维或 null，不得等于主能力）、`polish_work_done`/`polish_weeks`（完成后的有效打磨投入与周数，未完成时必须为 0）。
- 两份 TV 蓝图补齐主辅与 polish 初始化；`validate-blueprint.mjs` 要求主辅能力显式声明并拒绝与主能力相同；蓝图 catalog 已重新生成。
- Runtime 的 instantiate 要求蓝图显式声明 `secondary_ability` 与非负整数 polish 字段（缺失或类型错误即拒绝）；存档 decode 要求 WorkItem 三字段必填；前端 WorkItem 类型/解析器同步，旧格式不补默认（DEC-STAFF-012）。
- 评审修正：移除前端对旧档缺失 polish/主辅的补值；instantiate 对主辅与 polish 做严格类型/取值校验，并补 Runtime 直调负例（数字/对象/旧别名/缺字段/负数/小数）。
- PR #196/#200 已合并。PR #200 增加主辅能力有效值计算、主辅经验候选接入、周末消费 `release_after_week`；其中经验公式仍沿用当前 Runtime 实现，不代表最终规则。PR #200 同时加入 `tv_high_spec` 蓝图，相关倍率/质量权重/内制范围均为 `[M7_TEMP]`。合并前的历史验证记录保留作历史证据；同步最新 main 后本次未重跑全量测试。主辅产能/质量标定、打磨收益和高规格排产仍待后续专项。

## M5 集成与严格 Company 契约（2026-11-30）

- 线上 main 基线为 `c91444d`；M5 集成提交为 `9a9a5ac`，本次合并保留 main 的 M4 商业结算与 M6 后端增量，同时合入员工成长、公司结局、声望剖面、长期商业记录、设施扩建、系列谱系与交付团队快照。
- 人员回执按 Staff ID 定序、双项目争抢、外包失败原子性、临时候选首聘与中途补位等既有回归保留；M5 的正产出经验、主责/协力系数、监督履职、潜力揭示与临时员工不成长规则不变。
- 严格 Company 切片补齐必填字段、未知字段、整数范围、声望日志精确形状、周范围与最终余额校验；旧 v4 仍允许缺少 `facility_expansion_level` 并默认 0。
- 既有实测记录（严格 Company 切片之前）：真实 v4 WASM **261/261**、原生 **112/112**、前端单元 **391/391**、类型检查通过、真实 v4 浏览器 **5/5**、四场景浏览器 **5/5**、旧版 WASM **21/21**、旧版完整浏览器 **14/14**；真实 520 周压力 **1/1**，只证明状态不变量与确定性，不构成 M7 平衡验收。
- 本次严格 Company 切片及合并后回归按用户要求未重新运行，未运行的检查不得写成通过；主仓库原有未跟踪文件 `runtime.obj` 保留。
- Issue #7 已按 Vendor 范围与 Q10 打包口径完成并关闭；Issue #52 已随 PR #231 完成第 4 类裁决、验收清单全勾选并关闭。此前本地出口验证记录属于历史快照，不再代表当前线上状态。M5 仍缺六项具体设施效果、办公场地扩容经济、完整声望校准、系列玩法/继承、排名、竞争公司结算与终局平衡；520 周数值校准、策略优势分析与最终体验验收仍归 M7。

## 当前阶段

**M0、M1、M2、M2.5 已完成并验收；Issue #53 已于 2026-11-28 关闭。M6 已提交首个公开可玩的参赛版本，但仍需继续修复并完成阶段验收；M7 已恢复推进。**

- PR #40：M0 架构与契约基线，已合并。
- PR #66、#111、#113：M1 v4 runtime、输入契约修复及阶段验收归档均已合并；M1 正式完成。
- PR #95 已合并，提供项目生命周期、立项、周制作、工作项依赖、人员分配、交付、财务流水、项目成本归因、Archive 快照、事件处理及公司终局等纵向能力；这是 M2 的主要实现基础。
- M2 已按 TV-小 10 集与 TV-中 12 集口径完成端到端契约与浏览器闭环验证，覆盖立项、制作、事件、外包、交付/中止、Archive、Finance 恒等式、存档 round-trip、公司关闭与终局。Issue #53 已完成逐项复核并关闭。
- M2.5 财务失败路径已通过验收并合并：刚性支出预检、整周原子回滚、破产终局及关闭/未结项目清算按其独立出口完成。M2.5 不包含未来危机周机制。
- PR #137（2026-11-28）已合并：Event 应急外包真实接入 Vendor 合同链，公开签约命令与事件处理共用内部签约实现；成功回执包含合同、费用、产能、期限与 Finance 归因，失败保持整链原子回滚。该集成补齐应急外包路径，不代表 M3/M4 或 M6 阶段完成。
- PR #139（2026-11-28）已合并：临时候选迁移为根级独立供给源，核心招聘池与临时候选池隔离；旧 V4 存档缺少该字段时按契约迁移。该变更是招聘契约增量，不代表 M3/M4 或 M6 阶段完成。
- M2.5 关联后续项：Issue #120 的归档级索引与 `penalty_waived` 口径已于 2026-11-27 按 A1 + B1 裁决收口（不新增归档字段；封顶仅强制终局、`penalty_waived` 为未收部分）；Issue #120 已关闭，不再作为待复核事项。
- 限时资金危机周与经营自救机制仍属于未来更新候选，不进入当前首版；这不影响 M2.5 对直接破产失败路径的验收。
- 当前 main 默认入口已切至 V4 Workbench：不带参数或 `?view=v4` 进入 V4，`?view=v3` 显式进入旧 V3，`?view=prototype` 进入 WP10 静态原型。旧 V3 仅作为隔离的历史/迁移入口保留；默认入口切换已落地，但 M6 主流程稳定性与完整阶段出口仍需继续修复和验收。后续开发分支必须从最新 main 新建。

## M3 本地出口验证（2026-11-29）

- 权威基线：线上 main `91d26c15152d09ea483c152636aa1afc4b159bb4`（含 PR #150、#151）；隔离分支 `fix/m3-acceptance-20261128` 承载 M3 缺口补丁与本节证据。Issue #7、#52 的正式验收/关闭独立于代码合并状态，本节记录不等于负责人验收或阶段正式关闭。
- 出口覆盖：正常企划市场启动双项目；同一员工唯一归属，且在两种归属结果下，项目/员工反序与按 id 排序输入的 `report`、`state_hash` 均一致，败者项目零贡献；供应商共享容量、外包签约/周结算失败原子性、根级 `temporary_candidates` 独立供给及首聘/中途补位均有回归。
- 原生 C++：`npm run test:native` **89/89**。真实 v4 WASM：`npm run test:v4` **225/225**。520 周压力：`npm run test:v4:pressure` **1/1**，结果为 `week=520 / reason=time_limit / starts=11 / contracts=207 / resolved=181 / archive=11 / saveReplayVerified=true`；逐周校验 Finance 恒等式、现金非负、员工与监督唯一归属、事件/合同引用、供应商容量，终局无 active 合同。压力场景注资仅用于隔离状态不变量，不作为经济平衡证据。
- 契约审计：`npm run audit:v4` 通过 72 条形状、24 条可观察成功回执、23 条命令（`view_event=22 / lock_offer=23`）、2 个 reserved 字段、23/30 条已断言不变式与 9 个在用错误码；实际账本类别为 `contract_received/events/operations/production/salary/temporary`。
- 前端：`npm run typecheck` 通过；`npm run test:unit` **353/353（14 个文件）**；真实 Edge/Playwright `npm run test:browser:v4` **5/5**，验证 `/wasm/v4.wasm` 的 `application/wasm` 响应、委员会＋承制双项目、招聘竞争、外包、周推进、存档覆盖、关闭结清、自然企划、中止确认与 375px 键盘/响应式；临时候选分别在开工当周和第 3 周通过界面首次签约。截图保存在 `build/browser-tests/`。
- 内容与文档：事件目录 8 张卡、事件 fixture 11 例；`tv_standard` 125 项/25,800 点、`tv_medium` 149 项/30,000 点；交接用例 16/16；市场校验与测试各 21/21；招聘校验 16/16、招聘测试 19/19；事件内容 7 张卡；`npm run check:docs` 通过 101 个文档、3 个 ADR。
- 后续由负责人按 Issue #7/#52 复核并决定验收关闭；代码合并本身不替代负责人验收，M7 的精细经济平衡、策略体验与完整人工试玩也不属于本次 M3 本地出口范围。

## M0–M7 路线

| 阶段 | 目标 | 当前状态 |
|---|---|---|
| M0 | 状态、命令、错误码、财务预检/破产边界、存档及蓝图契约冻结 | 已完成；事件仲裁规则已于 2026-11-25 补充修订 |
| M1 | v4 内核与状态骨架，能跑一周 | 已完成并验收：周结算、独立手算、确定性哈希、双空项目隔离及遍历顺序无关；输入契约补丁已合并 |
| M2 | 单项目纵向闭环：制作、事件、交付、Archive、存档 | **已完成并验收**：TV-小 10 集与 TV-中 12 集真实周生产、浏览器与 520 周压力通过，Issue #53 已关闭 |
| M2.5 | 财务失败路径：刚性支出预检、原子回滚与破产终局 | **已完成并验收，代码已合并；不包含未来危机周机制** |
| M3 | 多项目经营、企划槽、供应商及 520 周压力验证 | **线上已合入、本地证据齐**：PR #152 已并入 main；双项目争抢、顺序无关、共享供应商、520 周不变量与真实浏览器闭环通过，Issue #7/#52 仍待负责人验收 |
| M4 | 委员会、投资、渠道、合作关系与分成 | 进行中；商业结算主链路、Partner/Committee 强契约、INV-13、中止沉没核销与顺序无关哈希已落地，待里程碑验收 |
| M5 | 成长、声望、系列、排名和结局 | **进行中**：PR #190 已集成员工七维 Runtime/TS、招聘、主辅能力、监督转任、Archive 七维快照与成长反馈；员工系统阶段四仍待严格 Schema/INV-31 增量、专项打磨、自动流转优先级的数值标定与撤回在打磨场景下的验收、监督质量/团队协作验收及长期路径回归（工作项级人工指派、自动流转开关与 `request_release` 命令已于 2026-12-04 进入 Runtime）。设施效果、办公场地扩容经济、完整声望校准、系列玩法/继承、排名、竞争公司结算与终局模型标定仍未完成 |
| M6 | V4 默认入口、旧 V3 隔离与前端全链路验收 | 默认入口已切至 V4，旧 V3 仅显式隔离；主流程、稳定性与完整阶段出口仍需持续修复与验收 |
| M7 | 平衡、策略、随机性、操作负担与终局验收 | **已恢复推进：基线审计、#63/#64 模型校验、520 周多路径模拟准备；完整平衡与体验验收尚未完成** |

## 当前目标形态

- 玩家经营轻量动画制作公司经营模拟；核心目标是制作作品，公司成长与产业关系服务于作品。
- 公司可并行经营多部作品，不设固定项目数量上限或独立管理负荷。
- 每部作品由项目级公共制作与单集制作组成；单集固定六阶段，按工作项依赖、最低交付门槛和并行制作推进。
- 核心员工每周严格归属一个项目；招聘签约即入职、当周可分配，首周周薪从签约后当前经营周的下一次周结算起计提；周内不设行动点或操作次数上限，下一周是统一结算入口。
- 已配置计划自动执行，但新增招聘、外包和重大预算承诺必须由玩家明确确认。
- 公司只有一个真实现金池；项目账用于归因。刚性支出预检不足时整周回滚并直接破产，不允许负现金欠付或危机周推进。限时危机周仅为未来更新候选。
- 事件按项目独立触发；每项目每周最多一个，多个项目可同周触发；**未查看事件阻塞周推进，已查看但未处理事件不阻塞**，仍保留在 pending 并继续按期限倒计时（M0 INV-23/INV-29）。
- 委员会项目的投资本金、制作费、实际制作成本和商业收入严格分账；委员会商业分配采用直接 Pro-rata。
- 首版手动存档必须完整恢复游戏状态与随机状态；不兼容版本明确拒绝。

## 规则与数值状态

- 2026-11-26 声望体系 v1.0 结构已归档：T0–T7 八档、1M 巅峰标杆、作品规模系数、无高位正向递减、四段式分层扣分、好感度与合作次数并存；作品正向/负向基准、履约修正及 520 周多项目成长节奏仍待模拟校准。设施不再以声望作为购买/建设/扩容硬门槛。十年 12–18 部仅保留为单线原估算，不再作为公司总产量目标。DEC-COMM-001 已冻结的代理声望门槛不随新档位自动重映射。其余规则以 DECISION_LOG.md 为准。
- 委员会中期成员诉求已确认纳入首版，复用项目事件系统；事件卡内容与触发参数仍待提交/标定。
- 临时项目员工退出规则已确认：合同原则上锁定至项目交付/中止；只有独立定义的裁减/解约事件明确提供选项时才可提前解除。当前版本不依赖资金危机状态，不开放常规解约，也不新增专属欠款或递延账务机制。
- 12 个数值标定议题（成长、职业、标签、加班、随机性、市场、声望、公司、设施、工期、经济、IP）负责提出可复现的参数建议，不得推翻已确认的规则方向。
- DISC-01 Q1–Q11 的设计裁决已完成；Q4 定金比例/基数已冻结。Q10 的外包覆盖率分子/分母口径已确认，覆盖触发阈值（≥70% 仅为 `[M7_TEMP]` 候选）及协同损耗数值仍待标定；外派收入、经验与疲劳参数也仍待标定。Q1 判断机会密度进入 M2/M3 试玩验证。规则见 DECISION_LOG 第 16–17 节；相关代码、读模型和 UI 尚须按阶段实现与验收。
- M2 工程契约缺口已由 Issue #53 审查并关闭；事件升级与 P1-G2 领域 owner helper 已实现，D-03 监督转任已按 70/70 首版门槛收口。其余外派、招聘与经济参数仍按对应契约和标定议题推进，不得把产品规则已确认误报为接口和代码已完成。
- 设计建议总清单 [DESIGN_BACKLOG_2026-11-25.md](DESIGN_BACKLOG_2026-11-25.md) 用于追踪优化、待讨论事项和工程缺口；它不是规则权威文件。
- [集数规模、工作量与开局路线初稿](../plans/economy/PRODUCTION_SCALE_AND_OPENING_ROUTES_DRAFT_2026-11-26.md) 已独立归档为 Draft v0.1：12–18 部统一指单线 520 周的标准 TV 等效产量；初始声望 100、1M 为 T0–T7 顶级标杆；以人日表达工作量；明确 4 人开局能力梯度、TV 单线全员集结、短篇/OVA 双开和非 TV 单线。补充明确四种测试基准：普通玩家 4 人单开、不外包、不主动操作；三个主动操作目标分别为高质量单开、双开和 10 集 TV。开局外包除补产能外，还可暂时补足内部团队的工序专业能力、改善对应工序质量；该质量补位随员工成长而减弱并消失，优秀内部员工始终是质量上的最优选择，外包不能成为超越优秀员工的质量捷径。外包占比对整体评价上限的影响仍待标定。10/12/14 集规格、非 TV 换算、成本/工期/质量难度、员工上限参考和多开 20–40+ 作品量级仍待进一步设计或模拟，不构成冻结参数。

- 高质量路线长期方向补充：后期可以成长为规模更大、内部制作链条更完整、仍能稳定产出高质量作品的工作室；扩编用于突破单部作品的专业与质量瓶颈、支撑更高规格制作，不要求以多项目并行为成长证明。顶级工作室可以将完整制作链条内部化，连中割等基础工序也由核心员工承担。相关人才成本、设施收益与高评级回报待模拟。
- 货币尺度新增锚点：以 **12 集标准 TV 的标准制作费**作为统一货币尺度；具体金额未定时，制作费、成本、外包、工资、追加预算、回款和资金收益等先用该锚点的倍数/比例表达。该锚点不预设实际金额，也不混同合同制作费、实际成本与净收益。
- 开局 TV 定位修正：10 集 TV 是高风险、高投入、高操作要求的开局挑战，不是与高质量、多开并列的长期经营路线；成功交付应获得更高绝对现金与声望收益，以补偿外包依赖、周期、垫资和失败风险，但不保证投入回报率高于短篇/OVA。奖励应随评级与交付完成度变化，具体倍率、失败损失及经济闭合待统一模拟。

## M5 设施扩建子集实施状态（2026-11-30）

- 按 DEC-COMPANY-004 实现 Lv.0–Lv.6 阶梯：核心编制 4/8/12/16/20/24/30，周维护费 20/35/55/85/125/175/245 万；Lv.1 升至 Lv.6 累计付费 502,000,000。
- 新增命令 24 `upgrade_facility_expansion`：现金校验、等级变更、核心编制派生值与 `operations/facility_expansion` 流水原子提交，0 周等待且不打断在制项目；新维护费从下一次 `advance_week` 起计提。超编状态合法，但禁止新增核心招聘。
- 首作正常直接交付免费获得 Lv.1；主动中止、强制交付与关闭路径结清不触发。该触发边界仍标记为 `ASSUMPTION`，不是已冻结线上规则。
- 新 C++ 状态始终序列化 `company.facility_expansion_level`；旧 v4 缺字段默认 0，字段存在时必须为 0..6 整数。前端不新增静默设施迁移，原临时候选迁移保持不变。
- 工作台“员工成长”页签展示当前等级、核心人数/容量、维护费、下一级容量与升级费用，并覆盖现金不足、首作未解锁、满级和超编提示。已实际查看付款后的桌面截图。
- 当前验证：真实 v4 WASM **266/266**、原生 **120/120**、前端单元 **394/394**、类型检查通过、真实 v4 浏览器 **6/6**、四场景浏览器 **5/5**、旧版 WASM **21/21**、旧版完整浏览器 **14/14**；完整构建、`verify:dist`、契约审计、文档检查及事件/蓝图/交接/市场/招聘夹具校验均通过。
- 本切片只实现设施等级、编制与维护费；六项具体设施效果和办公场地扩容经济尚未实现，不代表 M5 或经济平衡完成。

## M5 系列谱系只读子集实施状态（2026-11-30）

- 依据 DEC-SERIES-001 与数据字典 §3.9.2，工作台“委员会与 Archive”新增系列谱系：按 `Archive.series` 顺序展示冻结标题、IP、作品、结束周、评级、质量、公司商业所得、项目归因利润与最后交付周。
- 该切片不新增状态字段或玩家命令，不按标题合并作品，不把中止作品写入系列，也不应用尚未标定的继承系数；系列玩法、继承结算与独立衍生内容仍未完成。
- 单元测试覆盖空态、同 IP 多作品、不同 IP 同名与中止排除；真实 WASM 生成同 IP 双交付存档后，浏览器验证两行谱系、商业归因、桌面截图与 375px 无横向溢出。
- 当前验证：前端工作台单测 **19/19**、前端完整套件 **396/396**、类型检查通过、真实 v4 WASM **266/266**、真实 v4 浏览器 **7/7**；契约审计、文档检查与事件/蓝图/交接内容校验均通过。既有原生与真实 WASM 的系列写入、标题冻结、同/异 IP、追加顺序和损坏拒绝用例继续包含在完整套件中。

## M5 作品交付团队快照与七维员工集成（2026-12-02）

- PR #190 已于 2026-12-02 合并。当前主线的员工能力、经验、潜力与已揭示潜力统一为七维；`Project.contributor_snapshots` 与 `Archive.works[].team[]` 的新快照同步保存七维能力、雇佣形态和监督履历。
- 离岗贡献者快照用于交付时补齐团队记录；监督替换保留历史监督身份，同一作品允许存在多名历史监督。前端 Archive 团队展示已随 #190 接入。
- 六维作品质量展示（story/direction/drawing/animation/art/sound）继续保留，与七维员工能力严格区分；不得将作品质量六维改写为员工能力字段。
- 存档边界遵循 DEC-STAFF-012：旧格式不保证读取；已有兼容代码保留，但不新增、扩展或专门维护旧六维员工/旧 Archive 快照迁移。历史记录保留为历史事实，不作为当前目标 Schema。
- #190 的合并不等于员工系统阶段四全部验收。严格 Schema/INV-31 与专项打磨字段等未被 #190 覆盖的真实增量，暂由 Draft PR #194 盘点，不得把其与 #190 重复的七维 Schema、招聘池、贡献者快照、蓝图和前端类型再次列为待办。

## M5 员工七维模型与成长集成状态（2026-12-02）

- PR #190 已合并：Runtime、TypeScript/前端、蓝图、招聘与候选池、项目贡献者快照、Archive 团队快照均已接入七维能力；新增监督职业转任命令，监督职业通道与项目类型/规模 S 门槛分离；工作项主/辅能力映射和员工成长反馈已接入。
- 周回执与工作台已展示经验增量、能力成长和潜力揭示；临时员工仍不进入长期成长。该集成证明主要成长链路已落地，不代表全部成长设计或数值曲线完成。
- 旧六维实现中的主责 100% / 协力 60%、`direction/management` 监督经验口径已被 DEC-STAFF-011 覆盖，不再作为当前规则。新主辅经验倍率、旁支随机经验预算、成长速度、潜力突破与人才分布仍由 M7 模拟标定；不得把旧倍率写成最终值。
- PR #194 相对 #190 合并后的 main 仍有真实净增量，不应简单按“重复 PR”丢弃：包括 Staff/WorkItem 严格 Schema 与 INV-31、`polish_work_done/polish_weeks` 字段及蓝图校验、C++/TS 契约和招聘/质量 Oracle 七维口径同步。该分支当前落后 main 83 个提交，仍为 Draft；须先提取/重放净增量并逐项审查。其招聘签约费 6/7 归一化属于 `[M7_TEMP]` 参数变更，不能随 Schema 修复自动接受。
- `forced_rest` 仍是独立实现缺口：红灯触发后的离散休养状态转换尚未接入 Runtime；疲劳/士气不作为连续产能或质量乘数。不得将其与七维 Schema 已合入混写为完成。
- **2026-12-04 更新（#57 首版）**：`Staff.forced_rest_weeks` 与状态转换已接入 Runtime——触发周照常工作/计薪，下一周开局进入 K 周带薪休养，休养期不贡献产能、禁止新分配/工作项指派/接任监督，阶段 7 倒计时并允许取消归属与监督交接；存档、INV-28 边界、预览 `staff_fatigue` 与 C++/WASM 回归已同步。首版触发仅限本周加班叠加疲劳，阈值 90/95、K=1/2、休养周恢复 −25 均为 `[M7_TEMP]`，最终口径归 M7；病假与 C-8 阶段编号仍未处理。参数输入与验收矩阵见 [ISSUE57_FATIGUE_PREM7_INPUT_2026-12-04.md](../evidence/ISSUE57_FATIGUE_PREM7_INPUT_2026-12-04.md)。
- 专项打磨的完整生产/质量结算行为、监督质量及团队协作的端到端验收，以及代表性长期经营路径回归仍未完成；PR #194 当前只包含打磨字段/Schema 与蓝图校验，不代表打磨玩法已实现。（自动流转开关与工作项级人工指派、玩家侧撤回命令已于 2026-12-04 落地，见对应章节；打磨场景下的撤回判定仍未实现。）
- #171 撤回（`release_after_week`）边界验收已补契约用例：临时员工、非当前周、未归属项目、在任监督四类非法状态均被 `validate_state` 拒绝；撤回当周的产能与结算和非撤回基线一致，周结算后才清空归属并在下一周可重新分配。本节记录时下一周计划预览、自动流转优先级与玩家侧撤回命令尚未实现；三者已分别在 2026-12-03、2026-12-04 落地，但撤回对专项打磨与下游协力的完整判定仍未实现，不能据此宣称运行时已支持基线 §11 全部体验。
- 本节记录集成状态，不代表 M5 或 M7 全局平衡验收完成。

## M5 公司终局候选子集实施状态（2026-11-28）

- 按线上 #8 评论方向新增 `CompanyResult.overall/commercial/team/best_work/evaluations`，旧 `rating` 继续只表示全部 Archive 作品平均质量，新增 `overall.ending` 表示公司综合结局。
- 候选模型 `m5_company_v1 / candidate` 满分 70：质量 20、财务 20、影响 15、团队 15；团队分拆为能力 10＋经验成熟度 5，避免公式超过声明上限。基础档、成就跨档、破产强制 D 与正负评价公式见数值总清单 §21.1，均未冻结。
- 终局快照覆盖当前核心员工能力、当前等级经验、潜力揭示、触顶维度、参与作品与代表作；不把当前等级经验写成终身累计，不虚构离职员工结局。纯外包监督也进入 Archive 团队快照。
- C++ INV-22 从状态与 Archive 精确重算整个总结；TypeScript 同步结构守卫和累计值重算。工作台在 Archive 顶部展示综合结局、四维得分、商业/声望、最佳作品团队、正负评价与员工终局，并明确候选模型身份。
- 终局契约补充：`company.reputation` 必须非负；`running` 不得带结束原因，`closing/ended` 必须带合法原因，非空 `company_result` 只能属于 `ended`；Archive 利润与 Finance 流水求和均拒绝 int64 下溢/回绕。原生与真实 WASM 均有对应拒绝用例。
- 当前验证：前端完整套件 **318/318**、真实 v4 WASM **191/191**、原生 `V4CompanyEnding` **10/10**、类型检查、完整构建、`verify:dist`、`audit:v4`、`check:docs`、事件/蓝图/交接夹具校验均通过；完整原生套件 **102/104**，两项失败均为既有 v3 断言 `Validation.NumericBoundsAndSchema` 与 `ValidatorCompatibility.DynamicOffersAndTheirOwnFields`。
- 真实 v4 浏览器 **4/4**、旧 v3 浏览器 **13/13**、旧 v3 WASM **21/21** 通过；已实际查看桌面与 375px 经营总结截图，375px Archive 卡片网格最小宽度导致的横向溢出已修复。新版 520 周压力测试已通过，输出见员工成长子集记录。
- 该子集只提供可运行、可测试的经营总结，不代表 M5 完成；公司规模、设施、关系评价、竞争公司、排名和终局平衡仍待后续。

## M5 声望只读剖面实施状态（2026-11-28）

- 依据 DEC-REP-001、DEC-COMPANY-004 与 DEC-STAFF-009，新增只读 `companyReputationProfile`：展示 T0–T7 行业定位、当前区间、下一档门槛、临时候选能力区间与弹性工位容量；不写存档、不改状态哈希。
- T7 没有下一档，`range.max=null`；1,000,000 是巅峰标杆而不是声望上限。弹性工位按当前在册临时员工数量统计，界面显示已用/容量。
- 前端新增每个阈值前后与 T7 上界测试；真实 v4 WASM 新增临时候选能力分档和 T0–T7 弹性工位容量映射测试，均包含在 **191/191** 中。
- 已实际查看桌面与 375px 工作台截图，声望信息完整显示且无横向溢出。该切片只展示既有冻结规则，不代表完整声望收益校准或 M5 完成。

## M1 验收记录（2026-11-26）

- PR #66：M1 v4 runtime clean integration，已合并。
- PR #111：补齐员工 `fatigue`、`morale` 必填校验，已合并；缺字段时 `assign_staff`、`advance_week`、`hash_state` 均拒绝输入，且合法状态哈希保持不变。
- PR #111 head 的官方 CI：`Build v4 module and run contract tests`、`Validate data dictionary contracts`、`Docs structure and links` 全部通过。
- M1 出口核对：单周结算与独立手算一致；同 seed/input 的 `state_hash` 可复现；两个空项目并存且隔离；项目遍历顺序变化不改变结果。以上均有自动化测试覆盖。
- M1 边界：交付、事件、Archive、完整存档 round-trip、破产终局及前端切换不属于 M1 出口，按路线进入 M2、M2.5、M6 等阶段；M1 完成不代表这些能力已实现。

## 开发与验收边界

- 所有新开发分支从最新 main 创建；不得继续在已过时的 M1/Event 分支上叠加工作。
- M1 已合入不等于 M1 所有工程契约审计问题已清零；M0 审计与修复按独立任务完成。
- 规则、架构、实现、测试必须分别标注状态。任何“已确认”规则都必须转化为对应状态字段、命令守卫、周结算行为、读模型和测试用例。
- 研究报告只提供证据；数值标定只调整参数；任何改变玩法方向的提案必须单独提交并由负责人裁决。


- 核心员工最低保有数量已确认：公司至少保留 1 名核心员工；老板作为后续特殊角色实体候选，可复用 Staff 扩展或独立角色槽位，不要求重写周结算事务/状态机，不阻塞首版。

- TV 单集质量分布方向待细化：质量经营不只看全片平均值，建议区分整体平均质量、集数间稳定性和单集质量峰值；玩家可选择均衡制作、集中资源打造重点集数（神回）或优先补齐低质量集数。平均质量仍是作品评级主指标，神回提供有限的额外话题度/声望亮点，不能抵消严重崩坏集；具体指标、门槛、资源操作和奖励仍待设计与模拟，不构成当前运行时规则。


- [金钱体系初稿 v0.1](../plans/economy/MONEY_SYSTEM_DRAFT_2026-11-26.md) 保留为早期版本记录；重搭版 v1.1 已归档至 [MONEY_SYSTEM_V1_1_DRAFT_2026-11-26.md](../plans/economy/MONEY_SYSTEM_V1_1_DRAFT_2026-11-26.md)，并纳入 PR #109 分支。v1.1 明确公司单一现金池、项目账本归因（不设独立投资资金池）、四项制作成本、8 人参考梯队周固定成本 0.0145、标准 TV 第 52 周 DDL 与最多 10 周宽限期；以 0.13 外包和 0.04 返工杂项假设验算 40/52/62 周基础承制毛利分别为 +0.250/+0.076/−0.069。该公式数学成立，但成本参数、人日分摊、外包单位人日价格及其他经济数值仍待人日模型与 520 周模拟验证；首版不加入危机周或应急融资。

- [开局 4 人制作线：标准员工周薪与标准外包单价边界问题](../plans/economy/OPENING_4_STAFF_WAGE_OUTSOURCING_BOUNDARY_2026-11-26.md) 已归档为待求解经济模型问题：以 10 集可行、12 集不可行和外包人日溢价防套利三项约束，建立标准员工周薪与标准外包单价可行域；进一步通过 p_std = k × (w_1 / d_1) 降维，并分析单集人日、初始底仓和外包溢价的敏感性。固定运营成本独立在公司层面扣除，不计入单部作品制作成本与制作毛利。本文只归档问题，不冻结参数、不修改运行时规则。

- [经济系统核心数值基线与阶段边界](../plans/economy/ECONOMY_NUMERICAL_BASELINE_AND_STAGE_GATES_2026-11-26.md) 已纳入 PR #109：标准 12 集 TV 制作费 = 1.00；标准员工每周 5 人日；保留 57 周与 62 周两套工资/外包候选解。12 集总工作量候选约 2,055–2,216 标准人日；原 600–800 有效人日旧锚点已废止，不再与新口径并列。M2 完成单项目经济闭环，M2.5 单独验证财务失败路径，M3 完成外包与多项目生产策略，M7 完成 520 周全局平衡。MONEY_SYSTEM v1.1 的外包总成本 0.13 仅属早期假设，须按人日模型重算，不是冻结值。


## M2 十二集出口收口验证（2026-11-28）

- 提交 `e440ca2` 已推送到 `main`；v4 contract、recruit oracle、economic simulator 与 docs 四个线上工作流全部 success，Issue #53 已记录验收证据并关闭。
- 新增 `tv_medium` 12 集蓝图：149 个工作项、30,000 点，不可外包 11,760、可外包 18,240；制作费 200,000,000、定金 20,000,000、52 周、Q_min 68。十集 `tv_standard` 基线保留。
- 固定 seed `20261128` 经真实 `start_work`、`assign_staff`、`hire_temporary`、`sign_outsourcing`、`advance_week` 与事件选择推进，第 48 周手动交付，12/12 gate 完成；68 份合同全部 delivered。外部交付 15,999 点，社内完成 14,001 点（含可外包项补产 2,241），外包支出 63,996,000。
- Archive/Finance 对账、`quality_mean=51`、`quality_score=63`、评级 C 与 Q_min 未达标的 20,000,000 扣罚均按真实结果断言；存档往返、失败命令原子性和同 seed 重放一致。
- P1-G2：Staff/Project 效果改走领域 owner helper，任一 helper 失败则整次事件回滚并保留 pending；覆盖四类效果、多项目隔离与重放。D-03：演出/作画/脚本按 direction/management 分别 70/70 转任，基础监督豁免，任职后能力下降不撤销资格，在任转任监督仍按监督身份执行团队级与项级磨合规则。
- 以上为 M2 最终验收证据，Issue #53 已关闭；不代表 M3/M4、M7 平衡或完整人工试玩已完成。

## M2 v0.5 收口验证（2026-11-28）

- 验收口径保持 TV-小 10 集：125 个工作项、25,800 点；固定 seed 真实推进至第 52 周自动结算，质量分锚点为 65。公共层 200‰ 与单集层 800‰ 先各自归一再合成，单集数量不再放大单集层权重。
- 补齐历史贡献者身份快照、严格必填字段解码、0–105 质量与 1040 频道因子、临时员工招聘/关闭交接、外包候选与共享产能校验；自由人才池与普通招聘池共用候选语义校验，非法薪资、能力、潜力、职业或雇佣类型在推进前即被拒绝。前端守卫同步允许不同项目各保留一条 pending、拒绝同一项目多条 pending，并支持即时事件空 `stage` 和 closing/delivering 临时合同交接。
- 本机隔离 worktree 真实 WASM：`npm run test:v4` **219/219**；`npm run test:v4:pressure` **1/1**，达到 `week=520 / reason=time_limit / starts=11 / contracts=207 / resolved=181 / archive=11`，存档重放一致。
- `npm run audit:v4` 通过 66 条形状、24 条成功回执、23 条命令、2 个 reserved 字段与 9 个错误码；蓝图、事件、内容及文档检查通过，磨合 Oracle 16/16。
- 前端 `npm run typecheck` 与 `npm run test:unit` **343/343** 通过；真实 Edge/Playwright `npm run test:browser:v4` **4/4** 通过，覆盖双项目、临时招聘、外包、事件、存档覆盖、关闭结清、中止与 375px 响应式。
- 以上为本地实现与验收证据，已纳入 Issue #53 最终复核并关闭，也不代表 M3/M4 或经济平衡已完成。

## M2 当前实施状态（2026-11-27）

- `abort_work` 已按 DEC-PROJECT-001 / DEC-REP-001 实现：承制 50% 边界违约金或超额退款、委员会沉没核销、顶格声望重罚、ABORTED WorkRecord、Finance 退款/违约金、系列豁免、临时员工与外包释放均已接通。
- 中止导致负余额时不封顶、不豁免；先按稳定顺序结清其他项目 pending 的默认保守分支，再复用 M2.5 破产关闭路径。破产/第 520 周 pending 也已实现默认分支终局。
- WorkRecord 统一为 31 字段，TypeScript v4、数据字典、M0 契约、机器形状与审计探针同步；aborted 利润公式包含 `contract_refund`。
- 本机真实 WASM `npm run test:v4` 为 **144/144**；`npm run audit:v4`、`npm run typecheck`、前端 `npm run test:unit`（**275/275**）与 `npm run check:docs` 通过。该结果证明已覆盖实现与契约，不等于 M2/M3/M4 已通过整体里程碑验收。
- DEC-EVENT-002 已冻结，事件升级代码由独立工作树处理；供应商玩法、市场刷新、12 集完整人工试玩和 520 周平衡仍未完成。

## M2 当前实施状态（2026-11-26）

- PR #95 已合并，项目纵向主链路已有实际实现；截至 2026-11-26 的状态是“主要能力已落地、整体验收待完成”，该状态已于 2026-11-28 更新为完成并验收。
- 截至 2026-11-27，Issue #53 负责重新审查 PR #95 合入后的端到端契约：立项至交付与 Archive fixture、财务恒等式、存档 round-trip、事件闭环、失败原子性，以及仍未收敛的事件字段/写入所有权问题；该审查已于 2026-11-28 完成并关闭。
- M2.5 已独立通过验收并合并。其财务失败路径出口已完成；危机周与经营自救机制仍属于未来更新候选，不属于 M2.5 已交付范围。
- 危机周与经营自救机制仅从当前首版范围延期到未来更新评估，相关设计记录保留，不删除、不作为 M2/M2.5 当前开发阻塞项。


## 员工系统七维规则与实施状态（2026-12-02）

- 规则权威为 DEC-STAFF-011、DEC-STAFF-012、[员工系统正式设计基线](../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) 与 M0 §14.20。七维员工能力、主辅能力、综合 S、职业通道 + 项目类型/规模 S 监督矩阵、主责/协力两档已冻结。
- PR #190 已将七维 Staff Runtime/TS、招聘与候选池、工作项主辅映射、蓝图、Archive 快照、监督转任及成长反馈集成进 main；阶段四仍在进行，不能据此宣告成长、监督、Archive、UI 或长期模拟全部验收。
- 旧六维员工能力键、旧监督双门槛和“不适配”第三档只保留作历史实现记录。六维作品质量展示仍有效，不能与七维员工能力混淆。
- DEC-STAFF-012 不要求清理已有兼容代码，但不再新增、扩展或专门维护旧格式兼容；旧格式不保证读取。

## 内容资产与开局现金流收口（#13、#186，2026-12-04）

- PR [#232](https://github.com/zhengmin486/anime-production-committee/pull/232) 已 squash 合并（main `17d4515`），8 项 CI 全绿；#13 与 #186 均已关闭。
- #186 的内容资产验收已完成：人物卡 27 张（26 张可注入、1 张待裁决）、事件卡 22 张、事件模板 32 套、企划卡 20 张、企划模板 40 套、蓝图 19 份、供应商 6 家、伙伴 6 家、固定开局团队 4 人。资产清单与逐周现金流重算见 `docs/status/CONTENT_ASSET_INVENTORY_ISSUE186.md`。
- 开局现金流按真实 Runtime 重算：Lv.0 每周固定运营费 200,000；正常制作周费 60,000；供应商合同签约周全额预付；修正 14 周固定运营费 2,800,000 与制作费 840,000。承制模式第 14 周净现金 18,145,444，10% 委员会模式 13,945,444，两条路径最低余额均为正。
- 内容接入边界：事件、蓝图、伙伴、供应商已进入 Runtime；人物卡与企划卡目录已交付并通过校验，但运行时注入仍需对应系统裁决，不能将其描述为已接入。
- 校验器覆盖内容 Schema、蓝图、事件、供应商、机会、账本与现金流重算；未启动 520 周模拟。

## Issue #182：高规格企划与蓝图变体迁移（2026-12-04，已关闭）

- 议题已按收口评论关闭：六阶段工序映射/并行依赖与高规格企划校验分别随 main 提交 `6d0f274`、`d8e083f` 落地；双运行时与排产证据已具备。高规格倍率、出现率、预算/质量影响仍是 `[M7_TEMP]`，不等于平衡验收。

- 基于 DEC-PROD-007，将高规格限定为同一类型×规模的企划变体；不增加 Offer/Project 存档字段、不增加玩家命令，不改变员工监督资格。
- 现有 `tv_high_spec` 变换已验证可复用：核心审美工序工作量 ×1.4、其他 ×1.1；一原与背景改为内制；核心审美权重 ×1.15 后分别归一到公共 200‰ / 单集 800‰。
- 已为其余 7 个已注册市场格补齐高规格蓝图，连同原有 TV-小样例共 8 份；普通/高规格企划模板共 40 套，其中 16 套为已注册矩阵格的高规格模板。TV-大与剧场版仍 pending，不进入随机候选池。
- 企划侧候选参数已接入 Runtime/Oracle：制作费 ×1.30、Q_min +5、渠道收入潜力 ×1.15、候选出现率 15%；均标记 `[M7_TEMP]`，高规格产能过滤不通过时优先回落同矩阵格普通方案。
- 工作台市场卡与在制项目面板标记「高规格制作」；本轮不启动 520 周模拟，市场出现率、预算与回报仍需 M7 标定。
- 双运行时校验资产（本批新增，生成实现沿用 `30bb44d`，未改任何规则数值）：
  - 市场夹具 `docs/fixtures/market_cases.json` 新增 MC-28～MC-35，配套 `scripts/check-market-cases.mjs` 两个用例 op `offer_high_spec` / `high_spec_rate`：钉住自然抽取命中的高规格字段值（(2,6,2)@24 → `short_small_high_spec` 102,500,000 / Q_min 63 / 11,957 点 / 内制 7,985）、同坐标 4 工位回落普通方案、TV-中 10% 定金档沿用、无微扰基准值（28,000,000→36,400,000、55→60、渠道 56,000,000→83,720,000）、普通对照、强制高规格但开局排不下去时绝不产出高规格蓝图、以及出现率 0/150‰ 与候选池蓝图零泄漏。
  - `scripts/market.test.mjs` 新增 2 条不变式：k10 出现率参数是唯一开关（0% 全普通、100% 只在可达格切换且矩阵行/定金档不变、默认档不越过 `floor(样本×15%)` 上限）；跨编制（4/6/8/12/16/20/24 工位）市场内出现的每个高规格企划都必须通过 DEC-MARKET-003 可达门与 80% 毛利保底门，开局 4 工位出现率恒为 0。
  - `scripts/v4.test.mjs` 新增 1 条真实 WASM 用例：seed 42 设施 5 级的周补位结果与 oracle 逐字段 `deepEqual`，命中 `ova_small_high_spec` / `ova_large_high_spec` 后逐条核四杠杆，再 `start_work` 实例化并断言一原与背景美术 `outsourceable=false`、`sign_outsourcing` 返回 `INVALID_INPUT`、动画工序仍可外包作正对照。
  - `packages/game-core/tests/game_core_test.cpp` 新增 2 条 MSVC 原生用例 `V4HighSpec.*`，与 WASM 侧同坐标同字段值（37,850,000 / Q_min 60 / 3,410 / 2,299 / 50‰ / 渠道 87,055,000）并复现外包拒绝，满足 M0 的 C++ 原生 + 真实 WASM 双运行时验收要求。
- 排产与经济回报对照读数（真实 WASM `build/v4`，seed 42、同一固定六家协力、`gap_fill` 外包策略、各自跑到企划截止周；单点采样，是 M7 标定输入而非验收结论）：
  - `ova_small`（工期 14/16 周）：开局 4 人下普通按期交付（进度 955‰、门槛完成 1000‰、质量 60 ≥ Q_min 55、无扣罚、项目利润 1,574 万），高规格同团队只能到期强制结算（进度 830‰、门槛完成 0‰、质量 46 < Q_min 60、扣罚 1,383 万、利润 855 万）；设施 5 级并雇满临时候选（峰值 5 人）后普通 992‰ 仍按期，高规格 921‰ 依旧超期——OVA-小 高规格在这一编制下排不下去，与生成侧开局出现率 0 一致。
  - `short_small`（工期 46/48 周）：开局 4 人下普通第 38 周集齐门槛、无扣罚、利润 4,433 万；高规格同样按期（门槛完成 1000‰）但质量 60 低于上浮后的 Q_min 63，触发质量扣罚 647 万，靠 `×1.30` 制作费仍把项目利润抬到 6,518 万（+47%）。成长编制下同样成立（普通 32 周 / 扣罚 166 万 / 利润 4,107 万，高规格 39 周 / 扣罚 1,295 万 / 利润 5,768 万）。
  - `tv_small`（工期 52/53 周）：4–5 人编制两档都超期（普通 732‰/792‰、高规格 440‰/605‰），高规格扣罚 13,260 万 vs 普通 9,180 万——TV-小 本就不该由开局编制承接，生成侧同样被产能门挡住。
  - 结论倾向：`×1.30` 预算足以覆盖加厚后的内制成本并提高利润，前提是排产窗口够用；`Q_min +5` 会把"质量刚好过线"的普通方案变成扣分方案，是当前的主要风险项。出现率实测（week 7、seeds 1–40×4 槽，本批 MC-35 与不变式用例钉住）：4 工位 0、8 工位 5.0%、12 工位 10.6%、16 工位 11.8%、20 工位 13.7%、24 工位 15.0%（=参数上限）。
- 本批验证：`npm run validate:blueprint` 19/19、`npm run test:market` 35/35、`npm run validate:market` 35/35、`npm run test:v4`（真实 WASM）319/319、`npm run test:native` 129/129、`npm run derive:high-spec-blueprints -- --check` 无差异、`npm run audit:v4` 与 `npm run check:docs` 通过。

## Issue #182：六阶段工序映射修正与色彩指定拆分（2026-12-04，本批）

- 依据 [STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02](../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md) §3 的主辅映射基线修正蓝图里的三处阶段错位：`coloring` 原挂 art_visual 且主能力写作 `original_art`、`editing` 原挂 sound_delivery、`sound_mix` 原挂 photography_editing。
- 拆出独立的「色彩指定」：从 `coloring` 的 230 点与 50‰ 权重里拆 20%，得到单集 `color_design`（46 点 / 10‰，stage=art_visual，主 `original_art`、协力 `coordination`、核心审美工序，依赖公共角色设计与美术设定）与剩余 `coloring`（184 点 / 40‰，stage=animation，主 `animation`、协力 `original_art`，依赖 `inbetween` 与 `color_design`）。
- 工作项显示名随拆分收窄：`coloring` 由「上色与色彩指定外包」改为「上色外包」，避免色彩指定独立成项后名称仍捆绑两项工序。`composite` 改为同时依赖 `coloring` 与 `background`；`editing` 移入 photography_editing；`sound_mix` 移入 sound_delivery 并依赖 `editing` 与 `common:music`；`delivery_master` 仍是唯一门槛项。
- 锚点全部守住：单集 2,100 点、不可外包 580 点、可外包 1,520 点、单集质量权重 800‰、实例化总量 25,800（TV-小）与 30,000（TV-中）不变；单集工作项由 12 增至 13，实例化工作项由 125/149 增至 135/161，单集关键路径由 1,780 点变为 1,754 点。`color_design` 特意保持可外包，否则会抬高 DEC-PROD-006 的不可外包总量锚点。
- 派生链按新结构重生成并复现：`derive-scale-blueprints`（OVA/短篇六份）、`derive-remaining-blueprints`（TV-大/剧场版三份）、`derive-high-spec-blueprints`（八份变体）三份脚本 `--check` 均无差异，蓝图目录重新打包为 19 份。高规格变体因 `color_design` 进入核心审美 ×1.4 而总量刷新（如 `ova_small_high_spec` 3,377→3,390、`tv_high_spec` 32,220→32,350、`tv_medium_high_spec` 37,428→37,584），不可外包总量不变。
- 顺带修掉一条既有派生漂移：`derive-remaining-blueprints.mjs` 的剧场版 `core` 原为 0，会把内制六项清零并被校验器拒绝，磁盘上的两份剧场版文件因此与脚本输出不一致；现改为内容侧定稿的 1,243 / 2,320 点，脚本与文件自洽，`--check` 通过。
- 受影响断言与基线同步：`docs/fixtures/market_cases.json` MC-28/30/31/32 的高规格 `total_work` 刷新；`content/templates/project_templates.json` 16 套高规格模板的 `episode_total`/`total_work` 随蓝图刷新（只跟随原由旧蓝图派生的字段，OVA-中 `public_work=2800` 这类刻意的矩阵原值不动）；原生 `V4HighSpec` 用例的 `total_work` 3410→3423；新增 `#182 六阶段工序映射…` WASM 用例，逐字段核阶段、主辅能力、依赖与锚点，并断言运行时 `sign_outsourcing` 在新依赖下返回 `DEPENDENCY_UNMET`。
- M2 出口 `tv_medium` 固定 seed 基线随工序结构刷新：工期 49→48 周、外包合同 68→79 张（每集多一张色彩指定）、外包工作量 16,053→16,333、内制 13,947→13,667、外包支出 6,421.2 万→6,533.2 万日元；核心完成量 11,760、可外包完成量 18,240、质量 61 / 评级 C 与扣罚 2,800 万不变。
- 口径裁决依据（非待裁决项）：`DECISION_LOG` 的 v0.5 样例表写「阶段5｜上色 / 色彩指定｜`drawing`」，但该条 DEC-STAFF-008 的状态行已声明「历史六维公式与能力映射由 DEC-STAFF-011 覆盖」，而 DEC-STAFF-011 规定「七维工作项映射以员工系统正式设计基线 §3 为准」，并明确旧 `management/postproduction/drawing` 字段作废。因此本批直接按 §3 落地；已在 DEC-STAFF-008 的表格上方补一句口径提示，说明该表仅存作历史样例，不再作为当前映射依据（未改动任何规则数值）。
- 主辅能力字段同批按 §3 收口（原为两处残余偏差）：`delivery_master.secondary_ability` 由 `sound` 改为 `photography`，`sound_mix.secondary_ability` 由 `coordination` 改为 `direction`；17 份派生蓝图随之重生成并保持 `--check` 无差异。`WorkItem 主辅能力与 polish` 用例的旧钉值（`delivery_master` = `sound`）同步改为 §3 口径，并补钉 `color_design`/`coloring`/`sound_mix`/`delivery_master` 四项辅能力。固定 seed 的 M2 v0.5 与 M2 出口基线在该字段调整后逐项复核，未发生变化（辅能力只影响经验倾向与质量贡献的分配路径，本轮样本上聚合结果相同）。
- 本批验证：`npm run validate:blueprint` 19/19、三份派生脚本 `--check` 差异 0、`npm run validate:market` 35/35、`npm run test:market` 35/35、`npm run test:v4`（真实 WASM）326/326、`npm run test:native` 130/130、`npm run audit:v4`、`npm run check:docs`、`npm run validate:content-assets` 与 `npm run test:content-assets` 全绿。

## Issue #234：员工人物卡接入招聘候选池（2026-12-04，本批）

- 依 zm 裁决一（DEC-STAFF-015）落地"只扩充内容来源，不改招聘机制"：`content/staff` 中 26 张就绪卡经 `scripts/build-staff-catalog.mjs` 打包为内嵌目录（`staff_catalog_generated.cpp`），运行时以 `recruitment.content_candidates` 作为与常规 6 槽、scout、临时候选物理分离的第三条候选来源；`staff_lu_zhaoran` 等未就绪卡被构建脚本挡下并打印理由。
- 出点裁决四问：①独立供给源（不并入 `recruitment.pool`，保留常规池逐候选 oracle 断言与重放基线）；②候选 id 用卡内 `staff.id`（非 seed 派生的 `cand_*`），纳入 INV-02 全局唯一集合；③采用卡值 `weekly_salary/signing_fee`（`M7_TEMP`，优先于 `[PLACEHOLDER]` 公式），卡内 `employment` 仅作提案、注入时统一投影为 `core` 并在构建产物保留 `card_employment`；④`initialize_game` 起至多 2 项、`advance_week` 阶段 7 先清窗口再按 `draw(seed, week, "staff/recruit_content", slot)` 补位，窗口 3 周，均标注 `[M7_TEMP]`，不触碰轮换与保底。
- 运行时：`refresh_content_candidates`、`find_content_candidate`；`hire_core` 在 pool 未命中时查内容候选，过期与 scout 同规则 `NOT_FOUND`，签约费走既有 `salary` 流水；INV-01 校验 `origin=content`/`employment=core`/窗口必填/id 属目录白名单，并复用核心候选 Staff 边界；旧存档缺 `content_candidates` 按空数组读取，下一周补位。
- 测试证据：`scripts/lib/recruit-oracle.mjs` 新增 `PURPOSE.recruit_content` 与 `refreshContentCandidates` 镜像；`scripts/v4.test.mjs` 新增 13 条真实 WASM 用例（目录白名单与 lu_zhaoran 排除、初始化独立供给、9 周窗口/补位逐周 oracle 对拍、轮换与保底隔离、纯 oracle 3000 周覆盖 26 张、内容候选入职与流水、过期拒签、4 类来源篡改拒绝、26 张全量入职、旧存档可读、同 seed 哈希稳定）；`scripts/recruit.test.mjs` 新增 3 条 oracle 用例；`docs/fixtures/recruit_cases.json` 新增 RC-17~19（`content_refresh` op）；原生 `V4ContentCandidates.*` 4 条 gtest，`npm run test:native` 155/155。
- 契约与前端同步：M0 §2/§5/§14.13.1/§14.13.3、DATA_DICTIONARY §3.12/§3.13、`docs/fixtures/v4-contract-shape.json`（新增 7 条形状与 `content_candidates` 可选默认 `[]`）已同步；`apps/web` 的 `isV4Recruitment` 接受可选 `content_candidates`、`origin` 增 `content`，原型校验与共享唯一集合同步；`npm run typecheck`、`npm run audit:v4`、`npm run validate:recruit` 通过。
- 边界：不改初始 4 人、不改招聘费用/保底/窗口/轮换规则本体、不新增 Staff 字段或职业；未运行 520 周 M7 模拟，数值标定归 #59/M7。

## Issue #170 收尾：外包周结果回到合同行与回执对账测试（2026-12-04，本批）

- 外包周结果并入原型合同列表（此前 P2 登记「合同列表仍是累计视图」）：`adaptReceipt` 在可读行之外新增结构化 `outsourcingResults`（id/result/points，与 `report.outsourcing` 同源同序，缺省 result 归 `delivered`）；`WorkDetail` 外注件表的进度列对本周有结果的合同追加「本周 +N · 正常交付/延误/返工」小字，仍只消费核心回执事实，不另算进度。
- 反馈链路对账测试补强（此前 P2 登记「成本/外包回执只有核心字段断言」）：`v4Adapter.test.ts` 新增 4 条——结构化周结果形态与空回执不造假、六桶成本（salary/temporary/operations/production/overtime/polish）全部进入回执且金额为负、`cashDelta` 与 `report.funds.delta` 同口径、零金额桶不产生空行且 costs 缺省时不伪装有支出。
- 验证：`npm run typecheck` 通过；`apps/web` 内 `v4Adapter` + `v4Integration` 22/22。WASM 相关本地用例因本机无 Emscripten 无法重编核心（既有环境限制），由 CI 的 WASM 契约与 browser 用例覆盖。
- 边界：纯前端展示与适配器测试，无契约/错误码/命令面变更，未触碰 M0 §5 与数值规则。

## Issue #252 分支清理：线上验证脚本与载入容错提取（2026-12-04，本批）

- 从旧分支 `chore/live-public-validation-20261201` 提取线上发布验证价值，按当前结构重写为通用流程：`scripts/lib/live-check.mjs`（页面错误 / Console error / 网络失败收集与入口资源校验）、`scripts/live-public-check.mjs`（直连）、`scripts/live-public-proxy-check.mjs`（固定 origin 代理）。线上地址与浏览器均走环境变量（`LIVE_URL` / `BROWSER_CHANNEL` / `BROWSER_EXECUTABLE`），不写死构建哈希资源名，代理在浏览器启动失败等异常路径也会关闭。新增 `npm run check:live` / `check:live:proxy`。
- 从旧分支 `fix/live-v4-loader-retry-20261201` 提取载入容错：新增 `apps/web/src/services/loadRetry.ts`（暂态下载失败重试、确定性失败不重试、错误原因分级），接入 `gameV4.ts` 与 `gameCoreV4.ts`；启动失败界面补「重新载入」入口。旧分支的临时预热与旧页面断言不再保留。
- 其余四个旧分支只做核对：`feat/issue-182-stage-mapping` 与当前 main 的六阶段映射逐项一致（仅两处命名差异）；`feat/project-content-cards` 被 #235 裁决取代；`feat/m5-staff-growth` 已由 PR #249 完整合入；`feat/random-systems-20261130` 的机制与现行生产/市场/机会模型存在耦合，暂缓保留，结论见 #252。
- 验证：`npm run typecheck` 通过；`loadRetry` 5/5；线上检查脚本经本地静态站点实测（直连与代理两入口均通过）。WASM 相关本地用例仍受无 Emscripten 限制，由 CI 覆盖。

## Issue #54 成长体系前置修正与默契规则核对（2026-12-05）

- C-4 收口：`kernel.cpp` 的共用 `kSecondaryExperiencePermille` 拆为 `kSecondaryAbilityExperiencePermille`（工作项辅能力次要经验）与 `kCoordinationExperiencePermille`（主责带有效协力的统筹经验），初值同为 280‰ 且各自标记 `[M7_TEMP]`；Runtime 两个调用点分别走 `experience_for_secondary()` / `experience_for_coordination()`，参数清单 §4 同步。
- 潜力随机子坐标拆开：主能力由 `sub(9)` 改 `sub(11)%31+10`，非主能力由 `sub(9)` 改 `sub(12)%41`，避免两路分布共用坐标且与第 7 维能力抽样重叠；招聘 Oracle 与参数清单同步，新增定向用例。
- C-5（老搭档默契）：按 DECISION_LOG §老搭档效应核对，现实现取本周全体 assigned、无 A/S 评级过滤、非逐对去重；权威规则要求只查监督/脚本主责/作画主责三人且逐对不重复叠加。因改为逐对会改变玩家可观察的磨合减免幅度，按四类授权第 4 类登记为需 zm 裁决项，不擅自改写规则。
- 验证：原生 162/162、招聘 Oracle 23/23、`check:docs` 通过；未跑 520 周模拟，WASM 对拍由 CI 覆盖。证据见 `docs/evidence/ISSUE54_GROWTH_SYSTEM_CLOSEOUT_2026-12-05.md`。

## Issue #59 不可外包比例 ±5% 微扰接入（2026-12-05）

- DEC-MARKET-003 最后一个未接入轴落地：`generate_offer` 用独立坐标 k=11 做 ±5% 微扰，四舍五入并钳到 [100, total_work]；产能可达门与保底利润校验都改用微扰后的不可外包量，避免写出超出产能线的企划。`market-oracle.generateOffer` / `isCapacityReachable` 同式同坐标，内容模板路径原有的 k=8 微扰保留。
- 参数清单 §11.1 更新为已接入并标 `[M7_TEMP]`；新增 32 条市场 Oracle 用例中的一条逐坐标对拍，原生高规格用例的硬编码点数改为 ±5% 区间断言。
- C-17 题材映射、到期口径区分、竞品目录化、Oracle 缺口继续登记，不擅自改枚举或堆叠断言；特殊商业机会 `trigger_permille` 无 Runtime 消费者，不算已生效参数。
- 验证：市场 Oracle 32/32、原生 162/162、`check:docs` 通过；WASM 对拍由 CI 覆盖；未跑 520 周模拟。证据见 `docs/evidence/ISSUE59_MARKET_PERTURBATION_CLOSEOUT_2026-12-05.md`。

## Issue #58 随机基础设施收口与存档复现证据（2026-12-05）

- `event.cpp` 的本地 `fnv1a()` 第二实现删除，两处事件 purpose 派生统一走 `kernel::hash_text()`；算法逐行相同，行为不变，避免任一改动造成事件流漂移。
- `saveGameV4.wasm.test.ts` 新增真实写盘→读档→继续推进 3 周专项：seed 7 开局承制、3 名员工归属、加班计划、IndexedDB 写读、真实核心推进；断言读档后与连续运行状态及 `hash_state` 逐字段一致，且疲劳确实发生变化（覆盖加班/疲劳链）。
- 不扩大实现：工作量随机波动仍不列为 M7 前置阻塞；C-17 题材热度归 #59；特殊商业机会 `trigger_permille` 无 Runtime 消费者不算已生效参数；分布形状未定义不凭直觉补造；520 周脚本仍为 L3 专项。
- 验证：原生 162/162、`apps/web` typecheck 通过；WASM 用例由 CI 覆盖；未跑 520 周模拟。证据见 `docs/evidence/ISSUE58_RANDOM_INFRA_CLOSEOUT_2026-12-05.md`。

## Issue #63 疲劳红灯按裁决对齐基线（2026-12-05）

- 按 2026-12-04 zm 裁决核对，发现两处偏离：①`forced_rest_weeks_for_fatigue` 采用 90–94→1 周 / ≥95→2 周分档，裁决要求 `≥90` 一律连续 2 周；②`advance_week` 与 `preview_next_week` 两处判定都带加班前置条件，常规周高疲劳明确不触发，与「只看最终疲劳值」冲突。
- 改为单一 `kForcedRestWeeks = 2` 并删除分档常量；两处判定去掉 `overtime_assigned` / `overtime_next` 前置条件。既有语义不变：触发周照常出活计薪、W+1 起休养、阶段 7 每周倒计时减 1、休养周不贡献产能并照付周薪。
- 玩家可见：员工行与项目成员卡新增「强制休养 N 周（不产出、薪资照付）」标注；下周预览的 `status` / `forced_rest_weeks_next` 此前已接入。
- 测试同步：原生 `V4StaffFlow` 三条（91→2 周；常规周 95 触发 2 周；倒计时 2/1/0 与期满恢复），`scripts/v4.test.mjs` 三条同名改写。文档同步参数清单 §红灯、`DATA_DICTIONARY_V4`、`DOMAIN_ARCHITECTURE` 延迟生效表，并在 #57 证据文档标注被裁决取代。
- 未改：病假仍不纳入首版；关键路径表述与第 4 条差异清理已在 PR #267 处理（同批并入 `DEC-FINANCE-003`）。
- 2026-12-04 zm 采纳方案 A：保留疲劳规则、接受产能影响、重核 TV 工期基准。据此把两条 M2 长跑金值用例按新事实改写——十集改为「`core_total − core_done ≤ 1`」并保留逐周单调与结算断言；十二集改为锁定「week 52 到期自动结算、核心 10,796/11,760、门槛 5/12」，并把金值集中到 `facts` 一处便于后续校准。
- 扩编对照（裁决明确要求）：在十集用例结尾验证「首作交付 → 免费 Lv.1 → 核心编制 4→8 → 可签第 5 名核心」，证明玩家能用编制改善产能而非依赖加班；同时记录新结论——`upgrade_facility_expansion` 要求 `previous_level > 0`，所以十二集作为**首部**作品时玩家没有扩编手段。
- 参数清单新增 §25.1.1「疲劳节奏下的工期基线」，把基础产能上界、约 25% 疲劳损失、编制线性放大三档分开列，并给出十集/十二集实测。证据见 `docs/evidence/ISSUE63_A_PACING_REBASELINE_2026-12-05.md`。
- 验证：`apps/web` typecheck、`check:docs` 通过；原生与 WASM 契约由 CI 覆盖（本机沙箱黑名单拦截 reg.exe，VsDevCmd 无法初始化）。证据见 `docs/evidence/ISSUE63_RED_LIGHT_BASELINE_ALIGN_2026-12-05.md`。

## Issue #59 C-17 题材↔热度显式映射与刷新链路（2026-12-05）

- 按 2026-12-04 zm 裁决落地：两套分类不合并、不改名。新增 `kGenreHeatWeights`（六题材 → sf/drama/family/romance 四维度，每组和 1000‰，`[M7_TEMP]` 候选值），`heat_factor` 改为按映射加权均值；维度缺失或档位非法时剔除该权重后归一化，未映射题材返回中性 1000，不再用 `value("level","mid")` 兜底。
- 补齐热度真实更新路径：`weekly_market_step` 每轮按 `(seed, week, 维度)` 坐标抽四档（`Stream::market` + `purpose=hash('heat')` + `index=hash_text(维度)`），档位未变时保留原 `changed_week`；`market-oracle` 新增 `nextHeat` 同式同坐标。
- 开局题材归位：`initial_market` 四个企划原先把热度维度名当题材（靠同名巧合命中），现改为 `scifi` / `daily` / `action` / `idol`，名字与档位不变。
- 契约收紧：`validate` 新增 `INV-01 market.heat 含非热度维度键`，题材名混入 heat 即 fail-closed；前端 `isV4Market` 与 `genreHeat.ts` 同表，工作台与原型的热度文案改走加权档位，未映射题材显示 `—`。
- 验证：市场 Oracle 35/35（新增映射覆盖/权重和、禁止同名兜底、逐周刷新三条）、`check:docs` 通过、`apps/web` typecheck 通过；`apps/web` 单测 453 通过/30 失败与基线逐项一致（全部为本机缺 WASM 产物，由 CI 覆盖）。原生用例由 CI `native-tests` 校验（本机沙箱黑名单拦截 reg.exe，VsDevCmd 无法初始化）。未跑 520 周模拟。证据见 `docs/evidence/ISSUE59_C17_GENRE_HEAT_MAPPING_2026-12-05.md`。
- 仍待处理：fantasy/sports 无固定开局样例（仅生成器与内容目录覆盖）；权重为候选值，M7 统一标定时再调。

## Issue #63 裁决第 1/4 条清理：关键路径表述与三处口径差异（2026-12-05）

- 第 1 条（关键路径）：全仓没有「关键路径优先」字面表述，也没有最长路径计算实现；但 `DOMAIN_ARCHITECTURE` H5 假设仍写「按门槛/关键路径/方针」，§23.2 也缺否认句。已改为「依赖解锁 + 人工指派锁 + 自动流转 + 生产方针」，并补一条：Runtime 不算最长路径 / CPM，可开工集合由 `kernel::is_unlocked` 决定、候选排序按稳定 id，蓝图里的「单集关键路径 N 点」只是依赖 DAG 的派生度量。
- 第 4 条之一（监督 50%）：`NUMERICAL_PARAMETERS_CATALOG` §25.1 路线B样例仍按 60% 折算，与同节「旧 60% 作废」自相矛盾。按 50% 重算：理论 564 → 555 点/周、85% 后 479 → 472、40 周 19,160 → 18,880、需外包 10,840 → 11,120。只重算百分比，不重新标定。
- 第 4 条之二（职业映射展示副本）：`apps/web/src/copy/professionMap.generated.json` 的 `support_permille` 800（原型期 PR #249 遗留）与内核 `kAssistExperiencePermille = 750` 冲突，已同步为 750，并在 `professionMap.ts` 注明镜像内核、仅供文案回显、不参与结算。该模块三个导出目前无消费者，故只同步数值、不接新用法。
- 第 4 条之三（主责/协力回显）：工作台只写「系数由核心结算」，项目卡片只回显主能力标签与参与名单；全前端无 80%/75%/60% 倍率硬编码，回显链路无需改动。
- 验证：`check:docs` 与 `apps/web` typecheck 通过；本轮只动文档与一个无引用的展示常量，不涉及 C++/WASM/存档。证据见 `docs/evidence/ISSUE63_RULING_CLEANUP_2026-12-05.md`。
- 同批未合入：疲劳红灯按裁决改「≥90 统一 2 周、取消加班前置」的实现走 PR #266，因触发铁三角工期冲突（常规周也休养后稳态产能折损约 25%，十二集 TV-medium 由 week 48 completed 变为 deadline）停在草稿，等 zm 在 #63 就 A/B/C 方案裁决。

## Issue #64 D-13 `production` 双口径展示落地（2026-12-05）

- 按 2026-12-04 zm 裁决（`DEC-FINANCE-003`，DECISION_LOG §31）落地：两个口径长期保留、不合并，展示/报表/文档必须注明统计范围，不得相加，不得把含定金的账本总额称为项目制作成本。
- 展示层：游戏界面的周报成本块新增 `cost-scope-note`，现金流水面板 note 补口径差；内测工作台的周结算回执 fineprint 与公司账本页头同步补同样声明。`StudioPage` 是 `main.tsx` 已不路由的废弃入口，未改。
- 文档：新增 `DEC-FINANCE-003` 作为唯一引用锚点，`DATA_DICTIONARY_V4` §3.6 与 `NUMERICAL_PARAMETERS_CATALOG` 周制作费归因边界各补一句。
- 按裁决边界未做：不新增账本/字段/错误码、不改 `validate`、不为该口径重复堆断言；账本表格「类目」列仍显示原始 category id，避免把口径修正和文案重构混在一个 PR。
- 验证：`apps/web` typecheck、`check:docs` 通过；无 C++/WASM/存档改动。证据见 `docs/evidence/ISSUE64_D13_PRODUCTION_DUAL_CALIBER_2026-12-05.md`。

## Issue #64 十二集 TV-medium 到期路径的真实账目核算（2026-12-05）

- 背景：#63 A 裁决后十二集由「week 48 完成」变为「week 52 到期结算」，完成态经济模型不再适用，`#64` 第 1 条要求的「用真实生产结果核算费用」需要按到期路径重录。
- 实测（seed 20261128，真实逐周排产）：合同款 200,000,000、违约金 83,040,000（占合同款 41.52%，已计入 `total_costs`）、总成本 187,785,680、商业分成 134,136、项目归因利润 **+12,348,456**、失败合同 0、门槛 5/12。
- 结论一：承制模式下到期失败不等于亏钱——合同款立项即入账，代价是违约金吞掉约四成合同款（毛利被压到 6.2%），不是零成本。
- 结论二：`fixed_prelaunch_cost*` 三元组只在 `m4_commercial && !aborted` 时产生，承制十二集不触发 INV-22 的「名义=实付+豁免」分支；已写成事实锁定断言，改走商业路径时会先红。
- 对拍：`penalty === penalty_paid`、`total_costs === Σcosts`、项目侧 `production` 与账本 `work_id=项目` 逐笔一致、`outsourcing` 与 `outsourcing_prepaid` 逐笔一致；收入/罚金/利润集中在 `econFacts` 一处校准。
- 不改任何规则或数值；不是 M7 标定结论。证据见 `docs/evidence/ISSUE64_TV_MEDIUM_DEADLINE_ECON_2026-12-05.md`。

## Issue #263 轻松开始：推荐人员安排（2026-12-07，审查第 3 项的首块）

- 背景：审查要求「推荐方案必须复用 Runtime 规则和实际状态，不复制一套独立经营规则」，并「先核实当前命令是否支持安全地逐项执行，避免半途失败造成部分安排」。
- 实现：新增 `assignmentRecommendation.ts`，只读核心状态给出**一条**建议——按不可外包且未完成的工作项汇总各能力剩余点数，从「空闲、未强制休养、非监督」的核心员工里挑主能力对得上最大剩余活的那位；同分比能力值，再同按 id 稳定排序。已被别的项目占用的员工不进入推荐（人员唯一归属仍由核心守）。
- 界面：教程「给这部片派个人就能开工」一步内显示「推荐安排：姓名（职业）」+ 剩余点数说明 + 「采用这个安排」按钮；点击后调用单条 `assign_staff`，由核心校验并更新状态，教程随真实状态前进。
- 不新增批量接口：推荐只落一个人（按 #286 的「一人进组即开工」），单条命令天然原子，不存在半途状态。
- 测试：`assignmentRecommendation.test.ts` 5 条（按剩余量挑人、外包项不参与、监督/休养/占用者排除、无人可选返回空、项目非 producing 或已完工不推荐）。
- 未做：推荐企划、推荐制作方针；双深度开关（第 1 项）；助理异常态（第 5 项）。

## Issue #263 双深度引导：轻松开始 / 自主经营（2026-12-07，审查第 1 项首块）

- `TutorialProgress` 新增 `depth: 'light' | 'free'`，默认 `light`；旧本地记录没有该字段时按 `light` 读回，不判损坏。
- `isTutorialVisible` 在 `free` 下返回 false：自主经营不自动弹引导；进度照常随真实状态推进，切回轻松开始时从当前步继续（深度只是偏好，不推进也不重置）。
- 设置卡「画面与声音」组新增「开局引导」：`轻松开始 / 自主经营` 二态按钮，`aria-pressed` 表达当前档位；文案说明「自主经营关掉自动引导，需要时再自己打开」。
- 与推荐安排的关系：推荐块只在轻松开始的教程气泡里出现；自主经营不打扰，玩家仍可在人事页自己排人。
- 测试：`tutorial.test.ts` 新增 2 条（自主经营不自动弹、深度本地存取与旧记录兼容），共 10 条通过。
- 未做：审查第 4 项机制说明两层化、第 5 项助理异常态、第 6 项路径重验收；自定义企划/制作方针的推荐。

## Issue #263 助理异常态：没人干活 / 现金不够（2026-12-07，审查第 5 项首块）

- `hasExecutor` 判定「这部片有没有人干活」：只认非监督、未强制休养、归属本片的执行员工；立项时监督自动归属，所以「只有监督在盯」按没人干活处理，与 #286 的开工语义一致。
- 引导优先级改为：未看事件 > 没人干活 > 现金不够 > 没有项目。前两条为本轮新增：没人干活给「去人事排人」并直接落到名册；`preview_next_week` 的 shortfall > 0 时给「账上的钱不够撑到下周」并落到本周回执（前端不自己估算缺口）。
- `AssistantAction` 新增 `staff` 导航；文案全部进 `copy/wording.ts`，组件不留中文。
- 测试：`Assistant.test.ts` 7 条（只有监督不算开工、休养者不算、优先级、现金分支、无项目分支、事件优先、公司收摊不出声）。
- 未做：工作项暂不可做的专门提示（需判前置未交付并指向具体环节）；监督候选不合格沿用立项弹层的候选过滤，未在助理重复第二套判断。

## Issue #263 机制说明拆两层（2026-12-07，审查第 4 项）

- 新增 `MechanismHelp`：五个主题（监督 / 工作项流转 / 制作方针 / 外包 / 财务），每条先给一句摘要，细节收在原生 `<details>` 折叠里、默认不展开。
- 设置卡新增「机制说明」组（`shell.menu.groups` 由 3 组扩为 4 组，关于顺延）。这样 #292 的「自主经营」关掉自动引导后，仍有按主题查看的固定入口。
- 文案全部进 `copy/wording.ts` 的 `shell.help`，用社内说法（外注、场地开销），有意不写具体数值，避免与标定值脱钩（参见 `ENGINEERING_CHANGE_GOVERNANCE` §8）。
- 测试：`MechanismHelp.test.tsx` 2 条（五条主题都渲染、细节在折叠里且默认不展开、主题不重复）。
- 未做：跨局「已读」标记（审查提到不重复讲解熟悉的操作，需要本地已读状态）。

## Issue #263 推荐企划（2026-12-07，审查第 3 项第二块）

- 新增 `offerRecommendation.ts`：过滤声望不足、有前置作品要求、仍在锁定期、不在当前市场的企划；按「每周必须自己做的活」（`non_outsourceable_work / duration_weeks`，缺字段退回 `total_work`）升序，同值比目标质量线，再按 id 稳定排序，返回第一份。
- 只做筛选与排序：不估算收入、不预测成败、不引入产能假设；工作量与工期都取核心给的值。
- 教程「打开一份企划」步显示 `推荐企划：<片名>` + 每周工作量与质量线；点采用即选中并跳到业务页，教程随真实选择推进。推荐块泛化为 `lead + detail`，与人员安排共用。
- 测试：`offerRecommendation.test.ts` 4 条（按压力挑、资格过滤、同值排序、无候选返回空）。
- 未做：推荐制作方针；按预算/回报率排序（需先定义经济口径）。

## Issue #263 两条认知投入路径进 CI（2026-12-07，审查第 6 项）

- `scripts/browser.test.mjs` 新增两条用例，跑在 `asset browser verification`：
  - 轻松开始：保留教程 → 业务 → 断言出现「推荐企划：」→ 点「采用这个安排」→ 断言教程推进到承接方式；
  - 自主经营：菜单切到自主经营后气泡消失，切回轻松开始回到原步骤（不重置）。
- 结果 `# tests 9 / # pass 9`，两条一次通过。用例名按实际覆盖收窄（本条只覆盖推荐企划，不含推荐安排）。

## 文案术语规则修正（2026-12-07，#263 评论 7462534673 裁决）

- 裁决口径：屏蔽开发者黑话，不屏蔽行业语言；「外包」「产能」「监督」「原画」「演出」「摄影」等按行业词照常使用，不做全局替换。
- 移除自造说法：玩家可见文案里的「外注」统一回到「外包」（`wording.ts` 47 处、`labels.ts` 15 处，含按钮、字段、提示与机制说明）；「正式社员」改为「正式员工」（23 + 1 处），`studioText` 的映射同步。
- 推荐说明改用裁决给出的推荐表达：「不可外包的原画工作」，不再写「必须自己做的原画活」。
- 测试：`PrototypeApp.test.tsx` 的禁词表收敛为明确的开发者黑话（核心 / 归档 / Archive / placeholder / WASM / C++ / 契约 / 原子 / Mock / v4 / advance_week / 投影 / pixel / teaser），新增一条回归用例断言行业词经 `studioText` 后原样保留。
- 未做：`CAPACITY_EXCEEDED` 等少数句式仍用「档期」表述，属行业词正常用法，不纳入替换。

## 开局经济基准同步（2026-12-07，#263 裁决第 2 条）

- 现行计划文档不再保留旧开局：`DEVELOPMENT_ROADMAP` 的 M2 口径改为 10,600,000 / 177,200（监督 44,600、作画 45,200、演出 42,800、脚本 44,600）与 S=61.96/53.52/57.84/51.52；
  `M2_M4_PROJECT_LOOP` 的 `initialize` 描述同步为期初 10,600,000、周薪合计 177,200，并注明旧值作废。
- 6 份按旧工资体系推导的证据/审计文档（#61/#64 收口、#63 双运行时标定、#63 A 节奏重算、M7 输入包、标定审计、财务契约审计）在正文首段加「口径更新」标注，
  明确旧 14,000,000 / 786,000 已由裁决取代、按旧工资推导的现金流与产能结论只作历史证据；`updated` 同步为 2026-12-07。
- 未改：任何数值、规则或 Runtime；`PLAYER_OPENING_EXPERIENCE_AND_TUTORIAL_BASELINE` 的旧名册表本就标注为历史快照，保持原样。

## 开局名册快照对照（2026-12-07，#263 裁决第 3 条）

- `economy-calibration.test.mjs` 新增用例：Runtime `initialize` 与 `content/opening/starting_team.json` 逐条对照——期初资金、余额、设施等级、四人姓名/职业/周薪，且恰好一名监督；同 seed 重放快照必须一致。
- 对照按**职业**匹配：Runtime 沿用槽位 id（`staff_dir` / `staff_ka` / `staff_anim` / `staff_post`），内容卡用人物 id（`staff_lu_zhiyuan` 等），两套 id 本就不同源；用例同时要求内容卡职业唯一。
- `m7-scenarios.test.mjs` 的预演断言不再手写 10600000，改读内容卡的 `initial_company_state.opening_funds`。
- 发现并记录：`scripts/m7-scenarios.test.mjs` 不在任何工作流触发路径、也没有 npm script 指向它，写在该文件里的用例不会在 CI 执行；对照用例因此放在已门禁的 `economy-calibration`。是否给 M7 预演单独加门禁待定。

## Issue #263 推荐制作方针（2026-12-07，审查第 3 项收口）

- **不需新增核心命令**：`preview_next_week` 按传入的完整 `state` 计算，而方针本来就存在 `state.works[].plan`；前端已有只读 `previewNextWeekV4(state)`。于是克隆状态、只改候选方针、让核心逐份预演即可对照，全程不改状态、不动命令签名与回执，属 B 级模块实现，不改变 C 级契约，无需另走裁决。
- 新增 `planRecommendation.ts`：候选只枚举「优先方向」的合法值并排除当前值；四项指标（推进点数、外包缺口、疲劳上界、现金缺口）全部取自核心预演回执，界面不自己估。只有**严格占优**才给建议：四项都不差且至少一项变好；同分按固定顺序挑，保证可复现。
- 教程「推进本周」步显示推荐方针与前后预计点数；点采用走现有 `set_work_plan`，不新增批量命令。`TutorialCoach` 的建议项支持自定义采用按钮文案。
- 测试：`planRecommendation.test.ts` 6 条（严格占优各边界、指标只取回执、打磨行不计推进、挑优、候选枚举、克隆不改原状态）。
- 未做：跨多项工作的组合方针对照（候选空间随项目数指数增长，且「严格占优」对多目标的定义需另行裁决）；强度 / 加班 / 外包策略不在候选里——这些会同时改变现金与疲劳，单项占优不足以说明整体更优。

## Issue #60 M7 520 周正式模拟（2026-12-07，PR #309 合并）

- zm 已授权启动正式模拟；先由 PR #305 修正轻微/严重延期分层并验证真实 Runtime 可达性，再由 PR #309 落地可复现运行器（12 组矩阵、opt-in、精确提交、第 260 周存档重放），并修正交付统计按 Runtime Archive 的 `DELIVERED`/`ABORTED` 口径。
- 正式运行 `47938641219` 12/12 成功：3 条路线 × 4 变体 × 3 seed，每组 520 周真实 V4 WASM；状态有效、无破产、重放一致。
- **结论：12 组终局声望全部为 0（T0），全部声望目标与质量类预登记区间未通过**。现金不是约束（终局 3.98–7.78 亿），主因是强制交付与 Q_min 质量违约常态化；正向声望不足以抵消负向累计。
- 延期分层路径本次未覆盖：`delayed_deliveries` 全为 0，场景策略未使用 `request_extension`；是否纳入策略命令待裁决。未改任何 `M7_TEMP` 参数，#60 保持开放。
- 证据：`docs/evidence/ISSUE60_M7_FORMAL_RUN_2026-12-07.md`。PR #308 因与 #309 重复已关闭。

## Issue #281 通用随机内容卡首版（2026-12-08）

- 新增 `scripts/lib/generic-content.mjs`：以固定值 / 候选集合 / 范围随机 / 条件依赖 / 推导字段五类声明式规则描述通用卡；独立随机坐标 `(seed, week, index, Stream.misc, purpose=hashText('generic_content'))`，不扰动既有市场/生产/事件坐标。
- 新增 `content/generic/project_cards.json`：原创草稿与市场改编各一张通用卡；蓝图 id 推导规模/集数，条件依赖在抽取前收窄候选池；空池 / 约束冲突 / 非法坐标 / 重复 id 均显式失败，不静默回退。
- 生成实例先过自身完整性校验，测试再映射为正式企划卡交 `loadOriginalProjectCards` / `loadMarketProjectCards` 校验；7 条定向测试接入 `content assets validation` 门禁。
- 证据：`docs/evidence/ISSUE281_GENERIC_CONTENT_CARD_2026-12-08.md`。
- 未做：运行时入池（会改变固定 seed 下的卡序列，影响已完成的 M7 正式结果，入口选择待裁决）；在线 AI、内容丰富度与概率调参；Runtime/WASM 契约变更。

## Issue #60 M7 正式结果的输入侧归因（2026-12-09）

- 复核 12 份正式运行工件（`47938641219`）后发现：12 组全塌不是 12 个独立失败，而是同一条输入错误在三条路线上的三种表现。
- **接单顺序**：`scripts/lib/m7-scenarios.mjs` 的 `pickOffer` 以 `commitment → offer.id` 排序，而 `contract` 模式的 `commitment` 恒为 0，实际按 id 接单。开局四槽中 `offer_03` 只允许 committee 被过滤，剩下 `offer_01`(TV-小) / `02`(OVA-大) / `04`(短篇) 被依次接走。
- **负载算术**：按 `non_outsourceable_total / duration_weeks`，四槽每周核心需求为 203.8 / 91.3 / 84.3 / 85.2 点；以 #63 A 实测的 216 点/周（10,599 点 ÷ 49 周，4 核心 + 1 弹性）为分母，双开 = 137%、三开 = 176%，从第一周起就超出产能；只有单开（committee 承诺最低 → 28M 的 OVA-小）落在 39%。
- **扩建死锁**：Lv.1 只在正常 `deliver_work` 且 `forced=false` 时发放（DEC-COMPANY-004 仍为「待裁决假设」），到期强制交付不走该分支；首作一旦被强制交付，`upgrade_facility_expansion` 也会因 `previous_level == 0` 拒绝，4 人编制永久锁死。工件侧证：10/12 组 `salaried_staff_peak = 4`、12/12 组 `facility_upgrades = 0`，仅两组各出现 1–3 部正常交付后才签下第 5 人。
- **结论**：这批结果不能作为声望曲线/质量基准的数值证据；先修场景输入再重跑，否则外包质量上限一类调参只会改坏本已可行的单开路线。
- **与 #312 的关系**：`fbc65786` 已给三开加 `openingWorkload` 前置键、给 Lv.0 加单开上限、按声望封顶弹性工位；`asset_light_dual` / `steady_normal` 在 Lv.0 仍按 id 先接 TV-小（94% 负载、6% 余量），扩建死锁边界仍待裁决。
- 同步修正玩家可见文案：`wording.ts` 场地扩展的 `firstWork` 由「首部作品交付后免费升至 1 级」改为「首部作品正常交片后免费升至 1 级」，与 M0 §14.9 现行边界及其余三处文案一致。
- 证据：`docs/evidence/ISSUE60_M7_STAFFING_TRAP_2026-12-09.md`。未改任何数值、路线、seed、预登记区间与 Runtime 契约，未重跑正式模拟。

## Issue #60 M7 场景输入修正：Lv.0 按负载接单 + Lv.1 编制补满（2026-12-09）

- 落实 `ISSUE60_M7_STAFFING_TRAP_2026-12-09.md` 的两条残留，只改场景输入：`pickOffer` 在 Lv.0 对**所有路线**按 `openingWorkload` 排序；新增 `coreTopUp` 在 Lv.1 后把空席位补成真实产能（每周最多 2 人、先过签约后现金储备、未开满并发时给监督留席）。
- 定向用例 15/15 通过（本机原生重编 CLI；CI 走 WASM 同一套用例），新增 2 条：Lv.0 排序（双开/稳健选 OVA-大、单开仍选 OVA-小）、Lv.1 补员（补 3 人、留 1 席、现金门槛、单开不补）。
- 52 周预演对照（同 seed）：双开 强制 1→0、均质 42→57、核心 4→8、Lv0→Lv1；稳健 强制 1→1、均质 41→49、核心 4→8；三开 强制 2→1、均质 34→50、核心 5→8。三次分叉重放一致。
- 剩余 1 次强制交付来自「双开同周开工、两部都差 5% 内到期」，需排程启发式，本次不混入；未改 `M7_TEMP` 数值、路线/seed/预登记区间、Runtime 契约，未跑 520 周。
- 证据：`docs/evidence/ISSUE60_M7_STRATEGY_STAFFING_2026-12-09.md`。

## Issue #60 M7 长跑排程错峰与事件解析修正（2026-12-09，PR #320 合并）

- 520 周中断的根因不是数值，是事件卡里两个 `kind=outsource` 选项缺 `vendor_request`：按 #122 规则返回 `MODE_NOT_ALLOWED`（玩家侧灰按钮），策略固定取 `options[0]` 命中它，事件停在未查看，INV-23 让下周 `advance_week` 抛 `INVALID_PHASE`。首轮 9 组失败即此。
- 改为按登记顺序逐个尝试可执行选项，失败按错误码计 `event_option_rejections`，全部不可执行才计 `unresolved_event_weeks`。7 个原失败 seed 全部跑满 520 周。内容卡未改（补载荷还是改 kind 会改变玩家可见产出，待裁决）。
- 并行路线新增 `stagger_weeks`（双开/稳健 2 周、三开 3 周、单开不设）与观测 `stagger_skips`。520 周同 seed 对照：双开强制 21→7、稳健 16→8、三开 4 seed 合计 135→43（77%→34%）；代价是开工数下降，均质与峰值声望上升。
- 定向用例 17/17，30 组 52 周预演与文档检查通过；跨进程同输入两次运行终局 hash 一致。
- 证据：`docs/evidence/ISSUE60_M7_LONG_RUN_SCHEDULING_2026-12-09.md`。

## Issue #60 第二轮 520 周正式模拟（2026-12-09，PR #321 合并）

- 30 组首次全部跑满 520 周（首轮 20 组有效 + 9 组 `INVALID_PHASE` + 1 组取消）。强制交付 473/637（74.3%）→ 245/857（28.6%），D 档 58.1%→14.8%，B 档 1.4%→16.6%，均质 41.3–55.4 → 56.5–58.6；A/S 仍为 0。
- **声望目标 60/60 全部不达标，且结构不可达**：评级阶梯 S≥85 / A≥75 / B≥65，正分 S 26,000 / A 9,000 / B 2,400。857 部交付最高单部质量 73 分、A 档 0 部；每组 B 档中位数 3 部。到 T6 需 25 部满额 B 档 TV，而 520 周单路线仅 27–33 部交付。瓶颈在质量传导链，不在排程。
- 两处边界：三开「全社内」并未关闭 Runtime 自动外包（`WorkPlan::outsourcing` 默认 `gap_fill`，见 #318 §2.1），现有外包指标不覆盖；CI 该次运行最终 27 成功 / 3 组超时取消（Scenario 12/13/15，均为三开），已把 `timeout-minutes` 60→120，本机同场景原生约 3 分钟。
- 数据源为本机原生 CLI 全量 30 组（30/30 completed、30/30 到达 520 周、分叉重放一致）。native 与 WASM 逐位一致性于 2026-12-11 补验通过（30/30 指标与分叉 hash 全等，见 `ISSUE60_NATIVE_WASM_CROSSCHECK_2026-12-11.md`）；此前「产物不可达」是下载时把 auth 转发到 blob 导致 403，非网络问题。
- 证据：`docs/evidence/ISSUE60_M7_SECOND_FORMAL_RUN_2026-12-09.md`（含 30 组明细）。

## Issue #60 正式矩阵超时与计数口径修正（2026-12-10，PR #324 合并）

- run `48313966233` 最终 27 成功 / 3 组超时取消（`Scenario 12/13/15`，均三开，顶满 60 分钟）；成功样本耗时中位 29.1 分钟、最长 53.0 分钟。`timeout-minutes` 60→120，上传改 `if-no-files-found: warn`。
- 修 `event_resolutions` 口径：原按「尝试前 pending 数」累加，非成功解决数；改为真正 `resolve` 成功才 +1。定向用例 17/17。
- 修复实证：run `48465339845` 30/30 全绿，上次被取消的 Scenario 15 本轮用时 78.9 分钟（超旧 60 分钟上限），证明修复有效。

## Issue #60 质量天花板定位与 DEC-REP-003 结果（2026-12-10，PR #325 / #327 合并）

- §4.2 机制定位：单项质量上限 `q_cap ≈ s+8`（`kernel.cpp:1048-1052`），开局执行者 S 51.5–62 → 上限 62–72；破 A 档需 S≥66.5，池内仅 4 张达标卡且周薪约 5 倍；监督加成要 S>70 才起算。双开/三开/稳健均补满 8 人、现金门槛零拦截，最高质量仍 72–73 → **补员突破不了，是公式+能力卡封顶**。
- DEC-REP-003（commit `a6bbf67`，未达标按档计入声望）后重编原生 CLI、本地 4 并发 27 分钟跑完 30 组（30/30 week=520、replay 一致、新规则生效已核）。结果**仍 0/30 达标、A/S=0、最高单部质量 72**：单开最好 7,522（目标 300,000 的 2.5%）、steady 最好 29,505（目标 60,000 的 49%）。**放宽声望未解决目标不可达，根因是质量天花板不是声望公式**。
- 对比口径诚实标注：旧数据 `source_commit=03e0d79`，两版间隔了 #320/#324 与规则改动，同 seed 峰值有升有降属轨迹分叉（强制交付数变化），非纯规则 A/B，只给绝对口径。CI run `48533732890`（`a6bbf67`）最终 30/30 success（3h12m）；2026-12-11 补齐产物下载并重做 WASM vs 原生交叉校验，**9 项指标 + 分叉 hash 全部 30/30 逐位相等**（证据 `ISSUE60_NATIVE_WASM_CROSSCHECK_2026-12-11.md`）。
- 证据：`docs/evidence/ISSUE60_M7_SECOND_FORMAL_RUN_2026-12-09.md` §4.2/§7.1、`docs/evidence/ISSUE60_DECREP003_FORMAL_RUN_2026-12-10.md`。

### 三项待裁决的具体选项（供负责人一句话定方向）

1. **T6/T7 目标不可达**：已证伪「排程」与「声望公式」两个方向，根因是质量天花板。选项 A：改质量传导链（能力成长 / 评级阶梯 75→较低 / 企划 `target_quality`）——触及冻结规则，需裁决具体项；选项 B：重登记 T6/T7 目标区间（承认当前质量水平），需改 DEC-REP-001 确认的档位锚点。
2. **`single` 质量门槛**：`avg_quality ≥ 60`（实测 53–59）、`low_quality_deliveries ≤ 1`（多数超标）。选项 A：重登记区间到实测可达带；选项 B：保留为失败门槛，接受单开路线恒判失败。
3. **三开「全社内」自动外包**：Runtime `WorkPlan::outsourcing` 默认 `gap_fill` 会自动外包，`units_per_week=0` 只管手动签约。要真正关闭需把 `set_work_plan` 纳入场景命令（M0 §14.21 授权范围）。

## Issue #60 声望目标重登记与三项裁决落地（2026-12-10）

- 负责人三项裁决：① T6/T7 目标重登记到可达带；② `single` 质量门槛保留为失败门槛；③ 三开自动外包保持现状。前两项中只有①需改动。
- `M7_REPUTATION_TARGETS` 按 DEC-REP-003 实测重登记：`single` tier[7,7]→[2,4]、peak[300k,1M]→[2000,10000]；双开 tier[6,7]→[3,5]、peak→[2000,60000]；三开 tier[6,7]→[4,5]、peak→[2000,60000]；稳健 tier[6,6]→[4,5]、peak[60000,299999]→[2000,60000]。边界对齐冻结档位，**未改 `REPUTATION_TIER_BOUNDARIES`**（测试新增断言锁死）。峰值上界收到 T6 起点，1M 标杆不再写进可达区间。
- 真实判定器对 30 组判定：合计双达标 **24/30**（single 5/8、双开 5/7、三开 7/7、稳健 7/8），失败 6 组为质量偏低尾部，保留区分度。定向用例 17/17 通过。
- 这只是让目标可达，**没有解决质量天花板**（A/S 仍 0、最高单部质量 72）；要冲高评级需另改质量传导链，属另一次裁决。
- 证据：`docs/evidence/ISSUE60_TARGET_REREGISTRATION_2026-12-10.md`。

## Issue #60 下游声望门槛审计：弹性工位解锁（2026-12-11）

- 回应负责人 2026-11-26「检查各经营路径解锁时间与实际使用价值」的要求。规则：`runtime.cpp:1224` 档位→弹性工位上限 T0–T1=1 / T2–T3=2 / T4–T5=3 / T6–T7=4；策略 `temp_seats_target` 单开 3、双开 1、三开 3、稳健 2。
- 逐周只读重放四路线各 1 seed：T6（4席）**520 周内四路线全未解锁**；T4（3席）首达 158–321 周；**单开 92%（452/492）在制周因档位不够无法补到目标席位**，三开 60%、稳健 37%，双开 0%。即解锁对双开无感、对单开/三开是真瓶颈。
- 全 30 组里程碑档位分布佐证趋势一致；目标重登记（#329）后 T6 仍无人触达，第四席是 dead content。观察不改规则：加席位不改变评级天花板，质量天花板才是单开落后主因。
- 证据：`docs/evidence/ISSUE60_DOWNSTREAM_REPUTATION_GATES_2026-12-11.md`。

## Issue #60 全操作正式场景首批破产缺陷（2026-12-11）

- commit `71332651`（#342）把 M7 正式运行从 `registered`（`planWeek`）切到 `full_play`（SEP 26 条玩家命令）；旧路径保留为回归，**不再代表正式运行**。因此此前归档的 30 组数据（0/30 达标、24/30 双达标、弹性工位受限比例）均基于旧路径，新路径实际值待新 run 重测；规则层结论（质量上限、评级阶梯、档位边界、弹性工位容量）不受影响。
- 新 run `48764317195` 首批 **3 组破产提前结束**（均为单开：20261207 第69周、20261273 第188周、20261243 第194周，`end_reason=bankrupt`）。根因：SEP 策略在现金不足以支撑升级后维护费时仍激进升级设施（破产组 52 周 Lv3/现金 20M 继续升到 Lv6，现金被抽干到 <1M）；成功组同期 Lv4/26M。非 Runtime 契约错误（`state_valid=true`），是策略现金门槛缺口，与 #315 对 hire_core 的处理同类。
- 建议（未实施）：`upgrade_facility_expansion` 前按升级后周运营成本重算现金储备。修法触及经济结算，待裁决。另：`M7_FULL_PLAY_POLICY` 三开 `outsourcing='gap_fill'` 且 `set_work_plan` 已进命令面，此前裁决项 3 的事实基础可能变化，待新 run 全量结果重评。
- 证据：`docs/evidence/ISSUE60_FULLPLAY_BANKRUPTCY_2026-12-11.md`。

## Issue #60 全操作路径实测的重大结论更正（2026-12-11）

- run `48764317195`（`full_play` 路径，截至 25/30 组）**推翻两条旧路径实测结论**：① A 档并非不可达——22 个完成组出现 **A 档 96 部、最高单部质量 83**（旧路径 A/S=0、最高 72）；② 按旧数据重登记的 `M7_REPUTATION_TARGETS` 在 `single` 上 **0/5 达标**（新路径单开全 T5、峰值 23k–58k，我登记 tier[2,4]/peak[2000,10000]）。其余三路基本可用但上界略紧（双开/稳健各一组 peak 超 60k）。22 完成组合计双达标 12/22。
- 性质变化：旧结论「质量天花板锁死 B 档、必须改传导链」只在旧 `registered` 路径成立；新路径证明 A 档可达，问题收窄为「S 档（≥85）仍未达、最高 83」。规则层事实（评级阶梯、正分基准、档位边界、弹性工位容量表）不变，但**可达性实测结论必须更新**。我在 `ISSUE60_FULLPLAY_BANKRUPTCY` §1 写的「规则层结论不受影响」只适用于规则定义，不适用于可达性判断，已更正。
- **未擅自改目标区间**：`M7_REPUTATION_TARGETS` 是负责人裁决后登记，本文只报告其在新路径下失效的事实，是否再重登记需裁决。3 组单开破产仍在（见破产缺陷文档）。
- 证据：`docs/evidence/ISSUE60_FULLPLAY_RESULTS_MAJOR_CORRECTION_2026-12-11.md`（阶段数据，5 组仍在跑）。

## Issue #60 破产修复：设施维护费纳入现金储备（2026-12-11）

- 自主决策修复 #342 全操作路径的 3 组单开破产。根因比初判更深：SEP `weeklyFixedCost()` 写死 Lv0 运营费 200k，而 Runtime `kernel.cpp:1224` 维护费按等级 200k→2.45M 跳涨；所有储备闸门（招聘/开工/升级）都低估 0.65–2.25M/周，现金被逐步抽干。
- 修复（`sim/src/policies.mjs` +16/-2）：新增与 kernel 一致的 `FACILITY_MAINTENANCE` 表，`weeklyFixedCost` 按设施等级取真实维护费，设施升级额外留 `weeklyFixedCostAfterUpgrade × reserveWeeks` 的储备。不改 Runtime 经济公式/维护费数值/内容配置。
- 验证：SEP 单测 14/14、`node --check` 通过；本地 CLI shim 缺 5 条 SEP 命令无法跑 fullPlay，以合并后正式模拟 run 验证原 3 个破产 seed 是否跑满 520 周。目标区间本 PR 未改（另需裁决）。
- 证据：`docs/evidence/ISSUE60_BANKRUPTCY_FIX_2026-12-11.md`。

## Issue #60 全操作 30 组基线、破产口径修复与监督席位（2026-12-12）

- run `48811385337` 跑满 30 组：**27 组成年、3 组单开破产**（第 69/188/194 周）。它的 `head_sha` 是 `74b03757`，比 #347（`08b7c1ea`）早 42 分钟，所以这是 `full_play` 的**修复前基线**，不是修复验证；3 组破产周数与上一轮 `48764317195` 完全一致，跨 run 可复现。
- **口径缺陷**：Runtime 落 `end_reason=bankrupt`，SEP 三处按 `bankruptcy` 判（`metrics.mjs` / `run.mjs` / `m7-scenarios.mjs`）。3 组真破产被 M7 预登记 `closed_by_insolvency: equals false` 判成 pass，`PLAYABLE_RULES.bankruptcy_rate_max` 也永远算出 0%。已抽 `sim/src/end-reasons.mjs` 单一判定源并加两条口径单测；修正后 30 组期望失败项 18→21。
- **基线数据**：780 部交付（S 0 / A 115 / B 497 / C 154 / D 72）；声望终局四路线都落 T5，`single` 声望断言 **0/8**；`cash_coverage_weeks_min` 8 组不达 8 周（最差 0.32 周）；三开 `outsource_contracts` **7/7 组失败**（463–569 份 vs 登记 0），同批产出 D 档 72 部、中止 58 次、声望由峰值 39,724/9,810 清零——"全社内三开"名不副实。
- **#347 本地验证**：补齐本地原生 CLI 缺的 5 条 SEP 命令后首次本地跑通 `fullPlay`。`20261243`/`20261273` 从第 194/188 周破产变为跑满 520 周（交付 21/22、声望 44,941/54,281）；`20261207` 仍破产。
- **20261207 真根因**：不是维护费，而是唯一监督在第 47 周被换血逻辑当"最弱"裁掉，之后 `start_work` 恒报 `INV-27`（名册中无可用候选人），空转 22 周把 26M 现金烧到 0.74M。根子在换血/裁员只在 `supervisorTarget>1` 时保护监督。修法（`policies.mjs` +18/−6）：监督席位只允许"以监督换监督"、闲置监督不进裁员名单。三个 seed 本地均跑满 520 周。
- 代价与边界：保住监督后名册不再靠"把监督换成高覆盖普通员工"抬综合 S，`20261243/20261273` 声望 44,941/54,281（A 2/9）降到 14,833/14,179（A 1/0）。另试过"`pickOffer` 监督闸门 + INV-27 补救"的完整版，换来 20261273 第 268 周破产——单开是刀锋平衡，单 seed 结论不可当优化目标，正式口径交给 30 组 run。
- 未改 `M7_REPUTATION_TARGETS`/`M7_ROUTES`/`REPUTATION_TIER_BOUNDARIES`：声望目标等修复后正式 run 一次性重登记。
- 证据：`docs/evidence/ISSUE60_FULLPLAY_30GROUP_BASELINE_2026-12-12.md`。

## Issue #60 合并后 30 组正式结果：破产 3→1（2026-12-12）

- run `48946764758`（`a0d96274`，含 #347 维护费修复 + #349 口径/监督席位）**29/30 成年、1 组破产**（基线 27/30、3 组）。`20261207`（第 69 周）/`20261243`（第 194 周）/`20261273`（第 188 周）三组破产全部消除；`20261259` 新增破产（第 191 周，45 周无回款 + 2.2M/周固定支出）。
- 聚合（基线 → 合并后）：交付 780 → 812，中止 58 → 64，A 115 → 96，D 72 → 79；单开成年 5/8 → 7/8 且交付 118 → 150。13 组与基线逐位一致，说明修复只改"会发生监督裁撤/维护费低估"的路径。
- **代价已定位**：质量封顶 `q_cap ≈ 执行者综合 S + 8`。旧策略靠"把唯一监督换成高覆盖普通员工"抬名册综合 S，等于用开工前提换评级；席位保护后名册 S 上限挂在监督本人身上 → 单开 A 档 17 → 6、稳健 21 → 11，平均质量中位不变（67/70/62/68，仍过 `avg_quality ≥ 60`）。
- **#347 的副作用**：三开 `20261271` 声望 32,872 → 5,132、中止 4 → 9（同路线其余 6 组逐位不变；单独回退席位保护后仍 5,132 → 差异来自维护费储备闸门打乱升级时点）。单组不构成结论，但三开对升级时点敏感需记录。
- **声望目标只重登记单开**（post-hoc 披露）：`tier[2,4] → [4,5]`、`peak[2000,10000] → [6000,40000]`（实测 T4×4/T5×4、峰值 6,385–38,441）。双开/三开/稳健不动——越界组是离群值而非系统偏移。重登记后声望断言通过 40/60 → 51/60，`REPUTATION_TIER_BOUNDARIES` 未动。
- 下一步：① 监督招聘标定（A 档天花板挂在监督综合 S）；② `20261259` 这类"长工期 + 45 周无回款"缺中途降档/退出，先做成回归用例；③ 三开外包口径（463–569 份）与 8 周现金锚点两条待裁决。
- 证据：`docs/evidence/ISSUE60_FULLPLAY_POSTFIX_30GROUP_2026-12-12.md`。

## Issue #60 档期结构变化后的单开回归（2026-12-12）

- `main` 合入 #345（TV 大型）/ #348（剧场版小中大）/ #326 后，`full_play` **单开全灭**：官方 run `48966500101`（`b08b9463`）前 14 组里 `20261207` 第 83 周、`20261219` 第 195 周、`20261273` 第 68 周破产，另双开 `20261267` 失败。本地原生复跑同周数，不是环境抖动。
- 根因：升级闸门只看固定 6 周储备，不看手里那部活还要做多久。`20261207` 在剩 64 周工期的长活上把 **1.35 亿**砸进 Lv4→5，剩余 1.06 亿只够 52 周；`20261243` 一路升到 Lv6，第 219 周起无在制作品仍每周付 2.45M 维护费，第 231 周破产。
- 修复（两处，策略层）：① 升级储备按「在制作品剩余工期 + 2 周」算，**只对单开**（多开回款错峰，按最长工期卡会把三开产能砍掉：实测 44→30 部）；② 单开设施封顶 Lv4（Lv3 太紧——s1 只交付 16 部、余现金 21.9 亿；Lv4 为 18 部 / 声望 29,726，s5 19 部 / 66,810 / A 6）。
- 试过但撤销：开工前「融资到交付」闸门——会把开局的 OVA 也挡掉（10.6M 现金 vs 12.1M 需求），`20261261` 第 28 周饿死。现金约束放在「扩建」这一步，副作用小得多。
- 本地验证（`b08b9463` + 修复）：单开 8 组**全部 520 周**，期望项 8 组 0 失败；交付 16–19 部、终局声望 5,034–66,810。三开/稳健与修复前基本一致（三开自身退化 44→30 部、中止 7→15 属档期结构变化，另案处理）。
- 证据：`docs/evidence/ISSUE60_OFFER_REGIME_SHIFT_2026-12-12.md`；官方 run `48966500101` 保留为「档期变化后、修复前」基线。

## Issue #60 全量 30 组：单开/双开/稳健恢复，三开是唯一病灶（2026-12-13）

- run `48985093170`（`ee829a01`）**29 组成年、1 组报错**：单开 8/8（`20261207/20261219/20261243/20261259` 从第 83/195/231/293 周破产回到 520 周）、双开 7/7（`20261267` 从第 108 周破产回到成年）、稳健 8/8。**破产清零**。
- 唯一失败组 `20261283`（三开）：第 93 周 `advance_week INVALID_PHASE 存在 2 条未查看事件`。根因是 SEP 驱动在一周两条事件、两条的全部选项都不可执行时只记 reject 不看事件；未查看会阻塞推进（INV-23）。已修（`driver.mjs` 补 `view_event`）。修后不再报错，但该组第 92 周一次性支出 **2.92 亿**清零 2.94 亿现金 —— 委员会模式的退款义务远大于开局只校验的"投资额"。
- **三开是唯一病灶**：D 档 79 部、中止 69 次、终局声望中位 0、平均质量 55；不是现金问题（同批另有 seed 终局 36.8 亿、14 人、常年 3 部在制），而是「长档期 × 3 开 × 单部团队人数」——先限档期，再谈团队配比。
- **CI 盲区已补**：`m7-formal-simulation.yml` 的 paths 增加 `sim/src/**`。此前只改策略不会自动跑 30 组（PR #354 只剩 docs + SEP 门禁，靠手动 dispatch 补跑）。
- 下一步：① `chooseMode` 按"失败时要退的钱"做现金闸门；② 三开排程重写（限档期优先）；③ 三开声望目标等重做后再谈重登记。
- 证据：`docs/evidence/ISSUE60_FULLPLAY_30GROUP_2026-12-13.md`。

## Issue #60 INV-31 打磨上限与 WASM 超时误报（2026-12-13）

- run `49058863643`（`c5dd94a2`，含 #359 数值重平衡）4 组失败，均非策略回归：
  - 单开 `20261237`/`20261261` 第 234/269 周 `INTERNAL_ERROR INV-31 polish_quality_milli 超过单项 +5 上限`。根因是 `kernel::apply_polish` 按 DEC-FACILITY-003 允许 slow_polish 再拔 +2（上限 +7），但 `runtime.cpp:4038` 的 `validate_state` 仍按 +5 校验，把合法状态拒掉。已对齐到 +7，原生用例越界样本 6000→8000；原生 171/171 通过，本地复跑两组均跑满 520 周。
  - 三开 `20261231`/`20261279` 无模拟错误，日志只有 `The operation was canceled` —— 撞满 120 分钟 CI 上限。长档期注册后三开单组已能跑 2 小时以上，`timeout-minutes` 120→180。
- #359 数值重平衡抬高 A 档（双开 19→46、稳健 10→31），但**三开仍是唯一病灶**：D 75 部、中止 67 次、声望中位 0。
- 未动：committee 退款闸门（按"失败时要退的钱"算）、三开排程重写（按档期 × 并行度 × 单部团队限档期）。
- 证据：`docs/evidence/ISSUE60_POLISH_CAP_AND_TIMEOUT_2026-12-13.md`。

## Issue #60 首个干净基线：全 30 组成年、零破产（2026-12-13）

- run `49088049238`（`c1769926`）**30/30 全部成年、零破产、零报错**。`full_play` 路径首次拿到干净基线，作为后续改动的对照。
- 聚合：交付 644、A 153、D 110、中止 96；单开 127 / A20 / D0、双开 139 / A46 / D0、三开 210 / A46 / **D110 / 中止 96 / 声望中位 0 / avgQ54**、稳健 168 / A41 / D0。
- 与 `74b03757` 比：成年 27→30、破产 3→0、A 115→153；交付 780→644（长档期使单部工期变长）。
- **唯一未解是三开质量与排程**：不是现金问题（终局现金数十亿、14 人、常年 3 部在制），是「长档期 × 3 开 × 单部团队人数」导致止损中止 96 次 → D 110 部 → 声望 0。属排程策略重写（先按"3 开下能否期限内完成"筛档期），不是参数微调。
- 潜在残留：`chooseMode` 仍只按"要投的钱"做闸门，没按"失败时要退的钱"算（本轮未触发）；`M7_REPUTATION_TARGETS` 未改，等三开重做后一次性重登记。
- 证据：`docs/evidence/ISSUE60_CLEAN_BASELINE_2026-12-13.md`。修复链 #347→#349→#353→#354→#360→#361。

## Issue #60 最终基线：三开 OVA-only 稳定复现（2026-12-18）

- run `50014519175`（`f1627b91`）**30/30 全部成年、零破产、零报错**，与上一轮 `49787896605` 三开结果逐位一致——改动已稳定。
- 聚合：单开 127 / A20 / D0、双开 139 / A46 / D0、三开 211 / A35 / **D76 / 中止65 / 声望中位1,945 / avgQ54**、稳健 168 / A41 / D0。
- 三开净效果（对比 `49088049238`）：D 110→76、中止 96→65、声望 0→1,945、交付 210→211；代价是 A 46→35。单开/双开/稳健逐位不变。
- 仍待裁决：三开是否继续压 D 档（需内容/规则层决定）、committee 退款闸门、声望目标重登记。
- 证据：`docs/evidence/ISSUE60_FINAL_BASELINE_2026-12-18.md`。
