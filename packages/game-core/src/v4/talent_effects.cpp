#include "apc/v4/talent_effects.hpp"

namespace apc::v4::talent_effects {

const Json& catalog() {
    static const Json kCatalog = [] {
        try {
            return Json::parse(embedded_map());
        } catch (const Json::exception&) {
            return Json::object();
        }
    }();
    return kCatalog;
}

namespace {

const Json* talent(const std::string& talent_type) {
    const auto& root = catalog();
    if (!root.is_object() || !root.contains("talents") || !root.at("talents").is_object()) return nullptr;
    const auto& talents = root.at("talents");
    if (!talents.contains(talent_type) || !talents.at(talent_type).is_object()) return nullptr;
    return &talents.at(talent_type);
}

int default_int(const char* key, int fallback) {
    const auto& root = catalog();
    if (!root.is_object() || !root.contains("defaults") || !root.at("defaults").is_object()) return fallback;
    return root.at("defaults").value(key, fallback);
}

}  // namespace

std::string normalize_role(const std::string& role) {
    const auto& root = catalog();
    if (root.is_object() && root.contains("role_aliases") && root.at("role_aliases").is_object()) {
        const auto& aliases = root.at("role_aliases");
        if (aliases.contains(role) && aliases.at(role).is_string()) return aliases.at(role).get<std::string>();
    }
    return role;
}

std::string genre_for_role(const std::string& role) {
    const auto& root = catalog();
    if (root.is_object() && root.contains("genre_by_role") && root.at("genre_by_role").is_object()) {
        const auto& genres = root.at("genre_by_role");
        const std::string normalized = normalize_role(role);
        if (genres.contains(normalized) && genres.at(normalized).is_string()) {
            return genres.at(normalized).get<std::string>();
        }
    }
    return {};
}

int capacity_permille(const std::string& talent_type) {
    const Json* entry = talent(talent_type);
    return entry != nullptr ? entry->value("capacity_permille", default_int("capacity_permille", 1000))
                            : default_int("capacity_permille", 1000);
}

int fatigue_delta(const std::string& talent_type) {
    const Json* entry = talent(talent_type);
    return entry != nullptr ? entry->value("fatigue_delta", default_int("fatigue_delta", 0)) : 0;
}

int quality_floor(const std::string& talent_type) {
    const Json* entry = talent(talent_type);
    return entry != nullptr ? entry->value("quality_floor", default_int("quality_floor", 0)) : 0;
}

int quality_delta(const std::string& talent_type, const Context& ctx, const std::string& role) {
    const Json* entry = talent(talent_type);
    if (entry == nullptr) return 0;
    const int delta = entry->value("quality_delta", default_int("quality_delta", 0));
    if (delta == 0) return 0;

    // 死线特性只在「本周已进入死线窗口且尚未过死线」时生效。
    if (entry->contains("deadline_weeks") && ctx.deadline_week > 0 && ctx.week > 0) {
        const int window = entry->at("deadline_weeks").get<int>();
        if (ctx.week < ctx.deadline_week - window || ctx.week > ctx.deadline_week) return 0;
    }
    // 题材专精必须题材一致才生效；未知题材/未知职业都不给加成。
    const bool needs_genre = talent_type == "genre_specialist";
    if (needs_genre) {
        const std::string focus = genre_for_role(role);
        if (focus.empty() || ctx.genre.empty() || focus != ctx.genre) return 0;
    }
    return delta;
}

int handover_relief_permille(const std::string& talent_type) {
    const Json* entry = talent(talent_type);
    if (entry == nullptr) return 0;
    const int raw = entry->value("handover_relief_permille", default_int("handover_relief_permille", 0));
    const auto& root = catalog();
    const int cap = root.is_object() && root.contains("caps") && root.at("caps").is_object()
                        ? root.at("caps").value("handover_relief_max_permille", 500)
                        : 500;
    return raw < cap ? raw : cap;
}

}  // namespace apc::v4::talent_effects
