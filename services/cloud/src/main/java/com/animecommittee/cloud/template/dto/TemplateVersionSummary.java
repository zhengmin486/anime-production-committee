package com.animecommittee.cloud.template.dto;

import java.time.Instant;

public record TemplateVersionSummary(
        long version,
        String etag,
        String status,
        int templateCount,
        Instant createdAt,
        Instant updatedAt
) {
}
