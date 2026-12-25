package com.example.ledger.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LoginRequest(
        @NotBlank(message = "请输入账号")
        @Size(max = 64, message = "账号不能超过 64 个字符")
        String account,

        @NotBlank(message = "请输入密码")
        @Size(max = 128, message = "密码不能超过 128 个字符")
        String password
) {
}
