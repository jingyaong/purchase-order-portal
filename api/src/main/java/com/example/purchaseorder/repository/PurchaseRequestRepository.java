package com.example.purchaseorder.repository;

import com.example.purchaseorder.dto.LineItem;
import com.example.purchaseorder.dto.OrderDetail;
import com.example.purchaseorder.dto.OrderSummary;
import com.example.purchaseorder.dto.RequestDetail;
import com.example.purchaseorder.dto.RequestEvent;
import com.example.purchaseorder.dto.RequestPage;
import com.example.purchaseorder.dto.RequestQuery;
import com.example.purchaseorder.dto.RequestSummary;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class PurchaseRequestRepository {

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

    PurchaseRequestRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public RequestPage findVisibleRequests(String email, RequestQuery query) {
        String filters = """
                AND (viewer.role = 'REQUESTER'
                    OR (:decided AND r.status IN ('APPROVED', 'REJECTED'))
                    OR (NOT :decided AND r.status = 'SUBMITTED'))
                AND (:status = '' OR r.status = :status)
                """;
        Object search;
        if (query.search().matches("#?[0-9]+")) {
            filters += " AND r.id = :search";
            try {
                search = Long.parseLong(query.search().replace("#", ""));
            } catch (NumberFormatException outOfRange) {
                return new RequestPage(List.of(), query.page(), query.size(), 0);
            }
        } else {
            filters += " AND (:search = '' OR strpos(lower(s.name), lower(:search)) > 0)";
            search = query.search();
        }
        var params = Map.of("email", email, "decided", query.decided(), "status", query.status(), "search", search);
        long total = jdbc.sql("SELECT count(*) " + VISIBLE_REQUESTS + filters)
                .params(params).query(Long.class).single();
        long offset = (long) query.page() * query.size();
        if (offset >= total) {
            return new RequestPage(List.of(), query.page(), query.size(), total);
        }
        String orderBy = query.sort().equals("oldest")
                ? " ORDER BY r.updated_at ASC, r.id ASC"
                : " ORDER BY r.updated_at DESC, r.id DESC";
        var items = jdbc.sql(SELECT_REQUESTS + filters + orderBy + " LIMIT :size OFFSET :offset")
                .params(params).param("size", query.size()).param("offset", offset)
                .query(REQUEST_ROW).list().stream().map(RequestRow::summary).toList();
        return new RequestPage(items, query.page(), query.size(), total);
    }

    public Optional<RequestDetail> findDetail(String email, long id) {
        return jdbc.sql(SELECT_REQUESTS + "AND r.id = :id")
                .param("email", email).param("id", id).query(REQUEST_ROW).optional()
                .map(request -> new RequestDetail(request.summary(), request.justification(),
                        readItems(id), readHistory(id), request.orderId()));
    }

    public Optional<OrderDetail> findOrder(String email, long id) {
        return jdbc.sql("""
                SELECT po.id, po.order_number, po.issued_at, r.id AS request_id,
                       s.name AS supplier_name, requester.display_name AS requester_name,
                """ + TOTAL_COLUMN + VISIBLE_REQUESTS + "AND po.id = :id AND r.status = 'APPROVED'")
                .param("email", email).param("id", id)
                .query((row, index) -> new OrderSummary(row.getLong("id"), row.getString("order_number"),
                        row.getLong("request_id"), row.getString("supplier_name"), row.getString("requester_name"),
                        row.getObject("issued_at", OffsetDateTime.class).toInstant(), row.getBigDecimal("total").toPlainString()))
                .optional().map(order -> new OrderDetail(order, readItems(order.requestId())));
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

    private List<RequestEvent> readHistory(long id) {
        return jdbc.sql("""
                SELECT e.id, e.to_status, e.occurred_at, e.decision_note, u.display_name
                FROM request_events e JOIN users u ON u.id = e.actor_id
                WHERE e.request_id = :id ORDER BY e.occurred_at, e.id
                """)
                .param("id", id).query((row, index) -> new RequestEvent(row.getLong("id"), row.getString("to_status"),
                        row.getString("display_name"), row.getObject("occurred_at", OffsetDateTime.class).toInstant(),
                        row.getString("decision_note"))).list();
    }

    public Optional<LockedRequest> lockRequest(String email, long id, String role) {
        return jdbc.sql("SELECT r.status, viewer.id AS actor_id " + VISIBLE_REQUESTS
                        + "AND r.id = :id AND viewer.role = :role FOR UPDATE OF r")
                .param("id", id).param("email", email).param("role", role)
                .query((row, index) -> new LockedRequest(row.getString("status"), row.getLong("actor_id"))).optional();
    }

    public boolean supplierExists(long id) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM suppliers WHERE id = :id)")
                .param("id", id).query(Boolean.class).single();
    }

    public boolean hasItems(long id) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM purchase_request_items WHERE request_id = :id)")
                .param("id", id).query(Boolean.class).single();
    }

    public Optional<Long> insertDraft(String email, long supplierId, String justification) {
        return jdbc.sql("""
                INSERT INTO purchase_requests (requester_id, supplier_id, justification)
                SELECT id, :supplier, :justification FROM users WHERE email = :email AND role = 'REQUESTER'
                RETURNING id
                """)
                .param("email", email).param("supplier", supplierId)
                .param("justification", justification).query(Long.class).optional();
    }

    public void updateDraft(long id, long supplierId, String justification) {
        jdbc.sql("""
                UPDATE purchase_requests
                SET supplier_id = :supplier, justification = :justification, updated_at = clock_timestamp()
                WHERE id = :id
                """)
                .param("id", id).param("supplier", supplierId)
                .param("justification", justification).update();
    }

    public void deleteDraft(long id) {
        jdbc.sql("DELETE FROM purchase_requests WHERE id = :id").param("id", id).update();
    }

    public void deleteItems(long requestId) {
        jdbc.sql("DELETE FROM purchase_request_items WHERE request_id = :id").param("id", requestId).update();
    }

    public void insertItem(long requestId, String description, int quantity, BigDecimal unitPrice) {
        jdbc.sql("""
                INSERT INTO purchase_request_items (request_id, description, quantity, unit_price)
                VALUES (:id, :description, :quantity, :price)
                """)
                .param("id", requestId).param("description", description)
                .param("quantity", quantity).param("price", unitPrice).update();
    }

    public void recordStatusChange(long id, long actorId, String from, String to, String note) {
        jdbc.sql("UPDATE purchase_requests SET status = :to, updated_at = clock_timestamp() WHERE id = :id")
                .param("id", id).param("to", to).update();
        jdbc.sql("""
                INSERT INTO request_events (request_id, actor_id, from_status, to_status, decision_note, occurred_at)
                SELECT id, :actor, :from, :to, :note, updated_at FROM purchase_requests WHERE id = :id
                """)
                .param("id", id).param("actor", actorId).param("from", from).param("to", to)
                .param("note", note, Types.VARCHAR).update();
    }

    public boolean hasDecision(long id, long actorId, String status, String note) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM request_events
                               WHERE request_id = :id AND actor_id = :actor AND from_status = 'SUBMITTED'
                                 AND to_status = :status AND decision_note = :note)
                """)
                .param("id", id).param("actor", actorId).param("status", status).param("note", note)
                .query(Boolean.class).single();
    }

    public void insertOrder(long requestId, String orderNumber) {
        jdbc.sql("""
                INSERT INTO purchase_orders (request_id, order_number, issued_at)
                SELECT id, :number, updated_at FROM purchase_requests WHERE id = :id
                """)
                .param("id", requestId).param("number", orderNumber).update();
    }

    private record RequestRow(RequestSummary summary, String justification, Long orderId) {}

    public record LockedRequest(String status, long actorId) {}
}
