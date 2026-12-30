package com.example.purchaseorder.dto;

import java.util.List;

public record RequestDetail(RequestSummary summary, String justification, List<LineItem> items,
                            List<RequestEvent> history, Long purchaseOrderId) {}
