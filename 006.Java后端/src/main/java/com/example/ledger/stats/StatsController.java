package com.example.ledger.stats;

import com.example.ledger.common.ApiResponse;
import com.example.ledger.common.JwtUserId;
import com.example.ledger.stats.dto.StatsResponse;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/stats")
public class StatsController {

    private final StatsService statsService;

    public StatsController(StatsService statsService) {
        this.statsService = statsService;
    }

    @GetMapping
    public ApiResponse<StatsResponse> monthly(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String month) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(statsService.monthly(userId, month));
    }
}
