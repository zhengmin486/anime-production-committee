# e01-opening 实验留档

这是 SEP 第一次完整实验的产物，用于证明平台端到端可用，以及记录截至 2026-12-09 的系统响应。

- 输入：`../e01-opening.json`（6 策略 × 3 seed × 120 周 = 18 局）
- 冻结规格：`spec.frozen.json`（含 spec 哈希，改口径必须新建实验）
- 汇总：`summary.json` / 报告：`report.md`
- 未入库：`runs/`（18 局逐周事实约 5.8MB，由 `.gitignore` 排除）

复现：

```bash
npm run sim:build
node sim/src/cli.mjs exp run --spec sim/experiments/e01-opening.json --workers 4 --out sim/experiments/e01-opening
node sim/src/cli.mjs analyze --dir sim/experiments/e01-opening
```

结论只对当时的 `build_id` 成立。换引擎、改内容或改策略版本后，必须重跑；不要跨 build 引用这些数字。
