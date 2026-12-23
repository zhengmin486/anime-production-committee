package com.animecommittee.cloud.leaderboard.replay;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DeterministicRandomTest {

    @Test
    void hashTextMatchesRepositoryVectors() {
        assertEquals(2166136261L, DeterministicRandom.hashText(""));
        assertEquals(0xe40c292cL, DeterministicRandom.hashText("a"));
        assertEquals(0xbf9cf968L, DeterministicRandom.hashText("foobar"));
        assertEquals(1061707710L, DeterministicRandom.hashText("动画"));
    }

    @Test
    void drawMatchesRepositoryVectors() {
        assertEquals(1014894141L,
                DeterministicRandom.draw(42, 5, DeterministicRandom.Streams.MARKET,
                        DeterministicRandom.hashText("offer_gen"), 3));
        assertEquals(1853398634L, DeterministicRandom.draw(0, 0, 0, 0, 0));
    }

    @Test
    void drawIsDeterministicAndSensitiveToCoordinates() {
        long purpose = DeterministicRandom.hashText("offer_gen");
        long base = DeterministicRandom.draw(42, 5, DeterministicRandom.Streams.MARKET, purpose, 3);
        assertEquals(base, DeterministicRandom.draw(42, 5, DeterministicRandom.Streams.MARKET, purpose, 3));
        assertNotEquals(base, DeterministicRandom.draw(43, 5, DeterministicRandom.Streams.MARKET, purpose, 3));
        assertNotEquals(base, DeterministicRandom.draw(42, 6, DeterministicRandom.Streams.MARKET, purpose, 3));
        assertNotEquals(base, DeterministicRandom.draw(42, 5, DeterministicRandom.Streams.STAFF, purpose, 3));
        assertTrue(base >= 0 && base <= 0xFFFFFFFFL);
    }

    @Test
    void drawBelowUsesModuloAndZeroBound() {
        long purpose = DeterministicRandom.hashText("offer_gen");
        assertEquals(0, DeterministicRandom.drawBelow(42, 5, 4, purpose, 3, 0));
        assertEquals(DeterministicRandom.draw(42, 5, 4, purpose, 3) % 10,
                DeterministicRandom.drawBelow(42, 5, 4, purpose, 3, 10));
    }
}
