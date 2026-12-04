---
title: "议题 #59 市场不可外包比例微扰接入证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue59-market-perturbation-closeout-2026-12-05
supersedes: []
superseded_by: []
---

# #59 市场不可外包比例微扰接入证据（2026-12-05）

基线：`main@bdea2fe`。本轮只接入 DEC-MARKET-003 唯一未接入的轴，不改市场槽位/锁定/定金/刷新规则，不启动 520 周模拟。

## 1. 不可外包比例 ±5% 坐标微扰（已完成）

- Runtime `generate_offer` 新增独立稳定子坐标 `k=11`：`signed_delta(sub(11), 5)`，以基准不可外包点数 ×(100±5)/100 四舍五入，钳到 `[100, total_work]`。参数 `kNonOutsourceablePctBound = 5` 标 `[M7_TEMP]`。
- 关键修正：产能可达门 `capacity_reachable()` 与保底利润 `min_profitable_budget()` 都使用**微扰后**的不可外包量。若只在写出 offer 时微扰而可达门仍看基准值，会出现超出产能线的企划（原生与 Oracle 用例都抓到了这一点）。
- `scripts/lib/market-oracle.mjs` 的 `generateOffer` / `isCapacityReachable` 同步同式同坐标；内容模板路径原有的 `k=8` ±5% 微扰保留不变。既有 WASM↔Oracle 整对象对拍（`scripts/v4.test.mjs` 市场生命周期段）因此继续覆盖新字段。
- 参数清单 §11.1 把「不可外包比例 ±5% 微扰」从「无实现」改为已接入，并登记坐标、取整、钳制与 `[M7_TEMP]` 状态。

## 2. 验证

- `node --test scripts/market.test.mjs`：32/32（新增用例逐 seed/week/index 对 `k=11` 的 ±5% 公式与钳制做断言）。
- `npm run test:native`：162/162；高规格用例把原硬编码的不可外包点数改为 ±5% 区间断言（基准 2299 为中心）。
- `node scripts/check-market-cases.mjs`：35/35；MC-23、MC-28–34 的期望值按微扰后的产能回退与不可外包点数更新（8 处最小改动），不是放宽断言。
- `npm run check:docs`：通过（138 篇）。
- `test:v4` 的真实 WASM 对拍由 CI 覆盖；本机无 Emscripten 不宣称本地通过。

## 3. 本议题其余登记项（不扩大本轮实现）

- **C-17 题材映射/热度可达性**：两套题材枚举（`action/fantasy/scifi/daily/idol/sports` 与 `sf/drama/family/romance`）的关系仍属规则确认点；未擅自统一或改名，热度四档继续视为不可达参数，不用于市场平衡结论。需 zm 裁决。
- **到期口径**：`kExpiryMin/Max=1..3` 是运行时随机期限，`kFixtureExpiresWeek=3` 是开局 fixture 固定值；两者用途不同，不机械合并。
- **竞品名称目录化、Scout 窗口上限、标记分叉**：已在参数清单登记为 `[PLACEHOLDER]`/`[M7_TEMP]` 待统一项；本轮不改变数据结构或枚举语义。
- **Oracle 对拍缺口**：`supplier-oracle.mjs` / `opportunity-oracle.mjs` 尚未进入 `v4.test.mjs` 的事实继续登记，不为每个参数堆叠新断言；特殊商业机会的 `trigger_permille` 无 Runtime 消费者，不算已生效参数。
- 未运行 520 周模拟，未据模拟结果调参。
