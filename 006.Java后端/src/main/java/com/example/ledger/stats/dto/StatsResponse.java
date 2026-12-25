package com.example.ledger.stats.dto;

import java.util.List;

import com.example.ledger.category.dto.CategoryResponse;

public record StatsResponse(
        String month,
        boolean isCurrentMonth,
        int daysInMonth,
        Summary summary,
        List<CategoryStat> categories,
        List<DailyPoint> dailyTrend
) {

    public record Summary(
            long totalCents,
            int count,
            long avgCents,
            long todayTotalCents,
            MaxDay maxDay
    ) {
    }

    public record MaxDay(String date, long totalCents) {
    }

    public record CategoryStat(CategoryResponse category, long totalCents, double percentage) {
    }

    public record DailyPoint(int day, String date, long totalCents) {
    }
}
