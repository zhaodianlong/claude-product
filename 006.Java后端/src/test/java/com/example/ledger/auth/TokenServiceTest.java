package com.example.ledger.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import javax.crypto.SecretKey;

import com.example.ledger.config.JwtConfig;
import com.example.ledger.config.JwtProperties;
import com.example.ledger.user.UserEntity;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidationException;

class TokenServiceTest {

    private static final String SECRET =
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    private record JwtBeans(SecretKey key, JwtEncoder encoder, JwtDecoder decoder) {
    }

    private JwtProperties properties(String audience) {
        return new JwtProperties(SECRET, Duration.ofDays(7), "ledger-api", audience);
    }

    private JwtBeans beans(JwtProperties properties) {
        JwtConfig config = new JwtConfig();
        SecretKey key = config.jwtSecretKey(properties);
        return new JwtBeans(key, config.jwtEncoder(key), config.jwtDecoder(key, properties));
    }

    private UserEntity user() {
        UserEntity user = new UserEntity();
        user.setId(7L);
        user.setAccount("demo");
        return user;
    }

    @Test
    void issuesHs256TokenWithExpectedClaimsAndExpiry() {
        JwtProperties properties = properties("ledger-web");
        JwtBeans beans = beans(properties);
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-25T00:00:00Z"), ZoneOffset.UTC);
        TokenService tokenService = new TokenService(beans.encoder(), properties, fixedClock);

        IssuedToken issued = tokenService.issue(user());

        assertEquals(Instant.parse("2027-01-01T00:00:00Z"), issued.expiresAt());
        Jwt jwt = beans.decoder().decode(issued.token());
        assertEquals("7", jwt.getSubject());
        assertEquals("demo", jwt.getClaimAsString("account"));
        assertEquals("ledger-api", jwt.getClaimAsString("iss"));
        assertTrue(jwt.getAudience().contains("ledger-web"));
        assertEquals(Instant.parse("2026-12-25T00:00:00Z"), jwt.getIssuedAt());
        assertEquals(issued.expiresAt(), jwt.getExpiresAt());
        assertEquals("HS256", jwt.getHeaders().get("alg"));
    }

    @Test
    void decoderRejectsWrongAudienceAndExpiredTokens() {
        JwtProperties properties = properties("ledger-web");
        JwtBeans beans = beans(properties);
        Clock now = Clock.fixed(Instant.parse("2026-12-25T00:00:00Z"), ZoneOffset.UTC);

        IssuedToken wrongAudience = new TokenService(
                beans.encoder(), properties("other-web"), now).issue(user());
        assertThrows(JwtValidationException.class, () -> beans.decoder().decode(wrongAudience.token()));

        JwtProperties shortLived = new JwtProperties(
                SECRET, Duration.ofSeconds(1), "ledger-api", "ledger-web");
        Clock anHourAgo = Clock.fixed(Instant.parse("2026-12-24T23:00:00Z"), ZoneOffset.UTC);
        IssuedToken expired = new TokenService(beans.encoder(), shortLived, anHourAgo).issue(user());
        assertThrows(JwtValidationException.class, () -> beans.decoder().decode(expired.token()));
    }
}
