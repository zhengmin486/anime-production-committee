package com.animecommittee.cloud.leaderboard.dto;

public record RankResponse(
        String season,
        String board,
        String playerId,
        boolean ranked,
        long rank,
        long score,
        long totalPlayers
) {
}
