package com.animecommittee.cloud.leaderboard.replay;

import java.util.LinkedHashMap;
import java.util.Map;

public class ReplayException extends RuntimeException {

    private final String code;
    private final Map<String, Object> details;

    public ReplayException(String code, String message) {
        this(code, message, Map.of());
    }

    public ReplayException(String code, String message, Map<String, Object> details) {
        super(message);
        this.code = code;
        this.details = details == null ? Map.of() : new LinkedHashMap<>(details);
    }

    public String getCode() {
        return code;
    }

    public Map<String, Object> getDetails() {
        return details;
    }
}
