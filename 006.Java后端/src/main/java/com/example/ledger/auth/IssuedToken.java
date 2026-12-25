package com.example.ledger.auth;

import java.time.Instant;

public record IssuedToken(String token, Instant expiresAt) {
}
