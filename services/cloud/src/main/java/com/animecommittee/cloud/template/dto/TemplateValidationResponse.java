package com.animecommittee.cloud.template.dto;

import java.util.Map;

public record TemplateValidationResponse(
        boolean valid,
        String seasonId,
        int templateCount,
        String etag,
        Map<String, Integer> counts
) {
}
