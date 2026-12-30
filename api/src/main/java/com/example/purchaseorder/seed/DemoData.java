package com.example.purchaseorder.seed;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("demo")
class DemoData implements ApplicationRunner {

    static final String REQUESTER = "requester@example.test";
    static final String APPROVER = "approver@example.test";
    private static final String DEMO_PASSWORD = "PortalDemo123!";

    private final JdbcClient jdbc;
    private final PasswordEncoder passwords;
    private final ObjectProvider<PortfolioDemoRequests> portfolioRequests;

    DemoData(JdbcClient jdbc, PasswordEncoder passwords, ObjectProvider<PortfolioDemoRequests> portfolioRequests) {
        this.jdbc = jdbc;
        this.passwords = passwords;
        this.portfolioRequests = portfolioRequests;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments arguments) {
        addUser(REQUESTER, "Amira Tan", "REQUESTER");
        addUser(APPROVER, "Daniel Lim", "APPROVER");

        jdbc.sql("""
                INSERT INTO suppliers (name) VALUES
                    ('Banyan Office Supply'),
                    ('Meranti Equipment Co.'),
                    ('Selat Industrial Trading')
                ON CONFLICT (name) DO NOTHING
                """).update();
        portfolioRequests.ifAvailable(PortfolioDemoRequests::seed);
    }

    private void addUser(String email, String name, String role) {
        jdbc.sql("""
                INSERT INTO users (email, display_name, role, password_hash)
                VALUES (:email, :name, :role, :password)
                ON CONFLICT (email) DO NOTHING
                """)
                .param("email", email)
                .param("name", name)
                .param("role", role)
                .param("password", passwords.encode(DEMO_PASSWORD))
                .update();
    }
}
