#include "apc/v4/model.hpp"

#include <algorithm>
#include <limits>
#include <set>

namespace apc::v4 {

const std::array<const char*, kAbilityCount> kAbilities{"planning", "direction", "original_art", "animation", "photography", "sound", "coordination"};
const std::array<const char*, kDimensionCount> kDimensions{"story", "direction", "drawing", "animation", "art", "sound"};
const std::array<const char*, kStageCount> kStages{"content_design", "storyboard_key_animation", "animation", "art_visual", "photography_editing", "sound_delivery"};

namespace {
template <std::size_t N>
int index_of(const std::array<const char*, N>& names, const std::string& value) {
    for (std::size_t i = 0; i < N; ++i) {
        if (value == names[i]) return static_cast<int>(i);
    }
    return -1;
}

Json dims_to_json(const std::array<int, kDimensionCount>& dims) {
    Json out = Json::object();
    for (int i = 0; i < kDimensionCount; ++i) out[kDimensions[i]] = dims[i];
    return out;
}

std::array<int, kDimensionCount> dims_from_json(const Json& value, int fallback = 0) {
    std::array<int, kDimensionCount> dims{};
    dims.fill(fallback);
    if (!value.is_object()) return dims;
    for (int i = 0; i < kDimensionCount; ++i) {
        if (value.contains(kDimensions[i]) && value.at(kDimensions[i]).is_number_integer()) {
            dims[i] = value.at(kDimensions[i]).get<int>();
        }
    }
    return dims;
}

Json abilities_to_json(const std::array<int, kAbilityCount>& values) {
    Json out = Json::object();
    for (int i = 0; i < kAbilityCount; ++i) out[kAbilities[i]] = values[i];
    return out;
}

// 旧六维只允许作为完整历史结构进入兼容读取；新状态只允许完整七维结构。
// 拒绝混合、缺失或未知字段，避免 from_json 静默把损坏数据补成 0。
constexpr std::array<const char*, 6> kLegacyAbilities{
    "planning", "direction", "drawing", "animation", "management", "postproduction"
};

bool has_exact_ability_shape(const Json& value, bool legacy) {
    if (!value.is_object()) return false;
    if (legacy) {
        if (value.size() != kLegacyAbilities.size()) return false;
        for (const char* key : kLegacyAbilities) if (!value.contains(key)) return false;
        return true;
    }
    if (value.size() != kAbilities.size()) return false;
    for (const char* key : kAbilities) if (!value.contains(key)) return false;
    return true;
}

const char* legacy_key_for(const char* ability) {
    const std::string key{ability};
    if (key == "original_art") return "drawing";
    if (key == "coordination") return "management";
    if (key == "photography" || key == "sound") return "postproduction";
    return nullptr;
}

const Json& ability_value_from_json(const Json& value, const char* ability, bool legacy) {
    if (legacy) {
        const char* old_key = legacy_key_for(ability);
        return value.at(old_key == nullptr ? ability : old_key);
    }
    return value.at(ability);
}

std::array<int, kAbilityCount> abilities_from_json(const Json& value) {
    if (!has_exact_ability_shape(value, true) && !has_exact_ability_shape(value, false)) {
        throw Json::type_error::create(302, "v4 员工能力必须是完整旧六维或新七维对象", nullptr);
    }
    const bool legacy = has_exact_ability_shape(value, true);
    std::array<int, kAbilityCount> values{};
    for (int i = 0; i < kAbilityCount; ++i) {
        const auto& number = ability_value_from_json(value, kAbilities[static_cast<std::size_t>(i)], legacy);
        if (!number.is_number_integer()) {
            throw Json::type_error::create(302, "v4 员工能力值必须是整数", nullptr);
        }
        if (number.is_number_unsigned()) {
            if (number.get<std::uint64_t>() > static_cast<std::uint64_t>(std::numeric_limits<int>::max())) {
                throw Json::out_of_range::create(302, "v4 能力数值超出 int 范围", nullptr);
            }
        } else if (number.get<std::int64_t>() < std::numeric_limits<int>::min() ||
                   number.get<std::int64_t>() > std::numeric_limits<int>::max()) {
            throw Json::out_of_range::create(302, "v4 能力数值超出 int 范围", nullptr);
        }
        values[static_cast<std::size_t>(i)] = number.get<int>();
    }
    return values;
}

Json bools_to_json(const std::array<bool, kAbilityCount>& values) {
    Json out = Json::object();
    for (int i = 0; i < kAbilityCount; ++i) out[kAbilities[i]] = values[i];
    return out;
}

std::array<bool, kAbilityCount> bools_from_json(const Json& value) {
    if (!has_exact_ability_shape(value, true) && !has_exact_ability_shape(value, false)) {
        throw Json::type_error::create(302, "v4 revealed_potential 必须是完整旧六维或新七维对象", nullptr);
    }
    const bool legacy = has_exact_ability_shape(value, true);
    std::array<bool, kAbilityCount> values{};
    for (int i = 0; i < kAbilityCount; ++i) {
        const auto& flag = ability_value_from_json(value, kAbilities[static_cast<std::size_t>(i)], legacy);
        if (!flag.is_boolean()) {
            throw Json::type_error::create(302, "v4 revealed_potential 值必须为布尔值", nullptr);
        }
        values[static_cast<std::size_t>(i)] = flag.get<bool>();
    }
    return values;
}

std::vector<std::string> strings_from_json(const Json& value) {
    std::vector<std::string> out;
    if (!value.is_array()) return out;
    for (const auto& item : value) {
        if (item.is_string()) out.push_back(item.get<std::string>());
    }
    return out;
}

void migrate_archive_staff_member(Json& member) {
    if (!member.is_object()) return;
    if (member.contains("abilities") && member.at("abilities").is_object()) {
        member["abilities"] = abilities_to_json(abilities_from_json(member.at("abilities")));
    }
    if (member.contains("experience") && member.at("experience").is_object()) {
        member["experience"] = abilities_to_json(abilities_from_json(member.at("experience")));
    }
    if (member.contains("revealed_potential") && member.at("revealed_potential").is_object()) {
        member["revealed_potential"] = bools_to_json(bools_from_json(member.at("revealed_potential")));
    }
    if (member.contains("maxed_dimensions") && member.at("maxed_dimensions").is_array()) {
        Json migrated = Json::array();
        for (const auto& raw : member.at("maxed_dimensions")) {
            if (!raw.is_string()) {
                migrated.push_back(raw);
                continue;
            }
            const std::string key = raw.get<std::string>();
            if (key == "drawing") migrated.push_back("original_art");
            else if (key == "management") migrated.push_back("coordination");
            else if (key == "postproduction") {
                migrated.push_back("photography");
                migrated.push_back("sound");
            } else migrated.push_back(key);
        }
        Json unique = Json::array();
        std::set<std::string> seen;
        for (const auto& key : migrated) {
            if (!key.is_string() || seen.insert(key.get<std::string>()).second) unique.push_back(key);
        }
        member["maxed_dimensions"] = std::move(unique);
    }
}

void migrate_archive_team(Json& team) {
    if (!team.is_array()) return;
    for (auto& member : team) migrate_archive_staff_member(member);
}

void migrate_archive_company_result(Json& result) {
    if (!result.is_object() || !result.contains("team") || !result.at("team").is_object()) return;
    Json& team = result["team"];
    if (!team.contains("core_members") || !team.at("core_members").is_array()) return;
    migrate_archive_team(team["core_members"]);
    const Json& members = team.at("core_members");
    std::int64_t ability_sum = 0;
    std::int64_t experience_sum = 0;
    int revealed_count = 0;
    int maxed_count = 0;
    for (const auto& member : members) {
        if (!member.is_object()) continue;
        if (member.contains("abilities") && member.at("abilities").is_object()) {
            for (const char* key : kAbilities) {
                if (member.at("abilities").contains(key) && member.at("abilities").at(key).is_number_integer()) {
                    ability_sum += member.at("abilities").at(key).get<std::int64_t>();
                }
            }
        }
        if (member.contains("experience") && member.at("experience").is_object()) {
            for (const char* key : kAbilities) {
                if (member.at("experience").contains(key) && member.at("experience").at(key).is_number_integer()) {
                    experience_sum += member.at("experience").at(key).get<std::int64_t>();
                }
            }
        }
        if (member.contains("revealed_potential") && member.at("revealed_potential").is_object()) {
            for (const char* key : kAbilities) {
                if (member.at("revealed_potential").contains(key) && member.at("revealed_potential").at(key).is_boolean()
                    && member.at("revealed_potential").at(key).get<bool>()) ++revealed_count;
            }
        }
        if (member.contains("maxed_dimensions") && member.at("maxed_dimensions").is_array()) {
            maxed_count += static_cast<int>(member.at("maxed_dimensions").size());
        }
    }
    const auto count = static_cast<std::int64_t>(members.size());
    team["average_ability"] = count == 0 ? 0 : ability_sum / (count * kAbilityCount);
    team["current_experience"] = experience_sum;
    team["revealed_potential_dimensions"] = revealed_count;
    team["maxed_dimensions"] = maxed_count;
    if (result.contains("best_work") && result.at("best_work").is_object()
        && result.at("best_work").contains("team")) {
        migrate_archive_team(result["best_work"]["team"]);
    }
}
}  // namespace

int ability_index(const std::string& name) { return index_of(kAbilities, name); }
int dimension_index(const std::string& name) { return index_of(kDimensions, name); }
int stage_index(const std::string& key) { return index_of(kStages, key); }

// ---------------- Company ----------------
void to_json(Json& j, const Company& value) {
    Json log = Json::array();
    for (const auto& entry : value.reputation_log) {
        log.push_back({{"week", entry.week}, {"reason", entry.reason}, {"delta", entry.delta}, {"after", entry.after}});
    }
    Json facilities = Json::array();
    for (const auto& f : value.facilities) {
        facilities.push_back({{"type", f.type}, {"level", f.level}, {"build_week", f.build_week}});
    }
    j = Json{{"id", value.id},
             {"name", value.name},
             {"founded_week", value.founded_week},
             {"week", value.week},
             {"status", value.status},
             {"end_reason", value.end_reason ? Json(*value.end_reason) : Json(nullptr)},
             {"reputation", value.reputation},
             {"reputation_log", log},
             {"facility_expansion_level", value.facility_expansion_level},
             {"office_tier", value.office_tier},
             {"facilities", facilities}};
}

void from_json(const Json& j, Company& value) {
    if (!j.is_object()) throw Json::type_error::create(302, "company 必须是对象", nullptr);
    for (const char* key : {"id", "name", "founded_week", "week", "status", "end_reason", "reputation", "reputation_log"}) {
        if (!j.contains(key)) throw Json::type_error::create(302, std::string("company 缺少必填字段: ") + key, nullptr);
    }
    for (const auto& field : j.items()) {
        const std::string& key = field.key();
        if (key != "id" && key != "name" && key != "founded_week" && key != "week" && key != "status"
            && key != "end_reason" && key != "reputation" && key != "reputation_log"
            && key != "facility_expansion_level" && key != "office_tier" && key != "facilities") {
            throw Json::type_error::create(302, "company 含未知字段: " + key, nullptr);
        }
    }
    for (const char* key : {"id", "name", "status"}) {
        if (!j.at(key).is_string()) throw Json::type_error::create(302, std::string("company.") + key + " 必须是字符串", nullptr);
    }
    for (const char* key : {"founded_week", "week"}) {
        if (!j.at(key).is_number_integer()) throw Json::type_error::create(302, std::string("company.") + key + " 必须是整数", nullptr);
    }
    if (!j.at("end_reason").is_null() && !j.at("end_reason").is_string()) {
        throw Json::type_error::create(302, "company.end_reason 必须是字符串或 null", nullptr);
    }
    const auto read_i64 = [](const Json& input, const char* key) {
        if (!input.is_number_integer()) throw Json::type_error::create(302, std::string("company.") + key + " 必须是整数", nullptr);
        if (input.is_number_unsigned()) {
            const auto raw = input.get<std::uint64_t>();
            if (raw > static_cast<std::uint64_t>(std::numeric_limits<std::int64_t>::max())) {
                throw Json::type_error::create(302, std::string("company.") + key + " 超出整数范围", nullptr);
            }
            return static_cast<std::int64_t>(raw);
        }
        return input.get<std::int64_t>();
    };
    value.id = j.at("id").get<std::string>();
    value.name = j.at("name").get<std::string>();
    const auto founded_week = read_i64(j.at("founded_week"), "founded_week");
    const auto week = read_i64(j.at("week"), "week");
    if (founded_week < std::numeric_limits<int>::min() || founded_week > std::numeric_limits<int>::max()
        || week < std::numeric_limits<int>::min() || week > std::numeric_limits<int>::max()) {
        throw Json::type_error::create(302, "company.founded_week/week 超出整数范围", nullptr);
    }
    value.founded_week = static_cast<int>(founded_week);
    value.week = static_cast<int>(week);
    value.status = j.at("status").get<std::string>();
    value.end_reason = j.at("end_reason").is_null() ? std::nullopt : std::optional<std::string>(j.at("end_reason").get<std::string>());
    value.reputation = read_i64(j.at("reputation"), "reputation");
    if (!j.at("reputation_log").is_array()) throw Json::type_error::create(302, "company.reputation_log 必须是数组", nullptr);
    value.reputation_log.clear();
    for (const auto& entry : j.at("reputation_log")) {
        if (!entry.is_object()) throw Json::type_error::create(302, "company.reputation_log[] 必须是对象", nullptr);
        for (const char* key : {"week", "reason", "delta", "after"}) {
            if (!entry.contains(key)) {
                throw Json::type_error::create(302, std::string("company.reputation_log[] 缺少字段: ") + key, nullptr);
            }
        }
        for (const auto& field : entry.items()) {
            const std::string& key = field.key();
            if (key != "week" && key != "reason" && key != "delta" && key != "after") {
                throw Json::type_error::create(302, "company.reputation_log[] 含未知字段: " + key, nullptr);
            }
        }
        if (!entry.at("week").is_number_integer() || !entry.at("reason").is_string()
            || !entry.at("delta").is_number_integer() || !entry.at("after").is_number_integer()) {
            throw Json::type_error::create(302, "company.reputation_log[] 字段类型无效", nullptr);
        }
        const auto entry_week = read_i64(entry.at("week"), "reputation_log[].week");
        const auto delta = read_i64(entry.at("delta"), "reputation_log[].delta");
        const auto after = read_i64(entry.at("after"), "reputation_log[].after");
        if (entry_week < std::numeric_limits<int>::min() || entry_week > std::numeric_limits<int>::max()
            || delta < std::numeric_limits<int>::min() || delta > std::numeric_limits<int>::max()) {
            throw Json::type_error::create(302, "company.reputation_log[].week/delta 超出整数范围", nullptr);
        }
        value.reputation_log.push_back(ReputationLog{static_cast<int>(entry_week), entry.at("reason").get<std::string>(),
                                                     static_cast<int>(delta), after});
    }
    if (j.contains("facility_expansion_level")) {
        const auto& level = j.at("facility_expansion_level");
        if (!level.is_number_integer()) {
            throw Json::type_error::create(302, "company.facility_expansion_level 必须是整数", nullptr);
        }
        value.facility_expansion_level = level.get<int>();
    } else {
        value.facility_expansion_level = 0;
    }
    // M7 V1（DEC-FACILITY-002）：缺字段按缺省值，旧存档兼容（Level B）。
    value.office_tier = j.value("office_tier", 0);
    if (j.contains("facilities")) {
        const auto& arr = j.at("facilities");
        if (!arr.is_array()) throw Json::type_error::create(302, "company.facilities 必须是数组", nullptr);
        for (const auto& item : arr) {
            if (!item.is_object()) throw Json::type_error::create(302, "company.facilities[] 必须是对象", nullptr);
            Facility f;
            f.type = item.value("type", std::string{});
            f.level = item.value("level", 1);
            f.build_week = item.value("build_week", 0);
            value.facilities.push_back(f);
        }
    }
}

// ---------------- Staff ----------------
void to_json(Json& j, const Staff& value) {
    Json last = nullptr;
    if (value.last_participation) {
        last = Json{{"work_id", value.last_participation->work_id},
                    {"item_id", value.last_participation->item_id},
                    {"week", value.last_participation->week}};
    }
    j = Json{{"id", value.id},
             {"name", value.name},
             {"role", value.role},
             {"employment", value.employment},
             {"abilities", abilities_to_json(value.abilities)},
             {"experience", abilities_to_json(value.experience)},
             {"potential", abilities_to_json(value.potential)},
             {"revealed_potential", bools_to_json(value.revealed_potential)},
             {"talent_type", value.talent_type},
             {"weekly_salary", value.weekly_salary},
             {"signing_fee", value.signing_fee},
             {"fatigue", value.fatigue},
             {"morale", value.morale},
             {"release_after_week", value.release_after_week ? Json(*value.release_after_week) : Json(nullptr)},
             {"departure_warning", value.departure_warning},
             {"forced_rest_weeks", value.forced_rest_weeks},
             {"assignment_work_id", value.assignment_work_id ? Json(*value.assignment_work_id) : Json(nullptr)},
             {"last_participation", last},
             {"temporary_contract", value.temporary_contract}};
}

void from_json(const Json& j, Staff& value) {
    value.id = j.value("id", std::string{});
    value.name = j.value("name", std::string{});
    value.role = j.value("role", std::string{});
    // 旧 V4 英文岗位别名迁移到当前八职业；能力与经验等七维数据不受影响。
    if (value.role == "director" || value.role == "animation_director" || value.role == "production_manager") value.role = "监督";
    else if (value.role == "scriptwriter") value.role = "脚本";
    else if (value.role == "key_animator" || value.role == "animator") value.role = "作画";
    else if (value.role == "postproduction") value.role = "摄影";
    value.employment = j.value("employment", std::string{"core"});
    value.abilities = abilities_from_json(j.value("abilities", Json::object()));
    value.experience = abilities_from_json(j.value("experience", Json::object()));
    value.potential = abilities_from_json(j.value("potential", Json::object()));
    value.revealed_potential = bools_from_json(j.value("revealed_potential", Json::object()));
    value.talent_type = j.value("talent_type", std::string{});
    value.weekly_salary = j.value("weekly_salary", static_cast<std::int64_t>(0));
    value.signing_fee = j.value("signing_fee", static_cast<std::int64_t>(0));
    value.fatigue = j.value("fatigue", 0);
    value.morale = j.value("morale", 0);
    if (!j.contains("release_after_week") || j.at("release_after_week").is_null()) {
        value.release_after_week.reset();
    } else {
        const auto& release = j.at("release_after_week");
        if (!release.is_number_integer() || release.get<std::int64_t>() < std::numeric_limits<int>::min()
            || release.get<std::int64_t>() > std::numeric_limits<int>::max()) {
            throw Json::type_error::create(302, "staff.release_after_week 必须是整数或 null", nullptr);
        }
        value.release_after_week = release.get<int>();
    }
    value.departure_warning = j.value("departure_warning", false);
    value.forced_rest_weeks = j.value("forced_rest_weeks", 0);
    if (j.contains("assignment_work_id") && j.at("assignment_work_id").is_string()) {
        value.assignment_work_id = j.at("assignment_work_id").get<std::string>();
    } else {
        value.assignment_work_id.reset();
    }
    if (j.contains("last_participation") && j.at("last_participation").is_object()) {
        const auto& last = j.at("last_participation");
        value.last_participation = Participation{last.value("work_id", std::string{}), last.value("item_id", std::string{}), last.value("week", 0)};
    } else {
        value.last_participation.reset();
    }
    value.temporary_contract = j.value("temporary_contract", Json(nullptr));
}

// ---------------- WorkItem ----------------
void to_json(Json& j, const WorkItem& value) {
    j = Json{{"id", value.id},
             {"key", value.key},
             {"ability", value.ability},
             {"secondary_ability", value.secondary_ability ? Json(*value.secondary_ability) : Json(nullptr)},
             {"work_total", value.work_total},
             {"work_done", value.work_done},
             {"polish_work_done", value.polish_work_done},
             {"polish_weeks", value.polish_weeks},
             {"polish_recovery_milli", value.polish_recovery_milli},
             {"polish_uplift_weeks", value.polish_uplift_weeks},
             {"polish_quality_milli", value.polish_quality_milli},
             {"deliver_at", value.deliver_at},
             {"deps", value.deps},
             {"is_gate", value.is_gate},
             {"outsourceable", value.outsourceable},
             {"quality_weight_permille", value.quality_weight_permille},
             {"core_aesthetic", value.core_aesthetic},
             {"in_house_points", value.in_house_points},
             {"in_house_ability_centi_sum", value.in_house_ability_centi_sum},
             {"external_points", value.external_points},
             {"external_quality_milli_sum", value.external_quality_milli_sum},
             {"external_min_quality", value.external_min_quality},
             {"quality", dims_to_json(value.quality.dims)},
             {"contributors", value.contributors}};
}

void from_json(const Json& j, WorkItem& value) {
    value.id = j.at("id").get<std::string>();
    value.key = j.at("key").get<std::string>();
    value.ability = j.at("ability").get<std::string>();
    // 旧六维 WorkItem 在读取时按既有工序语义确定性迁移；Staff 能力映射不能机械套用。
    if (value.ability == "drawing") value.ability = "original_art";
    else if (value.ability == "management") value.ability = "coordination";
    else if (value.ability == "postproduction") {
        if (value.key == "op_ed") value.ability = "direction";
        else if (value.key == "music" || value.key == "dubbing" || value.key == "sound_mix"
                 || value.key == "sound_control" || value.key == "sound_delivery") value.ability = "sound";
        else if (value.key == "delivery_master") value.ability = "coordination";
        else value.ability = "photography";
    } else if (value.key == "editing" && value.ability == "direction") {
        value.ability = "photography";
    }
    if (j.contains("secondary_ability") && j.at("secondary_ability").is_string()) {
        value.secondary_ability = j.at("secondary_ability").get<std::string>();
    } else {
        value.secondary_ability.reset();
    }
    value.work_total = j.at("work_total").get<int>();
    value.work_done = j.at("work_done").get<int>();
    value.polish_work_done = j.value("polish_work_done", 0);
    value.polish_weeks = j.value("polish_weeks", 0);
    value.polish_recovery_milli = j.value("polish_recovery_milli", 0);
    value.polish_uplift_weeks = j.value("polish_uplift_weeks", 0);
    value.polish_quality_milli = j.value("polish_quality_milli", 0);
    value.deliver_at = j.at("deliver_at").get<int>();
    value.deps = strings_from_json(j.at("deps"));
    value.is_gate = j.at("is_gate").get<bool>();
    value.outsourceable = j.at("outsourceable").get<bool>();
    value.quality_weight_permille = j.at("quality_weight_permille").get<int>();
    value.core_aesthetic = j.at("core_aesthetic").get<bool>();
    value.in_house_points = j.at("in_house_points").get<int>();
    value.in_house_ability_centi_sum = j.at("in_house_ability_centi_sum").get<std::int64_t>();
    value.external_points = j.at("external_points").get<int>();
    value.external_quality_milli_sum = j.at("external_quality_milli_sum").get<std::int64_t>();
    value.external_min_quality = j.at("external_min_quality").get<int>();
    value.quality.dims = dims_from_json(j.at("quality"));
    value.contributors = strings_from_json(j.at("contributors"));
}

// ---------------- Project ----------------
void to_json(Json& j, const Project& value) {
    Json common = Json{{"id", value.common.id}, {"items", Json::array()}};
    for (const auto& item : value.common.items) common["items"].push_back(item);

    Json episodes = Json::array();
    for (const auto& episode : value.episodes) {
        Json stages = Json::array();
        for (const auto& stage : episode.stages) {
            Json items = Json::array();
            for (const auto& item : stage.items) items.push_back(item);
            stages.push_back(Json{{"key", stage.key}, {"items", items}});
        }
        episodes.push_back(Json{{"id", episode.id}, {"index", episode.index}, {"stages", stages}});
    }

    Json target = nullptr;
    if (value.plan.target) target = Json{{"kind", value.plan.target->kind}, {"id", value.plan.target->id}};
    Json item_locks = Json::array();
    for (const auto& lock : value.plan.item_locks) {
        item_locks.push_back(Json{{"staff_id", lock.staff_id}, {"item_id", lock.item_id}});
    }
    Json contributor_snapshots = Json::array();
    for (const auto& snapshot : value.contributor_snapshots) {
        Json entry = Json{{"id", snapshot.id}, {"name", snapshot.name}, {"role", snapshot.role}};
        if (snapshot.employment) entry["employment"] = *snapshot.employment;
        if (snapshot.abilities) entry["abilities"] = abilities_to_json(*snapshot.abilities);
        if (snapshot.is_supervisor) entry["is_supervisor"] = *snapshot.is_supervisor;
        contributor_snapshots.push_back(std::move(entry));
    }

    j = Json{{"id", value.id},
             {"offer", value.offer},
             {"mode", value.mode},
             {"investment", value.investment},
             {"channels", value.channels},
             {"opened_week", value.opened_week},
             {"deadline_week", value.deadline_week},
             {"extension", value.extension},
             {"status", value.status},
             {"supervisor_staff_id", value.supervisor_staff_id ? Json(*value.supervisor_staff_id) : Json(nullptr)},
             {"contributor_snapshots", contributor_snapshots},
             {"ip_id", value.ip_id ? Json(*value.ip_id) : Json(nullptr)},
             {"committee_id", value.committee_id ? Json(*value.committee_id) : Json(nullptr)},
             {"tv_service", value.tv_service},
             {"common", common},
             {"episodes", episodes},
             {"plan", Json{{"intensity", value.plan.intensity},
                           {"focus", value.plan.focus},
                           {"outsourcing", value.plan.outsourcing},
                           {"overtime", value.plan.overtime},
                           {"target", target},
                           {"auto_flow", value.plan.auto_flow},
                           {"item_locks", item_locks},
                           {"polish", value.plan.polish}}},
             {"released_staff_ids", value.released_staff_ids},
             {"delivery", value.delivery}};
}

void from_json(const Json& j, Project& value) {
    value.id = j.value("id", std::string{});
    value.offer = j.value("offer", Json::object());
    value.mode = j.value("mode", std::string{"contract"});
    value.investment = j.value("investment", Json::object());
    value.channels = strings_from_json(j.value("channels", Json::array()));
    value.opened_week = j.value("opened_week", 0);
    value.deadline_week = j.value("deadline_week", 0);
    value.extension = j.value("extension", Json::object());
    value.status = j.value("status", std::string{"producing"});
    if (j.contains("supervisor_staff_id") && j.at("supervisor_staff_id").is_string()) {
        value.supervisor_staff_id = j.at("supervisor_staff_id").get<std::string>();
    } else {
        value.supervisor_staff_id.reset();
    }
    value.contributor_snapshots.clear();
    for (const auto& snapshot : j.at("contributor_snapshots")) {
        ContributorSnapshot parsed;
        parsed.id = snapshot.at("id").get<std::string>();
        parsed.name = snapshot.at("name").get<std::string>();
        parsed.role = snapshot.at("role").get<std::string>();
        if (snapshot.contains("employment")) parsed.employment = snapshot.at("employment").get<std::string>();
        if (snapshot.contains("abilities")) parsed.abilities = abilities_from_json(snapshot.at("abilities"));
        if (snapshot.contains("is_supervisor")) parsed.is_supervisor = snapshot.at("is_supervisor").get<bool>();
        value.contributor_snapshots.push_back(std::move(parsed));
    }
    if (j.contains("ip_id") && j.at("ip_id").is_string()) value.ip_id = j.at("ip_id").get<std::string>();
    else value.ip_id.reset();
    if (j.contains("committee_id") && j.at("committee_id").is_string()) value.committee_id = j.at("committee_id").get<std::string>();
    else value.committee_id.reset();
    value.tv_service = j.value("tv_service", Json(nullptr));
    value.delivery = j.value("delivery", Json(nullptr));

    const auto& common = j.value("common", Json::object());
    value.common.id = common.value("id", std::string{});
    value.common.items.clear();
    if (common.contains("items") && common.at("items").is_array()) {
        for (const auto& item : common.at("items")) value.common.items.push_back(item.get<WorkItem>());
    }

    value.episodes.clear();
    for (const auto& episode : j.value("episodes", Json::array())) {
        Episode parsed;
        parsed.id = episode.value("id", std::string{});
        parsed.index = episode.value("index", 0);
        for (const auto& stage : episode.value("stages", Json::array())) {
            EpisodeStage parsed_stage;
            parsed_stage.key = stage.value("key", std::string{});
            for (const auto& item : stage.value("items", Json::array())) parsed_stage.items.push_back(item.get<WorkItem>());
            parsed.stages.push_back(std::move(parsed_stage));
        }
        value.episodes.push_back(std::move(parsed));
    }

    const auto& plan = j.value("plan", Json::object());
    value.plan.intensity = plan.value("intensity", std::string{"standard"});
    value.plan.focus = plan.value("focus", std::string{"quality"});
    value.plan.outsourcing = plan.value("outsourcing", std::string{"gap_fill"});
    value.plan.overtime = plan.value("overtime", false);
    if (plan.contains("target") && plan.at("target").is_object()) {
        value.plan.target = Target{plan.at("target").value("kind", std::string{}), plan.at("target").value("id", std::string{})};
    } else {
        value.plan.target.reset();
    }
    // §11.2 玩家覆盖权：字段缺省沿用默认（自动流转开、无指派锁），类型不符直接拒绝，不猜测。
    if (plan.contains("auto_flow")) {
        if (!plan.at("auto_flow").is_boolean()) throw Json::type_error::create(302, "plan.auto_flow 必须是布尔值", nullptr);
        value.plan.auto_flow = plan.at("auto_flow").get<bool>();
    } else {
        value.plan.auto_flow = true;
    }
    // §10.3 专项打磨：缺省关闭，旧档不改语义；类型不符同样拒绝。
    if (plan.contains("polish")) {
        if (!plan.at("polish").is_boolean()) throw Json::type_error::create(302, "plan.polish 必须是布尔值", nullptr);
        value.plan.polish = plan.at("polish").get<bool>();
    } else {
        value.plan.polish = false;
    }
    value.plan.item_locks.clear();
    if (plan.contains("item_locks")) {
        if (!plan.at("item_locks").is_array()) throw Json::type_error::create(302, "plan.item_locks 必须是数组", nullptr);
        for (const auto& lock : plan.at("item_locks")) {
            if (!lock.is_object() || !lock.contains("staff_id") || !lock.contains("item_id") ||
                !lock.at("staff_id").is_string() || !lock.at("item_id").is_string()) {
                throw Json::type_error::create(302, "plan.item_locks 每项必须含字符串 staff_id 与 item_id", nullptr);
            }
            value.plan.item_locks.push_back(AssignmentLock{lock.at("staff_id").get<std::string>(),
                                                           lock.at("item_id").get<std::string>()});
        }
    }
    value.released_staff_ids.clear();
    if (j.contains("released_staff_ids")) {
        if (!j.at("released_staff_ids").is_array()) throw Json::type_error::create(302, "released_staff_ids 必须是数组", nullptr);
        for (const auto& id : j.at("released_staff_ids")) {
            if (!id.is_string()) throw Json::type_error::create(302, "released_staff_ids 必须是字符串数组", nullptr);
            value.released_staff_ids.push_back(id.get<std::string>());
        }
    }
}

// ---------------- Finance ----------------
void to_json(Json& j, const Finance& value) {
    Json entries = Json::array();
    for (const auto& entry : value.entries) {
        entries.push_back(Json{{"id", entry.id},
                               {"week", entry.week},
                               {"work_id", entry.work_id ? Json(*entry.work_id) : Json(nullptr)},
                               {"category", entry.category},
                               {"amount", entry.amount},
                               {"counterparty", entry.counterparty ? Json(*entry.counterparty) : Json(nullptr)},
                               {"memo", entry.memo}});
    }
    j = Json{{"opening_funds", value.opening_funds},
             {"balance", value.balance},
             {"entries", entries},
             {"loans", value.loans},
             {"solvency",
              Json{{"state", value.solvency.state},
                   {"since_week", value.solvency.since_week ? Json(*value.solvency.since_week) : Json(nullptr)},
                   {"deadline_week", value.solvency.deadline_week ? Json(*value.solvency.deadline_week) : Json(nullptr)},
                   {"gap", value.solvency.gap}}}};
}

void from_json(const Json& j, Finance& value) {
    value.opening_funds = j.value("opening_funds", static_cast<std::int64_t>(0));
    value.balance = j.value("balance", static_cast<std::int64_t>(0));
    value.entries.clear();
    for (const auto& entry : j.value("entries", Json::array())) {
        LedgerEntry parsed;
        parsed.id = entry.value("id", std::string{});
        parsed.week = entry.value("week", 0);
        if (entry.contains("work_id") && entry.at("work_id").is_string()) parsed.work_id = entry.at("work_id").get<std::string>();
        parsed.category = entry.value("category", std::string{});
        parsed.amount = entry.value("amount", static_cast<std::int64_t>(0));
        if (entry.contains("counterparty") && entry.at("counterparty").is_string()) parsed.counterparty = entry.at("counterparty").get<std::string>();
        parsed.memo = entry.value("memo", std::string{});
        value.entries.push_back(std::move(parsed));
    }
    value.loans = j.value("loans", Json::array());
    const auto& solvency = j.value("solvency", Json::object());
    value.solvency.state = solvency.value("state", std::string{"normal"});
    value.solvency.gap = solvency.value("gap", static_cast<std::int64_t>(0));
    if (solvency.contains("since_week") && solvency.at("since_week").is_number_integer()) value.solvency.since_week = solvency.at("since_week").get<int>();
    else value.solvency.since_week.reset();
    if (solvency.contains("deadline_week") && solvency.at("deadline_week").is_number_integer()) value.solvency.deadline_week = solvency.at("deadline_week").get<int>();
    else value.solvency.deadline_week.reset();
}

// ---------------- EventState ----------------
// #121：pending 选项与升级快照选项共用同一序列化，保证 JSON 往返与哈希稳定。
static Json options_to_json(const std::vector<EventOptionView>& options) {
    Json out = Json::array();
    for (const auto& option : options) {
        Json effects = Json::array();
        for (const auto& effect : option.effects) {
            effects.push_back(Json{{"scope", effect.scope},
                                   {"target", effect.target},
                                   {"stage", effect.stage},
                                   {"value", effect.value}});
        }
        Json vendor_request = Json(nullptr);
        if (option.vendor_request.has_value()) {
            vendor_request = Json{{"item_id", option.vendor_request->item_id},
                                  {"supplier_id", option.vendor_request->supplier_id},
                                  {"work_total", option.vendor_request->work_total}};
        }
        out.push_back(Json{{"id", option.id},
                           {"label", option.label},
                           {"kind", option.kind},
                           {"risk_hint", option.risk_hint},
                           {"cost", option.cost},
                           {"effects", effects},
                           {"vendor_request", vendor_request}});
    }
    return out;
}

void to_json(Json& j, const EventState& value) {
    Json pending = Json::array();
    for (const auto& event : value.pending) {
        Json options = options_to_json(event.options);
        Json escalation = Json(nullptr);
        if (event.escalation.has_value()) {
            escalation = Json{{"description", event.escalation->description},
                              {"expires_weeks", event.escalation->expires_weeks},
                              {"triggered_week", event.escalation->triggered_week},
                              {"options", options_to_json(event.escalation->options)},
                              {"timeout_option_id", event.escalation->timeout_option_id}};
        }
        Json record = Json{{"event_id", event.event_id},
                           {"name", event.name},
                           {"work_id", event.work_id},
                           {"triggered_week", event.triggered_week},
                           {"expires_week", event.expires_week ? Json(*event.expires_week) : Json(nullptr)},
                           {"cooldown_weeks", event.cooldown_weeks},
                           {"once_per_project", event.once_per_project},
                           {"viewed", event.viewed},
                           {"options", options},
                           {"timeout_option_id", event.timeout_option_id},
                           {"escalated", event.escalated},
                           {"escalation", escalation}};
        if (!event.description.empty()) record["description"] = event.description;
        // 裁决三：只有公司范围才回写 scope，project 保持旧存档形状（哈希不漂移）。
        if (event.scope != "project") record["scope"] = event.scope;
        if (!event.source_partner_id.empty()) {
            record["source_partner_id"] = event.source_partner_id;
            record["source_channel"] = event.source_channel;
        }
        pending.push_back(std::move(record));
    }
    Json per_work = Json::object();
    for (const auto& [work_id, entry] : value.per_work) {
        Json cooldowns = Json::object();
        for (const auto& [event_id, until] : entry.cooldowns) cooldowns[event_id] = until;
        per_work[work_id] = Json{{"cooldowns", cooldowns}, {"major_seen", entry.major_seen}};
    }
    j = Json{{"pending", pending},
             {"last_event_week", value.last_event_week ? Json(*value.last_event_week) : Json(nullptr)},
             {"per_work", per_work}};
}

static std::vector<EventOptionView> options_from_json(const Json& raw) {
    std::vector<EventOptionView> out;
    if (!raw.contains("options") || !raw.at("options").is_array()) return out;
    for (const auto& option : raw.at("options")) {
        if (!option.is_object()) continue;
        EventOptionView view;
        view.id = option.value("id", std::string{});
        view.label = option.value("label", std::string{});
        view.kind = option.value("kind", std::string{});
        view.risk_hint = option.value("risk_hint", std::string{});
        view.cost = option.value("cost", 0);
        if (option.contains("effects") && option.at("effects").is_array()) {
            for (const auto& effect : option.at("effects")) {
                if (!effect.is_object()) continue;
                view.effects.push_back(EffectView{
                    effect.value("scope", std::string{}),
                    effect.value("target", std::string{}),
                    effect.value("stage", std::string{}),
                    effect.value("value", 0)});
            }
        }
        // #122：旧档缺 vendor_request 按 null（无外包请求）处理，不改变其他字段。
        if (option.contains("vendor_request") && option.at("vendor_request").is_object()) {
            const auto& raw_vendor = option.at("vendor_request");
            VendorRequestView request;
            request.item_id = raw_vendor.value("item_id", std::string{});
            request.supplier_id = raw_vendor.value("supplier_id", std::string{});
            request.work_total = raw_vendor.value("work_total", 0);
            view.vendor_request = std::move(request);
        }
        out.push_back(std::move(view));
    }
    return out;
}

void from_json(const Json& j, EventState& value) {
    value = EventState{};
    if (j.contains("pending") && j.at("pending").is_array()) {
        for (const auto& raw : j.at("pending")) {
            if (!raw.is_object()) continue;
            PendingEvent event;
            event.event_id = raw.value("event_id", std::string{});
            event.name = raw.value("name", std::string{});
            event.description = raw.value("description", std::string{});
            event.work_id = raw.value("work_id", std::string{});
            event.source_partner_id = raw.value("source_partner_id", std::string{});
            event.source_channel = raw.value("source_channel", std::string{});
            // 旧存档没有 scope 键：按项目范围解码，与裁决三之前的行为等价。
            event.scope = raw.value("scope", std::string{"project"});
            event.triggered_week = raw.value("triggered_week", 0);
            event.cooldown_weeks = raw.value("cooldown_weeks", 0);
            event.once_per_project = raw.value("once_per_project", false);
            event.viewed = raw.value("viewed", false);
            if (raw.contains("expires_week") && raw.at("expires_week").is_number_integer()) {
                event.expires_week = raw.at("expires_week").get<int>();
            }
            event.options = options_from_json(raw);
            event.timeout_option_id = raw.value("timeout_option_id", std::string{});
            event.escalated = raw.value("escalated", false);
            // 旧存档缺 escalation：按“未升级”处理，不修改其他字段、不推进周数。
            if (raw.contains("escalation") && raw.at("escalation").is_object()) {
                const auto& esc = raw.at("escalation");
                EscalationView view;
                view.description = esc.value("description", std::string{});
                view.expires_weeks = esc.value("expires_weeks", 0);
                view.triggered_week = esc.value("triggered_week", 0);
                view.options = options_from_json(esc);
                view.timeout_option_id = esc.value("timeout_option_id", std::string{});
                event.escalation = std::move(view);
            }
            value.pending.push_back(std::move(event));
        }
    }
    if (j.contains("last_event_week") && j.at("last_event_week").is_number_integer()) {
        value.last_event_week = j.at("last_event_week").get<int>();
    }
    if (j.contains("per_work") && j.at("per_work").is_object()) {
        for (const auto& [work_id, raw] : j.at("per_work").items()) {
            if (!raw.is_object()) continue;
            WorkEventState entry;
            if (raw.contains("cooldowns") && raw.at("cooldowns").is_object()) {
                for (const auto& [event_id, until] : raw.at("cooldowns").items()) {
                    if (until.is_number_integer()) entry.cooldowns[event_id] = until.get<int>();
                }
            }
            if (raw.contains("major_seen") && raw.at("major_seen").is_array()) {
                for (const auto& id : raw.at("major_seen")) {
                    if (id.is_string()) entry.major_seen.push_back(id.get<std::string>());
                }
            }
            value.per_work[work_id] = std::move(entry);
        }
    }
}

// ---------------- Recruitment ----------------
void to_json(Json& j, const Recruitment& value) {
    Json pool = Json::array();
    for (const auto& candidate : value.pool) {
        pool.push_back(Json{{"staff", candidate.staff},
                            {"expires_week", candidate.expires_week ? Json(*candidate.expires_week) : Json(nullptr)},
                            {"origin", candidate.origin}});
    }
    Json free_pool = Json::array();
    for (const auto& candidate : value.free_pool) {
        free_pool.push_back(Json{{"staff", candidate.staff},
                                 {"expires_week", candidate.expires_week ? Json(*candidate.expires_week) : Json(nullptr)},
                                 {"origin", candidate.origin}});
    }
    Json content_candidates = Json::array();
    for (const auto& candidate : value.content_candidates) {
        content_candidates.push_back(Json{{"staff", candidate.staff},
                                          {"expires_week", candidate.expires_week ? Json(*candidate.expires_week) : Json(nullptr)},
                                          {"origin", candidate.origin}});
    }
    j = Json{{"pool", pool},
             {"free_pool", free_pool},
             {"content_candidates", content_candidates},
             {"pity", Json{{"since_sr", value.pity.since_sr}, {"since_ssr", value.pity.since_ssr}}},
             {"last_scout_week", value.last_scout_week ? Json(*value.last_scout_week) : Json(nullptr)}};
}

void from_json(const Json& j, Recruitment& value) {
    value = Recruitment{};
    if (j.contains("pool") && j.at("pool").is_array()) {
        for (const auto& raw : j.at("pool")) {
            if (!raw.is_object()) continue;
            PoolCandidate candidate;
            candidate.staff = raw.at("staff").get<Staff>();
            candidate.origin = raw.value("origin", std::string{"regular"});
            if (raw.contains("expires_week") && raw.at("expires_week").is_number_integer()) {
                candidate.expires_week = raw.at("expires_week").get<int>();
            }
            value.pool.push_back(std::move(candidate));
        }
    }
    if (j.contains("free_pool") && j.at("free_pool").is_array()) {
        for (const auto& raw : j.at("free_pool")) {
            if (!raw.is_object()) continue;
            PoolCandidate candidate;
            candidate.staff = raw.at("staff").get<Staff>();
            candidate.origin = raw.value("origin", std::string{"regular"});
            if (raw.contains("expires_week") && raw.at("expires_week").is_number_integer()) {
                candidate.expires_week = raw.at("expires_week").get<int>();
            }
            value.free_pool.push_back(std::move(candidate));
        }
    }
    // 内容候选供给源是议题 #234 新增的可选字段：旧存档缺省为空，读档不需要迁移。
    if (j.contains("content_candidates") && j.at("content_candidates").is_array()) {
        for (const auto& raw : j.at("content_candidates")) {
            if (!raw.is_object()) continue;
            PoolCandidate candidate;
            candidate.staff = raw.at("staff").get<Staff>();
            candidate.origin = raw.value("origin", std::string{"content"});
            if (raw.contains("expires_week") && raw.at("expires_week").is_number_integer()) {
                candidate.expires_week = raw.at("expires_week").get<int>();
            }
            value.content_candidates.push_back(std::move(candidate));
        }
    }
    if (j.contains("pity") && j.at("pity").is_object()) {
        value.pity.since_sr = j.at("pity").value("since_sr", 0);
        value.pity.since_ssr = j.at("pity").value("since_ssr", 0);
    }
    if (j.contains("last_scout_week") && j.at("last_scout_week").is_number_integer()) {
        value.last_scout_week = j.at("last_scout_week").get<int>();
    }
}

// ---------------- GameState ----------------
void to_json(Json& j, const GameState& value) {
    Json staff = Json::array();
    for (const auto& member : value.staff) staff.push_back(member);
    Json works = Json::array();
    for (const auto& work : value.works) works.push_back(work);
    Json temporary_candidates = Json::array();
    for (const auto& candidate : value.temporary_candidates) {
        temporary_candidates.push_back(Json{{"staff", candidate.staff},
                                            {"expires_week", candidate.expires_week ? Json(*candidate.expires_week) : Json(nullptr)},
                                            {"origin", candidate.origin}});
    }
    j = Json{{"version", value.version},
             {"seed", value.seed},
             {"company", value.company},
             {"staff", staff},
             {"recruitment", value.recruitment},
             {"temporary_candidates", temporary_candidates},
             {"works", works},
             {"suppliers", value.suppliers},
             {"contracts", value.contracts},
             {"partners", value.partners},
             {"committees", value.committees},
             {"market", value.market},
             {"events", value.events},
             {"finance", value.finance},
             {"archive", value.archive}};
}

void from_json(const Json& j, GameState& value) {
    value.version = j.value("version", 0);
    value.seed = j.at("seed").get<std::uint32_t>();
    value.company = j.at("company").get<Company>();
    value.staff.clear();
    for (const auto& member : j.value("staff", Json::array())) value.staff.push_back(member.get<Staff>());
    value.recruitment = j.contains("recruitment") ? j.at("recruitment").get<Recruitment>() : Recruitment{};
    value.temporary_candidates.clear();
    if (j.contains("temporary_candidates")) {
        if (!j.at("temporary_candidates").is_array()) {
            throw Json::type_error::create(302, "temporary_candidates 必须是数组", nullptr);
        }
        for (const auto& raw : j.at("temporary_candidates")) {
            if (!raw.is_object()) continue;
            PoolCandidate candidate;
            candidate.staff = raw.at("staff").get<Staff>();
            candidate.origin = raw.value("origin", std::string{"temporary"});
            if (raw.contains("expires_week") && raw.at("expires_week").is_number_integer()) {
                candidate.expires_week = raw.at("expires_week").get<int>();
            }
            value.temporary_candidates.push_back(std::move(candidate));
        }
    } else {
        auto& pool = value.recruitment.pool;
        for (auto it = pool.begin(); it != pool.end();) {
            if (it->origin == "temporary" || it->staff.employment == "temporary") {
                value.temporary_candidates.push_back(std::move(*it));
                it = pool.erase(it);
            } else {
                ++it;
            }
        }
    }
    value.works.clear();
    for (const auto& work : j.value("works", Json::array())) value.works.push_back(work.get<Project>());
    value.suppliers = j.value("suppliers", Json::array());
    // Supplier.specialties 也是员工能力维度键。旧六维供应商标签按确定性语义迁移，
    // 避免七维后新 WorkItem 无法匹配旧供应商。未知 postproduction 保留摄影/声音双覆盖。
    for (auto& supplier : value.suppliers) {
        if (!supplier.is_object() || !supplier.contains("specialties") || !supplier.at("specialties").is_array()) continue;
        const std::string id = supplier.value("id", std::string{});
        Json migrated = Json::array();
        for (const auto& specialty : supplier.at("specialties")) {
            if (!specialty.is_string()) {
                migrated.push_back(specialty);
                continue;
            }
            const std::string key = specialty.get<std::string>();
            if (key == "drawing") migrated.push_back("original_art");
            else if (key == "management") migrated.push_back("coordination");
            else if (key == "postproduction") {
                if (id == "supplier_sound") migrated.push_back("sound");
                else {
                    migrated.push_back("photography");
                    migrated.push_back("sound");
                }
            } else if (key == "direction" && id == "supplier_edit") migrated.push_back("photography");
            else migrated.push_back(key);
        }
        supplier["specialties"] = std::move(migrated);
    }
    value.contracts = j.value("contracts", Json::array());
    value.partners = j.value("partners", Json::array());
    value.committees = j.value("committees", Json::array());
    value.market = j.value("market", Json::object());
    // M1 存档没有 events 字段时按"无待处理、无冷却"处理；M0 §14.1 的必填由
    // decode_state 在命令入口检查，避免坏存档靠默认值混过去。
    value.events = j.contains("events") ? j.at("events").get<EventState>() : EventState{};
    value.finance = j.at("finance").get<Finance>();
    value.archive = j.value("archive", Json::object());
    // Archive 内保存的是员工历史快照，不得因当前 Staff 升维而成为六维孤岛。
    // 迁移仅确定性拆分已有字段；公司结局汇总随快照同步重算，维持与 build_company_result 一致。
    if (value.archive.is_object()) {
        if (value.archive.contains("works") && value.archive.at("works").is_array()) {
            for (auto& record : value.archive["works"]) {
                if (record.is_object() && record.contains("team")) migrate_archive_team(record["team"]);
            }
        }
        if (value.archive.contains("company_result") && value.archive.at("company_result").is_object()) {
            migrate_archive_company_result(value.archive["company_result"]);
        }
    }
}

// ---------------- 查询 ----------------
Staff* find_staff(GameState& state, const std::string& id) {
    for (auto& member : state.staff) {
        if (member.id == id) return &member;
    }
    return nullptr;
}

Project* find_work(GameState& state, const std::string& id) {
    for (auto& work : state.works) {
        if (work.id == id) return &work;
    }
    return nullptr;
}

const Project* find_work(const GameState& state, const std::string& id) {
    for (const auto& work : state.works) {
        if (work.id == id) return &work;
    }
    return nullptr;
}

WorkItem* find_item(Project& work, const std::string& item_id) {
    for (auto& item : work.common.items) {
        if (item.id == item_id) return &item;
    }
    for (auto& episode : work.episodes) {
        for (auto& stage : episode.stages) {
            for (auto& item : stage.items) {
                if (item.id == item_id) return &item;
            }
        }
    }
    return nullptr;
}

const WorkItem* find_item(const Project& work, const std::string& item_id) {
    for (const auto& item : work.common.items) {
        if (item.id == item_id) return &item;
    }
    for (const auto& episode : work.episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) {
                if (item.id == item_id) return &item;
            }
        }
    }
    return nullptr;
}

void for_each_item(Project& work, const std::function<void(WorkItem&, const std::string&, const std::string&)>& fn) {
    for (auto& item : work.common.items) fn(item, std::string{}, std::string{});
    for (auto& episode : work.episodes) {
        for (auto& stage : episode.stages) {
            for (auto& item : stage.items) fn(item, episode.id, stage.key);
        }
    }
}

bool Project::deliverable() const {
    bool any_gate = false;
    for (const auto& episode : episodes) {
        for (const auto& stage : episode.stages) {
            for (const auto& item : stage.items) {
                if (!item.is_gate) continue;
                any_gate = true;
                if (!item.delivered()) return false;
            }
        }
    }
    return any_gate;
}

}  // namespace apc::v4
