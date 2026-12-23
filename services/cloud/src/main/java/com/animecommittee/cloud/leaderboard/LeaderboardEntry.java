package com.animecommittee.cloud.leaderboard;

public record LeaderboardEntry(long rank, String playerId, long score) {
}
