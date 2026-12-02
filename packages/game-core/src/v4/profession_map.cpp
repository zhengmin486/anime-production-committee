#include "apc/v4/profession_map.hpp"

#include <map>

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

bool is_primary(const std::string& item_key, const std::string& role, const std::string& ability) {
    const auto& root = catalog();
    const std::string normalized = normalize_role(role);
    if (root.is_object() && root.contains("work_items") && root.at("work_items").is_object()) {
        const auto& items = root.at("work_items");
        if (items.contains(item_key) && items.at(item_key).is_array()) {
            for (const auto& entry : items.at(item_key)) {
                if (entry.is_string() && entry.get<std::string>() == normalized) return true;
            }
            return false;
        }
    }
    // 测试夹具或旧蓝图可能使用未在正式映射表中的工作项 key；
    // 按该工作项主能力（七维）的天然对口职业兜底，避免整批被误判为协力。
    static const std::map<std::string, std::string> by_ability{
        {"planning", "脚本"}, {"direction", "演出"}, {"original_art", "作画"}, {"animation", "作画"},
        {"photography", "摄影"}, {"sound", "音乐"}, {"coordination", "监督"},
    };
    const auto hit = by_ability.find(ability);
    return hit != by_ability.end() && hit->second == normalized;
}

int capacity_permille(const std::string& item_key, const std::string& role, const std::string& ability) {
    const auto& root = catalog();
    if (!root.is_object() || !root.contains("coefficients") || !root.at("coefficients").is_object()) return 1000;
    const auto& coefficients = root.at("coefficients");
    if (is_primary(item_key, role, ability)) return coefficients.value("primary_permille", 1000);
    return coefficients.value("support_permille", 800);
}

}  // namespace apc::v4::profession_map
