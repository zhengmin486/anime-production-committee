#pragma once

// v4 领域模型（M1 切片）
//
// 范围：Company / Staff / Project（公共制作 + 单集 + 工作项）/ Finance 余额与流水。
// 未在 M1 实现行为的领域（Vendor / Partnership / Market / Event / Archive）保留 JSON 形状占位，
// 由 M2 起逐项替换为强类型。M1 只对已实现部分做结构校验，见 validate.cpp。
//
// 约定：
// - 全部字段 snake_case，与 M0_CONTRACT_FREEZE §3 对齐。
// - 无浮点。金额为日元整数，工作量为整数"点"（当前 v0.5 runtime：1 人周 = 70 点）。
// - 空值用 std::optional 表达，序列化为 null。

#include <array>
#include <cstdint>
#include <functional>
#include <map>
#include <optional>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace apc::v4 {

using Json = nlohmann::json;

inline constexpr int kContractVersion = 4;
inline constexpr int kMaxWeek = 520;
// DEC-STAFF-011：员工能力由旧六维改为七维。作品质量仍是独立的六维展示对象，
// 因此 kDimensionCount 保持 6，不得与员工能力混用。
inline constexpr int kAbilityCount = 7;
inline constexpr int kDimensionCount = 6;
inline constexpr int kStageCount = 6;
inline constexpr int kFacilityExpansionMaxLevel = 6;

// 能力顺序按员工系统正式设计基线 §2：企划/演出/原画/动画/摄影/声音/统筹
extern const std::array<const char*, kAbilityCount> kAbilities;
// 质量维度：story/direction/drawing/animation/art/sound
extern const std::array<const char*, kDimensionCount> kDimensions;
// 单集六阶段（顺序固定，不可换序）
extern const std::array<const char*, kStageCount> kStages;

int ability_index(const std::string& name);       // -1 表示未知
int dimension_index(const std::string& name);
int stage_index(const std::string& key);

struct ReputationLog {
    int week = 0;
    std::string reason;
    int delta = 0;
    int64_t after = 0;
};

struct Company {
    std::string id;
    std::string name;
    int founded_week = 0;
    int week = 0;
    std::string status = "running";      // running / closing / ended
    std::optional<std::string> end_reason;
    int64_t reputation = 0;
    std::vector<ReputationLog> reputation_log;
    int facility_expansion_level = 0;
};

struct Participation {
    std::string work_id;
    std::string item_id;
    int week = 0;
};

struct ContributorSnapshot {
    std::string id;
    std::string name;
    std::string role;
    // 新离岗快照保留雇佣形态、能力与监督身份；旧 v4 快照缺省时不补猜。
    std::optional<std::string> employment;
    std::optional<std::array<int, kAbilityCount>> abilities;
    std::optional<bool> is_supervisor;
};

struct Staff {
    std::string id;
    std::string name;
    std::string role;
    std::string employment = "core";     // core / temporary
    std::array<int, kAbilityCount> abilities{};
    std::array<int, kAbilityCount> experience{};
    std::array<int, kAbilityCount> potential{};
    std::array<bool, kAbilityCount> revealed_potential{};
    std::string talent_type;
    int64_t weekly_salary = 0;
    int64_t signing_fee = 0;    // 一次性签约费；project_fee 已由 M0 §14.6 废弃
    int fatigue = 0;
    int morale = 0;
    // 红灯强制休养：最后一个休养周（含）。0 表示未休养。
    // 第 W 周触发时置为 W+2，W+1/W+2 不可分配，W+3 开局恢复。
    int rest_until_week = 0;
    // Q2 抽象外派：dispatch_until_week 为外派所在周（0 表示未外派）。
    // dispatch_ability 为外派工种（七维之一或空串）。两者同时有值/皆空。
    int dispatch_until_week = 0;
    std::string dispatch_ability;
    // M0 §14.20：周末撤回计划。仅核心员工可设置，非空时必须等于当前周且仍归属项目；
    // 本周照常结算，周结算后清空归属，下一周开局回到空闲池。
    std::optional<int> release_after_week;
    bool departure_warning = false;
    std::optional<std::string> assignment_work_id;
    std::optional<Participation> last_participation;
    Json temporary_contract = nullptr;   // M2：临时合同，M1 不参与规则
};

struct Quality {
    std::array<int, kDimensionCount> dims{};
};

struct WorkItem {
    std::string id;
    std::string key;
    // 主能力（M0 §14.20 保留原字段名，语义固定为主能力）。
    std::string ability;
    // 辅助能力：合法七维之一且不得与主能力相同；工序确实没有合理辅能力时为空。
    std::string secondary_ability;
    int work_total = 0;
    int work_done = 0;
    // 专项打磨：在正常完成 100% 之后投入的额外有效工时与有效打磨周数。
    // 不改变 work_done/work_total 的 0–100% 正常完成语义；work_done<work_total 时必为 0。
    int polish_work_done = 0;
    int polish_weeks = 0;
    int deliver_at = 1000;
    std::vector<std::string> deps;
    bool is_gate = false;
    bool outsourceable = false;
    // 全片质量权重（千分比）。公共层与单集各自成组：Σcommon + Σepisode = 1000，
    // 每个单集的权重和必须相同（DEC-STAFF-008 的 20/20/22/10/13/5/10）。
    int quality_weight_permille = 0;
    // DEC-STAFF-008：核心审美工序才参与「核心审美奖励」（要求 S_sup>70 且 Q_item>70）。
    bool core_aesthetic = false;
    // DEC-STAFF-008 质量修型所需的贡献账本（按"实际有效完成点数"加权，单位见字段名）：
    //   in_house_points / in_house_ability_centi_sum：社内贡献点数与 Σ(点数×S_eff_centi)
    //   external_points / external_quality_milli_sum：外包贡献点数与 Σ(点数×供应商质量_milli)
    //   external_min_quality：实际交付过点数的外部供应商里最低 quality（0=无外包）
    int in_house_points = 0;
    std::int64_t in_house_ability_centi_sum = 0;
    int external_points = 0;
    std::int64_t external_quality_milli_sum = 0;
    int external_min_quality = 0;
    Quality quality;
    std::vector<std::string> contributors;

    bool delivered() const { return static_cast<int64_t>(work_done) * 1000 >= static_cast<int64_t>(deliver_at) * work_total; }
    bool complete() const { return work_done >= work_total; }
    int remaining() const { return work_total - work_done; }
};

struct EpisodeStage {
    std::string key;
    std::vector<WorkItem> items;
};

struct Episode {
    std::string id;
    int index = 0;
    std::vector<EpisodeStage> stages;
};

struct CommonProduction {
    std::string id;
    std::vector<WorkItem> items;
};

struct Target {
    std::string kind;   // episode / stage
    std::string id;     // episode_id 或 stage_key
};

struct WorkPlan {
    // 生效状态（M1）：
    // - intensity：已生效，决定每周制作费；
    // - focus：部分生效，schedule/cost 影响同阶段工作项排序，quality 仅保存（质量落点由阶段权重决定）；
    // - outsourcing / overtime：仅保存，等 M2/M3 外包与加班规则接入后才有效果。
    std::string intensity = "standard";   // low / standard / high
    std::string focus = "quality";        // quality / schedule / cost
    std::string outsourcing = "gap_fill"; // none / gap_fill / aggressive（M3）
    bool overtime = false;                // M2
    std::optional<Target> target;
};

struct Project {
    std::string id;
    Json offer;                            // 企划快照（M2 强类型化）
    std::string mode = "contract";         // contract / committee
    Json investment = Json::object();      // {percent,total,paid}；承制全 0
    std::vector<std::string> channels;
    int opened_week = 0;
    int deadline_week = 0;
    Json extension = Json::object();
    std::string status = "producing";      // planning / producing / delivering / settled
    // INV-27/§14.8：监督是项目内岗位，不写进 Staff.role（DEC-STAFF-008），
    // 也不用"归属里角色是监督者"推导——那样多人主责与原子换班都无法表达。
    std::optional<std::string> supervisor_staff_id;
    std::vector<ContributorSnapshot> contributor_snapshots;
    std::optional<std::string> ip_id;
    std::optional<std::string> committee_id;
    Json tv_service = nullptr;             // M4：{channel, paid_week, fee}
    CommonProduction common;
    std::vector<Episode> episodes;
    WorkPlan plan;
    Json delivery = nullptr;

    // 派生：作品是否可交付（全部门槛项 delivered）
    bool deliverable() const;
};

struct LedgerEntry {
    std::string id;
    int week = 0;
    std::optional<std::string> work_id;
    std::string category;
    int64_t amount = 0;
    std::optional<std::string> counterparty;
    std::string memo;
};

struct Solvency {
    std::string state = "normal";   // 当前仅 normal；crisis 为后续更新预留
    std::optional<int> since_week;
    std::optional<int> deadline_week;
    int64_t gap = 0;
};

struct Finance {
    int64_t opening_funds = 0;
    int64_t balance = 0;
    std::vector<LedgerEntry> entries;
    Json loans = Json::array();     // 后续更新预留，当前必须为空
    Solvency solvency;
};

// ---- 事件（M2，M0 §14.1：pending 是数组，不是全局单槽）----
// 待处理事件按项目保留；同一项目同时最多一条。选项与效果快照随事件冻结，
// 内容卡后续改版不会改变已经在盘上的选择（DEC-EVENT-001 / #50 审查）。
struct EffectView {
    std::string scope;    // instant / stage / project
    std::string target;   // quality / work_done / fatigue / morale / funds
    std::string stage;    // scope=stage 时的阶段；空表示当前阶段
    int value = 0;
};

// #122：pending 选项快照中的 Vendor 请求载荷；旧档缺字段按 null（无外包请求）处理。
struct VendorRequestView {
    std::string item_id;
    std::string supplier_id;
    int work_total = 0;
};

struct EventOptionView {
    std::string id;
    std::string label;
    std::string kind;         // accept/abandon/overtime/decline（outsource/extension 预留但当前不可用）
    std::string risk_hint;
    int cost = 0;
    std::vector<EffectView> effects;
    std::optional<VendorRequestView> vendor_request;
};

// #121 / DEC-EVENT-003：一次升级的冻结快照。升级只替换本条 pending 的内容，
// 沿用同一 (work_id, event_id)；timeout_option_id 指向 options[] 中的硬罚分支。
struct EscalationView {
    std::string description;
    int expires_weeks = 0;    // 冻结值 2：升级后的处理窗口
    int triggered_week = 0;   // 升级发生的周（期限基准，不改原触发周）
    std::vector<EventOptionView> options;
    std::string timeout_option_id;
};

struct PendingEvent {
    std::string event_id;
    std::string name;         // 快照：结算回执不依赖可能变化的内容目录
    std::string work_id;
    int triggered_week = 0;
    std::optional<int> expires_week;
    int cooldown_weeks = 0;
    bool once_per_project = false;
    bool viewed = false;      // INV-23：未查看阻塞周推进，查看不等于处理
    std::vector<EventOptionView> options;
    // 旧存档缺这些字段时按 timeout_option_id=""、escalated=false、escalation=null 处理。
    std::string timeout_option_id;  // 首次超时轻罚分支（指向 options[]）
    bool escalated = false;         // 最多升级一次
    std::optional<EscalationView> escalation;
    std::optional<std::string> source_partner_id;
    std::optional<std::string> source_partner_name;
    std::optional<std::string> source_channel;
};

struct WorkEventState {
    std::map<std::string, int> cooldowns;   // event_id -> 解锁周
    std::vector<std::string> major_seen;    // 本项目已触发的重大事件 id
    int committee_demands = 0;              // DEC-COMM-005：每部委员会作品最多两次
};

struct EventState {
    std::vector<PendingEvent> pending;
    std::optional<int> last_event_week;
    std::map<std::string, WorkEventState> per_work;
};

// ---- 招聘（M2，M0 §14.13.1：Staff 域唯一持有，池中候选不是公司员工）----
struct Pity {
    int since_sr = 0;
    int since_ssr = 0;
};

struct PoolCandidate {
    Staff staff;                          // 完整候选人实体，字段与名册 Staff 相同
    std::optional<int> expires_week;      // 首个不可签约周；regular 为 null，scout 必填
    std::string origin = "regular";       // regular / scout / temporary
};

struct Recruitment {
    std::vector<PoolCandidate> pool;
    // 自由人才池：展示窗口到期后回池，冷却结束可"同身份"重返展示槽。
    // 条目复用 PoolCandidate 形状，其中 expires_week 在自由池里表示"冷却结束周"。
    std::vector<PoolCandidate> free_pool;
    Pity pity;
    std::optional<int> last_scout_week;   // null = 从未 scout；只由 scout 命令写入
};

struct GameState {
    int version = kContractVersion;
    std::uint32_t seed = 0;
    Company company;
    std::vector<Staff> staff;
    Recruitment recruitment;
    std::vector<PoolCandidate> temporary_candidates;  // 与核心招聘池分离，最多一张、签走可空
    std::vector<Project> works;
    Json suppliers = Json::array();
    Json contracts = Json::array();
    Json partners = Json::array();
    Json committees = Json::array();
    Json market = Json::object();
    EventState events;
    Finance finance;
    Json archive = Json::object();
};

// ---- 序列化 ----
void to_json(Json& j, const Company& value);
void from_json(const Json& j, Company& value);
void to_json(Json& j, const Staff& value);
void from_json(const Json& j, Staff& value);
void to_json(Json& j, const WorkItem& value);
void from_json(const Json& j, WorkItem& value);
void to_json(Json& j, const Project& value);
void from_json(const Json& j, Project& value);
void to_json(Json& j, const Finance& value);
void from_json(const Json& j, Finance& value);
void to_json(Json& j, const EventState& value);
void from_json(const Json& j, EventState& value);
void to_json(Json& j, const Recruitment& value);
void from_json(const Json& j, Recruitment& value);
void to_json(Json& j, const GameState& value);
void from_json(const Json& j, GameState& value);

// 七维能力 JSON 读取（兼容旧六维键：drawing/management/postproduction）。
// 缺失维度记 0；只做键映射，不做校验。存档迁移与快照解析共用同一入口。
std::array<int, kAbilityCount> ability_values_from_json(const Json& value);

// ---- 查询辅助 ----
Staff* find_staff(GameState& state, const std::string& id);
Project* find_work(GameState& state, const std::string& id);
const Project* find_work(const GameState& state, const std::string& id);
WorkItem* find_item(Project& work, const std::string& item_id);
const WorkItem* find_item(const Project& work, const std::string& item_id);
// 遍历全部工作项（公共制作 + 各单集），回调携带所属容器信息
void for_each_item(Project& work, const std::function<void(WorkItem&, const std::string& episode_id, const std::string& stage_key)>& fn);

}  // namespace apc::v4
