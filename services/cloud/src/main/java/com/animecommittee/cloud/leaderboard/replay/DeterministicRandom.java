package com.animecommittee.cloud.leaderboard.replay;

import java.nio.charset.StandardCharsets;

/**
 * 与仓库 packages/game-core/src/v4/kernel.cpp 和 scripts/lib/coordinate-random.mjs 对齐的
 * 坐标式无状态随机与 FNV-1a 文本哈希。
 */
public final class DeterministicRandom {

    private static final long MASK32 = 0xFFFFFFFFL;

    private DeterministicRandom() {
    }

    public static long hashText(String text) {
        int value = 0x811c9dc5;
        for (byte b : text.getBytes(StandardCharsets.UTF_8)) {
            value ^= (b & 0xFF);
            value *= 0x01000193;
        }
        return Integer.toUnsignedLong(value);
    }

    public static long draw(long seed, int week, int stream, long purpose, int index) {
        long mixed = 0x9E3779B97F4A7C15L;
        mixed ^= (seed & MASK32) * 0x9E3779B97F4A7C15L;
        mixed ^= (((long) week) & MASK32) * 0xC2B2AE3D27D4EB4FL;
        mixed ^= (((long) stream) & MASK32) * 0x165667B19E3779F9L;
        mixed ^= (purpose & MASK32) * 0x27D4EB2F165667C5L;
        mixed ^= (((long) index) & MASK32) * 0x9E3779B185EBCA87L;
        return (splitmix64(mixed) >>> 32) & MASK32;
    }

    public static long drawBelow(long seed, int week, int stream, long purpose, int index, int bound) {
        if (bound <= 0) {
            return 0;
        }
        return draw(seed, week, stream, purpose, index) % bound;
    }

    private static long splitmix64(long value) {
        value += 0x9E3779B97F4A7C15L;
        value = (value ^ (value >>> 30)) * 0xBF58476D1CE4E5B9L;
        value = (value ^ (value >>> 27)) * 0x94D049BB133111EBL;
        return value ^ (value >>> 31);
    }

    public static final class Streams {
        public static final int PRODUCTION = 1;
        public static final int QUALITY = 2;
        public static final int EVENT = 3;
        public static final int MARKET = 4;
        public static final int COMPETITION = 5;
        public static final int PARTNER = 6;
        public static final int STAFF = 7;
        public static final int MISC = 8;

        private Streams() {
        }
    }
}
