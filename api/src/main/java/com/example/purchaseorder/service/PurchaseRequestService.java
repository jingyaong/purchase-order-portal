package com.example.purchaseorder.service;

import com.example.purchaseorder.dto.DecisionInput;
import com.example.purchaseorder.dto.DraftInput;
import com.example.purchaseorder.dto.LineInput;
import com.example.purchaseorder.dto.OrderDetail;
import com.example.purchaseorder.dto.RequestDetail;
import com.example.purchaseorder.dto.RequestPage;
import com.example.purchaseorder.dto.RequestQuery;
import com.example.purchaseorder.exception.PurchaseRequestException;
import com.example.purchaseorder.exception.PurchaseRequestException.Reason;
import com.example.purchaseorder.repository.PurchaseRequestRepository;
import com.example.purchaseorder.repository.PurchaseRequestRepository.LockedRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;

@Service
public class PurchaseRequestService {

    private static final BigDecimal MAX_UNIT_PRICE = new BigDecimal("9999999999.99");

    private final PurchaseRequestRepository repository;

    PurchaseRequestService(PurchaseRequestRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RequestPage list(String email, RequestQuery query) {
        if (query.page() < 0 || query.size() < 1 || query.size() > 100) {
            throw invalidInput("Page must be zero or greater and size must be between 1 and 100.");
        }
        if (!List.of("newest", "oldest").contains(query.sort())) {
            throw invalidInput("Sort must be newest or oldest.");
        }
        if (!List.of("", "DRAFT", "SUBMITTED", "APPROVED", "REJECTED").contains(query.status())) {
            throw invalidInput("Unknown request status.");
        }
        return repository.findVisibleRequests(email, query);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RequestDetail get(String email, long id) {
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail create(String email, DraftInput draft) {
        validate(draft);
        long id = repository.insertDraft(email, draft.supplierId(), justification(draft))
                .orElseThrow(() -> new PurchaseRequestException(Reason.FORBIDDEN, null));
        insertItems(id, draft.items());
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail update(String email, long id, DraftInput draft) {
        requireDraft(lockRequest(email, id, "REQUESTER").status());
        validate(draft);
        repository.updateDraft(id, draft.supplierId(), justification(draft));
        repository.deleteItems(id);
        insertItems(id, draft.items());
        return readDetail(email, id);
    }

    @Transactional
    public void deleteDraft(String email, long id) {
        requireDraft(lockRequest(email, id, "REQUESTER").status());
        repository.deleteItems(id);
        repository.deleteDraft(id);
    }

    @Transactional
    public RequestDetail submit(String email, long id) {
        var locked = lockRequest(email, id, "REQUESTER");
        String status = locked.status();
        if (status.equals("SUBMITTED")) {
            return readDetail(email, id);
        }
        requireDraft(status);
        if (!repository.hasItems(id)) {
            throw invalidInput("Add at least one line item before submitting the request.");
        }

        repository.recordStatusChange(id, locked.actorId(), status, "SUBMITTED", null);
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail decide(String email, long id, DecisionInput input) {
        var locked = lockRequest(email, id, "APPROVER");
        if (input.decision() == null || input.note() == null || input.note().isBlank()) {
            throw invalidInput("Choose a decision and enter a note for the requester.");
        }
        Decision decision;
        try {
            decision = Decision.valueOf(input.decision());
        } catch (IllegalArgumentException exception) {
            throw invalidInput("Choose Approve or Reject for this request.");
        }
        String note = input.note().strip();
        if (!locked.status().equals("SUBMITTED")) {
            if (locked.status().equals(decision.status)
                    && repository.hasDecision(id, locked.actorId(), decision.status, note)) {
                return readDetail(email, id);
            }
            throw new PurchaseRequestException(Reason.CONFLICT,
                    "A decision has already been recorded for this request.");
        }

        repository.recordStatusChange(id, locked.actorId(), locked.status(), decision.status, note);
        if (decision == Decision.APPROVE) {
            repository.insertOrder(id, String.format(Locale.ROOT, "PO-%06d", id));
        }
        return readDetail(email, id);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public OrderDetail getOrder(String email, long id) {
        return repository.findOrder(email, id)
                .orElseThrow(() -> new PurchaseRequestException(Reason.NOT_FOUND, "Purchase order not found."));
    }

    private RequestDetail readDetail(String email, long id) {
        return repository.findDetail(email, id).orElseThrow(PurchaseRequestService::notFound);
    }

    private LockedRequest lockRequest(String email, long id, String role) {
        return repository.lockRequest(email, id, role).orElseThrow(PurchaseRequestService::notFound);
    }

    private void requireDraft(String status) {
        if (!status.equals("DRAFT")) {
            throw new PurchaseRequestException(Reason.CONFLICT, "Only draft requests can be changed.");
        }
    }

    private void validate(DraftInput draft) {
        if (draft.supplierId() == null || draft.supplierId() < 1 || !repository.supplierExists(draft.supplierId())) {
            throw invalidInput("Choose a supplier from the list.");
        }
        if (draft.items() == null) {
            throw invalidInput("Provide a list of line items for the draft.");
        }
        for (int index = 0; index < draft.items().size(); index++) {
            var item = draft.items().get(index);
            String label = "Line item " + (index + 1);
            if (item == null || item.description() == null || item.description().isBlank()) {
                throw invalidInput(label + " needs a description.");
            }
            if (item.quantity() == null || item.quantity() < 1) {
                throw invalidInput(label + " needs a positive whole-number quantity.");
            }
            if (item.unitPrice() == null || item.unitPrice().signum() < 0
                    || item.unitPrice().compareTo(MAX_UNIT_PRICE) > 0 || item.unitPrice().stripTrailingZeros().scale() > 2) {
                throw invalidInput(label + " needs a unit price from MYR 0.00 to MYR 9,999,999,999.99 with up to two decimals.");
            }
        }
    }

    private void insertItems(long requestId, List<LineInput> items) {
        for (var item : items) {
            repository.insertItem(requestId, item.description().strip(), item.quantity(), item.unitPrice());
        }
    }

    private static String justification(DraftInput draft) {
        return draft.justification() == null ? "" : draft.justification().strip();
    }

    private static PurchaseRequestException notFound() {
        return new PurchaseRequestException(Reason.NOT_FOUND, "Purchase request not found.");
    }

    private static PurchaseRequestException invalidInput(String detail) {
        return new PurchaseRequestException(Reason.INVALID_INPUT, detail);
    }

    private enum Decision {
        APPROVE("APPROVED"), REJECT("REJECTED");

        private final String status;

        Decision(String status) {
            this.status = status;
        }
    }
}
