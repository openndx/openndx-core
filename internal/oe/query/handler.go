// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package query

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"

	"github.com/openndx/openndx-core/internal/oe/auth"
	"github.com/openndx/openndx-core/internal/oe/pkg/graphql"
)

// Answerer answers consumer GraphQL queries. *Service is one.
type Answerer interface {
	Answer(ctx context.Context, consumer *auth.ConsumerAssertion, request graphql.Request) graphql.Response
}

// Handler serves POST /public/graphql: it answers the request body's query for
// the consumer that authentication added to the request context, and answers
// with the GraphQL response and HTTP 200. Register it behind internal/authn's
// RequireAuthMiddleware.
func Handler(a Answerer) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		consumerAssertion := auth.ConsumerFromContext(ctx)
		if consumerAssertion == nil {
			// Authentication always sets the consumer; fail closed if it did not.
			slog.ErrorContext(ctx, "Consumer identity missing from an authenticated request")
			http.Error(w, "Unauthorized: authentication required", http.StatusUnauthorized)
			return
		}

		var req graphql.Request
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			slog.ErrorContext(ctx, "Failed to decode request body", "error", err)
			http.Error(w, "Bad request: invalid JSON", http.StatusBadRequest)
			return
		}

		var response graphql.Response
		func() {
			defer func() {
				if r := recover(); r != nil {
					slog.ErrorContext(ctx, "Panic while answering a query", "panic", r, "stack", string(debug.Stack()))
					response = graphql.Response{
						Errors: []any{
							map[string]any{
								"message": fmt.Sprintf("Internal server error: %v", r),
							},
						},
					}
				}
			}()
			response = a.Answer(ctx, consumerAssertion, req)
		}()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		if err := json.NewEncoder(w).Encode(response); err != nil {
			slog.ErrorContext(ctx, "Failed to write response", "error", err)
		}
	})
}
