package com.example.purchaseorder.dto;

public record RequestSummary(long id, long supplierId, String supplierName, String requesterName,
                             String status, String total) {}
