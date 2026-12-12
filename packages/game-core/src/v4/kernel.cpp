#include "apc/v4/kernel.hpp"

#include <algorithm>
#include <functional>
#include <limits>
#include <map>

namespace apc::v4::kernel {
namespace {

// ---- 平衡参数（M1 可测性基线；员工产能按 DEC-STAFF-008）----
constexpr int kPointsPerStaffWeek = 70;        // 1 人周 = 70 工作点
constexpr int kWeeklyExperience = 10;        // 1.0 EXP，内部以 0.1 EXP 为整数单位
constexpr int kPrimaryExperiencePermille = 1000;
// [M7_TEMP] DEC-STAFF-011 基线 §7.2：协力经验候选区间 70–80%，取 75%。
constexpr int kAssistExperiencePermille = 750;
// [M7_TEMP] DEC-STAFF-011 §7.1：工作项辅能力经验，候选区间 25–30%，取 28%。
constexpr int kSecondaryAbilityExperiencePermille = 280;
// [M7_TEMP] DEC-STAFF-011 §7.2：主责带有效协力的 coordination 额外经验；倍率待 M7，初值沿用 28%。
// 与辅能力经验拆成两个独立常量，避免一个值承担两种语义、M7 无法分别标定（#54 C-4）。
constexpr int kCoordinationExperiencePermille = 280;
// DEC-STAFF-011：有辅能力时 80/20，无辅能力时 85/15（其余六维均值）。
constexpr int kPrimaryWithSecondaryPermille = 800;
constexpr int kSecondaryWeightPermille = 200;
// M7 V1 分段传导：高段专精（主能力 >= 70）减少六维均值摊薄，让专精主创真正值钱；
// 低段维持 850/150 不变，随缘团队不会被抬高。DEC-FACILITY-001 / 数值体系 V1 §2。
constexpr int kPrimaryWithoutSecondaryPermille = 850;
constexpr int kOtherMeanPermille = 150;
constexpr int kPrimaryHighSegmentPermille = 900;   // [M7_TEMP] 主能力 >= 70 时启用
constexpr int kOtherMeanHighSegmentPermille = 100; // [M7_TEMP] 与上一行配套，和为 1000
constexpr int kPrimaryHighSegmentThreshold = 70;
constexpr int kPotentialRevealGap = 5;
constexpr int kHandoverLoss = 250;           // 接手磨合：该员工在该项产出扣 25%
// [M7_TEMP] DEC-STAFF-004 老搭档效应：关键主创每有一对共同成功交付 A/S 级作品 +5%，统一上限 20%。
// 逐对计一次，同一对的多次交付不叠加；具体识别口径见 runtime 的 veteran_pairs_for。
constexpr int kSynergyPerVeteranPairPermille = 50;
constexpr int kSynergyCapPermille = 200;
constexpr int kSupervisorSwitchLoss = 100;   // 监督换项目：团队级扣 10%
constexpr int kQualityApproach = 300;        // 质量评级向本周样本靠拢 30%
constexpr int kCarryOverPermille = 600;      // 质量传递上限：依赖质量的 60%（保留，供他处引用）
constexpr int kCarryOverUpliftPermille = 700; // [M7_TEMP] M7 V1 依赖传递放宽到 70%（数值体系 V1 §2）
constexpr int kCarryOverOffset = 40;         // 质量传递上限：+40
constexpr int kSTop3Permille = 600;
constexpr int kSMiddlePermille = 240;
constexpr int kSTailPermille = 160;
constexpr int kSupervisorTransferS = 60; // [M7_TEMP] DEC-STAFF-011 候选值

// [M7_TEMP] 设计基线 §10.2/§10.3 专项打磨候选参数，全部待 M7 模拟器标定：
// 单个工作项每周最多吸收 kPolishItemWeeklyPoints 点额外工时（多人共享该额度）；
// 基准线以内每点有效工时最多修复 kPolishRecoveryMilliPerPoint‰，最多补齐到主责应有基准线；
// 基准线以上的拔高每点有效工时换算 1000/kPolishPointsPerQuality‰，并按拔高周次递减
// （第 1 周全额、第 2 周 50%、第 3 周起 10%），单项累计不超过 +5 分。
constexpr int kPolishItemWeeklyPoints = 70;
constexpr int kPolishRecoveryMilliPerPoint = 80;
constexpr int kPolishPointsPerQuality = 40;
constexpr int kPolishDecayFirstPermille = 1000;
constexpr int kPolishDecaySecondPermille = 500;
constexpr int kPolishDecayTailPermille = 100;
// 单项拔高封顶 kPolishUpliftCapMilli 定义在 kernel.hpp（runtime 的 INV-31 也引用同一常数）。
// 「符合条件的高能力核心员工」效率折扣候选：非原主责的打磨按 800‰ 记账（§12 打磨有效产能待标定）。
constexpr int kPolishGuestPermille = 800;

int clamp(int value, int low, int high) { return std::max(low, std::min(high, value)); }

// ---- M7 V1 天赋效果（DEC-FACILITY-003，全部 [M7_TEMP]）----
// 八特性各自作用于确定对象，不形成全员通用乘数、不改潜力上限。集中于此，便于精细调整议题标定。
// 样本层适配加成（quality_sample 的 fit 修正，单位：分）：
//   genre_specialist 题材专精在主职业上额外 +2；steady_floor 稳守不在此处，走下限兜底。
// is_specialty 由调用点用 staff_specialty 判定后传入，避免本函数前置依赖该定义。
int talent_fit_bonus(const Staff& staff, bool is_specialty) {
    if (staff.talent_type == "genre_specialist" && is_specialty) return 2;
    return 0;
}

// 样本下限兜底（单位：分）：steady_floor 保证样本不低于主能力−2；deadline_calm 在高疲劳时减免错配惩罚。
int talent_sample_floor_delta(const Staff& staff, int base) {
    if (staff.talent_type == "steady_floor") return base - 2;
    return 0;
}

std::uint64_t splitmix64(std::uint64_t value) {
    value += 0x9E3779B97F4A7C15ULL;
    value = (value ^ (value >> 30U)) * 0xBF58476D1CE4E5B9ULL;
    value = (value ^ (value >> 27U)) * 0x94D049BB133111EBULL;
    return value ^ (value >> 31U);
}

int ability_value(const Staff& staff, const std::string& ability) {
    // 仅为尚未完成的旧 WorkItem 兼容；Staff 新能力数组始终只使用七维字段。
    const std::string normalized = ability == "drawing" ? "original_art"
        : ability == "management" ? "coordination"
        : ability == "postproduction" ? "photography"
        : ability;
    const int index = ability_index(normalized);
    return index < 0 ? 0 : staff.abilities[static_cast<std::size_t>(index)];
}

struct FlatItem {
    const WorkItem* item = nullptr;
    std::string episode_id;
    std::string stage_key;
    int stage_order = -1;
};

std::vector<FlatItem> flatten(const Project& work) {
    std::vector<FlatItem> items;
    for (const auto& item : work.common.items) items.push_back({&item, std::string{}, std::string{}, -1});
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            const int order = stage_index(stage.key);
            for (const auto& item : stage.items) items.push_back({&item, episode.id, stage.key, order});
        }
    }
    return items;
}

bool target_hit(const Project& work, const std::string& episode_id, const std::string& stage_key) {
    if (!work.plan.target) return false;
    const auto& target = *work.plan.target;
    if (target.kind == "episode") return episode_id == target.id;
    if (target.kind == "stage") return stage_key == target.id;
    return false;
}

}  // namespace

// ---- M7 V1 天赋效果公开入口（DEC-FACILITY-003，[M7_TEMP]）----
// 产能倍率修正（‰）：fast_push +10%；burst_drain 加班时 +15%（加班由 runtime 调用点传 overtime）。
int talent_capacity_permille(const Staff& staff, bool overtime) {
    if (staff.talent_type == "fast_push") return 100;
    if (staff.talent_type == "burst_drain" && overtime) return 150;
    return 0;
}

// 经验倍率修正（‰）：mentor_boost 带协力时 +35%。
int talent_experience_permille(const std::string& talent_type, bool assisting) {
    if (talent_type == "mentor_boost" && assisting) return 350;
    return 0;
}

// FNV-1a 32 位。purpose 坐标的统一入口（runtime 招聘/市场与测试 oracle 共用同一算法）。
std::uint32_t hash_text(const std::string& text) {
    std::uint32_t value = 2166136261U;
    for (const char ch : text) {
        value ^= static_cast<std::uint8_t>(ch);
        value *= 16777619U;
    }
    return value;
}

std::uint32_t draw(std::uint32_t seed, int week, Stream stream, std::uint32_t purpose, std::uint32_t index) {
    std::uint64_t mixed = 0x9E3779B97F4A7C15ULL;
    mixed ^= static_cast<std::uint64_t>(seed) * 0x9E3779B97F4A7C15ULL;
    mixed ^= static_cast<std::uint64_t>(static_cast<std::uint32_t>(week)) * 0xC2B2AE3D27D4EB4FULL;
    mixed ^= static_cast<std::uint64_t>(stream) * 0x165667B19E3779F9ULL;
    mixed ^= static_cast<std::uint64_t>(purpose) * 0x27D4EB2F165667C5ULL;
    mixed ^= static_cast<std::uint64_t>(index) * 0x9E3779B185EBCA87ULL;
    return static_cast<std::uint32_t>(splitmix64(mixed) >> 32U);
}

std::uint32_t draw_below(std::uint32_t seed, int week, Stream stream, std::uint32_t purpose, std::uint32_t index, std::uint32_t bound) {
    if (bound == 0) return 0;
    return draw(seed, week, stream, purpose, index) % bound;
}

std::string staff_specialty(const Staff& staff) {
    static const std::map<std::string, std::string> by_role{
        {"director", "direction"},
        {"scriptwriter", "planning"},
        {"animation_director", "direction"},
        {"key_animator", "original_art"},
        {"animator", "animation"},
        {"production_manager", "coordination"},
        {"postproduction", "photography"},
        {"作画", "original_art"},
        {"演出", "direction"},
        {"脚本", "planning"},
        {"摄影", "photography"},
        {"监督", "direction"},
        {"音乐", "sound"},
        {"声优", "sound"},
        {"美术", "original_art"},
        {"后期", "photography"},
    };
    const auto hit = by_role.find(staff.role);
    if (hit != by_role.end()) return hit->second;

    int best = -1;
    int best_index = 0;
    for (int i = 0; i < kAbilityCount; ++i) {
        if (staff.abilities[static_cast<std::size_t>(i)] > best) {
            best = staff.abilities[static_cast<std::size_t>(i)];
            best_index = i;
        }
    }
    return kAbilities[static_cast<std::size_t>(best_index)];
}

// 设计基线 §3：工作项主责职业。角色先归一到八职业，再与工作项 key（优先）或主能力（兜底）比对。
// 这是资格映射，不是评分公式：能力仍由七维 S_eff 决定。
namespace {
std::string normalized_profession(const std::string& role) {
    if (role == "director" || role == "production_manager" || role == "监督") return "监督";
    if (role == "animation_director" || role == "演出") return "演出";
    if (role == "key_animator" || role == "animator" || role == "作画") return "作画";
    if (role == "scriptwriter" || role == "脚本") return "脚本";
    if (role == "postproduction" || role == "后期" || role == "摄影") return "摄影";
    if (role == "音乐" || role == "声优" || role == "美术") return role;
    return role;
}

std::vector<std::string> lead_professions(const WorkItem& item) {
    static const std::map<std::string, std::vector<std::string>> by_key{
        {"series_composition", {"脚本"}},
        {"series_comp", {"脚本"}},
        {"character_design", {"美术", "作画"}},
        {"art_setting", {"美术", "作画"}},
        {"op_ed", {"演出"}},
        {"music", {"音乐"}},
        {"script", {"脚本"}},
        {"episode_direction_plan", {"演出"}},
        {"storyboard", {"演出"}},
        {"layout", {"作画"}},
        {"key_animation", {"作画"}},
        {"inbetween", {"作画"}},
        {"coloring", {"作画"}},
        {"background", {"美术"}},
        {"color_design", {"美术"}},
        {"composite", {"摄影"}},
        {"editing", {"摄影"}},
        {"sound_control", {"声优", "音乐"}},
        {"sound_mix", {"声优", "音乐"}},
        {"delivery_master", {"监督"}},
        {"master", {"监督"}},
    };
    const auto hit = by_key.find(item.key);
    if (hit != by_key.end()) return hit->second;
    if (item.ability == "planning") return {"脚本"};
    if (item.ability == "direction") return {"演出"};
    if (item.ability == "original_art") return {"作画", "美术"};
    if (item.ability == "animation" || item.ability == "drawing") return {"作画"};
    if (item.ability == "photography" || item.ability == "postproduction") return {"摄影"};
    if (item.ability == "sound") return {"声优", "音乐"};
    if (item.ability == "coordination" || item.ability == "management") return {"监督"};
    return {};
}
}  // namespace

bool is_lead_profession(const std::string& role, const WorkItem& item) {
    const std::string profession = normalized_profession(role);
    for (const auto& candidate : lead_professions(item)) {
        if (candidate == profession) return true;
    }
    return false;
}

// 工序有效能力 → 产能倍率。DEC-STAFF-008 的公式域是 S_eff ∈ [30,100]，
// 但当前招聘生成会产出低能力候选（非主能力 5–45），S_eff 可以低于 30；
// 这里的线性外推是临时行为，尚未按"越界属于非法状态"收口（缺口登记在 #55）。
namespace {
int normalized_ability_index(const std::string& ability) {
    return ability_index(ability == "drawing" ? "original_art"
        : ability == "management" ? "coordination"
        : ability == "postproduction" ? "photography" : ability);
}
}  // namespace

int capacity_permille(const Staff& staff, const std::string& ability) {
    const int primary = ability_value(staff, ability);
    int other_sum = 0;
    int other_count = 0;
    const int primary_index = normalized_ability_index(ability);
    for (int i = 0; i < kAbilityCount; ++i) {
        if (i == primary_index) continue;
        other_sum += staff.abilities[static_cast<std::size_t>(i)];
        ++other_count;
    }
    const int other_mean = other_count == 0 ? 0 : other_sum / other_count;
    const int effective = (kPrimaryWithoutSecondaryPermille * primary + kOtherMeanPermille * other_mean) / 1000;
    int permille = effective <= 60 ? 650 + (effective - 30) * 350 / 30
                                   : 1000 + (effective - 60) * 300 / 40;
    // M7 V1：fast_push 产能 +10%（talent_capacity_permille 的加班项由 runtime 调用点注入）。
    permille += talent_capacity_permille(staff, false);
    return permille;
}

int capacity_permille(const Staff& staff, const std::string& ability, const std::string& secondary) {
    const int secondary_index = normalized_ability_index(secondary);
    const int primary_index = normalized_ability_index(ability);
    if (secondary_index < 0 || secondary_index == primary_index) {
        return capacity_permille(staff, ability);
    }
    const int primary = ability_value(staff, ability);
    const int secondary_value = ability_value(staff, secondary);
    const int effective = (kPrimaryWithSecondaryPermille * primary +
                           kSecondaryWeightPermille * secondary_value) / 1000;
    if (effective <= 60) return 650 + (effective - 30) * 350 / 30;
    return 1000 + (effective - 60) * 300 / 40;
}

int points_from_capacity(int capacity_permille_value) {
    return capacity_permille_value * kPointsPerStaffWeek / 1000;
}

int experience_for_participation(bool primary) {
    return kWeeklyExperience * (primary ? kPrimaryExperiencePermille : kAssistExperiencePermille) / 1000;
}

int experience_for_secondary() {
    return kWeeklyExperience * kSecondaryAbilityExperiencePermille / 1000;
}

int experience_for_coordination() {
    return kWeeklyExperience * kCoordinationExperiencePermille / 1000;
}

namespace {

int interpolate_threshold(int value, int low, int high, int low_cost, int high_cost) {
    return low_cost + (value - low) * (high_cost - low_cost) / (high - low - 1);
}

int experience_threshold(int ability) {
    if (ability < 30) return 10;
    if (ability < 60) return interpolate_threshold(ability, 30, 60, 10, 16);
    if (ability < 75) return interpolate_threshold(ability, 60, 75, 35, 65);
    if (ability < 90) return interpolate_threshold(ability, 75, 90, 100, 200);
    return interpolate_threshold(ability, 90, 100, 250, 450);
}

}  // namespace

GrowthResult apply_growth(Staff& staff, const std::array<int, kAbilityCount>& experience_gains) {
    GrowthResult result;
    for (int i = 0; i < kAbilityCount; ++i) {
        const auto index = static_cast<std::size_t>(i);
        const int cap = staff.potential[index];
        const int gain = std::max(0, experience_gains[index]);
        if (gain == 0) continue;
        if (staff.abilities[index] >= cap) {
            if (!staff.revealed_potential[index]) {
                staff.revealed_potential[index] = true;
                result.potential_revealed[index] = true;
            }
            continue;
        }
        if (cap - staff.abilities[index] <= kPotentialRevealGap && !staff.revealed_potential[index]) {
            staff.revealed_potential[index] = true;
            result.potential_revealed[index] = true;
        }
        const int before = staff.abilities[index];
        std::int64_t accumulated = static_cast<std::int64_t>(staff.experience[index]) + gain;
        result.experience_gain[index] = gain;
        while (staff.abilities[index] < cap && accumulated >= experience_threshold(staff.abilities[index])) {
            accumulated -= experience_threshold(staff.abilities[index]);
            ++staff.abilities[index];
        }
        staff.experience[index] = static_cast<int>(std::min<std::int64_t>(
            accumulated, std::numeric_limits<int>::max()));
        result.ability_gain[index] = staff.abilities[index] - before;
        if (staff.abilities[index] >= cap) {
            if (!staff.revealed_potential[index]) {
                staff.revealed_potential[index] = true;
                result.potential_revealed[index] = true;
            }
        } else if (cap - staff.abilities[index] <= kPotentialRevealGap && !staff.revealed_potential[index]) {
            staff.revealed_potential[index] = true;
            result.potential_revealed[index] = true;
        }
    }
    return result;
}

bool reveal_next_potential(Staff& staff) {
    for (int i = 0; i < kAbilityCount; ++i) {
        const auto index = static_cast<std::size_t>(i);
        if (staff.revealed_potential[index]) continue;
        staff.revealed_potential[index] = true;
        return true;
    }
    return false;
}

namespace {

// 质量样本：能力（0..100）+ 专业适配 ±4 + 独立随机 ±5，v0.5 截顶到 105。
// 与投入点数无关——同一份工作量，不同的人、不同的周得到不同质量。
int quality_sample(const Staff& staff, const std::string& ability, std::uint32_t seed, int week,
                   std::uint32_t purpose, int dimension, int sample_floor_delta = 0) {
    const int base = ability_value(staff, ability);
    const bool is_specialty = staff_specialty(staff) == ability;
    const int fit = (is_specialty ? 4 : -4) + talent_fit_bonus(staff, is_specialty);
    const std::uint32_t jitter =
        draw_below(seed, week, Stream::quality, purpose, static_cast<std::uint32_t>(dimension + 1), 11);
    int sample = base + fit + static_cast<int>(jitter) - 5;
    // M7 V1：steady_floor 样本不低于主能力−2；deadline_calm 高疲劳时把错配惩罚减半。
    if (staff.talent_type == "steady_floor") sample = std::max(sample, talent_sample_floor_delta(staff, base));
    if (staff.talent_type == "deadline_calm" && staff.fatigue >= 60 && !is_specialty) sample += 2;
    // M7 V1：reference_library 对脚本/设定工作项给样本下限兜底，只抬下限不直接加分（[M7_TEMP]）。
    if (sample_floor_delta > 0) sample = std::max(sample, base + sample_floor_delta);
    return clamp(sample, 0, kQualityMax);
}

// 工作项是否已经形成过质量。首次接触会把整项基准铺到六维，
// 之后每周只精修一个维度——否则一集十来个工作项各被碰一次后，
// 六维里只有一两维有值，作品分被摊成 1/6，永远够不到 Q_min。
bool item_exposed(const WorkItem& item) {
    for (int i = 0; i < kDimensionCount; ++i) {
        if (item.quality.dims[static_cast<std::size_t>(i)] > 0) return true;
    }
    return false;
}

// 按权重抽取维度：700/300 真的按 7:3，不是"在非零维度里等概率"。
int weighted_dimension(const std::array<int, kDimensionCount>& weights, int roll) {
    for (int i = 0; i < kDimensionCount; ++i) {
        const int weight = weights[static_cast<std::size_t>(i)];
        if (weight <= 0) continue;
        if (roll < weight) return i;
        roll -= weight;
    }
    for (int i = kDimensionCount - 1; i >= 0; --i) {
        if (weights[static_cast<std::size_t>(i)] > 0) return i;
    }
    return -1;
}

}  // namespace

bool is_unlocked(const Project& work, const WorkItem& item) {
    for (const auto& dep_id : item.deps) {
        const WorkItem* dep = find_item(work, dep_id);
        if (dep == nullptr) return false;   // 悬空依赖视为未解锁；结构校验另行报错
        if (!dep->delivered()) return false;
    }
    return true;
}

std::vector<ItemCandidate> order_candidates(const Project& work) {
    std::vector<ItemCandidate> candidates;
    for (const auto& entry : flatten(work)) {
        const WorkItem& item = *entry.item;
        if (!is_unlocked(work, item) || item.complete()) continue;
        ItemCandidate candidate;
        candidate.item_id = item.id;
        candidate.ability = item.ability;
        candidate.episode_id = entry.episode_id;
        candidate.stage_key = entry.stage_key;
        candidate.stage_order = entry.stage_order;
        candidate.target_hit = target_hit(work, entry.episode_id, entry.stage_key);
        candidate.delivered = item.delivered();
        candidate.remaining = item.remaining();
        candidates.push_back(std::move(candidate));
    }

    // 排序优先级严格按架构 §7.3.5：定向 > 未达门槛 > 阶段 > 取向 > id。
    // 取向只允许在"同一门槛状态、同一阶段"内调整先后，不得反过来压过门槛优先级
    // —— 否则已过门槛的项会持续吸走产能，下游永远不解锁。
    const std::string focus = work.plan.focus;
    std::sort(candidates.begin(), candidates.end(), [&focus](const ItemCandidate& a, const ItemCandidate& b) {
        if (a.target_hit != b.target_hit) return a.target_hit;                    // 1 定向优先
        if (a.delivered != b.delivered) return !a.delivered;                      // 2 未达门槛优先
        if (a.stage_order != b.stage_order) return a.stage_order < b.stage_order;  // 3 阶段靠前优先
        if (focus == "schedule") {
            if (a.remaining != b.remaining) return a.remaining < b.remaining;      // 4 进度取向：先收尾
        } else if (focus == "cost") {
            if (a.remaining != b.remaining) return a.remaining > b.remaining;      // 4 成本取向：先集中大项
        }
        // quality 取向不额外排序：同一阶段内各工作项的质量权重相同（见 dimension_weights），
        // 它的作用体现在"往哪一维记质量"，不体现在先后。阶段之间已由第 3 条决定。
        return a.item_id < b.item_id;                                              // 5 id 兜底
    });
    return candidates;
}

// M7 V1：设施对特定工种社内产能的定向加成（‰）。只认工作项 ability 的确定对象，
// 不形成全员通用乘数；drawing/animation 走作画工作室，photography 走摄影合成室。
int facility_capacity_permille(const std::string& ability, const FacilityEffects& fx) {
    if (ability == "original_art" || ability == "animation") return fx.drawing_capacity_permille;
    if (ability == "photography") return fx.photography_capacity_permille;
    return 0;
}

std::vector<ItemAssignment> allocate(const Project& work, const std::vector<const Staff*>& staff, int team_permille,
                                      const FacilityEffects& fx) {
    std::vector<ItemAssignment> assignments;
    std::vector<ItemCandidate> candidates = order_candidates(work);
    // 专项打磨关闭时，没有未完成工作项可分派的员工本周闲置（§11.1 第 3 档的另一半）。
    std::vector<PolishCandidate> polish_candidates =
        work.plan.polish ? order_polish_candidates(work) : std::vector<PolishCandidate>{};
    if (candidates.empty() && polish_candidates.empty()) return assignments;

    std::vector<const Staff*> ordered = staff;
    std::sort(ordered.begin(), ordered.end(), [](const Staff* a, const Staff* b) { return a->id < b->id; });

    // 分配期按"未被占用的剩余量"顺序扣减，避免同一周多人重复承诺同一段工作量。
    std::map<std::string, int> remaining;
    for (const auto& candidate : candidates) remaining[candidate.item_id] = candidate.remaining;

    // §11.2 人工指派锁：员工 id -> 工作项 id。INV-01 保证同一员工至多一条，且指向本项目工作项。
    std::map<std::string, std::string> locks;
    for (const auto& lock : work.plan.item_locks) locks[lock.staff_id] = lock.item_id;

    for (const Staff* member : ordered) {
        const auto locked = locks.find(member->id);
        std::size_t locked_index = candidates.size();
        if (locked != locks.end()) {
            for (std::size_t i = 0; i < candidates.size(); ++i) {
                if (candidates[i].item_id == locked->second) {
                    locked_index = i;
                    break;
                }
            }
        }
        // 关闭自动流转后只投被指派的工作项；指派项已完结或不再可分配时该员工本周闲置（工资照计提）。
        std::vector<std::size_t> order;
        if (!work.plan.auto_flow) {
            if (locked_index < candidates.size()) order.push_back(locked_index);
        } else {
            if (locked_index < candidates.size()) order.push_back(locked_index);
            std::vector<std::size_t> rest;
            for (std::size_t i = 0; i < candidates.size(); ++i) {
                if (i != locked_index) rest.push_back(i);
            }
            // 设计基线 §3：同一优先层内，主责职业优先承接本工作项，再退回 id 稳定序。
            std::stable_sort(rest.begin(), rest.end(), [&](std::size_t a, std::size_t b) {
                const ItemCandidate& ca = candidates[a];
                const ItemCandidate& cb = candidates[b];
                if (ca.target_hit != cb.target_hit) return ca.target_hit;
                if (ca.delivered != cb.delivered) return !ca.delivered;
                if (ca.stage_order != cb.stage_order) return ca.stage_order < cb.stage_order;
                const WorkItem* item_a = find_item(work, ca.item_id);
                const WorkItem* item_b = find_item(work, cb.item_id);
                const bool lead_a = item_a != nullptr && is_lead_profession(member->role, *item_a);
                const bool lead_b = item_b != nullptr && is_lead_profession(member->role, *item_b);
                if (lead_a != lead_b) return lead_a;
                return a < b;
            });
            order.insert(order.end(), rest.begin(), rest.end());
        }
        // 保留既有周预算与稳定顺序；每项投入再受该工序 S_eff 周产能上限约束。
        int budget = points_from_capacity(capacity_permille(*member, staff_specialty(*member)));
        budget = budget * team_permille / 1000;
        if (work.supervisor_staff_id && *work.supervisor_staff_id == member->id) {
            budget = budget / 2;
        }
        for (const std::size_t index : order) {
            if (budget <= 0) break;
            const ItemCandidate& candidate = candidates[index];
            const int available = remaining[candidate.item_id];
            if (available <= 0) continue;
            // 周上限按工作项主辅能力计算，与 apply_production 的有效能力口径一致。
            const WorkItem* candidate_item = find_item(work, candidate.item_id);
            int cap_permille = candidate_item && candidate_item->secondary_ability
                ? capacity_permille(*member, candidate.ability, *candidate_item->secondary_ability)
                : capacity_permille(*member, candidate.ability);
            // M7 V1：animation_studio / inhouse_photography 只加成对应工种的社内产能上限。
            cap_permille = cap_permille * (1000 + facility_capacity_permille(candidate.ability, fx)) / 1000;
            const int weekly_cap = points_from_capacity(cap_permille);
            const int take = std::min({budget, available, weekly_cap});
            if (take <= 0) continue;
            const bool primary = candidate_item != nullptr && is_lead_profession(member->role, *candidate_item);
            assignments.push_back(ItemAssignment{work.id, candidate.item_id, candidate.episode_id, candidate.stage_key,
                                                 member->id, candidate.ability, take, false, primary});
            remaining[candidate.item_id] -= take;
            budget -= take;
        }
        // §10.3 / §11.1 第 3 档：开启打磨且自动流转在跑时，本职做完仍有剩余周产能的员工
        // 留在已完结的工作项上投入真实额外工时；关闭任一开关则本周闲置，只标记「可申请撤回」。
        if (work.plan.polish && work.plan.auto_flow && budget > 0) {
            for (PolishCandidate& candidate : polish_candidates) {
                if (budget <= 0) break;
                if (candidate.remaining <= 0) continue;
                const WorkItem* item = find_item(work, candidate.item_id);
                if (item == nullptr || polish_eligibility_permille(*item, *member) <= 0) continue;
                int cap_permille = item->secondary_ability
                    ? capacity_permille(*member, candidate.ability, *item->secondary_ability)
                    : capacity_permille(*member, candidate.ability);
                cap_permille = cap_permille * (1000 + facility_capacity_permille(candidate.ability, fx)) / 1000;
                const int weekly_cap = points_from_capacity(cap_permille);
                const int take = std::min({budget, candidate.remaining, weekly_cap});
                if (take <= 0) continue;
                assignments.push_back(ItemAssignment{work.id, candidate.item_id, candidate.episode_id,
                                                     candidate.stage_key, member->id, candidate.ability, take, true});
                candidate.remaining -= take;
                budget -= take;
            }
        }
    }
    return assignments;
}

// ---- 专项打磨（设计基线 §10.2/§10.3，数值全部 `[M7_TEMP]`，待 M7 模拟器标定）----
namespace {

// 该项当前社内基准线（千分之一分）：社内贡献账本的加权 S_eff，不含外包稀释。
std::int64_t in_house_baseline_milli(const WorkItem& item) {
    return item.in_house_points > 0 ? item.in_house_ability_centi_sum * 10 / item.in_house_points : 0;
}

// 打磨者在该工作项工序上的"应有基准线"（千分之一分）：与分派、质量账本同一套 S_eff 口径。
std::int64_t polisher_line_milli(const Staff& staff, const WorkItem& item) {
    const std::int64_t centi = item.secondary_ability
        ? effective_ability_centi(staff, item.ability, *item.secondary_ability)
        : effective_ability_centi(staff, item.ability);
    return centi * 10;
}

}  // namespace

std::vector<PolishCandidate> order_polish_candidates(const Project& work) {
    std::vector<PolishCandidate> candidates;
    for (const auto& entry : flatten(work)) {
        // §10.3：正常制作达到工作项 100% 之后才进入专项打磨阶段。
        if (!entry.item->complete()) continue;
        candidates.push_back(PolishCandidate{entry.item->id, entry.episode_id, entry.stage_key,
                                             entry.item->ability, entry.stage_order, kPolishItemWeeklyPoints});
    }
    // 与常规分派同一套稳定顺序：阶段靠前优先，同阶段按工作项 id。
    std::sort(candidates.begin(), candidates.end(), [](const PolishCandidate& a, const PolishCandidate& b) {
        if (a.stage_order != b.stage_order) return a.stage_order < b.stage_order;
        return a.item_id < b.item_id;
    });
    return candidates;
}

int polish_eligibility_permille(const WorkItem& item, const Staff& staff) {
    if (!item.complete()) return 0;
    const bool owner = std::find(item.contributors.begin(), item.contributors.end(), staff.id) !=
                       item.contributors.end();
    if (owner) return 1000;
    // §13：临时员工不参与长期成长，也不承担专项打磨。
    if (staff.employment != "core") return 0;
    // §10.3「符合条件的高能力核心员工」：该工序 S_eff 必须抬得动该项当前社内基准线，否则打磨无从修复稀释。
    if (polisher_line_milli(staff, item) <= in_house_baseline_milli(item)) return 0;
    return kPolishGuestPermille;
}

// advance_week：本周是否为该项的第一个打磨投入。同一工作项一周内多人打磨只推进一个打磨周次，
// 各自的点数都按当前档折算，避免"三人同周"把递减曲线提前跑完。
PolishResult apply_polish(WorkItem& item, const Staff& staff, int points, int eligibility_permille,
                          bool advance_week, std::int64_t supervisor_milli, const FacilityEffects& fx) {
    PolishResult result;
    if (points <= 0 || eligibility_permille <= 0 || !item.complete()) return result;
    // M7 V1：screening_room 只提高声音/母版工作项的修复效率（[M7_TEMP]），不碰通用拔高封顶。
    const int recovery_permille = kPolishRecoveryMilliPerPoint +
        (item.ability == "sound" ? fx.sound_polish_permille : 0);
    const int effective_points = points * eligibility_permille / 1000;
    if (effective_points <= 0) return result;

    // C-2 收口：打磨不得越过工作项质量上限（Q_cap / Q_ext_cap）。
    // 修复与拔高都只在该上限以内结算，避免"只 clamp 105"造成的旁路。
    const std::int64_t ceiling = item_quality_ceiling_milli(item, supervisor_milli);
    const std::int64_t target = std::min<std::int64_t>(polisher_line_milli(staff, item), ceiling);
    // 当前实际质量已含监督修型；修复只补"当前质量 → 打磨者应有水准"的差额，不再与监督抬升叠加。
    const std::int64_t current = static_cast<std::int64_t>(item_quality_milli(item, supervisor_milli)) +
                                 item.polish_recovery_milli;
    const std::int64_t gap = std::max<std::int64_t>(0, target - current);
    item.polish_work_done += points;
    if (advance_week) item.polish_weeks += 1;
    result.points = points;
    if (gap > 0) {
        // 第一段：先修复赶工、低质量协力或外包造成的质量稀释，最多恢复到主责当前能力的应有基准线，
        // 绝不倒退；缺口未补满的这一周不产生基准线以上拔高（§10.3 的"超过主责基准线后才递减"）。
        result.recovery_milli = static_cast<int>(
            std::min<std::int64_t>(gap, static_cast<std::int64_t>(effective_points) * recovery_permille));
        item.polish_recovery_milli += result.recovery_milli;
        result.recovered = static_cast<std::int64_t>(result.recovery_milli) >= gap;
        return result;
    }
    // §10.3「打磨只作用于对应工作项，不能把低能力团队无限磨成高质量作品」：
    // 打磨者自己的水准低于该项现有水准时，本周只记额外工时，不产生基准线以上拔高。
    if (current > target) return result;
    // 第二段：基准线以上的额外拔高，按拔高周次递减（1000‰ / 500‰ / 100‰），单项累计封顶 +5 分。
    const int week = item.polish_uplift_weeks + (advance_week ? 1 : 0);
    const int marginal = week <= 1 ? kPolishDecayFirstPermille
                         : week == 2 ? kPolishDecaySecondPermille
                                     : kPolishDecayTailPermille;
    const std::int64_t nominal = static_cast<std::int64_t>(effective_points) * 1000 / kPolishPointsPerQuality;
    // M7 V1：slow_polish 慢工天赋单项拔高封顶 +2 分（DEC-FACILITY-003，[M7_TEMP]）。
    const std::int64_t uplift_cap = kPolishUpliftCapMilli + (staff.talent_type == "slow_polish" ? 2000 : 0);
    const std::int64_t room = uplift_cap - item.polish_quality_milli;
    result.uplift_milli = static_cast<int>(std::max<std::int64_t>(0, std::min<std::int64_t>(room, nominal * marginal / 1000)));
    item.polish_quality_milli += result.uplift_milli;
    item.polish_uplift_weeks = std::max(item.polish_uplift_weeks, week);
    result.recovered = true;
    return result;
}

PolishResult preview_polish(const WorkItem& item, const Staff& staff, int points, int eligibility_permille,
                            std::int64_t supervisor_milli, const FacilityEffects& fx) {
    WorkItem copy = item;      // 只读预估：副本上跑同一套公式，避免预演与结算两套口径
    return apply_polish(copy, staff, points, eligibility_permille, true, supervisor_milli, fx);
}

int polished_item_quality_milli(const WorkItem& item, std::int64_t supervisor_milli) {
    const std::int64_t polished = static_cast<std::int64_t>(item_quality_milli(item, supervisor_milli)) +
                                  item.polish_recovery_milli + item.polish_quality_milli;
    // C-2：打磨后质量仍受工作项上限约束；105 只作为全片终评的硬上限（C-3 的终评侧）。
    const std::int64_t ceiling = std::min<std::int64_t>(item_quality_ceiling_milli(item, supervisor_milli), 105000);
    return static_cast<int>(std::clamp<std::int64_t>(polished, 0, ceiling));
}

std::array<int, kDimensionCount> dimension_weights(const std::string& stage_key, const std::string& ability) {
    std::array<int, kDimensionCount> weights{};
    const int order = stage_index(stage_key);
    auto set = [&weights](const char* dim, int value) {
        const int index = dimension_index(dim);
        if (index >= 0) weights[static_cast<std::size_t>(index)] = value;
    };
    switch (order) {
        case 0: set("story", 700); set("direction", 300); break;
        case 1: set("direction", 500); set("drawing", 500); break;
        case 2: set("animation", 700); set("drawing", 300); break;
        case 3: set("art", 800); set("drawing", 200); break;
        case 4: set("art", 600); set("direction", 400); break;
        case 5: set("sound", 800); set("art", 200); break;
        default:
            if (ability == "planning") set("story", 1000);
            else if (ability == "direction") set("direction", 1000);
            else if (ability == "original_art" || ability == "drawing") set("drawing", 1000);
            else if (ability == "animation") set("animation", 1000);
            else if (ability == "coordination" || ability == "management") set("direction", 1000);
            else if (ability == "photography" || ability == "postproduction") set("art", 1000);
            else if (ability == "sound") set("sound", 1000);
            break;
    }
    return weights;
}

int apply_outsourced_quality(WorkItem& item, int supplier_quality, int points, std::uint32_t seed, int week,
                             const std::string& stage_key, const std::string& contract_id,
                             const std::array<int, kDimensionCount>& caps) {
    // 贡献账本：外包部分按供应商 quality 记点数权重（与社内同一把尺）
    if (points > 0) {
        item.external_points += points;
        item.external_quality_milli_sum += static_cast<std::int64_t>(points) * supplier_quality * 1000;
        item.external_min_quality =
            item.external_min_quality == 0 ? supplier_quality : std::min(item.external_min_quality, supplier_quality);
    }
    const auto weights = dimension_weights(stage_key, item.ability);
    int total_weight = 0;
    for (int i = 0; i < kDimensionCount; ++i) total_weight += std::max(weights[static_cast<std::size_t>(i)], 0);
    if (total_weight <= 0) return 0;

    const std::uint32_t purpose = hash_text(contract_id);
    const int roll = static_cast<int>(draw_below(seed, week, Stream::quality, purpose, 0,
                                                 static_cast<std::uint32_t>(total_weight)));
    const int dim = weighted_dimension(weights, roll);
    if (dim < 0) return 0;

    const std::uint32_t jitter =
        draw_below(seed, week, Stream::quality, purpose, static_cast<std::uint32_t>(dim + 1), 11);
    const int sample = clamp(supplier_quality + static_cast<int>(jitter) - 5, 0, kQualityMax);
    if (!item_exposed(item)) {
        int gain = 0;
        for (int i = 0; i < kDimensionCount; ++i) {
            const int seeded = clamp(sample, 0, std::min(caps[static_cast<std::size_t>(i)], kQualityMax));
            item.quality.dims[static_cast<std::size_t>(i)] = seeded;
            gain += seeded;
        }
        return gain;
    }
    const int before = item.quality.dims[static_cast<std::size_t>(dim)];
    const int after = clamp(before + (sample - before) * kQualityApproach / 1000, 0,
                            std::min(caps[static_cast<std::size_t>(dim)], kQualityMax));
    item.quality.dims[static_cast<std::size_t>(dim)] = after;
    return after - before;
}

void adjust_quality(Project& work, const std::string& stage_key, int delta, std::int64_t supervisor_milli) {
    const auto adjust_item = [delta, supervisor_milli](WorkItem& item) {
        // C-1 收口：事件/特效对质量的加减不得越过该项 Q_cap / Q_ext_cap（且不超过 105 硬上限）。
        // 负向修正仍按原值下探到 0，避免未产出的工作项因上限为 0 而无法承受负面事件。
        const int ceiling = std::min(item_quality_ceiling_milli(item, supervisor_milli) / 1000, kQualityMax);
        for (auto& value : item.quality.dims) {
            value = delta >= 0 ? std::min(value + delta, ceiling) : std::max(value + delta, 0);
        }
    };
    if (stage_key.empty()) {
        for (auto& item : work.common.items) adjust_item(item);
    }
    for (auto& episode : work.episodes) {
        for (auto& stage : episode.stages) {
            if (!stage_key.empty() && stage.key != stage_key) continue;
            for (auto& item : stage.items) adjust_item(item);
        }
    }
}

int add_work_points(Project& work, const std::string& stage_key, int points) {
    if (points <= 0) return 0;
    std::vector<WorkItem*> items;
    for (auto& episode : work.episodes) {
        for (auto& stage : episode.stages) {
            if (!stage_key.empty() && stage.key != stage_key) continue;
            for (auto& item : stage.items) {
                if (item.is_gate || item.work_done >= item.work_total) continue;
                items.push_back(&item);
            }
        }
    }
    std::sort(items.begin(), items.end(), [](const WorkItem* a, const WorkItem* b) { return a->id < b->id; });
    int left = points;
    int applied = 0;
    for (WorkItem* item : items) {
        if (left <= 0) break;
        const int take = std::min(left, item->work_total - item->work_done);
        item->work_done += take;
        left -= take;
        applied += take;
    }
    return applied;
}

void adjust_staff_condition(Staff& staff, int fatigue_delta, int morale_delta) {
    staff.fatigue = clamp(staff.fatigue + fatigue_delta, 0, 100);
    staff.morale = clamp(staff.morale + morale_delta, 0, 100);
}

bool apply_project_effect(Project& work, const std::string& target, const std::string& stage_key, int value,
                          std::int64_t supervisor_milli) {
    if (!stage_key.empty() && stage_index(stage_key) < 0) return false;
    if (target == "quality") {
        if (value < -kQualityMax || value > kQualityMax) return false;
        adjust_quality(work, stage_key, value, supervisor_milli);
        return true;
    }
    if (target == "work_done") {
        if (value < 0) return false;
        add_work_points(work, stage_key, value);
        return true;
    }
    return false;
}

bool apply_staff_effect(Staff& staff, const std::string& target, int value) {
    if (value < -100 || value > 100) return false;
    if (target == "fatigue") {
        adjust_staff_condition(staff, value, 0);
        return true;
    }
    if (target == "morale") {
        adjust_staff_condition(staff, 0, value);
        return true;
    }
    return false;
}

ProductionResult apply_production(WorkItem& item, const Staff& staff, int points, bool hands_over,
                                  std::uint32_t seed, int week, const std::string& stage_key,
                                  const std::array<int, kDimensionCount>& caps,
                                  int handover_loss_permille, const FacilityEffects& fx) {
    ProductionResult result;
    int effective = points;
    if (hands_over) effective = points * (1000 - clamp(handover_loss_permille, 0, 1000)) / 1000;
    const int gain = std::min(std::max(effective, 0), item.remaining());
    if (gain <= 0) return result;

    item.work_done += gain;
    // 贡献账本：Q_base 需要"谁做的、什么水准、做了多少点"。
    // DEC-QUALITY-002：Q_inhouse 只统计正式核心员工；临时员工与外部供应商统一计入
    // Q_base 与协力计算，所以临时员工的点数进 "external" 桶（协力分母与木桶下限一起算）。
    // DEC-STAFF-011：工作项显式声明辅能力时按 80/20 计算有效能力，否则退化为 85/15。
    const int ability_centi = item.secondary_ability
        ? effective_ability_centi(staff, item.ability, *item.secondary_ability)
        : effective_ability_centi(staff, item.ability);
    if (staff.employment == "temporary") {
        item.external_points += gain;
        item.external_quality_milli_sum += static_cast<std::int64_t>(gain) * ability_centi * 10;
        const int quality = ability_centi / 100;
        item.external_min_quality =
            item.external_min_quality == 0 ? quality : std::min(item.external_min_quality, quality);
    } else {
        item.in_house_points += gain;
        item.in_house_ability_centi_sum += static_cast<std::int64_t>(gain) * ability_centi;
    }
    result.points = gain;

    if (std::find(item.contributors.begin(), item.contributors.end(), staff.id) == item.contributors.end()) {
        item.contributors.push_back(staff.id);
    }

    // 质量是评级，不是工作量换算：
    // - 每次投入给出一个"这批活做得怎么样"的样本，样本只由能力、专业适配与独立随机决定；
    // - 工作项记录样本的逐步逼近值，因此工作量翻倍不会让质量翻倍；
    // - 工作量的作用只体现在 work_done / 解锁 / 交付，不进入质量公式。
    const auto weights = dimension_weights(stage_key, item.ability);
    int total_weight = 0;
    for (int i = 0; i < kDimensionCount; ++i) total_weight += std::max(weights[static_cast<std::size_t>(i)], 0);
    if (total_weight <= 0) return result;

    // 落点按权重抽取：700/300 意味着 70% / 30%，而不是"非零维度里等概率"。
    const std::uint32_t purpose = hash_text(item.id + "|" + staff.id);
    const int roll = static_cast<int>(draw_below(seed, week, Stream::quality, purpose, 0,
                                                 static_cast<std::uint32_t>(total_weight)));
    const int dim = weighted_dimension(weights, roll);
    if (dim < 0) return result;

    // M7 V1：reference_library 命中脚本/设定（planning）工作项时抬样本下限（[M7_TEMP]）。
    const int sample_floor = (item.ability == "planning") ? fx.script_sample_floor_delta : 0;
    const int sample = quality_sample(staff, item.ability, seed, week, purpose, dim, sample_floor);
    if (!item_exposed(item)) {
        // 首次接触：整项基准 = 本次样本（逐维受依赖上限约束）
        for (int i = 0; i < kDimensionCount; ++i) {
            const int seeded = clamp(sample, 0, std::min(caps[static_cast<std::size_t>(i)], kQualityMax));
            item.quality.dims[static_cast<std::size_t>(i)] = seeded;
            result.quality_by_dim[static_cast<std::size_t>(i)] = seeded;
            result.quality_gain += seeded;
        }
        return result;
    }
    const int before = item.quality.dims[static_cast<std::size_t>(dim)];
    const int after = clamp(before + (sample - before) * kQualityApproach / 1000, 0,
                            std::min(caps[static_cast<std::size_t>(dim)], kQualityMax));
    item.quality.dims[static_cast<std::size_t>(dim)] = after;
    result.quality_by_dim[static_cast<std::size_t>(dim)] = after - before;
    result.quality_gain = after - before;
    return result;
}

std::array<int, kDimensionCount> quality_caps(const Project& work, const WorkItem& item) {
    std::array<int, kDimensionCount> caps;
    caps.fill(kQualityMax);
    for (const auto& dep_id : item.deps) {
        const WorkItem* dep = find_item(work, dep_id);
        if (dep == nullptr || !dep->delivered()) continue;
        for (int i = 0; i < kDimensionCount; ++i) {
            // M7 V1：依赖传递 600‰→700‰（数值体系 V1 §2），缓解单集六阶段长依赖链压顶；kCarryOverOffset 保持 40。
            const int cap = dep->quality.dims[static_cast<std::size_t>(i)] * kCarryOverUpliftPermille / 1000 + kCarryOverOffset;
            caps[static_cast<std::size_t>(i)] = std::min(caps[static_cast<std::size_t>(i)], std::min(cap, kQualityMax));
        }
    }
    return caps;
}

bool is_supervisor_role(const std::string& role) {
    return role == "director" || role == "animation_director" || role == "production_manager" ||
           role == "监督";
}

bool is_supervisor(const std::string& role) { return is_supervisor_role(role); }

int composite_s_centi(const Staff& staff) {
    std::array<int, kAbilityCount> sorted = staff.abilities;
    std::sort(sorted.begin(), sorted.end(), std::greater<int>());
    const auto tier_sum = [&sorted](int begin, int end) {
        int sum = 0;
        for (int i = begin; i < end; ++i) sum += sorted[static_cast<std::size_t>(i)];
        return sum;
    };
    const std::int64_t top3 = static_cast<std::int64_t>(tier_sum(0, 3)) * kSTop3Permille / 3;
    const std::int64_t middle = static_cast<std::int64_t>(tier_sum(3, 5)) * kSMiddlePermille / 2;
    const std::int64_t tail = static_cast<std::int64_t>(tier_sum(5, 7)) * kSTailPermille / 2;
    const std::int64_t total = (top3 + middle + tail) * 100 / 1000;
    return static_cast<int>(std::clamp<std::int64_t>(total, 0, 10000));
}

int composite_s(const Staff& staff) { return composite_s_centi(staff) / 100; }

ProjectType project_type_from_scale(const std::string& scale) {
    if (scale == "short") return ProjectType::short_film;
    if (scale == "ova") return ProjectType::ova;
    if (scale == "movie") return ProjectType::movie;
    return ProjectType::tv;
}

int project_size_bucket(int workload_scale_permille) {
    if (workload_scale_permille < 900) return 0;
    if (workload_scale_permille <= 1100) return 1;
    return 2;
}

int supervisor_threshold_centi(ProjectType type, int size) {
    // [M7_TEMP] 候选矩阵；规则形状冻结，具体数值在 M7 标定。
    static constexpr int matrix[4][3] = {
        {25, 40, 50},  // short
        {0, 45, 55},   // ova
        {45, 55, 65},  // tv
        {50, 62, 72},  // movie
    };
    const int row = std::clamp(static_cast<int>(type), 0, 3);
    const int column = std::clamp(size, 0, 2);
    return matrix[row][column] * 100;
}

int supervisor_transfer_threshold_centi() { return kSupervisorTransferS * 100; }

bool has_supervisor_channel(const Staff& staff) {
    // 职业通道与综合 S 分离：其他六职业必须先通过转职命令变更为监督职业。
    return is_supervisor_role(staff.role) || staff.role == "演出";
}

bool can_supervise_project(const Staff& staff, ProjectType type, int size) {
    if (!has_supervisor_channel(staff)) return false;
    if (!is_supervisor_role(staff.role) && staff.role == "演出" &&
        type != ProjectType::short_film && type != ProjectType::ova) return false;
    return composite_s_centi(staff) >= supervisor_threshold_centi(type, size);
}

bool can_supervise(const Staff& staff, bool appointed) {
    (void)appointed;
    return has_supervisor_channel(staff);
}

bool hands_over_item(int prior_work_done, int work_total, bool prior_contributed, const Staff& staff,
                     bool appointed) {
    if (is_supervisor_role(staff.role) || appointed) return false; // 监督人员走团队级判定
    if (prior_work_done <= 0) return false;         // 本周开始前未开工：不算接手
    if (prior_work_done >= work_total) return false; // 已完成：分配不到
    return !prior_contributed;
}

bool supervisor_switched(const Staff& staff, const std::string& work_id, bool appointed) {
    if (!is_supervisor_role(staff.role) && !appointed) return false;
    // 从未参与过任何项目不算"切换"；只有确实从别的项目转过来才产生团队级磨合。
    if (!staff.last_participation) return false;
    return staff.last_participation->work_id != work_id;
}

int supervisor_switch_penalty(int points) { return points * kSupervisorSwitchLoss / 1000; }

int team_capacity_permille(bool supervisor_switched_in) {
    return supervisor_switched_in ? 1000 - kSupervisorSwitchLoss : 1000;
}

int synergy_permille(int veteran_pairs) {
    if (veteran_pairs <= 0) return 0;
    return std::min(kSynergyCapPermille, veteran_pairs * kSynergyPerVeteranPairPermille);
}

// M7 V1：team_smooth 顺协作天赋额外 +50‰ 磨合减免，仍受统一 200‰ 上限约束（DEC-FACILITY-003）。
int synergy_with_team_smooth(int veteran_pairs, bool team_smooth) {
    const int base = synergy_permille(veteran_pairs);
    if (!team_smooth) return base;
    return std::min(kSynergyCapPermille, base + 50);
}

int handover_loss_permille(int synergy_permille_value) {
    const int clamped = clamp(synergy_permille_value, 0, kSynergyCapPermille);
    return kHandoverLoss * (1000 - clamped) / 1000;
}

// ---------------- 质量聚合 ----------------

namespace {

int mean_of(const std::array<int, kDimensionCount>& dims) {
    int sum = 0;
    for (const int value : dims) sum += value;
    return (sum + kDimensionCount / 2) / kDimensionCount;
}

}  // namespace


namespace {

}  // namespace

int supervisor_ability_centi(const Staff& staff) {
    // DEC-STAFF-011：监督能力统一使用七维综合 S；统筹不再伪装成监督门槛的第二项专业能力。
    std::array<int, kAbilityCount> sorted = staff.abilities;
    std::sort(sorted.begin(), sorted.end(), std::greater<int>());
    const int top3 = sorted[0] + sorted[1] + sorted[2];
    const int middle = sorted[3] + sorted[4];
    const int tail = sorted[5] + sorted[6];
    // 梯队内等权：Top3 60%、第 4–5 维 24%、最弱两维 16%。
    // 结果为百分之一分精度；精确权重与阈值保留 M7 标定。
    return (top3 * 20 + middle * 12 + tail * 8) * 100 / 100;
}

int effective_ability_centi(const Staff& staff, const std::string& ability) {
    const int primary_index = normalized_ability_index(ability);
    if (primary_index < 0) return 0;
    const int primary = staff.abilities[static_cast<std::size_t>(primary_index)] * 100;
    int other_sum = 0;
    int other_count = 0;
    for (int i = 0; i < kAbilityCount; ++i) {
        if (i == primary_index) continue;
        other_sum += staff.abilities[static_cast<std::size_t>(i)];
        ++other_count;
    }
    const int other_mean = other_count == 0 ? 0 : other_sum / other_count;
    // M7 V1 分段传导：主能力 >= 70 时用 900/100 减少专精摊薄；低段保持 850/150。
    const bool high = staff.abilities[static_cast<std::size_t>(primary_index)] >= kPrimaryHighSegmentThreshold;
    const int primary_w = high ? kPrimaryHighSegmentPermille : kPrimaryWithoutSecondaryPermille;
    const int other_w = high ? kOtherMeanHighSegmentPermille : kOtherMeanPermille;
    return (primary_w * primary + other_w * other_mean * 100) / 1000;
}

int effective_ability_centi(const Staff& staff, const std::string& primary_ability,
                            const std::string& secondary_ability) {
    const int primary_index = normalized_ability_index(primary_ability);
    if (primary_index < 0) return 0;
    const int primary = staff.abilities[static_cast<std::size_t>(primary_index)] * 100;
    const int secondary_index = normalized_ability_index(secondary_ability);
    if (secondary_index >= 0 && secondary_index != primary_index) {
        const int secondary = staff.abilities[static_cast<std::size_t>(secondary_index)] * 100;
        return (kPrimaryWithSecondaryPermille * primary + kSecondaryWeightPermille * secondary) / 1000;
    }
    return effective_ability_centi(staff, primary_ability);
}

namespace {
struct LedgerQuality {
    std::int64_t q_base = 0;
    std::int64_t q_sup = 0;
    std::int64_t ceiling = 0;
};

LedgerQuality ledger_quality(const WorkItem& item, std::int64_t supervisor_milli) {
    LedgerQuality result;
    const std::int64_t total = static_cast<std::int64_t>(item.in_house_points) + item.external_points;
    if (total <= 0) return result;

    // Q_base：社内贡献用 S_eff、外包贡献用 Supplier.quality，按实际有效点数加权
    const std::int64_t in_house_milli_sum = item.in_house_ability_centi_sum * 10;
    const std::int64_t base_sum = in_house_milli_sum + item.external_quality_milli_sum;
    result.q_base = base_sum / total;

    // Q_sup：监督修型。M7 V1 分段——强监督（S≥70）抬 50%，其余仍 35%，且不得超过监督自身水准。
    // DEC-FACILITY-001 / 数值体系 V1 §2：让"好监督"真正带动团队，弱监督仍抬不动。
    const int supervisor_transfer = supervisor_milli >= 70000 ? 50 : 35;
    result.q_sup = result.q_base + supervisor_transfer * std::max<std::int64_t>(0, supervisor_milli - result.q_base) / 100;

    // Q_cap：主责团队质量上限（整数分 half-up 后再 +8）
    // DEC-QUALITY-002：没有社内核心产出时，用 Q_base 代替 Q_inhouse 代入上限公式
    const std::int64_t q_inhouse =
        item.in_house_points > 0 ? in_house_milli_sum / item.in_house_points : result.q_base;
    const std::int64_t cap_inner = 60 * std::max(q_inhouse, supervisor_milli) + 40 * q_inhouse + 50000;
    const std::int64_t q_cap =
        std::min<std::int64_t>(100000, 1000 * (cap_inner / 100000) + 8000);
    result.ceiling = q_cap;

    // Q_ext_cap：存在外包时再压一层木桶——最低供应商质量 + 监督抬升 + 外包占比折扣
    if (item.external_points > 0 && item.external_min_quality > 0) {
        const std::int64_t ext_min = static_cast<std::int64_t>(item.external_min_quality) * 1000;
        const std::int64_t r_ext_bp = 10000 * item.external_points / total;
        const std::int64_t ext_cap =
            ext_min + 25 * std::max<std::int64_t>(0, supervisor_milli - ext_min) / 100 +
            (10000 - r_ext_bp) * 12000 / 10000;
        result.ceiling = std::min(result.ceiling, ext_cap);
    }
    result.ceiling = std::clamp<std::int64_t>(result.ceiling, 0, 100000);
    return result;
}
}  // namespace

int item_quality_milli(const WorkItem& item, std::int64_t supervisor_milli) {
    const LedgerQuality quality = ledger_quality(item, supervisor_milli);
    if (quality.ceiling <= 0 && quality.q_base <= 0) return 0;
    return static_cast<int>(std::clamp<std::int64_t>(std::min(quality.q_sup, quality.ceiling), 0, 100000));
}

int item_quality_ceiling_milli(const WorkItem& item, std::int64_t supervisor_milli) {
    return static_cast<int>(ledger_quality(item, supervisor_milli).ceiling);
}

int final_quality_milli(const Project& work, const Staff* supervisor) {
    const std::int64_t s_sup_milli = supervisor == nullptr ? 0 : supervisor_ability_centi(*supervisor) * 10;
    std::int64_t weighted = 0;
    std::int64_t weight_sum = 0;
    std::int64_t bonus_num = 0;
    std::int64_t bonus_weight = 0;

    const auto accumulate = [&](const WorkItem& item) {
        const int weight = std::max(item.quality_weight_permille, 0);
        if (weight == 0) return;
        const std::int64_t q_milli = polished_item_quality_milli(item, s_sup_milli);
        weighted += weight * q_milli;
        weight_sum += weight;
        if (!item.core_aesthetic) return;
        bonus_weight += weight;
        // M7 V1：核心审美奖励阈值 70→60、系数 5→6，让 A 档也能部分触发、S 档满拿，仍要求强监督在场。
        // bonus_milli = floor(6 × max(0, min(S_sup, Q_item) − 60) / 45)，Q=105 时封顶 6 分
        if (s_sup_milli > 60000 && q_milli > 60000) {
            const std::int64_t limit = std::min(s_sup_milli, q_milli);
            bonus_num += static_cast<std::int64_t>(weight) * (6 * (limit - 60000) / 45);
        }
    };
    for (const auto& item : work.common.items) accumulate(item);
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) accumulate(item);
        }
    }
    if (weight_sum <= 0) return 0;
    const bool movie = work.offer.is_object() && work.offer.value("scale", std::string{}) == "movie";
    if (movie) {
        // 电影只有一个特殊单集：公共准备与整片生产的工作项直接按全局权重合成。
        const std::int64_t base_milli = weighted / weight_sum;
        const std::int64_t bonus_milli = bonus_weight > 0 ? bonus_num / bonus_weight : 0;
        return static_cast<int>(std::clamp<std::int64_t>(base_milli + bonus_milli, 0, 105000));
    }
    // 基础分按层合成：公共层（Σcommon）与单集层（每集 Σepisode）各自归一后加权。
    // 不能直接 weighted/1000——单集权重是"每集 800‰"，直接相加会随集数放大。
    std::int64_t common_weighted = 0;
    std::int64_t common_weight = 0;
    std::int64_t episode_weighted = 0;
    std::int64_t episode_weight = 0;
    const auto accumulate_layer = [&](const WorkItem& item, bool common) {
        const int weight = std::max(item.quality_weight_permille, 0);
        if (weight == 0) return;
        const std::int64_t q_milli = polished_item_quality_milli(item, s_sup_milli);
        if (common) {
            common_weighted += weight * q_milli;
            common_weight += weight;
        } else {
            episode_weighted += weight * q_milli;
            episode_weight += weight;
        }
    };
    for (const auto& item : work.common.items) accumulate_layer(item, true);
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) accumulate_layer(item, false);
        }
    }
    const std::int64_t common_avg = common_weight > 0 ? common_weighted / common_weight : 0;
    const std::int64_t episode_avg = episode_weight > 0 ? episode_weighted / episode_weight : 0;
    const std::int64_t episode_layer_weight = work.episodes.empty() ? 0 : episode_weight / work.episodes.size();
    const std::int64_t layer_weight = common_weight + episode_layer_weight;
    const std::int64_t base_milli =
        layer_weight > 0 ? (common_avg * common_weight + episode_avg * episode_layer_weight) / layer_weight : 0;
    const std::int64_t bonus_milli = bonus_weight > 0 ? bonus_num / bonus_weight : 0;
    const std::int64_t total = base_milli + bonus_milli;
    return static_cast<int>(std::clamp<std::int64_t>(total, 0, 105000));
}

AggregatedQuality aggregate_episode(const Episode& episode) {
    AggregatedQuality result;
    // DEC-STAFF-008：单集内按工作项的 quality_weight_permille 加权，不再按阶段等权。
    // 权重由蓝图给出并在 validate 里保证每集合计相同，所以"先做哪一集"不影响单集分。
    int weight_total = 0;
    for (const auto& stage : episode.stages) {
        for (const auto& item : stage.items) {
            const int weight = std::max(item.quality_weight_permille, 0);
            if (weight == 0) continue;
            weight_total += weight;
            for (int i = 0; i < kDimensionCount; ++i) {
                result.dims[static_cast<std::size_t>(i)] +=
                    item.quality.dims[static_cast<std::size_t>(i)] * weight;
            }
        }
    }
    if (weight_total > 0) {
        for (int i = 0; i < kDimensionCount; ++i) {
            result.dims[static_cast<std::size_t>(i)] =
                (result.dims[static_cast<std::size_t>(i)] + weight_total / 2) / weight_total;
        }
    }
    result.mean = mean_of(result.dims);
    return result;
}

AggregatedQuality aggregate_work(const Project& work) {
    AggregatedQuality result;
    if (work.episodes.empty()) return result;
    const bool movie = work.offer.is_object() && work.offer.value("scale", std::string{}) == "movie";
    if (movie) {
        // 电影整片质量：公共准备只计一次，唯一特殊单集承载整片生产；所有工作项直接按全局权重合成。
        int total_weight = 0;
        std::array<int, kDimensionCount> weighted_dims{};
        const auto accumulate_film_item = [&](const WorkItem& item) {
            const int weight = std::max(item.quality_weight_permille, 0);
            if (weight == 0) return;
            total_weight += weight;
            for (int i = 0; i < kDimensionCount; ++i) {
                weighted_dims[static_cast<std::size_t>(i)] += item.quality.dims[static_cast<std::size_t>(i)] * weight;
            }
        };
        for (const auto& item : work.common.items) accumulate_film_item(item);
        for (const auto& episode : work.episodes) {
            for (const auto& stage : episode.stages) for (const auto& item : stage.items) accumulate_film_item(item);
        }
        if (total_weight > 0) {
            for (int i = 0; i < kDimensionCount; ++i) {
                result.dims[static_cast<std::size_t>(i)] =
                    (weighted_dims[static_cast<std::size_t>(i)] + total_weight / 2) / total_weight;
            }
        }
        result.mean = mean_of(result.dims);
        return result;
    }
    // 公共层与单集层各自归一到 1000‰，再按层权重合成：
    // 作品 = 公共层 × W_common + 单集均分 × W_episode（DEC-STAFF-008 的 20% / 80%）。
    // 层权重取自蓝图：Σcommon 与 每集 Σepisode，validate 保证两者之和为 1000‰。
    int common_weight = 0;
    std::array<int, kDimensionCount> common_dims{};
    for (const auto& item : work.common.items) {
        const int weight = std::max(item.quality_weight_permille, 0);
        if (weight == 0) continue;
        common_weight += weight;
        for (int i = 0; i < kDimensionCount; ++i) {
            common_dims[static_cast<std::size_t>(i)] +=
                item.quality.dims[static_cast<std::size_t>(i)] * weight;
        }
    }
    int episode_weight = 0;
    std::array<int, kDimensionCount> episode_dims{};
    for (const auto& episode : work.episodes) {
        const auto episode_quality = aggregate_episode(episode);
        for (int i = 0; i < kDimensionCount; ++i) {
            episode_dims[static_cast<std::size_t>(i)] += episode_quality.dims[static_cast<std::size_t>(i)];
        }
    }
    for (const auto& stage : work.episodes.front().stages) {
        for (const auto& item : stage.items) episode_weight += std::max(item.quality_weight_permille, 0);
    }
    const int count = static_cast<int>(work.episodes.size());
    for (int i = 0; i < kDimensionCount; ++i) {
        const int episode_mean = (episode_dims[static_cast<std::size_t>(i)] + count / 2) / count;
        const int common_normalized =
            common_weight > 0 ? (common_dims[static_cast<std::size_t>(i)] + common_weight / 2) / common_weight : 0;
        const int total_weight = common_weight + episode_weight;
        result.dims[static_cast<std::size_t>(i)] =
            total_weight > 0
                ? (common_normalized * common_weight + episode_mean * episode_weight + total_weight / 2) /
                      total_weight
                : 0;
    }
    result.mean = mean_of(result.dims);
    return result;
}

int core_staff_capacity(int facility_expansion_level) {
    constexpr int capacities[] = {4, 8, 12, 16, 20, 24, 30};
    return capacities[facility_expansion_level];
}

int64_t facility_expansion_upgrade_cost(int facility_expansion_level) {
    constexpr int64_t costs[] = {0, 24000000, 48000000, 85000000, 135000000, 210000000, 0};
    return costs[facility_expansion_level];
}

int64_t weekly_operations_cost(int facility_expansion_level) {
    constexpr int64_t maintenance[] = {200000, 350000, 550000, 850000, 1250000, 1750000, 2450000};
    return maintenance[facility_expansion_level];
}

int64_t weekly_production_cost(const std::string& intensity) {
    const int64_t base = 60000;
    if (intensity == "low") return base * 800 / 1000;
    if (intensity == "high") return base * 1300 / 1000;
    return base;
}

}  // namespace apc::v4::kernel
