package com.example.ledger.home.dto;

import java.util.List;

import com.example.ledger.category.dto.CategoryResponse;
import com.example.ledger.category.dto.SettingsResponse;
import com.example.ledger.record.dto.MonthSummary;
import com.example.ledger.record.dto.RecordResponse;

/** 首页聚合：月度概览 + 账单 + 分类 + 设置 */
public record HomeResponse(
        String month,
        boolean isCurrentMonth,
        MonthSummary summary,
        List<RecordResponse> records,
        List<CategoryResponse> categories,
        SettingsResponse settings
) {
}
