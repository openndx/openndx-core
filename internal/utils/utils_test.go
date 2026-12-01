// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package utils

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRespondWithServiceError(t *testing.T) {
	errNotFound := errors.New("not found")
	errInvalid := errors.New("invalid")
	statuses := []ErrorStatus{
		{Err: errNotFound, Status: http.StatusNotFound},
		{Err: errInvalid, Status: http.StatusBadRequest},
	}

	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantBody   string
	}{
		{"matched", errNotFound, http.StatusNotFound, "not found"},
		{"wrapped", fmt.Errorf("field x: %w", errInvalid), http.StatusBadRequest, "field x: invalid"},
		{"unmatched", errors.New("connection refused"), http.StatusInternalServerError, "internal server error"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			RespondWithServiceError(w, tt.err, statuses...)

			assert.Equal(t, tt.wantStatus, w.Code)
			var body ErrorResponse
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
			assert.Equal(t, tt.wantBody, body.Error)
		})
	}
}

func TestHealthHandler(t *testing.T) {
	w := httptest.NewRecorder()
	HealthHandler("policy-decision-point", "0.8.0")(w, httptest.NewRequest(http.MethodGet, "/health", nil))

	assert.Equal(t, http.StatusOK, w.Code)
	var body map[string]string
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
	assert.Equal(t, map[string]string{
		"service": "policy-decision-point",
		"status":  "healthy",
		"version": "0.8.0",
	}, body)
}
