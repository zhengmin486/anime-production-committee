package com.animecommittee.cloud.save;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.common.CanonicalJson;
import com.animecommittee.cloud.common.Hashing;
import com.animecommittee.cloud.config.AppProperties;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

@Component
public class SavePayloadValidator {

    private static final Set<String> DERIVED_FIELDS = Set.of(
            "risk", "preview", "company_overview", "week_receipt", "target_effective");

    private final long maxPayloadBytes;

    public SavePayloadValidator(AppProperties properties) {
        this.maxPayloadBytes = properties.getSave().getMaxPayloadBytes();
    }

    public ValidatedPayload validate(JsonNode payload) {
        if (payload == null || !payload.isObject()) {
            throw invalid("payload 必须是 JSON 对象");
        }
        if (payload.isEmpty()) {
            throw invalid("payload 不能为空对象");
        }
        assertNoDerivedFields(payload, "payload");

        String canonical;
        try {
            canonical = CanonicalJson.write(payload);
        } catch (IllegalArgumentException exception) {
            throw invalid(exception.getMessage());
        }
        byte[] bytes = canonical.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > maxPayloadBytes) {
            throw ApiException.payloadTooLarge("SAVE_PAYLOAD_TOO_LARGE", "存档 JSON 超过大小上限",
                    Map.of("details", Map.of("maxPayloadBytes", maxPayloadBytes, "payloadBytes", bytes.length)));
        }

        if (payload.has("state")) {
            validateEnvelope(payload);
        } else {
            validateState(payload);
        }
        return new ValidatedPayload(canonical, Hashing.sha256Hex(canonical), bytes.length);
    }

    private void validateEnvelope(JsonNode envelope) {
        JsonNode version = envelope.get("version");
        if (version == null || !version.isIntegralNumber()) {
            throw invalid("存档信封缺少整数 version");
        }
        if (version.longValue() != 4) {
            throw ApiException.unprocessable("SAVE_VERSION_UNSUPPORTED", "仅支持 V4 存档信封",
                    Map.of("details", Map.of("version", version.longValue())));
        }
        JsonNode savedAt = envelope.get("savedAt");
        if (savedAt == null || !savedAt.isTextual() || !isIsoInstant(savedAt.textValue())) {
            throw invalid("savedAt 必须是合法的 ISO-8601 时间字符串");
        }
        JsonNode rulesVersion = envelope.get("rules_version");
        if (rulesVersion == null || !rulesVersion.isTextual() || rulesVersion.textValue().isBlank()) {
            throw invalid("rules_version 必须是非空字符串");
        }
        JsonNode state = envelope.get("state");
        if (state == null || !state.isObject()) {
            throw invalid("state 必须是 JSON 对象");
        }
        validateState(state);
    }

    private void validateState(JsonNode state) {
        JsonNode version = state.get("version");
        if (version == null || !version.isIntegralNumber()) {
            throw invalid("状态缺少整数 version");
        }
        if (version.longValue() != 4) {
            throw ApiException.unprocessable("SAVE_VERSION_UNSUPPORTED", "仅支持 V4 状态",
                    Map.of("details", Map.of("version", version.longValue())));
        }
        JsonNode seed = state.get("seed");
        if (seed == null || !seed.isIntegralNumber() || seed.bigIntegerValue().signum() < 0
                || seed.bigIntegerValue().compareTo(java.math.BigInteger.valueOf(0xFFFFFFFFL)) > 0) {
            throw invalid("seed 必须是 0..4294967295 的 uint32 整数");
        }
        JsonNode company = state.get("company");
        if (company == null || !company.isObject()) {
            throw invalid("company 必须是 JSON 对象");
        }
        JsonNode week = company.get("week");
        if (week == null || !week.isIntegralNumber() || week.longValue() < 0) {
            throw invalid("company.week 必须是非负整数");
        }
    }

    private void assertNoDerivedFields(JsonNode node, String path) {
        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String name = entry.getKey();
                String childPath = path + "." + name;
                if (DERIVED_FIELDS.contains(name)) {
                    Map<String, Object> details = new LinkedHashMap<>();
                    details.put("field", childPath);
                    throw ApiException.badRequest("INVALID_SAVE_PAYLOAD", "存档不得包含派生字段 " + childPath,
                            Map.of("details", details));
                }
                assertNoDerivedFields(entry.getValue(), childPath);
            }
        } else if (node.isArray()) {
            for (int i = 0; i < node.size(); i++) {
                assertNoDerivedFields(node.get(i), path + "[" + i + "]");
            }
        }
    }

    private static boolean isIsoInstant(String value) {
        try {
            Instant.parse(value);
            return true;
        } catch (DateTimeParseException ignored) {
            try {
                OffsetDateTime.parse(value);
                return true;
            } catch (DateTimeParseException ignoredAgain) {
                return false;
            }
        }
    }

    private static ApiException invalid(String reason) {
        return ApiException.badRequest("INVALID_SAVE_PAYLOAD", reason,
                Map.of("details", Map.of("reason", reason)));
    }

    public record ValidatedPayload(String canonicalJson, String sha256, long bytes) {
    }
}
