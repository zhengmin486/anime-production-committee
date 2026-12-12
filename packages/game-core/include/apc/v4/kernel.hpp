#pragma once

// v4 规则内核（M1 切片）：坐标式随机、产能与产出、质量增量、工作项分派。
// 纯函数：不读写全局状态、不含 I/O、不依赖时间；同输入必同输出。

#include <array>
#include <cstdint>
#include <string>
#include <vector>

#include "apc/v4/model.hpp"

namespace apc::v4::kernel {

// ---- 坐标式随机 ----
// 同一 (seed, week, stream, purpose, index) 永远得到同一个值，与调用顺序无关。
enum class Stream : std::uint32_t {
    production = 1,
    quality = 2,
    event = 3,
    market = 4,
    competition = 5,
    partner = 6,
    staff = 7,
    misc = 8,
};

std::uint32_t draw(std::uint32_t seed, int week, Stream stream, std::uint32_t purpose, std::uint32_t index);
std::uint32_t draw_below(std::uint32_t seed, int week, Stream stream, std::uint32_t purpose, std::uint32_t index, std::uint32_t bound);
// FNV-1a 32 位文本哈希：purpose 坐标派生（如 hash_text("recruit_scout")）。
std::uint32_t hash_text(const std::string& text);

// ---- 产能 ----
// 工序有效能力 S_eff 对应的周产能倍率，单位千分比。
int capacity_permille(const Staff& staff, const std::string& ability);
// DEC-STAFF-011：带辅能力时按 80/20 的有效能力走产能曲线，否则按 85/15。
int capacity_permille(const Staff& staff, const std::string& ability, const std::string& secondary);
// 产能换算为工作点：1 人周 = 70 点。
int points_from_capacity(int capacity_permille_value);

// ---- M7 V1 天赋效果（DEC-FACILITY-003，全部 [M7_TEMP]）----
// 各函数返回相对修正（单位 ‰），由调用方按确定对象应用，不做全局乘数。
int talent_capacity_permille(const Staff& staff, bool overtime);
int talent_experience_permille(const std::string& talent_type, bool assisting);
// 员工主专业（由岗位推导，未知岗位按最高能力兜底）
std::string staff_specialty(const Staff& staff);

// ---- M7 V1 六设施定向效果（DEC-FACILITY-001/002，全部 [M7_TEMP]）----
// 由 runtime 从 company.facilities 计算一次，按作用对象注入结算；不形成全员通用乘数。
// 每项为相对修正（‰）或绝对分（下限/阈值），缺省全 0 表示"未建设施"，保证既有调用行为不变。
struct FacilityEffects {
    int fatigue_recovery_delta = 0;       // rest_corner：无产出周疲劳恢复额外量（分/周）
    int red_light_threshold_delta = 0;    // rest_corner：红灯疲劳阈值提高（分）
    int drawing_capacity_permille = 0;    // animation_studio：作画/动画工作项社内产能 +
    int script_sample_floor_delta = 0;    // reference_library：脚本/设定工作项样本下限 +（分）
    int photography_capacity_permille = 0;// inhouse_photography：摄影/剪辑工作项社内产能 +
    int sound_polish_permille = 0;         // screening_room：声音/母版工作项打磨修复 +
    // planning_room 作用于市场层（offer 名额 / 原创筹备消耗），在 runtime 侧直接消费，不进本结构。
};
// 某能力走哪个设施产能加成（‰），供 allocate 与测试共用；只认确定工种，不交叉。
int facility_capacity_permille(const std::string& ability, const FacilityEffects& fx);

// ---- 综合能力与监督准入（DEC-STAFF-011）----
int composite_s_centi(const Staff& staff);
int composite_s(const Staff& staff);
enum class ProjectType { short_film, ova, tv, movie };
ProjectType project_type_from_scale(const std::string& scale);
int project_size_bucket(int workload_scale_permille);
int supervisor_threshold_centi(ProjectType type, int size);
int supervisor_transfer_threshold_centi();
bool has_supervisor_channel(const Staff& staff);
bool can_supervise_project(const Staff& staff, ProjectType type, int size);
bool is_supervisor_role(const std::string& role);

// ---- 员工成长 ----
int experience_for_participation(bool primary);
// 工作项辅能力的次要经验（与统筹经验分开标定）。
int experience_for_secondary();
// 主责带有效协力时额外结算的 coordination 经验（与辅能力经验分开标定）。
int experience_for_coordination();
struct GrowthResult {
    std::array<int, kAbilityCount> experience_gain{};
    std::array<int, kAbilityCount> ability_gain{};
    std::array<bool, kAbilityCount> potential_revealed{};
};
GrowthResult apply_growth(Staff& staff, const std::array<int, kAbilityCount>& experience_gains);
bool reveal_next_potential(Staff& staff);

// ---- 分派 ----
struct ItemAssignment {
    std::string work_id;
    std::string item_id;
    std::string episode_id;      // 公共制作填空串
    std::string stage_key;       // 公共制作填空串
    std::string staff_id;
    std::string ability;         // 该工作项驱动能力
    int points = 0;              // 本周投入该工作项的点数（已受工序周产能上限约束）
    bool polish = false;         // 设计基线 §10.3：本职做完后的专项打磨投入，不占 work_done
    bool primary = false;        // 设计基线 §3：该员工职业是否为本工作项主责职业
};

struct ItemCandidate {
    std::string item_id;
    std::string ability;         // 该工作项驱动能力（分配期用，避免重复查表）
    std::string episode_id;
    std::string stage_key;
    int stage_order = 0;         // 公共制作为 -1
    bool target_hit = false;
    bool delivered = false;
    int remaining = 0;
};

bool is_unlocked(const Project& work, const WorkItem& item);
// 设计基线 §3：工作项主责职业表。职业按 role 归一化后比对，不新增持久化字段。
bool is_lead_profession(const std::string& role, const WorkItem& item);
std::vector<ItemCandidate> order_candidates(const Project& work);
// team_permille：团队级系数（监督换项目的团队磨合），默认 1000 表示无惩罚。
std::vector<ItemAssignment> allocate(const Project& work, const std::vector<const Staff*>& staff, int team_permille = 1000,
                                      const FacilityEffects& fx = {});

// ---- 专项打磨（设计基线 §10.2/§10.3，数值全部 `[M7_TEMP]`）----
// 打磨对象：已到达 100% 完成度（含已交付）的工作项，按阶段顺序、id 稳定排序；
// remaining 为该本周还能吸收的打磨点数（单个工作项每周上限，多人共享）。
struct PolishCandidate {
    std::string item_id;
    std::string episode_id;
    std::string stage_key;
    std::string ability;
    int stage_order = -1;   // 公共制作为 -1，与常规分派同一套先后口径
    int remaining = 0;
};
std::vector<PolishCandidate> order_polish_candidates(const Project& work);

// 打磨资格与效率千分比（0 表示不合格）：
//   原主责（该项 contributors 里的人）1000‰；
//   非原主责必须是核心员工，且该工序 S_eff 高于该项当前社内基准线，效率按 §12 折扣候选取 800‰。
int polish_eligibility_permille(const WorkItem& item, const Staff& staff);

struct PolishResult {
    int points = 0;           // 本周写入的额外有效工时（累加进 polish_work_done）
    int recovery_milli = 0;   // 基准线以内：修复稀释所得（千分之一分）
    int uplift_milli = 0;     // 基准线以上：递减拔高所得（千分之一分）
    bool recovered = false;   // 本周结束时该项是否已补齐到主责基准线
};
// 把一次打磨投入记账到工作项：先补基准线（不倒退、不越过），补齐后的下一周起才产生基准线拔高。
// points 必须已由 allocate 受周产能与工作项每周打磨上限约束；非完成态工作项直接返回空结果。
// advance_week=false 用于同一周内的后续打磨者：只累加工时与收益，不推进递减周次。
// supervisor_milli：监督 S 值（千分之一分）；0 表示无监督。修复只补到"当前质量"（含监督修型）与基准线的差额。
PolishResult apply_polish(WorkItem& item, const Staff& staff, int points, int eligibility_permille,
                          bool advance_week = true, std::int64_t supervisor_milli = 0,
                          const FacilityEffects& fx = {});
// 只读预估：在副本上跑同一套公式，供 preview_next_week 展示"本周打磨能补回/拔高多少"，不写状态。
PolishResult preview_polish(const WorkItem& item, const Staff& staff, int points, int eligibility_permille,
                            std::int64_t supervisor_milli = 0, const FacilityEffects& fx = {});

// 打磨后的工作项质量（千分之一分）= item_quality_milli + 修复 + 拔高，受工序上限与全片 105 约束。
int polished_item_quality_milli(const WorkItem& item, std::int64_t supervisor_milli);

// ---- 产出与质量 ----
inline constexpr int kQualityMax = 105;
// 设计基线 §10.2 `[M7_TEMP]`：专项打磨在主责基准线以上的单项拔高封顶（千分之一分，+5 分）。
inline constexpr int kPolishUpliftCapMilli = 5000;

struct ProductionResult {
    int points = 0;                                  // 实际写入工作项的点数
    int quality_gain = 0;                            // 本次质量变化（六维之和，可为负）
    std::array<int, kDimensionCount> quality_by_dim{};
};

// 阶段维度权重（和为 1000）；公共制作按能力主维度返回。
// 这些数值是抽样权重：700/300 意味着本周质量落点有 70% 概率落在前者。
std::array<int, kDimensionCount> dimension_weights(const std::string& stage_key, const std::string& ability);

// 质量传递上限（架构 §7.3.4）：某工作项上限 = min(已交付依赖项质量) × 600‰ + 40。
// 依赖项含公共制作时，公共资产质量低会压低下游项上限——这是公共制作影响作品质量
// 的通道；上限不引入"公共制作单独作品分"，避免同一质量出现两套数字。
std::array<int, kDimensionCount> quality_caps(const Project& work, const WorkItem& item);

// 把产出写入工作项：累加 work_done、按维度写入质量评级、记录参与者。
//
// 质量是"评级"而不是"工作量换算"：每次投入给出一个 0..100 的质量样本，
// 样本只由员工能力、专业适配与该周独立随机决定；工作项记录的是样本的逐步逼近值，
// 因此投入点数翻倍不会让质量翻倍，同一工作量也会因人和随机得到不同结果。
// 随机坐标取 (seed, week, quality, hash(item|staff), 0)，与分派顺序、同期人数无关。
ProductionResult apply_production(WorkItem& item, const Staff& staff, int points, bool hands_over,
                                  std::uint32_t seed, int week, const std::string& stage_key,
                                  const std::array<int, kDimensionCount>& caps,
                                  int handover_loss_permille, const FacilityEffects& fx = {});

// 外包协力质量：样本来自供应商 quality（不是员工能力），其余与社内同构——
// 同一条维度权重抽取、同样的 30% 靠拢、同样的依赖上限。工作量本身仍不进质量公式。
// 随机坐标取 (seed, week, quality, hash(contract_id), 维度+1)，与合同遍历顺序无关。
// 返回该维度的质量增量（0 表示本周没有写入）。
int apply_outsourced_quality(WorkItem& item, int supplier_quality, int points, std::uint32_t seed, int week,
                             const std::string& stage_key, const std::string& contract_id,
                             const std::array<int, kDimensionCount>& caps);

void adjust_quality(Project& work, const std::string& stage_key, int delta, std::int64_t supervisor_milli = 0);
int add_work_points(Project& work, const std::string& stage_key, int points);
void adjust_staff_condition(Staff& staff, int fatigue_delta, int morale_delta);
bool apply_project_effect(Project& work, const std::string& target, const std::string& stage_key, int value,
                          std::int64_t supervisor_milli = 0);
bool apply_staff_effect(Staff& staff, const std::string& target, int value);

// ---- 磨合 ----
bool is_supervisor(const std::string& role);
bool can_supervise(const Staff& staff, bool appointed = false);
// 判定是否"接手他人已开工的工作"：只看本周开始前的进度与参与者，避免同周多人协作被误判。
// prior_work_done：本周开始前该工作项已完成量；prior_contributed：本周开始前该员工是否参与过。
bool hands_over_item(int prior_work_done, int work_total, bool prior_contributed, const Staff& staff,
                     bool appointed);
bool supervisor_switched(const Staff& staff, const std::string& work_id, bool appointed);
int supervisor_switch_penalty(int points);
// 项目本周团队产能系数：有监督人员换入时为 900，否则 1000。
// 系数只在这里定义一次，避免 runtime 与内核各写一份而漂移。
int team_capacity_permille(bool supervisor_switched_in);
// 老搭档磨合减免（DEC-STAFF-004 老搭档效应 / 设计基线 §9.3）：由关键主创共同交付履历派生，不写入存档。
// 只降低"接手他人已开工工作"的一次性磨合损失，不增加能力、不提高基础质量、不突破质量上限。
// 入参是本次项目中「曾共同成功交付 A/S 级作品」的主创对数；每对 +50‰，同一对不重复叠加，上限 200‰。
int synergy_permille(int veteran_pairs);
int synergy_with_team_smooth(int veteran_pairs, bool team_smooth);
int handover_loss_permille(int synergy_permille);

// ---- 质量聚合（§7.3.4 / DEC-STAFF-008）----
// 工作项（按 quality_weight_permille 加权）→ 单集（层内归一）→ 作品（公共层 W_common + 单集均分 W_episode）。
// 未接触过的工作项质量记 0，所以开发中期的作品质量会随覆盖面扩大而上升；
// 这是"目前这部作品的质量档案"，不是"已投入部分的平均"。
// 公共制作现在参与作品分（v0.5 起 W_common=200‰），不再只通过依赖门槛间接影响。
struct AggregatedQuality {
    std::array<int, kDimensionCount> dims{};
    int mean = 0;   // 六维均值，供总览显示；最终评级由 evaluation 决定（M5）
};

AggregatedQuality aggregate_episode(const Episode& episode);
AggregatedQuality aggregate_work(const Project& work);

// ---- 全片最终质量（DEC-STAFF-008）----
// 基础分 = Σ(全片质量权重 × Q_item)；核心审美奖励按核心审美权重加权平均后相加。
// Q_item 取该工作项「已形成维度」的均值（Q_base/Q_sup/Q_cap/Q_ext_cap 尚未实现，见 DEC 状态）。
// supervisor 为项目在任监督，null 时 S_sup 记 0（不产生奖励）。
// 返回千分之一分精度；上限 105000（105 分），对接 quality_factor(105)=1040‰。
int final_quality_milli(const Project& work, const Staff* supervisor);
// 监督能力 S_sup（百分之一分精度）：天然监督系 70/30，转任系 50/25/25。
int supervisor_ability_centi(const Staff& staff);

// 工序有效能力 S_eff（百分之一分精度，DEC-STAFF-008）：
// floor((85*S_primary + 3*Σ其他五维)/100)，不做中间截断。
// 工序有效能力（DEC-STAFF-011）：
//   有辅能力：floor((80*主 + 20*辅)/100)
//   无辅能力：floor((85*主 + 15*其余六维均值)/100)
int effective_ability_centi(const Staff& staff, const std::string& ability);
int effective_ability_centi(const Staff& staff, const std::string& primary, const std::string& secondary);

// 工作项最终质量 Q_item（千分之一分），按 DEC-STAFF-008 的四段修型：
// Q_base（贡献加权）→ Q_sup（监督修型）→ Q_cap（主责上限）→ Q_ext_cap（协力木桶）取最小。
int item_quality_milli(const WorkItem& item, std::int64_t supervisor_milli);
// 工作项质量上限（千分之一分）：Q_cap 与 Q_ext_cap 取小；事件/特效加质量时不得越过该上限。
int item_quality_ceiling_milli(const WorkItem& item, std::int64_t supervisor_milli);

// ---- 设施扩建与费用 ----
int core_staff_capacity(int facility_expansion_level);
int64_t facility_expansion_upgrade_cost(int facility_expansion_level);
int64_t weekly_operations_cost(int facility_expansion_level);
int64_t weekly_production_cost(const std::string& intensity);

}  // namespace apc::v4::kernel
