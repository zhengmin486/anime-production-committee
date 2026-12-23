package com.animecommittee.cloud.template.dto;

import java.time.Instant;
import java.util.List;

public record TemplateBundleResponse(
        String seasonId,
        long version,
        String etag,
        String status,
        int templateCount,
        Instant updatedAt,
        List<TemplateItemResponse> templates
) {
}
