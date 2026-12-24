FROM maven:3.9.11-eclipse-temurin-17 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:17-jre
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN mkdir -p /app/imports && chown 10001:10001 /app/imports
COPY --from=build --chown=10001:10001 /build/target/sales-operations-planner-0.0.1-SNAPSHOT.jar app.jar
USER 10001:10001
# O Compose publica a porta apenas no endereço local do anfitrião.
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
