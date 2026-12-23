package com.animecommittee.cloud.leaderboard.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public class ScoreSubmissionRequest {

    @NotBlank
    @Size(max = 128)
    private String playerId;

    @NotNull
    @Min(0)
    @Max(4294967295L)
    private Long seed;

    private JsonNode operations;

    @Size(max = 262144)
    private String operationLog;

    @NotBlank
    @Size(max = 128)
    private String clientResultHash;

    @NotNull
    @Min(0)
    private Long claimedScore;

    @Size(max = 64)
    private String protocol;

    @Size(max = 64)
    private String rulesVersion;

    public String getPlayerId() {
        return playerId;
    }

    public void setPlayerId(String playerId) {
        this.playerId = playerId;
    }

    public Long getSeed() {
        return seed;
    }

    public void setSeed(Long seed) {
        this.seed = seed;
    }

    public JsonNode getOperations() {
        return operations;
    }

    public void setOperations(JsonNode operations) {
        this.operations = operations;
    }

    public String getOperationLog() {
        return operationLog;
    }

    public void setOperationLog(String operationLog) {
        this.operationLog = operationLog;
    }

    public String getClientResultHash() {
        return clientResultHash;
    }

    public void setClientResultHash(String clientResultHash) {
        this.clientResultHash = clientResultHash;
    }

    public Long getClaimedScore() {
        return claimedScore;
    }

    public void setClaimedScore(Long claimedScore) {
        this.claimedScore = claimedScore;
    }

    public String getProtocol() {
        return protocol;
    }

    public void setProtocol(String protocol) {
        this.protocol = protocol;
    }

    public String getRulesVersion() {
        return rulesVersion;
    }

    public void setRulesVersion(String rulesVersion) {
        this.rulesVersion = rulesVersion;
    }
}
