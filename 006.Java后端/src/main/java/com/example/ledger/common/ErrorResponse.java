package com.example.ledger.common;

/** 失败响应统一格式：{ "error": { "code": "...", "message": "..." } } */
public record ErrorResponse(ErrorBody error) {

    public record ErrorBody(String code, String message) {
    }

    public static ErrorResponse of(String code, String message) {
        return new ErrorResponse(new ErrorBody(code, message));
    }
}
