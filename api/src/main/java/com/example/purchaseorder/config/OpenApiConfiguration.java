package com.example.purchaseorder.config;

import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.ObjectSchema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.parameters.HeaderParameter;
import io.swagger.v3.oas.models.parameters.RequestBody;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

import java.util.List;

@Configuration(proxyBeanMethods = false)
@Profile("docs")
class OpenApiConfiguration {

    @Bean
    OpenApiCustomizer portalDocumentation() {
        return api -> {
            api.setInfo(new Info().title("Purchase Order Portal").version("1.0")
                    .description("""
                            Run GET /api/csrf and paste the token into X-CSRF-TOKEN for POST /api/login.
                            Fetch a new token after login and use it for writes. The browser sends the session
                            cookie automatically. Use GET /api/suppliers to pick a supplier before creating a draft.
                            """));
            api.getComponents().addSecuritySchemes("session", new SecurityScheme()
                    .type(SecurityScheme.Type.APIKEY).in(SecurityScheme.In.COOKIE).name("JSESSIONID"));

            // Spring Security processes these two endpoints before MVC sees them.
            api.path("/api/login", new PathItem().post(login()));
            api.path("/api/logout", new PathItem().post(new Operation()
                    .operationId("logout").addTagsItem("Session").summary("End the current session")
                    .responses(new ApiResponses().addApiResponse("204", response("Signed out")))));

            api.getPaths().forEach((path, item) -> item.readOperationsMap().forEach((method, operation) -> {
                if (!path.equals("/api/csrf") && !path.equals("/api/login") && !path.equals("/api/logout")) {
                    operation.addSecurityItem(new SecurityRequirement().addList("session"));
                    operation.getResponses().addApiResponse("401", response("Sign in to access this resource"));
                }
                if (method != PathItem.HttpMethod.GET) {
                    operation.addParametersItem(new HeaderParameter().name("X-CSRF-TOKEN").required(true)
                            .schema(new StringSchema()).description("Copy token from GET /api/csrf for this session."));
                    operation.getResponses().addApiResponse("403", response("Invalid CSRF token or insufficient role"));
                }
            }));
        };
    }

    private Operation login() {
        var form = new ObjectSchema();
        form.addProperty("email", new StringSchema().format("email").example("requester@example.test"));
        form.addProperty("password", new StringSchema().format("password"));
        form.setRequired(List.of("email", "password"));
        return new Operation().operationId("login").addTagsItem("Session")
                .summary("Sign in with email and password")
                .requestBody(new RequestBody().required(true).content(new Content()
                        .addMediaType("application/x-www-form-urlencoded", new MediaType().schema(form))))
                .responses(new ApiResponses()
                        .addApiResponse("204", response("Signed in. Fetch a fresh CSRF token before writing."))
                        .addApiResponse("401", response("Invalid email or password")));
    }

    private static ApiResponse response(String description) {
        return new ApiResponse().description(description);
    }
}
