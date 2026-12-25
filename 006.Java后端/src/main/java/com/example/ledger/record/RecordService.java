package com.example.ledger.record;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.ledger.category.CategoryEntity;
import com.example.ledger.category.CategoryService;
import com.example.ledger.category.dto.CategoryResponse;
import com.example.ledger.common.ApiException;
import com.example.ledger.common.TimeService;
import com.example.ledger.record.dto.MonthRecordsResponse;
import com.example.ledger.record.dto.MonthSummary;
import com.example.ledger.record.dto.RecordResponse;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RecordService {

    private static final long MAX_RECORDS_PER_USER = 10_000L;
    private static final String ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RecordMapper recordMapper;
    private final CategoryService categoryService;
    private final TimeService timeService;
    private final RecordInputParser inputParser;

    public RecordService(
            RecordMapper recordMapper,
            CategoryService categoryService,
            TimeService timeService,
            RecordInputParser inputParser) {
        this.recordMapper = recordMapper;
        this.categoryService = categoryService;
        this.timeService = timeService;
        this.inputParser = inputParser;
    }

    public MonthRecordsResponse listMonth(Long userId, String monthParam) {
        TimeService.MonthRange range = timeService.resolveMonth(monthParam);
        List<RecordEntity> records = recordMapper.selectList(Wrappers.<RecordEntity>lambdaQuery()
                .eq(RecordEntity::getUserId, userId)
                .ge(RecordEntity::getSpendDate, range.start())
                .lt(RecordEntity::getSpendDate, range.endExclusive())
                .orderByDesc(RecordEntity::getSpendDate)
                .orderByDesc(RecordEntity::getRecordTime)
                .orderByDesc(RecordEntity::getCreatedAt)
                .orderByDesc(RecordEntity::getId));

        Map<String, CategoryEntity> categories = categoryService.mapByUser(userId);
        List<RecordResponse> responses = records.stream()
                .map(record -> toResponse(record, categories.get(record.getCategoryId())))
                .toList();

        return new MonthRecordsResponse(
                range.label(),
                range.current(),
                summarize(records),
                responses);
    }

    public RecordResponse get(Long userId, String id) {
        RecordEntity record = findOwned(userId, id);
        if (record == null) {
            throw recordNotFound();
        }
        CategoryEntity category = categoryService.find(userId, record.getCategoryId());
        return toResponse(record, category);
    }

    @Transactional
    public RecordResponse create(Long userId, JsonNode body) {
        RecordInput input = inputParser.parse(body);
        CategoryEntity category = categoryService.find(userId, input.categoryId());
        if (category == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "分类不存在");
        }

        long recordCount = recordMapper.selectCount(
                Wrappers.<RecordEntity>lambdaQuery().eq(RecordEntity::getUserId, userId));
        if (recordCount >= MAX_RECORDS_PER_USER) {
            throw new ApiException(
                    HttpStatus.CONFLICT, "RECORD_LIMIT_REACHED", "账单已达 10,000 笔上限，请先导出备份");
        }

        LocalDateTime nowUtc = timeService.utcNow();
        RecordEntity entity = new RecordEntity();
        entity.setId(generateRecordId());
        entity.setUserId(userId);
        entity.setAmount(input.amount());
        entity.setCategoryId(input.categoryId());
        entity.setSpendDate(input.date());
        entity.setRecordTime(timeService.currentTimeMinute());
        entity.setNote(input.note());
        entity.setPayment(null);
        entity.setCreatedAt(nowUtc);
        entity.setUpdatedAt(nowUtc);
        recordMapper.insert(entity);

        categoryService.updateLastCategory(userId, input.categoryId());
        return toResponse(entity, category);
    }

    @Transactional
    public RecordResponse update(Long userId, String id, JsonNode body) {
        RecordEntity existing = findOwned(userId, id);
        if (existing == null) {
            throw recordNotFound();
        }

        RecordInput input = inputParser.parse(body);
        CategoryEntity category = categoryService.find(userId, input.categoryId());
        if (category == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "分类不存在");
        }

        LocalDateTime nowUtc = timeService.utcNow();
        int updated = recordMapper.update(null, Wrappers.<RecordEntity>lambdaUpdate()
                .eq(RecordEntity::getUserId, userId)
                .eq(RecordEntity::getId, id)
                .set(RecordEntity::getAmount, input.amount())
                .set(RecordEntity::getCategoryId, input.categoryId())
                .set(RecordEntity::getSpendDate, input.date())
                .set(RecordEntity::getNote, input.note())
                .set(RecordEntity::getUpdatedAt, nowUtc));
        if (updated == 0) {
            throw recordNotFound();
        }

        categoryService.updateLastCategory(userId, input.categoryId());

        // time / createdAt / payment 保持不变
        existing.setAmount(input.amount());
        existing.setCategoryId(input.categoryId());
        existing.setSpendDate(input.date());
        existing.setNote(input.note());
        existing.setUpdatedAt(nowUtc);
        return toResponse(existing, category);
    }

    public String delete(Long userId, String id) {
        if (id == null || id.isBlank() || id.length() > 60) {
            throw recordNotFound();
        }
        int deleted = recordMapper.delete(Wrappers.<RecordEntity>lambdaQuery()
                .eq(RecordEntity::getUserId, userId)
                .eq(RecordEntity::getId, id));
        if (deleted == 0) {
            throw recordNotFound();
        }
        return id;
    }

    private RecordEntity findOwned(Long userId, String id) {
        if (id == null || id.isBlank() || id.length() > 60) {
            return null;
        }
        return recordMapper.selectOne(Wrappers.<RecordEntity>lambdaQuery()
                .eq(RecordEntity::getUserId, userId)
                .eq(RecordEntity::getId, id));
    }

    private MonthSummary summarize(List<RecordEntity> records) {
        long totalCents = 0;
        long todayTotalCents = 0;
        LocalDate today = timeService.today();
        for (RecordEntity record : records) {
            long amount = record.getAmount() == null ? 0 : record.getAmount();
            totalCents += amount;
            if (today.equals(record.getSpendDate())) {
                todayTotalCents += amount;
            }
        }
        return new MonthSummary(totalCents, records.size(), todayTotalCents);
    }

    private static RecordResponse toResponse(RecordEntity record, CategoryEntity category) {
        CategoryResponse categoryResponse = category == null
                ? null
                : CategoryService.toResponse(category);
        return new RecordResponse(
                record.getId(),
                record.getAmount() == null ? 0 : record.getAmount(),
                record.getCategoryId(),
                record.getSpendDate() == null ? null : record.getSpendDate().toString(),
                TimeService.formatTime(record.getRecordTime()),
                record.getNote() == null ? "" : record.getNote(),
                record.getPayment(),
                toIso(record.getCreatedAt()),
                toIso(record.getUpdatedAt()),
                categoryResponse);
    }

    private static String toIso(LocalDateTime value) {
        return value == null ? null : value.toInstant(ZoneOffset.UTC).toString();
    }

    private static String generateRecordId() {
        StringBuilder suffix = new StringBuilder(6);
        for (int i = 0; i < 6; i++) {
            suffix.append(ID_ALPHABET.charAt(RANDOM.nextInt(ID_ALPHABET.length())));
        }
        return "r_" + Long.toString(System.currentTimeMillis(), 36) + suffix;
    }

    private static ApiException recordNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "账单不存在");
    }
}
