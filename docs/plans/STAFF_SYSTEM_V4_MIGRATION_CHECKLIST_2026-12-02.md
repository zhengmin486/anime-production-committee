---
title: "员工系统 V4 迁移清单（2026-12-02）"
kind: plan
status: active
owner: project
updated: 2026-12-02
canonical_for: staff-system-v4-migration
supersedes: []
superseded_by: []
---

# 员工系统 V4 迁移清单（2026-12-02）

> 状态：实施计划 / 迁移验收清单；不新增玩法规则，不代表代码已经实现。
> 玩法权威：[DECISION_LOG.md](../decisions/DECISION_LOG.md) DEC-STAFF-011。
> 目标设计：[员工系统正式设计基线](../canon/STAFF_SYSTEM_DESIGN_BASELINE_2026-12-02.md)。
> 目标契约：[M0_CONTRACT_FREEZE.md](../canon/M0_CONTRACT_FREEZE.md) §14.20。
> 当前实现证据：[DATA_DICTIONARY_V4.md](../canon/DATA_DICTIONARY_V4.md)；该文件记录的六维员工字段仍是旧 V4 运行时现状。

## 1. 当前状态判定

- 七维员工规则已正式确认；不能再把“是否采用七维”“是否保留旧监督双门槛”“工作项是否允许主辅能力”列为待裁决问题。
- M0 §14.20 已定义目标字段、旧 V4 六维迁移映射、WorkItem 主辅能力、打磨字段、周末撤回字段和新增不变式。
- 当前 C++ V4、TS 类型/Oracle、蓝图、校验器、存档形状、员工 UI 与部分内容仍保留旧六维/单能力形状；这些是迁移对象，不是新规则。
- 本清单只负责把目标契约落实为工程任务；不得在本 PR 内宣称运行时已迁移。

## 2. 目标字段与迁移映射

### 2.1 Staff 能力

新运行时只允许以下七个键：

`planning / direction / original_art / animation / photography / sound / coordination`

旧 V4 数据确定性迁移：

| 旧字段 | 新字段 |
|---|---|
| `planning` | `planning` |
| `direction` | `direction` |
| `drawing` | `original_art` |
| `animation` | `animation` |
| `management` | `coordination` |
| `postproduction` | `photography` 与 `sound` 同值初始化 |

旧 `potential`、`revealed_potential` 使用相同映射。后期综合值无法推导摄影/声音差异，因此复制旧值是中性兼容策略；迁移后两维独立成长。历史 WorkRecord 的质量、贡献、评级不得重算。

迁移覆盖范围：
- `GameState.staff[]`
- `recruitment.pool[]`、`recruitment.free_pool[]`
- `temporary_candidates[]` 中的员工快照（若存在）
- `Project.contributor_snapshots[]`
- `Archive.team[]` 与其他保存员工能力详情的历史快照

### 2.2 WorkItem 与蓝图

- 保留 `WorkItem.ability`，语义固定为主能力。
- 新增必填 `secondary_ability: string|null`；非空时必须为合法七维键且不得与主能力相同。
- 蓝图新内容必须显式提供主能力与辅助能力；确无合理辅助能力时才允许 null。
- 外包合同的 `ability` 仍指向目标 WorkItem 主能力。
- 旧单能力映射依 M0 §14.20：按工作项语义迁移；旧 `postproduction` 依工作项 key/阶段区分摄影或声音，无法可靠判断的混合项保留主能力并令辅助能力为 null，不重算历史结果。

### 2.3 新增状态字段

- `WorkItem.polish_work_done`、`WorkItem.polish_weeks`：非负；未完成 100% 正常工作时必须为 0。
- `Staff.release_after_week`：核心员工专用；非空时等于当前周且仍归属当前 producing 项目。只在周结算完成后释放，不得在本周计划态提前清空归属。

## 3. 分阶段实施工作包

| 工作包 | 范围 | 必须覆盖的模块/文件类型 |
|---|---|---|
| A. 状态与 Schema | 七维 Staff、潜力、经验、Archive/快照结构、INV-31 | C++ model、状态校验、JSON codec、`v4-contract-shape.json`、数据字典 |
| B. 蓝图与工作项 | 主辅能力、旧工作项迁移、外包主能力语义 | Blueprint schema、TV/OVA/短篇/电影蓝图、validator、fixture |
| C. 监督与综合 S | 职业通道、类型×规模准入矩阵、转职、S 派生、任职/替补边界 | game-core、TS Oracle、分配校验、监督 UI、测试 |
| D. 成长与潜力 | 主辅经验、随机旁支预算、经验转化、潜力揭示/突破、老带新 | 周结算、确定性随机坐标、人才生成、成长回执、模拟器 |
| E. 招聘与市场 | 常规市场、稀缺机会、星探/声望影响、四候选槽兼容 | recruitment oracle、市场刷新、候选详情、招聘 UI、固定 seed 统计 |
| F. 团队与质量 | 主责/协力贡献、边际递减、统筹稳态、默契、监督质量天花板、专项打磨 | 产能/质量内核、工作项账本、结算、质量展示、边界测试 |
| G. 自动流转与撤回 | 跨集同岗、下游协力、打磨/撤回选择、周末生效、监督替补 | 计划预览、advance_week、assignment、回执、存档往返 |
| H. 前端与内容 | 员工卡、工作适配原因、监督资格、潜力线索、Archive 履历 | Web 类型、读模型、员工页、分配页、招聘页、项目页 |

## 4. 兼容与数据安全要求

1. 旧 V4 六维存档按 M0 §14.20 同版本确定性迁移；迁移必须幂等。
2. 新存档只写七维键，不写旧六维平行别名。
3. 旧 V3 及更早版本继续按既有契约拒绝，不扩展自动迁移范围。
4. 历史作品质量、已结算贡献、作品评级与财务流水保持原值。
5. 已离岗员工的贡献快照和 Archive 团队快照必须迁移；缺失的历史详情不得猜测补齐。
6. 加载并迁移后更新 `SaveRecord.rules_version`，使回放和诊断能识别新规则版本。

## 5. 必须具备的验收测试

- 七维键集合严格校验：缺键、多键、旧键混入、非法范围、potential 小于 ability。
- 旧六维映射逐字段断言；特别验证 `postproduction` 同值复制到 `photography` 与 `sound`。
- 对 staff、招聘池、临时候选、离岗快照、Archive.team 全路径做旧档迁移。
- 保存 → 读取 → 再保存稳定；同 seed/input 迁移结果确定；hash/replay 不因容器遍历顺序改变。
- WorkItem 主辅字段合法性、旧 ability 迁移、蓝图 schema 与 validator 全覆盖。
- 监督职业通道 × 项目类型 × 规模矩阵边界；上任时校验、在任能力下降不撤职、原子替补无空缺。
- 主责/协力产能与质量分离；无有效产出不计经验/质量；纯协力兜底受质量上限约束。
- 成长潜力边界、随机旁支经验预算、临时员工不成长、固定 seed 回放。
- 专项打磨只消耗真实工时；先修复至主责基准，再按已确认递减方向有限拔高；监督与打磨不重复突破 105 上限。
- 自动流转不跨项目、不重复计工时；撤回本周仍结算、次周空闲；监督替补原子交接。
- Web 端显示与 V4 读模型一致，旧快照缺详情时不反推能力或监督身份。

## 6. 明确不在本清单擅自裁决的事项

- M7 参数：S 梯队内部权重、项目类型×规模 S 门槛、主辅能力权重、协力经验倍率、旁支经验预算数值、潜力分布/揭示/突破、协作递减、默契参数、监督质量映射、打磨工时换算与尾部收益。
- 撤回后重新加入同一作品时，是否允许再次撤回及单作品撤回次数上限。当前设计基线不应把任一方案写成已确认规则。
- 历史 WorkItem 无法从 key/阶段可靠判断摄影或声音时，按 M0 §14.20 的保守兼容规则处理，不通过猜测追求“完美还原”。

## 7. 完成判据

只有当 C++ Runtime、TS 类型与 Oracle、Blueprint Schema/validator、存档/Archive 迁移、前端读写和固定 seed 回归全部完成并通过相应验收后，才能把员工系统从“目标规则已冻结、迁移待完成”更新为“七维运行时已实现”。单纯文档同步、字段重命名或局部 UI 展示均不构成完成。
