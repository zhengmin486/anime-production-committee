# services/cloud JVM 运行观察与诊断记录（2026-12-27）

对应议题：#376 `[云服务][JVM] services/cloud GC 日志、内存与线程栈实操排查记录`

## 1. 环境与目标

- 服务：`services/cloud`，Spring Boot 3.5.16 / Java 17（Temurin `17.0.20.1`）
- 运行 profile：`local`（H2 内存库 + 内存排行榜实现；未连接 PostgreSQL/Redis）
- 本机环境：Windows + PowerShell，Node `v24.21.0`（负载脚本只使用内置 `fetch`）
- 诊断工具：JDK 自带 `jps`、`jstat`、`jstack`、`jmap`、`jcmd`
- 说明：当前执行环境没有 Docker 命令，因此本次为真实 JVM 进程的本机运行观察；PostgreSQL/Redis/Docker 环境的相同采样仍需要在具备 Docker 的机器上补做（见第 8 节）。

目标：

1. 以明确的堆大小和 GC 日志参数启动服务；
2. 对云存档读写与排行榜提交/查询施加可复现并发负载；
3. 采集 `jps`、`jstat`、`jstack`、`jmap -histo`、GC 日志与堆信息；
4. 判断是否存在频繁 GC、异常大对象、线程阻塞/死锁或明显内存增长。

## 2. 启动参数

Java 17 默认使用 G1 GC。本次启动参数：

```bash
-Xms256m -Xmx256m -Xlog:gc*:file=/tmp/gc.log:time,uptime,level,tags
```

Windows 下 `file` 使用 `%TEMP%` 下的路径。完整启动命令（Windows PowerShell 示例）：

```powershell
java -Xms256m -Xmx256m "-Xlog:gc*:file=$env:TEMP\gc.log:time,uptime,level,tags" `
  -jar target/cloud-service.jar --spring.profiles.active=local --server.port=18080
```

已验证启动后：

- `GET /api/health` 返回 `UP`
- 启动日志显示模板种子导入：`season=season-2026, version=1, templates=96`
- 服务启动耗时约 `4.4s`

> 本次采集的完整日志与原始采样文件仅保存在本机临时目录，未提交到仓库；以下片段已脱敏。

## 3. 可复现负载

仓库新增负载脚本：[`scripts/jvm-load.mjs`](../scripts/jvm-load.mjs)。脚本包含三阶段：

- `warmup`：3s，4 并发；
- `steady`：15s，12 并发；
- `peak`：10s，24 并发。

每个 worker 同时循环执行：

- 云存档：`PUT /api/saves/{playerId}/main`（payload 约 4KB，`baseVersion` 逐次递增）→ `GET /api/saves/{playerId}/main` → `GET /api/saves/{playerId}?includePayload=false`；
- 排行榜：`POST /api/leaderboards/season-2026/{board}/scores`（合法参考回放，score=2812）→ `GET .../top?limit=50` → `GET .../rank/{playerId}`。

运行命令（PowerShell 通过环境变量传入参数；脚本也支持 bash 环境变量）：

```powershell
$env:BASE_URL = 'http://127.0.0.1:18080'
$env:RUN_ID = 'jvm376-20261227'
$env:WARMUP_MS = '3000'; $env:STEADY_MS = '15000'; $env:PEAK_MS = '10000'
$env:WARMUP_CONCURRENCY = '4'; $env:STEADY_CONCURRENCY = '12'; $env:PEAK_CONCURRENCY = '24'
$env:PAYLOAD_PADDING_BYTES = '4096'
$env:OUT_FILE = 'load-summary.json'
node scripts/jvm-load.mjs
```

实际结果：

| 阶段 | 并发 | 时长 | 请求数 | 错误 | 吞吐 (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| warmup | 4 | 3.01s | 7,179 | 0 | 2,387.43 | 2.73 | 5.79 | 12.47 | 198.44 |
| steady | 12 | 15.00s | 104,898 | 0 | 6,991.80 | 2.91 | 6.89 | 10.90 | 32.02 |
| peak | 24 | 10.01s | 81,207 | 0 | 8,114.21 | 5.35 | 10.94 | 13.52 | 21.48 |
| **合计** | - | ~28s | **193,284** | **0** | - | - | - | - | - |

所有请求状态码均为 `200`，无失败请求。注意：这是本机 H2 + 内存排行榜下的本机压测数据，不等价于生产 PostgreSQL/Redis 或线上网络容量。

## 4. 运行期诊断采样

### 4.1 `jps -l`

在服务运行期间确认目标进程（保留相关行，省略无关进程）：

```text
23928 target/cloud-service.jar
```

### 4.2 `jstat -gcutil <pid> 1000 12`

负载进行中每秒采样一次，共 12 次（`S0 S1 E O M CCS YGC YGCT FGC FGCT CGC CGCT GCT`）：

```text
  S0     S1     E      O      M     CCS    YGC     YGCT    FGC    FGCT     CGC    CGCT       GCT
  0.00  94.45  18.59  24.06  98.90  96.51     10     0.051     0     0.000     4     0.004     0.055
  0.00  92.41  61.54  24.06  98.94  96.51     11     0.054     0     0.000     4     0.004     0.057
  0.00  92.34  30.13  24.06  98.86  95.68     13     0.058     0     0.000     4     0.004     0.062
  0.00  95.27  87.82  24.06  98.84  95.68     14     0.060     0     0.000     4     0.004     0.064
  0.00  96.90  51.92  24.06  98.87  95.70     16     0.065     0     0.000     4     0.004     0.069
  0.00  96.60  88.46  24.06  98.79  95.70     18     0.068     0     0.000     4     0.004     0.072
  0.00  97.59  32.05  24.06  98.80  95.70     21     0.074     0     0.000     4     0.004     0.078
  0.00  83.75  61.54  24.98  98.82  95.70     23     0.077     0     0.000     4     0.004     0.081
  0.00  68.65   1.27  27.04  98.87  95.70     26     0.080     0     0.000     4     0.004     0.084
  0.00  92.66  33.33  27.11  98.87  95.70     28     0.082     0     0.000     4     0.004     0.086
  0.00  93.67  73.58  27.18  98.87  95.70     30     0.084     0     0.000     4     0.004     0.088
  0.00  76.47  24.05  27.35  98.87  95.70     33     0.087     0     0.000     4     0.004     0.091
```

观察：

- 老年代 `O` 稳定在 `24% → 27%`，没有持续攀升或老年代频繁回收；
- `FGC = 0`，`FGCT = 0.000s`；
- Eden `E` 在 `1% ~ 88%` 间波动，Young GC 持续正常工作；
- Metaspace `M` 约 `98.8%` 是因为 JVM 按需提交了约 55MB，并非泄漏性增长；`CCS` 约 `96%`，类空间稳定。

### 4.3 `jstack <pid>`（负载中）

负载期间共采样到 44 个线程：

```text
27 x TIMED_WAITING (parking)
12 x RUNNABLE
 2 x TIMED_WAITING (on object monitor)
 1 x TIMED_WAITING (sleeping)
 1 x WAITING (parking)
 1 x WAITING (on object monitor)
```

没有 `BLOCKED` 线程，`jstack` 未报告 Java-level deadlock。代表性 Tomcat 工作线程处于等待任务状态（线程池空转时正常行为）：

```text
"http-nio-18080-exec-1" #33 daemon prio=5 os_prio=0 cpu=2171.88ms elapsed=16.88s tid=0x... nid=0x8124 waiting on condition
   java.lang.Thread.State: TIMED_WAITING (parking)
        at jdk.internal.misc.Unsafe.park(java.base@17.0.20.1/Native Method)
        ...
        at org.apache.tomcat.util.threads.ThreadPoolExecutor.getTask(ThreadPoolExecutor.java:913)
        ...
```

Tomcat Poller 线程处于 `RUNNABLE`（`WEPoll.wait`），属于 NIO 事件循环正常状态：

```text
"http-nio-18080-Poller" #43 daemon prio=5 os_prio=0 cpu=3031.25ms elapsed=16.87s tid=0x... nid=0x6150 runnable
   java.lang.Thread.State: RUNNABLE
        at sun.nio.ch.WEPoll.wait(java.base@17.0.20.1/Native Method)
        at org.apache.tomcat.util.net.NioEndpoint$Poller.run(NioEndpoint.java:773)
```

结论：采样时刻没有发现线程阻塞、锁竞争或死锁；请求线程主要是在 Tomcat 任务队列上等待。

### 4.4 `jmap -histo <pid> | head -n 30`

负载中对象占用前 30（节选前 15）：

```text
 num     #instances         #bytes  class name (module)
-------------------------------------------------------
   1:        108182       11229224  [B (java.base@17.0.20.1)
   2:         16431        3199024  [I (java.base@17.0.20.1)
   3:         95899        2301576  java.lang.String (java.base@17.0.20.1)
   4:          6242        2076000  [C (java.base@17.0.20.1)
   5:         56440        1806080  java.util.concurrent.ConcurrentHashMap$Node (java.base@17.0.20.1)
   6:         33353        1593048  [Ljava.lang.Object; (java.base@17.0.20.1)
   7:         12318        1454640  java.lang.Class (java.base@17.0.20.1)
   8:         13009        1144792  java.lang.reflect.Method (java.base@17.0.20.1)
   9:         12080         970040  [Ljava.util.HashMap$Node; (java.base@17.0.20.1)
  10:         22036         881440  java.util.LinkedHashMap$Entry (java.base@17.0.20.1)
  11:         12938         724528  java.util.LinkedHashMap (java.base@17.0.20.1)
  12:         20949         670368  java.util.HashMap$Node (java.base@17.0.20.1)
  13:          1373         611088  [Ljava.util.concurrent.ConcurrentHashMap$Node; (java.base@17.0.20.1)
  14:         26484         423744  java.lang.Object (java.base@17.0.20.1)
  15:         15211         382792  [Ljava.lang.Class; (java.base@17.0.20.1)
```

观察：

- 最大占比是 `[B`（约 11.2MB）、`[I`（约 3.2MB）、`String`（约 2.3MB）、`[C`（约 2.1MB），符合 Web 请求解析/JSON 序列化与 H2 内存缓冲的正常特征；
- `ConcurrentHashMap$Node` 约 1.8MB，没有异常单类对象暴涨；
- H2 的 `[Lorg.h2.mvstore.MVMap;` 仅 1 个实例、约 262KB，未出现异常大对象；
- 未发现 Humongous 区域（GC 日志 `Humongous regions: 0->0`）。

### 4.5 `jcmd <pid> GC.heap_info`

负载中（约第 16s）：

```text
garbage-first heap   total 262144K, used 100497K
  region size 1024K, 73 young (74752K), 3 survivors (3072K)
 Metaspace       used 55177K, committed 55808K, reserved 1114112K
  class space    used 6860K, committed 7168K, reserved 1048576K
```

负载结束后：

```text
garbage-first heap   total 262144K, used 124517K
  region size 1024K, 94 young (96256K), 3 survivors (3072K)
 Metaspace       used 55195K, committed 55872K, reserved 1114112K
  class space    used 6860K, committed 7168K, reserved 1048576K
```

堆使用约 100MB ~ 124MB（256MB 上限内），Metaspace 约 55MB 且前后基本不变；没有 Full GC 或堆持续逼近上限的迹象。

> 注：`jmap`/`jcmd` 附加诊断时，应用日志中出现过一条 JVM attach 警告：
> `[error][attach] failure (109) writing result of operation inspectheap to pipe`。
> 这是诊断工具附加读取堆信息时管道写入的 JVM 层提示，命令仍返回了有效输出，服务无业务异常或请求错误。

## 5. GC 日志分析（G1）

采样期间 `gc.log` 共 1010 行，核心统计：

| 指标 | 结果 |
|---|---|
| Young GC 次数 | 63 |
| Full GC 次数 | 0 |
| Young GC 平均停顿 | 1.93ms |
| Young GC 最大停顿 | 9.01ms |
| Young GC 总停顿 | 121.57ms |
| Young GC 前最大堆占用 | 180MB（上限 256MB） |
| Young GC 后堆占用范围 | 2MB ~ 30MB |
| 并发标记周期 | 2 次完成（GC(3) 6.5ms、GC(6) 12.6ms） |
| Remark / Cleanup 最大停顿 | 1.957ms / 0.144ms |
| Humongous 区域 | 0 |
| Metaspace | 约 55,194K，稳定 |

代表性 GC 日志：

```text
GC(0) Pause Young (Normal) (G1 Evacuation Pause) 23M->2M(256M) 2.826ms
GC(4) Pause Young (Normal) (G1 Evacuation Pause) 155M->15M(256M) 6.147ms
GC(60) Pause Young (Normal) (G1 Evacuation Pause) 180M->30M(256M) 1.130ms
GC(63) Pause Young (Normal) (G1 Evacuation Pause) 180M->30M(256M) 1.092ms
GC(64) Pause Young (Normal) (G1 Evacuation Pause) 180M->30M(256M) 1.101ms
```

结论：在 256MB 堆、持续 193,284 次请求下，G1 仅发生 Young GC，停顿在毫秒级，单次最大约 9ms；没有 Full GC、没有 Humongous 分配、老年代稳定在约 24%~30%，未发现内存泄漏或频繁 Full GC 问题。

## 6. 结论与建议

1. **健康度结论**：`services/cloud` 在本次本机负载下堆内存与线程状态健康；193,284 次混合请求 0 错误，稳态 p99 约 10.9ms，峰值 p99 约 13.5ms；无 Full GC、无 BLOCKED 线程、无死锁。
2. **参数建议**：保持 `-Xms` 与 `-Xmx` 一致（本次 `256m`），减少运行期扩容；Java 17 默认 G1 已表现稳定。容器部署时需为 Metaspace（约 55MB）、线程栈、Code Cache 与直接内存留出空间，建议容器内存上限不低于 512MiB（如 256MB 堆场景）。
3. **大对象/连接池**：`jmap -histo` 未见异常大对象；`jstack` 未见 Hikari/Tomcat 锁竞争；本次未发现需要修改业务逻辑或连接池参数的证据，因此不做业务代码改动。
4. **观察脚本**：`scripts/jvm-load.mjs` 可复现本轮混合负载；后续调整参数时建议用同一脚本做前后对比。
5. **Docker 默认参数**：已在 `Dockerfile` 中提供 `JAVA_TOOL_OPTIONS` 默认值（`-Xms256m -Xmx256m -Xlog:gc*:file=/tmp/gc.log:time,uptime,level,tags`），需要覆盖时通过环境变量 `JAVA_TOOL_OPTIONS` 注入即可。

## 7. 高频排查路径（备忘）

若后续出现 CPU 飙高或请求卡顿，可按以下路径定位具体线程：

1. Linux：`top -Hp <pid>` 找出高 CPU 的线程 ID（十进制 `tid`）；
2. 转十六进制：`printf '%x\n' <tid>`；
3. 在 `jstack <pid>` 中按 `nid=0x<hex>` 搜索，例如本次采样中 `http-nio-18080-exec-1` 的 `nid=0x8124`；
4. 结合该线程栈判断是业务代码、GC、Tomcat NIO、Hikari 连接等待还是锁竞争；
5. Windows 无 `top -Hp` 时，可用 `jcmd <pid> Thread.print` / `jstack <pid>`，配合 Process Explorer 查看线程 CPU 与十六进制 TID。

## 8. 未覆盖边界

- 本次环境无 Docker/PostgreSQL/Redis 服务，因此采样基于 `local` profile（H2 + 内存排行榜）。生产 profile 下 JDBC 连接池、Redis 客户端（Lettuce）与 Redis 服务端交互会增加线程与堆开销，建议在具备 Docker 的环境用 `docker compose up --build` 后按同样方法复采一轮并对比。
- 负载为本机回环压测，不代表公网或生产数据库/Redis 容量结论。
- 本次未对服务做长时间（小时级）浸泡测试；当前结论覆盖约 34s 进程运行与 28s 持续负载观察窗口。
