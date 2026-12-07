# 贡献指南

> **当前协作基线：2026-12-01。** 玩法规则以 [docs/decisions/DECISION_LOG.md](docs/decisions/DECISION_LOG.md) 为准；目标领域结构和状态所有权以 [docs/canon/DOMAIN_ARCHITECTURE.md](docs/canon/DOMAIN_ARCHITECTURE.md) 为准；V4 状态、命令和存档契约以 [docs/canon/M0_CONTRACT_FREEZE.md](docs/canon/M0_CONTRACT_FREEZE.md) 为准。全仓库文档入口见 [docs/README.md](docs/README.md)。

本项目采用异步协作、模块自治和 PR 集成。未冻结的模块内细节不应一律上交阻塞；具体默认权限与冲突处理遵循 [ADR-0004](docs/decisions/ADR-0004-agent-decision-authority-and-local-blocking.md) 和 [ADR-0005](docs/decisions/ADR-0005-document-conflict-resolution.md)。以下约定不表示 GitHub 已配置分支保护或自动评审。

## 开始之前

首次参与开发，建议按以下顺序阅读：

1. [项目文档地图](docs/README.md)：文档权威关系与当前入口。
2. [当前进度](docs/status/PROGRESS.md) 和 [开发路线](docs/plans/DEVELOPMENT_ROADMAP.md)：已完成、进行中和仍缺失的内容。
3. [核心决策登记册](docs/decisions/DECISION_LOG.md)：已确认的玩法规则。
4. [领域架构](docs/canon/DOMAIN_ARCHITECTURE.md) 与 [M0 契约](docs/canon/M0_CONTRACT_FREEZE.md)：领域所有权、状态、命令和回执。
5. 与任务直接相关的模块文档、Fixture、源码和测试。

注意：`docs/archive/legacy/ARCHITECTURE.md` 是旧 V2 工程架构；`docs/archive/legacy/DATA_MODEL.md` 与 `docs/archive/legacy/API.md` 是 V3 历史契约。不要把它们当作当前 V4 结构或接口的依据。当前字段解释见 `docs/canon/DATA_DICTIONARY_V4.md`，制作结构见 `docs/canon/BLUEPRINT_SPEC.md`。具体实现状态以当前 main 源码和测试为准。

## Issue 与任务范围

1. 开始前先搜索已有 Issue/PR，避免重复立项。缺陷、功能提案和开发任务分别使用 `.github/ISSUE_TEMPLATE/` 中的模板。
2. 每个任务指定一名主要负责人，说明目标、交付物、明确不包含的范围、相关文件、依赖和可验证的验收标准。
3. 任务可以拆成多个可独立验收的切片；依赖不明时先用小接口、Fixture、契约测试或 Draft PR 推进，不要求无关模块整体等待。
4. 模块负责人可以在不违反已确认决策、不破坏主框架和跨模块契约的前提下自主设计实现细节。低风险、可逆的局部假设应在 PR 中说明；实质性规则或契约冲突才升级裁决。
5. 实时负责人、任务状态和交付状态以 GitHub Issues/PR 为准。`docs/TEAM_PLAN.md` 是旧阶段分工快照，不代表当前认领关系。

建议文件边界：

| 工作方向 | 主要目录 | 需要协调的共享内容 |
|---|---|---|
| 前端 | `apps/web/src/` | V4 类型、服务接口、存档格式、WASM 加载和场景职责 |
| 核心规则 | `packages/game-core/src/`、`include/`、`tests/` | C++ 状态契约、JSON 协议、Embind 导出和规则数值 |
| 集成/内容/验证 | `scripts/`、`docs/`、根配置 | schema、构建入口、测试夹具、文档权威和依赖锁文件 |

跨模块改动先在 Issue/PR 描述影响和协调结果。共享文件包括 V4 TypeScript 类型、C++/WASM 绑定、权威契约、`package.json`、`package-lock.json` 和 CMake 配置。

## 开放式增量开发与决策边界

首版范围是最低交付目标、工作优先级和资源边界，不是首版之外功能的禁止。成员可以提前实现候选能力；只要符合现行规则、兼容主框架、满足依赖并通过相应验收，默认接纳。不能以“未来功能”作为理由擅自改变冻结规则，也不能以“未冻结细节”作为理由停止全部工作。

- 可从现有规则直接推导的内容：按规则实现并补测试。
- 模块内部实现细节：由模块负责人自主决定，并在 PR 说明取舍。
- 低风险、可逆、不会改变玩家可见规则或经济结果的细节：采用最小临时假设，记录假设和替换成本。
- 涉及已确认玩法变更、跨模块契约语义、领域所有权、存档兼容、Finance/Archive 权威数据、失败原子边界或高影响经济基准：提交负责人裁决，并只暂停受影响的最小范围。

完整规则见 [开放式增量开发原则](docs/canon/OPEN_INCREMENTAL_DEVELOPMENT_POLICY.md)、[工程变更治理](docs/canon/ENGINEERING_CHANGE_GOVERNANCE.md) 和 ADR-0004/0005。

## 开发环境

根目录 `package.json` 要求 Node.js >=22.12、npm >=10。核心开发还需要 Python 3、CMake、Ninja、C++17 编译器和 Emscripten；固定 SDK 版本与安装方式见根目录 [README](README.md)。

安装依赖并启动前端：

```bash
npm ci
npm run build:wasm
npm run dev
```

使用 npm workspaces，不混用其他包管理器或添加第二套锁文件。只有确需修改依赖时才运行 `npm install`，并在 PR 解释原因、提交 package manifest 和 lockfile。

每名成员使用独立本地工作目录。修改 C++ 后重新构建 WASM；不要并发执行多个会写同一 `build/wasm`、`apps/web/dist` 或生成目录的构建任务。

## 分支与提交

使用 `main` + 短期任务分支，不建立未经团队约定的长期集成分支。每个分支对应一项可验收任务，默认从最新 `main` 创建：

```bash
git status
git switch main
git pull --ff-only
git switch -c feat/123-short-description
```

分支名建议采用 `<type>/<issue>-<description>`，例如 `feat/123-project-flow`、`fix/124-save-replay`、`docs/125-documentation-index`。没有 Issue 时可省略编号，但须在 PR 说明。

提交前检查 `git status` 和 `git diff`，只暂存本任务文件。不要用强制 reset、clean 或覆盖式推送丢弃其他工作；冲突时保留双方有效内容，无法判断时先协调文件负责人。

提交信息采用 `<type>(<scope>): <说明>`，例如 `feat(core): validate weekly staff ownership` 或 `docs: clarify V4 contract references`。

| type | 用途 |
|---|---|
| `feat` | 新功能 |
| `fix` | 缺陷修复 |
| `docs` | 文档 |
| `test` | 测试 |
| `refactor` | 不改变对外行为的重构 |
| `chore` | 工具、依赖或构建维护 |

通过 PR 合入 main，不直接向 main 推送团队功能，不强制覆盖他人提交。一个提交尽量只承担一个清晰目的；功能任务不夹带无关的大规模重构。

## 架构与实现约束

- React/TypeScript 负责界面、输入、状态呈现和调用服务，不复制 C++ 经营公式。
- C++/V4 runtime 是规则执行核心；前端只在核心成功后提交对应状态，不使用假结果模拟正式业务成功。
- 随机性使用可复现的 seed/坐标协议；相同输入和 seed 应得到稳定结果。变更随机协议必须提供固定 seed 回归。
- JSON、命令、回执、错误码或存档结构发生变化时，同步更新 M0 契约、V4 数据字典、TypeScript、C++、测试和相关说明。
- 正式规则写入 DECISION_LOG 对应 DEC 条目；流程、治理和契约级决定按 ADR 流程记录。研究与审查报告只写证据、推论和建议。
- 存档结构变化须说明版本、兼容或拒绝策略；不得静默将旧存档解释为新结构。
- 优先扩展既有领域模块，不为局部功能擅自引入后端、远程数据库、多人系统或与当前任务无关的依赖。

## 玩家可见文案与前端源码扫描

### 玩家可见文案：屏蔽开发黑话，保留行业语言

- 面板标题、按钮、教程、提示、错误反馈、状态说明，以及 `aria-label`、`title`、`placeholder` 等辅助文本，都按玩家可见文案处理。
- **不要把“专业词”误判成“实现术语”。** “外包”“产能”“监督”“原画”“演出”“摄影”“制作周期”“工作量”“交付”“委员会”等动画制作或经营语境中的正常行业词可以直接使用，不得因为它们是专业词就统一替换成生硬的口语表达。首次出现或用于轻松引导时，应结合当前情境解释含义。
- 应避免的是玩家无需理解的开发者内部分类、代码结构和工程实现词。例如“核心”（如“核心员工/核心团队”，应按实际含义写“正式员工/正式团队”）、“契约”“原子”“WASM”“JSON”“枚举”“状态机”等。涉及“归档”时，区分玩家体验与内部操作：玩家侧优先写“收入作品档案”“查看已完成作品”等自然表达。
- 当前 `PrototypeApp.test.tsx` 的集中文案检查使用明确的实现黑话规则：`核心|归档|Archive|placeholder|WASM|C++|契约|原子|Mock|v4|advance_week|投影|pixel|teaser`；**“外包”和“产能”不在禁用列表中**。不要擅自把它们重新加入禁用列表。若调整扫描规则，必须保持“屏蔽开发者黑话，不屏蔽行业语言”的分类原则，并同步测试与本文档。
- **区分两种失败原因：** `tutorial.ts` 等扫描名单中的组件/逻辑文件禁止在代码位置直接写中文，和中文里是否含有“外包”无关；玩家文案应放在 `copy/wording.ts`、`copy/labels.ts` 等集中词条文件，再由组件引用。集中词条文件的术语检查才按上面的实现黑话列表判断。因此，在 `tutorial.ts` 里直接写“不可外包的活”会因文件位置的中文硬编码规则失败，不代表“外包”这个行业词被禁用。
- 文案集中维护在 `apps/web/src/copy/wording.ts` 及该目录的集中词条文件中；组件和业务逻辑引用词条，不在 JSX 或业务逻辑文件里散落硬编码的玩家文案。规则回执中的内部词语应在显示边界转换为玩家能理解的说法；不要对正常行业词做全局替换。
- 新增或修改玩家文案后，提交前必须运行相关单测/文案检查并处理真正的实现术语命中；不得通过删除扫描目标、缩小扫描范围或放宽规则来规避检查。

### 前端源码中的中文与注释

- 被仓库硬编码中文扫描名单覆盖的组件、Hook 和逻辑源码文件，非注释代码区域不得直接出现中文，包括字符串字面量、模板字符串和其他硬编码文本。玩家可见中文应放在集中词条文件中。
- 扫描名单中的文件如需中文注释，优先使用逐行的 `//` 注释，或单行完整的 `/* ... */` 注释。
- 避免在这些文件中使用中文多行块注释：当前扫描器按行识别注释，块注释续行如果没有被识别为注释，仍可能触发硬编码中文检查。不要只凭语法上属于注释就假定扫描器一定会豁免。
- 提交前运行对应的硬编码中文扫描；若命中来自注释，先按扫描器识别方式改写注释，不要直接移除扫描规则或把整个文件排除。

## 验证要求

根据改动选择验证。未运行或不适用的项目必须明确注明，不能填成通过。

| 改动范围 | 对应检查 |
|---|---|
| 前端逻辑、状态或存档 | `npm run typecheck`、`npm run test:unit`；必要时 `npm run build:web` |
| C++ 规则或核心状态 | `npm run test:native`、`npm run test:v4` |
| WASM 导出或跨语言协议 | `npm run test:wasm`、`npm run test:v4`，并核对前端类型和服务 |
| 前端与真实 V4 交互 | `npm run test:browser:v4`；若修改 WP10 原型，再运行 `npm run test:browser:prototype` |
| 完整生产构建或发布产物 | `npm run build`、`npm run verify:dist` |
| 蓝图/事件/市场/招聘内容 | 运行对应的 `validate:*` 与 `test:*` 脚本 |
| 纯文档 | `npm run check:docs` |

根目录 `npm test` 会运行前端单测、WASM 测试和原生测试；浏览器测试需单独执行。命令以根目录 `package.json` 中实际定义为准。涉及用户流程时，除自动化测试外还应实际操作受影响页面和失败路径。

规则变更应增加固定 seed、边界输入和失败原子性测试。截图和日志需注明版本、环境和测试路径；本地构建不等于线上发布成功，局部测试通过不等于里程碑验收完成。

## Pull Request 与合并

使用 [.github/pull_request_template.md](.github/pull_request_template.md)，关联 Issue，说明目的、范围、接口/存档影响、测试结果和剩余风险。完整满足 Issue 验收时才使用 `Closes #编号`；部分交付使用 `Refs #编号`。

- Draft PR 用于未完成工作；不得隐藏失败检查或把计划中的测试写成通过。
- 至少请求一位其他成员评审；共享契约、规则数值、构建/部署和高影响领域边界变更需按 Issue/ADR 约定升级确认。
- 评审关注范围、规则一致性、确定性、错误处理、存档兼容、测试证据和文档同步。
- 只有满足适用验收标准并完成必要评审后才合并；代码合并不自动等于产品负责人验收或整个里程碑完成。

## 安全与生成文件

不得提交 token、密码、`.env*`、真实用户数据或未经脱敏的存档。不要提交 `.tools/`、`node_modules/`、`build/`、`dist/` 等本地产物。WASM 加载器与二进制由构建脚本生成，不手工编辑产物。

素材新增和再分发前核对 [素材目录](docs/reference/assets/ASSET_CATALOG.md)、[像素素材许可记录](apps/web/public/assets/pixel/LICENSES/) 和原始授权文本。文件已经进入仓库不代表它一定允许公开再分发。
