package com.example.purchaseorder.dto;

import java.time.Instant;

public record RequestEvent(long id, String status, String actor, Instant occurredAt, String note) {}
