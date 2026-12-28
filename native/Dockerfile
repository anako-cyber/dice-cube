FROM rust:1-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY web ./web
COPY maps.json powerups.json ./
RUN cargo build --release --locked
FROM debian:bookworm-slim
WORKDIR /app
COPY --from=builder /app/target/release/ular-tangga-v3 /usr/local/bin/rung
USER 65534
ENV BIND=0.0.0.0:8080
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/rung"]
