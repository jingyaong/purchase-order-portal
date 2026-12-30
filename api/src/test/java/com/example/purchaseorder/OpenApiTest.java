package com.example.purchaseorder;

import com.example.purchaseorder.PurchaseOrderWorkflowTest.PortalClient;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.node.ObjectNode;

import java.util.List;

import static com.example.purchaseorder.PurchaseOrderWorkflowTest.parse;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "server.address=127.0.0.1")
@ActiveProfiles({"demo", "docs"})
@DirtiesContext
@Import(PurchaseOrderWorkflowTest.TestDatabase.class)
class OpenApiTest {

    @LocalServerPort
    private int port;

    @Test
    void swaggerDescribesTheProtectedWorkflow() throws Exception {
        var client = new PortalClient(port);
        assertThat(client.get("/swagger-ui/index.html").body()).contains("Swagger UI");
        assertThat(client.get("/swagger-ui/swagger-initializer.js").statusCode()).isEqualTo(200);
        assertThat(parse(client.get("/v3/api-docs/swagger-config"), 200).path("url").asString())
                .isEqualTo("/v3/api-docs");
        assertThat(client.get("/api/requests").statusCode()).isEqualTo(401);
        var spec = parse(client.get("/v3/api-docs"), 200);
        assertThat(spec.at("/components/securitySchemes/session/name").asString()).isEqualTo("JSESSIONID");
        var paths = spec.path("paths");
        for (String path : List.of("/api/csrf", "/api/session", "/api/suppliers", "/api/requests",
                "/api/requests/{id}", "/api/purchase-orders/{id}")) {
            assertThat(paths.path(path).at("/get/responses/200").isObject()).as(path).isTrue();
        }
        for (String path : List.of("/api/login", "/api/logout", "/api/requests", "/api/requests/{id}/submit",
                "/api/requests/{id}/decision")) {
            assertThat(paths.path(path).at("/post/parameters").toString()).as(path).contains("X-CSRF-TOKEN");
        }
        assertThat(paths.path("/api/login").at("/post/requestBody/content/application~1x-www-form-urlencoded/schema/properties")
                .propertyNames()).contains("email", "password");
        var create = paths.path("/api/requests").path("post");
        assertThat(create.at("/requestBody/content/application~1json/schema/$ref").asString()).endsWith("/DraftInput");
        assertThat(create.at("/responses/201/headers/Location").isObject()).isTrue();
        assertThat(create.at("/responses/201/content").toString()).contains("RequestDetail");
        assertThat(paths.path("/api/requests").at("/get/responses/200/content").toString()).contains("RequestPage");
        assertThat(paths.path("/api/requests/{id}/decision").at("/post/responses/200/content").toString())
                .contains("RequestDetail");
        assertThat(paths.path("/api/requests/{id}").at("/put/responses/200").isObject()).isTrue();
        var delete = paths.path("/api/requests/{id}").path("delete");
        assertThat(delete.path("parameters").toString()).contains("X-CSRF-TOKEN");
        assertThat(delete.path("responses").propertyNames()).contains("204", "401", "403", "404", "409");
    }

    @Test
    void documentedDraftExampleWorksWithSessionAndCsrf() throws Exception {
        var client = new PortalClient(port);
        var example = parse(client.get("/v3/api-docs"), 200).at("/components/schemas/DraftInput/example");
        var login = client.withCsrf("POST", "/api/login",
                "email=requester%40example.test&password=PortalDemo123%21", "application/x-www-form-urlencoded");
        assertThat(client.send(login).statusCode()).isEqualTo(204);
        assertThat(parse(client.get("/api/session"), 200).path("role").asString()).isEqualTo("REQUESTER");
        assertThat(parse(client.get("/api/suppliers"), 200).get(0).path("id")).isEqualTo(example.path("supplierId"));
        var created = parse(client.write("POST", "/api/requests", example.toString()), 201);
        var path = "/api/requests/" + created.at("/summary/id").asLong();
        assertThat(parse(client.get(path), 200).at("/summary/total").asString()).isEqualTo("59.85");
        ((ObjectNode) example.at("/items/0")).put("quantity", 4);
        assertThat(parse(client.write("PUT", path, example.toString()), 200).at("/summary/total").asString()).isEqualTo("79.80");
        assertThat(client.write("DELETE", path, null).statusCode()).isEqualTo(204);
        assertThat(client.get(path).statusCode()).isEqualTo(404);
        assertThat(client.write("POST", "/api/logout", null).statusCode()).isEqualTo(204);
        assertThat(client.get("/api/session").statusCode()).isEqualTo(401);
    }
}
