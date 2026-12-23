package com.animecommittee.cloud.save;

import com.animecommittee.cloud.AbstractApiIntegrationTest;
import com.animecommittee.cloud.common.CanonicalJson;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SaveApiIntegrationTest extends AbstractApiIntegrationTest {

    @BeforeEach
    void cleanSaves() {
        jdbcTemplate.update("DELETE FROM cloud_saves");
    }

    @Test
    void uploadUpdateConflictRetryAndDeleteFlow() throws Exception {
        JsonNode payload0 = state(0);
        String createBody = body(0L, payload0, "device-a");
        MvcResult created = mockMvc.perform(put("/api/saves/player-1/main")
                        .contentType(MediaType.APPLICATION_JSON).content(createBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.playerId").value("player-1"))
                .andExpect(jsonPath("$.slot").value("main"))
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.deviceId").value("device-a"))
                .andExpect(jsonPath("$.payloadSha256").isString())
                .andExpect(jsonPath("$.updatedAt").exists())
                .andExpect(jsonPath("$.payload.version").value(4))
                .andReturn();
        String sha0 = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("payloadSha256").asText();
        assertEquals(CanonicalJson.sha256Hex(payload0), sha0);

        JsonNode payload1 = state(1);
        mockMvc.perform(put("/api/saves/player-1/main")
                        .contentType(MediaType.APPLICATION_JSON).content(body(1L, payload1, "device-b")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.deviceId").value("device-b"));

        JsonNode stalePayload = state(2);
        MvcResult conflict = mockMvc.perform(put("/api/saves/player-1/main")
                        .contentType(MediaType.APPLICATION_JSON).content(body(1L, stalePayload, "device-c")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("SAVE_VERSION_CONFLICT"))
                .andExpect(jsonPath("$.error.server.version").value(2))
                .andExpect(jsonPath("$.error.server.updatedAt").exists())
                .andExpect(jsonPath("$.error.server.payloadSha256").isString())
                .andExpect(jsonPath("$.error.client.baseVersion").value(1))
                .andExpect(jsonPath("$.error.client.version").value(1))
                .andExpect(jsonPath("$.error.client.payloadSha256").value(CanonicalJson.sha256Hex(stalePayload)))
                .andReturn();
        assertEquals("SAVE_VERSION_CONFLICT", objectMapper.readTree(
                conflict.getResponse().getContentAsString(StandardCharsets.UTF_8)).path("error").path("code").asText());

        mockMvc.perform(put("/api/saves/player-1/main")
                        .contentType(MediaType.APPLICATION_JSON).content(body(2L, stalePayload, "device-c")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(3))
                .andExpect(jsonPath("$.payload.company.week").value(2));

        mockMvc.perform(get("/api/saves/player-1/main"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(3))
                .andExpect(jsonPath("$.payload.company.week").value(2));

        mockMvc.perform(get("/api/saves/player-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.playerId").value("player-1"))
                .andExpect(jsonPath("$.saves.length()").value(1))
                .andExpect(jsonPath("$.saves[0].slot").value("main"))
                .andExpect(jsonPath("$.saves[0].version").value(3))
                .andExpect(jsonPath("$.saves[0].payload").doesNotExist());

        mockMvc.perform(get("/api/saves/player-1").param("includePayload", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saves[0].payload.company.week").value(2));

        mockMvc.perform(delete("/api/saves/player-1/main").param("baseVersion", "2"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("SAVE_VERSION_CONFLICT"));

        mockMvc.perform(delete("/api/saves/player-1/main").param("baseVersion", "3"))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/saves/player-1/main"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("SAVE_NOT_FOUND"));
    }

    @Test
    void rejectsInvalidPayloadsAndParameters() throws Exception {
        mockMvc.perform(put("/api/saves/player-2/main")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseVersion\":0,\"payload\":{\"foo\":\"bar\"}}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_SAVE_PAYLOAD"));

        mockMvc.perform(put("/api/saves/player-2/main")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseVersion\":0,\"payload\":{\"version\":4,\"seed\":1,"
                                + "\"company\":{\"week\":0},\"preview\":{}}}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_SAVE_PAYLOAD"));

        mockMvc.perform(put("/api/saves/player-2/main")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseVersion\":0,\"payload\":{\"version\":3,\"savedAt\":\"2026-12-23T00:00:00Z\","
                                + "\"rules_version\":\"v3\",\"state\":{\"version\":3,\"seed\":1,"
                                + "\"company\":{\"week\":0}}}}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("SAVE_VERSION_UNSUPPORTED"));

        mockMvc.perform(put("/api/saves/player-2/main")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"payload\":{\"version\":4,\"seed\":1,\"company\":{\"week\":0}}}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"));

        mockMvc.perform(put("/api/saves/player-2/main")
                        .contentType(MediaType.APPLICATION_JSON).content("{bad json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_JSON"));

        mockMvc.perform(get("/api/saves/player-2/missing"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("SAVE_NOT_FOUND"));
    }

    private JsonNode state(int week) throws Exception {
        return objectMapper.readTree("{\"version\":4,\"seed\":42,\"company\":{\"week\":" + week + "}}");
    }

    private String body(long baseVersion, JsonNode payload, String deviceId) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("baseVersion", baseVersion);
        body.put("payload", payload);
        body.put("deviceId", deviceId);
        return objectMapper.writeValueAsString(body);
    }
}
