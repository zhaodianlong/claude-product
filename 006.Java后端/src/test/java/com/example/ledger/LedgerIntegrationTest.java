package com.example.ledger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.ledger.category.CategoryEntity;
import com.example.ledger.category.CategoryMapper;
import com.example.ledger.common.TimeService;
import com.example.ledger.record.RecordEntity;
import com.example.ledger.record.RecordMapper;
import com.example.ledger.settings.UserSettingsEntity;
import com.example.ledger.settings.UserSettingsMapper;
import com.example.ledger.user.UserEntity;
import com.example.ledger.user.UserMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 首页、账单、统计、分类与设置接口的完整链路测试（真实 MySQL + 安全过滤器链） */
@SpringBootTest
@AutoConfigureMockMvc
class LedgerIntegrationTest {

    private record CategorySeed(String id, String name, String icon, String color, int sortOrder) {
    }

    private static final List<CategorySeed> CATEGORIES = List.of(
            new CategorySeed("c_food", "餐饮", "🍜", "#DB4241", 1),
            new CategorySeed("c_transport", "交通", "🚌", "#288DD4", 2),
            new CategorySeed("c_shopping", "购物", "🛒", "#CA4BB5", 3),
            new CategorySeed("c_medical", "医疗", "💊", "#DB4241", 4),
            new CategorySeed("c_entertainment", "娱乐", "🎮", "#DC701C", 5),
            new CategorySeed("c_gifts", "人情", "🎁", "#DC701C", 6),
            new CategorySeed("c_grocery", "买菜", "🥬", "#269E5F", 7),
            new CategorySeed("c_other", "其他", "📦", "#8A9099", 8));

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private UserMapper userMapper;
    @Autowired
    private CategoryMapper categoryMapper;
    @Autowired
    private UserSettingsMapper userSettingsMapper;
    @Autowired
    private RecordMapper recordMapper;
    @Autowired
    private com.example.ledger.auth.TokenService tokenService;
    @Autowired
    private TimeService timeService;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private UserEntity user;
    private Long userId;
    private String token;

    @BeforeEach
    void setUp() {
        user = createUser("ledger");
        userId = user.getId();
        for (CategorySeed seed : CATEGORIES) {
            CategoryEntity category = new CategoryEntity();
            category.setId(seed.id());
            category.setUserId(userId);
            category.setName(seed.name());
            category.setIcon(seed.icon());
            category.setColor(seed.color());
            category.setSortOrder(seed.sortOrder());
            category.setIsPreset(true);
            categoryMapper.insert(category);
        }
        UserSettingsEntity settings = new UserSettingsEntity();
        settings.setUserId(userId);
        settings.setLastCategoryId("c_food");
        userSettingsMapper.insert(settings);
        token = tokenService.issue(user).token();
    }

    @AfterEach
    void tearDown() {
        if (userId == null) {
            return;
        }
        recordMapper.delete(Wrappers.<RecordEntity>lambdaQuery().eq(RecordEntity::getUserId, userId));
        userSettingsMapper.deleteById(userId);
        categoryMapper.delete(Wrappers.<CategoryEntity>lambdaQuery().eq(CategoryEntity::getUserId, userId));
        userMapper.deleteById(userId);
    }

    private UserEntity createUser(String prefix) {
        UserEntity entity = new UserEntity();
        entity.setAccount(prefix + "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        entity.setPasswordHash(passwordEncoder.encode("Test-password-123!"));
        userMapper.insert(entity);
        assertNotNull(entity.getId());
        return entity;
    }

    private String bearer() {
        return "Bearer " + token;
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private String recordJson(Object amount, String categoryId, Object date, Object note) throws Exception {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("amount", amount);
        payload.put("categoryId", categoryId);
        payload.put("date", date);
        if (note != null) {
            payload.put("note", note);
        }
        return json(payload);
    }

    private JsonNode read(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode createRecord(long amount, String categoryId, LocalDate date, String note) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/records")
                        .header("Authorization", bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recordJson(amount, categoryId, date.toString(), note)))
                .andExpect(status().isCreated())
                .andReturn();
        return read(result).path("data").path("record");
    }

    private RecordEntity insertRecord(long amount, String categoryId, LocalDate date) {
        LocalDateTime now = timeService.utcNow();
        RecordEntity entity = new RecordEntity();
        entity.setId("r_fixture_" + UUID.randomUUID().toString().replace("-", "").substring(0, 8));
        entity.setUserId(userId);
        entity.setAmount(amount);
        entity.setCategoryId(categoryId);
        entity.setSpendDate(date);
        entity.setRecordTime(LocalTime.NOON);
        entity.setNote("");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        recordMapper.insert(entity);
        return entity;
    }

    private JsonNode getData(String path) throws Exception {
        MvcResult result = mockMvc.perform(get(path).header("Authorization", bearer()))
                .andExpect(status().isOk())
                .andReturn();
        return read(result).path("data");
    }

    @Test
    void allLedgerEndpointsRequireAuthentication() throws Exception {
        for (MockHttpServletRequestBuilder request : List.of(
                get("/api/home"), get("/api/records"), get("/api/stats"),
                get("/api/categories"), get("/api/settings"), post("/api/records"))) {
            MvcResult result = mockMvc.perform(request)
                    .andExpect(status().isUnauthorized())
                    .andReturn();
            assertEquals("UNAUTHORIZED", read(result).path("error").path("code").asText());
        }
    }

    @Test
    void homeAggregatesMonthRecordsCategoriesAndSettings() throws Exception {
        LocalDate today = timeService.today();
        YearMonth current = YearMonth.from(timeService.zonedNow());
        YearMonth previous = current.minusMonths(1);

        // 先写入上月账单，再写入本月账单，使 settings.lastCategoryId 最终为 c_food
        createRecord(8900, "c_shopping", previous.atDay(15), "");

        JsonNode created = createRecord(3200, "c_food", today, "  午餐 牛肉面  ");
        assertTrue(created.path("id").asText().startsWith("r_"));
        assertEquals(3200, created.path("amount").asLong());
        assertEquals("c_food", created.path("categoryId").asText());
        assertEquals(today.toString(), created.path("date").asText());
        assertTrue(created.path("time").asText().matches("\\d{2}:\\d{2}"));
        assertEquals("午餐 牛肉面", created.path("note").asText());
        assertTrue(created.path("payment").isNull());
        assertEquals("餐饮", created.path("category").path("name").asText());
        assertEquals(1, created.path("category").path("order").asInt());
        assertTrue(created.path("category").path("preset").asBoolean());
        assertFalse(created.path("createdAt").asText().isBlank());
        assertFalse(created.path("updatedAt").asText().isBlank());

        JsonNode home = getData("/api/home?month=" + current);
        assertEquals(current.toString(), home.path("month").asText());
        assertTrue(home.path("isCurrentMonth").asBoolean());
        assertEquals(3200, home.path("summary").path("totalCents").asLong());
        assertEquals(1, home.path("summary").path("count").asInt());
        assertEquals(3200, home.path("summary").path("todayTotalCents").asLong());
        assertEquals(1, home.path("records").size());
        assertEquals("餐饮", home.path("records").get(0).path("category").path("name").asText());
        assertEquals(CATEGORIES.size(), home.path("categories").size());
        assertEquals("c_food", home.path("categories").get(0).path("id").asText());
        assertEquals("c_other", home.path("categories").get(CATEGORIES.size() - 1).path("id").asText());
        assertEquals("c_food", home.path("settings").path("lastCategoryId").asText());
        assertTrue(home.path("settings").path("lastPayment").isNull());
        assertTrue(home.path("settings").path("lastBackupAt").isNull());

        JsonNode previousHome = getData("/api/home?month=" + previous);
        assertFalse(previousHome.path("isCurrentMonth").asBoolean());
        assertEquals(8900, previousHome.path("summary").path("totalCents").asLong());
        assertEquals(1, previousHome.path("summary").path("count").asInt());
        assertEquals(0, previousHome.path("summary").path("todayTotalCents").asLong());
        assertEquals("c_shopping", previousHome.path("records").get(0).path("categoryId").asText());

        // 默认月份 = 当前月；非法月份 / 未来月份返回 400
        assertEquals(current.toString(), getData("/api/home").path("month").asText());
        assertEquals(current.toString(), getData("/api/records").path("month").asText());
        for (String badMonth : List.of("2026-13", "2026-1", "abc",
                current.plusMonths(1).toString(), "1999-12")) {
            MvcResult result = mockMvc.perform(get("/api/home").param("month", badMonth)
                            .header("Authorization", bearer()))
                    .andExpect(status().isBadRequest())
                    .andReturn();
            assertEquals("VALIDATION_ERROR", read(result).path("error").path("code").asText());
        }
    }

    @Test
    void recordInputValidationMatchesRules() throws Exception {
        LocalDate today = timeService.today();
        String tomorrow = today.plusDays(1).toString();
        String longNote = "字".repeat(101);

        List<String[]> invalidCases = new ArrayList<>();
        invalidCases.add(new String[] {"{}", "金额"});
        invalidCases.add(new String[] {recordJson(0, "c_food", today.toString(), ""), "金额"});
        invalidCases.add(new String[] {recordJson(1.5, "c_food", today.toString(), ""), "金额"});
        invalidCases.add(new String[] {recordJson("100", "c_food", today.toString(), ""), "金额"});
        invalidCases.add(new String[] {recordJson(100_000_000, "c_food", today.toString(), ""), "金额"});
        invalidCases.add(new String[] {recordJson(100, "", today.toString(), ""), "请选择分类"});
        invalidCases.add(new String[] {recordJson(100, "c_nope", today.toString(), ""), "分类不存在"});
        invalidCases.add(new String[] {recordJson(100, "c_food", "2026-02-30", ""), "日期不正确"});
        invalidCases.add(new String[] {recordJson(100, "c_food", "2026/12/01", ""), "日期格式"});
        invalidCases.add(new String[] {recordJson(100, "c_food", "1999-12-31", ""), "不能早于"});
        invalidCases.add(new String[] {recordJson(100, "c_food", tomorrow, ""), "不能晚于今天"});
        invalidCases.add(new String[] {recordJson(100, "c_food", today.toString(), longNote), "备注最多 100 字"});
        invalidCases.add(new String[] {recordJson(100, "c_food", today.toString(), 123), "备注必须是文本"});
        invalidCases.add(new String[] {
                "{\"amount\":100,\"categoryId\":\"c_food\",\"date\":\"" + today + "\",\"note\":\"\",\"time\":\"10:00\"}",
                "不支持的字段"});
        invalidCases.add(new String[] {"[]", "请求体格式不正确"});

        for (String[] invalidCase : invalidCases) {
            MvcResult result = mockMvc.perform(post("/api/records")
                            .header("Authorization", bearer())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(invalidCase[0]))
                    .andExpect(status().isBadRequest())
                    .andReturn();
            JsonNode error = read(result).path("error");
            assertEquals("VALIDATION_ERROR", error.path("code").asText(), invalidCase[0]);
            assertTrue(error.path("message").asText().contains(invalidCase[1]),
                    "body=" + invalidCase[0] + " message=" + error.path("message").asText());
        }

        MvcResult malformed = mockMvc.perform(post("/api/records")
                        .header("Authorization", bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":100,"))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertEquals("INVALID_JSON", read(malformed).path("error").path("code").asText());

        // 100 个 emoji 按码点计算合法，且备注去除首尾空格
        createRecord(100, "c_grocery", today, "😀".repeat(100));
        JsonNode list = getData("/api/records?month=" + YearMonth.from(timeService.zonedNow()));
        assertEquals(1, list.path("records").size());
        assertEquals(100, list.path("records").get(0).path("note").asText().codePointCount(
                0, list.path("records").get(0).path("note").asText().length()));
    }

    @Test
    void recordLifecycleRespectsOwnershipAndPreservesImmutableFields() throws Exception {
        LocalDate today = timeService.today();
        JsonNode created = createRecord(400, "c_transport", today, "地铁");
        String id = created.path("id").asText();
        String originalTime = created.path("time").asText();
        String originalCreatedAt = created.path("createdAt").asText();

        JsonNode fetched = getData("/api/records/" + id).path("record");
        assertEquals(id, fetched.path("id").asText());

        MvcResult updatedResult = mockMvc.perform(put("/api/records/" + id)
                        .header("Authorization", bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recordJson(4567, "c_medical", today.toString(), "  修改后的备注  ")))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode updated = read(updatedResult).path("data").path("record");
        assertEquals(4567, updated.path("amount").asLong());
        assertEquals("c_medical", updated.path("categoryId").asText());
        assertEquals("医疗", updated.path("category").path("name").asText());
        assertEquals("修改后的备注", updated.path("note").asText());
        assertEquals(originalTime, updated.path("time").asText());
        assertEquals(originalCreatedAt, updated.path("createdAt").asText());
        assertEquals("c_medical", getData("/api/settings").path("settings").path("lastCategoryId").asText());

        // 另一个用户的令牌看不到 / 改不了 / 删不了这笔账单
        UserEntity other = new UserEntity();
        other.setId(999_999_999L);
        other.setAccount("other");
        String otherToken = "Bearer " + tokenService.issue(other).token();
        mockMvc.perform(get("/api/records/" + id).header("Authorization", otherToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/records/" + id)
                        .header("Authorization", otherToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recordJson(1, "c_food", today.toString(), "")))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/records/" + id).header("Authorization", otherToken))
                .andExpect(status().isNotFound());
        assertEquals(4567, getData("/api/records/" + id).path("record").path("amount").asLong());

        // 非法编辑不会改动数据
        for (String[] entry : List.of(
                new String[] {recordJson(0, "c_food", today.toString(), ""), "金额"},
                new String[] {recordJson(100, "c_nope", today.toString(), ""), "分类不存在"},
                new String[] {recordJson(100, "c_food", today.plusDays(1).toString(), ""), "不能晚于今天"})) {
            MvcResult bad = mockMvc.perform(put("/api/records/" + id)
                            .header("Authorization", bearer())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(entry[0]))
                    .andExpect(status().isBadRequest())
                    .andReturn();
            assertEquals("VALIDATION_ERROR", read(bad).path("error").path("code").asText());
        }
        assertEquals(4567, getData("/api/records/" + id).path("record").path("amount").asLong());

        mockMvc.perform(delete("/api/records/" + id).header("Authorization", bearer()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/records/" + id).header("Authorization", bearer()))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/records/" + id).header("Authorization", bearer()))
                .andExpect(status().isNotFound());
    }

    @Test
    void monthlyStatsMatchesFixtureAndCurrentMonthUsesElapsedDays() throws Exception {
        YearMonth current = YearMonth.from(timeService.zonedNow());
        YearMonth previous = current.minusMonths(1);
        int previousDays = previous.lengthOfMonth();

        // 上月 fixture：总额 38560 分，共 6 笔；day10 与 day25 并列最高，按规则取较晚的 day25
        insertRecord(3200, "c_food", previous.atDay(5));
        insertRecord(400, "c_transport", previous.atDay(5));
        insertRecord(8900, "c_shopping", previous.atDay(10));
        insertRecord(6330, "c_medical", previous.atDay(10));
        insertRecord(4500, "c_entertainment", previous.atDay(20));
        insertRecord(15230, "c_gifts", previous.atDay(25));

        JsonNode stats = getData("/api/stats?month=" + previous);
        assertEquals(previous.toString(), stats.path("month").asText());
        assertFalse(stats.path("isCurrentMonth").asBoolean());
        assertEquals(previousDays, stats.path("daysInMonth").asInt());
        assertEquals(38560, stats.path("summary").path("totalCents").asLong());
        assertEquals(6, stats.path("summary").path("count").asInt());
        assertEquals(Math.round(38560.0 / previousDays), stats.path("summary").path("avgCents").asLong());
        assertEquals(0, stats.path("summary").path("todayTotalCents").asLong());
        assertEquals(previous.atDay(25).toString(), stats.path("summary").path("maxDay").path("date").asText());
        assertEquals(15230, stats.path("summary").path("maxDay").path("totalCents").asLong());

        List<String> categoryOrder = new ArrayList<>();
        stats.path("categories").forEach(row -> categoryOrder.add(row.path("category").path("id").asText()));
        assertEquals(List.of("c_gifts", "c_shopping", "c_medical", "c_entertainment", "c_food", "c_transport"),
                categoryOrder);
        assertEquals("人情", stats.path("categories").get(0).path("category").path("name").asText());
        assertEquals(15230, stats.path("categories").get(0).path("totalCents").asLong());
        assertEquals(15230 * 100.0 / 38560,
                stats.path("categories").get(0).path("percentage").asDouble(), 1e-9);

        JsonNode trend = stats.path("dailyTrend");
        assertEquals(previousDays, trend.size());
        long trendSum = 0;
        for (int i = 0; i < trend.size(); i++) {
            JsonNode point = trend.get(i);
            assertEquals(i + 1, point.path("day").asInt());
            assertEquals(previous.atDay(i + 1).toString(), point.path("date").asText());
            trendSum += point.path("totalCents").asLong();
        }
        assertEquals(38560, trendSum);
        assertEquals(3600, trend.get(4).path("totalCents").asLong());
        assertEquals(15230, trend.get(9).path("totalCents").asLong());
        assertEquals(4500, trend.get(19).path("totalCents").asLong());
        assertEquals(15230, trend.get(24).path("totalCents").asLong());

        // 当前月（还没有账单）：空结构
        JsonNode empty = getData("/api/stats");
        assertEquals(current.toString(), empty.path("month").asText());
        assertTrue(empty.path("isCurrentMonth").asBoolean());
        assertEquals(0, empty.path("summary").path("totalCents").asLong());
        assertEquals(0, empty.path("summary").path("count").asInt());
        assertEquals(0, empty.path("summary").path("avgCents").asLong());
        assertEquals(0, empty.path("summary").path("todayTotalCents").asLong());
        assertTrue(empty.path("summary").path("maxDay").isNull());
        assertEquals(0, empty.path("categories").size());
        assertEquals(current.lengthOfMonth(), empty.path("dailyTrend").size());

        // 当前月写入两笔：日均按已过天数（含今天）计算
        LocalDate today = timeService.today();
        createRecord(3200, "c_food", today, "");
        createRecord(400, "c_transport", today, "");
        JsonNode currentStats = getData("/api/stats?month=" + current);
        assertEquals(3600, currentStats.path("summary").path("totalCents").asLong());
        assertEquals(2, currentStats.path("summary").path("count").asInt());
        assertEquals(Math.round(3600.0 / today.getDayOfMonth()),
                currentStats.path("summary").path("avgCents").asLong());
        assertEquals(3600, currentStats.path("summary").path("todayTotalCents").asLong());
        assertEquals(today.toString(), currentStats.path("summary").path("maxDay").path("date").asText());
        assertEquals(3600, currentStats.path("summary").path("maxDay").path("totalCents").asLong());
        assertEquals("c_food", currentStats.path("categories").get(0).path("category").path("id").asText());
        assertEquals("c_transport", currentStats.path("categories").get(1).path("category").path("id").asText());

        for (String badMonth : List.of("2026-13", "2026-1", "abc",
                current.plusMonths(1).toString(), "1999-12")) {
            MvcResult bad = mockMvc.perform(get("/api/stats").param("month", badMonth)
                            .header("Authorization", bearer()))
                    .andExpect(status().isBadRequest())
                    .andReturn();
            assertEquals("VALIDATION_ERROR", read(bad).path("error").path("code").asText());
        }
    }
}
