package com.example.purchaseorder;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistrar;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.CookieManager;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"server.address=127.0.0.1", "debug=false"})
@ActiveProfiles("demo")
@DirtiesContext
@Import(PurchaseOrderWorkflowTest.TestDatabase.class)
class PurchaseOrderWorkflowTest {

    private static final String REQUESTER = "requester@example.test";
    private static final String APPROVER = "approver@example.test";
    private static final String OTHER_REQUESTER = "other-requester@example.test";
    private static final String PASSWORD = "PortalDemo123!";
    private static final String REQUESTS = "/api/requests";
    private static final JsonMapper JSON = new JsonMapper();

    @Autowired
    private JdbcClient db;

    @LocalServerPort
    private int port;

    @BeforeEach
    void addAnotherRequester() {
        db.sql("""
                INSERT INTO users (email, display_name, password_hash, role)
                SELECT :email, 'Sera Low', password_hash, role FROM users WHERE email = :requester
                ON CONFLICT (email) DO NOTHING
                """).param("email", OTHER_REQUESTER).param("requester", REQUESTER).update();
    }

    @Test
    void requesterSubmitsDraftAndOpensApprovedOrder() throws Exception {
        var requester = signIn(REQUESTER);
        var approver = signIn(APPROVER);
        long id = createDraft(requester, List.of());
        var updated = parse(requester.write("PUT", requestPath(id), draftBody(List.of(
                item("Packing sleeves", 3, "19.95"), item("Labels", 2, "0.10")))), 200);
        assertThat(updated.path("summary").path("total").asString()).isEqualTo("60.05");
        var submitted = submit(requester, id);
        assertThat(status(submitted)).isEqualTo("SUBMITTED");
        assertThat(submitted.path("history").get(0).path("actor").asString()).isEqualTo("Amira Tan");
        assertThat(requestIds(parse(approver.get(REQUESTS), 200))).contains(id);

        var approved = parse(approver.write("POST", requestPath(id) + "/decision",
                decisionBody("APPROVE", "Within the approved budget.")), 200);
        assertThat(status(approved)).isEqualTo("APPROVED");
        var decision = approved.path("history").get(1);
        assertThat(decision.path("actor").asString()).isEqualTo("Daniel Lim");
        assertThat(decision.path("note").asString()).isEqualTo("Within the approved budget.");
        assertThat(parse(requester.get(requestPath(id)), 200)).isEqualTo(approved);
        assertThat(requestIds(parse(approver.get(REQUESTS), 200))).doesNotContain(id);
        assertThat(requestIds(parse(approver.get(REQUESTS + "?decided=true"), 200))).contains(id);

        long orderId = approved.path("purchaseOrderId").asLong();
        var order = parse(requester.get(orderPath(orderId)), 200);
        assertThat(order.path("summary").path("orderNumber").asString()).isEqualTo(orderNumber(id));
        assertThat(order.path("summary").path("total").asString()).isEqualTo("60.05");
        assertThat(order.path("items")).isEqualTo(updated.path("items"));
        assertThat(Instant.parse(order.path("summary").path("issuedAt").asString()))
                .isEqualTo(Instant.parse(decision.path("occurredAt").asString()));
    }

    @Test
    void rejectedRequestShowsTheReasonInHistory() throws Exception {
        var requester = signIn(REQUESTER);
        var approver = signIn(APPROVER);
        long id = createSubmittedRequest(requester);
        var rejected = parse(approver.write("POST", requestPath(id) + "/decision",
                decisionBody("REJECT", "Please get a second quote.")), 200);
        assertThat(status(rejected)).isEqualTo("REJECTED");
        assertThat(rejected.path("purchaseOrderId").isNull()).isTrue();
        assertThat(countOrders(id)).isZero();
        var visible = parse(requester.get(requestPath(id)), 200);
        assertThat(visible.path("history").get(1).path("note").asString()).isEqualTo("Please get a second quote.");
        assertThat(requester.write("PUT", requestPath(id), draftBody(List.of())).statusCode()).isEqualTo(409);
    }

    @Test
    void invalidLinesAndDecisionsLeaveTheRequestIntact() throws Exception {
        var requester = signIn(REQUESTER);
        var approver = signIn(APPROVER);
        long id = createDraft(requester, List.of());
        var rejectedSubmit = parse(requester.write("POST", requestPath(id) + "/submit", null), 400);
        assertThat(rejectedSubmit.path("detail").asString()).contains("at least one line item");

        for (var invalid : List.of(item("Packing sleeves", 0, "19.95"), item("Packing sleeves", 1.5, "19.95"),
                item("Packing sleeves", 1, "-0.01"), item("Packing sleeves", 1, "19.955"), item("  ", 1, "0.10"))) {
            assertThat(requester.write("PUT", requestPath(id), draftBody(List.of(invalid))).statusCode()).isEqualTo(400);
        }
        assertThat(parse(requester.get(requestPath(id)), 200).path("items").isEmpty()).isTrue();

        long submittedId = createSubmittedRequest(requester);
        String decisionPath = requestPath(submittedId) + "/decision";
        assertThat(approver.write("POST", decisionPath, decisionBody("APPROVE", "  ")).statusCode()).isEqualTo(400);
        assertThat(approver.write("POST", decisionPath, decisionBody(0, "Within budget")).statusCode()).isEqualTo(400);
        assertThat(status(parse(requester.get(requestPath(submittedId)), 200))).isEqualTo("SUBMITTED");
        assertThat(countOrders(submittedId)).isZero();
    }

    @Test
    void rolesAndOwnershipControlAccess() throws Exception {
        var guest = new PortalClient(port);
        var requester = signIn(REQUESTER);
        var approver = signIn(APPROVER);
        var other = signIn(OTHER_REQUESTER);
        long id = createDraft(requester, List.of(item("Packing sleeves", 3, "19.95")));
        String path = requestPath(id);
        assertThat(guest.get(REQUESTS).statusCode()).isEqualTo(401);
        assertThat(approver.get(path).statusCode()).isEqualTo(404);
        assertThat(requestIds(parse(approver.get(REQUESTS), 200))).doesNotContain(id);
        assertThat(approver.write("POST", REQUESTS, draftBody(List.of())).statusCode()).isEqualTo(403);
        assertThat(approver.write("PUT", path, draftBody(List.of())).statusCode()).isEqualTo(403);
        assertThat(approver.write("POST", path + "/submit", null).statusCode()).isEqualTo(403);
        submit(requester, id);
        assertThat(requestIds(parse(other.get(REQUESTS), 200))).doesNotContain(id);
        assertThat(other.get(path).statusCode()).isEqualTo(404);
        assertThat(other.write("PUT", path, draftBody(List.of())).statusCode()).isEqualTo(404);
        assertThat(other.write("POST", path + "/submit", null).statusCode()).isEqualTo(404);

        String decisionPath = path + "/decision";
        String approval = decisionBody("APPROVE", "Within budget");
        assertThat(requester.write("POST", decisionPath, approval).statusCode()).isEqualTo(403);
        assertThat(approver.send(approver.request(decisionPath).POST(HttpRequest.BodyPublishers.ofString(approval))
                .header("Content-Type", "application/json").build()).statusCode()).isEqualTo(403);
        long orderId = parse(approver.write("POST", decisionPath, approval), 200).path("purchaseOrderId").asLong();
        assertThat(approver.get(orderPath(orderId)).statusCode()).isEqualTo(200);
        assertThat(other.get(orderPath(orderId)).statusCode()).isEqualTo(404);
        assertThat(guest.get(orderPath(orderId)).statusCode()).isEqualTo(401);
    }

    @Test
    void concurrentApprovalsRecordOneDecisionAndIssueOneOrder() throws Exception {
        var requester = signIn(REQUESTER);
        var approver = signIn(APPROVER);
        long id = createSubmittedRequest(requester);
        String path = requestPath(id) + "/decision";
        String approval = decisionBody("APPROVE", "Within budget");
        HttpRequest first = approver.withCsrf("POST", path, approval, "application/json");
        HttpRequest retry = approver.withCsrf("POST", path, approval, "application/json");
        var firstResponse = approver.client.sendAsync(first, HttpResponse.BodyHandlers.ofString());
        var retryResponse = approver.client.sendAsync(retry, HttpResponse.BodyHandlers.ofString());
        var approved = parse(firstResponse.join(), 200);
        assertThat(parse(retryResponse.join(), 200)).isEqualTo(approved);
        assertThat(approved.path("history").size()).isEqualTo(2);
        assertThat(countOrders(id)).isEqualTo(1);
        assertThat(approver.write("POST", path, decisionBody("REJECT", "Changed my mind")).statusCode()).isEqualTo(409);
        assertThat(parse(requester.get(requestPath(id)), 200)).isEqualTo(approved);
    }

    @Test
    void failedOrderIssuanceRollsBackTheDecision() throws Exception {
        var requester = signIn(REQUESTER);
        var approver = signIn(APPROVER);
        long existingId = createSubmittedRequest(requester);
        String approval = decisionBody("APPROVE", "Within budget");
        parse(approver.write("POST", requestPath(existingId) + "/decision", approval), 200);
        long id = createSubmittedRequest(requester);
        renumberOrder(existingId, orderNumber(id));
        try {
            assertThat(approver.write("POST", requestPath(id) + "/decision", approval).statusCode()).isEqualTo(500);
            var rolledBack = parse(requester.get(requestPath(id)), 200);
            assertThat(status(rolledBack)).isEqualTo("SUBMITTED");
            assertThat(rolledBack.path("history").size()).isEqualTo(1);
            assertThat(countOrders(id)).isZero();
        } finally {
            renumberOrder(existingId, orderNumber(existingId));
        }
        assertThat(status(parse(approver.write("POST", requestPath(id) + "/decision", approval), 200)))
                .isEqualTo("APPROVED");
    }

    private long createDraft(PortalClient requester, List<Map<String, Object>> items) throws Exception {
        var response = requester.write("POST", REQUESTS, draftBody(items));
        var draft = parse(response, 201);
        assertThat(status(draft)).isEqualTo("DRAFT");
        long id = draft.path("summary").path("id").asLong();
        assertThat(response.headers().firstValue("Location")).hasValue(requestPath(id));
        return id;
    }

    private long createSubmittedRequest(PortalClient requester) throws Exception {
        long id = createDraft(requester, List.of(item("Packing sleeves", 3, "19.95")));
        submit(requester, id);
        return id;
    }

    private JsonNode submit(PortalClient requester, long id) throws Exception {
        return parse(requester.write("POST", requestPath(id) + "/submit", null), 200);
    }

    private String draftBody(List<Map<String, Object>> items) {
        long supplier = db.sql("SELECT min(id) FROM suppliers").query(Long.class).single();
        return JSON.writeValueAsString(Map.of("supplierId", supplier, "justification", "Workshop materials", "items", items));
    }

    private int countOrders(long requestId) {
        return db.sql("SELECT count(*) FROM purchase_orders WHERE request_id = :id")
                .param("id", requestId).query(Integer.class).single();
    }

    private void renumberOrder(long requestId, String number) {
        db.sql("UPDATE purchase_orders SET order_number = :number WHERE request_id = :id")
                .param("id", requestId).param("number", number).update();
    }

    private PortalClient signIn(String email) throws Exception {
        var session = new PortalClient(port);
        String form = "email=" + URLEncoder.encode(email, StandardCharsets.UTF_8)
                + "&password=" + URLEncoder.encode(PASSWORD, StandardCharsets.UTF_8);
        var response = session.send(session.withCsrf("POST", "/api/login", form, "application/x-www-form-urlencoded"));
        assertThat(response.statusCode()).isEqualTo(204);
        return session;
    }

    private static Map<String, Object> item(String description, Number quantity, String price) {
        return Map.of("description", description, "quantity", quantity, "unitPrice", price);
    }

    private static String decisionBody(Object decision, String note) {
        return JSON.writeValueAsString(Map.of("decision", decision, "note", note));
    }

    private static String status(JsonNode detail) {
        return detail.path("summary").path("status").asString();
    }

    private static List<Long> requestIds(JsonNode list) {
        return StreamSupport.stream(list.spliterator(), false).map(row -> row.path("id").asLong()).toList();
    }

    private static String requestPath(long id) {
        return REQUESTS + "/" + id;
    }

    private static String orderPath(long id) {
        return "/api/purchase-orders/" + id;
    }

    private static String orderNumber(long requestId) {
        return String.format(Locale.ROOT, "PO-%06d", requestId);
    }

    private static JsonNode parse(HttpResponse<String> response, int expectedStatus) {
        assertThat(response.statusCode()).as("Response for %s", response.uri()).isEqualTo(expectedStatus);
        return JSON.readTree(response.body());
    }

    private static final class PortalClient {
        private final String base;
        private final HttpClient client = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();

        PortalClient(int port) {
            base = "http://127.0.0.1:" + port;
        }

        HttpResponse<String> get(String path) throws IOException, InterruptedException {
            return send(request(path).GET().build());
        }

        HttpResponse<String> write(String method, String path, String body) throws IOException, InterruptedException {
            return send(withCsrf(method, path, body, "application/json"));
        }

        HttpRequest withCsrf(String method, String path, String body, String contentType) throws IOException, InterruptedException {
            var csrf = parse(get("/api/csrf"), 200);
            var builder = request(path).header(csrf.path("headerName").asString(), csrf.path("token").asString());
            if (body == null) {
                return builder.method(method, HttpRequest.BodyPublishers.noBody()).build();
            }
            return builder.header("Content-Type", contentType).method(method, HttpRequest.BodyPublishers.ofString(body)).build();
        }

        HttpRequest.Builder request(String path) {
            return HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(10));
        }

        HttpResponse<String> send(HttpRequest request) throws IOException, InterruptedException {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class TestDatabase {
        @Bean(destroyMethod = "close")
        EmbeddedPostgres postgres() throws IOException {
            return EmbeddedPostgres.start();
        }

        @Bean
        DynamicPropertyRegistrar testDatasource(EmbeddedPostgres postgres) {
            return registry -> {
                registry.add("spring.datasource.url", () -> postgres.getJdbcUrl("postgres", "postgres"));
                registry.add("spring.datasource.username", () -> "postgres");
                registry.add("spring.datasource.password", () -> "");
                registry.add("spring.flyway.url", () -> postgres.getJdbcUrl("postgres", "postgres"));
                registry.add("spring.flyway.user", () -> "postgres");
                registry.add("spring.flyway.password", () -> "");
            };
        }
    }
}
