package com.example.ledger.auth;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.ledger.auth.dto.LoginRequest;
import com.example.ledger.auth.dto.LoginResponse;
import com.example.ledger.auth.dto.UserProfile;
import com.example.ledger.auth.dto.UserSummary;
import com.example.ledger.common.ApiException;
import com.example.ledger.user.UserEntity;
import com.example.ledger.user.UserMapper;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

    private static final String INVALID_CREDENTIALS_MESSAGE = "账号或密码错误";

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final Clock clock;
    /** 账号不存在时也做一次 bcrypt 比较，避免通过响应时间枚举账号 */
    private final String dummyPasswordHash;

    public AuthService(
            UserMapper userMapper,
            PasswordEncoder passwordEncoder,
            TokenService tokenService,
            Clock clock) {
        this.userMapper = userMapper;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.clock = clock;
        this.dummyPasswordHash = passwordEncoder.encode("ledger-java-dummy-password");
    }

    public LoginResponse login(LoginRequest request) {
        String account = request.account().trim();
        UserEntity user = userMapper.selectOne(
                Wrappers.<UserEntity>lambdaQuery().eq(UserEntity::getAccount, account));

        String passwordHash = user != null ? user.getPasswordHash() : dummyPasswordHash;
        boolean passwordMatches = passwordEncoder.matches(request.password(), passwordHash);
        if (user == null || !passwordMatches) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE);
        }

        LocalDateTime nowUtc = LocalDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        userMapper.update(null, Wrappers.<UserEntity>lambdaUpdate()
                .eq(UserEntity::getId, user.getId())
                .set(UserEntity::getLastLoginAt, nowUtc));

        IssuedToken issued = tokenService.issue(user);
        return new LoginResponse(
                issued.token(),
                "Bearer",
                issued.expiresAt().toString(),
                new UserSummary(String.valueOf(user.getId()), user.getAccount()));
    }

    public UserProfile getCurrentUser(long userId) {
        UserEntity user = userMapper.selectById(userId);
        if (user == null) {
            // 令牌有效但用户已被删除
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "登录已失效，请重新登录");
        }
        String lastLoginAt = user.getLastLoginAt() == null
                ? null
                : user.getLastLoginAt().toInstant(ZoneOffset.UTC).toString();
        return new UserProfile(String.valueOf(user.getId()), user.getAccount(), lastLoginAt);
    }
}
