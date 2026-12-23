package com.animecommittee.cloud.leaderboard.dto;

public record LeaderboardEntryResponse(long rank, String playerId, long score) {
}
