package com.example.ledger.category;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.ledger.category.dto.CategoryResponse;
import com.example.ledger.category.dto.SettingsResponse;
import com.example.ledger.settings.UserSettingsEntity;
import com.example.ledger.settings.UserSettingsMapper;
import org.springframework.stereotype.Service;

@Service
public class CategoryService {

    private final CategoryMapper categoryMapper;
    private final UserSettingsMapper userSettingsMapper;

    public CategoryService(CategoryMapper categoryMapper, UserSettingsMapper userSettingsMapper) {
        this.categoryMapper = categoryMapper;
        this.userSettingsMapper = userSettingsMapper;
    }

    public List<CategoryResponse> list(Long userId) {
        return categoryMapper.selectList(Wrappers.<CategoryEntity>lambdaQuery()
                        .eq(CategoryEntity::getUserId, userId)
                        .orderByAsc(CategoryEntity::getSortOrder)
                        .orderByAsc(CategoryEntity::getId))
                .stream()
                .map(CategoryService::toResponse)
                .toList();
    }

    /** 账单列表 / 统计拼接分类信息时使用，避免逐条 JOIN */
    public Map<String, CategoryEntity> mapByUser(Long userId) {
        Map<String, CategoryEntity> categories = new LinkedHashMap<>();
        for (CategoryEntity category : categoryMapper.selectList(Wrappers.<CategoryEntity>lambdaQuery()
                .eq(CategoryEntity::getUserId, userId))) {
            categories.put(category.getId(), category);
        }
        return categories;
    }

    public CategoryEntity find(Long userId, String categoryId) {
        if (categoryId == null || categoryId.isBlank() || categoryId.length() > 40) {
            return null;
        }
        return categoryMapper.selectOne(Wrappers.<CategoryEntity>lambdaQuery()
                .eq(CategoryEntity::getUserId, userId)
                .eq(CategoryEntity::getId, categoryId));
    }

    public SettingsResponse getSettings(Long userId) {
        UserSettingsEntity settings = userSettingsMapper.selectById(userId);
        if (settings == null) {
            return new SettingsResponse("c_other", null, null);
        }
        return new SettingsResponse(
                settings.getLastCategoryId(),
                settings.getLastPayment(),
                toIso(settings.getLastBackupAt()));
    }

    public void updateLastCategory(Long userId, String categoryId) {
        userSettingsMapper.update(null, Wrappers.<UserSettingsEntity>lambdaUpdate()
                .eq(UserSettingsEntity::getUserId, userId)
                .set(UserSettingsEntity::getLastCategoryId, categoryId));
    }

    public static CategoryResponse toResponse(CategoryEntity category) {
        return new CategoryResponse(
                category.getId(),
                category.getName(),
                category.getIcon(),
                category.getColor(),
                category.getSortOrder() == null ? 0 : category.getSortOrder(),
                Boolean.TRUE.equals(category.getIsPreset()));
    }

    private static String toIso(LocalDateTime value) {
        return value == null ? null : value.toInstant(ZoneOffset.UTC).toString();
    }
}
