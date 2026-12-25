package com.example.ledger.record;

import com.example.ledger.common.ApiResponse;
import com.example.ledger.common.JwtUserId;
import com.example.ledger.record.dto.DeletedResponse;
import com.example.ledger.record.dto.MonthRecordsResponse;
import com.example.ledger.record.dto.RecordEnvelope;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/records")
public class RecordController {

    private final RecordService recordService;

    public RecordController(RecordService recordService) {
        this.recordService = recordService;
    }

    @GetMapping
    public ApiResponse<MonthRecordsResponse> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String month) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(recordService.listMonth(userId, month));
    }

    @GetMapping("/{id}")
    public ApiResponse<RecordEnvelope> get(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String id) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(new RecordEnvelope(recordService.get(userId, id)));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<RecordEnvelope> create(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody(required = false) JsonNode body) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(new RecordEnvelope(recordService.create(userId, body)));
    }

    @PutMapping("/{id}")
    public ApiResponse<RecordEnvelope> update(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String id,
            @RequestBody(required = false) JsonNode body) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(new RecordEnvelope(recordService.update(userId, id, body)));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<DeletedResponse> delete(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String id) {
        long userId = JwtUserId.require(jwt);
        return ApiResponse.of(new DeletedResponse(recordService.delete(userId, id)));
    }
}
