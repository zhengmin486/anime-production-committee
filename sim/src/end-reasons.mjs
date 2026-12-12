// 终局原因的单一判定源。
//
// 背景（2026-12-12，#60）：Runtime 的 end_reason 取值是 `bankrupt`（见 runtime.cpp close_company），
// 而 SEP 侧的破产判定一直写成 `bankruptcy`（那是终局评估项的 code，不是 end_reason）。
// 结果是 3 组真正破产的正式场景被记成 closed_by_insolvency=false：
// 既骗过了 M7 预登记断言，也让 PLAYABLE_RULES.bankruptcy_rate_max 永远算出 0%。
// 规则层与评测口径必须共用同一个判定，避免以后再靠字面量对齐。

const BANKRUPTCY_END_REASONS = new Set(['bankrupt', 'bankruptcy'])

export function isBankruptcyEndReason(reason) {
  return typeof reason === 'string' && BANKRUPTCY_END_REASONS.has(reason.trim().toLowerCase())
}
