FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY web/package.json web/package-lock.json ./
RUN npm ci --include=dev
COPY web/ ./
RUN npm run build

FROM maven:3.9.11-eclipse-temurin-17 AS backend
WORKDIR /build
COPY api/pom.xml ./
COPY api/src/ ./src/
COPY --from=frontend /build/dist/ ./src/main/resources/static/
COPY demo/purchase-order-demo.webm ./src/main/resources/static/demo/purchase-order-demo.webm
RUN mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=backend /build/target/*.jar ./portal.jar
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8080
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/portal.jar"]
