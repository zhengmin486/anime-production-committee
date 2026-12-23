package com.animecommittee.cloud.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CanonicalJsonTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void sortsObjectKeysRecursivelyWithoutWhitespace() throws Exception {
        String canonical = CanonicalJson.write(objectMapper.readTree(
                "{\"b\":1,\"a\":{\"z\":true,\"y\":[\"x\",2,null]}}"));
        assertEquals("{\"a\":{\"y\":[\"x\",2,null],\"z\":true},\"b\":1}", canonical);
    }

    @Test
    void escapesStringsConsistently() throws Exception {
        String canonical = CanonicalJson.write(objectMapper.readTree("{\"s\":\"a\\\"b\\\\c\\n动画\"}"));
        assertEquals("{\"s\":\"a\\\"b\\\\c\\n动画\"}", canonical);
    }

    @Test
    void rejectsFloatingPointNumbers() throws Exception {
        assertThrows(IllegalArgumentException.class,
                () -> CanonicalJson.write(objectMapper.readTree("{\"x\":1.5}")));
    }

    @Test
    void sha256MatchesKnownVector() {
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
                Hashing.sha256Hex("abc"));
    }
}
