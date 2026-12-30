package com.example.purchaseorder.dto;

import java.util.List;

public record OrderDetail(OrderSummary summary, List<LineItem> items) {}
