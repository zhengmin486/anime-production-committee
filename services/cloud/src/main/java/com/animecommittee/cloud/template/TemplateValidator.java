package com.animecommittee.cloud.template;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.common.CanonicalJson;
import com.animecommittee.cloud.common.ValidationUtils;
import com.animecommittee.cloud.config.AppProperties;
import com.animecommittee.cloud.template.dto.TemplateItemRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;

@Component
public class TemplateValidator {

    private static final Pattern TYPE_PATTERN = Pattern.compile("[a-z][a-z0-9_-]{0,31}");

    private final long maxBundleBytes;
    private final ObjectMapper objectMapper;

    public TemplateValidator(AppProperties properties, ObjectMapper objectMapper) {
        this.maxBundleBytes = properties.getTemplates().getMaxBundleBytes();
        this.objectMapper = objectMapper;
    }

    public ValidatedBundle validateBundle(String seasonId, List<TemplateItemRequest> items) {
        String season = ValidationUtils.requireSeason(seasonId);
        if (items == null || items.isEmpty()) {
            throw invalid(null, "templates 不能为空");
        }
        Map<String, ValidatedTemplate> byId = new LinkedHashMap<>();
        Map<String, Integer> counts = new TreeMap<>();
        long totalBytes = 0;

        for (TemplateItemRequest item : items) {
            if (item == null) {
                throw invalid(null, "templates 中存在空条目");
            }
            String templateId = ValidationUtils.requireTemplateId(item.getTemplateId());
            JsonNode payload = item.getPayload();
            if (payload == null || !payload.isObject() || payload.isEmpty()) {
                throw invalid(templateId, "payload 必须是非空 JSON 对象");
            }
            String type = normalizeType(item.getType(), templateId, payload);
            validatePayload(templateId, type, payload);

            String canonical;
            try {
                canonical = CanonicalJson.write(payload);
            } catch (IllegalArgumentException exception) {
                throw invalid(templateId, exception.getMessage());
            }
            long bytes = canonical.getBytes(StandardCharsets.UTF_8).length;
            totalBytes += bytes;
            if (totalBytes > maxBundleBytes) {
                throw ApiException.payloadTooLarge("TEMPLATE_BUNDLE_TOO_LARGE", "模板包超过大小上限",
                        Map.of("details", Map.of("maxBundleBytes", maxBundleBytes, "bundleBytes", totalBytes)));
            }
            if (byId.containsKey(templateId)) {
                throw invalid(templateId, "templateId 重复");
            }
            String etag = "sha256-" + CanonicalJson.sha256Hex(canonical);
            byId.put(templateId, new ValidatedTemplate(templateId, type, payload, canonical, etag));
            counts.merge(type, 1, Integer::sum);
        }

        List<ValidatedTemplate> sorted = new ArrayList<>(byId.values());
        sorted.sort(Comparator.comparing(ValidatedTemplate::templateId));
        ObjectNode bundleNode = objectMapper.createObjectNode();
        bundleNode.put("seasonId", season);
        ArrayNode templatesNode = bundleNode.putArray("templates");
        for (ValidatedTemplate template : sorted) {
            ObjectNode itemNode = templatesNode.addObject();
            itemNode.put("templateId", template.templateId());
            itemNode.put("type", template.type());
            itemNode.set("payload", template.payload());
        }
        String bundleEtag = "sha256-" + CanonicalJson.sha256Hex(bundleNode);
        return new ValidatedBundle(season, bundleEtag, sorted, counts);
    }

    private String normalizeType(String rawType, String templateId, JsonNode payload) {
        String type;
        if (rawType == null || rawType.isBlank()) {
            if (templateId.startsWith("pt_") || payload.has("matrix_cell") || payload.has("baseline")) {
                type = "project";
            } else if (templateId.startsWith("evt_") || payload.has("name_template") || payload.has("options_template")) {
                type = "event";
            } else if (templateId.startsWith("rt_") || payload.has("profession") || payload.has("ability_ranges")) {
                type = "resume";
            } else {
                type = "generic";
            }
        } else {
            type = rawType.trim().toLowerCase(Locale.ROOT);
        }
        if (!TYPE_PATTERN.matcher(type).matches()) {
            throw invalid(templateId, "type 格式非法");
        }
        return type;
    }

    private void validatePayload(String templateId, String type, JsonNode payload) {
        switch (type) {
            case "project" -> {
                ensurePayloadTemplateId(templateId, type, payload);
                requireText(templateId, payload, "matrix_cell");
                requireText(templateId, payload, "scale");
                requireText(templateId, payload, "tier");
                requireObject(templateId, payload, "baseline");
                long episodeCount = requireIntegral(templateId, payload, "episode_count");
                if (episodeCount < 1) {
                    throw invalid(templateId, "episode_count 必须大于等于 1");
                }
                requireArray(templateId, payload, "source_pool");
                requireArray(templateId, payload, "genre_pool");
            }
            case "event" -> {
                ensurePayloadTemplateId(templateId, type, payload);
                requireText(templateId, payload, "name_template");
                requireText(templateId, payload, "category");
                JsonNode options = requireArray(templateId, payload, "options_template");
                if (options.isEmpty()) {
                    throw invalid(templateId, "options_template 不能为空数组");
                }
                requireObject(templateId, payload, "trigger");
            }
            case "resume" -> {
                ensurePayloadTemplateId(templateId, type, payload);
                requireText(templateId, payload, "profession");
                requireObject(templateId, payload, "ability_ranges");
            }
            default -> {
                if (payload.has("template_id")) {
                    ensurePayloadTemplateId(templateId, type, payload);
                }
            }
        }
    }

    private void ensurePayloadTemplateId(String templateId, String type, JsonNode payload) {
        String payloadId = requireText(templateId, payload, "template_id");
        if (!matchesTemplateId(templateId, type, payloadId)) {
            throw invalid(templateId, "payload.template_id 与 templateId 不一致");
        }
    }

    private boolean matchesTemplateId(String templateId, String type, String payloadId) {
        return templateId.equals(payloadId)
                || templateId.equals(type + ":" + payloadId)
                || templateId.endsWith(":" + payloadId);
    }

    private String requireText(String templateId, JsonNode payload, String field) {
        JsonNode node = payload.get(field);
        if (node == null || !node.isTextual() || node.textValue().isBlank()) {
            throw invalid(templateId, "缺少非空字符串字段 " + field);
        }
        return node.textValue();
    }

    private JsonNode requireObject(String templateId, JsonNode payload, String field) {
        JsonNode node = payload.get(field);
        if (node == null || !node.isObject()) {
            throw invalid(templateId, "缺少对象字段 " + field);
        }
        return node;
    }

    private JsonNode requireArray(String templateId, JsonNode payload, String field) {
        JsonNode node = payload.get(field);
        if (node == null || !node.isArray()) {
            throw invalid(templateId, "缺少数组字段 " + field);
        }
        return node;
    }

    private long requireIntegral(String templateId, JsonNode payload, String field) {
        JsonNode node = payload.get(field);
        if (node == null || !node.isIntegralNumber()) {
            throw invalid(templateId, "缺少整数字段 " + field);
        }
        return node.longValue();
    }

    private ApiException invalid(String templateId, String reason) {
        Map<String, Object> details = new LinkedHashMap<>();
        if (templateId != null) {
            details.put("templateId", templateId);
        }
        details.put("reason", reason);
        return ApiException.badRequest("INVALID_TEMPLATE_BUNDLE", reason, Map.of("details", details));
    }

    public record ValidatedTemplate(
            String templateId,
            String type,
            JsonNode payload,
            String canonicalPayload,
            String etag
    ) {
    }

    public record ValidatedBundle(
            String seasonId,
            String etag,
            List<ValidatedTemplate> templates,
            Map<String, Integer> counts
    ) {
    }
}
