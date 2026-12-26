package com.animecommittee.cloud.template;

import com.animecommittee.cloud.AbstractApiIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TemplateApiIntegrationTest extends AbstractApiIntegrationTest {

    @Autowired
    private TemplateService templateService;

    @Test
    void seedImportIsIdempotentAndActiveSupportsEtagAndSince() throws Exception {
        MvcResult active = mockMvc.perform(get("/api/templates/active").param("season", "season-2026"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.seasonId").value("season-2026"))
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.templateCount").value(104))
                .andExpect(header().exists(HttpHeaders.ETAG))
                .andReturn();

        JsonNode root = objectMapper.readTree(active.getResponse().getContentAsString(StandardCharsets.UTF_8));
        JsonNode templates = root.get("templates");
        assertEquals(104, templates.size());
        int projects = 0;
        int events = 0;
        int resumes = 0;
        for (JsonNode template : templates) {
            switch (template.get("type").asText()) {
                case "project" -> projects++;
                case "event" -> events++;
                case "resume" -> resumes++;
                default -> throw new AssertionError("unexpected type");
            }
        }
        assertEquals(48, projects);
        assertEquals(32, events);
        assertEquals(24, resumes);
        String etag = root.get("etag").asText();
        assertTrue(etag.startsWith("sha256-"));
        assertEquals("\"" + etag + "\"", active.getResponse().getHeader(HttpHeaders.ETAG));

        mockMvc.perform(get("/api/templates/active").param("season", "season-2026")
                        .header(HttpHeaders.IF_NONE_MATCH, "\"" + etag + "\""))
                .andExpect(status().isNotModified())
                .andExpect(header().string(HttpHeaders.ETAG, "\"" + etag + "\""));
        mockMvc.perform(get("/api/templates/active").param("season", "season-2026").param("since", "1"))
                .andExpect(status().isNotModified());
        mockMvc.perform(get("/api/templates/active").param("season", "season-2026").param("since", "0"))
                .andExpect(status().isOk());

        templateService.seedFromRepository("season-2026");
        mockMvc.perform(get("/api/templates/season-2026/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versions.length()").value(1))
                .andExpect(jsonPath("$.versions[0].version").value(1));
    }

    @Test
    void publishValidatesAtomicallyAndKeepsOldVersions() throws Exception {
        String season = "test-publish";
        String projectBody = objectMapper.writeValueAsString(Map.of("templates",
                List.of(projectItem("pt_test_small", "tv_small", "tv", "small"))));

        mockMvc.perform(post("/api/templates/" + season + "/validate")
                        .contentType(MediaType.APPLICATION_JSON).content(projectBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(true))
                .andExpect(jsonPath("$.templateCount").value(1))
                .andExpect(jsonPath("$.etag").isString());

        mockMvc.perform(post("/api/templates/" + season + "/publish")
                        .contentType(MediaType.APPLICATION_JSON).content(projectBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.templateCount").value(1))
                .andExpect(jsonPath("$.templates[0].templateId").value("pt_test_small"))
                .andExpect(jsonPath("$.templates[0].payload.matrix_cell").value("tv_small"))
                .andExpect(header().exists(HttpHeaders.ETAG));

        mockMvc.perform(get("/api/templates/active").param("season", season))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.templates[0].templateId").value("pt_test_small"));

        List<Map<String, Object>> twoItems = new ArrayList<>();
        twoItems.add(projectItem("pt_test_small", "tv_small", "tv", "small"));
        twoItems.add(eventItem("evt_test_event"));
        Map<String, Object> publishV2 = new LinkedHashMap<>();
        publishV2.put("templates", twoItems);
        publishV2.put("expectedVersion", 1);
        mockMvc.perform(post("/api/templates/" + season + "/publish")
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(publishV2)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.templateCount").value(2));

        mockMvc.perform(get("/api/templates/" + season + "/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versions.length()").value(2))
                .andExpect(jsonPath("$.versions[0].version").value(2))
                .andExpect(jsonPath("$.versions[0].status").value("active"))
                .andExpect(jsonPath("$.versions[1].version").value(1))
                .andExpect(jsonPath("$.versions[1].status").value("draft"));

        mockMvc.perform(get("/api/templates/" + season + "/versions/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.status").value("draft"))
                .andExpect(jsonPath("$.templateCount").value(1));

        String invalidBody = objectMapper.writeValueAsString(Map.of("templates",
                List.of(Map.of("templateId", "pt_bad", "type", "project",
                        "payload", Map.of("template_id", "pt_bad", "matrix_cell", "tv_small",
                                "scale", "tv", "tier", "small", "episode_count", 1,
                                "source_pool", List.of("manga"), "genre_pool", List.of("action"))))));
        mockMvc.perform(post("/api/templates/" + season + "/publish")
                        .contentType(MediaType.APPLICATION_JSON).content(invalidBody))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_TEMPLATE_BUNDLE"));

        mockMvc.perform(get("/api/templates/active").param("season", season))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.templates.length()").value(2));

        Map<String, Object> stale = new LinkedHashMap<>();
        stale.put("templates", List.of(projectItem("pt_test_small", "tv_small", "tv", "small")));
        stale.put("expectedVersion", 1);
        mockMvc.perform(post("/api/templates/" + season + "/publish")
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(stale)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("TEMPLATE_VERSION_CONFLICT"));

        mockMvc.perform(get("/api/templates/active").param("season", season))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2));
    }

    private Map<String, Object> projectItem(String templateId, String matrixCell, String scale, String tier) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("template_id", templateId);
        payload.put("matrix_cell", matrixCell);
        payload.put("scale", scale);
        payload.put("tier", tier);
        payload.put("episode_count", 12);
        payload.put("baseline", Map.of("total_work", 1000));
        payload.put("source_pool", List.of("manga"));
        payload.put("genre_pool", List.of("action"));
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("templateId", templateId);
        item.put("type", "project");
        item.put("payload", payload);
        return item;
    }

    private Map<String, Object> eventItem(String templateId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("template_id", templateId);
        payload.put("name_template", "测试事件");
        payload.put("category", "personnel");
        payload.put("options_template", List.of(Map.of("id", "a")));
        payload.put("trigger", Map.of("metric", "max_fatigue"));
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("templateId", templateId);
        item.put("type", "event");
        item.put("payload", payload);
        return item;
    }
}
