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
// 员工能力七维；作品质量展示仍独立保持六维。
inline constexpr int kAbilityCount = 7;
inline constexpr int kDimensionCount = 6;
inline constexpr int kStageCount = 6;
inline constexpr int kFacilityExpansionMaxLevel = 6;

// 员工能力顺序：planning/direction/original_art/animation/photography/sound/coordination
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

// M7 V1（DEC-FACILITY-002）：一座已建设施。type 为六类枚举，level 1/2，build_week 为建设周。
struct Facility {
    std::string type;
    int level = 1;
    int build_week = 0;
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
    // M7 V1（DEC-FACILITY-002）：六项设施与办公场地规模。缺字段按缺省反序列化，兼容旧存档。
    int office_tier = 0;                       // 0=小型/2 槽，1=中型/4 槽，2=大型/6 槽
    std::vector<Facility> facilities;          // 同类型最多一座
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
    // M0 §14.20：周末撤回计划；仅核心员工可设置，空值表示不撤回。
    std::optional<int> release_after_week;
    bool departure_warning = false;
    // DEC-TIME-003 / DECISION_LOG 828：红灯后的离散休养剩余周数；0 表示不在休养期。
    int forced_rest_weeks = 0;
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
    std::string ability;                          // 主能力（七维之一）
    // M0 §14.20：主辅能力；无合理辅助能力时为 null，且不得与主能力相同。
    std::optional<std::string> secondary_ability;
    int work_total = 0;
    int work_done = 0;
    // M0 §14.20：完成 100% 后的额外有效打磨投入与有效打磨周数（不改变正常完成语义）。
    int polish_work_done = 0;
    int polish_weeks = 0;
    // 设计基线 §10.3 第一段（修复稀释）：打磨把社内基准线向上补齐的量（千分之一分），
    // 上限为主责当前能力应有基准线，不会让质量倒退，也不会越过基准线。
    int polish_recovery_milli = 0;
    // 设计基线 §10.3 第二段（基准线以上拔高）的递减周次计数，第 1/2/3+ 周收益依次 1000‰/500‰/100‰ `[M7_TEMP]`。
    int polish_uplift_weeks = 0;
    // 设计基线 §10.2：基准线以上累计的额外拔高（千分之一分），单项上限 5000（+5 分，`[M7_TEMP]`），
    // 与监督质量突破相互独立、共同受全片 105 硬上限约束。
    int polish_quality_milli = 0;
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

// 设计基线 §11.2 的玩家覆盖权：把某名员工本周投向指定工作项，压过自动流转的默认排序。
struct AssignmentLock {
    std::string staff_id;
    std::string item_id;
};

struct WorkPlan {
    // 生效状态（M1）：
    // - intensity：已生效，决定每周制作费；
    // - focus：部分生效，schedule/cost 影响同阶段工作项排序，quality 仅保存（质量落点由阶段权重决定）；
    // - outsourcing：周结算消费——按可外包项 pace − 本周产出 − 已签合同周覆盖补缺口，
    //   none / gap_fill（补 pace）/ aggressive（补 2×pace）；[PLACEHOLDER] 系数待 #59 标定（#147）。
    // - overtime：周结算消费——团队产能 +300‰、制作费 +500‰、产出员工额外疲劳/士气惩罚（#147）。
    std::string intensity = "standard";   // low / standard / high
    std::string focus = "quality";        // quality / schedule / cost
    std::string outsourcing = "gap_fill"; // none / gap_fill / aggressive（M3）
    bool overtime = false;                // M2
    std::optional<Target> target;
    // §11.2：自动流转是默认省微操行为，玩家可以关闭、调整或覆盖。
    // 关闭后只有被 item_locks 指派的员工本周投入，其余员工本周不产出（工资照计提）。
    bool auto_flow = true;
    std::vector<AssignmentLock> item_locks;
    // 设计基线 §10.3 / §11.1 第 3 档：开启后，本周做完本职仍有剩余周产能的核心员工
    // 留在已完结的工作项上投入真实额外工时（专项打磨）；关闭时这些员工本周闲置，
    // 只标记为「本职已完结，可申请撤回」。缺省关闭，旧档缺省即关闭。
    bool polish = false;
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
    // §11.3：同一员工在同一作品内最多成功撤回一次，重新加入同一作品不重置该次数。
    // 记录在作品侧而不是员工侧，员工离岗或后续回归都改不掉这份事实。
    std::vector<std::string> released_staff_ids;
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
    std::string description;  // 诉求正文快照；旧事件缺省为空
    std::string work_id;
    std::string source_partner_id;  // 委员会诉求来源；旧事件缺省为空
    std::string source_channel;
    // 裁决三：卡片级作用范围随快照冻结，目录以后改名或改范围都不影响在途事件。
    // 旧存档缺该键按 "project" 处理，且 project 不回写此键，保持既有存档形状。
    std::string scope = "project";   // project / company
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
};

struct WorkEventState {
    std::map<std::string, int> cooldowns;   // event_id -> 解锁周
    std::vector<std::string> major_seen;    // 本项目已触发的重大事件 id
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
    std::optional<int> expires_week;      // 首个不可签约周；regular 为 null，scout/content 必填
    std::string origin = "regular";       // regular / scout / temporary / content
};

struct Recruitment {
    std::vector<PoolCandidate> pool;
    // 自由人才池：展示窗口到期后回池，冷却结束可"同身份"重返展示槽。
    // 条目复用 PoolCandidate 形状，其中 expires_week 在自由池里表示"冷却结束周"。
    std::vector<PoolCandidate> free_pool;
    // 内容候选：content/staff 人物卡的独立供给源（议题 #234 / 裁决一）。
    // 与常规 6 槽物理分离，不参与轮换与保底；经 hire_core 解包入册。
    std::vector<PoolCandidate> content_candidates;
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

// ---- 查询辅助 ----
Staff* find_staff(GameState& state, const std::string& id);
Project* find_work(GameState& state, const std::string& id);
const Project* find_work(const GameState& state, const std::string& id);
WorkItem* find_item(Project& work, const std::string& item_id);
const WorkItem* find_item(const Project& work, const std::string& item_id);
// 遍历全部工作项（公共制作 + 各单集），回调携带所属容器信息
void for_each_item(Project& work, const std::function<void(WorkItem&, const std::string& episode_id, const std::string& stage_key)>& fn);

}  // namespace apc::v4
