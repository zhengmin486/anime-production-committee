package com.animecommittee.cloud.template;

import java.time.Instant;

public record VersionRow(
        String seasonId,
        long version,
        String etag,
        String status,
        int templateCount,
        Instant createdAt,
        Instant updatedAt
) {
}
