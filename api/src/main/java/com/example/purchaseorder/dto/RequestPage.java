package com.example.purchaseorder.dto;

import java.util.List;

public record RequestPage(List<RequestSummary> items, int page, int size, long totalItems) {}
