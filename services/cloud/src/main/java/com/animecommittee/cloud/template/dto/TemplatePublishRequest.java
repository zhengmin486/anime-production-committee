package com.animecommittee.cloud.template.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

public class TemplatePublishRequest {

    @NotEmpty
    @Size(max = 500)
    @Valid
    private List<TemplateItemRequest> templates;

    @Min(0)
    private Long expectedVersion;

    public List<TemplateItemRequest> getTemplates() {
        return templates;
    }

    public void setTemplates(List<TemplateItemRequest> templates) {
        this.templates = templates;
    }

    public Long getExpectedVersion() {
        return expectedVersion;
    }

    public void setExpectedVersion(Long expectedVersion) {
        this.expectedVersion = expectedVersion;
    }
}
