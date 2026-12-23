package com.animecommittee.cloud.template;

import java.time.Instant;

public record TemplateRow(
        String seasonId,
        long version,
        String templateId,
        String templateType,
        String etag,
        String status,
        String payload,
        Instant updatedAt
) {
}
