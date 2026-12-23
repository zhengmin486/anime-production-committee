package com.animecommittee.cloud.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.List;

@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private final Save save = new Save();
    private final Http http = new Http();
    private final Templates templates = new Templates();
    private final Leaderboard leaderboard = new Leaderboard();
    private final Cors cors = new Cors();

    public Save getSave() {
        return save;
    }

    public Http getHttp() {
        return http;
    }

    public Templates getTemplates() {
        return templates;
    }

    public Leaderboard getLeaderboard() {
        return leaderboard;
    }

    public Cors getCors() {
        return cors;
    }

    public static class Save {
        private long maxPayloadBytes = 2_097_152L;

        public long getMaxPayloadBytes() {
            return maxPayloadBytes;
        }

        public void setMaxPayloadBytes(long maxPayloadBytes) {
            this.maxPayloadBytes = maxPayloadBytes;
        }
    }

    public static class Http {
        private long maxRequestBytes = 4_194_304L;

        public long getMaxRequestBytes() {
            return maxRequestBytes;
        }

        public void setMaxRequestBytes(long maxRequestBytes) {
            this.maxRequestBytes = maxRequestBytes;
        }
    }

    public static class Templates {
        private boolean seedEnabled = true;
        private String seedDir = "";
        private String defaultSeason = "season-2026";
        private long maxBundleBytes = 10_485_760L;

        public boolean isSeedEnabled() {
            return seedEnabled;
        }

        public void setSeedEnabled(boolean seedEnabled) {
            this.seedEnabled = seedEnabled;
        }

        public String getSeedDir() {
            return seedDir;
        }

        public void setSeedDir(String seedDir) {
            this.seedDir = seedDir;
        }

        public String getDefaultSeason() {
            return defaultSeason;
        }

        public void setDefaultSeason(String defaultSeason) {
            this.defaultSeason = defaultSeason;
        }

        public long getMaxBundleBytes() {
            return maxBundleBytes;
        }

        public void setMaxBundleBytes(long maxBundleBytes) {
            this.maxBundleBytes = maxBundleBytes;
        }
    }

    public static class Leaderboard {
        private String store = "redis";
        private String keyPrefix = "apc:leaderboard";
        private int maxTop = 1000;
        private int maxOperationLogBytes = 262_144;

        public String getStore() {
            return store;
        }

        public void setStore(String store) {
            this.store = store;
        }

        public String getKeyPrefix() {
            return keyPrefix;
        }

        public void setKeyPrefix(String keyPrefix) {
            this.keyPrefix = keyPrefix;
        }

        public int getMaxTop() {
            return maxTop;
        }

        public void setMaxTop(int maxTop) {
            this.maxTop = maxTop;
        }

        public int getMaxOperationLogBytes() {
            return maxOperationLogBytes;
        }

        public void setMaxOperationLogBytes(int maxOperationLogBytes) {
            this.maxOperationLogBytes = maxOperationLogBytes;
        }
    }

    public static class Cors {
        private List<String> allowedOrigins = new ArrayList<>(List.of("http://localhost:5173", "http://localhost:4173"));

        public List<String> getAllowedOrigins() {
            return allowedOrigins;
        }

        public void setAllowedOrigins(List<String> allowedOrigins) {
            this.allowedOrigins = allowedOrigins;
        }
    }
}
