package com.example.purchaseorder;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;

@Service
class PurchaseRequestService {

    private static final BigDecimal MAX_UNIT_PRICE = new BigDecimal("9999999999.99");
    private static final String TOTAL_COLUMN = """
            COALESCE((SELECT SUM(i.quantity * i.unit_price)
                      FROM purchase_request_items i WHERE i.request_id = r.id), 0.00) AS total
            """;
    private static final String VISIBLE_REQUESTS = """
            FROM purchase_requests r
            JOIN users requester ON requester.id = r.requester_id
            JOIN users viewer ON viewer.email = :email
            JOIN suppliers s ON s.id = r.supplier_id
            LEFT JOIN purchase_orders po ON po.request_id = r.id
            WHERE ((viewer.role = 'REQUESTER' AND viewer.id = r.requester_id)
                OR (viewer.role = 'APPROVER' AND r.status IN ('SUBMITTED', 'APPROVED', 'REJECTED')))
            """;
    private static final String SELECT_REQUESTS = """
            SELECT r.id, r.supplier_id, s.name AS supplier_name, requester.display_name AS requester_name,
                   r.status, r.justification, po.id AS order_id,
            """ + TOTAL_COLUMN + VISIBLE_REQUESTS;

    private static final RowMapper<RequestRow> REQUEST_ROW = (row, index) -> new RequestRow(
            new RequestSummary(row.getLong("id"), row.getLong("supplier_id"), row.getString("supplier_name"),
                    row.getString("requester_name"), row.getString("status"), row.getBigDecimal("total").toPlainString()),
            row.getString("justification"), row.getObject("order_id", Long.class));

    private final JdbcClient jdbc;

    PurchaseRequestService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<RequestSummary> list(String email, boolean decided) {
        return jdbc.sql(SELECT_REQUESTS + """
                AND (viewer.role = 'REQUESTER'
                    OR (:decided AND r.status IN ('APPROVED', 'REJECTED'))
                    OR (NOT :decided AND r.status = 'SUBMITTED'))
                ORDER BY r.updated_at DESC, r.id DESC
                """)
                .param("email", email).param("decided", decided)
                .query(REQUEST_ROW).list().stream().map(RequestRow::summary).toList();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RequestDetail get(String email, long id) {
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail create(String email, DraftInput draft) {
        validate(draft);
        long id = jdbc.sql("""
                INSERT INTO purchase_requests (requester_id, supplier_id, justification)
                SELECT id, :supplier, :justification FROM users WHERE email = :email AND role = 'REQUESTER'
                RETURNING id
                """)
                .param("email", email).param("supplier", draft.supplierId())
                .param("justification", justification(draft)).query(Long.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
        insertItems(id, draft.items());
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail update(String email, long id, DraftInput draft) {
        requireDraft(lockRequest(email, id, "REQUESTER").status());
        validate(draft);
        jdbc.sql("""
                UPDATE purchase_requests
                SET supplier_id = :supplier, justification = :justification, updated_at = clock_timestamp()
                WHERE id = :id
                """)
                .param("id", id).param("supplier", draft.supplierId())
                .param("justification", justification(draft)).update();
        jdbc.sql("DELETE FROM purchase_request_items WHERE request_id = :id").param("id", id).update();
        insertItems(id, draft.items());
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail submit(String email, long id) {
        var locked = lockRequest(email, id, "REQUESTER");
        String status = locked.status();
        if (status.equals("SUBMITTED")) {
            return readDetail(email, id);
        }
        requireDraft(status);
        boolean hasItems = jdbc.sql("SELECT EXISTS (SELECT 1 FROM purchase_request_items WHERE request_id = :id)")
                .param("id", id).query(Boolean.class).single();
        if (!hasItems) {
            throw badRequest("Add at least one line item before submitting the request.");
        }

        changeStatus(id, locked.actorId(), status, "SUBMITTED", null);
        return readDetail(email, id);
    }

    @Transactional
    public RequestDetail decide(String email, long id, DecisionInput input) {
        var locked = lockRequest(email, id, "APPROVER");
        if (input.decision() == null || input.note() == null || input.note().isBlank()) {
            throw badRequest("Choose a decision and enter a note for the requester.");
        }
        Decision decision;
        try {
            decision = Decision.valueOf(input.decision());
        } catch (IllegalArgumentException exception) {
            throw badRequest("Choose Approve or Reject for this request.");
        }
        String note = input.note().strip();
        if (!locked.status().equals("SUBMITTED")) {
            if (locked.status().equals(decision.status) && sameDecision(id, locked.actorId(), decision, note)) {
                return readDetail(email, id);
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A decision has already been recorded for this request.");
        }

        changeStatus(id, locked.actorId(), locked.status(), decision.status, note);
        if (decision == Decision.APPROVE) {
            jdbc.sql("""
                    INSERT INTO purchase_orders (request_id, order_number, issued_at)
                    SELECT id, :number, updated_at FROM purchase_requests WHERE id = :id
                    """)
                    .param("id", id).param("number", String.format(Locale.ROOT, "PO-%06d", id)).update();
        }
        return readDetail(email, id);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public OrderDetail getOrder(String email, long id) {
        var order = jdbc.sql("""
                SELECT po.id, po.order_number, po.issued_at, r.id AS request_id,
                       s.name AS supplier_name, requester.display_name AS requester_name,
                """ + TOTAL_COLUMN + VISIBLE_REQUESTS + "AND po.id = :id AND r.status = 'APPROVED'")
                .param("email", email).param("id", id)
                .query((row, index) -> new OrderSummary(row.getLong("id"), row.getString("order_number"),
                        row.getLong("request_id"), row.getString("supplier_name"), row.getString("requester_name"),
                        row.getObject("issued_at", OffsetDateTime.class).toInstant(), row.getBigDecimal("total").toPlainString()))
                .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Purchase order not found."));
        return new OrderDetail(order, readItems(order.requestId()));
    }

    private void changeStatus(long id, long actorId, String from, String to, String note) {
        jdbc.sql("UPDATE purchase_requests SET status = :to, updated_at = clock_timestamp() WHERE id = :id")
                .param("id", id).param("to", to).update();
        jdbc.sql("""
                INSERT INTO request_events (request_id, actor_id, from_status, to_status, decision_note, occurred_at)
                SELECT id, :actor, :from, :to, :note, updated_at FROM purchase_requests WHERE id = :id
                """)
                .param("id", id).param("actor", actorId).param("from", from).param("to", to)
                .param("note", note, Types.VARCHAR).update();
    }

    private boolean sameDecision(long id, long actorId, Decision decision, String note) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM request_events
                               WHERE request_id = :id AND actor_id = :actor AND from_status = 'SUBMITTED'
                                 AND to_status = :status AND decision_note = :note)
                """)
                .param("id", id).param("actor", actorId).param("status", decision.status).param("note", note)
                .query(Boolean.class).single();
    }

    private RequestDetail readDetail(String email, long id) {
        var request = jdbc.sql(SELECT_REQUESTS + "AND r.id = :id")
                .param("email", email).param("id", id).query(REQUEST_ROW).optional()
                .orElseThrow(PurchaseRequestService::notFound);
        var items = readItems(id);
        var history = jdbc.sql("""
                SELECT e.id, e.to_status, e.occurred_at, e.decision_note, u.display_name
                FROM request_events e JOIN users u ON u.id = e.actor_id
                WHERE e.request_id = :id ORDER BY e.occurred_at, e.id
                """)
                .param("id", id).query((row, index) -> new RequestEvent(row.getLong("id"), row.getString("to_status"),
                        row.getString("display_name"), row.getObject("occurred_at", OffsetDateTime.class).toInstant(),
                        row.getString("decision_note"))).list();
        return new RequestDetail(request.summary(), request.justification(), items, history, request.orderId());
    }

    private List<LineItem> readItems(long id) {
        return jdbc.sql("""
                SELECT id, description, quantity, unit_price, quantity * unit_price AS line_total
                FROM purchase_request_items WHERE request_id = :id ORDER BY id
                """)
                .param("id", id).query((row, index) -> new LineItem(row.getLong("id"), row.getString("description"),
                        row.getInt("quantity"), row.getBigDecimal("unit_price").toPlainString(),
                        row.getBigDecimal("line_total").toPlainString())).list();
    }

    private LockedRequest lockRequest(String email, long id, String role) {
        return jdbc.sql("SELECT r.status, viewer.id AS actor_id " + VISIBLE_REQUESTS
                        + "AND r.id = :id AND viewer.role = :role FOR UPDATE OF r")
                .param("id", id).param("email", email).param("role", role)
                .query((row, index) -> new LockedRequest(row.getString("status"), row.getLong("actor_id"))).optional()
                .orElseThrow(PurchaseRequestService::notFound);
    }

    private void requireDraft(String status) {
        if (!status.equals("DRAFT")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only draft requests can be changed.");
        }
    }

    private void validate(DraftInput draft) {
        if (draft.supplierId() == null || draft.supplierId() < 1 || !jdbc.sql(
                "SELECT EXISTS (SELECT 1 FROM suppliers WHERE id = :id)")
                .param("id", draft.supplierId()).query(Boolean.class).single()) {
            throw badRequest("Choose a supplier from the list.");
        }
        if (draft.items() == null) {
            throw badRequest("Provide a list of line items for the draft.");
        }
        for (int index = 0; index < draft.items().size(); index++) {
            var item = draft.items().get(index);
            String label = "Line item " + (index + 1);
            if (item == null || item.description() == null || item.description().isBlank()) {
                throw badRequest(label + " needs a description.");
            }
            if (item.quantity() == null || item.quantity() < 1) {
                throw badRequest(label + " needs a positive whole-number quantity.");
            }
            if (item.unitPrice() == null || item.unitPrice().signum() < 0
                    || item.unitPrice().compareTo(MAX_UNIT_PRICE) > 0 || item.unitPrice().stripTrailingZeros().scale() > 2) {
                throw badRequest(label + " needs a unit price from MYR 0.00 to MYR 9,999,999,999.99 with up to two decimals.");
            }
        }
    }

    private void insertItems(long requestId, List<LineInput> items) {
        for (var item : items) {
            jdbc.sql("""
                    INSERT INTO purchase_request_items (request_id, description, quantity, unit_price)
                    VALUES (:id, :description, :quantity, :price)
                    """)
                    .param("id", requestId).param("description", item.description().strip())
                    .param("quantity", item.quantity()).param("price", item.unitPrice()).update();
        }
    }

    private static String justification(DraftInput draft) {
        return draft.justification() == null ? "" : draft.justification().strip();
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Purchase request not found.");
    }

    private static ResponseStatusException badRequest(String detail) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, detail);
    }

    record DraftInput(Long supplierId, String justification, List<LineInput> items) {}

    record LineInput(String description, Integer quantity, BigDecimal unitPrice) {}

    record DecisionInput(String decision, String note) {}

    private enum Decision {
        APPROVE("APPROVED"), REJECT("REJECTED");

        private final String status;

        Decision(String status) {
            this.status = status;
        }
    }

    record RequestSummary(long id, long supplierId, String supplierName, String requesterName, String status, String total) {}

    record RequestDetail(RequestSummary summary, String justification, List<LineItem> items, List<RequestEvent> history,
                         Long purchaseOrderId) {}

    record LineItem(long id, String description, int quantity, String unitPrice, String lineTotal) {}

    record RequestEvent(long id, String status, String actor, Instant occurredAt, String note) {}

    record OrderSummary(long id, String orderNumber, long requestId, String supplierName, String requesterName,
                        Instant issuedAt, String total) {}

    record OrderDetail(OrderSummary summary, List<LineItem> items) {}

    private record RequestRow(RequestSummary summary, String justification, Long orderId) {}

    private record LockedRequest(String status, long actorId) {}
}
