package com.animecommittee.cloud.leaderboard;

import java.util.List;
import java.util.Optional;

public interface LeaderboardRepository {

    SubmitOutcome submitIfHigher(String season, String board, String playerId, long score);

    List<LeaderboardEntry> top(String season, String board, int limit);

    Optional<LeaderboardEntry> rank(String season, String board, String playerId);

    long totalPlayers(String season, String board);
}
