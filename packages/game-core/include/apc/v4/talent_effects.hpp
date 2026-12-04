#pragma once

// 八特性效果（DEC-STAFF-010）：规则源 docs/talent_effects.json。
// 纯函数，不读写全局状态；所有系数由构建期生成的静态表提供。

#include <string>

#include "apc/v4/model.hpp"

namespace apc::v4::talent_effects {

// 生成文件提供的嵌入 JSON 文本。
const char* embedded_map();

// {schema_version, defaults, caps, role_aliases, genre_by_role, talents}；解析失败为空对象。
const Json& catalog();

// 质量效果所需的上下文：当前周、项目死线、项目题材。
// week/deadline_week 为 0 时表示不触发死线条件；genre 为空时不触发题材条件。
struct Context {
    int week = 0;
    int deadline_week = 0;
    std::string genre;
};

// 职业别名归一化，与职业资格表同一口径。
std::string normalize_role(const std::string& role);

// 职业对应的专精题材；未知职业返回空串。
std::string genre_for_role(const std::string& role);

// 周预算产能千分比：未知特性按 1000（无效果）处理。
int capacity_permille(const std::string& talent_type);

// 有产出时的额外疲劳增量（每周，钳制前）。
int fatigue_delta(const std::string& talent_type);

// 质量样本下限：0 表示不设下限。
int quality_floor(const std::string& talent_type);

// 质量样本增量：含死线条件与题材匹配条件。
int quality_delta(const std::string& talent_type, const Context& ctx, const std::string& role);

// 接手磨合减免千分比，已按上限截断；与监督/接手人的特性表查询共用。
int handover_relief_permille(const std::string& talent_type);

}  // namespace apc::v4::talent_effects
