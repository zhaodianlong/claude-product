package com.example.ledger.common;

/** 成功响应统一包装：{ "data": ... } */
public record ApiResponse<T>(T data) {

    public static <T> ApiResponse<T> of(T data) {
        return new ApiResponse<>(data);
    }
}
