# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Lanka Software Foundation

# Build stage
# The builder is pinned to $BUILDPLATFORM, so the compile runs natively and
# cross-compiles to each target platform instead of running under emulation.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine3.24 AS builder

# Install build dependencies
RUN apk add --no-cache git ca-certificates

# Set working directory
WORKDIR /app

# Copy go mod files first for better layer caching
COPY go.mod go.sum ./
RUN go mod download

# Copy source code (this layer is invalidated only on code changes)
COPY . .

# Build arguments, declared after the module download so that a new version
# or target platform reuses its layer. TARGETOS and TARGETARCH describe the
# image being built, not the platform this stage runs on.
ARG BUILD_VERSION=latest
ARG BUILD_TIME
ARG GIT_COMMIT
ARG TARGETOS
ARG TARGETARCH

# Build the application with build info
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build \
    -ldflags="-X main.Version=${BUILD_VERSION} -X main.BuildTime=${BUILD_TIME} -X main.GitCommit=${GIT_COMMIT}" \
    -o /app/orchestration-engine ./cmd/oe

# Final stage
FROM alpine:3.24 AS runtime

# Install the Alpine fixes published since the base image was built, and
# ca-certificates for HTTPS requests
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates

# Create non-root user
RUN addgroup -g 1000 appuser && \
    adduser -D -u 1000 -G appuser appuser

WORKDIR /app

# Copy binary from builder
COPY --from=builder /app/orchestration-engine .

# Create config directory
RUN mkdir -p /app/config && \
    chown -R appuser:appuser /app

# Switch to non-root user
USER appuser

# Expose port
EXPOSE 4000

# The image has no config file or schema: mount them here, or point CONFIG_PATH
# elsewhere. schemaPath is resolved against the config file's directory.
ENV CONFIG_PATH=/app/config/config.yaml

# Run the server
CMD ["./orchestration-engine"]
