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
# 议题 #376：默认明确堆大小并开启 G1 GC 日志，可通过 JAVA_TOOL_OPTIONS 覆盖
ENV JAVA_TOOL_OPTIONS="-Xms256m -Xmx256m -Xlog:gc*:file=/tmp/gc.log:time,uptime,level,tags"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/cloud-service.jar"]
