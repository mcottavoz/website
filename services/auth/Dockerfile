FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src src
RUN mvn -q -B -DskipTests package && java -Djarmode=tools -jar target/app.jar extract --destination /out

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /out .
# Démarrage à blanc : la JVM mémorise les classes chargées, ce qui accélère les réveils.
RUN CLE_MAITRE=construction-uniquement-0123456789abcdef DATABASE_URL=postgresql://x:x@localhost/x \
    java -XX:+UseSerialGC -XX:ArchiveClassesAtExit=app.jsa \
    -Dspring.context.exit=onRefresh -Dspring.sql.init.mode=never -jar app.jar
RUN useradd --system site
USER site
ENV PORT=10000
CMD ["java", "-XX:SharedArchiveFile=app.jsa", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-Xss512k", "-XX:MaxRAMPercentage=40", "-jar", "app.jar"]
