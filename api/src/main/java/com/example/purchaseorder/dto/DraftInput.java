package com.example.purchaseorder.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

@Schema(requiredProperties = {"supplierId", "items"}, example = """
        {"supplierId":1,"justification":"Workshop materials",
         "items":[{"description":"Packing sleeves","quantity":3,"unitPrice":19.95}]}
        """)
public record DraftInput(Long supplierId, String justification, List<LineInput> items) {}
