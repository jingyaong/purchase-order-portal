package com.example.purchaseorder.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
class FrontendRoutes implements WebMvcConfigurer {

    static final String[] PATHS = {"/requests", "/requests/new", "/requests/{id:[0-9]+}", "/orders/{id:[0-9]+}"};

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        // A bookmarked page must load React before it can check the session and fetch its data.
        for (String path : PATHS) {
            registry.addViewController(path).setViewName("forward:/index.html");
        }
    }
}
