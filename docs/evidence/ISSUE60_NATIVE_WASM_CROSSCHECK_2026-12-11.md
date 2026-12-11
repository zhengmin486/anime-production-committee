---
title: "议题 #60 原生与 WASM 正式模拟逐位一致性校验（2026-12-11）"
kind: evidence
status: snapshot
owner: project
updated: 2026-12-11
canonical_for: issue60-native-wasm-crosscheck-2026-12-11
supersedes: []
superseded_by: []
---

# 议题 #60 原生与 WASM 正式模拟逐位一致性校验（2026-12-11）

## 0. 一句话结论

DEC-REP-003 规则下，CI 的 WASM 正式模拟（run `48533732890`，commit `a6bbf67`）与本机原生 CLI 的 30 组结果
**逐位完全一致**：9 项核心指标全部相等、第 260 周分叉重放 hash 全部相等（均 30/30）。
此前文档标注的「native vs WASM 未验证、产物下载被 Azure blob 挡住」作废——那是下载方法错误，不是网络不可达。

## 1. 数据来源

- **WASM（CI）**：run `48533732890`，30 个 job 全部 success，总耗时 3h12m，30 个 artifact。
- **原生（本机）**：重编 `build/tmp/v4_cli_local.exe`（纳入 DEC-REP-003）后 4 并发跑的 30 组，
  产物在 `.workbuddy/tmp/m7-decrep003/`（不入库）。两者 `source_commit` 均为 `a6bbf67`。

## 2. 产物下载：更正此前的方法错误

此前用 Python `urllib` 请求 artifact 的 `archive_download_url`，跟随 302 跳转时**把 `Authorization` header 一起转发到了
Azure blob**，被 blob 以 403 拒绝，误判为「域名不可达」。改用 `curl -L -H "Authorization: token ..."`：
curl 在跨域重定向时正确丢弃 auth header，artifact 全部 HTTP 200 下载成功。

另需按**内容**而非文件名识别场景：批量下载时 artifact 名与 zip 内 JSON 会错位（例如名为 `scenario-1` 的 zip
实际含 `28-steady_normal-steady-20261301.json`）。以每个 zip 内 `index.json` 的 `selected_scenario_index`
和 JSON 文件名里的 `route/variant/seed` 为准去重，最终 30 组齐全。

## 3. 校验结果

### 3.1 核心指标逐位相等

对比 9 项指标：`delivered_projects` / `forced_deliveries` / `avg_quality` / `max_quality` /
`peak_reputation` / `final_reputation` / `final_reputation_tier` /
`reputation_gain_total` / `reputation_loss_total`。

**30/30 组全部指标逐位相等，0 组存在差异。**

### 3.2 分叉重放 hash 逐位相等

对比 `save_restore.replay` 的 `branch` / `main` hash 与 `equal` 标记：

**30/30 组全部相等。**

## 4. 结论与影响

- 本机原生 CLI 与 CI WASM 在 DEC-REP-003 规则下行为一致，此前所有基于本机原生 30 组的分析
  （`ISSUE60_DECREP003_FORMAL_RUN_2026-12-10.md`、`ISSUE60_TARGET_REREGISTRATION_2026-12-10.md`）
  的取数得到交叉确认。
- 此前文档中「CI 产物不可达 / native vs WASM 逐位一致性未验证」的标注作废，已在
  `docs/evidence/ISSUE60_M7_SECOND_FORMAL_RUN_2026-12-09.md` §6 与 `docs/status/PROGRESS.md` 同步更正。
- 这不改变任何数值结论：目标重登记后 24/30 双达标、A/S 仍为 0、最高单部质量 72 等结论均保持不变。
