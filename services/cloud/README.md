# 动画制作委员会 · 云端服务层（services/cloud）

独立的 Spring Boot 3 云端服务，提供三块能力：

1. **多端云存档同步**：`(playerId, slot)` 唯一键 + 版本号乐观锁，冲突返回 HTTP 409 并同时给出服务端与客户端摘要，由前端选择“本地覆盖”或“使用云端”。
2. **赛季/市场模板热更新**：模板包按赛季版本化管理，启动时从仓库 `content/templates` 幂等导入种子；管理端可校验并原子发布新 active 版本；前端通过 ETag / `since` 增量拉取，无需重编译前端。
3. **排行榜 + 回放指纹校验**：Redis ZSet 排行榜（Top N、个人排名、同玩家保留最高分），提交成绩必须携带 seed、操作序列（或压缩操作日志）、客户端结果哈希与声称分数；服务端使用与仓库一致的坐标随机与规范化 JSON 哈希重算，校验失败返回 422。

> C++ 核心与既有玩法未改动；主前端（`apps/web/src/prototype`）已通过 `services/cloudApi.ts` 接入云存档、模板包与最小回放榜，入口在设置菜单的「云端与赛季」。

---

## 1. 技术栈与目录

- Java 17（兼容 21）
- Spring Boot 3.5.x（Web / Validation / Actuator / JDBC / Data Redis）
- PostgreSQL 兼容 schema（`src/main/resources/schema.sql`），测试使用 H2 PostgreSQL 模式
- Redis ZSet（`StringRedisTemplate` + Lua 脚本保证同玩家只保留最高分）
- Maven 3.9+（仓库自带 Maven Wrapper：`./mvnw`，Windows 为 `.\mvnw.cmd`；下文 `mvn` 均可替换为对应 wrapper 命令）

```text
services/cloud/
├─ pom.xml
├─ Dockerfile
├─ docker-compose.yml
├─ .env.example
├─ README.md
└─ src/
   ├─ main/java/com/animecommittee/cloud/
   │  ├─ save/          # 云存档：Controller / Service / Repository / PayloadValidator
   │  ├─ template/      # 模板：Controller / Service / Repository / Validator / Seeder
   │  ├─ leaderboard/   # 排行榜：Controller / Service / Repository / replay 回放校验
   │  ├─ common/        # 统一错误信封、CanonicalJson、哈希、参数校验、请求体大小过滤
   │  ├─ config/        # 环境变量绑定、CORS、Jackson 约束
   │  └─ health/        # /api/health
   ├─ main/resources/
   │  ├─ application.yml
   │  ├─ application-local.yml
   │  └─ schema.sql
   └─ test/             # 单元测试 + MockMvc 集成测试
```

---

## 2. 配置（全部走环境变量）

主配置见 `src/main/resources/application.yml`，不包含真实密钥。

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `SERVER_PORT` | `8080` | 服务端口 |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/anime_cloud` | PostgreSQL JDBC URL |
| `SPRING_DATASOURCE_USERNAME` | `anime` | 数据库用户 |
| `SPRING_DATASOURCE_PASSWORD` | 空 | 数据库密码（生产必须通过环境注入） |
| `SPRING_DATASOURCE_DRIVER_CLASS_NAME` | `org.postgresql.Driver` | JDBC 驱动 |
| `SPRING_DATA_REDIS_HOST` | `localhost` | Redis 主机 |
| `SPRING_DATA_REDIS_PORT` | `6379` | Redis 端口 |
| `SPRING_DATA_REDIS_PASSWORD` | 空 | Redis 密码（可选） |
| `SPRING_DATA_REDIS_TIMEOUT` | `2s` | Redis 超时 |
| `SAVE_MAX_PAYLOAD_BYTES` | `2097152` | 单份存档规范化 JSON 大小上限（2 MB） |
| `HTTP_MAX_REQUEST_BYTES` | `4194304` | 单次 HTTP 请求体上限（4 MB） |
| `TEMPLATE_SEED_ENABLED` | `true` | 启动时是否导入仓库模板种子 |
| `TEMPLATE_SEED_DIR` | 自动查找 | 模板种子目录；本地自动尝试 `../../content/templates` 等，Docker 中为 `/app/content/templates` |
| `TEMPLATE_DEFAULT_SEASON` | `season-2026` | 种子模板导入的默认赛季 |
| `TEMPLATE_MAX_BUNDLE_BYTES` | `10485760` | 单次模板包大小上限（10 MB） |
| `LEADERBOARD_STORE` | `redis` | `redis`（生产）或 `memory`（本地/测试） |
| `LEADERBOARD_KEY_PREFIX` | `apc:leaderboard` | Redis key 前缀：`{prefix}:{season}:{board}` |
| `LEADERBOARD_MAX_TOP` | `1000` | Top N 接口允许的最大 limit |
| `LEADERBOARD_MAX_OPERATION_LOG_BYTES` | `262144` | 操作序列/压缩日志大小上限 |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173` | 逗号分隔的允许来源 |
| `ACTUATOR_HEALTH_DETAILS` | `never` | Actuator health 详情级别 |
| `ACTUATOR_REDIS_HEALTH_ENABLED` | `true` | 是否启用 Redis health indicator |

Docker Compose 额外读取：`POSTGRES_DB`、`POSTGRES_USER`、`POSTGRES_PASSWORD`、`POSTGRES_PORT`、`REDIS_PORT`、`CLOUD_PORT`。`POSTGRES_PASSWORD` 为必填（compose 使用 `${POSTGRES_PASSWORD:?...}`，没有 `.env` 会直接报错）。

---

## 3. 启动方式

### 3.1 Docker Compose（PostgreSQL + Redis + 服务）

```bash
cd services/cloud
cp .env.example .env
# 编辑 .env，至少修改 POSTGRES_PASSWORD
docker compose up --build
```

启动后：

- 服务：`http://localhost:8080`
- 健康检查：`GET http://localhost:8080/api/health`、`GET http://localhost:8080/actuator/health`

### 3.2 本地快速启动（H2 + 内存排行榜，不需要外部依赖）

`application-local.yml` 使用 H2 内存库与内存排行榜实现，适合离线演示：

```bash
cd services/cloud
mvn spring-boot:run -Dspring-boot.run.profiles=local
```

或：

```bash
SPRING_PROFILES_ACTIVE=local mvn spring-boot:run
```

### 3.3 本地连接真实 PostgreSQL + Redis

```bash
cd services/cloud
export SPRING_DATASOURCE_URL='jdbc:postgresql://localhost:5432/anime_cloud'
export SPRING_DATASOURCE_USERNAME='anime'
export SPRING_DATASOURCE_PASSWORD='your-password'
export SPRING_DATA_REDIS_HOST='localhost'
export LEADERBOARD_STORE='redis'
mvn spring-boot:run
```

启动时 Spring 会自动执行幂等的 `schema.sql`，然后由 `TemplateSeeder` 从 `content/templates` 导入模板种子。

### 3.4 打包运行

```bash
cd services/cloud
mvn -DskipTests package
java -jar target/cloud-service.jar
```

---

## 4. 模板种子导入说明

仓库 `content/templates` 的实际内容（以文件为准）：

| 文件 | 类型 | 数量 |
|---|---|---:|
| `project_templates.json` | `project`（市场/企划模板） | 48 |
| `event_templates.json` | `event` | 32 |
| `resume_templates.json` | `resume` | 24 |
| **合计** | | **104** |

> 需求中提到“42 套”，但仓库当前 `content/templates/project_templates.json` 实际为 48 套，加上事件/简历模板共 104 套。本服务以仓库实际内容为准，全部导入；`project` 类型即市场/企划模板，当前 48 套。

导入规则：

- 启动时读取 `TEMPLATE_SEED_DIR`（未配置则按 `../../content/templates`、`../content/templates`、`content/templates` 查找）。
- 以 `TEMPLATE_DEFAULT_SEASON`（默认 `season-2026`）为赛季，将三个文件合并为一个模板包。
- 若该赛季已有 active 版本则跳过（幂等，不覆盖管理端已发布内容）。
- 种子数据通过正常校验与发布流程写入 `draft` 再原子切换为 `active`。

---

## 5. 接口清单

所有错误统一 JSON 信封：

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "可读说明",
    "details": {}
  }
}
```

冲突响应会把 `server` / `client` 直接放在 `error` 下（见 5.1）。

### 5.1 云存档

| 方法 | 路径 | 说明 |
|---|---|---|
| `PUT`（也支持 `POST`） | `/api/saves/{playerId}/{slot}` | 上传同步；必须带 `baseVersion` |
| `GET` | `/api/saves/{playerId}/{slot}` | 拉取单档（含 payload） |
| `GET` | `/api/saves/{playerId}?includePayload=false` | 列出玩家存档（默认只返回摘要；`includePayload=true` 时含 payload） |
| `DELETE` | `/api/saves/{playerId}/{slot}?baseVersion=...` | 删除存档；可选 `baseVersion` 做乐观锁校验 |
| `GET` | `/api/health` | 服务健康检查 |
| `GET` | `/actuator/health` | Actuator 健康检查 |

存档请求体：

```json
{
  "baseVersion": 0,
  "deviceId": "device-a",
  "payload": {
    "version": 4,
    "seed": 42,
    "company": { "week": 0 }
  }
}
```

`payload` 接受两种 V4 形状：

- 完整 V4 存档信封：`{ "version": 4, "savedAt": "...", "rules_version": "v4", "state": { ... } }`
- 原始 V4 状态：`{ "version": 4, "seed": ..., "company": { "week": ... }, ... }`

校验规则：

- 必须是 JSON 对象、大小不超过 `SAVE_MAX_PAYLOAD_BYTES`。
- 禁止包含派生字段：`risk`、`preview`、`company_overview`、`week_receipt`、`target_effective`（递归检查）。
- 仅支持 `version: 4`，旧版本返回 422 `SAVE_VERSION_UNSUPPORTED`。
- `seed` 必须是 `0..4294967295`，`company.week` 必须是非负整数。
- 存档摘要 `payloadSha256` 为**规范化 JSON**（对象键排序、无空白、禁止浮点）的 SHA-256。

创建 / 更新示例：

```bash
# 创建：baseVersion=0
curl -X PUT http://localhost:8080/api/saves/player-1/main \
  -H 'Content-Type: application/json' \
  -d '{"baseVersion":0,"deviceId":"device-a","payload":{"version":4,"seed":42,"company":{"week":0}}}'

# 基于版本 1 更新
curl -X PUT http://localhost:8080/api/saves/player-1/main \
  -H 'Content-Type: application/json' \
  -d '{"baseVersion":1,"deviceId":"device-b","payload":{"version":4,"seed":42,"company":{"week":1}}}'
```

版本冲突（HTTP 409）响应示例：

```json
{
  "error": {
    "code": "SAVE_VERSION_CONFLICT",
    "message": "存档版本冲突：服务器当前版本 2，客户端基于版本 1；请选择以本地覆盖（携带服务器最新 version 重试）或使用云端存档",
    "playerId": "player-1",
    "slot": "main",
    "server": {
      "id": "b2f1...",
      "version": 2,
      "updatedAt": "2026-12-23T00:00:00Z",
      "payloadSha256": "server-sha256",
      "payloadBytes": 123,
      "deviceId": "device-b"
    },
    "client": {
      "baseVersion": 1,
      "version": 1,
      "payloadSha256": "client-sha256",
      "payloadBytes": 120,
      "deviceId": "device-c"
    }
  }
}
```

前端处理：

- **以本地覆盖**：使用 `error.server.version` 作为新的 `baseVersion` 重新 `PUT`（服务端会 `version + 1`）。
- **使用云端**：调用 `GET /api/saves/{playerId}/{slot}` 拉取服务端存档。
- 服务端不会静默覆盖；条件更新 SQL 为 `UPDATE ... WHERE player_id=? AND slot=? AND version=?`。

### 5.2 赛季/市场模板

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/templates/active?season=season-2026` | 获取当前 active 模板包；支持 `If-None-Match` 与 `since`，未变化返回 304 |
| `POST` | `/api/templates/{season}/validate` | 仅完整校验模板包，不写库 |
| `POST` | `/api/templates/{season}/publish` | 校验后原子发布新 active 版本 |
| `GET` | `/api/templates/{season}/versions` | 查看该赛季版本列表（active / draft） |
| `GET` | `/api/templates/{season}/versions/{version}` | 查看指定版本模板包 |

模板响应字段：

- 包级：`seasonId`、`version`、`etag`、`status`、`templateCount`、`updatedAt`、`templates`
- 每个模板：`seasonId`、`templateId`、`type`、`version`、`etag`、`status`、`updatedAt`、`payload`

`GET /api/templates/active` 示例：

```bash
curl -i 'http://localhost:8080/api/templates/active?season=season-2026'
# 响应头包含 ETag: "sha256-..."

# 条件请求：未变化返回 304
curl -i 'http://localhost:8080/api/templates/active?season=season-2026' \
  -H 'If-None-Match: "sha256-aa08c25568e86eb0a60f0b2a4ec4d0850673369ed85eab219c71b4d6d4f7e5d6"'

# 按版本增量拉取：since 等于当前版本返回 304；since 小于当前版本返回完整 active 包
curl -i 'http://localhost:8080/api/templates/active?season=season-2026&since=1'
```

发布请求体：

```json
{
  "expectedVersion": 1,
  "templates": [
    {
      "templateId": "pt_tv_small_a",
      "type": "project",
      "payload": {
        "template_id": "pt_tv_small_a",
        "matrix_cell": "tv_small",
        "scale": "tv",
        "tier": "small",
        "episode_count": 12,
        "baseline": { "total_work": 1000 },
        "source_pool": ["manga"],
        "genre_pool": ["action"]
      }
    }
  ]
}
```

```bash
# 先校验（不写库）
curl -X POST http://localhost:8080/api/templates/season-2026/validate \
  -H 'Content-Type: application/json' -d @bundle.json

# 原子发布
curl -X POST http://localhost:8080/api/templates/season-2026/publish \
  -H 'Content-Type: application/json' -d @bundle.json
```

原子发布行为：

1. 完整校验：JSON 结构、模板数量/大小、`templateId` 唯一性、按类型的必填字段（`project` 需要 `matrix_cell/scale/tier/baseline/episode_count/source_pool/genre_pool`；`event` 需要 `name_template/category/options_template/trigger`；`resume` 需要 `profession/ability_ranges`）、`payload.template_id` 与 `templateId` 一致性。
2. 校验失败不写库，线上 active 版本不变。
3. 校验通过后在单个事务内：写入新版本 `draft` → 旧 active 降为 `draft` → 新版本切换为 `active` → 更新赛季 active 指针。
4. `expectedVersion` 不匹配返回 409 `TEMPLATE_VERSION_CONFLICT`。

### 5.3 排行榜

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/api/leaderboards/{season}/{board}/scores` | 提交成绩（先回放校验，通过才 ZADD） |
| `GET` | `/api/leaderboards/{season}/{board}/top?limit=100` | Top N（默认 100，最大 1000） |
| `GET` | `/api/leaderboards/{season}/{board}/rank/{playerId}` | 个人排名与最高分 |

提交请求体：

```json
{
  "playerId": "player-a",
  "seed": 42,
  "operations": [
    {"op":"advance_week","week":1,"action":"produce"},
    {"op":"advance_week","week":2,"action":"train"},
    {"op":"advance_week","week":3,"action":"produce"},
    {"op":"advance_week","week":4,"action":"market"},
    {"op":"advance_week","week":5,"action":"produce"},
    {"op":"advance_week","week":6,"action":"rest"},
    {"op":"advance_week","week":7,"action":"produce"},
    {"op":"advance_week","week":8,"action":"train"},
    {"op":"advance_week","week":9,"action":"market"},
    {"op":"advance_week","week":10,"action":"produce"},
    {"op":"advance_week","week":11,"action":"rest"},
    {"op":"advance_week","week":12,"action":"produce"}
  ],
  "clientResultHash": "64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b",
  "claimedScore": 2812,
  "protocol": "apc-minimal-replay-v1",
  "rulesVersion": "v4-minimal-1"
}
```

也可以用 `operationLog` 代替 `operations`：

- `operationLog` 是 `Base64(GZIP(UTF-8 JSON 数组))`。
- `operations` 与 `operationLog` 必须且只能提供一个。

```bash
curl -X POST http://localhost:8080/api/leaderboards/season-2026/weekly/scores \
  -H 'Content-Type: application/json' -d @score.json

curl 'http://localhost:8080/api/leaderboards/season-2026/weekly/top?limit=10'
curl 'http://localhost:8080/api/leaderboards/season-2026/weekly/rank/player-a'
```

#### 最小回放校验协议 `apc-minimal-replay-v1`

完整 V4 规则核心目前在仓库中是 C++/WASM，本 Java 服务不直接复刻整套 TS/C++ 规则。为了保证“绝不只信任客户端分数”，这里定义可离线验证的最小协议，并复用仓库相同的底层随机与哈希原语：

- **随机原语**：与 `packages/game-core/src/v4/kernel.cpp` / `scripts/lib/coordinate-random.mjs` 完全一致的 `hashText`（FNV-1a 32 位）和 `draw(seed, week, stream, purpose, index)`（splitmix64）。
- **操作序列**：恰好 12 周，每周一个 `advance_week` 操作，`action ∈ {produce, train, market, rest}`；`week` 若提供必须与顺序一致。
- **确定性重算**：服务端用 seed 坐标随机（production / market / event 流）从动作序列重算 `score`、`quality`、`fans`。
- **结果哈希**：对最终状态做规范化 JSON（对象键排序、无空白、禁止浮点）后计算 SHA-256（小写 hex）。最终状态字段：

```json
{
  "protocol": "apc-minimal-replay-v1",
  "rules_version": "v4-minimal-1",
  "seed": 42,
  "week": 12,
  "score": 2812,
  "quality": 36,
  "fans": 24,
  "actions": ["produce", "train", "produce", "market", "produce", "rest",
              "produce", "train", "market", "produce", "rest", "produce"]
}
```

- 校验顺序：先校验操作序列结构，再重算；先比较 `clientResultHash`，再比较 `claimedScore`。
- 校验通过后才写入 Redis ZSet；同一玩家只有更高分才会更新（Lua 脚本原子判断 + `ZADD`）。
- 失败返回 HTTP 422，错误码包括：
  - `INVALID_OPERATION_LOG`
  - `INVALID_SEED`
  - `REPLAY_HASH_MISMATCH`（`details.serverResultHash`）
  - `REPLAY_SCORE_MISMATCH`（`details.claimedScore` / `details.recomputedScore`）
  - `UNSUPPORTED_REPLAY_PROTOCOL`
  - `UNSUPPORTED_RULES_VERSION`
  - `OPERATION_LOG_TOO_LARGE`
- 成功但分数不高于个人历史最高分时返回 200，`verified=true`、`accepted=false`、`bestScore` 保持最高分。

> 后续接入真实 V4 回放时，可在 `leaderboard/replay/ReplayVerifier` 同一入口替换为调用 WASM/native 回放核心，协议与接口保持不变。

---

## 6. 前端接入

主前端入口是 `apps/web` 的周制经营界面（`PrototypeApp`）。设置菜单新增「云端与赛季」面板，相关代码：

- `apps/web/src/services/cloudApi.ts`：保存 / 模板 / 排行榜 HTTP 客户端、玩家 ID 与云存档版本元数据。
- `apps/web/src/services/cloudReplay.ts`：与服务端 `apc-minimal-replay-v1` 位级一致的 TS 回放（FNV-1a、splitmix64、规范化 JSON、同步 SHA-256）。
- `apps/web/src/prototype/useV4Game.ts`：本机存档成功后异步推送云端；409 只进入冲突态，由玩家选择。
- `apps/web/src/prototype/useCloudTemplates.ts`：ETag 拉取 + localStorage 缓存，离线/304 沿用缓存。
- `apps/web/src/prototype/CloudPanel.tsx`：玩家 ID、云存档状态与冲突二选一、模板包状态、回放榜提交。

### 6.1 本地联调

```powershell
# 终端 1：云服务用 H2 + 内存排行榜，不需要 PostgreSQL / Redis
cd services/cloud
.\mvnw.cmd spring-boot:run -Dspring-boot.run.profiles=local

# 终端 2：前端 dev server；/api 默认代理到 http://127.0.0.1:8080
cd E:\anime-production-committee
npm run dev
```

Vite 代理目标可用 `VITE_CLOUD_PROXY_TARGET` 修改。独立部署前端且不同源时：

```powershell
$env:VITE_CLOUD_API_BASE='http://127.0.0.1:8080'
# 服务端同时把前端来源加入白名单
$env:CORS_ALLOWED_ORIGINS='http://localhost:5173,https://your-frontend.example'
```

可选环境变量：`VITE_CLOUD_SEASON`（默认 `season-2026`）、`VITE_CLOUD_BOARD`（默认 `weekly`）。

### 6.2 交互约定

- **玩家 ID**：首次生成 `player-xxxxxxxx` 并写入 localStorage；面板可改成同一 ID 供多台设备共享云存档与排名。
- **云存档**：仍以本机 IndexedDB 为主档；保存本机成功后异步 `PUT /api/saves/{playerId}/main`，`baseVersion` 取本机记录的云端版本。
  409 `SAVE_VERSION_CONFLICT` 时出现冲突卡片，只有点击「本机覆盖云端」（携带服务端 version 重试）或「采用云端存档」（拉取、校验并覆盖本机）才会继续。
- **模板热更新**：启动与网络恢复时向 `/api/templates/active?season=...` 发 `If-None-Match`；304 保留缓存，200 覆盖缓存并展示项目 / 事件 / 简历模板数量，无需重新构建前端。
- **回放榜**：使用当前局 `seed` 与 12 周预设动作在浏览器本地算分和指纹，提交 `seed / operations / clientResultHash / claimedScore`；服务端重算一致才写入榜单，422 直接显示原因。
- 模板包当前只做运行时下发、缓存与展示，尚未接入 C++ 规则内核生成目录；完整 V4 回放同样仍是后续项。

### 6.3 前端验证

```powershell
cd E:\anime-production-committee
npm run typecheck
npm run test --workspace @anime/web -- src/services/cloudReplay.test.ts src/services/cloudApi.test.ts src/prototype/CloudPanel.test.tsx
npm run build:web
```

`cloudReplay.test.ts` 用 seed 42 参考向量核对 TS 回放与服务端 Java 结果（2812 / `64ea...`）完全一致。

---

## 7. 测试

```bash
cd services/cloud
mvn test
```

默认测试使用 H2（`MODE=PostgreSQL`）+ 内存排行榜实现，不依赖外部 PostgreSQL/Redis，可离线运行（首次需下载 Maven 依赖）。

测试覆盖：

- `DeterministicRandomTest`：仓库已知向量（`hashText`、`draw`、`drawBelow`）。
- `CanonicalJsonTest`：键排序、字符串转义、拒绝浮点、SHA-256 已知向量。
- `ReplayVerifierTest`：参考向量（seed 42 → score 2812 / hash `64ea...`）、篡改分数/哈希/seed/操作序列、压缩日志往返。
- `SavePayloadValidatorTest`：V4 原始状态/信封、派生字段、旧版本、大小上限。
- `TemplateValidatorTest`：类型推断、必填字段、重复 ID、大小上限、etag 稳定性。
- `RedisLeaderboardRepositoryTest`：Mockito 验证 Lua 提交脚本、ZREVRANGE/ZREVRANK/ZCARD 读取与 key 命名。
- `SaveApiIntegrationTest`：MockMvc 完整创建 → 更新 → 409 冲突 → 携带服务器版本重试 → 列表/拉取/删除。
- `TemplateApiIntegrationTest`：种子 104 套导入与幂等、ETag/If-None-Match/`since` 304、发布新版本、旧版本保留、非法发布不污染线上、版本冲突 409。
- `LeaderboardApiIntegrationTest`：提交、最高分保留、Top N、个人排名、422 篡改场景、压缩操作日志。
- `HealthAndErrorIntegrationTest`：`/api/health`、`/actuator/health`、统一错误信封、CORS 预检。

本次实际运行结果（Maven 3.9.9 + Java 17）：

```text
Tests run: 38, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

---

## 8. 已知边界与后续项

- **完整 V4 回放未移植**：当前是 `apc-minimal-replay-v1` 最小回放协议 + Java 校验器；底层 `draw/hashText/canonical JSON` 已与仓库对齐，参考向量已用仓库 Node 实现交叉核对。完整 V4 命令回放需要接入 C++/WASM 核心。
- **Redis 实时集成测试**：当前环境以 Mockito 单测验证 Redis 仓储调用，并以内存实现跑通完整 MockMvc 集成测试；生产路径已实现 Redis Lua `ZADD`/ZREVRANGE/ZREVRANK/ZCARD，部署时设置 `LEADERBOARD_STORE=redis` 连接真实 Redis 验证。
- **模板数量**：仓库实际 `project_templates.json` 为 48 套（非 42），已连同 32 套事件模板、24 套简历模板共 104 套全部导入。
- **鉴权**：模板发布、存档删除等管理接口当前未加身份认证，生产部署应置于网关/鉴权层之后。
- **数据库迁移**：当前使用幂等 `schema.sql`（`CREATE TABLE IF NOT EXISTS`），未引入 Flyway/Liquibase；后续如需要版本化迁移可替换。

---

## 9. JVM 运行观察与诊断

议题 #376 的实操记录见 [`docs/JVM_OBSERVATION_2026-12-27.md`](docs/JVM_OBSERVATION_2026-12-27.md)。

本地开启 GC 日志与明确堆参数（Java 17，默认 G1）：

```bash
java -Xms256m -Xmx256m \
  -Xlog:gc*:file=/tmp/gc.log:time,uptime,level,tags \
  -jar target/cloud-service.jar --spring.profiles.active=local --server.port=18080
# Windows PowerShell 可将路径换成 "$env:TEMP\gc.log"
```

可复现混合负载脚本（云存档读写 + 排行榜提交/查询，仅依赖 Node 内置 `fetch`）：

```bash
BASE_URL=http://127.0.0.1:18080 \
RUN_ID=jvm376-20261227 \
WARMUP_MS=3000 STEADY_MS=15000 PEAK_MS=10000 \
WARMUP_CONCURRENCY=4 STEADY_CONCURRENCY=12 PEAK_CONCURRENCY=24 \
PAYLOAD_PADDING_BYTES=4096 OUT_FILE=load-summary.json \
node scripts/jvm-load.mjs
```

Docker 镜像与 Compose 默认注入 `JAVA_TOOL_OPTIONS="-Xms256m -Xmx256m -Xlog:gc*:file=/tmp/gc.log:time,uptime,level,tags"`，可通过环境变量覆盖。诊断采样命令：

```bash
jps -l
jstat -gcutil <pid> 1000 10
jstack <pid> > jstack.txt
jmap -histo <pid> | head -n 30
jcmd <pid> GC.heap_info
```

本次本机观察结论：193,284 次混合请求 0 错误；63 次 Young GC、0 次 Full GC（平均 1.93ms、最大 9.01ms）；老年代稳定在约 24%~30%；`jstack` 无 BLOCKED/死锁；`jmap -histo` 无异常大对象。详细命令输出与边界说明见上述诊断文档。
