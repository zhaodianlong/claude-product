package com.example.ledger.home;

import com.example.ledger.category.CategoryService;
import com.example.ledger.common.ApiResponse;
import com.example.ledger.common.JwtUserId;
import com.example.ledger.home.dto.HomeResponse;
import com.example.ledger.record.RecordService;
import com.example.ledger.record.dto.MonthRecordsResponse;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/home")
public class HomeController {

    private final RecordService recordService;
    private final CategoryService categoryService;

    public HomeController(RecordService recordService, CategoryService categoryService) {
        this.recordService = recordService;
        this.categoryService = categoryService;
    }

    @GetMapping
    public ApiResponse<HomeResponse> home(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String month) {
        long userId = JwtUserId.require(jwt);
        MonthRecordsResponse monthData = recordService.listMonth(userId, month);
        return ApiResponse.of(new HomeResponse(
                monthData.month(),
                monthData.isCurrentMonth(),
                monthData.summary(),
                monthData.records(),
                categoryService.list(userId),
                categoryService.getSettings(userId)));
    }
}
