#include "apc/v4/model.hpp"

#include <algorithm>
#include <limits>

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

// 旧六维键 → 七维键（M0 §14.20）。只有确定性的兼容映射，不含任何猜值：
// drawing→original_art、management→coordination、postproduction 同时喂给摄影与声音，
// 因为旧数据无法区分这两者的强弱；之后两维各自成长。
const char* legacy_ability_key(const char* ability) {
    const std::string key{ability};
    if (key == "original_art") return "drawing";
    if (key == "coordination") return "management";
    if (key == "photography" || key == "sound") return "postproduction";
    return nullptr;   // planning / direction / animation 同名直通
}

// 读一个维度：优先七维键，缺失时回退旧键。旧键也缺失才真正落默认值。
const Json* find_ability_value(const Json& value, const char* ability) {
    if (value.contains(ability)) return &value.at(ability);
    const char* legacy = legacy_ability_key(ability);
    if (legacy != nullptr && value.contains(legacy)) return &value.at(legacy);
    return nullptr;
}

std::array<int, kAbilityCount> abilities_from_json(const Json& value) {
    std::array<int, kAbilityCount> values{};
    if (!value.is_object()) return values;
    for (int i = 0; i < kAbilityCount; ++i) {
        const Json* number = find_ability_value(value, kAbilities[i]);
        if (number == nullptr || !number->is_number_integer()) continue;
        if (number->is_number_unsigned()) {
            if (number->get<std::uint64_t>() > static_cast<std::uint64_t>(std::numeric_limits<int>::max())) {
                throw Json::out_of_range::create(302, "v4 能力数值超出 int 范围", nullptr);
            }
        } else if (number->get<std::int64_t>() < std::numeric_limits<int>::min() ||
                   number->get<std::int64_t>() > std::numeric_limits<int>::max()) {
            throw Json::out_of_range::create(302, "v4 能力数值超出 int 范围", nullptr);
        }
        values[i] = number->get<int>();
    }
    return values;
}

Json bools_to_json(const std::array<bool, kAbilityCount>& values) {
    Json out = Json::object();
    for (int i = 0; i < kAbilityCount; ++i) out[kAbilities[i]] = values[i];
    return out;
}

std::array<bool, kAbilityCount> bools_from_json(const Json& value) {
    std::array<bool, kAbilityCount> values{};
    if (!value.is_object()) return values;
    for (int i = 0; i < kAbilityCount; ++i) {
        const Json* flag = find_ability_value(value, kAbilities[i]);
        if (flag != nullptr && flag->is_boolean()) values[i] = flag->get<bool>();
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
    j = Json{{"id", value.id},
             {"name", value.name},
             {"founded_week", value.founded_week},
             {"week", value.week},
             {"status", value.status},
             {"end_reason", value.end_reason ? Json(*value.end_reason) : Json(nullptr)},
             {"reputation", value.reputation},
             {"reputation_log", log},
             {"facility_expansion_level", value.facility_expansion_level}};
}

void from_json(const Json& j, Company& value) {
    value.id = j.value("id", std::string{});
    value.name = j.value("name", std::string{});
    value.founded_week = j.value("founded_week", 0);
    value.week = j.value("week", 0);
    value.status = j.value("status", std::string{"running"});
    if (j.contains("end_reason") && j.at("end_reason").is_string()) value.end_reason = j.at("end_reason").get<std::string>();
    else value.end_reason.reset();
    value.reputation = j.value("reputation", static_cast<std::int64_t>(0));
    value.reputation_log.clear();
    if (j.contains("reputation_log") && j.at("reputation_log").is_array()) {
        for (const auto& entry : j.at("reputation_log")) {
            value.reputation_log.push_back(ReputationLog{entry.value("week", 0), entry.value("reason", std::string{}),
                                                         entry.value("delta", 0), entry.value("after", static_cast<std::int64_t>(0))});
        }
    }
    value.facility_expansion_level = j.at("facility_expansion_level").get<int>();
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
             {"rest_until_week", value.rest_until_week},
             {"dispatch_until_week", value.dispatch_until_week},
             {"dispatch_ability", value.dispatch_ability},
             {"release_after_week", value.release_after_week ? Json(*value.release_after_week) : Json(nullptr)},
             {"departure_warning", value.departure_warning},
             {"assignment_work_id", value.assignment_work_id ? Json(*value.assignment_work_id) : Json(nullptr)},
             {"last_participation", last},
             {"temporary_contract", value.temporary_contract}};
}

void from_json(const Json& j, Staff& value) {
    value.id = j.value("id", std::string{});
    value.name = j.value("name", std::string{});
    value.role = j.value("role", std::string{});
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
    // 旧档没有休养字段：补 0，不追溯改写磁盘存档。
    value.rest_until_week = j.value("rest_until_week", 0);
    // 旧档没有 Q2 外派字段：补未外派，不追溯改写磁盘存档。
    value.dispatch_until_week = j.value("dispatch_until_week", 0);
    value.dispatch_ability = j.value("dispatch_ability", std::string{});
    // 旧档没有撤回计划：按"不撤回"处理。
    if (j.contains("release_after_week") && j.at("release_after_week").is_number_integer()) {
        value.release_after_week = j.at("release_after_week").get<int>();
    } else {
        value.release_after_week.reset();
    }
    value.departure_warning = j.value("departure_warning", false);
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
namespace {

// 工作项主辅能力基线（员工系统正式设计基线 §3）。旧档只存单一 ability，
// 迁移时按 key 补出辅能力；这张表只服务迁移与蓝图校验，不参与运行时查询。
struct ItemAbilityPair {
    const char* key;
    const char* primary;
    const char* secondary;
};
constexpr ItemAbilityPair kItemAbilityBaseline[] = {
    {"series_composition", "planning", "direction"},
    {"script", "planning", "direction"},
    {"storyboard", "direction", "planning"},
    {"episode_direction_plan", "direction", "coordination"},
    {"editing", "photography", "direction"},
    {"layout", "original_art", "animation"},
    {"key_animation", "original_art", "animation"},
    {"animation", "animation", "original_art"},
    {"inbetween", "animation", "original_art"},
    {"character_design", "original_art", "planning"},
    {"art_setting", "original_art", "planning"},
    {"background", "original_art", "coordination"},
    {"art", "original_art", "coordination"},
    {"coloring", "original_art", "coordination"},
    {"composite", "photography", "direction"},
    {"op_ed", "photography", "direction"},
    {"music", "sound", "direction"},
    {"sound_control", "sound", "direction"},
    {"sound_mix", "sound", "direction"},
    {"delivery_master", "coordination", "photography"},
};

const ItemAbilityPair* baseline_pair(const std::string& key) {
    for (const auto& pair : kItemAbilityBaseline) {
        if (key == pair.key) return &pair;
    }
    return nullptr;
}

// 旧单能力 → 新主能力。postproduction 在迁移表里无法区分摄影/声音，
// 统一按摄影（§14.20 的"混合旧项以摄影为主、声音为辅"）。
const char* migrate_legacy_ability(const std::string& ability) {
    if (ability == "drawing") return "original_art";
    if (ability == "management") return "coordination";
    if (ability == "postproduction") return "photography";
    if (ability_index(ability) >= 0) return nullptr;   // 已经是新键
    return nullptr;
}

}  // namespace

void to_json(Json& j, const WorkItem& value) {
    j = Json{{"id", value.id},
             {"key", value.key},
             {"ability", value.ability},
             {"secondary_ability", value.secondary_ability.empty() ? Json(nullptr) : Json(value.secondary_ability)},
             {"work_total", value.work_total},
             {"work_done", value.work_done},
             {"polish_work_done", value.polish_work_done},
             {"polish_weeks", value.polish_weeks},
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
    if (const char* migrated = migrate_legacy_ability(value.ability)) value.ability = migrated;
    // 旧档没有 secondary_ability：按工作项 key 的语义补出辅能力，补不出就留空。
    if (j.contains("secondary_ability") && j.at("secondary_ability").is_string()) {
        value.secondary_ability = j.at("secondary_ability").get<std::string>();
    } else {
        const ItemAbilityPair* pair = baseline_pair(value.key);
        value.secondary_ability = pair == nullptr ? std::string{} : std::string{pair->secondary};
        if (value.secondary_ability == value.ability) value.secondary_ability.clear();
    }
    value.work_total = j.at("work_total").get<int>();
    value.work_done = j.at("work_done").get<int>();
    value.polish_work_done = j.value("polish_work_done", 0);
    value.polish_weeks = j.value("polish_weeks", 0);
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
    Json contributor_snapshots = Json::array();
    for (const auto& snapshot : value.contributor_snapshots) {
        contributor_snapshots.push_back(Json{{"id", snapshot.id},
                                            {"name", snapshot.name},
                                            {"role", snapshot.role},
                                            {"employment", snapshot.employment ? Json(*snapshot.employment) : Json(nullptr)},
                                            {"abilities", snapshot.abilities ? Json(abilities_to_json(*snapshot.abilities)) : Json(nullptr)},
                                            {"is_supervisor", snapshot.is_supervisor ? Json(*snapshot.is_supervisor) : Json(nullptr)}});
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
                           {"target", target}}},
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
        if (snapshot.contains("employment") && snapshot.at("employment").is_string()) {
            parsed.employment = snapshot.at("employment").get<std::string>();
        }
        if (snapshot.contains("abilities") && snapshot.at("abilities").is_object()) {
            parsed.abilities = abilities_from_json(snapshot.at("abilities"));
        }
        if (snapshot.contains("is_supervisor") && snapshot.at("is_supervisor").is_boolean()) {
            parsed.is_supervisor = snapshot.at("is_supervisor").get<bool>();
        }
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
        pending.push_back(Json{{"event_id", event.event_id},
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
                               {"escalation", escalation},
                               {"source_partner_id", event.source_partner_id ? Json(*event.source_partner_id) : Json(nullptr)},
                               {"source_partner_name", event.source_partner_name ? Json(*event.source_partner_name) : Json(nullptr)},
                               {"source_channel", event.source_channel ? Json(*event.source_channel) : Json(nullptr)}});
    }
    Json per_work = Json::object();
    for (const auto& [work_id, entry] : value.per_work) {
        Json cooldowns = Json::object();
        for (const auto& [event_id, until] : entry.cooldowns) cooldowns[event_id] = until;
        per_work[work_id] = Json{{"cooldowns", cooldowns},
                                 {"major_seen", entry.major_seen},
                                 {"committee_demands", entry.committee_demands}};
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
            event.work_id = raw.value("work_id", std::string{});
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
            if (raw.contains("source_partner_id") && raw.at("source_partner_id").is_string()) {
                event.source_partner_id = raw.at("source_partner_id").get<std::string>();
            }
            if (raw.contains("source_partner_name") && raw.at("source_partner_name").is_string()) {
                event.source_partner_name = raw.at("source_partner_name").get<std::string>();
            }
            if (raw.contains("source_channel") && raw.at("source_channel").is_string()) {
                event.source_channel = raw.at("source_channel").get<std::string>();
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
            entry.committee_demands = raw.value("committee_demands", 0);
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
    j = Json{{"pool", pool},
             {"free_pool", free_pool},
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
    value.seed = j.value("seed", static_cast<std::uint32_t>(0));
    value.company = j.at("company").get<Company>();
    value.staff.clear();
    for (const auto& member : j.value("staff", Json::array())) value.staff.push_back(member.get<Staff>());
    value.recruitment = j.contains("recruitment") ? j.at("recruitment").get<Recruitment>() : Recruitment{};
    value.temporary_candidates.clear();
    for (const auto& raw : j.at("temporary_candidates")) {
        PoolCandidate candidate;
        candidate.staff = raw.at("staff").get<Staff>();
        candidate.origin = raw.value("origin", std::string{"regular"});
        if (raw.contains("expires_week") && raw.at("expires_week").is_number_integer()) {
            candidate.expires_week = raw.at("expires_week").get<int>();
        }
        value.temporary_candidates.push_back(std::move(candidate));
    }
    value.works.clear();
    for (const auto& work : j.value("works", Json::array())) value.works.push_back(work.get<Project>());
    value.suppliers = j.value("suppliers", Json::array());
    value.contracts = j.value("contracts", Json::array());
    value.partners = j.value("partners", Json::array());
    value.committees = j.value("committees", Json::array());
    value.market = j.value("market", Json::object());
    // M1 存档没有 events 字段时按"无待处理、无冷却"处理；M0 §14.1 的必填由
    // decode_state 在命令入口检查，避免坏存档靠默认值混过去。
    value.events = j.contains("events") ? j.at("events").get<EventState>() : EventState{};
    value.finance = j.at("finance").get<Finance>();
    value.archive = j.value("archive", Json::object());
    // DEC-EVENT-004：旧档的 finance_summary 没有 event_income，读档时补 0。
    // 只补派生汇总字段，不改其他归档字段、不追溯改写磁盘存档。
    if (value.archive.is_object() && value.archive.contains("works") && value.archive.at("works").is_array()) {
        for (auto& record : value.archive["works"]) {
            if (!record.is_object() || !record.contains("finance_summary")) continue;
            if (!record.at("finance_summary").is_object()) continue;
            auto& finance = record["finance_summary"];
            if (!finance.contains("event_income")) finance["event_income"] = 0;
        }
    }
    // DEC-STAFF-011 / M0 §14.20：Archive 团队快照同步迁移七维能力。
    // 只改写能力键的形状，不重算历史作品质量、贡献或评级（幂等：已是七维时原值回写）。
    if (value.archive.is_object() && value.archive.contains("works") && value.archive.at("works").is_array()) {
        for (auto& record : value.archive["works"]) {
            if (!record.is_object() || !record.contains("team") || !record.at("team").is_array()) continue;
            for (auto& member : record["team"]) {
                if (!member.is_object() || !member.contains("abilities") || !member.at("abilities").is_object()) continue;
                member["abilities"] = abilities_to_json(abilities_from_json(member.at("abilities")));
            }
        }
    }
}

// ---------------- 查询 ----------------
std::array<int, kAbilityCount> ability_values_from_json(const Json& value) {
    return abilities_from_json(value);
}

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
