package com.animecommittee.cloud.template;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.config.AppProperties;
import com.animecommittee.cloud.template.dto.TemplateItemRequest;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TemplateValidatorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final TemplateValidator validator = new TemplateValidator(new AppProperties(), objectMapper);

    @Test
    void validatesProjectEventResumeAndInfersTypes() throws Exception {
        TemplateItemRequest project = item("pt_test_tv_small", null, """
                {"template_id":"pt_test_tv_small","matrix_cell":"tv_small","scale":"tv","tier":"small",
                 "episode_count":12,"baseline":{"total_work":1000},"source_pool":["manga"],"genre_pool":["action"]}
                """);
        TemplateItemRequest event = item("evt_tpl_test", null, """
                {"template_id":"evt_tpl_test","name_template":"测试事件","category":"personnel",
                 "options_template":[{"id":"a"}],"trigger":{"metric":"max_fatigue"}}
                """);
        TemplateItemRequest resume = item("rt_test", null, """
                {"template_id":"rt_test","profession":"作画","ability_ranges":{"animation":[10,20]}}
                """);
        TemplateValidator.ValidatedBundle bundle = validator.validateBundle("test-season",
                List.of(resume, project, event));
        assertEquals(3, bundle.templates().size());
        assertEquals("event", bundle.templates().get(0).type());
        assertEquals("project", bundle.templates().get(1).type());
        assertEquals("resume", bundle.templates().get(2).type());
        assertEquals(3, bundle.counts().size());
        assertTrue(bundle.etag().startsWith("sha256-"));
        assertEquals(bundle.etag(), validator.validateBundle("test-season",
                List.of(project, event, resume)).etag());
    }

    @Test
    void rejectsDuplicateIdsAndMissingFields() throws Exception {
        TemplateItemRequest project = item("pt_dup", "project", """
                {"template_id":"pt_dup","matrix_cell":"tv_small","scale":"tv","tier":"small",
                 "episode_count":1,"baseline":{},"source_pool":[],"genre_pool":[]}
                """);
        ApiException duplicate = assertThrows(ApiException.class,
                () -> validator.validateBundle("s", List.of(project, project)));
        assertEquals("INVALID_TEMPLATE_BUNDLE", duplicate.getCode());
        assertEquals(HttpStatus.BAD_REQUEST, duplicate.getStatus());

        TemplateItemRequest missingBaseline = item("pt_bad", "project", """
                {"template_id":"pt_bad","matrix_cell":"tv_small","scale":"tv","tier":"small",
                 "episode_count":1,"source_pool":[],"genre_pool":[]}
                """);
        ApiException missing = assertThrows(ApiException.class,
                () -> validator.validateBundle("s", List.of(missingBaseline)));
        assertEquals("INVALID_TEMPLATE_BUNDLE", missing.getCode());

        TemplateItemRequest mismatch = item("pt_other", "project", """
                {"template_id":"pt_dup","matrix_cell":"tv_small","scale":"tv","tier":"small",
                 "episode_count":1,"baseline":{},"source_pool":[],"genre_pool":[]}
                """);
        assertThrows(ApiException.class, () -> validator.validateBundle("s", List.of(mismatch)));
    }

    @Test
    void rejectsEmptyAndOversizedBundles() throws Exception {
        assertThrows(ApiException.class, () -> validator.validateBundle("s", List.of()));

        AppProperties properties = new AppProperties();
        properties.getTemplates().setMaxBundleBytes(40);
        TemplateValidator tiny = new TemplateValidator(properties, objectMapper);
        TemplateItemRequest project = item("pt_big", "project", """
                {"template_id":"pt_big","matrix_cell":"tv_small","scale":"tv","tier":"small",
                 "episode_count":1,"baseline":{},"source_pool":[],"genre_pool":[]}
                """);
        ApiException error = assertThrows(ApiException.class, () -> tiny.validateBundle("s", List.of(project)));
        assertEquals("TEMPLATE_BUNDLE_TOO_LARGE", error.getCode());
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, error.getStatus());
    }

    private TemplateItemRequest item(String id, String type, String payload) throws Exception {
        TemplateItemRequest item = new TemplateItemRequest();
        item.setTemplateId(id);
        item.setType(type);
        item.setPayload(objectMapper.readTree(payload));
        return item;
    }
}
