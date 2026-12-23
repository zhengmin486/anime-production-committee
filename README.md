# 动画制作委员会

**ANIME PRODUCTION COMMITTEE** · 动画制作公司经营模拟游戏

《动画制作委员会》是一款以动画制作公司为经营对象的轻量模拟游戏。玩家从小型工作室起步，寻找企划、选择承制或制作委员会合作模式、组织员工与供应商、推进作品制作，并通过作品交付、商业表现、团队成长和公司声望进入长期经营循环。

当前目标玩法采用 **520 周（10 年）周制经营**：公司可以并行制作多部作品；单部作品由项目级公共制作和单集六阶段组成；工作项按依赖和最低交付门槛推进。玩家通过人员分配、制作计划、外包签约、事件处理和“推进下一周”作出经营决策。正式规则以 [核心决策登记册](docs/decisions/DECISION_LOG.md) 为准。

> **当前主线基线：2026-12-01。** M0、M1、M2、M2.5 已完成并验收；M3 已合入主线并形成出口证据，但 Issue #7/#52 仍待负责人正式验收；M4、M5 继续推进；M6 默认入口已切换到 V4 Workbench，但完整阶段验收未结束；M7 已恢复长期经营与数值平衡验证。详见 [当前进度](docs/status/PROGRESS.md)。

## 文档入口

首次了解项目，建议按以下顺序阅读：

1. [项目文档地图](docs/README.md)：全仓库文档分类、权威关系、历史材料和维护规则。
2. [游戏愿景](docs/canon/GAME_VISION.md)：产品定位、设计支柱和复杂度边界。
3. [核心决策登记册](docs/decisions/DECISION_LOG.md)：正式玩法规则。
4. [领域架构](docs/canon/DOMAIN_ARCHITECTURE.md)：目标领域结构和数据所有权。
5. [M0 契约冻结](docs/canon/M0_CONTRACT_FREEZE.md) 与 [V4 数据字典](docs/canon/DATA_DICTIONARY_V4.md)：状态、命令和字段契约。
6. [开发路线](docs/plans/DEVELOPMENT_ROADMAP.md) 与 [当前进度](docs/status/PROGRESS.md)：阶段目标、实现和验收状态。

## 当前开发状态

| 里程碑 | 当前状态 |
|---|---|
| M0 契约 | 已完成 |
| M1 runtime 基础 | 已完成并验收 |
| M2 单项目全链路 | 已完成并验收 |
| M2.5 财务失败路径 | 已完成并验收 |
| M3 多项目经营 | 主线实现已合入并有本地出口证据；Issue #7/#52 待负责人正式验收 |
| M4 商业与产业关系 | 进行中 |
| M5 成长、声望、系列与终局 | 进行中，仍有系统和数值缺口 |
| M6 V4 前端全链路 | 默认入口已切换；完整阶段验收仍在进行 |
| M7 经营平衡与体验 | 已恢复推进，尚未完成全局平衡验收 |

以上是日期化状态快照，不替代最新 main、GitHub Issues/PR 和实际测试结果。代码合并不自动等于阶段验收；未运行的测试不得写成通过。

## 仓库结构

```text
apps/web/                 React + TypeScript 前端与 V4 Workbench
packages/game-core/       C++ 核心规则、V4 runtime、WASM 绑定和测试
scripts/                  构建、校验、审计、模拟和自动化验证脚本
docs/                     产品、决策、架构、契约、进度、研究和归档资料
.github/                  Issue / PR 模板与 CI 工作流
```

## 本地开发

项目使用 npm workspaces、React/TypeScript、C++17 和 Emscripten。完整环境要求、固定 SDK 版本、分支与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)；脚本用途见 [scripts/README.md](scripts/README.md)。

在完成工具链配置后，从仓库根目录执行：

```bash
npm install
npm run build:wasm
npm run dev
```

常用质量检查入口包括：

```bash
npm run typecheck
npm run test:unit
npm run test:native
npm run test:v4
npm run audit:v4
npm run check:docs
npm run build
```

这些命令是验证入口，不表示每次改动都已执行或必然需要全部执行。具体脚本定义以根目录 package.json 和 [scripts/README.md](scripts/README.md) 为准；提交验收结论时必须写明实际运行范围。

云存档 / 赛季模板 / 回放榜服务在 [services/cloud/README.md](services/cloud/README.md)：本地可用 `.\mvnw.cmd spring-boot:run -Dspring-boot.run.profiles=local` 以 H2 + 内存排行榜启动，`npm run dev` 会把 `/api` 代理到 `http://127.0.0.1:8080`；设置菜单的「云端与赛季」可直接联调。

## 当前实现与历史入口

- 默认页面进入 V4 Workbench；`?view=v4` 显式进入 V4，`?view=v3` 进入隔离的旧 V3 页面，`?view=prototype` 进入 WP10 展示原型。
- V3 的按天推进、单项目、五阶段以及旧数据/API 契约仅用于历史迁移和对照。不要将 [旧 DATA_MODEL](docs/archive/legacy/DATA_MODEL.md)、[旧 API](docs/archive/legacy/API.md) 或 [旧工程架构](docs/archive/legacy/ARCHITECTURE.md) 当作当前 V4 契约。
- 当前规则看 DECISION_LOG，架构和状态/命令契约看 DOMAIN_ARCHITECTURE 与 M0，实际行为看 main 源码和测试，阶段状态看 PROGRESS。
- 素材许可记录随素材保存。新增或再分发素材前，先核对 [素材目录](docs/reference/assets/ASSET_CATALOG.md) 和素材包原始许可，不要仅凭文件已存在于仓库就推定可公开再分发。
