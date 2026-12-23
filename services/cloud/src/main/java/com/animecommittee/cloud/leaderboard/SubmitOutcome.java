package com.animecommittee.cloud.leaderboard;

public record SubmitOutcome(boolean updated, Long previousBest, long bestScore) {
}
