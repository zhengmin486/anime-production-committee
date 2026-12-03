// 由 scripts/build-project-catalog.mjs 从 content/projects/*.json 生成，请勿手改。
namespace apc::v4::projectcard {

const char* embedded_project_cards() {
    return R"APC_PROJECTS({"schema_version":1,"cards":[{"id":"proj_breakwater_seven","name":"第七号防波堤的夏日信号","source_type":"original","scale":"tv","tier":"small","genre":"daily","logline":"海港中学业余无线电社的三名成员修好一台战后短波电台，却收到来自三十年前同一座防波堤的呼叫。","blueprint_id":"tv_standard"},{"id":"proj_glass_greenhouse_train","name":"玻璃温室的夜班电车","source_type":"original","scale":"ova","tier":"medium","genre":"scifi","logline":"建在废弃高架桥上的夜间植物园，每逢停电夜就有一班只停在温室中央的旧电车。","blueprint_id":"ova_medium"},{"id":"proj_midnight_express_1999","name":"末班车1999","source_type":"original","scale":"ova","tier":"medium","genre":"scifi","logline":"午夜十二点零七分准时停靠的环线地铁，搭载着在同一场大雨里失去时间的人们。","blueprint_id":"ova_medium"},{"id":"proj_pairs_skate_residual","name":"双人滑冰鞋上的余温","source_type":"original","scale":"short","tier":"medium","genre":"sports","logline":"因脚踝旧伤退役的单滑选手，与性格孤僻的天才少年搭档，把一个赛季压进六集到最后三分钟自由滑。","blueprint_id":"short_medium"},{"id":"proj_quantum_garden","name":"量子花园的回声","source_type":"original","scale":"short","tier":"medium","genre":"scifi","logline":"在记忆可被种植成植物的未来都市，失忆的园艺师照料着一座濒危记忆温室。","blueprint_id":"short_medium"},{"id":"proj_tide_post_office","name":"潮汐邮局","source_type":"original","scale":"tv","tier":"small","genre":"daily","logline":"海边小镇上只收寄给过去与未寄出信件的旧邮局，十集单元剧串联起居民们的遗憾与重逢。","blueprint_id":"tv_standard"}]})APC_PROJECTS";
}

}  // namespace apc::v4::projectcard
