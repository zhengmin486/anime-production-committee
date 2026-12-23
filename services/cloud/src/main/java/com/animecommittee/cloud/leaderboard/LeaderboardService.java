package com.animecommittee.cloud.leaderboard;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.common.ValidationUtils;
import com.animecommittee.cloud.config.AppProperties;
import com.animecommittee.cloud.leaderboard.dto.LeaderboardEntryResponse;
import com.animecommittee.cloud.leaderboard.dto.RankResponse;
import com.animecommittee.cloud.leaderboard.dto.ScoreSubmissionRequest;
import com.animecommittee.cloud.leaderboard.dto.ScoreSubmissionResponse;
import com.animecommittee.cloud.leaderboard.dto.TopResponse;
import com.animecommittee.cloud.leaderboard.replay.OperationLogCodec;
import com.animecommittee.cloud.leaderboard.replay.ReplayException;
import com.animecommittee.cloud.leaderboard.replay.ReplayProtocol;
import com.animecommittee.cloud.leaderboard.replay.ReplayResult;
import com.animecommittee.cloud.leaderboard.replay.ReplayVerifier;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class LeaderboardService {

    private final LeaderboardRepository repository;
    private final ReplayVerifier verifier;
    private final OperationLogCodec operationLogCodec;
    private final int maxTop;

    public LeaderboardService(LeaderboardRepository repository, ReplayVerifier verifier,
                              OperationLogCodec operationLogCodec, AppProperties properties) {
        this.repository = repository;
        this.verifier = verifier;
        this.operationLogCodec = operationLogCodec;
        this.maxTop = properties.getLeaderboard().getMaxTop();
    }

    public ScoreSubmissionResponse submit(String season, String board, ScoreSubmissionRequest request) {
        String normalizedSeason = ValidationUtils.requireSeason(season);
        String normalizedBoard = ValidationUtils.requireBoard(board);
        String playerId = ValidationUtils.requirePlayerId(request.getPlayerId());
        if (request.getProtocol() != null && !request.getProtocol().isBlank()
                && !ReplayProtocol.PROTOCOL_ID.equals(request.getProtocol())) {
            throw ApiException.unprocessable("UNSUPPORTED_REPLAY_PROTOCOL", "不支持的回放协议",
                    Map.of("details", Map.of("protocol", request.getProtocol(),
                            "supported", ReplayProtocol.PROTOCOL_ID)));
        }
        if (request.getRulesVersion() != null && !request.getRulesVersion().isBlank()
                && !ReplayProtocol.RULES_VERSION.equals(request.getRulesVersion())) {
            throw ApiException.unprocessable("UNSUPPORTED_RULES_VERSION", "不支持的回放规则版本",
                    Map.of("details", Map.of("rulesVersion", request.getRulesVersion(),
                            "supported", ReplayProtocol.RULES_VERSION)));
        }

        ReplayResult result;
        try {
            JsonNode operations = operationLogCodec.parseOperations(request.getOperations(), request.getOperationLog());
            result = verifier.verify(request.getSeed(), operations, request.getClientResultHash(),
                    request.getClaimedScore());
        } catch (ReplayException exception) {
            throw ApiException.unprocessable(exception.getCode(), exception.getMessage(),
                    Map.of("details", exception.getDetails()));
        }

        SubmitOutcome outcome = repository.submitIfHigher(normalizedSeason, normalizedBoard, playerId, result.score());
        LeaderboardEntry entry = repository.rank(normalizedSeason, normalizedBoard, playerId)
                .orElse(new LeaderboardEntry(0, playerId, result.score()));
        long total = repository.totalPlayers(normalizedSeason, normalizedBoard);
        return new ScoreSubmissionResponse(normalizedSeason, normalizedBoard, playerId, true, outcome.updated(),
                result.score(), outcome.bestScore(), outcome.previousBest(), entry.rank(), total, request.getSeed(),
                result.resultHash(), ReplayProtocol.PROTOCOL_ID, ReplayProtocol.RULES_VERSION, result.week());
    }

    public TopResponse top(String season, String board, int limit) {
        String normalizedSeason = ValidationUtils.requireSeason(season);
        String normalizedBoard = ValidationUtils.requireBoard(board);
        if (limit < 1 || limit > maxTop) {
            throw ApiException.badRequest("INVALID_PARAMETER", "limit 必须在 1.." + maxTop + " 之间",
                    Map.of("details", Map.of("field", "limit", "min", 1, "max", maxTop)));
        }
        List<LeaderboardEntryResponse> entries = new ArrayList<>();
        for (LeaderboardEntry entry : repository.top(normalizedSeason, normalizedBoard, limit)) {
            entries.add(new LeaderboardEntryResponse(entry.rank(), entry.playerId(), entry.score()));
        }
        long total = repository.totalPlayers(normalizedSeason, normalizedBoard);
        return new TopResponse(normalizedSeason, normalizedBoard, total, entries);
    }

    public RankResponse rank(String season, String board, String playerId) {
        String normalizedSeason = ValidationUtils.requireSeason(season);
        String normalizedBoard = ValidationUtils.requireBoard(board);
        String normalizedPlayer = ValidationUtils.requirePlayerId(playerId);
        LeaderboardEntry entry = repository.rank(normalizedSeason, normalizedBoard, normalizedPlayer)
                .orElseThrow(() -> ApiException.notFound("LEADERBOARD_ENTRY_NOT_FOUND", "该玩家尚未上榜"));
        long total = repository.totalPlayers(normalizedSeason, normalizedBoard);
        return new RankResponse(normalizedSeason, normalizedBoard, normalizedPlayer, true, entry.rank(),
                entry.score(), total);
    }
}
