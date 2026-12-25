package com.example.ledger.category.dto;

public record CategoryResponse(
        String id,
        String name,
        String icon,
        String color,
        int order,
        boolean preset
) {
}
