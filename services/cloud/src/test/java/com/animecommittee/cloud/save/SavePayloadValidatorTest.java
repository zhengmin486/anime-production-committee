package com.animecommittee.cloud.save;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.config.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SavePayloadValidatorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void acceptsRawV4State() throws Exception {
        SavePayloadValidator validator = new SavePayloadValidator(new AppProperties());
        SavePayloadValidator.ValidatedPayload result = validator.validate(
                objectMapper.readTree("{\"version\":4,\"seed\":42,\"company\":{\"week\":0}}"));
        assertEquals(64, result.sha256().length());
        assertTrue(result.bytes() > 0);
        assertTrue(result.canonicalJson().contains("\"version\":4"));
    }

    @Test
    void acceptsV4SaveEnvelope() throws Exception {
        SavePayloadValidator validator = new SavePayloadValidator(new AppProperties());
        SavePayloadValidator.ValidatedPayload result = validator.validate(objectMapper.readTree("""
                {"version":4,"savedAt":"2026-12-23T00:00:00Z","rules_version":"v4",
                 "state":{"version":4,"seed":42,"company":{"week":1}}}
                """));
        assertTrue(result.canonicalJson().contains("\"state\""));
    }

    @Test
    void rejectsDerivedFields() throws Exception {
        SavePayloadValidator validator = new SavePayloadValidator(new AppProperties());
        ApiException error = assertThrows(ApiException.class, () -> validator.validate(objectMapper.readTree("""
                {"version":4,"seed":42,"company":{"week":0},"preview":{"x":1}}
                """)));
        assertEquals("INVALID_SAVE_PAYLOAD", error.getCode());
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatus());
    }

    @Test
    void rejectsUnsupportedVersion() throws Exception {
        SavePayloadValidator validator = new SavePayloadValidator(new AppProperties());
        ApiException error = assertThrows(ApiException.class, () -> validator.validate(objectMapper.readTree("""
                {"version":3,"savedAt":"2026-12-23T00:00:00Z","rules_version":"v3",
                 "state":{"version":3,"seed":42,"company":{"week":0}}}
                """)));
        assertEquals("SAVE_VERSION_UNSUPPORTED", error.getCode());
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, error.getStatus());
    }

    @Test
    void rejectsOversizedPayload() throws Exception {
        AppProperties properties = new AppProperties();
        properties.getSave().setMaxPayloadBytes(80);
        SavePayloadValidator validator = new SavePayloadValidator(properties);
        ApiException error = assertThrows(ApiException.class, () -> validator.validate(objectMapper.readTree("""
                {"version":4,"seed":42,"company":{"week":0,"name":"this-is-a-very-long-company-name-that-exceeds-limit"}}
                """)));
        assertEquals("SAVE_PAYLOAD_TOO_LARGE", error.getCode());
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, error.getStatus());
    }

    @Test
    void rejectsNonObjectAndMalformedState() throws Exception {
        SavePayloadValidator validator = new SavePayloadValidator(new AppProperties());
        assertThrows(ApiException.class, () -> validator.validate(objectMapper.readTree("[1,2,3]")));
        assertThrows(ApiException.class, () -> validator.validate(objectMapper.readTree("{}")));
        assertThrows(ApiException.class, () -> validator.validate(objectMapper.readTree(
                "{\"version\":4,\"seed\":42}")));
    }
}
