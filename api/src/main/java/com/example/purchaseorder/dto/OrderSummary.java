package com.example.purchaseorder.dto;

import java.time.Instant;

public record OrderSummary(long id, String orderNumber, long requestId, String supplierName,
                           String requesterName, Instant issuedAt, String total) {}
