package com.animecommittee.cloud.leaderboard;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

@Repository
@ConditionalOnProperty(name = "app.leaderboard.store", havingValue = "memory")
public class InMemoryLeaderboardRepository implements LeaderboardRepository {

    private final ConcurrentHashMap<String, ConcurrentHashMap<String, Long>> boards = new ConcurrentHashMap<>();

    @Override
    public SubmitOutcome submitIfHigher(String season, String board, String playerId, long score) {
        ConcurrentHashMap<String, Long> entries = boards.computeIfAbsent(key(season, board), ignored -> new ConcurrentHashMap<>());
        AtomicReference<SubmitOutcome> outcome = new AtomicReference<>();
        entries.compute(playerId, (ignored, existing) -> {
            if (existing == null) {
                outcome.set(new SubmitOutcome(true, null, score));
                return score;
            }
            if (score > existing) {
                outcome.set(new SubmitOutcome(true, existing, score));
                return score;
            }
            outcome.set(new SubmitOutcome(false, existing, existing));
            return existing;
        });
        return outcome.get();
    }

    @Override
    public List<LeaderboardEntry> top(String season, String board, int limit) {
        Map<String, Long> entries = boards.getOrDefault(key(season, board), new ConcurrentHashMap<>());
        List<Map.Entry<String, Long>> snapshot = new ArrayList<>(entries.entrySet());
        snapshot.sort(Comparator.<Map.Entry<String, Long>>comparingLong(Map.Entry::getValue).reversed()
                .thenComparing(Map.Entry::getKey, Comparator.reverseOrder()));
        List<LeaderboardEntry> result = new ArrayList<>();
        for (int i = 0; i < snapshot.size() && i < limit; i++) {
            Map.Entry<String, Long> entry = snapshot.get(i);
            result.add(new LeaderboardEntry(i + 1, entry.getKey(), entry.getValue()));
        }
        return result;
    }

    @Override
    public Optional<LeaderboardEntry> rank(String season, String board, String playerId) {
        Map<String, Long> entries = boards.get(key(season, board));
        if (entries == null) {
            return Optional.empty();
        }
        Long score = entries.get(playerId);
        if (score == null) {
            return Optional.empty();
        }
        long ahead = entries.entrySet().stream()
                .filter(entry -> entry.getValue() > score
                        || (entry.getValue().equals(score) && entry.getKey().compareTo(playerId) > 0))
                .count();
        return Optional.of(new LeaderboardEntry(ahead + 1, playerId, score));
    }

    @Override
    public long totalPlayers(String season, String board) {
        Map<String, Long> entries = boards.get(key(season, board));
        return entries == null ? 0 : entries.size();
    }

    public void clear() {
        boards.clear();
    }

    private static String key(String season, String board) {
        return season + ":" + board;
    }
}
