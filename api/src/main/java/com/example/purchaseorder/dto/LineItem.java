package com.example.purchaseorder.dto;

public record LineItem(long id, String description, int quantity, String unitPrice, String lineTotal) {}
