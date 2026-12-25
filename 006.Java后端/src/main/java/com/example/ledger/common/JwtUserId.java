package com.example.ledger.common;

import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;

/** 从已校验的 JWT 中取当前用户主键（sub） */
public final class JwtUserId {

    private JwtUserId() {
    }

    public static long require(Jwt jwt) {
        String subject = jwt == null ? null : jwt.getSubject();
        try {
            return Long.parseLong(subject);
        } catch (NumberFormatException | NullPointerException exception) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "登录已失效，请重新登录");
        }
    }
}
