package com.example.purchaseorder.seed;

import com.example.purchaseorder.dto.DecisionInput;
import com.example.purchaseorder.dto.DraftInput;
import com.example.purchaseorder.dto.LineInput;
import com.example.purchaseorder.service.PurchaseRequestService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;

@Component
@Profile("demo & portfolio")
class PortfolioDemoRequests {

    private final JdbcClient jdbc;
    private final PurchaseRequestService requests;

    PortfolioDemoRequests(JdbcClient jdbc, PurchaseRequestService requests) {
        this.jdbc = jdbc;
        this.requests = requests;
    }

    void seed() {
        // Keep the check and inserts together when two instances start against the same demo database.
        jdbc.sql("LOCK TABLE purchase_requests IN SHARE ROW EXCLUSIVE MODE").update();
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM purchase_requests)").query(Boolean.class).single()) {
            return;
        }

        long restock = draft("Banyan Office Supply", "Restock supplies for the onboarding workshop.",
                item("A4 recycled paper (ream)", 6, "18.50"),
                item("Workshop notebook", 12, "7.90"));
        requests.submit(DemoData.REQUESTER, restock);
        requests.decide(DemoData.APPROVER, restock,
                new DecisionInput("APPROVE", "Approved within the workshop supplies budget."));

        long equipment = draft("Meranti Equipment Co.", "Replace the meeting-room projector.",
                item("Portable projector", 1, "1840.00"));
        requests.submit(DemoData.REQUESTER, equipment);
        requests.decide(DemoData.APPROVER, equipment,
                new DecisionInput("REJECT", "Please attach a second supplier quote."));

        long warehouse = draft("Selat Industrial Trading", "Prepare the stockroom for the quarterly inventory count.",
                item("Shelf label holder", 24, "4.20"),
                item("Reusable inventory tote", 8, "32.50"));
        requests.submit(DemoData.REQUESTER, warehouse);

        draft("Banyan Office Supply", "Buy materials for the upcoming team planning session.",
                item("Flip chart pad", 2, "24.50"),
                item("Whiteboard marker set", 4, "12.75"));
    }

    private long draft(String supplier, String justification, LineInput... items) {
        long supplierId = jdbc.sql("SELECT id FROM suppliers WHERE name = :name")
                .param("name", supplier).query(Long.class).single();
        var input = new DraftInput(supplierId, justification, List.of(items));
        return requests.create(DemoData.REQUESTER, input).summary().id();
    }

    private static LineInput item(String description, int quantity, String price) {
        return new LineInput(description, quantity, new BigDecimal(price));
    }
}
