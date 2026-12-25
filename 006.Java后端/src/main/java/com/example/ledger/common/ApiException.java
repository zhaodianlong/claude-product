package com.example.ledger.common;

import org.springframework.http.HttpStatus;

/** 可预期的业务/HTTP 错误，由 GlobalExceptionHandler 转成统一错误响应 */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
