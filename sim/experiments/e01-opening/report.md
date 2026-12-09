# 实验报告：e01-opening

> 假设：开局四人编制下，不同经营原型与执行力能否在 120 周内把现金转成正循环，以及强制交付是不是主要的质量杀手。
> 运行 18 局 × 120 周；spec 哈希见 spec.frozen.json。结论只对当前 build 有效。

## 1. 结果分布

| 策略 | 局数 | 破产率 | 终局现金(中位/P10-P90) | 交付中位 | 质量中位 | 声望中位 | 利润中位 | 强制交付中位 | 利用率中位 |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `generalist/expert` | 3 | 0% | 200.5M (194.0M–228.8M) | 4.0 | 44.5 | 0 | 239.5M | 2.0 | 0.58 |
| `volume_first/expert` | 3 | 0% | 137.5M (128.9M–187.9M) | 4.0 | 45.5 | 0 | 239.5M | 2.0 | 0.58 |
| `outsource_heavy/expert` | 3 | 0% | 140.3M (112.7M–171.6M) | 4.0 | 46.3 | 0 | 195.4M | 2.0 | 0.57 |
| `quality_first/expert` | 3 | 0% | 133.0M (79.2M–142.4M) | 5.0 | 44.8 | 0 | 193.6M | 4.0 | 0.65 |
| `generalist/novice` | 3 | 0% | 147.1M (139.5M–150.7M) | 5.0 | 53.0 | 0 | 161.4M | 5.0 | 0.65 |
| `cash_guard/competent` | 3 | 0% | 119.1M (109.8M–159.2M) | 4.0 | 43.8 | 0 | 134.0M | 4.0 | 0.68 |

## 2. 决策解释力（结果有多少由策略决定，而不是随机）

| 指标 | 解释力 | 读法 |
| --- | ---: | --- |
| 终局现金 | 0.551 | 策略主导 |
| 最低现金 | 0.896 | 策略主导 |
| 现金覆盖周数 | 0.763 | 策略主导 |
| 交付数 | 0.146 | 随机主导 |
| 平均质量 | 0.109 | 随机主导 |
| 终局声望 | 0 | 随机主导 |
| 累计利润 | 0.657 | 策略主导 |
| 强制交付 | 0.68 | 策略主导 |
| 产能利用率 | 0.629 | 策略主导 |
| 企划转化率 | 0.609 | 策略主导 |

## 3. 漏斗

| 策略 | 企划出现 | 开工 | 转化率 | 正常交付 | 强制交付 | 强制占比 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `cash_guard/competent` | 1440 | 16 | 1.1% | 1 | 9 | 90% |
| `generalist/expert` | 1440 | 31 | 2.2% | 7 | 4 | 36% |
| `generalist/novice` | 1440 | 20 | 1.4% | 1 | 11 | 92% |
| `outsource_heavy/expert` | 1440 | 53 | 3.7% | 6 | 4 | 40% |
| `quality_first/expert` | 1440 | 19 | 1.3% | 5 | 7 | 58% |
| `volume_first/expert` | 1440 | 32 | 2.2% | 7 | 4 | 36% |

## 4. 与 `cash_guard/competent` 的配对比较（profit_total）

| 策略 | 配对数 | 中位差 | 均值差(95%CI) | 胜/负 | Cliff δ |
| --- | ---: | ---: | --- | ---: | ---: |
| `generalist/expert` | 3 | 109.3M | 102.3M (79.9M–117.8M) | 3/0 | 1.00 |
| `volume_first/expert` | 3 | 79.9M | 86.8M (62.6M–117.8M) | 3/0 | 1.00 |
| `outsource_heavy/expert` | 3 | 53.1M | 53.7M (34.4M–73.7M) | 3/0 | 0.78 |
| `quality_first/expert` | 3 | 15.5M | 19.6M (-16.2M–59.6M) | 2/1 | 0.33 |
| `generalist/novice` | 3 | 27.3M | 13.8M (-16.1M–30.2M) | 2/1 | 0.33 |

## 5. Pareto 前沿（利润 / 声望 / 质量，越大越好）

目标：profit_total / final_reputation / avg_quality

| 策略 | 前沿 |
| --- | --- |
| `cash_guard/competent` | 被支配 |
| `generalist/expert` | 被支配 |
| `generalist/novice` | ✓ |
| `outsource_heavy/expert` | ✓ |
| `quality_first/expert` | 被支配 |
| `volume_first/expert` | ✓ |

## 6. 破产生存曲线

- `cash_guard/competent`：3 局，破产 0，终末生存率 1
- `generalist/expert`：3 局，破产 0，终末生存率 1
- `generalist/novice`：3 局，破产 0，终末生存率 1
- `outsource_heavy/expert`：3 局，破产 0，终末生存率 1
- `quality_first/expert`：3 局，破产 0，终末生存率 1
- `volume_first/expert`：3 局，破产 0，终末生存率 1

## 7. 事件健康度（抽样运行）

抽样 6 局。选项使用分布（id → 次数）：

- `accept`：128
- `gate_only`：47
- `decline`：40
- `rework_all`：32
- `overtime`：24
- `all_nighter`：23
- `recut`：22
- `book_night`：16
- `hire_cat`：10
- `redraw`：8
- `host`：8
- `skip`：5
- `crunch`：5
- `back_the_redo`：3
- `take`：2
- `rush_session`：1
- `refuse`：1

被拒动作（命令:错误码 → 次数）：

- `start_work:INVALID_STATE`：38

## 8. 读这份报告时要注意

- 结论只对当前 `build_id` 成立；换引擎或改内容后必须重跑。
- 数值是**系统响应**，不是玩家体验；策略是 v1 基线，不代表最优玩法。
- 强制交付、破产、质量未达标都属于规则内的正常结果，不是模拟器故障。
- 任何规则或数值改动应走 `DECISION_LOG`，本文不作为规则依据。
