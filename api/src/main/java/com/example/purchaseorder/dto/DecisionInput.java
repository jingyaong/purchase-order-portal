package com.example.purchaseorder.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(requiredProperties = {"decision", "note"})
public record DecisionInput(
        @Schema(allowableValues = {"APPROVE", "REJECT"}, example = "APPROVE") String decision,
        @Schema(example = "Within the workshop budget.") String note) {}
