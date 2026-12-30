package com.example.purchaseorder.exception;

public class PurchaseRequestException extends RuntimeException {

    public enum Reason { INVALID_INPUT, FORBIDDEN, NOT_FOUND, CONFLICT }

    private final Reason reason;

    public PurchaseRequestException(Reason reason, String message) {
        super(message);
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
