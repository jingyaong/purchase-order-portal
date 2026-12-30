package com.example.purchaseorder.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;

@Schema(requiredProperties = {"description", "quantity", "unitPrice"})
public record LineInput(
        String description,
        @Schema(minimum = "1") Integer quantity,
        @Schema(description = "MYR, up to two decimal places", minimum = "0", maximum = "9999999999.99")
        BigDecimal unitPrice) {}
