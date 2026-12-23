package com.animecommittee.cloud.leaderboard;

import com.animecommittee.cloud.AbstractApiIntegrationTest;
import com.animecommittee.cloud.leaderboard.replay.OperationLogCodec;
import com.animecommittee.cloud.leaderboard.replay.ReplayResult;
import com.animecommittee.cloud.leaderboard.replay.ReplayVerifier;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class LeaderboardApiIntegrationTest extends AbstractApiIntegrationTest {

    private static final String REFERENCE_HASH =
            "64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b";
    private static final List<String> REFERENCE_ACTIONS = List.of(
            "produce", "train", "produce", "market", "produce", "rest",
            "produce", "train", "market", "produce", "rest", "produce");

    @Autowired
    private ReplayVerifier replayVerifier;

    @Autowired
    private OperationLogCodec operationLogCodec;

    @Test
    void submitKeepsBestScoreAndServesTopAndRank() throws Exception {
        String board = uniqueBoard();
        ArrayNode referenceOps = operations(REFERENCE_ACTIONS);

        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("player-a", 42, referenceOps, REFERENCE_HASH, 2812, true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.accepted").value(true))
                .andExpect(jsonPath("$.score").value(2812))
                .andExpect(jsonPath("$.bestScore").value(2812))
                .andExpect(jsonPath("$.rank").value(1))
                .andExpect(jsonPath("$.totalPlayers").value(1))
                .andExpect(jsonPath("$.protocol").value("apc-minimal-replay-v1"))
                .andExpect(jsonPath("$.rulesVersion").value("v4-minimal-1"))
                .andExpect(jsonPath("$.resultHash").value(REFERENCE_HASH));

        ReplayResult lower = replayVerifier.replay(42, operations(Collections.nCopies(12, "rest")));
        assertTrue(lower.score() < 2812);
        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("player-a", 42, operations(Collections.nCopies(12, "rest")),
                                lower.resultHash(), lower.score(), true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.accepted").value(false))
                .andExpect(jsonPath("$.score").value(lower.score()))
                .andExpect(jsonPath("$.bestScore").value(2812))
                .andExpect(jsonPath("$.previousBest").value(2812));

        ReplayResult higher = replayVerifier.replay(42, operations(Collections.nCopies(12, "produce")));
        assertTrue(higher.score() > 2812);
        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("player-b", 42, operations(Collections.nCopies(12, "produce")),
                                higher.resultHash(), higher.score(), true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accepted").value(true))
                .andExpect(jsonPath("$.rank").value(1))
                .andExpect(jsonPath("$.totalPlayers").value(2));

        mockMvc.perform(get("/api/leaderboards/season-2026/" + board + "/top").param("limit", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPlayers").value(2))
                .andExpect(jsonPath("$.entries.length()").value(2))
                .andExpect(jsonPath("$.entries[0].rank").value(1))
                .andExpect(jsonPath("$.entries[0].playerId").value("player-b"))
                .andExpect(jsonPath("$.entries[0].score").value(higher.score()))
                .andExpect(jsonPath("$.entries[1].rank").value(2))
                .andExpect(jsonPath("$.entries[1].playerId").value("player-a"))
                .andExpect(jsonPath("$.entries[1].score").value(2812));

        mockMvc.perform(get("/api/leaderboards/season-2026/" + board + "/rank/player-a"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ranked").value(true))
                .andExpect(jsonPath("$.rank").value(2))
                .andExpect(jsonPath("$.score").value(2812))
                .andExpect(jsonPath("$.totalPlayers").value(2));

        mockMvc.perform(get("/api/leaderboards/season-2026/" + board + "/rank/nobody"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("LEADERBOARD_ENTRY_NOT_FOUND"));

        mockMvc.perform(get("/api/leaderboards/season-2026/" + board + "/top").param("limit", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_PARAMETER"));
    }

    @Test
    void rejectsTamperedScoreHashSeedAndInvalidOperations() throws Exception {
        String board = uniqueBoard();
        ArrayNode ops = operations(REFERENCE_ACTIONS);

        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("cheater", 42, ops, REFERENCE_HASH, 999999, true)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("REPLAY_SCORE_MISMATCH"))
                .andExpect(jsonPath("$.error.details.claimedScore").value(999999))
                .andExpect(jsonPath("$.error.details.recomputedScore").value(2812));

        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("cheater", 42, ops, "deadbeef", 2812, true)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("REPLAY_HASH_MISMATCH"))
                .andExpect(jsonPath("$.error.details.serverResultHash").value(REFERENCE_HASH));

        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("cheater", 43, ops, REFERENCE_HASH, 2812, true)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("REPLAY_HASH_MISMATCH"));

        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("cheater", 42, operations(REFERENCE_ACTIONS.subList(0, 11)),
                                REFERENCE_HASH, 2812, true)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_OPERATION_LOG"));

        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submission("cheater", 42, ops, REFERENCE_HASH, 2812, false)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("UNSUPPORTED_REPLAY_PROTOCOL"));

        mockMvc.perform(get("/api/leaderboards/season-2026/" + board + "/top"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPlayers").value(0))
                .andExpect(jsonPath("$.entries.length()").value(0));
    }

    @Test
    void acceptsCompressedOperationLog() throws Exception {
        String board = uniqueBoard();
        String compressed = operationLogCodec.encode(operations(REFERENCE_ACTIONS));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("playerId", "player-compressed");
        body.put("seed", 42);
        body.put("operationLog", compressed);
        body.put("clientResultHash", REFERENCE_HASH);
        body.put("claimedScore", 2812);
        mockMvc.perform(post("/api/leaderboards/season-2026/" + board + "/scores")
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.accepted").value(true))
                .andExpect(jsonPath("$.score").value(2812));
    }

    private String uniqueBoard() {
        return "board-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private ArrayNode operations(List<String> actions) {
        ArrayNode array = objectMapper.createArrayNode();
        for (int i = 0; i < actions.size(); i++) {
            array.addObject()
                    .put("op", "advance_week")
                    .put("week", i + 1)
                    .put("action", actions.get(i));
        }
        return array;
    }

    private String submission(String playerId, long seed, JsonNode operations, String hash, long score,
                              boolean includeProtocol) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("playerId", playerId);
        body.put("seed", seed);
        body.put("operations", operations);
        body.put("clientResultHash", hash);
        body.put("claimedScore", score);
        if (includeProtocol) {
            body.put("protocol", "apc-minimal-replay-v1");
            body.put("rulesVersion", "v4-minimal-1");
        } else {
            body.put("protocol", "unknown-protocol");
        }
        return objectMapper.writeValueAsString(body);
    }
}
