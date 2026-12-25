package com.example.ledger.category;

import com.example.ledger.category.dto.CategoriesResponse;
import com.example.ledger.common.ApiResponse;
import com.example.ledger.common.JwtUserId;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/categories")
public class CategoryController {

    private final CategoryService categoryService;

    public CategoryController(CategoryService categoryService) {
        this.categoryService = categoryService;
    }

    @GetMapping
    public ApiResponse<CategoriesResponse> list(@AuthenticationPrincipal Jwt jwt) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(new CategoriesResponse(categoryService.list(userId)));
    }
}
