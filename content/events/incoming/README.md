# 暂存事件卡

这里的事件卡已通过 `scripts/lib/event-schema.mjs` 的全量校验（`npm run validate:content` 会一并检查），
但**不**被 `scripts/build-event-catalog.mjs` 打进 `packages/game-core/src/v4/event_catalog_generated.cpp`，
因此运行时看不到它们，`event_catalog_info` 的卡数仍是 12。

原因：`scripts/v4.test.mjs` 里有一批契约用例把"目录只有这 12 张卡"当成前提，例如
`timedEventState()` 断言某周触发的必然是 `schedule_slip`，另有若干用例在滚动 `advance_week` 时
不接受任何未处理的 pending。直接激活会让这些用例变红（实测 65 条），而修它们是系统侧测试语义改动，
需要 @pyxz0 与 zm 确认，不应在内容批次里顺手重写。

激活方式（一次做完）：把本目录的 JSON 移回 `content/events/`，跑 `npm run build:v4 && npm run test:v4`，
并把卡数/卡名相关的断言改成与目录内容无关的写法。
