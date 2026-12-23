package com.animecommittee.cloud.save;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.common.ValidationUtils;
import com.animecommittee.cloud.save.dto.SaveListResponse;
import com.animecommittee.cloud.save.dto.SaveRecordResponse;
import com.animecommittee.cloud.save.dto.SaveUploadRequest;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class SaveService {

    private final SaveRepository repository;
    private final SavePayloadValidator validator;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;

    public SaveService(SaveRepository repository, SavePayloadValidator validator, ObjectMapper objectMapper,
                       PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.validator = validator;
        this.objectMapper = objectMapper;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    public SaveRecordResponse upload(String playerId, String slot, SaveUploadRequest request) {
        String pid = ValidationUtils.requirePlayerId(playerId);
        String normalizedSlot = ValidationUtils.requireSlot(slot);
        String deviceId = ValidationUtils.normalizeDeviceId(request.getDeviceId());
        SavePayloadValidator.ValidatedPayload payload = validator.validate(request.getPayload());
        long baseVersion = request.getBaseVersion();
        Instant now = Instant.now();

        if (baseVersion == 0) {
            try {
                SaveRow created = transactionTemplate.execute(status -> {
                    Optional<SaveRow> existing = repository.findByPlayerAndSlot(pid, normalizedSlot);
                    if (existing.isPresent()) {
                        throw conflict(existing.get(), pid, normalizedSlot, baseVersion, payload, deviceId);
                    }
                    SaveRow row = new SaveRow(UUID.randomUUID().toString(), pid, normalizedSlot, 1,
                            payload.canonicalJson(), payload.sha256(), payload.bytes(), deviceId, now, now);
                    repository.insert(row);
                    return row;
                });
                return toResponse(created, true);
            } catch (DuplicateKeyException exception) {
                SaveRow existing = repository.findByPlayerAndSlot(pid, normalizedSlot).orElse(null);
                if (existing != null) {
                    throw conflict(existing, pid, normalizedSlot, baseVersion, payload, deviceId);
                }
                throw new ApiException(HttpStatus.CONFLICT, "SAVE_CONFLICT", "并发创建存档冲突，请重试");
            }
        }

        SaveRow updated = transactionTemplate.execute(status -> {
            int rows = repository.updateConditional(pid, normalizedSlot, baseVersion, payload.canonicalJson(),
                    payload.sha256(), payload.bytes(), deviceId, now);
            if (rows == 0) {
                return null;
            }
            return repository.findByPlayerAndSlot(pid, normalizedSlot).orElse(null);
        });
        if (updated != null) {
            return toResponse(updated, true);
        }

        SaveRow existing = repository.findByPlayerAndSlot(pid, normalizedSlot).orElse(null);
        if (existing == null) {
            throw ApiException.notFound("SAVE_NOT_FOUND", "云端存档不存在，无法基于版本 " + baseVersion + " 更新");
        }
        throw conflict(existing, pid, normalizedSlot, baseVersion, payload, deviceId);
    }

    public SaveRecordResponse get(String playerId, String slot) {
        String pid = ValidationUtils.requirePlayerId(playerId);
        String normalizedSlot = ValidationUtils.requireSlot(slot);
        SaveRow row = repository.findByPlayerAndSlot(pid, normalizedSlot)
                .orElseThrow(() -> ApiException.notFound("SAVE_NOT_FOUND", "云端存档不存在"));
        return toResponse(row, true);
    }

    public SaveListResponse list(String playerId, boolean includePayload) {
        String pid = ValidationUtils.requirePlayerId(playerId);
        List<SaveRecordResponse> saves = new ArrayList<>();
        for (SaveRow row : repository.findByPlayer(pid)) {
            saves.add(toResponse(row, includePayload));
        }
        return new SaveListResponse(pid, saves);
    }

    public void delete(String playerId, String slot, Long baseVersion) {
        String pid = ValidationUtils.requirePlayerId(playerId);
        String normalizedSlot = ValidationUtils.requireSlot(slot);
        if (baseVersion != null && baseVersion < 0) {
            throw ApiException.badRequest("INVALID_PARAMETER", "baseVersion 不能为负数",
                    Map.of("details", Map.of("field", "baseVersion")));
        }
        if (baseVersion == null) {
            int rows = repository.deleteByPlayerAndSlot(pid, normalizedSlot);
            if (rows == 0) {
                throw ApiException.notFound("SAVE_NOT_FOUND", "云端存档不存在");
            }
            return;
        }
        int rows = repository.deleteByPlayerAndSlotAndVersion(pid, normalizedSlot, baseVersion);
        if (rows == 1) {
            return;
        }
        SaveRow existing = repository.findByPlayerAndSlot(pid, normalizedSlot).orElse(null);
        if (existing == null) {
            throw ApiException.notFound("SAVE_NOT_FOUND", "云端存档不存在");
        }
        throw conflict(existing, pid, normalizedSlot, baseVersion, null, null);
    }

    private ApiException conflict(SaveRow server, String playerId, String slot, long baseVersion,
                                  SavePayloadValidator.ValidatedPayload clientPayload, String deviceId) {
        Map<String, Object> serverView = new LinkedHashMap<>();
        serverView.put("id", server.id());
        serverView.put("version", server.version());
        serverView.put("updatedAt", server.updatedAt().toString());
        serverView.put("payloadSha256", server.payloadSha256());
        serverView.put("payloadBytes", server.payloadBytes());
        serverView.put("deviceId", server.deviceId());

        Map<String, Object> clientView = new LinkedHashMap<>();
        clientView.put("baseVersion", baseVersion);
        clientView.put("version", baseVersion);
        if (clientPayload != null) {
            clientView.put("payloadSha256", clientPayload.sha256());
            clientView.put("payloadBytes", clientPayload.bytes());
        }
        clientView.put("deviceId", deviceId);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("playerId", playerId);
        details.put("slot", slot);
        details.put("server", serverView);
        details.put("client", clientView);
        return ApiException.conflict("SAVE_VERSION_CONFLICT",
                "存档版本冲突：服务器当前版本 " + server.version() + "，客户端基于版本 " + baseVersion
                        + "；请选择以本地覆盖（携带服务器最新 version 重试）或使用云端存档",
                details);
    }

    private SaveRecordResponse toResponse(SaveRow row, boolean includePayload) {
        JsonNode payload = null;
        if (includePayload) {
            try {
                payload = objectMapper.readTree(row.payload());
            } catch (JsonProcessingException exception) {
                throw new IllegalStateException("云端存档 JSON 损坏: " + row.id(), exception);
            }
        }
        return new SaveRecordResponse(row.id(), row.playerId(), row.slot(), row.version(), row.deviceId(),
                row.updatedAt(), row.payloadSha256(), row.payloadBytes(), payload);
    }
}
