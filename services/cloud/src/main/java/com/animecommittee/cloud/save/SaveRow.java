package com.animecommittee.cloud.save;

import java.time.Instant;

public record SaveRow(
        String id,
        String playerId,
        String slot,
        long version,
        String payload,
        String payloadSha256,
        long payloadBytes,
        String deviceId,
        Instant createdAt,
        Instant updatedAt
) {
}
