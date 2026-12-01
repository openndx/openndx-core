# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Lanka Software Foundation

# Multi-stage Dockerfile for Portal Backend
# The builder is pinned to $BUILDPLATFORM, so the compile runs natively and
# cross-compiles to each target platform instead of running under emulation.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine3.24 AS builder

WORKDIR /app

# Install build dependencies
RUN apk add --no-cache git ca-certificates tzdata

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
    -ldflags="-w -s -X main.Version=${BUILD_VERSION} -X main.BuildTime=${BUILD_TIME} -X main.GitCommit=${GIT_COMMIT}" \
    -o /app/pb ./cmd/pb

# Final stage
FROM alpine:3.24 AS runtime

# Install the Alpine fixes published since the base image was built, and the
# runtime dependencies
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates tzdata wget

# Create non-root user with specific UID for WSO2 Choreo compliance
RUN adduser -D -s /bin/sh -u 10001 appuser

# Set working directory
WORKDIR /app

# Copy binary from builder stage
COPY --from=builder /app/pb /app/

# Change ownership to appuser
RUN chown -R appuser:appuser /app

# Switch to non-root user with specific UID
USER 10001

# Expose port
EXPOSE 8083

# The image has no config file: mount one here, or point CONFIG_PATH elsewhere.
ENV CONFIG_PATH=/app/config/config.yaml

# Run the application
CMD ["./pb"]
