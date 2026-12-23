package com.animecommittee.cloud.common;

import java.util.Map;
import java.util.regex.Pattern;

public final class ValidationUtils {

    private static final Pattern PLAYER_ID = Pattern.compile("[A-Za-z0-9_.-]{1,128}");
    private static final Pattern SLOT = Pattern.compile("[A-Za-z0-9_.-]{1,64}");
    private static final Pattern SEASON = Pattern.compile("[A-Za-z0-9_.-]{1,64}");
    private static final Pattern BOARD = Pattern.compile("[A-Za-z0-9_.-]{1,64}");
    private static final Pattern TEMPLATE_ID = Pattern.compile("[A-Za-z0-9_.:-]{1,128}");
    private static final Pattern DEVICE_ID = Pattern.compile("[A-Za-z0-9_.:-]{1,128}");

    private ValidationUtils() {
    }

    public static String requirePlayerId(String value) {
        return require(value, PLAYER_ID, "playerId");
    }

    public static String requireSlot(String value) {
        return require(value, SLOT, "slot");
    }

    public static String requireSeason(String value) {
        return require(value, SEASON, "season");
    }

    public static String requireBoard(String value) {
        return require(value, BOARD, "board");
    }

    public static String requireTemplateId(String value) {
        return require(value, TEMPLATE_ID, "templateId");
    }

    public static String normalizeDeviceId(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return require(value.trim(), DEVICE_ID, "deviceId");
    }

    private static String require(String value, Pattern pattern, String field) {
        if (value == null || !pattern.matcher(value).matches()) {
            throw ApiException.badRequest("INVALID_PARAMETER", field + " 格式非法",
                    Map.of("details", Map.of("field", field)));
        }
        return value;
    }
}
