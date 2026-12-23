package com.animecommittee.cloud.leaderboard.dto;

import java.util.List;

public record TopResponse(
        String season,
        String board,
        long totalPlayers,
        List<LeaderboardEntryResponse> entries
) {
}
