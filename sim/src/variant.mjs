// 参数/规则变体构建：把 game-core 复制到 .tmp/variants/<name>，按补丁表改字面量，
// 单独编译成 build/variants/<name>.mjs。
//
// 用途只有一个：回答"如果这条数值/规则改成 X，结果会怎样"。
// 变体产物不参与游戏、不进仓库、不改变主仓库任何文件；每条补丁都必须写明依据。

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { REPO_ROOT, ensureDir } from './core.mjs'

/** 已登记的变体。每条 patch 是 [文件, 原文, 替换文]，必须精确匹配。 */
export const VARIANTS = {
  base: { label: '原样（对照组）', patches: [] },
  'lv1-on-settle': {
    label: '到期自动结算（已完成）也发放设施 Lv.1',
    why: '验证"首次交付因排期落到自动结算就永久锁死 4 人编制"是否是开局锁死的主因。',
    patches: [[
      'src/v4/runtime.cpp',
      `            const auto settled =
                settle_project(state, *target, complete ? "completed" : "deadline", !complete, true, week + 1);
            if (!settled.ok) return fail_stage(6, settled.code, settled.message);
            settlements.push_back(settled.report);`,
      `            const auto settled =
                settle_project(state, *target, complete ? "completed" : "deadline", !complete, true, week + 1);
            if (!settled.ok) return fail_stage(6, settled.code, settled.message);
            settlements.push_back(settled.report);
            // [VARIANT] 到期自动结算视为"完成首作"，同样发放 Lv.1（与 deliver_work 对齐）。
            if (complete && state.company.facility_expansion_level == 0) {
                state.company.facility_expansion_level = 1;
            }`
    ]]
  },
  'penalty-gentle': {
    label: '质量违约罚率 2%/分 → 1%/分，上限 30% → 15%',
    why: '验证"开局能力 40–55 vs 目标质量 55–68"造成的固定 15–20% 预算损失，是否是利润与声望的双重瓶颈。',
    patches: [[
      'src/v4/runtime.cpp',
      'const int rate_permille = std::min(300, quality_gap * 20);',
      'const int rate_permille = std::min(150, quality_gap * 10);'
    ]]
  },
  'rep-heavy-6000': {
    label: '声望重扣基准 12000 → 6000（阶段倍率不变）',
    why: '只砍一半重扣，保留"名气越大摔得越重"，验证是否足以让声望可累积。',
    patches: [['src/v4/runtime.cpp',
      '{ReputationPenalty::Light, 1500}, {ReputationPenalty::Heavy, 12000}, {ReputationPenalty::Top, 35000}',
      '{ReputationPenalty::Light, 1200}, {ReputationPenalty::Heavy, 6000}, {ReputationPenalty::Top, 20000}']]
  },
  'rep-smooth': {
    label: '声望阶段倍率摊平：80/500/1150/2000 → 80/160/320/640',
    why: '当前倍率在声望 600 处跳 6.25 倍（599 比 600 安全），形成"不要跨档"的反向激励；摊平后仍递增但没有悬崖。',
    patches: [['src/v4/runtime.cpp',
      'static constexpr int kHeavy[4] = {80, 500, 1150, 2000};',
      'static constexpr int kHeavy[4] = {80, 160, 320, 640};']]
  },
  'target-quality-low': {
    label: '市场目标质量整体 -8（55/60/68/58/62/65/65/68 → 47/52/60/50/54/57/57/60）',
    why: 'DEC-QUALITY-001 让质量未达 Q_min 时声望奖励直接归零，而开局名册能力 40–55 对不上 55–68 的目标，导致永远拿不到正向声望。',
    patches: [['src/v4/runtime.cpp', `constexpr ScaleSpec kScaleSpecs[] = {
    {"ova_small", "ova", "small", 1, 14, 28000000, 55, 50, "ova_small", "ova_small_high_spec"},
    {"ova_medium", "ova", "medium", 2, 22, 55000000, 60, 50, "ova_medium", "ova_medium_high_spec"},
    {"ova_large", "ova", "large", 3, 30, 84000000, 68, 50, "ova_large", "ova_large_high_spec"},
    {"short_small", "short", "small", 4, 46, 83000000, 58, 60, "short_small", "short_small_high_spec"},
    {"short_medium", "short", "medium", 6, 50, 121000000, 62, 60, "short_medium", "short_medium_high_spec"},
    {"short_large", "short", "large", 8, 52, 163000000, 65, 70, "short_large", "short_large_high_spec"},
    {"tv_small", "tv", "small", 10, 52, 170000000, 65, 55, "tv_standard", "tv_high_spec"},
    {"tv_medium", "tv", "medium", 12, 52, 200000000, 68, 100, "tv_medium", "tv_medium_high_spec"},
    {"tv_large", "tv", "large", 16, 64, 269000000, 70, 120, "tv_large", "tv_large_high_spec"},
};`, `constexpr ScaleSpec kScaleSpecs[] = {
    {"ova_small", "ova", "small", 1, 14, 28000000, 47, 50, "ova_small", "ova_small_high_spec"},
    {"ova_medium", "ova", "medium", 2, 22, 55000000, 52, 50, "ova_medium", "ova_medium_high_spec"},
    {"ova_large", "ova", "large", 3, 30, 84000000, 60, 50, "ova_large", "ova_large_high_spec"},
    {"short_small", "short", "small", 4, 46, 83000000, 50, 60, "short_small", "short_small_high_spec"},
    {"short_medium", "short", "medium", 6, 50, 121000000, 54, 60, "short_medium", "short_medium_high_spec"},
    {"short_large", "short", "large", 8, 52, 163000000, 57, 70, "short_large", "short_large_high_spec"},
    {"tv_small", "tv", "small", 10, 52, 170000000, 57, 55, "tv_standard", "tv_high_spec"},
    {"tv_medium", "tv", "medium", 12, 52, 200000000, 60, 100, "tv_medium", "tv_medium_high_spec"},
    {"tv_large", "tv", "large", 16, 64, 269000000, 62, 120, "tv_large", "tv_large_high_spec"},
};`]]
  },
  'qmin-half-reward': {
    label: '质量未达 Q_min 时声望奖励打五折，而非归零',
    why: '当前实现（runtime.cpp:5449 附近）在 quality_miss 时把正向声望清零，导致 67% 的作品拿不到任何声望。'
      + 'DEC-QUALITY-001 原文只写"取消承制成功奖励"（现金），并未规定声望也必须归零——这条属于实现假设。',
    patches: [['src/v4/runtime.cpp',
      'reputation_delta = quality_miss ? 0 : positive_reputation_delta(rating, scale, 700);',
      'reputation_delta = positive_reputation_delta(rating, scale, quality_miss ? 350 : 700);'],
     ['src/v4/runtime.cpp',
      'reputation_delta = quality_miss ? 0 : positive_reputation_delta(rating, scale, 1000);',
      'reputation_delta = positive_reputation_delta(rating, scale, quality_miss ? 500 : 1000);']]
  },
  'rep-positive-up': {
    label: '达标声望奖励上调：C 550→1600，B 2400→5000（A/S 不变）',
    why: '正向基数标 [M7_TEMP]，由 520 周模拟校准。提高达标收益，让 Q_min 更有价值，'
      + '同时不改"未达标不给声望"的语义、也不动企划目标质量。',
    patches: [['src/v4/runtime.cpp',
      'static const std::map<std::string, int> kBase{{"S", 26000}, {"A", 9000}, {"B", 2400}, {"C", 550}, {"D", 0}};',
      'static const std::map<std::string, int> kBase{{"S", 26000}, {"A", 9000}, {"B", 5000}, {"C", 1600}, {"D", 0}};']]
  },
  'rep-calibrated': {
    label: '达标奖励上调 + 重扣下调（C 550→1600、B 2400→5000；重扣 12000→6000）',
    why: '两项都标 [M7_TEMP]、都由 #60 的长期模拟校准；一个提高达标价值，一个降低单次事故量级，'
      + '不改"未达标不给声望"的语义，也不动企划目标质量。',
    patches: [['src/v4/runtime.cpp',
      'static const std::map<std::string, int> kBase{{"S", 26000}, {"A", 9000}, {"B", 2400}, {"C", 550}, {"D", 0}};',
      'static const std::map<std::string, int> kBase{{"S", 26000}, {"A", 9000}, {"B", 5000}, {"C", 1600}, {"D", 0}};'],
     ['src/v4/runtime.cpp',
      '{ReputationPenalty::Light, 1500}, {ReputationPenalty::Heavy, 12000}, {ReputationPenalty::Top, 35000}',
      '{ReputationPenalty::Light, 1200}, {ReputationPenalty::Heavy, 6000}, {ReputationPenalty::Top, 20000}']]
  },
  'pool-cooldown-12': {
    label: '招聘池回池冷却 2 周 → 12 周',
    why: '当前冷却 2 周，被换下的候选人两周后就以同一身份回到展示槽，160 周里全服只出现过 10 个不同候选人；'
      + '名册因此无法升级，质量恒在 52–58、评级永远是 C，声望成长链在"人才"这一环断开。',
    patches: [['src/v4/runtime.cpp',
      'constexpr int kReappearCooldownWeeks = 2;          // [PLACEHOLDER] 被换下后回自由池的冷却周数',
      'constexpr int kReappearCooldownWeeks = 12;         // [PLACEHOLDER] 被换下后回自由池的冷却周数']]
  },
  'balance-a': {
    label: '组合方案 A：达标奖励上调 + 重扣下调 + 招聘池回池冷却 12 周',
    why: '三处都是 [PLACEHOLDER]/[M7_TEMP] 标定值：前两项让"达标"有回报，第三项让名册能真正升级'
      + '（否则人才市场是约 10 人的封闭循环，质量永远卡在 C 段）。',
    patches: [['src/v4/runtime.cpp',
      'static const std::map<std::string, int> kBase{{\"S\", 26000}, {\"A\", 9000}, {\"B\", 2400}, {\"C\", 550}, {\"D\", 0}};',
      'static const std::map<std::string, int> kBase{{\"S\", 26000}, {\"A\", 9000}, {\"B\", 5000}, {\"C\", 1600}, {\"D\", 0}};'],
     ['src/v4/runtime.cpp',
      '{ReputationPenalty::Light, 1500}, {ReputationPenalty::Heavy, 12000}, {ReputationPenalty::Top, 35000}',
      '{ReputationPenalty::Light, 1200}, {ReputationPenalty::Heavy, 6000}, {ReputationPenalty::Top, 20000}'],
     ['src/v4/runtime.cpp',
      'constexpr int kReappearCooldownWeeks = 2;          // [PLACEHOLDER] 被换下后回自由池的冷却周数',
      'constexpr int kReappearCooldownWeeks = 12;         // [PLACEHOLDER] 被换下后回自由池的冷却周数']]
  },
  'balance-b': {
    label: '组合方案 B：招聘池冷却 12 周 + 提案验收线 Q_min 整体下调约一成',
    why: '可达质量 ≈ 维度覆盖均值 − 10，而验收线是 55/58/62/65/68；实测各家与验收线的差是 −2 到 −6 分，'
      + '意味着中前期只有最小的两种活能达标，其余全是未达标扣分（声望 0 收益 + 5–10 点处罚）。'
      + '验收线下调一成把这条"要么达标要么白干"的断崖拉平，让中段阵容也有活可接。',
    patches: [['src/v4/runtime.cpp',
      'constexpr int kReappearCooldownWeeks = 2;          // [PLACEHOLDER] 被换下后回自由池的冷却周数',
      'constexpr int kReappearCooldownWeeks = 12;         // [PLACEHOLDER] 被换下后回自由池的冷却周数'],
     ['src/v4/runtime.cpp',
      '    {"ova_small", "ova", "small", 1, 14, 28000000, 55, 50, "ova_small", "ova_small_high_spec"},\n'
      + '    {"ova_medium", "ova", "medium", 2, 22, 55000000, 60, 50, "ova_medium", "ova_medium_high_spec"},\n'
      + '    {"ova_large", "ova", "large", 3, 30, 84000000, 68, 50, "ova_large", "ova_large_high_spec"},\n'
      + '    {"short_small", "short", "small", 4, 46, 83000000, 58, 60, "short_small", "short_small_high_spec"},\n'
      + '    {"short_medium", "short", "medium", 6, 50, 121000000, 62, 60, "short_medium", "short_medium_high_spec"},\n'
      + '    {"short_large", "short", "large", 8, 52, 163000000, 65, 70, "short_large", "short_large_high_spec"},\n'
      + '    {"tv_small", "tv", "small", 10, 52, 170000000, 65, 55, "tv_standard", "tv_high_spec"},\n'
      + '    {"tv_medium", "tv", "medium", 12, 52, 200000000, 68, 100, "tv_medium", "tv_medium_high_spec"},
    {"tv_large", "tv", "large", 16, 64, 269000000, 70, 120, "tv_large", "tv_large_high_spec"},',
      '    {"ova_small", "ova", "small", 1, 14, 28000000, 50, 50, "ova_small", "ova_small_high_spec"},\n'
      + '    {"ova_medium", "ova", "medium", 2, 22, 55000000, 55, 50, "ova_medium", "ova_medium_high_spec"},\n'
      + '    {"ova_large", "ova", "large", 3, 30, 84000000, 62, 50, "ova_large", "ova_large_high_spec"},\n'
      + '    {"short_small", "short", "small", 4, 46, 83000000, 53, 60, "short_small", "short_small_high_spec"},\n'
      + '    {"short_medium", "short", "medium", 6, 50, 121000000, 57, 60, "short_medium", "short_medium_high_spec"},\n'
      + '    {"short_large", "short", "large", 8, 52, 163000000, 60, 70, "short_large", "short_large_high_spec"},\n'
      + '    {"tv_small", "tv", "small", 10, 52, 170000000, 60, 55, "tv_standard", "tv_high_spec"},\n'
      + '    {"tv_medium", "tv", "medium", 12, 52, 200000000, 62, 100, "tv_medium", "tv_medium_high_spec"},']]
      + '    {"tv_large", "tv", "large", 16, 64, 269000000, 70, 120, "tv_large", "tv_large_high_spec"},\n'
  },
  'rep-gentle': {
    label: '声望重扣基准 12000 → 3000（阶段倍率不变）',
    why: '验证"一次强制交付（TV 约 −960）大于开局声望 100"是否让早期声望变成二值。',
    patches: [['src/v4/runtime.cpp',
      '{ReputationPenalty::Light, 1500}, {ReputationPenalty::Heavy, 12000}, {ReputationPenalty::Top, 35000}',
      '{ReputationPenalty::Light, 400}, {ReputationPenalty::Heavy, 3000}, {ReputationPenalty::Top, 9000}']]
  }
}

export function prepareVariant(name) {
  const variant = VARIANTS[name]
  if (!variant) throw new Error(`未登记的变体: ${name}（可选: ${Object.keys(VARIANTS).join(', ')}）`)
  const source = join(REPO_ROOT, 'packages', 'game-core')
  const workDir = join(REPO_ROOT, '.tmp', 'variants', name)
  rmSync(workDir, { recursive: true, force: true })
  ensureDir(workDir)
  for (const part of ['src', 'include', 'bindings']) {
    cpSync(join(source, part), join(workDir, part), { recursive: true })
  }
  for (const [file, from, to] of variant.patches) {
    const path = join(workDir, file)
    // 仓库里是 CRLF，补丁表按 LF 书写：统一换行符后再匹配，避免"看起来一样却匹配不到"。
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
    const needle = from.replace(/\r\n/g, '\n')
    if (!text.includes(needle)) throw new Error(`变体 ${name} 的补丁在 ${file} 未命中，源码可能已漂移`)
    writeFileSync(path, text.replace(needle, to.replace(/\r\n/g, '\n')))
  }
  return { workDir, coreArg: `.tmp/variants/${name}` }
}

export function buildVariant(name) {
  const { coreArg } = prepareVariant(name)
  const outDir = `build/variants/${name}`
  const result = spawnSync(process.execPath, [
    join(REPO_ROOT, 'scripts', 'build-v4.mjs'), 'node', '--opt', `--out=${outDir}`, `--core=${coreArg}`
  ], { stdio: 'inherit', cwd: REPO_ROOT })
  if (result.status !== 0) throw new Error(`变体 ${name} 构建失败（退出码 ${result.status}）`)
  const entry = join(REPO_ROOT, outDir, 'v4.mjs')
  if (!existsSync(entry)) throw new Error(`变体 ${name} 产物缺失`)
  return { entry, outDir }
}

const [, , command, name] = process.argv
if (command === 'build') {
  const { entry } = buildVariant(name ?? 'base')
  console.log(`变体 ${name} 已构建: ${entry}`)
} else if (command === 'list') {
  for (const [key, value] of Object.entries(VARIANTS)) console.log(`${key.padEnd(16)} ${value.label}`)
}
