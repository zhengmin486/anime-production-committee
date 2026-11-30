#pragma once

// 工作项职业资格表：构建期由 docs/work_item_professions.json 打包。
// 只读查询；命中主责名单为主责，其余为协力，没有不适配档位。

#include <string>

#include "apc/v4/model.hpp"

namespace apc::v4::profession_map {

// 构建脚本生成的内嵌规则包。
const char* embedded_map();

// {schema_version, coefficients, work_items}；解析失败时返回空对象。
const Json& catalog();

// 该职业是否命中工作项的主责名单。未知工作项按 ability 兜底推导主责职业；
// 两者都无法判定时按协力处理。
bool is_primary(const std::string& item_key, const std::string& role, const std::string& ability = {});

// 参与产能千分比：主责 1000，协力取规则表中的 support_permille。
int capacity_permille(const std::string& item_key, const std::string& role, const std::string& ability = {});

}  // namespace apc::v4::profession_map
