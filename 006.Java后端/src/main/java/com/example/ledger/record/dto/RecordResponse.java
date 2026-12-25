package com.example.ledger.record.dto;

import com.example.ledger.category.dto.CategoryResponse;

/** 账单响应：金额单位分，date=YYYY-MM-DD，time=HH:mm（可空），时间戳为 UTC ISO */
public record RecordResponse(
        String id,
        long amount,
        String categoryId,
        String date,
        String time,
        String note,
        String payment,
        String createdAt,
        String updatedAt,
        CategoryResponse category
) {
}
