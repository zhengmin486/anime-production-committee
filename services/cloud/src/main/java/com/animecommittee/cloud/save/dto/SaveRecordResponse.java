package com.animecommittee.cloud.save.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record SaveRecordResponse(
        String id,
        String playerId,
        String slot,
        long version,
        String deviceId,
        Instant updatedAt,
        String payloadSha256,
        long payloadBytes,
        JsonNode payload
) {
}
