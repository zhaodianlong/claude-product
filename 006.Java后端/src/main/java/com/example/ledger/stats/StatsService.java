package com.example.ledger.stats;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.ledger.category.CategoryEntity;
import com.example.ledger.category.CategoryService;
import com.example.ledger.common.TimeService;
import com.example.ledger.record.RecordEntity;
import com.example.ledger.record.RecordMapper;
import com.example.ledger.stats.dto.StatsResponse;
import com.example.ledger.stats.dto.StatsResponse.CategoryStat;
import com.example.ledger.stats.dto.StatsResponse.DailyPoint;
import com.example.ledger.stats.dto.StatsResponse.MaxDay;
import com.example.ledger.stats.dto.StatsResponse.Summary;
import org.springframework.stereotype.Service;

/**
 * 月度统计，口径与前端 / Node 版一致：
 * - 当前月日均 = 总支出 / 已过天数（含今天），过去月 = 总支出 / 当月总天数，四舍五入到分；
 * - 最高单日并列取日期较晚的一天；
 * - 分类按金额降序、同额按分类 sortOrder 升序，percentage 为原始 0–100 数值；
 * - dailyTrend 返回 1 日到月末完整序列，无支出的日期为 0。
 */
@Service
public class StatsService {

    private final RecordMapper recordMapper;
    private final CategoryService categoryService;
    private final TimeService timeService;

    public StatsService(RecordMapper recordMapper, CategoryService categoryService, TimeService timeService) {
        this.recordMapper = recordMapper;
        this.categoryService = categoryService;
        this.timeService = timeService;
    }

    public StatsResponse monthly(Long userId, String monthParam) {
        TimeService.MonthRange range = timeService.resolveMonth(monthParam);
        List<RecordEntity> records = recordMapper.selectList(Wrappers.<RecordEntity>lambdaQuery()
                .eq(RecordEntity::getUserId, userId)
                .ge(RecordEntity::getSpendDate, range.start())
                .lt(RecordEntity::getSpendDate, range.endExclusive()));

        LocalDate today = timeService.today();
        long totalCents = 0;
        long todayTotalCents = 0;
        Map<LocalDate, Long> dailyTotals = new HashMap<>();
        for (RecordEntity record : records) {
            long amount = record.getAmount() == null ? 0 : record.getAmount();
            totalCents += amount;
            if (today.equals(record.getSpendDate())) {
                todayTotalCents += amount;
            }
            dailyTotals.merge(record.getSpendDate(), amount, Long::sum);
        }

        int divisorDays = range.current() ? today.getDayOfMonth() : range.daysInMonth();
        long avgCents = totalCents == 0 ? 0 : Math.round((double) totalCents / divisorDays);

        List<CategoryStat> categories = buildCategoryStats(userId, records, totalCents);

        List<DailyPoint> dailyTrend = new ArrayList<>(range.daysInMonth());
        LocalDate maxDayDate = null;
        long maxDayTotal = 0;
        for (int day = 1; day <= range.daysInMonth(); day++) {
            LocalDate date = range.month().atDay(day);
            long dayTotal = dailyTotals.getOrDefault(date, 0L);
            dailyTrend.add(new DailyPoint(day, date.toString(), dayTotal));
            if (dayTotal > 0 && (maxDayDate == null
                    || dayTotal > maxDayTotal
                    || (dayTotal == maxDayTotal && date.isAfter(maxDayDate)))) {
                maxDayDate = date;
                maxDayTotal = dayTotal;
            }
        }
        MaxDay maxDay = maxDayDate == null ? null : new MaxDay(maxDayDate.toString(), maxDayTotal);

        return new StatsResponse(
                range.label(),
                range.current(),
                range.daysInMonth(),
                new Summary(totalCents, records.size(), avgCents, todayTotalCents, maxDay),
                categories,
                dailyTrend);
    }

    private List<CategoryStat> buildCategoryStats(
            Long userId, List<RecordEntity> records, long totalCents) {
        Map<String, Long> totalsByCategory = new HashMap<>();
        for (RecordEntity record : records) {
            totalsByCategory.merge(record.getCategoryId(), record.getAmount() == null ? 0 : record.getAmount(), Long::sum);
        }
        Map<String, CategoryEntity> categories = categoryService.mapByUser(userId);

        return totalsByCategory.entrySet().stream()
                .map(entry -> {
                    CategoryEntity category = categories.get(entry.getKey());
                    if (category == null) {
                        return null;
                    }
                    long categoryTotal = entry.getValue();
                    double percentage = totalCents > 0 ? categoryTotal * 100.0 / totalCents : 0.0;
                    return new CategoryStat(CategoryService.toResponse(category), categoryTotal, percentage);
                })
                .filter(Objects::nonNull)
                .sorted(Comparator.comparingLong(CategoryStat::totalCents).reversed()
                        .thenComparingInt(stat -> stat.category().order()))
                .toList();
    }
}
