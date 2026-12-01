// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package policy

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeClient is a Client that records the request it receives.
type fakeClient struct {
	resp *PdpResponse
	err  error
	got  *PdpRequest
}

func (c *fakeClient) MakePdpRequest(_ context.Context, req *PdpRequest) (*PdpResponse, error) {
	c.got = req
	return c.resp, c.err
}

// recordingAuditor is an Auditor that records the policy checks.
type recordingAuditor struct {
	calls int
	appID string
	req   *PdpRequest
	resp  *PdpResponse
	err   error
}

func (a *recordingAuditor) PolicyCheck(_ context.Context, appID string, req *PdpRequest, resp *PdpResponse, err error) {
	a.calls++
	a.appID, a.req, a.resp, a.err = appID, req, resp, err
}

func TestService_Decide(t *testing.T) {
	fields := []RequiredField{
		{SchemaID: "identity-registry", FieldName: "person.fullName"},
		{SchemaID: "identity-registry", FieldName: "person.photo"},
	}
	photo := []ConsentRequiredField{{SchemaID: "identity-registry", FieldName: "person.photo"}}

	decide := func(t *testing.T, client *fakeClient) (Decision, *recordingAuditor, error) {
		t.Helper()
		auditor := &recordingAuditor{}
		decision, err := NewService(client, auditor).Decide(context.Background(), "app-1", fields)
		require.Equal(t, &PdpRequest{AppId: "app-1", RequiredFields: fields}, client.got)
		return decision, auditor, err
	}

	t.Run("allows the fields and audits the request", func(t *testing.T) {
		client := &fakeClient{resp: &PdpResponse{AppAuthorized: true}}

		decision, auditor, err := decide(t, client)

		require.NoError(t, err)
		assert.Equal(t, Decision{}, decision)
		assert.Equal(t, 1, auditor.calls)
		assert.Equal(t, "app-1", auditor.appID)
		assert.Same(t, client.got, auditor.req)
		assert.Same(t, client.resp, auditor.resp)
		assert.NoError(t, auditor.err)
	})

	t.Run("requires consent to the fields the PDP names", func(t *testing.T) {
		client := &fakeClient{resp: &PdpResponse{AppAuthorized: true, AppRequiresOwnerConsent: true, ConsentRequiredFields: photo}}

		decision, _, err := decide(t, client)

		require.NoError(t, err)
		assert.Equal(t, Decision{ConsentRequired: true, ConsentRequiredFields: photo}, decision)
	})

	t.Run("denies the fields the application may not read", func(t *testing.T) {
		// A denial is reported even when access has also expired.
		client := &fakeClient{resp: &PdpResponse{AppAuthorized: false, UnauthorizedFields: photo, AppAccessExpired: true}}

		_, auditor, err := decide(t, client)

		var denied *DeniedError
		require.ErrorAs(t, err, &denied)
		assert.Equal(t, photo, denied.Fields)
		assert.Equal(t, 1, auditor.calls)
	})

	t.Run("rejects fields whose access has expired", func(t *testing.T) {
		client := &fakeClient{resp: &PdpResponse{AppAuthorized: true, AppAccessExpired: true, ExpiredFields: photo}}

		_, _, err := decide(t, client)

		var expired *ExpiredError
		require.ErrorAs(t, err, &expired)
		assert.Equal(t, photo, expired.Fields)
	})

	t.Run("returns the client's error and audits it", func(t *testing.T) {
		unavailable := errors.New("PDP request failed, status code: 503")
		client := &fakeClient{err: unavailable}

		_, auditor, err := decide(t, client)

		assert.Same(t, unavailable, err, "the error is returned as the client reported it")
		assert.Equal(t, 1, auditor.calls)
		assert.Same(t, unavailable, auditor.err)
	})

	t.Run("reports an answer without a decision", func(t *testing.T) {
		_, auditor, err := decide(t, &fakeClient{})

		assert.ErrorIs(t, err, ErrNoDecision)
		assert.Equal(t, 1, auditor.calls)
	})
}

func TestNewService_WithoutAuditor(t *testing.T) {
	decision, err := NewService(&fakeClient{resp: &PdpResponse{AppAuthorized: true}}, nil).
		Decide(context.Background(), "app-1", []RequiredField{{SchemaID: "identity-registry", FieldName: "person.fullName"}})

	require.NoError(t, err)
	assert.Equal(t, Decision{}, decision)
}

func TestAllowAll(t *testing.T) {
	decision, err := AllowAll{}.Decide(context.Background(), "app-1", []RequiredField{{SchemaID: "identity-registry", FieldName: "person.fullName"}})

	require.NoError(t, err)
	assert.Equal(t, Decision{}, decision, "every field is allowed without consent")
}
