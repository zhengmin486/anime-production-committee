package com.animecommittee.cloud.leaderboard.replay;

import com.animecommittee.cloud.common.CanonicalJson;
import com.animecommittee.cloud.config.AppProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

@Component
public class OperationLogCodec {

    private final ObjectMapper objectMapper;
    private final int maxBytes;

    public OperationLogCodec(ObjectMapper objectMapper, AppProperties properties) {
        this.objectMapper = objectMapper;
        this.maxBytes = properties.getLeaderboard().getMaxOperationLogBytes();
    }

    public JsonNode parseOperations(JsonNode operations, String operationLog) {
        boolean hasOperations = operations != null && !operations.isNull();
        boolean hasLog = operationLog != null && !operationLog.isBlank();
        if (hasOperations && hasLog) {
            throw new ReplayException("INVALID_OPERATION_LOG", "operations 与 operationLog 只能提供一个");
        }
        if (hasOperations) {
            if (!operations.isArray()) {
                throw new ReplayException("INVALID_OPERATION_LOG", "operations 必须是 JSON 数组");
            }
            checkSize(CanonicalJson.bytes(operations).length);
            return operations;
        }
        if (!hasLog) {
            throw new ReplayException("INVALID_OPERATION_LOG", "必须提供 operations 或 operationLog");
        }
        byte[] compressed;
        try {
            compressed = Base64.getDecoder().decode(operationLog.trim());
        } catch (IllegalArgumentException exception) {
            throw new ReplayException("INVALID_OPERATION_LOG", "operationLog 不是合法 Base64",
                    Map.of("reason", "base64"));
        }
        checkSize(compressed.length);
        byte[] decompressed = gunzip(compressed);
        checkSize(decompressed.length);
        try {
            JsonNode node = objectMapper.readTree(decompressed);
            if (node == null || !node.isArray()) {
                throw new ReplayException("INVALID_OPERATION_LOG", "operationLog 解压后必须是 JSON 数组");
            }
            return node;
        } catch (IOException exception) {
            throw new ReplayException("INVALID_OPERATION_LOG", "operationLog 解压后不是合法 JSON",
                    Map.of("reason", "json"));
        }
    }

    public String encode(JsonNode operations) {
        try {
            byte[] json = objectMapper.writeValueAsBytes(operations);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try (GZIPOutputStream gzip = new GZIPOutputStream(buffer)) {
                gzip.write(json);
            }
            return Base64.getEncoder().encodeToString(buffer.toByteArray());
        } catch (IOException exception) {
            throw new IllegalStateException("压缩操作日志失败", exception);
        }
    }

    private byte[] gunzip(byte[] compressed) {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        try (GZIPInputStream gzip = new GZIPInputStream(new ByteArrayInputStream(compressed))) {
            int read;
            while ((read = gzip.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                if (output.size() > maxBytes) {
                    throw new ReplayException("OPERATION_LOG_TOO_LARGE", "操作日志解压后超过大小上限",
                            Map.of("maxBytes", maxBytes));
                }
            }
        } catch (IOException exception) {
            throw new ReplayException("INVALID_OPERATION_LOG", "operationLog 不是合法 GZIP 数据",
                    Map.of("reason", "gzip"));
        }
        return output.toByteArray();
    }

    private void checkSize(int bytes) {
        if (bytes > maxBytes) {
            throw new ReplayException("OPERATION_LOG_TOO_LARGE", "操作日志超过大小上限",
                    Map.of("maxBytes", maxBytes, "actualBytes", bytes));
        }
    }

    public static String plainBase64(String value) {
        return Base64.getEncoder().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }
}
