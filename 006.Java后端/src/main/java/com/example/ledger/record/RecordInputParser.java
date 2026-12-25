package com.example.ledger.record;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Iterator;
import java.util.Set;
import java.util.regex.Pattern;

import com.example.ledger.common.ApiException;
import com.example.ledger.common.TimeService;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 新增/编辑账单的请求体校验，规则与 Node 版 schemas/record.schema.js 保持一致：
 * 只允许 amount / categoryId / date / note 四个字段，time、payment 等额外字段一律拒绝。
 */
@Component
public class RecordInputParser {

    private static final Set<String> ALLOWED_FIELDS = Set.of("amount", "categoryId", "date", "note");
    private static final Pattern DATE_PATTERN = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final long MAX_AMOUNT_CENTS = 99_999_999L;
    private static final int MAX_NOTE_CODE_POINTS = 100;

    private final TimeService timeService;

    public RecordInputParser(TimeService timeService) {
        this.timeService = timeService;
    }

    public RecordInput parse(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw invalid("请求体格式不正确");
        }

        Iterator<String> fieldNames = body.fieldNames();
        while (fieldNames.hasNext()) {
            String field = fieldNames.next();
            if (!ALLOWED_FIELDS.contains(field)) {
                throw invalid("不支持的字段：" + field);
            }
        }

        JsonNode amountNode = body.get("amount");
        if (amountNode == null || !amountNode.isIntegralNumber() || !amountNode.canConvertToLong()) {
            throw invalidAmount();
        }
        long amount = amountNode.longValue();
        if (amount < 1 || amount > MAX_AMOUNT_CENTS) {
            throw invalidAmount();
        }

        JsonNode categoryNode = body.get("categoryId");
        if (categoryNode == null || !categoryNode.isTextual()) {
            throw invalid("请选择分类");
        }
        String categoryId = categoryNode.asText().trim();
        if (categoryId.isEmpty() || categoryId.length() > 40) {
            throw invalid("请选择分类");
        }

        JsonNode dateNode = body.get("date");
        if (dateNode == null || !dateNode.isTextual()
                || !DATE_PATTERN.matcher(dateNode.asText()).matches()) {
            throw invalid("日期格式应为 YYYY-MM-DD");
        }
        LocalDate date;
        try {
            date = LocalDate.parse(dateNode.asText());
        } catch (DateTimeParseException exception) {
            throw invalid("日期不正确");
        }
        if (date.isBefore(TimeService.MIN_DATE)) {
            throw invalid("日期不能早于 2000-01-01");
        }
        if (date.isAfter(timeService.today())) {
            throw invalid("日期不能晚于今天");
        }

        String note = "";
        if (body.has("note")) {
            JsonNode noteNode = body.get("note");
            if (noteNode == null || !noteNode.isTextual()) {
                throw invalid("备注必须是文本");
            }
            note = noteNode.asText().trim();
            if (note.codePointCount(0, note.length()) > MAX_NOTE_CODE_POINTS) {
                throw invalid("备注最多 100 字");
            }
        }

        return new RecordInput(amount, categoryId, date, note);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }

    private static ApiException invalidAmount() {
        return invalid("金额必须是 1 到 99999999 之间的整数（单位：分）");
    }
}
