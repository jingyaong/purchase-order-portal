package com.example.purchaseorder.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api")
class PortalController {

    private final JdbcClient jdbc;

    PortalController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Operation(tags = "Session", summary = "Get a CSRF token before login or a write")
    @GetMapping("/csrf")
    CsrfResponse csrf(@Parameter(hidden = true) CsrfToken token) {
        return new CsrfResponse(token.getHeaderName(), token.getToken());
    }

    @Operation(tags = "Session", summary = "Read the signed-in account and role")
    @GetMapping("/session")
    Account session(Principal principal) {
        return jdbc.sql("SELECT display_name, email, role FROM users WHERE email = :email")
                .param("email", principal.getName())
                .query((row, index) -> new Account(
                        row.getString("display_name"), row.getString("email"), row.getString("role")))
                .single();
    }

    @Operation(tags = "Suppliers", summary = "List supplier IDs and names for draft requests")
    @GetMapping("/suppliers")
    List<Supplier> suppliers() {
        return jdbc.sql("SELECT id, name FROM suppliers ORDER BY name")
                .query((row, index) -> new Supplier(row.getLong("id"), row.getString("name")))
                .list();
    }

    record CsrfResponse(String headerName, String token) {}

    record Account(String displayName, String email, String role) {}

    record Supplier(long id, String name) {}
}
