package com.animecommittee.cloud.leaderboard;

import com.animecommittee.cloud.config.AppProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.DefaultTypedTuple;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ZSetOperations;
import org.springframework.data.redis.core.script.RedisScript;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RedisLeaderboardRepositoryTest {

    @Mock
    private StringRedisTemplate redisTemplate;

    @Mock
    private ZSetOperations<String, String> zSetOperations;

    private RedisLeaderboardRepository repository;

    @BeforeEach
    void setUp() {
        AppProperties properties = new AppProperties();
        properties.getLeaderboard().setKeyPrefix("apc:leaderboard");
        repository = new RedisLeaderboardRepository(redisTemplate, properties);
    }

    @Test
    void buildsNamespacedKey() {
        assertEquals("apc:leaderboard:season-2026:weekly", repository.key("season-2026", "weekly"));
    }

    @Test
    void submitUsesLuaScriptAndKeepsBestScore() {
        when(redisTemplate.execute(any(RedisScript.class), anyList(), any(Object[].class)))
                .thenReturn("1|100", "0|200");
        SubmitOutcome first = repository.submitIfHigher("s", "b", "p1", 200);
        assertTrue(first.updated());
        assertEquals(100L, first.previousBest());
        assertEquals(200L, first.bestScore());

        SubmitOutcome second = repository.submitIfHigher("s", "b", "p1", 150);
        assertFalse(second.updated());
        assertEquals(200L, second.previousBest());
        assertEquals(200L, second.bestScore());
    }

    @Test
    void topAndRankReadRedisZSet() {
        when(redisTemplate.opsForZSet()).thenReturn(zSetOperations);
        Set<ZSetOperations.TypedTuple<String>> tuples = new LinkedHashSet<>();
        tuples.add(new DefaultTypedTuple<>("p2", 300.0));
        tuples.add(new DefaultTypedTuple<>("p1", 200.0));
        when(zSetOperations.reverseRangeWithScores("apc:leaderboard:s:b", 0L, 9L)).thenReturn(tuples);
        when(zSetOperations.reverseRank("apc:leaderboard:s:b", "p1")).thenReturn(1L);
        when(zSetOperations.score("apc:leaderboard:s:b", "p1")).thenReturn(200.0);
        when(zSetOperations.zCard("apc:leaderboard:s:b")).thenReturn(2L);

        List<LeaderboardEntry> top = repository.top("s", "b", 10);
        assertEquals(2, top.size());
        assertEquals(1, top.get(0).rank());
        assertEquals("p2", top.get(0).playerId());
        assertEquals(300L, top.get(0).score());
        assertEquals(2, top.get(1).rank());
        assertEquals("p1", top.get(1).playerId());

        Optional<LeaderboardEntry> rank = repository.rank("s", "b", "p1");
        assertTrue(rank.isPresent());
        assertEquals(2, rank.get().rank());
        assertEquals(200L, rank.get().score());
        assertEquals(2L, repository.totalPlayers("s", "b"));
    }
}
