package com.animecommittee.cloud.common;

import com.fasterxml.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * 规范化 JSON：对象键按 UTF-16 字典序排序、无空白、仅允许整数/字符串/布尔/null/数组/对象。
 * 与仓库 DOMAIN_ARCHITECTURE §11.4 的 state_hash 思路一致，禁止浮点数。
 */
public final class CanonicalJson {

    private CanonicalJson() {
    }

    public static String write(JsonNode node) {
        StringBuilder out = new StringBuilder();
        append(node, out);
        return out.toString();
    }

    public static byte[] bytes(JsonNode node) {
        return write(node).getBytes(StandardCharsets.UTF_8);
    }

    public static String sha256Hex(JsonNode node) {
        return Hashing.sha256Hex(bytes(node));
    }

    public static String sha256Hex(String canonicalJson) {
        return Hashing.sha256Hex(canonicalJson.getBytes(StandardCharsets.UTF_8));
    }

    private static void append(JsonNode node, StringBuilder out) {
        if (node == null || node.isNull() || node.isMissingNode()) {
            out.append("null");
            return;
        }
        if (node.isBoolean()) {
            out.append(node.booleanValue() ? "true" : "false");
            return;
        }
        if (node.isTextual()) {
            appendString(node.textValue(), out);
            return;
        }
        if (node.isIntegralNumber()) {
            out.append(node.bigIntegerValue().toString());
            return;
        }
        if (node.isNumber()) {
            throw new IllegalArgumentException("规范化 JSON 不允许浮点数: " + node.asText());
        }
        if (node.isArray()) {
            out.append('[');
            for (int i = 0; i < node.size(); i++) {
                if (i > 0) {
                    out.append(',');
                }
                append(node.get(i), out);
            }
            out.append(']');
            return;
        }
        if (node.isObject()) {
            List<String> names = new ArrayList<>();
            Iterator<String> iterator = node.fieldNames();
            while (iterator.hasNext()) {
                names.add(iterator.next());
            }
            Collections.sort(names);
            out.append('{');
            for (int i = 0; i < names.size(); i++) {
                if (i > 0) {
                    out.append(',');
                }
                String name = names.get(i);
                appendString(name, out);
                out.append(':');
                append(node.get(name), out);
            }
            out.append('}');
            return;
        }
        throw new IllegalArgumentException("规范化 JSON 不支持节点类型: " + node.getNodeType());
    }

    private static void appendString(String value, StringBuilder out) {
        out.append('"');
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            switch (ch) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (ch < 0x20) {
                        out.append(String.format("\\u%04x", (int) ch));
                    } else {
                        out.append(ch);
                    }
                }
            }
        }
        out.append('"');
    }

    public static Map<String, Object> sortedMap(Map<String, Object> source) {
        return new java.util.TreeMap<>(source);
    }
}
