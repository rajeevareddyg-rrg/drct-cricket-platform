FROM node:22-bookworm-slim AS frontend
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /backend
COPY backend/pom.xml .
RUN mvn -B dependency:go-offline
COPY backend/src src
COPY --from=frontend /frontend/dist src/main/resources/static
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=backend /backend/target/drct-platform-*.jar app.jar
RUN printf '%s\n' '#!/bin/sh' 'set -eu' \
    'database_address=${DRCT_RENDER_DATABASE_URL#*@}' \
    'export DRCT_DB_URL="jdbc:postgresql://$database_address"' \
    'exec java -jar /app/app.jar' > /app/start-render && chmod 755 /app/start-render
USER 10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/app.jar"]
