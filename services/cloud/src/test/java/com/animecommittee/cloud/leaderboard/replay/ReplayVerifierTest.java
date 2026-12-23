package com.animecommittee.cloud.leaderboard.replay;

import com.animecommittee.cloud.config.AppProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ReplayVerifierTest {

    private static final List<String> REFERENCE_ACTIONS = List.of(
            "produce", "train", "produce", "market", "produce", "rest",
            "produce", "train", "market", "produce", "rest", "produce");

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final ReplayVerifier verifier = new ReplayVerifier(objectMapper);

    @Test
    void replaysReferenceVectorMatchingNodeReference() throws Exception {
        JsonNode operations = operations(REFERENCE_ACTIONS);
        ReplayResult result = verifier.replay(42, operations);
        assertEquals(2812L, result.score());
        assertEquals(12, result.week());
        assertEquals("64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b",
                result.resultHash());
        assertEquals(result.resultHash(), verifier.replay(42, operations).resultHash());
    }

    @Test
    void acceptsValidVerification() throws Exception {
        JsonNode operations = operations(REFERENCE_ACTIONS);
        ReplayResult result = verifier.verify(42, operations,
                "64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b", 2812L);
        assertEquals(2812L, result.score());
    }

    @Test
    void rejectsTamperedScore() throws Exception {
        JsonNode operations = operations(REFERENCE_ACTIONS);
        ReplayException error = assertThrows(ReplayException.class,
                () -> verifier.verify(42, operations,
                        "64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b", 999999L));
        assertEquals("REPLAY_SCORE_MISMATCH", error.getCode());
        assertEquals(2812L, error.getDetails().get("recomputedScore"));
    }

    @Test
    void rejectsTamperedHash() throws Exception {
        JsonNode operations = operations(REFERENCE_ACTIONS);
        ReplayException error = assertThrows(ReplayException.class,
                () -> verifier.verify(42, operations, "deadbeef", 2812L));
        assertEquals("REPLAY_HASH_MISMATCH", error.getCode());
        assertEquals("64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b",
                error.getDetails().get("serverResultHash"));
    }

    @Test
    void rejectsWrongSeed() throws Exception {
        JsonNode operations = operations(REFERENCE_ACTIONS);
        ReplayException error = assertThrows(ReplayException.class,
                () -> verifier.verify(43, operations,
                        "64ea2654c38eca45d681c3daa353817ff3f88c9de61d67e588aa036676697a5b", 2812L));
        assertEquals("REPLAY_HASH_MISMATCH", error.getCode());
    }

    @Test
    void rejectsInvalidOperationLog() throws Exception {
        JsonNode shortLog = operations(REFERENCE_ACTIONS.subList(0, 11));
        ReplayException error = assertThrows(ReplayException.class, () -> verifier.replay(42, shortLog));
        assertEquals("INVALID_OPERATION_LOG", error.getCode());

        ArrayNode badAction = objectMapper.createArrayNode();
        for (int i = 1; i <= 12; i++) {
            badAction.addObject().put("op", "advance_week").put("week", i).put("action", "cheat");
        }
        ReplayException actionError = assertThrows(ReplayException.class, () -> verifier.replay(42, badAction));
        assertEquals("INVALID_OPERATION_LOG", actionError.getCode());
    }

    @Test
    void rejectsInvalidSeed() throws Exception {
        JsonNode operations = operations(REFERENCE_ACTIONS);
        ReplayException error = assertThrows(ReplayException.class, () -> verifier.replay(-1, operations));
        assertEquals("INVALID_SEED", error.getCode());
    }

    @Test
    void compressedOperationLogRoundTrips() throws Exception {
        OperationLogCodec codec = new OperationLogCodec(objectMapper, new AppProperties());
        JsonNode operations = operations(REFERENCE_ACTIONS);
        String encoded = codec.encode(operations);
        assertTrue(encoded.length() > 0);
        JsonNode decoded = codec.parseOperations(null, encoded);
        assertEquals(operations, decoded);

        ReplayException both = assertThrows(ReplayException.class,
                () -> codec.parseOperations(operations, encoded));
        assertEquals("INVALID_OPERATION_LOG", both.getCode());
        ReplayException bad = assertThrows(ReplayException.class,
                () -> codec.parseOperations(null, "not-base64"));
        assertEquals("INVALID_OPERATION_LOG", bad.getCode());
    }

    private ArrayNode operations(List<String> actions) {
        ArrayNode array = objectMapper.createArrayNode();
        for (int i = 0; i < actions.size(); i++) {
            array.addObject()
                    .put("op", "advance_week")
                    .put("week", i + 1)
                    .put("action", actions.get(i));
        }
        return array;
    }
}
