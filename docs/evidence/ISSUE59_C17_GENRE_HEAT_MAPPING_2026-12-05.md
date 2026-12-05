---
title: "议题 #59 C-17 题材↔热度显式映射与刷新链路证据（2026-12-05）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-05
canonical_for: issue59-c17-genre-heat-mapping-2026-12-05
supersedes: []
superseded_by: []
---

# #59 C-17 题材↔热度显式映射与刷新链路证据（2026-12-05）

基线：`main@dbb03a1`。本轮落实 2026-12-04 zm 裁决（[#59 评论](https://github.com/zhengmin486/anime-production-committee/issues/59)）：不合并、不重命名两套分类，只建显式映射并接热度计算；同时补齐热度数据的真实更新路径。不改市场槽位、锁定、报价与玩家控制规则，不启动 520 周模拟。

## 1. 缺口确认（裁决前状态）

- `market.heat` 的键是热度维度 `sf/drama/family/romance`，而 `kOfferGenres` 是作品题材 `action/fantasy/scifi/daily/idol/sports`；`heat_factor(state.market, genre)` 直接把题材名当热度键查询。
- 后果一：两集合无交集，随机企划的 `heat_factor` 恒为 1000‰（mid），热度不可达。
- 后果二：`initial_market` 的四个开局企划把热度维度名写在 `genre` 字段（`sf/drama/family/romance`），靠同名巧合命中，掩盖了分类混用。
- 后果三：`weekly_market_step` 不更新 `heat`，`changed_week` 恒 0，M0 声明的 `"market/heat"` 坐标没有 Runtime 消费者。

## 2. 实现（已完成）

- **显式映射表**：`runtime.cpp` 新增 `kGenreHeatWeights`（六题材 → 四维度，每组权重和 1000‰）与 `kHeatDimensions`；`scripts/lib/market-oracle.mjs` 的 `GENRE_HEAT_WEIGHTS` / `HEAT_DIMENSIONS` 逐位镜像，`apps/web/src/services/genreHeat.ts` 与 `isV4Market` 同表。
- **加权因子**：`heat_factor` 改为按映射权重对四维度加权求均值（`Σ permille×权重 / Σ权重`）。维度缺失或档位非法时**剔除该权重后归一化**，未映射题材返回中性 1000；不再用 `value("level","mid")` 的默认值兜底。
- **刷新链路**：`weekly_market_step` 每轮对四个维度按 `(seed, week, dimension)` 坐标抽档（`Stream::market`、`purpose=hash('heat')`、`index=hash_text(dimension)`、四档），档位未变时保留原 `changed_week`。Oracle 侧新增 `nextHeat` 同式同坐标，`heatLevel(seed, week, dimension)` 语义明确为维度坐标。
- **开局题材归位**：`initial_market` 四个企划的 `genre` 改为合法题材（`scifi` / `daily` / `action` / `idol`），名字与档位不变；映射表因此覆盖四个开局样本。
- **契约收紧**：`validate` 新增 `INV-01 market.heat 含非热度维度键`，题材名混入 heat 即 fail-closed；前端 `isV4Market` 同口径。
- **展示口径**：`v4Adapter` 的 `heat` 与工作台热度文案改走加权档位；未映射题材显示 `—`，不默认「平稳」。

## 3. 覆盖检查

| Offer 题材 | 映射权重（‰） | 开局样本 |
|---|---|---|
| action | sf 600 + drama 400 | 机甲夏令营 |
| fantasy | family 500 + drama 300 + romance 200 | 无固定样本（生成器/内容目录） |
| scifi | sf 800 + drama 200 | 星海邮差 |
| daily | family 400 + romance 400 + drama 200 | 雨夜食堂 |
| idol | romance 600 + drama 200 + family 200 | 无声的告白 |
| sports | drama 600 + family 400 | 无固定样本（生成器/内容目录） |

六个题材全部有非空映射；四个热度维度全部被至少一个题材引用；每组权重和 1000‰（Oracle 用例断言）。

## 4. 验证

- `node --test scripts/market.test.mjs`：35/35（新增三条：映射覆盖与权重和、同名兜底被禁止的加权取值、逐周刷新与 `changed_week` 语义）。
- `npm run check:docs`：通过（140 篇）。
- `apps/web` `tsc --noEmit`：通过。
- `apps/web` `vitest run`：453 passed / 30 failed，与基线（stash 后同一命令）**逐项一致**；失败全部来自本机缺少 WASM 产物（`LOAD_FAILED`），由 CI 覆盖，不宣称本地通过。
- `npm run test:native`：本机无法编译（沙箱命令黑名单拦截 `reg.exe`，`VsDevCmd` 初始化失败 → 缺 `crtdbg.h`）；新增原生用例 `V4MarketHeat.GenreHeatMappingIsExplicitAndHeatRefreshesWeekly` 由 CI `native-tests` 校验。
- 未运行 520 周模拟；权重为 `[M7_TEMP]` 候选值，不作为市场平衡证据。

## 5. 仍待处理

- fantasy / sports 缺固定开局样例，仅由生成器与内容目录覆盖；是否补开局企划属内容决策。
- 权重是候选值，M7 统一标定时按受众数据调整。
- 热度只影响作品交付后的渠道收入因子，本轮未改变其消费点与量级口径。
