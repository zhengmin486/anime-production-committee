package com.animecommittee.cloud.leaderboard.replay;

import java.util.Set;

/**
 * 最小回放校验协议 v1。
 *
 * <p>完整 V4 规则核心目前是 C++/WASM，本服务不复刻整套规则；本协议定义可离线验证的
 * 12 周最小经营决策回放：客户端只提交每周动作（produce/train/market/rest），服务端用
 * 与仓库一致的 seed 坐标随机重算得分与规范化状态哈希，绝不信任客户端声称的分数。</p>
 */
public final class ReplayProtocol {

    public static final String PROTOCOL_ID = "apc-minimal-replay-v1";
    public static final String RULES_VERSION = "v4-minimal-1";
    public static final int WEEKS = 12;
    public static final String OP_ADVANCE_WEEK = "advance_week";
    public static final Set<String> ACTIONS = Set.of("produce", "train", "market", "rest");

    private ReplayProtocol() {
    }
}
