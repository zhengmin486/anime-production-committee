package com.animecommittee.cloud.leaderboard.dto;

public record ScoreSubmissionResponse(
        String season,
        String board,
        String playerId,
        boolean verified,
        boolean accepted,
        long score,
        long bestScore,
        Long previousBest,
        long rank,
        long totalPlayers,
        long seed,
        String resultHash,
        String protocol,
        String rulesVersion,
        int week
) {
}
