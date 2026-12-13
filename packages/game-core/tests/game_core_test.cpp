#include "game_core.hpp"
#include "game_rules.hpp"
#include "game_validation.hpp"
#include "apc/v4/kernel.hpp"
#include "apc/v4/model.hpp"
#include "apc/v4/runtime.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdio>
#include <functional>
#include <limits>
#include <map>
#include <string>
#include <vector>
#include <gtest/gtest.h>
#include <nlohmann/json.hpp>

namespace {
using Json = nlohmann::json;
using Method = std::string (*)(std::string);
constexpr std::int64_t max_i = apc::rules::max_integer;

Json call(Method method, const Json& request) {
    auto result = Json::parse(method(request.dump()));
    EXPECT_FALSE(result.contains("error")) << result.dump();
    return result;
}
Json initialize(std::uint32_t seed = 12345) { return call(apc::initialize_game, {{"seed", seed}}).at("state"); }
Json start(std::uint32_t seed = 12345, const char* offer = "proj_ova_01") {
    return call(apc::start_project, {{"state", initialize(seed)}, {"offer_id", offer}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
}
Json configure(const Json& state, const char* policy = "balanced", bool overtime = false) {
    const auto stage = state.at("project").at("current_stage").get<std::string>();
    const auto& recommended = state.at("project").at("stages").at(stage).at("recommended_configuration");
    Json configuration{{"assignments", recommended.at("assignments")}, {"policy", policy}, {"overtime", overtime}};
    return call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "configure_stage"}, {"stage", stage}, {"configuration", configuration}}}}).at("state");
}
Json advance(const Json& state) { return call(apc::advance_week, {{"state", state}}); }
Json play_weeks(Json state, int weeks, const char* policy = "balanced") {
    for (int i = 0; i < weeks && state.at("phase") == "producing"; ++i) {
        const auto stage = state.at("project").at("current_stage").get<std::string>();
        if (state.at("project").at("stages").at(stage).at("status") == "ready") state = configure(state, policy);
        state = advance(state).at("state");
    }
    return state;
}
Json play_until_ready(Json state, const char* policy = "balanced") {
    for (int i = 0; i < 60 && state.at("phase") == "producing"; ++i) {
        const auto stage = state.at("project").at("current_stage").get<std::string>();
        if (state.at("project").at("stages").at(stage).at("status") == "ready") state = configure(state, policy);
        state = advance(state).at("state");
    }
    EXPECT_EQ(state.at("phase"), "project_ready");
    return state;
}
std::int64_t costs_total(const Json& finance) {
    std::int64_t total = 0;
    for (auto key : {"salary", "operations", "production", "temporary", "outsourcing", "events", "extension", "penalty"}) total += finance.at("costs").at(key).get<std::int64_t>();
    return total;
}
void expect_error(const std::string& output, const char* code) {
    const auto result = Json::parse(output);
    ASSERT_TRUE(result.is_object()); ASSERT_EQ(result.size(), 1U);
    ASSERT_TRUE(result.contains("error")); ASSERT_TRUE(result["error"].is_object());
    ASSERT_EQ(result["error"].size(), 2U); EXPECT_EQ(result["error"]["code"], code);
    ASSERT_TRUE(result["error"]["message"].is_string()); EXPECT_FALSE(result["error"]["message"].get<std::string>().empty());
}
void expect_validation(const Json& state, bool valid) {
    const auto before = state.dump();
    const auto seed = state.at("seed");
    const auto funds = state.at("company").at("funds");
    const auto week = state.at("company").at("week");
    if (valid) {
        EXPECT_NO_THROW(apc::validate_state(state));
    } else {
        EXPECT_ANY_THROW(apc::validate_state(state));
    }
    EXPECT_EQ(state.dump(), before);
    EXPECT_EQ(state.at("seed"), seed);
    EXPECT_EQ(state.at("company").at("funds"), funds);
    EXPECT_EQ(state.at("company").at("week"), week);
}
void expect_invalid_state(const Json& state) {
    expect_validation(state, false);
    const auto before = state.dump();
    expect_error(apc::start_project(Json{{"state", state}, {"offer_id", "proj_ova_01"}, {"mode", "contract"}, {"investment_percent", 0}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "end_company"}}}}.dump()), "INVALID_INPUT");
    expect_error(apc::advance_week(Json{{"state", state}}.dump()), "INVALID_INPUT");
    expect_error(apc::resolve_event(Json{{"state", state}, {"option_id", "option_dynamic"}}.dump()), "INVALID_INPUT");
    expect_error(apc::calculate_result(Json{{"state", state}, {"scope", "company"}}.dump()), "INVALID_INPUT");
    EXPECT_EQ(state.dump(), before);
}
using Mutations = std::vector<std::function<void(Json&)>>;
void expect_invalid_mutations(const Json& base, const Mutations& mutations) {
    expect_validation(base, true);
    for (std::size_t i = 0; i < mutations.size(); ++i) {
        SCOPED_TRACE(i);
        auto state = base;
        mutations[i](state);
        expect_invalid_state(state);
    }
}
void update_salary_preview(Json& state) {
    if (state.at("preview").is_null()) return;
    std::int64_t salary = 0;
    for (const auto& person : state.at("company").at("staff")) salary += person.at("weekly_salary").get<std::int64_t>();
    auto& preview = state["preview"];
    preview["total_cost"] = preview.at("total_cost").get<std::int64_t>() - preview.at("costs").at("salary").get<std::int64_t>() + salary;
    preview["costs"]["salary"] = salary;
    preview["next_week"] = state.at("company").at("week").get<int>() + 1;
}
Json dynamic_staff(const std::string& id, const char* employment = "core") {
    auto person = initialize().at("company").at("staff").at(0);
    person["id"] = id;
    person["name"] = "Independent creator " + id;
    person["role"] = "scriptwriter";
    person["employment"] = employment;
    person["weekly_salary"] = std::string(employment) == "core" ? 1000 : 0;
    person["project_fee"] = std::string(employment) == "temporary" ? 7500 : 0;
    person["talent_type"] = "ordinary";
    person["clues"] = Json::array({"Flexible background", "Independent practice"});
    person["traits"] = Json::array({"patient"});
    person["fatigue"] = 16;
    person["morale"] = 50;
    person["departure_warning"] = true;
    for (auto ability : apc::rules::abilities) {
        person["abilities"][ability] = 1;
        person["potential"][ability] = 100;
        person["experience"][ability] = 123;
        person["revealed_potential"][ability] = true;
    }
    return person;
}
Json assignment(const Json& person, const char* focus = "planning") {
    return {{"staff_id", person.at("id")}, {"role", person.at("role")}, {"focus", focus}};
}
Json configuration(const Json& assignments = Json::array()) {
    return {{"assignments", assignments}, {"policy", "balanced"}, {"overtime", false}};
}
Json configure_with(const Json& state, const Json& config) {
    return call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "configure_stage"},
        {"stage", state.at("project").at("current_stage")}, {"configuration", config}}}}).at("state");
}
Json dynamic_offer(const std::string& id) {
    auto offer = initialize().at("offers").at(0);
    offer["id"] = id;
    offer["name"] = "Independent adaptation " + id;
    offer["source"] = "game";
    offer["scale"] = "short";
    offer["contract_budget"] = 2469135;
    offer["duration_weeks"] = 19;
    offer["target_quality"] = 1;
    offer["audience_base"] = 0;
    offer["commercial_potential"] = 100;
    offer["risk"] = "high";
    for (auto stage : apc::rules::stages) offer["workloads"][stage] = 1;
    return offer;
}
Json supplier() {
    return {{"id", "supplier_dynamic"}, {"name", "Independent studio"}, {"specialties", {"planning", "management"}},
        {"capacity", 100}, {"quality", 80}, {"speed", 7}, {"unit_price", 123}, {"reliability", 100}, {"unlocked", true}};
}
Json outsource_task() {
    return {{"id", "task_dynamic"}, {"supplier_id", "supplier_dynamic"}, {"stage", "script"}, {"ability", "planning"},
        {"work_total", 10}, {"work_done", 0}, {"mode", "normal"}, {"fee_paid", 1230}, {"due_week", 1000}, {"status", "active"}};
}
Json committee_member(const std::string& id, const std::string& channel = "publisher") {
    return {{"id", id}, {"name", "Partner " + id}, {"channel", channel}};
}
void make_committee(Json& state, int investment = 30) {
    auto& project = state["project"];
    project["offer"]["allowed_modes"] = Json::array({"contract", "committee"});
    project["mode"] = "committee";
    project["investment_percent"] = investment;
    project["committee_pressure"] = 40;
    project["total_investment"] = project.at("offer").at("contract_budget").get<std::int64_t>() * 2;
    project["finance"]["contract_received"] = 0;
    project["finance"]["investment_paid"] = 1000000;
    project.erase("committee");
}
Json pending_event() {
    return {{"id", "event_dynamic"}, {"category", "budget"}, {"stage", "script"}, {"title", "Budget review"},
        {"description", "A signed budget threshold was crossed."}, {"trigger", {{"metric", "cash_delta"}, {"value", -123}, {"threshold", -100}}},
        {"options", Json::array({{{"id", "option_dynamic"}, {"label", "Review"}, {"cost", 0}, {"allows_reconfigure", true}, {"disabled_reason", nullptr}},
            {{"id", "option_deferred"}, {"label", "Defer"}, {"cost", 25}, {"allows_reconfigure", false}, {"disabled_reason", "Unavailable"}}})}};
}
Json roster_snapshots(const Json& state) {
    Json team = Json::array();
    const auto append = [&team](const Json& roster) {
        for (const auto& person : roster) team.push_back({{"staff_id", person.at("id")}, {"name", person.at("name")},
            {"role", person.at("role")}, {"employment", person.at("employment")}, {"abilities", person.at("abilities")}});
    };
    append(state.at("company").at("staff"));
    if (!state.at("project").is_null()) append(state.at("project").at("temporary_staff"));
    return team;
}
void expect_mode_blocked(Method method, const Json& request, bool specialty = false) {
    const auto before = request.dump();
    const auto output = method(before);
    expect_error(output, "MODE_NOT_ALLOWED");
    if (specialty) {
        const auto message = Json::parse(output).at("error").at("message").get<std::string>();
        EXPECT_TRUE(message.find("specialty") != std::string::npos || message.find(u8"专业") != std::string::npos) << message;
    }
    EXPECT_EQ(request.dump(), before);
}
}

TEST(Initialize, V3CompanyStateAndFourOffers) {
    for (auto seed : {0U, 12345U, 0xffffffffU}) {
        const auto state = initialize(seed);
        EXPECT_EQ(state.at("seed"), seed); EXPECT_EQ(state.at("version"), 3);
        EXPECT_EQ(state.at("phase"), "idle");
        EXPECT_EQ(state.at("company").at("week"), 0); EXPECT_EQ(state.at("company").at("status"), "running");
        EXPECT_TRUE(state.at("company").at("end_reason").is_null());
        EXPECT_EQ(state.at("company").at("funds"), 2000000); EXPECT_EQ(state.at("company").at("initial_funds"), 2000000);
        EXPECT_EQ(state.at("company").at("reputation"), 100); EXPECT_EQ(state.at("company").at("staff").size(), 4U);
    EXPECT_TRUE(state.at("company").at("reputation_log").is_array()); EXPECT_TRUE(state.at("company").at("reputation_log").empty());
        EXPECT_EQ(state.at("offers").size(), 4U); EXPECT_TRUE(state.at("project").is_null());
        EXPECT_TRUE(state.at("pending_event").is_null()); EXPECT_TRUE(state.at("history").empty());
        EXPECT_TRUE(state.at("recruitment_pool").empty()); EXPECT_TRUE(state.at("suppliers").empty());
        EXPECT_TRUE(state.at("last_project_id").is_null()); EXPECT_TRUE(state.at("company_result").is_null());
        EXPECT_EQ(state.at("preview").at("next_week"), 1); EXPECT_EQ(state.at("preview").at("total_cost"), 180000);
    }
    const auto state = initialize();
    EXPECT_EQ(state.at("offers").at(0).at("id"), "proj_ova_01");
    EXPECT_EQ(state.at("offers").at(0).at("contract_budget"), 4000000);
    EXPECT_EQ(state.at("offers").at(0).at("allowed_modes"), Json({"contract"}));
    EXPECT_EQ(state.at("offers").at(2).at("contract_budget"), 6000000);
    EXPECT_EQ(state.at("company").at("staff").at(0).at("weekly_salary"), 45000);
    EXPECT_EQ(state.at("company").at("staff").at(0).at("abilities").at("direction"), 75);
    EXPECT_EQ(state.at("company").at("staff").at(0).at("morale"), 80);
}
TEST(StartProject, GrantGatesModesAndErrors) {
    const auto state = initialize();
    expect_error(apc::start_project(Json{{"state", state}, {"offer_id", "unknown"}, {"mode", "contract"}, {"investment_percent", 0}}.dump()), "INVALID_INPUT");
    expect_error(apc::start_project(Json{{"state", state}, {"offer_id", "proj_ova_01"}, {"mode", "committee"}, {"investment_percent", 0}}.dump()), "MODE_NOT_ALLOWED");
    expect_error(apc::start_project(Json{{"state", state}, {"offer_id", "proj_ova_01"}, {"mode", "self_funded"}, {"investment_percent", 0}}.dump()), "INVALID_INPUT");
    expect_error(apc::start_project(Json{{"state", state}, {"offer_id", "proj_ova_01"}, {"mode", "contract"}, {"investment_percent", 5}}.dump()), "INVALID_INPUT");
    const auto tv = call(apc::start_project, {{"state", state}, {"offer_id", "proj_tv_01"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    EXPECT_EQ(tv.at("company").at("funds"), 8000000);
    EXPECT_EQ(tv.at("project").at("deadline_week"), 24);
    const auto output = call(apc::start_project, {{"state", state}, {"offer_id", "proj_ova_01"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    EXPECT_EQ(output.at("company").at("funds"), 6000000);
    EXPECT_EQ(output.at("company").at("finance").at("contract_received"), 4000000);
    EXPECT_EQ(output.at("project").at("start_week"), 0); EXPECT_EQ(output.at("project").at("deadline_week"), 14);
    EXPECT_EQ(output.at("project").at("opening_funds"), 2000000);
    EXPECT_EQ(output.at("phase"), "producing"); EXPECT_TRUE(output.at("offers").empty());
    EXPECT_EQ(output.at("project").at("stages").at("script").at("status"), "ready");
    EXPECT_EQ(output.at("project").at("stages").at("postproduction").at("status"), "pending");
    EXPECT_TRUE(output.at("project").at("stages").at("script").at("recommended_configuration").is_object());
    EXPECT_TRUE(output.at("preview").is_null());
    expect_error(apc::start_project(Json{{"state", output}, {"offer_id", "proj_short_01"}, {"mode", "contract"}, {"investment_percent", 0}}.dump()), "INVALID_PHASE");
}
TEST(Decision, ConfigureLocksStageAndChargesNothing) {
    const auto state = start();
    const auto next = configure(state);
    EXPECT_EQ(next.at("company").at("funds"), state.at("company").at("funds"));
    EXPECT_EQ(next.at("project").at("stages").at("script").at("status"), "active");
    EXPECT_EQ(next.at("preview").at("total_cost"), 210000);
    expect_error(apc::apply_decision(Json{{"state", next}, {"decision", {{"type", "configure_stage"}, {"stage", "script"}, {"configuration", Json::object()}}}}.dump()), "STAGE_LOCKED");
    expect_error(apc::apply_decision(Json{{"state", next}, {"decision", {{"type", "configure_stage"}, {"stage", "storyboard"}, {"configuration", Json::object()}}}}.dump()), "INVALID_INPUT");
    Json good{{"assignments", Json::array({{{"staff_id", "staff_01"}, {"role", "director"}, {"focus", "planning"}}})}, {"policy", "balanced"}, {"overtime", false}};
    Json bad_staff = good; bad_staff["assignments"][0]["staff_id"] = "staff_99";
    Json bad_role = good; bad_role["assignments"][0]["role"] = "producer";
    Json bad_focus = good; bad_focus["assignments"][0]["focus"] = "singing";
    Json bad_policy = good; bad_policy["policy"] = "rush";
    Json bad_overtime = good; bad_overtime["overtime"] = 1;
    for (const auto& configuration : {bad_staff, bad_role, bad_focus, bad_policy, bad_overtime})
        expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "configure_stage"}, {"stage", "script"}, {"configuration", configuration}}}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", initialize()}, {"decision", {{"type", "configure_stage"}, {"stage", "script"}, {"configuration", good}}}}.dump()), "INVALID_PHASE");
}
TEST(AdvanceWeek, IdlePaysFixedCostsAndRefreshesOffers) {
    const auto state = initialize();
    const auto output = advance(state);
    const auto& next = output.at("state");
    EXPECT_EQ(next.at("company").at("week"), 1);
    EXPECT_EQ(next.at("company").at("funds"), 1820000);
    EXPECT_EQ(next.at("seed"), 87628868U);
    EXPECT_EQ(next.at("offers").at(0).at("id"), "proj_short_03");
    EXPECT_EQ(next.at("offers").at(3).at("id"), "proj_movie_02");
    EXPECT_EQ(output.at("report").at("funds_delta"), -180000);
    EXPECT_EQ(output.at("report").at("costs").at("salary"), 150000);
    EXPECT_EQ(output.at("report").at("costs").at("operations"), 30000);
    EXPECT_TRUE(output.at("report").at("stage_deltas").empty());
    EXPECT_TRUE(output.at("report").at("staff_deltas").empty());
    EXPECT_EQ(next.at("preview").at("total_cost"), 180000);

    auto poor = initialize(); poor["company"]["funds"] = 179999;
    const auto bankrupt = advance(poor);
    EXPECT_EQ(bankrupt.at("state").at("company").at("status"), "closing");
    EXPECT_EQ(bankrupt.at("state").at("company").at("end_reason"), "bankrupt");
    EXPECT_EQ(bankrupt.at("state").at("company").at("funds"), 179999);
    EXPECT_EQ(bankrupt.at("state").at("company").at("week"), 0);
    EXPECT_EQ(bankrupt.at("state").at("seed"), poor.at("seed"));
    EXPECT_TRUE(bankrupt.at("state").at("offers").empty());
    EXPECT_TRUE(bankrupt.at("state").at("preview").is_null());
    EXPECT_EQ(bankrupt.at("report").at("funds_delta"), 0);
    EXPECT_EQ(bankrupt.at("report").at("costs").at("salary"), 0);
    EXPECT_EQ(bankrupt.at("report").at("messages").size(), 1U);
}
TEST(AdvanceWeek, GoldenProductionAndStaffDeltas) {
    const auto configured = configure(start());
    const auto output = advance(configured);
    const auto& next = output.at("state");
    EXPECT_EQ(next.at("seed"), configured.at("seed"));
    EXPECT_EQ(next.at("company").at("week"), 1);
    EXPECT_EQ(next.at("company").at("funds"), 5790000);
    const auto& stage = next.at("project").at("stages").at("script");
    EXPECT_EQ(stage.at("work_done"), 10); EXPECT_EQ(stage.at("quality"), 42);
    EXPECT_EQ(stage.at("status"), "active");
    EXPECT_EQ(next.at("project").at("finance").at("costs").at("salary"), 150000);
    EXPECT_EQ(next.at("project").at("finance").at("costs").at("production"), 30000);
    EXPECT_EQ(next.at("company").at("staff").at(0).at("morale"), 78);
    EXPECT_EQ(next.at("company").at("staff").at(0).at("fatigue"), 4);
    EXPECT_EQ(next.at("company").at("staff").at(0).at("experience").at("planning"), 2);
    EXPECT_EQ(output.at("report").at("funds_delta"), -210000);
    EXPECT_EQ(output.at("report").at("costs").at("production"), 30000);
    ASSERT_EQ(output.at("report").at("stage_deltas").size(), 1U);
    EXPECT_EQ(output.at("report").at("stage_deltas").at(0).at("stage"), "script");
    EXPECT_EQ(output.at("report").at("stage_deltas").at(0).at("work_done_delta"), 10);
    EXPECT_EQ(output.at("report").at("stage_deltas").at(0).at("quality_delta"), 42);
    ASSERT_EQ(output.at("report").at("staff_deltas").size(), 4U);
    EXPECT_EQ(output.at("report").at("staff_deltas").at(0).at("morale_delta"), -2);
    EXPECT_EQ(output.at("report").at("staff_deltas").at(0).at("fatigue_delta"), 4);
    EXPECT_EQ(output.at("report").at("staff_deltas").at(0).at("experience").at("planning"), 2);
    EXPECT_EQ(output.at("report").at("staff_deltas").at(1).at("experience").at("drawing"), 0);
}
TEST(AdvanceWeek, StageCompletionAndReadiness) {
    const auto state = play_weeks(configure(start()), 3);
    EXPECT_EQ(state.at("project").at("stages").at("script").at("status"), "completed");
    const auto& result = state.at("project").at("stages").at("script").at("result");
    EXPECT_EQ(result.at("weeks_spent"), 3); EXPECT_EQ(result.at("quality"), 42);
    EXPECT_EQ(result.at("costs").at("production"), 90000); EXPECT_EQ(result.at("team").size(), 4U);
    EXPECT_EQ(state.at("project").at("current_stage"), "storyboard");
    EXPECT_EQ(state.at("project").at("stages").at("storyboard").at("status"), "ready");
    EXPECT_TRUE(state.at("project").at("stages").at("storyboard").at("recommended_configuration").is_object());
    EXPECT_TRUE(state.at("preview").is_null());
    expect_error(apc::advance_week(Json{{"state", state}}.dump()), "INVALID_PHASE");
}
TEST(AdvanceWeek, OvertimeCostsMoraleButNotSpeed) {
    const auto normal = advance(configure(start())).at("state");
    const auto overtime = advance(configure(start(), "balanced", true)).at("state");
    EXPECT_EQ(overtime.at("company").at("funds"), 5690000);
    EXPECT_EQ(overtime.at("project").at("finance").at("costs").at("production"), 130000);
    EXPECT_EQ(overtime.at("project").at("stages").at("script").at("work_done"), normal.at("project").at("stages").at("script").at("work_done"));
    EXPECT_EQ(normal.at("company").at("staff").at(0).at("morale"), 78);
    EXPECT_EQ(overtime.at("company").at("staff").at(0).at("morale"), 72);
}
TEST(AdvanceWeek, PoliciesTradeSpeedQualityCostMorale) {
    const auto quality = advance(configure(start(), "quality")).at("state");
    const auto balanced = advance(configure(start())).at("state");
    const auto deadline = advance(configure(start(), "deadline")).at("state");
    EXPECT_EQ(quality.at("project").at("stages").at("script").at("work_done"), 7);
    EXPECT_EQ(balanced.at("project").at("stages").at("script").at("work_done"), 10);
    EXPECT_EQ(deadline.at("project").at("stages").at("script").at("work_done"), 15);
    EXPECT_EQ(quality.at("project").at("stages").at("script").at("quality"), 54);
    EXPECT_EQ(balanced.at("project").at("stages").at("script").at("quality"), 42);
    EXPECT_EQ(deadline.at("project").at("stages").at("script").at("quality"), 33);
    EXPECT_EQ(quality.at("project").at("finance").at("costs").at("production"), 33000);
    EXPECT_EQ(deadline.at("project").at("finance").at("costs").at("production"), 27000);
    EXPECT_LT(balanced.at("company").at("staff").at(0).at("morale"), quality.at("company").at("staff").at(0).at("morale"));
    EXPECT_LT(deadline.at("company").at("staff").at(0).at("morale"), balanced.at("company").at("staff").at(0).at("morale"));
}
TEST(AdvanceWeek, QualityCarriesOverCappedByPreviousStage) {
    const auto capped = [&] {
        auto state = play_weeks(configure(start()), 3);
        state["project"]["stages"]["script"]["result"]["quality"] = 10;
        return advance(configure(state, "quality")).at("state");
    }();
    EXPECT_EQ(capped.at("project").at("stages").at("storyboard").at("quality"), 46);
    EXPECT_EQ(capped.at("project").at("stages").at("storyboard").at("work_done"), 11);
    const auto uncapped = advance(configure(play_weeks(configure(start()), 3), "quality")).at("state");
    EXPECT_EQ(uncapped.at("project").at("stages").at("storyboard").at("quality"), 65);  // 42×60%+40 封顶
}
TEST(AdvanceWeek, DeadlineAndBankruptcyAndTimeLimit) {
    auto state = configure(start());
    state["project"]["deadline_week"] = 2;
    state["project"]["offer"]["duration_weeks"] = 2;
    const auto late = play_weeks(state, 2);
    EXPECT_EQ(late.at("phase"), "project_ready");
    EXPECT_EQ(late.at("project").at("delivery_reason"), "deadline");
    EXPECT_EQ(late.at("company").at("week"), 2);
    EXPECT_EQ(late.at("project").at("stages").at("script").at("work_done"), 20);

    auto broke = configure(start()); broke["company"]["funds"] = 209999;
    const auto eventless = advance(broke).at("state");
    EXPECT_EQ(eventless.at("company").at("status"), "closing");
    EXPECT_EQ(eventless.at("company").at("end_reason"), "bankrupt");
    EXPECT_EQ(eventless.at("phase"), "project_ready");
    EXPECT_EQ(eventless.at("project").at("delivery_reason"), "company_closed");
    EXPECT_EQ(eventless.at("company").at("funds"), 209999);
    EXPECT_EQ(eventless.at("company").at("week"), 0);
    EXPECT_EQ(eventless.at("project").at("stages").at("script").at("work_done"), 0);
    EXPECT_TRUE(eventless.at("preview").is_null());

    auto long_game = initialize(); long_game["company"]["funds"] = 100000000;
    for (int week = 0; week < 519; ++week) long_game = advance(long_game).at("state");
    EXPECT_EQ(long_game.at("company").at("week"), 519);
    EXPECT_EQ(long_game.at("company").at("status"), "running");
    long_game = advance(long_game).at("state");
    EXPECT_EQ(long_game.at("company").at("week"), 520);
    EXPECT_EQ(long_game.at("company").at("status"), "closing");
    EXPECT_EQ(long_game.at("company").at("end_reason"), "time_limit");
    EXPECT_EQ(long_game.at("company").at("funds"), 100000000 - 520 * 180000);
    EXPECT_TRUE(long_game.at("offers").empty());
    expect_error(apc::advance_week(Json{{"state", long_game}}.dump()), "COMPANY_ENDED");
    const auto summary = call(apc::calculate_result, {{"state", long_game}, {"scope", "company"}});
    EXPECT_EQ(summary.at("result").at("weeks"), 520);
    EXPECT_EQ(summary.at("result").at("rating"), "stable");
    EXPECT_TRUE(summary.at("result").at("best_work_id").is_null());
}
TEST(CalculateResult, DeadlinePenaltyGolden) {
    auto state = configure(start());
    state["project"]["deadline_week"] = 2;
    state["project"]["offer"]["duration_weeks"] = 2;
    state = play_weeks(state, 2);
    const auto output = call(apc::calculate_result, {{"state", state}, {"scope", "project"}});
    const auto& receipt = output.at("result");
    EXPECT_EQ(receipt.at("end_reason"), "deadline");
    EXPECT_EQ(receipt.at("quality_score"), 6);
    EXPECT_EQ(receipt.at("commercial_score"), 36);
    EXPECT_EQ(receipt.at("commercial_revenue"), 540000);
    EXPECT_EQ(receipt.at("finance").at("costs").at("penalty"), 800000);
    EXPECT_EQ(receipt.at("profit"), 2780000);
    EXPECT_EQ(receipt.at("id"), "proj_ova_01");
    EXPECT_EQ(receipt.at("team").size(), 4U);
    EXPECT_EQ(output.at("state").at("company").at("funds"), 4780000);
    EXPECT_EQ(output.at("state").at("company").at("reputation"), 95);
    EXPECT_EQ(output.at("state").at("company").at("reputation_log").size(), 1U);
    EXPECT_EQ(output.at("state").at("phase"), "project_settled");
    EXPECT_TRUE(output.at("state").at("project").is_null());
    EXPECT_EQ(output.at("state").at("last_project_id"), "proj_ova_01");
    EXPECT_EQ(output.at("state").at("history").size(), 1U);
    expect_error(apc::calculate_result(Json{{"state", output.at("state")}, {"scope", "project"}}.dump()), "INVALID_PHASE");
}
TEST(CalculateResult, InvariantsAndReturnToMarket) {
    const auto state = play_until_ready(configure(start(), "deadline"));
    EXPECT_GE(state.at("company").at("week"), 1);
    const auto output = call(apc::calculate_result, {{"state", state}, {"scope", "project"}});
    const auto& receipt = output.at("result");
    const auto& settled = output.at("state");
    EXPECT_EQ(receipt.at("profit").get<std::int64_t>(), receipt.at("finance").at("contract_received").get<std::int64_t>() - costs_total(receipt.at("finance")));
    EXPECT_EQ(settled.at("company").at("funds").get<std::int64_t>(), settled.at("company").at("initial_funds").get<std::int64_t>()
        + settled.at("company").at("finance").at("contract_received").get<std::int64_t>() - costs_total(settled.at("company").at("finance")));
    const auto returned = call(apc::apply_decision, {{"state", settled}, {"decision", {{"type", "return_to_market"}}}}).at("state");
    EXPECT_EQ(returned.at("phase"), "idle");
    EXPECT_TRUE(returned.at("last_project_id").is_null());
    EXPECT_EQ(returned.at("offers").size(), 4U);
    EXPECT_EQ(returned.at("seed"), 87628868U);
    for (const auto& offer : returned.at("offers")) EXPECT_NE(offer.at("id").get<std::string>(), std::string("proj_ova_01"));
    expect_error(apc::calculate_result(Json{{"state", start()}, {"scope", "project"}}.dump()), "INVALID_PHASE");
    expect_error(apc::calculate_result(Json{{"state", start()}, {"scope", "company"}}.dump()), "INVALID_PHASE");
    expect_error(apc::calculate_result(Json{{"state", initialize()}, {"scope", "unknown"}}.dump()), "INVALID_INPUT");
    expect_error(apc::calculate_result(Json{{"state", initialize()}, {"scope", "company"}}.dump()), "INVALID_PHASE");
}
namespace {
// 五阶段各 1 工作量、19 周工期：能在截止周前跑完全部阶段，交付原因为 completed。
Json completed_ready(std::uint32_t seed = 12345, const char* id = "dynamic_reputation", int target_quality = 1) {
    auto idle = initialize(seed);
    auto offer = dynamic_offer(id);
    offer["target_quality"] = target_quality;
    idle["offers"][0] = offer;
    expect_validation(idle, true);
    const auto state = call(apc::start_project, {{"state", idle}, {"offer_id", id}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    return play_until_ready(state);
}
// 两周工期配实际需要的周数：必然按 deadline 违约交付，用于覆盖负向变化。
Json deadline_ready(Json idle = initialize()) {
    auto state = configure(call(apc::start_project, {{"state", idle}, {"offer_id", "proj_ova_01"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state"));
    state["project"]["deadline_week"] = 2;
    state["project"]["offer"]["duration_weeks"] = 2;
    return play_weeks(state, 2);
}
Json closed_ready() {
    auto state = play_weeks(configure(start()), 1);
    return call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "end_company"}}}}).at("state");
}
}
TEST(Reputation, InitialValueIsOneHundred) {
    for (auto seed : {0U, 12345U, 0xffffffffU}) {
        const auto state = initialize(seed);
        EXPECT_EQ(state.at("company").at("reputation"), 100);
        expect_validation(state, true);
    }
}
TEST(Reputation, CompletedSettlementAboveTargetAddsTen) {
    const auto ready = completed_ready();
    EXPECT_EQ(ready.at("project").at("delivery_reason"), "completed");
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    EXPECT_GE(output.at("result").at("quality_score"), 1);
    EXPECT_EQ(output.at("state").at("company").at("reputation"), 110);
    expect_validation(output.at("state"), true);
}
TEST(Reputation, CompletedSettlementBelowTargetAddsThree) {
    const auto ready = completed_ready(12345, "dynamic_below_target", 100);
    EXPECT_EQ(ready.at("project").at("delivery_reason"), "completed");
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    EXPECT_LT(output.at("result").at("quality_score"), 100);
    EXPECT_EQ(output.at("state").at("company").at("reputation"), 103);
    expect_validation(output.at("state"), true);
}
TEST(Reputation, DeadlineSettlementSubtractsFive) {
    const auto ready = deadline_ready();
    EXPECT_EQ(ready.at("project").at("delivery_reason"), "deadline");
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    EXPECT_EQ(output.at("state").at("company").at("reputation"), 95);
    expect_validation(output.at("state"), true);
}
TEST(Reputation, ClosedDeliveryHasNoReputationRuleAndStaysUnchanged) {
    const auto ready = closed_ready();
    EXPECT_EQ(ready.at("project").at("delivery_reason"), "company_closed");
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    EXPECT_EQ(output.at("state").at("company").at("reputation"), 100);
    EXPECT_TRUE(output.at("state").at("company").at("reputation_log").empty());
    expect_validation(output.at("state"), true);
}
TEST(Reputation, FloorAtZeroNeverNegative) {
    for (auto start_value : {0, 3, 5}) {
        SCOPED_TRACE(start_value);
        auto ready = deadline_ready();
        ready["company"]["reputation"] = start_value;
        ready["company"]["reputation_log"] = Json::array();
        expect_validation(ready, true);
        const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
        EXPECT_EQ(output.at("state").at("company").at("reputation"), 0);
        expect_validation(output.at("state"), true);
        const auto& log = output.at("state").at("company").at("reputation_log");
        EXPECT_EQ(log.size(), start_value == 0 ? 0U : 1U);
        if (start_value != 0) EXPECT_EQ(log.at(0).at("delta"), -start_value);
    }
}
TEST(Reputation, NoUpperCapBeforeTheSafeIntegerCeiling) {
    for (auto start_value : {max_i - 10, std::int64_t{9007199254740000}}) {
        SCOPED_TRACE(start_value);
        auto ready = completed_ready();
        ready["company"]["reputation"] = start_value;
        ready["company"]["reputation_log"] = Json::array();
        expect_validation(ready, true);
        const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
        EXPECT_EQ(output.at("state").at("company").at("reputation"), start_value + 10);
        expect_validation(output.at("state"), true);
    }
    auto idle = initialize();
    idle["company"]["reputation"] = max_i;
    idle["company"]["reputation_log"] = Json::array();
    expect_validation(idle, true);
}
TEST(Reputation, SafeIntegerCeilingOverflowIsRejectedAtomically) {
    auto ready = completed_ready();
    ready["company"]["reputation"] = max_i;
    ready["company"]["reputation_log"] = Json::array();
    expect_validation(ready, true);
    const auto before = ready.dump();
    expect_error(apc::calculate_result(Json{{"state", ready}, {"scope", "project"}}.dump()), "INVALID_INPUT");
    EXPECT_EQ(ready.dump(), before);
}
TEST(Reputation, InvalidReputationInputsWriteNothing) {
    expect_invalid_mutations(initialize(), {
        [](Json& s) { s["company"]["reputation"] = -1; },
        [](Json& s) { s["company"]["reputation"] = -max_i; },
        [](Json& s) { s["company"]["reputation"] = 1.5; },
        [](Json& s) { s["company"]["reputation"] = nullptr; },
        [](Json& s) { s["company"]["reputation"] = "100"; },
        [](Json& s) { s["company"]["reputation"] = max_i + 1; }
    });
}
TEST(Reputation, DoesNotChangeWithoutASettlement) {
    auto state = initialize();
    for (int week = 1; week <= 8; ++week) {
        state = advance(state).at("state");
        EXPECT_EQ(state.at("company").at("week"), week);
        EXPECT_EQ(state.at("company").at("reputation"), 100);
        EXPECT_TRUE(state.at("company").at("reputation_log").empty());
    }
    const auto producing = play_weeks(configure(start()), 3);
    EXPECT_EQ(producing.at("company").at("week"), 3);
    EXPECT_EQ(producing.at("company").at("reputation"), 100);
    EXPECT_TRUE(producing.at("company").at("reputation_log").empty());
}
TEST(Reputation, LogRecordsReasonAndEffectiveDelta) {
    const auto output = call(apc::calculate_result, {{"state", completed_ready(7)}, {"scope", "project"}});
    const auto& log = output.at("state").at("company").at("reputation_log");
    ASSERT_EQ(log.size(), 1U);
    EXPECT_EQ(log.at(0).at("week"), output.at("state").at("company").at("week"));
    EXPECT_EQ(log.at(0).at("reason"), "project_settled_success");
    EXPECT_EQ(log.at(0).at("delta"), 10);
    EXPECT_EQ(log.at(0).at("reputation_after"), 110);
    const auto below = call(apc::calculate_result, {{"state", completed_ready(7, "dynamic_log_below", 100)}, {"scope", "project"}});
    EXPECT_EQ(below.at("state").at("company").at("reputation_log").at(0).at("reason"), "project_settled_below_target");
    EXPECT_EQ(below.at("state").at("company").at("reputation_log").at(0).at("delta"), 3);
    const auto late = call(apc::calculate_result, {{"state", deadline_ready()}, {"scope", "project"}});
    EXPECT_EQ(late.at("state").at("company").at("reputation_log").at(0).at("reason"), "project_settled_deadline");
    EXPECT_EQ(late.at("state").at("company").at("reputation_log").at(0).at("delta"), -5);
    expect_validation(late.at("state"), true);
}
TEST(Reputation, LogAccumulatesAcrossProjects) {
    const auto first = call(apc::calculate_result, {{"state", completed_ready()}, {"scope", "project"}}).at("state");
    auto market = call(apc::apply_decision, {{"state", first}, {"decision", {{"type", "return_to_market"}}}}).at("state");
    EXPECT_EQ(market.at("company").at("reputation_log").size(), 1U);
    market["offers"][0] = dynamic_offer("dynamic_reputation_second");
    expect_validation(market, true);
    const auto again = call(apc::start_project, {{"state", market}, {"offer_id", "dynamic_reputation_second"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    const auto output = call(apc::calculate_result, {{"state", play_until_ready(again)}, {"scope", "project"}});
    const auto& log = output.at("state").at("company").at("reputation_log");
    ASSERT_EQ(log.size(), 2U);
    EXPECT_EQ(log.at(1).at("reason"), "project_settled_success");
    EXPECT_EQ(log.at(1).at("reputation_after"), 120);
    EXPECT_GE(log.at(1).at("week").get<std::int64_t>(), log.at(0).at("week").get<std::int64_t>());
    EXPECT_EQ(output.at("state").at("company").at("reputation"), 120);
    expect_validation(output.at("state"), true);
}
TEST(Reputation, MissingLogIsAValidLegacySaveAndRegrowsOnSettlement) {
    auto ready = deadline_ready();
    ready["company"].erase("reputation_log");
    expect_validation(ready, true);
    // optional 字段只有缺席与数组两种合法写法，null 不是"没有历史"的合法拼写（同 scout_pity）。
    auto nulled = ready;
    nulled["company"]["reputation_log"] = nullptr;
    expect_invalid_state(nulled);
    // 空账本只表示没有记账，校验器不会用它反推声望应当是多少。
    auto blank = ready;
    blank["company"]["reputation_log"] = Json::array();
    expect_validation(blank, true);
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    const auto& log = output.at("state").at("company").at("reputation_log");
    ASSERT_EQ(log.size(), 1U);
    EXPECT_EQ(log.at(0).at("reason"), "project_settled_deadline");
    EXPECT_EQ(log.at(0).at("reputation_after"), 95);
    expect_validation(output.at("state"), true);
    // 初始值调整之前写出的存档（声望 0、无日志）仍然合法并继续记账。
    auto legacy = deadline_ready();
    legacy["company"]["reputation"] = 0;
    legacy["company"].erase("reputation_log");
    expect_validation(legacy, true);
    EXPECT_EQ(call(apc::calculate_result, {{"state", legacy}, {"scope", "project"}}).at("state").at("company").at("reputation"), 0);
}
TEST(Reputation, LogTamperingIsRejectedWithoutAnyWrite) {
    const auto settled = call(apc::calculate_result, {{"state", completed_ready()}, {"scope", "project"}}).at("state");
    auto base = settled;
    base["company"]["reputation"] = 120;
    base["company"]["reputation_log"].push_back({{"week", 5}, {"reason", "project_settled_success"}, {"delta", 10}, {"reputation_after", 120}});
    expect_validation(base, true);
    expect_invalid_mutations(base, {
        [](Json& s) { s["company"]["reputation_log"] = nullptr; },
        [](Json& s) { s["company"]["reputation_log"] = Json::object(); },
        [](Json& s) { s["company"]["reputation_log"] = Json::array({Json::object()}); },
        [](Json& s) { s["company"]["reputation_log"][0].erase("reason"); },
        [](Json& s) { s["company"]["reputation_log"][0].erase("delta"); },
        [](Json& s) { s["company"]["reputation_log"][0]["reason"] = ""; },
        [](Json& s) { s["company"]["reputation_log"][0]["reason"] = nullptr; },
        [](Json& s) { s["company"]["reputation_log"][0]["delta"] = 0; },
        [](Json& s) { s["company"]["reputation_log"][0]["delta"] = 1.5; },
        [](Json& s) { s["company"]["reputation_log"][0]["delta"] = max_i + 1; },
        [](Json& s) { s["company"]["reputation_log"][0]["week"] = -1; },
        [](Json& s) { s["company"]["reputation_log"][0]["week"] = 521; },
        [](Json& s) { s["company"]["reputation_log"][0]["reputation_after"] = 119; },
        [](Json& s) { s["company"]["reputation_log"][0]["reputation_after"] = -1; },
        // 末笔必须等于当前声望，且逐笔前后值衔接。
        [](Json& s) { s["company"]["reputation"] = 121; },
        [](Json& s) { s["company"]["reputation_log"][1]["reputation_after"] = 131; },
        [](Json& s) { s["company"]["reputation_log"][1]["delta"] = 11; },
        // 周次只能前进。
        [](Json& s) { s["company"]["reputation_log"][1]["week"] = 4; },
        // 追加序列只能挂在末尾：把后一笔插到前面会打断周次与前后值衔接。
        [](Json& s) { auto entry = s["company"]["reputation_log"][1]; s["company"]["reputation_log"].erase(1); s["company"]["reputation_log"].insert(s["company"]["reputation_log"].begin(), entry); },
        // 声望降到钳制线以下没有合法记录可表达。
        [](Json& s) { s["company"]["reputation"] = 110; s["company"]["reputation_log"][1]["reputation_after"] = 110; s["company"]["reputation_log"][1]["delta"] = 0; }
    });
}
TEST(Reputation, SameSeedAndActionsProduceSameResult) {
    for (auto seed : {0U, 12345U, 0xffffffffU}) {
        const auto first = Json::parse(apc::calculate_result(Json{{"state", completed_ready(seed)}, {"scope", "project"}}.dump()));
        play_until_ready(configure(start(4242)));
        const auto second = Json::parse(apc::calculate_result(Json{{"state", completed_ready(seed)}, {"scope", "project"}}.dump()));
        EXPECT_EQ(first, second) << "seed " << seed;
        EXPECT_EQ(second.at("state").at("company").at("reputation"), 110);
        EXPECT_EQ(second.at("state").at("company").at("reputation_log").size(), 1U);
    }
}
TEST(Endings, VoluntaryEndSettlesPendingProjectThenSummary) {
    auto state = play_weeks(configure(start()), 1);
    state = call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "end_company"}}}}).at("state");
    EXPECT_EQ(state.at("company").at("status"), "closing");
    EXPECT_EQ(state.at("company").at("end_reason"), "voluntary");
    EXPECT_EQ(state.at("phase"), "project_ready");
    EXPECT_EQ(state.at("project").at("delivery_reason"), "company_closed");
    EXPECT_EQ(state.at("company").at("week"), 1);
    state = call(apc::calculate_result, {{"state", state}, {"scope", "project"}}).at("state");
    EXPECT_EQ(state.at("company").at("funds"), 5390000);
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "return_to_market"}}}}.dump()), "COMPANY_ENDED");
    const auto ended = call(apc::calculate_result, {{"state", state}, {"scope", "company"}});
    EXPECT_EQ(ended.at("state").at("phase"), "company_ended");
    EXPECT_EQ(ended.at("state").at("company").at("status"), "ended");
    EXPECT_EQ(ended.at("result").at("reason"), "voluntary");
    EXPECT_EQ(ended.at("result").at("total_projects"), 1);
    EXPECT_EQ(ended.at("result").at("best_work_id"), "proj_ova_01");
    EXPECT_EQ(ended.at("result").at("final_funds"), 5390000);
    EXPECT_EQ(ended.at("result").at("net_cash_change"), 3390000);
    EXPECT_EQ(ended.at("result").at("rating"), "stable");
    EXPECT_EQ(ended.at("state").at("company_result"), ended.at("result"));
    expect_error(apc::calculate_result(Json{{"state", ended.at("state")}, {"scope", "company"}}.dump()), "INVALID_PHASE");
    expect_error(apc::advance_week(Json{{"state", ended.at("state")}}.dump()), "COMPANY_ENDED");
    expect_error(apc::apply_decision(Json{{"state", ended.at("state")}, {"decision", {{"type", "end_company"}}}}.dump()), "COMPANY_ENDED");

    auto idle = call(apc::apply_decision, {{"state", initialize()}, {"decision", {{"type", "end_company"}}}}).at("state");
    EXPECT_EQ(idle.at("phase"), "idle"); EXPECT_TRUE(idle.at("offers").empty());
    idle = call(apc::calculate_result, {{"state", idle}, {"scope", "company"}}).at("state");
    EXPECT_EQ(idle.at("phase"), "company_ended");
    EXPECT_EQ(idle.at("company_result").at("rating"), "small");
    EXPECT_TRUE(idle.at("company_result").at("best_work_id").is_null());
    EXPECT_EQ(idle.at("company_result").at("total_projects"), 0);
}
TEST(Endings, BankruptSettlementGoesNegativeAndSummaryFails) {
    auto state = configure(start()); state["company"]["funds"] = 209999;
    state = advance(state).at("state");
    state = call(apc::calculate_result, {{"state", state}, {"scope", "project"}}).at("state");
    EXPECT_EQ(state.at("company").at("funds"), -190001);
    EXPECT_EQ(state.at("company").at("status"), "closing");
    EXPECT_EQ(state.at("company").at("end_reason"), "bankrupt");
    const auto ended = call(apc::calculate_result, {{"state", state}, {"scope", "company"}});
    EXPECT_EQ(ended.at("result").at("rating"), "failed");
    EXPECT_EQ(ended.at("result").at("reason"), "bankrupt");
    EXPECT_EQ(ended.at("result").at("net_cash_change"), -2190001);
}
TEST(Decisions, M1RejectedActions) {
    const auto state = start();
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "request_extension"}}}}.dump()), "MODE_NOT_ALLOWED");
    expect_error(apc::apply_decision(Json{{"state", initialize()}, {"decision", {{"type", "hire_core"}, {"candidate_id", "cand_01"}}}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", initialize()}, {"decision", {{"type", "hire_temporary"}, {"candidate_id", "cand_01"}}}}.dump()), "INVALID_PHASE");
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "hire_temporary"}, {"candidate_id", "cand_01"}}}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "outsource"}, {"supplier_id", "sup_01"}, {"stage", "script"}}}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", initialize()}, {"decision", {{"type", "request_extension"}}}}.dump()), "INVALID_PHASE");
    expect_error(apc::resolve_event(Json{{"state", state}, {"option_id", "opt_a"}}.dump()), "INVALID_PHASE");
    auto tampered = state; tampered["phase"] = "event_pending"; tampered["pending_event"] = Json::object();
    expect_error(apc::resolve_event(Json{{"state", tampered}, {"option_id", "opt_a"}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "assign"}, {"staff_id", "staff_01"}, {"assignment", "rest"}}}}.dump()), "INVALID_INPUT");

    auto raised = call(apc::apply_decision, {{"state", initialize()}, {"decision", {{"type", "raise_salary"}, {"staff_id", "staff_01"}, {"weekly_salary", 50000}}}}).at("state");
    EXPECT_EQ(raised.at("company").at("staff").at(0).at("weekly_salary"), 50000);
    EXPECT_EQ(raised.at("preview").at("total_cost"), 185000);
    expect_error(apc::apply_decision(Json{{"state", raised}, {"decision", {{"type", "raise_salary"}, {"staff_id", "staff_01"}, {"weekly_salary", 45000}}}}.dump()), "INVALID_INPUT");
    expect_error(apc::apply_decision(Json{{"state", state}, {"decision", {{"type", "raise_salary"}, {"staff_id", "staff_01"}, {"weekly_salary", 60000}}}}.dump()), "INVALID_PHASE");
    expect_error(apc::apply_decision(Json{{"state", initialize()}, {"decision", {{"type", "raise_salary"}, {"staff_id", "staff_99"}, {"weekly_salary", 60000}}}}.dump()), "INVALID_INPUT");
    auto spent = [&] {
        auto s = play_until_ready(configure(start()));
        return call(apc::calculate_result, {{"state", s}, {"scope", "project"}}).at("state");
    }();
    spent = call(apc::apply_decision, {{"state", spent}, {"decision", {{"type", "raise_salary"}, {"staff_id", "staff_02"}, {"weekly_salary", 40000}}}}).at("state");
    EXPECT_EQ(spent.at("company").at("staff").at(1).at("weekly_salary"), 40000);
}
TEST(Determinism, SameSeedSameGameAcrossInterruptions) {
    for (auto seed : {0U, 1U, 7U, 12345U, 0xffffffffU}) {
        const auto first = Json::parse(apc::calculate_result(Json{{"state", play_until_ready(configure(start(seed), "deadline"))}, {"scope", "project"}}.dump()));
        play_until_ready(configure(start(4242), "quality"));
        const auto second = Json::parse(apc::calculate_result(Json{{"state", play_until_ready(configure(start(seed), "deadline"))}, {"scope", "project"}}.dump()));
        EXPECT_EQ(first, second) << "seed " << seed;
    }
}
TEST(Phases, RejectOutOfOrderActions) {
    const auto idle = initialize(), producing = start();
    expect_error(apc::apply_decision(Json{{"state", idle}, {"decision", {{"type", "return_to_market"}}}}.dump()), "INVALID_PHASE");
    expect_error(apc::resolve_event(Json{{"state", idle}}.dump()), "INVALID_PHASE");
    expect_error(apc::start_project(Json{{"state", producing}, {"offer_id", "proj_short_01"}, {"mode", "contract"}, {"investment_percent", 0}}.dump()), "INVALID_PHASE");
    const auto active = configure(producing);
    expect_error(apc::calculate_result(Json{{"state", active}, {"scope", "project"}}.dump()), "INVALID_PHASE");
    const auto ready = play_until_ready(active);
    expect_error(apc::advance_week(Json{{"state", ready}}.dump()), "INVALID_PHASE");
    expect_error(apc::apply_decision(Json{{"state", ready}, {"decision", {{"type", "configure_stage"}, {"stage", "script"}, {"configuration", Json::object()}}}}.dump()), "INVALID_PHASE");
    const auto settled = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}}).at("state");
    expect_error(apc::advance_week(Json{{"state", settled}}.dump()), "INVALID_PHASE");
    expect_error(apc::start_project(Json{{"state", settled}, {"offer_id", "proj_short_01"}, {"mode", "contract"}, {"investment_percent", 0}}.dump()), "INVALID_PHASE");
}
namespace {
Json settledBase() {
    auto state = configure(start(3));
    state["project"]["deadline_week"] = 2;
    state["project"]["offer"]["duration_weeks"] = 2;
    state = play_weeks(state, 2);
    return call(apc::calculate_result, {{"state", state}, {"scope", "project"}}).at("state");
}
}
TEST(Game, ContractFullChainAndMarketRotation) {
    const auto ready = play_until_ready(configure(start()));
    EXPECT_EQ(ready.at("company").at("week"), 14);
    EXPECT_EQ(ready.at("project").at("delivery_reason"), "deadline");
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    auto state = output.at("state");
    EXPECT_EQ(state.at("company").at("funds"), 2260000);
    EXPECT_EQ(costs_total(state.at("company").at("finance")), 3740000);
    state = call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "return_to_market"}}}}).at("state");
    const std::vector<std::string> expected{"proj_short_03", "proj_tv_03", "proj_ova_04", "proj_movie_02"};
    for (std::size_t i = 0; i < expected.size(); ++i) EXPECT_EQ(state.at("offers").at(i).at("id"), expected[i]);
    state = call(apc::start_project, {{"state", state}, {"offer_id", "proj_short_03"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    EXPECT_EQ(state.at("company").at("funds"), 2260000 + 3200000);
    EXPECT_EQ(state.at("project").at("start_week"), 14);
    EXPECT_EQ(state.at("project").at("deadline_week"), 25);
}
TEST(Game, ExhaustedCatalogUsesVariantSuffixes) {
    const auto back = call(apc::apply_decision, {{"state", settledBase()}, {"decision", {{"type", "return_to_market"}}}}).at("state");
    EXPECT_EQ(back.at("offers").at(0).at("id"), "proj_ova_04");
    EXPECT_EQ(back.at("offers").at(1).at("id"), "proj_movie_02");
    EXPECT_EQ(back.at("offers").at(2).at("id"), "proj_ova_01_r2");
    EXPECT_EQ(back.at("offers").at(2).at("contract_budget"), 4000000);
    EXPECT_NE(back.at("offers").at(2).at("name").get<std::string>().find(u8"·再演"), std::string::npos);
    EXPECT_EQ(back.at("offers").at(3).at("id"), "proj_short_01");
}
TEST(Validation, NumericBoundsAndSchema) {
    const std::vector<std::function<void(Json&)>> mutations = {
        [](Json& s) { s["version"] = 2; },
        [](Json& s) { s["company"]["funds"] = -1; },
        [](Json& s) { s["seed"] = 4294967296ULL; },
        [](Json& s) { s["company"]["week"] = 521; },
        [](Json& s) { s["phase"] = "event_pending"; },
        [](Json& s) { s["company"]["end_reason"] = "voluntary"; },
        [](Json& s) { s["company"]["status"] = "closing"; },
        [](Json& s) { s["company"]["status"] = "ended"; },
        [](Json& s) { s["company"]["status"] = "closing"; s["company"]["end_reason"] = "time_limit"; },
        [](Json& s) { s["company"]["staff"][0]["id"] = "staff_99"; },
        [](Json& s) { s["company"]["staff"][0]["weekly_salary"] = -1; },
        [](Json& s) { s["company"]["staff"][0]["morale"] = 101; },
        [](Json& s) { s["company"]["staff"][1]["abilities"]["drawing"] = 101; },
        [](Json& s) { s["company"]["staff"][2]["clues"] = Json::array(); },
        [](Json& s) { s["project"]["mode"] = "committee"; },
        [](Json& s) { s["project"]["investment_percent"] = 5; },
        [](Json& s) { s["project"]["current_stage"] = "unknown"; },
        [](Json& s) { s["project"]["stages"]["postproduction"]["status"] = "ready"; },
        [](Json& s) { s["project"]["stages"]["script"]["work_done"] = 31; },
        [](Json& s) { s["project"]["delivery_reason"] = "completed"; },
        [](Json& s) { s["project"]["extension_count"] = 1; },
        [](Json& s) { s["project"]["committee_pressure"] = Json::object(); },
        [](Json& s) { s["project"]["temporary_staff"] = Json::array({Json::object()}); },
        [](Json& s) { s["project"]["outsourcing"] = Json::array({Json::object()}); },
        [](Json& s) { s["project"]["finance"]["costs"]["events"] = -1; },
        [](Json& s) { s["project"]["finance"]["investment_paid"] = 1; },
        [](Json& s) { s["project"]["finance"]["commercial_share_received"] = 1; },
        [](Json& s) { s["project"]["start_week"] = 3; },
        [](Json& s) { s["project"]["offer"]["contract_budget"] = 1.5; },
        [](Json& s) { s["project"] = nullptr; },
        [](Json& s) { s["pending_event"] = Json::object(); },
        [](Json& s) { s["recruitment_pool"] = Json::array({Json::object()}); },
        [](Json& s) { s["suppliers"] = Json::array({Json::object()}); },
        [](Json& s) { s["preview"] = Json::object(); },
        [](Json& s) { s["company_result"] = Json::object(); },
        [](Json& s) { s["last_project_id"] = "proj_ova_01"; }
    };
    for (const auto& mutate : mutations) {
        auto state = start(); mutate(state);
        for (auto method : {apc::start_project, apc::apply_decision, apc::advance_week, apc::resolve_event, apc::calculate_result})
            expect_error(method(Json{{"state", state}}.dump()), "INVALID_INPUT");
    }
    const std::vector<std::function<void(Json&)>> idle_mutations = {
        [](Json& s) { s["offers"][0]["id"] = ""; },
        [](Json& s) { s["offers"][0]["allowed_modes"] = Json::array({"contract", "contract"}); },
        [](Json& s) { s["offers"][1]["id"] = s["offers"][0]["id"]; },
        [](Json& s) { s["offers"].erase(0); },
        [](Json& s) { s["offers"][2]["contract_budget"] = 1.5; },
        [](Json& s) { s["preview"]["total_cost"] = 99999; }
    };
    for (const auto& mutate : idle_mutations) {
        auto state = initialize(); mutate(state);
        for (auto method : {apc::start_project, apc::apply_decision, apc::advance_week, apc::resolve_event, apc::calculate_result})
            expect_error(method(Json{{"state", state}}.dump()), "INVALID_INPUT");
    }
    const std::vector<std::function<void(Json&)>> settled_mutations = {
        [](Json& s) { s["history"][0]["profit"] = max_i + 1; },
        [](Json& s) { s["history"][0]["id"] = "unknown"; },
        [](Json& s) { s["history"][0]["end_week"] = 999; },
        [](Json& s) { s["history"][0]["previous_work_id"] = "proj_tv_01"; },
        [](Json& s) { s["history"][0]["mode"] = "committee"; },
        [](Json& s) { s["last_project_id"] = nullptr; },
        [](Json& s) { s["phase"] = "idle"; }
    };
    for (const auto& mutate : settled_mutations) {
        auto state = settledBase(); mutate(state);
        for (auto method : {apc::start_project, apc::apply_decision, apc::advance_week, apc::resolve_event, apc::calculate_result})
            expect_error(method(Json{{"state", state}}.dump()), "INVALID_INPUT");
    }
}
TEST(Validation, SafeIntegerBoundariesRemainAtomic) {
    auto idle = initialize(); idle["company"]["funds"] = max_i;
    EXPECT_EQ(advance(idle).at("state").at("company").at("funds"), max_i - 180000);
    auto rich = initialize(); rich["company"]["funds"] = max_i;
    expect_error(apc::start_project(Json{{"state", rich}, {"offer_id", "proj_ova_01"}, {"mode", "contract"}, {"investment_percent", 0}}.dump()), "INVALID_INPUT");
    auto state = start(); state["company"]["week"] = max_i - 1;
    expect_error(apc::advance_week(Json{{"state", state}}.dump()), "INVALID_INPUT");
}
class InvalidInput : public testing::TestWithParam<std::string> {};
TEST_P(InvalidInput, AllSixBoundariesReturnStructuredErrors) {
    for (auto method : {apc::initialize_game, apc::start_project, apc::apply_decision, apc::advance_week, apc::resolve_event, apc::calculate_result})
        EXPECT_NO_THROW(expect_error(method(GetParam()), "INVALID_INPUT"));
}
INSTANTIATE_TEST_SUITE_P(JsonAndSchema, InvalidInput, testing::Values(
    "", "{", "undefined", "null", "true", "42", "\"text\"", "[]", "{}",
    R"({"seed":-1})", R"({"seed":4294967296})", R"({"seed":18446744073709551615})",
    R"({"seed":18446744073709551616})", R"({"seed":1.5})", R"({"seed":1.0})", R"({"seed":1e0})",
    R"({"seed":"1"})", R"({"seed":true})", R"({"seed":null})", R"({"seed":[]})", R"({"seed":{}})",
    R"({"seed":1e1000})", R"({"seed":NaN})", R"({"seed":1} trailing)", R"({"seed":1,})"
));
TEST(Validation, InvalidUtf8IsCaught) {
    std::string input = R"({"seed":1,"extra":")"; input += static_cast<char>(0xff); input += "\"}";
    expect_error(apc::initialize_game(input), "INVALID_INPUT");
}

TEST(ValidatorCompatibility, DynamicRosterSizesAndFieldsAreNotCatalogBound) {
    for (int count : {0, 1, 4, 7}) {
        SCOPED_TRACE(count);
        auto state = initialize();
        state["company"]["staff"] = Json::array();
        for (int i = 0; i < count; ++i) state["company"]["staff"].push_back(dynamic_staff("creator_" + std::to_string(i)));
        update_salary_preview(state);
        expect_validation(state, true);
        const auto output = advance(state);
        EXPECT_EQ(output.at("report").at("costs").at("salary"), count * 1000);
        EXPECT_EQ(output.at("state").at("company").at("funds"), 2000000 - 30000 - count * 1000);
        expect_validation(output.at("state"), true);
    }
    auto state = initialize();
    state["company"]["staff"][0]["id"] = "staff_99";
    state["company"]["staff"][0]["weekly_salary"] = 1000;
    state["company"]["staff"][1]["abilities"]["drawing"] = 1;
    update_salary_preview(state);
    expect_validation(state, true);
    auto producing = start();
    producing["project"]["finance"]["costs"]["events"] = 1;
    expect_validation(producing, true);
}

TEST(ValidatorCompatibility, StaffFieldBoundsAndEmploymentConstraints) {
    auto state = start();
    state["company"]["staff"].push_back(dynamic_staff("extra_core"));
    auto& person = state["company"]["staff"].back();
    person["weekly_salary"] = max_i - 180000;
    person["clues"] = Json::array({"One clue"});
    person["traits"] = Json::array();
    for (auto ability : apc::rules::abilities) {
        person["abilities"][ability] = 100;
        person["potential"][ability] = 100;
        person["experience"][ability] = max_i;
    }
    expect_validation(state, true);
    person = dynamic_staff("extra_core");
    expect_invalid_mutations(state, {
        [](Json& s) { s["company"]["staff"].back()["id"] = " "; },
        [](Json& s) { s["company"]["staff"].push_back(s["company"]["staff"].back()); },
        [](Json& s) { s["company"]["staff"].back()["name"] = ""; },
        [](Json& s) { s["company"]["staff"].back()["role"] = "producer"; },
        [](Json& s) { s["company"]["staff"].back()["employment"] = "temporary"; s["company"]["staff"].back()["weekly_salary"] = 0; },
        [](Json& s) { s["company"]["staff"].back()["project_fee"] = 1; },
        [](Json& s) { s["company"]["staff"].back()["weekly_salary"] = -1; },
        [](Json& s) { s["company"]["staff"].back()["abilities"]["drawing"] = 101; },
        [](Json& s) { s["company"]["staff"].back()["potential"]["drawing"] = 0; },
        [](Json& s) { s["company"]["staff"].back()["potential"]["drawing"] = 101; },
        [](Json& s) { s["company"]["staff"].back()["experience"]["drawing"] = -1; },
        [](Json& s) { s["company"]["staff"].back()["experience"]["drawing"] = max_i + 1; },
        [](Json& s) { s["company"]["staff"].back()["revealed_potential"]["drawing"] = 1; },
        [](Json& s) { s["company"]["staff"].back()["talent_type"] = "legendary"; },
        [](Json& s) { s["company"]["staff"].back()["clues"] = Json::array(); },
        [](Json& s) { s["company"]["staff"].back()["clues"] = Json::array({"a", "b", "c"}); },
        [](Json& s) { s["company"]["staff"].back()["traits"] = Json::array({1}); },
        [](Json& s) { s["company"]["staff"].back()["fatigue"] = -1; },
        [](Json& s) { s["company"]["staff"].back()["morale"] = 101; },
        [](Json& s) { s["company"]["staff"].back()["departure_warning"] = 0; },
        [](Json& s) { s["company"]["staff"].back()["abilities"].erase("planning"); }
    });
}

TEST(ValidatorCompatibility, RecruitmentAcceptsBothEmploymentsWithoutPayroll) {
    auto state = initialize();
    state["recruitment_pool"] = Json::array({dynamic_staff("candidate_core"), dynamic_staff("candidate_temp", "temporary")});
    expect_validation(state, true);
    const auto output = advance(state);
    EXPECT_EQ(output.at("report").at("costs").at("salary"), 150000);
    EXPECT_EQ(output.at("state").at("company").at("funds"), 1820000);
    expect_validation(output.at("state"), true);
    expect_invalid_mutations(state, {
        [](Json& s) { s["recruitment_pool"][0]["project_fee"] = 1; },
        [](Json& s) { s["recruitment_pool"][0]["weekly_salary"] = -1; },
        [](Json& s) { s["recruitment_pool"][1]["weekly_salary"] = 1; },
        [](Json& s) { s["recruitment_pool"][1]["project_fee"] = -1; },
        [](Json& s) { s["recruitment_pool"].push_back(s["recruitment_pool"][0]); },
        [](Json& s) { s["recruitment_pool"][0]["id"] = s["company"]["staff"][0]["id"]; }
    });
}

TEST(ValidatorCompatibility, TemporaryAndCoreConfigurationReferencesAreGlobal) {
    auto state = start();
    state["company"]["staff"].push_back(dynamic_staff("core_dynamic"));
    state["project"]["temporary_staff"] = Json::array({dynamic_staff("temp_dynamic", "temporary")});
    state["recruitment_pool"] = Json::array({dynamic_staff("pool_core"), dynamic_staff("pool_temp", "temporary")});
    state["project"]["stages"]["script"]["recommended_configuration"] = configuration(Json::array({
        assignment(state.at("company").at("staff").back()), assignment(state.at("project").at("temporary_staff")[0])}));
    expect_validation(state, true);
    const auto active = configure(state);
    expect_validation(active, true);
    expect_invalid_mutations(state, {
        [](Json& s) { s["project"]["temporary_staff"][0]["id"] = "staff_01"; },
        [](Json& s) { s["recruitment_pool"][0]["id"] = "temp_dynamic"; },
        [](Json& s) { s["recruitment_pool"][1]["id"] = "core_dynamic"; },
        [](Json& s) { s["project"]["temporary_staff"].push_back(s["project"]["temporary_staff"][0]); },
        [](Json& s) { s["project"]["temporary_staff"][0]["employment"] = "core"; s["project"]["temporary_staff"][0]["project_fee"] = 0; },
        [](Json& s) { s["project"]["temporary_staff"][0]["weekly_salary"] = 1; },
        [](Json& s) { s["project"]["stages"]["script"]["recommended_configuration"]["assignments"][0]["staff_id"] = "pool_core"; },
        [](Json& s) { s["project"]["stages"]["script"]["recommended_configuration"]["assignments"][0]["role"] = "director"; }
    });
    expect_invalid_mutations(active, {
        [](Json& s) { s["project"]["stages"]["script"]["configuration"]["assignments"][1]["staff_id"] = "missing_temp"; },
        [](Json& s) { s["project"]["stages"]["script"]["configuration"]["assignments"][1]["role"] = "animator"; },
        [](Json& s) { auto& a = s["project"]["stages"]["script"]["configuration"]["assignments"]; a.push_back(a[0]); }
    });
}

TEST(ValidatorCompatibility, DynamicOffersAndTheirOwnFields) {
    auto state = initialize();
    for (int i = 0; i < 4; ++i) state["offers"][i] = dynamic_offer("opportunity_" + std::to_string(i));
    state["offers"][0]["allowed_modes"] = Json::array({"contract", "committee"});
    state["offers"][1]["source"] = "original";
    state["offers"][1]["allowed_modes"] = Json::array({"committee"});
    state["offers"][2]["duration_weeks"] = max_i;
    state["offers"][2]["workloads"]["script"] = max_i;
    expect_invalid_mutations(state, {
        [](Json& s) { s["offers"][0]["id"] = ""; },
        [](Json& s) { s["offers"][0]["name"] = ""; },
        [](Json& s) { s["offers"][0]["source"] = "film"; },
        [](Json& s) { s["offers"][0]["scale"] = "feature"; },
        [](Json& s) { s["offers"][0]["risk"] = "extreme"; },
        [](Json& s) { s["offers"][0]["duration_weeks"] = 0; },
        [](Json& s) { s["offers"][0]["duration_weeks"] = 1.5; },
        [](Json& s) { s["offers"][0]["target_quality"] = 101; },
        [](Json& s) { s["offers"][0]["audience_base"] = -1; },
        [](Json& s) { s["offers"][0]["commercial_potential"] = 101; },
        [](Json& s) { s["offers"][0]["contract_budget"] = 1.5; },
        [](Json& s) { s["offers"][0]["contract_budget"] = -1; },
        [](Json& s) { s["offers"][0]["workloads"]["animation_check"] = 0; },
        [](Json& s) { s["offers"][0]["workloads"].erase("postproduction"); },
        [](Json& s) { s["offers"][0]["allowed_modes"] = Json::array(); },
        [](Json& s) { s["offers"][0]["allowed_modes"] = Json::array({"contract", "contract"}); },
        [](Json& s) { s["offers"][1]["allowed_modes"] = Json::array({"contract", "committee"}); },
        [](Json& s) { s["offers"][0]["previous_work_id"] = s["offers"][0]["id"]; },
        [](Json& s) { s["offers"][0]["previous_work_id"] = "missing_work"; },
        [](Json& s) { s["offers"][1]["id"] = s["offers"][0]["id"]; },
        [](Json& s) { s["offers"].push_back(dynamic_offer("fifth")); }
    });
    for (std::int64_t total : {std::int64_t{0}, std::int64_t{4}, std::int64_t{5}, max_i}) {
        auto bounded = state;
        bounded["offers"][0]["contract_budget"] = total;
        expect_validation(bounded, true);
    }
}

TEST(ValidatorCompatibility, OptionalOfferCompanyAndCostFields) {
    auto state = initialize();
    state["company"]["scout_pity"] = {{"since_sr", 0}, {"since_ssr", max_i}};
    auto& offer = state["custom_offer"];
    offer = dynamic_offer("customized");
    offer["origin"] = "custom";
    offer["style"] = "meme";
    offer["min_reputation"] = 0;
    offer["allowed_modes"] = Json::array({"contract", "committee"});
    offer["committee_members"] = Json::array({committee_member("publisher_a", "publisher"), committee_member("publisher_b", "music")});
    offer["channel_potentials"] = {{"bd", 0}, {"publisher", 100}, {"toy", 20}, {"music", 30}, {"tv_broadcast", 40}};
    offer["required_works"] = Json::array({{{"rating", "A"}}, {{"rating", "A"}, {"source", "game"}}});
    state["offers"][2]["min_reputation"] = 200;
    state["offers"][3]["min_reputation"] = 300;
    state["company"]["finance"]["costs"]["development"] = 123;
    state["company"]["finance"]["costs"]["distribution"] = 456;
    expect_invalid_mutations(state, {
        [](Json& s) { s["company"]["scout_pity"] = nullptr; },
        [](Json& s) { s["company"]["scout_pity"]["since_sr"] = -1; },
        [](Json& s) { s["company"]["scout_pity"].erase("since_ssr"); },
        [](Json& s) { s["custom_offer"]["origin"] = "unknown"; },
        [](Json& s) { s["custom_offer"]["style"] = nullptr; },
        [](Json& s) { s["custom_offer"]["style"] = "unknown"; },
        [](Json& s) { s["custom_offer"]["origin"] = "market"; },
        [](Json& s) { s["custom_offer"]["scale"] = "tv"; },
        [](Json& s) { s["custom_offer"]["min_reputation"] = -1; },
        [](Json& s) { s["offers"][1]["min_reputation"] = 1000; },
        [](Json& s) { s["custom_offer"]["committee_members"] = Json::array(); },
        [](Json& s) { s["custom_offer"]["allowed_modes"] = Json::array({"contract"}); },
        [](Json& s) { s["custom_offer"]["committee_members"][1]["id"] = "publisher_a"; },
        [](Json& s) { s["custom_offer"]["committee_members"][0]["channel"] = "bd"; },
        [](Json& s) { s["custom_offer"]["committee_members"][0]["share_percent"] = 50; },
        [](Json& s) { s["custom_offer"]["channel_potentials"].erase("bd"); },
        [](Json& s) { s["custom_offer"]["channel_potentials"]["toy"] = 101; },
        [](Json& s) { s["custom_offer"]["required_works"] = Json::array(); },
        [](Json& s) { s["custom_offer"]["required_works"][0]["rating"] = "SS"; },
        [](Json& s) { s["custom_offer"]["required_works"][0]["source"] = "film"; },
        [](Json& s) { auto& r = s["custom_offer"]["required_works"]; r.push_back(r[0]); },
        [](Json& s) { s["company"]["finance"]["costs"]["development"] = -1; },
        [](Json& s) { s["company"]["finance"]["costs"]["distribution"] = max_i + 1; }
    });
    for (auto origin : {"market", "custom", "incoming", "proposal"}) {
        auto valid = initialize();
        auto candidate = dynamic_offer("origin_variant");
        candidate["origin"] = origin;
        candidate["style"] = "normal";
        if (std::string(origin) == "custom") valid["custom_offer"] = candidate;
        else if (std::string(origin) == "proposal") {
            candidate["source"] = "original";
            candidate["allowed_modes"] = Json::array({"committee"});
            valid["pending_proposal"] = candidate;
        } else valid["offers"][0] = candidate;
        expect_validation(valid, true);
    }
    offer["style"] = "ai";
    offer["scale"] = "movie";
    offer["channel_potentials"] = {{"bd", 50}};
    expect_validation(state, true);
}

TEST(ValidatorCompatibility, SuppliersAndTasksValidateFieldsAndReferences) {
    auto state = start();
    state["suppliers"] = Json::array({supplier()});
    state["project"]["outsourcing"] = Json::array({outsource_task()});
    expect_invalid_mutations(state, {
        [](Json& s) { s["suppliers"][0]["id"] = ""; },
        [](Json& s) { s["suppliers"][0]["name"] = ""; },
        [](Json& s) { s["suppliers"].push_back(s["suppliers"][0]); },
        [](Json& s) { s["suppliers"][0]["specialties"] = Json::array(); },
        [](Json& s) { s["suppliers"][0]["specialties"] = Json::array({"planning", "planning"}); },
        [](Json& s) { s["suppliers"][0]["specialties"] = Json::array({"director"}); },
        [](Json& s) { s["suppliers"][0]["capacity"] = 0; },
        [](Json& s) { s["suppliers"][0]["speed"] = 0; },
        [](Json& s) { s["suppliers"][0]["quality"] = 101; },
        [](Json& s) { s["suppliers"][0]["unit_price"] = -1; },
        [](Json& s) { s["suppliers"][0]["reliability"] = -1; },
        [](Json& s) { s["suppliers"][0]["unlocked"] = 1; },
        [](Json& s) { s["suppliers"][0]["unlocked"] = false; },
        [](Json& s) { s["project"]["outsourcing"][0]["supplier_id"] = "missing_supplier"; },
        [](Json& s) { s["project"]["outsourcing"][0]["ability"] = "drawing"; },
        [](Json& s) { s["project"]["outsourcing"].push_back(s["project"]["outsourcing"][0]); },
        [](Json& s) { s["project"]["outsourcing"][0]["id"] = ""; },
        [](Json& s) { s["project"]["outsourcing"][0]["stage"] = "editing"; },
        [](Json& s) { s["project"]["outsourcing"][0]["ability"] = "director"; },
        [](Json& s) { s["project"]["outsourcing"][0]["mode"] = "rush"; },
        [](Json& s) { s["project"]["outsourcing"][0]["status"] = "pending"; },
        [](Json& s) { s["project"]["outsourcing"][0]["work_total"] = 0; },
        [](Json& s) { s["project"]["outsourcing"][0]["work_done"] = 11; },
        [](Json& s) { s["project"]["outsourcing"][0]["work_done"] = -1; },
        [](Json& s) { s["project"]["outsourcing"][0]["status"] = "delivered"; },
        [](Json& s) { s["project"]["outsourcing"][0]["fee_paid"] = -1; },
        [](Json& s) { s["project"]["outsourcing"][0]["due_week"] = -1; }
    });
    for (auto status : {"active", "delivered", "failed"}) {
        auto valid = state;
        valid["project"]["outsourcing"][0]["status"] = status;
        valid["project"]["outsourcing"][0]["work_done"] = 10;
        valid["project"]["outsourcing"][0]["mode"] = "emergency";
        expect_validation(valid, true);
    }
    state["project"]["outsourcing"] = Json::array();
    state["suppliers"][0]["unlocked"] = false;
    state["suppliers"][0]["unit_price"] = 0;
    state["suppliers"][0]["quality"] = 0;
    state["suppliers"][0]["capacity"] = max_i;
    state["suppliers"][0]["speed"] = max_i;
    expect_validation(state, true);
}

TEST(ValidatorCompatibility, CommitteeOmissionAndMemberChannelRules) {
    for (int investment : {10, 30, 100}) {
        auto state = start();
        make_committee(state, investment);
        expect_validation(state, true);
        state["project"]["committee"] = Json::array();
        expect_invalid_state(state);
    }
    auto state = start();
    make_committee(state);
    state["project"]["committee"] = Json::array({committee_member("partner_a", "publisher"), committee_member("partner_b", "music")});
    state["project"]["tv_service"] = {{"purchased_week", 0}, {"cost", 12345}};
    state["project"]["finance"]["costs"]["distribution"] = 12345;
    expect_invalid_mutations(state, {
        [](Json& s) { s["project"]["committee"] = nullptr; },
        [](Json& s) { s["project"]["committee"][0]["channel"] = "bd"; },
        [](Json& s) { s["project"]["committee"][0]["channels"] = Json::array({"music"}); },
        [](Json& s) { s["project"]["committee"][1]["id"] = "partner_a"; },
        [](Json& s) { s["project"]["investment_percent"] = 9; },
        [](Json& s) { s["project"]["investment_percent"] = 101; },
        [](Json& s) { s["project"]["investment_percent"] = 30.5; },
        [](Json& s) { s["project"]["committee_pressure"] = nullptr; },
        [](Json& s) { s["project"]["committee_pressure"] = 101; },
        [](Json& s) { s["project"]["extension_count"] = 2; },
        [](Json& s) { s["project"]["tv_service"]["cost"] = 0; },
        [](Json& s) { s["project"]["tv_service"]["purchased_week"] = 521; }
    });
    state["project"]["extension_count"] = 1;
    state["project"]["committee_pressure"] = 100;
    state["project"]["tv_service"] = nullptr;
    expect_validation(state, true);
    for (bool explicit_null : {false, true}) {
        auto contract = start();
        if (explicit_null) {
            contract["project"]["committee"] = nullptr;
            contract["project"]["tv_service"] = nullptr;
        } else {
            contract["project"].erase("committee");
            contract["project"].erase("tv_service");
        }
        expect_invalid_mutations(contract, {
            [](Json& s) { s["project"]["committee"] = Json::array(); },
            [](Json& s) { s["project"]["committee"] = Json::array({committee_member("partner", "toy")}); },
            [](Json& s) { s["project"]["tv_service"] = {{"purchased_week", 0}, {"cost", 1}}; }
        });
    }
}

TEST(ValidatorCompatibility, OptionalOfferSlotsAreIdleOnlyAndGloballyUnique) {
    auto state = initialize();
    state["custom_offer"] = dynamic_offer("custom_slot");
    state["custom_offer"]["origin"] = "custom";
    state["pending_proposal"] = dynamic_offer("proposal_slot");
    state["pending_proposal"]["origin"] = "proposal";
    state["pending_proposal"]["source"] = "original";
    state["pending_proposal"]["allowed_modes"] = Json::array({"committee"});
    expect_invalid_mutations(state, {
        [](Json& s) { s["custom_offer"]["origin"] = "market"; },
        [](Json& s) { s["pending_proposal"]["origin"] = "custom"; },
        [](Json& s) { s["pending_proposal"]["source"] = "game"; },
        [](Json& s) { s["custom_offer"]["id"] = s["offers"][0]["id"]; },
        [](Json& s) { s["pending_proposal"]["id"] = s["offers"][0]["id"]; },
        [](Json& s) { s["pending_proposal"]["id"] = s["custom_offer"]["id"]; }
    });
    for (const char* id : {"proj_ova_01", "custom_slot"}) {
        const auto started = call(apc::start_project, {{"state", state}, {"offer_id", id}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
        EXPECT_TRUE(started.at("custom_offer").is_null());
        EXPECT_TRUE(started.at("pending_proposal").is_null());
        expect_validation(started, true);
        for (auto slot : {"custom_offer", "pending_proposal"}) {
            auto invalid = started;
            invalid[slot] = state.at(slot);
            expect_invalid_state(invalid);
        }
    }
    const auto closed = call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "end_company"}}}}).at("state");
    EXPECT_TRUE(closed.at("custom_offer").is_null());
    EXPECT_TRUE(closed.at("pending_proposal").is_null());
    expect_validation(closed, true);
    for (auto slot : {"custom_offer", "pending_proposal"}) {
        auto invalid = closed;
        invalid[slot] = state.at(slot);
        expect_invalid_state(invalid);
    }
    state["custom_offer"] = nullptr;
    state["pending_proposal"] = nullptr;
    expect_validation(state, true);
}

namespace {
Json snapshot_history() {
    auto state = play_weeks(configure(start()), 3);
    state = call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "end_company"}}}}).at("state");
    state = call(apc::calculate_result, {{"state", state}, {"scope", "project"}}).at("state");
    state["company"]["status"] = "running";
    state["company"]["end_reason"] = nullptr;
    state["company"]["staff"] = Json::array();
    auto& work = state["history"][0];
    work["id"] = "archived_dynamic";
    state["last_project_id"] = work.at("id");
    const auto rename_team = [](Json& team) {
        for (auto& member : team) {
            member["staff_id"] = "retired_" + member.at("staff_id").get<std::string>();
            member["employment"] = "temporary";
        }
    };
    rename_team(work["team"]);
    for (auto stage : apc::rules::stages) {
        auto& snapshot = work["stages"][stage];
        if (!snapshot.at("configuration").is_null()) {
            for (auto& a : snapshot["configuration"]["assignments"]) a["staff_id"] = "retired_" + a.at("staff_id").get<std::string>();
        }
        if (!snapshot.at("result").is_null()) rename_team(snapshot["result"]["team"]);
    }
    return state;
}
}

TEST(ValidatorCompatibility, HistoricalSnapshotsDoNotRequireCurrentRosterOrCatalog) {
    auto state = snapshot_history();
    state["history"][0]["stages"]["script"]["work_done"] = 123456;
    state["history"][0]["stages"]["script"]["result"]["quality"] = 7;
    expect_invalid_mutations(state, {
        [](Json& s) { s["history"][0]["team"].push_back(s["history"][0]["team"][0]); },
        [](Json& s) { s["history"][0]["team"][0]["staff_id"] = ""; },
        [](Json& s) { s["history"][0]["team"][0]["name"] = ""; },
        [](Json& s) { s["history"][0]["team"][0]["employment"] = "freelance"; },
        [](Json& s) { s["history"][0]["team"][0]["role"] = "producer"; },
        [](Json& s) { s["history"][0]["team"][0]["abilities"]["planning"] = 101; },
        [](Json& s) { s["history"][0]["team"][0]["abilities"].erase("animation"); },
        [](Json& s) { auto& t = s["history"][0]["stages"]["script"]["result"]["team"]; t.push_back(t[0]); },
        [](Json& s) { s["history"][0]["stages"]["script"]["result"]["team"][0]["staff_id"] = "not_in_work_team"; },
        [](Json& s) { s["history"][0]["stages"]["script"]["configuration"]["assignments"][0]["staff_id"] = "not_in_snapshot"; },
        [](Json& s) { s["history"][0]["stages"]["script"]["configuration"]["assignments"][0]["role"] = "animator"; },
        [](Json& s) { s["history"][0]["stages"]["script"]["result"]["weeks_spent"] = 0; },
        [](Json& s) { s["history"][0]["stages"]["script"]["result"]["issues"] = Json::array({1}); },
        [](Json& s) { s["history"][0]["stages"]["script"]["result"]["costs"]["temporary"] = -1; },
        [](Json& s) { s["history"][0]["stages"]["key_animation"]["status"] = "ready"; },
        [](Json& s) { s["history"][0]["stages"]["storyboard"]["status"] = "pending"; },
        [](Json& s) { s["history"][0]["end_reason"] = "completed"; },
        [](Json& s) { s["history"][0]["stages"].erase("animation_check"); }
    });
    state["history"][0]["team"] = Json::array();
    for (auto stage : apc::rules::stages) {
        auto& snapshot = state["history"][0]["stages"][stage];
        if (!snapshot.at("configuration").is_null()) snapshot["configuration"]["assignments"] = Json::array();
        if (!snapshot.at("result").is_null()) snapshot["result"]["team"] = Json::array();
    }
    expect_validation(state, true);
    auto current = play_weeks(configure(start()), 3);
    current["company"]["staff"] = Json::array();
    current["project"]["stages"]["storyboard"]["recommended_configuration"] = configuration();
    expect_validation(current, true);
    current["project"]["stages"]["script"]["configuration"] = configuration();
    current["project"]["stages"]["script"]["result"]["team"] = Json::array();
    expect_validation(current, true);
}

TEST(ValidatorCompatibility, HistoryPreviousReferencesMustBeEarlierAndNonoverlapping) {
    auto state = snapshot_history();
    auto sequel = state.at("history")[0];
    sequel["id"] = "sequel_dynamic";
    sequel["previous_work_id"] = "archived_dynamic";
    sequel["start_week"] = 3;
    sequel["end_week"] = 6;
    state["history"].push_back(sequel);
    state["last_project_id"] = "sequel_dynamic";
    state["company"]["week"] = 6;
    expect_invalid_mutations(state, {
        [](Json& s) { s["history"][0]["previous_work_id"] = "sequel_dynamic"; },
        [](Json& s) { s["history"][1]["previous_work_id"] = "sequel_dynamic"; },
        [](Json& s) { s["history"][1]["previous_work_id"] = "missing_work"; },
        [](Json& s) { s["history"][1]["start_week"] = 2; },
        [](Json& s) { s["history"][1]["end_week"] = 7; },
        [](Json& s) { s["history"][1]["end_week"] = 2; },
        [](Json& s) { auto first = s["history"][0]; s["history"][0] = s["history"][1]; s["history"][1] = first; },
        [](Json& s) { s["history"].push_back(s["history"][0]); }
    });
    auto market = initialize();
    market["company"]["week"] = 6;
    market["history"] = state.at("history");
    market["offers"][0] = dynamic_offer("next_dynamic");
    market["offers"][0]["previous_work_id"] = "sequel_dynamic";
    update_salary_preview(market);
    expect_invalid_mutations(market, {
        [](Json& s) { s["offers"][0]["id"] = "archived_dynamic"; },
        [](Json& s) { s["offers"][0]["previous_work_id"] = "future_work"; },
        [](Json& s) { s["custom_offer"] = dynamic_offer("archived_dynamic"); s["custom_offer"]["origin"] = "custom"; },
        [](Json& s) { s["pending_proposal"] = dynamic_offer("archived_dynamic"); s["pending_proposal"]["origin"] = "proposal"; s["pending_proposal"]["source"] = "original"; s["pending_proposal"]["allowed_modes"] = Json::array({"committee"}); }
    });
    const auto project = call(apc::start_project, {{"state", market}, {"offer_id", "next_dynamic"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    expect_invalid_mutations(project, {
        [](Json& s) { s["project"]["start_week"] = 5; },
        [](Json& s) { s["project"]["offer"]["id"] = "archived_dynamic"; },
        [](Json& s) { s["project"]["offer"]["previous_work_id"] = "future_work"; }
    });
}

TEST(ValidatorCompatibility, HistoricalOptionalMetadataAndChannelAccounting) {
    auto state = snapshot_history();
    auto& work = state["history"][0];
    work["origin"] = "custom";
    work["style"] = "meme";
    work["scale"] = "short";
    work["rating"] = "S";
    work["finance"]["costs"]["development"] = 11;
    work["finance"]["costs"]["distribution"] = 12;
    work["stages"]["script"]["result"]["costs"]["development"] = 13;
    work["stages"]["script"]["result"]["costs"]["distribution"] = 14;
    work["channel_breakdown"] = Json::array({{{"channel", "bd"}, {"revenue", work.at("commercial_revenue").get<std::int64_t>() - 100}, {"company_received", 0}},
        {{"channel", "publisher"}, {"revenue", 100}, {"company_received", 0}}});
    expect_invalid_mutations(state, {
        [](Json& s) { s["history"][0]["origin"] = "market"; },
        [](Json& s) { s["history"][0]["scale"] = "tv"; },
        [](Json& s) { s["history"][0]["style"] = "experimental"; },
        [](Json& s) { s["history"][0]["rating"] = "SS"; },
        [](Json& s) { s["history"][0]["channel_breakdown"] = Json::array(); },
        [](Json& s) { s["history"][0]["channel_breakdown"][0]["channel"] = "music"; },
        [](Json& s) { s["history"][0]["channel_breakdown"][1]["channel"] = "bd"; },
        [](Json& s) { s["history"][0]["channel_breakdown"][1]["revenue"] = 101; },
        [](Json& s) { s["history"][0]["channel_breakdown"][1]["company_received"] = 1; },
        [](Json& s) { s["history"][0]["channel_breakdown"][1]["company_received"] = 101; },
        [](Json& s) { s["history"][0]["finance"]["costs"]["development"] = -1; },
        [](Json& s) { s["history"][0]["stages"]["script"]["result"]["costs"]["distribution"] = nullptr; }
    });
    work["mode"] = "committee";
    work["investment_percent"] = 30;
    work["finance"]["commercial_share_received"] = 100;
    work["channel_breakdown"][0]["company_received"] = 100;
    expect_validation(state, true);
}

TEST(ValidatorCompatibility, EventMustMatchAnActiveStageAndHasNoCustomEffects) {
    auto state = configure(start());
    state["phase"] = "event_pending";
    state["pending_event"] = pending_event();
    state["preview"] = nullptr;
    expect_invalid_mutations(state, {
        [](Json& s) { s["pending_event"] = nullptr; },
        [](Json& s) { s["pending_event"]["stage"] = "storyboard"; },
        [](Json& s) { s["project"]["stages"]["script"]["status"] = "ready"; s["project"]["stages"]["script"]["configuration"] = nullptr; },
        [](Json& s) { s["pending_event"]["id"] = ""; },
        [](Json& s) { s["pending_event"]["title"] = ""; },
        [](Json& s) { s["pending_event"]["description"] = ""; },
        [](Json& s) { s["pending_event"]["category"] = "random"; },
        [](Json& s) { s["pending_event"]["trigger"]["metric"] = ""; },
        [](Json& s) { s["pending_event"]["trigger"]["value"] = -max_i - 1; },
        [](Json& s) { s["pending_event"]["trigger"]["threshold"] = max_i + 1; },
        [](Json& s) { s["pending_event"]["trigger"]["value"] = 0.5; },
        [](Json& s) { s["pending_event"]["trigger"].erase("threshold"); },
        [](Json& s) { s["pending_event"]["options"] = Json::array(); },
        [](Json& s) { auto& o = s["pending_event"]["options"]; o.push_back(o[0]); },
        [](Json& s) { s["pending_event"]["options"][0]["label"] = ""; },
        [](Json& s) { s["pending_event"]["options"][0]["cost"] = -1; },
        [](Json& s) { s["pending_event"]["options"][0]["allows_reconfigure"] = 1; },
        [](Json& s) { s["pending_event"]["options"][0]["disabled_reason"] = ""; },
        [](Json& s) { s["pending_event"]["effect"] = {{"funds", 1000000}}; },
        [](Json& s) { s["pending_event"]["options"][0]["effect"] = {{"quality", 100}}; },
        [](Json& s) { s["pending_event"]["options"][0]["effects"] = Json::array({{{"funds", 1000000}}}); }
    });
    for (auto category : {"personnel", "quality", "budget", "schedule"}) {
        state["pending_event"]["category"] = category;
        state["pending_event"]["trigger"]["value"] = -max_i;
        state["pending_event"]["trigger"]["threshold"] = max_i;
        expect_validation(state, true);
    }
    state["pending_event"]["trigger"]["value"] = max_i;
    state["pending_event"]["trigger"]["threshold"] = -max_i;
    expect_validation(state, true);
}

TEST(ValidatorCompatibility, ClosingAndEndedPhaseProjectOfferMatrix) {
    const auto initial = initialize();
    const auto history = settledBase().at("history");
    auto project = start().at("project");
    project["offer"]["id"] = "matrix_project";
    project["delivery_reason"] = "company_closed";
    for (const char* status : {"closing", "ended"}) {
        for (const char* phase : {"idle", "producing", "event_pending", "project_ready", "project_settled", "company_ended"}) {
            for (bool has_project : {false, true}) {
                for (bool has_offers : {false, true}) {
                    SCOPED_TRACE(std::string(status) + "/" + phase + "/project=" + std::to_string(has_project) + "/offers=" + std::to_string(has_offers));
                    auto state = initial;
                    state["company"]["week"] = 2;
                    state["company"]["status"] = status;
                    state["company"]["end_reason"] = "voluntary";
                    state["phase"] = phase;
                    state["project"] = has_project ? project : Json(nullptr);
                    state["offers"] = has_offers ? initial.at("offers") : Json::array();
                    state["preview"] = nullptr;
                    state["history"] = history;
                    if (std::string(phase) == "project_settled" || std::string(phase) == "company_ended") state["last_project_id"] = history[0].at("id");
                    if (std::string(status) == "ended") state["company_result"] = {{"reason", "voluntary"}, {"weeks", 2},
                        {"final_funds", 2000000}, {"net_cash_change", 0}, {"total_projects", 1}, {"best_work_id", history[0].at("id")}, {"rating", "small"}};
                    const bool closing = std::string(status) == "closing";
                    const bool valid = !has_offers && (closing
                        ? (std::string(phase) == "project_ready" ? has_project : !has_project && (std::string(phase) == "idle" || std::string(phase) == "project_settled"))
                        : std::string(phase) == "company_ended" && !has_project);
                    if (valid) expect_validation(state, true);
                    else expect_invalid_state(state);
                }
            }
        }
    }
}

TEST(ValidatorCompatibility, ClosingAndEndedRejectEventsPreviewsAndInconsistentSummaries) {
    const auto idle = call(apc::apply_decision, {{"state", initialize()}, {"decision", {{"type", "end_company"}}}}).at("state");
    const auto ready = call(apc::apply_decision, {{"state", configure(start())}, {"decision", {{"type", "end_company"}}}}).at("state");
    const auto settled = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}}).at("state");
    const auto ended = call(apc::calculate_result, {{"state", settled}, {"scope", "company"}}).at("state");
    for (const auto& base : {idle, ready, settled, ended}) {
        for (bool event : {false, true}) {
            for (bool preview : {false, true}) {
                for (bool offers : {false, true}) {
                    auto state = base;
                    if (event) state["pending_event"] = pending_event();
                    if (preview) state["preview"] = initialize().at("preview");
                    if (offers) state["offers"] = initialize().at("offers");
                    if (!event && !preview && !offers) expect_validation(state, true);
                    else expect_invalid_state(state);
                }
            }
        }
    }
    expect_invalid_mutations(ended, {
        [](Json& s) { s["company_result"] = nullptr; },
        [](Json& s) { s["company_result"]["reason"] = "bankrupt"; },
        [](Json& s) { s["company_result"]["weeks"] = 1; },
        [](Json& s) { s["company_result"]["final_funds"] = 1; },
        [](Json& s) { s["company_result"]["total_projects"] = 0; },
        [](Json& s) { s["company_result"]["best_work_id"] = "missing_work"; },
        [](Json& s) { s["company"]["funds"] = -1; s["company_result"]["final_funds"] = -1; }
    });
    for (auto base : {idle, settled, ended}) {
        base["company"]["end_reason"] = "bankrupt";
        base["company"]["funds"] = -1;
        if (!base.at("company_result").is_null()) {
            base["company_result"]["reason"] = "bankrupt";
            base["company_result"]["final_funds"] = -1;
            base["company_result"]["net_cash_change"] = -2000001;
            base["company_result"]["rating"] = "failed";
        }
        expect_validation(base, true);
    }
}

TEST(DynamicExecution, ConfigureAcceptsDynamicStaffButAdvanceRequiresSpecialtyRules) {
    auto state = start();
    state["company"]["staff"] = Json::array({dynamic_staff("nonstatic_creator")});
    state["project"]["stages"]["script"]["recommended_configuration"] = configuration(Json::array({assignment(state.at("company").at("staff")[0])}));
    expect_validation(state, true);
    const auto configured = configure(state);
    expect_validation(configured, true);
    EXPECT_EQ(configured.at("company").at("funds"), state.at("company").at("funds"));
    expect_mode_blocked(apc::advance_week, {{"state", configured}}, true);
    for (const char* id : {"temp_nonstatic", "staff_01"}) {
        auto temporary = start();
        if (std::string(id) == "staff_01") temporary["company"]["staff"].erase(0);
        temporary["project"]["temporary_staff"] = Json::array({dynamic_staff(id, "temporary")});
        const auto config = configuration(Json::array({assignment(temporary.at("project").at("temporary_staff")[0])}));
        temporary["project"]["stages"]["script"]["recommended_configuration"] = config;
        expect_validation(temporary, true);
        temporary = configure_with(temporary, config);
        expect_validation(temporary, true);
        expect_mode_blocked(apc::advance_week, {{"state", temporary}}, true);
    }
}

TEST(DynamicExecution, UnassignedDynamicStaffRestAndStaticStaffBeyondIndexFourWork) {
    auto state = start();
    const auto known = state.at("company").at("staff")[0];
    state["company"]["staff"] = Json::array();
    for (int i = 0; i < 5; ++i) state["company"]["staff"].push_back(dynamic_staff("resting_" + std::to_string(i)));
    state["company"]["staff"].push_back(known);
    state["project"]["temporary_staff"] = Json::array({dynamic_staff("unassigned_temp", "temporary")});
    state["project"]["finance"]["costs"]["temporary"] = 7500;
    state["company"]["finance"]["costs"]["temporary"] = 7500;
    state["company"]["funds"] = 6000000 - 7500;
    state["project"]["stages"]["script"]["recommended_configuration"] = configuration(Json::array({assignment(known)}));
    state = configure(state);
    expect_validation(state, true);
    const auto output = advance(state);
    const auto& next = output.at("state");
    EXPECT_GT(next.at("project").at("stages").at("script").at("work_done").get<int>(), 0);
    EXPECT_EQ(output.at("report").at("costs").at("salary"), 50000);
    EXPECT_EQ(output.at("report").at("costs").at("temporary"), 0);
    EXPECT_EQ(output.at("report").at("funds_delta"), -110000);
    EXPECT_EQ(next.at("company").at("funds"), 6000000 - 7500 - 110000);
    EXPECT_EQ(next.at("project").at("finance").at("costs").at("temporary"), 7500);
    for (int i = 0; i < 5; ++i) {
        const auto& person = next.at("company").at("staff")[i];
        EXPECT_EQ(person.at("fatigue"), 8);
        EXPECT_EQ(person.at("morale"), 60);
        EXPECT_EQ(person.at("experience"), state.at("company").at("staff")[i].at("experience"));
    }
    EXPECT_EQ(next.at("project").at("temporary_staff")[0].at("experience"), state.at("project").at("temporary_staff")[0].at("experience"));
    expect_validation(next, true);
}

TEST(DynamicExecution, ActiveOutsourcingAndCommitteeGameplayAreExplicitlyBlocked) {
    auto outsourced = configure(start());
    outsourced["suppliers"] = Json::array({supplier()});
    outsourced["project"]["outsourcing"] = Json::array({outsource_task()});
    expect_validation(outsourced, true);
    expect_mode_blocked(apc::advance_week, {{"state", outsourced}});
    for (auto status : {"delivered", "failed"}) {
        auto inactive = outsourced;
        inactive["project"]["outsourcing"][0]["status"] = status;
        inactive["project"]["outsourcing"][0]["work_done"] = 10;
        inactive["project"]["finance"]["costs"]["outsourcing"] = 1230;
        inactive["company"]["finance"]["costs"]["outsourcing"] = 1230;
        inactive["company"]["funds"] = 6000000 - 1230;
        expect_validation(inactive, true);
        const auto output = advance(inactive);
        EXPECT_EQ(output.at("report").at("costs").at("outsourcing"), 0);
        EXPECT_EQ(output.at("report").at("funds_delta"), -210000);
        EXPECT_EQ(output.at("state").at("company").at("funds"), 6000000 - 1230 - 210000);
        EXPECT_EQ(output.at("state").at("project").at("outsourcing"), inactive.at("project").at("outsourcing"));
        expect_validation(output.at("state"), true);
    }
    auto committee = configure(start());
    make_committee(committee);
    expect_validation(committee, true);
    expect_mode_blocked(apc::advance_week, {{"state", committee}});
    committee["phase"] = "project_ready";
    committee["project"]["delivery_reason"] = "company_closed";
    committee["company"]["status"] = "closing";
    committee["company"]["end_reason"] = "voluntary";
    committee["preview"] = nullptr;
    expect_validation(committee, true);
    expect_mode_blocked(apc::calculate_result, {{"state", committee}, {"scope", "project"}});
}

TEST(DynamicExecution, TemporarySnapshotsSurviveSettlementWithoutExperienceGain) {
    auto state = start();
    state["project"]["temporary_staff"] = Json::array({dynamic_staff("snapshot_temp", "temporary")});
    const auto experience = state.at("project").at("temporary_staff")[0].at("experience");
    const auto team = roster_snapshots(state);
    auto assignments = state.at("project").at("stages").at("script").at("recommended_configuration").at("assignments");
    assignments.push_back(assignment(state.at("project").at("temporary_staff")[0]));
    state = configure_with(state, configuration(assignments));
    state = call(apc::apply_decision, {{"state", state}, {"decision", {{"type", "end_company"}}}}).at("state");
    EXPECT_EQ(state.at("project").at("temporary_staff")[0].at("experience"), experience);
    const auto settled = call(apc::calculate_result, {{"state", state}, {"scope", "project"}});
    EXPECT_EQ(settled.at("result").at("team"), team);
    EXPECT_TRUE(settled.at("state").at("project").is_null());
    expect_validation(settled.at("state"), true);

    auto completed = play_weeks(configure(start()), 3);
    completed["project"]["temporary_staff"] = Json::array({dynamic_staff("completed_temp", "temporary")});
    auto& script = completed["project"]["stages"]["script"];
    script["configuration"]["assignments"].push_back(assignment(completed.at("project").at("temporary_staff")[0]));
    script["result"]["team"] = roster_snapshots(completed);
    const auto completed_team = script.at("result").at("team");
    expect_validation(completed, true);
    completed = call(apc::apply_decision, {{"state", completed}, {"decision", {{"type", "end_company"}}}}).at("state");
    const auto receipt = call(apc::calculate_result, {{"state", completed}, {"scope", "project"}});
    EXPECT_EQ(receipt.at("result").at("team"), completed_team);
    expect_validation(receipt.at("state"), true);
}

TEST(DynamicExecution, ContractUsesOfferDurationWorkloadsAndCopiesMetadata) {
    for (const char* id : {"dynamic_contract", "proj_ova_01"}) {
        for (int duration : {2, 19}) {
            SCOPED_TRACE(std::string(id) + "/" + std::to_string(duration));
            auto state = initialize();
            auto offer = dynamic_offer(id);
            offer["duration_weeks"] = duration;
            offer["origin"] = "incoming";
            offer["style"] = "normal";
            state["offers"][0] = offer;
            expect_validation(state, true);
            state = call(apc::start_project, {{"state", state}, {"offer_id", id}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
            EXPECT_EQ(state.at("project").at("offer"), offer);
            EXPECT_EQ(state.at("project").at("deadline_week"), duration);
            EXPECT_EQ(state.at("company").at("funds"), 4469135);
            state = play_until_ready(state);
            EXPECT_EQ(state.at("company").at("week"), duration == 2 ? 2 : 5);
            EXPECT_EQ(state.at("project").at("delivery_reason"), duration == 2 ? "deadline" : "completed");
            if (duration == 19) for (auto stage : apc::rules::stages) EXPECT_EQ(state.at("project").at("stages").at(stage).at("work_done"), 1);
            expect_validation(state, true);
            const auto output = call(apc::calculate_result, {{"state", state}, {"scope", "project"}});
            EXPECT_EQ(output.at("result").at("id"), id);
            EXPECT_EQ(output.at("result").at("origin"), "incoming");
            EXPECT_EQ(output.at("result").at("style"), offer.at("style"));
            EXPECT_EQ(output.at("result").at("profit").get<std::int64_t>(), 2469135 - costs_total(output.at("result").at("finance")));
            expect_validation(output.at("state"), true);
        }
    }
}

TEST(DynamicExecution, RecordedCostsAffectProfitWithoutBeingChargedTwice) {
    auto market = initialize();
    market["offers"][0] = dynamic_offer("costed_contract");
    auto ready = call(apc::start_project, {{"state", market}, {"offer_id", "costed_contract"}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    ready = play_until_ready(ready);
    const auto baseline = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    for (auto owner : {"company", "project"}) {
        auto& costs = ready[owner]["finance"]["costs"];
        costs["temporary"] = 7500;
        costs["outsourcing"] = 1230;
        costs["development"] = 777;
        costs["distribution"] = 888;
    }
    const std::int64_t recorded = 7500 + 1230 + 777 + 888;
    ready["company"]["funds"] = ready.at("company").at("funds").get<std::int64_t>() - recorded;
    const auto funds = ready.at("company").at("funds");
    expect_validation(ready, true);
    const auto output = call(apc::calculate_result, {{"state", ready}, {"scope", "project"}});
    EXPECT_EQ(output.at("state").at("company").at("funds"), funds);
    EXPECT_EQ(output.at("result").at("profit").get<std::int64_t>(), baseline.at("result").at("profit").get<std::int64_t>() - recorded);
    for (auto key : {"temporary", "outsourcing", "development", "distribution"}) {
        EXPECT_EQ(output.at("result").at("finance").at("costs").at(key), ready.at("project").at("finance").at("costs").at(key));
        EXPECT_EQ(output.at("state").at("company").at("finance").at("costs").at(key), ready.at("company").at("finance").at("costs").at(key));
    }
    expect_validation(output.at("state"), true);
    expect_invalid_mutations(ready, {
        [](Json& s) { s["project"]["finance"]["costs"]["development"] = -1; },
        [](Json& s) { s["project"]["finance"]["costs"]["distribution"] = 1.5; }
    });
}

TEST(DynamicExecution, AlreadyNegativeBankruptBalanceSettlesSafelyAndRemainsClosed) {
    auto state = configure(start());
    state["company"]["funds"] = 209999;
    state = advance(state).at("state");
    state["company"]["funds"] = -1;
    expect_validation(state, true);
    const auto output = call(apc::calculate_result, {{"state", state}, {"scope", "project"}});
    const auto& settled = output.at("state");
    EXPECT_EQ(settled.at("company").at("funds"), -400001);
    EXPECT_EQ(settled.at("company").at("status"), "closing");
    EXPECT_EQ(settled.at("company").at("end_reason"), "bankrupt");
    EXPECT_EQ(settled.at("company").at("week"), state.at("company").at("week"));
    EXPECT_EQ(settled.at("seed"), state.at("seed"));
    expect_validation(settled, true);
    const auto ended = call(apc::calculate_result, {{"state", settled}, {"scope", "company"}}).at("state");
    EXPECT_EQ(ended.at("company_result").at("final_funds"), -400001);
    EXPECT_EQ(ended.at("company_result").at("rating"), "failed");
    expect_validation(ended, true);
    state["company"]["funds"] = -max_i;
    expect_validation(state, true);
    const auto before = state.dump();
    expect_error(apc::calculate_result(Json{{"state", state}, {"scope", "project"}}.dump()), "INVALID_INPUT");
    EXPECT_EQ(state.dump(), before);
}

TEST(DynamicExecution, AccumulatedCostOverflowIsAtomic) {
    for (const char* owner : {"company", "project"}) {
        auto state = configure(start());
        state[owner]["finance"]["costs"]["events"] = max_i;
        expect_validation(state, true);
        const auto before = state.dump();
        expect_error(apc::advance_week(Json{{"state", state}}.dump()), "INVALID_INPUT");
        EXPECT_EQ(state.dump(), before);
    }
    auto idle = initialize();
    idle["company"]["finance"]["costs"]["events"] = max_i;
    expect_validation(idle, true);
    const auto before = idle.dump();
    expect_error(apc::advance_week(Json{{"state", idle}}.dump()), "INVALID_INPUT");
    EXPECT_EQ(idle.dump(), before);
}

TEST(DynamicExecution, SpecialStylesCannotBypassExecutionGatesThroughLoadedState) {
    for (auto style : {"meme", "ai"}) {
        auto idle = initialize();
        idle["custom_offer"] = dynamic_offer("styled");
        idle["custom_offer"]["origin"] = "custom";
        idle["custom_offer"]["style"] = style;
        expect_validation(idle, true);
        expect_mode_blocked(apc::start_project, {{"state", idle}, {"offer_id", "styled"}, {"mode", "contract"}, {"investment_percent", 0}});
        auto loaded = start();
        loaded["project"]["offer"]["origin"] = "custom";
        loaded["project"]["offer"]["style"] = style;
        loaded["project"]["offer"]["scale"] = "short";
        expect_validation(loaded, true);
        loaded = configure(loaded);
        expect_mode_blocked(apc::advance_week, {{"state", loaded}});
        loaded = call(apc::apply_decision, {{"state", loaded}, {"decision", {{"type", "end_company"}}}}).at("state");
        expect_validation(loaded, true);
        expect_mode_blocked(apc::calculate_result, {{"state", loaded}, {"scope", "project"}});
    }
}

TEST(DynamicExecution, ChangedRolesRemainConsistentWithEachStageSnapshot) {
    auto idle = initialize();
    for (auto stage : apc::rules::stages) idle["offers"][0]["workloads"][stage] = 1;
    auto state = call(apc::start_project, {{"state", idle}, {"offer_id", idle.at("offers")[0].at("id")}, {"mode", "contract"}, {"investment_percent", 0}}).at("state");
    state = advance(configure(state)).at("state");
    state["company"]["staff"][0]["role"] = "scriptwriter";
    state["project"]["stages"]["storyboard"]["recommended_configuration"]["assignments"][0]["role"] = "scriptwriter";
    expect_validation(state, true);
    state = play_until_ready(state);
    const auto settled = call(apc::calculate_result, {{"state", state}, {"scope", "project"}}).at("state");
    EXPECT_EQ(settled.at("history")[0].at("stages").at("script").at("result").at("team")[0].at("role"), "director");
    EXPECT_EQ(settled.at("history")[0].at("stages").at("storyboard").at("result").at("team")[0].at("role"), "scriptwriter");
    expect_validation(settled, true);
}

TEST(ValidatorCompatibility, ContractDeadlineMatchesItsOfferDuration) {
    expect_invalid_mutations(start(), {
        [](Json& s) { s["project"]["deadline_week"] = 2; },
        [](Json& s) { s["project"]["offer"]["duration_weeks"] = 1; }
    });
    auto short_project = start();
    short_project["project"]["deadline_week"] = 2;
    short_project["project"]["offer"]["duration_weeks"] = 2;
    expect_validation(short_project, true);
}

namespace {
apc::v4::Staff growth_staff() {
    apc::v4::Staff member;
    member.id = "staff_growth";
    member.name = "Growth fixture";
    member.role = "director";
    member.abilities.fill(30);
    member.potential.fill(60);
    member.experience.fill(0);
    member.revealed_potential.fill(false);
    return member;
}

template <typename Method>
Json v4_call(Method method, const Json& request) {
    return Json::parse(method(request.dump()));
}

Json v4_empty_ended() {
    const auto initialized = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    return v4_call(apc::v4::end_company, Json{{"state", initialized}}).at("state");
}

Json v4_archive_record(bool completed) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    if (completed) {
        auto& work = state.at("works").at(0);
        for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
        for (auto& episode : work.at("episodes")) {
            for (auto& stage : episode.at("stages")) {
                for (auto& item : stage.at("items")) item["work_done"] = item.at("work_total");
            }
        }
        return v4_call(apc::v4::deliver_work, Json{{"state", state}, {"work_id", "work_01"}}).at("state").at("archive").at("works").at(0);
    }
    return v4_call(apc::v4::abort_work, Json{{"state", state}, {"work_id", "work_01"}}).at("state").at("archive").at("works").at(0);
}

// 读取投影/快照类用例的状态必须由真实流程产生：INV-22 会校验归档发行成本与 Finance 流水逐笔对应，
// 把记录从原状态搬到空状态会得到一份自身不自洽的存档。这里统一用真实交付/中止 + 结束公司构造。
Json m3_blueprint();
Json v4_ready_work_state();

Json v4_ended_state_with_delivery() {
    auto state = v4_ready_work_state();
    state = v4_call(apc::v4::deliver_work, Json{{"state", state}, {"work_id", "work_01"}}).at("state");
    return v4_call(apc::v4::end_company, Json{{"state", state}}).at("state");
}

Json v4_ended_state_with_delivery_and_abort() {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    auto& work = state["works"][0];
    for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) item["work_done"] = item.at("work_total");
        }
    }
    state = v4_call(apc::v4::deliver_work, Json{{"state", state}, {"work_id", "work_01"}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_aborted"}, {"duration_weeks", 26}}).at("state");
    state = v4_call(apc::v4::abort_work, Json{{"state", state}, {"work_id", "work_aborted"}}).at("state");
    return v4_call(apc::v4::end_company, Json{{"state", state}}).at("state");
}

// 克隆一条归档记录时同步补齐它的发行成本流水，保持 archive ↔ Finance 的一一对应与余额恒等式。
Json v4_clone_archive_record(Json state, const Json& source, const std::string& id, const std::string& name) {
    Json record = source;
    record["id"] = id;
    record["name"] = name;
    const auto end_week = record.at("end_week").get<int>();
    const auto& finance = record.at("finance_summary");
    const auto distribution = finance.at("costs").value("distribution", static_cast<std::int64_t>(0));
    const auto paid = record.contains("fixed_prelaunch_cost_paid")
        ? record.at("fixed_prelaunch_cost_paid").get<std::int64_t>() : 0;
    std::int64_t delta = 0;
    auto add_entry = [&](const std::string& entry_id, std::int64_t amount) {
        state["finance"]["entries"].push_back({{"id", entry_id}, {"week", end_week}, {"work_id", id},
            {"category", "distribution"}, {"amount", amount}, {"counterparty", nullptr}, {"memo", "fixture clone"}});
        delta += amount;
    };
    if (paid > 0) add_entry("w" + std::to_string(end_week) + ".distribution." + id + ".prelaunch", -paid);
    if (distribution > paid) add_entry("fixture_distribution." + id, -(distribution - paid));
    state["archive"]["works"].push_back(record);
    state["finance"]["balance"] = state["finance"]["balance"].get<std::int64_t>() + delta;
    return state;
}

Json v4_ready_work_state() {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    auto& work = state.at("works").at(0);
    for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) item["work_done"] = item.at("work_total");
        }
    }
    return state;
}

// 独立于 runtime.cpp 的测试侧续作档位口径（GAME_RULES「前作积累与续作系数」，M7_TEMP 参数）。
// 积累只取 bd_dvd 明细的 quality_factor：毛收入已含题材热度/公司声望/前作系数，不得复利进续作。
int v4_series_accumulation(const Json& record) {
    std::int64_t realization = 0;
    for (const auto& line : record.at("channel_breakdown")) {
        if (line.value("window", std::string{}) == "bd_dvd") {
            realization = line.value("quality_factor", static_cast<std::int64_t>(0));
            break;
        }
    }
    if (realization <= 0) return 0;
    static constexpr std::array<std::int64_t, 4> band_thresholds{{300, 550, 750, 900}};
    int band = 0;
    for (const auto threshold : band_thresholds) {
        if (realization >= threshold) ++band;
    }
    return band;
}

int v4_series_factor(const std::vector<Json>& priors, const std::string& genre) {
    if (priors.empty()) return 1000;
    const std::array<int, 3> weights{{600, 300, 100}};
    std::int64_t weighted = 0;
    std::int64_t weight_sum = 0;
    for (std::size_t offset = 0; offset < priors.size() && offset < weights.size(); ++offset) {
        const auto& prior = priors[priors.size() - 1 - offset];
        weighted += static_cast<std::int64_t>(v4_series_accumulation(prior)) * weights[offset];
        weight_sum += weights[offset];
    }
    const auto average = (weighted * 1000 + weight_sum / 2) / weight_sum;
    static constexpr std::array<std::int64_t, 4> tier_boundaries{{800, 1600, 2400, 3200}};
    int tier = -1;
    for (const auto boundary : tier_boundaries) {
        if (average >= boundary) ++tier;
    }
    const auto prior_genre = priors.back().value("genre", std::string{});
    if (!prior_genre.empty() && !genre.empty() && prior_genre != genre) tier = std::max(-1, tier - 1);
    return std::array<int, 5>{{880, 1000, 1080, 1180, 1300}}[static_cast<std::size_t>(tier + 1)];
}

// 同 IP 连续交付 rounds 部作品，返回最终状态；每部按满分工时交付，题材固定便于档位对照。
Json v4_series_deliveries(int rounds, const char* ip_id, const char* genre) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    for (int round = 0; round < rounds; ++round) {
        const auto reputation = state.at("company").at("reputation").get<std::int64_t>();
        std::string offer_id;
        std::int64_t entry_barrier = 0;
        for (auto& slot : state.at("market").at("slots")) {
            // 本用例验证既有 OVA/短篇/TV 的续作商业基数；电影另有单片商业节奏，不混入系列前缀样本。
            if (slot.value("scale", std::string{}) == "movie") continue;
            slot["allowed_modes"] = Json::array({"contract"});
            slot["ip_id"] = ip_id;
            slot["genre"] = genre;
            // 本测试隔离续作商业继承，不覆盖市场声望门槛；将候选入口统一设为当前可接。
            slot["min_reputation"] = 0;
            const auto min_reputation = slot.value("min_reputation", std::int64_t{0});
            if (min_reputation > reputation) continue;
            if (offer_id.empty() || min_reputation < entry_barrier) {
                offer_id = slot.at("id").get<std::string>();
                entry_barrier = min_reputation;
            }
        }
        EXPECT_FALSE(offer_id.empty()) << "市场至少应保留一条当前声望可接的非电影系列企划";
        const auto started = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", offer_id}, {"mode", "contract"}});
        EXPECT_FALSE(started.contains("error")) << started.dump();
        const auto work_id = started.at("work_id").get<std::string>();
        state = started.at("state");
        for (auto& work : state.at("works")) {
            if (work.at("id").get<std::string>() != work_id) continue;
            for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
            for (auto& episode : work.at("episodes")) {
                for (auto& stage : episode.at("stages")) {
                    for (auto& item : stage.at("items")) item["work_done"] = item.at("work_total");
                }
            }
        }
        const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
        EXPECT_FALSE(advanced.contains("error")) << advanced.dump();
        state = advanced.at("state");
        state["events"]["pending"] = Json::array();
        const auto delivered = v4_call(apc::v4::deliver_work, Json{{"state", state}, {"work_id", work_id}});
        EXPECT_FALSE(delivered.contains("error")) << delivered.dump();
        state = delivered.at("state");
    }
    return state;
}

Json v4_funded_facility_state(int level, std::int64_t balance) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state["company"]["facility_expansion_level"] = level;
    state["finance"]["opening_funds"] = balance;
    state["finance"]["balance"] = balance;
    state["finance"]["entries"] = Json::array();
    return state;
}
}

TEST(V4CompanyContract, RequiredCompanyFieldsCannotBeSilentlyDefaulted) {
    const auto initialized = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto expect_invalid = [](const Json& state, const char* code, const char* message) {
        const auto before = state.dump();
        const auto response = v4_call(apc::v4::validate_state, Json{{"state", state}});
        ASSERT_TRUE(response.contains("error")) << response.dump();
        EXPECT_EQ(response.at("error").at("code"), code);
        if (std::string(code) == "INVALID_STATE") {
            EXPECT_NE(response.at("error").at("message").get<std::string>().find(message), std::string::npos);
        }
        EXPECT_FALSE(response.contains("state"));
        EXPECT_EQ(state.dump(), before);
    };
    for (const char* key : {"id", "name", "founded_week", "week", "status", "end_reason", "reputation", "reputation_log"}) {
        SCOPED_TRACE(key);
        auto missing = initialized;
        missing.at("company").erase(key);
        expect_invalid(missing, "INVALID_INPUT", key);
    }
    auto unknown = initialized;
    unknown.at("company")["unknown_company_field"] = true;
    expect_invalid(unknown, "INVALID_INPUT", "unknown_company_field");

    const std::vector<Json> invalid_values{Json(nullptr), Json(1.5), Json("100"), Json(true)};
    for (const auto& invalid : invalid_values) {
        auto bad = initialized;
        bad.at("company")["reputation"] = invalid;
        expect_invalid(bad, "INVALID_INPUT", "reputation");
    }
}

// #51：INV-17 把流水类目锁在 DA §7.5 冻结的 15 类内，并要求现金方向与类目一致。
TEST(V4FinanceContract, LedgerCategoryAndCashDirectionAreFrozen) {
    const auto initialized = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto expect_rejected = [&initialized](const char* category, std::int64_t amount, const char* tag) {
        auto state = initialized;
        std::int64_t expected = state.at("finance").at("opening_funds").get<std::int64_t>();
        for (const auto& entry : state.at("finance").at("entries")) expected += entry.at("amount").get<std::int64_t>();
        state["finance"]["entries"].push_back({{"id", std::string("fixture.inv17.") + category},
            {"week", 0}, {"work_id", nullptr}, {"category", category}, {"amount", amount},
            {"counterparty", nullptr}, {"memo", "fixture"}});
        state["finance"]["balance"] = expected + amount;
        const auto response = v4_call(apc::v4::validate_state, Json{{"state", state}});
        ASSERT_TRUE(response.contains("error")) << category << '/' << amount << " 应以 INV-17 拒绝：" << response.dump();
        EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
        EXPECT_NE(response.at("error").at("message").get<std::string>().find(tag), std::string::npos)
            << response.at("error").at("message").get<std::string>();
    };
    expect_rejected("financing_in", 1000, "INV-17 流水类目不在冻结账本分类内");
    expect_rejected("loan_interest", -1000, "INV-17 流水类目不在冻结账本分类内");
    expect_rejected("success_reward", 1000, "INV-17 流水类目不在冻结账本分类内");
    expect_rejected("salary", 1000, "INV-17 流水方向与类目不符");
    expect_rejected("production", 1000, "INV-17 流水方向与类目不符");
    expect_rejected("contract_received", -1000, "INV-17 流水方向与类目不符");

    auto legal = initialized;
    std::int64_t baseline = legal.at("finance").at("opening_funds").get<std::int64_t>();
    for (const auto& entry : legal.at("finance").at("entries")) baseline += entry.at("amount").get<std::int64_t>();
    legal["finance"]["entries"].push_back({{"id", "fixture.inv17.legal"}, {"week", 0}, {"work_id", nullptr},
        {"category", "contract_received"}, {"amount", 1000}, {"counterparty", nullptr}, {"memo", "fixture"}});
    legal["finance"]["balance"] = baseline + 1000;
    const auto accepted = v4_call(apc::v4::validate_state, Json{{"state", legal}});
    EXPECT_FALSE(accepted.contains("error")) << accepted.dump();
}

// #51：INV-14 的合作模式与投资口径必须由 Runtime 断言，而不只靠命令入口守卫。
TEST(V4FinanceContract, ModeAndInvestmentOwnershipStayConsistent) {
    const auto started = v4_call(apc::v4::start_work, Json{
        {"state", v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state")},
        {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    auto bad = started;
    bad["works"][0]["investment"]["percent"] = 30;
    const auto response = v4_call(apc::v4::validate_state, Json{{"state", bad}});
    ASSERT_TRUE(response.contains("error")) << response.dump();
    EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(response.at("error").at("message").get<std::string>().find("INV-14 承制项目投资必须为 0"), std::string::npos)
        << response.at("error").at("message").get<std::string>();
}

TEST(V4CompanyContract, ReputationLogShapeAndBalancesAreStrictlyValidated) {
    const auto delivered = v4_call(apc::v4::deliver_work, Json{{"state", v4_ready_work_state()}, {"work_id", "work_01"}});
    ASSERT_FALSE(delivered.contains("error")) << delivered.dump();
    const auto& state = delivered.at("state");
    ASSERT_FALSE(state.at("company").at("reputation_log").empty());
    const auto expect_invalid = [](const Json& input, const char* code, const char* message) {
        const auto before = input.dump();
        const auto response = v4_call(apc::v4::validate_state, Json{{"state", input}});
        ASSERT_TRUE(response.contains("error")) << response.dump();
        EXPECT_EQ(response.at("error").at("code"), code);
        if (std::string(code) == "INVALID_STATE") {
            EXPECT_NE(response.at("error").at("message").get<std::string>().find(message), std::string::npos);
        }
        EXPECT_FALSE(response.contains("state"));
        EXPECT_EQ(input.dump(), before);
    };
    for (const char* key : {"week", "reason", "delta", "after"}) {
        SCOPED_TRACE(key);
        auto missing = state;
        missing.at("company").at("reputation_log").at(0).erase(key);
        expect_invalid(missing, "INVALID_INPUT", key);
    }
    auto unknown = state;
    unknown.at("company").at("reputation_log").at(0)["unknown_log_field"] = true;
    expect_invalid(unknown, "INVALID_INPUT", "unknown_log_field");

    auto not_array = state;
    not_array.at("company")["reputation_log"] = Json::object();
    expect_invalid(not_array, "INVALID_INPUT", "reputation_log");
    auto not_object = state;
    not_object.at("company").at("reputation_log") = Json::array({Json("bad")});
    expect_invalid(not_object, "INVALID_INPUT", "reputation_log");

    auto future_week = state;
    future_week.at("company").at("reputation_log").at(0)["week"] = state.at("company").at("week").get<int>() + 1;
    expect_invalid(future_week, "INVALID_STATE", "reputation_log[].week");
    auto empty_reason = state;
    empty_reason.at("company").at("reputation_log").at(0)["reason"] = "";
    expect_invalid(empty_reason, "INVALID_STATE", "reputation_log[].reason");
    auto negative_after = state;
    negative_after.at("company").at("reputation_log").at(0)["after"] = -1;
    expect_invalid(negative_after, "INVALID_STATE", "reputation_log[].after");
    auto mismatched_balance = state;
    mismatched_balance.at("company").at("reputation_log").back()["after"] = state.at("company").at("reputation").get<std::int64_t>() - 1;
    expect_invalid(mismatched_balance, "INVALID_STATE", "最后余额");

    auto invalid_company = state;
    invalid_company.at("company")["name"] = "";
    expect_invalid(invalid_company, "INVALID_STATE", "company.name");
    invalid_company = state;
    invalid_company.at("company")["founded_week"] = state.at("company").at("week").get<int>() + 1;
    expect_invalid(invalid_company, "INVALID_STATE", "company.founded_week");
}

TEST(V4FacilityExpansion, LadderMatchesConfirmedCapacityCostAndMaintenance) {
    const std::array<int, 7> capacities{4, 8, 12, 16, 20, 24, 30};
    const std::array<std::int64_t, 7> maintenance{200000, 350000, 550000, 850000, 1250000, 1750000, 2450000};
    const std::array<std::int64_t, 6> costs{24000000, 48000000, 85000000, 135000000, 210000000, 0};
    for (int level = 0; level <= apc::v4::kFacilityExpansionMaxLevel; ++level) {
        EXPECT_EQ(apc::v4::kernel::core_staff_capacity(level), capacities[static_cast<std::size_t>(level)]);
        EXPECT_EQ(apc::v4::kernel::weekly_operations_cost(level), maintenance[static_cast<std::size_t>(level)]);
    }
    for (int level = 1; level < apc::v4::kFacilityExpansionMaxLevel; ++level) {
        EXPECT_EQ(apc::v4::kernel::facility_expansion_upgrade_cost(level), costs[static_cast<std::size_t>(level - 1)]);
    }
}

TEST(V4FacilityExpansion, LegacyMissingLevelDefaultsToZeroAndNewStateSerializesIt) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    ASSERT_EQ(state.at("company").at("facility_expansion_level"), 0);
    state["company"].erase("facility_expansion_level");
    const auto valid = v4_call(apc::v4::validate_state, Json{{"state", state}});
    ASSERT_TRUE(valid.at("valid").get<bool>()) << valid.dump();
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    EXPECT_EQ(advanced.at("state").at("company").at("facility_expansion_level"), 0);
    EXPECT_EQ(advanced.at("report").at("funds").at("costs").at("operations"), 200000);

    for (const int invalid : {-1, 7}) {
        auto bad = state;
        bad["company"]["facility_expansion_level"] = invalid;
        const auto response = v4_call(apc::v4::validate_state, Json{{"state", bad}});
        ASSERT_TRUE(response.contains("error"));
        EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
        EXPECT_NE(response.at("error").at("message").get<std::string>().find("facility_expansion_level"), std::string::npos);
    }
    auto fractional = state;
    fractional["company"]["facility_expansion_level"] = 1.5;
    const auto fractional_response = v4_call(apc::v4::validate_state, Json{{"state", fractional}});
    ASSERT_TRUE(fractional_response.contains("error"));
    EXPECT_EQ(fractional_response.at("error").at("code"), "INVALID_INPUT");
}

TEST(V4FacilityExpansion, FirstNormalCompletionGrantsFreeLevelOneAndCapacityEight) {
    const auto delivered = v4_call(apc::v4::deliver_work, Json{{"state", v4_ready_work_state()}, {"work_id", "work_01"}});
    ASSERT_FALSE(delivered.contains("error")) << delivered.dump();
    EXPECT_EQ(delivered.at("state").at("company").at("facility_expansion_level"), 1);
    const auto& receipt = delivered.at("report").at("facility_expansion");
    EXPECT_TRUE(receipt.at("granted").get<bool>());
    EXPECT_EQ(receipt.at("cost"), 0);
    EXPECT_EQ(receipt.at("core_staff_capacity"), 8);
    EXPECT_EQ(receipt.at("weekly_maintenance"), 350000);
    for (const auto& entry : delivered.at("state").at("finance").at("entries")) {
        EXPECT_NE(entry.at("memo"), "facility_expansion");
    }
    auto state = delivered.at("state");
    for (int hired = 0; hired < 4; ++hired) {
        const auto staff_id = state.at("recruitment").at("pool").at(0).at("staff").at("id");
        const auto result = v4_call(apc::v4::hire_core, Json{{"state", state}, {"staff_id", staff_id}});
        ASSERT_FALSE(result.contains("error")) << result.dump();
        state = result.at("state");
    }
    const auto staff_id = state.at("recruitment").at("pool").at(0).at("staff").at("id");
    const auto full = v4_call(apc::v4::hire_core, Json{{"state", state}, {"staff_id", staff_id}});
    ASSERT_TRUE(full.contains("error"));
    EXPECT_EQ(full.at("error").at("code"), "CAPACITY_EXCEEDED");
}

TEST(V4FacilityExpansion, AbortAndClosingDeliveriesDoNotGrantFirstExpansion) {
    auto started = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    started = v4_call(apc::v4::start_work, Json{{"state", started}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    const auto aborted = v4_call(apc::v4::abort_work, Json{{"state", started}, {"work_id", "work_01"}});
    ASSERT_FALSE(aborted.contains("error")) << aborted.dump();
    EXPECT_EQ(aborted.at("state").at("company").at("facility_expansion_level"), 0);

    auto forced = started;
    forced = v4_call(apc::v4::end_company, Json{{"state", forced}}).at("state");
    const auto forced_result = v4_call(apc::v4::finalize_delivery, Json{{"state", forced}, {"work_id", "work_01"}});
    ASSERT_FALSE(forced_result.contains("error")) << forced_result.dump();
    EXPECT_TRUE(forced_result.at("report").at("forced").get<bool>());
    EXPECT_EQ(forced_result.at("state").at("company").at("facility_expansion_level"), 0);

    auto normal = v4_ready_work_state();
    normal = v4_call(apc::v4::end_company, Json{{"state", normal}}).at("state");
    const auto normal_result = v4_call(apc::v4::finalize_delivery, Json{{"state", normal}, {"work_id", "work_01"}});
    ASSERT_FALSE(normal_result.contains("error")) << normal_result.dump();
    EXPECT_FALSE(normal_result.at("report").at("forced").get<bool>());
    EXPECT_EQ(normal_result.at("state").at("company").at("facility_expansion_level"), 0);
}

TEST(V4FacilityExpansion, PaidUpgradesFollowExactCostsAndStopAtMaximum) {
    auto state = v4_funded_facility_state(1, 1000000000);
    const std::array<std::int64_t, 5> costs{24000000, 48000000, 85000000, 135000000, 210000000};
    const std::array<int, 5> capacities{12, 16, 20, 24, 30};
    for (std::size_t index = 0; index < costs.size(); ++index) {
        const auto before = state.at("finance").at("balance").get<std::int64_t>();
        const auto result = v4_call(apc::v4::upgrade_facility_expansion, Json{{"state", state}});
        ASSERT_FALSE(result.contains("error")) << result.dump();
        state = result.at("state");
        EXPECT_EQ(state.at("company").at("facility_expansion_level"), static_cast<int>(index + 2));
        EXPECT_EQ(state.at("finance").at("balance"), before - costs[index]);
        EXPECT_EQ(result.at("facility_expansion").at("cost"), costs[index]);
        EXPECT_EQ(result.at("facility_expansion").at("core_staff_capacity"), capacities[index]);
        const auto& entry = state.at("finance").at("entries").back();
        EXPECT_EQ(entry.at("category"), "operations");
        EXPECT_EQ(entry.at("amount"), -costs[index]);
        EXPECT_EQ(entry.at("memo"), "facility_expansion");
    }
    const auto maximum = v4_call(apc::v4::upgrade_facility_expansion, Json{{"state", state}});
    ASSERT_TRUE(maximum.contains("error"));
    EXPECT_EQ(maximum.at("error").at("code"), "INVALID_PHASE");
}

TEST(V4FacilityExpansion, UpgradeGuardsAndInsufficientFundsAreAtomic) {
    auto initial = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto first = v4_call(apc::v4::upgrade_facility_expansion, Json{{"state", initial}});
    ASSERT_TRUE(first.contains("error"));
    EXPECT_EQ(first.at("error").at("code"), "INVALID_PHASE");

    auto poor = v4_funded_facility_state(1, 23999999);
    const auto before_hash = v4_call(apc::v4::hash_state, Json{{"state", poor}}).at("hash");
    const auto insufficient = v4_call(apc::v4::upgrade_facility_expansion, Json{{"state", poor}});
    ASSERT_TRUE(insufficient.contains("error"));
    EXPECT_EQ(insufficient.at("error").at("code"), "INSUFFICIENT_FUNDS");
    EXPECT_FALSE(insufficient.contains("state"));
    EXPECT_EQ(v4_call(apc::v4::hash_state, Json{{"state", poor}}).at("hash"), before_hash);
}

TEST(V4FacilityExpansion, NewMaintenanceStartsAtNextWeeklySettlement) {
    auto state = v4_funded_facility_state(1, 1000000000);
    const auto upgraded = v4_call(apc::v4::upgrade_facility_expansion, Json{{"state", state}});
    ASSERT_FALSE(upgraded.contains("error")) << upgraded.dump();
    state = upgraded.at("state");
    EXPECT_EQ(state.at("finance").at("balance"), 1000000000LL - 24000000LL);
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    EXPECT_EQ(advanced.at("report").at("funds").at("costs").at("operations"), 550000);
    EXPECT_EQ(advanced.at("report").at("funds").at("delta"), -177200 - 550000);
    EXPECT_EQ(advanced.at("state").at("company").at("week"), 1);
}

TEST(V4FacilityExpansion, OverCapacityStateRemainsLegalButBlocksNewCoreHiring) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto first_candidate = state.at("recruitment").at("pool").at(0).at("staff").at("id");
    const auto opening_full = v4_call(apc::v4::hire_core, Json{{"state", state}, {"staff_id", first_candidate}});
    ASSERT_TRUE(opening_full.contains("error"));
    EXPECT_EQ(opening_full.at("error").at("code"), "CAPACITY_EXCEEDED");

    auto extra = state.at("staff").at(0);
    extra["id"] = "staff_over_capacity";
    extra["name"] = "Over capacity fixture";
    state["staff"].push_back(extra);
    const auto valid = v4_call(apc::v4::validate_state, Json{{"state", state}});
    ASSERT_TRUE(valid.at("valid").get<bool>()) << valid.dump();
    const auto blocked = v4_call(apc::v4::hire_core, Json{{"state", state}, {"staff_id", first_candidate}});
    ASSERT_TRUE(blocked.contains("error"));
    EXPECT_EQ(blocked.at("error").at("code"), "CAPACITY_EXCEEDED");
}

TEST(V4StaffGrowth, ParticipationUsesPrimaryAndAssistCoefficients) {
    EXPECT_EQ(apc::v4::kernel::experience_for_participation(true), 10);
    EXPECT_EQ(apc::v4::kernel::experience_for_participation(false), 7);
}

TEST(V4StaffGrowth, SecondaryAbilityAndCoordinationExperienceAreSeparateParameters) {
    // #54 C-4：两处语义拆成独立常量；初值同为 280‰ 只是为了不改变当前行为，
    // M7 可分别标定，不再由同一个常量隐式绑定（各自仍为 [M7_TEMP]）。
    EXPECT_EQ(apc::v4::kernel::experience_for_secondary(), 2);
    EXPECT_EQ(apc::v4::kernel::experience_for_coordination(), 2);
}

TEST(V4StaffGrowth, AppliesThresholdsAcrossMultipleLevelsAndKeepsRemainder) {
    auto member = growth_staff();
    member.experience[0] = 25;
    std::array<int, apc::v4::kAbilityCount> gains{};
    gains[0] = 10;
    const auto result = apc::v4::kernel::apply_growth(member, gains);
    EXPECT_EQ(member.abilities[0], 33);
    EXPECT_EQ(member.experience[0], 5);
    EXPECT_EQ(result.experience_gain[0], 10);
    EXPECT_EQ(result.ability_gain[0], 3);
    for (std::size_t i = 1; i < result.ability_gain.size(); ++i) EXPECT_EQ(result.ability_gain[i], 0);
}

TEST(V4StaffGrowth, RevealsNearCapAndStopsOnlyTheMaxedDimension) {
    auto member = growth_staff();
    member.abilities[0] = 60;
    member.experience[0] = 7;
    member.abilities[1] = 55;
    std::array<int, apc::v4::kAbilityCount> gains{};
    gains[0] = 100;
    gains[1] = 10;
    const auto result = apc::v4::kernel::apply_growth(member, gains);
    EXPECT_EQ(member.experience[0], 7);
    EXPECT_EQ(result.experience_gain[0], 0);
    EXPECT_TRUE(result.potential_revealed[0]);
    EXPECT_EQ(member.experience[1], 10);
    EXPECT_TRUE(result.potential_revealed[1]);
    EXPECT_TRUE(member.revealed_potential[1]);
}

TEST(V4StaffGrowth, UsesCandidateCurveThresholdBoundaries) {
    const std::array<int, 9> abilities{29, 30, 59, 60, 74, 75, 89, 90, 99};
    const std::array<int, 9> thresholds{10, 10, 16, 35, 65, 100, 200, 250, 450};
    for (std::size_t i = 0; i < abilities.size(); ++i) {
        auto member = growth_staff();
        member.abilities[0] = abilities[i];
        member.potential[0] = 100;
        member.experience[0] = thresholds[i] - 1;
        std::array<int, apc::v4::kAbilityCount> gains{};
        gains[0] = 1;
        apc::v4::kernel::apply_growth(member, gains);
        EXPECT_EQ(member.abilities[0], abilities[i] + 1) << "ability=" << abilities[i];
        EXPECT_EQ(member.experience[0], 0) << "ability=" << abilities[i];
    }
}

TEST(V4StaffGrowth, HandlesExperienceAtIntegerLimitWithoutOverflow) {
    auto member = growth_staff();
    member.potential[0] = 31;
    member.experience[0] = std::numeric_limits<int>::max();
    std::array<int, apc::v4::kAbilityCount> gains{};
    gains[0] = 10;
    const auto result = apc::v4::kernel::apply_growth(member, gains);
    EXPECT_EQ(member.abilities[0], 31);
    EXPECT_EQ(member.experience[0], std::numeric_limits<int>::max());
    EXPECT_EQ(result.experience_gain[0], 10);
    EXPECT_EQ(result.ability_gain[0], 1);
}

TEST(V4StaffGrowth, DeliveryRevealsOneDimensionInArrayOrder) {
    auto member = growth_staff();
    member.potential[0] = 40;
    member.potential[1] = 50;
    EXPECT_TRUE(apc::v4::kernel::reveal_next_potential(member));
    EXPECT_TRUE(member.revealed_potential[0]);
    EXPECT_FALSE(member.revealed_potential[1]);
    EXPECT_TRUE(apc::v4::kernel::reveal_next_potential(member));
    EXPECT_TRUE(member.revealed_potential[1]);
    for (std::size_t i = 2; i < member.revealed_potential.size(); ++i) member.revealed_potential[i] = true;
    EXPECT_FALSE(apc::v4::kernel::reveal_next_potential(member));
}

TEST(V4StaffGrowth, ZeroGainDoesNotRevealCappedOrNearCappedPotential) {
    auto member = growth_staff();
    member.abilities[0] = 60;
    member.potential[0] = 60;
    member.abilities[1] = 55;
    member.potential[1] = 60;
    member.experience[0] = 7;
    member.experience[1] = 9;
    const auto result = apc::v4::kernel::apply_growth(member, {});
    EXPECT_EQ(member.experience[0], 7);
    EXPECT_EQ(member.experience[1], 9);
    for (std::size_t i = 0; i < result.potential_revealed.size(); ++i) {
        EXPECT_FALSE(result.potential_revealed[i]);
        EXPECT_FALSE(member.revealed_potential[i]);
    }
}

TEST(V4StaffGrowth, ReassigningSupervisorPreservesHistoricalArchiveTeam) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    for (auto& member : state["staff"]) {
        if (member.at("id") != "staff_ka") continue;
        // 有合格替补是前提：开局名册换成定制版后，staff_ka 是作画出身的程野，
        // 演出 40 / 统筹 38 到不了监督门槛。夹具直接把这两维抬到合格，
        // 让用例只验证「调离监督时历史团队快照不丢」，不依赖名册的具体数值。
        member["role"] = "监督";
        member["abilities"]["direction"] = 78;
        member["abilities"]["coordination"] = 72;
        member["potential"]["direction"] = 88;
        member["potential"]["coordination"] = 84;
    }
    const auto reassigned = v4_call(apc::v4::assign_staff,
        Json{{"state", state}, {"staff_id", "staff_dir"}, {"work_id", nullptr}});
    ASSERT_FALSE(reassigned.contains("error")) << reassigned.dump();
    state = reassigned.at("state");
    const auto& snapshots = state.at("works").at(0).at("contributor_snapshots");
    ASSERT_EQ(snapshots.size(), 1U);
    EXPECT_EQ(snapshots.at(0).at("id"), "staff_dir");
    EXPECT_EQ(snapshots.at(0).at("employment"), "core");
    EXPECT_TRUE(snapshots.at(0).at("abilities").is_object());
    EXPECT_EQ(snapshots.at(0).at("is_supervisor"), true);
    EXPECT_EQ(state.at("works").at(0).at("supervisor_staff_id"), "staff_ka");

    state = v4_call(apc::v4::end_company, Json{{"state", state}}).at("state");
    const auto finalized = v4_call(apc::v4::finalize_delivery, Json{{"state", state}, {"work_id", "work_01"}});
    ASSERT_FALSE(finalized.contains("error")) << finalized.dump();
    std::set<std::string> team_ids;
    for (const auto& member : finalized.at("state").at("archive").at("works").at(0).at("team")) {
        team_ids.insert(member.at("id").get<std::string>());
        EXPECT_EQ(member.at("employment"), "core");
        EXPECT_TRUE(member.at("abilities").is_object());
        if (member.at("id") == "staff_dir") EXPECT_EQ(member.at("is_supervisor"), true);
        if (member.at("id") == "staff_ka") EXPECT_EQ(member.at("is_supervisor"), true);
    }
    EXPECT_TRUE(team_ids.count("staff_dir"));
    EXPECT_TRUE(team_ids.count("staff_ka"));
}

TEST(V4Outsourcing, CappedAllocationRedistributesRemainder) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 42}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    Json work = state.at("works").at(0);
    const auto find_target = [](Json& candidate) -> Json* {
        for (auto& episode : candidate.at("episodes")) {
            for (auto& stage : episode.at("stages")) {
                for (auto& item : stage.at("items")) {
                    if (item.at("outsourceable") == true && item.at("ability") == "animation") return &item;
                }
            }
        }
        return nullptr;
    };
    Json* target = find_target(work);
    ASSERT_NE(target, nullptr);
    const std::string item_id = target->at("id").get<std::string>();
    const std::string work_id = work.at("id").get<std::string>();
    for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) item["work_done"] = item.at("work_total");
        }
    }
    target->at("work_total") = 100;
    target->at("work_done") = 0;
    state.at("works").at(0) = work;
    state["suppliers"] = Json::array({
        Json{{"id", "supplier_allocation"}, {"name", "Allocation Supplier"},
            {"specialties", Json::array({"animation"})}, {"capacity_per_week", 100},
            {"quality", 70}, {"speed", 100}, {"price_per_unit", 40},
            {"reliability", 100}, {"unlocked_week", 0}}
    });
    for (const std::int64_t total : {25, 1, 10}) {
        const auto signed_contract = v4_call(apc::v4::sign_outsourcing,
            Json{{"state", state}, {"work_id", work_id}, {"item_id", item_id},
                 {"supplier_id", "supplier_allocation"}, {"work_total", total}, {"mode", "normal"}});
        ASSERT_FALSE(signed_contract.contains("error")) << signed_contract.dump();
        state = signed_contract.at("state");
    }
    work = state.at("works").at(0);
    target = find_target(work);
    ASSERT_NE(target, nullptr);
    target->at("work_done") = 70;
    state.at("works").at(0) = work;
    for (auto& contract : state.at("contracts")) {
        const auto total = contract.at("work_total").get<std::int64_t>();
        contract.at("weekly_cap") = total == 10 ? 5 : 27;
    }

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    std::map<std::int64_t, std::int64_t> delivered;
    for (const auto& contract : advanced.at("state").at("contracts")) {
        delivered[contract.at("work_total").get<std::int64_t>()] = contract.at("work_done").get<std::int64_t>();
    }
    EXPECT_EQ(delivered.at(25), 24);
    EXPECT_EQ(delivered.at(1), 1);
    EXPECT_EQ(delivered.at(10), 5);
    work = advanced.at("state").at("works").at(0);
    target = find_target(work);
    ASSERT_NE(target, nullptr);
    EXPECT_EQ(target->at("work_done"), 100);
    const auto& report_item = advanced.at("report").at("works").at(0).at("items");
    int points = 0;
    for (const auto& item : report_item) {
        if (item.at("item_id") == item_id) points = item.at("points").get<int>();
    }
    EXPECT_EQ(points, 30);
}

TEST(V4StaffGrowth, PositiveOutsourcingOffsetByReworkStillCountsAsSupervisorWork) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    Json work = state.at("works").at(0);
    Json* target = nullptr;
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) {
                if (item.at("outsourceable") == true && item.at("ability") == "animation") target = &item;
            }
        }
    }
    ASSERT_NE(target, nullptr);
    const std::string item_id = target->at("id").get<std::string>();
    const std::string work_id = work.at("id").get<std::string>();
    for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) item["work_done"] = item.at("work_total");
        }
    }
    target->at("work_total") = 100;
    target->at("work_done") = 0;
    state.at("works").at(0) = work;
    int week = 0;
    bool a_reworks = false;
    const auto outsource_purpose = apc::v4::kernel::hash_text("outsource_tick");
    const auto contract_id = [](std::uint32_t contract_hash) {
        char id[12];
        std::snprintf(id, sizeof(id), "oc_%x", contract_hash);
        return std::string(id);
    };
    for (; week < 200; ++week) {
        const auto id_a = contract_id(apc::v4::kernel::hash_text(
            "supplier_a|" + item_id + "|" + std::to_string(week)));
        const auto id_b = contract_id(apc::v4::kernel::hash_text(
            "supplier_b|" + item_id + "|" + std::to_string(week)));
        const auto roll = [week, outsource_purpose](const std::string& id) {
            const auto purpose = apc::v4::kernel::hash_text(id);
            return static_cast<int>((static_cast<std::uint64_t>(apc::v4::kernel::draw(
                7, week, apc::v4::kernel::Stream::production, purpose, outsource_purpose)) * 10000) >> 32U);
        };
        if (id_a < id_b && roll(id_a) >= 9600) {
            a_reworks = true;
            break;
        }
        if (id_b < id_a && roll(id_b) >= 9600) {
            a_reworks = false;
            break;
        }
    }
    ASSERT_LT(week, 200);
    state.at("company").at("week") = week;
    work.at("deadline_week") = week + 10;
    state.at("works").at(0) = work;
    state["suppliers"] = Json::array({
        Json{{"id", "supplier_a"}, {"name", "Supplier A"}, {"specialties", Json::array({"animation"})},
            {"capacity_per_week", 80}, {"quality", 70}, {"speed", 100}, {"price_per_unit", 40},
            {"reliability", a_reworks ? 80 : 100}, {"unlocked_week", 0}},
        Json{{"id", "supplier_b"}, {"name", "Supplier B"}, {"specialties", Json::array({"animation"})},
            {"capacity_per_week", 80}, {"quality", 70}, {"speed", 100}, {"price_per_unit", 40},
            {"reliability", a_reworks ? 100 : 80}, {"unlocked_week", 0}},
    });
    for (const char* supplier : {"supplier_a", "supplier_b"}) {
        const auto signed_contract = v4_call(apc::v4::sign_outsourcing,
            Json{{"state", state}, {"work_id", work_id}, {"item_id", item_id},
                 {"supplier_id", supplier},
                 {"work_total", (supplier == std::string("supplier_a")) == a_reworks ? 80 : 20},
                 {"mode", "normal"}});
        ASSERT_FALSE(signed_contract.contains("error")) << signed_contract.dump();
        state = signed_contract.at("state");
    }
    work = state.at("works").at(0);
    target = nullptr;
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) {
                if (item.at("id") == item_id) target = &item;
            }
        }
    }
    ASSERT_NE(target, nullptr);
    for (auto& contract : state.at("contracts")) {
        const std::string supplier_id = contract.at("supplier_id").get<std::string>();
        const bool rework = supplier_id == (a_reworks ? "supplier_a" : "supplier_b");
        contract.at("work_done") = rework ? 80 : 0;
    }
    target->at("work_done") = 100;
    target->at("contributors") = Json::array();
    target->at("external_points") = 80;
    target->at("external_quality_milli_sum") = 80 * 70 * 1000;
    target->at("external_min_quality") = 70;
    work.at("supervisor_staff_id") = "staff_dir";
    state.at("works").at(0) = work;
    const Json* rework_contract = nullptr;
    for (const auto& contract : state.at("contracts")) {
        if (contract.at("supplier_id") == (a_reworks ? "supplier_a" : "supplier_b")) rework_contract = &contract;
    }
    ASSERT_NE(rework_contract, nullptr);
    const auto rework_purpose = apc::v4::kernel::hash_text(rework_contract->at("id").get<std::string>());
    const auto rework_roll = static_cast<int>((static_cast<std::uint64_t>(apc::v4::kernel::draw(
        state.at("seed").get<std::uint32_t>(), state.at("company").at("week").get<int>(),
        apc::v4::kernel::Stream::production, rework_purpose, outsource_purpose)) * 10000) >> 32U);
    EXPECT_GE(rework_roll, 9600) << rework_contract->dump();
    for (auto& member : state.at("staff")) {
        member["assignment_work_id"] = member.at("id") == "staff_dir" ? Json(work.at("id")) : Json(nullptr);
    }

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    const auto& outsourcing = advanced.at("report").at("outsourcing");
    ASSERT_EQ(outsourcing.size(), 2U);
    EXPECT_EQ(outsourcing.at(0).at("points"), -20) << outsourcing.dump();
    EXPECT_EQ(outsourcing.at(1).at("points"), 20) << outsourcing.dump();
    EXPECT_EQ(advanced.at("report").at("works").at(0).at("total_points"), 0);
    const Json* supervisor_report = nullptr;
    for (const auto& entry : advanced.at("report").at("staff")) {
        if (entry.at("staff_id") == "staff_dir") supervisor_report = &entry;
    }
    ASSERT_NE(supervisor_report, nullptr);
    EXPECT_EQ(supervisor_report->at("produced"), 0);
    const auto& growth = supervisor_report->at("growth").at("experience_gain");
    EXPECT_FALSE(growth.contains("animation"));
    ASSERT_TRUE(growth.contains("direction")) << growth.dump();
    ASSERT_TRUE(growth.contains("coordination")) << growth.dump();
    EXPECT_EQ(growth.at("direction"), 10);
    EXPECT_EQ(growth.at("coordination"), 10);
}

TEST(V4CompanyEnding, EmptyArchiveKeepsQualityRatingAndBuildsCandidateSummary) {
    const auto outcome = v4_call(apc::v4::finalize_company, Json{{"state", v4_empty_ended()}});
    ASSERT_FALSE(outcome.contains("error")) << outcome.dump();
    const auto& result = outcome.at("result");
    EXPECT_EQ(result.at("total_projects"), 0);
    EXPECT_EQ(result.at("rating"), "D");
    EXPECT_TRUE(result.at("best_work").is_null());
    EXPECT_EQ(result.at("overall").at("evaluation_model").at("status"), "candidate");
    EXPECT_EQ(result.at("overall").at("score"), result.at("overall").at("quality").get<int>()
        + result.at("overall").at("finance").get<int>() + result.at("overall").at("influence").get<int>()
        + result.at("overall").at("team").get<int>());
}

TEST(V4CommercialRecords, EmptyProjectionIsReadOnlyAndAvailableBeforeEnding) {
    const auto initialized = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto before = apc::v4::state_hash(initialized);
    const auto running = v4_call(apc::v4::commercial_records, Json{{"state", initialized}});
    ASSERT_FALSE(running.contains("error")) << running.dump();
    EXPECT_EQ(running.at("as_of_week"), 0);
    EXPECT_TRUE(running.at("records").empty());
    EXPECT_EQ(running.at("totals").at("total_projects"), 0);
    EXPECT_EQ(running.at("totals").at("gross_revenue"), 0);
    EXPECT_EQ(running.at("totals").at("company_revenue"), 0);
    EXPECT_EQ(running.at("totals").at("project_profit"), 0);
    EXPECT_EQ(running.at("net_cash_change"), 0);
    EXPECT_EQ(apc::v4::state_hash(initialized), before);
    EXPECT_EQ(v4_call(apc::v4::commercial_records, Json{{"state", initialized}}), running);
    expect_error(apc::v4::commercial_records(Json{{"state", initialized}, {"extra", true}}.dump()), "INVALID_INPUT");
}

TEST(V4CommercialRecords, TimelineUsesArchiveOrderAndExcludesSuccessRewardFromCompanyRevenue) {
    auto state = v4_ended_state_with_delivery_and_abort();
    auto& completed = state["archive"]["works"][0];
    auto& completed_finance = completed["finance_summary"];
    completed_finance["success_reward"] = 0;
    completed["company_received"] = completed_finance["commercial_share"].get<std::int64_t>();
    completed_finance["profit"] = completed_finance["contract_received"].get<std::int64_t>()
        - completed_finance["contract_refund"].get<std::int64_t>() + completed_finance["commercial_share"].get<std::int64_t>()
        - completed_finance["investment_paid"].get<std::int64_t>() - completed_finance["total_costs"].get<std::int64_t>();
    completed_finance["success_reward"] = 25;
    completed["company_received"] = completed["company_received"].get<std::int64_t>() + 25;
    completed_finance["profit"] = completed_finance["profit"].get<std::int64_t>() + 25;
    auto forced = Json(completed);
    forced["id"] = "work_forced";
    forced["name"] = "Forced delivery";
    forced["end_reason"] = "company_closed";
    forced["forced"] = true;
    forced["gate_completion_permille"] = 500;
    const std::string completed_id = completed.at("id").get<std::string>();
    const std::string aborted_id = state["archive"]["works"][1].at("id").get<std::string>();
    const auto completed_received = completed.at("company_received").get<std::int64_t>();
    const auto aborted_received = state["archive"]["works"][1].at("company_received").get<std::int64_t>();
    const auto forced_received = forced.at("company_received").get<std::int64_t>();
    state = v4_clone_archive_record(state, forced, "work_forced", "Forced delivery");
    const auto before = apc::v4::state_hash(state);
    const auto projection = v4_call(apc::v4::commercial_records, Json{{"state", state}});
    ASSERT_FALSE(projection.contains("error")) << projection.dump();
    const auto& records = projection.at("records");
    ASSERT_EQ(records.size(), 3U);
    EXPECT_EQ(records.at(0).at("work_id"), completed_id);
    EXPECT_EQ(records.at(1).at("work_id"), aborted_id);
    EXPECT_EQ(records.at(2).at("work_id"), "work_forced");
    EXPECT_TRUE(records.at(0).at("completed").get<bool>());
    EXPECT_FALSE(records.at(1).at("completed").get<bool>());
    EXPECT_FALSE(records.at(2).at("completed").get<bool>());
    EXPECT_EQ(projection.at("totals").at("completed_projects"), 1);
    EXPECT_EQ(projection.at("totals").at("unfinished_projects"), 2);

    std::int64_t gross = 0;
    std::int64_t company = 0;
    std::int64_t profit = 0;
    for (const auto& record : state.at("archive").at("works")) {
        gross += record.at("commercial_revenue").get<std::int64_t>();
        company += record.at("finance_summary").at("commercial_share").get<std::int64_t>();
        profit += record.at("finance_summary").at("profit").get<std::int64_t>();
    }
    EXPECT_EQ(projection.at("totals").at("gross_revenue"), gross);
    EXPECT_EQ(projection.at("totals").at("company_revenue"), company);
    EXPECT_EQ(projection.at("totals").at("project_profit"), profit);
    EXPECT_EQ(records.at(2).at("cumulative_gross_revenue"), gross);
    EXPECT_EQ(records.at(2).at("cumulative_company_revenue"), company);
    EXPECT_EQ(records.at(2).at("cumulative_project_profit"), profit);
    EXPECT_NE(company, completed_received + aborted_received + forced_received);
    EXPECT_EQ(apc::v4::state_hash(state), before);

    const auto finalized = v4_call(apc::v4::finalize_company, Json{{"state", state}});
    ASSERT_FALSE(finalized.contains("error")) << finalized.dump();
    EXPECT_EQ(finalized.at("result").at("commercial").at("gross_revenue"), projection.at("totals").at("gross_revenue"));
    EXPECT_EQ(finalized.at("result").at("commercial").at("company_revenue"), projection.at("totals").at("company_revenue"));
    EXPECT_EQ(finalized.at("result").at("commercial").at("project_profit"), projection.at("totals").at("project_profit"));
}

TEST(V4ArchiveTeamSnapshot, AcceptsLegacyShapeAndRejectsMalformedDetails) {
    auto state = v4_ended_state_with_delivery();
    auto record = state.at("archive").at("works").at(0);
    ASSERT_FALSE(record.at("team").empty());
    auto legacy = record;
    for (const char* key : {"employment", "abilities", "is_supervisor"}) legacy["team"][0].erase(key);
    state["archive"]["works"] = Json::array({legacy});
    const auto legacy_response = v4_call(apc::v4::validate_state, Json{{"state", state}});
    ASSERT_FALSE(legacy_response.contains("error")) << legacy_response.dump();
    EXPECT_EQ(legacy_response.at("valid"), true);

    auto partial = record;
    partial["team"][0].erase("is_supervisor");
    state["archive"]["works"] = Json::array({partial});
    EXPECT_TRUE(v4_call(apc::v4::validate_state, Json{{"state", state}}).contains("error"));

    auto bad_ability = record;
    bad_ability["team"][0]["abilities"]["planning"] = 101;
    state["archive"]["works"] = Json::array({bad_ability});
    EXPECT_TRUE(v4_call(apc::v4::validate_state, Json{{"state", state}}).contains("error"));

    auto unknown = record;
    unknown["team"][0]["extra"] = true;
    state["archive"]["works"] = Json::array({unknown});
    EXPECT_TRUE(v4_call(apc::v4::validate_state, Json{{"state", state}}).contains("error"));
}

TEST(V4ContributorSnapshot, AcceptsLegacyShapeAndRejectsMalformedDetails) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::start_work, Json{{"state", state}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    state["works"][0]["contributor_snapshots"] = Json::array({{{"id", "staff_former"}, {"name", "Former"}, {"role", "animator"}}});
    const auto legacy_response = v4_call(apc::v4::validate_state, Json{{"state", state}});
    ASSERT_FALSE(legacy_response.contains("error")) << legacy_response.dump();
    EXPECT_EQ(legacy_response.at("valid"), true);

    auto partial = state;
    partial["works"][0]["contributor_snapshots"][0]["employment"] = "core";
    EXPECT_TRUE(v4_call(apc::v4::validate_state, Json{{"state", partial}}).contains("error"));

    auto bad_ability = state;
    bad_ability["works"][0]["contributor_snapshots"][0] = {{"id", "staff_former"}, {"name", "Former"}, {"role", "animator"},
        {"employment", "core"}, {"is_supervisor", false},
        {"abilities", {{"planning", 101}, {"direction", 50}, {"drawing", 50}, {"animation", 50}, {"management", 50}, {"postproduction", 50}}}};
    EXPECT_TRUE(v4_call(apc::v4::validate_state, Json{{"state", bad_ability}}).contains("error"));

    auto unknown = state;
    unknown["works"][0]["contributor_snapshots"][0]["extra"] = true;
    EXPECT_TRUE(v4_call(apc::v4::validate_state, Json{{"state", unknown}}).contains("error"));
}

TEST(V4SeriesInheritance, SequelCommercialBaseDerivesFromFrozenPrefixAndIsRevalidated) {
    const auto state = v4_series_deliveries(4, "ip_native", "scifi");
    const auto& works = state.at("archive").at("works");
    ASSERT_EQ(works.size(), 4u);
    static constexpr std::array<int, 5> tiers{{880, 1000, 1080, 1180, 1300}};
    std::vector<Json> priors;
    bool inheritance_applied = false;
    for (const auto& record : works) {
        const auto& channels = record.at("channel_breakdown");
        ASSERT_FALSE(channels.empty());
        const int recorded = channels.at(0).at("series_factor").get<int>();
        EXPECT_EQ(recorded, v4_series_factor(priors, record.at("genre").get<std::string>())) << record.at("id");
        EXPECT_NE(std::find(tiers.begin(), tiers.end(), recorded), tiers.end()) << record.at("id");
        inheritance_applied = inheritance_applied || recorded != 1000;
        for (const auto& line : channels) EXPECT_EQ(line.at("series_factor").get<int>(), recorded);
        // 制作质量与评价独立：渠道毛收入等于冻结因子链的整数乘积
        for (const auto& line : channels) {
            auto gross = line.at("potential").get<std::int64_t>();
            for (const char* key : {"quality_factor", "heat_factor", "reputation_factor", "series_factor", "tv_multiplier"}) {
                gross = gross * line.at(key).get<std::int64_t>() / 1000;
            }
            EXPECT_EQ(line.at("gross").get<std::int64_t>(), gross) << record.at("id");
        }
        priors.push_back(record);
    }
    EXPECT_EQ(priors.at(0).at("channel_breakdown").at(0).at("series_factor").get<int>(), 1000);
    EXPECT_TRUE(inheritance_applied);
    EXPECT_EQ(state.at("archive").at("series").at(0).at("works").size(), 4u);

    // 只取最近三部：更早前作进入前缀也不改变档位
    const auto& first = priors.at(0);
    std::vector<Json> windowed{priors.at(1), priors.at(2), priors.at(3)};
    std::vector<Json> with_older{first, priors.at(1), priors.at(2), priors.at(3)};
    EXPECT_EQ(v4_series_factor(with_older, "scifi"), v4_series_factor(windowed, "scifi"));

    // 更换主要题材降一档，且不低于最低档
    const auto same_genre = v4_series_factor(windowed, "scifi");
    const auto changed_genre = v4_series_factor(windowed, "daily");
    const auto rank = std::find(tiers.begin(), tiers.end(), same_genre) - tiers.begin();
    EXPECT_EQ(changed_genre, tiers[static_cast<std::size_t>(std::max<std::ptrdiff_t>(0, rank - 1))]);
    EXPECT_GE(changed_genre, 880);

    auto tampered = state;
    for (auto& line : tampered.at("archive").at("works").at(1).at("channel_breakdown")) {
        line["series_factor"] = line.at("series_factor").get<int>() + 1;
    }
    const auto response = v4_call(apc::v4::validate_state, Json{{"state", tampered}});
    ASSERT_TRUE(response.contains("error")) << response.dump();
    EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(response.at("error").at("message").get<std::string>().find("BD 积累档位"), std::string::npos)
        << response.dump();

    // 旧档兼容：整组缺省按 1000‰ 读取，不要求历史快照补齐
    auto legacy = state;
    for (auto& record : legacy.at("archive").at("works")) {
        for (auto& line : record.at("channel_breakdown")) line.erase("series_factor");
    }
    EXPECT_FALSE(v4_call(apc::v4::validate_state, Json{{"state", legacy}}).contains("error"));
}

TEST(V4MarketHeat, GenreHeatMappingIsExplicitAndHeatRefreshesWeekly) {
    // C-17：热度只有四个维度键；Offer 题材只经显式映射关联，不得同名直接当热度维度用。
    static const std::array<const char*, 4> dimensions{{"sf", "drama", "family", "romance"}};
    static const std::array<const char*, 4> levels{{"low", "mid", "high", "boom"}};
    static const std::vector<std::string> genres{"action", "fantasy", "scifi", "daily", "idol", "sports"};

    const auto opened = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto& heat = opened.at("market").at("heat");
    ASSERT_TRUE(heat.is_object());
    EXPECT_EQ(heat.size(), dimensions.size());
    for (const char* dimension : dimensions) {
        ASSERT_TRUE(heat.contains(dimension)) << dimension;
        const auto level = heat.at(dimension).at("level").get<std::string>();
        EXPECT_NE(std::find(levels.begin(), levels.end(), level), levels.end()) << dimension;
    }

    // 开局企划的 genre 必须是 Offer 题材枚举，不能是热度维度名。
    for (const auto& offer : opened.at("market").at("slots")) {
        const auto genre = offer.at("genre").get<std::string>();
        EXPECT_NE(std::find(genres.begin(), genres.end(), genre), genres.end()) << genre;
        EXPECT_EQ(std::find(dimensions.begin(), dimensions.end(), genre), dimensions.end()) << genre;
    }

    // 推进一周后热度按坐标刷新，且同输入重放一致。
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", opened}}).at("state");
    const auto& next_heat = advanced.at("market").at("heat");
    ASSERT_TRUE(next_heat.is_object());
    EXPECT_EQ(next_heat.size(), dimensions.size());
    const int current_week = advanced.at("company").at("week").get<int>();
    for (const char* dimension : dimensions) {
        ASSERT_TRUE(next_heat.contains(dimension)) << dimension;
        const auto level = next_heat.at(dimension).at("level").get<std::string>();
        EXPECT_NE(std::find(levels.begin(), levels.end(), level), levels.end()) << dimension;
        const int changed_week = next_heat.at(dimension).at("changed_week").get<int>();
        EXPECT_GE(changed_week, 0) << dimension;
        EXPECT_LE(changed_week, current_week) << dimension;
    }
    const auto replay = v4_call(apc::v4::advance_week, Json{{"state", opened}}).at("state");
    EXPECT_EQ(replay.at("market").at("heat").dump(), next_heat.dump());

    // 反向：题材名混进 heat 键必须被存档校验拒绝（两套分类不得混用）。
    auto tampered = advanced;
    tampered["market"]["heat"]["scifi"] = Json{{"level", "high"}, {"changed_week", current_week}};
    const auto response = v4_call(apc::v4::validate_state, Json{{"state", tampered}});
    ASSERT_TRUE(response.contains("error")) << response.dump();
    EXPECT_NE(response.at("error").at("message").get<std::string>().find("非热度维度键"), std::string::npos)
        << response.dump();
}

TEST(V4CommercialRecords, RejectsMalformedArchiveAndAtomicOverflow) {
    auto state = v4_ended_state_with_delivery();
    auto unknown = state;
    unknown["archive"]["works"][0]["extra"] = true;
    const auto unknown_response = v4_call(apc::v4::commercial_records, Json{{"state", unknown}});
    ASSERT_TRUE(unknown_response.contains("error"));
    EXPECT_EQ(unknown_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(unknown_response.at("error").at("message").get<std::string>().find("INV-22"), std::string::npos);

    auto bad_channel = state;
    bad_channel["archive"]["works"][0]["channel_breakdown"][0]["owner"] = "committee_pool";
    const auto channel_response = v4_call(apc::v4::commercial_records, Json{{"state", bad_channel}});
    ASSERT_TRUE(channel_response.contains("error"));
    EXPECT_EQ(channel_response.at("error").at("code"), "INVALID_STATE");

    const auto maximum = std::numeric_limits<std::int64_t>::max();
    // 用一条完全自洽的「bd 渠道 + 合同模式」记录把单部商业收入推到 int64 上限：
    // 合同模式要求 commercial_allocations 为空、committee_pool=0；bd 渠道不参与固定成本池扣除，
    // 因此只需让 bd_revenue = commercial_share = gross = net，就能同时满足渠道与分账对账。
    auto large = state.at("archive").at("works").at(0);
    const auto distribution = large.at("finance_summary").at("costs").value("distribution", static_cast<std::int64_t>(0));
    large["commercial_revenue"] = maximum;
    large["bd_gross"] = maximum;
    large["bd_revenue"] = maximum;
    large["committee_pool"] = 0;
    large["investor_share"] = 0;
    large["company_received"] = maximum;
    large["channel_breakdown"] = Json::array({large.at("channel_breakdown").at(0)});
    auto& channel = large["channel_breakdown"][0];
    channel["window"] = "bd_dvd";
    channel["gross"] = maximum;
    channel["net"] = maximum;
    channel["revenue"] = maximum;
    channel["company_received"] = maximum;
    channel["owner"] = "company";
    channel["channel_fee_permille"] = 0;
    channel["channel_fee"] = 0;
    channel["agency_fee_permille"] = 0;
    auto& finance = large["finance_summary"];
    finance["contract_received"] = 0;
    finance["contract_refund"] = 0;
    finance["investment_paid"] = 0;
    finance["commercial_share"] = maximum;
    finance["bd_revenue"] = maximum;
    finance["success_reward"] = 0;
    // 发行成本保留与流水一致的值；total_costs/profit 按对账公式同步。
    finance["costs"] = Json{{"distribution", distribution}};
    finance["total_costs"] = distribution;
    finance["profit"] = maximum - distribution;
    auto overflow = state;
    overflow["archive"]["works"] = Json::array({large});
    auto second = large;
    overflow = v4_clone_archive_record(overflow, second, "work_large_second", "Second large delivery");
    const auto overflow_response = v4_call(apc::v4::commercial_records, Json{{"state", overflow}});
    ASSERT_TRUE(overflow_response.contains("error"));
    EXPECT_EQ(overflow_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(overflow_response.at("error").at("message").get<std::string>().find("商业记录累计值溢出"), std::string::npos);
}

TEST(V4CompanyEnding, TeamScoreCapsAbilityAndMaturityAtFifteenPoints) {
    auto state = v4_empty_ended();
    for (auto& member : state["staff"]) {
        if (member.at("employment") != "core") continue;
        for (auto& ability : member["abilities"].items()) ability.value() = 100;
        for (auto& potential : member["potential"].items()) potential.value() = 100;
        for (auto& revealed : member["revealed_potential"].items()) revealed.value() = true;
        for (auto& experience : member["experience"].items()) experience.value() = 1000;
    }
    const auto outcome = v4_call(apc::v4::finalize_company, Json{{"state", state}});
    ASSERT_FALSE(outcome.contains("error")) << outcome.dump();
    EXPECT_EQ(outcome.at("result").at("overall").at("team"), 15);
    EXPECT_LE(outcome.at("result").at("overall").at("score").get<int>(), 70);
}

TEST(V4CompanyEnding, BankruptcyOverridesAchievementsButKeepsBothPolarities) {
    auto state = v4_empty_ended();
    state["company"]["end_reason"] = "bankrupt";
    state["staff"][0]["experience"]["planning"] = 1;
    std::int64_t ledger_total = 0;
    for (const auto& entry : state["finance"]["entries"]) ledger_total += entry["amount"].get<std::int64_t>();
    const std::int64_t opening_funds = state["finance"]["opening_funds"].get<std::int64_t>();
    state["finance"]["entries"].push_back({{"id", "fixture_native_bankrupt"}, {"week", 0}, {"work_id", nullptr},
        {"category", "penalty"}, {"amount", -opening_funds - ledger_total - 1}, {"counterparty", nullptr}, {"memo", "fixture"}});
    state["finance"]["balance"] = -1;
    const auto outcome = v4_call(apc::v4::finalize_company, Json{{"state", state}});
    ASSERT_FALSE(outcome.contains("error")) << outcome.dump();
    const auto& result = outcome.at("result");
    EXPECT_EQ(result.at("overall").at("base_ending"), "D");
    EXPECT_EQ(result.at("overall").at("ending"), "D");
    bool positive = false;
    bool negative = false;
    for (const auto& evaluation : result.at("evaluations")) {
        positive = positive || evaluation.at("polarity") == "positive";
        negative = negative || evaluation.at("polarity") == "negative";
    }
    EXPECT_TRUE(positive);
    EXPECT_TRUE(negative);
}

TEST(V4CompanyEnding, CashRatioHandlesInt64BoundariesWithoutOverflow) {
    const auto maximum = std::numeric_limits<std::int64_t>::max();
    auto loss = v4_empty_ended();
    loss["finance"]["opening_funds"] = maximum;
    loss["finance"]["balance"] = 0;
    loss["finance"]["entries"] = Json::array({{{"id", "fixture_native_loss"}, {"week", 0}, {"work_id", nullptr},
        {"category", "penalty"}, {"amount", -maximum}, {"counterparty", nullptr}, {"memo", "fixture"}}});
    const auto loss_result = v4_call(apc::v4::finalize_company, Json{{"state", loss}});
    ASSERT_FALSE(loss_result.contains("error")) << loss_result.dump();
    EXPECT_EQ(loss_result.at("result").at("net_cash_change"), -maximum);
    EXPECT_EQ(loss_result.at("result").at("overall").at("finance"), 0);

    auto gain = v4_empty_ended();
    gain["finance"]["opening_funds"] = 1;
    gain["finance"]["balance"] = maximum;
    gain["finance"]["entries"] = Json::array({{{"id", "fixture_native_gain"}, {"week", 0}, {"work_id", nullptr},
        {"category", "success_reward_received"}, {"amount", maximum - 1}, {"counterparty", nullptr}, {"memo", "fixture"}}});
    const auto gain_result = v4_call(apc::v4::finalize_company, Json{{"state", gain}});
    ASSERT_FALSE(gain_result.contains("error")) << gain_result.dump();
    EXPECT_EQ(gain_result.at("result").at("overall").at("finance"), 20);
}

TEST(V4CompanyEnding, TamperedSummaryIsRejectedBeforeFinalization) {
    const auto finalized = v4_call(apc::v4::finalize_company, Json{{"state", v4_empty_ended()}}).at("state");
    auto invalid = finalized;
    invalid["archive"]["company_result"]["overall"]["score"] = invalid["archive"]["company_result"]["overall"]["score"].get<int>() + 1;
    const auto response = v4_call(apc::v4::finalize_company, Json{{"state", invalid}});
    ASSERT_TRUE(response.contains("error"));
    EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(response.at("error").at("message").get<std::string>().find("INV-22"), std::string::npos);
}

TEST(V4CompanyEnding, RejectsUnknownEndReasonAndTimeLimitBeforeWeekFiveTwenty) {
    auto unknown = v4_empty_ended();
    unknown["company"]["end_reason"] = "retired";
    auto unknown_response = v4_call(apc::v4::finalize_company, Json{{"state", unknown}});
    ASSERT_TRUE(unknown_response.contains("error"));
    EXPECT_EQ(unknown_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(unknown_response.at("error").at("message").get<std::string>().find("INV-21 company.end_reason"), std::string::npos);

    auto early = v4_empty_ended();
    early["company"]["end_reason"] = "time_limit";
    early["company"]["week"] = 519;
    auto early_response = v4_call(apc::v4::finalize_company, Json{{"state", early}});
    ASSERT_TRUE(early_response.contains("error"));
    EXPECT_EQ(early_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(early_response.at("error").at("message").get<std::string>().find("INV-21 time_limit"), std::string::npos);
}

TEST(V4CompanyEnding, RejectsNegativeCompanyReputation) {
    auto state = v4_empty_ended();
    state["company"]["reputation"] = -1;
    const auto response = v4_call(apc::v4::finalize_company, Json{{"state", state}});
    ASSERT_TRUE(response.contains("error"));
    EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(response.at("error").at("message").get<std::string>().find("INV-21 company.reputation"), std::string::npos);
}

TEST(V4CompanyEnding, ArchiveProfitRejectsSignedInt64Underflow) {
    const auto initialized = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    const auto started = v4_call(apc::v4::start_work, Json{{"state", initialized}, {"offer_id", "offer_01"}, {"mode", "contract"}}).at("state");
    const auto aborted = v4_call(apc::v4::abort_work, Json{{"state", started}, {"work_id", "work_01"}}).at("state");
    auto state = v4_call(apc::v4::end_company, Json{{"state", aborted}}).at("state");
    ASSERT_EQ(state.at("archive").at("works").size(), 1);
    auto& finance = state["archive"]["works"][0]["finance_summary"];
    const auto maximum = std::numeric_limits<std::int64_t>::max();
    finance["contract_received"] = 0;
    finance["contract_refund"] = 2;
    finance["investment_paid"] = 0;
    finance["commercial_share"] = 0;
    finance["bd_revenue"] = 0;
    finance["success_reward"] = 0;
    finance["penalty"] = 0;
    finance["costs"] = Json{{"production", maximum}};
    finance["total_costs"] = maximum;
    finance["profit"] = maximum;
    state["archive"]["works"][0]["commercial_revenue"] = 0;
    state["archive"]["works"][0]["bd_gross"] = 0;
    state["archive"]["works"][0]["bd_revenue"] = 0;
    state["archive"]["works"][0]["committee_pool"] = 0;
    state["archive"]["works"][0]["investor_share"] = 0;
    state["archive"]["works"][0]["company_received"] = 0;
    state["archive"]["works"][0]["channel_breakdown"] = Json::array();
    const auto response = v4_call(apc::v4::finalize_company, Json{{"state", state}});
    ASSERT_TRUE(response.contains("error"));
    EXPECT_EQ(response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(response.at("error").at("message").get<std::string>().find("INV-22"), std::string::npos);
}

TEST(V4CompanyEnding, FinanceLedgerRejectsInt64Overflow) {
    const auto maximum = std::numeric_limits<std::int64_t>::max();
    const auto minimum = std::numeric_limits<std::int64_t>::min();
    auto sum_overflow = v4_empty_ended();
    sum_overflow["company"]["end_reason"] = "bankrupt";
    sum_overflow["finance"]["opening_funds"] = 0;
    sum_overflow["finance"]["balance"] = -2;
    sum_overflow["finance"]["entries"] = Json::array({
        {{"id", "fixture_native_overflow_a"}, {"week", 0}, {"work_id", nullptr}, {"category", "contract_received"}, {"amount", maximum}, {"counterparty", nullptr}, {"memo", "fixture"}},
        {{"id", "fixture_native_overflow_b"}, {"week", 0}, {"work_id", nullptr}, {"category", "contract_received"}, {"amount", maximum}, {"counterparty", nullptr}, {"memo", "fixture"}}
    });
    const auto sum_response = v4_call(apc::v4::finalize_company, Json{{"state", sum_overflow}});
    ASSERT_TRUE(sum_response.contains("error"));
    EXPECT_EQ(sum_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(sum_response.at("error").at("message").get<std::string>().find("INV-16 流水合计溢出"), std::string::npos);

    auto balance_overflow = v4_empty_ended();
    balance_overflow["company"]["end_reason"] = "bankrupt";
    balance_overflow["finance"]["opening_funds"] = maximum;
    balance_overflow["finance"]["balance"] = minimum;
    balance_overflow["finance"]["entries"] = Json::array({
        {{"id", "fixture_native_balance_overflow"}, {"week", 0}, {"work_id", nullptr}, {"category", "success_reward_received"}, {"amount", 1}, {"counterparty", nullptr}, {"memo", "fixture"}}
    });
    const auto balance_response = v4_call(apc::v4::finalize_company, Json{{"state", balance_overflow}});
    ASSERT_TRUE(balance_response.contains("error"));
    EXPECT_EQ(balance_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(balance_response.at("error").at("message").get<std::string>().find("INV-16 期初加流水合计溢出"), std::string::npos);
}

TEST(V4CompanyEnding, EnforcesTerminalStatusReasonAndResultOwnership) {
    auto missing_reason = v4_empty_ended();
    missing_reason["company"]["end_reason"] = nullptr;
    const auto missing_response = v4_call(apc::v4::finalize_company, Json{{"state", missing_reason}});
    ASSERT_TRUE(missing_response.contains("error"));
    EXPECT_EQ(missing_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(missing_response.at("error").at("message").get<std::string>().find("INV-21 closing/ended"), std::string::npos);

    auto initialized = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    initialized["company"]["end_reason"] = "voluntary";
    const auto running_response = v4_call(apc::v4::finalize_company, Json{{"state", initialized}});
    ASSERT_TRUE(running_response.contains("error"));
    EXPECT_EQ(running_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(running_response.at("error").at("message").get<std::string>().find("INV-21 running"), std::string::npos);

    auto finalized = v4_call(apc::v4::finalize_company, Json{{"state", v4_empty_ended()}}).at("state");
    finalized["company"]["status"] = "running";
    finalized["company"]["end_reason"] = nullptr;
    const auto result_response = v4_call(apc::v4::finalize_company, Json{{"state", finalized}});
    ASSERT_TRUE(result_response.contains("error"));
    EXPECT_EQ(result_response.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(result_response.at("error").at("message").get<std::string>().find("INV-22 archive.company_result"), std::string::npos);
}

namespace {
using V4Method = std::string (*)(const std::string&);

Json v4_ok(V4Method method, const Json& request) {
    const auto result = Json::parse(method(request.dump()));
    EXPECT_FALSE(result.contains("error")) << result.dump();
    return result;
}

Json m3_blueprint() {
    return Json::parse(R"({
        "schema_version":1,"id":"native_m3","name":"Native M3 fixture","scale":"short",
        "episode_count":1,"work_unit":"centi_staff_week",
        "common":[{"key":"series_comp","name":"Series composition","ability":"planning","secondary_ability":"direction","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":[],"quality_weight_permille":200}],
        "episode":[{
            "key":"script","stage":"content_design","name":"Script","ability":"planning","secondary_ability":"direction","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":[],"quality_weight_permille":140
        },{
            "key":"storyboard","stage":"storyboard_key_animation","name":"Storyboard","ability":"direction","secondary_ability":"planning","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":["script"],"quality_weight_permille":140
        },{
            "key":"inbetween","stage":"animation","name":"Animation","ability":"animation","secondary_ability":"original_art","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":["storyboard"],"outsourceable":true,"quality_weight_permille":140
        },{
            "key":"background","stage":"art_visual","name":"Background","ability":"drawing","secondary_ability":"photography","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":["storyboard"],"quality_weight_permille":140
        },{
            "key":"composite","stage":"photography_editing","name":"Composite","ability":"postproduction","secondary_ability":"original_art","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":["inbetween","background"],"quality_weight_permille":140
        },{
            "key":"master","stage":"sound_delivery","name":"Master","ability":"postproduction","secondary_ability":"sound","polish_work_done":0,"polish_weeks":0,"work_total":100,"deliver_at":1000,"deps":["composite"],"is_gate":true,"quality_weight_permille":100
        }]
    })");
}

Json m3_contention_state(const char* winner) {
    auto state = v4_ok(apc::v4::initialize, {{"seed", 3}}).at("state");
    state = v4_ok(apc::v4::instantiate_work, {{"state", state}, {"blueprint", m3_blueprint()}, {"work_id", "work_z"}, {"duration_weeks", 26}}).at("state");
    Json supervisor;
    for (const auto& member : state.at("staff")) {
        if (member.at("role") == "监督") { supervisor = member; break; }
    }
    supervisor["id"] = "staff_pm";
    supervisor["name"] = "Spare supervisor";
    supervisor["assignment_work_id"] = nullptr;
    supervisor["last_participation"] = nullptr;
    state.at("staff").push_back(supervisor);
    state = v4_ok(apc::v4::instantiate_work, {{"state", state}, {"blueprint", m3_blueprint()}, {"work_id", "work_a"}, {"duration_weeks", 26}}).at("state");
    state = v4_ok(apc::v4::assign_staff, {{"state", state}, {"staff_id", "staff_dir"}, {"work_id", "work_z"}}).at("state");
    state = v4_ok(apc::v4::assign_staff, {{"state", state}, {"staff_id", "staff_pm"}, {"work_id", "work_a"}}).at("state");
    const char* first = std::string(winner) == "work_a" ? "work_z" : "work_a";
    state = v4_ok(apc::v4::assign_staff, {{"state", state}, {"staff_id", "staff_ka"}, {"work_id", first}}).at("state");
    return v4_ok(apc::v4::assign_staff, {{"state", state}, {"staff_id", "staff_ka"}, {"work_id", winner}}).at("state");
}

// #52 多项目并行/状态隔离：与 docs/fixtures/v4_multi_project_cases.json 的 MP-01…MP-06 同口径，
// 让 DA §22.5 的遍历序与结项隔离在原生 C++ 核心上也被验证，而不只跑 WASM。
Json mp_pair_state() {
    auto state = v4_ok(apc::v4::initialize, {{"seed", 3}}).at("state");
    state = v4_ok(apc::v4::instantiate_work, {{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_a"}, {"duration_weeks", 26}}).at("state");
    Json supervisor = Json::object();
    for (const auto& member : state.at("staff")) {
        if (member.at("role") == "监督") { supervisor = member; break; }
    }
    EXPECT_FALSE(supervisor.empty());
    supervisor["id"] = "staff_pm";
    supervisor["name"] = "Spare supervisor";
    supervisor["assignment_work_id"] = nullptr;
    supervisor["last_participation"] = nullptr;
    state.at("staff").push_back(supervisor);
    state = v4_ok(apc::v4::instantiate_work, {{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_b"}, {"duration_weeks", 26}}).at("state");
    state = v4_ok(apc::v4::assign_staff, {{"state", state}, {"staff_id", "staff_dir"}, {"work_id", "work_a"}}).at("state");
    return v4_ok(apc::v4::assign_staff, {{"state", state}, {"staff_id", "staff_anim"}, {"work_id", "work_b"}}).at("state");
}

// 与 scripts/v4.test.mjs 的 injectedEvent 同形：两个项目挂同一条 event_id。
Json mp_pending_event(const std::string& work_id) {
    return Json{
        {"event_id", "schedule_slip"}, {"name", "作画进度落后"}, {"work_id", work_id},
        {"triggered_week", 0}, {"expires_week", nullptr}, {"cooldown_weeks", 4},
        {"once_per_project", false}, {"viewed", false},
        {"options", Json::array({Json{
            {"id", "accept"}, {"label", "维持原计划"}, {"kind", "abandon"}, {"risk_hint", ""}, {"cost", 0},
            {"effects", Json::array({Json{{"scope", "stage"}, {"target", "quality"}, {"stage", "animation"}, {"value", -3}}})}}})}
    };
}

// DEC-EVENT-001：只有未查看事件阻塞周推进，查看不等于结清。
Json mp_view_pending(Json state) {
    for (const auto& pending : state.at("events").at("pending")) {
        if (pending.at("viewed").get<bool>()) continue;
        state = v4_ok(apc::v4::view_event, {{"state", state}, {"work_id", pending.at("work_id")},
            {"event_id", pending.at("event_id")}}).at("state");
    }
    return state;
}

Json mp_work(const Json& state, const std::string& work_id) {
    for (const auto& work : state.at("works")) {
        if (work.at("id").get<std::string>() == work_id) return work;
    }
    return nullptr;
}

// INV-16：现金余额必须等于期初资金加全部流水净额。
bool mp_cash_identity(const Json& state) {
    const auto& finance = state.at("finance");
    std::int64_t ledger = finance.at("opening_funds").get<std::int64_t>();
    for (const auto& entry : finance.at("entries")) ledger += entry.at("amount").get<std::int64_t>();
    return finance.at("balance").get<std::int64_t>() == ledger;
}
}

TEST(V4M3, SameStaffContentionIsUniqueAndOrderIndependent) {
    for (const char* winner : {"work_a", "work_z"}) {
        SCOPED_TRACE(winner);
        auto straight = v4_ok(apc::v4::advance_week, {{"state", m3_contention_state(winner)}});
        auto reordered_state = m3_contention_state(winner);
        std::reverse(reordered_state.at("works").begin(), reordered_state.at("works").end());
        std::reverse(reordered_state.at("staff").begin(), reordered_state.at("staff").end());
        const auto reordered = v4_ok(apc::v4::advance_week, {{"state", reordered_state}});
        auto sorted_state = m3_contention_state(winner);
        const auto by_id = [](const Json& left, const Json& right) {
            return left.at("id").get<std::string>() < right.at("id").get<std::string>();
        };
        std::sort(sorted_state.at("works").begin(), sorted_state.at("works").end(), by_id);
        std::sort(sorted_state.at("staff").begin(), sorted_state.at("staff").end(), by_id);
        const auto sorted = v4_ok(apc::v4::advance_week, {{"state", sorted_state}});

        for (const auto* variant : {&reordered, &sorted}) {
            EXPECT_EQ(variant->at("report"), straight.at("report"));
            EXPECT_EQ(v4_ok(apc::v4::hash_state, {{"state", variant->at("state")}}).at("hash"),
                      v4_ok(apc::v4::hash_state, {{"state", straight.at("state")}}).at("hash"));
        }
        for (const auto& member : straight.at("state").at("staff")) {
            if (member.at("id") == "staff_ka") EXPECT_EQ(member.at("assignment_work_id"), winner);
        }

        std::map<std::string, int> contributions;
        for (const auto& work : straight.at("state").at("works")) {
            const auto count = [&](const Json& items) {
                for (const auto& item : items) {
                    for (const auto& contributor : item.at("contributors")) {
                        if (contributor == "staff_ka") ++contributions[work.at("id").get<std::string>()];
                    }
                }
            };
            count(work.at("common").at("items"));
            for (const auto& episode : work.at("episodes")) {
                for (const auto& stage : episode.at("stages")) count(stage.at("items"));
            }
        }
        const std::string loser = std::string(winner) == "work_a" ? "work_z" : "work_a";
        EXPECT_GT(contributions[winner], 0);
        EXPECT_EQ(contributions[loser], 0);
        const auto& finance = straight.at("state").at("finance");
        std::int64_t balance = finance.at("opening_funds").get<std::int64_t>();
        for (const auto& entry : finance.at("entries")) balance += entry.at("amount").get<std::int64_t>();
        EXPECT_EQ(finance.at("balance"), balance);
    }
}

TEST(V4MultiProject, WeeklySettlementIsIndependentOfArrayOrder) {
    const auto base = mp_pair_state();
    const auto straight = v4_ok(apc::v4::advance_week, {{"state", mp_view_pending(base)}});
    const auto straight_hash = v4_ok(apc::v4::hash_state, {{"state", straight.at("state")}}).at("hash");
    const auto by_id = [](const Json& left, const Json& right) {
        return left.at("id").get<std::string>() < right.at("id").get<std::string>();
    };
    for (int mode = 0; mode < 4; ++mode) {
        SCOPED_TRACE(mode);
        auto variant_state = base;
        if (mode == 0) std::reverse(variant_state["works"].begin(), variant_state["works"].end());
        else if (mode == 1) std::reverse(variant_state["staff"].begin(), variant_state["staff"].end());
        else if (mode == 2) std::sort(variant_state["works"].begin(), variant_state["works"].end(), by_id);
        else {
            std::sort(variant_state["works"].begin(), variant_state["works"].end(), by_id);
            std::sort(variant_state["staff"].begin(), variant_state["staff"].end(), by_id);
        }
        const auto variant = v4_ok(apc::v4::advance_week, {{"state", mp_view_pending(variant_state)}});
        EXPECT_EQ(variant.at("report"), straight.at("report"));
        EXPECT_EQ(v4_ok(apc::v4::hash_state, {{"state", variant.at("state")}}).at("hash"), straight_hash);
    }

    // 并行推进互不串写：两名员工的贡献者集合必须只出现在自己的项目里。
    const auto settled = straight.at("state");
    for (const char* work_id : {"work_a", "work_b"}) {
        SCOPED_TRACE(work_id);
        const auto work = mp_work(settled, work_id);
        ASSERT_FALSE(work.is_null());
        std::int64_t done = 0;
        for (const auto& item : work.at("common").at("items")) done += item.at("work_done").get<std::int64_t>();
        for (const auto& episode : work.at("episodes")) {
            for (const auto& stage : episode.at("stages")) {
                for (const auto& item : stage.at("items")) done += item.at("work_done").get<std::int64_t>();
            }
        }
        EXPECT_GT(done, 0) << "两个项目都必须真实推进，否则顺序无关断言形同虚设";
    }
    for (const char* staff_id : {"staff_dir", "staff_anim"}) {
        SCOPED_TRACE(staff_id);
        const std::string expected = std::string(staff_id) == "staff_dir" ? "work_a" : "work_b";
        std::set<std::string> seen;
        for (const char* work_id : {"work_a", "work_b"}) {
            const auto work = mp_work(settled, work_id);
            ASSERT_FALSE(work.is_null());
            const auto& items = work.at("common").at("items");
            for (const auto& item : items) {
                for (const auto& contributor : item.at("contributors")) {
                    if (contributor == staff_id) seen.insert(work_id);
                }
            }
            for (const auto& episode : work.at("episodes")) {
                for (const auto& stage : episode.at("stages")) {
                    for (const auto& item : stage.at("items")) {
                        for (const auto& contributor : item.at("contributors")) {
                            if (contributor == staff_id) seen.insert(work_id);
                        }
                    }
                }
            }
        }
        EXPECT_EQ(seen, std::set<std::string>{expected});
    }
    // 未登记 request_release 撤回计划时，周结算不得改写员工归属（DA §22.5）：归属只由玩家命令与立项监督绑定决定。
    for (const auto& before_member : base.at("staff")) {
        for (const auto& after_member : settled.at("staff")) {
            if (after_member.at("id") != before_member.at("id")) continue;
            EXPECT_EQ(after_member.at("assignment_work_id"), before_member.at("assignment_work_id"))
                << "员工 " << before_member.at("id").get<std::string>() << " 的归属被周结算改写";
        }
    }
    EXPECT_TRUE(mp_cash_identity(settled));
}

TEST(V4MultiProject, SettlementIsolationKeepsOtherProjectsAndPendingEvents) {
    auto state = mp_pair_state();
    state["events"]["pending"].push_back(mp_pending_event("work_a"));
    state["events"]["pending"].push_back(mp_pending_event("work_b"));

    // DEC-EVENT-001 + DA §22.2：本项目的待处理事件阻塞结项，且失败不回传被改写的状态。
    const auto blocked = v4_call(apc::v4::abort_work, {{"state", state}, {"work_id", "work_a"}});
    ASSERT_TRUE(blocked.contains("error")) << blocked.dump();
    EXPECT_EQ(blocked.at("error").at("code"), "INVALID_PHASE");
    EXPECT_NE(blocked.at("error").at("message").get<std::string>().find("该项目仍有待处理事件"), std::string::npos);
    EXPECT_FALSE(blocked.contains("state")) << "预检失败必须整笔回滚，不得返回半结算状态";

    // 按 (work_id,event_id) 结清只清本项目，同 event_id 的别项目事件必须保留。
    state = v4_ok(apc::v4::resolve_event, {{"state", state}, {"work_id", "work_a"},
        {"event_id", "schedule_slip"}, {"option_id", "accept"}}).at("state");
    ASSERT_EQ(state.at("events").at("pending").size(), 1U);
    EXPECT_EQ(state.at("events").at("pending").at(0).at("work_id"), "work_b");

    const auto before = state;
    state = v4_ok(apc::v4::abort_work, {{"state", state}, {"work_id", "work_a"}}).at("state");

    EXPECT_TRUE(mp_work(state, "work_a").is_null());
    ASSERT_FALSE(mp_work(state, "work_b").is_null());
    EXPECT_EQ(mp_work(state, "work_b"), mp_work(before, "work_b"));
    EXPECT_EQ(state.at("works").size(), 1U);
    EXPECT_EQ(state.at("archive").at("works").size(), 1U);
    bool director_released = false;
    for (const auto& member : state.at("staff")) {
        if (member.at("id") != "staff_dir") continue;
        director_released = member.at("assignment_work_id").is_null();
    }
    EXPECT_TRUE(director_released);
    // 别项目事件在结项后仍完整保留，不被静默丢弃。
    ASSERT_EQ(state.at("events").at("pending").size(), 1U);
    EXPECT_EQ(state.at("events").at("pending").at(0).at("work_id"), "work_b");
    EXPECT_TRUE(mp_cash_identity(state));
}

TEST(V4StaffFlow, PreviewNextWeekIsReadOnlyAndMatchesSettlement) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_flow"}, {"duration_weeks", 26}}).at("state");
    std::string staff_id;
    for (const auto& member : state.at("staff")) {
        if (member.at("employment") == "core") { staff_id = member.at("id").get<std::string>(); break; }
    }
    ASSERT_FALSE(staff_id.empty());
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", staff_id}, {"work_id", "work_flow"}}).at("state");
    const auto before = apc::v4::state_hash(state);
    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    EXPECT_EQ(apc::v4::state_hash(state), before);
    ASSERT_EQ(preview.at("works").size(), 1U);
    const auto& line = preview.at("works").at(0);
    ASSERT_FALSE(line.at("assignments").empty());
    const std::set<std::string> reasons{"首次投入", "转入本项目", "继续本职", "补位", "跨集同岗", "同阶段补位", "下游协力", "回补上游", "人工指派"};
    const std::set<std::string> priorities{"定向目标", "未达门槛", "阶段推进"};
    for (const auto& item : line.at("assignments")) {
        EXPECT_TRUE(reasons.count(item.at("reason").get<std::string>()) == 1) << item.dump();
        EXPECT_TRUE(priorities.count(item.at("priority").get<std::string>()) == 1) << item.dump();
        EXPECT_GT(item.at("points").get<int>(), 0);
    }
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    std::map<std::string, int> actual;
    for (const auto& work : advanced.at("report").at("works")) {
        if (work.at("work_id") != "work_flow") continue;
        for (const auto& item : work.at("items")) {
            actual[item.at("item_id").get<std::string>()] += item.at("points").get<int>();
        }
    }
    std::map<std::string, int> expected;
    for (const auto& item : line.at("assignments")) {
        expected[item.at("item_id").get<std::string>()] += item.at("points").get<int>();
    }
    for (const auto& [item_id, points] : expected) {
        EXPECT_EQ(actual[item_id], points) << item_id;
    }
}

TEST(V4StaffFlow, ForcedRestTriggersAfterOvertimeWeekAndKeepsSalaryAndAssignment) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_rest"}, {"duration_weeks", 26}}).at("state");
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_dir"},
        {"work_id", "work_rest"}}).at("state");
    for (auto& work : state["works"]) {
        work["plan"]["outsourcing"] = "none";
        work["plan"]["overtime"] = true;
    }
    for (auto& member : state["staff"]) {
        if (member.at("id") == "staff_dir") member["fatigue"] = 77;   // 77+8+6=91，触发 2 周休养
    }

    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    const Json* preview_line = nullptr;
    for (const auto& line : preview.at("staff_fatigue")) {
        if (line.at("staff_id") == "staff_dir") preview_line = &line;
    }
    ASSERT_NE(preview_line, nullptr) << preview.dump();
    EXPECT_EQ(preview_line->at("status"), "work");
    EXPECT_EQ(preview_line->at("fatigue_after_min").get<int>(), 91);
    EXPECT_EQ(preview_line->at("forced_rest_weeks_next").get<int>(), 2);

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    const auto& report_staff = advanced.at("report").at("staff");
    auto report_it = std::find_if(report_staff.begin(), report_staff.end(), [](const Json& member) {
        return member.at("staff_id") == "staff_dir";
    });
    ASSERT_NE(report_it, report_staff.end());
    EXPECT_GT(report_it->at("produced").get<int>(), 0);
    bool salary_paid = false;
    for (const auto& entry : advanced.at("state").at("finance").at("entries")) {
        if (entry.at("week") == 0 && entry.at("id") == "w0.salary.staff_dir") salary_paid = true;
    }
    EXPECT_TRUE(salary_paid);
    for (const auto& member : advanced.at("state").at("staff")) {
        if (member.at("id") != "staff_dir") continue;
        EXPECT_EQ(member.at("forced_rest_weeks").get<int>(), 2);
        EXPECT_EQ(member.at("assignment_work_id"), "work_rest");
    }

    // 休养周：保留归属与工资，但不产出；周结后倒计时归零。
    Json resting_state = advanced.at("state");
    resting_state["events"]["pending"] = Json::array();
    const auto resting = v4_call(apc::v4::advance_week, Json{{"state", resting_state}});
    ASSERT_FALSE(resting.contains("error")) << resting.dump();
    for (const auto& member : resting.at("report").at("staff")) {
        if (member.at("staff_id") == "staff_dir") EXPECT_EQ(member.at("produced").get<int>(), 0);
    }
    for (const auto& member : resting.at("state").at("staff")) {
        if (member.at("id") != "staff_dir") continue;
        EXPECT_EQ(member.at("forced_rest_weeks").get<int>(), 1);
        EXPECT_EQ(member.at("assignment_work_id"), "work_rest");
    }
}

TEST(V4StaffFlow, NormalWeekHighFatigueAlsoTriggersRedLight) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_no_red"}, {"duration_weeks", 26}}).at("state");
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_dir"},
        {"work_id", "work_no_red"}}).at("state");
    for (auto& work : state["works"]) work["plan"]["outsourcing"] = "none";
    for (auto& member : state["staff"]) {
        if (member.at("id") == "staff_dir") member["fatigue"] = 95;
    }

    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    for (const auto& line : preview.at("staff_fatigue")) {
        if (line.at("staff_id") != "staff_dir") continue;
        EXPECT_EQ(line.at("fatigue_after_min").get<int>(), 100);
        // 2026-12-04 zm 裁决（#63）：只看周末最终疲劳值，常规周同样触发 2 周休养。
        EXPECT_EQ(line.at("forced_rest_weeks_next").get<int>(), 2);
    }

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    for (const auto& member : advanced.at("state").at("staff")) {
        if (member.at("id") != "staff_dir") continue;
        EXPECT_EQ(member.at("fatigue").get<int>(), 100);
        EXPECT_EQ(member.at("forced_rest_weeks").get<int>(), 2);
    }
}

TEST(V4StaffFlow, RedLightBoundaryIsExactlyNinetyOnWeekendFatigue) {
    // 2026-12-04 zm 裁决（#63 A）：周末疲劳结算后 `F_end >= 90` 触发连续 2 周休养。
    // 边界必须落在 90 本身——89 不触发，90 触发；既有用例只覆盖 91/95/96。
    const auto state_with_fatigue = [](int fatigue) {
        auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
        state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
            {"work_id", "work_boundary"}, {"duration_weeks", 26}}).at("state");
        state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_dir"},
            {"work_id", "work_boundary"}}).at("state");
        for (auto& work : state["works"]) work["plan"]["outsourcing"] = "none";
        for (auto& member : state["staff"]) {
            if (member.at("id") == "staff_dir") member["fatigue"] = fatigue;
        }
        return state;
    };

    const std::vector<std::pair<int, int>> cases{{81, 0}, {82, 2}};
    for (const auto& entry : cases) {
        const int fatigue = entry.first;
        const int expected_next = entry.second;
        const auto state = state_with_fatigue(fatigue);
        const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
        ASSERT_FALSE(preview.contains("error")) << preview.dump();
        int preview_next = -1;
        for (const auto& line : preview.at("staff_fatigue")) {
            if (line.at("staff_id") != "staff_dir") continue;
            EXPECT_EQ(line.at("fatigue_after_min").get<int>(), fatigue + 8);
            preview_next = line.at("forced_rest_weeks_next").get<int>();
        }
        EXPECT_EQ(preview_next, expected_next) << "fatigue=" << fatigue;

        const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
        ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
        for (const auto& member : advanced.at("state").at("staff")) {
            if (member.at("id") != "staff_dir") continue;
            EXPECT_EQ(member.at("fatigue").get<int>(), fatigue + 8);
            EXPECT_EQ(member.at("forced_rest_weeks").get<int>(), expected_next)
                << "fatigue=" << fatigue;
        }
    }
}

TEST(V4StaffFlow, ForcedRestLastsTwoWeeksForSingleThreshold) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_rest_long"}, {"duration_weeks", 26}}).at("state");
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_dir"},
        {"work_id", "work_rest_long"}}).at("state");
    for (auto& work : state["works"]) {
        work["plan"]["outsourcing"] = "none";
        work["plan"]["overtime"] = true;
    }
    for (auto& member : state["staff"]) {
        if (member.at("id") == "staff_dir") member["fatigue"] = 82;   // 82+8+6=96 → 2 周
    }
    auto advance = [](Json current) {
        auto result = v4_call(apc::v4::advance_week, Json{{"state", current}});
        EXPECT_FALSE(result.contains("error")) << result.dump();
        Json next = result.at("state");
        next["events"]["pending"] = Json::array();   // 本用例只测休养倒计时，不处理事件
        return next;
    };
    state = advance(state);
    auto fatigue_of = [&state]() {
        for (const auto& member : state.at("staff")) {
            if (member.at("id") == "staff_dir") return member.at("forced_rest_weeks").get<int>();
        }
        return -1;
    };
    EXPECT_EQ(fatigue_of(), 2);
    state = advance(state);
    EXPECT_EQ(fatigue_of(), 1);
    state = advance(state);
    EXPECT_EQ(fatigue_of(), 0);
}

TEST(V4StaffFlow, ForcedRestBlocksNewAssignmentButAllowsReleaseAndSupervisorHandoff) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_a"}, {"duration_weeks", 26}}).at("state");
    // 第二个项目需要独立监督，避免同一人同时监督两部在制作品（INV-27）。
    Json spare;
    for (const auto& member : state["staff"]) {
        if (member.at("role") == "监督") { spare = member; break; }
    }
    ASSERT_FALSE(spare.is_null());
    spare["id"] = "staff_pm";
    spare["name"] = "Spare supervisor";
    spare["assignment_work_id"] = nullptr;
    spare["last_participation"] = nullptr;
    state["staff"].push_back(spare);
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_b"}, {"duration_weeks", 26}}).at("state");
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_dir"},
        {"work_id", "work_a"}}).at("state");
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_anim"},
        {"work_id", "work_a"}}).at("state");
    for (auto& work : state["works"]) work["plan"]["outsourcing"] = "none";
    for (auto& member : state["staff"]) {
        if (member.at("id") == "staff_dir") member["forced_rest_weeks"] = 1;
        if (member.at("id") == "staff_anim") {
            // 临时候选：让动画师具备监督通道资格，用于测试交接。
            member["role"] = "监督";
            member["abilities"] = Json{{"planning", 80}, {"direction", 80}, {"original_art", 80},
                                       {"animation", 80}, {"photography", 80}, {"sound", 80}, {"coordination", 80}};
            member["potential"] = member["abilities"];
        }
    }

    const auto cross = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_dir"},
        {"work_id", "work_b"}});
    ASSERT_TRUE(cross.contains("error")) << cross.dump();
    EXPECT_EQ(cross.at("error").at("code"), "INVALID_PHASE");

    const auto locked_item = v4_call(apc::v4::assign_work_item, Json{{"state", state}, {"staff_id", "staff_dir"},
        {"item_id", "work_a.common.series_comp"}});
    ASSERT_TRUE(locked_item.contains("error")) << locked_item.dump();
    EXPECT_EQ(locked_item.at("error").at("code"), "INVALID_PHASE");

    // 取消归属与交接替补在休养期仍然可用。
    const auto handoff = v4_call(apc::v4::appoint_supervisor, Json{{"state", state},
        {"work_id", "work_a"}, {"staff_id", "staff_anim"}});
    ASSERT_FALSE(handoff.contains("error")) << handoff.dump();
    Json handed_state = handoff.at("state");
    const auto released = v4_call(apc::v4::assign_staff, Json{{"state", handed_state},
        {"staff_id", "staff_dir"}, {"work_id", nullptr}});
    ASSERT_FALSE(released.contains("error")) << released.dump();

    Json blocked_state = released.at("state");
    const auto blocked = v4_call(apc::v4::appoint_supervisor, Json{{"state", blocked_state},
        {"work_id", "work_a"}, {"staff_id", "staff_dir"}});
    ASSERT_TRUE(blocked.contains("error")) << blocked.dump();
    EXPECT_EQ(blocked.at("error").at("code"), "INVALID_PHASE");
}

TEST(V4StaffFlow, SynergyFromVeteranPairsLowersHandoverLoss) {
    EXPECT_EQ(apc::v4::kernel::synergy_permille(0), 0);
    EXPECT_EQ(apc::v4::kernel::synergy_permille(1), 50);
    EXPECT_EQ(apc::v4::kernel::synergy_permille(3), 150);
    EXPECT_EQ(apc::v4::kernel::synergy_permille(10), 200);
    EXPECT_EQ(apc::v4::kernel::handover_loss_permille(0), 250);
    EXPECT_EQ(apc::v4::kernel::handover_loss_permille(100), 225);
    EXPECT_EQ(apc::v4::kernel::handover_loss_permille(200), 200);

    // DEC-STAFF-004 老搭档效应：本次监督（staff_dir）+ 作画（staff_ka）曾共同成功交付 S 级作品，
    // 新项目两人同组应给出 5% 磨合减免；只安排演出（非关键主创）不得触发。默契不写入存档。
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_team_a"}, {"duration_weeks", 26}}).at("state");
    for (const char* staff_id : {"staff_ka", "staff_anim"}) {
        state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", staff_id}, {"work_id", "work_team_a"}}).at("state");
    }
    state = v4_call(apc::v4::advance_week, Json{{"state", state}}).at("state");
    for (auto& work : state["works"]) {
        for (auto& item : work["common"]["items"]) item["work_done"] = item["work_total"];
        for (auto& episode : work["episodes"]) {
            for (auto& stage : episode["stages"]) {
                for (auto& item : stage["items"]) item["work_done"] = item["work_total"];
            }
        }
    }
    // 本用例测的是同组交付后的默契预览，不是事件仲裁：内嵌目录抽到事件时，
    // DEC-EVENT-001 会拒绝带 pending 的项目交付，这里等价于本周没有事件。
    state["events"]["pending"] = Json::array();
    state = v4_call(apc::v4::deliver_work, Json{{"state", state}, {"work_id", "work_team_a"}}).at("state");
    ASSERT_EQ(state.at("archive").at("works").size(), 1U);
    // 交付质量由随机数决定，这里直接把评级拉到 S 档，隔离出"逐对 + A/S 门槛"这条规则。
    state["archive"]["works"][0]["quality_score"] = 85;
    state["archive"]["works"][0]["rating"] = "S";
    int supervisor = 0, ka = 0;
    for (const auto& member : state.at("archive").at("works").at(0).at("team")) {
        if (member.at("id") == "staff_dir") ++supervisor;
        if (member.at("id") == "staff_ka") ++ka;
    }
    ASSERT_GE(supervisor, 1) << state.at("archive").at("works").at(0).at("team").dump();
    ASSERT_GE(ka, 1);

    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_team_b"}, {"duration_weeks", 26}}).at("state");
    for (const char* staff_id : {"staff_ka", "staff_anim"}) {
        state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", staff_id}, {"work_id", "work_team_b"}}).at("state");
    }
    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    ASSERT_EQ(preview.at("works").size(), 1U);
    EXPECT_EQ(preview.at("works").at(0).at("synergy_permille").get<int>(), 50);

    // 对照：只安排演出（非监督/脚本/作画职业）时不触发老搭档减免。
    // 必须在同一状态上建对照项目：INV-22 会校验归档周数与公司周数自洽，
    // 把 archive 搬到新 initialize 的状态会得到不自洽存档而被拒绝。
    // 第二个项目已占用原监督，对照项目须补一名空闲监督（开工即定岗）。
    Json spare = state.at("staff").at(0);
    for (const auto& member : state.at("staff")) {
        if (member.at("role") == "监督") { spare = member; break; }
    }
    spare["id"] = "staff_pm";
    spare["name"] = "Spare supervisor";
    spare["assignment_work_id"] = nullptr;
    spare["last_participation"] = nullptr;
    state.at("staff").push_back(spare);
    auto anim_only = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_anim_only"}, {"duration_weeks", 26}}).at("state");
    anim_only = v4_call(apc::v4::assign_staff, Json{{"state", anim_only}, {"staff_id", "staff_anim"},
        {"work_id", "work_anim_only"}}).at("state");
    const auto anim_preview = v4_call(apc::v4::preview_next_week, Json{{"state", anim_only}});
    ASSERT_FALSE(anim_preview.contains("error")) << anim_preview.dump();
    ASSERT_EQ(anim_preview.at("works").size(), 2U);
    const Json* anim_work = nullptr;
    for (const auto& work : anim_preview.at("works")) {
        if (work.at("work_id") == "work_anim_only") anim_work = &work;
    }
    ASSERT_NE(anim_work, nullptr) << anim_preview.dump();
    EXPECT_EQ(anim_work->at("synergy_permille").get<int>(), 0);
}

TEST(V4StaffFlow, PreviewOutsourcingGapUsesSettlementFormulaAndIsReadOnly) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    // 把唯一可外包工作项放大到 400 点、周期压到 2 周：本周剩余 1 周，需求远高于单人周产能。
    auto blueprint = m3_blueprint();
    blueprint["episode"][0]["inbetween"]["work_total"] = 400;
    state = v4_call(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", blueprint},
        {"work_id", "work_gap"}, {"duration_weeks", 2}}).at("state");
    std::string staff_id;
    for (const auto& member : state.at("staff")) {
        if (member.at("employment") == "core") { staff_id = member.at("id").get<std::string>(); break; }
    }
    ASSERT_FALSE(staff_id.empty());
    state = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", staff_id},
        {"work_id", "work_gap"}}).at("state");
    state = v4_call(apc::v4::set_work_plan, Json{{"state", state}, {"work_id", "work_gap"},
        {"plan", Json{{"outsourcing", "gap_fill"}}}}).at("state");
    // 解锁 inbetween：脚本与分镜完成即可，其余工作项保持未开工。
    for (auto& item : state["works"][0]["common"]["items"]) item["work_done"] = item["work_total"];
    for (auto& item : state["works"][0]["episodes"][0]["stages"][0]["items"]) item["work_done"] = item["work_total"];
    ASSERT_EQ(state["works"][0]["episodes"][0]["stages"][0]["items"][0]["key"], "script");
    for (auto& item : state["works"][0]["episodes"][0]["stages"][1]["items"]) item["work_done"] = item["work_total"];
    ASSERT_EQ(state["works"][0]["episodes"][0]["stages"][1]["items"][0]["key"], "storyboard");

    const auto before = apc::v4::state_hash(state);
    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    EXPECT_EQ(apc::v4::state_hash(state), before) << "预览不得写入状态";

    ASSERT_EQ(preview.at("works").size(), 1U);
    const auto& line = preview.at("works").at(0);
    const auto& outsourcing = line.at("outsourcing");
    EXPECT_EQ(outsourcing.at("strategy"), "gap_fill");
    EXPECT_TRUE(outsourcing.at("staffed").get<bool>());
    const int weeks = outsourcing.at("remaining_weeks").get<int>();
    EXPECT_GT(weeks, 0);
    ASSERT_FALSE(outsourcing.at("items").empty()) << outsourcing.dump();

    std::int64_t total = 0;
    bool has_gap = false;
    for (const auto& item : outsourcing.at("items")) {
        const std::int64_t remaining = item.at("remaining").get<std::int64_t>();
        const std::int64_t pace = (remaining + weeks - 1) / weeks;
        std::int64_t expected = pace - item.at("inhouse_points").get<std::int64_t>() -
                                item.at("committed_per_week").get<std::int64_t>();
        if (expected < 0) expected = 0;
        expected = std::min(expected, remaining);
        EXPECT_EQ(item.at("gap").get<std::int64_t>(), expected) << item.dump();
        EXPECT_EQ(item.at("demand_per_week").get<std::int64_t>(), pace) << item.dump();
        if (item.at("gap").get<std::int64_t>() > 0) has_gap = true;
        total += item.at("gap").get<std::int64_t>();
    }
    EXPECT_TRUE(has_gap) << outsourcing.dump();
    EXPECT_EQ(outsourcing.at("gap_total").get<std::int64_t>(), total);

    // 与周结算对照：实际签约只会因资金/供应商产能而少于预览计划量，不能超过。
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    std::int64_t signed_total = 0;
    for (const auto& plan : advanced.at("report").at("outsourcing_plan")) {
        signed_total += plan.at("work_total").get<std::int64_t>();
    }
    EXPECT_LE(signed_total, total) << advanced.at("report").at("outsourcing_plan").dump();
}

namespace {

// §11.2 的人工指派与 §11.3 的撤回都以「真实流程 + 真实项目」为前提构造，工作项 id 从状态里读，
// 不硬编码拼接格式，避免蓝图 id 规则一变就误报。
std::string v4_item_id(const Json& state, const char* work_id, const char* key) {
    for (const auto& work : state.at("works")) {
        if (work.at("id") != work_id) continue;
        for (const auto& item : work.at("common").at("items")) {
            if (item.at("key") == key) return item.at("id").get<std::string>();
        }
        for (const auto& episode : work.at("episodes")) {
            for (const auto& stage : episode.at("stages")) {
                for (const auto& item : stage.at("items")) {
                    if (item.at("key") == key) return item.at("id").get<std::string>();
                }
            }
        }
    }
    return {};
}

// staff_dir 由开工定岗自动归属，staff_ka 作为可自由指派的普通核心员工。
Json v4_lock_state(const char* work_id = "work_lock") {
    auto state = v4_ok(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_ok(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", work_id}, {"duration_weeks", 26}}).at("state");
    return v4_ok(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_ka"}, {"work_id", work_id}}).at("state");
}

// 开工即定岗要求一名未归属其他项目的合格监督，第二个项目必须先补一名空闲监督。
Json v4_with_spare_supervisor(Json state) {
    Json supervisor;
    for (const auto& member : state.at("staff")) {
        if (member.at("role") == "监督") { supervisor = member; break; }
    }
    supervisor["id"] = "staff_pm";
    supervisor["name"] = "Spare supervisor";
    supervisor["assignment_work_id"] = nullptr;
    supervisor["last_participation"] = nullptr;
    state.at("staff").push_back(supervisor);
    return state;
}

const Json* v4_preview_rows(const Json& preview, const char* work_id) {
    for (const auto& work : preview.at("works")) {
        if (work.at("work_id") == work_id) return &work.at("assignments");
    }
    return nullptr;
}

const Json* v4_first_row_for(const Json& rows, const std::string& staff_id) {
    for (const auto& row : rows) {
        if (row.at("staff_id") == staff_id) return &row;
    }
    return nullptr;
}

const Json* v4_staff(const Json& state, const std::string& staff_id) {
    for (const auto& member : state.at("staff")) {
        if (member.at("id") == staff_id) return &member;
    }
    return nullptr;
}

} // namespace

TEST(V4StaffControl, ManualLockOverridesAutoFlowOrder) {
    const auto state = v4_lock_state();
    const auto auto_preview = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(auto_preview.contains("error")) << auto_preview.dump();
    const auto* auto_rows = v4_preview_rows(auto_preview, "work_lock");
    ASSERT_TRUE(auto_rows != nullptr);
    ASSERT_FALSE(auto_rows->empty());
    const auto* ka_default = v4_first_row_for(*auto_rows, "staff_ka");
    ASSERT_TRUE(ka_default != nullptr) << auto_rows->dump();
    const std::string default_item = ka_default->at("item_id").get<std::string>();
    EXPECT_NE(ka_default->at("reason").get<std::string>(), "人工指派");
    EXPECT_FALSE(ka_default->at("locked").get<bool>());

    // 开工周只有 series_comp 与 script 未上锁，取与自动流转默认档位不同的那一项作为人工目标。
    const std::string series = v4_item_id(state, "work_lock", "series_comp");
    const std::string script = v4_item_id(state, "work_lock", "script");
    ASSERT_FALSE(series.empty());
    ASSERT_FALSE(script.empty());
    const std::string target = default_item == series ? script : series;

    const auto locked = v4_call(apc::v4::assign_work_item, Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", target}});
    ASSERT_FALSE(locked.contains("error")) << locked.dump();
    EXPECT_EQ(locked.at("work_id"), "work_lock");
    EXPECT_EQ(locked.at("item_id"), target);
    EXPECT_TRUE(locked.at("auto_flow").get<bool>());
    EXPECT_EQ(locked.at("state").at("finance"), state.at("finance")) << "指派只改计划态，不得动账";
    EXPECT_EQ(locked.at("state").at("works").at(0).at("common").at("items"),
              state.at("works").at(0).at("common").at("items")) << "指派不得预先写入工作量";

    const auto after = v4_call(apc::v4::preview_next_week, Json{{"state", locked.at("state")}});
    ASSERT_FALSE(after.contains("error")) << after.dump();
    const auto& after_work = after.at("works").at(0);
    EXPECT_TRUE(after_work.at("auto_flow").get<bool>());
    ASSERT_EQ(after_work.at("item_locks").size(), 1U) << after_work.dump();
    EXPECT_EQ(after_work.at("item_locks").at(0).at("staff_id"), "staff_ka");
    EXPECT_EQ(after_work.at("item_locks").at(0).at("item_id"), target);
    const auto* after_rows = v4_preview_rows(after, "work_lock");
    ASSERT_TRUE(after_rows != nullptr);
    const auto* ka_locked = v4_first_row_for(*after_rows, "staff_ka");
    ASSERT_TRUE(ka_locked != nullptr);
    EXPECT_EQ(ka_locked->at("item_id"), target) << after_rows->dump();
    EXPECT_EQ(ka_locked->at("reason").get<std::string>(), "人工指派");
    EXPECT_TRUE(ka_locked->at("locked").get<bool>());
    for (const auto& row : *after_rows) {
        // 人工指派标签只能出现在被指派的那一项上，员工溢出的其余产能仍是自动流转原因。
        if (row.at("staff_id") != "staff_ka") EXPECT_FALSE(row.at("locked").get<bool>()) << row.dump();
        else if (row.at("item_id") == target) EXPECT_EQ(row.at("reason").get<std::string>(), "人工指派") << row.dump();
        else EXPECT_NE(row.at("reason").get<std::string>(), "人工指派") << row.dump();
    }

    // 预览与周结算必须给同一结果，否则玩家按预览排班会被误导。
    std::map<std::string, int> expected;
    for (const auto& row : *after_rows) expected[row.at("item_id").get<std::string>()] += row.at("points").get<int>();
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", locked.at("state")}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    std::map<std::string, int> actual;
    for (const auto& work : advanced.at("report").at("works")) {
        if (work.at("work_id") != "work_lock") continue;
        for (const auto& item : work.at("items")) {
            actual[item.at("item_id").get<std::string>()] += item.at("points").get<int>();
        }
    }
    for (const auto& [item_id, points] : expected) EXPECT_EQ(actual[item_id], points) << item_id;
    EXPECT_GT(actual[target], 0) << advanced.at("report").dump();
}

TEST(V4StaffControl, AutoFlowOffProducesOnlyLockedItems) {
    const auto state = v4_lock_state();
    const auto paused = v4_call(apc::v4::set_work_plan, Json{{"state", state}, {"work_id", "work_lock"},
        {"plan", Json{{"auto_flow", false}}}});
    ASSERT_FALSE(paused.contains("error")) << paused.dump();
    const auto& paused_work = paused.at("state").at("works").at(0);
    EXPECT_FALSE(paused_work.at("plan").at("auto_flow").get<bool>());
    EXPECT_TRUE(paused_work.at("plan").at("item_locks").empty());
    EXPECT_EQ(paused_work.at("plan").at("overtime"), state.at("works").at(0).at("plan").at("overtime"))
        << "局部计划更新不得顺手改掉其他档位";

    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", paused.at("state")}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    EXPECT_FALSE(preview.at("works").at(0).at("auto_flow").get<bool>());
    const auto* rows = v4_preview_rows(preview, "work_lock");
    ASSERT_TRUE(rows != nullptr);
    EXPECT_TRUE(rows->empty()) << rows->dump();

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", paused.at("state")}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    int produced = 0;
    for (const auto& work : advanced.at("report").at("works")) {
        if (work.at("work_id") == "work_lock") produced += work.at("total_points").get<int>();
    }
    EXPECT_EQ(produced, 0) << advanced.at("report").dump();
    EXPECT_GT(advanced.at("report").at("funds").at("costs").at("salary").get<int>(), 0)
        << "§11.2 关闭自动流转只是不排产，工资照结";

    const std::string script = v4_item_id(paused.at("state"), "work_lock", "script");
    ASSERT_FALSE(script.empty());
    const auto locked = v4_call(apc::v4::assign_work_item, Json{{"state", paused.at("state")},
        {"staff_id", "staff_ka"}, {"item_id", script}});
    ASSERT_FALSE(locked.contains("error")) << locked.dump();
    EXPECT_FALSE(locked.at("auto_flow").get<bool>());
    const auto relit = v4_call(apc::v4::preview_next_week, Json{{"state", locked.at("state")}});
    ASSERT_FALSE(relit.contains("error")) << relit.dump();
    const auto* relit_rows = v4_preview_rows(relit, "work_lock");
    ASSERT_TRUE(relit_rows != nullptr);
    ASSERT_EQ(relit_rows->size(), 1U) << relit_rows->dump();
    EXPECT_EQ(relit_rows->at(0).at("staff_id"), "staff_ka");
    EXPECT_EQ(relit_rows->at(0).at("item_id"), script);
    EXPECT_EQ(relit_rows->at(0).at("reason").get<std::string>(), "人工指派");
    EXPECT_GT(relit_rows->at(0).at("points").get<int>(), 0);
}

TEST(V4StaffControl, AssignWorkItemGuardsRejectWithoutWrites) {
    const auto state = v4_lock_state();
    const std::string script = v4_item_id(state, "work_lock", "script");
    const std::string master = v4_item_id(state, "work_lock", "master");
    ASSERT_FALSE(script.empty());
    ASSERT_FALSE(master.empty());
    auto with_other = v4_call(apc::v4::instantiate_work, Json{{"state", v4_with_spare_supervisor(state)}, {"blueprint", m3_blueprint()},
        {"work_id", "work_other"}, {"duration_weeks", 26}}).at("state");
    with_other = v4_call(apc::v4::assign_staff, Json{{"state", with_other}, {"staff_id", "staff_anim"}, {"work_id", "work_other"}}).at("state");
    const std::string other_script = v4_item_id(with_other, "work_other", "script");
    ASSERT_FALSE(other_script.empty());
    const auto hash = apc::v4::state_hash(state);

    const auto rejected = [&](Json request, const char* code, const char* needle) {
        const auto response = v4_call(apc::v4::assign_work_item, request);
        ASSERT_TRUE(response.contains("error")) << response.dump();
        EXPECT_EQ(response.at("error").at("code").get<std::string>(), code) << response.dump();
        EXPECT_NE(response.at("error").at("message").get<std::string>().find(needle), std::string::npos) << response.dump();
        EXPECT_FALSE(response.contains("state")) << "拒绝不得回写状态";
    };
    rejected(Json{{"state", state}, {"staff_id", "staff_none"}, {"item_id", script}}, "NOT_FOUND", "员工不存在");
    rejected(Json{{"state", state}, {"staff_id", "staff_anim"}, {"item_id", script}}, "INVALID_PHASE", "尚未归属项目");
    rejected(Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", "work_lock.common.not_real"}}, "NOT_FOUND", "不属于该员工当前项目");
    rejected(Json{{"state", with_other}, {"staff_id", "staff_anim"}, {"item_id", script}}, "NOT_FOUND", "不属于该员工当前项目");
    rejected(Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", master}}, "INVALID_PHASE", "尚不可分配");
    rejected(Json{{"state", state}, {"staff_id", "staff_ka"}}, "INVALID_INPUT", "item_id 必填");
    rejected(Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", ""}}, "INVALID_INPUT", "不能为空字符串");
    rejected(Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", 12}}, "INVALID_INPUT", "字符串或 null");
    rejected(Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", Json{{"k", "script"}}}}, "INVALID_INPUT", "字符串或 null");

    // 已完成的项不再接受指派。
    auto drained = state;
    for (auto& item : drained["works"][0]["common"]["items"]) {
        if (item.at("key") == "series_comp") item["work_done"] = item.at("work_total");
    }
    const auto drained_script = v4_item_id(drained, "work_lock", "series_comp");
    rejected(Json{{"state", drained}, {"staff_id", "staff_ka"}, {"item_id", drained_script}}, "INVALID_PHASE", "工作项已完成");

    // 先落一条指派，再验证取消路径幂等。
    const auto locked = v4_call(apc::v4::assign_work_item, Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", script}});
    ASSERT_FALSE(locked.contains("error")) << locked.dump();
    EXPECT_EQ(locked.at("state").at("works").at(0).at("plan").at("item_locks").size(), 1U);
    const auto moved = v4_call(apc::v4::assign_work_item, Json{{"state", locked.at("state")},
        {"staff_id", "staff_ka"}, {"item_id", drained_script}});
    ASSERT_FALSE(moved.contains("error")) << moved.dump();
    ASSERT_EQ(moved.at("state").at("works").at(0).at("plan").at("item_locks").size(), 1U)
        << "同一员工改派只保留最后一条锁";
    EXPECT_EQ(moved.at("state").at("works").at(0).at("plan").at("item_locks").at(0).at("item_id"), drained_script);
    const auto cleared = v4_call(apc::v4::assign_work_item, Json{{"state", moved.at("state")},
        {"staff_id", "staff_ka"}, {"item_id", nullptr}});
    ASSERT_FALSE(cleared.contains("error")) << cleared.dump();
    EXPECT_TRUE(cleared.at("state").at("works").at(0).at("plan").at("item_locks").empty());
    const auto recleared = v4_call(apc::v4::assign_work_item, Json{{"state", cleared.at("state")},
        {"staff_id", "staff_ka"}, {"item_id", nullptr}});
    ASSERT_FALSE(recleared.contains("error")) << "取消指派必须幂等";
    EXPECT_EQ(apc::v4::state_hash(state), hash) << "被拒绝的命令不得改动入参状态";
}

TEST(V4StaffControl, RosterChangesDropStaleLocks) {
    const auto state = v4_lock_state();
    const std::string script = v4_item_id(state, "work_lock", "script");
    const auto locked = v4_call(apc::v4::assign_work_item, Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", script}});
    ASSERT_FALSE(locked.contains("error")) << locked.dump();

    // 跨项目调动 = 玩家改了主意，旧指派不能跟到新归属下继续生效。
    auto moved = v4_ok(apc::v4::instantiate_work, Json{{"state", v4_with_spare_supervisor(locked.at("state"))},
        {"blueprint", m3_blueprint()}, {"work_id", "work_next"}, {"duration_weeks", 26}}).at("state");
    moved = v4_call(apc::v4::assign_staff, Json{{"state", moved}, {"staff_id", "staff_ka"}, {"work_id", "work_next"}}).at("state");
    for (const auto& work : moved.at("works")) {
        EXPECT_TRUE(work.at("plan").at("item_locks").empty()) << work.at("id").dump() << " 仍带着旧项目的人工指派";
    }

    // 解雇带指派的员工必须连带清锁，否则 INV-01 会让后续周结算直接卡死。
    const auto relocked = v4_call(apc::v4::assign_work_item, Json{{"state", moved}, {"staff_id", "staff_ka"}, {"item_id", v4_item_id(moved, "work_next", "script")}});
    ASSERT_FALSE(relocked.contains("error")) << relocked.dump();
    const auto dismissed = v4_call(apc::v4::dismiss_staff, Json{{"state", relocked.at("state")}, {"staff_id", "staff_ka"}});
    ASSERT_FALSE(dismissed.contains("error")) << dismissed.dump();
    for (const auto& work : dismissed.at("state").at("works")) {
        EXPECT_TRUE(work.at("plan").at("item_locks").empty()) << work.at("id").dump();
    }
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", dismissed.at("state")}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    EXPECT_EQ(v4_staff(advanced.at("state"), "staff_ka"), nullptr);
}

TEST(V4StaffControl, RequestReleaseSettlesTheCurrentWeekBeforeFreeingStaff) {
    const auto state = v4_lock_state();
    const std::string supervisor = state.at("works").at(0).at("supervisor_staff_id").get<std::string>();
    ASSERT_FALSE(supervisor.empty());

    // 在任监督必须先补位。
    const auto guarded = v4_call(apc::v4::request_release, Json{{"state", state}, {"staff_id", supervisor}});
    ASSERT_TRUE(guarded.contains("error")) << guarded.dump();
    EXPECT_EQ(guarded.at("error").at("code").get<std::string>(), "INVALID_PHASE");
    EXPECT_NE(guarded.at("error").at("message").get<std::string>().find("监督"), std::string::npos);

    // 不在项目上的员工无需撤回。
    auto idle = v4_call(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_anim"}, {"work_id", nullptr}});
    ASSERT_FALSE(idle.contains("error")) << idle.dump();
    const auto idle_release = v4_call(apc::v4::request_release, Json{{"state", idle.at("state")}, {"staff_id", "staff_anim"}});
    ASSERT_TRUE(idle_release.contains("error")) << idle_release.dump();
    EXPECT_EQ(idle_release.at("error").at("code").get<std::string>(), "INVALID_PHASE");
    EXPECT_NE(idle_release.at("error").at("message").get<std::string>().find("不在任何项目上"), std::string::npos);

    // 自动流转仍能为他排到工作 ⇒ 本周还有有效工作，不能撤回。
    const auto busy = v4_call(apc::v4::request_release, Json{{"state", state}, {"staff_id", "staff_ka"}});
    ASSERT_TRUE(busy.contains("error")) << busy.dump();
    EXPECT_NE(busy.at("error").at("message").get<std::string>().find("本周仍有有效工作"), std::string::npos);

    // 关闭自动流转且无指派后，本周确实无有效工作，撤回登记成功。
    const auto paused = v4_call(apc::v4::set_work_plan, Json{{"state", state}, {"work_id", "work_lock"},
        {"plan", Json{{"auto_flow", false}}}}).at("state");
    const auto released = v4_call(apc::v4::request_release, Json{{"state", paused}, {"staff_id", "staff_ka"}});
    ASSERT_FALSE(released.contains("error")) << released.dump();
    EXPECT_EQ(released.at("work_id").get<std::string>(), "work_lock");
    EXPECT_EQ(released.at("release_after_week").get<int>(), paused.at("company").at("week").get<int>());
    const auto& pending = *v4_staff(released.at("state"), "staff_ka");
    EXPECT_EQ(pending.at("assignment_work_id").get<std::string>(), "work_lock")
        << "§11.3 不得提前清空本周归属";
    EXPECT_EQ(pending.at("release_after_week").get<int>(), paused.at("company").at("week").get<int>());

    const auto doubled = v4_call(apc::v4::request_release, Json{{"state", released.at("state")}, {"staff_id", "staff_ka"}});
    ASSERT_TRUE(doubled.contains("error")) << doubled.dump();
    EXPECT_NE(doubled.at("error").at("message").get<std::string>().find("已经登记撤回计划"), std::string::npos);

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", released.at("state")}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    const auto& settled = *v4_staff(advanced.at("state"), "staff_ka");
    EXPECT_TRUE(settled.at("assignment_work_id").is_null()) << settled.dump();
    EXPECT_TRUE(settled.at("release_after_week").is_null()) << settled.dump();
    EXPECT_GT(advanced.at("report").at("funds").at("costs").at("salary").get<int>(), 0)
        << "撤回周的工资仍按原归属结算";
    const auto& work = advanced.at("state").at("works").at(0);
    EXPECT_EQ(work.at("released_staff_ids"), Json::array({"staff_ka"})) << work.dump();
    EXPECT_TRUE(work.at("plan").at("item_locks").empty());

    // 重新加入同一作品不重置「同一作品最多一次」。
    auto rejoined = v4_call(apc::v4::assign_staff, Json{{"state", advanced.at("state")}, {"staff_id", "staff_ka"}, {"work_id", "work_lock"}});
    ASSERT_FALSE(rejoined.contains("error")) << rejoined.dump();
    const auto second = v4_call(apc::v4::request_release, Json{{"state", rejoined.at("state")}, {"staff_id", "staff_ka"}});
    ASSERT_TRUE(second.contains("error")) << second.dump();
    EXPECT_EQ(second.at("error").at("code").get<std::string>(), "INVALID_PHASE");
    EXPECT_NE(second.at("error").at("message").get<std::string>().find("已撤回过一次"), std::string::npos);

    // 其他作品不受这条记录影响。
    auto fresh = v4_ok(apc::v4::instantiate_work, Json{{"state", v4_with_spare_supervisor(rejoined.at("state"))},
        {"blueprint", m3_blueprint()}, {"work_id", "work_second"}, {"duration_weeks", 26}}).at("state");
    fresh = v4_call(apc::v4::assign_staff, Json{{"state", fresh}, {"staff_id", "staff_anim"}, {"work_id", "work_second"}}).at("state");
    fresh = v4_call(apc::v4::set_work_plan, Json{{"state", fresh}, {"work_id", "work_second"}, {"plan", Json{{"auto_flow", false}}}}).at("state");
    const auto other = v4_call(apc::v4::request_release, Json{{"state", fresh}, {"staff_id", "staff_anim"}});
    ASSERT_FALSE(other.contains("error")) << other.dump();
    EXPECT_EQ(other.at("work_id").get<std::string>(), "work_second");
}

TEST(V4StaffControl, MalformedPlayerControlsFailClosed) {
    const auto state = v4_lock_state();
    const std::string script = v4_item_id(state, "work_lock", "script");
    const auto locked = v4_call(apc::v4::assign_work_item, Json{{"state", state}, {"staff_id", "staff_ka"}, {"item_id", script}});
    ASSERT_FALSE(locked.contains("error")) << locked.dump();
    const auto base = locked.at("state");

    const auto expect_rejected = [](const Json& bad, const char* code, const char* needle) {
        const auto response = v4_call(apc::v4::validate_state, Json{{"state", bad}});
        ASSERT_TRUE(response.contains("error")) << response.dump();
        EXPECT_EQ(response.at("error").at("code").get<std::string>(), code) << response.dump();
        if (needle != nullptr) {
            EXPECT_NE(response.at("error").at("message").get<std::string>().find(needle), std::string::npos) << response.dump();
        }
    };

    auto duplicate = base;
    duplicate["works"][0]["plan"]["item_locks"].push_back(duplicate["works"][0]["plan"]["item_locks"][0]);
    expect_rejected(duplicate, "INVALID_STATE", "两条人工指派");

    auto ghost = base;
    ghost["works"][0]["plan"]["item_locks"][0]["staff_id"] = "staff_ghost";
    expect_rejected(ghost, "INVALID_STATE", "不存在的员工");

    auto foreign = base;
    foreign["works"][0]["plan"]["item_locks"][0]["item_id"] = "work_other.common.script";
    expect_rejected(foreign, "INVALID_STATE", "非本项目工作项");

    auto blank = base;
    blank["works"][0]["plan"]["item_locks"][0]["item_id"] = "";
    expect_rejected(blank, "INVALID_STATE", "不能有空 id");

    auto released_blank = base;
    released_blank["works"][0]["released_staff_ids"] = Json::array({""});
    expect_rejected(released_blank, "INVALID_STATE", "released_staff_ids");

    auto not_array = base;
    not_array["works"][0]["plan"]["item_locks"] = 3;
    expect_rejected(not_array, "INVALID_INPUT", nullptr);

    auto fractional_flow = base;
    fractional_flow["works"][0]["plan"]["auto_flow"] = "yes";
    expect_rejected(fractional_flow, "INVALID_INPUT", nullptr);

    EXPECT_EQ(apc::v4::state_hash(base), apc::v4::state_hash(locked.at("state")));
}

TEST(V4StaffControl, MissingPlayerControlFieldsDefaultToLegacyBehaviour) {
    auto state = v4_lock_state();
    state["works"][0]["plan"].erase("auto_flow");
    state["works"][0]["plan"].erase("item_locks");
    state["works"][0].erase("released_staff_ids");
    const auto valid = v4_call(apc::v4::validate_state, Json{{"state", state}});
    ASSERT_TRUE(valid.at("valid").get<bool>()) << valid.dump();
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    const auto& work = advanced.at("state").at("works").at(0);
    EXPECT_TRUE(work.at("plan").at("auto_flow").get<bool>()) << "缺省必须回到自动流转开启";
    EXPECT_TRUE(work.at("plan").at("item_locks").is_array());
    EXPECT_TRUE(work.at("plan").at("item_locks").empty());
    EXPECT_TRUE(work.at("released_staff_ids").is_array());
    EXPECT_TRUE(work.at("released_staff_ids").empty());
    const auto legacy_preview = v4_call(apc::v4::preview_next_week, Json{{"state", advanced.at("state")}});
    ASSERT_FALSE(legacy_preview.contains("error")) << legacy_preview.dump();
    const auto* rows = v4_preview_rows(legacy_preview, "work_lock");
    ASSERT_TRUE(rows != nullptr);
    EXPECT_FALSE(rows->empty()) << legacy_preview.dump();
    for (const auto& row : *rows) {
        EXPECT_FALSE(row.at("locked").get<bool>()) << row.dump();
        EXPECT_NE(row.at("reason").get<std::string>(), "人工指派") << row.dump();
    }
}

namespace {

// §10.2/§10.3 专项打磨夹具。工作项做到 100% 但社内账本按 10 分稀释记账（赶工/低质协力），
// staff_ka 记为原主责，方便验证"最多恢复到主责基准线"这一条。
void v4_dilute_finished_item(Json& item) {
    const int total = item["work_total"].get<int>();
    item["work_done"] = total;
    item["contributors"] = Json::array({"staff_ka"});
    item["in_house_points"] = total;
    item["in_house_ability_centi_sum"] = static_cast<std::int64_t>(total) * 1000;
}

// 整片做完、只等玩家主动交付的项目：这是 §11.1 第 3 档（专项打磨或待撤回）的主场景。
Json v4_polish_state(const char* work_id = "work_polish") {
    auto state = v4_ok(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state = v4_ok(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", work_id}, {"duration_weeks", 26}}).at("state");
    state = v4_ok(apc::v4::assign_staff, Json{{"state", state}, {"staff_id", "staff_ka"}, {"work_id", work_id}}).at("state");
    for (auto& item : state["works"][0]["common"]["items"]) v4_dilute_finished_item(item);
    for (auto& episode : state["works"][0]["episodes"]) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage["items"]) v4_dilute_finished_item(item);
        }
    }
    const auto valid = v4_call(apc::v4::validate_state, Json{{"state", state}});
    EXPECT_TRUE(valid.at("valid").get<bool>()) << valid.dump();
    return state;
}

const Json* v4_polish_rows(const Json& preview, const char* work_id) {
    for (const auto& work : preview.at("works")) {
        if (work.at("work_id") != work_id) continue;
        return &work;
    }
    return nullptr;
}

int v4_count_polish_rows(const Json& rows) {
    int count = 0;
    for (const auto& row : rows) {
        if (row.contains("polish") && row.at("polish").get<bool>()) ++count;
    }
    return count;
}

apc::v4::WorkItem polish_fixture_item() {
    apc::v4::WorkItem item;
    item.id = "work_polish.ep1.script";
    item.key = "script";
    item.ability = "planning";
    item.work_total = 100;
    item.work_done = 100;
    item.quality_weight_permille = 140;
    item.in_house_points = 100;
    item.in_house_ability_centi_sum = 100 * 2000;   // 社内基准 20 分
    item.contributors = {"staff_ka"};
    return item;
}

// abilities 全填同一值时 S_eff 恰等于该值（850/150 权重），便于按分心算断言。
apc::v4::Staff polish_fixture_staff(const std::string& id, int planning) {
    apc::v4::Staff member;
    member.id = id;
    member.name = "Polish fixture";
    member.role = "series_director";
    member.employment = "core";
    member.abilities.fill(planning);
    return member;
}

}  // namespace

// 内核公式：先补基准线（最多到主责应有水准），补齐的下一周起才递减拔高，单项累计封顶 +5 分。
TEST(V4StaffProfession, WorkItemLeadProfessionMapping) {
    apc::v4::WorkItem item;
    item.key = "script";
    item.ability = "planning";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("scriptwriter", item));
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("脚本", item));
    EXPECT_FALSE(apc::v4::kernel::is_lead_profession("监督", item));

    item.key = "layout";
    item.ability = "original_art";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("作画", item));
    EXPECT_FALSE(apc::v4::kernel::is_lead_profession("美术", item));

    item.key = "background";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("美术", item));
    EXPECT_FALSE(apc::v4::kernel::is_lead_profession("作画", item));

    item.key = "composite";
    item.ability = "photography";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("摄影", item));
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("postproduction", item));

    item.key = "sound_mix";
    item.ability = "sound";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("声优", item));
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("音乐", item));

    item.key = "delivery_master";
    item.ability = "coordination";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("监督", item));

    // 未登记 key 时按主能力兜底，不因蓝图扩展而失去主责判定。
    item.key = "custom_item";
    item.ability = "direction";
    EXPECT_TRUE(apc::v4::kernel::is_lead_profession("演出", item));
    EXPECT_FALSE(apc::v4::kernel::is_lead_profession("脚本", item));
}

TEST(V4StaffPolish, RecoversToBaselineThenUpliftsWithDecay) {
    auto item = polish_fixture_item();
    const auto owner = polish_fixture_staff("staff_ka", 30);
    EXPECT_EQ(apc::v4::kernel::polish_eligibility_permille(item, owner), 1000);

    // 第 1 周：70 点 × 80‰/点 = 5600‰ 修复；目标线被 Q_cap 28 分封顶，剩余缺口 8000‰。
    auto first = apc::v4::kernel::apply_polish(item, owner, 70, 1000);
    EXPECT_EQ(first.points, 70);
    EXPECT_EQ(first.recovery_milli, 5600);
    EXPECT_EQ(first.uplift_milli, 0);
    EXPECT_FALSE(first.recovered);
    EXPECT_EQ(item.polish_work_done, 70);
    EXPECT_EQ(item.polish_weeks, 1);
    EXPECT_EQ(item.polish_recovery_milli, 5600);
    EXPECT_EQ(item.polish_quality_milli, 0);

    // 第 2 周：剩余缺口 2400‰ 补满（目标被 Q_cap 28 分封顶），本周仍只有修复，拔高周次尚未开始。
    auto second = apc::v4::kernel::apply_polish(item, owner, 70, 1000);
    EXPECT_EQ(second.recovery_milli, 2400);
    EXPECT_TRUE(second.recovered);
    EXPECT_EQ(item.polish_recovery_milli, 8000);
    EXPECT_EQ(item.polish_weeks, 2);
    EXPECT_EQ(item.polish_uplift_weeks, 0);

    // 第 3 周起才拔高：70 点名义 1750‰，第 1 个拔高周全额、第 2 个减半、第 3 个起 10%。
    EXPECT_EQ(apc::v4::kernel::apply_polish(item, owner, 70, 1000).uplift_milli, 1750);
    EXPECT_EQ(apc::v4::kernel::apply_polish(item, owner, 70, 1000).uplift_milli, 875);
    EXPECT_EQ(apc::v4::kernel::apply_polish(item, owner, 70, 1000).uplift_milli, 175);
    EXPECT_EQ(item.polish_quality_milli, 2800);
    EXPECT_EQ(item.polish_uplift_weeks, 3);

    // 长期打磨只会逼近 +5 分封顶，不会无限拔高。
    for (int i = 0; i < 40; ++i) apc::v4::kernel::apply_polish(item, owner, 70, 1000);
    EXPECT_EQ(item.polish_quality_milli, apc::v4::kernel::kPolishUpliftCapMilli);
    EXPECT_LE(item.polish_recovery_milli, 10000) << "修复不得超过主责基准线";
    // C-2：打磨后的单项评级仍受 Q_cap 28 分约束，拔高不能把它推到 105。
    EXPECT_EQ(apc::v4::kernel::polished_item_quality_milli(item, 0), 28000);
}

// 非原主责必须"抬得动基准线"才合格，且效率打折；低于基准的临时工与弱者不得借打磨绕过质量规则。
TEST(V4StaffPolish, EligibilityAndWeakPolisherCannotRaiseQuality) {
    const auto item = polish_fixture_item();          // 社内基准 20 分
    const auto strong = polish_fixture_staff("staff_sb", 45);
    const auto weak = polish_fixture_staff("staff_temp", 15);
    const auto owner = polish_fixture_staff("staff_ka", 15);   // 原主责但水准低于现有账本

    EXPECT_EQ(apc::v4::kernel::polish_eligibility_permille(item, strong), 800) << "外岗高能力者按折扣记账";
    EXPECT_EQ(apc::v4::kernel::polish_eligibility_permille(item, weak), 0) << "抬不动基准线的员工不构成打磨安排";

    auto temporary = weak;
    temporary.employment = "temporary";
    EXPECT_EQ(apc::v4::kernel::polish_eligibility_permille(item, temporary), 0) << "临时员工不参与专项打磨";

    // 外岗 70 点 × 800‰ = 56 有效点 → 每周修复 4480‰，目标线 45 分（45000‰）。
    auto guest_target = item;
    const auto guest = apc::v4::kernel::preview_polish(guest_target, strong, 70, 800);
    EXPECT_EQ(guest.recovery_milli, 4480);
    EXPECT_EQ(guest.uplift_milli, 0);
    EXPECT_EQ(guest_target.polish_work_done, 0) << "预估必须在副本上跑，不得改动原工作项";
    EXPECT_EQ(guest_target.polish_weeks, 0) << "预估不得推进打磨周次";

    // 原主责水准低于该项现有账本时：只记额外工时，既不修复也不拔高（§10.3 不得把作品往低磨）。
    auto diluted = item;
    const auto idle = apc::v4::kernel::apply_polish(diluted, owner, 70, 1000);
    EXPECT_EQ(idle.recovery_milli, 0);
    EXPECT_EQ(idle.uplift_milli, 0);
    EXPECT_EQ(diluted.polish_work_done, 70);
    EXPECT_EQ(diluted.polish_weeks, 1);
    EXPECT_EQ(diluted.polish_recovery_milli, 0);
    EXPECT_EQ(diluted.polish_quality_milli, 0);

    // 未完成的工作项根本不进入打磨。
    auto open = item;
    open.work_done = 60;
    EXPECT_EQ(apc::v4::kernel::polish_eligibility_permille(open, owner), 0);
    EXPECT_EQ(apc::v4::kernel::apply_polish(open, owner, 70, 1000).points, 0);
    EXPECT_EQ(open.polish_work_done, 0);
}

// 同一周多名员工打磨同一项只推进一个周次，递减曲线不会被"三人同周"提前跑完。
TEST(V4StaffPolish, SameWeekPolishersShareOneUpliftWeek) {
    auto item = polish_fixture_item();
    item.in_house_ability_centi_sum = 100 * 3000;   // 账本已达主责线，直接进入拔高段
    const auto owner = polish_fixture_staff("staff_ka", 30);

    const auto first = apc::v4::kernel::apply_polish(item, owner, 70, 1000, true);
    EXPECT_EQ(first.uplift_milli, 1750);
    const auto second = apc::v4::kernel::apply_polish(item, owner, 30, 1000, false);
    EXPECT_EQ(second.uplift_milli, 750) << "同周第二人仍按第 1 周全额折算";
    EXPECT_EQ(item.polish_weeks, 1);
    EXPECT_EQ(item.polish_uplift_weeks, 1);
    EXPECT_EQ(item.polish_work_done, 100);

    // 下一周才掉到 50%。
    EXPECT_EQ(apc::v4::kernel::apply_polish(item, owner, 70, 1000, true).uplift_milli, 875);
    EXPECT_EQ(item.polish_weeks, 2);
    EXPECT_EQ(item.polish_uplift_weeks, 2);
}

// C-2：打磨后的单项质量仍受 Q_cap 约束，不能靠 +5 拔高越过主责上限。
TEST(V4StaffPolish, FinalQualityStillClampsAtOneHundredFive) {
    auto item = polish_fixture_item();
    item.in_house_ability_centi_sum = 100 * 10000;   // 主责水准 100 分
    item.in_house_points = 100;
    item.polish_recovery_milli = 0;
    item.polish_quality_milli = apc::v4::kernel::kPolishUpliftCapMilli;
    EXPECT_EQ(apc::v4::kernel::item_quality_milli(item, 0), 100000);
    EXPECT_EQ(apc::v4::kernel::item_quality_ceiling_milli(item, 0), 100000);
    EXPECT_EQ(apc::v4::kernel::polished_item_quality_milli(item, 0), 100000);
}

// 项目级开关：缺省关闭时本周闲置并标「可申请撤回」，开启后剩余产能转为专项打磨并挡住撤回。
TEST(V4StaffPolish, ProjectSwitchDecidesBetweenPolishAndRelease) {
    const auto state = v4_polish_state();
    const auto off = v4_call(apc::v4::preview_next_week, Json{{"state", state}});
    ASSERT_FALSE(off.contains("error")) << off.dump();
    const auto* off_work = v4_polish_rows(off, "work_polish");
    ASSERT_TRUE(off_work != nullptr);
    EXPECT_FALSE(off_work->at("polish").get<bool>()) << "旧档缺省必须关闭打磨";
    EXPECT_TRUE(off_work->at("assignments").empty()) << off_work->at("assignments").dump();
    bool ka_releasable = false;
    for (const auto& row : off_work->at("releasable")) {
        if (row.at("staff_id") == "staff_ka") {
            ka_releasable = true;
            EXPECT_EQ(row.at("reason").get<std::string>(), "本职已完结，可申请撤回");
        }
    }
    EXPECT_TRUE(ka_releasable) << off_work->dump();

    const auto on = v4_ok(apc::v4::set_work_plan, Json{{"state", state}, {"work_id", "work_polish"},
        {"plan", Json{{"polish", true}}}});
    EXPECT_TRUE(on.at("state").at("works").at(0).at("plan").at("polish").get<bool>());
    const auto preview = v4_call(apc::v4::preview_next_week, Json{{"state", on.at("state")}});
    ASSERT_FALSE(preview.contains("error")) << preview.dump();
    const auto* rows = v4_polish_rows(preview, "work_polish");
    ASSERT_TRUE(rows != nullptr);
    EXPECT_TRUE(rows->at("polish").get<bool>());
    const int polish_rows = v4_count_polish_rows(rows->at("assignments"));
    EXPECT_GT(polish_rows, 0) << rows->at("assignments").dump();
    for (const auto& row : rows->at("assignments")) {
        if (!row.at("polish").get<bool>()) continue;
        EXPECT_EQ(row.at("reason").get<std::string>(), "专项打磨") << row.dump();
        EXPECT_GT(row.at("points").get<int>(), 0) << row.dump();
        const auto& estimate = row.at("polish_preview");
        ASSERT_TRUE(estimate.is_object()) << row.dump();
        EXPECT_EQ(estimate.at("points").get<int>(), row.at("points").get<int>()) << row.dump();
        EXPECT_GE(estimate.at("recovery_milli").get<int>(), 0) << row.dump();
    }
    // 预览只读：同一状态再跑一次，哈希与首轮一致。
    const auto hash_before = apc::v4::state_hash(on.at("state"));
    const auto again = v4_call(apc::v4::preview_next_week, Json{{"state", on.at("state")}});
    ASSERT_FALSE(again.contains("error")) << again.dump();
    EXPECT_EQ(apc::v4::state_hash(on.at("state")), hash_before) << "预览不得写入状态";
    EXPECT_EQ(v4_count_polish_rows(again.at("works").at(0).at("assignments")), polish_rows);
    for (const auto& row : rows->at("assignments")) {
        if (row.at("staff_id") != "staff_ka" || !row.at("polish").get<bool>()) continue;
        EXPECT_EQ(row.at("item_id").get<std::string>(),
                  v4_item_id(on.at("state"), "work_polish", "series_comp")) << row.dump();
        break;
    }
    for (const auto& row : rows->at("releasable")) {
        EXPECT_NE(row.at("staff_id").get<std::string>(), "staff_ka") << "开启打磨后本周有安排，不再标待撤回";
    }

    // §11.3：有有效打磨安排时不算空闲，撤回要先关开关或改派。
    const auto blocked = v4_call(apc::v4::request_release, Json{{"state", on.at("state")}, {"staff_id", "staff_ka"}});
    ASSERT_TRUE(blocked.contains("error")) << blocked.dump();
    EXPECT_EQ(blocked.at("error").at("code").get<std::string>(), "INVALID_PHASE");
    EXPECT_NE(blocked.at("error").at("message").get<std::string>().find("有效工作"), std::string::npos);
}

// 结算侧：打磨写真实额外工时与账本，但不占完成度、不动六维展示、不进主责/协力经验排名。
TEST(V4StaffPolish, SettlementWritesPolishLedgersOnly) {
    const auto state = v4_polish_state();
    const auto prepared = v4_ok(apc::v4::set_work_plan, Json{{"state", state}, {"work_id", "work_polish"},
        {"plan", Json{{"polish", true}}}}).at("state");
    const auto before = v4_staff(prepared, "staff_ka");
    ASSERT_TRUE(before != nullptr);
    const int fatigue_before = before->at("fatigue").get<int>();

    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", prepared}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    const auto& work = advanced.at("state").at("works").at(0);

    std::int64_t polish_points = 0;
    std::int64_t recovery = 0;
    for (const auto& item : prepared.at("works").at(0).at("common").at("items")) {
        EXPECT_EQ(item.at("polish_work_done").get<int>(), 0) << "结算前不得有打磨历史";
    }
    for (const auto& item : work.at("common").at("items")) {
        EXPECT_EQ(item.at("work_done").get<int>(), item.at("work_total").get<int>()) << "打磨不得改完成度";
        polish_points += item.at("polish_work_done").get<std::int64_t>();
        recovery += item.at("polish_recovery_milli").get<std::int64_t>();
    }
    for (const auto& episode : work.at("episodes")) {
        for (const auto& stage : episode.at("stages")) {
            for (const auto& item : stage.at("items")) {
                polish_points += item.at("polish_work_done").get<std::int64_t>();
                recovery += item.at("polish_recovery_milli").get<std::int64_t>();
            }
        }
    }
    EXPECT_GT(polish_points, 0) << "开启打磨后必须有真实额外工时落账";
    EXPECT_GT(recovery, 0) << "被稀释的账本应先得到修复";
    for (const auto& item : work.at("common").at("items")) {
        if (item.at("polish_work_done").get<int>() == 0) continue;
        EXPECT_EQ(item.at("polish_weeks").get<int>(), 1) << "本周只推进一个打磨周次: " << item.dump();
        EXPECT_EQ(item.at("polish_uplift_weeks").get<int>(), 0)
            << "补齐基准线的周内不应开始拔高: " << item.dump();
        EXPECT_EQ(item.at("polish_quality_milli").get<int>(), 0) << item.dump();
        for (const auto& dim : item.at("quality")) EXPECT_EQ(dim.get<int>(), 0) << "打磨不写六维展示账";
    }

    // 周报表：items[].polish 与状态账本一致，points 仍只统计正常产出。
    bool seen = false;
    for (const auto& reported : advanced.at("report").at("works")) {
        if (reported.at("work_id") != "work_polish") continue;
        for (const auto& item : reported.at("items")) {
            if (!item.contains("polish")) continue;
            seen = true;
            EXPECT_EQ(item.at("points").get<int>(), 0) << "打磨点数不得混进完成度产出: " << item.dump();
            EXPECT_GT(item.at("polish").at("points").get<int>(), 0) << item.dump();
            EXPECT_FALSE(item.at("polish").at("staff").empty()) << item.dump();
        }
    }
    EXPECT_TRUE(seen) << advanced.at("report").dump();

    // 真实额外工时：疲劳按"本周有产出"计提，费用走 production 归因的单独立账。
    const auto* after = v4_staff(advanced.at("state"), "staff_ka");
    ASSERT_TRUE(after != nullptr);
    EXPECT_GT(after->at("fatigue").get<int>(), fatigue_before) << after->dump();
    bool booked = false;
    for (const auto& entry : advanced.at("state").at("finance").at("entries")) {
        if (entry.at("id").get<std::string>().find(".polish") == std::string::npos) continue;
        booked = true;
        EXPECT_EQ(entry.at("category").get<std::string>(), "production") << entry.dump();
        EXPECT_EQ(entry.at("work_id").get<std::string>(), "work_polish") << entry.dump();
        EXPECT_LT(entry.at("amount").get<std::int64_t>(), 0) << entry.dump();
    }
    EXPECT_TRUE(booked) << "专项打磨必须留下可归因的额外工时支出";

    // 关闭开关后回到"本周闲置、可申请撤回"，且账本历史保留。
    const auto stopped = v4_ok(apc::v4::set_work_plan, Json{{"state", advanced.at("state")}, {"work_id", "work_polish"},
        {"plan", Json{{"polish", false}}}}).at("state");
    const auto released = v4_call(apc::v4::request_release, Json{{"state", stopped}, {"staff_id", "staff_ka"}});
    ASSERT_FALSE(released.contains("error")) << released.dump();
}

// 打磨字段与开关的畸形输入全部 fail-closed，不得凭空造出质量或改动旧档语义。
TEST(V4StaffPolish, MalformedPolishFieldsFailClosed) {
    const auto state = v4_polish_state();

    auto negative = state;
    negative["works"][0]["common"]["items"][0]["polish_recovery_milli"] = -1;
    const auto negative_result = v4_call(apc::v4::validate_state, Json{{"state", negative}});
    ASSERT_TRUE(negative_result.contains("error")) << negative_result.dump();
    EXPECT_EQ(negative_result.at("error").at("code").get<std::string>(), "INVALID_STATE");
    EXPECT_NE(negative_result.at("error").at("message").get<std::string>().find("不能为负"), std::string::npos)
        << negative_result.dump();

    // M7 V1 的 slow_polish 慢工天赋允许单项再拔 +2（DEC-FACILITY-003），校验上限同步放宽到 +7。
    // 用 8000 越界，6000 在合法区间内。
    auto overcap = state;
    overcap["works"][0]["common"]["items"][0]["polish_quality_milli"] = 8000;
    const auto capped = v4_call(apc::v4::validate_state, Json{{"state", overcap}});
    ASSERT_TRUE(capped.contains("error")) << capped.dump();
    EXPECT_NE(capped.at("error").at("message").get<std::string>().find("+7 上限"), std::string::npos) << capped.dump();

    auto open_item = state;
    open_item["works"][0]["episodes"][0]["stages"][2]["items"][0]["work_done"] = 1;
    open_item["works"][0]["episodes"][0]["stages"][2]["items"][0]["polish_weeks"] = 2;
    const auto early = v4_call(apc::v4::validate_state, Json{{"state", open_item}});
    ASSERT_TRUE(early.contains("error")) << early.dump();
    EXPECT_NE(early.at("error").at("message").get<std::string>().find("未完成工作项的 polish"), std::string::npos)
        << early.dump();

    auto week_drift = state;
    week_drift["works"][0]["common"]["items"][0]["polish_weeks"] = 1;
    week_drift["works"][0]["common"]["items"][0]["polish_uplift_weeks"] = 2;
    const auto drifted = v4_call(apc::v4::validate_state, Json{{"state", week_drift}});
    ASSERT_TRUE(drifted.contains("error")) << drifted.dump();
    EXPECT_NE(drifted.at("error").at("message").get<std::string>().find("polish_uplift_weeks"), std::string::npos)
        << drifted.dump();

    auto fractional = state;
    fractional["works"][0]["common"]["items"][0]["polish_quality_milli"] = "high";
    const auto typed = v4_call(apc::v4::validate_state, Json{{"state", fractional}});
    ASSERT_TRUE(typed.contains("error")) << typed.dump();
    EXPECT_EQ(typed.at("error").at("code").get<std::string>(), "INVALID_INPUT") << typed.dump();

    // 开关只能接受布尔；非法值不得改计划。
    const auto bad_plan = v4_call(apc::v4::set_work_plan, Json{{"state", state}, {"work_id", "work_polish"},
        {"plan", Json{{"polish", "yes"}}}});
    ASSERT_TRUE(bad_plan.contains("error")) << bad_plan.dump();
    EXPECT_EQ(bad_plan.at("error").at("code").get<std::string>(), "INVALID_INPUT");
    EXPECT_EQ(apc::v4::state_hash(state), apc::v4::state_hash(v4_polish_state()));
}

// 旧档兼容：没有 polish 开关与账本的存档照旧读取，缺省关闭、账本为 0。
TEST(V4StaffPolish, LegacySavesWithoutPolishFieldsKeepBehaviour) {
    auto state = v4_polish_state();
    state["works"][0]["plan"].erase("polish");
    for (auto& item : state["works"][0]["common"]["items"]) {
        item.erase("polish_recovery_milli");
        item.erase("polish_uplift_weeks");
        item.erase("polish_quality_milli");
    }
    const auto valid = v4_call(apc::v4::validate_state, Json{{"state", state}});
    ASSERT_TRUE(valid.at("valid").get<bool>()) << valid.dump();
    const auto advanced = v4_ok(apc::v4::advance_week, Json{{"state", state}});
    const auto& work = advanced.at("state").at("works").at(0);
    EXPECT_FALSE(work.at("plan").at("polish").get<bool>());
    for (const auto& item : work.at("common").at("items")) {
        EXPECT_EQ(item.at("polish_work_done").get<int>(), 0) << item.dump();
        EXPECT_EQ(item.at("polish_recovery_milli").get<int>(), 0) << item.dump();
        EXPECT_EQ(item.at("polish_quality_milli").get<int>(), 0) << item.dump();
    }
    // 重新落盘后三个字段必须回到存档里，保证下一轮读取不再缺省。
    EXPECT_TRUE(work.at("common").at("items").at(0).contains("polish_uplift_weeks"));
}

// §11.3 命令 28：在任监督不能直接撤空，先指定合格替补完成原子交接，旧监督才能撤回。
TEST(V4StaffHandover, AppointSupervisorIsAtomicAndUnblocksRelease) {
    auto state = v4_with_spare_supervisor(v4_polish_state());
    const std::string previous = state.at("works").at(0).at("supervisor_staff_id").get<std::string>();
    ASSERT_FALSE(previous.empty());
    ASSERT_NE(previous, "staff_pm");

    // 交接前：在任监督被 §11.3 的"不能直接撤空"挡住。
    const auto blocked = v4_call(apc::v4::request_release, Json{{"state", state}, {"staff_id", previous}});
    ASSERT_TRUE(blocked.contains("error")) << blocked.dump();
    EXPECT_NE(blocked.at("error").at("message").get<std::string>().find("替补交接"), std::string::npos)
        << blocked.dump();

    const auto handed = v4_call(apc::v4::appoint_supervisor, Json{{"state", state}, {"work_id", "work_polish"},
        {"staff_id", "staff_pm"}});
    ASSERT_FALSE(handed.contains("error")) << handed.dump();
    EXPECT_EQ(handed.at("work_id").get<std::string>(), "work_polish");
    EXPECT_EQ(handed.at("staff_id").get<std::string>(), "staff_pm");
    EXPECT_EQ(handed.at("previous_supervisor_staff_id").get<std::string>(), previous);
    const auto& after = handed.at("state");
    EXPECT_EQ(after.at("works").at(0).at("supervisor_staff_id").get<std::string>(), "staff_pm");
    // INV-27：监督岗与单项目归属是同一份分配，只挂名不归属不合法。
    const auto* successor = v4_staff(after, "staff_pm");
    ASSERT_TRUE(successor != nullptr);
    ASSERT_TRUE(successor->at("assignment_work_id").is_string());
    EXPECT_EQ(successor->at("assignment_work_id").get<std::string>(), "work_polish");
    // 交接不动账本，也不清空旧监督的项目归属。
    EXPECT_EQ(after.at("finance"), state.at("finance"));
    const auto* retired = v4_staff(after, previous);
    ASSERT_TRUE(retired != nullptr);
    EXPECT_EQ(retired->at("assignment_work_id").get<std::string>(), "work_polish");

    // 交接后：旧监督降为普通成员，本周无有效工作即可申请撤回；新监督仍受"不能撤空"保护。
    const auto released = v4_call(apc::v4::request_release, Json{{"state", after}, {"staff_id", previous}});
    ASSERT_FALSE(released.contains("error")) << released.dump();
    EXPECT_EQ(released.at("release_after_week").get<int>(), after.at("company").at("week").get<int>());
    const auto new_guard = v4_call(apc::v4::request_release, Json{{"state", after}, {"staff_id", "staff_pm"}});
    ASSERT_TRUE(new_guard.contains("error")) << new_guard.dump();
    EXPECT_NE(new_guard.at("error").at("message").get<std::string>().find("替补交接"), std::string::npos);

    // 交接当周照常结算：新监督进监督岗后按半产能计，旧监督按普通成员继续拿工资。
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", released.at("state")}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();
    EXPECT_NE(advanced.at("state").at("works").at(0).at("supervisor_staff_id").get<std::string>(), previous);
}

// 命令 28 的资格与入参守卫：不合格替补、重复交接、畸形请求都必须 fail-closed 且不写状态。
TEST(V4StaffHandover, AppointmentGuardsRejectUnqualifiedSuccessors) {
    auto state = v4_with_spare_supervisor(v4_polish_state());
    const std::string previous = state.at("works").at(0).at("supervisor_staff_id").get<std::string>();
    const auto baseline_hash = apc::v4::state_hash(state);

    const auto expect_rejected = [&state, &baseline_hash](const Json& request, const char* code, const char* needle) {
        const auto response = v4_call(apc::v4::appoint_supervisor, request);
        ASSERT_TRUE(response.contains("error")) << response.dump();
        EXPECT_EQ(response.at("error").at("code").get<std::string>(), code) << response.dump();
        if (needle != nullptr) {
            EXPECT_NE(response.at("error").at("message").get<std::string>().find(needle), std::string::npos)
                << response.dump();
        }
        EXPECT_EQ(apc::v4::state_hash(state), baseline_hash) << "被拒命令不得写入状态";
    };

    expect_rejected(Json{{"state", state}, {"work_id", "work_polish"}, {"staff_id", previous}},
                    "INVALID_PHASE", "已是本项目监督");
    expect_rejected(Json{{"state", state}, {"work_id", "work_polish"}, {"staff_id", "staff_ka"}},
                    "INVALID_PHASE", "监督职业通道");
    expect_rejected(Json{{"state", state}, {"work_id", "work_polish"}, {"staff_id", "staff_ghost"}},
                    "NOT_FOUND", nullptr);
    expect_rejected(Json{{"state", state}, {"work_id", "work_ghost"}, {"staff_id", "staff_pm"}},
                    "NOT_FOUND", nullptr);
    expect_rejected(Json{{"state", state}, {"work_id", "work_polish"}, {"staff_id", "staff_pm"}, {"extra", 1}},
                    "INVALID_INPUT", nullptr);
    expect_rejected(Json{{"state", state}, {"work_id", "work_polish"}, {"staff_id", 7}},
                    "INVALID_INPUT", nullptr);

    // 归属其他在制项目的员工不得跨项目借调（先把 staff_pm 派到别的项目）。
    auto borrowed = v4_ok(apc::v4::instantiate_work, Json{{"state", state}, {"blueprint", m3_blueprint()},
        {"work_id", "work_other"}, {"duration_weeks", 26}}).at("state");
    borrowed = v4_ok(apc::v4::assign_staff, Json{{"state", borrowed}, {"staff_id", "staff_pm"},
        {"work_id", "work_other"}}).at("state");
    const auto response = v4_call(apc::v4::appoint_supervisor, Json{{"state", borrowed},
        {"work_id", "work_polish"}, {"staff_id", "staff_pm"}});
    ASSERT_TRUE(response.contains("error")) << response.dump();
    EXPECT_EQ(response.at("error").at("code").get<std::string>(), "INVALID_PHASE") << response.dump();
}

// 命令 29（裁决二 / issue #235）：员工原创提案的采纳 / 修改 / 拒绝与守卫。
// 原生侧只核契约口径（同一草稿构造、失败原子、提案槽生命周期），内容目录与逐周供给对拍由真实 WASM 用例覆盖。
TEST(V4StaffProposal, AdoptModifyRejectShareTheCustomDraftEconomy) {
    auto state = v4_ok(apc::v4::initialize, Json{{"seed", 7}}).at("state");
    state["company"]["reputation"] = 200;   // 高于原创草稿门槛 kDraftMinReputation=120
    std::string proposer;
    for (int week = 0; week < 12 && proposer.empty(); ++week) {
        const auto advanced = v4_ok(apc::v4::advance_week, Json{{"state", state}});
        state = advanced.at("state");
        state["events"]["pending"] = Json::array();
        if (state.at("market").contains("staff_proposal") && state.at("market").at("staff_proposal").is_object()) {
            proposer = state.at("market").at("staff_proposal").at("proposed_by").get<std::string>();
        }
    }
    ASSERT_FALSE(proposer.empty()) << "12 周内应出现员工原创提案";
    const Json proposal = state.at("market").at("staff_proposal");
    EXPECT_EQ(proposal.at("source").get<std::string>(), "original");
    EXPECT_EQ(proposal.at("expires_week").get<int>(), proposal.at("proposed_week").get<int>() + 4);
    EXPECT_EQ(state.at("market").at("slots").size(), std::size_t{4});   // 提案不占市场四槽
    bool proposer_is_core = false;
    for (const auto& member : state.at("staff")) {
        if (member.at("id") == proposer && member.at("employment") == "core") proposer_is_core = true;
    }
    EXPECT_TRUE(proposer_is_core) << proposer;

    // 玩家自主原创的对照草稿：清掉提案槽后走同一条 create_custom_offer。
    auto reference_base = state;
    reference_base["market"]["staff_proposal"] = nullptr;
    const auto reference = v4_ok(apc::v4::create_custom_offer, Json{{"state", reference_base},
        {"name", proposal.at("name")}, {"source", "original"}, {"scale", proposal.at("scale")}, {"style", "normal"}});

    const auto adopted = v4_ok(apc::v4::review_staff_proposal, Json{{"state", state}, {"action", "adopt"}});
    const auto& after_adopt = adopted.at("state");
    EXPECT_TRUE(after_adopt.at("market").at("staff_proposal").is_null());
    const auto& draft = after_adopt.at("market").at("custom_offer");
    EXPECT_EQ(draft.at("source").get<std::string>(), "original");
    EXPECT_EQ(draft.at("proposed_by").get<std::string>(), proposer);
    EXPECT_EQ(adopted.at("offer_id").get<std::string>(), draft.at("id").get<std::string>());
    EXPECT_EQ(adopted.at("contract_budget"), draft.at("contract_budget"));
    // 两条来源共用一套经济口径：除身份字段外草稿逐字段相同，卡片设定值不是第二套数值权威。
    const auto strip = [](Json entry) {
        for (const char* key : {"id", "created_week", "name", "genre", "proposed_by"}) entry.erase(key);
        return entry;
    };
    EXPECT_EQ(strip(draft), strip(reference.at("state").at("market").at("custom_offer")));

    // 修改只开放规模与风格，经济字段仍按 DEC-PROD-006 矩阵行重算。
    const auto modified = v4_ok(apc::v4::review_staff_proposal, Json{{"state", state},
        {"action", "modify"}, {"scale", "tv"}, {"style", "meme"}});
    const auto& modified_draft = modified.at("state").at("market").at("custom_offer");
    EXPECT_EQ(modified.at("scale").get<std::string>(), "tv");
    EXPECT_EQ(modified_draft.at("scale").get<std::string>(), "tv");
    EXPECT_EQ(modified_draft.at("style").get<std::string>(), "meme");
    const auto tv_reference = v4_ok(apc::v4::create_custom_offer, Json{{"state", reference_base},
        {"name", proposal.at("name")}, {"source", "original"}, {"scale", "tv"}, {"style", "meme"}});
    const auto& tv_draft = tv_reference.at("state").at("market").at("custom_offer");
    EXPECT_EQ(modified_draft.at("contract_budget"), tv_draft.at("contract_budget"));
    EXPECT_EQ(modified_draft.at("duration_weeks"), tv_draft.at("duration_weeks"));
    EXPECT_EQ(modified_draft.at("total_work"), tv_draft.at("total_work"));
    EXPECT_EQ(modified_draft.at("blueprint_id"), tv_draft.at("blueprint_id"));

    // 拒绝只清空提案槽，其余状态逐字段不变。
    const auto rejected = v4_ok(apc::v4::review_staff_proposal, Json{{"state", state}, {"action", "reject"}});
    EXPECT_FALSE(rejected.at("accepted").get<bool>());
    auto cleared = state;
    cleared["market"]["staff_proposal"] = nullptr;
    EXPECT_EQ(apc::v4::state_hash(rejected.at("state")), apc::v4::state_hash(cleared));

    // 守卫齐全且失败原子：非法 action/规模/风格、无提案、草稿槽被占用都不写状态。
    const auto baseline_hash = apc::v4::state_hash(state);
    const auto expect_rejected = [&state, baseline_hash](const Json& request, const char* code) {
        const auto response = v4_call(apc::v4::review_staff_proposal, request);
        ASSERT_TRUE(response.contains("error")) << response.dump();
        EXPECT_EQ(response.at("error").at("code").get<std::string>(), code) << response.dump();
        EXPECT_EQ(apc::v4::state_hash(state), baseline_hash) << "被拒命令不得写入状态";
    };
    expect_rejected(Json{{"state", state}, {"action", "publish"}}, "INVALID_INPUT");
    expect_rejected(Json{{"state", state}, {"action", 1}}, "INVALID_INPUT");
    expect_rejected(Json{{"state", state}, {"action", "modify"}, {"scale", "novella"}}, "INVALID_INPUT");
    expect_rejected(Json{{"state", state}, {"action", "modify"}, {"style", 3}}, "INVALID_INPUT");
    auto empty = state;
    empty["market"]["staff_proposal"] = nullptr;
    expect_rejected(Json{{"state", empty}, {"action", "adopt"}}, "NOT_FOUND");
    auto occupied = state;
    occupied["market"]["custom_offer"] = Json{{"id", "custom_01"}};
    expect_rejected(Json{{"state", occupied}, {"action", "adopt"}}, "INVALID_PHASE");
}


// #182 高规格企划变体（DEC-PROD-007）：原生侧必须与 JS oracle / 真实 WASM 给出同一批字段值。
// 九格矩阵下 seed=42 的开局市场回执：slot[1] 命中 short_medium 高规格；下列值与 Oracle / WASM 同步。
TEST(V4HighSpec, MarketTopUpAppliesTheFourLeversWithoutNewFields) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 42}}).at("state");
    state.at("company")["facility_expansion_level"] = 5;
    state["market"]["slots"] = Json::array();
    const auto advanced = v4_call(apc::v4::advance_week, Json{{"state", state}});
    ASSERT_FALSE(advanced.contains("error")) << advanced.dump();

    std::vector<std::string> drawn;
    for (const auto& offer : advanced.at("state").at("market").at("slots")) {
        const std::string blueprint = offer.at("blueprint_id").get<std::string>();
        if (blueprint.find("_high_spec") != std::string::npos) drawn.push_back(blueprint);
    }
    EXPECT_EQ(drawn, (std::vector<std::string>{"short_medium_high_spec", "tv_medium_high_spec"}));

    const auto& offer = advanced.at("state").at("market").at("slots").at(1);
    EXPECT_EQ(offer.at("matrix_cell").get<std::string>(), std::string("short_medium"));
    EXPECT_EQ(offer.at("blueprint_id").get<std::string>(), std::string("short_medium_high_spec"));
    EXPECT_EQ(offer.at("scale").get<std::string>(), std::string("short"));
    EXPECT_EQ(offer.at("episode_count").get<int>(), 6);
    EXPECT_EQ(offer.at("contract_budget").get<std::int64_t>(), 163590000);
    // DEC-REP-003：short_medium 当前 Q_min=57，高规格 +5 ⇒ 62。
    EXPECT_EQ(offer.at("target_quality").get<int>(), 62);
    EXPECT_EQ(offer.at("total_work").get<std::int64_t>(), 16710);
    // DEC-MARKET-003：不可外包点数另有 ±5% 坐标微扰（#59），short_medium 高规格基准 11,176 只作为上下界中心。
    const std::int64_t non_out = offer.at("non_outsourceable_work").get<std::int64_t>();
    EXPECT_GE(non_out, 11176 * 95 / 100);
    EXPECT_LE(non_out, (11176 * 105 + 99) / 100);
    EXPECT_EQ(offer.at("deposit_rate_permille").get<int>(), 60);
    EXPECT_EQ(offer.at("duration_weeks").get<int>(), 52);
    EXPECT_EQ(offer.at("workload_scale_permille").get<int>(), 1010);
    EXPECT_EQ(offer.at("channel_potentials").at("domestic_streaming").get<std::int64_t>(), 376257000);
}

// 高规格把一原与背景美术收归内制：实例化后 outsourceable=false，签约命令必须拒绝，其余可外包工序不受影响。
TEST(V4HighSpec, InternalizedKeyAnimationAndBackgroundRejectOutsourcing) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 42}}).at("state");
    state.at("company")["facility_expansion_level"] = 5;
    state["market"]["slots"] = Json::array();
    state = v4_call(apc::v4::advance_week, Json{{"state", state}}).at("state");
    Json offer = state.at("market").at("slots").at(1);
    ASSERT_EQ(offer.at("blueprint_id").get<std::string>(), std::string("short_medium_high_spec"));
    const std::string offer_id = offer.at("id").get<std::string>();
    state["market"]["slots"] = Json::array({offer});

    const auto started = v4_call(apc::v4::start_work,
        Json{{"state", state}, {"offer_id", offer_id}, {"mode", "contract"}});
    ASSERT_FALSE(started.contains("error")) << started.dump();
    auto work = started.at("state").at("works").at(0);
    const std::string work_id = work.at("id").get<std::string>();

    std::string key_animation_id;
    std::string background_id;
    std::string inbetween_id;
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (const auto& item : stage.at("items")) {
                const std::string key = item.at("key").get<std::string>();
                if (key == "key_animation" && key_animation_id.empty()) key_animation_id = item.at("id").get<std::string>();
                if (key == "background" && background_id.empty()) background_id = item.at("id").get<std::string>();
                if (key == "inbetween" && inbetween_id.empty()) inbetween_id = item.at("id").get<std::string>();
            }
        }
    }
    ASSERT_FALSE(key_animation_id.empty());
    ASSERT_FALSE(background_id.empty());
    ASSERT_FALSE(inbetween_id.empty());

    for (auto& item : work.at("common").at("items")) item["work_done"] = item.at("work_total");
    for (auto& episode : work.at("episodes")) {
        for (auto& stage : episode.at("stages")) {
            for (auto& item : stage.at("items")) {
                const std::string key = item.at("key").get<std::string>();
                if (key == "key_animation" || key == "background") {
                    EXPECT_EQ(item.at("outsourceable").get<bool>(), false) << "高规格必须内制: " << key;
                }
                if (key == "inbetween") {
                    EXPECT_EQ(item.at("outsourceable").get<bool>(), true) << "动画仍应可外包（正对照）";
                }
                item["work_done"] = item.at("work_total");
            }
        }
    }
    auto patched = started.at("state");
    patched["works"][0] = work;
    patched["suppliers"] = Json::array({
        Json{{"id", "supplier_highspec"}, {"name", "HighSpec Supplier"},
            {"specialties", Json::array({"original_art", "animation"})}, {"capacity_per_week", 400},
            {"quality", 70}, {"speed", 100}, {"price_per_unit", 40},
            {"reliability", 100}, {"unlocked_week", 0}}
    });

    // 逐项单独留缺口：上游门槛只在该项上未达，避免用一原的缺口去解释动画的被拒。
    const auto open_item = [&](const std::string& item_id, std::int64_t remaining) {
        auto target = patched;
        for (auto& episode : target.at("works").at(0).at("episodes")) {
            for (auto& stage : episode.at("stages")) {
                for (auto& item : stage.at("items")) {
                    if (item.at("id").get<std::string>() == item_id) {
                        item["work_total"] = remaining;
                        item["work_done"] = 0;
                    }
                }
            }
        }
        return target;
    };
    for (const std::string& internal_id : {key_animation_id, background_id}) {
        const auto rejected = v4_call(apc::v4::sign_outsourcing,
            Json{{"state", open_item(internal_id, 60)}, {"work_id", work_id}, {"item_id", internal_id},
                 {"supplier_id", "supplier_highspec"}, {"work_total", 10}, {"mode", "normal"}});
        ASSERT_TRUE(rejected.contains("error")) << internal_id;
        EXPECT_EQ(rejected.at("error").at("code").get<std::string>(), std::string("INVALID_INPUT"));
    }
    const auto signed_contract = v4_call(apc::v4::sign_outsourcing,
        Json{{"state", open_item(inbetween_id, 60)}, {"work_id", work_id}, {"item_id", inbetween_id},
             {"supplier_id", "supplier_highspec"}, {"work_total", 40}, {"mode", "normal"}});
    ASSERT_FALSE(signed_contract.contains("error")) << signed_contract.dump();
    EXPECT_EQ(v4_call(apc::v4::validate_state, Json{{"state", signed_contract.at("state")}}).at("valid").get<bool>(), true);
}


// ---- 内容候选供给源（议题 #234 / 裁决一）：content/staff 人物卡 ----

TEST(V4ContentCandidates, InitializeSuppliesTwoCoreCardsExcludingUnreadyOnes) {
    const auto created = v4_call(apc::v4::initialize, Json{{"seed", 42}});
    ASSERT_FALSE(created.contains("error")) << created.dump();
    const auto& state = created.at("state");
    const auto& content = state.at("recruitment").at("content_candidates");
    ASSERT_TRUE(content.is_array());
    ASSERT_EQ(content.size(), 2);
    for (const auto& candidate : content) {
        EXPECT_EQ(candidate.at("origin"), "content");
        EXPECT_EQ(candidate.at("expires_week"), 3);
        EXPECT_EQ(candidate.at("staff").at("employment"), "core");
        const auto id = candidate.at("staff").at("id").get<std::string>();
        EXPECT_NE(id, "staff_lu_zhaoran");
        for (const auto& member : state.at("staff")) EXPECT_NE(member.at("id"), id);
    }
    EXPECT_NE(content.at(0).at("staff").at("id"), content.at(1).at("staff").at("id"));
    // 常规 6 槽与临时供给源不因内容候选而改变
    EXPECT_EQ(state.at("recruitment").at("pool").size(), 6);
    EXPECT_EQ(state.at("temporary_candidates").size(), 1);
}

TEST(V4ContentCandidates, ExpiredCandidatesRotateOutOnAdvance) {
    auto state = v4_call(apc::v4::initialize, Json{{"seed", 42}}).at("state");
    for (int week = 1; week <= 3; ++week) {
        state = v4_call(apc::v4::advance_week, Json{{"state", state}}).at("state");
    }
    EXPECT_EQ(state.at("company").at("week"), 3);
    const auto& content = state.at("recruitment").at("content_candidates");
    ASSERT_EQ(content.size(), 2);
    for (const auto& candidate : content) EXPECT_EQ(candidate.at("expires_week"), 6);
    EXPECT_EQ(state.at("recruitment").at("pool").size(), 6);
}

TEST(V4ContentCandidates, HireUnpacksIntoRosterAndRemovesCandidate) {
    auto state = v4_call(apc::v4::dismiss_staff,
        Json{{"state", v4_call(apc::v4::initialize, Json{{"seed", 42}}).at("state")},
             {"staff_id", "staff_post"}}).at("state");
    const auto candidate = state.at("recruitment").at("content_candidates").at(0);
    const auto balance = state.at("finance").at("balance").get<std::int64_t>();
    const auto result = v4_call(apc::v4::hire_core,
        Json{{"state", state}, {"staff_id", candidate.at("staff").at("id")}});
    ASSERT_FALSE(result.contains("error")) << result.dump();
    const auto& hired_state = result.at("state");
    ASSERT_EQ(hired_state.at("staff").size(), 4);
    const auto& hired = hired_state.at("staff").back();
    EXPECT_EQ(hired.at("id"), candidate.at("staff").at("id"));
    EXPECT_EQ(hired.at("weekly_salary"), candidate.at("staff").at("weekly_salary"));
    EXPECT_FALSE(hired.contains("origin"));
    EXPECT_FALSE(hired.contains("expires_week"));
    EXPECT_EQ(hired_state.at("recruitment").at("content_candidates").size(), 1);
    EXPECT_EQ(hired_state.at("finance").at("balance"),
              balance - candidate.at("staff").at("signing_fee").get<std::int64_t>());
}

TEST(V4ContentCandidates, ValidationRejectsTamperedSource) {
    const auto created = v4_call(apc::v4::initialize, Json{{"seed", 42}});
    auto wrong_origin = created.at("state");
    wrong_origin["recruitment"]["content_candidates"][0]["origin"] = "regular";
    const auto rejected = v4_call(apc::v4::advance_week, Json{{"state", wrong_origin}});
    ASSERT_TRUE(rejected.contains("error"));
    EXPECT_EQ(rejected.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(rejected.at("error").at("message").get<std::string>().find("内容候选 origin"),
              std::string::npos);

    auto foreign_id = created.at("state");
    foreign_id["recruitment"]["content_candidates"][0]["staff"]["id"] = "staff_not_in_catalog";
    const auto missing = v4_call(apc::v4::advance_week, Json{{"state", foreign_id}});
    ASSERT_TRUE(missing.contains("error"));
    EXPECT_EQ(missing.at("error").at("code"), "INVALID_STATE");
    EXPECT_NE(missing.at("error").at("message").get<std::string>().find("不在人物卡目录内"),
              std::string::npos);
}

// ---- M7 V1 数值体系（DEC-FACILITY-001/003，[M7_TEMP]）----
// 分段传导：高段专精（主能力>=70）用 900/100 减少摊薄，低段维持 850/150。
TEST(M7NumericalV1, SegmentedSpecialtyWeight) {
    apc::v4::Staff low, high;
    low.abilities.fill(50); low.abilities[0] = 65;   // 主 65，其余 50（低段）
    high.abilities.fill(50); high.abilities[0] = 80; // 主 80，其余 50（高段）
    const auto& primary = apc::v4::kAbilities[0];
    // 低段 65：850*6500 + 150*5000 = 6,275,000 /1000 = 6275 centi
    EXPECT_EQ(apc::v4::kernel::effective_ability_centi(low, primary), 6275);
    // 高段 80：900*8000 + 100*5000 = 7,700,000 /1000 = 7700 centi
    EXPECT_EQ(apc::v4::kernel::effective_ability_centi(high, primary), 7700);
}

// 慢工天赋 slow_polish 单项拔高封顶 +2 分（+2000 milli）。
TEST(M7NumericalV1, SlowPolishRaisesUpliftCap) {
    apc::v4::WorkItem plain = polish_fixture_item();
    apc::v4::WorkItem slow = polish_fixture_item();
    const auto normal = polish_fixture_staff("normal", 30);
    auto talented = normal;
    talented.talent_type = "slow_polish";
    for (int i = 0; i < 40; ++i) {
        apc::v4::kernel::apply_polish(plain, normal, 70, 1000);
        apc::v4::kernel::apply_polish(slow, talented, 70, 1000);
    }
    EXPECT_EQ(plain.polish_quality_milli, apc::v4::kernel::kPolishUpliftCapMilli);
    EXPECT_EQ(slow.polish_quality_milli, apc::v4::kernel::kPolishUpliftCapMilli + 2000);
}

// 顺协作天赋 team_smooth：磨合减免 +50‰，仍受统一 200‰ 上限约束。
TEST(M7NumericalV1, TeamSmoothSynergyCapped) {
    EXPECT_EQ(apc::v4::kernel::synergy_with_team_smooth(1, false), 50);
    EXPECT_EQ(apc::v4::kernel::synergy_with_team_smooth(1, true), 100);
    EXPECT_EQ(apc::v4::kernel::synergy_with_team_smooth(3, false), 150);
    EXPECT_EQ(apc::v4::kernel::synergy_with_team_smooth(3, true), 200); // 触顶
    EXPECT_EQ(apc::v4::kernel::synergy_with_team_smooth(5, true), 200); // 不越上限
}

// ---- M7 六设施效果注入（DEC-FACILITY-001/002，[M7_TEMP]）----
// 缺省（无设施）时派生效果全 0，保证旧存档/无设施路线逐位不变。
TEST(M7FacilityEffects, NoFacilityIsNeutral) {
    const Json init = v4_call(apc::v4::initialize, Json{{"seed", 7}});
    const auto state = init.at("state").get<apc::v4::GameState>();
    const auto fx = apc::v4::facility_effects_of(state);
    EXPECT_EQ(fx.fatigue_recovery_delta, 0);
    EXPECT_EQ(fx.red_light_threshold_delta, 0);
    EXPECT_EQ(fx.drawing_capacity_permille, 0);
    EXPECT_EQ(fx.script_sample_floor_delta, 0);
    EXPECT_EQ(fx.photography_capacity_permille, 0);
    EXPECT_EQ(fx.sound_polish_permille, 0);
    EXPECT_EQ(apc::v4::facility_maintenance_of(state), 0);
}

// 单项设施按作用对象给定向效果，不交叉、不成全员通用乘数。
TEST(M7FacilityEffects, EachFacilityTargetsItsOwnEffect) {
    Json init = v4_call(apc::v4::initialize, Json{{"seed", 7}});
    Json state_json = init.at("state");
    state_json["finance"]["opening_funds"] = 500000000;
    state_json["finance"]["balance"] = 500000000;

    const auto built_rest = v4_call(apc::v4::build_facility,
        Json{{"state", state_json}, {"facility_type", "rest_corner"}});
    ASSERT_FALSE(built_rest.contains("error"));
    const auto fx_rest = apc::v4::facility_effects_of(built_rest.at("state").get<apc::v4::GameState>());
    EXPECT_EQ(fx_rest.fatigue_recovery_delta, 2);
    EXPECT_EQ(fx_rest.red_light_threshold_delta, 5);
    EXPECT_EQ(fx_rest.drawing_capacity_permille, 0);
    EXPECT_EQ(apc::v4::facility_maintenance_of(built_rest.at("state").get<apc::v4::GameState>()), 1200000);

    const auto built_lib = v4_call(apc::v4::build_facility,
        Json{{"state", state_json}, {"facility_type", "reference_library"}});
    ASSERT_FALSE(built_lib.contains("error"));
    const auto fx_lib = apc::v4::facility_effects_of(built_lib.at("state").get<apc::v4::GameState>());
    EXPECT_EQ(fx_lib.script_sample_floor_delta, 3);
    EXPECT_EQ(fx_lib.drawing_capacity_permille, 0);
    EXPECT_EQ(fx_lib.photography_capacity_permille, 0);
}

// Lv.2 效果与维护按升级倍率 1.8× 提高。
TEST(M7FacilityEffects, UpgradeScalesEffectAndMaintenance) {
    Json init = v4_call(apc::v4::initialize, Json{{"seed", 7}});
    Json state_json = init.at("state");
    state_json["finance"]["opening_funds"] = 500000000;
    state_json["finance"]["balance"] = 500000000;
    const auto built = v4_call(apc::v4::build_facility,
        Json{{"state", state_json}, {"facility_type", "rest_corner"}});
    ASSERT_FALSE(built.contains("error"));
    const auto upgraded = v4_call(apc::v4::upgrade_facility,
        Json{{"state", built.at("state")}, {"facility_type", "rest_corner"}});
    ASSERT_FALSE(upgraded.contains("error"));
    const auto fx = apc::v4::facility_effects_of(upgraded.at("state").get<apc::v4::GameState>());
    EXPECT_EQ(fx.fatigue_recovery_delta, 3);   // 2 * 1.8 = 3.6 截断
    EXPECT_EQ(fx.red_light_threshold_delta, 9); // 5 * 1.8 = 9
    EXPECT_EQ(apc::v4::facility_maintenance_of(upgraded.at("state").get<apc::v4::GameState>()), 2160000);
}

// 内核层：作画工作室只抬高作画/动画工作项的社内产能上限，其他工种不变。
TEST(M7FacilityEffects, StudioCapacityOnlyForDrawing) {
    apc::v4::kernel::FacilityEffects fx;
    fx.drawing_capacity_permille = 100;
    EXPECT_EQ(apc::v4::kernel::facility_capacity_permille("original_art", fx), 100);
    EXPECT_EQ(apc::v4::kernel::facility_capacity_permille("animation", fx), 100);
    EXPECT_EQ(apc::v4::kernel::facility_capacity_permille("planning", fx), 0);
    EXPECT_EQ(apc::v4::kernel::facility_capacity_permille("sound", fx), 0);
}
