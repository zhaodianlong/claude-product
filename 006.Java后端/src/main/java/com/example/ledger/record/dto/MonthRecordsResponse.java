package com.example.ledger.record.dto;

import java.util.List;

public record MonthRecordsResponse(
        String month,
        boolean isCurrentMonth,
        MonthSummary summary,
        List<RecordResponse> records
) {
}
