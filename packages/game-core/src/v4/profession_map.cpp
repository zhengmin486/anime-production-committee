#include "apc/v4/profession_map.hpp"

namespace apc::v4::profession_map {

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

std::string normalize_role(const std::string& role) {
    const auto& root = catalog();
    if (root.is_object() && root.contains("role_aliases") && root.at("role_aliases").is_object()) {
        const auto& aliases = root.at("role_aliases");
        if (aliases.contains(role) && aliases.at(role).is_string()) return aliases.at(role).get<std::string>();
    }
    return role;
}

bool is_primary(const std::string& item_key, const std::string& role) {
    const auto& root = catalog();
    if (!root.is_object() || !root.contains("work_items") || !root.at("work_items").is_object()) return false;
    const auto& items = root.at("work_items");
    if (!items.contains(item_key) || !items.at(item_key).is_array()) return false;
    const std::string normalized = normalize_role(role);
    for (const auto& entry : items.at(item_key)) {
        if (entry.is_string() && entry.get<std::string>() == normalized) return true;
    }
    return false;
}

int capacity_permille(const std::string& item_key, const std::string& role) {
    const auto& root = catalog();
    if (!root.is_object() || !root.contains("coefficients") || !root.at("coefficients").is_object()) return 1000;
    const auto& coefficients = root.at("coefficients");
    if (is_primary(item_key, role)) return coefficients.value("primary_permille", 1000);
    return coefficients.value("support_permille", 800);
}

}  // namespace apc::v4::profession_map
