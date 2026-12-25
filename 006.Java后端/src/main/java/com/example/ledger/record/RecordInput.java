package com.example.ledger.record;

import java.time.LocalDate;

/** 通过校验并规范化后的账单输入 */
public record RecordInput(long amount, String categoryId, LocalDate date, String note) {
}
