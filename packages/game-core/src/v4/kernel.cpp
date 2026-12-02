#include "apc/v4/kernel.hpp"
#include "apc/v4/profession_map.hpp"

#include <algorithm>
#include <limits>
#include <map>

namespace apc::v4::kernel {
namespace {

// ---- 平衡参数（M1 可测性基线；员工产能按 DEC-STAFF-008）----
constexpr int kPointsPerStaffWeek = 70;        // 1 人周 = 70 工作点
constexpr int kWeeklyExperience = 10;        // 1.0 EXP，内部以 0.1 EXP 为整数单位
constexpr int kPrimaryExperiencePermille = 1000;
// DEC-STAFF-011：协力经验倍率。旧 100%/60% 是按贡献排名给旧六维的临时实现，
// 新规则改按职业资格区分主责/协力；75% 取设计基线 70–80% 的中间候选 [M7_TEMP]。
constexpr int kAssistExperiencePermille = 750;
// 辅能力经验占主能力经验的比例（设计基线 §7.1 的 25–30% 中间候选）[M7_TEMP]。
constexpr int kSecondaryExperiencePermille = 280;
constexpr int kPotentialRevealGap = 5;
constexpr int kSupervisorSwitchLoss = 100;   // 监督换项目：团队级扣 10%
// DEC-STAFF-012：监督统筹占用本周 30% 可用执行产能，剩余 700‰ 可参与本项目工作项。
constexpr int kSupervisorExecutionRetentionPermille = 700;
constexpr int kQualityApproach = 300;        // 质量评级向本周样本靠拢 30%
constexpr int kCarryOverPermille = 600;      // 质量传递上限：依赖质量的 60%
constexpr int kCarryOverOffset = 40;         // 质量传递上限：+40
// S_eff 主辅权重（DEC-STAFF-011）[M7_TEMP]：有辅能力时主 80% / 辅 20%；
// 无辅能力时主 85% / 其余维度均值 15%，保持"专业为主、通识为辅"的方向不变。
constexpr int kPrimaryWeightPermille = 800;
constexpr int kSecondaryWeightPermille = 200;
constexpr int kNoSecondaryPrimaryPermille = 850;
// 综合 S 的梯队结构（DEC-STAFF-011）：Top3 60%、第 4–5 维 24%、最弱 2 维 16%。
constexpr int kSTop3Permille = 600;
constexpr int kSMiddlePermille = 240;
constexpr int kSTailPermille = 160;
// 转职监督 S 门槛 [M7_TEMP]，设计基线给定候选 60。
constexpr int kSupervisorTransferS = 60;

int clamp(int value, int low, int high) { return std::max(low, std::min(high, value)); }

std::uint64_t splitmix64(std::uint64_t value) {
    value += 0x9E3779B97F4A7C15ULL;
    value = (value ^ (value >> 30U)) * 0xBF58476D1CE4E5B9ULL;
    value = (value ^ (value >> 27U)) * 0x94D049BB133111EBULL;
    return value ^ (value >> 31U);
}

int ability_value(const Staff& staff, const std::string& ability) {
    const int index = ability_index(ability);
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
        {"animator", "original_art"},
        {"production_manager", "coordination"},
        {"postproduction", "photography"},
        // DEC-STAFF-006 八职业（招聘候选的身份标签），能力键按 DEC-STAFF-011 七维。
        {"作画", "original_art"},
        {"演出", "direction"},
        {"脚本", "planning"},
        {"摄影", "photography"},
        {"监督", "direction"},
        {"音乐", "sound"},
        {"声优", "sound"},
        {"美术", "original_art"},
        // 历史员工卡里仍可能出现"后期"这个非八职业标签，保留为摄影主专业。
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

namespace {

// 主辅组合的有效能力：有辅能力时 80/20；无辅能力时 85/15（15% 为其余维度均值，
// 不含主能力本身，避免把主能力重复计两次）。
int effective_ability_centi_impl(const Staff& staff, const std::string& primary, const std::string& secondary) {
    const int primary_index = ability_index(primary);
    if (primary_index < 0) return 0;
    const int primary_value = staff.abilities[static_cast<std::size_t>(primary_index)] * 100;
    const int secondary_index = ability_index(secondary);
    if (secondary_index >= 0 && secondary_index != primary_index) {
        const int secondary_value = staff.abilities[static_cast<std::size_t>(secondary_index)] * 100;
        return (kPrimaryWeightPermille * primary_value + kSecondaryWeightPermille * secondary_value) / 1000;
    }
    int other_sum = 0;
    int other_count = 0;
    for (int i = 0; i < kAbilityCount; ++i) {
        if (i == primary_index) continue;
        other_sum += staff.abilities[static_cast<std::size_t>(i)];
        ++other_count;
    }
    const int other_mean = other_count == 0 ? 0 : other_sum / other_count;
    return (kNoSecondaryPrimaryPermille * primary_value +
            (1000 - kNoSecondaryPrimaryPermille) * other_mean * 100) / 1000;
}

}  // namespace

// 工序有效能力 → 产能倍率。曲线沿用 DEC-STAFF-008 的产能映射（60 分 = 1000‰，
// 30 分 = 650‰，100 分 = 1300‰）；配方的能力组合改为七维主辅。
// 招聘仍会产出低能力候选，S_eff 可低于 30，这里线性外推，越界收口仍登记在 #55。
int capacity_permille(const Staff& staff, const std::string& primary, const std::string& secondary) {
    const int effective = effective_ability_centi_impl(staff, primary, secondary) / 100;
    if (effective <= 60) return 650 + (effective - 30) * 350 / 30;
    return 1000 + (effective - 60) * 300 / 40;
}

int points_from_capacity(int capacity_permille_value) {
    return capacity_permille_value * kPointsPerStaffWeek / 1000;
}

int experience_for_participation(bool primary) {
    return kWeeklyExperience * (primary ? kPrimaryExperiencePermille : kAssistExperiencePermille) / 1000;
}

int experience_for_secondary(int primary_gain) {
    return std::max(0, primary_gain) * kSecondaryExperiencePermille / 1000;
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

// 质量样本：主辅组合的有效能力（0..100）+ 专业适配 ±4 + 独立随机 ±5，截顶到 105。
// 与投入点数无关——同一份工作量，不同的人、不同的周得到不同质量。
// 疲劳/士气的确定性后果（DEC-STAFF-011）：
// 黄灯疲劳降速 10%，红灯疲劳降速到 0（正常流程下红灯已被休养过滤，这里兜底）；
// 质量样本按疲劳与士气加减，低士气明显伤质量，高士气小幅加成。
int condition_capacity_permille(const Staff& staff) {
    if (staff.fatigue >= kFatigueRed) return 0;
    if (staff.fatigue >= kFatigueYellow) return 900;
    return 1000;
}

int condition_quality_delta(const Staff& staff) {
    int delta = 0;
    if (staff.fatigue >= kFatigueRed) delta -= 6;
    else if (staff.fatigue >= kFatigueYellow) delta -= 3;
    if (staff.morale <= 30) delta -= 5;
    else if (staff.morale >= 80) delta += 2;
    return delta;
}

int quality_sample(const Staff& staff, const std::string& primary, const std::string& secondary,
                   std::uint32_t seed, int week, std::uint32_t purpose, int dimension) {
    // DEC-STAFF-011：主能力决定基线，辅能力按 20% 参与；专业适配只看职业主专业是否压中主能力。
    const int base = effective_ability_centi_impl(staff, primary, secondary) / 100;
    const int fit = staff_specialty(staff) == primary ? 4 : -4;
    const std::uint32_t jitter =
        draw_below(seed, week, Stream::quality, purpose, static_cast<std::uint32_t>(dimension + 1), 11);
    return clamp(base + fit + static_cast<int>(jitter) - 5, 0, kQualityMax);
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
        candidate.key = item.key;
        candidate.ability = item.ability;
        candidate.secondary_ability = item.secondary_ability;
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

std::vector<ItemAssignment> allocate(const Project& work, const std::vector<const Staff*>& staff, int team_permille) {
    std::vector<ItemAssignment> assignments;
    std::vector<ItemCandidate> candidates = order_candidates(work);
    if (candidates.empty()) return assignments;

    std::vector<const Staff*> ordered = staff;
    std::sort(ordered.begin(), ordered.end(), [](const Staff* a, const Staff* b) { return a->id < b->id; });

    // 分配期按"未被占用的剩余量"顺序扣减，避免同一周多人重复承诺同一段工作量。
    std::map<std::string, int> remaining;
    for (const auto& candidate : candidates) remaining[candidate.item_id] = candidate.remaining;

    for (const Staff* member : ordered) {
        // 保留既有周预算与稳定顺序；每项投入再受该工序 S_eff 周产能上限约束。
        // DEC-STAFF-011：周预算按员工主专业的主辅组合计算，工作项侧按该工作项主辅组合单独封顶。
        const std::string specialty = staff_specialty(*member);
        int budget = points_from_capacity(capacity_permille(*member, specialty));
        budget = budget * team_permille / 1000;
        if (work.supervisor_staff_id && *work.supervisor_staff_id == member->id) {
            budget = budget * kSupervisorExecutionRetentionPermille / 1000;
        }
        // DEC-STAFF-010：八特性只折算本周预算，不突破工序能力上限（weekly_cap）。
        // 监督兼任减免与团队系数先算完再乘特性，避免把折算成整数误差。
        budget = budget * talent_effects::capacity_permille(member->talent_type) / 1000;
        // DEC-STAFF-011：疲劳黄灯再降 10%；红灯由结算过滤，这里兜底为 0。
        budget = budget * condition_capacity_permille(*member) / 1000;
        for (const auto& candidate : candidates) {
            if (budget <= 0) break;
            const int available = remaining[candidate.item_id];
            if (available <= 0) continue;
            const int weekly_cap = points_from_capacity(
                capacity_permille(*member, candidate.ability, candidate.secondary_ability));
            const int committed = std::min({budget, available, weekly_cap});
            if (committed <= 0) continue;
            // 职业资格只折算产出，不折算投入：协力花同样的时间，只交付 80% 的点数。
            const int fit_permille = profession_map::capacity_permille(candidate.key, member->role, candidate.ability);
            const int take = committed * fit_permille / 1000;
            if (take <= 0) continue;
            assignments.push_back(ItemAssignment{work.id, candidate.item_id, candidate.episode_id, candidate.stage_key,
                                                 member->id, candidate.ability, candidate.secondary_ability, take,
                                                 committed});
            remaining[candidate.item_id] -= take;
            budget -= committed;
        }
    }
    return assignments;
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
            // 公共层没有阶段顺序，用主能力推断质量展示维度（DEC-STAFF-011 七维）。
            if (ability == "planning") set("story", 1000);
            else if (ability == "direction") set("direction", 1000);
            else if (ability == "original_art") set("drawing", 1000);
            else if (ability == "animation") set("animation", 1000);
            else if (ability == "coordination") set("direction", 1000);
            else if (ability == "photography") set("art", 1000);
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

void adjust_quality(Project& work, const std::string& stage_key, int delta) {
    const auto adjust_item = [delta](WorkItem& item) {
        for (auto& value : item.quality.dims) value = clamp(value + delta, 0, kQualityMax);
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

bool apply_project_effect(Project& work, const std::string& target, const std::string& stage_key, int value) {
    if (!stage_key.empty() && stage_index(stage_key) < 0) return false;
    if (target == "quality") {
        if (value < -kQualityMax || value > kQualityMax) return false;
        adjust_quality(work, stage_key, value);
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
                                  const talent_effects::Context& talent_ctx,
                                  int handover_relief_permille) {
    ProductionResult result;
    int effective = points;
    if (hands_over) {
        // DEC-STAFF-010：监督/接手人的团队特性减免磨合，但至少保留一半原始损失。
        const int relief = std::min(std::max(handover_relief_permille, 0), 500);
        const int loss_permille = kHandoverLossPermille * (1000 - relief) / 1000;
        effective = points * (1000 - loss_permille) / 1000;
    }
    const int gain = std::min(std::max(effective, 0), item.remaining());
    if (gain <= 0) return result;

    item.work_done += gain;
    // 贡献账本：Q_base 需要"谁做的、什么水准、做了多少点"。
    // Q_inhouse 只统计职业对口的主责核心员工；非对口核心员工、临时员工与外部供应商
    // 统一进 external 桶，走 Q_ext_cap 木桶：能推进度，但拉不动主责质量上限。
    const int ability_centi = effective_ability_centi(staff, item.ability, item.secondary_ability);
    if (staff.employment == "temporary" || !profession_map::is_primary(item.key, staff.role, item.ability)) {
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

    // DEC-STAFF-010：特性质量增量与下限作用在样本上，不改投入点数与随机坐标。
    const int sample_raw = quality_sample(staff, item.ability, item.secondary_ability, seed, week, purpose, dim)
                           + talent_effects::quality_delta(staff.talent_type, talent_ctx, staff.role)
                           + condition_quality_delta(staff);
    const int sample = clamp(std::max(sample_raw, talent_effects::quality_floor(staff.talent_type)),
                             0, kQualityMax);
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
            const int cap = dep->quality.dims[static_cast<std::size_t>(i)] * kCarryOverPermille / 1000 + kCarryOverOffset;
            caps[static_cast<std::size_t>(i)] = std::min(caps[static_cast<std::size_t>(i)], std::min(cap, kQualityMax));
        }
    }
    return caps;
}

int supervisor_switch_penalty(int points) { return points * kSupervisorSwitchLoss / 1000; }

int team_capacity_permille(bool supervisor_switched_in) {
    return supervisor_switched_in ? 1000 - kSupervisorSwitchLoss : 1000;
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

int supervisor_ability_centi(const Staff& staff) { return composite_s_centi(staff); }

int effective_ability_centi(const Staff& staff, const std::string& primary, const std::string& secondary) {
    return effective_ability_centi_impl(staff, primary, secondary);
}

// 综合 S：七维降序后按 60/24/16 三梯队加权，梯队内等权。
// 取整用四舍五入到百分之一分，避免 0.01 的截断误差在阈值边界上变成"差一点不合格"。
int composite_s_centi(const Staff& staff) {
    std::array<int, kAbilityCount> sorted = staff.abilities;
    std::sort(sorted.begin(), sorted.end(), std::greater<int>());
    const auto tier_sum = [&sorted](int begin, int end) {
        int sum = 0;
        for (int i = begin; i < end; ++i) sum += sorted[static_cast<std::size_t>(i)];
        return sum;
    };
    // 千分比内部计算：梯队均值 × 梯队权重，最后统一回到百分之一分。
    const std::int64_t top3 = static_cast<std::int64_t>(tier_sum(0, 3)) * kSTop3Permille / 3;
    const std::int64_t middle = static_cast<std::int64_t>(tier_sum(3, 5)) * kSMiddlePermille / 2;
    const std::int64_t tail = static_cast<std::int64_t>(tier_sum(5, 7)) * kSTailPermille / 2;
    const std::int64_t total = (top3 + middle + tail) * 100 / 1000;   // 0..10000 的百分之一分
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

// 监督准入矩阵（千分比自 S）：[M7_TEMP] 候选值，M7 标定只改这张表。
// 设计基线只冻结"小规模短篇有低门槛、小规模 OVA 无 S 门槛"，具体数值待标定。
int supervisor_threshold_centi(ProjectType type, int size) {
    static constexpr int kMatrix[4][3] = {
        // 小   中   大
        {25, 40, 50},   // 短篇
        {0, 45, 55},    // OVA
        {45, 55, 65},   // TV
        {50, 62, 72},   // 剧场版
    };
    const int row = std::clamp(static_cast<int>(type), 0, 3);
    const int column = std::clamp(size, 0, 2);
    return kMatrix[row][column] * 100;
}

int supervisor_transfer_threshold_centi() { return kSupervisorTransferS * 100; }

bool is_supervisor_role(const std::string& role) {
    return role == "监督" || role == "director" || role == "animation_director" || role == "production_manager";
}

bool has_supervisor_channel(const Staff& staff) {
    if (is_supervisor_role(staff.role)) return true;
    // 演出可不转职监督短篇/OVA（项目类型另由 can_supervise_project 校验）。
    if (staff.role == "演出") return true;
    // 其余六职业：达到转职 S 门槛即视为已完成转职（runtime 在分配时落职业变更）。
    return composite_s_centi(staff) >= supervisor_transfer_threshold_centi();
}

bool can_supervise_project(const Staff& staff, ProjectType type, int size) {
    if (!has_supervisor_channel(staff)) return false;
    // 监督职业仍须过矩阵；演出通道只覆盖短篇/OVA。
    if (!is_supervisor_role(staff.role) && staff.role == "演出" &&
        type != ProjectType::short_film && type != ProjectType::ova) {
        return false;
    }
    return composite_s_centi(staff) >= supervisor_threshold_centi(type, size);
}

bool can_supervise(const Staff& staff, bool appointed) {
    // 兼容入口：不知道具体项目时按"是否有监督职业通道"判断。
    // 项目级准入必须使用 can_supervise_project；appointed 仅表示已在任，不参与判断。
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

int item_quality_milli(const WorkItem& item, std::int64_t supervisor_milli) {
    const std::int64_t total = static_cast<std::int64_t>(item.in_house_points) + item.external_points;
    if (total <= 0) return 0;

    // Q_base：社内贡献用 S_eff、外包贡献用 Supplier.quality，按实际有效点数加权
    const std::int64_t in_house_milli_sum = item.in_house_ability_centi_sum * 10;
    const std::int64_t base_sum = in_house_milli_sum + item.external_quality_milli_sum;
    const std::int64_t q_base = base_sum / total;

    // Q_sup：监督修型，只向上抬 35%，且不得超过监督自身水准
    const std::int64_t q_sup = q_base + 35 * std::max<std::int64_t>(0, supervisor_milli - q_base) / 100;

    // Q_cap：主责团队质量上限（整数分 half-up 后再 +8）
    // DEC-QUALITY-002：没有社内核心产出时，用 Q_base 代替 Q_inhouse 代入上限公式
    const std::int64_t q_inhouse =
        item.in_house_points > 0 ? in_house_milli_sum / item.in_house_points : q_base;
    const std::int64_t cap_inner = 60 * std::max(q_inhouse, supervisor_milli) + 40 * q_inhouse + 50000;
    const std::int64_t q_cap =
        std::min<std::int64_t>(100000, 1000 * (cap_inner / 100000) + 8000);

    std::int64_t q_item = std::min(q_sup, q_cap);

    // Q_ext_cap：存在外包时再压一层木桶——最低供应商质量 + 监督抬升 + 外包占比折扣
    if (item.external_points > 0 && item.external_min_quality > 0) {
        const std::int64_t ext_min = static_cast<std::int64_t>(item.external_min_quality) * 1000;
        const std::int64_t r_ext_bp = 10000 * item.external_points / total;
        const std::int64_t ext_cap =
            ext_min + 25 * std::max<std::int64_t>(0, supervisor_milli - ext_min) / 100 +
            (10000 - r_ext_bp) * 12000 / 10000;
        q_item = std::min(q_item, ext_cap);
    }
    return static_cast<int>(std::clamp<std::int64_t>(q_item, 0, 100000));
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
        const std::int64_t q_milli = item_quality_milli(item, s_sup_milli);
        weighted += weight * q_milli;
        weight_sum += weight;
        if (!item.core_aesthetic) return;
        bonus_weight += weight;
        // bonus_milli = floor(5 × max(0, min(S_sup, Q_item) − 70) / 30)，上限 5 分（5000 milli）
        if (s_sup_milli > 70000 && q_milli > 70000) {
            const std::int64_t limit = std::min(s_sup_milli, q_milli);
            bonus_num += static_cast<std::int64_t>(weight) * (5 * (limit - 70000) / 30);
        }
    };
    for (const auto& item : work.common.items) accumulate(item);
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) accumulate(item);
        }
    }
    if (weight_sum <= 0) return 0;
    // 基础分按层合成：公共层（Σcommon）与单集层（每集 Σepisode）各自归一后加权。
    // 不能直接 weighted/1000——单集权重是"每集 800‰"，直接相加会随集数放大。
    std::int64_t common_weighted = 0;
    std::int64_t common_weight = 0;
    std::int64_t episode_weighted = 0;
    std::int64_t episode_weight = 0;
    const auto accumulate_layer = [&](const WorkItem& item, bool common) {
        const int weight = std::max(item.quality_weight_permille, 0);
        if (weight == 0) return;
        const std::int64_t q_milli = item_quality_milli(item, s_sup_milli);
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
