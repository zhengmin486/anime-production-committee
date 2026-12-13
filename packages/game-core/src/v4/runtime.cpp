#include "apc/v4/runtime.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdint>
#include <initializer_list>
#include <limits>
#include <map>
#include <numeric>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#if defined(_MSC_VER)
#include <intrin.h>
#endif

#include "apc/v4/blueprint.hpp"
#include "apc/v4/event.hpp"
#include "apc/v4/kernel.hpp"

// 伙伴名册由 scripts/build-partner-catalog.mjs 从 content/partners/*.json 生成，
// 定义在 partner_catalog_generated.cpp，故此处按外部符号声明（不能放进匿名命名空间）。
namespace apc::v4::partner {
const char* embedded_partners();
}  // namespace apc::v4::partner

// 供应商目录同理，来自 content/vendors/*.json（issue #13 内容接入）。
namespace apc::v4::vendor {
const char* embedded_vendors();
}  // namespace apc::v4::vendor

namespace apc::v4::projectcard {
const char* embedded_project_cards();
}  // namespace apc::v4::projectcard

// 人物卡目录来自 content/staff/*.json（议题 #234 / 裁决一）：构建期只打包 contract_injection_ready 的卡，
// 运行期解析为内容候选白名单。
namespace apc::v4::staff {
const char* embedded_staff_cards();
}  // namespace apc::v4::staff

namespace apc::v4 {
namespace {

using Json = nlohmann::json;

// MSVC 不支持 __int128 扩展（C4235）：64x64→128 乘除在 MSVC 上用 _umul128/_udiv128
// 内建实现，其余平台用 unsigned __int128，商与余数语义完全一致。
// 调用方约束：a、b、d 均为非负，a*b 的最高 64 位小于 d——Vendor 周交付份额计算
// （weight * room，room ≤ item->remaining() 的 int 上界）天然满足。
#if defined(_MSC_VER)
std::int64_t mul_divmod(std::int64_t a, std::int64_t b, std::int64_t d, std::int64_t* rem) {
    std::uint64_t hi = 0;
    const std::uint64_t lo =
        _umul128(static_cast<std::uint64_t>(a), static_cast<std::uint64_t>(b), &hi);
    std::uint64_t r = 0;
    const std::uint64_t q = _udiv128(hi, lo, static_cast<std::uint64_t>(d), &r);
    *rem = static_cast<std::int64_t>(r);
    return static_cast<std::int64_t>(q);
}
#else
std::int64_t mul_divmod(std::int64_t a, std::int64_t b, std::int64_t d, std::int64_t* rem) {
    const unsigned __int128 product =
        static_cast<unsigned __int128>(a) * static_cast<unsigned __int128>(b);
    *rem = static_cast<std::int64_t>(product % static_cast<unsigned __int128>(d));
    return static_cast<std::int64_t>(product / static_cast<unsigned __int128>(d));
}
#endif

constexpr int kMoraleWorkPenalty = 2;
constexpr int kMoraleRestGain = 1;
constexpr int kFatigueWorkGain = 8;
constexpr int kFatigueRestLoss = 4;
// 开局四人的潜力由内容卡逐维给定，不再统一按能力 +15 推算（2026-12-06 定制名册）。
constexpr int kQualityFactorMax = 1040;  // v0.5：质量均值 105 → 1040‰

// #147：WorkPlan.overtime 周结算消费 [PLACEHOLDER]（数值待 #59 标定）：
// 产能：团队周产能 ×(1000+kOvertimeBoostPermille)/1000；
// 费用：本周该作品制作费的 kOvertimeCostPermille‰ 加收补贴；
// 疲劳/士气：产出员工的额外疲劳/士气惩罚。
constexpr int kOvertimeBoostPermille = 300;
constexpr int kOvertimeCostPermille = 500;
constexpr int kOvertimeFatigueGain = 6;
constexpr int kOvertimeMoralePenalty = 4;

// DECISION_LOG 828 / DEC-TIME-003：红灯后 W+1..W+K 强制休养，本周仍正常出活与发薪。
// 2026-12-04 zm 裁决（#63）：周末疲劳结算后 F_end >= 90 即触发**连续 2 周**强制休养，
// 看最终疲劳值，不额外限定"只有加班周才可能触发"；红灯是状态反馈，不另造疲劳状态机。
constexpr int kRedLightFatigueThreshold = 90;   // [M7_TEMP] 疲劳达到该值即红灯
constexpr int kForcedRestWeeks = 2;             // [M7_TEMP] 连续休养周数（裁决基线 2）
constexpr int kForcedRestFatigueLoss = 25;      // [M7_TEMP] 休养周疲劳恢复高于普通闲置
constexpr int kMaxForcedRestWeeks = kForcedRestWeeks;

int forced_rest_weeks_for_fatigue(int fatigue, int threshold = kRedLightFatigueThreshold) {
    if (fatigue < threshold) return 0;
    return kForcedRestWeeks;
}

// 设计基线 §10.3 / §12：专项打磨的额外工时费用按本周制作费千分比计提（与加班同一口径），
// 数值待 M7 模拟器标定。疲劳与士气沿用"本周有产出"的既有结算，不另造一套惩罚。
constexpr int kPolishCostPermille = 300;  // [M7_TEMP]

// ---- M7 V1 六项设施（DEC-FACILITY-001/002，成本/维护 [M7_TEMP]）----
// 六类设施类型与成本/周维护费（元），顺序一一对应。效果在 kernel/结算侧按 type 定向注入。
constexpr const char* kFacilityTypes[6] = {
    "rest_corner", "animation_studio", "reference_library",
    "inhouse_photography", "planning_room", "screening_room"
};
constexpr std::int64_t kFacilityBuildCost[6] = {15000000, 30000000, 25000000, 35000000, 40000000, 50000000};
constexpr std::int64_t kFacilityWeeklyMaintenance[6] = {1200000, 2000000, 1800000, 2500000, 2800000, 3000000};
constexpr int kFacilityBuildWeeks = 2;           // [M7_TEMP] 建设期（当前只记账，效果在建成周生效）
constexpr int kFacilityUpgradeCostPermille = 2000; // [M7_TEMP] 升级费 = 建设成本 ×2.0
constexpr int kFacilityUpgradeMaintenancePermille = 1800; // [M7_TEMP] 升级后维护 ×1.8
constexpr int kFacilityMaxLevel = 2;

// 办公场地扩容：target_tier 1=中型/4槽、2=大型/6槽；搬迁费与每周租金增量 [M7_TEMP]。
constexpr std::int64_t kOfficeMoveCost[3] = {0, 25000000, 60000000};
constexpr std::int64_t kOfficeRentDelta[3] = {0, 800000, 2000000};
constexpr int kOfficeSlots[3] = {2, 4, 6};

int facility_type_index(const std::string& type) {
    for (int i = 0; i < 6; ++i) if (kFacilityTypes[i] == type) return i;
    return -1;
}

// ---- M7 V1 设施效果派生（DEC-FACILITY-002，全部 [M7_TEMP]）----
// 每次 advance_week 从 company.facilities 读当前状态算一次，按作用对象注入结算；
// 缺省或旧档无 facilities 时返回全 0，行为与接入前逐位一致。
// Lv.2 效果强度按升级倍率提高（与维护费 1.8× 一致的口径），标 [M7_TEMP]。
constexpr int kFacilityEffectUpgradePermille = 1800;

int facility_level_multiplier(int level) {
    return level >= 2 ? kFacilityEffectUpgradePermille : 1000;
}

int facility_level(const GameState& state, const std::string& type) {
    for (const auto& f : state.company.facilities) {
        if (f.type == type) return f.level;
    }
    return 0;
}

kernel::FacilityEffects compute_facility_effects(const GameState& state) {
    kernel::FacilityEffects fx;
    if (const int level = facility_level(state, "rest_corner"); level > 0) {
        const int mul = facility_level_multiplier(level);
        fx.fatigue_recovery_delta = 2 * mul / 1000;
        fx.red_light_threshold_delta = 5 * mul / 1000;
    }
    if (const int level = facility_level(state, "animation_studio"); level > 0) {
        // 规模适用范围≥8 名核心员工（DEC-FACILITY-002 口径），未达规模时该设施产能效果不生效。
        int core_count = 0;
        for (const auto& member : state.staff) {
            if (member.employment == "core") ++core_count;
        }
        if (core_count >= 8) fx.drawing_capacity_permille = 100 * facility_level_multiplier(level) / 1000;
    }
    if (const int level = facility_level(state, "reference_library"); level > 0) {
        fx.script_sample_floor_delta = 3 * facility_level_multiplier(level) / 1000;
    }
    if (const int level = facility_level(state, "inhouse_photography"); level > 0) {
        fx.photography_capacity_permille = 100 * facility_level_multiplier(level) / 1000;
    }
    if (const int level = facility_level(state, "screening_room"); level > 0) {
        // 声音返修：把修复系数从 80‰ 提到 120‰（+40‰），Lv.2 按倍率放大。
        fx.sound_polish_permille = 40 * facility_level_multiplier(level) / 1000;
    }
    return fx;
}

// 六设施周维护费合计（DEC-FACILITY-002）：Lv.2 按维护倍率上调。
std::int64_t facility_weekly_maintenance(const GameState& state) {
    std::int64_t total = 0;
    for (const auto& f : state.company.facilities) {
        const int idx = facility_type_index(f.type);
        if (idx < 0) continue;
        total += kFacilityWeeklyMaintenance[idx] * facility_level_multiplier(f.level) / 1000;
    }
    return total;
}

// planning_room：企划强留名额 +1、原创筹备消耗 −20‰（[M7_TEMP]），作用于市场层。
int planning_keep_bonus(const GameState& state) {
    const int level = facility_level(state, "planning_room");
    return level > 0 ? level : 0;
}

// DEC-COMM-001/002、DEC-BD-001：六个常规商业窗口。
// BD/DVD 公司所得固定为毛收入 50%；其余窗口按委员会成员渠道或外部代理开放。
constexpr const char* kWindowBd = "bd_dvd";
constexpr const char* kCommercialWindows[6] = {"domestic_streaming", "overseas", "merchandise", "music", "tv", "bd_dvd"};
constexpr int kAgencyFeeNormalPermille = 450;
constexpr int kAgencyFeeHighPermille = 400;
constexpr int kAgencyFeeCorePermille = 350;
constexpr std::int64_t kTvServiceFeeTotal = 600000;
// [PLACEHOLDER] 原创草稿基础声望门槛与按 scale 推导的预算/工期。
constexpr int kDraftMinReputation = 120;
std::int64_t draft_budget(const std::string& scale) {
    if (scale == "ova") return 600000;
    if (scale == "short") return 900000;
    if (scale == "movie") return 3000000;
    return 1200000;   // tv（默认）
}
int draft_weeks(const std::string& scale) {
    if (scale == "ova") return 12;
    if (scale == "short") return 20;
    if (scale == "movie") return 32;
    return 26;        // tv（默认）
}
// 电视台委员会成员默认强力播出 125%；外部代理普通播出 115%；购买黄金档 130%。
constexpr int kTvMultiplierMember = 1250;
constexpr int kTvMultiplierAgency = 1150;
constexpr int kTvMultiplierPurchased = 1300;

// DA §7.5 冻结的 15 个账本类目。流入类增现金，其余类目减现金；
// #227 F-1 裁决后 `contract_refund` 归入流出（退款是还给合作方的现金）。
// 未列出的类目（含 financing_in / loan_repayment / loan_interest 等未来机制）一律由 INV-17 拒绝。
const std::set<std::string> kLedgerCategories{
    "contract_received", "contract_refund", "commercial_share_received", "success_reward_received",
    "investment_paid", "salary", "operations", "production", "temporary",
    "outsourcing", "events", "extension", "penalty", "development", "distribution"};
const std::set<std::string> kInflowCategories{
    "contract_received", "commercial_share_received", "success_reward_received"};

bool tv_boost_window(const std::string& window) {
    return window == "domestic_streaming" || window == "merchandise" || window == "music" || window == kWindowBd;
}

bool commercial_integer(const Json& value, std::int64_t low, std::int64_t high = std::numeric_limits<std::int64_t>::max()) {
    if (!value.is_number_integer()) return false;
    if (value.is_number_unsigned()) {
        const auto number = value.get<std::uint64_t>();
        return number <= static_cast<std::uint64_t>(high) && static_cast<std::int64_t>(number) >= low;
    }
    const auto number = value.get<std::int64_t>();
    return number >= low && number <= high;
}

int default_channel_overhead_bps(const std::string& window) {
    if (window == "domestic_streaming" || window == "music") return 1500;
    if (window == "overseas") return 2500;
    if (window == "merchandise") return 2000;
    return 0;
}

Json default_channel_overhead() {
    Json overhead = Json::object();
    for (const char* window : kCommercialWindows) overhead[window] = default_channel_overhead_bps(window);
    return overhead;
}

bool valid_commercial_offer_inputs(const Json& offer) {
    if (!offer.is_object()) return false;
    const bool has_fixed = offer.contains("fixed_prelaunch_cost");
    const bool has_overhead = offer.contains("channel_overhead_bps");
    if (has_fixed != has_overhead) return false;
    if (!has_fixed) return true;
    if (!commercial_integer(offer.at("fixed_prelaunch_cost"), 0)) return false;
    const auto& overhead = offer.at("channel_overhead_bps");
    if (!overhead.is_object() || overhead.size() != 6) return false;
    for (const char* window : kCommercialWindows) {
        if (!overhead.contains(window) || !commercial_integer(overhead.at(window), 0, 10000)) return false;
    }
    return overhead.at("tv").get<std::int64_t>() == 0 && overhead.at("bd_dvd").get<std::int64_t>() == 0;
}

Json freeze_commercial_offer_inputs(const Json& source, std::int64_t budget) {
    Json offer = source;
    if (!offer.contains("fixed_prelaunch_cost")) {
        offer["fixed_prelaunch_cost"] = budget / 10;
    }
    Json overhead = default_channel_overhead();
    if (offer.contains("channel_overhead_bps")) {
        for (const char* window : kCommercialWindows) overhead[window] = offer.at("channel_overhead_bps").at(window);
    }
    offer["channel_overhead_bps"] = std::move(overhead);
    return offer;
}

Json error_body(const char* code, const std::string& message) { return Json{{"error", {{"code", code}, {"message", message}}}}; }

std::string encode(const Json& value) { return value.dump(); }

int clamp_int(int value, int low, int high) { return std::max(low, std::min(high, value)); }

bool one_of_text(const std::string& value, std::initializer_list<const char*> allowed) {
    for (const char* candidate : allowed) {
        if (value == candidate) return true;
    }
    return false;
}

constexpr const char* kProfessions[8] = {"作画", "演出", "脚本", "摄影", "监督", "音乐", "声优", "美术"};

// 程序化候选的姓名库，与 scripts/lib/recruit-oracle.mjs 的 STAFF_SURNAMES / STAFF_GIVEN_NAMES 一一对应。
// 姓名只用于显示：取独立子坐标 k=10（姓）与 k=13（名），不与能力/潜力的 k=0..12、15 抢位。
constexpr const char* kStaffSurnames[32] = {
    "林", "陈", "许", "周", "沈", "苏", "陆", "顾", "江", "叶", "程", "秦", "唐", "宋", "温", "白",
    "夏", "洛", "云", "韩", "楚", "谢", "裴", "季", "姜", "梁", "杜", "卢", "薛", "严", "段", "柯",
};
constexpr const char* kStaffGivenNames[40] = {
    "清和", "望舒", "星野", "春树", "夏目", "秋澄", "冬司", "千寻", "结月", "铃音", "澪", "莲",
    "椿", "杏", "柚", "凪", "悠真", "直树", "和彦", "修司", "明坂", "惠子", "美咲", "纱织",
    "千夏", "奈绪", "里奈", "菜穗", "由纪", "智也", "健太", "翔太", "莲司", "昴", "凉介", "瞬",
    "海斗", "阳菜", "结衣", "凛",
};

bool is_profession(const std::string& role) {
    for (const char* profession : kProfessions) {
        if (role == profession) return true;
    }
    return false;
}

// 前向声明：validate() 在辅助函数定义之前使用。
const Json* find_partner(const GameState& state, const std::string& partner_id);
int reputation_tier(std::int64_t reputation);

std::uint64_t fnv1a64(const std::string& text) {
    std::uint64_t hash = 1469598103934665603ULL;
    for (const unsigned char ch : text) {
        hash ^= ch;
        hash *= 1099511628211ULL;
    }
    return hash;
}

std::string hex64(std::uint64_t value) {
    static const char* digits = "0123456789abcdef";
    std::string out(16, '0');
    for (int i = 15; i >= 0; --i) {
        out[static_cast<std::size_t>(i)] = digits[value & 0xFULL];
        value >>= 4U;
    }
    return out;
}

void walk_items(const Project& work, const std::function<void(const WorkItem&)>& fn) {
    for (const auto& item : work.common.items) fn(item);
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) fn(item);
        }
    }
}

// 依赖环检测：Kahn
bool has_cycle(const Project& work) {
    std::map<std::string, std::vector<std::string>> deps;
    std::map<std::string, int> indegree;
    walk_items(work, [&deps, &indegree](const WorkItem& item) {
        deps[item.id] = item.deps;
        indegree.emplace(item.id, static_cast<int>(item.deps.size()));
    });
    std::vector<std::string> queue;
    for (const auto& [id, degree] : indegree) {
        if (degree == 0) queue.push_back(id);
    }
    std::size_t visited = 0;
    while (!queue.empty()) {
        const std::string current = queue.back();
        queue.pop_back();
        ++visited;
        for (auto& [id, list] : deps) {
            if (std::find(list.begin(), list.end(), current) == list.end()) continue;
            if (--indegree[id] == 0) queue.push_back(id);
        }
    }
    return visited != indegree.size();
}

// 蓝图旧能力键兼容：按工序 key 还原摄影/声音/统筹的语义，不直接把旧 postproduction 一刀切。
std::string migrate_blueprint_ability(const std::string& key, const std::string& ability) {
    if (ability == "drawing") return "original_art";
    if (ability == "management") return "coordination";
    if (ability == "postproduction") {
        if (key == "op_ed") return "direction";
        if (key == "music" || key == "dubbing" || key == "sound_mix"
            || key == "sound_control" || key == "sound_delivery") return "sound";
        if (key == "delivery_master") return "coordination";
        return "photography";
    }
    if (ability == "direction" && key == "editing") return "photography";
    return ability;
}


// M0 §14.20：新蓝图必须显式声明主辅能力与 polish 字段；缺字段或类型错误直接拒绝。
bool apply_blueprint_pair(const Json& raw, const std::string& where, WorkItem& item, std::string& error) {
    if (!raw.contains("secondary_ability")) {
        error = where + " 缺少 secondary_ability";
        return false;
    }
    const Json& secondary = raw.at("secondary_ability");
    if (!secondary.is_null() && !secondary.is_string()) {
        error = where + " secondary_ability 必须是七维字符串或 null";
        return false;
    }
    if (secondary.is_string()) {
        const std::string name = secondary.get<std::string>();
        if (ability_index(name) < 0 || name == item.ability) {
            error = where + " secondary_ability 非法";
            return false;
        }
        item.secondary_ability = name;
    }
    for (const char* key : {"polish_work_done", "polish_weeks"}) {
        if (!raw.contains(key) || !raw.at(key).is_number_integer() || raw.at(key).get<int>() < 0) {
            error = where + " " + key + " 必须是非负整数";
            return false;
        }
    }
    item.polish_work_done = raw.at("polish_work_done").get<int>();
    item.polish_weeks = raw.at("polish_weeks").get<int>();
    return true;
}

// 把蓝图实例化为项目
bool instantiate(const Json& blueprint, const std::string& work_id, int opened_week, int duration_weeks, Project& out,
                 std::string& error) {
    if (!blueprint.is_object()) {
        error = "blueprint 必须是对象";
        return false;
    }
    const int episode_count = blueprint.value("episode_count", 0);
    if (episode_count <= 0) {
        error = "blueprint.episode_count 必须为正";
        return false;
    }
    if (!blueprint.contains("common") || !blueprint.at("common").is_array() || blueprint.at("common").empty()) {
        error = "blueprint.common 必须是非空数组";
        return false;
    }
    if (!blueprint.contains("episode") || !blueprint.at("episode").is_array() || blueprint.at("episode").empty()) {
        error = "blueprint.episode 必须是非空数组";
        return false;
    }

    // INV-02 要求实体 id 全局唯一：工作项 id 必须带项目前缀，
    // 否则两个项目都会出现 "common.series_comp" / "ep01.script"。
    auto map_dep = [&work_id](const std::string& dep, const std::string& episode_prefix) -> std::string {
        const std::string prefix = "common:";
        if (dep.rfind(prefix, 0) == 0) return work_id + ".common." + dep.substr(prefix.size());
        return work_id + "." + episode_prefix + dep;
    };

    out = Project{};
    out.id = work_id;
    out.status = "producing";
    out.mode = "contract";
    out.opened_week = opened_week;
    out.deadline_week = opened_week + std::max(duration_weeks, 1);
    out.common.id = work_id + ".common";
    out.plan = WorkPlan{};

    for (const auto& raw : blueprint.at("common")) {
        WorkItem item;
        item.key = raw.value("key", std::string{});
        if (item.key.empty()) {
            error = "common 项缺少 key";
            return false;
        }
        item.id = work_id + ".common." + item.key;
        item.ability = migrate_blueprint_ability(item.key, raw.value("ability", std::string{}));
        if (!apply_blueprint_pair(raw, "common 项", item, error)) return false;
        item.work_total = raw.value("work_total", 0);
        item.deliver_at = raw.value("deliver_at", 1000);
        item.outsourceable = raw.value("outsourceable", false);
        item.quality_weight_permille = raw.value("quality_weight_permille", 0);
        item.core_aesthetic = raw.value("core_aesthetic", false);
        for (const auto& dep : raw.value("deps", Json::array())) {
            if (dep.is_string()) item.deps.push_back(map_dep(dep.get<std::string>(), std::string{}));
        }
        out.common.items.push_back(std::move(item));
    }

    for (int index = 1; index <= episode_count; ++index) {
        char buffer[8];
        std::snprintf(buffer, sizeof(buffer), "ep%02d", index);
        const std::string prefix = std::string(buffer) + ".";
        Episode episode;
        episode.id = std::string(buffer);
        episode.index = index;
        for (const auto& stage_key : kStages) {
            EpisodeStage stage;
            stage.key = stage_key;
            episode.stages.push_back(std::move(stage));
        }
        for (const auto& raw : blueprint.at("episode")) {
            const std::string stage_key = raw.value("stage", std::string{});
            const int order = stage_index(stage_key);
            if (order < 0) {
                error = "episode 项引用了未知阶段: " + stage_key;
                return false;
            }
            WorkItem item;
            item.key = raw.value("key", std::string{});
            if (item.key.empty()) {
                error = "episode 项缺少 key";
                return false;
            }
            item.id = work_id + "." + prefix + item.key;
            item.ability = migrate_blueprint_ability(item.key, raw.value("ability", std::string{}));
            if (!apply_blueprint_pair(raw, "episode 项", item, error)) return false;
            item.work_total = raw.value("work_total", 0);
            item.deliver_at = raw.value("deliver_at", 1000);
            item.is_gate = raw.value("is_gate", false);
            item.outsourceable = raw.value("outsourceable", false);
            item.quality_weight_permille = raw.value("quality_weight_permille", 0);
            item.core_aesthetic = raw.value("core_aesthetic", false);
            for (const auto& dep : raw.value("deps", Json::array())) {
                if (dep.is_string()) item.deps.push_back(map_dep(dep.get<std::string>(), prefix));
            }
            episode.stages[static_cast<std::size_t>(order)].items.push_back(std::move(item));
        }
        out.episodes.push_back(std::move(episode));
    }
    return true;
}

// 必填字段检查：from_json 的默认值会把"缺字段的坏存档"读成"合法但错误的状态"，
// 所以命令入口先确认结构，再交给反序列化。缺失一律 INVALID_INPUT，不落库、不静默修复。
std::array<int, kAbilityCount> contributor_abilities_from_json(const Json& value);

GameState decode_state(const Json& request) {
    if (!request.contains("state") || !request.at("state").is_object()) {
        throw Json::type_error::create(302, "state 必须是对象", nullptr);
    }
    const Json& state = request.at("state");
    const auto require = [](const Json& object, const char* key, const std::string& where) {
        if (!object.is_object() || !object.contains(key)) {
            throw Json::type_error::create(302, "缺少必填字段 " + where + "." + key, nullptr);
        }
    };
    require(state, "seed", "state");
    if (!state.at("seed").is_number_unsigned() || state.at("seed").get<std::uint64_t>() > 0xffffffffULL) {
        throw Json::type_error::create(302, "state.seed 必须是 0–4294967295 的整数", nullptr);
    }
    require(state, "company", "state");
    require(state, "staff", "state");
    require(state, "works", "state");
    require(state, "suppliers", "state");
    require(state, "contracts", "state");
    require(state, "partners", "state");
    require(state, "committees", "state");
    require(state, "finance", "state");
    require(state, "events", "state");
    require(state, "archive", "state");
    require(state.at("archive"), "works", "archive");
    require(state.at("archive"), "series", "archive");
    require(state.at("archive"), "company_result", "archive");
    if (!state.at("archive").at("works").is_array() || !state.at("archive").at("series").is_array()) {
        throw Json::type_error::create(302, "archive.works/series 必须是数组", nullptr);
    }
    for (const auto& record : state.at("archive").at("works")) {
        require(record, "outsourcing_summary", "archive.works[]");
        const auto& summary = record.at("outsourcing_summary");
        for (const char* key : {"contracts", "failed", "points", "spend"}) {
            require(summary, key, "archive.works[].outsourcing_summary");
        }
    }
    require(state.at("events"), "pending", "events");
    if (!state.at("events").at("pending").is_array()) {
        throw Json::type_error::create(302, "events.pending 必须是数组", nullptr);
    }
    for (const auto& event : state.at("events").at("pending")) {
        require(event, "work_id", "events.pending[]");
        require(event, "event_id", "events.pending[]");
        require(event, "triggered_week", "events.pending[]");
        require(event, "expires_week", "events.pending[]");
        require(event, "viewed", "events.pending[]");
        if (!event.at("triggered_week").is_number_integer() ||
            (!event.at("expires_week").is_null() && !event.at("expires_week").is_number_integer())) {
            throw Json::type_error::create(302, "events.pending[] 触发周或到期周类型无效", nullptr);
        }
        if (!event.at("viewed").is_boolean()) {
            throw Json::type_error::create(302, "events.pending[].viewed 必须是布尔值", nullptr);
        }
        // 裁决三：scope 是可选快照键，出现时必须是合法枚举，不被默认值静默洗白。
        if (event.contains("scope") && (!event.at("scope").is_string() ||
                                        (event.at("scope").get<std::string>() != "project" &&
                                         event.at("scope").get<std::string>() != "company"))) {
            throw Json::type_error::create(302, "events.pending[].scope 只能是 project/company", nullptr);
        }
    }
    require(state.at("company"), "id", "company");
    require(state.at("company"), "week", "company");
    require(state.at("company"), "status", "company");
    if (state.at("company").contains("facility_expansion_level") &&
        !state.at("company").at("facility_expansion_level").is_number_integer()) {
        throw Json::type_error::create(302, "company.facility_expansion_level 必须是整数", nullptr);
    }
    // M7 V1：设施字段类型校验（DEC-FACILITY-002）。
    if (state.at("company").contains("office_tier") &&
        !state.at("company").at("office_tier").is_number_integer()) {
        throw Json::type_error::create(302, "company.office_tier 必须是整数", nullptr);
    }
    if (state.at("company").contains("facilities") &&
        !state.at("company").at("facilities").is_array()) {
        throw Json::type_error::create(302, "company.facilities 必须是数组", nullptr);
    }
    require(state.at("finance"), "opening_funds", "finance");
    require(state.at("finance"), "balance", "finance");
    require(state.at("finance"), "entries", "finance");
    require(state.at("finance"), "loans", "finance");
    // solvency 决定命令守卫与终局判定；缺字段被 from_json 读成默认值会静默改写经营状态。
    require(state.at("finance"), "solvency", "finance");
    require(state.at("finance").at("solvency"), "state", "finance.solvency");
    require(state.at("finance").at("solvency"), "since_week", "finance.solvency");
    require(state.at("finance").at("solvency"), "deadline_week", "finance.solvency");
    require(state.at("finance").at("solvency"), "gap", "finance.solvency");
    if (!state.at("staff").is_array() || !state.at("works").is_array() ||
        !state.at("suppliers").is_array() || !state.at("contracts").is_array() ||
        !state.at("partners").is_array() || !state.at("committees").is_array()) {
        throw Json::type_error::create(
            302,
            "staff / works / suppliers / contracts / partners / committees 必须是数组",
            nullptr
        );
    }
    const auto require_candidate = [](const Json& candidate) {
        if (!candidate.is_object()) throw Json::type_error::create(302, "recruitment 候选人必须是对象", nullptr);
        for (const char* key : {"staff", "expires_week", "origin"}) {
            if (!candidate.contains(key)) {
                throw Json::type_error::create(302, std::string("recruitment 候选人缺少字段: ") + key, nullptr);
            }
        }
        if (!candidate.at("expires_week").is_null() && !candidate.at("expires_week").is_number_integer()) {
            throw Json::type_error::create(302, "recruitment 候选人 expires_week 必须是整数或 null", nullptr);
        }
        if (!candidate.at("origin").is_string()) {
            throw Json::type_error::create(302, "recruitment 候选人 origin 必须是字符串", nullptr);
        }
    };

    const auto require_staff = [&require](const Json& member, const std::string& where) {
        require(member, "id", where);
        require(member, "name", where);
        require(member, "role", where);
        require(member, "employment", where);
        require(member, "abilities", where);
        require(member, "experience", where);
        require(member, "potential", where);
        require(member, "revealed_potential", where);
        require(member, "talent_type", where);
        require(member, "signing_fee", where);
        require(member, "weekly_salary", where);
        // fatigue / morale 在 v0.5 只做持久化与回执展示（DEC-STAFF-008 的产能只读 abilities），
        // 但仍不能让反序列化默认值掩盖坏存档：缺键会让周结算把上一个存档的数值悄悄抹平。
        require(member, "fatigue", where);
        require(member, "morale", where);
        require(member, "departure_warning", where);
        // INV-28：休养剩余周数必须显式落档，缺键不得被 from_json 默认成 0。
        require(member, "forced_rest_weeks", where);
        require(member, "assignment_work_id", where);
    };
    for (const auto& member : state.at("staff")) require_staff(member, "staff[]");
    // 招聘聚合（§14.13.1）：与 staff 名册分离，但字段同样必填——缺键会被
    // from_json 读成空池/零保底，等于静默改写招聘事实。
    require(state, "recruitment", "state");
    const Json& recruitment = state.at("recruitment");
    require(recruitment, "pool", "recruitment");
    require(recruitment, "free_pool", "recruitment");
    require(recruitment, "pity", "recruitment");
    require(recruitment, "last_scout_week", "recruitment");
    if (!recruitment.at("pool").is_array()) {
        throw Json::type_error::create(302, "recruitment.pool 必须是数组", nullptr);
    }
    require(recruitment.at("pity"), "since_sr", "recruitment.pity");
    require(recruitment.at("pity"), "since_ssr", "recruitment.pity");
    if (!recruitment.at("pity").at("since_sr").is_number_integer() ||
        !recruitment.at("pity").at("since_ssr").is_number_integer()) {
        throw Json::type_error::create(302, "recruitment.pity 计数必须是整数", nullptr);
    }
    if (!recruitment.at("last_scout_week").is_null() && !recruitment.at("last_scout_week").is_number_integer()) {
        throw Json::type_error::create(302, "recruitment.last_scout_week 必须是整数或 null", nullptr);
    }
    for (const auto& candidate : recruitment.at("pool")) {
        require(candidate, "staff", "recruitment.pool[]");
        require(candidate, "expires_week", "recruitment.pool[]");
        require(candidate, "origin", "recruitment.pool[]");
        if (!candidate.at("expires_week").is_null() && !candidate.at("expires_week").is_number_integer()) {
            throw Json::type_error::create(302, "recruitment.pool[].expires_week 必须是整数或 null", nullptr);
        }
        if (!candidate.at("origin").is_string()) {
            throw Json::type_error::create(302, "recruitment.pool[].origin 必须是字符串", nullptr);
        }
        require_staff(candidate.at("staff"), "recruitment.pool[].staff");
    }
    for (const auto& candidate : recruitment.at("free_pool")) {
        require_candidate(candidate);
        require_staff(candidate.at("staff"), "recruitment.free_pool[].staff");
    }
    // 内容候选供给源是议题 #234 新增的可选字段：旧存档缺省为空，读档不迁移；
    // 字段既然存在，条目形状就不允许缺键，否则 from_json 会静默改写内容候选事实。
    if (recruitment.contains("content_candidates")) {
        if (!recruitment.at("content_candidates").is_array()) {
            throw Json::type_error::create(302, "recruitment.content_candidates 必须是数组", nullptr);
        }
        for (const auto& candidate : recruitment.at("content_candidates")) {
            require_candidate(candidate);
            require_staff(candidate.at("staff"), "recruitment.content_candidates[].staff");
        }
    }
    if (state.contains("temporary_candidates")) {
        if (!state.at("temporary_candidates").is_array()) {
            throw Json::type_error::create(302, "temporary_candidates 必须是数组", nullptr);
        }
        for (const auto& candidate : state.at("temporary_candidates")) {
            require_candidate(candidate);
            require_staff(candidate.at("staff"), "temporary_candidates[].staff");
        }
    }
    const auto require_item = [&require](const Json& item) {
        for (const char* key : {"id", "key", "ability", "secondary_ability", "polish_work_done", "polish_weeks",
                                "work_total", "work_done", "deliver_at", "deps",
                                "is_gate", "outsourceable", "quality_weight_permille", "core_aesthetic",
                                "in_house_points", "in_house_ability_centi_sum", "external_points",
                                "external_quality_milli_sum", "external_min_quality", "quality", "contributors"}) {
            require(item, key, "item");
        }
        if (!item.at("secondary_ability").is_null() && !item.at("secondary_ability").is_string()) {
            throw Json::type_error::create(302, "item.secondary_ability 必须是字符串或 null", nullptr);
        }
        if (!item.at("polish_work_done").is_number_integer() || !item.at("polish_weeks").is_number_integer()) {
            throw Json::type_error::create(302, "item.polish_work_done/polish_weeks 必须是整数", nullptr);
        }
        // §10.2/§10.3 专项打磨账本：M0 §14.20 之后新增，旧档缺省为 0，出现即必须是整数。
        for (const char* key : {"polish_recovery_milli", "polish_uplift_weeks", "polish_quality_milli"}) {
            if (item.contains(key) && !item.at(key).is_number_integer()) {
                throw Json::type_error::create(302, std::string("item.") + key + " 必须是整数", nullptr);
            }
        }
        for (const char* key : {"id", "key", "ability"}) {
            if (!item.at(key).is_string()) throw Json::type_error::create(302, "item." + std::string(key) + " 必须是字符串", nullptr);
        }
        for (const char* key : {"polish_work_done", "polish_weeks", "work_total", "work_done", "deliver_at",
                                "quality_weight_permille", "in_house_points",
                                "in_house_ability_centi_sum", "external_points", "external_quality_milli_sum",
                                "external_min_quality"}) {
            if (!item.at(key).is_number_integer()) throw Json::type_error::create(302, "item." + std::string(key) + " 必须是整数", nullptr);
        }
        if (!item.at("is_gate").is_boolean() || !item.at("outsourceable").is_boolean() ||
            !item.at("core_aesthetic").is_boolean() ||
            !item.at("quality").is_object() || !item.at("deps").is_array() || !item.at("contributors").is_array()) {
            throw Json::type_error::create(302, "item 门槛、外包资格、质量、依赖或贡献者类型无效", nullptr);
        }
        for (const char* key : {"deps", "contributors"}) {
            for (const auto& entry : item.at(key)) {
                if (!entry.is_string()) throw Json::type_error::create(302, "item." + std::string(key) + " 必须包含字符串", nullptr);
            }
        }
        for (int i = 0; i < kDimensionCount; ++i) {
            require(item.at("quality"), kDimensions[static_cast<std::size_t>(i)], "item.quality");
            if (!item.at("quality").at(kDimensions[static_cast<std::size_t>(i)]).is_number_integer()) {
                throw Json::type_error::create(302, "item.quality 维度必须是整数", nullptr);
            }
        }
    };
    for (const auto& work : state.at("works")) {
        require(work, "id", "works[]");
        require(work, "status", "works[]");
        // INV-27 的载体：缺键会被 from_json 读成 null，等于凭空制造监督空缺，必须显式出现。
        require(work, "supervisor_staff_id", "works[]");
        if (!work.at("supervisor_staff_id").is_null() && !work.at("supervisor_staff_id").is_string()) {
            throw Json::type_error::create(302, "works[].supervisor_staff_id 必须是字符串或 null", nullptr);
        }
        require(work, "contributor_snapshots", "works[]");
        if (!work.at("contributor_snapshots").is_array()) {
            throw Json::type_error::create(302, "works[].contributor_snapshots 必须是数组", nullptr);
        }
        for (const auto& snapshot : work.at("contributor_snapshots")) {
            for (const char* key : {"id", "name", "role"}) require(snapshot, key, "works[].contributor_snapshots[]");
            const bool has_employment = snapshot.contains("employment");
            const bool has_abilities = snapshot.contains("abilities");
            const bool has_supervisor = snapshot.contains("is_supervisor");
            if (has_employment != has_abilities || has_employment != has_supervisor) {
                throw Json::type_error::create(302, "works[].contributor_snapshots[] 详情必须完整出现", nullptr);
            }
            for (const auto& field : snapshot.items()) {
                const std::string& key = field.key();
                if (key != "id" && key != "name" && key != "role" && key != "employment"
                    && key != "abilities" && key != "is_supervisor") {
                    throw Json::type_error::create(302, "works[].contributor_snapshots[] 含未知字段: " + key, nullptr);
                }
            }
            if (has_employment && (!snapshot.at("employment").is_string() || !snapshot.at("abilities").is_object()
                || !snapshot.at("is_supervisor").is_boolean())) {
                throw Json::type_error::create(302, "works[].contributor_snapshots[] 详情类型无效", nullptr);
            }
            if (has_abilities) contributor_abilities_from_json(snapshot.at("abilities"));
        }
        require(work, "common", "works[]");
        require(work, "episodes", "works[]");
        require(work.at("common"), "items", "works[].common");
        if (!work.at("common").at("items").is_array() || !work.at("episodes").is_array()) {
            throw Json::type_error::create(302, "items / episodes 必须是数组", nullptr);
        }
        for (const auto& item : work.at("common").at("items")) require_item(item);
        for (const auto& episode : work.at("episodes")) {
            require(episode, "id", "episode");
            require(episode, "stages", "episode");
            if (!episode.at("stages").is_array()) throw Json::type_error::create(302, "stages 必须是数组", nullptr);
            for (const auto& stage : episode.at("stages")) {
                require(stage, "key", "stage");
                require(stage, "items", "stage");
                if (!stage.at("items").is_array()) throw Json::type_error::create(302, "stage.items 必须是数组", nullptr);
                for (const auto& item : stage.at("items")) require_item(item);
            }
        }
    }
    return state.get<GameState>();
}

// INV-27：监督资格由职业通道与项目类型×规模 S 门槛共同决定。
struct SupervisorGate {
    kernel::ProjectType type = kernel::ProjectType::tv;
    int size = 1;
};

SupervisorGate supervisor_gate(const Project& work) {
    SupervisorGate gate;
    // instantiate_work is a test/internal fixture entry point without a market offer snapshot.
    // Its delivery snapshot uses the same short-film fallback; do not silently treat it as TV.
    if (!work.offer.is_object() || work.offer.empty()) {
        gate.type = kernel::ProjectType::short_film;
        gate.size = 1;
        return gate;
    }
    gate.type = kernel::project_type_from_scale(work.offer.value("scale", std::string{"tv"}));
    // 规模档位来自市场矩阵/企划快照；workload_scale_permille 只是同档工作量微扰，
    // 不能把 small 的 +8% 微扰误判为 medium，也不能把所有自定义企划都当成 medium。
    const std::string tier = work.offer.value("tier", std::string{});
    if (tier == "small") gate.size = 0;
    else if (tier == "medium") gate.size = 1;
    else if (tier == "large") gate.size = 2;
    else gate.size = kernel::project_size_bucket(work.offer.value("workload_scale_permille", 1000));
    return gate;
}

bool supervisor_qualified(const Staff& member, const Project& work) {
    const auto gate = supervisor_gate(work);
    return kernel::can_supervise_project(member, gate.type, gate.size);
}

int ability_total(const Staff& member) { return kernel::composite_s_centi(member); }

bool supervises_another_project(const GameState& state, const std::string& staff_id, const std::string& work_id) {
    for (const auto& other : state.works) {
        if (other.id == work_id || other.status != "producing") continue;
        if (other.supervisor_staff_id && *other.supervisor_staff_id == staff_id) return true;
    }
    return false;
}

// §14.8 替补池：只取同项目员工与公司空闲员工；临时员工不得担任监督。
bool supervisor_candidate_eligible(const Staff& member, const Project& work) {
    if (member.employment == "temporary") return false;
    if (member.forced_rest_weeks > 0) return false;   // INV-28：休养期不贡献监督产能
    if (!supervisor_qualified(member, work)) return false;
    if (member.assignment_work_id && *member.assignment_work_id != work.id) return false;
    return true;
}

int supervisor_candidate_rank(const GameState& state, const Staff& member, const std::string& work_id) {
    int rank = (member.assignment_work_id && *member.assignment_work_id == work_id) ? 0 : 1;
    if (supervises_another_project(state, member.id, work_id)) rank += 2;
    return rank;
}

const Staff* pick_supervisor(const GameState& state, const Project& project, const std::string& exclude_id) {
    const std::string& work_id = project.id;
    const Staff* best = nullptr;
    int best_rank = 0;
    int best_score = 0;
    for (const auto& member : state.staff) {
        if (member.id == exclude_id || !supervisor_candidate_eligible(member, project)) continue;
        const int rank = supervisor_candidate_rank(state, member, work_id);
        const int score = ability_total(member);
        if (best == nullptr || rank < best_rank ||
            (rank == best_rank && (score > best_score || (score == best_score && member.id < best->id)))) {
            best = &member;
            best_rank = rank;
            best_score = score;
        }
    }
    return best;
}

// 开工即定岗：start_work 产出的在制项目必须已带合格监督，否则整条命令回滚。
bool designate_supervisor(GameState& state, Project& work) {
    const Staff* pick = pick_supervisor(state, work, "");
    if (pick == nullptr) return false;
    Staff* holder = find_staff(state, pick->id);
    if (holder == nullptr) return false;
    work.supervisor_staff_id = holder->id;
    holder->assignment_work_id = work.id;
    return true;
}

Json staff_abilities_json(const std::array<int, kAbilityCount>& values) {
    Json out = Json::object();
    for (int i = 0; i < kAbilityCount; ++i) out[kAbilities[static_cast<std::size_t>(i)]] = values[static_cast<std::size_t>(i)];
    return out;
}

std::array<int, kAbilityCount> contributor_abilities_from_json(const Json& value) {
    constexpr std::array<const char*, 6> legacy_keys{
        "planning", "direction", "drawing", "animation", "management", "postproduction"
    };
    const auto exact_shape = [&value](const auto& keys) {
        if (!value.is_object() || value.size() != keys.size()) return false;
        for (const char* key : keys) if (!value.contains(key)) return false;
        return true;
    };
    const bool legacy = exact_shape(legacy_keys);
    const bool current = exact_shape(kAbilities);
    if (!legacy && !current) {
        throw Json::type_error::create(302, "contributor snapshot abilities 必须是完整旧六维或新七维对象", nullptr);
    }
    const auto source_key = [&legacy](const char* key) -> const char* {
        if (!legacy) return key;
        const std::string name{key};
        if (name == "original_art") return "drawing";
        if (name == "coordination") return "management";
        if (name == "photography" || name == "sound") return "postproduction";
        return key;
    };
    std::array<int, kAbilityCount> abilities{};
    for (int i = 0; i < kAbilityCount; ++i) {
        const char* key = kAbilities[static_cast<std::size_t>(i)];
        const auto& number = value.at(source_key(key));
        if (!number.is_number_integer()) {
            throw Json::type_error::create(302, "contributor snapshot abilities 值必须是整数", nullptr);
        }
        if (number.is_number_unsigned()) {
            if (number.get<std::uint64_t>() > static_cast<std::uint64_t>(std::numeric_limits<int>::max())) {
                throw Json::out_of_range::create(302, "contributor snapshot abilities 超出 int 范围", nullptr);
            }
        } else if (number.get<std::int64_t>() < std::numeric_limits<int>::min() ||
                   number.get<std::int64_t>() > std::numeric_limits<int>::max()) {
            throw Json::out_of_range::create(302, "contributor snapshot abilities 超出 int 范围", nullptr);
        }
        abilities[static_cast<std::size_t>(i)] = number.get<int>();
    }
    return abilities;
}

ContributorSnapshot snapshot_staff(const Staff& member, bool is_supervisor) {
    return ContributorSnapshot{member.id, member.name, member.role, member.employment, member.abilities, is_supervisor};
}

// 调离监督时的原子 Swap/Replace（§14.8）：当场找到替补才放行，否则关键岗位锁定。
// 只在员工确实被指派在本项目上时才触发——挂岗但未被指派属兼任，不构成从本项目调离。
bool replace_supervisor_post(GameState& state, const std::string& work_id, const std::string& leaving_staff_id) {
    for (auto& work : state.works) {
        if (work.id != work_id || work.status != "producing") continue;
        if (!work.supervisor_staff_id || *work.supervisor_staff_id != leaving_staff_id) continue;
        const Staff* leaving = nullptr;
        for (const auto& member : state.staff) {
            if (member.id == leaving_staff_id) leaving = &member;
        }
        if (leaving == nullptr || !leaving->assignment_work_id || *leaving->assignment_work_id != work.id) continue;
        const Staff* pick = pick_supervisor(state, work, leaving_staff_id);
        if (pick == nullptr) return false;
        Staff* replacement = find_staff(state, pick->id);
        if (replacement == nullptr) return false;
        const auto known = std::find_if(work.contributor_snapshots.begin(), work.contributor_snapshots.end(),
                                        [&leaving_staff_id](const ContributorSnapshot& entry) { return entry.id == leaving_staff_id; });
        if (known == work.contributor_snapshots.end()) {
            work.contributor_snapshots.push_back(snapshot_staff(*leaving, true));
        }
        work.supervisor_staff_id = replacement->id;
        replacement->assignment_work_id = work.id;
    }
    return true;
}

// ---- 招聘（M0 §14.13.1 / DEC-STAFF-006/007）----
// 生成逻辑逐位镜像 scripts/lib/recruit-oracle.mjs（规则样本）：坐标式随机、
// 无计数器入档；保底计数只存 recruitment.pity。数值全部 [PLACEHOLDER]，
// 由 #59/#58 标定；改规则先改用例与 M0 §14.13，再改这里。
constexpr std::int64_t kScoutFee = 50000;          // [PLACEHOLDER]
constexpr int kScoutCount = 1;                     // [PLACEHOLDER]
constexpr int kScoutWindowWeeks = 2;               // [PLACEHOLDER] 讨论范围 1–2 周
constexpr int kPoolCap = 6;                        // [PLACEHOLDER] 常规池上限
constexpr int kRotateCount = 2;                     // [PLACEHOLDER] 每周部分轮换数
// [M7_TEMP] 2 周时被换下的候选人两周后即以同一身份回到展示槽，人才市场退化成一个约 10 人的
// 封闭循环（实测 160 周内全服只出现 10 个不同候选、最高能力 73），公司名册无法升级，
// 「声望→人才→质量→声望」整条成长链在人才这一环断开。改 12 周后同一周期出现 62 个候选、最高 87。
constexpr int kReappearCooldownWeeks = 12;         // [M7_TEMP] 被换下后回自由池的冷却周数
constexpr std::size_t kFreePoolCap = 8;            // [PLACEHOLDER] 自由池写回上限，超出丢最旧的
constexpr int kSsrRate = 30;                       // [PLACEHOLDER] 千分比
constexpr int kSrRate = 150;                       // [PLACEHOLDER] 千分比
constexpr int kPitySr = 10;                        // [PLACEHOLDER] 未冻结
constexpr int kPitySsr = 50;                       // [PLACEHOLDER] 未冻结
constexpr int kSigningFeePerAbility = 1000;        // [PLACEHOLDER]
constexpr int kSalaryBase = 20000;                 // [PLACEHOLDER]
constexpr int kSalaryPerPrimary = 300;             // [PLACEHOLDER]

// 内容候选（人物卡）独立供给源：议题 #234 / zm 裁决一，只扩充候选来源，不改常规 6 槽。
// 卡值薪资（M7_TEMP）直接采用，不套上面三条 [PLACEHOLDER] 公式；两条口径的取舍见 §14.13.1。
constexpr int kContentPoolCap = 2;                 // [M7_TEMP] 同屏内容候选上限（不与常规槽竞争）
constexpr int kContentWindowWeeks = 3;             // [M7_TEMP] 内容候选签约窗口（周）

constexpr const char* kTalentArchetypes[8] = {"burst_drain", "steady_floor", "mentor_boost", "team_smooth",
                                              "fast_push", "deadline_calm", "slow_polish", "genre_specialist"};

// 职业主能力走 kernel::staff_specialty 的同一张映射表（DEC-STAFF-006 提案），
// 不在 runtime 另写一份，避免两处漂移。
std::string profession_ability(const std::string& profession) {
    Staff probe;
    probe.role = profession;
    return kernel::staff_specialty(probe);
}

std::uint32_t purpose_recruit() { return kernel::hash_text("recruit"); }
std::uint32_t purpose_recruit_regular() { return kernel::hash_text("recruit_regular"); }
std::uint32_t purpose_recruit_scout() { return kernel::hash_text("recruit_scout"); }
std::uint32_t purpose_recruit_content() { return kernel::hash_text("recruit_content"); }

std::string hex32(std::uint32_t value) {
    char buffer[9];
    std::snprintf(buffer, sizeof(buffer), "%x", value);
    return std::string(buffer);
}

struct GeneratedCandidate {
    Staff staff;
    std::string tier;   // n / sr / ssr（只用于保底推进，不入档）
};

// 候选内部子坐标 index*16+k（k=0..15），与 oracle generateCandidate 逐位一致。
GeneratedCandidate generate_candidate(std::uint32_t seed, int week, int index, std::uint32_t purpose,
                                      const std::optional<std::string>& forced_profession, const Pity& pity) {
    const auto sub = [&](int k) {
        return kernel::draw(seed, week, kernel::Stream::staff, purpose,
                            static_cast<std::uint32_t>(index * 16 + k));
    };
    GeneratedCandidate result;
    Staff& member = result.staff;
    member.role = forced_profession ? *forced_profession
                                    : kProfessions[sub(1) % 8];
    const std::string primary_ability = profession_ability(member.role);

    const std::uint32_t roll = sub(0) % 1000;
    if (roll < static_cast<std::uint32_t>(kSsrRate) || pity.since_ssr >= kPitySsr) {
        result.tier = "ssr";
    } else if (roll < static_cast<std::uint32_t>(kSrRate) || pity.since_sr >= kPitySr) {
        result.tier = "sr";
    } else {
        result.tier = "n";
    }
    const int primary_base = result.tier == "ssr" ? 65 : (result.tier == "sr" ? 45 : 20);
    const int primary_span = result.tier == "ssr" ? 36 : 31;
    const int primary = primary_base + static_cast<int>(sub(2) % static_cast<std::uint32_t>(primary_span));

    int ability_sum = 0;
    for (int i = 0; i < kAbilityCount; ++i) {
        const bool is_primary = kAbilities[static_cast<std::size_t>(i)] == primary_ability;
        const int value = is_primary ? primary : 5 + static_cast<int>(sub(3 + i) % 41);
        member.abilities[static_cast<std::size_t>(i)] = value;
        ability_sum += value;
        // 潜力子坐标按主/非主拆开：主能力 k=11、非主能力 k=12（与 oracle 一致）。
        // 旧实现两路共用 k=9，且该坐标与第 7 维能力抽样重叠，分布无法分离（#54）。
        const int gain = is_primary ? 10 + static_cast<int>(sub(11) % 31) : static_cast<int>(sub(12) % 41);
        member.potential[static_cast<std::size_t>(i)] = std::min(100, value + gain);
    }
    member.id = "cand_" + hex32(purpose) + "_" + std::to_string(week) + "_" + std::to_string(index);
    const std::uint32_t surname_roll = sub(10) % 32u;
    const std::uint32_t given_roll = sub(13) % 40u;
    member.name = std::string(kStaffSurnames[surname_roll]) + kStaffGivenNames[given_roll];
    member.employment = "core";
    member.talent_type = kTalentArchetypes[sub(15) % 8];
    member.signing_fee = ability_sum * kSigningFeePerAbility;
    member.weekly_salary = kSalaryBase + primary * kSalaryPerPrimary;
    member.fatigue = 0;
    member.morale = 60;
    return result;
}

Pity advance_pity(const Pity& pity, const std::string& tier) {
    Pity next;
    next.since_sr = tier == "n" ? pity.since_sr + 1 : 0;
    next.since_ssr = tier == "ssr" ? 0 : pity.since_ssr + 1;
    return next;
}

// 窗口语义：expires_week 是首个不可签约周，进入该周开局即移除；regular 不受影响。
std::vector<PoolCandidate> expire_candidates(const std::vector<PoolCandidate>& pool, int week) {
    std::vector<PoolCandidate> alive;
    for (const auto& candidate : pool) {
        if (candidate.origin == "scout" && candidate.expires_week && week >= *candidate.expires_week) continue;
        alive.push_back(candidate);
    }
    return alive;
}

// 常规池部分轮换：先到期清理，再确定性选 kRotateCount 个常规槽替换；
// 未选中候选逐字段不变；scout 候选不参与轮换。轮换生成不带保底计数（与 oracle 一致）。
std::vector<PoolCandidate> rotate_pool(const std::vector<PoolCandidate>& pool,
                                       std::vector<PoolCandidate>& free_pool,
                                       std::uint32_t seed, int week) {
    const auto alive = expire_candidates(pool, week);
    std::vector<PoolCandidate> regulars;
    std::vector<PoolCandidate> scouts;
    for (const auto& candidate : alive) {
        if (candidate.origin == "regular") regulars.push_back(candidate);
        else scouts.push_back(candidate);
    }
    std::vector<int> available(regulars.size());
    std::iota(available.begin(), available.end(), 0);
    std::vector<int> slots;
    const int rotate = std::min(kRotateCount, static_cast<int>(regulars.size()));
    for (int i = 0; i < rotate; ++i) {
        const int roll = static_cast<int>(kernel::draw_below(seed, week, kernel::Stream::staff, purpose_recruit_regular(),
                                                             static_cast<std::uint32_t>(i),
                                                             static_cast<std::uint32_t>(available.size())));
        slots.push_back(available[static_cast<std::size_t>(roll)]);
        available.erase(available.begin() + roll);
    }
    std::sort(slots.begin(), slots.end());
    std::vector<PoolCandidate> kept;
    for (std::size_t i = 0; i < regulars.size(); ++i) {
        if (std::find(slots.begin(), slots.end(), static_cast<int>(i)) == slots.end()) kept.push_back(regulars[i]);
    }
    // 被换下的候选不销毁：回自由池并进入冷却，冷却结束后可能以同一身份重返展示槽（DEC-STAFF-009 / M0 §14.13）
    for (const int slot : slots) {
        PoolCandidate retired = regulars[static_cast<std::size_t>(slot)];
        retired.expires_week = week + kReappearCooldownWeeks;
        free_pool.push_back(std::move(retired));
    }
    for (const int slot : slots) {
        // 先看自由池里有没有冷却结束的候选人：有就同身份重返，没有才生成新人
        auto ready = free_pool.end();
        for (auto it = free_pool.begin(); it != free_pool.end(); ++it) {
            if (it->expires_week && *it->expires_week <= week) {
                ready = it;
                break;
            }
        }
        if (ready != free_pool.end()) {
            PoolCandidate returning = std::move(*ready);
            free_pool.erase(ready);
            returning.expires_week = std::nullopt;   // 回到展示槽后重新等下一次轮换
            kept.push_back(std::move(returning));
            continue;
        }
        auto generated = generate_candidate(seed, week, slot, purpose_recruit(), std::nullopt, Pity{});
        PoolCandidate candidate;
        candidate.staff = std::move(generated.staff);
        candidate.origin = "regular";
        kept.push_back(std::move(candidate));
    }
    if (kept.size() > static_cast<std::size_t>(kPoolCap)) kept.resize(static_cast<std::size_t>(kPoolCap));
    if (free_pool.size() > kFreePoolCap) {
        // 原先丢最旧的 = 丢最先要回槽的那批，冷却期一拉长（2→12 周）就会被自己在满池时挤掉，
        // DEC-STAFF-009 "同一身份重返"实际永不发生。改为保留最接近解冻的候选，远的（新进冷却）才丢。
        std::stable_sort(free_pool.begin(), free_pool.end(), [](const PoolCandidate& lhs, const PoolCandidate& rhs) {
            const int left = lhs.expires_week.value_or(std::numeric_limits<int>::max());
            const int right = rhs.expires_week.value_or(std::numeric_limits<int>::max());
            return left < right;
        });
        free_pool.resize(kFreePoolCap);
    }
    kept.insert(kept.end(), scouts.begin(), scouts.end());
    return kept;
}

// ---- 项目临时用工（DEC-STAFF-009）----
// 临时候选独立于核心招聘池：每周恰好刷新一张，被签走后允许暂时为空，下周补位。
//
// 能力档按公司声望 Tier：T0–T1 → 42–52、T2–T4 → 56–65、T5–T7 → 66–74。
// 设计意图是"单点补位"：只有主能力落在档位内，其余五维压到档位下限，
// 所以临时工能补上某个瓶颈工序，但不能当通才用。
struct AbilityBand {
    int low;
    int high;
};

AbilityBand temporary_ability_band(std::int64_t reputation) {
    if (reputation >= 10000) return AbilityBand{66, 74};   // T5–T7
    if (reputation >= 250) return AbilityBand{56, 65};     // T2–T4
    return AbilityBand{42, 52};                            // T0–T1
}

GeneratedCandidate generate_temporary(std::uint32_t seed, int week, int index, std::int64_t reputation) {
    GeneratedCandidate generated = generate_candidate(seed, week, index, purpose_recruit(), std::nullopt, Pity{});
    Staff& member = generated.staff;
    const AbilityBand band = temporary_ability_band(reputation);
    const std::string primary_ability = profession_ability(member.role);
    const int primary_index = ability_index(primary_ability);
    const int span = std::max(1, band.high - band.low + 1);
    const int raw = primary_index < 0 ? band.low : member.abilities[static_cast<std::size_t>(primary_index)];
    const int primary = band.low + raw % span;
    for (int i = 0; i < kAbilityCount; ++i) {
        const int value = kAbilities[static_cast<std::size_t>(i)] == primary_ability ? primary : band.low;
        member.abilities[static_cast<std::size_t>(i)] = value;
        // 临时员工不参与长期成长（DEC-STAFF-009）：潜力等于当前值，经验恒为 0。
        member.potential[static_cast<std::size_t>(i)] = value;
        member.experience[static_cast<std::size_t>(i)] = 0;
    }
    // 周薪 = 同能力正式员工标准周薪 × 1.20；签约费 = 两周薪资。整数向下取整。
    member.weekly_salary = (kSalaryBase + primary * kSalaryPerPrimary) * 120 / 100;
    member.signing_fee = member.weekly_salary * 2;
    member.employment = "temporary";
    member.temporary_contract = Json();
    member.assignment_work_id.reset();
    member.last_participation.reset();
    generated.tier = "temporary";
    return generated;
}

// 替换独立供给源中的一张临时候选；核心招聘池不参与。
void refresh_temporary_slot(GameState& state, int week) {
    auto generated = generate_temporary(state.seed, week, kPoolCap, state.company.reputation);
    PoolCandidate candidate;
    candidate.staff = std::move(generated.staff);
    candidate.origin = "temporary";
    candidate.expires_week = std::nullopt;
    state.temporary_candidates.clear();
    state.temporary_candidates.push_back(std::move(candidate));
}

// ---- 内容候选（人物卡）独立供给源（议题 #234 / zm 裁决一）----
// 与常规 6 槽、临时供给源都物理分离：不参与 rotate_pool、不推进保底、不与 scout 窗口混放。
// 目录来自 content/staff/*.json（构建期打包、运行期解析），只含 contract_injection_ready 的卡；
// 卡值薪资（M7_TEMP）直接采用，不套 INV-01 的过程化候选公式。
const Json& staff_card_catalog() {
    static const Json kCatalog = [] {
        try {
            return Json::parse(apc::v4::staff::embedded_staff_cards());
        } catch (const Json::exception&) {
            return Json::object();
        }
    }();
    return kCatalog;
}

// 可用卡表按 staff.id 升序固定，运行时抽取结果只依赖 (seed, week, 已入池/已入册集合)。
const std::vector<Staff>& staff_card_snapshots() {
    static const std::vector<Staff> kSnapshots = [] {
        std::vector<Staff> snapshots;
        const auto& root = staff_card_catalog();
        if (!root.is_object() || !root.contains("cards") || !root.at("cards").is_array()) return snapshots;
        for (const auto& card : root.at("cards")) {
            if (!card.is_object() || !card.contains("staff")) continue;
            try {
                snapshots.push_back(card.at("staff").get<Staff>());
            } catch (const Json::exception&) {
                // 目录由构建脚本生成，单卡坏字段不应拖垮整局；跳过该卡（构建期已严格校验）。
            }
        }
        std::sort(snapshots.begin(), snapshots.end(),
                  [](const Staff& a, const Staff& b) { return a.id < b.id; });
        return snapshots;
    }();
    return kSnapshots;
}

// 内容候选周补位：先按窗口（首个不可签约周）移除到期项，再从"尚未入池、尚未入册"的卡里
// 按坐标抽取补到上限。抽取坐标 (seed, week, Stream::staff, recruit_content, 槽位)；
// 已签约的卡不再回到候选表，过期的卡下周起可重新被抽到。
void refresh_content_candidates(GameState& state, int week) {
    auto& pool = state.recruitment.content_candidates;
    std::vector<PoolCandidate> alive;
    for (auto& candidate : pool) {
        if (candidate.expires_week && week >= *candidate.expires_week) continue;
        alive.push_back(std::move(candidate));
    }
    pool = std::move(alive);

    const auto& catalog = staff_card_snapshots();
    while (static_cast<int>(pool.size()) < kContentPoolCap) {
        std::vector<const Staff*> available;
        for (const auto& card : catalog) {
            const bool listed = std::any_of(pool.begin(), pool.end(), [&card](const PoolCandidate& entry) {
                return entry.staff.id == card.id;
            });
            const bool hired = std::any_of(state.staff.begin(), state.staff.end(), [&card](const Staff& member) {
                return member.id == card.id;
            });
            if (!listed && !hired) available.push_back(&card);
        }
        if (available.empty()) return;
        const std::uint32_t roll = kernel::draw(state.seed, week, kernel::Stream::staff,
                                                purpose_recruit_content(),
                                                static_cast<std::uint32_t>(pool.size()));
        PoolCandidate candidate;
        candidate.staff = *available[roll % available.size()];
        candidate.origin = "content";
        candidate.expires_week = week + kContentWindowWeeks;
        pool.push_back(std::move(candidate));
    }
}

// 开局常规池：第 0 周 purpose=recruit、index 0..pool_cap-1，保底计数从零起。
Recruitment initial_recruitment(std::uint32_t seed) {
    Recruitment recruitment;
    for (int i = 0; i < kPoolCap; ++i) {
        auto generated = generate_candidate(seed, 0, i, purpose_recruit(), std::nullopt, Pity{});
        PoolCandidate candidate;
        candidate.staff = std::move(generated.staff);
        candidate.origin = "regular";
        recruitment.pool.push_back(std::move(candidate));
    }
    return recruitment;
}

int core_staff_capacity(const GameState& state) {
    return kernel::core_staff_capacity(state.company.facility_expansion_level);
}

int core_staff_count(const GameState& state) {
    int count = 0;
    for (const auto& member : state.staff) {
        if (member.employment == "core") ++count;
    }
    return count;
}

int temporary_staff_capacity(const GameState& state) {
    constexpr std::int64_t thresholds[] = {100, 250, 600, 2000, 10000, 60000, 300000};
    constexpr int capacities[] = {1, 1, 2, 2, 3, 3, 4, 4};
    std::size_t tier = 0;
    while (tier < 7 && state.company.reputation >= thresholds[tier]) ++tier;
    return capacities[tier];
}

int temporary_staff_count(const GameState& state) {
    int count = 0;
    for (const auto& member : state.staff) {
        if (member.employment == "temporary") ++count;
    }
    return count;
}

const PoolCandidate* find_candidate(const GameState& state, const std::string& staff_id) {
    for (const auto& candidate : state.recruitment.pool) {
        if (candidate.staff.id == staff_id) return &candidate;
    }
    return nullptr;
}

const PoolCandidate* find_content_candidate(const GameState& state, const std::string& staff_id) {
    for (const auto& candidate : state.recruitment.content_candidates) {
        if (candidate.staff.id == staff_id) return &candidate;
    }
    return nullptr;
}

const PoolCandidate* find_temporary_candidate(const GameState& state, const std::string& staff_id) {
    for (const auto& candidate : state.temporary_candidates) {
        if (candidate.staff.id == staff_id) return &candidate;
    }
    return nullptr;
}

// ---------------- 市场生命周期（M0 §14.13.2 / Q4）----------------
// 企划市场固定四槽、每周只补空槽，并保障至少两个可立即承接的企划。
// 锁定期两周、定金 5%/10% × deposit_basis（生成时固定）、锁定期内签约 100% 抵扣、
// 到期定金不退为冻结语义；有效期分布为 [PLACEHOLDER]（#59/M7）。
// 初始 4 槽沿用 M1 fixture 目录（内容待 #59 标定，现有验收用例依赖），生命周期字段按冻结契约补齐；
// 每周自然补充走坐标生成，与 scripts/lib/market-oracle.mjs generateOffer 逐位一致。
// 企划 id 含 week+index 坐标，终身唯一由构造保证；锁定历史不得被槽位刷新洗掉（M0 §14.13.2）。

constexpr int kMarketCap = 4;                 // DEC-MARKET-001：企划市场固定四槽
constexpr int kMinimumAcceptableOffers = 2;   // DEC-MARKET-001：至少两个可立即承接
constexpr int kExpiryMin = 1;                 // [PLACEHOLDER] STATUS-49 确认范围 1–3 周
constexpr int kExpiryMax = 3;
constexpr int kLockWeeks = 2;                 // Q4 冻结：W/W+1 有效，W+2 开局失效
constexpr int kDepositRegularPermille = 50;   // 非矩阵企划的既有普通定金
constexpr int kDepositIpPermille = 100;      // 非矩阵 IP 访问题材的既有定金
constexpr int kFixtureExpiresWeek = 3;       // [PLACEHOLDER] fixture 目录到期周，待 #59 标定
// #146：外部提案槽每周生成概率 [PLACEHOLDER]（待 #59/M7 标定）；purpose 见 purpose_proposal_gen。
constexpr int kProposalChancePercent = 40;
// issue #6 A（R1）：竞品席位与挤压强度。全部 [M7_TEMP]，只影响"能否立即承接"，不动预算。
constexpr int kMarketReputationCeiling = 120;        // 随机企划门槛上界（DEC-MARKET-001 同源）
constexpr int kCompetitorSeats = 2;                  // 每轮最多 2 家竞品
constexpr int kCompetitorSeatChancePercent = 65;     // 单个席位本季出场的概率
constexpr int kCompetitorPressureBasePermille = 200;  // 挤压强度基线（‰）
constexpr int kCompetitorPressureStepPermille = 100;  // 强度步长 → 200/300/400/500‰
constexpr int kCompetitorPressureVariants = 4;
constexpr int kReputationSqueezeDivisor = 100;        // ‰ → 声望点（2..5 点/轮）
constexpr int kCompetitorNameCount = 6;

const char* const kCompetitorNames[kCompetitorNameCount] = {
    "夜航星工作室", "白栎动画工房", "南十字映像社", "赤松工作室", "石阶动画", "潮騒企画",
};

const char* const kOfferGenres[6] = {"action", "fantasy", "scifi", "daily", "idol", "sports"};

// C-17（2026-12-04 zm 裁决）：Offer 题材与 Market 热度是两套分类，只能通过显式映射关联，
// 不允许依赖字符串同名、默认值或隐式 fallback。热度侧固定四个维度；题材到维度的权重是
// [M7_TEMP] 候选内容（每组和为 1000‰），不构成本轮市场平衡结论。
constexpr int kHeatDimensionCount = 4;
const char* const kHeatDimensions[kHeatDimensionCount] = {"sf", "drama", "family", "romance"};
const char* const kHeatLevels[4] = {"low", "mid", "high", "boom"};

struct GenreHeatWeight {
    const char* genre;
    const char* dimension;
    int weight_permille;
};

// 覆盖检查：六个题材全部有映射；四个热度维度全部被至少一个题材引用。
const GenreHeatWeight kGenreHeatWeights[] = {
    {"action", "sf", 600},      {"action", "drama", 400},
    {"fantasy", "family", 500}, {"fantasy", "drama", 300}, {"fantasy", "romance", 200},
    {"scifi", "sf", 800},       {"scifi", "drama", 200},
    {"daily", "family", 400},   {"daily", "romance", 400}, {"daily", "drama", 200},
    {"idol", "romance", 600},   {"idol", "drama", 200},    {"idol", "family", 200},
    {"sports", "drama", 600},   {"sports", "family", 400},
};

bool is_heat_dimension(const std::string& name) {
    for (const char* dimension : kHeatDimensions) {
        if (name == dimension) return true;
    }
    return false;
}

// [M7_TEMP] Q_min 整体下调约一成（55/60/68→50/55/62 等）：可达质量 ≈ 七维覆盖均值 − 10，
// 而验收线原本就压在这个区间上沿，实测各规模「实际质量 − Q_min」为 −2 到 −6 分，
// 等于中前期只有最小的两种活能达标、其余全部"未达标"（声望 0 收益 + 5–10 点处罚）。
// DEC-PROD-006 4×3 矩阵（随机企划候选行）。集数/工期/制作费/Q_min/定金档为矩阵锚点，
// 工作量口径不在此重复，统一由已注册蓝图推导（blueprint_work_metrics）。
// [M7_TEMP] 候选行等概率抽取；剧场版三档已正式注册。
struct ScaleSpec {
    const char* cell;
    const char* scale;
    const char* size;
    int episodes;
    int weeks;
    std::int64_t budget;
    int target_quality;
    int deposit_rate_permille;
    const char* blueprint_id;
    const char* high_spec_blueprint_id;
};

constexpr ScaleSpec kScaleSpecs[] = {
    {"ova_small", "ova", "small", 1, 14, 28000000, 50, 50, "ova_small", "ova_small_high_spec"},
    {"ova_medium", "ova", "medium", 2, 22, 55000000, 55, 50, "ova_medium", "ova_medium_high_spec"},
    {"ova_large", "ova", "large", 3, 30, 84000000, 62, 50, "ova_large", "ova_large_high_spec"},
    {"short_small", "short", "small", 4, 46, 83000000, 53, 60, "short_small", "short_small_high_spec"},
    {"short_medium", "short", "medium", 6, 50, 121000000, 57, 60, "short_medium", "short_medium_high_spec"},
    {"short_large", "short", "large", 8, 52, 163000000, 60, 70, "short_large", "short_large_high_spec"},
    {"tv_small", "tv", "small", 10, 52, 170000000, 60, 55, "tv_standard", "tv_high_spec"},
    {"tv_medium", "tv", "medium", 12, 52, 200000000, 62, 100, "tv_medium", "tv_medium_high_spec"},
    {"tv_large", "tv", "large", 16, 64, 269000000, 70, 120, "tv_large", "tv_large_high_spec"},
    {"movie_small", "movie", "small", 1, 36, 140000000, 76, 150, "movie_small", "movie_small_high_spec"},
    {"movie_medium", "movie", "medium", 1, 48, 256000000, 82, 150, "movie_medium", "movie_medium_high_spec"},
    {"movie_large", "movie", "large", 1, 64, 444000000, 88, 150, "movie_large", "movie_large_high_spec"},
};
constexpr int kLegacyScaleSpecCount = 9;  // 保留电影加入前的九格抽取坐标（八格 + TV-大）。
constexpr int kMovieScaleSpecOffset = 9;  // 电影三档在 kScaleSpecs 中的起始下标。

// DEC-MARKET-003 坐标微扰范围（±8% / ±10% / ±2 周）与两项写入前硬校验。
constexpr int kWorkPctBound = 8;
constexpr int kBudgetPctBound = 10;
constexpr int kWeeksDeltaBound = 2;
// [M7_TEMP] DEC-MARKET-003：不可外包比例 ±5% 坐标微扰上界，等待 M7 标定。
constexpr int kNonOutsourceablePctBound = 5;
constexpr int kScaleMinPermille = 1000 - kWorkPctBound * 10;   // 920
constexpr int kScaleMaxPermille = 1000 + kWorkPctBound * 10;   // 1080
// [M7_TEMP] 阶段参考编制满载产能：开局 4 人参考编制 92.01 点/周
// （content/opening/starting_team.json estimated_team_capacity_per_week），按核心编制槽位线性放大。
// DEC-MARKET-003 明确禁止把开局值当作全游戏固定常数，因此它随 facility 槽位变化。
constexpr std::int64_t kOpeningCapacityCentiPerWeek = 9201;    // 厘点/周（1 点 = 100 厘点）
constexpr int kOpeningCoreSlots = 4;
constexpr int kCapacityBufferPermille = 900;                   // 产能可达缓冲 0.90
constexpr std::int64_t kCostInternalYenPerPoint = 3000;        // 0.30 万元/点（不可外包）
constexpr std::int64_t kCostOutsourceYenPerPoint = 4600;       // 0.46 万元/点（可外包）
constexpr std::int64_t kGrossMarginPermille = 800;             // 毛利率 ≥20% ⇒ 制作费 ≥ 成本/0.8
constexpr int kHighSpecChancePercent = 15;       // [M7_TEMP] 高规格市场候选出现率
constexpr int kHighSpecBudgetPermille = 1300;    // [M7_TEMP] 制作费 ×1.30
constexpr int kHighSpecQualityBonus = 5;         // [M7_TEMP] Q_min +5
constexpr int kHighSpecReturnPermille = 1150;    // [M7_TEMP] 渠道收入潜力 ×1.15
// DEC-Q10-001：整集协力打包命令参数（含单集覆盖率封顶的 Archive 标注）。
constexpr int kPackagePricePermille = 1200;                 // 打包单价＝逐项 normal 的 1200‰
constexpr std::int64_t kPackageMinCapacity = 40;            // 打包供应商周产能门槛
constexpr int kPackageCoverageThresholdPermille = 700;      // [M7_TEMP] R_ext 达此阈值 ⇒ 单集封顶 B
constexpr std::int64_t kBudgetRoundYen = 10000;                // 制作费落到万元粒度
constexpr int kIpVisitChancePercent = 15;                      // [M7_TEMP] IP 上门出现率，待 M7 标定

std::int64_t capacity_centiper_week(int core_slots) {
    return kOpeningCapacityCentiPerWeek * core_slots / kOpeningCoreSlots;
}

// 蓝图工作量汇总：矩阵行与工作项拆分不得两处维护，故一律读已注册蓝图。
struct BlueprintWork {
    std::int64_t total = 0;
    std::int64_t non_outsourceable = 0;
};

std::int64_t sum_item_work(const Json& items, bool core_only) {
    std::int64_t total = 0;
    if (!items.is_array()) return total;
    for (const auto& item : items) {
        if (!item.is_object()) continue;
        if (core_only && item.value("outsourceable", false)) continue;
        total += item.value("work_total", static_cast<std::int64_t>(0));
    }
    return total;
}

BlueprintWork blueprint_work_metrics(const std::string& blueprint_id) {
    BlueprintWork metrics;
    const Json* doc = blueprint::find(blueprint_id);
    if (doc == nullptr) return metrics;
    const std::int64_t common = sum_item_work(doc->value("common", Json::array()), false);
    const std::int64_t episode = sum_item_work(doc->value("episode", Json::array()), false);
    const std::int64_t core = sum_item_work(doc->value("episode", Json::array()), true);
    const std::int64_t episodes = doc->value("episode_count", 0);
    metrics.total = common + episodes * episode;
    metrics.non_outsourceable = common + episodes * core;
    return metrics;
}

// 产能可达：不可外包总量 ≤ 工期 × 阶段参考满载产能 × 0.90（厘点整数比较，与 oracle 同式）。
bool capacity_reachable(const ScaleSpec& spec, int scale_permille, int weeks, std::int64_t capacity_centiper_week,
                        int non_out_pct = 0) {
    // DEC-MARKET-003：可行性门必须用微扰后的不可外包量，否则带 +5% 的企划会突破产能线。
    const std::int64_t base_non_out =
        blueprint_work_metrics(spec.blueprint_id).non_outsourceable * scale_permille / 1000;
    const std::int64_t non_out = (base_non_out * (100 + non_out_pct) + 50) / 100;
    const std::int64_t limit = static_cast<std::int64_t>(weeks) * capacity_centiper_week * kCapacityBufferPermille / 1000;
    return non_out * 100 <= limit;
}

// 保底利润：制作费 ≥（不可外包×3000 + 可外包×4600）÷0.80，一次向上取整到万元。
std::int64_t min_profitable_budget(std::int64_t total_work, std::int64_t non_out) {
    const std::int64_t cost =
        non_out * kCostInternalYenPerPoint + (total_work - non_out) * kCostOutsourceYenPerPoint;
    const std::int64_t step = kGrossMarginPermille * kBudgetRoundYen;
    return (cost * 1000 + step - 1) / step * kBudgetRoundYen;
}

int signed_delta(std::uint32_t roll, int bound) {
    return static_cast<int>(roll % static_cast<std::uint32_t>(bound * 2 + 1)) - bound;
}

const ScaleSpec* find_scale_spec(const std::string& scale, const std::string& size) {
    for (const auto& spec : kScaleSpecs) {
        if (scale == spec.scale && size == spec.size) return &spec;
    }
    return nullptr;
}

const ScaleSpec& require_scale_spec(const char* scale, const char* size) {
    if (const ScaleSpec* spec = find_scale_spec(scale, size)) return *spec;
    static constexpr ScaleSpec fallback{"tv_small", "tv", "small", 10, 52, 170000000, 65, 55, "tv_standard"};
    return fallback;
}

// 提案/自定草稿的规模 → 已注册蓝图行映射（[M7_TEMP] 档位固定，待规格抽取标定）。
// start_work 有 episode_count == blueprint.episode_count 的硬门，因此草稿只能挂已注册矩阵行；
// 自定电影草稿映射到电影中型基准，市场企划仍可按小/中/大矩阵格选择。
const ScaleSpec* registered_spec_for_scale(const std::string& scale) {
    if (scale == "ova") return find_scale_spec("ova", "medium");
    if (scale == "short") return find_scale_spec("short", "small");
    if (scale == "tv") return find_scale_spec("tv", "small");
    if (scale == "movie") return find_scale_spec("movie", "medium");
    return nullptr;
}

std::uint32_t purpose_offer_gen() { return kernel::hash_text("offer_gen"); }
struct MarketProjectCard {
    std::string id; std::string name; std::string source_type; std::string scale;
    std::string tier; std::string genre; std::string logline; std::string blueprint_id;
};

std::uint32_t purpose_market_project_card() { return kernel::hash_text("market_project_card"); }
std::uint32_t purpose_generic_content() { return kernel::hash_text("generic_content"); }

// 通用企划卡规则由构建期从 content/generic/project_cards.json 嵌入；
// 每次实例化均使用 misc/generic_content 独立坐标，不占用市场、生产或经济随机坐标。
const std::vector<Json>& generic_project_card_rules() {
    static const std::vector<Json> rules = [] {
        const Json bundle = Json::parse(apc::v4::projectcard::embedded_project_cards());
        if (!bundle.is_object() || !bundle.contains("generic_cards") ||
            !bundle.at("generic_cards").is_array() || bundle.at("generic_cards").empty()) {
            throw std::runtime_error("通用企划卡规则目录缺失或为空");
        }
        std::vector<Json> parsed = bundle.at("generic_cards").get<std::vector<Json>>();
        std::sort(parsed.begin(), parsed.end(), [](const Json& a, const Json& b) {
            return a.value("card_id", std::string{}) < b.value("card_id", std::string{});
        });
        return parsed;
    }();
    return rules;
}

Json instantiate_generic_project_card(const Json& card, std::uint32_t seed, int week, int index) {
    if (!card.is_object() || card.value("schema_version", 0) != 1 ||
        !card.contains("card_id") || !card.at("card_id").is_string() ||
        !card.contains("revision") || !card.at("revision").is_number_integer() ||
        !card.contains("kind") || !card.at("kind").is_string() || index < 0) {
        throw std::runtime_error("通用企划卡结构或实例坐标无效");
    }
    const std::string card_id = card.at("card_id").get<std::string>();
    const int revision = card.at("revision").get<int>();
    Json instance = Json::object();
    const Json fixed = card.value("fixed", Json::object());
    const Json candidates = card.value("candidates", Json::object());
    const Json ranges = card.value("ranges", Json::object());
    const Json depends = card.value("depends", Json::array());
    const std::vector<std::string> fields = {
        "source_type", "blueprint_id", "scale", "tier", "episode_count", "genre",
        "target_quality", "name_head", "name_tail", "logline_head", "logline_tail"
    };
    for (std::size_t slot = 0; slot < fields.size(); ++slot) {
        const std::string& field = fields[slot];
        if (fixed.contains(field)) {
            instance[field] = fixed.at(field);
            continue;
        }
        const std::uint32_t roll = kernel::draw(seed, week, kernel::Stream::misc, purpose_generic_content(),
            static_cast<std::uint32_t>(index * 64 + static_cast<int>(slot)));
        if (candidates.contains(field)) {
            Json pool = candidates.at(field);
            if (!pool.is_array() || pool.empty()) throw std::runtime_error("通用企划卡候选池为空: " + field);
            for (const auto& rule : depends) {
                if (!rule.is_object() || rule.value("target_field", std::string{}) != field) continue;
                const std::string when_field = rule.value("when_field", std::string{});
                if (!instance.contains(when_field)) continue;
                bool when_matches = false;
                for (const auto& value : rule.value("when_in", Json::array())) {
                    if (value == instance.at(when_field)) { when_matches = true; break; }
                }
                if (!when_matches) continue;
                Json narrowed = Json::array();
                for (const auto& value : pool) {
                    for (const auto& allowed : rule.value("allow", Json::array())) {
                        if (value == allowed) { narrowed.push_back(value); break; }
                    }
                }
                pool = std::move(narrowed);
            }
            if (pool.empty()) throw std::runtime_error("通用企划卡条件依赖收窄后候选池为空: " + field);
            instance[field] = pool[static_cast<std::size_t>(roll % static_cast<std::uint32_t>(pool.size()))];
        } else if (ranges.contains(field)) {
            const Json range = ranges.at(field);
            if (!range.is_array() || range.size() != 2 || !range[0].is_number_integer() ||
                !range[1].is_number_integer() || range[1].get<int>() < range[0].get<int>()) {
                throw std::runtime_error("通用企划卡数值范围非法: " + field);
            }
            const int minimum = range[0].get<int>();
            const int maximum = range[1].get<int>();
            instance[field] = minimum + static_cast<int>(roll % static_cast<std::uint32_t>(maximum - minimum + 1));
        }
    }
    if (!instance.contains("blueprint_id") || !card.contains("blueprint_specs") ||
        !card.at("blueprint_specs").is_object() ||
        !card.at("blueprint_specs").contains(instance.at("blueprint_id").get<std::string>())) {
        throw std::runtime_error("通用企划卡无法推导已注册蓝图规格");
    }
    const Json& spec = card.at("blueprint_specs").at(instance.at("blueprint_id").get<std::string>());
    instance["scale"] = spec.at("scale");
    instance["tier"] = spec.at("tier");
    instance["episode_count"] = spec.at("episode_count");
    const Json derive = card.value("derive", Json::object());
    const auto join_fields = [&instance, &derive](const char* key) {
        if (!derive.contains(key) || !derive.at(key).is_array()) throw std::runtime_error(std::string("通用企划卡缺少 derive.") + key);
        std::string result;
        for (const auto& field_value : derive.at(key)) {
            if (!field_value.is_string()) throw std::runtime_error("通用企划卡推导字段名无效");
            const std::string field = field_value.get<std::string>();
            if (!instance.contains(field) || !instance.at(field).is_string()) throw std::runtime_error("通用企划卡推导字段缺失: " + field);
            result += instance.at(field).get<std::string>();
        }
        return result;
    };
    instance["name"] = join_fields("name");
    instance["logline"] = join_fields("logline");
    instance["id"] = card_id + "_r" + std::to_string(revision) + "_w" + std::to_string(week) +
                     "_i" + std::to_string(index) + "_s" + std::to_string(seed);
    instance["generic_card_id"] = card_id;
    instance["generic_revision"] = revision;
    instance["generic_seed"] = seed;
    instance["generic_week"] = week;
    instance["generic_index"] = index;
    for (const char* field : {"name", "source_type", "blueprint_id", "scale", "tier", "genre", "logline"}) {
        if (!instance.contains(field) || !instance.at(field).is_string() || instance.at(field).get<std::string>().empty()) {
            throw std::runtime_error(std::string("通用企划实例缺少必需字段: ") + field);
        }
    }
    if (!instance.at("episode_count").is_number_integer() || instance.at("episode_count").get<int>() < 1) {
        throw std::runtime_error("通用企划实例 episode_count 非法");
    }
    return instance;
}

// 改编企划卡来自固定 market_cards 与通用随机卡；经济和蓝图仍由 DEC-PROD-006 市场矩阵决定。
const std::vector<MarketProjectCard>& market_project_card_catalog() {
    static const std::vector<MarketProjectCard> catalog = [] {
        const Json bundle = Json::parse(apc::v4::projectcard::embedded_project_cards());
        if (!bundle.is_object() || bundle.value("schema_version", 0) != 2 ||
            !bundle.contains("market_cards") || !bundle.at("market_cards").is_array() || bundle.at("market_cards").empty()) {
            throw std::runtime_error("正式市场企划卡目录缺失或版本无效；禁止回退到临时标题生成");
        }
        std::vector<MarketProjectCard> parsed;
        for (const auto& raw : bundle.at("market_cards")) {
            for (const char* key : {"id", "name", "source_type", "scale", "tier", "genre", "logline", "blueprint_id"}) {
                if (!raw.is_object() || !raw.contains(key) || !raw.at(key).is_string() || raw.at(key).get<std::string>().empty()) {
                    throw std::runtime_error(std::string("正式市场企划卡缺少必需字段: ") + key);
                }
            }
            const std::string source = raw.at("source_type").get<std::string>();
            if (source != "manga" && source != "light_novel" && source != "game") {
                throw std::runtime_error("正式市场企划卡来源必须为 manga/light_novel/game");
            }
            parsed.push_back(MarketProjectCard{raw.at("id").get<std::string>(), raw.at("name").get<std::string>(), source,
                raw.at("scale").get<std::string>(), raw.at("tier").get<std::string>(), raw.at("genre").get<std::string>(),
                raw.at("logline").get<std::string>(), raw.at("blueprint_id").get<std::string>()});
        }
        std::sort(parsed.begin(), parsed.end(), [](const MarketProjectCard& a, const MarketProjectCard& b) { return a.id < b.id; });
        return parsed;
    }();
    return catalog;
}

const MarketProjectCard& market_project_card_by_id(const std::string& id) {
    const auto& catalog = market_project_card_catalog();
    const auto it = std::find_if(catalog.begin(), catalog.end(), [&id](const MarketProjectCard& card) { return card.id == id; });
    if (it == catalog.end()) throw std::runtime_error("开局市场企划卡不存在: " + id);
    return *it;
}

MarketProjectCard market_project_card_for(std::uint32_t seed, int week, int index,
                                            const std::string& scale, const std::string& tier) {
    std::vector<const MarketProjectCard*> eligible;
    for (const auto& card : market_project_card_catalog()) {
        if (card.scale == scale && card.tier == tier) eligible.push_back(&card);
    }
    std::vector<MarketProjectCard> generated;
    for (const auto& rule : generic_project_card_rules()) {
        if (rule.value("kind", std::string{}) != "market") continue;
        const Json instance = instantiate_generic_project_card(rule, seed, week, index);
        if (instance.at("scale").get<std::string>() != scale || instance.at("tier").get<std::string>() != tier) continue;
        const ScaleSpec* spec = find_scale_spec(scale, tier);
        if (spec == nullptr || std::string(spec->blueprint_id) != instance.at("blueprint_id").get<std::string>() ||
            spec->episodes != instance.at("episode_count").get<int>()) {
            throw std::runtime_error("通用市场企划卡蓝图规格与正式矩阵不一致");
        }
        const std::string source = instance.at("source_type").get<std::string>();
        if (source != "manga" && source != "light_novel" && source != "game") {
            throw std::runtime_error("通用市场企划卡来源必须为 manga/light_novel/game");
        }
        generated.push_back(MarketProjectCard{instance.at("id").get<std::string>(), instance.at("name").get<std::string>(),
            source, scale, tier, instance.at("genre").get<std::string>(), instance.at("logline").get<std::string>(),
            instance.at("blueprint_id").get<std::string>()});
    }
    if (!generated.empty() && kernel::draw(seed, week, kernel::Stream::misc, purpose_generic_content(),
        static_cast<std::uint32_t>(index * 64 + 63)) % 2 == 0) {
        const std::uint32_t pick = kernel::draw(seed, week, kernel::Stream::misc, purpose_generic_content(),
            static_cast<std::uint32_t>(index * 64 + 62));
        return generated[static_cast<std::size_t>(pick % static_cast<std::uint32_t>(generated.size()))];
    }
    if (eligible.empty()) throw std::runtime_error("正式市场企划卡缺少矩阵格内容: " + scale + "_" + tier);
    const std::uint32_t pick = kernel::draw(seed, week, kernel::Stream::market,
        purpose_market_project_card(), static_cast<std::uint32_t>(index));
    return *eligible[static_cast<std::size_t>(pick % static_cast<std::uint32_t>(eligible.size()))];
}
// C-17：热度档位的周坐标 purpose，与 scripts/lib/market-oracle.mjs 的 PURPOSE.heat 同名同值。
std::uint32_t purpose_heat() { return kernel::hash_text("heat"); }

// C-17：热度按 (seed, week, 维度) 坐标抽取四档，与 market-oracle.heatLevel 同式同坐标。
std::string heat_level_at(std::uint32_t seed, int week, const std::string& dimension) {
    const std::uint32_t pick = kernel::draw_below(seed, week, kernel::Stream::market, purpose_heat(),
                                                  kernel::hash_text(dimension), 4);
    return kHeatLevels[pick];
}
// #146：外部提案槽的抽取 purpose，与 scripts/lib/market-oracle.mjs 的 PURPOSE.proposal_gen 同名同值。
std::uint32_t purpose_proposal_gen() { return kernel::hash_text("proposal_gen"); }

// 候选行的固定回退顺序：按不可外包总量升序，保证小团队阶段总能产出可行企划。
std::vector<const ScaleSpec*> cell_ladder(const ScaleSpec& drawn) {
    std::vector<const ScaleSpec*> ladder{&drawn};
    // 高规格产能不可达时，先退回同矩阵格普通方案，再按不可外包量升序缩小规模。
    if (drawn.high_spec_blueprint_id != nullptr &&
        std::string(drawn.blueprint_id) == drawn.high_spec_blueprint_id) {
        if (const ScaleSpec* standard = find_scale_spec(drawn.scale, drawn.size)) {
            if (standard != &drawn) ladder.push_back(standard);
        }
    }
    std::vector<const ScaleSpec*> remaining;
    for (const auto& spec : kScaleSpecs) {
        if (&spec != &drawn && std::find(ladder.begin(), ladder.end(), &spec) == ladder.end()) {
            remaining.push_back(&spec);
        }
    }
    std::stable_sort(remaining.begin(), remaining.end(), [](const ScaleSpec* a, const ScaleSpec* b) {
        return blueprint_work_metrics(a->blueprint_id).non_outsourceable <
               blueprint_work_metrics(b->blueprint_id).non_outsourceable;
    });
    ladder.insert(ladder.end(), remaining.begin(), remaining.end());
    return ladder;
}

// 候选内子坐标 index*16+k，与 scripts/lib/market-oracle.mjs generateOffer 逐位一致：
// k0 保留为历史题材坐标（现由独立 market_project_card purpose 选择题材）；k1 矩阵行、k2 工作量微扰、k3 制作费微扰、k4 工期微扰、k5 IP 上门、
// k6 受众、k7 商业潜力、k8 声望门槛、k9 有效期、k10 高规格判定、k11 不可外包比例微扰、k12 电影格判定、k13 电影档位。
Json generate_offer(std::uint32_t seed, int week, int index, std::int64_t capacity_centiper_week,
                    int reputation_cap = 120) {
    const auto sub = [&](int k) {
        return kernel::draw(seed, week, kernel::Stream::market, purpose_offer_gen(),
                            static_cast<std::uint32_t>(index * 16 + k));
    };
    const std::string source_type =
        sub(5) % 100 < static_cast<std::uint32_t>(kIpVisitChancePercent) ? "ip_visit" : "market";
    const int week_delta = signed_delta(sub(4), kWeeksDeltaBound);
    const int drawn_scale = 1000 + 10 * signed_delta(sub(2), kWorkPctBound);
    const int non_out_pct = signed_delta(sub(11), kNonOutsourceablePctBound);

    // DEC-MARKET-003 硬校验在写入市场前执行：先把工作量微扰钳到可行上界（不低于 -8% 下界），
    // 仍不可行则按不可外包总量升序回退到更小矩阵行，最后用工期 +2 周上界重试。
    // 只消费已抽取坐标、不重抽，保证同 (seed, week, index) 恒定产出且槽位数不受过滤影响。
    // 电影使用独立子坐标，不改变 TV/OVA/短篇既有随机序列。
    const int movie_roll = static_cast<int>(sub(12) % 100);
    const bool draw_movie = movie_roll >= 38 && movie_roll < 52;
    const ScaleSpec& drawn = draw_movie
        ? kScaleSpecs[kMovieScaleSpecOffset + (sub(13) % 3)]
        : kScaleSpecs[sub(1) % kLegacyScaleSpecCount];
    ScaleSpec high_spec_candidate = drawn;
    const bool high_spec_requested = sub(10) % 100 < static_cast<std::uint32_t>(kHighSpecChancePercent) &&
                                     drawn.high_spec_blueprint_id != nullptr;
    if (high_spec_requested) {
        high_spec_candidate.blueprint_id = drawn.high_spec_blueprint_id;
        high_spec_candidate.budget = drawn.budget * kHighSpecBudgetPermille / 1000;
        high_spec_candidate.target_quality = std::min(100, drawn.target_quality + kHighSpecQualityBonus);
    }
    const ScaleSpec& first_candidate = high_spec_requested ? high_spec_candidate : drawn;
    const std::vector<const ScaleSpec*> ladder = cell_ladder(first_candidate);
    const std::vector<int> duration_passes = week_delta >= kWeeksDeltaBound
        ? std::vector<int>{week_delta}
        : std::vector<int>{week_delta, kWeeksDeltaBound};
    const ScaleSpec* picked_spec = &first_candidate;
    int picked_weeks = first_candidate.weeks + week_delta;
    int picked_scale = std::min(kScaleMaxPermille, drawn_scale);
    bool picked = false;
    for (int duration_delta : duration_passes) {
        for (const ScaleSpec* spec : ladder) {
            const int weeks = spec->weeks + duration_delta;
            for (int scale = std::min(kScaleMaxPermille, drawn_scale); scale >= kScaleMinPermille; scale -= 10) {
                if (capacity_reachable(*spec, scale, weeks, capacity_centiper_week, non_out_pct)) {
                    picked_spec = spec;
                    picked_weeks = weeks;
                    picked_scale = scale;
                    picked = true;
                    break;
                }
            }
            if (picked) break;
        }
        if (picked) break;
    }

    const MarketProjectCard content_card = market_project_card_for(seed, week, index, picked_spec->scale, picked_spec->size);
    const std::string& genre = content_card.genre;
    const BlueprintWork metrics = blueprint_work_metrics(picked_spec->blueprint_id);
    const std::int64_t total_work = metrics.total * picked_scale / 1000;
    // DEC-MARKET-003：不可外包比例 ±5% 独立坐标微扰。先按矩阵基准取整数，再按 k11 微扰，
    // 最后钳到 [100, total_work]；与 market-oracle.generateOffer 同式，非法企划不会出现。
    const std::int64_t base_non_out = metrics.non_outsourceable * picked_scale / 1000;
    const std::int64_t perturbed_non_out = (base_non_out * (100 + non_out_pct) + 50) / 100;
    const std::int64_t non_out = std::min(total_work, std::max<std::int64_t>(100, perturbed_non_out));
    const std::int64_t perturbed = picked_spec->budget * (100 + signed_delta(sub(3), kBudgetPctBound)) / 100 /
                                  kBudgetRoundYen * kBudgetRoundYen;
    const std::int64_t budget = std::max(perturbed, min_profitable_budget(total_work, non_out));
    const int deposit_rate = source_type == "ip_visit"
        ? kDepositIpPermille
        : picked_spec->deposit_rate_permille;
    const std::string id = "offer_" + hex32(purpose_offer_gen()) + "_" + std::to_string(week) + "_" + std::to_string(index);
    const bool high_spec = picked_spec->high_spec_blueprint_id != nullptr &&
                           std::string(picked_spec->blueprint_id) == picked_spec->high_spec_blueprint_id;
    // 高规格渠道收入潜力 ×1.15；仍按作品质量、热度、声望和渠道规则结算。
    const auto potential = [budget, high_spec](int permille) {
        return budget * permille * (high_spec ? kHighSpecReturnPermille : 1000) / 1000000;
    };
    return Json{{"id", id},
                {"name", content_card.name},
                {"source", "market"},
                {"genre", genre},
                {"scale", picked_spec->scale},
                {"tier", picked_spec->size},
                {"matrix_cell", picked_spec->cell},
                {"contract_budget", budget},
                {"duration_weeks", picked_weeks},
                {"target_quality", picked_spec->target_quality},
                {"audience_base", 1000 + static_cast<int>(sub(6) % 9000)},
                {"commercial_potential", static_cast<int>(sub(7) % 101)},
                {"channel_potentials", Json{{"domestic_streaming", potential(2000)},
                                            {"overseas", potential(1200)},
                                            {"merchandise", potential(1000)},
                                            {"music", potential(500)},
                                            {"tv", potential(500)},
                                            {"bd_dvd", potential(400)}}},
                {"channels_baseline", Json::array({"bd_dvd"})},
                {"allowed_modes", Json::array({"contract", "committee"})},
                {"committee_candidates", Json::array({"partner_tv", "partner_stream", "partner_pub"})},
                {"min_reputation", std::min(static_cast<int>(sub(8) % 120), reputation_cap)},
                {"required_works", Json::array()},
                {"blueprint_id", picked_spec->blueprint_id},
                {"episode_count", picked_spec->episodes},
                {"workload_scale_permille", picked_scale},
                {"total_work", total_work},
                {"non_outsourceable_work", non_out},
                {"origin", "market"},
                {"style", "standard"},
                {"offer_source_type", source_type},
                {"deposit_basis", budget},
                {"deposit_rate_permille", deposit_rate},
                {"deposit_amount", (budget / 1000) * deposit_rate + (budget % 1000) * deposit_rate / 1000},
                {"expires_week", week + kExpiryMin + static_cast<int>(sub(9) % static_cast<std::uint32_t>(kExpiryMax - kExpiryMin + 1))},
                {"locked_until", nullptr},
                {"lock_used", false},
                {"deposit_paid", 0}};
}

// #146：外部提案生成（weekly_market_step 消费）。字段形状与 create_custom_offer 的原创草稿一致，
// 采纳后可直接走 start_work 委员会模式；规模/预算沿用草稿基线，[PLACEHOLDER] 内容样本待 #59 标定。
// 坐标：stream=market，purpose=hash('proposal_gen')，候选内子坐标 k（k=0..7）。
Json generate_proposal(std::uint32_t seed, int week, const Json& partners, int draft_cost_permille = 1000) {
    const auto sub = [&](int k) {
        return kernel::draw(seed, week, kernel::Stream::market, purpose_proposal_gen(), static_cast<std::uint32_t>(k));
    };
    const std::string genre = kOfferGenres[sub(1) % 6];
    // 候选规模只包含已注册蓝图的四类；电影草稿映射到中型整片基准。
    const char* const kProposalScales[4] = {"ova", "short", "tv", "movie"};
    const std::string scale = kProposalScales[sub(2) % 4];
    const ScaleSpec& spec = *registered_spec_for_scale(scale);
    const char* const kProposalSources[4] = {"manga", "light_novel", "game", "original"};
    const std::string source = kProposalSources[sub(3) % 4];
    const char* const kProposalStyles[3] = {"normal", "meme", "ai"};
    const std::string style = kProposalStyles[sub(4) % 3];
    // M7 V1：planning_room 降低原创筹备预算消耗（[M7_TEMP]），默认 1000‰ 不改变基线。
    const std::int64_t budget = draft_budget(scale) * draft_cost_permille / 1000;
    const int weeks = draft_weeks(scale);
    const auto potential = [budget](int permille) { return budget * permille / 1000; };
    Json committee_candidates = Json::array();
    std::set<std::string> proposal_channels;
    for (const auto& partner : partners) {
        if (!partner.is_object() || partner.value("status", std::string{}) != "known") continue;
        if (!partner.contains("channels") || !partner.at("channels").is_array() || partner.at("channels").empty()) continue;
        if (proposal_channels.insert(partner.at("channels").front().get<std::string>()).second) {
            committee_candidates.push_back(partner.at("id"));
        }
    }
    return Json{{"id", "proposal_" + hex32(purpose_proposal_gen()) + "_" + std::to_string(week)},
                {"name", genre + "_proposal_" + std::to_string(week)},
                {"source", source},
                {"scale", scale},
                {"tier", spec.size},
                {"matrix_cell", spec.cell},
                {"style", style},
                {"genre", "original"},
                {"origin", "custom"},
                {"draft_status", "pending"},
                {"created_week", week},
                {"contract_budget", budget},
                {"duration_weeks", weeks},
                {"target_quality", 70},
                {"audience_base", 0},
                {"commercial_potential", 0},
                {"blueprint_id", spec.blueprint_id},
                {"episode_count", spec.episodes},
                {"workload_scale_permille", 1000},
                {"total_work", blueprint_work_metrics(spec.blueprint_id).total},
                {"non_outsourceable_work", blueprint_work_metrics(spec.blueprint_id).non_outsourceable},
                {"deposit_basis", budget},
                {"deposit_rate_permille", kDepositRegularPermille},
                {"deposit_amount", (budget / 1000) * kDepositRegularPermille +
                                   (budget % 1000) * kDepositRegularPermille / 1000},
                {"expires_week", kMaxWeek},
                {"locked_until", nullptr},
                {"lock_used", false},
                {"deposit_paid", 0},
                {"channel_potentials", Json{{"domestic_streaming", potential(2000)},
                                            {"overseas", potential(1200)},
                                            {"merchandise", potential(1000)},
                                            {"music", potential(500)},
                                            {"tv", potential(500)},
                                            {"bd_dvd", potential(400)}}},
                {"channels_baseline", Json::array({"domestic_streaming"})},
                {"allowed_modes", Json::array({"committee"})},
                {"committee_candidates", committee_candidates},
                {"min_reputation", 0},
                {"required_works", Json::array()},
                {"development_fee", 0},
                {"rules_status", "placeholder"}};
}

// 定金档位由来源分类决定（玩家不可切换）；基数取生成时固定的 deposit_basis，
// 后续预算调整不追溯。先除后乘，避免大基数在乘法阶段溢出；整数千分比向下取整。
std::int64_t offer_deposit_amount(const Json& offer) {
    if (offer.contains("deposit_amount") && offer.at("deposit_amount").is_number_integer()
        && offer.at("deposit_amount").get<std::int64_t>() >= 0) {
        return offer.at("deposit_amount").get<std::int64_t>();
    }
    const std::int64_t basis = offer.value("deposit_basis", static_cast<std::int64_t>(0));
    if (basis <= 0) return 0;
    const int rate = offer.value("deposit_rate_permille",
                                 offer.value("offer_source_type", std::string("market")) == "ip_visit"
                                     ? kDepositIpPermille
                                     : kDepositRegularPermille);
    constexpr std::int64_t divisor = 1000;
    return (basis / divisor) * rate + (basis % divisor) * rate / divisor;
}

std::string offer_deposit_entry_id(int week, const std::string& offer_id) {
    return "w" + std::to_string(week) + ".production." + offer_id + ".deposit";
}

bool is_offer_deposit_entry(const LedgerEntry& entry, const std::string& offer_id) {
    if (entry.category == "production" && !entry.work_id.has_value() &&
        entry.counterparty && *entry.counterparty == offer_id &&
        entry.memo == "定金锁定（到期不退）") {
        return true;
    }
    const std::string marker = ".production." + offer_id + ".deposit";
    return entry.id.find(marker) != std::string::npos;
}

std::vector<const LedgerEntry*> offer_deposit_entries(const GameState& state, const std::string& offer_id) {
    std::vector<const LedgerEntry*> entries;
    for (const auto& entry : state.finance.entries) {
        if (is_offer_deposit_entry(entry, offer_id)) entries.push_back(&entry);
    }
    return entries;
}

bool offer_in_lock(const Json& offer, int week) {
    return offer.contains("locked_until") && offer.at("locked_until").is_number_integer() &&
           week < offer.at("locked_until").get<int>();
}

// issue #6 A（R1）：市场竞争只做"机会挤压"——竞品不进结算、不改预算/工期/工作量，
// 只抬高同赛道企划的即时承接门槛（min_reputation），并受 DEC-MARKET-001 下限保护。
// 坐标复用已冻结的 (stream=market, purpose=offer_gen)，但落在槽位索引域之外
// （index ≥ kMarketCap*16），既不与任何企划坐标冲突，也不新增 purpose/流。
// 席位概率与挤压幅度 [M7_TEMP]；规则未冻结，草案决策包见 PR/PROGRESS（拟号 DEC-MARKET-006）。
Json competitor_roster(std::uint32_t seed, int week) {
    const auto sub = [&](int seat, int field) {
        return kernel::draw(seed, week, kernel::Stream::market, purpose_offer_gen(),
                            static_cast<std::uint32_t>(kMarketCap * 16 + seat * 4 + field));
    };
    Json roster = Json::array();
    for (int seat = 0; seat < kCompetitorSeats; ++seat) {
        if (static_cast<int>(sub(seat, 0) % 100) >= kCompetitorSeatChancePercent) continue;
        roster.push_back(Json{
            {"id", "competitor_" + hex32(purpose_offer_gen()) + "_" + std::to_string(week) + "_" + std::to_string(seat)},
            {"name", kCompetitorNames[sub(seat, 3) % kCompetitorNameCount]},
            {"focus_genre", kOfferGenres[sub(seat, 1) % 6]},
            {"pressure_permille", kCompetitorPressureBasePermille +
             static_cast<int>(sub(seat, 2) % kCompetitorPressureVariants) * kCompetitorPressureStepPermille}});
    }
    return roster;
}

// 逐槽挤压：只有未锁定、与竞品同赛道、门槛未到上界的企划受影响。
// 把"已可承接"压成"暂不可承接"前先查 DEC-MARKET-001 下限，守不住就跳过这次挤压；
// 只消费已抽取坐标、不重抽，保证同 (seed, week) 恒定产出与槽位数不变。
void apply_competition(Json& slots, Json& next, const Json& roster, int week, int reputation) {
    int acceptable = 0;
    for (const auto& offer : slots) {
        if (offer.is_object() && offer.value("min_reputation", 0) <= reputation) ++acceptable;
    }
    for (auto& offer : slots) {
        if (!offer.is_object()) continue;
        if (offer_in_lock(offer, week)) continue;  // 已付定金锁定的交易不受竞品挤压 [ASSUMPTION]
        const int base = offer.value("min_reputation", 0);
        if (base >= kMarketReputationCeiling) continue;
        int pressure = 0;
        for (const auto& rival : roster) {
            if (rival.value("focus_genre", std::string{}) == offer.value("genre", std::string{})) {
                pressure = std::max(pressure, rival.value("pressure_permille", 0));
            }
        }
        if (pressure <= 0) continue;
        const int bumped = std::min(kMarketReputationCeiling,
                                    base + (pressure + kReputationSqueezeDivisor - 1) / kReputationSqueezeDivisor);
        if (bumped <= base) continue;
        if (base <= reputation && bumped > reputation && acceptable - 1 < kMinimumAcceptableOffers) continue;
        offer["min_reputation"] = bumped;
        if (base <= reputation) --acceptable;
    }
    if (roster.empty()) return;  // 本轮无竞品：名册与轮次游标保持上一轮，前端据此显示"上次竞争"
    next["competitors"] = roster;
    next["last_competition_round"] = week;
}

// 周结算市场步（开局边界）：先释放到期锁定（定金不退），再自然过期（锁定期内受保护），
// 最后补满空槽——不是清空重抽，存活企划逐字段不变。
// core_slots 决定 DEC-MARKET-003 的产能可达上界，故补位结果随公司阶段变化。
// ---- 裁决二（issue #235）：员工原创提案通道 ----
//
// 只有 content/projects 里 source_type="original"、规模有已注册蓝图的企划卡会进这份内嵌目录
// （改编类与未注册蓝图卡由 scripts/build-project-catalog.mjs 在构建期就排除）。
// 与市场外部提案（#146）同规：占用时不重复堆叠，空槽按坐标确定性抽取；
// 玩家可采纳、修改（换规模/风格）或拒绝，采纳后走与 create_custom_offer 相同的草稿构造口径。
struct ProjectCard {
    std::string id;
    std::string name;
    std::string scale;
    std::string tier;
    std::string blueprint_id;
    std::string genre;
    std::string logline;
};

const std::vector<ProjectCard>& project_card_catalog() {
    static const std::vector<ProjectCard> catalog = [] {
        std::vector<ProjectCard> parsed;
        try {
            const Json bundle = Json::parse(apc::v4::projectcard::embedded_project_cards());
            for (const auto& raw : bundle.at("cards")) {
                parsed.push_back(ProjectCard{raw.value("id", std::string{}), raw.value("name", std::string{}),
                                             raw.value("scale", std::string{}), raw.value("tier", std::string{}),
                                             raw.value("blueprint_id", std::string{}), raw.value("genre", std::string{}),
                                             raw.value("logline", std::string{})});
            }
        } catch (const Json::exception&) {
            parsed.clear();   // 目录损坏时退化为「没有员工原创提案」，其余市场行为不受影响
        }
        std::sort(parsed.begin(), parsed.end(), [](const ProjectCard& left, const ProjectCard& right) { return left.id < right.id; });
        return parsed;
    }();
    return catalog;
}

std::uint32_t purpose_staff_proposal() { return kernel::hash_text("staff_proposal"); }
// [M7_TEMP] 提案节奏与展示窗口，标定归 #59/M7；与 scripts/lib/project-content.mjs 同值。
constexpr int kStaffProposalEveryWeeks = 3;
constexpr int kStaffProposalWindowWeeks = 4;

// 每周开场步：过期清理 → 占用保留 → 空槽按坐标补一条员工原创提案。
// 提案人取在册核心员工（按 id 定序，避免数组顺序影响结果），并排除与现有草稿重名的作品。
void refresh_staff_proposal(GameState& state, int week) {
    if (!state.market.is_object()) return;
    if (state.market.contains("staff_proposal") && state.market.at("staff_proposal").is_object()) {
        const int expires = state.market.at("staff_proposal").value("expires_week", 0);
        if (week < expires) return;
        state.market["staff_proposal"] = nullptr;
    }
    std::vector<ProjectCard> generated_cards;
    for (const auto& rule : generic_project_card_rules()) {
        if (rule.value("kind", std::string{}) != "original") continue;
        const Json instance = instantiate_generic_project_card(rule, state.seed, week, 0);
        const ScaleSpec* spec = find_scale_spec(instance.at("scale").get<std::string>(), instance.at("tier").get<std::string>());
        if (spec == nullptr || std::string(spec->blueprint_id) != instance.at("blueprint_id").get<std::string>() ||
            spec->episodes != instance.at("episode_count").get<int>()) {
            throw std::runtime_error("通用原创提案卡蓝图规格与正式矩阵不一致");
        }
        generated_cards.push_back(ProjectCard{instance.at("id").get<std::string>(), instance.at("name").get<std::string>(),
            instance.at("scale").get<std::string>(), instance.at("tier").get<std::string>(),
            instance.at("blueprint_id").get<std::string>(), instance.at("genre").get<std::string>(),
            instance.at("logline").get<std::string>()});
    }
    std::vector<const ProjectCard*> eligible;
    const bool draft_busy = state.market.contains("custom_offer") && state.market.at("custom_offer").is_object();
    for (const auto& card : project_card_catalog()) {
        if (draft_busy && state.market.at("custom_offer").value("name", std::string{}) == card.name) continue;
        eligible.push_back(&card);
    }
    for (const auto& card : generated_cards) {
        if (draft_busy && state.market.at("custom_offer").value("name", std::string{}) == card.name) continue;
        eligible.push_back(&card);
    }
    std::vector<std::string> proposers;
    for (const auto& member : state.staff) {
        if (member.employment == "core") proposers.push_back(member.id);
    }
    std::sort(proposers.begin(), proposers.end());
    // 原创草稿有基础声望门槛（DEC-PLAN-001），够不到门槛时不提出玩家接不了的提案。
    if (eligible.empty() || proposers.empty() || state.company.reputation < kDraftMinReputation) return;
    const std::uint32_t gate = kernel::draw(state.seed, week, kernel::Stream::market, purpose_staff_proposal(), 0);
    if (static_cast<int>(gate % static_cast<std::uint32_t>(kStaffProposalEveryWeeks)) != 0) return;
    const std::uint32_t card_roll = kernel::draw(state.seed, week, kernel::Stream::market, purpose_staff_proposal(), 1);
    const std::uint32_t staff_roll = kernel::draw(state.seed, week, kernel::Stream::market, purpose_staff_proposal(), 2);
    const ProjectCard& card = *eligible[static_cast<std::size_t>(card_roll % static_cast<std::uint32_t>(eligible.size()))];
    const std::string& proposer = proposers[static_cast<std::size_t>(staff_roll % static_cast<std::uint32_t>(proposers.size()))];
    state.market["staff_proposal"] = Json{{"id", "staff_proposal_" + std::to_string(week)},
                                          {"card_id", card.id},
                                          {"name", card.name},
                                          {"source", "original"},
                                          {"scale", card.scale},
                                          {"tier", card.tier},
                                          {"blueprint_id", card.blueprint_id},
                                          {"genre", card.genre},
                                          {"logline", card.logline},
                                          {"proposed_by", proposer},
                                          {"proposed_week", week},
                                          {"expires_week", week + kStaffProposalWindowWeeks}};
}

Json weekly_market_step(const Json& market, std::uint32_t seed, int week, int reputation, const Json& partners,
                        int core_slots, int draft_cost_permille = 1000, int keep_bonus = 0) {
    Json next = market;
    Json slots = Json::array();
    if (market.contains("slots") && market.at("slots").is_array()) {
        for (const auto& offer : market.at("slots")) {
            if (!offer.is_object()) continue;
            const bool has_lock = offer.contains("locked_until") && offer.at("locked_until").is_number_integer();
            if (has_lock && week >= offer.at("locked_until").get<int>()) continue;
            // M7 V1：planning_room 给本周恰好到期的企划一次确定性续期（强留名额 +1，[M7_TEMP]）。
            // 只对"本周到期且非锁定"的企划生效，keep_bonus=0 时逐位等价于基线。
            Json held = offer;
            if (keep_bonus > 0 && !offer_in_lock(offer, week) &&
                offer.value("expires_week", kMaxWeek) == week) {
                held["expires_week"] = week + keep_bonus;
            }
            if (week >= held.value("expires_week", kMaxWeek) && !offer_in_lock(held, week)) continue;
            slots.push_back(std::move(held));
        }
    }
    int acceptable = 0;
    for (const auto& offer : slots) {
        if (offer.value("min_reputation", 0) <= reputation) ++acceptable;
    }
    const int free = std::max(0, kMarketCap - static_cast<int>(slots.size()));
    for (int i = 0; i < free; ++i) {
        const int cap = acceptable < kMinimumAcceptableOffers ? reputation : kMarketReputationCeiling;
        slots.push_back(generate_offer(seed, week, i, capacity_centiper_week(core_slots), cap));
        if (cap <= reputation) ++acceptable;
    }
    // issue #6 A（R1）：补位完成后注入竞争（同赛道门槛上浮），由 apply_competition 内部
    // 复核 DEC-MARKET-001 的"至少两槽可立即承接"下限；竞品名册与轮次游标只在本轮有竞品时更新。
    apply_competition(slots, next, competitor_roster(seed, week), week, reputation);
    next["slots"] = std::move(slots);
    next["refresh_week"] = week;
    // C-17：热度四档必须有真实更新路径——按 (seed, week, 维度) 坐标逐周刷新，
    // 与 market-oracle.heatLevel 同式同坐标；档位未变的维度保留原 changed_week。
    Json heat = next.contains("heat") && next.at("heat").is_object() ? next.at("heat") : Json::object();
    for (const char* dimension : kHeatDimensions) {
        const std::string level = heat_level_at(seed, week, dimension);
        int changed_week = week;
        if (heat.contains(dimension) && heat.at(dimension).is_object() &&
            heat.at(dimension).value("level", std::string{}) == level) {
            changed_week = heat.at(dimension).value("changed_week", week);
        }
        heat[dimension] = Json{{"level", level}, {"changed_week", changed_week}};
    }
    next["heat"] = std::move(heat);
    // #146：外部提案槽——占用时保留既有提案（不重复堆叠）；空槽按坐标确定性抽取，
    // 未命中时显式落 nullptr（"本周期无提案"）。采纳/拒绝命令复用既有语义。
    if (!market.contains("proposal") || !market.at("proposal").is_object()) {
        const std::uint32_t roll = kernel::draw(seed, week, kernel::Stream::market, purpose_proposal_gen(), 0);
        if (static_cast<int>(roll % 100) < kProposalChancePercent) {
            next["proposal"] = generate_proposal(seed, week, partners, draft_cost_permille);
        } else {
            next["proposal"] = nullptr;
        }
    }
    return next;
}


}  // namespace

bool archive_allowed_fields(const Json& value, std::initializer_list<const char*> required,
                            std::initializer_list<const char*> optional) {
    if (!value.is_object()) return false;
    for (const char* field : required) {
        if (!value.contains(field)) return false;
    }
    for (auto item = value.begin(); item != value.end(); ++item) {
        const bool known = std::any_of(required.begin(), required.end(), [&item](const char* field) {
            return item.key() == field;
        }) || std::any_of(optional.begin(), optional.end(), [&item](const char* field) {
            return item.key() == field;
        });
        if (!known) return false;
    }
    return true;
}

bool archive_exact_fields(const Json& value, std::initializer_list<const char*> fields) {
    return archive_allowed_fields(value, fields, {});
}

bool archive_text(const Json& value) { return value.is_string() && !value.get_ref<const std::string&>().empty(); }

bool archive_integer(const Json& value, std::int64_t low, std::int64_t high = std::numeric_limits<std::int64_t>::max()) {
    if (!value.is_number_integer()) return false;
    if (value.is_number_unsigned()) {
        const auto number = value.get<std::uint64_t>();
        return number <= static_cast<std::uint64_t>(high) && static_cast<std::int64_t>(number) >= low;
    }
    const auto number = value.get<std::int64_t>();
    return number >= low && number <= high;
}

bool archive_add(std::int64_t& total, std::int64_t amount) {
    if (amount < 0 || total > std::numeric_limits<std::int64_t>::max() - amount) return false;
    total += amount;
    return true;
}

bool archive_subtract(std::int64_t& total, std::int64_t amount) {
    if (amount < 0 || total < std::numeric_limits<std::int64_t>::min() + amount) return false;
    total -= amount;
    return true;
}

bool checked_add(std::int64_t& total, std::int64_t amount) {
    if ((amount > 0 && total > std::numeric_limits<std::int64_t>::max() - amount)
        || (amount < 0 && total < std::numeric_limits<std::int64_t>::min() - amount)) return false;
    total += amount;
    return true;
}

std::string archive_rating_of(int score) {
    if (score >= 85) return "S";
    if (score >= 75) return "A";
    if (score >= 65) return "B";
    if (score >= 50) return "C";
    return "D";
}

bool archive_quality(const Json& value, const std::string& path, const std::function<void(const std::string&)>& error) {
    if (!archive_exact_fields(value, {"dims", "mean"})) {
        error("INV-22 " + path + " 必须精确包含 dims/mean");
        return false;
    }
    const Json& dims = value.at("dims");
    if (!archive_exact_fields(dims, {"story", "direction", "drawing", "animation", "art", "sound"})) {
        error("INV-22 " + path + ".dims 六维字段不完整或含未知字段");
        return false;
    }
    int sum = 0;
    for (int i = 0; i < kDimensionCount; ++i) {
        const Json& dimension = dims.at(kDimensions[static_cast<std::size_t>(i)]);
        if (!archive_integer(dimension, 0, 100)) {
            error("INV-22 " + path + ".dims 必须是 0..100 整数");
            return false;
        }
        sum += dimension.get<int>();
    }
    return archive_integer(value.at("mean"), 0, 100) && value.at("mean").get<int>() == (sum + 3) / 6;
}

bool archive_string_array(const Json& value, bool nonempty, const std::string& path,
                          const std::function<void(const std::string&)>& error) {
    if (!value.is_array() || (nonempty && value.empty())) {
        error("INV-22 " + path + " 必须是" + std::string(nonempty ? "非空" : "") + "数组");
        return false;
    }
    for (const auto& item : value) {
        if (!archive_text(item)) {
            error("INV-22 " + path + " 含空字符串");
            return false;
        }
    }
    return true;
}

std::vector<std::int64_t> archive_largest_remainder(const std::vector<std::int64_t>& weights,
                                                    std::int64_t total) {
    std::vector<std::int64_t> shares(weights.size(), 0);
    std::int64_t weight_sum = 0;
    for (const auto weight : weights) {
        if (weight < 0 || !archive_add(weight_sum, weight) || total < 0) return {};
    }
    if (total == 0 || weight_sum == 0) return shares;
    std::vector<std::pair<std::int64_t, std::size_t>> remainders;
    std::int64_t assigned = 0;
    for (std::size_t i = 0; i < weights.size(); ++i) {
        if (total != 0 && weights[i] > std::numeric_limits<std::int64_t>::max() / total) return {};
        const std::int64_t numerator = weights[i] * total;
        shares[i] = numerator / weight_sum;
        assigned += shares[i];
        remainders.emplace_back(numerator % weight_sum, i);
    }
    std::sort(remainders.begin(), remainders.end(), [](const auto& a, const auto& b) {
        return a.first != b.first ? a.first > b.first : a.second < b.second;
    });
    for (std::int64_t i = 0; i < total - assigned; ++i) {
        shares[remainders[static_cast<std::size_t>(i)].second] += 1;
    }
    return shares;
}

bool archive_work_record(const Json& record, const std::string& company_id, std::int64_t company_week,
                         const std::function<void(const std::string&, const char*)>& claim_id,
                         const std::function<void(const std::string&)>& error) {
    const std::string path = "archive.works[]";
    if (!archive_allowed_fields(record, {"id", "ip_id", "offer_id", "name", "source", "genre", "scale", "mode",
                                         "investment_percent", "start_week", "end_week", "end_reason", "status", "forced",
                                         "gate_completion_permille", "aborted_week", "penalty_paid", "quality", "quality_score", "rating",
                                         "commercial_revenue", "bd_gross", "bd_revenue", "committee_pool", "investor_share",
                                         "company_received", "finance_summary", "channel_breakdown", "episodes", "team",
                                         "outsourcing_summary", "rules_status"},
                                {"commercial_allocations", "fixed_prelaunch_cost", "fixed_prelaunch_cost_paid",
                                 "fixed_prelaunch_cost_waived"})) {
        error("INV-22 " + path + " 根字段缺失或含未知字段");
        return false;
    }
    if (!archive_text(record.at("id"))) {
        error("INV-22 archive.works[].id 不能为空");
        return false;
    }
    const std::string id = record.at("id").get<std::string>();
    claim_id(id, "archive");
    for (const char* key : {"offer_id", "name", "genre"}) {
        if (!archive_text(record.at(key))) { error("INV-22 " + path + "." + key + " 不能为空"); return false; }
    }
    if (!(record.at("ip_id").is_null() || archive_text(record.at("ip_id")))) {
        error("INV-22 archive.works[].ip_id 必须是非空字符串或 null: " + id);
        return false;
    }
    if (!archive_text(record.at("source")) || !one_of_text(record.at("source").get<std::string>(),
        {"publisher", "studio", "manga", "light_novel", "game", "original", "market"})) {
        error("INV-22 archive.works[].source 非法: " + id);
        return false;
    }
    if (!archive_text(record.at("scale")) || !one_of_text(record.at("scale").get<std::string>(), {"ova", "short", "tv", "movie"})
        || !archive_text(record.at("mode")) || !one_of_text(record.at("mode").get<std::string>(), {"contract", "committee"})) {
        error("INV-22 archive.works[].scale/mode 非法: " + id);
        return false;
    }
    if (!archive_integer(record.at("investment_percent"), 0, 100)
        || (record.at("mode") == "contract" ? record.at("investment_percent").get<int>() != 0
            : record.at("investment_percent").get<int>() < 10 || record.at("investment_percent").get<int>() % 10 != 0)) {
        error("INV-22 archive.works[].investment_percent 非法: " + id);
        return false;
    }
    if (!archive_integer(record.at("start_week"), 0, company_week) || !archive_integer(record.at("end_week"), 0, company_week)
        || record.at("end_week").get<std::int64_t>() < record.at("start_week").get<std::int64_t>()) {
        error("INV-22 archive.works[].周数越界或倒序: " + id);
        return false;
    }
    if (!archive_text(record.at("end_reason")) || !archive_text(record.at("status"))) {
        error("INV-22 archive.works[].end_reason/status 非法: " + id);
        return false;
    }
    const std::string end_reason = record.at("end_reason").get<std::string>();
    const std::string status = record.at("status").get<std::string>();
    const bool aborted = end_reason == "aborted";
    if (!one_of_text(end_reason, {"completed", "deadline", "company_closed", "aborted"})
        || !one_of_text(status, {"DELIVERED", "ABORTED"}) || !record.at("forced").is_boolean()
        || !archive_integer(record.at("gate_completion_permille"), 0, 1000)
        || !archive_integer(record.at("penalty_paid"), 0)
        || (aborted ? (status != "ABORTED" || !archive_integer(record.at("aborted_week"), 0, company_week)
                       || record.at("aborted_week").get<std::int64_t>() != record.at("end_week").get<std::int64_t>())
                    : (status != "DELIVERED" || !record.at("aborted_week").is_null()))
        || (end_reason == "completed" && (record.at("forced").get<bool>() || record.at("gate_completion_permille").get<int>() != 1000))) {
        error("INV-22 archive.works[].结束状态非法: " + id);
        return false;
    }
    if (!archive_quality(record.at("quality"), path + ".quality", error) || !archive_integer(record.at("quality_score"), 0, 105)
        || !archive_text(record.at("rating")) || record.at("rating").get<std::string>() != archive_rating_of(record.at("quality_score").get<int>())) {
        error("INV-22 archive.works[].quality/rating 非法: " + id);
        return false;
    }
    for (const char* key : {"commercial_revenue", "bd_gross", "bd_revenue", "committee_pool", "investor_share", "company_received"}) {
        if (!archive_integer(record.at(key), 0)) { error("INV-22 " + path + "." + key + " 必须为非负整数"); return false; }
    }
    const bool has_fixed_cost = record.contains("fixed_prelaunch_cost");
    const bool has_fixed_paid = record.contains("fixed_prelaunch_cost_paid");
    const bool has_fixed_waived = record.contains("fixed_prelaunch_cost_waived");
    const bool has_allocations = record.contains("commercial_allocations");
    if (has_fixed_cost != has_fixed_paid || has_fixed_paid != has_fixed_waived || has_fixed_cost != has_allocations) {
        error("INV-22 " + path + " M4 商业成本与分账字段必须整体存在或整体缺省: " + id);
        return false;
    }
    if (has_fixed_cost) {
        if (!archive_integer(record.at("fixed_prelaunch_cost"), 0) ||
            !archive_integer(record.at("fixed_prelaunch_cost_paid"), 0, record.at("fixed_prelaunch_cost").get<std::int64_t>()) ||
            !archive_integer(record.at("fixed_prelaunch_cost_waived"), 0)) {
            error("INV-22 " + path + ".fixed_prelaunch_cost* 非法: " + id);
            return false;
        }
        std::int64_t fixed_total = 0;
        if (!archive_add(fixed_total, record.at("fixed_prelaunch_cost_paid").get<std::int64_t>()) ||
            !archive_add(fixed_total, record.at("fixed_prelaunch_cost_waived").get<std::int64_t>()) ||
            fixed_total != record.at("fixed_prelaunch_cost").get<std::int64_t>()) {
            error("INV-22 " + path + ".fixed_prelaunch_cost 已付/豁免对账失败: " + id);
            return false;
        }
    }

    const Json& finance = record.at("finance_summary");
    {
        const Json& summary = record.at("outsourcing_summary");
        if (!archive_exact_fields(summary, {"contracts", "failed", "points", "spend"})) {
            error("INV-22 " + path + ".outsourcing_summary 必须精确包含 contracts/failed/points/spend");
            return false;
        }
        for (const char* key : {"contracts", "failed", "points", "spend"}) {
            if (!archive_integer(summary.at(key), 0)) {
                error("INV-22 " + path + ".outsourcing_summary." + key + " 必须是非负整数");
                return false;
            }
        }
        if (summary.at("failed").get<std::int64_t>() > summary.at("contracts").get<std::int64_t>()) {
            error("INV-22 " + path + ".outsourcing_summary.failed 不能超过 contracts");
            return false;
        }
        // 外包支出是项目直接成本的一部分，必须与 finance_summary.costs.outsourcing 对得上。
        if (finance.at("costs").value("outsourcing", static_cast<std::int64_t>(0)) !=
            summary.at("spend").get<std::int64_t>()) {
            error("INV-22 " + path + ".outsourcing_summary.spend 必须等于 costs.outsourcing");
            return false;
        }
    }
    if (!archive_exact_fields(finance, {"contract_received", "contract_refund", "investment_paid", "commercial_share", "bd_revenue",
                                        "success_reward", "penalty", "costs", "total_costs", "profit"})) {
        error("INV-22 archive.works[].finance_summary 根字段缺失或含未知字段: " + id);
        return false;
    }
    for (const char* key : {"contract_received", "contract_refund", "investment_paid", "commercial_share", "bd_revenue", "success_reward", "penalty", "total_costs"}) {
        if (!archive_integer(finance.at(key), 0)) { error("INV-22 archive.works[].finance_summary." + std::string(key) + " 必须为非负整数"); return false; }
    }
    if (finance.at("penalty").get<std::int64_t>() != record.at("penalty_paid").get<std::int64_t>()) {
        error("INV-22 archive.works[].penalty_paid 与 finance_summary.penalty 不一致: " + id);
        return false;
    }
    if (finance.at("bd_revenue").get<std::int64_t>() != record.at("bd_revenue").get<std::int64_t>()) {
        error("INV-22 archive.works[].finance_summary.bd_revenue 与根字段不一致: " + id);
        return false;
    }
    if (!archive_integer(finance.at("profit"), std::numeric_limits<std::int64_t>::min())
        || finance.at("bd_revenue").get<std::int64_t>() > finance.at("commercial_share").get<std::int64_t>()) {
        error("INV-22 archive.works[].finance_summary.profit/bd_revenue 非法: " + id);
        return false;
    }
    static const std::set<std::string> cost_categories{"salary", "production", "temporary", "outsourcing", "events",
                                                        "extension", "distribution", "penalty", "development"};
    if (!finance.at("costs").is_object()) { error("INV-22 archive.works[].finance_summary.costs 必须是对象"); return false; }
    std::int64_t costs_sum = 0;
    for (const auto& [category, amount] : finance.at("costs").items()) {
        if (cost_categories.find(category) == cost_categories.end() || !archive_integer(amount, 0)) {
            error("INV-22 archive.works[].finance_summary.costs 含未知类目或非法金额: " + id);
            return false;
        }
        if (!archive_add(costs_sum, amount.get<std::int64_t>())) {
            error("INV-22 archive.works[].finance_summary.costs 合计溢出: " + id);
            return false;
        }
    }
    auto commercial_share = finance.at("commercial_share").get<std::int64_t>();
    const auto success_reward = finance.at("success_reward").get<std::int64_t>();
    const auto total_costs = finance.at("total_costs").get<std::int64_t>();
    auto investment_paid = finance.at("investment_paid").get<std::int64_t>();
    auto contract_received = finance.at("contract_received").get<std::int64_t>();
    const auto contract_refund = finance.at("contract_refund").get<std::int64_t>();
    auto invested_cost = investment_paid;
    auto contract_total = contract_received;
    if (!archive_add(contract_received, commercial_share) || !archive_add(contract_received, success_reward)
        || !archive_add(invested_cost, total_costs) || !archive_add(contract_total, contract_refund)) {
        error("INV-22 archive.works[].finance_summary 对账溢出: " + id);
        return false;
    }
    auto company_total = commercial_share;
    auto expected_profit = contract_received;
    const bool profit_matches = archive_subtract(expected_profit, contract_refund)
        && archive_subtract(expected_profit, investment_paid) && archive_subtract(expected_profit, total_costs)
        && finance.at("profit").get<std::int64_t>() == expected_profit;
    if (costs_sum != total_costs || !profit_matches
        || !archive_add(company_total, success_reward) || company_total != record.at("company_received").get<std::int64_t>()) {
        error("INV-22 archive.works[].finance_summary 对账失败: " + id);
        return false;
    }
    if (has_fixed_cost && record.at("fixed_prelaunch_cost_paid").get<std::int64_t>() >
        finance.at("costs").value("distribution", static_cast<std::int64_t>(0))) {
        error("INV-22 archive.works[].fixed_prelaunch_cost_paid 不得超过 costs.distribution: " + id);
        return false;
    }

    const Json& channels = record.at("channel_breakdown");
    if (!channels.is_array()) { error("INV-22 archive.works[].channel_breakdown 必须是数组"); return false; }
    std::set<std::string> windows;
    std::int64_t revenue_sum = 0;
    std::int64_t company_sum = 0;
    std::int64_t bd_gross = 0;
    std::int64_t bd_revenue = 0;
    std::int64_t committee_pool = 0;
    std::int64_t non_bd_before_fixed_sum = 0;
    std::int64_t fixed_pool_deduction = 0;
    std::optional<bool> channel_m4_shape;
    for (const auto& channel : channels) {
        if (!archive_allowed_fields(channel, {"window", "potential", "quality_factor", "heat_factor", "reputation_factor",
                                              "tv_multiplier", "agency_fee_permille", "gross", "net", "revenue",
                                              "company_received", "owner"},
                                    {"channel_fee_permille", "channel_fee", "series_factor"})) {
            error("INV-22 archive.works[].channel_breakdown[] 根字段缺失或含未知字段: " + id);
            return false;
        }
        const bool has_fee_rate = channel.contains("channel_fee_permille");
        const bool has_fee = channel.contains("channel_fee");
        if (has_fee_rate != has_fee || (channel_m4_shape && *channel_m4_shape != has_fee_rate)) {
            error("INV-22 archive.works[].channel_breakdown[] M4 渠道费字段必须一致: " + id);
            return false;
        }
        channel_m4_shape = has_fee_rate;
        if (!archive_text(channel.at("window")) || !one_of_text(channel.at("window").get<std::string>(),
            {"domestic_streaming", "overseas", "merchandise", "music", "tv", "bd_dvd"})
            || !windows.insert(channel.at("window").get<std::string>()).second || !archive_integer(channel.at("potential"), 0)
            || !archive_integer(channel.at("quality_factor"), 0, kQualityFactorMax) || !archive_integer(channel.at("heat_factor"), 0, 2000)
            || !archive_integer(channel.at("reputation_factor"), 0, 2000) || !archive_integer(channel.at("tv_multiplier"), 0, 2000)
            || !archive_integer(channel.at("agency_fee_permille"), 0, 1000) || !archive_integer(channel.at("gross"), 0)
            || !archive_integer(channel.at("net"), 0, channel.at("gross").get<std::int64_t>())
            || !archive_integer(channel.at("revenue"), 0) || channel.at("revenue") != channel.at("gross")
            || !archive_integer(channel.at("company_received"), 0, channel.at("net").get<std::int64_t>())) {
            error("INV-22 archive.works[].channel_breakdown[] 字段或数值非法: " + id);
            return false;
        }
        const bool bd = channel.at("window") == "bd_dvd";
        if (channel.contains("series_factor") && !archive_integer(channel.at("series_factor"), 0, 2000)) {
            error("INV-22 archive.works[].channel_breakdown[].series_factor 非法: " + id);
            return false;
        }
        if (!archive_text(channel.at("owner")) || channel.at("owner").get<std::string>() != (bd ? "company" : "committee_pool")) {
            error("INV-22 archive.works[].channel_breakdown[].owner 非法: " + id);
            return false;
        }
        const auto gross = channel.at("gross").get<std::int64_t>();
        const auto net = channel.at("net").get<std::int64_t>();
        if (has_fee_rate) {
            if (!archive_integer(channel.at("channel_fee_permille"), 0, 10000) ||
                !archive_integer(channel.at("channel_fee"), 0, gross)) {
                error("INV-22 archive.works[].channel_breakdown[] 渠道费非法: " + id);
                return false;
            }
            const auto fee_rate = channel.at("channel_fee_permille").get<std::int64_t>();
            const auto channel_fee = channel.at("channel_fee").get<std::int64_t>();
            std::int64_t channel_fee_remainder = 0;
            if (channel_fee > gross ||
                ((bd || (channel.at("window") == "tv" && channel.at("agency_fee_permille").get<std::int64_t>() == 0)) &&
                 (fee_rate != 0 || channel_fee != 0)) ||
                mul_divmod(gross, fee_rate, 10000, &channel_fee_remainder) != channel_fee ||
                (channel.at("agency_fee_permille").get<std::int64_t>() > 0 &&
                 fee_rate != channel.at("agency_fee_permille").get<std::int64_t>() * 10)) {
                error("INV-22 archive.works[].channel_breakdown[] 渠道费非法或与代理费叠加: " + id);
                return false;
            }
            if (!bd) {
                const auto fixed_share = gross - channel_fee - net;
                if (!archive_add(non_bd_before_fixed_sum, gross - channel_fee) ||
                    !archive_add(fixed_pool_deduction, fixed_share)) {
                    error("INV-22 archive.works[].channel_breakdown[] 渠道对账溢出: " + id);
                    return false;
                }
            }
        }
        if (!archive_add(revenue_sum, gross) || !archive_add(company_sum, channel.at("company_received").get<std::int64_t>())
            || (bd && (!archive_add(bd_gross, gross) || !archive_add(bd_revenue, net)))
            || (!bd && !archive_add(committee_pool, net))) {
            error("INV-22 archive.works[].channel_breakdown 合计溢出: " + id);
            return false;
        }
    }
    if (!channels.empty() && channel_m4_shape.value_or(false) != has_fixed_cost) {
        error("INV-22 archive.works[].channel_breakdown 与 M4 成本字段不一致: " + id);
        return false;
    }
    if (has_fixed_cost && fixed_pool_deduction != std::min(record.at("fixed_prelaunch_cost_paid").get<std::int64_t>(),
                                                           non_bd_before_fixed_sum)) {
        error("INV-22 archive.works[].channel_breakdown 固定成本池扣除对账失败: " + id);
        return false;
    }
    if (revenue_sum != record.at("commercial_revenue").get<std::int64_t>() || company_sum != commercial_share
        || bd_gross != record.at("bd_gross").get<std::int64_t>() || bd_revenue != record.at("bd_revenue").get<std::int64_t>()
        || committee_pool != record.at("committee_pool").get<std::int64_t>()
        || record.at("investor_share").get<std::int64_t>() != committee_pool - (commercial_share - bd_revenue)) {
        error("INV-22 archive.works[].channel_breakdown 对账失败: " + id);
        return false;
    }

    if (has_allocations) {
        const auto& allocations = record.at("commercial_allocations");
        if (!allocations.is_array()) {
            error("INV-22 " + path + ".commercial_allocations 必须是数组: " + id);
            return false;
        }
        std::set<std::string> participant_ids;
        std::int64_t allocation_sum = 0;
        std::int64_t share_sum = 0;
        std::int64_t investor_sum = 0;
        std::optional<std::int64_t> company_allocation;
        std::optional<std::int64_t> company_share_bps;
        std::string previous_id;
        std::vector<std::int64_t> allocation_weights;
        std::vector<std::int64_t> allocation_amounts;
        for (const auto& allocation : allocations) {
            if (!archive_exact_fields(allocation, {"participant_id", "share_bps", "amount"}) ||
                !archive_text(allocation.at("participant_id")) || !archive_integer(allocation.at("share_bps"), 0, 10000) ||
                !archive_integer(allocation.at("amount"), 0)) {
                error("INV-22 " + path + ".commercial_allocations[] 非法: " + id);
                return false;
            }
            const std::string participant_id = allocation.at("participant_id").get<std::string>();
            if (!participant_ids.insert(participant_id).second || (!previous_id.empty() && participant_id <= previous_id)) {
                error("INV-22 " + path + ".commercial_allocations[] 必须按 participant_id 升序且不重复: " + id);
                return false;
            }
            previous_id = participant_id;
            const auto amount = allocation.at("amount").get<std::int64_t>();
            allocation_weights.push_back(allocation.at("share_bps").get<std::int64_t>());
            allocation_amounts.push_back(amount);
            if (!archive_add(allocation_sum, amount) || !archive_add(share_sum, allocation.at("share_bps").get<std::int64_t>())) {
                error("INV-22 " + path + ".commercial_allocations[] 合计溢出: " + id);
                return false;
            }
            if (participant_id == company_id) {
                company_allocation = amount;
                company_share_bps = allocation.at("share_bps").get<std::int64_t>();
            } else if (!archive_add(investor_sum, amount)) {
                error("INV-22 " + path + ".commercial_allocations[] 投资者合计溢出: " + id);
                return false;
            }
        }
        if (allocation_sum != record.at("committee_pool").get<std::int64_t>() || investor_sum != record.at("investor_share").get<std::int64_t>() ||
            (record.at("mode") == "committee"
                 ? (!company_allocation || share_sum != 10000 ||
                    *company_allocation != commercial_share - record.at("bd_revenue").get<std::int64_t>())
                 : (!allocations.empty() || share_sum != 0))) {
            error("INV-22 " + path + ".commercial_allocations 对账失败: " + id);
            return false;
        }
        const auto expected_allocations = archive_largest_remainder(
            allocation_weights, record.at("committee_pool").get<std::int64_t>());
        if (expected_allocations.size() != allocation_amounts.size() ||
            !std::equal(expected_allocations.begin(), expected_allocations.end(), allocation_amounts.begin()) ||
            (record.at("mode") == "committee" &&
             (!company_share_bps ||
              *company_share_bps != record.at("investment_percent").get<std::int64_t>() * 100))) {
            error("INV-22 " + path + ".commercial_allocations 最大余数或公司份额对账失败: " + id);
            return false;
        }
    }

    const Json& episodes = record.at("episodes");
    if (!episodes.is_array() || episodes.empty()) { error("INV-22 archive.works[].episodes 必须是非空数组"); return false; }
    std::set<std::string> episode_ids;
    for (const auto& episode : episodes) {
        // DEC-Q10-001：id/quality 必备；external_coverage_permille / grade_cap 为可选外包覆盖标注。
        static const std::set<std::string> kEpisodeAllowed{"id", "quality", "external_coverage_permille", "grade_cap"};
        const bool episode_keys = std::all_of(episode.items().begin(), episode.items().end(),
            [](const auto& field) { return kEpisodeAllowed.count(field.key()) > 0; });
        const bool cov_ok = !episode.contains("external_coverage_permille")
            || (episode.at("external_coverage_permille").is_number_integer()
                && episode.at("external_coverage_permille").get<int>() >= 0
                && episode.at("external_coverage_permille").get<int>() <= 1000);
        const bool cap_ok = !episode.contains("grade_cap")
            || (episode.at("grade_cap").is_string() && episode.at("grade_cap").get<std::string>() == "B");
        if (!episode.is_object() || !episode_keys || !episode.contains("id") || !episode.contains("quality")
            || !archive_text(episode.at("id")) || !cov_ok || !cap_ok
            || !episode_ids.insert(episode.at("id").get<std::string>()).second
            || !archive_quality(episode.at("quality"), path + ".episodes[].quality", error)) {
            error("INV-22 archive.works[].episodes[] 非法或重复: " + id +
                  " (object=" + std::to_string(static_cast<int>(episode.is_object())) +
                  ",keys=" + std::to_string(static_cast<int>(episode_keys)) +
                  ",id=" + std::to_string(static_cast<int>(episode.contains("id"))) +
                  ",q=" + std::to_string(static_cast<int>(episode.contains("quality"))) +
                  ",cov=" + std::to_string(static_cast<int>(cov_ok)) +
                  ",cap=" + std::to_string(static_cast<int>(cap_ok)) +
                  ",ep=" + (episode.is_object() && episode.contains("id") && episode.at("id").is_string() ? episode.at("id").get<std::string>() : std::string("?")) + ")");
            return false;
        }
    }
    const Json& team = record.at("team");
    if (!team.is_array()) { error("INV-22 archive.works[].team 必须是数组"); return false; }
    std::set<std::string> team_ids;
    for (const auto& member : team) {
        const bool has_employment = member.is_object() && member.contains("employment");
        const bool has_abilities = member.is_object() && member.contains("abilities");
        const bool has_supervisor = member.is_object() && member.contains("is_supervisor");
        const bool unknown_field = member.is_object() && std::any_of(member.items().begin(), member.items().end(), [](const auto& field) {
            const std::string& key = field.key();
            return key != "id" && key != "name" && key != "role" && key != "employment"
                && key != "abilities" && key != "is_supervisor";
        });
        if (!member.is_object() || member.size() < 3 || member.size() > 6 || unknown_field
            || !member.contains("id") || !member.contains("name") || !member.contains("role")
            || (has_employment != has_abilities || has_employment != has_supervisor)
            || !archive_text(member.at("id")) || !archive_text(member.at("name")) || !archive_text(member.at("role"))
            || (!one_of_text(member.at("role").get<std::string>(),
                {"director", "scriptwriter", "animation_director", "key_animator", "animator", "production_manager", "postproduction"})
                && !is_profession(member.at("role").get<std::string>()))
            || !team_ids.insert(member.at("id").get<std::string>()).second) {
            error("INV-22 archive.works[].team[] 非法或重复: " + id);
            return false;
        }
        if (has_employment) {
            if (!archive_text(member.at("employment"))
                || !one_of_text(member.at("employment").get<std::string>(), {"core", "temporary"})
                || !archive_exact_fields(member.at("abilities"),
                    {"planning", "direction", "original_art", "animation", "photography", "sound", "coordination"})
                || !member.at("is_supervisor").is_boolean()) {
                error("INV-22 archive.works[].team[] 详情非法: " + id);
                return false;
            }
            for (const char* ability : {"planning", "direction", "original_art", "animation", "photography", "sound", "coordination"}) {
                if (!archive_integer(member.at("abilities").at(ability), 0, 100)) {
                    error("INV-22 archive.works[].team[].abilities 越界: " + id);
                    return false;
                }
            }
        }
    }
    return archive_text(record.at("rules_status")) && record.at("rules_status") == "placeholder";
}

namespace {

constexpr int kCompanyQualityPoints = 20;
constexpr int kCompanyFinancePoints = 20;
constexpr int kCompanyInfluencePoints = 15;
constexpr int kCompanyAbilityPoints = 10;
constexpr int kCompanyMaturityPoints = 5;
constexpr int kCompanyTeamPoints = kCompanyAbilityPoints + kCompanyMaturityPoints;
constexpr int kCompanyMaxPoints = kCompanyQualityPoints + kCompanyFinancePoints + kCompanyInfluencePoints + kCompanyTeamPoints;
constexpr int kCompanyExperiencePerMaturityPoint = 200;
constexpr int kCompanyMasterpieceScore = 90;
constexpr int kCompanyPortfolioScore = 75;
constexpr int kCompanyCommercialOpeningMultiple = 5;
constexpr int kCompanyProfitOpeningMultiple = 2;
constexpr int kCompanyInfluenceAchievementTier = 5;
constexpr int kCompanyProductivityThreshold = 5;
constexpr const char* kCompanyEndingLevels[5] = {"D", "C", "B", "A", "S"};

int company_ending_level(const std::string& rating) {
    for (int index = 0; index < 5; ++index) if (rating == kCompanyEndingLevels[index]) return index;
    return 0;
}

int company_scaled_ratio(std::int64_t value, std::int64_t divisor, int maximum) {
    if (divisor <= 0) return value >= 0 ? maximum : 0;
    if (value <= 0) return 0;
    const std::int64_t whole = value / divisor;
    if (whole >= maximum) return maximum;
    const std::int64_t remainder = value % divisor;
    std::int64_t accumulated = 0;
    int fraction = 0;
    for (int step = 0; step < maximum && remainder > 0; ++step) {
        if (accumulated >= divisor - remainder) {
            accumulated -= divisor - remainder;
            ++fraction;
        } else {
            accumulated += remainder;
        }
    }
    return std::min(maximum, static_cast<int>(whole * maximum + fraction));
}

struct CommercialTotals {
    std::int64_t total_projects = 0;
    std::int64_t completed_projects = 0;
    std::int64_t unfinished_projects = 0;
    std::int64_t gross_revenue = 0;
    std::int64_t company_revenue = 0;
    std::int64_t project_profit = 0;
};

bool accumulate_commercial_record(const Json& record, CommercialTotals& totals) {
    if (!checked_add(totals.total_projects, 1)) return false;
    if (record.at("end_reason") != "aborted" && !record.at("forced").get<bool>()) {
        if (!checked_add(totals.completed_projects, 1)) return false;
    } else if (!checked_add(totals.unfinished_projects, 1)) {
        return false;
    }
    return archive_add(totals.gross_revenue, record.at("commercial_revenue").get<std::int64_t>())
        && archive_add(totals.company_revenue, record.at("finance_summary").at("commercial_share").get<std::int64_t>())
        && checked_add(totals.project_profit, record.at("finance_summary").at("profit").get<std::int64_t>());
}

bool build_commercial_records(const GameState& state, Json& result) {
    if ((state.finance.balance > 0 && state.finance.opening_funds < std::numeric_limits<std::int64_t>::min() + state.finance.balance)
        || (state.finance.balance < 0 && state.finance.opening_funds > std::numeric_limits<std::int64_t>::max() + state.finance.balance)) return false;
    CommercialTotals totals;
    Json records = Json::array();
    for (const auto& record : state.archive.at("works")) {
        if (!accumulate_commercial_record(record, totals)) return false;
        const bool completed = record.at("end_reason") != "aborted" && !record.at("forced").get<bool>();
        records.push_back(Json{{"work_id", record.at("id")}, {"name", record.at("name")}, {"mode", record.at("mode")},
                               {"start_week", record.at("start_week")}, {"end_week", record.at("end_week")},
                               {"end_reason", record.at("end_reason")}, {"forced", record.at("forced")}, {"completed", completed},
                               {"gross_revenue", record.at("commercial_revenue")},
                               {"company_revenue", record.at("finance_summary").at("commercial_share")},
                               {"project_profit", record.at("finance_summary").at("profit")},
                               {"cumulative_gross_revenue", totals.gross_revenue},
                               {"cumulative_company_revenue", totals.company_revenue},
                               {"cumulative_project_profit", totals.project_profit}});
    }
    result = Json{{"as_of_week", state.company.week}, {"records", std::move(records)},
                  {"totals", Json{{"total_projects", totals.total_projects},
                                   {"completed_projects", totals.completed_projects},
                                   {"unfinished_projects", totals.unfinished_projects},
                                   {"gross_revenue", totals.gross_revenue},
                                   {"company_revenue", totals.company_revenue},
                                   {"project_profit", totals.project_profit}}},
                  {"net_cash_change", state.finance.balance - state.finance.opening_funds}};
    return true;
}

std::string company_base_ending(int score) {
    if (score >= 56) return "S";
    if (score >= 48) return "A";
    if (score >= 36) return "B";
    if (score >= 24) return "C";
    return "D";
}

bool build_company_result(const GameState& state, Json& result) {
    if (state.company.status != "ended" || !state.company.end_reason
        || !one_of_text(*state.company.end_reason, {"voluntary", "time_limit", "bankrupt"})) return false;
    const std::string reason = *state.company.end_reason;
    if (reason == "time_limit" && state.company.week != kMaxWeek) return false;
    if ((state.finance.balance > 0 && state.finance.opening_funds < std::numeric_limits<std::int64_t>::min() + state.finance.balance)
        || (state.finance.balance < 0 && state.finance.opening_funds > std::numeric_limits<std::int64_t>::max() + state.finance.balance)) return false;
    const auto net_cash_change = state.finance.balance - state.finance.opening_funds;

    std::map<std::string, const Json*> records;
    std::map<std::string, std::vector<std::string>> member_work_ids;
    std::int64_t quality_sum = 0;
    CommercialTotals commercial;
    int best_score = -1;
    int best_finished_score = -1;
    const Json* best_record = nullptr;
    for (const auto& record : state.archive.at("works")) {
        const std::string id = record.at("id").get<std::string>();
        records.emplace(id, &record);
        for (const auto& member : record.at("team")) member_work_ids[member.at("id").get<std::string>()].push_back(id);
        const int score = record.at("quality_score").get<int>();
        if (!archive_add(quality_sum, score) || !accumulate_commercial_record(record, commercial)) return false;
        if (score > best_score) {
            best_score = score;
            best_record = &record;
        }
        if (record.at("end_reason") != "aborted" && !record.at("forced").get<bool>()) {
            best_finished_score = std::max(best_finished_score, score);
        }
    }
    const int total_projects = static_cast<int>(commercial.total_projects);
    const int completed_projects = static_cast<int>(commercial.completed_projects);
    const int unfinished_projects = static_cast<int>(commercial.unfinished_projects);
    const int average_quality = total_projects == 0 ? 0 : static_cast<int>(quality_sum / total_projects);
    const int quality_points = average_quality * kCompanyQualityPoints / 100;

    int finance_points = 10;
    if (net_cash_change > 0) {
        finance_points += company_scaled_ratio(net_cash_change, state.finance.opening_funds, 10);
    } else if (net_cash_change < 0) {
        if (state.finance.opening_funds <= 0) {
            finance_points = 0;
        } else {
            const std::uint64_t loss = static_cast<std::uint64_t>(-(net_cash_change + 1)) + 1;
            if (loss > static_cast<std::uint64_t>(std::numeric_limits<std::int64_t>::max())) {
                finance_points = 0;
            } else {
                finance_points = std::max(0, 10 - company_scaled_ratio(static_cast<std::int64_t>(loss), state.finance.opening_funds, 10));
            }
        }
    }

    const int reputation_band = reputation_tier(state.company.reputation);
    const int influence_points = 5 + std::min(5, reputation_band) + std::min(5, (completed_projects + 3) / 4);

    int core_staff_count = 0;
    int temporary_staff_count = 0;
    std::int64_t ability_sum = 0;
    std::int64_t experience_sum = 0;
    int revealed_dimensions = 0;
    int maxed_dimensions = 0;
    Json core_members = Json::array();
    const auto ability_values = [](const std::array<int, kAbilityCount>& values) {
        Json out = Json::object();
        for (int index = 0; index < kAbilityCount; ++index) out[kAbilities[static_cast<std::size_t>(index)]] = values[static_cast<std::size_t>(index)];
        return out;
    };
    for (const auto& member : state.staff) {
        if (member.employment == "temporary") {
            ++temporary_staff_count;
            continue;
        }
        ++core_staff_count;
        Json revealed = Json::object();
        Json maxed = Json::array();
        for (int index = 0; index < kAbilityCount; ++index) {
            const auto slot = static_cast<std::size_t>(index);
            if (!archive_add(ability_sum, member.abilities[slot]) || !archive_add(experience_sum, member.experience[slot])) return false;
            revealed[kAbilities[slot]] = member.revealed_potential[slot];
            if (member.revealed_potential[slot]) ++revealed_dimensions;
            if (member.abilities[slot] >= member.potential[slot]) {
                maxed.push_back(kAbilities[slot]);
                ++maxed_dimensions;
            }
        }
        const auto found_works = member_work_ids.find(member.id);
        const std::vector<std::string> empty_works;
        const auto& work_ids = found_works == member_work_ids.end() ? empty_works : found_works->second;
        Json representative = nullptr;
        int representative_score = -1;
        for (const auto& work_id : work_ids) {
            const auto record = records.find(work_id);
            if (record == records.end()) continue;
            const int score = record->second->at("quality_score").get<int>();
            if (score > representative_score) {
                representative_score = score;
                representative = work_id;
            }
        }
        core_members.push_back(Json{{"id", member.id}, {"name", member.name}, {"role", member.role},
                                    {"abilities", ability_values(member.abilities)}, {"experience", ability_values(member.experience)},
                                    {"revealed_potential", revealed}, {"maxed_dimensions", maxed},
                                    {"representative_work_id", representative}, {"works", work_ids}});
    }
    const int average_ability = core_staff_count == 0 ? 0 : static_cast<int>(ability_sum / (core_staff_count * kAbilityCount));
    const std::int64_t average_experience = core_staff_count == 0 ? 0 : experience_sum / core_staff_count;
    const int maturity_points = core_staff_count == 0 ? 0
        : static_cast<int>(std::min<std::int64_t>(kCompanyMaturityPoints,
            (average_experience + kCompanyExperiencePerMaturityPoint - 1) / kCompanyExperiencePerMaturityPoint));
    const int team_points = average_ability * kCompanyAbilityPoints / 100 + maturity_points;
    const int overall_score = quality_points + finance_points + influence_points + team_points;

    Json evaluations = Json::array();
    const auto evaluate = [&evaluations](const char* code, const char* label, const char* polarity) {
        evaluations.push_back(Json{{"code", code}, {"label", label}, {"polarity", polarity}});
    };
    int achievement_promotions = 0;
    const auto promote = [&achievement_promotions](int levels) { achievement_promotions = std::min(5, achievement_promotions + levels); };
    if (best_finished_score >= kCompanyMasterpieceScore) {
        evaluate("masterpiece", "诞生 S 级代表作", "positive");
        promote(2);
    }
    if (total_projects > 0 && average_quality >= kCompanyPortfolioScore) evaluate("quality_portfolio", "作品平均质量达到 A 档", "positive");
    if (commercial.company_revenue > 0 && commercial.company_revenue / kCompanyCommercialOpeningMultiple >= state.finance.opening_funds) {
        evaluate("commercial_success", "累计公司商业收入超过初始资金 5 倍", "positive");
        promote(1);
    }
    if (commercial.project_profit > 0 && commercial.project_profit / kCompanyProfitOpeningMultiple >= state.finance.opening_funds) {
        evaluate("sustainable_profit", "累计项目利润超过初始资金 2 倍", "positive");
        promote(1);
    }
    if (reputation_band >= kCompanyInfluenceAchievementTier) {
        evaluate("industry_influence", "声望达到 T5 及以上", "positive");
        promote(1);
    }
    if (experience_sum > 0 || revealed_dimensions > 0 || maxed_dimensions > 0) evaluate("team_growth", "核心团队仍有成长积累", "positive");
    if (completed_projects >= kCompanyProductivityThreshold) evaluate("productive_company", "正常完成至少 5 部作品", "positive");
    if (state.company.end_reason == "bankrupt") evaluate("bankruptcy", "资金链断裂，公司破产清算", "negative");
    if (net_cash_change < 0) evaluate("cash_burn", "公司现金净流出", "negative");
    if (unfinished_projects > 0) evaluate("unfinished_works", "存在未正常完成的作品", "negative");
    if (total_projects == 0) evaluate("no_deliveries", "没有形成作品归档", "negative");
    if (commercial.project_profit < 0) evaluate("project_losses", "累计项目利润为负", "negative");

    const std::string base_ending = reason == "bankrupt" ? "D" : company_base_ending(overall_score);
    const std::string ending = reason == "bankrupt" ? "D"
        : kCompanyEndingLevels[std::min(4, company_ending_level(base_ending) + achievement_promotions)];
    Json best_work = nullptr;
    if (best_record != nullptr) {
        best_work = Json{{"id", best_record->at("id")}, {"name", best_record->at("name")},
                         {"rating", best_record->at("rating")}, {"quality_score", best_score}, {"team", best_record->at("team")}};
    }

    Json highlights = Json::array();
    Json negatives = Json::array();
    if (best_record != nullptr) highlights.push_back("最佳作品：" + best_record->at("name").get<std::string>()
                                                      + "（" + archive_rating_of(best_score) + "）");
    if (total_projects > 0 && average_quality >= 75) highlights.push_back("作品平均质量达到 A 档");
    if (reason == "bankrupt") negatives.push_back("资金链断裂，公司破产清算");
    if (unfinished_projects > 0) negatives.push_back(std::to_string(unfinished_projects) + " 部作品未正常完成");

    result = Json{{"reason", reason}, {"weeks", state.company.week}, {"final_funds", state.finance.balance},
                  {"net_cash_change", net_cash_change}, {"total_projects", total_projects},
                  {"best_work_id", best_record == nullptr ? Json(nullptr) : Json(best_record->at("id"))},
                  {"rating", archive_rating_of(average_quality)},
                  {"overall", Json{{"score", overall_score}, {"max_score", kCompanyMaxPoints},
                                   {"quality", quality_points}, {"finance", finance_points}, {"influence", influence_points},
                                   {"team", team_points}, {"base_ending", base_ending},
                                   {"achievement_promotions", achievement_promotions}, {"ending", ending},
                                   {"evaluation_model", Json{{"id", "m5_company_v1"}, {"status", "candidate"}}}}},
                  {"commercial", Json{{"completed_projects", commercial.completed_projects}, {"unfinished_projects", commercial.unfinished_projects},
                                      {"gross_revenue", commercial.gross_revenue}, {"company_revenue", commercial.company_revenue},
                                      {"project_profit", commercial.project_profit}}},
                  {"reputation", state.company.reputation},
                  {"team", Json{{"core_staff_count", core_staff_count}, {"temporary_staff_count", temporary_staff_count},
                                {"average_ability", average_ability}, {"current_experience", experience_sum},
                                {"revealed_potential_dimensions", revealed_dimensions}, {"maxed_dimensions", maxed_dimensions},
                                {"core_members", core_members}}},
                  {"best_work", best_work}, {"evaluations", evaluations}, {"highlights", highlights}, {"negatives", negatives}};
    return true;
}

// 续作商业基础继承（GAME_RULES「前作积累与续作系数」、DEC-SERIES-001）：每部前作按只受质量影响的
// BD 兑现程度区间换算固定积累值（GAME_RULES 明确「BD 销量独立计算，只受作品质量影响；不直接套用
// 商业渠道、题材热度、公司声望或前作商业收入系数」，因此取渠道明细的 quality_factor，不用毛收入
// 除以潜力，否则热度/声望/前作系数会被复利进后续作品），最近三部按固定比例加权，
// 加权累计值映射为 -1/0/1/2/3 五档；更换主要题材降一档且不低于 -1，作品形式变化不影响。
// 差评只降低档位，不抹掉既有积累，也不做市场疲劳。
// 制作品质与作品评价独立计算，因此本系数只进入渠道毛收入。
// 区间门槛、权重与档位系数为 M7_TEMP，待 #65 IP 标定与 #54/#64 经济口径复核；无系列时为 1000‰ 中性。
constexpr int kSeriesFactorNeutral = 1000;
constexpr int kSeriesTierPermille[5] = {880, 1000, 1080, 1180, 1300};  // 档位 -1/0/1/2/3
constexpr int kSeriesAccWeights[3] = {600, 300, 100};                  // 最近→最远，只取三部前作
constexpr std::int64_t kSeriesBandRatioPermille[4] = {300, 550, 750, 900};
constexpr std::int64_t kSeriesTierBoundaries[4] = {800, 1600, 2400, 3200};

// 前作 BD 质量兑现率 = bd_dvd 渠道明细的 quality_factor（200-1040‰），落在区间里累计成 0-4 固定积累值。
int series_accumulation(const Json& record) {
    if (!record.contains("channel_breakdown") || !record.at("channel_breakdown").is_array()) return 0;
    std::int64_t realization = 0;
    for (const auto& line : record.at("channel_breakdown")) {
        if (line.is_object() && line.value("window", std::string{}) == "bd_dvd") {
            realization = line.value("quality_factor", std::int64_t{0});
            break;
        }
    }
    if (realization <= 0) return 0;
    int band = 0;
    for (const std::int64_t threshold : kSeriesBandRatioPermille) {
        if (realization >= threshold) ++band;
    }
    return band;
}

// prior_records 按交付先后给出同系列已完成作品，最后一项是最近一部；genre 是本部主要题材。
int series_base_factor(const std::vector<const Json*>& prior_records, const std::string& genre) {
    const int size = static_cast<int>(prior_records.size());
    if (size == 0) return kSeriesFactorNeutral;
    std::int64_t weighted = 0;
    std::int64_t weight_sum = 0;
    for (int offset = 0; offset < size && offset < 3; ++offset) {
        const auto& prior = *prior_records[static_cast<std::size_t>(size - 1 - offset)];
        weighted += static_cast<std::int64_t>(series_accumulation(prior)) * kSeriesAccWeights[static_cast<std::size_t>(offset)];
        weight_sum += kSeriesAccWeights[static_cast<std::size_t>(offset)];
    }
    const std::int64_t average_milli = (weighted * 1000 + weight_sum / 2) / weight_sum;
    int tier = -1;
    for (const std::int64_t boundary : kSeriesTierBoundaries) {
        if (average_milli >= boundary) ++tier;
    }
    const std::string prior_genre = prior_records[static_cast<std::size_t>(size - 1)]->value("genre", std::string{});
    if (!prior_genre.empty() && !genre.empty() && prior_genre != genre) tier = std::max(-1, tier - 1);
    return kSeriesTierPermille[static_cast<std::size_t>(tier + 1)];
}

// 交付结算时只从已冻结的 Archive 前缀派生，不新增状态所有权，也不回读在制项目事实。
int series_base_factor(const GameState& state, const std::optional<std::string>& ip_id, const std::string& genre) {
    if (!ip_id || !state.archive.is_object() || !state.archive.contains("series")
        || !state.archive.contains("works") || !state.archive.at("series").is_array()
        || !state.archive.at("works").is_array()) return kSeriesFactorNeutral;
    const Json* entry = nullptr;
    for (const auto& candidate : state.archive.at("series")) {
        if (candidate.is_object() && candidate.value("ip_id", std::string{}) == *ip_id) {
            entry = &candidate;
            break;
        }
    }
    if (entry == nullptr || !entry->contains("works") || !entry->at("works").is_array()) return kSeriesFactorNeutral;
    std::map<std::string, const Json*> records;
    for (const auto& record : state.archive.at("works")) {
        if (record.is_object() && record.contains("id") && record.at("id").is_string()) {
            records.emplace(record.at("id").get<std::string>(), &record);
        }
    }
    std::vector<const Json*> prior_records;
    for (const auto& work_id : entry->at("works")) {
        if (!work_id.is_string()) continue;
        const auto found = records.find(work_id.get<std::string>());
        if (found != records.end()) prior_records.push_back(found->second);
    }
    return series_base_factor(prior_records, genre);
}

}  // namespace

void validate_archive(const GameState& state, const std::function<void(const std::string&, const char*)>& claim_id,
                      const std::function<void(const std::string&)>& error) {
    const Json& archive = state.archive;
    if (!archive_exact_fields(archive, {"works", "series", "company_result"})) {
        error("INV-22 archive 必须精确包含 works/series/company_result");
        return;
    }
    if (!archive.at("works").is_array() || !archive.at("series").is_array()) {
        error("INV-22 archive.works/series 必须是数组");
        return;
    }
    std::map<std::string, const Json*> works;
    std::map<std::string, std::int64_t> distribution_costs;
    std::map<std::string, std::int64_t> prelaunch_costs;
    std::map<std::string, std::size_t> prelaunch_counts;
    for (const auto& entry : state.finance.entries) {
        if (!entry.work_id || entry.category != "distribution") continue;
        distribution_costs[*entry.work_id] += -entry.amount;
        const std::string suffix = ".distribution." + *entry.work_id + ".prelaunch";
        if (entry.id.size() >= suffix.size() &&
            entry.id.compare(entry.id.size() - suffix.size(), suffix.size(), suffix) == 0) {
            prelaunch_costs[*entry.work_id] += -entry.amount;
            ++prelaunch_counts[*entry.work_id];
        }
    }
    std::int64_t previous_end_week = 0;
    for (const auto& record : archive.at("works")) {
        if (!archive_work_record(record, state.company.id, state.company.week, claim_id, error)) continue;
        const std::string id = record.at("id").get<std::string>();
        const auto end_week = record.at("end_week").get<std::int64_t>();
        const auto& costs = record.at("finance_summary").at("costs");
        if (costs.value("distribution", static_cast<std::int64_t>(0)) != distribution_costs[id]) {
            error("INV-22 archive.works[].costs.distribution 与流水不一致: " + id);
        }
        const bool has_m4_cost = record.contains("fixed_prelaunch_cost");
        const auto paid = has_m4_cost ? record.at("fixed_prelaunch_cost_paid").get<std::int64_t>() : 0;
        if (prelaunch_counts[id] != (has_m4_cost && paid > 0 ? 1 : 0) || prelaunch_costs[id] != paid) {
            error("INV-22 archive.works[] 前置成本实付与流水不一致: " + id);
        }
        if (end_week < previous_end_week) error("INV-22 Archive 作品必须按交付周追加: " + id);
        previous_end_week = std::max(previous_end_week, end_week);
        works.emplace(id, &record);
    }
    std::map<std::string, const Json*> series_by_ip;
    std::set<std::string> listed_works;
    for (const auto& series : archive.at("series")) {
        if (!archive_exact_fields(series, {"ip_id", "title", "works", "last_week"}) || !archive_text(series.at("ip_id"))
            || !archive_text(series.at("title")) || !archive_integer(series.at("last_week"), 0, state.company.week)
            || !archive_string_array(series.at("works"), true, "archive.series[].works", error)) {
            error("INV-22 archive.series[] 根字段或类型非法");
            continue;
        }
        const std::string ip_id = series.at("ip_id").get<std::string>();
        if (!series_by_ip.emplace(ip_id, &series).second) { error("INV-22 archive.series[].ip_id 重复: " + ip_id); continue; }
        std::int64_t latest_week = 0;
        for (const auto& work_id_value : series.at("works")) {
            const std::string work_id = work_id_value.get<std::string>();
            const auto found = works.find(work_id);
            if (found == works.end() || found->second->at("end_reason") == "aborted" ||
                !found->second->contains("ip_id") || found->second->at("ip_id") != ip_id) {
                error("INV-22 archive.series[].works 引用不存在或 IP 不匹配: " + work_id);
                continue;
            }
            if (!listed_works.insert(work_id).second) { error("INV-22 作品只能归属一个系列: " + work_id); continue; }
            const auto end_week = found->second->at("end_week").get<std::int64_t>();
            if (end_week < latest_week) error("INV-22 archive.series[].works 必须按交付周追加: " + work_id);
            latest_week = std::max(latest_week, end_week);
        }
        if (series.at("last_week").get<std::int64_t>() != latest_week) error("INV-22 archive.series[].last_week 不等于最后交付周: " + ip_id);
    }
    for (const auto& [id, record] : works) {
        if (record->at("end_reason") != "aborted" && !record->at("ip_id").is_null() &&
            (series_by_ip.find(record->at("ip_id").get<std::string>()) == series_by_ip.end()
             || listed_works.find(id) == listed_works.end())) {
            error("INV-22 带 ip_id 的作品必须且只能归属一个系列: " + id);
        }
    }
    // series_factor 是交付时从系列前缀冻结事实派生的商业基数，缺省即中性，存在时必须整组出现且可精确重算。
    for (const auto& [id, record] : works) {
        const auto& channels = record->at("channel_breakdown");
        int with_factor = 0;
        for (const auto& channel : channels) {
            if (channel.contains("series_factor")) ++with_factor;
        }
        if (with_factor == 0) continue;
        if (with_factor != static_cast<int>(channels.size())) {
            error("INV-22 archive.works[].channel_breakdown[].series_factor 必须整组存在或整体缺省: " + id);
            continue;
        }
        std::vector<const Json*> prior_records;
        if (!record->at("ip_id").is_null()) {
            const auto entry = series_by_ip.find(record->at("ip_id").get<std::string>());
            if (entry != series_by_ip.end()) {
                for (const auto& work_id_value : entry->second->at("works")) {
                    const std::string prior_id = work_id_value.get<std::string>();
                    if (prior_id == id) break;
                    const auto prior = works.find(prior_id);
                    if (prior != works.end()) prior_records.push_back(prior->second);
                }
            }
        }
        const int expected = series_base_factor(prior_records, record->value("genre", std::string{}));
        for (const auto& channel : channels) {
            if (channel.at("series_factor").get<int>() != expected) {
                error("INV-22 archive.works[].channel_breakdown[].series_factor 与系列前作 BD 积累档位不一致: " + id);
                break;
            }
        }
    }

    const Json& result = archive.at("company_result");
    if (result.is_null()) return;
    if (state.company.status != "ended") {
        error("INV-22 archive.company_result 只能存在于 ended 状态");
        return;
    }
    if (!archive_exact_fields(result, {"reason", "weeks", "final_funds", "net_cash_change", "total_projects", "best_work_id", "rating",
                                       "overall", "commercial", "reputation", "team", "best_work", "evaluations", "highlights", "negatives"})) {
        error("INV-22 archive.company_result 根字段缺失或含未知字段");
        return;
    }
    if (works.size() != archive.at("works").size()) {
        error("INV-22 archive.company_result 无法从有效作品归档重算");
        return;
    }
    Json expected;
    if (!build_company_result(state, expected)) {
        error("INV-22 archive.company_result 累计值溢出");
        return;
    }
    if (result != expected) error("INV-22 archive.company_result 必须与公司状态、Archive 和员工终局快照精确一致");
}

void validate_vendors(const GameState& state,
                      const std::function<void(const std::string&, const char*)>& claim_id,
                      const std::function<void(const std::string&)>& error) {
    std::map<std::string, const Json*> suppliers;
    std::map<std::string, std::int64_t> active_capacity;
    for (const auto& supplier : state.suppliers) {
        if (!archive_exact_fields(supplier, {"id", "name", "specialties", "capacity_per_week", "quality", "speed",
                                             "price_per_unit", "reliability", "unlocked_week"})) {
            error("INV-01 Supplier 根字段缺失或含未知字段");
            continue;
        }
        if (!archive_text(supplier.at("id")) || !archive_text(supplier.at("name"))) {
            error("INV-01 Supplier id/name 必须是非空字符串");
            continue;
        }
        const std::string id = supplier.at("id").get<std::string>();
        claim_id(id, "supplier");
        suppliers.emplace(id, &supplier);
        const auto& specialties = supplier.at("specialties");
        if (!specialties.is_array() || specialties.empty()) {
            error("INV-01 Supplier.specialties 必须是非空数组: " + id);
        } else {
            std::set<std::string> seen;
            for (const auto& specialty : specialties) {
                if (!specialty.is_string() || ability_index(specialty.get<std::string>()) < 0 ||
                    !seen.insert(specialty.get<std::string>()).second) {
                    error("INV-01 Supplier.specialties 含非法或重复能力: " + id);
                }
            }
        }
        for (const char* key : {"capacity_per_week", "quality", "speed", "price_per_unit", "reliability", "unlocked_week"}) {
            if (!supplier.at(key).is_number_integer()) {
                error("INV-01 Supplier." + std::string(key) + " 必须是整数: " + id);
            }
        }
        if (!archive_integer(supplier.at("capacity_per_week"), 1)) {
            error("INV-01 Supplier.capacity_per_week 必须为正: " + id);
        }
        if (!archive_integer(supplier.at("quality"), 0, 100) || !archive_integer(supplier.at("reliability"), 0, 100)) {
            error("INV-01 Supplier.quality/reliability 必须在 0..100: " + id);
        }
        if (!archive_integer(supplier.at("speed"), 0) || !archive_integer(supplier.at("price_per_unit"), 0)) {
            error("INV-01 Supplier.speed/price_per_unit 不能为负: " + id);
        }
        if (!archive_integer(supplier.at("unlocked_week"), 0, kMaxWeek)) {
            error("INV-01 Supplier.unlocked_week 越界: " + id);
        }
    }

    std::map<std::string, std::int64_t> delivered_by_item;
    std::map<std::string, std::int64_t> reserved_by_item;
    for (const auto& contract : state.contracts) {
        if (!archive_exact_fields(contract, {"id", "supplier_id", "work_id", "episode_id", "item_id", "ability", "mode",
                                             "work_total", "work_done", "weekly_cap", "fee_total", "fee_paid",
                                             "signed_week", "due_week", "status"})) {
            error("INV-01 OutsourceContract 根字段缺失或含未知字段");
            continue;
        }
        bool valid = true;
        for (const char* key : {"id", "supplier_id", "work_id", "item_id", "ability", "mode", "status"}) {
            if (!archive_text(contract.at(key))) {
                error("INV-01 OutsourceContract." + std::string(key) + " 必须是非空字符串");
                valid = false;
            }
        }
        if (!contract.at("episode_id").is_null() && !archive_text(contract.at("episode_id"))) {
            error("INV-01 OutsourceContract.episode_id 必须是非空字符串或 null");
            valid = false;
        }
        for (const char* key : {"work_total", "work_done", "weekly_cap", "fee_total", "fee_paid", "signed_week", "due_week"}) {
            if (!archive_integer(contract.at(key), 0)) {
                error("INV-01 OutsourceContract." + std::string(key) + " 必须是非负 int64 整数");
                valid = false;
            }
        }
        if (!valid) continue;
        const std::string id = contract.at("id").get<std::string>();
        claim_id(id, "contract");
        if (ability_index(contract.at("ability").get<std::string>()) < 0 ||
            !one_of_text(contract.at("mode").get<std::string>(), {"normal", "emergency"}) ||
            !one_of_text(contract.at("status").get<std::string>(), {"active", "delivered", "failed"})) {
            error("INV-01 OutsourceContract ability/mode/status 非法: " + id);
        }
        const auto work_total = contract.at("work_total").get<std::int64_t>();
        const auto work_done = contract.at("work_done").get<std::int64_t>();
        const auto weekly_cap = contract.at("weekly_cap").get<std::int64_t>();
        const auto fee_total = contract.at("fee_total").get<std::int64_t>();
        const auto fee_paid = contract.at("fee_paid").get<std::int64_t>();
        const auto signed_week = contract.at("signed_week").get<std::int64_t>();
        const auto due_week = contract.at("due_week").get<std::int64_t>();
        if (work_total <= 0 || work_done < 0 || work_done > work_total || weekly_cap <= 0 ||
            fee_total < 0 || fee_paid < 0 || fee_paid > fee_total ||
            signed_week < 0 || signed_week > state.company.week || due_week < signed_week || due_week > kMaxWeek) {
            error("INV-01 OutsourceContract 工作量/费用/周期越界: " + id);
        }

        const std::string supplier_id = contract.at("supplier_id").get<std::string>();
        const auto supplier = suppliers.find(supplier_id);
        if (supplier == suppliers.end()) {
            error("INV-20 OutsourceContract.supplier_id 不存在: " + id + "/" + supplier_id);
        } else {
            const auto& specialties = supplier->second->at("specialties");
            const std::string ability = contract.at("ability").get<std::string>();
            if (!archive_integer(supplier->second->at("unlocked_week"), 0, kMaxWeek) ||
                signed_week < supplier->second->at("unlocked_week").get<std::int64_t>() || !specialties.is_array() ||
                std::none_of(specialties.begin(), specialties.end(), [&ability](const Json& value) {
                    return value.is_string() && value.get<std::string>() == ability;
                })) {
                error("INV-20 OutsourceContract 供应商未解锁或专业不匹配: " + id + "/" + supplier_id);
            }
        }

        const Project* owner = find_work(state, contract.at("work_id").get<std::string>());
        if (owner == nullptr) {
            error("INV-20 OutsourceContract.work_id 不存在: " + id);
            continue;
        }
        if (contract.at("status").get<std::string>() == "active" && owner->status != "producing") {
            error("INV-20 active OutsourceContract 必须归属 producing 项目: " + id);
        }
        const WorkItem* item = nullptr;
        const std::string item_id = contract.at("item_id").get<std::string>();
        for (const auto& common : owner->common.items) {
            if (common.id == item_id) item = &common;
        }
        const bool common_item = item != nullptr;
        const Json& episode_id = contract.at("episode_id");
        for (const auto& episode : owner->episodes) {
            for (const auto& stage : episode.stages) {
                for (const auto& stage_item : stage.items) {
                    if (stage_item.id == item_id) {
                        item = &stage_item;
                        if (!episode_id.is_string() || episode_id.get<std::string>() != episode.id) {
                            error("INV-20 OutsourceContract.episode_id 与工作项容器不一致: " + id);
                        }
                    }
                }
            }
        }
        if (item == nullptr) {
            error("INV-20 OutsourceContract.item_id 不属于同一项目: " + id + "/" + item_id);
            continue;
        }
        if ((common_item && !episode_id.is_null()) || (!common_item && !episode_id.is_string())) {
            error("INV-20 OutsourceContract.episode_id 与公共/单集工作项不一致: " + id);
        }
        if (item->ability != contract.at("ability").get<std::string>()) {
            error("INV-20 OutsourceContract.ability 与工作项不一致: " + id);
        }
        if (!item->outsourceable || common_item || item->is_gate) {
            error("INV-20 OutsourceContract 只能承接可外包的 episode 非门槛工作项: " + id + "/" + item_id);
        }
        if (work_done > item->work_done) {
            error("INV-20 外包 work_done 不能超过工作项已完成量: " + id);
        }
        auto& delivered = delivered_by_item[item_id];
        if (!archive_add(delivered, work_done) || delivered > item->work_total) {
            error("INV-20 同一工作项累计外包交付超过 work_total 或汇总溢出: " + item_id);
        }
        const auto& status = contract.at("status").get<std::string>();
        auto& reserved = reserved_by_item[item_id];
        if (!archive_add(reserved, status == "active" ? work_total : work_done) || reserved > item->work_total) {
            error("INV-20 同一工作项外包预留量超过 work_total 或汇总溢出: " + item_id);
        }
        if (status == "active") {
            auto& used = active_capacity[supplier_id];
            if (!archive_add(used, weekly_cap)) {
                error("INV-19 供应商 active weekly_cap 汇总溢出: " + supplier_id);
            } else if (supplier != suppliers.end() && archive_integer(supplier->second->at("capacity_per_week"), 1) &&
                       used > supplier->second->at("capacity_per_week").get<std::int64_t>()) {
                error("INV-19 供应商 active weekly_cap 总和超过 capacity_per_week: " + supplier_id);
            }
        }
    }
}

bool partnership_channel(const std::string& channel) {
    return one_of_text(channel, {"domestic_streaming", "overseas", "merchandise", "music", "tv", "publishing"});
}

void validate_partnerships(const GameState& state,
                           const std::function<void(const std::string&, const char*)>& claim_id,
                           const std::function<void(const std::string&)>& error) {
    std::map<std::string, const Json*> partners;
    std::map<std::string, const Json*> committees;
    std::map<std::string, const Json*> archived_works;
    if (state.archive.is_object() && state.archive.contains("works") && state.archive.at("works").is_array()) {
        for (const auto& record : state.archive.at("works")) {
            if (record.is_object() && archive_text(record.value("id", Json{}))) {
                archived_works.emplace(record.at("id").get<std::string>(), &record);
            }
        }
    }

    for (const auto& partner : state.partners) {
        if (!archive_exact_fields(partner, {"id", "name", "type", "channels", "prestige", "relationship", "history", "status"})) {
            error("INV-01 Partner 根字段缺失或含未知字段");
            continue;
        }
        if (!archive_text(partner.at("id")) || !archive_text(partner.at("name"))) {
            error("INV-01 Partner id/name 必须是非空字符串");
            continue;
        }
        const std::string id = partner.at("id").get<std::string>();
        claim_id(id, "partner");
        partners.emplace(id, &partner);
        if (!archive_text(partner.at("type")) || !one_of_text(partner.at("type").get<std::string>(),
            {"tv", "publisher", "toy", "music", "streaming", "studio"})) {
            error("INV-01 Partner.type 非法: " + id);
        }
        if (!archive_integer(partner.at("prestige"), 0)) {
            error("INV-01 Partner.prestige 必须为非负整数: " + id);
        }
        if (!archive_integer(partner.at("relationship"), 0, 100)) {
            error("INV-01 Partner.relationship 越界: " + id);
        }
        if (!archive_text(partner.at("status")) || !one_of_text(partner.at("status").get<std::string>(), {"known", "unavailable"})) {
            error("INV-01 Partner.status 非法: " + id);
        }
        if (!partner.at("channels").is_array() || partner.at("channels").empty()) {
            error("INV-01 Partner.channels 必须是非空数组: " + id);
        } else {
            std::set<std::string> channels;
            for (const auto& channel : partner.at("channels")) {
                if (!channel.is_string() || !partnership_channel(channel.get<std::string>()) ||
                    !channels.insert(channel.get<std::string>()).second) {
                    error("INV-13 Partner.channels 非法、重复或包含 BD: " + id);
                }
            }
        }
        if (!partner.at("history").is_array()) {
            error("INV-13 Partner.history 必须是数组: " + id);
            continue;
        }
        std::int64_t previous_week = 0;
        for (const auto& entry : partner.at("history")) {
            if (!archive_exact_fields(entry, {"week", "work_id", "delta", "reason"}) ||
                !archive_integer(entry.at("week"), 0, state.company.week) ||
                !archive_text(entry.at("work_id")) || !archive_integer(entry.at("delta"), -100, 100) ||
                !archive_text(entry.at("reason"))) {
                error("INV-13 Partner.history[] 字段或数值非法: " + id);
                continue;
            }
            const std::string work_id = entry.at("work_id").get<std::string>();
            const auto record = archived_works.find(work_id);
            if (record == archived_works.end()) {
                error("INV-13 Partner.history 引用未归档作品: " + id + "/" + work_id);
            } else if (!record->second->contains("end_week") ||
                       !archive_integer(record->second->at("end_week"), 0, state.company.week)) {
                error("INV-13 Partner.history 作品交付周非法: " + id + "/" + work_id);
            } else if (record->second->at("end_week").get<std::int64_t>() != entry.at("week").get<std::int64_t>()) {
                error("INV-13 Partner.history 周必须与作品交付周一致: " + id + "/" + work_id);
            }
            if (entry.at("week").get<std::int64_t>() < previous_week) {
                error("INV-13 Partner.history 必须按合作周追加: " + id);
            }
            previous_week = std::max(previous_week, entry.at("week").get<std::int64_t>());
        }
    }

    std::set<std::string> committee_works;
    for (const auto& committee : state.committees) {
        if (!archive_exact_fields(committee, {"id", "work_id", "members", "formed_week", "status", "closed_week"})) {
            error("INV-01 Committee 根字段缺失或含未知字段");
            continue;
        }
        if (!archive_text(committee.at("id")) || !archive_text(committee.at("work_id"))) {
            error("INV-01 Committee id/work_id 必须是非空字符串");
            continue;
        }
        const std::string id = committee.at("id").get<std::string>();
        const std::string work_id = committee.at("work_id").get<std::string>();
        claim_id(id, "committee");
        committees.emplace(id, &committee);
        if (!committee_works.insert(work_id).second) {
            error("INV-13 同一作品存在多个委员会: " + work_id);
        }
        std::optional<bool> member_share_shape;
        std::int64_t member_share_sum = 0;
        if (!committee.at("members").is_array()) {
            error("INV-13 Committee.members 必须是数组: " + id);
        } else if (committee.at("members").empty()) {
            const Project* member_work = find_work(state, work_id);
            const auto member_record = archived_works.find(work_id);
            const bool m4_project = (member_work != nullptr && member_work->offer.contains("fixed_prelaunch_cost")) ||
                                    (member_record != archived_works.end() && member_record->second->contains("fixed_prelaunch_cost"));
            std::int64_t company_percent = -1;
            if (member_work != nullptr && archive_integer(member_work->investment.value("percent", Json{}), 0, 100)) {
                company_percent = member_work->investment.at("percent").get<std::int64_t>();
            } else if (member_record != archived_works.end() && archive_integer(member_record->second->at("investment_percent"), 0, 100)) {
                company_percent = member_record->second->at("investment_percent").get<std::int64_t>();
            }
            if (!m4_project || company_percent != 100) {
                error("INV-13 Committee.members 必须为非空数组: " + id);
            } else {
                member_share_shape = true;
            }
        } else {
            std::set<std::string> member_ids;
            std::set<std::string> member_channels;
            for (const auto& member : committee.at("members")) {
                const bool has_share = member.is_object() && member.contains("share_bps");
                if (member_share_shape && *member_share_shape != has_share) {
                    error("INV-13 Committee.members[].share_bps 必须整体存在或整体缺省: " + id);
                }
                member_share_shape = has_share;
                if (!archive_allowed_fields(member, {"partner_id", "channel"}, {"share_bps"}) ||
                    !archive_text(member.at("partner_id")) || !archive_text(member.at("channel")) ||
                    (has_share && !archive_integer(member.at("share_bps"), 0, 10000))) {
                    error("INV-13 Committee.members[] 字段非法: " + id);
                    continue;
                }
                const std::string partner_id = member.at("partner_id").get<std::string>();
                const std::string channel = member.at("channel").get<std::string>();
                if (has_share && !archive_add(member_share_sum, member.at("share_bps").get<std::int64_t>())) {
                    error("INV-13 Committee.members[].share_bps 合计溢出: " + id);
                }
                if (!member_ids.insert(partner_id).second) error("INV-13 委员会成员重复: " + id);
                if (!member_channels.insert(channel).second) error("INV-13 委员会渠道重复: " + id);
                if (!partnership_channel(channel) || channel == kWindowBd) {
                    error("INV-13 委员会渠道非法或 BD 不挂成员: " + id);
                }
                const auto partner = partners.find(partner_id);
                if (partner == partners.end()) {
                    error("INV-13 委员会成员不存在: " + partner_id);
                } else if (!partner->second->at("channels").is_array() ||
                           std::none_of(partner->second->at("channels").begin(), partner->second->at("channels").end(),
                                        [&channel](const Json& value) { return value == channel; })) {
                    error("INV-13 委员会渠道不属于该伙伴: " + partner_id + "/" + channel);
                }
            }
        }
        const Json& formed_week = committee.at("formed_week");
        const bool formed_valid = archive_integer(formed_week, 0, state.company.week);
        if (!formed_valid) {
            error("INV-01 Committee.formed_week 越界: " + id);
        }
        const Json& status_value = committee.at("status");
        const std::string status = status_value.is_string() ? status_value.get<std::string>() : std::string{};
        if (status != "active" && status != "closed") {
            error("INV-01 Committee.status 非法: " + id);
        }
        const Json& closed_week = committee.at("closed_week");
        if (status == "active" && !closed_week.is_null()) {
            error("INV-13 活跃委员会不能有 closed_week: " + id);
        }
        if (status == "closed" && (!archive_integer(closed_week, formed_valid ? formed_week.get<std::int64_t>() : 0,
                                                    state.company.week) ||
                                   closed_week.get<std::int64_t>() > state.company.week)) {
            error("INV-13 已关闭委员会缺少合法 closed_week: " + id);
        }

        const Project* work = find_work(state, work_id);
        const auto record = archived_works.find(work_id);
        if (member_share_shape.has_value()) {
            const bool m4_project = (work != nullptr && work->offer.contains("fixed_prelaunch_cost")) ||
                                    (record != archived_works.end() && record->second->contains("fixed_prelaunch_cost"));
            if (*member_share_shape != m4_project) {
                error("INV-13 Committee.members[].share_bps 与项目商业输入版本不一致: " + id);
            }
        }
        if (member_share_shape.value_or(false)) {
            std::optional<std::int64_t> company_share_bps;
            if (work != nullptr && archive_integer(work->investment.value("percent", Json{}), 0, 100)) {
                company_share_bps = work->investment.at("percent").get<std::int64_t>() * 100;
            } else if (record != archived_works.end() && record->second->contains("investment_percent") &&
                       archive_integer(record->second->at("investment_percent"), 0, 100)) {
                company_share_bps = record->second->at("investment_percent").get<std::int64_t>() * 100;
            }
            if (!company_share_bps || member_share_sum + *company_share_bps != 10000) {
                error("INV-13 Committee.members[].share_bps 与公司份额合计必须为 10000: " + id);
            }
        }
        if (status == "active") {
            if (work == nullptr) {
                error("INV-13 活跃委员会的项目不存在: " + id);
            } else {
                if (work->mode != "committee" || work->committee_id != id ||
                    (work->status != "producing" && work->status != "delivering")) {
                    error("INV-13 活跃委员会与项目引用不一致: " + id);
                }
                if (formed_valid && work->opened_week != formed_week.get<std::int64_t>()) {
                    error("INV-13 委员会成立周必须与项目立项周一致: " + id);
                }
            }
        } else if (status == "closed" && archive_integer(closed_week, 0, state.company.week)) {
            if (record == archived_works.end()) {
                error("INV-13 已关闭委员会缺少归档作品: " + id);
            } else if (!record->second->contains("mode") || !record->second->at("mode").is_string() ||
                       !record->second->contains("start_week") ||
                       !archive_integer(record->second->at("start_week"), 0, state.company.week) ||
                       !record->second->contains("end_week") ||
                       !archive_integer(record->second->at("end_week"), 0, state.company.week)) {
                error("INV-13 已关闭委员会与归档作品不一致: " + id);
            } else if (record->second->at("mode").get<std::string>() != "committee" ||
                       !formed_valid ||
                       record->second->at("start_week").get<std::int64_t>() != formed_week.get<std::int64_t>() ||
                       record->second->at("end_week").get<std::int64_t>() != closed_week.get<std::int64_t>()) {
                error("INV-13 已关闭委员会与归档作品不一致: " + id);
            }
            if (work != nullptr) error("INV-13 已关闭委员会不得继续引用活动项目: " + id);
        }
    }

    for (const auto& work : state.works) {
        if (!work.committee_id) continue;
        const auto committee = committees.find(*work.committee_id);
        if (committee == committees.end() ||
            !committee->second->contains("work_id") || !committee->second->at("work_id").is_string() ||
            committee->second->at("work_id").get<std::string>() != work.id ||
            !committee->second->contains("status") || !committee->second->at("status").is_string() ||
            committee->second->at("status").get<std::string>() != "active") {
            error("INV-13 项目 committee_id 未指向同一作品的活跃委员会: " + work.id);
        }
    }
}

// ---------------- 校验 ----------------
std::vector<std::string> validate(const GameState& state) {
    std::vector<std::string> errors;
    auto error = [&errors](const std::string& message) { errors.push_back(message); };

    // INV-02：实体 id 全局唯一，不是"同类唯一"。staff / work / item / 账本条目
    // 共用一个集合，重复即报错。
    std::set<std::string> entity_ids;
    auto claim_id = [&entity_ids, &error](const std::string& id, const char* kind) {
        if (id.empty()) {
            error(std::string("INV-02 ") + kind + " id 不能为空");
            return;
        }
        if (!entity_ids.insert(id).second) error(std::string("INV-02 id 全局重复: ") + id);
    };

    if (state.version != kContractVersion) error("INV-01 version 必须为 4");
    if (state.company.id.empty()) error("INV-21 company.id 不能为空");
    if (state.company.name.empty()) error("INV-21 company.name 不能为空");
    if (state.company.founded_week < 0 || state.company.founded_week > state.company.week) {
        error("INV-21 company.founded_week 必须在 0..company.week");
    }
    if (state.company.reputation < 0) error("INV-21 company.reputation 必须非负");
    for (const auto& entry : state.company.reputation_log) {
        if (entry.week < 0 || entry.week > state.company.week) {
            error("INV-21 company.reputation_log[].week 必须在 0..company.week");
        }
        if (entry.reason.empty()) error("INV-21 company.reputation_log[].reason 不能为空");
        if (entry.after < 0) error("INV-21 company.reputation_log[].after 必须非负");
    }
    if (!state.company.reputation_log.empty()
        && state.company.reputation_log.back().after != state.company.reputation) {
        error("INV-21 company.reputation_log 最后余额必须等于 company.reputation");
    }
    if (state.company.facility_expansion_level < 0 ||
        state.company.facility_expansion_level > kFacilityExpansionMaxLevel) {
        error("INV-21 company.facility_expansion_level 必须在 0..6");
    }
    if (state.company.week < 0 || state.company.week > kMaxWeek) error("INV-21 company.week 必须在 0..520");
    if (state.company.status == "running" && state.company.week >= kMaxWeek) {
        error("INV-21 running 状态下 week 必须小于 520");
    }
    if (state.company.status != "running" && state.company.status != "closing" && state.company.status != "ended") {
        error("INV-01 company.status 非法");
    }
    if (state.company.end_reason && !one_of_text(*state.company.end_reason, {"voluntary", "time_limit", "bankrupt"})) {
        error("INV-21 company.end_reason 非法");
    }
    if (state.company.end_reason == "time_limit" && state.company.week != kMaxWeek) {
        error("INV-21 time_limit 终局必须发生在第 520 周");
    }
    if (state.company.status == "running" && state.company.end_reason) {
        error("INV-21 running 状态不得填写 end_reason");
    }
    if (state.company.status != "running" && !state.company.end_reason) {
        error("INV-21 closing/ended 状态必须填写 end_reason");
    }

    std::set<std::string> staff_ids;
    for (const auto& member : state.staff) {
        claim_id(member.id, "staff");
        if (!staff_ids.insert(member.id).second) error("INV-02 staff.id 重复: " + member.id);
        for (int i = 0; i < kAbilityCount; ++i) {
            const auto index = static_cast<std::size_t>(i);
            const int value = member.abilities[index];
            const int experience = member.experience[index];
            const int potential = member.potential[index];
            if (value < 0 || value > 100) error("INV-01 staff 能力越界: " + member.id);
            if (experience < 0) error("INV-01 staff 经验不能为负: " + member.id);
            if (potential < value || potential > 100) error("INV-01 staff 潜力必须不低于当前能力且不超过 100: " + member.id);
        }
        if (member.fatigue < 0 || member.fatigue > 100) error("INV-01 staff.fatigue 越界: " + member.id);
        if (member.morale < 0 || member.morale > 100) error("INV-01 staff.morale 越界: " + member.id);
        if (member.forced_rest_weeks < 0 || member.forced_rest_weeks > kMaxForcedRestWeeks) {
            error("INV-01 staff.forced_rest_weeks 越界: " + member.id);
        }
        if (member.signing_fee < 0) error("INV-01 staff.signing_fee 不能为负: " + member.id);
        if (member.weekly_salary <= 0) error("INV-01 staff.weekly_salary 必须为正: " + member.id);
        if (member.employment != "core" && member.employment != "temporary") {
            error("INV-01 staff.employment 非法: " + member.id);
        }
        if (member.release_after_week) {
            if (member.employment != "core") {
                error("INV-01 临时员工不得设置 release_after_week: " + member.id);
            }
            if (*member.release_after_week != state.company.week) {
                error("INV-01 release_after_week 必须等于当前周: " + member.id);
            }
            if (!member.assignment_work_id) {
                error("INV-01 release_after_week 要求员工仍归属项目: " + member.id);
            }
            for (const auto& work : state.works) {
                if (work.status == "producing" && work.supervisor_staff_id
                    && *work.supervisor_staff_id == member.id) {
                    error("INV-01 在任监督必须先完成替补交接，不能设置 release_after_week: " + member.id);
                    break;
                }
            }
        }
        if (member.employment == "temporary") {
            // 临时员工只能来自独立临时供给源：职业必须是 DEC-STAFF-006 的八职业之一，
            // 否则 profession_ability 无法定主能力，薪资公式也就无从校验。
            if (!is_profession(member.role)) {
                error("INV-01 临时员工职业必须是八个招聘职业之一: " + member.id);
            }
            // DEC-STAFF-009：临时工周薪 = 同能力正式员工标准周薪 x1.20，签约费 = 两周薪资。
            // 这条校验挡住"坏存档注入低价临时工"——否则 1 元周薪的临时工等于无限产能。
            const int primary_index = ability_index(profession_ability(member.role));
            const int primary = primary_index < 0 ? 0 : member.abilities[static_cast<std::size_t>(primary_index)];
            const std::int64_t expected_salary = (kSalaryBase + primary * kSalaryPerPrimary) * 120 / 100;
            if (member.weekly_salary != expected_salary) {
                error("INV-01 临时员工周薪必须为 (base+主能力x系数)x120%: " + member.id);
            }
            if (member.signing_fee != member.weekly_salary * 2) {
                error("INV-01 临时员工签约费必须为两周薪资: " + member.id);
            }
        }
        if (member.employment == "core") {
            if (!member.temporary_contract.is_null()) {
                error("INV-10 核心员工不得带临时合同: " + member.id);
            }
        } else {
            const auto& contract = member.temporary_contract;
            const bool shape = contract.is_object() && contract.size() == 3 &&
                               contract.contains("work_id") && contract.at("work_id").is_string() &&
                               contract.contains("start_week") && contract.contains("end_week");
            if (!shape) {
                error("INV-10 临时员工合同必须为 {work_id,start_week,end_week}: " + member.id);
            } else {
                const std::string work_id = contract.at("work_id").get<std::string>();
                const bool start_valid = archive_integer(contract.at("start_week"), 0, state.company.week);
                const bool end_valid = archive_integer(contract.at("end_week"), 0);
                if (work_id.empty() || !start_valid || !end_valid ||
                    contract.at("start_week").get<std::int64_t>() > contract.at("end_week").get<std::int64_t>()) {
                    error("INV-10 临时员工合同字段越界: " + member.id);
                }
                const Project* contracted = find_work(state, work_id);
                const bool closing_handoff = contracted != nullptr && state.company.status == "closing" &&
                                             contracted->status == "delivering";
                if (contracted == nullptr || (contracted->status != "producing" && !closing_handoff)) {
                    error("INV-10 临时员工合同必须指向 producing 项目或 closing/delivering 过渡项目: " + member.id);
                }
                if (!member.assignment_work_id || *member.assignment_work_id != work_id) {
                    error("INV-10 临时员工归属必须等于合同项目: " + member.id);
                }
                if (contracted != nullptr && end_valid && contract.at("end_week").get<std::int64_t>() != contracted->deadline_week) {
                    error("INV-10 临时员工 end_week 必须同步项目 deadline_week: " + member.id);
                }
            }
        }
        if (member.last_participation) {
            // INV-11：参与记录严格是"上一周"或 null。跨周保留会让磨合判定
            // 与存档校验各有一套时间语义，所以周结算里没产出就清空。
            if (state.company.week == 0 || member.last_participation->week != state.company.week - 1) {
                error("INV-11 last_participation.week 必须是上一周或 null: " + member.id);
            }
        }
    }

    // 招聘池（§14.13.1）：候选不是员工——不进名册约束（INV-09/10/11 不适用），
    // 但 id 仍走全局唯一集合，且不得与名册员工重叠；包装字段语义在这里拦住。
    auto validate_candidate_staff = [&error](const Staff& member) {
        if (!is_profession(member.role)) {
            error("INV-01 候选职业必须是八个招聘职业之一: " + member.id);
        }
        for (int i = 0; i < kAbilityCount; ++i) {
            const int ability = member.abilities[static_cast<std::size_t>(i)];
            const int potential = member.potential[static_cast<std::size_t>(i)];
            if (ability < 0 || ability > 100) error("INV-01 候选能力越界: " + member.id);
            if (potential < 0 || potential > 100) error("INV-01 候选潜力越界: " + member.id);
            if (potential < ability) error("INV-01 候选潜力必须不低于当前能力: " + member.id);
            if (member.experience[static_cast<std::size_t>(i)] < 0) error("INV-01 候选经验不能为负: " + member.id);
        }
        if (member.signing_fee < 0) error("INV-01 候选 signing_fee 不能为负: " + member.id);
        if (member.weekly_salary <= 0) error("INV-01 候选 weekly_salary 必须为正: " + member.id);
        if (member.employment != "core" && member.employment != "temporary") {
            error("INV-01 候选 employment 非法: " + member.id);
        }
        if (!member.temporary_contract.is_null()) {
            error("INV-01 池中候选不得带项目合同: " + member.id);
        }
        if (member.assignment_work_id) {
            error("INV-01 池中候选不得有项目归属: " + member.id);
        }
        if (member.release_after_week) {
            error("INV-01 候选不得带 release_after_week: " + member.id);
        }
    };
    for (const auto& candidate : state.recruitment.pool) {
        claim_id(candidate.staff.id, "candidate");
        if (!one_of_text(candidate.origin, {"regular", "scout"})) {
            error("INV-01 核心招聘池 candidate.origin 非法: " + candidate.staff.id);
        }
        if (candidate.staff.employment != "core") {
            error("INV-01 核心招聘池只允许核心候选: " + candidate.staff.id);
        }
        if (candidate.origin == "regular" && candidate.expires_week) {
            error("INV-01 regular 候选不得带签约窗口: " + candidate.staff.id);
        }
        if (candidate.origin == "scout" && !candidate.expires_week) {
            error("INV-01 scout 候选缺少 expires_week: " + candidate.staff.id);
        }
        validate_candidate_staff(candidate.staff);
    }
    if (state.temporary_candidates.size() > 1) {
        error("INV-01 临时员工供给源最多一张候选");
    }
    for (const auto& candidate : state.temporary_candidates) {
        claim_id(candidate.staff.id, "candidate");
        if (candidate.origin != "temporary" || candidate.staff.employment != "temporary") {
            error("INV-01 临时员工供给源只允许临时候选: " + candidate.staff.id);
        }
        if (candidate.expires_week) {
            error("INV-01 临时候选不得带签约窗口: " + candidate.staff.id);
        }
        validate_candidate_staff(candidate.staff);
    }
    // 内容候选供给源（议题 #234）：身份必须来自人物卡目录白名单，origin 固定 content，
    // 带签约窗口、employment=core；卡值允许与目录不同（内容标定会更新，存档以自身为准），
    // 但能力/潜力/薪资的边界仍走 validate_candidate_staff。
    for (const auto& candidate : state.recruitment.content_candidates) {
        claim_id(candidate.staff.id, "candidate");
        if (candidate.origin != "content") {
            error("INV-01 内容候选 origin 必须为 content: " + candidate.staff.id);
        }
        if (candidate.staff.employment != "core") {
            error("INV-01 内容候选必须是核心候选: " + candidate.staff.id);
        }
        if (!candidate.expires_week) {
            error("INV-01 内容候选必须带签约窗口: " + candidate.staff.id);
        }
        const auto& catalog = staff_card_snapshots();
        if (std::none_of(catalog.begin(), catalog.end(),
                         [&candidate](const Staff& card) { return card.id == candidate.staff.id; })) {
            error("INV-01 内容候选不在人物卡目录内: " + candidate.staff.id);
        }
        validate_candidate_staff(candidate.staff);
    }
    // 自由人才池：只有常规候选会回池，且必须带冷却结束周（entry.expires_week 在这里换语义）。
    if (state.recruitment.free_pool.size() > 3 * kFreePoolCap) {
        error("INV-01 自由人才池超过上限");
    }
    for (const auto& candidate : state.recruitment.free_pool) {
        claim_id(candidate.staff.id, "candidate");
        if (candidate.origin != "regular") {
            error("INV-01 自由池只允许常规候选: " + candidate.staff.id);
        }
        if (!candidate.expires_week || *candidate.expires_week < 0) {
            error("INV-01 自由池候选必须带冷却结束周: " + candidate.staff.id);
        }
        if (candidate.staff.employment != "core") {
            error("INV-01 自由池候选必须是正式候选: " + candidate.staff.id);
        }
        validate_candidate_staff(candidate.staff);
    }
    if (state.recruitment.pity.since_sr < 0 || state.recruitment.pity.since_ssr < 0) {
        error("INV-01 recruitment.pity 计数不能为负");
    }
    if (state.recruitment.last_scout_week &&
        (*state.recruitment.last_scout_week < 0 || *state.recruitment.last_scout_week > state.company.week)) {
        error("INV-01 last_scout_week 越界");
    }

    std::set<std::string> work_ids;
    for (const auto& work : state.works) {
        claim_id(work.id, "work");
        if (!work_ids.insert(work.id).second) error("INV-02 work.id 重复: " + work.id);
        if (!one_of_text(work.status, {"planning", "producing", "delivering", "settled"})) {
            error("INV-01 project.status 非法: " + work.id);
        }
        std::set<std::string> snapshot_ids;
        for (const auto& snapshot : work.contributor_snapshots) {
            if (snapshot.id.empty() || snapshot.name.empty() || snapshot.role.empty()) {
                error("INV-12 contributor_snapshots 字段不能为空: " + work.id);
            }
            if (snapshot.employment && *snapshot.employment != "core" && *snapshot.employment != "temporary") {
                error("INV-12 contributor_snapshots employment 非法: " + work.id + "/" + snapshot.id);
            }
            if (snapshot.abilities) {
                for (int ability : *snapshot.abilities) {
                    if (ability < 0 || ability > 100) {
                        error("INV-12 contributor_snapshots 能力越界: " + work.id + "/" + snapshot.id);
                    }
                }
            }
            if (!snapshot_ids.insert(snapshot.id).second) {
                error("INV-12 contributor_snapshots id 重复: " + work.id + "/" + snapshot.id);
            }
        }
        if (work.episodes.empty()) error("INV-06 项目没有单集: " + work.id);
        if (!work.common.id.empty()) claim_id(work.common.id, "common");

        // INV-03：公共制作与单集工作项走同一套校验，不能只查单集。
        std::set<std::string> item_ids;
        const auto check_item = [&](const WorkItem& item) {
            claim_id(item.id, "item");
            if (!item_ids.insert(item.id).second) error("INV-02 工作项 id 重复: " + item.id);
            if (ability_index(item.ability) < 0) error("INV-01 工作项 ability 非法: " + item.id);
            if (item.secondary_ability) {
                bool formal = false;
                for (const char* name : kAbilities) {
                    if (*item.secondary_ability == name) formal = true;
                }
                if (!formal) error("INV-31 工作项 secondary_ability 非法: " + item.id);
                else if (*item.secondary_ability == item.ability) error("INV-31 工作项辅能力不得等于主能力: " + item.id);
            }
            if (item.polish_work_done < 0 || item.polish_weeks < 0 || item.polish_recovery_milli < 0 ||
                item.polish_uplift_weeks < 0 || item.polish_quality_milli < 0) {
                error("INV-31 polish 字段不能为负: " + item.id);
            }
            if (item.polish_uplift_weeks > item.polish_weeks) {
                error("INV-31 polish_uplift_weeks 不得超过 polish_weeks: " + item.id);
            }
            // §10.2 [M7_TEMP]：基准线以上的单项拔高封顶 +5 分，全片 105 硬上限另有 clamp。
            // M7 V1 的 slow_polish 慢工天赋可以在单项上再拔 +2（DEC-FACILITY-003，kernel::apply_polish
            // 的 uplift_cap = kPolishUpliftCapMilli + 2000），所以这里必须按同一口径校验，
            // 否则慢工打磨过的合法状态会被 INV-31 拒掉：run 49058863643 的 s4/s7 第 234/269 周
            // advance_week 直接抛 INTERNAL_ERROR。
            if (item.polish_quality_milli > kernel::kPolishUpliftCapMilli + 2000) {
                error("INV-31 polish_quality_milli 超过单项 +7 上限（含 slow_polish +2）: " + item.id);
            }
            if (item.work_done < item.work_total && (item.polish_work_done != 0 || item.polish_weeks != 0 ||
                                                     item.polish_recovery_milli != 0 ||
                                                     item.polish_uplift_weeks != 0 ||
                                                     item.polish_quality_milli != 0)) {
                error("INV-31 未完成工作项的 polish 必须为 0: " + item.id);
            }
            if (item.work_total <= 0) error("INV-03 work_total 必须为正: " + item.id);
            if (item.work_done < 0 || item.work_done > item.work_total) error("INV-03 work_done 越界: " + item.id);
            if (item.deliver_at < 1 || item.deliver_at > 1000) error("INV-03 deliver_at 越界: " + item.id);
            // INV-12：贡献者是只追加的历史事实；只检查非空与重复，不要求仍在当前名册。
            std::set<std::string> contributors;
            for (const auto& id : item.contributors) {
                if (id.empty()) error("INV-12 contributors 不能为空: " + item.id);
                if (!contributors.insert(id).second) error("INV-12 contributors 重复: " + item.id + "/" + id);
            }
            if (item.work_done == 0 && !item.contributors.empty()) {
                error("INV-12 未开工工作项不能有参与者: " + item.id);
            }
            if (item.quality_weight_permille < 0 || item.quality_weight_permille > 1000) {
                error("INV-01 quality_weight_permille 越界: " + item.id);
            }
            // 贡献账本（DEC-STAFF-008）：非负；外包点数不得超过工作项总投入；
            // 返工不回滚账本，所以只要求"账本 ≥ 当前 work_done"，不要求相等。
            if (item.in_house_points < 0 || item.in_house_ability_centi_sum < 0 || item.external_points < 0 ||
                item.external_quality_milli_sum < 0 || item.external_min_quality < 0 ||
                item.external_min_quality > 100) {
                error("INV-01 贡献账本越界: " + item.id);
            }
            if (item.external_points > 0 && item.external_min_quality == 0) {
                error("INV-01 有外包贡献时 external_min_quality 必须为正: " + item.id);
            }
        };
        // INV-30：全片质量权重。公共层与单集各自成组，Σcommon + Σepisode = 1000‰，
        // 每个单集的权重和必须相同——否则作品质量会随"先做哪集"漂移（DEC-STAFF-008）。
        int common_weight = 0;
        for (const auto& item : work.common.items) {
            check_item(item);
            common_weight += item.quality_weight_permille;
        }
        int episode_weight = -1;

        for (const auto& episode : work.episodes) {
            if (episode.stages.size() != static_cast<std::size_t>(kStageCount)) {
                error("INV-06 单集阶段数必须为 6: " + work.id + "/" + episode.id);
            }
            int gate_count = 0;
            for (std::size_t stage_index_value = 0; stage_index_value < episode.stages.size(); ++stage_index_value) {
                const auto& stage = episode.stages[stage_index_value];
                if (stage_index_value < static_cast<std::size_t>(kStageCount) && stage.key != kStages[stage_index_value]) {
                    error("INV-06 阶段顺序非法: " + work.id + "/" + episode.id + "/" + stage.key);
                }
                for (const auto& item : stage.items) {
                    check_item(item);
                    if (item.is_gate) {
                        ++gate_count;
                        if (stage.key != kStages[static_cast<std::size_t>(kStageCount - 1)]) {
                            error("INV-07 门槛项只能出现在 sound_delivery: " + item.id);
                        }
                    }
                }
            }
            if (gate_count == 0) error("INV-07 单集缺少门槛项: " + work.id + "/" + episode.id);
            int episode_sum = 0;
            for (const auto& stage : episode.stages) {
                for (const auto& item : stage.items) episode_sum += item.quality_weight_permille;
            }
            if (episode_weight < 0) {
                episode_weight = episode_sum;
            } else if (episode_sum != episode_weight) {
                error("INV-30 单集质量权重和不一致: " + work.id + "/" + episode.id);
            }
        }
        if (episode_weight <= 0) error("INV-30 单集质量权重必须为正: " + work.id);
        if (common_weight + episode_weight != 1000) {
            error("INV-30 公共层与单集质量权重合计必须为 1000‰: " + work.id);
        }

        // 计划取值与定向目标（非法枚举会让排序静默退回默认行为，必须在这里拦住）
        const auto one_of = [](const std::string& value, std::initializer_list<const char*> allowed) {
            for (const char* candidate : allowed) {
                if (value == candidate) return true;
            }
            return false;
        };
        if (!one_of(work.plan.intensity, {"low", "standard", "high"})) error("INV-01 plan.intensity 非法: " + work.id);
        if (!one_of(work.plan.focus, {"quality", "schedule", "cost"})) error("INV-01 plan.focus 非法: " + work.id);
        if (!one_of(work.plan.outsourcing, {"none", "gap_fill", "aggressive"})) error("INV-01 plan.outsourcing 非法: " + work.id);
        if (work.plan.target) {
            const auto& target = *work.plan.target;
            bool valid = false;
            if (target.kind == "episode") {
                valid = std::any_of(work.episodes.begin(), work.episodes.end(),
                                    [&target](const Episode& episode) { return episode.id == target.id; });
            } else if (target.kind == "stage") {
                valid = stage_index(target.id) >= 0;
            }
            if (!valid) error("INV-01 plan.target 未指向本项目单集或合法阶段: " + work.id);
        }

        // §11.2 人工指派锁：只允许指向本项目工作项、每名员工至多一条。
        // 员工被调离本项目时锁保持惰性（分派只遍历在册归属该项目的员工），不额外制造非法态。
        std::set<std::string> locked_staff;
        for (const auto& lock : work.plan.item_locks) {
            if (lock.staff_id.empty() || lock.item_id.empty()) {
                error("INV-01 plan.item_locks 不能有空 id: " + work.id);
                continue;
            }
            if (!locked_staff.insert(lock.staff_id).second) {
                error("INV-01 同一员工不能有两条人工指派: " + work.id + "/" + lock.staff_id);
            }
            bool member_exists = false;
            for (const auto& member : state.staff) {
                if (member.id == lock.staff_id) member_exists = true;
            }
            if (!member_exists) error("INV-01 人工指派指向不存在的员工: " + work.id + "/" + lock.staff_id);
            if (find_item(work, lock.item_id) == nullptr) {
                error("INV-01 人工指派指向非本项目工作项: " + work.id + "/" + lock.item_id);
            }
        }
        for (const auto& staff_id : work.released_staff_ids) {
            if (staff_id.empty()) error("INV-01 released_staff_ids 不能为空 id: " + work.id);
        }

        // INV-22：系列来源只在 start_work 从企划快照复制，存档不得另行改写。
        if (work.ip_id && work.ip_id->empty()) error("INV-22 project.ip_id 不能为空: " + work.id);
        if (work.offer.is_object() && work.offer.contains("ip_id")) {
            if (!work.offer.at("ip_id").is_null() && !archive_text(work.offer.at("ip_id"))) {
                error("INV-22 offer.ip_id 必须是非空字符串或 null: " + work.id);
            } else if ((work.ip_id ? Json(*work.ip_id) : Json(nullptr)) != work.offer.at("ip_id")) {
                error("INV-22 project.ip_id 必须与立项快照一致: " + work.id);
            }
        } else if (work.ip_id) {
            error("INV-22 project.ip_id 缺少立项快照来源: " + work.id);
        }
        if (!work.offer.is_null() && !valid_commercial_offer_inputs(work.offer)) {
            error("INV-01 offer.fixed_prelaunch_cost/channel_overhead_bps 非法: " + work.id);
        }

        // 合作模式与投资一致性（M0 §7.4 / INV-14）
        if (work.mode != "contract" && work.mode != "committee") error("INV-01 project.mode 非法: " + work.id);
        if (work.deadline_week <= work.opened_week) error("INV-01 deadline_week 必须晚于 opened_week: " + work.id);
        // 内部 instantiate_work 夹具没有 offer/channels；真实立项（start_work）必须有渠道。
        if (!work.offer.is_null() && work.channels.empty()) error("INV-01 project.channels 不能为空: " + work.id);
        const int percent = work.investment.value("percent", 0);
        if (work.mode == "contract") {
            if (work.committee_id) error("INV-14 承制项目不能有 committee_id: " + work.id);
            if (percent != 0 || work.investment.value("paid", static_cast<std::int64_t>(0)) != 0) {
                error("INV-14 承制项目投资必须为 0: " + work.id);
            }
        } else {
            if (!work.committee_id) error("INV-14 委员会项目必须有 committee_id: " + work.id);
            if (percent < 10 || percent > 100 || percent % 10 != 0) {
                error("INV-14 委员会投资比例必须是 10..100 的十位整数: " + work.id);
            }
        }

        // 依赖引用与环
        walk_items(work, [&item_ids, &error](const WorkItem& item) {
            for (const auto& dep : item.deps) {
                if (dep == item.id) error("INV-04 工作项依赖自身: " + item.id);
                if (item_ids.find(dep) == item_ids.end()) error("INV-04 依赖不存在: " + item.id + " -> " + dep);
            }
        });
        if (has_cycle(work)) error("INV-04 依赖成环: " + work.id);
    }

    // INV-09：归属必须指向存在且仍在 producing 的项目
    for (const auto& member : state.staff) {
        if (!member.assignment_work_id) continue;
        const Project* assigned = find_work(state, *member.assignment_work_id);
        if (assigned == nullptr) {
            error("INV-09 assignment_work_id 指向不存在的项目: " + member.id);
        } else if (assigned->status != "producing") {
            const bool temporary_closing_handoff = member.employment == "temporary" &&
                                                   state.company.status == "closing" &&
                                                   assigned->status == "delivering";
            if (!temporary_closing_handoff) error("INV-09 assignment_work_id 必须指向 producing 项目: " + member.id);
        }
    }

    // INV-27：每个 producing 项目恰有一名在任监督（§14.8 / DEC-STAFF-008）。
    // 能力门槛只在任职/分配时校验；这里保留职业资格、空缺、悬空引用、重复与归属检查，避免能力波动撤销在任资格。
    std::set<std::string> supervisor_ids;
    for (const auto& work : state.works) {
        if (work.status != "producing") continue;
        if (!work.supervisor_staff_id || work.supervisor_staff_id->empty()) {
            error("INV-27 在制项目缺少监督岗位指派: " + work.id);
            continue;
        }
        const std::string& supervisor_id = *work.supervisor_staff_id;
        if (!supervisor_ids.insert(supervisor_id).second) {
            error("INV-27 同一员工重复担任监督: " + work.id + "/" + supervisor_id);
            continue;
        }
        const Staff* holder = nullptr;
        for (const auto& member : state.staff) {
            if (member.id == supervisor_id) {
                holder = &member;
                break;
            }
        }
        if (holder == nullptr) {
            error("INV-27 监督指向不存在的员工: " + work.id + "/" + supervisor_id);
            continue;
        }
        // INV-27：监督岗位与普通归属是同一份单项目分配；只挂名不分配不满足契约。
        if (!holder->assignment_work_id || *holder->assignment_work_id != work.id) {
            error("INV-27 监督未分配到该项目: " + work.id + "/" + supervisor_id);
        } else if (!supervisor_qualified(*holder, work)) {
            error("INV-27 监督职业不具备任职资格: " + work.id + "/" + supervisor_id);
        }
    }

    // INV-13：伙伴、委员会及其成员/渠道归属与生命周期。
    validate_vendors(state, claim_id, error);

    // INV-22：WorkRecord 全量载荷、系列引用与终局统计一起校验。
    validate_archive(state, claim_id, error);
    validate_partnerships(state, claim_id, error);

    if (!state.market.is_object()) {
        error("INV-01 market 必须是对象");
    } else {
        if (state.market.contains("slots")) {
            if (!state.market.at("slots").is_array()) error("INV-01 market.slots 必须是数组");
            else if (state.market.at("slots").size() > static_cast<std::size_t>(kMarketCap)) error("INV-01 market.slots 最多 4 个");
            else {
                for (const auto& offer : state.market.at("slots")) {
                    const std::string offer_id = offer.value("id", std::string{});
                    claim_id(offer_id, "offer");
                    if (offer.value("contract_budget", static_cast<std::int64_t>(0)) <= 0) {
                        error("INV-01 offer.contract_budget 必须为正: " + offer_id);
                    }
                    if (!valid_commercial_offer_inputs(offer)) {
                        error("INV-01 offer.fixed_prelaunch_cost/channel_overhead_bps 非法: " + offer_id);
                    }
                    if (offer.value("duration_weeks", 0) <= 0) error("INV-01 offer.duration_weeks 必须为正: " + offer_id);
                    if (offer.value("blueprint_id", std::string{}).empty()) error("INV-01 offer.blueprint_id 缺失: " + offer_id);
                    if (offer.contains("ip_id") && !offer.at("ip_id").is_null() && !archive_text(offer.at("ip_id"))) {
                        error("INV-22 offer.ip_id 必须是非空字符串或 null: " + offer_id);
                    }
                    if (!offer.contains("channels_baseline") || offer.at("channels_baseline").empty()) {
                        error("INV-01 offer.channels_baseline 不能为空: " + offer_id);
                    }
                    if (!offer.contains("allowed_modes") || offer.at("allowed_modes").empty()) {
                        error("INV-01 offer.allowed_modes 不能为空: " + offer_id);
                    }
                    // §14.13.2 生命周期字段（市场槽必填；自定/提案槽透传不强制）。
                    if (!offer.contains("expires_week") || !offer.at("expires_week").is_number_integer() ||
                        offer.at("expires_week").get<int>() < 0) {
                        error("INV-01 offer.expires_week 必须为非负整数: " + offer_id);
                    }
                    if (!offer.contains("locked_until") ||
                        (!offer.at("locked_until").is_null() && !offer.at("locked_until").is_number_integer())) {
                        error("INV-01 offer.locked_until 必须为 null 或整数: " + offer_id);
                    }
                    if (!offer.contains("lock_used") || !offer.at("lock_used").is_boolean()) {
                        error("INV-01 offer.lock_used 必须为布尔: " + offer_id);
                    }
                    if (!offer.contains("deposit_paid") || !offer.at("deposit_paid").is_number_integer() ||
                        offer.at("deposit_paid").get<std::int64_t>() < 0) {
                        error("INV-01 offer.deposit_paid 必须为非负整数: " + offer_id);
                    }
                    if (!offer.contains("offer_source_type") || !offer.at("offer_source_type").is_string() ||
                        offer.at("offer_source_type").get<std::string>().empty()) {
                        error("INV-01 offer.offer_source_type 缺失: " + offer_id);
                    }
                    if (!offer.contains("deposit_basis") || !offer.at("deposit_basis").is_number_integer() ||
                        offer.at("deposit_basis").get<std::int64_t>() <= 0) {
                        error("INV-01 offer.deposit_basis 必须为正: " + offer_id);
                    }
                    const bool has_lock = offer.contains("locked_until") && offer.at("locked_until").is_number_integer();
                    const bool lock_used = offer.value("lock_used", false);
                    const auto deposits = offer_deposit_entries(state, offer_id);
                    if (lock_used) {
                        const std::int64_t expected_deposit = offer_deposit_amount(offer);
                        if (deposits.size() != 1) {
                            error("INV-01 offer 已锁定但 Finance 定金流水不唯一: " + offer_id);
                        } else {
                            const LedgerEntry& entry = *deposits.front();
                            if (offer.value("deposit_paid", static_cast<std::int64_t>(0)) != expected_deposit) {
                                error("INV-01 offer.deposit_paid 与定金公式不一致: " + offer_id);
                            }
                            if (!has_lock || offer.at("locked_until").get<int>() != entry.week + kLockWeeks) {
                                error("INV-01 offer.locked_until 与定金流水不一致: " + offer_id);
                            }
                            if (entry.id != offer_deposit_entry_id(entry.week, offer_id) ||
                                entry.week > state.company.week || entry.work_id.has_value() ||
                                entry.category != "production" || entry.amount != -expected_deposit ||
                                !entry.counterparty || *entry.counterparty != offer_id ||
                                entry.memo != "定金锁定（到期不退）") {
                                error("INV-01 Finance 定金流水不是规范流水: " + offer_id);
                            }
                        }
                    } else {
                        if (has_lock || offer.value("deposit_paid", static_cast<std::int64_t>(0)) > 0) {
                            error("INV-01 offer 锁定快照不一致（lock_used=false）: " + offer_id);
                        }
                        if (!deposits.empty()) {
                            error("INV-24 Finance 已有该企划的终身锁定历史: " + offer_id);
                        }
                    }
                }
            }
        }
        if (state.market.contains("heat") && state.market.at("heat").is_object()) {
            for (const auto& [genre, value] : state.market.at("heat").items()) {
                // C-17：heat 只允许四个热度维度键，题材名混进来即数据口径错误。
                if (!is_heat_dimension(genre)) error("INV-01 market.heat 含非热度维度键: " + genre);
                const std::string level = value.value("level", std::string{});
                if (!one_of_text(level, {"boom", "high", "mid", "low"})) error("INV-01 market.heat 档位非法: " + genre);
            }
        }
    }

    // INV-23：待处理事件按项目保留；同一项目最多一条；事件必须归属有效项目。
    if (state.events.last_event_week && (*state.events.last_event_week < 0 ||
                                         *state.events.last_event_week > state.company.week)) {
        error("INV-23 last_event_week 越界");
    }
    std::set<std::string> pending_works;
    for (const auto& event : state.events.pending) {
        if (event.event_id.empty()) error("INV-23 待处理事件缺少 event_id");
        if (event.work_id.empty()) error("INV-23 待处理事件缺少 work_id");
        if (!pending_works.insert(event.work_id).second) {
            error("INV-23 同一项目存在多条待处理事件: " + event.work_id);
        }
        const Project* owner = find_work(state, event.work_id);
        if (owner == nullptr) error("INV-23 事件归属项目不存在: " + event.work_id);
        else if (owner->status != "producing") error("INV-23 事件归属项目不在 producing: " + event.work_id);
        const bool has_source = !event.source_partner_id.empty() || !event.source_channel.empty();
        const bool has_relationship_effect = std::any_of(event.options.begin(), event.options.end(),
            [](const EventOptionView& option) {
                return std::any_of(option.effects.begin(), option.effects.end(), [](const EffectView& effect) {
                    return effect.target == "relationship";
                });
            });
        if (has_relationship_effect && !has_source) {
            error("INV-23 委员会诉求关系效果缺少来源: " + event.event_id);
        }
        if (has_source) {
            bool valid_source = owner != nullptr && owner->mode == "committee" && owner->committee_id.has_value()
                && !event.source_partner_id.empty() && !event.source_channel.empty();
            bool committee_found = false;
            if (valid_source) {
                for (const auto& committee : state.committees) {
                    if (!committee.is_object() || committee.value("id", std::string{}) != *owner->committee_id
                        || committee.value("status", std::string{}) != "active"
                        || committee.value("work_id", std::string{}) != event.work_id
                        || !committee.contains("members") || !committee.at("members").is_array()) continue;
                    committee_found = true;
                    valid_source = std::any_of(committee.at("members").begin(), committee.at("members").end(),
                        [&](const Json& member) {
                            return member.is_object()
                                && member.value("partner_id", std::string{}) == event.source_partner_id
                                && member.value("channel", std::string{}) == event.source_channel;
                        });
                    break;
                }
            }
            valid_source = valid_source && committee_found;
            if (valid_source) {
                valid_source = std::any_of(state.partners.begin(), state.partners.end(), [&](const Json& partner) {
                    return partner.is_object() && partner.value("id", std::string{}) == event.source_partner_id;
                });
            }
            if (!valid_source) error("INV-23 委员会诉求来源不属于项目成员: " + event.event_id);
        }
        if (event.triggered_week < 0 || event.triggered_week > state.company.week) {
            error("INV-23 triggered_week 越界: " + event.event_id);
        }
        // #121：升级后的期限以升级周为基准（固定 2 周窗口），原触发周保持不变。
        const int deadline_base = (event.escalated && event.escalation.has_value())
                                      ? event.escalation->triggered_week : event.triggered_week;
        if (event.expires_week && *event.expires_week < deadline_base) {
            error("INV-23 expires_week 早于期限基准周: " + event.event_id);
        }
        if (event.expires_week && *event.expires_week > deadline_base + 7) {
            error("INV-29 expires_week 超出八周处理上限: " + event.event_id);
        }
        if (event.escalated && !event.escalation.has_value()) {
            error("INV-29 已升级事件缺少升级快照: " + event.event_id);
        }
        if (event.escalation.has_value()) {
            const auto& esc = *event.escalation;
            if (esc.expires_weeks != 2) error("INV-29 升级窗口必须固定为 2 周: " + event.event_id);
            if (esc.options.empty()) error("INV-29 升级快照缺少替换选项: " + event.event_id);
            if (std::none_of(esc.options.begin(), esc.options.end(),
                             [](const EventOptionView& option) { return option.kind == "abandon"; })) {
                error("INV-29 升级选项缺少 abandon 分支: " + event.event_id);
            }
            const bool hard_branch = std::any_of(esc.options.begin(), esc.options.end(),
                [&esc](const EventOptionView& option) {
                    return option.id == esc.timeout_option_id &&
                           (option.kind == "abandon" || option.kind == "decline");
                });
            if (!hard_branch) error("INV-29 二次硬罚分支引用无效: " + event.event_id);
            if (event.escalated && event.expires_week &&
                *event.expires_week != esc.triggered_week + 1) {
                error("INV-29 升级期限不是固定 2 周窗口: " + event.event_id);
            }
        }
        if (event.expires_week &&
            std::none_of(event.options.begin(), event.options.end(),
                         [](const EventOptionView& option) { return option.kind == "abandon"; })) {
            error("INV-29 限期事件缺少 abandon 默认分支: " + event.event_id);
        }
        if (event.options.empty()) error("INV-23 待处理事件缺少选项快照: " + event.event_id);
    }
    for (const auto& [work_id, entry] : state.events.per_work) {
        std::set<std::string> seen;
        for (const auto& id : entry.major_seen) {
            if (!seen.insert(id).second) error("INV-23 major_seen 重复: " + work_id + "/" + id);
        }
    }

    // 财务恒等式
    std::int64_t sum = 0;
    bool ledger_valid = true;
    for (const auto& entry : state.finance.entries) {
        claim_id(entry.id, "ledger");
        if (entry.week < 0 || entry.week > kMaxWeek) error("INV-01 流水周数越界: " + entry.id);
        if (kLedgerCategories.find(entry.category) == kLedgerCategories.end()) {
            error("INV-17 流水类目不在冻结账本分类内: " + entry.category + "/" + entry.id);
        } else if (kInflowCategories.find(entry.category) != kInflowCategories.end()
                       ? entry.amount <= 0
                       : entry.amount >= 0) {
            error("INV-17 流水方向与类目不符: " + entry.category + "/" + entry.id);
        }
        if (!checked_add(sum, entry.amount)) {
            error("INV-16 流水合计溢出: " + entry.id);
            ledger_valid = false;
        }
    }
    if (ledger_valid) {
        std::int64_t expected_balance = state.finance.opening_funds;
        if (!checked_add(expected_balance, sum)) error("INV-16 期初加流水合计溢出");
        else if (state.finance.balance != expected_balance) error("INV-16 余额不等于期初加流水合计");
    }
    if (!state.finance.loans.is_array() || !state.finance.loans.empty()) {
        error("INV-18 当前 finance.loans 必须为空数组");
    }
    if (state.finance.solvency.state != "normal" ||
        state.finance.solvency.since_week.has_value() ||
        state.finance.solvency.deadline_week.has_value() ||
        state.finance.solvency.gap != 0) {
        error("INV-18 当前 finance.solvency 必须保持 normal/null/null/0");
    }
    const bool bankrupt_negative_allowed = state.company.end_reason == "bankrupt" &&
        (state.company.status == "closing" || state.company.status == "ended");
    if (state.finance.balance < 0 && !bankrupt_negative_allowed) error("INV-25 余额不能为负");
    return errors;
}

// ---------------- 哈希 ----------------
std::string state_hash(const GameState& state) {
    GameState copy = state;
    std::sort(copy.staff.begin(), copy.staff.end(), [](const Staff& a, const Staff& b) { return a.id < b.id; });
    std::sort(copy.works.begin(), copy.works.end(), [](const Project& a, const Project& b) { return a.id < b.id; });
    auto json_id = [](const Json& value) {
        return value.is_object() && value.contains("id") && value.at("id").is_string()
                   ? value.at("id").get<std::string>() : std::string{};
    };
    std::sort(copy.suppliers.begin(), copy.suppliers.end(), [&json_id](const Json& a, const Json& b) {
        return json_id(a) < json_id(b);
    });
    std::sort(copy.contracts.begin(), copy.contracts.end(), [&json_id](const Json& a, const Json& b) {
        return json_id(a) < json_id(b);
    });
    std::sort(copy.partners.begin(), copy.partners.end(), [&json_id](const Json& a, const Json& b) {
        return json_id(a) < json_id(b);
    });
    std::sort(copy.committees.begin(), copy.committees.end(), [&json_id](const Json& a, const Json& b) {
        return json_id(a) < json_id(b);
    });
    for (auto& partner : copy.partners) {
        if (partner.is_object() && partner.contains("channels") && partner.at("channels").is_array()) {
            auto& channels = partner.at("channels");
            std::sort(channels.begin(), channels.end(), [](const Json& a, const Json& b) { return a.dump() < b.dump(); });
        }
    }
    for (auto& committee : copy.committees) {
        if (!committee.is_object() || !committee.contains("members") || !committee.at("members").is_array()) continue;
        auto& members = committee.at("members");
        auto member_key = [](const Json& member) {
            const std::string partner_id = member.is_object() && member.contains("partner_id") && member.at("partner_id").is_string()
                ? member.at("partner_id").get<std::string>() : std::string{};
            const std::string channel = member.is_object() && member.contains("channel") && member.at("channel").is_string()
                ? member.at("channel").get<std::string>() : std::string{};
            return partner_id + "\n" + channel;
        };
        std::sort(members.begin(), members.end(), [&member_key](const Json& a, const Json& b) {
            return member_key(a) < member_key(b);
        });
    }
    for (auto& supplier : copy.suppliers) {
        if (supplier.is_object() && supplier.contains("specialties") && supplier.at("specialties").is_array()) {
            auto& specialties = supplier.at("specialties");
            std::sort(specialties.begin(), specialties.end(), [](const Json& a, const Json& b) { return a.dump() < b.dump(); });
        }
    }
    // 规范化：所有"集合语义"的数组都要排序，否则哈希会随追加顺序变化而漂移。
    auto canonicalize = [](WorkItem& item) {
        std::sort(item.deps.begin(), item.deps.end());
        std::sort(item.contributors.begin(), item.contributors.end());
    };
    for (auto& work : copy.works) {
        std::sort(work.common.items.begin(), work.common.items.end(),
                  [](const WorkItem& a, const WorkItem& b) { return a.id < b.id; });
        for (auto& item : work.common.items) canonicalize(item);
        std::sort(work.episodes.begin(), work.episodes.end(),
                  [](const Episode& a, const Episode& b) { return a.id < b.id; });
        for (auto& episode : work.episodes) {
            for (auto& stage : episode.stages) {
                std::sort(stage.items.begin(), stage.items.end(),
                          [](const WorkItem& a, const WorkItem& b) { return a.id < b.id; });
                for (auto& item : stage.items) canonicalize(item);
            }
        }
    }
    // 事件集合语义：pending 按 (work_id,event_id) 排序，major_seen 去顺序影响。
    std::sort(copy.events.pending.begin(), copy.events.pending.end(),
              [](const PendingEvent& a, const PendingEvent& b) {
                  if (a.work_id != b.work_id) return a.work_id < b.work_id;
                  return a.event_id < b.event_id;
              });
    for (auto& [work_id, entry] : copy.events.per_work) {
        std::sort(entry.major_seen.begin(), entry.major_seen.end());
    }
    std::sort(copy.finance.entries.begin(), copy.finance.entries.end(),
              [](const LedgerEntry& a, const LedgerEntry& b) {
                  if (a.week != b.week) return a.week < b.week;
                  return a.id < b.id;
              });
    Json encoded = copy;
    return hex64(fnv1a64(encoded.dump()));
}

// ---------------- 命令 ----------------

namespace {

// 伙伴名册来自 content/partners/*.json（构建期打包、运行期解析），与事件/蓝图目录同一模式，
// 名册增删不需要改 C++。state.Partner 只落 M0 §实体表的八个权威字段，
// catalog_order / unlock / note 属内容编排信息，不进 state、不参与存档校验。
const Json& partner_catalog() {
    static const Json kCatalog = [] {
        try {
            return Json::parse(apc::v4::partner::embedded_partners());
        } catch (const Json::exception&) {
            return Json::object();
        }
    }();
    return kCatalog;
}

// [M7_TEMP] 解锁门槛按公司声望评估：relationship 处处封顶 0..100（事件效果与交付沉淀均
// clamp），而交付沉淀只发给已在委员会中的伙伴——未解锁伙伴进不了委员会，门槛建在
// relationship 上既不可达也自锁，故改用全局可推进的公司声望。
int partner_unlock_reputation(const std::string& partner_id) {
    const auto& root = partner_catalog();
    if (!root.is_object() || !root.contains("partners") || !root.at("partners").is_array()) return 0;
    for (const auto& doc : root.at("partners")) {
        if (doc.is_object() && doc.value("id", std::string{}) == partner_id) {
            if (!doc.contains("unlock") || !doc.at("unlock").is_object()) return 0;
            return doc.at("unlock").value("min_company_reputation", 0);
        }
    }
    return 0;
}

Json initial_partners() {
    Json partners = Json::array();
    const auto& root = partner_catalog();
    if (!root.is_object() || !root.contains("partners") || !root.at("partners").is_array()) return partners;
    for (const auto& doc : root.at("partners")) {
        if (!doc.is_object()) continue;
        partners.push_back(Json{{"id", doc.value("id", std::string{})},
                                {"name", doc.value("name", std::string{})},
                                {"type", doc.value("type", std::string{})},
                                {"channels", doc.contains("channels") ? doc.at("channels") : Json::array()},
                                {"prestige", doc.value("prestige", 0)},
                                {"relationship", doc.value("relationship", 0)},
                                {"history", Json::array()},
                                {"status", doc.value("status", std::string{"unavailable"})}});
    }
    return partners;
}

// 周结算先评估名册解锁：公司声望达到门槛的伙伴由 unavailable 转为 known，
// 之后才能被 start_work 纳入委员会（守卫与错误码沿用既有 MODE_NOT_ALLOWED）。本批不做流失。
void unlock_partners(GameState& state) {
    for (auto& partner : state.partners) {
        if (!partner.is_object() || partner.value("status", std::string{}) != "unavailable") continue;
        const int threshold = partner_unlock_reputation(partner.value("id", std::string{}));
        if (threshold > 0 && state.company.reputation >= threshold) partner["status"] = "known";
    }
}

// ---- 基础供应商目录（M3 前置的最小可玩目录）----
// 目录来自 content/vendors/*.json（构建期打包、运行期解析），与事件/蓝图/伙伴同一模式，
// 增删供应商不需要改 C++。数值全部 [M7_TEMP]：以"十集 TV 的可外包 15,200 点能在 52 周内被买光"
// 反推容量，不声称已标定。设计意图是三档取舍：便宜但慢/不靠谱（三河、白鲸）、
// 贵但稳（东云、音匠）、后期解锁的高质量中割（御影，第 16 周）。
const Json& vendor_catalog() {
    static const Json kCatalog = [] {
        try {
            return Json::parse(apc::v4::vendor::embedded_vendors());
        } catch (const Json::exception&) {
            return Json::object();
        }
    }();
    return kCatalog;
}

// state.Supplier 只落 INV-01 要求的九个权威字段，catalog_order / note 属内容编排，不进 state。
Json initial_suppliers() {
    Json suppliers = Json::array();
    const auto& root = vendor_catalog();
    if (!root.is_object() || !root.contains("suppliers") || !root.at("suppliers").is_array()) return suppliers;
    for (const auto& doc : root.at("suppliers")) {
        if (!doc.is_object()) continue;
        suppliers.push_back(Json{{"id", doc.value("id", std::string{})},
                                 {"name", doc.value("name", std::string{})},
                                 {"specialties", doc.contains("specialties") ? doc.at("specialties") : Json::array()},
                                 {"capacity_per_week", doc.value("capacity_per_week", 0)},
                                 {"quality", doc.value("quality", 0)},
                                 {"speed", doc.value("speed", 0)},
                                 {"price_per_unit", doc.value("price_per_unit", 0)},
                                 {"reliability", doc.value("reliability", 0)},
                                 {"unlocked_week", doc.value("unlocked_week", 0)}});
    }
    return suppliers;
}

const Json* find_supplier(const GameState& state, const std::string& supplier_id) {
    for (const auto& supplier : state.suppliers) {
        if (supplier.is_object() && supplier.value("id", std::string{}) == supplier_id) return &supplier;
    }
    return nullptr;
}

int supplier_reputation_requirement(const std::string& supplier_id) {
    const auto& root = vendor_catalog();
    if (!root.is_object() || !root.contains("supplier_unlocks") || !root.at("supplier_unlocks").is_array()) return 0;
    for (const auto& entry : root.at("supplier_unlocks")) {
        if (entry.is_object() && entry.value("id", std::string{}) == supplier_id) {
            return entry.value("unlocked_reputation", 0);
        }
    }
    return 0;
}

bool supplier_reputation_unlocked(const GameState& state, const std::string& supplier_id) {
    return state.company.reputation >= supplier_reputation_requirement(supplier_id);
}

// 外包签约的专用/紧急两档（DEC-VENDOR-003）：speed 与价格同时缩放。
constexpr int kOutsourceModeNormalSpeed = 100;
constexpr int kOutsourceModeNormalPrice = 100;
constexpr int kOutsourceModeEmergencySpeed = 135;
constexpr int kOutsourceModeEmergencyPrice = 140;

Json make_offer(const char* id, const char* name, const char* source, const char* genre, const ScaleSpec& spec,
                int audience, int commercial, Json potentials, Json channels, Json modes, Json candidates) {
    Json offer = Json{{"id", id},
                {"name", name},
                {"source", source},
                {"genre", genre},
                {"scale", spec.scale},
                {"contract_budget", spec.budget},
                {"duration_weeks", spec.weeks},
                {"target_quality", spec.target_quality},
                {"audience_base", audience},
                {"commercial_potential", commercial},
                {"channel_potentials", std::move(potentials)},
                {"channels_baseline", std::move(channels)},
                {"allowed_modes", std::move(modes)},
                {"committee_candidates", std::move(candidates)},
                {"min_reputation", 0},
                {"required_works", Json::array()},
                {"blueprint_id", spec.blueprint_id},
                {"episode_count", spec.episodes},
                {"workload_scale_permille", 1000},
                {"tier", spec.size},
                {"matrix_cell", spec.cell},
                {"total_work", blueprint_work_metrics(spec.blueprint_id).total},
                {"non_outsourceable_work", blueprint_work_metrics(spec.blueprint_id).non_outsourceable},
                {"origin", "publisher"},
                {"style", "standard"}};
    // §14.13.2 生命周期字段：fixture 目录的到期窗口为 [PLACEHOLDER]，
    // 定金基数按生成时固定的基础立项费用快照。
    offer["offer_source_type"] = "market";
    offer["deposit_basis"] = spec.budget;
    offer["deposit_rate_permille"] = spec.deposit_rate_permille;
    offer["deposit_amount"] = (spec.budget / 1000) * spec.deposit_rate_permille +
                              (spec.budget % 1000) * spec.deposit_rate_permille / 1000;
    offer["expires_week"] = kFixtureExpiresWeek;
    offer["locked_until"] = nullptr;
    offer["lock_used"] = false;
    offer["deposit_paid"] = 0;
    return offer;
}

Json initial_market() {
    // DEC-MARKET-005：开局四槽固定为 1 短篇 + 2 OVA + 1 TV-小；TV 使用 TV-小挑战基准。
    // 具体规格档位是 [M7_TEMP] 固定基线，抽取权重由 M7 校准。
    const ScaleSpec& tv_small = require_scale_spec("tv", "small");
    const ScaleSpec& ova_large = require_scale_spec("ova", "large");
    const ScaleSpec& ova_small = require_scale_spec("ova", "small");
    const ScaleSpec& short_small = require_scale_spec("short", "small");
    Json slots = Json::array();
    slots.push_back(make_offer("offer_01", "星海邮差", "publisher", "scifi", tv_small, 600, 700,
                               Json{{"domestic_streaming", 1800000}, {"overseas", 1400000}, {"merchandise", 1200000},
                                    {"music", 500000}, {"tv", 600000}, {"bd_dvd", 500000}},
                               Json::array({"domestic_streaming", "tv"}),
                               Json::array({"contract", "committee"}), Json::array({"partner_tv", "partner_stream"})));
    slots.push_back(make_offer("offer_02", "雨夜食堂", "publisher", "daily", ova_large, 520, 620,
                               Json{{"domestic_streaming", 2000000}, {"overseas", 800000}, {"merchandise", 600000},
                                    {"music", 400000}, {"tv", 500000}, {"bd_dvd", 400000}},
                               Json::array({"domestic_streaming"}),
                               Json::array({"contract", "committee"}), Json::array({"partner_stream", "partner_pub"})));
    slots.push_back(make_offer("offer_03", "机甲夏令营", "studio", "action", ova_small, 700, 760,
                               Json{{"domestic_streaming", 2200000}, {"overseas", 1200000}, {"merchandise", 2000000},
                                    {"music", 700000}, {"tv", 700000}, {"bd_dvd", 600000}},
                               Json::array({"domestic_streaming", "merchandise", "tv"}),
                               Json::array({"committee"}), Json::array({"partner_tv", "partner_pub"})));
    slots.push_back(make_offer("offer_04", "无声的告白", "publisher", "idol", short_small, 420, 520,
                               Json{{"domestic_streaming", 1400000}, {"overseas", 600000}, {"merchandise", 500000},
                                    {"music", 600000}, {"tv", 400000}, {"bd_dvd", 500000}},
                               Json::array({"domestic_streaming"}),
                               Json::array({"contract", "committee"}), Json::array({"partner_stream"})));
    // C-17：heat 的键是热度维度（sf/drama/family/romance），与上面 offer 的题材字段是两套分类；
    // 初值 [M7_TEMP]，第 1 周起由 weekly_market_step 按坐标逐周接管。
    return Json{{"heat", Json{{"sf", Json{{"level", "high"}, {"changed_week", 0}}},
                              {"drama", Json{{"level", "mid"}, {"changed_week", 0}}},
                              {"family", Json{{"level", "mid"}, {"changed_week", 0}}},
                              {"romance", Json{{"level", "low"}, {"changed_week", 0}}}}},
                {"slots", slots},
                {"custom_offer", nullptr},
                {"proposal", nullptr},
                {"refresh_week", 0},
                {"last_competition_round", 0},
                {"competitors", Json::array()}};
}

const Json* find_offer(const GameState& state, const std::string& offer_id) {
    if (!state.market.is_object()) return nullptr;
    const auto scan = [&offer_id](const Json& value) -> const Json* {
        if (value.is_object() && value.value("id", std::string{}) == offer_id) return &value;
        return nullptr;
    };
    if (state.market.contains("slots") && state.market.at("slots").is_array()) {
        for (const auto& slot : state.market.at("slots")) {
            if (const Json* hit = scan(slot)) return hit;
        }
    }
    for (const char* key : {"custom_offer", "proposal"}) {
        if (!state.market.contains(key) || !state.market.at(key).is_object()) continue;
        if (const Json* hit = scan(state.market.at(key))) return hit;
    }
    return nullptr;
}

const Json* find_partner(const GameState& state, const std::string& partner_id) {
    for (const auto& partner : state.partners) {
        if (partner.is_object() && partner.value("id", std::string{}) == partner_id) return &partner;
    }
    return nullptr;
}

int successful_channel_cooperations(const GameState& state, const std::string& window) {
    if (!state.archive.is_object() || !state.archive.contains("works") ||
        !state.archive.at("works").is_array()) {
        return 0;
    }
    int count = 0;
    for (const auto& record : state.archive.at("works")) {
        if (!record.is_object() || record.value("end_reason", std::string{}) != "completed" ||
            !record.contains("channel_breakdown") || !record.at("channel_breakdown").is_array()) {
            continue;
        }
        for (const auto& channel : record.at("channel_breakdown")) {
            if (channel.is_object() && channel.value("window", std::string{}) == window &&
                channel.value("net", static_cast<std::int64_t>(0)) > 0) {
                ++count;
                break;
            }
        }
    }
    return count;
}

std::optional<int> external_agency_fee_permille(const GameState& state, const std::string& window) {
    const int cooperations = successful_channel_cooperations(state, window);
    if (state.company.reputation >= 350 || cooperations >= 5) return kAgencyFeeCorePermille;
    if (state.company.reputation >= 190 || cooperations >= 3) return kAgencyFeeHighPermille;
    if (state.company.reputation >= 100 || cooperations >= 1) return kAgencyFeeNormalPermille;
    return std::nullopt;
}

std::optional<std::vector<std::pair<std::string, std::int64_t>>> commercial_participants(
    const GameState& state, const Project& work) {
    if (!work.committee_id) return std::nullopt;
    std::vector<std::pair<std::string, std::int64_t>> participants{
        {state.company.id, static_cast<std::int64_t>(work.investment.value("percent", 0)) * 100}};
    const Json* committee = nullptr;
    for (const auto& entry : state.committees) {
        if (entry.is_object() && entry.value("id", std::string{}) == *work.committee_id) {
            committee = &entry;
            break;
        }
    }
    if (committee == nullptr) return std::nullopt;
    const auto& members = committee->at("members");
    const bool per_partner = members.empty() ? work.offer.contains("fixed_prelaunch_cost")
                                             : members.front().contains("share_bps");
    if (!per_partner) {
        participants.emplace_back(*work.committee_id,
                                  static_cast<std::int64_t>(100 - work.investment.value("percent", 0)) * 100);
    } else {
        for (const auto& member : members) {
            participants.emplace_back(member.at("partner_id").get<std::string>(),
                                      member.at("share_bps").get<std::int64_t>());
        }
    }
    std::sort(participants.begin(), participants.end(), [](const auto& a, const auto& b) {
        return a.first < b.first;
    });
    return participants;
}

bool json_contains_id(const Json& node, const std::string& candidate) {
    if (node.is_array()) {
        return std::any_of(node.begin(), node.end(), [&candidate](const Json& item) {
            return json_contains_id(item, candidate);
        });
    }
    if (!node.is_object()) return false;
    for (const char* key : {"id", "offer_id"}) {
        if (node.contains(key) && node.at(key).is_string() && node.at(key).get<std::string>() == candidate) return true;
    }
    for (auto it = node.begin(); it != node.end(); ++it) {
        if (json_contains_id(it.value(), candidate)) return true;
    }
    return false;
}

std::string next_id(const GameState& state, const char* prefix, int existing) {
    const Json state_json = state;
    int index = existing + 1;
    while (true) {
        char buffer[48];
        std::snprintf(buffer, sizeof(buffer), "%s%02d", prefix, index);
        const std::string candidate = buffer;
        if (!json_contains_id(state_json, candidate)) return candidate;
        ++index;
    }
}

bool checked_multiply(std::int64_t a, std::int64_t b, std::int64_t& result) {
    if (a < 0 || b < 0 || (a != 0 && b > std::numeric_limits<std::int64_t>::max() / a)) return false;
    result = a * b;
    return true;
}

bool checked_multiply_divide(std::int64_t a, std::int64_t b, std::int64_t divisor,
                             std::int64_t& result) {
    std::int64_t product = 0;
    if (divisor <= 0 || !checked_multiply(a, b, product)) return false;
    result = product / divisor;
    return true;
}

int reputation_tier(std::int64_t reputation) {
    if (reputation >= 300000) return 7;
    if (reputation >= 60000) return 6;
    if (reputation >= 10000) return 5;
    if (reputation >= 2000) return 4;
    if (reputation >= 600) return 3;
    if (reputation >= 250) return 2;
    if (reputation >= 100) return 1;
    return 0;
}

std::vector<std::int64_t> largest_remainder(const std::vector<std::int64_t>& weights,
                                            std::int64_t total) {
    std::vector<std::int64_t> shares(weights.size(), 0);
    std::int64_t weight_sum = 0;
    for (const auto weight : weights) {
        if (weight < 0 || !archive_add(weight_sum, weight) || total < 0) return {};
    }
    if (total == 0 || weight_sum == 0) return shares;
    std::vector<std::pair<std::int64_t, std::size_t>> remainders;
    std::int64_t assigned = 0;
    for (std::size_t i = 0; i < weights.size(); ++i) {
        std::int64_t remainder = 0;
        const auto share = mul_divmod(weights[i], total, weight_sum, &remainder);
        shares[i] = share;
        assigned += share;
        remainders.emplace_back(remainder, i);
    }
    std::sort(remainders.begin(), remainders.end(), [](const auto& a, const auto& b) {
        return a.first != b.first ? a.first > b.first : a.second < b.second;
    });
    for (std::int64_t i = 0; i < total - assigned; ++i) {
        shares[remainders[static_cast<std::size_t>(i % remainders.size())].second] += 1;
    }
    return shares;
}

std::vector<std::int64_t> allocate_with_caps(const std::vector<std::int64_t>& weights,
                                             const std::vector<std::int64_t>& caps,
                                             std::int64_t room) {
    std::vector<std::int64_t> result(weights.size(), 0);
    std::vector<bool> open(weights.size(), true);
    for (std::size_t round = 0; round <= weights.size(); ++round) {
        std::vector<std::int64_t> active_weights;
        std::vector<std::size_t> indices;
        for (std::size_t i = 0; i < weights.size(); ++i) {
            if (open[i] && caps[i] > result[i]) {
                active_weights.push_back(weights[i]);
                indices.push_back(i);
            }
        }
        if (room <= 0 || active_weights.empty()) return result;
        const auto allocation = largest_remainder(active_weights, room);
        if (allocation.empty()) return {};
        bool capped = false;
        for (std::size_t i = 0; i < indices.size(); ++i) {
            const auto index = indices[i];
            const auto amount = std::min(allocation[i], caps[index] - result[index]);
            result[index] += amount;
            room -= amount;
            if (result[index] == caps[index]) {
                open[index] = false;
                capped = true;
            }
        }
        if (!capped) return result;
    }
    return {};
}

// 档位 → 千分比。非法或缺失档位返回 0，表示该维度不参与加权，不用 mid 伪装成有效热度。
int heat_level_permille(const std::string& level) {
    if (level == "boom") return 1200;
    if (level == "high") return 1100;
    if (level == "mid") return 1000;
    if (level == "low") return 900;
    return 0;
}

// C-17：题材热度因子 = 映射维度档位的加权均值；未映射题材或权重全缺失时中性 1000。
int heat_factor(const Json& market, const std::string& genre) {
    // C-17：题材不直接等同热度维度名，必须先经显式映射；未映射题材一律中性，
    // 不让字符串同名或默认值把热度伪装成"已生效参数"。
    if (!market.is_object() || !market.contains("heat") || !market.at("heat").is_object()) return 1000;
    const auto& heat = market.at("heat");
    int weighted = 0;
    int total_weight = 0;
    bool mapped = false;
    for (const auto& rule : kGenreHeatWeights) {
        if (genre != rule.genre) continue;
        mapped = true;
        if (!heat.contains(rule.dimension) || !heat.at(rule.dimension).is_object()) continue;
        const int permille = heat_level_permille(heat.at(rule.dimension).value("level", std::string{}));
        if (permille == 0) continue;
        weighted += permille * rule.weight_permille;
        total_weight += rule.weight_permille;
    }
    if (!mapped || total_weight == 0) return 1000;
    return weighted / total_weight;
}

int reputation_factor(std::int64_t reputation) {
    return std::clamp(800 + static_cast<int>(reputation) * 2, 800, 1400);
}

int quality_factor(int mean) { return std::clamp(200 + mean * 8, 200, kQualityFactorMax); }

std::string rating_of(int mean) {
    // M2/V3.5 统一口径：85/75/65/50。
    if (mean >= 85) return "S";
    if (mean >= 75) return "A";
    if (mean >= 65) return "B";
    if (mean >= 50) return "C";
    return "D";
}

void change_reputation(GameState& state, int delta, const std::string& reason,
                       std::optional<int> at_week = std::nullopt) {
    if (delta == 0) return;
    state.company.reputation = std::max<std::int64_t>(0, state.company.reputation + delta);
    state.company.reputation_log.push_back(
        ReputationLog{at_week.value_or(state.company.week), reason, delta, state.company.reputation});
}

// ---------------- 交付结算（正常 / 到期强制 / 关闭结清共用）----------------
// [PLACEHOLDER] 以下系数集中在此，等待数值标定；规则依据：
// DOMAIN_ARCHITECTURE §7.3.6（gate_completion_permille 决定扣罚与评价修正）、
// GAME_RULES 历史参数 deadline_revenue = 600‰（截止强制交付收入系数）。
constexpr int kForcedCommercialPermille = 600;
constexpr int kForcedPenaltyPermille = 300;   // 门槛完全未达时扣合同预算的 30%
constexpr int kForcedScorePenaltyMax = 10;    // 评价修正上限（分）

// 门槛项完成度：逐项按 work_done/(deliver_at×work_total) 封顶 1000 后取平均。
// 正常交付恒为 1000；只有强制/关闭路径会产生低于 1000 的值。
int gate_completion_permille(const Project& work) {
    std::int64_t sum = 0;
    int count = 0;
    walk_items(work, [&sum, &count](const WorkItem& item) {
        if (!item.is_gate) return;
        ++count;
        const std::int64_t need = static_cast<std::int64_t>(item.deliver_at) * item.work_total;
        if (need <= 0) {
            sum += 1000;
            return;
        }
        const std::int64_t have = static_cast<std::int64_t>(item.work_done) * 1000;
        sum += std::min<std::int64_t>(1000, have * 1000 / need);
    });
    return count == 0 ? 0 : static_cast<int>(sum / count);
}

std::pair<std::int64_t, std::int64_t> project_work_progress(const Project& work) {
    std::int64_t done = 0;
    std::int64_t total = 0;
    walk_items(work, [&done, &total](const WorkItem& item) {
        done += item.work_done;
        total += item.work_total;
    });
    return {done, total};
}

int scale_permille(const std::string& scale) {
    if (scale == "short") return 350;
    if (scale == "ova") return 650;
    if (scale == "movie") return 1600;
    return 1000;
}

// DEC-REP-001/002 声望结算。除四段阶段倍率外，正负基准、履约比例与取整口径均标 [M7_TEMP]，
// 由 #60 的 520 周模拟校准；当前取值为运行前登记的候选值，不代表已平衡。
// 取整口径（#60 候选）：逐段整数截断，即 base × ScalePermille / 1000 × 修正 / 1000。
enum class Fulfillment { Normal, SlightDelay, SevereDelayMet, Forced, Aborted };
enum class ReputationPenalty { Light, Moderate, Heavy, Top };

// 轻微延期的判定上界（周）。DEC-REP-002（2026-12-05）：原始截止日后第 1–2 周轻微，
// 第 3–4 周严重延期达标；request_extension 固定增加 4 周，故两个区间都可经真实交付路径到达。
constexpr int kSlightDelayMaxWeeks = 2;
// “中度负面”候选：重扣基准的 50%。DEC-REP-002 要求严重延期达标必须优于强制交付，
// 故不能与强制交付共用 100% 重扣；该比例待 M7 校准。
constexpr int kModeratePenaltyPermille = 500;

int positive_reputation_base(const std::string& rating) {
    static const std::map<std::string, int> kBase{{"S", 26000}, {"A", 9000}, {"B", 2400}, {"C", 550}, {"D", 0}};
    const auto found = kBase.find(rating);
    return found == kBase.end() ? 0 : found->second;
}

// DEC-REP-001 四段式阶段倍率，按变更前声望所属档位判定：
// 早期 T0–T2 <600、中期 T3–T4 600–9,999、成熟期 T5 10,000–59,999、巨头期 T6–T7 ≥60,000。
int reputation_stage_permille(ReputationPenalty penalty, std::int64_t reputation_before) {
    const int band = reputation_before < 600 ? 0 : reputation_before < 10000 ? 1 : reputation_before < 60000 ? 2 : 3;
    static constexpr int kLight[4] = {30, 250, 750, 1500};
    static constexpr int kHeavy[4] = {80, 500, 1150, 2000};
    static constexpr int kTop[4] = {100, 700, 1400, 2200};
    if (penalty == ReputationPenalty::Light) return kLight[band];
    if (penalty == ReputationPenalty::Top) return kTop[band];
    return kHeavy[band];   // Heavy 与 Moderate 共用重扣的阶段倍率
}

int negative_reputation_delta(ReputationPenalty penalty, std::int64_t reputation_before, const std::string& scale) {
    static const std::map<ReputationPenalty, int> kBase{
        {ReputationPenalty::Light, 1500}, {ReputationPenalty::Heavy, 12000}, {ReputationPenalty::Top, 35000}};
    int base = 0;
    if (penalty == ReputationPenalty::Moderate) {
        base = 12000 * kModeratePenaltyPermille / 1000;
    } else {
        const auto found = kBase.find(penalty);
        base = found == kBase.end() ? 0 : found->second;
    }
    const std::int64_t scaled = static_cast<std::int64_t>(base) * scale_permille(scale) / 1000;
    return -static_cast<int>(scaled * reputation_stage_permille(penalty, reputation_before) / 1000);
}

// [M7_TEMP] 质量未达标但仍完成交付的分档声望（占该评级达标基数的千分比）。
// 现实口径：交了片但被压价、口碑打折，与"根本没交出来/被索赔"是两种后果，前者不该清零；
// 中等质量的片子一部一部交出来，行业里也确实能慢慢累积信用（对应"安稳随缘也能玩"）。
// S/A 给两成半是刻意压低——达标与未达标的落差必须还在，否则 Q_min 失去意义。
int miss_reputation_permille(const std::string& rating) {
    static const std::map<std::string, int> kPermille{{"S", 250}, {"A", 250}, {"B", 300}, {"C", 300}, {"D", 0}};
    const auto found = kPermille.find(rating);
    return found == kPermille.end() ? 0 : found->second;
}

// [M7_TEMP] 委员会模式的声望上下限放大系数。
// 现实依据（docs/research/INDUSTRY_RESEARCH.md §3.1）：委员会是"共同出资分散高风险"，
// 制作公司除了拿制作费，还可能吃到成功报酬与窗口分成；反之项目砸了，投资与口碑一起赔。
// 所以同一部片，委员会模式下好评更值钱、差评和事故更伤——上限与下限都比承制拉开。
constexpr int kCommitteeReputationPermille = 1400;

int positive_reputation_delta(const std::string& rating, const std::string& scale, int fulfillment_permille) {
    const std::int64_t scaled = static_cast<std::int64_t>(positive_reputation_base(rating)) * scale_permille(scale) / 1000;
    return static_cast<int>(scaled * fulfillment_permille / 1000);
}

int miss_reputation_delta(const std::string& rating, const std::string& scale, int fulfillment_permille) {
    const std::int64_t base = static_cast<std::int64_t>(positive_reputation_base(rating)) *
                              miss_reputation_permille(rating) / 1000;
    const std::int64_t scaled = base * scale_permille(scale) / 1000;
    return static_cast<int>(scaled * fulfillment_permille / 1000);
}

// DEC-REP-002 互斥履约层级：交期维度只判定一次；正常/轻微延期取得正向收益，
// 严重延期达标与强制交付不再取得正向收益，分别按中度/重扣处理。
Fulfillment classify_fulfillment(const Project& work, bool forced, bool aborted, int delivery_week) {
    if (aborted) return Fulfillment::Aborted;
    if (forced) return Fulfillment::Forced;
    int original_deadline = work.deadline_week;
    if (work.extension.is_object() && work.extension.value("used", false)) {
        original_deadline -= work.extension.value("weeks", 0);
    }
    if (delivery_week <= original_deadline) return Fulfillment::Normal;
    return delivery_week - original_deadline <= kSlightDelayMaxWeeks ? Fulfillment::SlightDelay
                                                                     : Fulfillment::SevereDelayMet;
}

struct SettlementOutcome {
    bool ok = false;
    const char* code = "INVALID_STATE";
    std::string message;
    Json report = Json::object();
};

// 工作项所属单集 id（公共制作返回 null，由调用方保证不会走到这里）。
std::optional<std::string> episode_id_of(const Project& work, const std::string& item_id) {
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) {
                if (item.id == item_id) return episode.id;
            }
        }
    }
    return std::nullopt;
}

// 工作项所属阶段 key：外包的维度权重按阶段 + 驱动能力取，与社内同一条表。
std::string stage_key_of(const Project& work, const std::string& item_id) {
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) {
                if (item.id == item_id) return stage.key;
            }
        }
    }
    return std::string{};
}

int outsource_roll_permille(std::uint32_t seed, int week, const std::string& contract_id) {
    const std::uint32_t roll = kernel::draw(seed, week, kernel::Stream::production,
                                            kernel::hash_text(contract_id), kernel::hash_text("outsource_tick"));
    return static_cast<int>((static_cast<std::uint64_t>(roll) * 10000) >> 32U);
}

void fail_active_outsourcing(GameState& state, const std::string& work_id) {
    for (auto& contract : state.contracts) {
        if (!contract.is_object() || contract.value("work_id", std::string{}) != work_id) continue;
        if (contract.value("status", std::string{}) == "active") contract["status"] = "failed";
    }
}

bool advance_outsourcing(GameState& state, int week, Json& log, std::string& error) {
    std::vector<Json*> contracts;
    for (auto& contract : state.contracts) {
        if (contract.is_object() && contract.value("status", std::string{}) == "active") {
            contracts.push_back(&contract);
        }
    }
    std::sort(contracts.begin(), contracts.end(), [](const Json* a, const Json* b) {
        return a->at("id").get<std::string>() < b->at("id").get<std::string>();
    });

    std::map<std::string, Json> outcomes;
    std::map<std::string, std::vector<Json*>> normal_by_item;
    for (Json* contract : contracts) {
        const std::string contract_id = contract->at("id").get<std::string>();
        outcomes[contract_id] = Json{{"id", contract_id},
                                     {"contract_id", contract_id},
                                     {"item_id", contract->at("item_id")},
                                     {"result", "normal"},
                                     {"kind", "normal"},
                                     {"points", 0},
                                     {"weekly_cap", contract->at("weekly_cap")},
                                     {"work_done", contract->at("work_done")},
                                     {"status", contract->at("status")}};
        const Json* supplier = nullptr;
        for (const auto& candidate : state.suppliers) {
            if (candidate.is_object() && candidate.value("id", std::string{}) == contract->at("supplier_id").get<std::string>()) {
                supplier = &candidate;
                break;
            }
        }
        if (supplier == nullptr) {
            error = "外包供应商不存在: " + contract_id;
            return false;
        }
        const int r = supplier->at("reliability").get<int>();
        const int roll = outsource_roll_permille(state.seed, week, contract_id);
        const int rework_threshold = 10000 - 20 * (100 - r);
        if (roll >= rework_threshold) {
            Project* owner = find_work(state, contract->at("work_id").get<std::string>());
            WorkItem* item = owner == nullptr ? nullptr : find_item(*owner, contract->at("item_id").get<std::string>());
            if (item == nullptr) {
                error = "外包工作项不存在: " + contract_id;
                return false;
            }
            const auto penalty = std::max<std::int64_t>(1, contract->at("weekly_cap").get<std::int64_t>() / 4);
            // INV-12：contributors 是只追加的历史事实，工作项一旦有人参与过就不能被返工打成 0，
            // 否则「未开工项不得有参与者」会把合法状态判红、整个周结算返回 INTERNAL_ERROR。
            // 返工只吃掉合同自身已交付的量；工作项侧再留 1 点作为"已开工"的历史边界。
            const std::int64_t item_floor = item->contributors.empty() ? 0 : 1;
            const auto loss = std::min({penalty, contract->at("work_done").get<std::int64_t>(),
                                        static_cast<std::int64_t>(item->work_done) - item_floor});
            if (loss > 0) {
                contract->at("work_done") = contract->at("work_done").get<std::int64_t>() - loss;
                item->work_done -= static_cast<int>(loss);
            }
            outcomes[contract_id]["result"] = "rework";
            outcomes[contract_id]["kind"] = "rework";
            outcomes[contract_id]["points"] = -static_cast<std::int64_t>(loss);
        } else if (roll >= r * 100) {
            // 延误：本周 0 交付。只进周回执，不弹窗。
            outcomes[contract_id]["result"] = "delay";
            outcomes[contract_id]["kind"] = "delay";
            continue;
        } else {
            normal_by_item[contract->at("item_id").get<std::string>()].push_back(contract);
        }
    }

    for (auto& [item_id, contenders] : normal_by_item) {
        if (contenders.empty()) continue;
        Project* owner = find_work(state, contenders.front()->at("work_id").get<std::string>());
        WorkItem* item = owner == nullptr ? nullptr : find_item(*owner, item_id);
        if (item == nullptr) {
            error = "外包工作项不存在: " + item_id;
            return false;
        }
        if (item->remaining() <= 0) continue;
        struct Share {
            Json* contract;
            int supplier_quality;
        };
        std::vector<Share> shares;
        std::vector<std::int64_t> weights;
        std::vector<std::int64_t> allocation_caps;
        std::int64_t total_weight = 0;
        std::int64_t total_desired = 0;
        for (Json* contract : contenders) {
            const auto remaining = contract->at("work_total").get<std::int64_t>() -
                                   contract->at("work_done").get<std::int64_t>();
            const auto desired = std::min({remaining, contract->at("weekly_cap").get<std::int64_t>(),
                                           static_cast<std::int64_t>(item->remaining())});
            if (desired <= 0) continue;
            int supplier_quality = 0;
            for (const auto& candidate : state.suppliers) {
                if (candidate.is_object() &&
                    candidate.value("id", std::string{}) == contract->at("supplier_id").get<std::string>()) {
                    supplier_quality = candidate.value("quality", 0);
                    break;
                }
            }
            if (!archive_add(total_weight, remaining) || !archive_add(total_desired, desired)) {
                error = "外包工作项分配溢出: " + item_id;
                return false;
            }
            shares.push_back(Share{contract, supplier_quality});
            weights.push_back(remaining);
            allocation_caps.push_back(desired);
        }
        if (shares.empty() || total_weight <= 0) continue;
        const std::int64_t room = std::min(total_desired, static_cast<std::int64_t>(item->remaining()));
        const auto allocation = allocate_with_caps(weights, allocation_caps, room);
        if (allocation.empty()) {
            error = "外包工作项分配溢出: " + item_id;
            return false;
        }
        // 外包交付同样要写质量：供应商 quality 作为样本，通道与社内同构。
        // 不写质量会让"72% 的活由协力完成"在作品分里完全消失，v0.5 的质量线就永远够不到。
        const std::string stage_key = stage_key_of(*owner, item_id);
        const auto caps = kernel::quality_caps(*owner, *item);
        for (std::size_t i = 0; i < shares.size(); ++i) {
            auto& share = shares[i];
            const std::int64_t amount = allocation[i];
            if (amount <= 0) continue;
            share.contract->at("work_done") = share.contract->at("work_done").get<std::int64_t>() + amount;
            item->work_done += static_cast<int>(amount);
            const std::string contract_id = share.contract->at("id").get<std::string>();
            outcomes[contract_id]["points"] = outcomes[contract_id]["points"].get<std::int64_t>() + amount;
            if (share.supplier_quality > 0) {
                kernel::apply_outsourced_quality(*item, share.supplier_quality, static_cast<int>(amount),
                                                 state.seed, week, stage_key,
                                                 share.contract->at("id").get<std::string>(), caps);
            }
        }
    }

    for (Json* contract : contracts) {
        const std::string contract_id = contract->at("id").get<std::string>();
        if (contract->at("work_done").get<std::int64_t>() >= contract->at("work_total").get<std::int64_t>()) {
            contract->at("status") = "delivered";
            outcomes[contract_id]["kind"] = "delivered";
        } else if (week + 1 >= contract->at("due_week").get<std::int64_t>()) {
            contract->at("status") = "failed";
            outcomes[contract_id]["kind"] = "failed";
        }
        outcomes[contract_id]["work_done"] = contract->at("work_done");
        outcomes[contract_id]["status"] = contract->at("status");
        log.push_back(outcomes[contract_id]);
    }
    return true;
}

// cash_capped：允许把本次结清的固定前置成本与扣罚压到可支付现金之内（超出部分记 *_waived）。
// 适用于到期强制交付（deadline）与强制终局（bankrupt / time_limit）；主动关闭与正常交付仍原子拒绝。
SettlementOutcome settle_project(GameState& state, Project& work, const std::string& end_reason, bool forced,
                                  bool cash_capped = false,
                                  std::optional<int> settlement_week = std::nullopt);

// 关闭公司前先在副本逐项预演结清，确保进入不可逆 closing 后仍有合法后继。
SettlementOutcome close_company(GameState& state, const std::string& reason) {
    SettlementOutcome outcome;
    GameState preview = state;
    for (const auto& work : state.works) {
        Project* preview_work = find_work(preview, work.id);
        // 只有强制终局（破产 / 第 520 周）允许把扣罚压到可支付现金；主动关闭仍按原口径原子拒绝。
        const bool cash_capped = reason == "bankrupt" || reason == "time_limit";
        const auto settlement =
            settle_project(preview, *preview_work, "company_closed", !preview_work->deliverable(), cash_capped);
        if (!settlement.ok) return settlement;
    }
    for (const auto& work : state.works) fail_active_outsourcing(state, work.id);
    state.company.status = "closing";
    state.company.end_reason = reason;
    for (auto& work : state.works) {
        if (work.status != "producing") continue;
        work.status = "delivering";
        work.delivery = Json{{"reason", "company_closed"}, {"at_week", state.company.week}};
    }
    for (auto& member : state.staff) {
        if (member.employment == "temporary" && member.temporary_contract.is_object()) continue;
        member.assignment_work_id.reset();
    }
    // 待处理事件不得丢弃：调用方必须先确认没有 pending；这里不再静默清空。
    // 没有在制项目时无需逐个 finalize_delivery，直接结束（否则 closing→ended 无驱动）。
    if (state.works.empty()) state.company.status = "ended";
    outcome.ok = true;
    return outcome;
}

// 一次交付结算：质量聚合 → 评级 → 渠道收入 → 分账/奖励/扣罚 → 声望 → 委员会 →
// Archive → 清理。调用方负责守卫（producing / 门槛 / 截止）与最终 validate。
SettlementOutcome settle_project(GameState& state, Project& work, const std::string& end_reason, bool forced,
                                  bool cash_capped, std::optional<int> settlement_week) {
    SettlementOutcome outcome;
    const int week = settlement_week.value_or(state.company.week);
    const std::string work_id = work.id;
    const bool aborted = end_reason == "aborted";
    // DEC-EVENT-001：待处理事件不得因交付/中止/关闭被丢弃；先处理再结项。
    for (const auto& pending : state.events.pending) {
        if (pending.work_id != work_id) continue;
        outcome.code = "INVALID_PHASE";
        outcome.message = "该项目仍有待处理事件，请先处理： " + pending.event_id;
        return outcome;
    }
    fail_active_outsourcing(state, work_id);
    const int gcp = forced || aborted ? gate_completion_permille(work) : 1000;

    const auto quality = kernel::aggregate_work(work);
    // DEC-STAFF-008：Q_final = 权重加权基础分 + 核心审美奖励（按核心审美权重归一）。
    const Staff* supervisor = nullptr;
    if (work.supervisor_staff_id) {
        for (const auto& member : state.staff) {
            if (member.id == *work.supervisor_staff_id) supervisor = &member;
        }
    }
    const int q_final_milli = kernel::final_quality_milli(work, supervisor);
    const int q_final = q_final_milli / 1000;
    const int raw_score = q_final;
    const int correction = forced ? std::min(kForcedScorePenaltyMax, (1000 - gcp) / 100) : 0;
    const int score = clamp_int(raw_score - correction, 0, 105);
    const std::string rating = rating_of(score);

    // instantiate_work 是内部夹具入口；没有企划快照时也生成完整的冻结履历载荷。
    const Json fixture_offer = Json{{"id", work_id + "_offer"}, {"name", work_id}, {"source", "original"},
                                    {"genre", "fixture"}, {"scale", "short"}, {"contract_budget", 0}, {"ip_id", nullptr}};
    const Json& offer = work.offer.is_object() && !work.offer.empty() ? work.offer : fixture_offer;
    const bool m4_commercial = offer.contains("fixed_prelaunch_cost");
    const std::int64_t budget = offer.value("contract_budget", static_cast<std::int64_t>(0));
    const std::string genre = offer.value("genre", std::string{});
    const int qf = quality_factor(raw_score);
    const int hf = heat_factor(state.market, genre);
    const int rf = reputation_factor(state.company.reputation);
    const int sf = series_base_factor(state, work.ip_id, genre);

    const bool contract = work.mode != "committee";
    const int percent = work.investment.value("percent", 0);
    const auto [progress_done, progress_total] = project_work_progress(work);

    std::set<std::string> member_windows;
    if (work.committee_id) {
        for (const auto& committee : state.committees) {
            if (!committee.is_object() || committee.value("id", std::string{}) != *work.committee_id) continue;
            for (const auto& member : committee.at("members")) {
                if (member.is_object() && member.contains("channel")) {
                    member_windows.insert(member.at("channel").get<std::string>());
                }
            }
        }
    }
    const bool tv_member = member_windows.count("tv") > 0;
    const bool tv_purchased = work.tv_service.is_object() && work.tv_service.value("purchased", false);
    const std::set<std::string> baseline(work.channels.begin(), work.channels.end());
    std::optional<int> tv_agency;
    if (tv_member || tv_purchased) {
        tv_agency = 0;
    } else if (baseline.count("tv") > 0) {
        tv_agency = external_agency_fee_permille(state, "tv");
    }
    const int tv_multiplier = tv_member                                    ? kTvMultiplierMember
                              : tv_purchased                              ? kTvMultiplierPurchased
                              : tv_agency.has_value()                     ? kTvMultiplierAgency
                                                                           : 1000;

    Json channel_report = Json::array();
    std::int64_t gross_total = 0;
    std::int64_t bd_gross = 0;
    std::int64_t bd_revenue = 0;
    std::int64_t committee_pool = 0;
    std::int64_t non_bd_net_total = 0;
    for (const char* window_key : kCommercialWindows) {
        if (aborted) break;   // 中止项目不产生商业收入
        const std::string window = window_key;
        const bool bd = window == kWindowBd;
        const bool tv_service_window = window == "tv" && tv_purchased;
        // 承制只拿 BD/DVD；委员会按成员、企划或已购电视服务开放其余窗口。
        const bool open = bd || tv_service_window ||
                          (!contract && (member_windows.count(window) > 0 || baseline.count(window) > 0));
        std::int64_t potential = 0;
        if (offer.contains("channel_potentials") && offer.at("channel_potentials").is_object() &&
            offer.at("channel_potentials").contains(window) &&
            offer.at("channel_potentials").at(window).is_number_integer()) {
            potential = offer.at("channel_potentials").at(window).get<std::int64_t>();
        }
        if (!open || potential <= 0) continue;

        int agency = 0;
        if (!bd && !tv_service_window) {
            if (member_windows.count(window) == 0) {
                const auto fee = external_agency_fee_permille(state, window);
                if (!fee.has_value()) continue;
                agency = *fee;
            }
        }

        std::int64_t gross = potential;
        gross = gross * qf / 1000;
        gross = gross * hf / 1000;
        gross = gross * rf / 1000;
        gross = gross * sf / 1000;
        if (tv_boost_window(window)) gross = gross * tv_multiplier / 1000;
        if (forced) gross = gross * kForcedCommercialPermille / 1000;

        int channel_fee_permille = 0;
        if (m4_commercial && !bd) {
            channel_fee_permille = agency > 0 ? agency * 10
                : offer.at("channel_overhead_bps").at(window).get<std::int64_t>();
        }
        std::int64_t channel_fee = 0;
        if (!checked_multiply_divide(gross, channel_fee_permille, 10000, channel_fee)) {
            outcome.code = "INTERNAL_ERROR";
            outcome.message = "渠道费用计算溢出";
            return outcome;
        }
        const std::int64_t net = bd ? gross / 2
                                    : m4_commercial ? gross - channel_fee
                                                    : gross * (1000 - agency) / 1000;
        gross_total += gross;
        if (bd) {
            bd_gross += gross;
            bd_revenue += net;
        } else if (!contract) {
            non_bd_net_total += net;
            committee_pool += net;
        }
        Json channel = Json{{"window", window},
                            {"potential", potential},
                            {"quality_factor", qf},
                            {"heat_factor", hf},
                            {"reputation_factor", rf},
                            {"series_factor", sf},
                            {"tv_multiplier", tv_boost_window(window) ? tv_multiplier : 1000},
                            {"agency_fee_permille", agency},
                            {"gross", gross},
                            {"net", net},
                            {"owner", bd ? "company" : "committee_pool"}};
        if (m4_commercial) {
            channel["channel_fee_permille"] = channel_fee_permille;
            channel["channel_fee"] = channel_fee;
        }
        channel_report.push_back(std::move(channel));
    }

    std::int64_t company_share = 0;
    std::int64_t investor_share = 0;
    Json commercial_allocations = Json::array();
    // DEC-QUALITY-001：Q_min 合同验收。达标线取企划快照的 target_quality（0 = 未声明，不判违约）；
    // Q_final 目前用 aggregate mean——核心审美奖励尚未实现，这是已登记的近似口径。
    const int q_min = offer.value("target_quality", 0);
    const bool quality_miss = !aborted && q_min > 0 && q_final < q_min;
    const int quality_gap = quality_miss ? q_min - q_final : 0;
    std::int64_t quality_penalty = 0;
    if (quality_miss) {
        // 每低 1 分扣制作费 2%，上限 30%（千分比 20×gap，封顶 300）。
        const int rate_permille = std::min(300, quality_gap * 20);
        quality_penalty = budget * rate_permille / 1000;
    }

    std::int64_t reward = 0;
    if (contract && !aborted && bd_revenue >= budget && !quality_miss) {
        // DEC-QUALITY-001：质量未达 Q_min 时取消承制成功奖励。
        reward = budget * 200 / 1000;   // [PLACEHOLDER] 承制成功奖励 20%
    }

    std::optional<std::vector<std::pair<std::string, std::int64_t>>> participants;
    if (!contract) participants = commercial_participants(state, work);
    if (!contract && !participants) {
        outcome.code = "INVALID_STATE";
        outcome.message = "委员会项目缺少有效分账成员";
        return outcome;
    }
    std::vector<std::int64_t> weights;
    if (participants) {
        for (const auto& participant : *participants) weights.push_back(participant.second);
    }

    const std::int64_t fixed_prelaunch_cost = m4_commercial && !aborted
        ? offer.at("fixed_prelaunch_cost").get<std::int64_t>() : 0;
    std::int64_t fixed_prelaunch_cost_paid = fixed_prelaunch_cost;
    if (cash_capped && fixed_prelaunch_cost > 0) {
        std::int64_t company_income_before_fixed = 0;
        if (!archive_add(company_income_before_fixed, bd_revenue) ||
            !archive_add(company_income_before_fixed, reward)) {
            outcome.code = "INTERNAL_ERROR";
            outcome.message = "现金封顶的公司收入计算溢出";
            return outcome;
        }
        const auto can_pay = [&](std::int64_t paid, std::int64_t& company_income) {
            std::int64_t company_allocation = 0;
            if (participants) {
                const auto allocation = largest_remainder(weights, non_bd_net_total - std::min(paid, non_bd_net_total));
                if (allocation.empty() && non_bd_net_total != 0) return false;
                for (std::size_t i = 0; i < participants->size(); ++i) {
                    if ((*participants)[i].first == state.company.id) company_allocation = allocation[i];
                }
            }
            if (!archive_add(company_income, company_income_before_fixed) ||
                !archive_add(company_income, company_allocation)) return false;
            std::int64_t available = state.finance.balance;
            return archive_add(available, company_income) && paid <= available;
        };
        std::int64_t low = 0;
        std::int64_t high = fixed_prelaunch_cost;
        while (low < high) {
            const std::int64_t distance = high - low;
            const std::int64_t middle = low + distance / 2 + distance % 2;
            std::int64_t company_income = 0;
            if (can_pay(middle, company_income)) low = middle;
            else high = middle - 1;
        }
        fixed_prelaunch_cost_paid = low;
    }
    const std::int64_t fixed_prelaunch_cost_waived = fixed_prelaunch_cost - fixed_prelaunch_cost_paid;
    if (!contract && !aborted) {
        const std::int64_t pool_deduction = std::min(fixed_prelaunch_cost_paid, non_bd_net_total);
        committee_pool = non_bd_net_total - pool_deduction;
    }

    if (!contract) {
        const auto allocation = largest_remainder(weights, committee_pool);
        if (allocation.empty() && committee_pool != 0) {
            outcome.code = "INTERNAL_ERROR";
            outcome.message = "委员会净商业池分配溢出";
            return outcome;
        }
        for (std::size_t i = 0; i < participants->size(); ++i) {
            const auto& participant = (*participants)[i];
            if (participant.first == state.company.id) company_share = allocation[i];
            else investor_share += allocation[i];
            if (m4_commercial) {
                commercial_allocations.push_back(Json{{"participant_id", participant.first},
                                                      {"share_bps", participant.second},
                                                      {"amount", allocation[i]}});
            }
        }
        investor_share = committee_pool - company_share;
    }
    // DEC-PROJECT-001：中止按权威总工作量判定 50% 边界；委员会沉没投资与成本，不退款、不罚违约金。
    std::int64_t contract_refund = 0;
    std::int64_t penalty = 0;
    if (aborted && contract) {
        if (progress_total > 0 && progress_done * 2 > progress_total) {
            contract_refund = budget * (progress_total - progress_done) / progress_total;
        } else {
            penalty = budget * 150 / 1000;
        }
    } else if (!aborted && forced) {
        penalty = budget * (1000 - gcp) / 1000 * kForcedPenaltyPermille / 1000;
    }
    // 质量违约与强制交付扣罚可以同时发生（未做完且做砸了），DEC-QUALITY-001 未规定互斥。
    penalty += quality_penalty;
    const std::int64_t company_revenue = bd_revenue + company_share + reward;
    // #120 裁决 B1（2026-11-27）+ 2026-12-04 裁决（issue #63/#64）：强制结清不能把现金推到负数，
    // 否则 INV-25 与 §14.7 互相矛盾，公司会永久卡在无法行动的一周。可支付额 = 现有现金 + 本次收入 −
    // 已付固定前置成本；超出部分只在回执里记 penalty_waived，不产生欠款、递延或负现金。
    // 封顶适用于到期强制交付（deadline）与 bankrupt / time_limit 强制终局；
    // voluntary 主动关闭与正常交付不封顶，现金不足仍原子拒绝。
    std::int64_t penalty_waived = 0;
    if (cash_capped && penalty > 0) {
        const std::int64_t payable = state.finance.balance + company_revenue - fixed_prelaunch_cost_paid;
        if (penalty > payable) {
            penalty_waived = penalty - std::max<std::int64_t>(0, payable);
            penalty = std::max<std::int64_t>(0, payable);
        }
    }
    const std::int64_t balance_after_settlement =
        state.finance.balance + company_revenue - contract_refund - fixed_prelaunch_cost_paid - penalty;
    if (balance_after_settlement < 0 && !aborted && !cash_capped) {
        outcome.code = "INSUFFICIENT_FUNDS";
        outcome.message = "交付结算后现金余额将为负，已原子拒绝";
        return outcome;
    }

    if (m4_commercial && !contract && !aborted) {
        std::vector<std::int64_t> fixed_weights;
        std::vector<std::int64_t> fixed_caps;
        std::vector<std::size_t> fixed_indices;
        for (std::size_t i = 0; i < channel_report.size(); ++i) {
            auto& line = channel_report[i];
            if (line.value("window", std::string{}) == kWindowBd) continue;
            const auto net = line.value("net", static_cast<std::int64_t>(0));
            fixed_weights.push_back(net);
            fixed_caps.push_back(net);
            fixed_indices.push_back(i);
        }
        const auto deduction = std::min(fixed_prelaunch_cost_paid, non_bd_net_total);
        const auto fixed_shares = allocate_with_caps(fixed_weights, fixed_caps, deduction);
        if (fixed_shares.empty() && !fixed_weights.empty()) {
            outcome.code = "INTERNAL_ERROR";
            outcome.message = "固定前置成本渠道拆分超出净额上限";
            return outcome;
        }
        for (std::size_t i = 0; i < fixed_indices.size(); ++i) {
            auto& line = channel_report[fixed_indices[i]];
            line["net"] = line.value("net", static_cast<std::int64_t>(0)) - fixed_shares[i];
        }
    }

    std::vector<std::int64_t> pool_weights;
    std::vector<std::int64_t> pool_caps;
    std::vector<std::size_t> pool_indices;
    for (std::size_t i = 0; i < channel_report.size(); ++i) {
        auto& line = channel_report[static_cast<std::size_t>(i)];
        const bool bd = line.value("window", std::string{}) == kWindowBd;
        line["revenue"] = line.value("gross", static_cast<std::int64_t>(0));
        if (bd) {
            line["company_received"] = line.value("net", static_cast<std::int64_t>(0));
        } else {
            pool_weights.push_back(line.value("net", static_cast<std::int64_t>(0)));
            pool_caps.push_back(line.value("net", static_cast<std::int64_t>(0)));
            pool_indices.push_back(i);
        }
    }
    const auto channel_shares = allocate_with_caps(pool_weights, pool_caps, company_share);
    if (channel_shares.empty() && !pool_weights.empty()) {
        outcome.code = "INTERNAL_ERROR";
        outcome.message = "委员会渠道展示拆分超出净额上限";
        return outcome;
    }
    for (std::size_t i = 0; i < pool_indices.size(); ++i) {
        channel_report[pool_indices[i]]["company_received"] = channel_shares[i];
    }

    if (bd_revenue > 0) {
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".bd." + work_id, week, work_id, "commercial_share_received",
            bd_revenue, work.committee_id, "bd_dvd (company 50% share)"});
        state.finance.balance += bd_revenue;
    }
    if (company_share > 0) {
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".commercial." + work_id, week, work_id, "commercial_share_received",
            company_share, work.committee_id, "committee net pool share"});
        state.finance.balance += company_share;
    }
    if (reward > 0) {
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".reward." + work_id, week, work_id, "success_reward_received",
            reward, std::nullopt, "contract success reward"});
        state.finance.balance += reward;
    }
    if (contract_refund > 0) {
        // #227 F-1 裁决（方案②）：退款是还给合作方的现金，按负数出账，
        // 使 Σ(该项目流水) 与 finance_summary.profit 使用同一净额口径；Archive 侧字段仍记非负金额。
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".refund." + work_id, week, work_id, "contract_refund",
            -contract_refund, std::nullopt, "abort refund for incomplete work"});
        state.finance.balance -= contract_refund;
    }
    if (fixed_prelaunch_cost_paid > 0) {
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".distribution." + work_id + ".prelaunch", week, work_id, "distribution",
            -fixed_prelaunch_cost_paid, std::nullopt, "fixed prelaunch cost"});
        state.finance.balance -= fixed_prelaunch_cost_paid;
    }
    if (penalty > 0) {
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".penalty." + work_id, week, work_id, "penalty",
            -penalty, std::nullopt, aborted ? "abort penalty" : forced ? "forced delivery penalty" : "penalty"});
        state.finance.balance -= penalty;
    }

    // DEC-REP-001/002：按互斥履约层级结算；低于合同最低交付质量线时不计正向，
    // 由下方 DEC-QUALITY-001 的 Q_min 扣分处理，避免正向收益抵消应有扣罚。
    const std::string scale = offer.value("scale", std::string{"tv"});
    const Fulfillment fulfillment = classify_fulfillment(work, forced, aborted, week);
    int reputation_delta = 0;
    std::string reputation_reason;
    switch (fulfillment) {
        case Fulfillment::Aborted:
            reputation_delta = negative_reputation_delta(ReputationPenalty::Top, state.company.reputation, scale);
            reputation_reason = "项目中止";
            break;
        case Fulfillment::Forced:
            reputation_delta = negative_reputation_delta(ReputationPenalty::Heavy, state.company.reputation, scale);
            reputation_reason = "作品交付 " + rating + "（强制交付）";
            break;
        case Fulfillment::SevereDelayMet:
            reputation_delta = negative_reputation_delta(ReputationPenalty::Moderate, state.company.reputation, scale);
            reputation_reason = "作品交付 " + rating + "（严重延期交付）";
            break;
        case Fulfillment::SlightDelay:
            reputation_delta = quality_miss ? miss_reputation_delta(rating, scale, 700)
                                            : positive_reputation_delta(rating, scale, 700);
            reputation_reason = "作品交付 " + rating +
                (quality_miss ? "（轻微延期，未达 Q_min 按部分计入）" : "（轻微延期）");
            break;
        case Fulfillment::Normal:
            reputation_delta = quality_miss ? miss_reputation_delta(rating, scale, 1000)
                                            : positive_reputation_delta(rating, scale, 1000);
            reputation_reason = "作品交付 " + rating + (quality_miss ? "（未达 Q_min 按部分计入）" : "");
            break;
    }
    // 委员会模式放大上下限：同一部片，好评更值钱、事故更伤（承制不变）。
    if (!contract) reputation_delta = reputation_delta * kCommitteeReputationPermille / 1000;
    change_reputation(state, reputation_delta, reputation_reason, week);
    if (quality_miss) {
        // DEC-QUALITY-001：未达 Q_min 另扣 5–10 点，具体值由企划/事件预设提供，缺省 5。
        int preset_penalty = offer.value("q_min_reputation_penalty", 5);
        preset_penalty = std::clamp(preset_penalty, 5, 10);
        if (!contract) preset_penalty = preset_penalty * kCommitteeReputationPermille / 1000;
        change_reputation(state, -preset_penalty,
                          "质量未达 Q_min（" + std::to_string(score) + "/" + std::to_string(q_min) + "）", week);
    }

    // 委员会关闭 + 伙伴关系沉淀
    if (work.committee_id) {
        for (auto& committee : state.committees) {
            if (!committee.is_object() || committee.value("id", std::string{}) != *work.committee_id) continue;
            committee["status"] = "closed";
            committee["closed_week"] = week;
            static const std::map<std::string, int> kRelationshipDelta{{"S", 3}, {"A", 2}, {"B", 1}, {"C", 0}, {"D", -2}};
            for (auto& partner : state.partners) {
                if (!partner.is_object()) continue;
                bool member = false;
                for (const auto& m : committee.at("members")) {
                    if (m.value("partner_id", std::string{}) == partner.value("id", std::string{})) member = true;
                }
                if (!member) continue;
                const int base_delta = aborted ? 0 : forced ? std::min(0, kRelationshipDelta.at(rating))
                                                           : kRelationshipDelta.at(rating);
                // DEC-QUALITY-001：质量未达 Q_min 额外降低委员会合作好感度；数值 DEC 未给，暂定 -2 [PLACEHOLDER]。
                const int delta = base_delta + (quality_miss ? -2 : 0);
                partner["relationship"] = std::clamp(partner.value("relationship", 50) + delta, 0, 100);
                if (!partner.contains("history") || !partner.at("history").is_array()) partner["history"] = Json::array();
                partner["history"].push_back(Json{{"week", week}, {"work_id", work_id}, {"delta", delta},
                                                  {"reason", aborted ? "项目中止" : std::string("作品交付 ") + rating}});
            }
        }
    }

    // Archive：只追加，记录交付所需事实与对账
    const bool movie_project = work.offer.is_object() && work.offer.value("scale", std::string{}) == "movie";
    Json episode_records = Json::array();
    for (const auto& episode : work.episodes) {
        const auto ep = movie_project ? kernel::aggregate_work(work) : kernel::aggregate_episode(episode);
        Json dims = Json::object();
        // C-3：Archive 的六维展示固定 0–100；终评的 105 上限只在最终质量/评级侧使用。
        int dim_sum = 0;
        for (int i = 0; i < kDimensionCount; ++i) {
            const int value = std::min(ep.dims[static_cast<std::size_t>(i)], 100);
            dims[kDimensions[static_cast<std::size_t>(i)]] = value;
            dim_sum += value;
        }
        const int dim_mean = (dim_sum + kDimensionCount / 2) / kDimensionCount;
        Json record{{"id", episode.id}, {"quality", Json{{"dims", dims}, {"mean", dim_mean}}}};
        // DEC-Q10-001：单集第 2–5 阶段可外包项的实际外包覆盖率 R_ext；仅在确有外部交付点数时
        // 记录（可选字段，未外包集仍为 {id, quality}）。达阈值 700‰ [M7_TEMP] ⇒ 该集封顶 B。
        std::int64_t elig = 0;
        std::int64_t ext = 0;
        const std::size_t stage_end = episode.stages.size() - (movie_project ? 0 : 1);
        for (std::size_t s = 1; s < stage_end; ++s) {  // TV/OVA/短篇第 2–5 阶段；电影包含可外包声音工序
            for (const auto& item : episode.stages[s].items) {
                if (!item.outsourceable) continue;
                elig += item.work_total;
                ext += item.external_points;
            }
        }
        if (elig > 0 && ext > 0) {
            // ext 可能大于 elig：供应商返工/重交会让 external_points 累计超过该集外包项的总点数，
            // 于是比率会算出 >1000，归档校验（INV-22 要求 0..1000）直接判定记录非法。
            // 覆盖率在这里只是"该集外包占比"的展示/封顶标注，夹到 1000 即可（超 100% 等于全外包）。
            const int coverage_permille = static_cast<int>(std::clamp<std::int64_t>(ext * 1000 / elig, 0, 1000));
            record["external_coverage_permille"] = coverage_permille;
            if (coverage_permille >= kPackageCoverageThresholdPermille) record["grade_cap"] = std::string("B");
        }
        episode_records.push_back(std::move(record));
    }
    Json team = Json::array();
    std::set<std::string> contributors;
    walk_items(work, [&contributors](const WorkItem& item) {
        for (const auto& id : item.contributors) contributors.insert(id);
    });
    if (work.supervisor_staff_id) contributors.insert(*work.supervisor_staff_id);
    std::set<std::string> team_ids = contributors;
    for (const auto& snapshot : work.contributor_snapshots) team_ids.insert(snapshot.id);
    std::map<std::string, ContributorSnapshot> contributor_snapshots;
    for (const auto& snapshot : work.contributor_snapshots) contributor_snapshots[snapshot.id] = snapshot;
    for (const auto& id : team_ids) {
        const Staff* member = find_staff(state, id);
        if (member != nullptr) {
            const auto prior_snapshot = contributor_snapshots.find(id);
            const bool served_as_supervisor = (work.supervisor_staff_id && *work.supervisor_staff_id == member->id)
                || (prior_snapshot != contributor_snapshots.end() && prior_snapshot->second.is_supervisor.value_or(false));
            team.push_back(Json{{"id", member->id}, {"name", member->name}, {"role", member->role},
                                {"employment", member->employment}, {"abilities", staff_abilities_json(member->abilities)},
                                {"is_supervisor", served_as_supervisor}});
        } else {
            const auto snapshot = contributor_snapshots.find(id);
            if (snapshot != contributor_snapshots.end()) {
                Json entry = Json{{"id", snapshot->second.id}, {"name", snapshot->second.name},
                                  {"role", snapshot->second.role}};
                if (snapshot->second.employment) entry["employment"] = *snapshot->second.employment;
                if (snapshot->second.abilities) entry["abilities"] = staff_abilities_json(*snapshot->second.abilities);
                if (snapshot->second.is_supervisor) entry["is_supervisor"] = *snapshot->second.is_supervisor;
                team.push_back(std::move(entry));
            }
        }
    }
    Json delivery_growth = Json::array();
    if (!aborted && !forced) {
        std::set<std::string> growth_contributors = contributors;
        if (work.supervisor_staff_id) growth_contributors.insert(*work.supervisor_staff_id);
        for (const auto& id : growth_contributors) {
            Staff* member = find_staff(state, id);
            if (member == nullptr || member->employment == "temporary") continue;
            const auto revealed_before = member->revealed_potential;
            if (!kernel::reveal_next_potential(*member)) continue;
            Json revealed = Json::array();
            for (int i = 0; i < kAbilityCount; ++i) {
                const auto index = static_cast<std::size_t>(i);
                if (!revealed_before[index] && member->revealed_potential[index]) revealed.push_back(kAbilities[index]);
            }
            delivery_growth.push_back(Json{{"staff_id", member->id}, {"potential_revealed", revealed}});
        }
    }
    Json dims = Json::object();
    int archived_dim_sum = 0;
    for (int i = 0; i < kDimensionCount; ++i) {
        const int value = std::min(quality.dims[static_cast<std::size_t>(i)], 100);
        dims[kDimensions[static_cast<std::size_t>(i)]] = value;
        archived_dim_sum += value;
    }
    const int archived_dim_mean = (archived_dim_sum + kDimensionCount / 2) / kDimensionCount;

    // DEC-ECON-001：只汇总归因到本项目的直接成本；公司固定成本保持 work_id=null。
    static const std::set<std::string> kCostCategories{"salary", "production", "temporary", "outsourcing", "events",
                                                       "extension", "distribution", "penalty", "development"};
    Json cost_breakdown = Json::object();
    std::int64_t total_costs = 0;
    for (const auto& entry : state.finance.entries) {
        if (!entry.work_id || *entry.work_id != work_id) continue;
        if (kCostCategories.find(entry.category) == kCostCategories.end()) continue;
        const std::int64_t amount = -entry.amount;
        if (amount <= 0) continue;
        cost_breakdown[entry.category] = cost_breakdown.value(entry.category, static_cast<std::int64_t>(0)) + amount;
        total_costs += amount;
    }
    const std::int64_t investment_paid = work.investment.value("paid", static_cast<std::int64_t>(0));
    const std::int64_t profit = budget - contract_refund + company_revenue - investment_paid - total_costs;

    // 外包归因（DEC-VENDOR-003 的终态：项目结清时把合同聚合成一份履历快照，
    // 保留"花多少、坏了几分、交出多少点"，随后合同实体仍随项目删除）。
    std::int64_t outsourcing_contracts = 0;
    std::int64_t outsourcing_failed = 0;
    std::int64_t outsourcing_points = 0;
    std::int64_t outsourcing_spend = 0;
    for (const auto& contract : state.contracts) {
        if (!contract.is_object() || contract.value("work_id", std::string{}) != work_id) continue;
        ++outsourcing_contracts;
        if (contract.value("status", std::string{}) == "failed") ++outsourcing_failed;
        outsourcing_points += contract.at("work_done").get<std::int64_t>();
        outsourcing_spend += contract.at("fee_paid").get<std::int64_t>();
    }

    Json record = Json{{"id", work_id},
                       {"ip_id", work.ip_id ? Json(*work.ip_id) : Json(nullptr)},
                       {"offer_id", offer.value("id", std::string{})},
                       {"name", offer.value("name", std::string{})},
                       {"source", offer.value("source", std::string{})},
                       {"genre", genre},
                       {"scale", offer.value("scale", std::string{})},
                       {"mode", work.mode},
                       {"investment_percent", percent},
                       {"start_week", work.opened_week},
                       {"end_week", week},
                       {"end_reason", end_reason},
                       {"status", aborted ? "ABORTED" : "DELIVERED"},
                       {"forced", forced},
                       {"gate_completion_permille", gcp},
                       {"aborted_week", aborted ? Json(week) : Json(nullptr)},
                       {"penalty_paid", penalty},
                       // 归档 quality 保留六维聚合（展示用，0–100）；评级与 Q_min 走 quality_score / Q_final（≤105）
                       {"quality", Json{{"dims", dims}, {"mean", archived_dim_mean}}},
                       {"quality_score", score},
                       {"rating", rating},
                       {"commercial_revenue", gross_total},
                       {"bd_gross", bd_gross},
                       {"bd_revenue", bd_revenue},
                       {"committee_pool", committee_pool},
                       {"investor_share", investor_share},
                       {"company_received", company_revenue},
                       {"finance_summary", Json{{"contract_received", budget},
                                                {"contract_refund", contract_refund},
                                                {"investment_paid", investment_paid},
                                                {"commercial_share", company_share + bd_revenue},
                                                {"bd_revenue", bd_revenue},
                                                {"success_reward", reward},
                                                {"penalty", penalty},
                                                {"costs", cost_breakdown},
                                                {"total_costs", total_costs},
                                                {"profit", profit}}},
                       {"channel_breakdown", channel_report},
                       {"episodes", episode_records},
                       {"team", team},
                       {"outsourcing_summary", Json{{"contracts", outsourcing_contracts},
                                                    {"failed", outsourcing_failed},
                                                    {"points", outsourcing_points},
                                                    {"spend", outsourcing_spend}}},
                       {"rules_status", "placeholder"}};
    if (m4_commercial) {
        record["commercial_allocations"] = commercial_allocations;
        record["fixed_prelaunch_cost"] = fixed_prelaunch_cost;
        record["fixed_prelaunch_cost_paid"] = fixed_prelaunch_cost_paid;
        record["fixed_prelaunch_cost_waived"] = fixed_prelaunch_cost_waived;
    }
    if (!state.archive.contains("works") || !state.archive.at("works").is_array()) state.archive["works"] = Json::array();
    state.archive["works"].push_back(record);
    // 中止保留作品履历，但不把未交付作品加入 IP 系列。
    if (!aborted && work.ip_id) {
        if (!state.archive.contains("series") || !state.archive.at("series").is_array()) state.archive["series"] = Json::array();
        Json* series = nullptr;
        for (auto& entry : state.archive.at("series")) {
            if (entry.is_object() && entry.value("ip_id", std::string{}) == *work.ip_id) {
                series = &entry;
                break;
            }
        }
        if (series == nullptr) {
            state.archive["series"].push_back(Json{{"ip_id", *work.ip_id}, {"title", record.at("name")},
                                                   {"works", Json::array({work_id})}, {"last_week", week}});
        } else {
            (*series)["works"].push_back(work_id);
            (*series)["last_week"] = week;
        }
    }

    outcome.report = Json{{"work_id", work_id},
                          {"end_reason", end_reason},
                          {"archived", true},
                          {"status", aborted ? "ABORTED" : "DELIVERED"},
                          {"rules_status", "placeholder"},
                          {"forced", forced},
                          {"gate_completion_permille", gcp},
                          {"rating", rating},
                          {"quality_score", score},
                          {"commercial_revenue", gross_total},
                          {"bd_gross", bd_gross},
                          {"bd_revenue", bd_revenue},
                          {"committee_pool", committee_pool},
                          {"company_received", company_revenue},
                          {"commercial_share", company_share},
                          {"investor_share", investor_share},
                          {"success_reward", reward},
                          {"contract_refund", contract_refund},
                          {"q_min", q_min},
                          {"q_final", q_final},
                          {"q_final_milli", q_final_milli},
                          {"quality_gap", quality_gap},
                          {"quality_penalty", quality_penalty},
                          {"penalty", penalty},
                          {"penalty_paid", penalty},
                          {"penalty_waived", penalty_waived},
                          {"total_costs", total_costs},
                          {"net_received", company_revenue - contract_refund - fixed_prelaunch_cost_paid - penalty},
                          {"channels", channel_report},
                          {"growth", {{"potential_revealed", delivery_growth}}}};
    if (m4_commercial) {
        outcome.report["commercial_allocations"] = commercial_allocations;
        outcome.report["fixed_prelaunch_cost"] = fixed_prelaunch_cost;
        outcome.report["fixed_prelaunch_cost_paid"] = fixed_prelaunch_cost_paid;
        outcome.report["fixed_prelaunch_cost_waived"] = fixed_prelaunch_cost_waived;
    }

    // 终态合同随项目一起清掉。冻结契约要求终态合同仍可校验引用，但当前没有外包归档形状，
    // 该缺口已登记在 DATA_DICTIONARY §3.10，不在校验里放宽、也不在这里留悬空引用。
    state.contracts.erase(std::remove_if(state.contracts.begin(), state.contracts.end(), [&work_id](const Json& contract) {
        return contract.is_object() && contract.value("work_id", std::string{}) == work_id;
    }), state.contracts.end());
    // 清理：临时员工随合同项目退出，核心员工只解绑；pending 已在入口拒绝，不在此删除。
    state.staff.erase(std::remove_if(state.staff.begin(), state.staff.end(), [&work_id](const Staff& member) {
        if (member.employment != "temporary") return false;
        if (member.assignment_work_id && *member.assignment_work_id == work_id) return true;
        return member.temporary_contract.is_object() &&
               member.temporary_contract.value("work_id", std::string{}) == work_id;
    }), state.staff.end());
    for (auto& member : state.staff) {
        if (member.assignment_work_id && *member.assignment_work_id == work_id) member.assignment_work_id.reset();
    }
    // §11.2：临时员工随项目退出名册后，别处留下的指派锁会变成悬空引用，必须在同一次提交里清掉。
    for (auto& other : state.works) {
        auto& locks = other.plan.item_locks;
        locks.erase(std::remove_if(locks.begin(), locks.end(), [&state](const AssignmentLock& lock) {
            for (const auto& member : state.staff) {
                if (member.id == lock.staff_id) return false;
            }
            return true;
        }), locks.end());
    }
    state.works.erase(std::remove_if(state.works.begin(), state.works.end(),
                                     [&work_id](const Project& item) { return item.id == work_id; }),
                      state.works.end());

    outcome.ok = true;
    return outcome;
}

bool apply_event_effects(GameState& state, Project& work, const std::vector<EffectView>& effects, int week,
                         const std::string& event_id, const std::string& source_partner_id,
                         const std::string& scope);

bool apply_event_option(GameState& state, const PendingEvent& pending, const EventOptionView& option, int week,
                        bool automatic) {
    Project* work = find_work(state, pending.work_id);
    if (work == nullptr) return false;
    std::int64_t cost = option.cost;
    if (automatic) cost = std::min<std::int64_t>(cost, state.finance.balance);
    if (cost > 0) {
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".event." + pending.event_id + "." + pending.work_id,
            week, pending.work_id, "events", -cost, std::nullopt, pending.event_id});
        state.finance.balance -= cost;
    }
    if (!apply_event_effects(state, *work, option.effects, week, pending.event_id, pending.source_partner_id,
                             pending.scope)) return false;
    auto& entry = state.events.per_work[pending.work_id];
    if (pending.cooldown_weeks > 0) entry.cooldowns[pending.event_id] = week + pending.cooldown_weeks;
    if (pending.once_per_project &&
        std::find(entry.major_seen.begin(), entry.major_seen.end(), pending.event_id) == entry.major_seen.end()) {
        entry.major_seen.push_back(pending.event_id);
    }
    return true;
}

// 默认消极/保守分支（M0 §14.11）：负向事件用 abandon；正向事件按内容规范必须有 accept 与
// decline，保守分支即 decline。两者都没有时返回 nullptr，由调用方按非法状态拒绝。
const EventOptionView* default_event_option(const PendingEvent& pending) {
    for (const auto& option : pending.options) {
        if (option.kind == "abandon") return &option;
    }
    for (const auto& option : pending.options) {
        if (option.kind == "decline") return &option;
    }
    return nullptr;
}

// #121：按选项 id 查找冻结快照中的分支；只认保守类型，避免误把玩家正向选项当超时惩罚。
const EventOptionView* find_timeout_option(const PendingEvent& pending, const std::string& option_id) {
    for (const auto& option : pending.options) {
        if (option.id != option_id) continue;
        return (option.kind == "abandon" || option.kind == "decline") ? &option : nullptr;
    }
    return nullptr;
}

// #120：强制终局的 pending 结清。破产与第 520 周已经没有玩家决策机会，但事件不能丢弃、
// 也不能留下指向已关闭项目的悬空条目，因此逐条执行冻结快照里的默认保守分支：
//   1. 顺序固定为 (work_id, event_id) 排序，与数组顺序、项目遍历顺序无关；
//   2. 费用沿用自动结算的现金封顶，效果走同一条事件账本，不新增收入类目；
//   3. 每条成功后才从 pending 移除；任一条失败由调用方回滚到阶段快照，不留半状态。
// 结清明细复用 stage-7 已登记的 report.events.expired[] 形状（work_id/event_id/option_id/automatic），
// 不新增持久字段；现金变化可由 Finance 流水对账，归档级索引字段名待 #53 冻结。
bool settle_pending_for_terminal(GameState& state, int week, Json& expired, std::string& code,
                                 std::string& message) {
    std::vector<PendingEvent> ordered = state.events.pending;
    std::sort(ordered.begin(), ordered.end(), [](const PendingEvent& a, const PendingEvent& b) {
        if (a.work_id != b.work_id) return a.work_id < b.work_id;
        return a.event_id < b.event_id;
    });
    for (const auto& pending : ordered) {
        const EventOptionView* option = default_event_option(pending);
        if (option == nullptr) {
            code = "INVALID_STATE";
            message = "终局事件缺少默认保守分支: " + pending.event_id;
            return false;
        }
        if (!apply_event_option(state, pending, *option, week, true)) {
            code = "INVALID_STATE";
            message = "终局事件效果无法通过领域规则提交: " + pending.event_id;
            return false;
        }
        auto& events = state.events.pending;
        const auto hit = std::find_if(events.begin(), events.end(), [&pending](const PendingEvent& item) {
            return item.work_id == pending.work_id && item.event_id == pending.event_id;
        });
        if (hit == events.end()) {
            code = "INVALID_STATE";
            message = "终局事件重复处理: " + pending.event_id;
            return false;
        }
        events.erase(hit);
        expired.push_back(Json{{"work_id", pending.work_id},
                               {"event_id", pending.event_id},
                               {"option_id", option->id},
                               {"automatic", true}});
    }
    return true;
}

}  // namespace

// 公开只读入口：把匿名命名空间里的派生函数暴露给测试，保证断言对着实际注入值。
kernel::FacilityEffects facility_effects_of(const GameState& state) {
    return compute_facility_effects(state);
}

std::int64_t facility_maintenance_of(const GameState& state) {
    return facility_weekly_maintenance(state);
}

std::string initialize(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        const auto seed = request.value("seed", static_cast<std::uint32_t>(0));
        const std::string name = request.value("company_name", std::string("新动画工作室"));

        // 事件卡是内容，不是代码：目录校验失败时拒绝开局，避免运行时静默少事件。
        const auto& cards = event::catalog();
        if (!cards.ok()) {
            const std::string detail = cards.issues.empty()
                ? std::string("没有可用卡片")
                : cards.issues.front().card_id + "." + cards.issues.front().field + ": " + cards.issues.front().message;
            return encode(error_body("INVALID_STATE", "事件内容目录无效: " + detail));
        }

        GameState state;
        state.version = kContractVersion;
        state.seed = seed;
        state.company.id = "company_01";
        state.company.name = name;
        state.company.founded_week = 0;
        state.company.week = 0;
        state.company.status = "running";
        state.company.reputation = 100;
        state.company.facility_expansion_level = 0;

        auto make_staff = [](const std::string& id, const std::string& staff_name, const std::string& role,
                             std::array<int, kAbilityCount> abilities, std::array<int, kAbilityCount> potential,
                             const char* talent, std::int64_t weekly_salary) {
            Staff member;
            member.id = id;
            member.name = staff_name;
            member.role = role;
            member.employment = "core";
            member.abilities = abilities;
            for (int i = 0; i < kAbilityCount; ++i) {
                member.potential[static_cast<std::size_t>(i)] =
                    std::min(100, potential[static_cast<std::size_t>(i)]);
            }
            member.talent_type = talent;
            member.weekly_salary = weekly_salary;
            // 创始名册不是通过 hire_core 进来的，没有签约费可记；
            // 留 0 才不会凭空出现一笔从未入过账的 signing_fee。
            member.signing_fee = 0;
            member.fatigue = 0;
            member.morale = 80;
            return member;
        };
        // 开局名册按开局需要定制（2026-12-06）：四槽企划（短篇-小 / OVA-小 / OVA-大 / TV-小）
        // 必须都有人能接，不可外包工序（系列构成、剧本、演出规划、Layout、人设、美术设定、
        // 合成、混音、母版）要尽量有人主责。因此配成 监督 / 作画 / 演出 / 脚本：
        // 监督与演出各自通过项目矩阵，双开时可由演出通道接管短篇/OVA。
        // 分工：陆知远=终审与统筹，程野=Layout/一原/人设，温以宁=分镜演出，苏迟=系列构成与剧本。
        // 周薪走招聘同一套公式（kSalaryBase + 主能力 × kSalaryPerPrimary），
        // 创始名册不再另立手写档位：主能力分别是演出 82 / 原画 84 / 演出 76 / 企划 82，
        // 对应 44,600 / 45,200 / 42,800 / 44,600，合计 177,200 元/周。
        state.staff.push_back(make_staff("staff_dir", "陆知远", "监督",
                                         {70, 82, 55, 48, 45, 40, 62}, {82, 92, 64, 56, 54, 50, 76},
                                         "steady_floor", kSalaryBase + 82 * kSalaryPerPrimary));
        state.staff.push_back(make_staff("staff_ka", "程野", "作画",
                                         {25, 40, 84, 72, 46, 22, 38}, {34, 48, 94, 86, 58, 30, 48},
                                         "slow_polish", kSalaryBase + 84 * kSalaryPerPrimary));
        state.staff.push_back(make_staff("staff_anim", "温以宁", "演出",
                                         {58, 76, 62, 54, 44, 36, 48}, {72, 88, 74, 68, 56, 46, 62},
                                         "fast_push", kSalaryBase + 76 * kSalaryPerPrimary));
        state.staff.push_back(make_staff("staff_post", "苏迟", "脚本",
                                         {82, 68, 30, 22, 24, 46, 42}, {92, 80, 38, 30, 34, 58, 54},
                                         "deadline_calm", kSalaryBase + 82 * kSalaryPerPrimary));

        state.suppliers = initial_suppliers();
        state.partners = initial_partners();
        // 开局现金按「付得起最贵企划定金 + 留下与原设计相当的缓冲」定：TV-小 定金
        // 170,000,000 × 50‰ = 8,500,000，扣完还剩 2,100,000，按 377,200/周 约撑 5.6 周。
        state.finance.opening_funds = 10600000;
        state.finance.balance = 10600000;
        state.market = initial_market();
        state.events = EventState{};
        state.recruitment = initial_recruitment(seed);
        refresh_temporary_slot(state, 0);
        refresh_content_candidates(state, 0);
        state.archive = Json{{"works", Json::array()}, {"series", Json::array()}, {"company_result", nullptr}};

        const auto errors = validate(state);
        if (!errors.empty()) {
            return encode(error_body("INVALID_STATE", errors.front()));
        }
        return encode(Json{{"state", state}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string instantiate_work(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        const Json blueprint = request.at("blueprint");
        const std::string work_id = request.value("work_id", std::string("work_01"));
        const int duration_weeks = request.value("duration_weeks", 26);

        if (find_work(state, work_id) != nullptr) {
            return encode(error_body("INVALID_INPUT", "work_id 已存在"));
        }

        Project work;
        std::string error;
        if (!instantiate(blueprint, work_id, state.company.week, duration_weeks, work, error)) {
            return encode(error_body("INVALID_INPUT", error));
        }
        state.works.push_back(std::move(work));
        if (!designate_supervisor(state, state.works.back())) {
            return encode(error_body("INVALID_STATE", "INV-27 开工需要一名合格监督，名册中无可用候选人"));
        }

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}, {"work_id", work_id}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string set_plan(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        const std::string work_id = request.at("work_id").get<std::string>();
        const Json plan = request.at("plan");

        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有制作中的项目可以改计划"));

        // 枚举必须校验：非法取值一旦落库，排序会静默退回默认行为，玩家看不出原因。
        auto one_of = [](const std::string& value, std::initializer_list<const char*> allowed) {
            for (const char* candidate : allowed) {
                if (value == candidate) return true;
            }
            return false;
        };
        std::string intensity = work->plan.intensity;
        std::string focus = work->plan.focus;
        std::string outsourcing = work->plan.outsourcing;
        bool overtime = work->plan.overtime;
        if (plan.contains("intensity")) {
            if (!plan.at("intensity").is_string()) return encode(error_body("INVALID_INPUT", "intensity 必须是字符串"));
            intensity = plan.at("intensity").get<std::string>();
            if (!one_of(intensity, {"low", "standard", "high"})) return encode(error_body("INVALID_INPUT", "intensity 取值非法"));
        }
        if (plan.contains("focus")) {
            if (!plan.at("focus").is_string()) return encode(error_body("INVALID_INPUT", "focus 必须是字符串"));
            focus = plan.at("focus").get<std::string>();
            if (!one_of(focus, {"quality", "schedule", "cost"})) return encode(error_body("INVALID_INPUT", "focus 取值非法"));
        }
        if (plan.contains("outsourcing")) {
            if (!plan.at("outsourcing").is_string()) return encode(error_body("INVALID_INPUT", "outsourcing 必须是字符串"));
            outsourcing = plan.at("outsourcing").get<std::string>();
            if (!one_of(outsourcing, {"none", "gap_fill", "aggressive"})) return encode(error_body("INVALID_INPUT", "outsourcing 取值非法"));
        }
        if (plan.contains("overtime")) {
            if (!plan.at("overtime").is_boolean()) return encode(error_body("INVALID_INPUT", "overtime 必须是布尔值"));
            overtime = plan.at("overtime").get<bool>();
        }
        // §11.2：自动流转可以整体关闭，与人工指派锁配合使用；指派锁本身走 assign_work_item 命令。
        bool auto_flow = work->plan.auto_flow;
        if (plan.contains("auto_flow")) {
            if (!plan.at("auto_flow").is_boolean()) return encode(error_body("INVALID_INPUT", "auto_flow 必须是布尔值"));
            auto_flow = plan.at("auto_flow").get<bool>();
        }
        // §10.3 / §11.1 第 3 档：项目级专项打磨开关，缺省关闭；只在自动流转开启时生效。
        bool polish = work->plan.polish;
        if (plan.contains("polish")) {
            if (!plan.at("polish").is_boolean()) return encode(error_body("INVALID_INPUT", "polish 必须是布尔值"));
            polish = plan.at("polish").get<bool>();
        }

        // 定向目标：字段缺省时保持原值（改 focus 不应该顺手把目标清掉），显式 null 才清除。
        std::optional<Target> target = work->plan.target;
        if (plan.contains("target")) {
            const auto& raw = plan.at("target");
            if (raw.is_null()) {
                target.reset();
            } else if (raw.is_object()) {
                const std::string kind = raw.value("kind", std::string{});
                const std::string id = raw.value("id", std::string{});
                bool valid = false;
                if (kind == "episode") {
                    valid = std::any_of(work->episodes.begin(), work->episodes.end(),
                                        [&id](const Episode& episode) { return episode.id == id; });
                } else if (kind == "stage") {
                    valid = stage_index(id) >= 0;
                }
                if (!valid) return encode(error_body("INVALID_INPUT", "target 必须指向本项目单集或合法阶段"));
                target = Target{kind, id};
            } else {
                return encode(error_body("INVALID_INPUT", "target 必须是对象或 null"));
            }
        }

        work->plan.intensity = intensity;
        work->plan.focus = focus;
        work->plan.outsourcing = outsourcing;
        work->plan.overtime = overtime;
        work->plan.auto_flow = auto_flow;
        work->plan.polish = polish;
        work->plan.target = target;

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}


// 清空一名员工在所有项目上的人工指派锁。调动/离岗时旧指派不得跟到新归属下静默生效。
void clear_item_locks(GameState& state, const std::string& staff_id) {
    for (auto& work : state.works) {
        auto& locks = work.plan.item_locks;
        locks.erase(std::remove_if(locks.begin(), locks.end(),
                                   [&staff_id](const AssignmentLock& lock) { return lock.staff_id == staff_id; }),
                    locks.end());
    }
}

std::string assign_staff(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (!request.contains("staff_id") || !request.at("staff_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "staff_id 必须是字符串"));
        }
        if (!request.contains("work_id")) {
            return encode(error_body("INVALID_INPUT", "work_id 必填；取消分配请显式传 null"));
        }
        const std::string staff_id = request.at("staff_id").get<std::string>();

        Staff* member = find_staff(state, staff_id);
        if (member == nullptr) return encode(error_body("NOT_FOUND", "员工不存在"));

        // M0 命令 4 的语义是 assign_staff(staff_id, work_id|null)。
        // 非法类型不能被静默解释成"取消分配"——那会让客户端一个拼写错误改变玩家归属。
        // 目标先算出来，监督岗位才能在同一份副本里原子处理，不留可观察的空缺中间态（§14.8）。
        std::optional<std::string> destination;
        if (request.at("work_id").is_null()) {
            destination.reset();
        } else if (request.at("work_id").is_string()) {
            const std::string work_id = request.at("work_id").get<std::string>();
            if (work_id.empty()) return encode(error_body("INVALID_INPUT", "work_id 不能为空字符串"));
            const Project* work = find_work(state, work_id);
            if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
            if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有制作中的项目可以分配人员"));
            destination = work_id;
        } else {
            return encode(error_body("INVALID_INPUT", "work_id 必须是字符串或 null"));
        }

        // INV-28：休养期保留原归属与岗位占位，但不得被调入新的项目；取消归属仍允许。
        if (destination && member->forced_rest_weeks > 0) {
            return encode(error_body("INVALID_PHASE", "员工处于强制休养期，不能分配新项目"));
        }

        if (member->employment == "temporary" && member->temporary_contract.is_object() &&
            destination.value_or("") != member->temporary_contract.at("work_id").get<std::string>()) {
            return encode(error_body("INVALID_PHASE", "临时员工只能分配到合同项目，不可跨项目调动或取消归属"));
        }

        // 把在任监督从本项目调走：必须先当场补位，否则关键岗位锁定、本次调动作废。
        const std::string origin = member->assignment_work_id.value_or("");
        if (origin != destination.value_or("") &&
            !replace_supervisor_post(state, origin, staff_id)) {
            return encode(error_body("INVALID_PHASE", "监督关键岗位锁定：同项目与公司空闲名册中无合格替补"));
        }

        // §11.2：跨项目调动即视为玩家改了主意，旧的工作项指派不得跟到新归属下继续生效。
        if (origin != destination.value_or("")) clear_item_locks(state, staff_id);

        if (destination) {
            member->assignment_work_id = destination;
            // 调入项目若监督空缺，合格员工到位即补位（§5 命令 4 的 Swap/Replace 入口）。
            Project* target = find_work(state, *destination);
            if (target != nullptr && (!target->supervisor_staff_id || target->supervisor_staff_id->empty()) &&
                supervisor_qualified(*member, *target)) {
                target->supervisor_staff_id = member->id;
            }
        } else {
            member->assignment_work_id.reset();
        }

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 26：assign_work_item(staff_id, item_id|null)。
// 设计基线 §11.2「自动流转是默认省微操行为，玩家可以关闭、调整或覆盖」的覆盖入口：
// 把员工的工作项指派锁在项目计划上，压过 order_candidates 的默认排序。与 assign_staff 一样
// 只改计划态——不写入工作量、经验、质量或磨合扣减，提交边界仍是 advance_week（§5 命令 4 同期规则）。
std::string assign_work_item(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (!request.contains("staff_id") || !request.at("staff_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "staff_id 必须是字符串"));
        }
        if (!request.contains("item_id")) {
            return encode(error_body("INVALID_INPUT", "item_id 必填；取消指派请显式传 null"));
        }
        const std::string staff_id = request.at("staff_id").get<std::string>();
        Staff* member = find_staff(state, staff_id);
        if (member == nullptr) return encode(error_body("NOT_FOUND", "员工不存在"));

        // 取消指派是幂等的：未指派过也成功返回，玩家不需要先探测状态。
        if (request.at("item_id").is_null()) {
            clear_item_locks(state, staff_id);
            const auto errors = validate(state);
            if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
            return encode(Json{{"state", state}, {"staff_id", staff_id}, {"item_id", Json(nullptr)}});
        }
        if (!request.at("item_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "item_id 必须是字符串或 null"));
        }
        const std::string item_id = request.at("item_id").get<std::string>();
        if (item_id.empty()) return encode(error_body("INVALID_INPUT", "item_id 不能为空字符串"));
        // INV-28：休养期不承接新的工作项指派；显式取消指派仍然允许（null 分支已在上面返回）。
        if (member->forced_rest_weeks > 0) {
            return encode(error_body("INVALID_PHASE", "员工处于强制休养期，不能指派工作项"));
        }
        if (!member->assignment_work_id) {
            return encode(error_body("INVALID_PHASE", "员工尚未归属项目，无法指派工作项"));
        }
        Project* work = find_work(state, *member->assignment_work_id);
        if (work == nullptr) return encode(error_body("INVALID_PHASE", "员工归属的项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有制作中的项目可以指派工作项"));
        WorkItem* item = find_item(*work, item_id);
        if (item == nullptr) return encode(error_body("NOT_FOUND", "工作项不属于该员工当前项目"));
        // §11.2：不能把未来尚未解锁的工作项当作本周已可分配工作。
        if (!kernel::is_unlocked(*work, *item)) {
            return encode(error_body("INVALID_PHASE", "工作项依赖未交付，本周尚不可分配"));
        }
        if (item->complete()) return encode(error_body("INVALID_PHASE", "工作项已完成，无需指派"));

        clear_item_locks(state, staff_id);
        work->plan.item_locks.push_back(AssignmentLock{staff_id, item_id});
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state},
                           {"work_id", work->id},
                           {"staff_id", staff_id},
                           {"item_id", item_id},
                           {"item_key", item->key},
                           {"auto_flow", work->plan.auto_flow}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 27：request_release(staff_id)。设计基线 §11.3 的玩家侧撤回申请入口。
// 只写入 release_after_week（本周仍按原归属结算产能、成长与工资），周末结算才清空归属；
// 有效性判定复用与周结算同一套 kernel::allocate：本周已无有效工作可投，才允许撤回。
std::string request_release(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (request.size() != 2 || !request.contains("staff_id") || !request.at("staff_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "request_release 只接受 state 与字符串 staff_id"));
        }
        const std::string staff_id = request.at("staff_id").get<std::string>();
        Staff* member = find_staff(state, staff_id);
        if (member == nullptr) return encode(error_body("NOT_FOUND", "员工不存在"));
        if (state.company.status != "running") return encode(error_body("INVALID_PHASE", "只有经营中的公司可以申请撤回"));
        // §14.20：release_after_week 仅核心员工可设置；临时员工随合同项目退出。
        if (member->employment != "core") return encode(error_body("INVALID_INPUT", "仅核心员工可以申请撤回"));
        if (!member->assignment_work_id) return encode(error_body("INVALID_PHASE", "员工不在任何项目上，无需撤回"));
        Project* work = find_work(state, *member->assignment_work_id);
        if (work == nullptr) return encode(error_body("INVALID_PHASE", "员工归属的项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有制作中的项目可以申请撤回"));
        if (member->release_after_week) return encode(error_body("INVALID_PHASE", "本周已经登记撤回计划"));
        if (work->supervisor_staff_id && *work->supervisor_staff_id == staff_id) {
            return encode(error_body("INVALID_PHASE", "在任监督不能直接撤空，需先完成替补交接"));
        }
        // §11.3：同一员工在同一作品内最多成功撤回一次，重新加入同一作品不重置该次数。
        if (std::find(work->released_staff_ids.begin(), work->released_staff_ids.end(), staff_id) !=
            work->released_staff_ids.end()) {
            return encode(error_body("INVALID_PHASE", "该员工在本作品已撤回过一次，不能再次撤回"));
        }

        std::vector<const Staff*> assigned;
        bool supervisor_switch = false;
        for (const auto& other : state.staff) {
            if (!other.assignment_work_id || *other.assignment_work_id != work->id) continue;
            assigned.push_back(&other);
            const bool appointed = work->supervisor_staff_id && *work->supervisor_staff_id == other.id;
            if (kernel::supervisor_switched(other, work->id, appointed)) supervisor_switch = true;
        }
        int team_permille = kernel::team_capacity_permille(supervisor_switch);
        if (work->plan.overtime) team_permille = team_permille * (1000 + kOvertimeBoostPermille) / 1000;
        // §11.3「已无未完成的本职工作项，且没有有效打磨/下游协力安排」——自动流转仍能为他排到工作就不算空闲。
        for (const auto& assignment : kernel::allocate(*work, assigned, team_permille)) {
            if (assignment.staff_id == staff_id && assignment.points > 0) {
                return encode(error_body("INVALID_PHASE", "员工本周仍有有效工作，完成或改派后才可申请撤回"));
            }
        }

        member->release_after_week = state.company.week;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state},
                           {"staff_id", staff_id},
                           {"work_id", work->id},
                           {"release_after_week", state.company.week},
                           {"message", "本周仍按原归属结算产能、成长与工资，周结算后进入公司空闲池"}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 28：appoint_supervisor(work_id, staff_id)。设计基线 §11.3 的"先指定替补，再原子交接"。
// 资格判定与开工定岗、INV-27 共用同一套 supervisor_candidate_eligible（职业通道 + 类型×规模 S 门槛），
// 不新增第二套准入表。交接成功后旧监督降为普通成员，才可以走 request_release。
std::string appoint_supervisor(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (request.size() != 3 || !request.contains("work_id") || !request.at("work_id").is_string() ||
            !request.contains("staff_id") || !request.at("staff_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "appoint_supervisor 只接受 state、work_id 与字符串 staff_id"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        const std::string staff_id = request.at("staff_id").get<std::string>();
        if (state.company.status != "running") return encode(error_body("INVALID_PHASE", "只有经营中的公司可以交接监督"));
        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有制作中的项目可以交接监督"));
        Staff* successor = find_staff(state, staff_id);
        if (successor == nullptr) return encode(error_body("NOT_FOUND", "员工不存在"));
        if (work->supervisor_staff_id && *work->supervisor_staff_id == staff_id) {
            return encode(error_body("INVALID_PHASE", "该员工已是本项目监督"));
        }
        if (successor->employment == "temporary") return encode(error_body("INVALID_INPUT", "临时员工不得担任监督"));
        if (successor->forced_rest_weeks > 0) return encode(error_body("INVALID_PHASE", "强制休养期员工不得接任监督"));
        if (successor->assignment_work_id && *successor->assignment_work_id != work_id) {
            return encode(error_body("INVALID_PHASE", "候选员工归属其他项目，不得跨项目借调"));
        }
        if (!supervisor_candidate_eligible(*successor, *work)) {
            return encode(error_body("INVALID_PHASE", "候选员工不符合该项目的监督职业通道或 S 门槛"));
        }
        // INV-27：一名员工不能同时监督两个在制项目，把别处监督挖走会先把那边撤空。
        if (supervises_another_project(state, staff_id, work_id)) {
            return encode(error_body("INVALID_PHASE", "候选员工正在监督其他在制项目"));
        }

        const std::string previous = work->supervisor_staff_id.value_or("");
        // 原子交接：监督岗与单项目归属必须同时落定，任一步失败都只返回错误、不写状态。
        work->supervisor_staff_id = staff_id;
        successor->assignment_work_id = work_id;
        // 新任监督走监督岗的半产能，原先锁定的普通工位不能跟到监督任上继续生效。
        clear_item_locks(state, staff_id);
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state},
                           {"work_id", work_id},
                           {"staff_id", staff_id},
                           {"previous_supervisor_staff_id", previous},
                           {"message", "监督已交接，原监督转为普通成员，可改派或申请撤回"}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 6：scout(role?, focus_ability?)。每周至多一次（last_scout_week ≠ week），
// 定向生成走 recruit_scout purpose 坐标；费用走 Finance operations 流水。
std::string scout(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));

        std::optional<std::string> role;
        std::optional<std::string> focus;
        if (request.contains("role") && !request.at("role").is_null()) {
            if (!request.at("role").is_string()) return encode(error_body("INVALID_INPUT", "role 必须是字符串"));
            role = request.at("role").get<std::string>();
            if (!is_profession(*role)) return encode(error_body("INVALID_INPUT", "role 必须是八职业之一"));
        }
        if (request.contains("focus_ability") && !request.at("focus_ability").is_null()) {
            if (!request.at("focus_ability").is_string()) return encode(error_body("INVALID_INPUT", "focus_ability 必须是字符串"));
            focus = request.at("focus_ability").get<std::string>();
            if (ability_index(*focus) < 0) return encode(error_body("INVALID_INPUT", "focus_ability 不是合法能力"));
            bool mapped = false;
            for (const char* profession : kProfessions) {
                if (profession_ability(profession) == *focus) mapped = true;
            }
            if (!mapped) return encode(error_body("INVALID_INPUT", "focus_ability 没有对应职业"));
        }
        if (role && focus) return encode(error_body("INVALID_INPUT", "role 与 focus_ability 至多传一个"));
        if (state.company.status != "running") return encode(error_body("INVALID_PHASE", "只有经营中的公司可以 scout"));
        if (!state.events.pending.empty()) return encode(error_body("INVALID_PHASE", "有待处理事件时不能 scout"));
        if (state.recruitment.last_scout_week && *state.recruitment.last_scout_week == state.company.week) {
            return encode(error_body("INVALID_PHASE", "本周已经 scout 过"));
        }
        if (state.finance.balance < kScoutFee) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：scout 费用不足"));

        const int week = state.company.week;
        // 定向能力 → 职业：按 DEC-STAFF-006 顺序取第一个主能力匹配的职业（与 oracle 一致）。
        std::optional<std::string> forced = role;
        if (!forced && focus) {
            for (const char* profession : kProfessions) {
                if (profession_ability(profession) == *focus) {
                    forced = std::string(profession);
                    break;
                }
            }
        }
        Json added_ids = Json::array();
        Pity pity = state.recruitment.pity;
        for (int i = 0; i < kScoutCount; ++i) {
            auto generated = generate_candidate(state.seed, week, i, purpose_recruit_scout(), forced, pity);
            pity = advance_pity(pity, generated.tier);
            PoolCandidate candidate;
            candidate.staff = std::move(generated.staff);
            candidate.expires_week = week + kScoutWindowWeeks;
            candidate.origin = "scout";
            added_ids.push_back(candidate.staff.id);
            state.recruitment.pool.push_back(std::move(candidate));
        }
        state.recruitment.pity = pity;
        state.recruitment.last_scout_week = week;
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(week) + ".operations.scout", week, std::nullopt, "operations",
            -kScoutFee, std::nullopt, "scout"});
        state.finance.balance -= kScoutFee;

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}, {"added_ids", added_ids}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 5：hire_core(staff_id)。从招聘池（含内容候选供给源，议题 #234）解包加入核心名册，
// 当周可分配（§14.4）；signing_fee 通过 Finance 即时入账，首周周薪计入下一次周结算。
std::string hire_core(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (!request.contains("staff_id") || !request.at("staff_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "staff_id 必须是字符串"));
        }
        const std::string staff_id = request.at("staff_id").get<std::string>();
        if (state.company.status != "running") return encode(error_body("INVALID_PHASE", "只有经营中的公司可以签约"));
        const PoolCandidate* candidate = find_candidate(state, staff_id);
        if (candidate == nullptr) candidate = find_content_candidate(state, staff_id);
        if (candidate == nullptr) return encode(error_body("NOT_FOUND", "候选人不存在"));
        if ((candidate->origin == "scout" || candidate->origin == "content") && candidate->expires_week &&
            state.company.week >= *candidate->expires_week) {
            return encode(error_body("NOT_FOUND", "候选人签约窗口已过期"));
        }
        if (candidate->staff.employment != "core" || !candidate->staff.temporary_contract.is_null()) {
            return encode(error_body("INVALID_INPUT", "hire_core 只接受无项目合同的核心候选人"));
        }
        const std::int64_t fee = candidate->staff.signing_fee;
        if (state.finance.balance < fee) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：签约费不足"));
        if (core_staff_count(state) >= core_staff_capacity(state)) {
            return encode(error_body("CAPACITY_EXCEEDED", "核心编制已满"));
        }

        // 解包：只取 PoolCandidate.staff，expires_week/origin 是包装字段，不得残留名册。
        Staff member = candidate->staff;
        const auto remove_from = [&staff_id](std::vector<PoolCandidate>& entries) {
            entries.erase(std::remove_if(entries.begin(), entries.end(),
                                         [&staff_id](const PoolCandidate& entry) { return entry.staff.id == staff_id; }),
                          entries.end());
        };
        // 候选只可能落在两处之一；对两侧同时删除，避免指针来源与数组归属分叉。
        remove_from(state.recruitment.pool);
        remove_from(state.recruitment.content_candidates);
        state.staff.push_back(member);
        const int week = state.company.week;
        if (fee > 0) {
            state.finance.entries.push_back(LedgerEntry{
                "w" + std::to_string(week) + ".salary." + staff_id + ".signing", week, std::nullopt, "salary",
                -fee, std::nullopt, "signing_fee"});
            state.finance.balance -= fee;
        }

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}, {"staff_id", staff_id}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 8：hire_temporary(work_id, candidate_id)。合同快照绑定项目截止周，
// 签约费即时进入项目临时成本；不占核心编制，但占公司级弹性工位。
std::string hire_temporary(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (!request.contains("work_id") || !request.at("work_id").is_string() ||
            !request.contains("candidate_id") || !request.at("candidate_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 与 candidate_id 必须是字符串"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        const std::string candidate_id = request.at("candidate_id").get<std::string>();
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "项目必须处于 producing"));
        const PoolCandidate* candidate = find_temporary_candidate(state, candidate_id);
        if (candidate == nullptr) return encode(error_body("NOT_FOUND", "临时候选不存在"));
        if (candidate->staff.employment != "temporary" || !candidate->staff.temporary_contract.is_null()) {
            return encode(error_body("INVALID_INPUT", "hire_temporary 只接受无项目合同的临时候选"));
        }
        if (temporary_staff_count(state) >= temporary_staff_capacity(state)) {
            return encode(error_body("CAPACITY_EXCEEDED", "公司弹性工位已满"));
        }
        const int tier = reputation_tier(state.company.reputation);
        const int min_ability = tier <= 1 ? 42 : (tier <= 4 ? 56 : 66);
        const int max_ability = tier <= 1 ? 52 : (tier <= 4 ? 65 : 74);
        const int primary_index = ability_index(profession_ability(candidate->staff.role));
        const int primary = primary_index < 0 ? 0 : candidate->staff.abilities[static_cast<std::size_t>(primary_index)];
        if (primary < min_ability || primary > max_ability) {
            return encode(error_body("INVALID_INPUT", "临时候选能力不符合当前声望档位"));
        }
        std::int64_t standard_salary = 0;
        std::int64_t weekly_salary = 0;
        std::int64_t signing_fee = 0;
        if (!checked_multiply(kSalaryBase + static_cast<std::int64_t>(primary) * kSalaryPerPrimary, 120, standard_salary) ||
            !checked_multiply_divide(standard_salary, 1, 100, weekly_salary) ||
            !checked_multiply(weekly_salary, 2, signing_fee)) {
            return encode(error_body("INVALID_INPUT", "临时员工报酬计算溢出"));
        }
        if (state.finance.balance < signing_fee) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：签约费不足"));

        Staff member = candidate->staff;
        member.weekly_salary = weekly_salary;
        member.signing_fee = signing_fee;
        member.experience.fill(0);
        member.assignment_work_id = work_id;
        member.temporary_contract = Json{{"work_id", work_id}, {"start_week", state.company.week},
                                         {"end_week", work->deadline_week}};
        auto& candidates = state.temporary_candidates;
        candidates.erase(std::remove_if(candidates.begin(), candidates.end(),
                                        [&candidate_id](const PoolCandidate& entry) { return entry.staff.id == candidate_id; }),
                         candidates.end());
        state.staff.push_back(std::move(member));
        if (signing_fee > 0) {
            state.finance.entries.push_back(LedgerEntry{
                "w" + std::to_string(state.company.week) + ".temporary." + candidate_id + ".signing",
                state.company.week, work_id, "temporary", -signing_fee, std::nullopt, "signing_fee"});
            state.finance.balance -= signing_fee;
        }

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "签约后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"staff_id", candidate_id},
                           {"signing_fee", signing_fee}, {"weekly_salary", weekly_salary}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

Json sign_outsource_internal(GameState& state, const std::string& work_id, const std::string& item_id,
                             const std::string& supplier_id, std::int64_t requested, const std::string& mode,
                             bool validate_after = true, int premium_permille = 1000,
                             const std::set<std::string>* batch_item_ids = nullptr) {
    // validate_after=false：周结算中途（阶段 5.5）使用。此时公司 week 尚未 +1，
    // INV-11 等跨周 invariant 会把合法的中间态判红；跳过中途校验，
    // 整周由 advance_week 的 post-validate 统一守护（失败整体回滚）。
    // 注意：所有守卫错误都在改状态前返回，本开关不影响失败零变化语义。
    Project* work = find_work(state, work_id);
    if (work == nullptr) return error_body("NOT_FOUND", "项目不存在");
    if (work->status != "producing") return error_body("INVALID_PHASE", "项目必须处于 producing");
    WorkItem* item = find_item(*work, item_id);
    if (item == nullptr) return error_body("NOT_FOUND", "工作项不存在或不属于该项目");
    const auto contract_episode = episode_id_of(*work, item_id);
    if (!contract_episode || !item->outsourceable || item->is_gate) {
        return error_body("INVALID_INPUT", "只有可外包的 episode 非门槛工作项可以外包");
    }
    if (item->complete()) return error_body("INVALID_PHASE", "工作项已完成");
    if (requested <= 0 || requested > item->remaining()) {
        return error_body("INVALID_INPUT", "work_total 必须在 1..剩余工作量之间");
    }
    if (batch_item_ids == nullptr) {
        if (!kernel::is_unlocked(*work, *item)) {
            return error_body("DEPENDENCY_UNMET", "上游工作项尚未达到交付门槛");
        }
    } else {
        // DEC-Q10-001：整包内依赖视为同批并行推进；批次外依赖仍须已交付。
        for (const auto& dep_id : item->deps) {
            if (batch_item_ids->count(dep_id) > 0) continue;
            const WorkItem* dep = find_item(*work, dep_id);
            if (dep == nullptr || !dep->delivered()) {
                return error_body("DEPENDENCY_UNMET", "上游工作项尚未达到交付门槛");
            }
        }
    }
    const Json* supplier = find_supplier(state, supplier_id);
    if (supplier == nullptr) return error_body("NOT_FOUND", "供应商不存在");
    if (state.company.week < supplier->at("unlocked_week").get<int>()) {
        return error_body("NOT_FOUND", "供应商尚未解锁");
    }
    if (!supplier_reputation_unlocked(state, supplier_id)) {
        return error_body("NOT_FOUND", "公司声望不足，尚未获得该供应商合作资格");
    }
    bool specialty_ok = false;
    for (const auto& specialty : supplier->at("specialties")) {
        if (specialty.is_string() && specialty.get<std::string>() == item->ability) specialty_ok = true;
    }
    if (!specialty_ok) return error_body("INVALID_INPUT", "供应商专业与工作项能力不匹配");
    if (mode != "normal" && mode != "emergency") {
        return error_body("INVALID_INPUT", "mode 必须是 normal 或 emergency");
    }

    const std::int64_t capacity = supplier->at("capacity_per_week").get<std::int64_t>();
    std::int64_t used = 0;
    std::int64_t reserved_remaining = 0;
    for (const auto& contract : state.contracts) {
        if (!contract.is_object() || contract.value("status", std::string{}) != "active") continue;
        if (contract.value("work_id", std::string{}) == work_id && contract.value("item_id", std::string{}) == item_id) {
            const auto remaining = contract.at("work_total").get<std::int64_t>() -
                                   contract.at("work_done").get<std::int64_t>();
            if (!archive_add(reserved_remaining, remaining)) {
                return error_body("INVALID_INPUT", "工作项预留量溢出");
            }
        }
        if (contract.value("supplier_id", std::string{}) == supplier_id &&
            !archive_add(used, contract.at("weekly_cap").get<std::int64_t>())) {
            return error_body("INVALID_INPUT", "供应商产能占用溢出");
        }
    }
    const std::int64_t item_room = item->work_total - item->work_done - reserved_remaining;
    if (requested > item_room) return error_body("CAPACITY_EXCEEDED", "工作项剩余可外包工作量不足");
    const std::int64_t available = capacity - used;
    if (available <= 0) return error_body("CAPACITY_EXCEEDED", "供应商本周产能已排满");

    const int speed_mult = mode == "emergency" ? kOutsourceModeEmergencySpeed : kOutsourceModeNormalSpeed;
    const int price_mult = mode == "emergency" ? kOutsourceModeEmergencyPrice : kOutsourceModeNormalPrice;
    std::int64_t base_cap = 0;
    std::int64_t mode_cap = 0;
    std::int64_t fee_total = 0;
    if (!checked_multiply_divide(capacity, supplier->at("speed").get<std::int64_t>(), 100, base_cap) ||
        !checked_multiply_divide(std::max<std::int64_t>(1, base_cap), speed_mult, 100, mode_cap) ||
        !checked_multiply_divide(requested, supplier->at("price_per_unit").get<std::int64_t>(), 1, fee_total) ||
        !checked_multiply_divide(fee_total, price_mult, 100, fee_total)) {
        return error_body("INVALID_INPUT", "外包报价或产能计算溢出");
    }
    // DEC-Q10-001：整集打包在 normal 单价上按 premium_permille 溢价（默认 1000＝逐项常规不变）。
    if (premium_permille != 1000 &&
        !checked_multiply_divide(fee_total, premium_permille, 1000, fee_total)) {
        return error_body("INVALID_INPUT", "整集打包溢价计算溢出");
    }
    const std::int64_t weekly_cap = std::min({available, requested, std::max<std::int64_t>(1, mode_cap)});
    if (weekly_cap <= 0) return error_body("CAPACITY_EXCEEDED", "供应商本周产能不足一份合同");
    if (state.finance.balance < fee_total) return error_body("INSUFFICIENT_FUNDS", "现金不足：外包签约费不够");

    const std::int64_t weeks_needed = (requested + weekly_cap - 1) / weekly_cap;
    const std::int64_t buffer = mode == "emergency" ? (weeks_needed * 15 + 99) / 100
                                                     : (weeks_needed + 3) / 4 + 1;
    const std::int64_t remaining_weeks = work->deadline_week - state.company.week;
    if (remaining_weeks < weeks_needed) {
        return error_body("INVALID_INPUT", "项目剩余周数不足以完成这份外包，避免签下必定违约的合同");
    }
    const std::int64_t due_week = std::min<std::int64_t>(
        {kMaxWeek, work->deadline_week, static_cast<std::int64_t>(state.company.week) + weeks_needed + buffer});

    std::string contract_id =
        "oc_" + hex32(kernel::hash_text(supplier_id + "|" + item_id + "|" + std::to_string(state.company.week)));
    for (int suffix = 1; ; ++suffix) {
        bool taken = false;
        for (const auto& contract : state.contracts) {
            if (contract.is_object() && contract.value("id", std::string{}) == contract_id) taken = true;
        }
        if (!taken) break;
        contract_id = "oc_" + hex32(kernel::hash_text(supplier_id + "|" + item_id + "|" +
                                                      std::to_string(state.company.week) + "|" +
                                                      std::to_string(suffix)));
    }

    const int week = state.company.week;
    const std::string entry_id = "w" + std::to_string(week) + ".outsourcing." + contract_id;
    state.contracts.push_back(Json{{"id", contract_id},
                                   {"supplier_id", supplier_id},
                                   {"work_id", work_id},
                                   {"episode_id", Json(*contract_episode)},
                                   {"item_id", item_id},
                                   {"ability", item->ability},
                                   {"mode", mode},
                                   {"work_total", requested},
                                   {"work_done", 0},
                                   {"weekly_cap", weekly_cap},
                                   {"fee_total", fee_total},
                                   {"fee_paid", fee_total},
                                   {"signed_week", week},
                                   {"due_week", due_week},
                                   {"status", "active"}});
    if (fee_total > 0) {
        state.finance.entries.push_back(LedgerEntry{
            entry_id, week, work_id, "outsourcing", -fee_total, supplier_id, "outsourcing_prepaid"});
        state.finance.balance -= fee_total;
    }

    if (validate_after) {
        const auto errors = validate(state);
        if (!errors.empty()) return error_body("INTERNAL_ERROR", "签约后状态非法: " + errors.front());
    }
    return Json{{"contract_id", contract_id},
                {"work_id", work->id},
                {"item_id", item->id},
                {"fee_total", fee_total},
                {"weekly_cap", weekly_cap},
                {"due_week", due_week},
                {"finance", Json{{"category", "outsourcing"}, {"work_id", work->id}, {"entry_id", entry_id}}}};
}
std::string sign_outsourcing(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        for (const char* key : {"work_id", "item_id", "supplier_id", "mode"}) {
            if (!request.contains(key) || !request.at(key).is_string() || request.at(key).get<std::string>().empty()) {
                return encode(error_body("INVALID_INPUT", std::string(key) + " 必须是非空字符串"));
            }
        }
        if (!request.contains("work_total") || !request.at("work_total").is_number_integer() ||
            request.at("work_total").get<std::int64_t>() <= 0 ||
            request.at("work_total").get<std::int64_t>() > std::numeric_limits<int>::max()) {
            return encode(error_body("INVALID_INPUT", "work_total 必须是正整型工作量"));
        }
        Json result = sign_outsource_internal(state, request.at("work_id").get<std::string>(),
                                              request.at("item_id").get<std::string>(),
                                              request.at("supplier_id").get<std::string>(),
                                              request.at("work_total").get<std::int64_t>(),
                                              request.at("mode").get<std::string>());
        if (result.contains("error")) return encode(result);
        result["state"] = state;
        return encode(result);
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}
// DEC-Q10-001 / 2026-12-11 澄清：整集协力打包（M0 命令面增量，向后兼容）。
// 单价为逐项 normal 的 1200‰，供应商周产能门槛 40；TV/OVA/短篇覆盖第 2–5 阶段，
// 电影额外纳入第 6 阶段可外包声音工序；最终混音与母版 gate 始终留社内。整集可由多家供应商协作：supplier_id 保留单供应商路径，
// supplier_ids 为可选数组，按工作项工种分配，二者不可同时提供。
std::string package_episode(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        for (const char* key : {"work_id", "episode_id"}) {
            if (!request.contains(key) || !request.at(key).is_string() || request.at(key).get<std::string>().empty()) {
                return encode(error_body("INVALID_INPUT", std::string(key) + " 必须是非空字符串"));
            }
        }
        const bool has_single = request.contains("supplier_id") && request.at("supplier_id").is_string() &&
                                !request.at("supplier_id").get<std::string>().empty();
        const bool has_multi = request.contains("supplier_ids") && request.at("supplier_ids").is_array() &&
                               !request.at("supplier_ids").empty();
        if (request.contains("supplier_id") && !has_single) {
            return encode(error_body("INVALID_INPUT", "supplier_id 必须是非空字符串"));
        }
        if (request.contains("supplier_ids") && !has_multi) {
            return encode(error_body("INVALID_INPUT", "supplier_ids 必须是非空字符串数组"));
        }
        if (has_single == has_multi) {
            return encode(error_body("INVALID_INPUT", "supplier_id 与 supplier_ids 必须且只能提供一个"));
        }
        std::vector<std::string> supplier_ids;
        if (has_multi) {
            for (const auto& entry : request.at("supplier_ids")) {
                if (!entry.is_string() || entry.get<std::string>().empty()) {
                    return encode(error_body("INVALID_INPUT", "supplier_ids 的每一项必须是非空字符串"));
                }
                const std::string candidate = entry.get<std::string>();
                if (std::find(supplier_ids.begin(), supplier_ids.end(), candidate) == supplier_ids.end()) {
                    supplier_ids.push_back(candidate);
                }
            }
        } else {
            supplier_ids.push_back(request.at("supplier_id").get<std::string>());
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        const std::string episode_id = request.at("episode_id").get<std::string>();

        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "项目必须处于 producing"));
        const Episode* episode = nullptr;
        for (const auto& candidate : work->episodes) {
            if (candidate.id == episode_id) { episode = &candidate; break; }
        }
        if (episode == nullptr) return encode(error_body("NOT_FOUND", "单集不存在"));

        const bool movie_project = work->offer.is_object() && work->offer.value("scale", std::string{}) == "movie";
        std::vector<std::string> targets;
        for (const auto& stage : episode->stages) {
            const int order = stage_index(stage.key);
            if (order < 1 || order >= static_cast<int>(kStageCount) - (movie_project ? 0 : 1)) continue;  // 电影额外纳入可外包声音工序
            for (const auto& item : stage.items) {
                if (item.outsourceable && !item.is_gate && !item.complete()) targets.push_back(item.id);
            }
        }
        if (targets.empty()) return encode(error_body("INVALID_INPUT", "该集打包范围内没有可外包工作项"));
        const std::set<std::string> batch_items(targets.begin(), targets.end());

        struct PackageVendor { std::string id; std::set<std::string> specialties; };
        std::vector<PackageVendor> vendors;
        for (const auto& id : supplier_ids) {
            const Json* supplier = find_supplier(state, id);
            if (supplier == nullptr) return encode(error_body("NOT_FOUND", "供应商不存在"));
            if (state.company.week < supplier->at("unlocked_week").get<int>()) {
                return encode(error_body("NOT_FOUND", "供应商尚未解锁"));
            }
            if (!supplier_reputation_unlocked(state, id)) {
                return encode(error_body("NOT_FOUND", "公司声望不足，尚未获得该供应商合作资格"));
            }
            if (supplier->at("capacity_per_week").get<std::int64_t>() < kPackageMinCapacity) {
                return encode(error_body("INVALID_INPUT", "供应商产能不足以承接整集打包"));
            }
            PackageVendor vendor{id, {}};
            for (const auto& entry : supplier->at("specialties")) {
                if (entry.is_string()) vendor.specialties.insert(entry.get<std::string>());
            }
            vendors.push_back(std::move(vendor));
        }
        // 按传入顺序为每个工作项挑第一家覆盖该工种的供应商；任一项无人可接即整批拒绝。
        std::vector<std::string> assignments;
        assignments.reserve(targets.size());
        for (const auto& item_id : targets) {
            const WorkItem* item = find_item(*work, item_id);
            std::string chosen;
            for (const auto& vendor : vendors) {
                if (vendor.specialties.count(item->ability) != 0) { chosen = vendor.id; break; }
            }
            if (chosen.empty()) {
                return encode(error_body("INVALID_INPUT", has_multi
                    ? "供应商组合不能覆盖该集全部工种" : "供应商专业不能覆盖该集全部工种"));
            }
            assignments.push_back(std::move(chosen));
        }

        // 在副本上逐项签约；任一项失败直接返回错误，原 state 从未被写入（原子、零副作用）。
        GameState draft = state;
        Json contracts = Json::array();
        std::int64_t fee_total = 0;
        for (std::size_t index = 0; index < targets.size(); ++index) {
            const std::string& item_id = targets[index];
            Project* draft_work = find_work(draft, work_id);
            WorkItem* item = find_item(*draft_work, item_id);
            const std::int64_t requested = item->remaining();
            if (requested <= 0) return encode(error_body("INVALID_INPUT", "工作项已在这批签约中完成"));
            Json contract = sign_outsource_internal(draft, work_id, item_id, assignments[index], requested, "normal",
                                                    false, kPackagePricePermille, &batch_items);
            if (contract.contains("error")) return encode(contract);
            if (!archive_add(fee_total, contract.at("fee_total").get<std::int64_t>())) {
                return encode(error_body("INVALID_INPUT", "整集打包总价溢出"));
            }
            contracts.push_back(std::move(contract));
        }
        const auto draft_errors = validate(draft);
        if (!draft_errors.empty()) return encode(error_body("INTERNAL_ERROR", "打包后状态非法: " + draft_errors.front()));
        return encode(Json{{"state", draft}, {"contracts", contracts}, {"episode_id", episode_id},
                           {"item_count", static_cast<int>(targets.size())}, {"fee_total", fee_total}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}
// M0 命令 7：dismiss_staff(staff_id)。移出名册+清空归属，不预付遣散费；
// 解雇后 core ≥ 1；监督须先原子替换，无合格替补则关键岗位锁定（§14.8）。
std::string dismiss_staff(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (!request.contains("staff_id") || !request.at("staff_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "staff_id 必须是字符串"));
        }
        const std::string staff_id = request.at("staff_id").get<std::string>();
        Staff* member = find_staff(state, staff_id);
        if (member == nullptr) return encode(error_body("NOT_FOUND", "员工不存在"));
        if (state.company.status != "running") return encode(error_body("INVALID_PHASE", "只有经营中的公司可以解雇"));
        if (member->employment != "core") return encode(error_body("INVALID_INPUT", "仅核心员工可解雇"));
        if (core_staff_count(state) <= 1) return encode(error_body("INVALID_PHASE", "解雇后至少保留 1 名核心员工"));

        std::set<std::string> supervised_work_ids;
        for (const auto& work : state.works) {
            if (work.supervisor_staff_id && *work.supervisor_staff_id == staff_id) supervised_work_ids.insert(work.id);
        }
        for (auto& work : state.works) {
            if (work.status != "producing" || !work.supervisor_staff_id || *work.supervisor_staff_id != staff_id) continue;
            if (!replace_supervisor_post(state, work.id, staff_id)) {
                return encode(error_body("INVALID_PHASE", "监督关键岗位锁定：同项目与公司空闲名册中无合格替补"));
            }
        }
        for (auto& work : state.works) {
            bool contributed = false;
            walk_items(work, [&](const WorkItem& item) {
                if (std::find(item.contributors.begin(), item.contributors.end(), staff_id) != item.contributors.end()) {
                    contributed = true;
                }
            });
            if (!contributed) continue;
            const auto known = std::find_if(work.contributor_snapshots.begin(), work.contributor_snapshots.end(),
                                            [&staff_id](const ContributorSnapshot& entry) { return entry.id == staff_id; });
            if (known == work.contributor_snapshots.end()) {
                work.contributor_snapshots.push_back(snapshot_staff(*member, supervised_work_ids.count(work.id) > 0));
            }
        }
        auto& roster = state.staff;
        roster.erase(std::remove_if(roster.begin(), roster.end(),
                                    [&staff_id](const Staff& entry) { return entry.id == staff_id; }),
                     roster.end());
        clear_item_locks(state, staff_id);

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// 老搭档效应（DEC-STAFF-004）：只检查本次监督、脚本主责、作画主责三类人。
// 按职业认人：监督取项目 supervisor_staff_id；脚本侧 role 为脚本/scriptwriter；
// 作画侧 role 为作画/key_animator/animator。美术/演出/摄影等职业不参与逐对判定。
// [M7_TEMP] 产出第一的"主责"身份每周会变，M7 前按职业近似取本次关键主创，
// 避免把宽泛的全体 assigned 当成老搭档；逐对是否精确跟随产出排名留待 M7 标定。
int veteran_pairs_for(const GameState& state, const std::vector<const Staff*>& team,
                      const std::optional<std::string>& supervisor_id) {
    std::set<std::string> key_ids;
    if (supervisor_id) key_ids.insert(*supervisor_id);
    for (const Staff* member : team) {
        const std::string& role = member->role;
        if (role == "脚本" || role == "scriptwriter" ||
            role == "作画" || role == "key_animator" || role == "animator") {
            key_ids.insert(member->id);
        }
    }
    if (key_ids.size() < 2) return 0;
    if (!state.archive.is_object() || !state.archive.contains("works") || !state.archive.at("works").is_array()) return 0;

    const std::vector<std::string> ids(key_ids.begin(), key_ids.end());
    std::set<std::pair<std::string, std::string>> qualified;
    for (const auto& record : state.archive.at("works")) {
        if (!record.is_object() || !record.contains("team") || !record.at("team").is_array()) continue;
        // 只认成功交付：中止或强制交付不计入老搭档履历。
        if (record.value("end_reason", std::string{}) == "aborted") continue;
        if (record.value("forced", false)) continue;
        const std::string rating = record.value("rating", std::string{});
        if (rating != "A" && rating != "S") continue;
        std::set<std::string> present;
        for (const auto& member : record.at("team")) {
            if (member.is_object()) present.insert(member.value("id", std::string{}));
        }
        for (std::size_t i = 0; i < ids.size(); ++i) {
            for (std::size_t j = i + 1; j < ids.size(); ++j) {
                if (present.count(ids[i]) > 0 && present.count(ids[j]) > 0) {
                    qualified.emplace(ids[i], ids[j]);  // 同一对只记一次，多次共同交付不叠加
                }
            }
        }
    }
    return static_cast<int>(qualified.size());
}

// 刚性周支出口径（DEC-FIN-003）：#51/#52 的周预检、#170 的周回执分桶与现金续航预览共用同一份实现。
// 只在这里定义一次：预检、回执、预览各写一份会漂移，玩家看到的支出就会和实际扣款对不上。
// staffed_work_ids 为「有员工归属的在制项目」集合；无人制作的项目不计制作费（#147 口径）。
struct RigidWorkCost {
    std::string work_id;
    std::string intensity;        // 记账备注沿用制作强度，避免流水文案退化
    std::int64_t production = 0;
    std::int64_t overtime = 0;
    std::int64_t polish = 0;
};

struct RigidWeeklyCosts {
    std::int64_t salary = 0;      // 核心员工周薪
    std::int64_t temporary = 0;   // 临时员工周薪
    std::int64_t operations = 0;  // 房租与设施维护
    std::int64_t production = 0;  // 制作强度周费
    std::int64_t overtime = 0;    // 加班补贴（#147）
    std::int64_t polish = 0;      // 专项打磨额外工时（§10.3）
    // 逐项目拆分，按 work_id 升序：账本要按项目归因（INV-22），不能再算一遍倍率。
    std::vector<RigidWorkCost> by_work;

    std::int64_t total() const { return salary + temporary + operations + production + overtime + polish; }
};

RigidWeeklyCosts compute_rigid_weekly_costs(const GameState& state, const std::set<std::string>& staffed_work_ids) {
    RigidWeeklyCosts costs;
    for (const auto& member : state.staff) {
        if (member.employment == "temporary") {
            costs.temporary += member.weekly_salary;
        } else {
            costs.salary += member.weekly_salary;
        }
    }
    costs.operations = kernel::weekly_operations_cost(state.company.facility_expansion_level);
    // DEC-FACILITY-002：六项设施周维护费并入同周刚性 operations 支出，Lv.2 按维护倍率上调。
    costs.operations += facility_weekly_maintenance(state);
    std::vector<const Project*> ordered;
    for (const auto& work : state.works) ordered.push_back(&work);
    std::sort(ordered.begin(), ordered.end(), [](const Project* a, const Project* b) { return a->id < b->id; });
    for (const Project* work : ordered) {
        if (work->status != "producing") continue;
        if (staffed_work_ids.count(work->id) == 0) continue;   // 没人做就不开工，也不计制作费
        RigidWorkCost line;
        line.work_id = work->id;
        line.intensity = work->plan.intensity;
        const std::int64_t base = kernel::weekly_production_cost(work->plan.intensity);
        line.production = base;
        // #147：加班开关在周结算消费——加班费用随刚性支出一起预检，不足则整周失败。
        if (work->plan.overtime) line.overtime = base * kOvertimeCostPermille / 1000;
        // §10.3：专项打磨同样使用真实额外工时，费用按加班口径预检 [M7_TEMP]。
        // 关闭自动流转时打磨不会投入人力，因此不计费，与阶段 5 的实际消费一致。
        if (work->plan.polish && work->plan.auto_flow) line.polish = base * kPolishCostPermille / 1000;
        costs.production += line.production;
        costs.overtime += line.overtime;
        costs.polish += line.polish;
        costs.by_work.push_back(line);
    }
    return costs;
}

// 外包缺口口径（#147 周结算 / #171 只读预览共用）：
// 需求 pace = ceil(剩余量 / 剩余生产周)，aggressive ×2；
// 缺口 = pace × 倍率 − 已产出 − 已签合同周覆盖（weekly_cap 合计），并按同工作项未交付量封顶。
// 只在这里定义一次：周结算与预览各写一份会漂移，玩家看到的缺口就会和实际签约对不上。
struct OutsourceNeed {
    std::string item_id;
    std::string ability;
    std::int64_t remaining;
    std::int64_t reserved;        // 同工作项 active 合同未交付量
    std::int64_t committed;       // active 合同周覆盖（weekly_cap 合计）
    std::int64_t produced;        // 本周已产出（周结算=社内+外包交付；预览=下周预计社内投入）
    std::int64_t want;            // 本策略下计划外购量
};

template <typename ProducedFn>
std::vector<OutsourceNeed> compute_outsourcing_needs(const GameState& state, const Project& work,
                                                     int remaining_weeks, std::int64_t strategy_factor,
                                                     ProducedFn produced_of) {
    std::vector<OutsourceNeed> needs;
    if (remaining_weeks <= 0) return needs;
    walk_items(work, [&](const WorkItem& item) {
        const auto contract_episode = episode_id_of(work, item.id);
        if (!contract_episode || !item.outsourceable || item.is_gate) return;
        if (!kernel::is_unlocked(work, item)) return;
        const std::int64_t remaining = static_cast<std::int64_t>(item.remaining());
        if (remaining <= 0) return;
        std::int64_t reserved = 0;
        std::int64_t committed = 0;
        for (const auto& contract : state.contracts) {
            if (!contract.is_object() || contract.value("status", std::string{}) != "active") continue;
            if (contract.value("work_id", std::string{}) == work.id &&
                contract.value("item_id", std::string{}) == item.id) {
                reserved += contract.at("work_total").get<std::int64_t>() -
                            contract.at("work_done").get<std::int64_t>();
                committed += contract.at("weekly_cap").get<std::int64_t>();
            }
        }
        const std::int64_t produced = produced_of(item);
        needs.push_back(OutsourceNeed{item.id, item.ability, remaining, reserved, committed,
                                      produced < 0 ? 0 : produced, 0});
    });
    std::sort(needs.begin(), needs.end(), [](const OutsourceNeed& a, const OutsourceNeed& b) {
        return a.item_id < b.item_id;
    });
    for (auto& need : needs) {
        const std::int64_t pace = (need.remaining + remaining_weeks - 1) / remaining_weeks;
        const std::int64_t gap = pace * strategy_factor - need.produced - need.committed;
        need.want = gap > 0 ? gap : 0;
        const std::int64_t room = need.remaining - need.reserved;
        if (need.want > room) need.want = room;
        if (need.want < 0) need.want = 0;   // 已签约量超过剩余量时不产生负缺口
    }
    return needs;
}

std::string advance_week(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));

        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (state.company.week >= kMaxWeek) return encode(error_body("INVALID_PHASE", "已达经营上限"));
        // INV-23：只有未查看事件阻塞推进；已查看未处理事件允许推进并继续计时。
        int unviewed = 0;
        for (const auto& event : state.events.pending) {
            if (!event.viewed) ++unviewed;
        }
        if (unviewed > 0) {
            return encode(error_body("INVALID_PHASE", "存在 " + std::to_string(unviewed) + " 条未查看事件"));
        }

        // ---- 阶段 1：计划冻结与快照；后续失败必须回到这里 ----
        const GameState snapshot = state;
        auto fail_stage = [&state, &snapshot](int stage, const std::string& code, const std::string& message) {
            state = snapshot;
            return encode(error_body(code.c_str(), "阶段 " + std::to_string(stage) + " 失败: " + message));
        };

        const int week = state.company.week;
        // DEC-FACILITY-002：设施效果按当周 facilities 状态派生一次，注入生产/质量/疲劳结算。
        const kernel::FacilityEffects fx = compute_facility_effects(state);
        Json works_report = Json::array();
        std::map<std::string, int> produced_by_staff;

        // 结算内一律按 id 排序遍历：账本条目顺序、随机坐标都不能受数组顺序影响。
        std::vector<Project*> ordered;
        for (auto& work : state.works) ordered.push_back(&work);
        std::sort(ordered.begin(), ordered.end(), [](const Project* a, const Project* b) { return a->id < b->id; });
        std::vector<const Staff*> ordered_staff;
        for (const auto& member : state.staff) ordered_staff.push_back(&member);
        std::sort(ordered_staff.begin(), ordered_staff.end(),
                  [](const Staff* a, const Staff* b) { return a->id < b->id; });

        // ---- 阶段 2：刚性支出原子预检（工资 + 运营 + 制作费）----
        // 预检失败一律整周不提交：不推进、不记账、不生产，按 §14.7 直接破产。
        std::map<std::string, int> assigned_count;
        for (const Staff* member : ordered_staff) {
            // INV-28：强制休养保留归属占位但不贡献产能，也不能把项目算作"有人投入"。
            if (member->assignment_work_id && member->forced_rest_weeks == 0) {
                ++assigned_count[*member->assignment_work_id];
            }
        }
        // 周薪按账本同一口径拆两个桶：核心员工 salary、临时员工 temporary。
        // 预检与回执都用同一份 compute_rigid_weekly_costs，避免"预检算一套、流水记另一套"。
        std::set<std::string> staffed_work_ids;
        for (const auto& entry : assigned_count) {
            if (entry.second > 0) staffed_work_ids.insert(entry.first);
        }
        const RigidWeeklyCosts rigid_costs = compute_rigid_weekly_costs(state, staffed_work_ids);
        const int64_t salary_total = rigid_costs.salary;
        const int64_t temporary_total = rigid_costs.temporary;
        const int64_t operations_total = rigid_costs.operations;
        const int64_t production_total = rigid_costs.production;
        const int64_t overtime_total = rigid_costs.overtime;
        const int64_t polish_total = rigid_costs.polish;
        const int64_t total_cost = rigid_costs.total();
        if (state.finance.balance < total_cost) {
            const int64_t gap = total_cost - state.finance.balance;
            // #120：破产是强制终局，不能因为还有 pending 就永久卡死。先按默认保守分支逐条结清，
            // 再走 §14.7 的破产关闭；结清或关闭任一步失败都回到阶段 1 快照。
            Json terminal_expired = Json::array();
            if (!state.events.pending.empty()) {
                std::string code;
                std::string message;
                if (!settle_pending_for_terminal(state, week, terminal_expired, code, message)) {
                    return fail_stage(2, code, "破产终局 pending 结清失败: " + message);
                }
            }
            // §14.7：预检失败不扣款、不推进、不生产，回滚至阶段 1 快照并直接破产终局。
            const auto closing = close_company(state, "bankrupt");
            if (!closing.ok) {
                return fail_stage(2, closing.code,
                                  "破产终局无法合法结清在制项目: " + closing.message);
            }
            const auto bankrupt_errors = validate(state);
            if (!bankrupt_errors.empty()) {
                return encode(error_body("INTERNAL_ERROR", "破产终局状态非法: " + bankrupt_errors.front()));
            }
            return encode(Json{{"state", state},
                               {"report", Json{{"week", week},
                                               {"mode", "bankrupt"},
                                               {"bankrupt", true},
                                               {"skipped", true},
                                               {"gap", gap},
                                               {"funds", Json{{"delta", state.finance.balance - snapshot.finance.balance},
                                                              {"balance", state.finance.balance}}},
                                               {"works", Json::array()},
                                               {"staff", Json::array()},
                                               {"settlements", Json::array()},
                                               {"outsourcing", Json::array()},
                                               {"events", Json{{"drawn", 0},
                                                               {"reason", "bankrupt"},
                                                               {"expired", terminal_expired}}}}}});
        }

        // ---- 阶段 3：刚性支出扣款与流水（唯一账本，逐条可归因）----
        auto spend = [&state, week](const std::string& entry_id, std::optional<std::string> work_id,
                                    const char* category, int64_t amount, const std::string& memo) {
            if (amount <= 0) return;
            state.finance.entries.push_back(
                LedgerEntry{entry_id, week, std::move(work_id), category, -amount, std::nullopt, memo});
            state.finance.balance -= amount;
        };
        for (const Staff* member : ordered_staff) {
            // DEC-ECON-001：分配到项目的周薪归项目直接成本；闲置员工工资留在公司级。
            const bool temporary = member->employment == "temporary";
            const std::string prefix = temporary ? "temporary" : "salary";
            spend("w" + std::to_string(week) + "." + prefix + "." + member->id +
                      (temporary ? ".salary" : ""),
                  member->assignment_work_id, temporary ? "temporary" : "salary", member->weekly_salary,
                  member->id);
        }
        spend("w" + std::to_string(week) + ".operations", std::nullopt, "operations", operations_total, "公司运营");
        for (const auto& line : rigid_costs.by_work) {
            spend("w" + std::to_string(week) + ".production." + line.work_id, line.work_id, "production",
                  line.production, line.intensity);
            // #147：加班补贴随制作费入账，同 category=production 保证 INV-22 归因口径不变。
            if (line.overtime > 0) {
                spend("w" + std::to_string(week) + ".production." + line.work_id + ".overtime", line.work_id,
                      "production", line.overtime, "加班补贴 [PLACEHOLDER #147]");
            }
            // §10.3：专项打磨的额外工时同样归 production，保持 INV-22 的支出归因口径。
            if (line.polish > 0) {
                spend("w" + std::to_string(week) + ".production." + line.work_id + ".polish", line.work_id,
                      "production", line.polish, "专项打磨额外工时 [M7_TEMP]");
            }
        }

        // ---- 阶段 4 前置：外包周交付先于社内生产；截止周仍未完成即失败并释放产能 ----
        std::map<std::string, std::map<std::string, int>> week_start_progress;
        for (Project* work : ordered) {
            if (work->status != "producing") continue;
            walk_items(*work, [&](const WorkItem& item) { week_start_progress[work->id][item.id] = item.work_done; });
        }
        Json outsource_report = Json::array();
        std::string outsource_error;
        if (!advance_outsourcing(state, week, outsource_report, outsource_error)) {
            return fail_stage(4, "INTERNAL_ERROR", outsource_error);
        }
        std::map<std::string, std::map<std::string, int>> outsourced_delta;
        std::map<std::string, std::string> outsource_work_by_contract;
        std::set<std::string> positive_outsourcing;
        for (const auto& contract : state.contracts) {
            if (contract.is_object()) {
                outsource_work_by_contract[contract.at("id").get<std::string>()] = contract.at("work_id").get<std::string>();
            }
        }
        for (const auto& outcome : outsource_report) {
            if (outcome.at("points").get<std::int64_t>() <= 0) continue;
            const auto owner = outsource_work_by_contract.find(outcome.at("contract_id").get<std::string>());
            if (owner != outsource_work_by_contract.end()) positive_outsourcing.insert(owner->second);
        }
        for (Project* work : ordered) {
            if (work->status != "producing") continue;
            walk_items(*work, [&](const WorkItem& item) {
                const int delta = item.work_done - week_start_progress[work->id][item.id];
                if (delta != 0) outsourced_delta[work->id][item.id] = delta;
            });
        }

        // ---- 阶段 4：项目生产推进与阶段切换 ----
        std::map<std::string, std::array<int, kAbilityCount>> experience_gains;
        std::set<std::string> overtime_staff;   // #147：本周在加班项目上出活的员工
        std::set<std::string> red_light_staff;  // DEC-TIME-003：本周触发强制休养，跳过本周倒计时
        for (Project* work : ordered) {
            if (work->status != "producing") continue;

            std::vector<const Staff*> assigned;
            bool supervisor_switch = false;
            for (const auto& member : state.staff) {
                if (!member.assignment_work_id || *member.assignment_work_id != work->id) continue;
                if (member.forced_rest_weeks > 0) continue;   // INV-28：休养期不贡献产能
                assigned.push_back(&member);
                const bool appointed = work->supervisor_staff_id &&
                                       *work->supervisor_staff_id == member.id;
                if (kernel::supervisor_switched(member, work->id, appointed)) supervisor_switch = true;
            }
            const auto& outsource_changes = outsourced_delta[work->id];
            if (assigned.empty() && outsource_changes.empty() && positive_outsourcing.count(work->id) == 0) continue;

            // 周初快照：磨合与回执都使用外包结算前的进度，避免把外包交付误判为社内交接。
            std::map<std::string, std::pair<int, bool>> before;   // item_id -> (work_done, 占位)
            std::map<std::string, std::set<std::string>> prior_contributors;
            walk_items(*work, [&](const WorkItem& item) {
                before[item.id] = {week_start_progress[work->id][item.id], false};
                prior_contributors[item.id] = std::set<std::string>(item.contributors.begin(), item.contributors.end());
            });

            std::map<std::string, Json> item_reports;
            struct ProducedContribution {
                std::string staff_id;
                int points = 0;
                bool primary = false;
            };
            std::map<std::string, std::vector<ProducedContribution>> item_contributions;
            // C-1/C-2：质量封顶与打磨修复都要用当前监督 S 值，避免事件/打磨绕过 Q_cap。
            const Staff* work_supervisor =
                work->supervisor_staff_id ? find_staff(state, *work->supervisor_staff_id) : nullptr;
            const std::int64_t supervisor_milli =
                work_supervisor != nullptr ? static_cast<std::int64_t>(kernel::supervisor_ability_centi(*work_supervisor)) * 10 : 0;
            std::set<std::string> polished_this_week;   // 同一工作项一周内多人打磨只推进一个打磨周次
            std::vector<std::string> order;
            for (const auto& [item_id, delta] : outsource_changes) {
                order.push_back(item_id);
                item_reports[item_id] = Json{{"item_id", item_id}, {"points", delta}, {"quality_gain", 0}};
            }
            int internal_points = 0;
            if (!assigned.empty()) {
                int team_permille = kernel::team_capacity_permille(supervisor_switch);
                // #147：加班开关提升团队周产能 [PLACEHOLDER 待 #59 标定]。
                if (work->plan.overtime) {
                    team_permille = team_permille * (1000 + kOvertimeBoostPermille) / 1000;
                    // M7 V1：burst_drain 成员加班时团队产能额外 +5%（团队级近似，DEC-FACILITY-003）。
                    const bool has_burst = std::any_of(assigned.begin(), assigned.end(), [](const Staff* m) {
                        return m != nullptr && m->talent_type == "burst_drain";
                    });
                    if (has_burst) team_permille = team_permille * 1050 / 1000;
                    for (const Staff* member : assigned) overtime_staff.insert(member->id);
                }
                // 老搭档只降低接手磨合损失；不改变产能系数、质量上限或能力值。
                // M7 V1：team_smooth 在场时额外磨合减免（DEC-FACILITY-003）。
                const bool has_team_smooth = std::any_of(assigned.begin(), assigned.end(), [](const Staff* m) {
                    return m != nullptr && m->talent_type == "team_smooth";
                });
                const int team_synergy = kernel::synergy_with_team_smooth(
                    veteran_pairs_for(state, assigned, work->supervisor_staff_id), has_team_smooth);
                const int handover_loss = kernel::handover_loss_permille(team_synergy);
                const auto assignments = kernel::allocate(*work, assigned, team_permille, fx);

                for (const auto& assignment : assignments) {
                    Staff* member = find_staff(state, assignment.staff_id);
                    WorkItem* item = find_item(*work, assignment.item_id);
                    if (member == nullptr || item == nullptr) continue;
                    if (assignment.polish) {
                        // §10.3：打磨投入不占 work_done、不参与主责/协力经验排名，
                        // 但记真实额外工时（疲劳按"本周有产出"结算，工资按归属照计）。
                        const int eligibility = kernel::polish_eligibility_permille(*item, *member);
                        const bool new_week = polished_this_week.insert(item->id).second;
                        const auto polish = kernel::apply_polish(*item, *member, assignment.points, eligibility, new_week,
                                                                 supervisor_milli, fx);
                        if (polish.points <= 0) continue;
                        produced_by_staff[member->id] += polish.points;
                        member->last_participation = Participation{work->id, item->id, week};
                        if (item_reports.find(item->id) == item_reports.end()) {
                            order.push_back(item->id);
                            item_reports[item->id] = Json{{"item_id", item->id}, {"points", 0}, {"quality_gain", 0}};
                        }
                        Json& report = item_reports[item->id];
                        if (!report.contains("polish")) {
                            report["polish"] = Json{{"points", 0}, {"recovery_milli", 0}, {"uplift_milli", 0},
                                                    {"staff", Json::array()}};
                        }
                        report["polish"]["points"] = report["polish"]["points"].get<int>() + polish.points;
                        report["polish"]["recovery_milli"] =
                            report["polish"]["recovery_milli"].get<int>() + polish.recovery_milli;
                        report["polish"]["uplift_milli"] =
                            report["polish"]["uplift_milli"].get<int>() + polish.uplift_milli;
                        report["polish"]["staff"].push_back(Json{{"staff_id", member->id},
                                                                 {"points", polish.points},
                                                                 {"eligibility_permille", eligibility},
                                                                 {"recovery_milli", polish.recovery_milli},
                                                                 {"uplift_milli", polish.uplift_milli}});
                        continue;
                    }
                    const auto prior = before[item->id];
                    bool prior_contributed = false;
                    {
                        // 周初参与者快照：复用 contributors 在周初的前缀（分配前记录）
                        const auto snapshot = prior_contributors.find(item->id);
                        prior_contributed = snapshot != prior_contributors.end() &&
                                            snapshot->second.count(member->id) > 0;
                    }
                    const bool appointed = work->supervisor_staff_id &&
                                           *work->supervisor_staff_id == member->id;
                    const bool hands_over = kernel::hands_over_item(prior.first, item->work_total,
                                                                   prior_contributed, *member, appointed);
                    const auto caps = kernel::quality_caps(*work, *item);
                    const auto result = kernel::apply_production(*item, *member, assignment.points, hands_over, state.seed,
                                                                 week, assignment.stage_key, caps, handover_loss, fx);
                    produced_by_staff[member->id] += result.points;
                    if (item_reports.find(item->id) == item_reports.end()) {
                        order.push_back(item->id);
                        item_reports[item->id] = Json{{"item_id", item->id}, {"points", 0}, {"quality_gain", 0}};
                    }
                    item_reports[item->id]["points"] = item_reports[item->id]["points"].get<int>() + result.points;
                    item_reports[item->id]["quality_gain"] = item_reports[item->id]["quality_gain"].get<int>() + result.quality_gain;

                    if (result.points > 0) {
                        internal_points += result.points;
                        member->last_participation = Participation{work->id, item->id, week};
                        item_contributions[item->id].push_back({member->id, result.points, assignment.primary});
                    }
                }

                for (auto& [item_id, contributions] : item_contributions) {
                    std::sort(contributions.begin(), contributions.end(), [](const auto& a, const auto& b) {
                        if (a.points != b.points) return a.points > b.points;
                        return a.staff_id < b.staff_id;
                    });
                    WorkItem* item = find_item(*work, item_id);
                    const int ability = item == nullptr ? -1 : ability_index(item->ability);
                    if (ability < 0) continue;
                    const bool has_primary = std::any_of(contributions.begin(), contributions.end(),
                                                         [](const auto& c) { return c.primary; });
                    const bool has_assist = std::any_of(contributions.begin(), contributions.end(),
                                                        [](const auto& c) { return !c.primary; });
                    // M7 V1：mentor_boost 主责带协力时，协力者经验 +35%（talent_experience_permille）。
                    bool mentor_active = false;
                    if (has_assist) {
                        for (const auto& c : contributions) {
                            if (!c.primary) continue;
                            const Staff* lead = find_staff(state, c.staff_id);
                            if (lead != nullptr && lead->talent_type == "mentor_boost") mentor_active = true;
                        }
                    }
                    for (const auto& contribution : contributions) {
                        // 设计基线 §3：只有主责职业拿主责经验，其余职业按协力结算；纯协力团队不凭空产生主责。
                        int gain = kernel::experience_for_participation(contribution.primary);
                        if (mentor_active && !contribution.primary) {
                            gain = gain * (1000 + kernel::talent_experience_permille("mentor_boost", true)) / 1000;
                        }
                        int& current = experience_gains[contribution.staff_id][static_cast<std::size_t>(ability)];
                        current = std::max(current, gain);
                        // DEC-STAFF-011：工作项声明了辅能力时，参与者另按辅能力获得次要经验。
                        if (item->secondary_ability) {
                            const int secondary = ability_index(*item->secondary_ability);
                            if (secondary >= 0 && secondary != ability) {
                                const int secondary_gain = kernel::experience_for_secondary();
                                int& side = experience_gains[contribution.staff_id][static_cast<std::size_t>(secondary)];
                                side = std::max(side, secondary_gain);
                            }
                        }
                    }
                    // 有效协力带来主责的统筹经验：主责与至少一名协力都有实际产出时，主责结算统筹经验。
                    if (has_primary && has_assist && contributions.size() > 1) {
                        const int coordination = ability_index("coordination");
                        if (coordination >= 0) {
                            const int gain = kernel::experience_for_coordination();
                            for (const auto& contribution : contributions) {
                                if (!contribution.primary) continue;
                                int& current = experience_gains[contribution.staff_id][static_cast<std::size_t>(coordination)];
                                current = std::max(current, gain);
                            }
                        }
                    }
                }
            }

            Json items = Json::array();
            int total_points = 0;
            for (const auto& id : order) {
                items.push_back(item_reports[id]);
                total_points += item_reports[id]["points"].get<int>();
            }
            if ((internal_points > 0 || positive_outsourcing.count(work->id) > 0) && work->supervisor_staff_id) {
                Staff* supervisor = find_staff(state, *work->supervisor_staff_id);
                if (supervisor != nullptr && supervisor->employment != "temporary" &&
                    supervisor->forced_rest_weeks == 0) {
                    const int gain = kernel::experience_for_participation(true);
                    for (const char* ability_name : {"direction", "coordination"}) {
                        const int ability = ability_index(ability_name);
                        if (ability < 0) continue;
                        int& current = experience_gains[supervisor->id][static_cast<std::size_t>(ability)];
                        current = std::max(current, gain);
                    }
                }
            }
            // 质量聚合：工作项 → 阶段 → 单集 → 作品，让"随机提升若干质量项"变成玩家看得见的数
            const auto aggregated = kernel::aggregate_work(*work);
            Json dims = Json::object();
            for (int i = 0; i < kDimensionCount; ++i) dims[kDimensions[static_cast<std::size_t>(i)]] = aggregated.dims[static_cast<std::size_t>(i)];
            works_report.push_back(Json{{"work_id", work->id},
                                        {"items", items},
                                        {"total_points", total_points},
                                        {"quality", Json{{"dims", dims}, {"mean", aggregated.mean}}}});
        }

        // ---- 阶段 5：人员经验、疲劳与红灯 ----
        Json staff_report = Json::array();
        std::vector<Staff*> ordered_members;
        for (auto& member : state.staff) ordered_members.push_back(&member);
        std::sort(ordered_members.begin(), ordered_members.end(),
                  [](const Staff* a, const Staff* b) { return a->id < b->id; });
        for (Staff* member : ordered_members) {
            kernel::GrowthResult growth;
            if (member->employment != "temporary") {
                growth = kernel::apply_growth(*member, experience_gains[member->id]);
            }
            Json experience_gain = Json::object();
            Json ability_gain = Json::object();
            Json potential_revealed = Json::array();
            for (int i = 0; i < kAbilityCount; ++i) {
                const auto index = static_cast<std::size_t>(i);
                if (growth.experience_gain[index] > 0) experience_gain[kAbilities[index]] = growth.experience_gain[index];
                if (growth.ability_gain[index] > 0) ability_gain[kAbilities[index]] = growth.ability_gain[index];
                if (growth.potential_revealed[index]) potential_revealed.push_back(kAbilities[index]);
            }
            const int produced = produced_by_staff[member->id];
            const bool overtime_assigned = overtime_staff.count(member->id) > 0;
            const bool was_resting = member->forced_rest_weeks > 0;
            if (was_resting) {
                // 强制休养：本周不贡献产能，疲劳按休养口径恢复；工资仍按归属照发。
                member->fatigue = clamp_int(member->fatigue - kForcedRestFatigueLoss, 0, 100);
                member->morale = clamp_int(member->morale + kMoraleRestGain, 0, 100);
                member->last_participation.reset();
            } else if (produced > 0) {
                member->fatigue = clamp_int(member->fatigue + kFatigueWorkGain +
                                                (overtime_assigned ? kOvertimeFatigueGain : 0), 0, 100);
                member->morale = clamp_int(member->morale - kMoraleWorkPenalty -
                                               (overtime_assigned ? kOvertimeMoralePenalty : 0), 0, 100);
            } else {
                member->fatigue = clamp_int(member->fatigue - kFatigueRestLoss, 0, 100);
                member->morale = clamp_int(member->morale + kMoraleRestGain, 0, 100);
                // INV-11：参与记录只允许是"上周"或 null。本周没产出就清空，
                // 不能留着两周前的记录让校验器与磨合判定各说一套。
                member->last_participation.reset();
            }
            // M7 V1：rest_corner 全员每周额外恢复、红灯阈值上调（[M7_TEMP]，DEC-FACILITY-002）。
            // 只在常规周结算生效；休养周用既有恢复口径，避免与强制休养叠加。
            if (!was_resting && (fx.fatigue_recovery_delta > 0 || fx.red_light_threshold_delta > 0)) {
                member->fatigue = clamp_int(member->fatigue - fx.fatigue_recovery_delta, 0, 100);
            }
            // DECISION_LOG 828：红灯只在本周正常结算后触发；W 周仍出活、照发工资，
            // W+1..W+K 才进入休养。倒计时在本周阶段 7 不递减。
            // 2026-12-04 zm 裁决（#63）：只看周末最终疲劳值，常规周达到阈值同样触发，
            // 不再限定"仅加班周"；已在休养中的员工不重开计时。
            const int effective_threshold = kRedLightFatigueThreshold + (was_resting ? 0 : fx.red_light_threshold_delta);
            const int rest_weeks = was_resting ? 0 : forced_rest_weeks_for_fatigue(member->fatigue, effective_threshold);
            if (rest_weeks > 0) {
                member->forced_rest_weeks = rest_weeks;
                red_light_staff.insert(member->id);
            }
            // DEC-STAFF-011 / M0 §14.20：周末撤回计划在本周结算末尾消费。
            // 校验已保证：核心员工、值等于当前周、仍归属项目、在任监督不得携带，
            // 因此这里可以安全地清空归属并消费字段，下周起员工进入待分配状态。
            if (member->release_after_week && *member->release_after_week == state.company.week) {
                // §11.3：同一员工在同一作品内最多成功撤回一次。事实记在作品侧，
                // 员工之后重新加入同一作品不会重置这个次数。
                Project* released_from = member->assignment_work_id ? find_work(state, *member->assignment_work_id) : nullptr;
                if (released_from != nullptr &&
                    std::find(released_from->released_staff_ids.begin(), released_from->released_staff_ids.end(), member->id) ==
                        released_from->released_staff_ids.end()) {
                    released_from->released_staff_ids.push_back(member->id);
                }
                clear_item_locks(state, member->id);
                member->assignment_work_id.reset();
                member->release_after_week.reset();
            }
            staff_report.push_back(Json{{"staff_id", member->id}, {"produced", produced},
                                        {"fatigue", member->fatigue}, {"morale", member->morale},
                                        {"overtime", overtime_assigned},
                                        {"growth", {{"experience_gain", experience_gain},
                                                    {"ability_gain", ability_gain},
                                                    {"potential_revealed", potential_revealed}}}});
        }

        // ---- 阶段 5 后置：WorkPlan 外包策略（#147 子步骤，尚未并入权威八阶段）----
        // 按工作项缺口确定性外购，合同下周开始交付。Stage 编号留待契约收口，见 C-8。
        // 消费 plan.outsourcing（none/gap_fill/aggressive）：每个可外包工作项的
        // 周需求 pace = ceil(剩余量 / 剩余生产周)，aggressive ×2；
        // 缺口 = pace − 本周已产出（社内+外包交付）− 已签合同周覆盖（weekly_cap）。
        // 缺口 > 0 才外购：与既有手动外包合同协同，不重复堆叠（M3 外包周结算语义不变）。
        // 供应商按 价格/单位 升序、id 兜底，逐个尝试 sign_outsource_internal；
        // 现金不足或容量不足只跳过当前候选，不影响整周提交（已签约部分生效）。
        Json outsourcing_plan = Json::array();
        for (Project* work : ordered) {
            if (work->status != "producing" || work->plan.outsourcing == "none") continue;
            if (assigned_count[work->id] == 0) continue;
            const int remaining_weeks = work->deadline_week - (week + 1);
            if (remaining_weeks <= 0) continue;   // 本周已达截止：阶段 6 结算，不为已结项目外购

            const std::int64_t strategy_factor = work->plan.outsourcing == "aggressive" ? 2 : 1;
            const auto needs = compute_outsourcing_needs(
                state, *work, remaining_weeks, strategy_factor, [&](const WorkItem& item) -> std::int64_t {
                    const auto produced_it = week_start_progress.find(work->id);
                    if (produced_it == week_start_progress.end()) return 0;
                    const auto found = produced_it->second.find(item.id);
                    if (found == produced_it->second.end()) return 0;
                    return static_cast<std::int64_t>(item.work_done) - found->second;
                });
            if (needs.empty()) continue;

            // 供应商目录按 价格/单位 升序、id 兜底；容量占用按 active 合同 weekly_cap 汇总。
            std::vector<const Json*> suppliers;
            for (const auto& supplier : state.suppliers) {
                if (supplier.is_object()) suppliers.push_back(&supplier);
            }
            std::sort(suppliers.begin(), suppliers.end(), [](const Json* a, const Json* b) {
                const auto pa = a->at("price_per_unit").get<std::int64_t>();
                const auto pb = b->at("price_per_unit").get<std::int64_t>();
                if (pa != pb) return pa < pb;
                return a->at("id").get<std::string>() < b->at("id").get<std::string>();
            });
            for (const auto& need : needs) {
                if (need.want <= 0) continue;
                for (const Json* supplier : suppliers) {
                    if (state.company.week < supplier->at("unlocked_week").get<int>()) continue;
                    const std::string supplier_id = supplier->at("id").get<std::string>();
                    if (!supplier_reputation_unlocked(state, supplier_id)) continue;
                    bool specialty_ok = false;
                    for (const auto& specialty : supplier->at("specialties")) {
                        if (specialty.is_string() && specialty.get<std::string>() == need.ability) specialty_ok = true;
                    }
                    if (!specialty_ok) continue;
                    std::int64_t used = 0;
                    for (const auto& contract : state.contracts) {
                        if (!contract.is_object() || contract.value("status", std::string{}) != "active") continue;
                        if (contract.value("supplier_id", std::string{}) == supplier->at("id").get<std::string>()) {
                            used += contract.at("weekly_cap").get<std::int64_t>();
                        }
                    }
                    const std::int64_t available =
                        supplier->at("capacity_per_week").get<std::int64_t>() - used;
                    if (available <= 0) continue;
                    const Json result = sign_outsource_internal(state, work->id, need.item_id,
                                                                supplier->at("id").get<std::string>(),
                                                                need.want, "normal", false);
                    if (!result.contains("error")) {
                        outsourcing_plan.push_back(Json{{"work_id", work->id},
                                                        {"item_id", need.item_id},
                                                        {"strategy", work->plan.outsourcing},
                                                        {"supplier_id", supplier->at("id")},
                                                        {"contract_id", result.at("contract_id")},
                                                        {"work_total", need.want},
                                                        {"weekly_cap", result.at("weekly_cap")},
                                                        {"fee_total", result.at("fee_total")}});
                        break;   // 本工作项已签出，换下一个
                    }
                    const std::string code = result.at("error").value("code", std::string{});
                    if (code == "INTERNAL_ERROR") {
                        // 签约后状态校验失败属于核心缺陷，不能静默换供应商继续（失败零变化原则）。
                        return fail_stage(5, "INTERNAL_ERROR", "阶段 5 后置自动外包签约后状态非法: " +
                                                                    result.at("error").value("message", std::string{}));
                    }
                    if (code == "INVALID_PHASE" || code == "DEPENDENCY_UNMET" || code == "NOT_FOUND") break;
                    // INSUFFICIENT_FUNDS / CAPACITY_EXCEEDED / 剩余周数不足：尝试下一个供应商
                }
            }
        }

        // ---- 阶段 6：商业窗口、完成与交付收入 ----
        // 已达门槛记 completed；未达门槛按当前进度强制交付（deadline），
        // 扣罚与评价修正由 gate_completion_permille 决定。
        Json settlements = Json::array();
        std::vector<std::string> due;
        // 截止周语义：本周（week）是最后一个生产周，结算记在 next_week=deadline 名下。
        // 因此玩家最后一个可行动的周是 deadline-1；deliver_work / request_extension 的
        // `company.week > deadline` 守卫现在只是防御性上界，正常态下走不到。
        for (const Project* work : ordered) {
            if (work->status == "producing" && week + 1 >= work->deadline_week) due.push_back(work->id);
        }
        for (const auto& id : due) {
            Project* target = find_work(state, id);
            if (target == nullptr) continue;
            const bool complete = target->deliverable();
            // 到期周的自动结算（含已达门槛的 completed）一律按可支付额封顶，避免无路可走的死锁；
            // 玩家主动 deliver_work 仍按正常交付口径原子拒绝（DEC-FINANCE-002）。
            const auto settled =
                settle_project(state, *target, complete ? "completed" : "deadline", !complete, true, week + 1);
            if (!settled.ok) return fail_stage(6, settled.code, settled.message);
            settlements.push_back(settled.report);
        }

        // ---- 阶段 7：延迟状态倒计时与到期默认分支 ----
        // 只按 (work_id,event_id) 稳定顺序处理本周已到期的已查看事件，不触碰其他 pending。
        std::vector<PendingEvent> due_events;
        for (const auto& pending : state.events.pending) {
            if (pending.viewed && pending.expires_week && week >= *pending.expires_week) {
                due_events.push_back(pending);
            }
        }
        std::sort(due_events.begin(), due_events.end(), [](const PendingEvent& a, const PendingEvent& b) {
            if (a.work_id != b.work_id) return a.work_id < b.work_id;
            return a.event_id < b.event_id;
        });
        Json expired = Json::array();
        for (const auto& pending : due_events) {
            // #121 / DEC-EVENT-003：升级事件二次超时 → 执行预设硬罚，不乘倍，移除 pending。
            if (pending.escalated) {
                if (!pending.escalation.has_value()) {
                    return fail_stage(7, "INVALID_STATE", "已升级事件缺少升级快照");
                }
                const EventOptionView* hard = find_timeout_option(pending, pending.escalation->timeout_option_id);
                if (hard == nullptr) return fail_stage(7, "INVALID_STATE", "二次硬罚分支引用无效");
                if (!apply_event_option(state, pending, *hard, week, true)) {
                    return fail_stage(7, "INVALID_STATE", "到期事件归属项目不存在");
                }
                auto& events = state.events.pending;
                const auto hit = std::find_if(events.begin(), events.end(), [&pending](const PendingEvent& item) {
                    return item.work_id == pending.work_id && item.event_id == pending.event_id;
                });
                if (hit == events.end()) return fail_stage(7, "INVALID_STATE", "到期事件重复处理");
                events.erase(hit);
                expired.push_back(Json{{"work_id", pending.work_id}, {"event_id", pending.event_id},
                                       {"option_id", hard->id}, {"automatic", true}});
                continue;
            }
            const EventOptionView* option = pending.timeout_option_id.empty()
                                                ? default_event_option(pending)
                                                : find_timeout_option(pending, pending.timeout_option_id);
            if (option == nullptr) return fail_stage(7, "INVALID_STATE", "限期事件缺少可用的保守超时分支");
            if (!apply_event_option(state, pending, *option, week, true)) {
                return fail_stage(7, "INVALID_STATE", "到期事件归属项目不存在");
            }
            auto& events = state.events.pending;
            const auto hit = std::find_if(events.begin(), events.end(), [&pending](const PendingEvent& item) {
                return item.work_id == pending.work_id && item.event_id == pending.event_id;
            });
            if (hit == events.end()) return fail_stage(7, "INVALID_STATE", "到期事件重复处理");
            if (pending.escalation.has_value()) {
                // 首次超时：轻罚已入账，原地替换内容快照并设置固定 2 周新期限；身份与 viewed 不变。
                hit->options = pending.escalation->options;
                hit->expires_week = week + 1;
                hit->escalation->triggered_week = week;
                hit->escalated = true;
            } else {
                events.erase(hit);
            }
            expired.push_back(Json{{"work_id", pending.work_id}, {"event_id", pending.event_id},
                                   {"option_id", option->id}, {"automatic", true}});
        }

        // ---- 阶段 7：强制休养倒计时（DEC-TIME-003；触发周跳过）----
        for (Staff& member : state.staff) {
            if (member.forced_rest_weeks <= 0 || red_light_staff.count(member.id) > 0) continue;
            --member.forced_rest_weeks;
        }

        // ---- 阶段 7：下一周开场状态步（先于阶段 8 事件抽取）----
        const int next_week = week + 1;
        // 招聘池进入新周先清理到期 scout 窗口，再部分轮换常规池。
        // 伙伴名册先按公司声望评估解锁，再进市场步，使同一周的新渠道资格当周可见。
        // 市场释放到期锁定 → 自然过期 → 自然补充；破产路径已在阶段 2 提前返回。
        state.recruitment.pool = rotate_pool(state.recruitment.pool, state.recruitment.free_pool,
                                             state.seed, next_week);
        refresh_temporary_slot(state, next_week);
        // 裁决二：员工原创提案与外部提案（#146）各占一个槽位，互不堆叠。
        refresh_staff_proposal(state, next_week);
        refresh_content_candidates(state, next_week);
        unlock_partners(state);
        // DEC-FACILITY-002：planning_room 降低原创筹备预算并强留一个到期企划名额（[M7_TEMP]）。
        const int planning_keep = planning_keep_bonus(state);
        const int draft_cost_permille = planning_keep > 0 ? 800 : 1000;
        state.market = weekly_market_step(state.market, state.seed, next_week, state.company.reputation,
                                         state.partners, core_staff_capacity(state), draft_cost_permille, planning_keep);

        // ---- 阶段 8：随机事件抽取与周数 +1 ----
        // 每个 producing 项目各自至多一条；已有待处理事件的项目不再追加。
        // 第 520 周先合法完成当周结算，再统一收尾：不再抽事件，剩余项目转 closing 结清。
        Json events_report = Json::object();
        Json terminal_expired = Json::array();
        if (next_week >= kMaxWeek) {
            // #120：第 520 周同样是强制终局。本周已到期的限时事件已在阶段 7 处理，
            // 这里结清仍在 pending 的其余事件（默认保守分支），再关闭公司。
            if (!state.events.pending.empty()) {
                std::string code;
                std::string message;
                if (!settle_pending_for_terminal(state, week, terminal_expired, code, message)) {
                    return fail_stage(8, code, "第 520 周终局 pending 结清失败: " + message);
                }
            }
            const auto closing = close_company(state, "time_limit");
            if (!closing.ok) {
                return fail_stage(8, closing.code,
                                  "第 520 周终局无法合法结清在制项目: " + closing.message);
            }
            events_report = Json{{"drawn", 0}, {"reason", "company_closed"}};
        } else {
            events_report = event::draw(state, week + 1);
        }

        state.company.week = next_week;
        // 阶段 7 的到期事件与阶段 8 的终局结清共用已登记的 expired 形状，按处理顺序合并。
        for (const auto& item : terminal_expired) expired.push_back(item);
        events_report["expired"] = expired;

        const auto post_errors = validate(state);
        if (!post_errors.empty()) return fail_stage(8, "INTERNAL_ERROR", post_errors.front());

        Json report = Json{{"week", week},
                           {"works", works_report},
                           {"outsourcing", outsource_report},
                           {"outsourcing_plan", outsourcing_plan},
                           {"staff", staff_report},
                           {"settlements", settlements},
                           {"events", events_report},
                           {"funds", Json{{"delta", state.finance.balance - snapshot.finance.balance},
                                          {"balance", state.finance.balance},
                                          {"costs", Json{{"salary", salary_total},
                                                         {"temporary", temporary_total},
                                                         {"operations", operations_total},
                                                         {"production", production_total},
                                                         {"overtime", overtime_total},
                                                         {"polish", polish_total}}}}}};
        return encode(Json{{"state", state}, {"report", report}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 契约名适配：薄封装，避免测试入口被误当成正式命令。

// M0 命令 12：只创建原创草稿并检查基础声望资格；不建 Project、不扣全部投资资金。
// 草稿开发费金额与扣费时点未冻结，本实现记 development_fee=0 并在文档标 PLACEHOLDER。
// 裁决二（issue #235）：原创草稿的唯一构造入口。玩家自主原创（create_custom_offer）与员工原创提案
// 采纳（review_staff_proposal）共用同一条经济口径——预算、工期、定金、工作量一律按 DEC-PROD-006
// 矩阵行与已注册蓝图现算；企划卡只提供作品设定（片名/题材/规模），不作为数值权威。
Json build_custom_draft(GameState& state, const std::string& name, const std::string& source,
                        const std::string& scale, const std::string& style, const std::string& genre,
                        const std::string& proposed_by, const std::string& requested_tier = {}) {
    const ScaleSpec* selected_spec = requested_tier.empty() ? registered_spec_for_scale(scale)
                                                            : find_scale_spec(scale, requested_tier);
    if (selected_spec == nullptr) throw std::invalid_argument("custom draft tier has no registered blueprint");
    const ScaleSpec& spec = *selected_spec;
    const std::string draft_id = next_id(state, "custom_", static_cast<int>(state.archive.value("works", Json::array()).size()));
    // M7 V1：planning_room 降低玩家原创草稿的筹备预算消耗（[M7_TEMP]）。
    const int draft_permille = planning_keep_bonus(state) > 0 ? 800 : 1000;
    const std::int64_t budget = (scale == "movie" ? spec.budget : draft_budget(scale)) * draft_permille / 1000;
    const int weeks = scale == "movie" ? spec.weeks : draft_weeks(scale);
    const int target_quality = scale == "movie" ? spec.target_quality : 70;
    const int deposit_rate = scale == "movie" ? spec.deposit_rate_permille : kDepositRegularPermille;
    const auto potential = [budget](int permille) { return budget * permille / 1000; };
    Json committee_candidates = Json::array();
    std::set<std::string> committee_channels;
    for (const auto& partner : state.partners) {
        if (partner.at("status") != "known") continue;
        const auto& channels = partner.at("channels");
        if (committee_channels.insert(channels.front().get<std::string>()).second) {
            committee_candidates.push_back(partner.at("id"));
        }
    }
    Json draft = Json{{"id", draft_id},
                     {"name", name},
                     {"source", source},
                     {"scale", scale},
                     {"tier", spec.size},
                     {"matrix_cell", spec.cell},
                     {"style", style},
                     {"genre", genre},
                     {"origin", "custom"},
                     {"offer_source_type", "custom"},
                     {"draft_status", "valid"},
                     {"created_week", state.company.week},
                     {"contract_budget", budget},
                     {"duration_weeks", weeks},
                     {"target_quality", target_quality},
                     {"audience_base", 0},
                     {"commercial_potential", 0},
                     {"blueprint_id", spec.blueprint_id},
                     {"episode_count", spec.episodes},
                     {"workload_scale_permille", 1000},
                     {"total_work", blueprint_work_metrics(spec.blueprint_id).total},
                     {"non_outsourceable_work", blueprint_work_metrics(spec.blueprint_id).non_outsourceable},
                     {"deposit_basis", budget},
                     {"deposit_rate_permille", deposit_rate},
                     {"deposit_amount", (budget / 1000) * deposit_rate + (budget % 1000) * deposit_rate / 1000},
                     {"expires_week", kMaxWeek},
                     {"locked_until", nullptr},
                     {"lock_used", false},
                     {"deposit_paid", 0},
                     {"channel_potentials", Json{{"domestic_streaming", potential(2000)},
                                                 {"overseas", potential(1200)},
                                                 {"merchandise", potential(1000)},
                                                 {"music", potential(500)},
                                                 {"tv", potential(500)},
                                                 {"bd_dvd", potential(400)}}},
                     {"channels_baseline", Json::array({"domestic_streaming"})},
                     {"allowed_modes", Json::array({"committee"})},
                     {"committee_candidates", committee_candidates},
                     {"min_reputation", 0},
                     {"required_works", Json::array()},
                     {"development_fee", 0},
                     {"rules_status", "placeholder"}};
    if (!proposed_by.empty()) draft["proposed_by"] = proposed_by;   // 仅员工原创提案带提案人
    return draft;
}

std::string create_custom_offer(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!state.market.is_object()) return encode(error_body("INVALID_STATE", "market 必须是对象"));
        if (state.market.contains("custom_offer") && state.market.at("custom_offer").is_object()) {
            return encode(error_body("INVALID_PHASE", "原创草稿槽已被占用"));
        }
        for (const char* key : {"name", "source", "scale", "style"}) {
            if (!request.contains(key) || !request.at(key).is_string()) {
                return encode(error_body("INVALID_INPUT", std::string(key) + " 必须是字符串"));
            }
        }
        const std::string source = request.at("source").get<std::string>();
        const std::string scale = request.at("scale").get<std::string>();
        const std::string style = request.at("style").get<std::string>();
        if (!one_of_text(source, {"manga", "light_novel", "game", "original"})) {
            return encode(error_body("INVALID_INPUT", "source 非法"));
        }
        if (!one_of_text(scale, {"ova", "short", "tv", "movie"})) {
            return encode(error_body("INVALID_INPUT", "scale 非法"));
        }
        if (!one_of_text(style, {"normal", "meme", "ai"})) {
            return encode(error_body("INVALID_INPUT", "style 非法"));
        }
        std::string tier;
        if (request.contains("tier")) {
            if (!request.at("tier").is_string()) return encode(error_body("INVALID_INPUT", "tier 必须是字符串"));
            tier = request.at("tier").get<std::string>();
        }
        if (scale == "movie") {
            if (!tier.empty() && (!one_of_text(tier, {"small", "medium", "large"}) || find_scale_spec(scale, tier) == nullptr)) {
                return encode(error_body("INVALID_INPUT", "电影档位必须是 small、medium 或 large"));
            }
        } else if (!tier.empty()) {
            return encode(error_body("INVALID_INPUT", "只有剧场版原创草稿支持显式档位"));
        }
        if (state.company.reputation < kDraftMinReputation) {
            return encode(error_body("INVALID_INPUT", "声望不足，无法创建原创草稿"));
        }
        state.market["custom_offer"] = build_custom_draft(state, request.at("name").get<std::string>(), source, scale, style, "original", std::string{}, tier);
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "草稿创建后状态非法: " + errors.front()));
        const Json& draft = state.market.at("custom_offer");
        return encode(Json{{"state", state}, {"offer_id", draft.at("id")},
                           {"tier", draft.at("tier")}, {"blueprint_id", draft.at("blueprint_id")},
                           {"contract_budget", draft.at("contract_budget")}, {"rules_status", draft.at("rules_status")}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 13/14：提案转草稿 / 清空提案。提案目前由 fixture 注入，生成属 M3。
std::string adopt_proposal(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!state.market.is_object() || !state.market.contains("proposal") || !state.market.at("proposal").is_object()) {
            return encode(error_body("NOT_FOUND", "没有可用提案"));
        }
        if (state.market.contains("custom_offer") && state.market.at("custom_offer").is_object()) {
            return encode(error_body("INVALID_PHASE", "原创草稿槽已被占用"));
        }
        Json draft = state.market.at("proposal");
        draft["id"] = draft.value("id", std::string("proposal_01"));
        draft["origin"] = "custom";
        draft["draft_status"] = "valid";
        if (!draft.contains("allowed_modes") || draft.at("allowed_modes").empty()) {
            draft["allowed_modes"] = Json::array({"committee"});
        }
        state.market["custom_offer"] = std::move(draft);
        state.market["proposal"] = nullptr;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "采纳后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"offer_id", state.market.at("custom_offer").at("id")}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string reject_proposal(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!state.market.is_object() || !state.market.contains("proposal") || !state.market.at("proposal").is_object()) {
            return encode(error_body("NOT_FOUND", "没有可用提案"));
        }
        state.market["proposal"] = nullptr;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "拒绝后状态非法: " + errors.front()));
        return encode(Json{{"state", state}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// 命令 29（M0 §5 / 裁决二，issue #235）：处理员工原创提案。
// adopt=按卡片设定采纳，modify=玩家改规模或风格后采纳，reject=退回提案。
// 三条铁律：只接受 source_type=original 的卡片来源；改编与外部商业合作一律走市场 Offer；
// 无论哪条来源，采纳后都进同一个原创草稿槽、同一套制作与交付系统。
std::string review_staff_proposal(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("action") || !request.at("action").is_string()) {
            return encode(error_body("INVALID_INPUT", "action 必须是字符串"));
        }
        const std::string action = request.at("action").get<std::string>();
        if (!one_of_text(action, {"adopt", "modify", "reject"})) return encode(error_body("INVALID_INPUT", "action 非法"));
        if (!state.market.is_object() || !state.market.contains("staff_proposal") ||
            !state.market.at("staff_proposal").is_object()) {
            return encode(error_body("NOT_FOUND", "没有待处理的员工原创提案"));
        }
        const Json proposal = state.market.at("staff_proposal");
        const std::string proposal_id = proposal.value("id", std::string{});
        if (action == "reject") {
            state.market["staff_proposal"] = nullptr;
            const auto errors = validate(state);
            if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "拒绝后状态非法: " + errors.front()));
            return encode(Json{{"state", state}, {"proposal_id", proposal_id}, {"action", action}, {"accepted", false}});
        }
        if (state.market.contains("custom_offer") && state.market.at("custom_offer").is_object()) {
            return encode(error_body("INVALID_PHASE", "原创草稿槽已被占用，请先开工或清空草稿"));
        }
        // 修改只开放 create_custom_offer 本来就接受的三个自由度：规模、风格。
        std::string scale = proposal.value("scale", std::string{});
        if (request.contains("scale")) {
            if (!request.at("scale").is_string()) return encode(error_body("INVALID_INPUT", "scale 必须是字符串"));
            scale = request.at("scale").get<std::string>();
        }
        if (!one_of_text(scale, {"ova", "short", "tv", "movie"})) return encode(error_body("INVALID_INPUT", "scale 非法"));
        std::string style = "normal";
        if (request.contains("style")) {
            if (!request.at("style").is_string()) return encode(error_body("INVALID_INPUT", "style 必须是字符串"));
            style = request.at("style").get<std::string>();
        }
        if (!one_of_text(style, {"normal", "meme", "ai"})) return encode(error_body("INVALID_INPUT", "style 非法"));
        if (state.company.reputation < kDraftMinReputation) {
            return encode(error_body("INVALID_INPUT", "声望不足，无法采纳原创提案"));
        }
        const std::string proposer = proposal.value("proposed_by", std::string{});
        const std::string proposal_tier = scale == "movie" ? proposal.value("tier", std::string{}) : std::string{};
        state.market["custom_offer"] = build_custom_draft(state, proposal.value("name", std::string{}),
                                                          "original", scale, style,
                                                          proposal.value("genre", std::string{"original"}), proposer, proposal_tier);
        state.market["staff_proposal"] = nullptr;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "采纳后状态非法: " + errors.front()));
        const Json& draft = state.market.at("custom_offer");
        return encode(Json{{"state", state},
                          {"proposal_id", proposal_id},
                          {"action", action},
                          {"accepted", true},
                          {"offer_id", draft.at("id")},
                          {"scale", scale},
                          {"style", style},
                          {"contract_budget", draft.at("contract_budget")},
                          {"proposed_by", proposer},
                          {"rules_status", draft.at("rules_status")}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// 命令 23 lock_offer（M0 §14.13.2 / Q4）：定金锁定市场槽企划。
// 终身一次（lock_used 永不复位）、锁定期两周（W/W+1 有效，W+2 开局释放）、
// 定金 = deposit_basis × 档位（普通 5% / IP 上门 10%），现金权威唯一走 Finance。
// 自定/提案槽不适用定金锁定（其生命周期语义未冻结，见 #6 缺口说明）。
std::string lock_offer(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("offer_id") || !request.at("offer_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "offer_id 必须是字符串"));
        }
        const std::string offer_id = request.at("offer_id").get<std::string>();
        if (!state.events.pending.empty()) return encode(error_body("INVALID_PHASE", "有待处理事件时不能锁定企划"));
        const int week = state.company.week;

        Json* slot = nullptr;
        if (state.market.contains("slots") && state.market.at("slots").is_array()) {
            for (auto& offer : state.market.at("slots")) {
                if (offer.is_object() && offer.value("id", std::string{}) == offer_id) {
                    slot = &offer;
                    break;
                }
            }
        }
        if (slot == nullptr) return encode(error_body("NOT_FOUND", "企划不存在或已过期"));
        if (slot->value("lock_used", false)) {
            return encode(error_body("INVALID_INPUT", "该企划已用过定金锁定（终身一次）"));
        }
        if (week >= slot->value("expires_week", kMaxWeek)) {
            return encode(error_body("NOT_FOUND", "企划已过期"));
        }
        const std::int64_t deposit = offer_deposit_amount(*slot);
        if (state.finance.balance < deposit) {
            return encode(Json{{"error", {{"code", "INSUFFICIENT_FUNDS"},
                                          {"message", "现金不足以支付定金"},
                                          {"gap", deposit - state.finance.balance}}}});
        }

        (*slot)["locked_until"] = week + kLockWeeks;
        (*slot)["lock_used"] = true;
        (*slot)["deposit_paid"] = deposit;
        state.finance.entries.push_back(LedgerEntry{
            offer_deposit_entry_id(week, offer_id), week, std::nullopt,
            "production", -deposit, offer_id, "定金锁定（到期不退）"});
        state.finance.balance -= deposit;

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "锁定后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"offer_id", offer_id}, {"deposit_paid", deposit}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string start_work(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("offer_id") || !request.at("offer_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "offer_id 必须是字符串"));
        }
        if (!request.contains("mode") || !request.at("mode").is_string()) {
            return encode(error_body("INVALID_INPUT", "mode 必须是 contract/committee"));
        }
        const std::string offer_id = request.at("offer_id").get<std::string>();
        const std::string mode = request.at("mode").get<std::string>();
        if (mode != "contract" && mode != "committee") {
            return encode(error_body("INVALID_INPUT", "mode 只能是 contract/committee"));
        }

        const Json* offer = find_offer(state, offer_id);
        if (offer == nullptr) return encode(error_body("NOT_FOUND", "企划不存在或已被消费"));
        const Json& snapshot = *offer;
        const int week = state.company.week;
        bool market_slot = false;
        if (state.market.contains("slots") && state.market.at("slots").is_array()) {
            for (const auto& slot : state.market.at("slots")) {
                if (slot.is_object() && slot.value("id", std::string{}) == offer_id) {
                    market_slot = true;
                    break;
                }
            }
        }
        if (market_slot) {
            const bool has_lock = snapshot.contains("locked_until") && snapshot.at("locked_until").is_number_integer();
            const bool lock_expired = has_lock && week >= snapshot.at("locked_until").get<int>();
            const bool naturally_expired = week >= snapshot.value("expires_week", kMaxWeek) &&
                                           !offer_in_lock(snapshot, week);
            if (lock_expired || naturally_expired) {
                return encode(error_body("NOT_FOUND", "企划不存在或已过期"));
            }
        }
        if (snapshot.contains("ip_id") && !snapshot.at("ip_id").is_null() && !archive_text(snapshot.at("ip_id"))) {
            return encode(error_body("INVALID_STATE", "企划 ip_id 必须是非空字符串或 null"));
        }
        // DEC-PLAN-001 两级准入：普通企划看声望/履历；原创草稿只看草稿是否有效，
        // 草稿资格在 create_custom_offer 阶段检查，正式开工才检查全部应付款。
        const std::string origin = snapshot.value("origin", std::string("publisher"));
        if (origin == "custom") {
            if (!state.market.contains("custom_offer") || !state.market.at("custom_offer").is_object() ||
                state.market.at("custom_offer").value("id", std::string{}) != offer_id) {
                return encode(error_body("NOT_FOUND", "原创草稿不存在或已被消费"));
            }
            if (state.market.at("custom_offer").value("draft_status", std::string{}) != "valid") {
                return encode(error_body("INVALID_PHASE", "原创草稿已失效"));
            }
        } else {
            const int min_reputation = snapshot.value("min_reputation", 0);
            if (state.company.reputation < min_reputation) {
                return encode(error_body("MODE_NOT_ALLOWED", "声望不足，无法接取该企划"));
            }
            if (snapshot.contains("required_works") && snapshot.at("required_works").is_array()) {
                for (const auto& required : snapshot.at("required_works")) {
                    if (!required.is_string()) {
                        return encode(error_body("INVALID_STATE", "企划 required_works 必须是字符串数组"));
                    }
                    const std::string required_id = required.get<std::string>();
                    bool found = false;
                    if (state.archive.contains("works") && state.archive.at("works").is_array()) {
                        for (const auto& record : state.archive.at("works")) {
                            if (record.value("id", std::string{}) == required_id) found = true;
                        }
                    }
                    if (!found) {
                        return encode(error_body("MODE_NOT_ALLOWED", "缺少前置作品: " + required_id));
                    }
                }
            }
        }
        const auto& allowed = snapshot.at("allowed_modes");
        bool mode_allowed = false;
        for (const auto& item : allowed) {
            if (item.is_string() && item.get<std::string>() == mode) mode_allowed = true;
        }
        if (!mode_allowed) return encode(error_body("MODE_NOT_ALLOWED", "该企划不支持此合作模式"));

        int percent = 0;
        if (mode == "committee") {
            if (!request.contains("percent") || !request.at("percent").is_number_integer()) {
                return encode(error_body("INVALID_INPUT", "委员会模式必须给出 percent"));
            }
            percent = request.at("percent").get<int>();
            if (percent < 10 || percent > 100 || percent % 10 != 0) {
                return encode(error_body("INVALID_INPUT", "percent 必须是 10..100 的十位整数"));
            }
        } else if (request.contains("percent") && !request.at("percent").is_null() &&
                   request.at("percent").get<int>() != 0) {
            return encode(error_body("INVALID_INPUT", "承制模式不能设置投资比例"));
        }

        std::vector<std::string> committee_ids;
        if (request.contains("committee_partner_ids") && !request.at("committee_partner_ids").is_null()) {
            if (!request.at("committee_partner_ids").is_array()) {
                return encode(error_body("INVALID_INPUT", "committee_partner_ids 必须是数组"));
            }
            for (const auto& id : request.at("committee_partner_ids")) {
                if (!id.is_string()) return encode(error_body("INVALID_INPUT", "committee_partner_ids 只能包含字符串"));
                committee_ids.push_back(id.get<std::string>());
            }
        }
        if (mode == "contract" && !committee_ids.empty()) {
            return encode(error_body("INVALID_INPUT", "承制模式不需要委员会成员"));
        }
        if (mode == "committee" && committee_ids.empty() &&
            (percent != 100 || !snapshot.contains("fixed_prelaunch_cost"))) {
            return encode(error_body("INVALID_INPUT", "委员会模式至少需要一名成员"));
        }

        // 委员会成员：不重复、渠道不重复、必须是已知伙伴
        std::vector<std::pair<std::string, std::string>> members;
        std::set<std::string> member_ids;
        std::set<std::string> member_channels;
        for (const auto& id : committee_ids) {
            if (!member_ids.insert(id).second) return encode(error_body("INVALID_INPUT", "委员会成员重复"));
            const Json* partner = find_partner(state, id);
            if (partner == nullptr) return encode(error_body("NOT_FOUND", "委员会成员不存在: " + id));
            if (partner->value("status", std::string("known")) != "known") {
                return encode(error_body("MODE_NOT_ALLOWED", "该伙伴当前不可合作: " + id));
            }
            if (!partner->contains("channels") || !partner->at("channels").is_array() ||
                partner->at("channels").empty()) {
                return encode(error_body("INVALID_STATE", "伙伴缺少渠道: " + id));
            }
            const std::string channel = partner->at("channels").at(0).get<std::string>();
            if (!member_channels.insert(channel).second) {
                return encode(error_body("INVALID_INPUT", "同一渠道不能重复进入委员会"));
            }
            members.emplace_back(id, channel);
        }
        std::sort(members.begin(), members.end(), [](const auto& a, const auto& b) {
            if (a.first != b.first) return a.first < b.first;
            return a.second < b.second;
        });

        const std::int64_t budget = snapshot.value("contract_budget", static_cast<std::int64_t>(0));
        const int duration = snapshot.value("duration_weeks", 0);
        const std::string blueprint_id = snapshot.value("blueprint_id", std::string{});
        const Json* blueprint = blueprint::find(blueprint_id);
        if (blueprint == nullptr) return encode(error_body("NOT_FOUND", "蓝图不存在: " + blueprint_id));
        const int episode_count = snapshot.value("episode_count", 0);
        if (episode_count != blueprint->value("episode_count", 0)) {
            return encode(error_body("INVALID_INPUT", "企划单集数与蓝图不一致"));
        }

        const std::int64_t total_investment = mode == "committee" ? budget * 2 : 0;
        const std::int64_t paid = total_investment * percent / 100;
        // §14.13.2 签约抵扣：仅锁定期内（week < locked_until）定金 100% 抵扣本次应付投资额。
        // 定金已在 lock_offer 入账，这里只减少本次现金支出，不重复计成本、不新增退款流水。
        // 承制模式无应付投资额（paid=0），按冻结公式 applied=min(deposit,0)=0（缺口已报 #6）。
        const auto deposits = offer_deposit_entries(state, offer_id);
        const std::int64_t deposit_paid = deposits.empty() ? 0 : -deposits.front()->amount;
        const std::int64_t deposit_applied = market_slot && offer_in_lock(snapshot, week)
                                                  ? std::min(deposit_paid, paid)
                                                  : 0;
        const std::int64_t cash_due = paid - deposit_applied;
        if (state.finance.balance < cash_due) {
            return encode(Json{{"error", {{"code", "INSUFFICIENT_FUNDS"},
                                          {"message", "现金不足以支付投资额"},
                                          {"gap", cash_due - state.finance.balance}}}});
        }
        const std::string work_id = next_id(state, "work_", static_cast<int>(state.works.size()));
        Project work;
        std::string error;
        if (!instantiate(*blueprint, work_id, week, duration, work, error)) {
            return encode(error_body("INVALID_INPUT", error));
        }
        const int scale = snapshot.value("workload_scale_permille", 1000);
        if (scale != 1000) {
            for_each_item(work, [scale](WorkItem& item, const std::string&, const std::string&) {
                item.work_total = std::max(1, (item.work_total * scale + 999) / 1000);
            });
        }
        if (!valid_commercial_offer_inputs(snapshot)) {
            return encode(error_body("INVALID_INPUT", "企划商业成本字段非法"));
        }
        work.offer = freeze_commercial_offer_inputs(snapshot, budget);
        if (snapshot.contains("ip_id") && snapshot.at("ip_id").is_string()) {
            work.ip_id = snapshot.at("ip_id").get<std::string>();
        }
        work.mode = mode;
        work.channels.clear();
        for (const auto& channel : snapshot.at("channels_baseline")) {
            if (channel.is_string()) work.channels.push_back(channel.get<std::string>());
        }
        for (const auto& channel : member_channels) {
            if (std::find(work.channels.begin(), work.channels.end(), channel) == work.channels.end()) {
                work.channels.push_back(channel);
            }
        }
        work.investment = Json{{"percent", percent}, {"total", total_investment}, {"paid", paid}};
        work.opened_week = week;
        work.deadline_week = week + std::max(duration, 1);
        work.status = "producing";
        // INV-27：开工即定岗。这里先补监督再动账，避免失败时留下"已入账无监督"的半状态。
        // 人选按 §14.8 优先级从现有名册派生，不新增命令参数（M0 命令 2 签名不变）。
        if (!designate_supervisor(state, work)) {
            return encode(error_body("INVALID_STATE", "INV-27 开工需要一名合格监督，名册中无可用候选人"));
        }

        std::string committee_id;
        if (mode == "committee") {
            committee_id = next_id(state, "committee_", static_cast<int>(state.committees.size()));
            Json member_json = Json::array();
            const std::int64_t partner_share_total = static_cast<std::int64_t>(100 - percent) * 100;
            const auto partner_shares = largest_remainder(
                std::vector<std::int64_t>(members.size(), 1), partner_share_total);
            if (partner_shares.size() != members.size()) return encode(error_body("INTERNAL_ERROR", "委员会成员份额分配失败"));
            for (std::size_t i = 0; i < members.size(); ++i) {
                member_json.push_back(Json{{"partner_id", members[i].first},
                                           {"channel", members[i].second},
                                           {"share_bps", partner_shares[i]}});
            }
            state.committees.push_back(Json{{"id", committee_id},
                                            {"work_id", work_id},
                                            {"members", member_json},
                                            {"formed_week", week},
                                            {"status", "active"},
                                            {"closed_week", nullptr}});
            work.committee_id = committee_id;
        }
        state.works.push_back(std::move(work));

        // 立项两笔账：合同预算入账；委员会模式下同时支付投资份额。
        if (budget > 0) {
            state.finance.entries.push_back(LedgerEntry{
                "w" + std::to_string(week) + ".contract." + work_id, week, work_id, "contract_received",
                budget, std::nullopt, offer_id});
            state.finance.balance += budget;
        }
        if (cash_due > 0) {
            state.finance.entries.push_back(LedgerEntry{
                "w" + std::to_string(week) + ".investment." + work_id, week, work_id, "investment_paid",
                -cash_due, committee_id.empty() ? std::nullopt : std::optional<std::string>(committee_id), offer_id});
            state.finance.balance -= cash_due;
        }

        // 消费企划
        if (state.market.contains("slots") && state.market.at("slots").is_array()) {
            Json remaining = Json::array();
            for (const auto& slot : state.market.at("slots")) {
                if (slot.is_object() && slot.value("id", std::string{}) == offer_id) continue;
                remaining.push_back(slot);
            }
            state.market["slots"] = std::move(remaining);
        }
        for (const char* key : {"custom_offer", "proposal"}) {
            if (state.market.contains(key) && state.market.at(key).is_object() &&
                state.market.at(key).value("id", std::string{}) == offer_id) {
                state.market[key] = nullptr;
            }
        }

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "立项后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"work_id", work_id},
                           {"committee_id", committee_id.empty() ? Json(nullptr) : Json(committee_id)}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string deliver_work(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        // 关闭后只允许 finalize_delivery / finalize_company（M0 §7 白名单）。
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已关闭，不能直接交付"));
        if (!request.contains("work_id") || !request.at("work_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 必须是字符串"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有 producing 项目可以交付"));
        if (state.company.week > work->deadline_week) {
            return encode(error_body("INVALID_PHASE", "已过截止：到期强制交付由周结算自动执行"));
        }

        std::vector<std::string> unmet;
        for_each_item(*work, [&unmet](const WorkItem& item, const std::string&, const std::string&) {
            if (item.is_gate && !item.delivered()) unmet.push_back(item.id);
        });
        if (!unmet.empty()) {
            std::string detail;
            for (std::size_t i = 0; i < unmet.size() && i < 3; ++i) {
                if (!detail.empty()) detail += ", ";
                detail += unmet[i];
            }
            return encode(Json{{"error", {{"code", "GATE_UNMET"},
                                          {"message", "门槛项未交付: " + detail},
                                          {"items", unmet}}}});
        }

        auto outcome = settle_project(state, *work, "completed", false);
        if (!outcome.ok) return encode(error_body(outcome.code, outcome.message));
        if (state.company.facility_expansion_level == 0) {
            state.company.facility_expansion_level = 1;
            outcome.report["facility_expansion"] = Json{{"granted", true},
                                                         {"previous_level", 0},
                                                         {"facility_expansion_level", 1},
                                                         {"core_staff_capacity", core_staff_capacity(state)},
                                                         {"cost", 0},
                                                         {"weekly_maintenance", kernel::weekly_operations_cost(1)},
                                                         {"ledger_entry_id", nullptr}};
        }
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "交付后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"report", outcome.report}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 11：abort_work。DEC-PROJECT-001 规定的中止结算、履历与破产路径。
std::string abort_work(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("work_id") || !request.at("work_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 必须是字符串"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有 producing 项目可以中止"));
        if (state.company.week > work->deadline_week) {
            return encode(error_body("INVALID_PHASE", "已过截止：到期交付由周结算自动执行"));
        }

        auto outcome = settle_project(state, *work, "aborted", false);
        if (!outcome.ok) return encode(error_body(outcome.code, outcome.message));
        if (state.finance.balance < 0) {
            Json terminal_expired = Json::array();
            if (!state.events.pending.empty()) {
                std::string code;
                std::string message;
                if (!settle_pending_for_terminal(state, state.company.week, terminal_expired, code, message)) {
                    return encode(error_body(code.c_str(), "中止破产终局 pending 结清失败: " + message));
                }
            }
            const auto closed = close_company(state, "bankrupt");
            if (!closed.ok) return encode(error_body(closed.code, closed.message));
            outcome.report["company_end_reason"] = "bankrupt";
            outcome.report["events"] = Json{{"expired", terminal_expired}};
        }
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "中止后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"report", outcome.report}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string upgrade_facility_expansion(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        const int previous_level = state.company.facility_expansion_level;
        if (previous_level == 0) {
            return encode(error_body("INVALID_PHASE", "完成首作后可免费获得 Lv.1，之后才能付费扩建"));
        }
        if (previous_level >= kFacilityExpansionMaxLevel) {
            return encode(error_body("INVALID_PHASE", "设施扩建已达到最高等级"));
        }
        const int64_t cost = kernel::facility_expansion_upgrade_cost(previous_level);
        if (state.finance.balance < cost) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：无法支付设施扩建费用"));
        const int next_level = previous_level + 1;
        const int week = state.company.week;
        const std::string ledger_id = "w" + std::to_string(week) + ".operations.facility_expansion.lv" +
                                      std::to_string(next_level);
        state.company.facility_expansion_level = next_level;
        state.finance.entries.push_back(LedgerEntry{ledger_id, week, std::nullopt, "operations", -cost,
                                                     std::nullopt, "facility_expansion"});
        state.finance.balance -= cost;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", errors.front()));
        return encode(Json{{"state", state},
                           {"facility_expansion", Json{{"granted", false},
                                                       {"previous_level", previous_level},
                                                       {"facility_expansion_level", next_level},
                                                       {"core_staff_capacity", core_staff_capacity(state)},
                                                       {"cost", cost},
                                                       {"weekly_maintenance", kernel::weekly_operations_cost(next_level)},
                                                       {"ledger_entry_id", ledger_id}}}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// ---- M7 V1 设施命令（DEC-FACILITY-002）----
// 三条命令均沿用 upgrade_facility_expansion 的原子模式：decode→validate→守卫→改状态+账本→再validate。
std::string build_facility(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("facility_type") || !request.at("facility_type").is_string()) {
            return encode(error_body("INVALID_INPUT", "facility_type 必须是字符串"));
        }
        const std::string type = request.at("facility_type").get<std::string>();
        const int idx = facility_type_index(type);
        if (idx < 0) return encode(error_body("NOT_FOUND", "未注册的设施类型"));
        // 同类最多一座
        for (const auto& f : state.company.facilities) {
            if (f.type == type) return encode(error_body("INVALID_STATE", "同类设施每家公司最多一座"));
        }
        // 槽位 = office_tier 派生
        const int tier = clamp_int(state.company.office_tier, 0, 2);
        if (static_cast<int>(state.company.facilities.size()) >= kOfficeSlots[tier]) {
            return encode(error_body("INVALID_STATE", "设施槽位已满，先扩容办公场地"));
        }
        const std::int64_t cost = kFacilityBuildCost[idx];
        if (state.finance.balance < cost) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：无法支付设施建设费"));
        const int week = state.company.week;
        state.company.facilities.push_back(Facility{type, 1, week});
        const std::string ledger_id = "w" + std::to_string(week) + ".operations.facility_build." + type;
        state.finance.entries.push_back(LedgerEntry{ledger_id, week, std::nullopt, "operations", -cost,
                                                     std::nullopt, "facility_build"});
        state.finance.balance -= cost;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", errors.front()));
        return encode(Json{{"state", state},
                           {"facility", Json{{"type", type}, {"level", 1}, {"build_week", week},
                                             {"cost", cost}, {"weekly_maintenance", kFacilityWeeklyMaintenance[idx]},
                                             {"ledger_entry_id", ledger_id}}}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string upgrade_facility(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("facility_type") || !request.at("facility_type").is_string()) {
            return encode(error_body("INVALID_INPUT", "facility_type 必须是字符串"));
        }
        const std::string type = request.at("facility_type").get<std::string>();
        const int idx = facility_type_index(type);
        if (idx < 0) return encode(error_body("NOT_FOUND", "未注册的设施类型"));
        Facility* facility = nullptr;
        for (auto& f : state.company.facilities) if (f.type == type) { facility = &f; break; }
        if (facility == nullptr) return encode(error_body("INVALID_PHASE", "该设施尚未建设"));
        if (facility->level >= kFacilityMaxLevel) return encode(error_body("INVALID_PHASE", "设施已达最高等级"));
        const std::int64_t cost = kFacilityBuildCost[idx] * kFacilityUpgradeCostPermille / 1000;
        if (state.finance.balance < cost) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：无法支付设施升级费"));
        const int week = state.company.week;
        facility->level = kFacilityMaxLevel;
        const std::string ledger_id = "w" + std::to_string(week) + ".operations.facility_upgrade." + type;
        state.finance.entries.push_back(LedgerEntry{ledger_id, week, std::nullopt, "operations", -cost,
                                                     std::nullopt, "facility_upgrade"});
        state.finance.balance -= cost;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", errors.front()));
        return encode(Json{{"state", state},
                           {"facility", Json{{"type", type}, {"level", facility->level},
                                             {"cost", cost},
                                             {"weekly_maintenance", kFacilityWeeklyMaintenance[idx] * kFacilityUpgradeMaintenancePermille / 1000},
                                             {"ledger_entry_id", ledger_id}}}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string expand_office(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("target_tier") || !request.at("target_tier").is_number_integer()) {
            return encode(error_body("INVALID_INPUT", "target_tier 必须是整数"));
        }
        const int tier = request.at("target_tier").get<int>();
        if (tier < 1 || tier > 2) return encode(error_body("INVALID_INPUT", "target_tier 只能是 1 或 2"));
        if (tier <= state.company.office_tier) return encode(error_body("INVALID_PHASE", "目标规模不大于当前规模"));
        // 跨级直达时需要能容纳已建设施，否则不允许缩小/冲突。
        if (static_cast<int>(state.company.facilities.size()) > kOfficeSlots[tier]) {
            return encode(error_body("INVALID_STATE", "已建设施数超过目标规模的槽位"));
        }
        const std::int64_t cost = kOfficeMoveCost[tier];
        if (state.finance.balance < cost) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足：无法支付搬迁费"));
        const int week = state.company.week;
        state.company.office_tier = tier;
        const std::string ledger_id = "w" + std::to_string(week) + ".operations.office_expand.tier" + std::to_string(tier);
        state.finance.entries.push_back(LedgerEntry{ledger_id, week, std::nullopt, "operations", -cost,
                                                     std::nullopt, "office_expand"});
        state.finance.balance -= cost;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", errors.front()));
        return encode(Json{{"state", state},
                           {"office", Json{{"office_tier", tier}, {"slots", kOfficeSlots[tier]},
                                           {"cost", cost}, {"weekly_rent_delta", kOfficeRentDelta[tier]},
                                           {"ledger_entry_id", ledger_id}}}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string buy_tv_service(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("work_id") || !request.at("work_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 必须是字符串"));
        }
        Project* work = find_work(state, request.at("work_id").get<std::string>());
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->mode != "committee") return encode(error_body("MODE_NOT_ALLOWED", "承制项目不能购买电视服务"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有 producing 项目可以购买"));
        // DEC-COMM-002：已有电视台委员会成员时默认获得强力播出，不再收费。
        bool tv_member = false;
        if (work->committee_id) {
            for (const auto& committee : state.committees) {
                if (!committee.is_object() || committee.value("id", std::string{}) != *work->committee_id) continue;
                for (const auto& member : committee.at("members")) {
                    const Json* partner = find_partner(state, member.value("partner_id", std::string{}));
                    if (partner != nullptr && partner->value("type", std::string{}) == "tv") tv_member = true;
                }
            }
        }
        if (tv_member) {
            return encode(error_body("MODE_NOT_ALLOWED", "已有电视台委员会成员，默认获得播出曝光，无需购买"));
        }
        if (work->tv_service.is_object() && work->tv_service.value("purchased", false)) {
            return encode(error_body("INVALID_PHASE", "电视服务已购买"));
        }
        // 玩家只承担自身投资比例，其余成员视为共同出资；结算时不重复扣款。
        const int percent = work->investment.value("percent", 0);
        const std::int64_t paid = kTvServiceFeeTotal * percent / 100;
        if (state.finance.balance < paid) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足"));

        if (std::find(work->channels.begin(), work->channels.end(), "tv") == work->channels.end()) {
            work->channels.push_back("tv");
        }
        work->tv_service = Json{{"purchased", true},
                                {"channel", "tv"},
                                {"paid_week", state.company.week},
                                {"fee_total", kTvServiceFeeTotal},
                                {"paid", paid},
                                {"multiplier", kTvMultiplierPurchased}};
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(state.company.week) + ".tv_service." + work->id, state.company.week, work->id,
            "distribution", -paid, std::nullopt, "tv_service"});
        state.finance.balance -= paid;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "购买后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"paid", paid},
                           {"multiplier", kTvMultiplierPurchased}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string request_extension(const std::string& input) {
    try {
        constexpr std::int64_t kExtensionFee = 250000;
        constexpr int kExtensionWeeks = 4;
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("work_id") || !request.at("work_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 必须是字符串"));
        }
        Project* work = find_work(state, request.at("work_id").get<std::string>());
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->mode != "committee") return encode(error_body("MODE_NOT_ALLOWED", "承制项目不能申请延期"));
        if (work->status != "producing") return encode(error_body("INVALID_PHASE", "只有 producing 项目可以延期"));
        if (!work->extension.is_null() && work->extension.value("used", false)) {
            return encode(error_body("INVALID_PHASE", "延期已使用"));
        }
        if (state.company.week > work->deadline_week) return encode(error_body("INVALID_PHASE", "已过截止"));
        if (state.finance.balance < kExtensionFee) return encode(error_body("INSUFFICIENT_FUNDS", "现金不足"));
        work->deadline_week += kExtensionWeeks;
        work->extension = Json{{"used", true}, {"weeks", kExtensionWeeks},
                               {"fee", kExtensionFee}, {"week", state.company.week}};
        for (auto& member : state.staff) {
            if (member.employment != "temporary" || !member.temporary_contract.is_object()) continue;
            if (member.temporary_contract.value("work_id", std::string{}) == work->id) {
                member.temporary_contract["end_week"] = work->deadline_week;
            }
        }
        state.finance.entries.push_back(LedgerEntry{
            "w" + std::to_string(state.company.week) + ".extension." + work->id, state.company.week, work->id,
            "production", -kExtensionFee, std::nullopt, "extension"});
        state.finance.balance -= kExtensionFee;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "延期后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"deadline_week", work->deadline_week}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string initialize_game(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        const Json& seed = request.at("seed");
        const bool valid_seed = seed.is_number_unsigned()
            ? seed.get<std::uint64_t>() <= std::numeric_limits<std::uint32_t>::max()
            : (seed.is_number_integer() && seed.get<std::int64_t>() >= 0 &&
               seed.get<std::int64_t>() <= std::numeric_limits<std::uint32_t>::max());
        if (!valid_seed) return encode(error_body("INVALID_INPUT", "seed 必须是 0–4294967295 的整数"));
        return initialize(input);
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string set_work_plan(const std::string& input) { return set_plan(input); }

namespace {

// Event 只编排目标与事务；Staff/Project 效果分别通过领域 owner helper 提交。
bool apply_event_effects(GameState& state, Project& work, const std::vector<EffectView>& effects, int week,
                         const std::string& event_id, const std::string& source_partner_id,
                         const std::string& scope) {
    // 裁决三：员工类效果按卡片作用范围选人，取消「项目无人即回落全体核心」的旧行为——
    // 那既不是 project 也不是 company 语义。project 无在册员工时效果零命中；
    // company 作用于公司名册全员（含未分配与在任临时员工）。
    std::vector<Staff*> targets;
    for (auto& member : state.staff) {
        if (scope == "company") {
            targets.push_back(&member);
            continue;
        }
        if (member.assignment_work_id && *member.assignment_work_id == work.id) targets.push_back(&member);
    }
    const Staff* effect_supervisor =
        work.supervisor_staff_id ? find_staff(state, *work.supervisor_staff_id) : nullptr;
    const std::int64_t supervisor_milli =
        effect_supervisor != nullptr ? static_cast<std::int64_t>(kernel::supervisor_ability_centi(*effect_supervisor)) * 10 : 0;
    for (std::size_t index = 0; index < effects.size(); ++index) {
        const auto& effect = effects[index];
        if (effect.target == "quality" || effect.target == "work_done") {
            if (!kernel::apply_project_effect(work, effect.target,
                                              effect.scope == "stage" ? effect.stage : std::string{}, effect.value,
                                              supervisor_milli)) {
                return false;
            }
            continue;
        }
        if (effect.target == "fatigue" || effect.target == "morale") {
            for (Staff* member : targets) {
                if (!kernel::apply_staff_effect(*member, effect.target, effect.value)) return false;
            }
            continue;
        }
        if (effect.target == "relationship") {
            if (source_partner_id.empty()) return false;
            auto partner = std::find_if(state.partners.begin(), state.partners.end(), [&](const Json& entry) {
                return entry.is_object() && entry.value("id", std::string{}) == source_partner_id;
            });
            if (partner == state.partners.end()) return false;
            (*partner)["relationship"] = std::clamp(partner->value("relationship", 50) + effect.value, 0, 100);
            continue;
        }
        if (effect.target == "funds" && effect.value < 0) {
            // 强制支出不得超过现有现金：事件不能绕过破产判定。
            const std::int64_t funds = state.finance.balance;
            const std::int64_t amount = std::min<std::int64_t>(funds, -effect.value);
            if (amount > 0) {
                // 带效果序号：同一选项同时带 cost 与 funds 效果时两条流水 id 不得相同（INV-02）。
                state.finance.entries.push_back(LedgerEntry{
                    "w" + std::to_string(week) + ".event." + event_id + "." + work.id + ".e" + std::to_string(index),
                    week, work.id, "events", -amount, std::nullopt, event_id});
                state.finance.balance -= amount;
            }
        }
    }
    return true;
}

}  // namespace

// M0 §14.1：查看是独立原子动作。只把目标事件标记为 viewed=true，
// 不应用选项、不扣款、不移除 pending；已查看再调用按幂等成功处理。
std::string view_event(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (!request.contains("work_id") || !request.at("work_id").is_string() ||
            !request.contains("event_id") || !request.at("event_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 与 event_id 必须是字符串"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        const std::string event_id = request.at("event_id").get<std::string>();
        PendingEvent* target = nullptr;
        for (auto& pending : state.events.pending) {
            if (pending.work_id == work_id && pending.event_id == event_id) {
                target = &pending;
                break;
            }
        }
        if (target == nullptr) return encode(error_body("NOT_FOUND", "待处理事件不存在"));
        if (target->viewed) {
            return encode(Json{{"state", state}, {"viewed", true}, {"already_viewed", true}});
        }
        target->viewed = true;
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "查看后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"viewed", true}, {"already_viewed", false}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string resolve_event(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        // M0 命令 18（PR #94 冻结）：work_id / event_id / option_id 全部必填。
        if (!request.contains("work_id") || !request.at("work_id").is_string() ||
            !request.contains("event_id") || !request.at("event_id").is_string() ||
            !request.contains("option_id") || !request.at("option_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id、event_id 与 option_id 必须是字符串"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        const std::string event_id = request.at("event_id").get<std::string>();
        const std::string option_id = request.at("option_id").get<std::string>();
        if (work_id.empty()) return encode(error_body("INVALID_INPUT", "work_id 不能为空"));


        // 只读 pending 里的冻结快照，不回查可能已变化的内容目录。
        const auto resolution = event::inspect(state, work_id, event_id, option_id);
        // inspect 的 code 先于指针判空：extension / 无载荷 outsource 会带着
        // MODE_NOT_ALLOWED 返回非空 pending/option（#122 冻结规则），不能被
        // 静默放行为普通结算。
        if (!resolution.code.empty()) return encode(error_body(resolution.code.c_str(), resolution.message));
        if (resolution.pending == nullptr || resolution.option == nullptr) {
            return encode(error_body(resolution.code.c_str(), resolution.message));
        }

        std::size_t index = state.events.pending.size();
        for (std::size_t i = 0; i < state.events.pending.size(); ++i) {
            const auto& pending = state.events.pending[i];
            if (pending.event_id == event_id && pending.work_id == work_id) {
                index = i;
                break;
            }
        }
        if (index >= state.events.pending.size()) return encode(error_body("NOT_FOUND", "待处理事件不存在"));
        const std::string owner_id = resolution.pending->work_id;
        Project* work = find_work(state, owner_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "事件归属项目不存在"));
        const std::string message = resolution.pending->name.empty() ? event_id : resolution.pending->name;

        const int week = state.company.week;
        Json vendor_receipt = Json(nullptr);
        if (resolution.option->vendor_request.has_value()) {
            // #122：Event 固定 emergency，共用 Vendor 内部签约；失败时不移除 pending、不改状态。
            const auto& request = *resolution.option->vendor_request;
            Json signing_result = sign_outsource_internal(state, owner_id, request.item_id, request.supplier_id,
                                                  static_cast<std::int64_t>(request.work_total), "emergency");
            if (signing_result.contains("error")) return encode(signing_result);
            vendor_receipt = std::move(signing_result);
        } else if (!apply_event_option(state, *resolution.pending, *resolution.option, week, false)) {
            return encode(error_body("INVALID_STATE", "事件效果无法通过领域规则提交"));
        }
        state.events.pending.erase(state.events.pending.begin() + static_cast<std::ptrdiff_t>(index));

        const auto post_errors = validate(state);
        if (!post_errors.empty()) return encode(error_body("INTERNAL_ERROR", "处理后状态非法: " + post_errors.front()));
        Json receipt = Json{{"state", state}, {"message", "已处理「" + message + "」"}};
        if (!vendor_receipt.is_null()) receipt["vendor"] = std::move(vendor_receipt);
        return encode(receipt);
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string event_catalog_info(const std::string&) {
    return encode(event::builtin_catalog_report());
}

std::string validate_event_catalog(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        const std::string source = request.value("source", std::string("inline"));
        if (!request.contains("catalog")) return encode(error_body("INVALID_INPUT", "缺少 catalog"));
        return encode(event::catalog_report(request.at("catalog").dump(), source));
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string hash_state(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        const GameState state = decode_state(request);
        return encode(Json{{"hash", state_hash(state)}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

std::string commercial_records(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        if (!request.is_object() || request.size() != 1) {
            return encode(error_body("INVALID_INPUT", "commercial_records 只接受 state 参数"));
        }
        const GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        Json result;
        if (!build_commercial_records(state, result)) {
            return encode(error_body("INVALID_STATE", "商业记录累计值溢出"));
        }
        return encode(result);
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}
// 员工自动流转的用户可读原因：只解释核心分派结果，不新增规则。
// 判定顺序与 DEC-STAFF-013 的流转优先级一致：人工指派 → 继续本职 → 跨集同岗 → 同阶段补位 → 下游协力 → 回补上游。
const char* flow_reason(const Staff& member, const Project& work, const WorkItem& item, const std::string& stage_key,
                        bool locked) {
    if (locked) return "人工指派";
    if (!member.last_participation.has_value()) return "首次投入";
    const Participation& last = *member.last_participation;
    if (last.work_id != work.id) return "转入本项目";
    if (last.item_id == item.id) return "继续本职";
    const WorkItem* previous = find_item(work, last.item_id);
    if (previous == nullptr) return "补位";
    const int previous_order = stage_index(stage_key_of(work, previous->id));
    const int current_order = stage_index(stage_key);
    if (previous_order == current_order) {
        return previous->key == item.key ? "跨集同岗" : "同阶段补位";
    }
    return current_order > previous_order ? "下游协力" : "回补上游";
}

// §10.3 打磨只读预估：与周结算共用 kernel::apply_polish 的公式（在副本上跑），不写状态。
// 不合格（eligibility=0）时返回 null，前端据此不显示预估行。
Json polish_preview_json(const WorkItem& item, const Staff& staff, int points, std::int64_t supervisor_milli,
                         const kernel::FacilityEffects& fx = {}) {
    const int eligibility = kernel::polish_eligibility_permille(item, staff);
    if (eligibility <= 0) return Json();
    const auto preview = kernel::preview_polish(item, staff, points, eligibility, supervisor_milli, fx);
    return Json{{"eligibility_permille", eligibility},
                {"points", preview.points},
                {"recovery_milli", preview.recovery_milli},
                {"uplift_milli", preview.uplift_milli},
                {"recovered", preview.recovered}};
}

std::string preview_next_week(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        if (!request.is_object() || request.size() != 1) {
            return encode(error_body("INVALID_INPUT", "preview_next_week 只接受 state 参数"));
        }
        const GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        // 预览与实结用同一份设施效果派生，保证玩家看到的分派/打磨预测与实际结算一致。
        const kernel::FacilityEffects fx = compute_facility_effects(state);
        Json works = Json::array();
        std::set<std::string> staffed_work_ids;
        std::set<std::string> productive_staff;
        std::set<std::string> overtime_productive_staff;
        for (const auto& work : state.works) {
            if (work.status != "producing") continue;
            std::vector<const Staff*> assigned;
            bool supervisor_switch = false;
            for (const auto& member : state.staff) {
                if (!member.assignment_work_id || *member.assignment_work_id != work.id) continue;
                if (member.forced_rest_weeks > 0) continue;   // INV-28：休养期无产能
                assigned.push_back(&member);
                const bool appointed = work.supervisor_staff_id.has_value() && *work.supervisor_staff_id == member.id;
                if (kernel::supervisor_switched(member, work.id, appointed)) supervisor_switch = true;
            }
            if (!assigned.empty()) staffed_work_ids.insert(work.id);
            // 与周结算阶段 5 同一套口径：团队协作系数 × 加班加成；无人投入时不给产能。
            int team_permille = kernel::team_capacity_permille(supervisor_switch);
            if (work.plan.overtime) {
                team_permille = team_permille * (1000 + kOvertimeBoostPermille) / 1000;
                const bool has_burst = std::any_of(assigned.begin(), assigned.end(), [](const Staff* m) {
                    return m != nullptr && m->talent_type == "burst_drain";
                });
                if (has_burst) team_permille = team_permille * 1050 / 1000;
            }
            const bool has_team_smooth = std::any_of(assigned.begin(), assigned.end(), [](const Staff* m) {
                return m != nullptr && m->talent_type == "team_smooth";
            });
            const int team_synergy = kernel::synergy_with_team_smooth(
                veteran_pairs_for(state, assigned, work.supervisor_staff_id), has_team_smooth);
            const int handover_loss = kernel::handover_loss_permille(team_synergy);
            std::map<std::string, int> predicted_gain;
            std::map<std::string, int> simulated_remaining;
            std::map<std::string, const kernel::ItemCandidate*> candidates;
            const Staff* preview_supervisor = nullptr;
            if (work.supervisor_staff_id) {
                for (const auto& entry : state.staff) {
                    if (entry.id == *work.supervisor_staff_id) preview_supervisor = &entry;
                }
            }
            const std::int64_t preview_supervisor_milli =
                preview_supervisor != nullptr
                    ? static_cast<std::int64_t>(kernel::supervisor_ability_centi(*preview_supervisor)) * 10
                    : 0;
            const auto ordered_candidates = kernel::order_candidates(work);
            for (const auto& candidate : ordered_candidates) candidates[candidate.item_id] = &candidate;
            // 指派锁只在被指派的项上标记，被指派员工溢出的其余产能仍按自动流转原因显示。
            std::map<std::string, std::string> locked_items;
            for (const auto& lock : work.plan.item_locks) locked_items[lock.staff_id] = lock.item_id;
            Json lines = Json::array();
            if (!assigned.empty()) {
                for (const auto& assignment : kernel::allocate(work, assigned, team_permille, fx)) {
                    const Staff* member = nullptr;
                    for (const auto& entry : state.staff) {
                        if (entry.id == assignment.staff_id) member = &entry;
                    }
                    const WorkItem* item = find_item(work, assignment.item_id);
                    if (member == nullptr || item == nullptr) continue;
                    const auto candidate = candidates.find(assignment.item_id);
                    const bool target_hit = candidate != candidates.end() && candidate->second->target_hit;
                    const bool delivered = candidate != candidates.end() && candidate->second->delivered;
                    int episode_index = 0;
                    for (const auto& episode : work.episodes) {
                        if (episode.id == assignment.episode_id) episode_index = episode.index;
                    }
                    // 预计产出与结算 apply_production 同口径：接手磨合扣减 + 剩余量封顶。
                    // 不写入状态；已签合同下周的随机交付（延误/返工）不计入，因此缺口可能偏保守。
                    const bool appointed = work.supervisor_staff_id && *work.supervisor_staff_id == member->id;
                    const bool prior_contributed =
                        std::find(item->contributors.begin(), item->contributors.end(), member->id) != item->contributors.end();
                    const bool hands_over =
                        kernel::hands_over_item(item->work_done, item->work_total, prior_contributed, *member, appointed);
                    int effective = assignment.points;
                    if (hands_over) effective = assignment.points * (1000 - handover_loss) / 1000;
                    const auto remaining_it = simulated_remaining.find(item->id);
                    const int remaining_now =
                        remaining_it == simulated_remaining.end() ? item->remaining() : remaining_it->second;
                    // §10.3 打磨行不改变 0–100% 完成度，因此不参与预计产出与外包缺口，只做只读预估。
                    const int gain = assignment.polish
                                         ? 0
                                         : std::min(std::max(effective, 0), std::max(remaining_now, 0));
                    predicted_gain[item->id] += gain;
                    simulated_remaining[item->id] = remaining_now - gain;
                    const auto locked_it = locked_items.find(member->id);
                    const bool locked = locked_it != locked_items.end() && locked_it->second == assignment.item_id;
                    if (assignment.points > 0) {
                        productive_staff.insert(member->id);
                        if (work.plan.overtime) overtime_productive_staff.insert(member->id);
                    }
                    lines.push_back(Json{{"staff_id", member->id},
                                         {"staff_name", member->name},
                                         {"item_id", assignment.item_id},
                                         {"item_key", item->key},
                                         {"episode_id", assignment.episode_id},
                                         {"episode_index", episode_index},
                                         {"stage", assignment.stage_key},
                                         {"ability", assignment.ability},
                                         {"points", assignment.points},
                                         {"locked", locked},
                                         {"polish", assignment.polish},
                                         {"polish_preview", assignment.polish ? polish_preview_json(*item, *member, assignment.points, preview_supervisor_milli, fx) : Json()},
                                         {"reason", assignment.polish ? "专项打磨"
                                                                       : flow_reason(*member, work, *item, assignment.stage_key, locked)},
                                         {"priority", target_hit ? "定向目标" : delivered ? "阶段推进" : "未达门槛"}});
                }
            }
            // 外包/产能缺口：复用周结算阶段 5 后置的同一套缺口口径，只把「本周已产出」换成预计社内投入。
            // 未启用策略或无人投入时核心不会自动外购，items 留空并在界面给出说明，不伪造缺口。
            const int remaining_weeks = std::max(0, work.deadline_week - (state.company.week + 1));
            Json outsourcing_items = Json::array();
            std::int64_t gap_total = 0;
            if (work.plan.outsourcing != "none" && !assigned.empty() && remaining_weeks > 0) {
                const std::int64_t factor = work.plan.outsourcing == "aggressive" ? 2 : 1;
                const auto needs = compute_outsourcing_needs(
                    state, work, remaining_weeks, factor, [&](const WorkItem& item) -> std::int64_t {
                        const auto found = predicted_gain.find(item.id);
                        return found == predicted_gain.end() ? 0 : found->second;
                    });
                for (const auto& need : needs) {
                    const WorkItem* item = find_item(work, need.item_id);
                    if (item == nullptr) continue;
                    const std::string episode_id = episode_id_of(work, need.item_id).value_or("");
                    int episode_index = 0;
                    for (const auto& episode : work.episodes) {
                        if (episode.id == episode_id) episode_index = episode.index;
                    }
                    const std::int64_t pace = (need.remaining + remaining_weeks - 1) / remaining_weeks;
                    outsourcing_items.push_back(Json{{"item_id", need.item_id},
                                                     {"item_key", item->key},
                                                     {"episode_id", episode_id},
                                                     {"episode_index", episode_index},
                                                     {"stage", stage_key_of(work, need.item_id)},
                                                     {"ability", need.ability},
                                                     {"remaining", need.remaining},
                                                     {"inhouse_points", need.produced},
                                                     {"committed_per_week", need.committed},
                                                     {"demand_per_week", pace * factor},
                                                     {"gap", need.want}});
                    gap_total += need.want;
                }
            }
            Json lock_lines = Json::array();
            for (const auto& lock : work.plan.item_locks) {
                const WorkItem* locked_item = find_item(work, lock.item_id);
                lock_lines.push_back(Json{{"staff_id", lock.staff_id},
                                          {"item_id", lock.item_id},
                                          {"item_key", locked_item ? locked_item->key : ""}});
            }
            // §11.1 第 3 档 / §11.3：本周分派后仍无可投入产能的核心员工，界面标「可申请撤回」。
            // 开启打磨且他还能接到已完结工作项时，会先以「专项打磨」出现在 assignments 里，不进这份名单。
            std::set<std::string> planned_staff;
            for (const auto& line : lines) planned_staff.insert(line.at("staff_id").get<std::string>());
            Json releasable = Json::array();
            for (const Staff* member : assigned) {
                if (member->employment != "core" || member->release_after_week || planned_staff.count(member->id) > 0) {
                    continue;
                }
                if (work.supervisor_staff_id && *work.supervisor_staff_id == member->id) continue;  // 在任监督需先交接
                releasable.push_back(Json{{"staff_id", member->id},
                                          {"staff_name", member->name},
                                          {"reason", "本职已完结，可申请撤回"}});
            }
            std::sort(releasable.begin(), releasable.end(), [](const Json& a, const Json& b) {
                return a.at("staff_id").get<std::string>() < b.at("staff_id").get<std::string>();
            });
            works.push_back(Json{{"work_id", work.id},
                                 {"title", work.offer.is_object() ? work.offer.value("name", work.id) : work.id},
                                 {"overtime", work.plan.overtime},
                                 {"auto_flow", work.plan.auto_flow},
                                 {"polish", work.plan.polish},
                                 {"item_locks", lock_lines},
                                 {"releasable", releasable},
                                 {"supervisor_switch", supervisor_switch},
                                 {"team_capacity_permille", team_permille},
                                 {"synergy_permille", team_synergy},
                                 {"outsourcing", Json{{"strategy", work.plan.outsourcing},
                                                      {"remaining_weeks", remaining_weeks},
                                                      {"staffed", !assigned.empty()},
                                                      {"gap_total", gap_total},
                                                      {"items", outsourcing_items}}},
                                 {"assignments", lines}});
        }
        // #170 D-2 现金续航：只回答「够不够、大概能撑多久、压力主要来自哪」。
        // 金额复用 compute_rigid_weekly_costs——与周结算阶段 2 的破产预检同一份口径，界面不再算第二遍。
        // 按裁决不输出逐项预测与推导过程：可支撑周数只给粗档，压力来源只给占比档位。
        const RigidWeeklyCosts rigid = compute_rigid_weekly_costs(state, staffed_work_ids);
        const std::int64_t due_next_week = rigid.total();
        const std::int64_t shortfall =
            state.finance.balance < due_next_week ? due_next_week - state.finance.balance : 0;
        std::string runway_band;
        if (due_next_week <= 0) {
            runway_band = "no_burn";  // 下周没有刚性承诺
        } else {
            const std::int64_t whole_weeks = state.finance.balance / due_next_week;
            runway_band = whole_weeks < 1 ? "under_one" : whole_weeks <= 3 ? "one_to_three"
                        : whole_weeks <= 8 ? "three_to_eight" : "over_eight";
        }
        struct RigidLine {
            const char* category;
            std::int64_t amount;
        };
        std::vector<RigidLine> drivers;
        auto add_driver = [&drivers](const char* category, std::int64_t amount) {
            if (amount > 0) drivers.push_back(RigidLine{category, amount});
        };
        add_driver("salary", rigid.salary);
        add_driver("temporary", rigid.temporary);
        add_driver("operations", rigid.operations);
        add_driver("production", rigid.production);
        add_driver("overtime", rigid.overtime);
        add_driver("polish", rigid.polish);
        std::sort(drivers.begin(), drivers.end(), [](const RigidLine& a, const RigidLine& b) {
            if (a.amount != b.amount) return a.amount > b.amount;
            return std::string(a.category) < std::string(b.category);   // 同额按桶名，保证可复现
        });
        Json driver_lines = Json::array();
        for (const auto& line : drivers) {
            const std::int64_t share = line.amount * 1000 / due_next_week;
            if (share < 200) continue;  // 占比过小的不列为「主要压力来源」，避免变成逐项清单
            driver_lines.push_back(Json{{"category", std::string(line.category)},
                                         {"share", share >= 500 ? "dominant" : "notable"}});
            if (driver_lines.size() >= 3) break;
        }
        const Json cash = Json{{"balance", state.finance.balance},
                               {"due_next_week", due_next_week},
                               {"sufficient", shortfall == 0},
                               {"shortfall", shortfall},
                               {"runway_band", runway_band},
                               {"drivers", driver_lines}};
        // M0 §14：只读预演必须给出预计疲劳变化区间。结算口径是确定性的，
        // min=max 表示没有随机波动；只投影变化，不剧透未触发事件。
        std::vector<const Staff*> preview_staff;
        for (const auto& member : state.staff) preview_staff.push_back(&member);
        std::sort(preview_staff.begin(), preview_staff.end(),
                  [](const Staff* a, const Staff* b) { return a->id < b->id; });
        Json staff_fatigue = Json::array();
        for (const Staff* member : preview_staff) {
            const bool resting = member->forced_rest_weeks > 0;
            const bool producing = productive_staff.count(member->id) > 0;
            int delta = -kFatigueRestLoss;
            std::string status = "idle";
            if (resting) {
                delta = -kForcedRestFatigueLoss;
                status = "forced_rest";
            } else if (producing) {
                delta = kFatigueWorkGain +
                        (overtime_productive_staff.count(member->id) > 0 ? kOvertimeFatigueGain : 0);
                status = "work";
            }
            const int after = clamp_int(member->fatigue + delta, 0, 100);
            // C-63：与 Runtime 同口径——只看周末最终疲劳值，不再按加班周过滤。
            const int rest_next = resting ? std::max(0, member->forced_rest_weeks - 1)
                                          : forced_rest_weeks_for_fatigue(after);
            staff_fatigue.push_back(Json{{"staff_id", member->id},
                                         {"staff_name", member->name},
                                         {"fatigue", member->fatigue},
                                         {"fatigue_delta_min", delta},
                                         {"fatigue_delta_max", delta},
                                         {"fatigue_after_min", after},
                                         {"fatigue_after_max", after},
                                         {"status", status},
                                         {"forced_rest_weeks", member->forced_rest_weeks},
                                         {"forced_rest_weeks_next", rest_next}});
        }
        return encode(Json{{"week", state.company.week},
                           {"next_week", state.company.week + 1},
                           {"basis", "按当前进度预演，实际以周结算为准"},
                           {"cash", cash},
                           {"staff_fatigue", staff_fatigue},
                           {"works", works}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}
std::string validate_state(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        const GameState state = decode_state(request);
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"valid", true}});
    } catch (const Json::exception& error) {
        return encode(error_body("INVALID_INPUT", error.what()));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 20：主动结束。锁 closing，未交付项目转 delivering，由 finalize_delivery 逐个结清。
std::string end_company(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "running") {
            return encode(error_body("COMPANY_ENDED", "公司已结束或正在关闭"));
        }
        // 关闭会把在制项目转 delivering，pending 事件将失去归属；必须先逐条处理。
        if (!state.events.pending.empty()) {
            return encode(error_body("INVALID_PHASE", "仍有待处理事件，处理完才能结束公司"));
        }
        Json closing_projects = Json::array();
        for (const auto& work : state.works) closing_projects.push_back(work.id);

        const auto closing = close_company(state, "voluntary");
        if (!closing.ok) return encode(error_body(closing.code, closing.message));

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "关闭后状态非法: " + errors.front()));
        return encode(Json{{"state", state},
                           {"report", Json{{"status", state.company.status},
                                           {"end_reason", state.company.end_reason.value_or("voluntary")},
                                           {"closing_projects", closing_projects}}}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 21：关闭路径结算。公司 closing 时逐个结清 delivering 项目；
// 最后一个项目结清后公司转 ended，供 finalize_company 生成结局。
std::string finalize_delivery(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status == "ended") return encode(error_body("COMPANY_ENDED", "公司已结束"));
        if (state.company.status != "closing") {
            return encode(error_body("INVALID_PHASE", "只有 closing 状态可以调用 finalize_delivery"));
        }
        if (!request.contains("work_id") || !request.at("work_id").is_string()) {
            return encode(error_body("INVALID_INPUT", "work_id 必须是字符串"));
        }
        const std::string work_id = request.at("work_id").get<std::string>();
        Project* work = find_work(state, work_id);
        if (work == nullptr) return encode(error_body("NOT_FOUND", "项目不存在"));
        if (work->status != "delivering") {
            return encode(error_body("INVALID_PHASE", "只有 delivering 项目可以在关闭后结清"));
        }
        const std::string reason =
            work->delivery.is_object() ? work->delivery.value("reason", std::string("company_closed")) : std::string("company_closed");
        // 关闭路径的“强制”与否只看门槛是否达成：已完成的作品仍按正常交付计价，
        // 只有未达门槛才吃强制交付的商业折扣与扣罚。
        const bool forced = !work->deliverable();
        // #120 + DEC-FINANCE-002：破产 / 第 520 周这类强制终局允许扣罚按可支付现金封顶；
        // 主动关闭（voluntary）保持原口径，仍以“无法非负结清即原子拒绝”防止用关闭逃避扣罚。
        const bool cash_capped =
            reason == "company_closed" &&
            (state.company.end_reason == "bankrupt" || state.company.end_reason == "time_limit");

        const auto outcome = settle_project(state, *work, reason, forced, cash_capped);
        if (!outcome.ok) return encode(error_body(outcome.code, outcome.message));

        if (state.works.empty()) state.company.status = "ended";
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "结清后状态非法: " + errors.front()));
        return encode(Json{{"state", state},
                           {"report", outcome.report},
                           {"company_status", state.company.status}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

// M0 命令 22：生成公司结局，只执行一次。归档到 archive.company_result。
std::string finalize_company(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (state.company.status != "ended") {
            return encode(error_body("INVALID_PHASE", "公司尚未结束"));
        }
        if (!state.works.empty()) {
            return encode(error_body("INVALID_PHASE", "仍有未结清项目"));
        }
        if (!state.archive.is_object()) return encode(error_body("INVALID_STATE", "archive 必须是对象"));
        if (state.archive.contains("company_result") && !state.archive.at("company_result").is_null()) {
            return encode(error_body("INVALID_PHASE", "公司结局已生成"));
        }

        Json result;
        if (!build_company_result(state, result)) {
            return encode(error_body("INVALID_STATE", "公司结局累计值溢出"));
        }
        state.archive["company_result"] = result;

        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INTERNAL_ERROR", "结局生成后状态非法: " + errors.front()));
        return encode(Json{{"state", state}, {"result", result}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}

}  // namespace apc::v4

// Exported command implementation kept outside the large runtime action block.
namespace apc::v4 {
std::string change_staff_profession(const std::string& input) {
    try {
        const Json request = Json::parse(input);
        GameState state = decode_state(request);
        const auto input_errors = validate(state);
        if (!input_errors.empty()) return encode(error_body("INVALID_STATE", input_errors.front()));
        if (!request.contains("staff_id") || !request.at("staff_id").is_string() ||
            !request.contains("profession") || !request.at("profession").is_string()) {
            return encode(error_body("INVALID_INPUT", "staff_id 与 profession 必须是字符串"));
        }
        const std::string staff_id = request.at("staff_id").get<std::string>();
        const std::string profession = request.at("profession").get<std::string>();
        if (profession != "监督") {
            return encode(error_body("INVALID_INPUT", "当前员工系统只开放转职为监督"));
        }
        if (state.company.status != "running") {
            return encode(error_body("INVALID_PHASE", "只有经营中的公司可以转职"));
        }
        Staff* member = find_staff(state, staff_id);
        if (member == nullptr) return encode(error_body("NOT_FOUND", "员工不存在"));
        if (member->employment != "core") {
            return encode(error_body("INVALID_PHASE", "临时员工不得转职为监督"));
        }
        if (member->role == "演出") {
            return encode(error_body("INVALID_PHASE", "演出职业保留短篇/OVA 特别监督通道，无需转职"));
        }
        if (!one_of_text(member->role, {"作画", "脚本", "摄影", "音乐", "声优", "美术"})) {
            return encode(error_body("INVALID_PHASE", "只有作画、脚本、摄影、音乐、声优、美术六个职业可以转职为监督"));
        }
        const int score = kernel::composite_s_centi(*member);
        const int threshold = kernel::supervisor_transfer_threshold_centi();
        if (score < threshold) {
            return encode(error_body("GATE_UNMET", "综合 S 未达到监督转职门槛（当前 S=" +
                std::to_string(score / 100) + "，要求 S≥" + std::to_string(threshold / 100) + "）"));
        }

        // 转职只改变职业身份；七维能力、经验、潜力、薪资与项目归属均保持不变。
        member->role = "监督";
        const auto errors = validate(state);
        if (!errors.empty()) return encode(error_body("INVALID_STATE", errors.front()));
        return encode(Json{{"state", state}, {"staff_id", staff_id}, {"profession", profession},
                           {"supervisor_s_centi", score}});
    } catch (const Json::exception&) {
        return encode(error_body("INVALID_INPUT", "JSON 或字段类型无效"));
    } catch (...) {
        return encode(error_body("INTERNAL_ERROR", "内部错误"));
    }
}
}  // namespace apc::v4

