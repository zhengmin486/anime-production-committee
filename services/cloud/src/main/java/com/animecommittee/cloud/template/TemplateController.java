package com.animecommittee.cloud.template;

import com.animecommittee.cloud.template.dto.TemplateBundleResponse;
import com.animecommittee.cloud.template.dto.TemplatePublishRequest;
import com.animecommittee.cloud.template.dto.TemplateValidationResponse;
import com.animecommittee.cloud.template.dto.TemplateVersionsResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/templates")
public class TemplateController {

    private final TemplateService service;

    public TemplateController(TemplateService service) {
        this.service = service;
    }

    @GetMapping("/active")
    public ResponseEntity<TemplateBundleResponse> active(
            @RequestParam String season,
            @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch,
            @RequestParam(required = false) Long since) {
        TemplateService.ActiveResult result = service.getActive(season, ifNoneMatch, since);
        if (result.notModified()) {
            return ResponseEntity.status(304).header(HttpHeaders.ETAG, result.quotedEtag()).build();
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.ETAG, result.quotedEtag())
                .body(result.bundle());
    }

    @PostMapping("/{season}/validate")
    public ResponseEntity<TemplateValidationResponse> validate(@PathVariable String season,
                                                               @Valid @RequestBody TemplatePublishRequest request) {
        return ResponseEntity.ok(service.validate(season, request));
    }

    @PostMapping("/{season}/publish")
    public ResponseEntity<TemplateBundleResponse> publish(@PathVariable String season,
                                                          @Valid @RequestBody TemplatePublishRequest request) {
        TemplateBundleResponse bundle = service.publish(season, request);
        return ResponseEntity.ok()
                .header(HttpHeaders.ETAG, TemplateService.quoteEtag(bundle.etag()))
                .body(bundle);
    }

    @GetMapping("/{season}/versions")
    public ResponseEntity<TemplateVersionsResponse> versions(@PathVariable String season) {
        return ResponseEntity.ok(service.listVersions(season));
    }

    @GetMapping("/{season}/versions/{version}")
    public ResponseEntity<TemplateBundleResponse> version(@PathVariable String season,
                                                          @PathVariable long version) {
        TemplateBundleResponse bundle = service.getVersion(season, version);
        return ResponseEntity.ok()
                .header(HttpHeaders.ETAG, TemplateService.quoteEtag(bundle.etag()))
                .body(bundle);
    }
}
