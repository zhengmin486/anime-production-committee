package com.animecommittee.cloud.template.dto;

import java.util.List;

public record TemplateVersionsResponse(String seasonId, List<TemplateVersionSummary> versions) {
}
