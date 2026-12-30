package com.example.purchaseorder.dto;

public record RequestQuery(boolean decided, String search, String status, String sort, int page, int size) {}
