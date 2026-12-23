package com.animecommittee.cloud.leaderboard;

import com.animecommittee.cloud.config.AppProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ZSetOperations;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Repository
@ConditionalOnProperty(name = "app.leaderboard.store", havingValue = "redis", matchIfMissing = true)
public class RedisLeaderboardRepository implements LeaderboardRepository {

    private static final String SUBMIT_SCRIPT_TEXT = """
            local current = redis.call('ZSCORE', KEYS[1], ARGV[1])
            if not current then
              redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
              return '1|'
            end
            if tonumber(ARGV[2]) > tonumber(current) then
              redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
              return '1|' .. current
            end
            return '0|' .. current
            """;

    private final StringRedisTemplate redisTemplate;
    private final String keyPrefix;
    private final DefaultRedisScript<String> submitScript;

    public RedisLeaderboardRepository(StringRedisTemplate redisTemplate, AppProperties properties) {
        this.redisTemplate = redisTemplate;
        this.keyPrefix = properties.getLeaderboard().getKeyPrefix();
        this.submitScript = new DefaultRedisScript<>(SUBMIT_SCRIPT_TEXT, String.class);
    }

    @Override
    public SubmitOutcome submitIfHigher(String season, String board, String playerId, long score) {
        String key = key(season, board);
        String result = redisTemplate.execute(submitScript, List.of(key), playerId, Long.toString(score));
        if (result == null) {
            throw new IllegalStateException("Redis 排行榜脚本未返回结果");
        }
        String[] parts = result.split("\\|", 2);
        boolean updated = parts.length > 0 && "1".equals(parts[0]);
        Long previous = parts.length > 1 && !parts[1].isEmpty() ? parseScore(parts[1]) : null;
        long best = updated ? score : (previous == null ? score : previous);
        return new SubmitOutcome(updated, previous, best);
    }

    @Override
    public List<LeaderboardEntry> top(String season, String board, int limit) {
        String key = key(season, board);
        Set<ZSetOperations.TypedTuple<String>> tuples = redisTemplate.opsForZSet().reverseRangeWithScores(key, 0, limit - 1L);
        List<LeaderboardEntry> result = new ArrayList<>();
        if (tuples == null) {
            return result;
        }
        int rank = 1;
        for (ZSetOperations.TypedTuple<String> tuple : tuples) {
            if (tuple == null || tuple.getValue() == null) {
                continue;
            }
            double score = tuple.getScore() == null ? 0 : tuple.getScore();
            result.add(new LeaderboardEntry(rank++, tuple.getValue(), Math.round(score)));
        }
        return result;
    }

    @Override
    public Optional<LeaderboardEntry> rank(String season, String board, String playerId) {
        String key = key(season, board);
        Long rank = redisTemplate.opsForZSet().reverseRank(key, playerId);
        if (rank == null) {
            return Optional.empty();
        }
        Double score = redisTemplate.opsForZSet().score(key, playerId);
        if (score == null) {
            return Optional.empty();
        }
        return Optional.of(new LeaderboardEntry(rank + 1, playerId, Math.round(score)));
    }

    @Override
    public long totalPlayers(String season, String board) {
        Long count = redisTemplate.opsForZSet().zCard(key(season, board));
        return count == null ? 0 : count;
    }

    public String key(String season, String board) {
        return keyPrefix + ":" + season + ":" + board;
    }

    private static long parseScore(String value) {
        try {
            return new BigDecimal(value).longValue();
        } catch (NumberFormatException exception) {
            return Math.round(Double.parseDouble(value));
        }
    }
}
