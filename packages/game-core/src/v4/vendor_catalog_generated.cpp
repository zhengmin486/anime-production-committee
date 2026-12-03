// 由 scripts/build-vendor-catalog.mjs 从 content/vendors/*.json 生成，请勿手改。
namespace apc::v4::vendor {

const char* embedded_vendors() {
    return R"APC_VENDORS({"schema_version":1,"suppliers":[{"id":"supplier_genga","name":"东云作画","specialties":["original_art"],"capacity_per_week":600,"quality":72,"speed":30,"price_per_unit":4200,"reliability":90,"unlocked_week":0},{"id":"supplier_genga_sub","name":"三河作画","specialties":["original_art"],"capacity_per_week":500,"quality":62,"speed":25,"price_per_unit":3600,"reliability":80,"unlocked_week":0},{"id":"supplier_douga","name":"白鲸中割","specialties":["animation"],"capacity_per_week":700,"quality":58,"speed":35,"price_per_unit":3200,"reliability":75,"unlocked_week":0},{"id":"supplier_sound","name":"音匠 Studio","specialties":["sound"],"capacity_per_week":300,"quality":75,"speed":40,"price_per_unit":4600,"reliability":92,"unlocked_week":0},{"id":"supplier_edit","name":"剪辑工房","specialties":["photography"],"capacity_per_week":200,"quality":68,"speed":50,"price_per_unit":3800,"reliability":85,"unlocked_week":8},{"id":"supplier_douga_hi","name":"御影动画","specialties":["animation"],"capacity_per_week":450,"quality":70,"speed":30,"price_per_unit":4000,"reliability":88,"unlocked_week":16}]})APC_VENDORS";
}

}  // namespace apc::v4::vendor
