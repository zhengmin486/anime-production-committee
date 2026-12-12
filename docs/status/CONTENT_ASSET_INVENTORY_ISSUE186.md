---
title: "Issue #186 首发内容资产复核清单与补齐说明"
kind: status
status: active
owner: content
updated: 2026-12-11
canonical_for: content-asset-inventory-issue186
supersedes: []
superseded_by: []
---

# Issue #186 首发内容资产复核清单与补齐说明

> 状态：已完成内容资产转换、补齐、模板库构建与 Schema/Oracle 校验（已按边界在 M7 520 周模拟前停止）。2026-12-03 依 #186 四项裁决补齐遗留项：4 套正向资金模板改为配套出资（funds 负）、6 张历史人物卡转 V4 七维、补 4 张事件卡至 12 张、补齐 TV-大与剧场版 3 份蓝图，并将内容资产全量校验接入 CI。
> 规则依据：`DEC-STAFF-011`（七维能力与监督 S 矩阵）、`DEC-PROD-006`（4×3 企划基准矩阵）、`DEC-MARKET-003`（随机企划可行性过滤）、`scripts/lib/event-schema.mjs`。
> 2026-12-11 更新：TV-大型市场矩阵已注册，普通/高规格蓝图均已接入；蓝图目录 20 份（9 个普通市场格、9 个高规格变体、2 份剧场版 pending 蓝图），企划模板 42 套（18 套高规格），市场改编卡池新增 1 张 TV-大型卡。`proj_iron_vanguard` 原创卡仍因员工提案入口不支持档位而 pending；剧场版三格继续独立重设计。

## 一、现有资产复核与处理结论

| 资产类别 | 路径 / 入口 | 原有状态 | 处理方式 | 交付结果 | 校验方式 |
| --- | --- | --- | --- | --- | --- |
| 人物卡 | `content/staff/*.json` | 12 张旧六维提案（缺 4 个 V4 字段；`lu_zhaoran` 职业为「后期」）；另有 6 张历史人物卡仍为旧六维 | **转换 + 补齐**：全部转为七维 V4 结构；保留 `lu_zhaoran` 为 `pending_role_adjudication`；新增 1 张美术卡 `su_mian.json`；6 张历史卡按 drawing→original_art、management→coordination、postproduction→photography 映射并补听觉 M7_TEMP 候选值 | 19 张（18 张合法八职业可直接注入 + 1 张待裁决） | `scripts/validate-content-assets.mjs` |
| 历史四人名册 | `packages/game-core/src/v4/runtime.cpp`、`include/game_rules.hpp` | 林监督/陈原画/许动画/周摄影（旧六维及旧周薪） | **仅供参考**：保留角色功能启发与初始资金 `14,000,000` 口径，不直接沿用旧六维与旧四人名单 | 改用固定开局 4 人配置（`starting_team.json`） | `scripts/content-assets.test.mjs` |
| 通用简历模板 | `scripts/lib/recruit-oracle.mjs` + `content/templates/resume_templates.json` | 仅有七维坐标随机生成器，无独立模板库 | **复用生成器 + 新增模板**：保留 `generateCandidate` 兼容全部现有测试，新增 24 套八职业简历模板与 `generateCandidateFromTemplate` | 24 套（覆盖 8 职业 × 3 档位/背景） | `npm run validate:recruit`、`npm run test:recruit`、`scripts/content-assets.test.mjs` |
| 事件卡 | `content/events/*.json` | 8 张正式卡（main 基线） | **补齐**：新增 4 张低频概率触发卡（配音档期冲突、版本交接错版、供应商延期、关键素材迟交）至 12 张最低线；均为 `schema_version=1` 七维契约且不改变固定 seed 基线 | 12 张（≥ 12） | `npm run validate:content`、`npm run validate:events`、`npm run validate:content-assets` |
| 通用事件模板 | `content/templates/event_templates.json` + `scripts/lib/event-template-oracle.mjs` | 无独立模板库；main 上 4 套资金模板为正向收入 | **新建模板 + 裁决修正**：新建 32 套通用事件模板（4 类 × 正/负 × 普通/重大）；4 套正向资金模板改为配套支出（funds 负，保留士气/质量正收益） | 32 套（≥ 30），funds 违规 0 项 | `scripts/lib/event-schema.mjs` (`validateCard`)、`npm run validate:content-assets` |
| 企划卡 | `content/projects/*.json` | 0 张正式卡（`docs/blueprints/` 仅为生产蓝图） | **新建**：新建 12 张独立设定企划卡，覆盖 4 种规模、4 种来源、6 种题材 | 12 张（≥ 12） | `scripts/validate-content-assets.mjs` |
| 通用企划基准模板 | `content/templates/project_templates.json` + `scripts/lib/market-oracle.mjs` | `market-oracle.mjs` 仅有基础词表与单档规模 | **扩展生成器 + 新增模板**：按 `DEC-PROD-006` 4×3 矩阵建立 24 套模板（每格 2 套可区分变体），新增 `generateOfferFromMatrix` | 24 套（≥ 24，覆盖 4×3 全部 12 格） | `npm run validate:market`、`npm run test:market`、`scripts/content-assets.test.mjs` |
| 生产蓝图 | `docs/blueprints/*.blueprint.json` | main 上 9 份（DEC-PROD-006 矩阵 8 格 + 高规格样例），TV-大与剧场版三格无蓝图 | **补齐**：新增 `tv_large`（16 集，4800+16×2100）、`movie_standard`（剧场版小/中）、`movie_high_spec`（剧场版大）；TV-大按矩阵锚点派生，剧场版沿用结构合法样例（含不可外包 gate）；市场随机候选池仍为 8 格不变 | 12 份（全部通过 `validate:blueprint`） | `npm run validate:blueprint`、`npm run build:blueprints` |
| 固定初始团队 | `content/opening/starting_team.json` | 无定稿配置 | **新建 + 手算校验**：1 监督（宁世清）+ 1 演出（裴砚）+ 1 作画（童一鸣）+ 1 美术（苏眠） | 1 套完整配置 | `scripts/content-assets.test.mjs` |

> **历史素材去重与分支说明**：当前 `dev` 分支压缩包中未包含 `main` 上的 `docs/reference/japanese_animation_creators_catalog.md`、`content/staff/staff_shantian_xiangzi.json` 及 PR `#20` 实验夹具；本清单已将仓库内现存 12 张人物卡与新增 `su_mian` 去重登记，未发生跨文件重复计数。

## 二、固定初始团队与首作手算闭环校验

- **团队配置（固定 4 人）**：宁世清（监督，`S=70.08`）、裴砚（演出，`S=69.60`）、童一鸣（作画，`S=69.60`）、苏眠（美术，`S=62.96`）。
- **既定约束满足**：人数固定 4 人；含 1 名监督 + 1 名演出；宁世清满足 `DEC-STAFF-011` 全规格监督准入，裴砚可在双开时通过演出通道兼任短篇/OVA 监督。
- **真实短板**：团队 `sound` 最高仅 38、`photography` 最高 48、`coordination` 最高 45，首作声音与后期合成环节必须依赖临时招募或供应商外包。
- **首作闭环验证（以 `OVA-小` `proj_abyss_archive` 为例，2026-12-04 按 v4 Runtime 真实口径重算）**：
  - 开局现金 `14,000,000`；开局设施等级 **Lv.0**（Runtime `initialize` 缺省值，核心编制上限正好 4 人）；4 人周薪合计 `880,000/周`。
  - 每周固定支出 `1,140,000`＝周薪 `880,000` + 运营费 `200,000`（`kernel.cpp weekly_operations_cost` Lv.0）+ 制作费 `60,000`（`weekly_production_cost` normal）；14 周合计 `15,960,000`。
  - 产能核算：按 `DEC-MARKET-003` 开局参考产能 `92.01 点/周`，14 周社内可产出 `1,288.14 点 > 1,180 点` 不可外包总量（余量 `108.14 点`），剩余 `1,411.86 点` 转外包或临时工。
  - 合同预算 `28,000,000` 在 `start_work` 立项当周按 `contract_received` 全额入账；定金按矩阵行 `ova_small = 50‰` 计 `1,400,000`，承制模式应付投资为 0，故定金**既不抵扣也不退款**（该缺口已报议题 #6）。
  - 外包 `1,411.86 点 × 4,600/点`（目录单价上限）= `6,494,556`，按 `sign_outsourcing` 在**签约周一次性全额预付**，不再按 w6/w10 分期（旧模型与运行时不符，已修正）。
  - 结果：承制模式 14 周净现金 `18,145,444`、10% 委员会模式 `13,945,444`，两种模式逐周最低余额均为 `12,600,000 > 0`；`scripts/validate-content-assets.mjs` 现在按 `cashflow_inputs` **重算**整条逐周曲线并与 `kernel.cpp` 的运营/编制/制作费常量交叉比对，改数字或改 Runtime 口径都会直接报错。
  - 首个正常直接交付免费把设施升到 Lv.1（`24,000,000` 扩建费的减免），运营费从下次周结算起升到 `350,000/周`；临时员工、scout 费、事件扣款（单次上限 `2,000,000`）与交付周委员会分账不在本模型范围内。
  - **口径归属**：以上金额全部是 Runtime 现值，最终数值标定属议题 #64；本节只证明「固定 4 人 + 首作 OVA-小」在现值下逐周可支付，不宣称经济数值已平衡。


## 三、2026-12-04 议题 #13 批次增量（内容接入运行时）

> 上面 §一 的表格是 **2026-12-03 那一批的快照**，未随后续批次回写；本节只记录本次议题 #13 的增量与「已接入 / 未接入」边界，避免把"文件存在"读成"运行时可用"。

| 资产类别 | 2026-12-03 快照 | 当前仓库实测 | 本次处理 | 是否进入运行时 |
| --- | --- | --- | --- | --- |
| 事件卡 | 12 张 | **22 张（激活 22 / 暂存 0）** | 依 `docs/content-submissions/2026-12-04-original-content-expansion.md` 落地 10 张新卡，并把 3 张重大卡、7 张卡的数值收进既有包络 | **是**：`npm run build:events` → `packages/game-core/src/v4/event_catalog_generated.cpp`，触发 / 前兆 / 查看 / 限时 / 升级 / 结算全链在 `test:v4` 中有用例 |
| 人物卡 | 19 张 | **27 张（26 张合法八职业 + 1 张待裁决）** | 新增 8 张，按 #171 新 Schema 产出，`contract_injection_ready: true` | **否**：开局四人仍在 `packages/game-core/src/v4/runtime.cpp` 的 `make_staff(...)` 硬编码，属 M0 命令-字段契约面，未擅自改注入点 |
| 企划卡 | 12 张 | **20 张** | 新增 8 张设定企划卡 | **否**：缺 `audience_base` / `commercial_potential` / 六渠道数值，且 genre 词表与 `initial_market()` 的 heat 键（`sf/drama/family/romance`）不同源，接线需系统侧先定映射 |
| 供应商目录 | 6 家（硬编码） | 6 家 | 外提为 `content/vendors/*.json` + `npm run build:vendors` → `vendor_catalog_generated.cpp` | **是**：运行时改读内嵌目录，`validate:content-assets` 与契约测试逐项比对 |
| 生产蓝图 | 12 份 | **19 份** | 本次未新增（增量来自 main 上的高规格批次） | 是：`npm run build:blueprints` → `blueprint_catalog_generated.cpp` |

**本次未改动但 §一 数字已过时的项**：通用企划基准模板实测 **40 套**（§一 记 24）、生产蓝图实测 **19 份**（§一 记 12），两者均为 main 侧后续批次所致；通用简历模板 24 套、通用事件模板 32 套与 §一 记录一致。

**校验口径前移**：负向 `work_done` 与越界 `quality`（超出 `-105..105`）原先只在周结算时被领域层拒绝，现由 `scripts/lib/event-schema.mjs` 与 `packages/game-core/src/v4/event.cpp` 双侧同口径在内容校验阶段直接拒绝，杜绝"字段合法但结算不了"的卡进入目录。

**M2 出口回归基线位移（已复核，非档位变化）**：固定 seed 下事件目录 12→22 张导致同 seed 事件链重排，诊断量 `quality_mean` 由 `56` 变为 `41`；决定档位的 `quality_score=61`、`rating=C`、结束周 `48` 与合同/交付门槛逐项不变，外包与内制点数基线取 main 值。该断言已在 `scripts/v4.test.mjs` 标注 `M7_TEMP`，待数值平衡后回收，**不等同于品质平衡验收通过**。

**本地全量校验（合并 origin/main 后）**：`test:v4` 342/342、`validate:content` 激活 22 / 暂存 0、`validate:content-assets`、`validate:blueprint` 19 份、`validate:market`、`validate:recruit`、`audit:v4`、生成物无漂移；以 CI 复跑为准。

**已知未生效项（不伪装为可运行内容）**：
- `scope: "company"` 的事件效果在结算层未按公司范围展开，本批仅在内容校验放行，效果范围待系统侧裁决。
- 事件「低频」语义：`probability_trigger` 走 `roll(0..999) < random_weight`，即 `weight=1` 实际约千分之一，与"低频触发"设计意图不同，需系统侧先确认口径再统一调参。


## 四、2026-12-04 议题 #186 剩余项收口（初始团队现金流口径）

议题 #186 上一轮只留下「初始团队现金流须与 #64 统一口径（固定运营费、设施维护、真实供应商合同及付款时点）」。本批按 v4 Runtime 现状逐条对齐：

| 遗留项 | Runtime 现状 | 内容侧处理 |
| --- | --- | --- |
| 固定运营费 / 设施维护费 | `weekly_operations_cost` 按设施等级每周固定扣一次，Lv.0 为 `200,000` | 写入 `runtime_cost_basis` 并计入逐周模型；旧模型完全漏算 14 周 `2,800,000` |
| 设施等级 | `initialize` 缺省 **Lv.0**（`model.cpp` 默认值），首个正常直接交付才免费升 Lv.1 | 开局配置 `facility_level` 由 `1` 纠正为 `0`，同步运营费与编制上限口径 |
| 周制作费 | `weekly_production_cost` normal 档 `60,000/周`，仅在制且有归属时扣 | 计入 14 周 `840,000` |
| 供应商合同与付款时点 | `sign_outsourcing` 签约周**全额预付**（`fee_paid = fee_total`，`category=outsourcing`） | 旧模型按 w6/w10 分期，已改为签约周一次扣款；单价取目录上限 `4,600/点` |
| 定金抵扣 | 承制模式应付投资为 0，定金不抵扣不退款（缺口已报议题 #6）；委员会模式锁定期内全额抵扣 | 两种模式分别建模并在备注中固化差异 |

**防过期机制**：`scripts/validate-content-assets.mjs` 不再只读 `min_balance`，而是用 `cashflow_inputs` 重算两种模式的整条逐周曲线，并把卡片声明的运营费 / 编制上限 / 制作费常量与 `packages/game-core/src/v4/kernel.cpp` 的实际数组交叉比对；Runtime 改常量或内容卡数字漂移都会让校验失败（已用篡改数值的负例验证两条检查确实会报错）。

**仍不宣称完成的部分**：最终数值标定归议题 #64（本批只验证「现值下逐周余额为正、闭环可支付」）；临时员工与 scout 支出、事件扣款、设施扩建 `24,000,000`、委员会交付周分账未纳入本模型；未启动 520 周模拟。

## 四、2026-12-04 议题 #234 批次增量（人物卡接入招聘候选池）

> 本节只更新"是否进入运行时"这一列的口径；§三 的人物卡行是议题 #13 批次当时的快照。

| 资产类别 | 当前仓库实测 | 本次处理 | 是否进入运行时 |
| --- | --- | --- | --- |
| 人物卡 | **27 张（26 张合法八职业 + 1 张待裁决）** | 新增 `scripts/build-staff-catalog.mjs`：构建期把 `contract_injection_ready=true` 且 `pending_fields` 为空的卡打包为内嵌目录（26 张），投影统一为 `employment=core`，薪资/签约费沿用卡值（`M7_TEMP`） | **是（候选来源）**：`npm run build:staff-catalog` → `packages/game-core/src/v4/staff_catalog_generated.cpp`；运行时挂 `recruitment.content_candidates`，`initialize_game` 与 `advance_week` 阶段 7 补位，`hire_core` 可解包入册 |
| 待裁决卡 | `staff_lu_zhaoran`（职业「后期」，`contract_injection_ready=false`） | 构建脚本按未就绪挡下并打印理由，没有进入目录的路径 | **否**：运行时白名单不含该 id，读档时同样拒绝 |

边界说明：开局 4 人仍由 `runtime.cpp` 的 `make_staff(...)` 固定生成，本批不改初始团队；内容候选是"只扩充候选来源"的第三条供给源，不占常规 6 槽、不参与轮换、不读写保底计数（DEC-STAFF-015）。上限 2 项、窗口 3 周为 `[M7_TEMP]`，卡值薪资与开局现金的关系留 M7 标定。
