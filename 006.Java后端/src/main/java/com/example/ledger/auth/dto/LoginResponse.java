package com.example.ledger.auth.dto;

public record LoginResponse(
        String token,
        String tokenType,
        String expiresAt,
        UserSummary user
) {
}
