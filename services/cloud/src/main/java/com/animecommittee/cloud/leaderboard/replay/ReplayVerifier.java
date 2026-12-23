package com.animecommittee.cloud.leaderboard.replay;

import com.animecommittee.cloud.common.CanonicalJson;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class ReplayVerifier {

    private static final long MAX_UINT32 = 0xFFFFFFFFL;

    private final ObjectMapper objectMapper;

    public ReplayVerifier(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public ReplayResult verify(long seed, JsonNode operations, String clientResultHash, long claimedScore) {
        if (claimedScore < 0) {
            throw new ReplayException("INVALID_SCORE", "claimedScore 不能为负数",
                    Map.of("claimedScore", claimedScore));
        }
        ReplayResult result = replay(seed, operations);
        if (clientResultHash == null || !clientResultHash.equalsIgnoreCase(result.resultHash())) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("clientResultHash", clientResultHash);
            details.put("serverResultHash", result.resultHash());
            throw new ReplayException("REPLAY_HASH_MISMATCH", "客户端结果哈希与服务端回放结果不一致", details);
        }
        if (claimedScore != result.score()) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("claimedScore", claimedScore);
            details.put("recomputedScore", result.score());
            throw new ReplayException("REPLAY_SCORE_MISMATCH", "声称分数与服务端回放结果不一致", details);
        }
        return result;
    }

    public ReplayResult replay(long seed, JsonNode operations) {
        if (seed < 0 || seed > MAX_UINT32) {
            throw new ReplayException("INVALID_SEED", "seed 必须是 0..4294967295 的 uint32",
                    Map.of("seed", seed));
        }
        if (operations == null || !operations.isArray()) {
            throw new ReplayException("INVALID_OPERATION_LOG", "operations 必须是 JSON 数组");
        }
        if (operations.size() != ReplayProtocol.WEEKS) {
            throw new ReplayException("INVALID_OPERATION_LOG", "操作序列必须恰好包含 " + ReplayProtocol.WEEKS + " 周操作",
                    Map.of("expected", ReplayProtocol.WEEKS, "actual", operations.size()));
        }

        long score = 0;
        long quality = 0;
        long fans = 0;
        ArrayNode actionsNode = objectMapper.createArrayNode();
        long productionPurpose = DeterministicRandom.hashText("weekly_production");
        long marketPurpose = DeterministicRandom.hashText("weekly_market");
        long eventPurpose = DeterministicRandom.hashText("weekly_event");

        for (int week = 1; week <= ReplayProtocol.WEEKS; week++) {
            JsonNode opNode = operations.get(week - 1);
            if (opNode == null || !opNode.isObject()) {
                throw new ReplayException("INVALID_OPERATION_LOG", "第 " + week + " 周操作必须是对象",
                        Map.of("week", week));
            }
            JsonNode op = opNode.get("op");
            if (op == null || !op.isTextual() || !ReplayProtocol.OP_ADVANCE_WEEK.equals(op.textValue())) {
                throw new ReplayException("INVALID_OPERATION_LOG", "第 " + week + " 周 op 必须为 advance_week",
                        Map.of("week", week));
            }
            if (opNode.has("week")) {
                JsonNode weekNode = opNode.get("week");
                if (!weekNode.isIntegralNumber() || weekNode.longValue() != week) {
                    throw new ReplayException("INVALID_OPERATION_LOG", "第 " + week + " 周 week 字段与顺序不一致",
                            Map.of("week", week, "actual", weekNode.asText()));
                }
            }
            JsonNode actionNode = opNode.get("action");
            if (actionNode == null || !actionNode.isTextual()
                    || !ReplayProtocol.ACTIONS.contains(actionNode.textValue())) {
                throw new ReplayException("INVALID_OPERATION_LOG",
                        "第 " + week + " 周 action 必须是 produce/train/market/rest 之一",
                        Map.of("week", week));
            }
            String action = actionNode.textValue();

            long base = DeterministicRandom.drawBelow(seed, week, DeterministicRandom.Streams.PRODUCTION,
                    productionPurpose, 0, 1000);
            long market = DeterministicRandom.drawBelow(seed, week, DeterministicRandom.Streams.MARKET,
                    marketPurpose, 0, 1000);
            long event = DeterministicRandom.drawBelow(seed, week, DeterministicRandom.Streams.EVENT,
                    eventPurpose, 0, 1000);

            switch (action) {
                case "produce" -> {
                    score += 100 + base / 2 + quality / 10;
                    quality += 2 + (base % 5);
                    fans += 1 + (market % 3);
                }
                case "train" -> {
                    quality += 5 + (base % 5);
                    score += 20 + quality / 5;
                }
                case "market" -> {
                    score += 30 + market / 2 + fans / 2;
                    fans += 5 + (market % 5);
                }
                case "rest" -> {
                    score += 10;
                    quality = Math.max(0, quality - 1);
                    fans += 1;
                }
                default -> throw new ReplayException("INVALID_OPERATION_LOG", "未知动作: " + action);
            }
            if (event < 100) {
                score += 15;
            }
            actionsNode.add(action);
        }

        ObjectNode state = objectMapper.createObjectNode();
        state.put("protocol", ReplayProtocol.PROTOCOL_ID);
        state.put("rules_version", ReplayProtocol.RULES_VERSION);
        state.put("seed", seed);
        state.put("week", ReplayProtocol.WEEKS);
        state.put("score", score);
        state.put("quality", quality);
        state.put("fans", fans);
        state.set("actions", actionsNode);
        String resultHash = CanonicalJson.sha256Hex(state);
        return new ReplayResult(score, ReplayProtocol.WEEKS, resultHash, state);
    }
}
