package com.animecommittee.cloud.template.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;

public record TemplateItemResponse(
        String seasonId,
        String templateId,
        String type,
        long version,
        String etag,
        String status,
        Instant updatedAt,
        JsonNode payload
) {
}
