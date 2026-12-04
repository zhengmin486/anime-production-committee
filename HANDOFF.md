# 交接：原型 UI 全屏化 + 像素外壳

> 写于 2026-12-04 02:38。**接手会话先读这一份**，不需要回看上一个会话的聊天记录。
> 涉及入口：默认地址就是游戏标题页（`http://127.0.0.1:5173/`），点「开始经营」进办公室；`?view=v4` 只留给内测工作台。旧 V3 界面已删除。

---

## 0. 一句话状态

主屏已从「页面里居中一个 1024:704 画框 + 页头/交易条/页脚」改成「**场景铺满整个视口 + 像素外壳**」；
本周小结入口移进助理；顶栏左侧是**玩家自命名的工作室名牌**（助理引导起名）。
**2026-12-04 02:50 三次改判：场景位改为空白平涂底板**——办公室底图与人物停止渲染（素材与 `OfficeCast` 代码保留不删），因为场景后面要整体重制。
**2026-12-04 四次改判（C8）：主题色不再用深色**——外壳全浅色 + 键帽控件，
葱绿做交互与选中、天蓝退成格纸刻度、琥珀仍是唯一高饱和（钱与推进）；顶栏按「有框＋投影＝可点」重做，
名牌去框；改名能力收回，只允许开局命名，组织称谓抽成 `shell.orgForm` 一处。详见美术评审报告 §11.2/§11.3。
**2026-12-04 五次改判（C9）：不要天然纸色**——C8 的「麻色地面 + 米黄纸面 + 暖墨」画桌感退役，
换成**天蓝家族的冷色办公底**（地面 `#C6D8E2`／白文件纸卡片／冷墨 `#16222B`），色彩分工与可点性语法不变。
同时定下**题材口径：动画公司模拟，不是作画职员模拟**——场景与素材走制作公司办公室（会议桌、进度看板、合同、工位电脑），
不要光桌／赛璐璐描线台／作画工位。
代码**全部未提交**，分支 `feat/m5-staff-growth`。`tsc -b` 干净；风格审计（`.tmp/style-audit.mjs`）
描边/圆角/缓动/对比度四类残留均为 0，调色板 28 值。
**2026-12-04 六次改判（C10）：把前端 UI 做完，只有场景与员工留纯色块**——lucide 矢量图标全部退出在用视图，
改 8×8 像素字形（`PixelIcons.tsx` 8 → 15 个）；员工立绘/名册/周报三处改 `.staff-block` 纯色块；
场景位改 `.scene-plate.is-pending` 纯色块 + 内框 + 「场景素材待重制」记号；作品工作区补开局空态与「去接企划」直达；
进度条填充从"硬写葱绿"改回跟随 tone（天蓝／软灰蓝／朱红），状态词去掉调色板外的紫（`#6b4f8a`）。
调色板 29 值，原型单测 **40/40**。详见重制方案 §17 C10 与本文 §2d。
**本轮 dev server 已在 5173 跑起来**（`?view=prototype`），5199 仍未起。
**2026-12-04 C11（验证期发现的口径错配，非新风格）：前端能力键统一到核心的七维**——
`Ability` / `ABILITIES` / `V4Ability` 还停在 2026-12-02 `6f3550b`（员工七维能力系统迁移，DEC-STAFF-011）之前的六维，
于是员工档案里 作画/统筹/后期 三行读成空值（`NaN` 进 `progress`）、原画与摄影等四维根本不显示、工作项能力标签全是 `—`。
本地 `apps/web/public/wasm/v4.wasm` 是 12-01 的旧产物，也一直在给浏览器喂六维数据；已用 `node scripts/build-v4.mjs web` 重建。
详见 §2e。
**2026-12-04 C12（UI 批次收口）：演出与入场归壳语法**——查出「本周」视图点推进一周整段演出不播（绕开了挂 `show.play` 的处理器）、
C4 用 `animation: none` 把入场全杀了而 C10 以为自己在保留编排（两层口径打脸，线上其实是卡片瞬间出现）、
场记板还带 44px 模糊投影与回弹贝塞尔、飘字朱红在现金格上只有 4.34:1。
定死一条口径：**「瞬时」只用于状态切换，层叠出现必须有入场，但只准淡入 + 步进，不准位移与回弹**。
详见 §2f。全量 `vitest run` **395/395**、`tsc -b` 干净、audit 四类残留 0（步进动效单列成"允许"）。
**2026-12-04 C13（第八批）：素材前先能玩**——仓库仅有的两张半身立绘过管线（连通区抠底 → 构图留边 → 吸附职业调色板 → 1px 描边，不覆盖原图），
按 Casting 表生成 9 个 64×64 四帧待机占位小人，外观按 staff id 稳定散列分配（小人与立绘同源），
场景位从空白板换成按「人占高 120 画布 px」铺的临时纯色块办公室（背板 + 遮挡层，零新 HEX，调色板仍 29 值）。详见 §2g。
**2026-12-04 C14（第九批）：旧界面整体废弃，游戏只从标题页进入**——`App.tsx` 及 V3 页面/store/service/types/fixtures 全部 `git rm`，
`main.tsx` 默认渲染 `PrototypeApp`（`?view=v4` 才进工作台）；`PrototypeApp` 未点「开始经营」前先渲染 `StartScreen`（读档置灰并写明原因）。
CLI 浏览器契约测试只剩原型一套，按当前四工作区重写为 7 条。详见 §2h。全量 `vitest run` **148/148**（删 V3 测试后）、原型 40/40、`node --test scripts/browser.test.mjs` **7/7**、`tsc -b` 干净。
**2026-12-04 C15→C17（第十批）：真实前端接入**——界面此前只读不写的地方全部补上：本机存档/读档（`saveGameV4` 早就有，界面没接）、开局随机种子、下周开销改用 `preview_week` 真值（原来的运营成本 30,000 是编的，真值 200,000）、临时借调/外派/整话打包/场地扩建四个指令入口。三笔提交 `b5e1d74`、`b58d878`、`e8c37dfa`，详见 §2i。原型 **47/47**、浏览器 **7/7**。

---

## 1. 怎么跑 / 怎么验

| 事 | 命令 |
|---|---|
| 开发服务器 | **本轮起 5173 已通**（`http://127.0.0.1:5173/`，默认就是标题页），脚本默认打这个端点。若重启：`cd apps/web && node ../../node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort`（本机 `npx vite` 会异常，必须用这个路径） |
| 类型 | `cd apps/web && ../../node_modules/.bin/tsc -b --pretty false` |
| 测试 | `cd apps/web && ../../node_modules/.bin/vitest run`（原型两个文件：`vitest run src/prototype`，当前 40/40；删 V3 后全量 148/148） |
| 浏览器契约 | `npm run build` 后 `node --test scripts/browser.test.mjs`（7 条：标题页入口 / 四工作区 / 接片推进 / 菜单置灰 / WASM 失败恢复 / 375 与 1024 无溢出）。CI 见 `.github/workflows/asset-browser.yml` |
| 截图 | `node .tmp/final-shots.mjs`（1440 主屏/命名/助理/本周/375），`node .tmp/shot-c2.mjs`（1440/1920/1024/375 + 盒子测量） |
| C12 用过的 | `node .tmp/probe-slate.mjs`（推进一周时采样场记板在 t60/t200/t320/t1000 的样式与板条角度，`--reduced` 走减少动效分支）、`node .tmp/probe-delta.mjs`（量飘字的前景色与背后实际底色——瞬时元素 style-audit 抓不到） |
| C13 素材管线 | `python scripts/art/pixel_pipeline.py portrait <in.png> <out.png> <role>`（立绘改造，role 必填：`producer`／`art`／…）、`python scripts/art/pixel_pipeline.py probe <in.png>`（只读量尺寸/色数/alpha/包围盒）、`python scripts/art/cast_generate.py`（重生成 9 个占位小人图集 + manifest） |
| C13 场景验证 | `node .tmp/shot-c13.mjs`（三档截图 + 小人盒/底板盒/背景图/溢出）、`node .tmp/probe-c13c.mjs`（frame／plate／office-cast 三层几何对照）、`node .tmp/probe-identity.mjs`（打印每个工位落到哪条 cast 条目）、`node .tmp/shot-portrait.mjs`（找到有立绘的人并截立绘块） |
| C10 用过的 | `node .tmp/shot-c11.mjs`（三档 × 12 视图 + 助理 + 菜单，带导航态断言）、`node .tmp/probe-play.mjs`（接企划后截作品视图）、`node .tmp/probe-longrun.mjs`（连推数周，截结算/事件卡）、`node .tmp/stitch.mjs <前缀> <列数>`（把 `.tmp` 里同前缀截图拼成一张联系表） |
| C11 用过的 | `node .tmp/shot-abilities.mjs`（三档 × 员工档案七维成长格，打印每格读数与条色）、`node .tmp/probe-dash.mjs`（扫全部视图找未映射成中文的 `—` 标签）、`node .tmp/probe-keys.mjs`（读 IndexedDB 存档看核心实际键）、重建本地核心：`EMSDK=<repo>/.tools/emsdk EMXX=<repo>/.tools/emsdk/upstream/emscripten/em++.bat node scripts/build-v4.mjs web` |

截图用的是 `playwright-core` + 本机 Chrome（`C:/Program Files/Google/Chrome/Application/chrome.exe`），无头模式。

---

## 2. 这一轮改了什么（文件级）

| 文件 | 改动 |
|---|---|
| `apps/web/src/prototype/PrototypeApp.tsx` | 删页面页头/`.transaction-bar`/页脚；桌面 `100dvh` 铺满；顶栏改 flex 四段（名牌 / 现金声望 / 导航 / 周次）；时间弹层只留「进入下一周」；接 `studioName`；给 Assistant / AssistantPage 传新 props |
| `apps/web/src/prototype/Assistant.tsx` | 新增 `named` / `onName`；未命名时首条引导是「给工作室起个名字」（输入框 + 就叫这个 + 以后再说）；其余引导抽成统一按钮 |
| `apps/web/src/prototype/AssistantPage.tsx` | 顶部新增「本周小结」行（`W{周}` + headline + 本周现金变化 → 打开本周卡片）；底部新增「工作室」改名区 |
| `apps/web/src/prototype/studioName.ts`（新） | `localStorage['apc-studio-name']` 读写；12 字上限；压缩空白；读失败回落 `null` |
| `apps/web/src/prototype/prototype.css` | 末尾 C2 段（全屏 + 像素外壳）+ C2b 细部（卡片头栅格、方块关闭键、分区虚线、面板竖纹）+ 手机贴边、名牌限宽、底板下移 12px |
| `apps/web/src/copy/wording.ts` | 新增 `shell.assistant.name.*`、`shell.assistant.page.week*/studio*`、`shell.topbar.brandAria` |
| `apps/web/src/prototype/PrototypeApp.test.tsx` | `renderApp` 的等待目标从 h1「新动画工作室」改成 `findByLabelText('工作室名字')` |
| 文档 | `anime-production-committee-美术评审报告-开罗UI布局.md` 新增 **§11**（权威口径）；`anime-production-committee-原型UI重制方案.md` 新增 **§17**（登记 C2 覆盖 v14 的页头/交易条写法） |

### 2b. C3 场景空白（2026-12-04 02:50 追加，未提交）

| 文件 | 改动 |
|---|---|
| `apps/web/src/prototype/AssetScenes.tsx` | `OfficeScene` 不再渲染 `LargePixelOffice.png` 与 `<OfficeCast>`，只留一个空的 `.scene-plate`；`AssetScene` 摘掉 `staff` 形参（`noUnusedParameters` 会红） |
| `apps/web/src/prototype/PrototypeApp.tsx` | `<AssetScene>` 调用去掉 `staff={data.staff}` |
| `apps/web/src/prototype/prototype.css` | 末尾 **C3 段**：`.asset-scene.scene-office` 铺 `--px-base`，`.scene-office::after` 暗角关掉 |

### 2c. C4 → C9 整套风格收口（2026-12-04 追加，未提交）

| 文件 | 改动 |
|---|---|
| `apps/web/src/prototype/prototype.css` | 末尾追加 **C4（token 按角色命名）→ C5（全风格收口）→ C6（墨线归一）→ C7（选中态与纸面台阶归一）→ C8（全浅色主题 + 可点性语法）→ C9（冷色办公底）** 六层。换主题只动 C4/C8/C9 三段 token，不再全文找颜色 |
| 同上 | **坑**：本仓预置 `*, ::before, ::after { border: 0 solid }`，`border-style` 恒为 solid ⇒ 只写 `border-width` 会凭空长出四边墨框（曾把全站 h3 变成空格子）。改描边必须 width 与 style 一起写 |
| 同上 | C8 把 `rgb(8 16 24 / α)` 冷墨透明度整体换成 `rgb(31 26 18 / α)`（31 处），深色外壳的白 alpha 悬停、黑色硬投影、白抖动随之翻成浅色；**C9 再把 `rgb(31 26 18 / α)` 整体换成冷墨 `rgb(22 34 43 / α)`（39 处）** |
| 同上 | **C9 层**：`.prototype-shell` token 重指为天蓝家族（`--px-base #C6D8E2`、`--px-panel #DCE9F0`、`--px-paper #EAF3F8`、`--px-paper-hi #FFFFFF`、`--px-quiet #A8BDC9`、`--px-dim #4E6472`、`--px-ink #16222B`）；画板 `.scene-plate` 改冷白底 `#E7F1F7` + 天蓝网格；现金格 `color-mix(--px-accent-2 20%, --px-surface)` 保住琥珀焦点 |
| `apps/web/src/copy/wording.ts` | 新增 `shell.orgForm`（组织称谓唯一出处）；`topbar.brandAria`、`assistant.page.studioTitle`、`assistant.name.title/aria` 改 `{org}` 占位；删 `studioSave/studioSaved`；`assistant.name.body` 改口「只在开工时起一次」 |
| `apps/web/src/prototype/AssistantPage.tsx` | 删改名表单与 `onName`/`draft`/`STUDIO_NAME_MAX`，「工作室」区改只读铭牌 `.assistant-name-static` |
| `apps/web/src/prototype/Assistant.tsx`、`PrototypeApp.tsx` | 三处文案过 `fmt(..., { org: shell.orgForm })`；`AssistantPage` 不再接 `onName` |
| `.tmp/style-audit.mjs` | 修 `toRGB`：`color-mix()` 在 Chrome 里回 `color(srgb 0-1 …)`，原脚本按 0-255 读会把浅底当黑底（假红灯 62 处） |
| `.tmp/shot-c5.mjs` | 点击后 `mouse.move(4, 4)` 把指针移开，否则 `:hover` 混进静帧（曾误判「选中态没生效」） |
| `apps/web/src/prototype/PrototypeApp.test.tsx` | 底图 src 断言改成「画框内没有办公室图」；两条用例名去掉「人物」措辞 |
| `apps/web/src/prototype/PixelIcons.tsx` | `menu` 字形从「滑杆」改「三条杠」——滑杆读作设置/折叠，玩家会以为助理旁边那个是能收起来的抽屉把手（对应用户「助理边上为什么是折叠栏」） |
| 保留未删 | `OfficeCast.tsx`、`sceneLayout.ts` 工位表、`public/assets/pixel/office/**`、CSS 里所有 `.scene-backdrop` / `.office-cast` 规则——空白期没有对应元素所以不生效 |
| 文档 | 评审报告新增 **§11.5**（场景空白口径），§11.4 前两条标注为暂时失效；§11.2 已随 C9 重写为冷色办公底调色表 + 题材口径 |

---

### 2d. C10 前端做完，场景与员工留纯色块（2026-12-04 追加，未提交）

| 文件 | 改动 |
|---|---|
| `apps/web/src/prototype/PixelIcons.tsx` | 字形 8 → 15：新增 `next / money / star / person / flag / doc / note / check`。`money` 首版"方框里一个圈"在 16px 读成相框，换两枚叠放硬币；`star` 首版糊成块，换粗五角星 |
| `apps/web/src/prototype/PrototypeApp.tsx` | HUD 四个键帽 + 助理键挂图标；抽屉关闭钮从 `×` 字符改 `close` 字形；**补作品工作区开局空态** `.proto-empty`（占位块 + 文案 + 琥珀「去接企划」→ `openBusiness()`），原来 `&& project &&` 会把整块内容短路成空白 |
| `apps/web/src/prototype/WeeklyOperations.tsx` | `lucide` 的 `FileText / Flag` 换 `doc / flag` 字形；`staffLines` 为空时不再渲染空 `<ul>`（截出来是一条 624×0 的无样式缝）；员工变动行加 `.staff-block` 占位 |
| `apps/web/src/prototype/WorkDetail.tsx`、`AssistantPage.tsx`、`StaffProfile.tsx` | `ArrowLeft` / `×` 换像素字形；`StaffProfile` 删 `BUSTS` 半身像表，立绘位改 `.staff-block` 纯色块（`role="img"` 与 aria-label 保留，`/陈原画的立绘/` 断言仍绿） |
| `apps/web/src/prototype/CompanyOverview.tsx` | 名册行首加 `.staff-block staff-block-sm`；关系热度 `behind` 改 `neutral`（关系一般不是风险） |
| `apps/web/src/prototype/AssetScenes.tsx` | `OfficeScene` 占位块加 `is-pending`；`StudioScene / MeetingScene / MarketScene` 仍在但不可达（`PrototypeApp` 只渲染 `office`），所以线上不会出现旧素材 |
| `apps/web/src/prototype/prototype.css` | 末尾追加 **C10** 九段：键帽图标栅格、`.staff-block`、`.scene-plate.is-pending`、`.proto-empty`、分隔线 1px 虚线 → 2px 软线（**必须按原方向分别写 `border-bottom` / `border-top`**，只写 width 会因预置 `border: 0 solid` 凭空长出对边线）、面包屑当前项与 `.link-button` 去框（`.text-button` 保留）、进度条填充改随 `currentColor` + 三档重挂、状态词去紫与风险点收回 token、toast 补壳像素 + 入场曲线改 `steps()` |
| `apps/web/src/copy/wording.ts` | `shell.stage.scenePending`「场景素材待重制」；空态沿用已有 `shell.studio.empty / emptyAction`，不新增硬编码中文 |
| 验证 | `tsc -b` 干净；`vitest run src/prototype` **40/40**；`.tmp/style-audit.mjs` 调色板 29 值、四类残留 0、点击区只剩面包屑当前项 34×32（非交互豁免）；1440/1024/375 × 12 视图 + 助理 + 菜单无横向溢出 |

### 2e. C11 能力口径对齐核心七维（2026-12-04 验证期发现，未提交）

不是新风格，是**前端数据类型落后于核心迁移**导致的数据错配。核心在 `6f3550b`（2026-12-02，DEC-STAFF-011 / M0 §14.20）
把员工能力从六维迁到七维：`planning / direction / original_art / animation / photography / sound / coordination`
（旧 `drawing→original_art`、`management→coordination`、`postproduction→` 拆成摄影与声音）。
`copy/labels.ts` 的 `abilityNames` 在这批未提交改动里已经换成七维中文（原画/摄影/声音/统筹），但 `prototype/model.ts` 的 `Ability` 没跟上，于是：

| 现象 | 根因 |
|---|---|
| 员工档案 作画/统筹/后期 三行数值空白、进度条空 | `staff.abilities[旧键]` 在新数据里是 `undefined`，`undefined * 10 = NaN` 直接进 `progress[value]`（React 也报 `Received NaN`） |
| 原画、摄影、声音、统筹四维根本不出现 | `ABILITIES` 仍列旧六维 |
| 单集六阶段里 Layout／原画 的工作项能力标签是 `—` | `pick(abilityNames, 'drawing')` 查不到新表 |
| 外包商按专长筛不出人 | `supplier.specialties.includes(item.ability)` 两边键系不同 |
| 浏览器里看到的还是六维数据 | `apps/web/public/wasm/v4.wasm` 是 12-01 的产物，早于迁移；单测走的是新数据，所以只有浏览器"看起来正常" |

| 文件 | 改动 |
|---|---|
| `apps/web/src/prototype/model.ts` | `Ability` 与 `ABILITIES` → 核心七维键 |
| `apps/web/src/prototype/v4Types.ts` | `V4Ability` → 同上（此前与核心实际输出不一致） |
| `apps/web/src/prototype/StaffProfile.tsx` | 能力值 `?? 0` 兜底；`Bar value` 从 `level * 10` 改 `level`——`Bar` 内部已按 `max=100` 归一，再乘 10 会让任何非零值都渲染成满条 |
| `apps/web/src/prototype/mockData.ts` | 样本能力键与 `ab()` 改七维（旧「后期」在样本里同值喂摄影与声音）；工作项 `ability` 按核心 `kItemAbilityBaseline` 对齐（`composite/op_ed→photography`、`dubbing/sound_mix/music→sound`、`delivery_master→coordination`） |
| `apps/web/public/wasm/v4.{wasm,mjs}` | 本地重建（构建产物，不入库）：`EMSDK`+`EMXX` 指向 `.tools/emsdk`，`node scripts/build-v4.mjs web` |
| 验证 | `tsc -b` 干净；`vitest run`（全量）**395/395**、`src/prototype` **40/40** 且 `Received NaN` 警告消失；`.tmp/shot-abilities.mjs` 三档 × 7 格读数正确（企划60/演出80/原画45/动画40/摄影40/声音40/统筹70）；`.tmp/probe-dash.mjs` 扫 12 视图 + 员工档案 + 企划详情，`—` 未映射标签 0 处；`.tmp/shot-c11.mjs` 三档无溢出 |

**坑（给下一轮）**：核心迁移之后**本地 wasm 必须重建**，否则浏览器喂的还是旧键，UI 侧看着"没坏"其实读的是不存在的能力。
重建只跑 `node scripts/build-v4.mjs web` 即可；**别跑 `npm run build:v4:web`**——
它的 `scripts/build-profession-map.mjs` 在当前 HEAD 就是红的（`docs/work_item_professions.json` 映射表包含蓝图不存在的工作项：`animation`），
那是 M5/职业映射那条线的活，不属 UI 批次。

### 2f. C12 演出与入场归壳语法（2026-12-04 第七批：UI 批次收口，未提交）

用户口径「不用给我看，先把 UI 批次的事做完」。这批没有新风格，全是**把已经定过的口径执行到底**——查出一处功能未接线、一处层间自相矛盾、四条 web 残留。

| 发现 | 根因 | 处理 |
|---|---|---|
| 从「本周」视图点推进一周，**整段演出不播**（没场记板、没滚轮、没飘字、没音效） | `WeeklyOperations` 自己 `execute(() => advanceWeekV4(state))`，绕开 `PrototypeApp` 里挂了 `show.play(880)` 的那条处理器；只有助理与 HUD 时间弹层会播 | 新增 `onAdvance` prop 走同一条处理器，三条入口反馈一致；`advanceWeekV4` import 随之删 |
| 抽屉／事件弹窗／内容逐条入场**线上全是瞬间出现** | C4 §4 用 `animation: none` 把入场全杀（shorthand 顺带把 857-858 的 stagger 延迟清零），而 C10 §9 又以为自己在"保留编排、只换曲线"——两层口径互相打脸 | 定回一条：**入场只做不透明度步进，不做位移**。新增 `proto-fade-in` + `steps(3/4)`、120–160ms，stagger 重挂 50/100ms；选择器必须带 `.prototype-shell` 前缀（0,2,0）才盖得住 C4 那批 0,1,0 |
| 场记板还是 web 时代的样子 | 93% 半透明底 + 44px 模糊投影 + 7px 圆角 + 回弹 `cubic-bezier(.18,.9,.28,1.18)` | 白卡 + 2px 墨框 + `6px 6px 0 var(--px-quiet)` 硬投影；落板改 `steps(4)` 两段式（冲过头 4px → 回正 → 停住），读成"啪"一下而不是弹跳 |
| 拍板条是一张静图 | 落板时板条不动 | `.week-slate-stick`：起始张开 14°，150ms 时 `steps(2)` 合上；`prefers-reduced-motion` 下必须回正，否则静图停在张开 |
| 飘字／滚轮／扫光／跳过提示仍走贝塞尔或 linear | C10 只统一了 drawer、backdrop、toast 三条 | 全换 `steps()`；忙碌扫光 `linear` → `steps(6)`（linear 渐变带读起来是网页进度条） |
| 四处调色板外 HEX | 场记板 SVG 内联 `#17242c`／`#f4f1e8`、板标签 `#8fa3a8`、进账飘字 `#2e7d4f` | 全收回 `--px-*`；飘字进账归琥珀族深档、亏损归朱红深档 |
| **飘字对比度不合格** | `#C2452C` 压在现金格琥珀浅底只有 **4.34:1**（10px/700 要 4.5），而 `style-audit` 抓不到——飘字只活 1.5s | `is-down` 落 `--px-danger-ink`（5.76:1）、`is-up` 用 `--px-accent-2-ink`（6.47:1）；新建 `.tmp/probe-delta.mjs` 专量瞬时元素 |
| 三条死规则 | `.transaction-bar.is-settled` + `@keyframes bar-settle`（元素 C2 就删了）、`.drawer-panel { transition }` + `.is-showing`（类不再挂）、`.sound-toggle` 三条（音效开关已进设置卡，用 `.menu-toggle`） | 删除；`prefers-reduced-motion` 块里的对应条目一起清；被 C12 覆盖的旧声明也从源码删掉，不留"靠 `!important` 压着"的脏 |
| 助理页四节读不出层级 | 分区标题 13px 与正文同级；空态提示顶 14px 上边距单独占一节，像还有内容没渲染 | 标题抬 `--px-t4`（15px）；空态收到 6px 并降 `--px-dim`。**卡片宽度不动**——现在场景是空白板，任何"大屏显小"的判断都是对着空底做的，等场景重制对着有内容的画面再定 |

| 文件 | 改动 |
|---|---|
| `apps/web/src/prototype/prototype.css` | 末尾 **C12** 六段 + 删四条死规则 + 清掉被覆盖的旧声明 |
| `apps/web/src/prototype/WeekShow.tsx` | SVG 内联色改 `var(--px-ink)`／`var(--px-paper-hi)`，去 `rx="3"`，条纹与斜块包进 `.week-slate-stick` |
| `apps/web/src/prototype/WeeklyOperations.tsx`、`PrototypeApp.tsx` | `onAdvance` prop 接通演出 |
| `.tmp/style-audit.mjs` | **判据升级**：原来「有任何 animation 就算残留」，恢复入场必然误报；改成「非 `steps()` 曲线才算残留」，并新增「允许：步进动效」清单 |
| 验证 | `tsc -b` 干净；`vitest run` 全量 **395/395**、原型 **40/40**；audit 四类残留 0、允许步进 5 类、调色板仍 29 值；`.tmp/probe-slate.mjs` 采样 t60 板在半空且板条张开 −14°、t200 落定合上、t1000 已退场，`--reduced` 下整段不播；`.tmp/probe-delta.mjs` 飘字 `rgb(168,51,25)` on 琥珀浅底；三档 × 12 视图无溢出 |

**口径定死**：像素壳里「瞬时」只用于状态切换（hover、按下、选中、开关），**层叠出现必须有入场**，否则 1440 上焦点变了没有任何指向；但入场只准淡入 + 步进，不准位移与回弹。

### 2g. C13 立绘管线、参数化占位小人与临时场景（2026-12-04 第八批，未提交）

用户给的顺序：**找出仓库已有半身立绘 → 进管线改造 → 根据立绘生成参数化占位小人 → 安排一个暂时的场景**。前提是按以后要替换来设计。

| 步骤 | 做了什么 | 关键数据 |
|---|---|---|
| 立绘清点 | 仓库里只有两张半身立绘：`bust-a-suit.png`、`bust-b-cardigan.png`，128×160 ✓ 尺寸合 §5.1，但 **colorType=2 没有 alpha**（米黄纸底不透明，占 40–49% 面积），且主体铺满整画布没有头顶边距 | 唯一色 16 ✓ |
| 管线改造 | 新脚本 [scripts/art/pixel_pipeline.py](scripts/art/pixel_pipeline.py)：四角种子**连通区抠底**（不按全局色值抠，免得把浅色外套挖穿）→ 按 §5.1 重排构图（头顶留 10%、下缘贴边、水平居中）→ **吸附到该职业的调色板**（吸不上的按面积依次加入，上限 16 色）→ 外轮廓补 1px `#221E24`。纯标准库，可复跑 | 成品 12 色、透明、包围盒 y15-159、最大色差 26／33 |
| 职业绑定 | 发长**不自动判**（深色西装的暗部和深色头发在 RGB 里本来就挨着，机器一判就全成长发）；改成命令行传职业，我看过图后绑：`bust-a-suit → producer`（短发男 + 领带）、`bust-b-cardigan → art`（双马尾长发女）。学到的调色板落到 `.tmp/out/cast-palette.json` | 输出 `portraits/processed/bust-*-<role>.png`，**不覆盖原图** |
| 占位小人 | [scripts/art/cast_generate.py](scripts/art/cast_generate.py) 按 §四 Casting 表（外套主/暗、发色、发长、领带）画 9 个角色：**64×64 画布、横向 4 帧待机、6fps、透明底、1px 描边**，人占高 60 画布 px；脚永远踩基线，上半身随 `BREATH=[0,-1,-1,0]` 呼吸 1px。产出 `public/assets/pixel/cast/placeholder/staff_<role>_<hairLen>_stand.png` × 9 + `manifest.json` | 长发与短发剪影差异明显，符合「发长 > 外套色 > 发色」 |
| 清单接线 | 新增 [castManifest.ts](apps/web/src/prototype/castManifest.ts)：`CAST_CANVAS 64 / CAST_FRAMES 4 / CAST_FPS 6`，外观按 **staff id 的稳定散列**分配——同一个人永远同一套配色发型，切视图、招人都不洗牌（§四 记过的「每次打开换一张脸」就是这个坑）。[OfficeCast.tsx](apps/web/src/prototype/OfficeCast.tsx) 删掉写死的 `ART` 表（每人一个紧裁尺寸 + 拼死 `-idle`），改读清单；`CAST_ZOOM` 从 5.4 归到 **2** | 实测 4 人分别落在 director / art / animation / director |
| 立绘接入 | `StaffProfile` 的 `Portrait` 与小人**同源**：同一条 cast 条目有 `portrait` 就显示 128×160 成品图，没有就继续用 `.staff-block` 色块。`role="img"` 与 aria-label 留在外层，`<img alt="">` 装饰性，`/陈原画的立绘/` 断言仍绿 | 陈原画散列到 art → 档案页出现双马尾立绘 |
| 临时场景 | 新增 [PlaceholderScene.tsx](apps/web/src/prototype/PlaceholderScene.tsx)：1024×896 画布坐标的两层 SVG，**只用 `--px-*` 角色色，零新 HEX**（调色板仍 29 值）。背板=墙/地面/进度看板/门/资料箱，前景=两排工位与显示器（遮挡层）。看板与门从 y 236/250 下移到 300——取景窗上沿 192 会被 68px 顶栏压住 | 人 120 画布 px，桌面 54、显示器 32，比例读得出来 |

**三个踩过的坑（都是"看起来对，其实没接上"）**：

1. **遮挡层必须独立成一个同几何的 plate**。底板带 `transform` 自成层叠上下文，把前景放在里面 `z-index` 再大也压不住 `.cast-figure`；而且 `.scene-plate` 自带 C9 的格纸底，前景直接复用这个类会**整片盖住小人和背板**——必须 `background: none`。
2. **小人层要和底板共用同一块画布**。`.office-cast` 原来铺的是画框（1440×900），`pctFromBottom()` 的分母与 1024×896 底板差一整段，桌面直接横切躯干。改成同一几何后还要记一句：`top` 必须是 `auto`——同时给 `top` 与 `bottom` 时，带 `aspect-ratio` 的盒子按 `top` 定位，而底板按 `bottom` 定位，两层又错开 12px 的裁切量。
3. **旧素材里的两只猫不再贴进临时场景**。它们是上一版底图的组成部分，平涂块场景里放一张写实向小猫会读成"贴图坏了"；素材重制时随家具一起回来。

| 验证 | `tsc -b` 干净；`vitest run` 全量 **395/395**（中文硬编码护栏把新增的两个文件也加进了清单，并放行 `{/* … */}` 这种 JSX 注释形式）；audit 四类残留 0、允许步进 6 类、调色板仍 **29 值**；三档 × 12 视图无溢出；`.tmp/probe-dash.mjs` 未映射标签 0；`.tmp/shot-c13.mjs` 量到 sprite 180×180 / backgroundSize 720×180 / `steps(4)` / 667ms，`.office-cast` 与 `.scene-plate` 盒完全一致（-348…912） |

**哪个数是承重的**：`人占高 120 画布 px`。32 画布 × zoom 4 与 64 画布 × zoom 2 得到同一个 120，所以 §3.1 的画布最终拍成哪个都**不动场景**，只换 `castManifest` 的文件与画布常量。

---

### 2h. C14 废弃旧界面、游戏只从标题页进入（2026-12-04 第九批，未提交）

用户口径：**「v3 直接废弃，要从游戏开始页进入」**。落地三件事：

| 事 | 做了什么 |
|---|---|
| 删 V3 | `git rm`：`App.tsx`、`pages/HomePage|StudioPage`、`components/StatusBadge`、`hooks/useGameCore`、`stores/gameStore`、`services/gameCore|saveGame`、`types/gameV3`、`test/fixtures` 及各自测试（含 `App.test.tsx`）。`types/gameV4.test.ts` 里只删掉两处「V3 载荷必须被拒」的交叉断言，其余保留 |
| 入口 | `main.tsx` 重写：**默认渲染 `PrototypeApp`**，`?view=v4` 才 `lazy()` 进 `V4Workbench`；旧的 `?view=prototype` 概念消失（访问它也是进游戏） |
| 标题页 | 新增 [StartScreen.tsx](apps/web/src/prototype/StartScreen.tsx)：`main[aria-label="标题页"]` + 2px 墨框硬投影卡（C12 语法：只淡入 + steps）。「开始经营」进游戏；「读取本地存档」**置灰**，aria-describedby 写明「读档还没接上；现在开始就是新的一局」。`PrototypeApp` 以 `begun` 状态先渲染它，之后再挂 HUD/场景 |
| 文案 | `copy/wording.ts` 的 `shell` 新增 `start.*` 六条；菜单「回到标题」的说明改成「这一局不会保留，也没有旧档可接」 |
| 浏览器契约 | [scripts/browser.test.mjs](scripts/browser.test.mjs) 整份重写：删掉 V3 时代 9 条（存档/IndexedDB/重放等，代码已不存在），原型半按当前 UI 重写为 7 条——标题页入口与 v4.wasm 校验、四工作区开合不推进周次、业务「按住 → 接下来做这部 → 作品在制 → 推进一周」、菜单存档/读档置灰与回标题、WASM 失败恢复、375/1024 无横向溢出 |

**两个值得记住的实测点**（重写浏览器测试时发现）：

1. **开工首帧会同时挂两层真弹层**：竖屏视口弹「画面方向建议」（`仍要竖屏玩` 才关），命名引导弹「以后再说」。测试若不按这个顺序关，点击会被 `drawer-layer portrait-layer` 拦住——这不是 bug，是 §8B 移动端口径。`scripts/browser.test.mjs` 的 `settleEntry()` 已统一处理。
2. **标题页底色并入 C9 冷色办公底，不是米黄**：`.proto-start` 的底色起初写 `var(--px-paper)`，读回 `#EAF3F8` 一度被误判为"主题块没生效"；实际上 C8 的米黄纸块（`#F0E7D2`）早被 C9 冷色块整体覆盖，运行时只有一个 `.prototype-shell` 配色生效。结尾改成语义 token `var(--site-bg)`，与办公室同底，不再单独找颜色。

**验证**：`tsc -b` 干净；`vitest run` 全量 **148/148**（V3 测试删除后）、原型 **40/40**；`node --test scripts/browser.test.mjs` **7/7**（先 `npm run build` 出 dist）；1440/1024/375 三档标题页与办公室截图零横向溢出、零控制台错误。**已知前置红灯**：`npm run build` 的 `build:v4:web` 会在 `build-profession-map.mjs` 处失败（`docs/work_item_professions.json` 含蓝图不存在的 `animation`），与本批无关；本地验证用 `node scripts/build-v4.mjs web && npm run build:wasm && npm run build:web` 等价出 dist。

### 2i. C15→C17 真实前端接入（2026-12-04 第十批，已提交三笔）

用户口径「查看本地仓库的前端提交，在此基础上继续真实前端接入」，按 A→C→B 三批落地，各自一笔提交。

| 提交 | 内容 |
|---|---|
| `b5e1d74` | **存档/读档**：`saveGameV4` 与 `gameStoreV4` 早就写好，但游戏界面一处没接。现 `useV4Game` 暴露 `save/load/saveInfo`；标题页按本机有无档启用并写「本机存档 · 第 N 周」；菜单两段确认（覆盖/读取）；读档整局替换并清空导航栈。开局种子改 `resolveSeed()`：`?seed=` 优先、否则随机——**测试与截图脚本必须显式带 `?seed=20261127`**，否则金额断言全飘 |
| `b58d878` | **去假值 + 下周预览**：`v4Adapter` 的 `operations = 30_000`（真值 200,000）、`totalWeeks` 写死 520、`deliveredEpisodeCount` 恒 0 全部换成核心数据；新增 `WeekSpendPreview` 接 `preview_week`（时间弹层与本周卡片共用），钱不够提前写差额；顺带修窄屏时间弹层只露 36px（C2 的 `top` 覆盖了 620 断点的 `top:auto`） |
| `e8c37dfa` | **四条指令入口**：临时借调、按七维外派、整话打包、场地扩建。禁用原因一律取核心约束（例如整话打包现在必然不可用：供应商都是单工种） |

**读模型新增**：`PrototypeData.temporaryCandidates / facilityExpansion`、`Staff.dispatchUntilWeek / dispatchAbility`；`V4GameState.company.facility_expansion_level` 与 `temporary_candidates` 均为可选（旧档按 0 / 空表兜底）。

**验证**：`vitest run src/prototype` **47/47**、`node --test scripts/browser.test.mjs` **7/7**（含真实 IndexedDB 存读档）、`tsc -b` 干净、1440/1024/375 截图无溢出。

**构建坑**：`npm run build:web` 会卡在 `vite emptyOutDir`（沙箱的 safe-delete 把 dist 丢回收站超时）——先 `mv apps/web/dist .tmp/dist-prev` 再建。

---

## 3. 权威口径在哪

- **`anime-production-committee-美术评审报告-开罗UI布局.md` §11** ← 最权威
  - 三条改判表（画框 / 场景下底栏 / 左右空白 / 品牌位 / 外壳）
  - 像素调色表（`--px-*` 十一个角色 → 值）
  - 命名与本周小结的规则
  - **§11.5 场景位空白底板**（三次改判，当前生效口径）；§11.4 前两条场景取舍标注为暂时失效
- **`anime-production-committee-原型UI重制方案.md` §17**：说明 C1/C2 如何覆盖 v14 里「页面外框 + 底部交易条」的旧写法。
- 工作日志：`.workbuddy/memory/2026-12-04.md` 最后一节。

**结构口径一句话**：场景是布景层，HUD/卡片是覆盖层；开罗只借「顶栏成条、分区固定」，不借它的信息架构。

---

## 4. 改动前必须知道的实现约定

1. **不要让画框宽度变成固定值。** `≥901px` 时 `.scene-frame` 是 `width:100%; height:100%` 且 `container-type: inline-size`，所以 `100cqw = 视口宽度`，`stagePx(n)` 和底板缩放**天然同步**（人物站在正确工位上靠的就是这个）。给它固定 px 会让 `OfficeCast` 与背景错位。
2. **底板 `bottom: -12px`**（仅桌面）是为了让墙上的时钟避开 68px 顶栏。改顶栏高度时记得一起看时钟。
3. **像素变量只有一处**：`.prototype-shell` 里的 `--px-*`，同时覆盖 `--site-*` 和 `--site-radius:0`。卡片、表格、按钮都跟着变——**不要逐个组件硬编码颜色**，否则换色时要改十几处。
4. **中文硬编码护栏**：原型目录里注释出现中文时，该行必须以 `//` 或 `/*` 开头；块注释的**续行**会被测试判红（`PrototypeApp.test.tsx` 有一条扫描用例）。
5. **本地键**：`apc-studio-name`（名字）、`apc.guide.seen.v1`（引导已读）、`apc-orientation-hint`（session，竖屏提示）。想复现「开局起名引导」必须先清 `localStorage`，否则 `shouldAutoShow` 会挡掉。
6. 截图脚本第二次加载会重放页面，`guideSeen` 已写盘 → 第二次不再出现引导卡。要截引导卡就用全新 context（见 `.tmp/final-shots.mjs` 第一段）。
7. **UI 验证前先看本地核心产物新不新**：`apps/web/public/wasm/v4.wasm` 不入库，落后于核心迁移时浏览器读的是旧键旧字段（单测用的是新数据，两边会打架）。核对办法：`grep -c -a -o "<新键名>" apps/web/public/wasm/v4.wasm`，为 0 就是旧的，重建见 §1 最后一行。
8. **入口只有标题页**：`main.tsx` 默认 `lazy(PrototypeApp)`，`?view=v4` 才进工作台；不要让任何视图绕过 `StartScreen` 直接落办公室。加新页面时也别再往 `main.tsx` 里加 `?view=` 分支——V3 就是这样堆出来的，已整体删除。
9. **开工首帧有两层弹层**（命名引导 + 竖屏建议），写浏览器/截图脚本时先调 `settleEntry` 的等价逻辑，否则首次点击会被遮罩挡住。

---

## 5. 当前提交状态

- 分支：`feat/m5-staff-growth`。C1→C17 全部已提交，工作区只剩三处未跟踪项：`.tmp/`（截图与探针脚本）、`ui-redesign-prototype.html`、`vibe_images/`。
- 最近三笔（本批真实前端接入）：`b5e1d74` 存档读档 + 随机种子、`b58d878` 下周预览与去假值、`e8c37dfa` 四条指令入口。更早的 `3481d52` 是废弃 V3 界面，`e985338` 是天赋/派工/整包/预览的核心侧与内测工作台。
- `apps/web/public/wasm/*` 是 gitignore 的构建产物，重建不脏工作树；但它**落后于核心迁移时浏览器读的是旧字段**，见 §4.7。

---

## 6. 已知取舍（是决定，不是 bug，别顺手"修"）

| 现象 | 原因 | 想改的话 |
|---|---|---|
| 16:9 宽屏上沿裁得多，墙上的东西必须画在 y≥300 才露得出来 | 取景窗上沿是画布 y=192，而顶栏占 68 屏幕 px；1440 下 68 屏幕 px ≈ 48 画布 px，再加上底板 `bottom:-12px` 的下移，实际可见从 y≈296 起。C13 的看板与门因此从 y 236/250 下移到 300 | 素材重制时把"墙上安全区"当硬约束写进构图基准，别指望 UI 再让位 |
| 375 竖屏上下各留一条同色带 | 画框仍是 1024:704 横版取景窗（v14 口径），场景按宽度铺满，所以竖屏看到的是"中间一条横幅 + 上下平涂" | 移动端画框是否跟随视口属结构改动，与场景重制一起定 |
| 名字换机器会回默认名 | 只存 `localStorage`，不进核心存档 | 要长期保存就得进存档结构，属契约改动，需 zm 裁决 |

---

## 7. 下一步候选（按性价比排序）

1. ~~提交整理~~ → **已完成**：C1→C17 分三笔入库（`b5e1d74` / `b58d878` / `e8c37dfa`），工作区干净。
   下一批仍建议「一个主题一笔」，不要再攒到十几批一起交。
2. ~~外壳配色微调~~ → **已由 C8（浅色主题 + 键帽可点性）与 C9（冷色办公底，取代 C8 的天然纸色）落地**。留下的开口：
   - `shell.orgForm` 现在还是常量「工作室」，**档位→称谓的映射属玩法决定**（声誉到第几档改口「公司／委员会」），要 zm 或策划定，不在 UI 批次里自作主张。
   - 顶栏键帽在 1440 以上偏扁（`--topbar-h` 顶到 68px 上限），与第 6 条一起算。
   - 场景格纸的网格密度（32 格宽）随场景重制一起定，现在只是占位。
3. **场景重制**（另立项，不占 UI 批次）：**题材口径已定为「动画制作公司办公室」，不是作画职员工坊**——会议桌、进度看板、合同文件、工位电脑，不要光桌／赛璐璐描线台／作画工位；素材清单按这个口径列。
   C13 已经把尺度基线钉住了：**人占高 120 画布 px、脚基线 `GROUND_Y=502`、墙上安全区 y≥300**，临时场景（`PlaceholderScene.tsx`）就是按这三个数画的，正式素材照同一张网格画即可直接替换。
   在此之前**不要动** `sceneLayout.ts` 的 `stagePx()` 与画框的 `container-type`（§4.1）。移动端画框是否仍按 1024:704 与场景一起定。
4. ~~竖屏裁切版~~：随场景空白作废，并入第 3 条一起定。
5. ~~助理卡排版收紧~~ → **C12 做了两条无争议的**：分区标题抬 `--px-t4`、空态提示收到 6px 上边距并降 `--px-dim`。
   **卡片宽度这条仍未动**：C13 之后场景有内容了，但卡片宽度牵动的是"画面里能露出多少场景"，属结构判断，与第 3 条一起定更省事。
6. **卡片宽度与顶栏高度联动**：目前 `--topbar-h` 用 `clamp(52px, 56cqw/1024, 68px)`，1440 就顶到上限，超宽屏顶栏不再长高——可接受，但如果以后加东西要重新算。
7. **UI 批次到此收口**（C1→C14）。剩下的都不是 UI 的活：场景重制（第 3 条）、员工素材（小人四向×帧 + 其余 7 个职业的立绘，见 `角色美术规格.md` 与 §2e 的键口径）、`shell.orgForm` 档位映射（要 zm 或策划定）。C14 之后入口与旧代码的债已清空，不会再有「两套界面并存」的验证成本。
   素材到位时的接法已经预留，三处各自独立：
   - 场景：`AssetScenes.tsx` 的 `OfficeScene` 里把 `PlaceholderOfficeBackdrop / PlaceholderOfficeForeground` 换成素材底板与素材前景（`.scene-plate.is-pending` 这个类已随 C13 删除，不再有"空白板"状态）。
   - 小人：同名替换 `public/assets/pixel/cast/placeholder/staff_<role>_<hairLen>_stand.png`，或把 `castManifest.ts` 的 `CAST_DIR` 指向正式目录；四向×walk/desk 的扩展加在 `states` 里，`OfficeCast` 不用动。
   - 立绘：同一条目补 `portrait` 字段即可，`StaffProfile` 自动从色块切成图；散列换成按职业/人物绑定也只改 `castManifest` 一处。

---

## 8. 给接手会话的四条硬提醒

1. **先读 §11（含 §11.5），再动样式**。这轮的结论都写在那儿，别凭截图重新发明一遍。
2. **不要回退「场景铺满」和「删掉底部交易条」**，这是用户明确口径（"四周那么空，为什么不用上" / "场景下面那个底层栏没必要留了"）。
3. **改完必须跑三档截图**（1440 / 1024 / 375），这轮的三个 bug（时钟被切、助理按钮黑块、手机 12px 白边）都是截图才看出来的，测试抓不到。
4. **别碰几何契约**：`sceneLayout.ts` 的 `stagePx()`、画框的 `container-type: inline-size`、`.scene-plate` 的 1024:896 缩放、`GROUND_Y=502`、`CAST_ZOOM=2`（人占高 120 画布 px）全部是给正式素材用的。
   C13 之后**小人层必须与底板共用同一块画布**（`.office-cast` 与 `.scene-plate` 盒完全一致，`top:auto` + `bottom:-12px`），改回 `inset:0` 会让桌面横切躯干；遮挡层 `.scene-plate-front` 必须 `background: none`，否则继承 C9 格纸底把小人整片盖掉。
   `OfficeCast.tsx` 与 `public/assets/pixel/office/**` 旧素材仍在仓库但不再贴进场景（两只猫随上一版底图一起停用），它们是参考，不是遗留垃圾。
5. **动效改动必须跑 `.tmp/probe-slate.mjs`（含 `--reduced`）**：测试环境 `TEST_MODE` 把演出定格在终态，`style-audit` 又扫不到只活 1–1.5s 的瞬时元素——这两条盲区叠起来，动效坏了不会有任何红灯。C12 查出的「本周视图推进不播演出」就是这么漏掉的。
