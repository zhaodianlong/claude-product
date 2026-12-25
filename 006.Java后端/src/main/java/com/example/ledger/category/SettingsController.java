package com.example.ledger.category;

import com.example.ledger.category.dto.SettingsEnvelope;
import com.example.ledger.common.ApiResponse;
import com.example.ledger.common.JwtUserId;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/settings")
public class SettingsController {

    private final CategoryService categoryService;

    public SettingsController(CategoryService categoryService) {
        this.categoryService = categoryService;
    }

    @GetMapping
    public ApiResponse<SettingsEnvelope> get(@AuthenticationPrincipal Jwt jwt) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(new SettingsEnvelope(categoryService.getSettings(userId)));
    }
}
