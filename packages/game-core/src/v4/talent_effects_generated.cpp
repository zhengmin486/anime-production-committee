// 由 scripts/build-talent-map.mjs 从 docs/talent_effects.json 生成，请勿手改。
#include "apc/v4/talent_effects.hpp"

namespace apc::v4::talent_effects {

const char* embedded_map() {
    return R"APC_TALENTS({"schema_version":1,"defaults":{"capacity_permille":1000,"quality_delta":0,"quality_floor":0,"fatigue_delta":0,"handover_relief_permille":0,"deadline_weeks":2},"caps":{"handover_relief_max_permille":500,"quality_delta_min":-20,"quality_delta_max":20},"role_aliases":{"director":"监督","scriptwriter":"脚本","animation_director":"演出","key_animator":"作画","animator":"作画","production_manager":"监督","postproduction":"后期"},"genre_by_role":{"作画":"fantasy","演出":"action","脚本":"daily","摄影":"scifi","后期":"scifi","监督":"sports","音乐":"idol","声优":"idol","美术":"fantasy"},"talents":{"burst_drain":{"capacity_permille":1150,"fatigue_delta":4,"summary":"赶工快 15%，每周额外疲劳 +4"},"deadline_calm":{"quality_delta":6,"deadline_weeks":2,"summary":"死线前 2 周质量 +6"},"fast_push":{"capacity_permille":1120,"summary":"推进速度 +12%"},"genre_specialist":{"quality_delta":8,"summary":"项目题材与本人专精一致时质量 +8"},"mentor_boost":{"handover_relief_permille":200,"summary":"接手磨合损失减免 20%"},"slow_polish":{"capacity_permille":880,"quality_delta":8,"summary":"产能 -12%，质量样本 +8"},"steady_floor":{"quality_floor":45,"summary":"质量样本下限 45，弱周不塌"},"team_smooth":{"handover_relief_permille":250,"summary":"接手磨合损失减免 25%"}}})APC_TALENTS";
}

}  // namespace apc::v4::talent_effects
