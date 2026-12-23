package com.animecommittee.cloud.leaderboard;

import com.animecommittee.cloud.leaderboard.dto.RankResponse;
import com.animecommittee.cloud.leaderboard.dto.ScoreSubmissionRequest;
import com.animecommittee.cloud.leaderboard.dto.ScoreSubmissionResponse;
import com.animecommittee.cloud.leaderboard.dto.TopResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/leaderboards")
public class LeaderboardController {

    private final LeaderboardService service;

    public LeaderboardController(LeaderboardService service) {
        this.service = service;
    }

    @PostMapping("/{season}/{board}/scores")
    public ResponseEntity<ScoreSubmissionResponse> submit(@PathVariable String season, @PathVariable String board,
                                                          @Valid @RequestBody ScoreSubmissionRequest request) {
        return ResponseEntity.ok(service.submit(season, board, request));
    }

    @GetMapping("/{season}/{board}/top")
    public ResponseEntity<TopResponse> top(@PathVariable String season, @PathVariable String board,
                                           @RequestParam(defaultValue = "100") int limit) {
        return ResponseEntity.ok(service.top(season, board, limit));
    }

    @GetMapping("/{season}/{board}/rank/{playerId}")
    public ResponseEntity<RankResponse> rank(@PathVariable String season, @PathVariable String board,
                                             @PathVariable String playerId) {
        return ResponseEntity.ok(service.rank(season, board, playerId));
    }
}
