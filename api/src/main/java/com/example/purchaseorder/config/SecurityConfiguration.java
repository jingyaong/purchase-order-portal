package com.example.purchaseorder.config;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

import java.util.Locale;

@Configuration
class SecurityConfiguration {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, Environment environment) throws Exception {
        String[] publicFiles = {"/", "/index.html", "/assets/**", "/demo/purchase-order-demo.webm"};
        if (environment.matchesProfiles("docs")) {
            http.authorizeHttpRequests(requests -> requests.requestMatchers(HttpMethod.GET,
                    "/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs", "/v3/api-docs/**", "/v3/api-docs.yaml")
                    .permitAll());
        }
        return http
                .authorizeHttpRequests(requests -> requests
                        .requestMatchers("/actuator/health", "/api/csrf").permitAll()
                        .requestMatchers(HttpMethod.GET, publicFiles).permitAll()
                        .requestMatchers(HttpMethod.HEAD, publicFiles).permitAll()
                        .requestMatchers(HttpMethod.GET, FrontendRoutes.PATHS).permitAll()
                        .requestMatchers(HttpMethod.HEAD, FrontendRoutes.PATHS).permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/requests", "/api/requests/*", "/api/purchase-orders/*")
                        .hasAnyRole("REQUESTER", "APPROVER")
                        .requestMatchers(HttpMethod.POST, "/api/requests/*/decision").hasRole("APPROVER")
                        .requestMatchers("/api/requests", "/api/requests/**").hasRole("REQUESTER")
                        .anyRequest().authenticated())
                .requestCache(cache -> cache.disable())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, exception) ->
                                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED))
                        .accessDeniedHandler((request, response, exception) ->
                                response.setStatus(HttpServletResponse.SC_FORBIDDEN)))
                .formLogin(login -> login
                        .loginProcessingUrl("/api/login")
                        .usernameParameter("email")
                        .successHandler((request, response, authentication) ->
                                response.setStatus(HttpServletResponse.SC_NO_CONTENT))
                        .failureHandler((request, response, exception) ->
                                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED))
                        .permitAll())
                .logout(logout -> logout
                        .logoutUrl("/api/logout")
                        .logoutSuccessHandler((request, response, authentication) ->
                                response.setStatus(HttpServletResponse.SC_NO_CONTENT)))
                .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    UserDetailsService userDetailsService(JdbcClient jdbc) {
        return email -> jdbc.sql("SELECT email, password_hash, role FROM users WHERE email = :email")
                .param("email", email.strip().toLowerCase(Locale.ROOT))
                .query((row, index) -> User.withUsername(row.getString("email"))
                        .password(row.getString("password_hash"))
                        .roles(row.getString("role"))
                        .build())
                .optional()
                .orElseThrow(() -> new UsernameNotFoundException("Account not found"));
    }
}
