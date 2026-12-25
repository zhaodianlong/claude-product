package com.example.ledger.common;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * 业务日期/时间统一以 app.timezone（默认 Asia/Shanghai）为准：
 * 账单的“今天”、月份范围与记录时间使用业务时区；created_at / updated_at / last_login_at 存 UTC。
 */
@Service
public class TimeService {

    public static final LocalDate MIN_DATE = LocalDate.of(2000, 1, 1);
    public static final YearMonth MIN_MONTH = YearMonth.of(2000, 1);
    private static final Pattern MONTH_PATTERN = Pattern.compile("\\d{4}-(0[1-9]|1[0-2])");
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private final ZoneId zone;
    private final Clock clock;

    public TimeService(@Value("${app.timezone:Asia/Shanghai}") String timezone, Clock clock) {
        this.zone = ZoneId.of(timezone);
        this.clock = clock;
    }

    public ZonedDateTime zonedNow() {
        return ZonedDateTime.now(clock).withZoneSameInstant(zone);
    }

    public LocalDate today() {
        return zonedNow().toLocalDate();
    }

    public LocalTime currentTimeMinute() {
        return zonedNow().toLocalTime().truncatedTo(ChronoUnit.MINUTES);
    }

    public LocalDateTime utcNow() {
        // 数据库列为 DATETIME(3)，截断到毫秒，保证接口响应与重新查询到的值一致
        return LocalDateTime.ofInstant(clock.instant(), ZoneOffset.UTC).truncatedTo(ChronoUnit.MILLIS);
    }

    public static String formatTime(LocalTime time) {
        return time == null ? null : time.format(HH_MM);
    }

    /** 解析并校验 month 查询参数：未传取当前月；格式 YYYY-MM；2000-01 ~ 当前月 */
    public MonthRange resolveMonth(String rawMonth) {
        YearMonth current = YearMonth.from(zonedNow());
        YearMonth month;
        if (rawMonth == null) {
            month = current;
        } else if (MONTH_PATTERN.matcher(rawMonth).matches()) {
            month = YearMonth.parse(rawMonth);
        } else {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "月份格式应为 YYYY-MM");
        }

        if (month.isBefore(MIN_MONTH)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "月份不能早于 2000-01");
        }
        if (month.isAfter(current)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "不能查询未来月份");
        }

        return new MonthRange(
                month,
                month.atDay(1),
                month.plusMonths(1).atDay(1),
                month.lengthOfMonth(),
                month.equals(current));
    }

    public record MonthRange(
            YearMonth month,
            LocalDate start,
            LocalDate endExclusive,
            int daysInMonth,
            boolean current
    ) {
        public String label() {
            return month.toString();
        }
    }
}
