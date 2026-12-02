// 由 scripts/build-profession-map.mjs 从 docs/work_item_professions.json 生成，请勿手改。
#include "apc/v4/profession_map.hpp"

namespace apc::v4::profession_map {

const char* embedded_map() {
    return R"APC_PROFESSIONS({"schema_version":1,"coefficients":{"primary_permille":1000,"support_permille":800},"professions":["作画","演出","脚本","摄影","监督","音乐","声优","美术","后期"],"role_aliases":{"director":"监督","scriptwriter":"脚本","animation_director":"演出","key_animator":"作画","animator":"作画","production_manager":"监督","postproduction":"后期"},"work_items":{"animation":["作画"],"art":["美术"],"art_setting":["美术"],"background":["美术"],"character_design":["美术"],"coloring":["作画","美术"],"composite":["摄影","后期"],"delivery_master":["监督"],"editing":["摄影","后期"],"episode_direction_plan":["演出","监督"],"inbetween":["作画"],"key_animation":["作画"],"layout":["作画"],"music":["音乐"],"op_ed":["摄影","后期"],"script":["脚本"],"series_composition":["脚本"],"sound_control":["音乐","后期"],"sound_mix":["音乐","后期"],"storyboard":["演出","监督"]}})APC_PROFESSIONS";
}

}  // namespace apc::v4::profession_map
