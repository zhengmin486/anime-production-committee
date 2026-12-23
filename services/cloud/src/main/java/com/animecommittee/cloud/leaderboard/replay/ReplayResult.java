package com.animecommittee.cloud.leaderboard.replay;

import com.fasterxml.jackson.databind.JsonNode;

public record ReplayResult(
        long score,
        int week,
        String resultHash,
        JsonNode finalState
) {
}
