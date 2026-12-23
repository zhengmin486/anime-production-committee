FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY services/cloud/pom.xml services/cloud/pom.xml
COPY services/cloud/src services/cloud/src
RUN mvn -B -f services/cloud/pom.xml -DskipTests package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /workspace/services/cloud/target/cloud-service.jar /app/cloud-service.jar
COPY content/templates /app/content/templates
ENV TEMPLATE_SEED_DIR=/app/content/templates
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/cloud-service.jar"]
