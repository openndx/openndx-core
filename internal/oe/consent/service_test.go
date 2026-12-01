// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package consent

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeClient is a Client that records the requests it receives.
type fakeClient struct {
	resp  *ConsentResponseInternalView
	err   error
	calls int
	got   *CreateConsentRequest
}

func (c *fakeClient) CreateConsent(_ context.Context, req *CreateConsentRequest) (*ConsentResponseInternalView, error) {
	c.calls++
	c.got = req
	return c.resp, c.err
}

// fakeQuery is a Query with fixed argument values that records the arguments asked for.
type fakeQuery struct {
	values map[string]string
	err    error
	asked  []string
}

func (q *fakeQuery) DataOwnerID(argName string) (string, error) {
	q.asked = append(q.asked, argName)
	if q.err != nil {
		return "", q.err
	}
	return q.values[argName], nil
}

// recordingAuditor is an Auditor that records the consent checks.
type recordingAuditor struct {
	calls   int
	appID   string
	ownerID string
	req     *CreateConsentRequest
	resp    *ConsentResponseInternalView
	err     error
}

func (a *recordingAuditor) ConsentCheck(_ context.Context, appID, ownerID string, req *CreateConsentRequest, resp *ConsentResponseInternalView, err error) {
	a.calls++
	a.appID, a.ownerID, a.req, a.resp, a.err = appID, ownerID, req, resp, err
}

func strPtr(s string) *string { return &s }

func TestNewService(t *testing.T) {
	t.Run("fails without a client", func(t *testing.T) {
		_, err := NewService(nil, "nic", nil)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "consent engine client is required")
	})

	t.Run("fails without ownerIdArgName", func(t *testing.T) {
		_, err := NewService(&fakeClient{}, "", nil)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "ownerIdArgName is not configured")
	})

	t.Run("succeeds without an auditor", func(t *testing.T) {
		s, err := NewService(&fakeClient{resp: &ConsentResponseInternalView{Status: StatusApproved}}, "nic", nil)
		require.NoError(t, err)

		_, err = s.Obtain(context.Background(), "app-1", &fakeQuery{values: map[string]string{"nic": "FL-1"}},
			[]ConsentField{{FieldName: "person.fullName", SchemaID: "identity-registry", Owner: OwnerCitizen}})
		assert.NoError(t, err)
	})
}

func TestService_Obtain(t *testing.T) {
	fields := []ConsentField{
		{FieldName: "person.permanentAddress", SchemaID: "identity-registry", DisplayName: strPtr("Address"), Owner: OwnerCitizen},
	}
	newService := func(t *testing.T, client *fakeClient) (*Service, *recordingAuditor) {
		t.Helper()
		auditor := &recordingAuditor{}
		s, err := NewService(client, "nic", auditor)
		require.NoError(t, err)
		return s, auditor
	}

	t.Run("asks the owner the ownerIdArgName argument names and audits the request", func(t *testing.T) {
		client := &fakeClient{resp: &ConsentResponseInternalView{ConsentID: "consent-1", Status: StatusApproved}}
		s, auditor := newService(t, client)
		query := &fakeQuery{values: map[string]string{"regNo": "WP-CAB-1234", "nic": "FL-1"}}

		outcome, err := s.Obtain(context.Background(), "app-1", query, fields)

		require.NoError(t, err)
		assert.True(t, outcome.Approved())
		assert.Equal(t, []string{"nic"}, query.asked)
		realtime := TypeRealtime
		assert.Equal(t, &CreateConsentRequest{
			AppID: "app-1",
			ConsentRequirement: ConsentRequirement{
				Owner:   OwnerCitizen,
				OwnerID: "FL-1",
				Fields:  fields,
			},
			ConsentType: &realtime,
		}, client.got)
		assert.Equal(t, 1, auditor.calls)
		assert.Equal(t, "app-1", auditor.appID)
		assert.Equal(t, "FL-1", auditor.ownerID)
		assert.Same(t, client.got, auditor.req)
		assert.Same(t, client.resp, auditor.resp)
		assert.NoError(t, auditor.err)
	})

	t.Run("returns a pending consent with its portal URL", func(t *testing.T) {
		portal := strPtr("https://consent.example/consents/consent-2")
		s, _ := newService(t, &fakeClient{resp: &ConsentResponseInternalView{ConsentID: "consent-2", Status: StatusPending, ConsentPortalURL: portal}})

		outcome, err := s.Obtain(context.Background(), "app-1", &fakeQuery{values: map[string]string{"nic": "FL-1"}}, fields)

		require.NoError(t, err)
		assert.False(t, outcome.Approved())
		assert.Equal(t, Outcome{Status: StatusPending, PortalURL: portal}, outcome)
	})

	t.Run("returns the query's owner ID error without asking the Consent Engine", func(t *testing.T) {
		missing := errors.New("data owner ID argument is missing or empty")
		client := &fakeClient{}
		s, auditor := newService(t, client)

		_, err := s.Obtain(context.Background(), "app-1", &fakeQuery{err: missing}, fields)

		assert.ErrorIs(t, err, missing)
		assert.Zero(t, client.calls)
		assert.Zero(t, auditor.calls)
	})

	t.Run("rejects a request without fields once the owner is known", func(t *testing.T) {
		client := &fakeClient{}
		s, _ := newService(t, client)
		query := &fakeQuery{values: map[string]string{"nic": "FL-1"}}

		_, err := s.Obtain(context.Background(), "app-1", query, nil)

		assert.ErrorIs(t, err, ErrNoFields)
		assert.Equal(t, []string{"nic"}, query.asked, "the owner ID is read before the fields are checked")
		assert.Zero(t, client.calls)
	})

	t.Run("returns the client's error and audits it", func(t *testing.T) {
		unavailable := errors.New("failed to create consent, status code: 500")
		s, auditor := newService(t, &fakeClient{err: unavailable})

		_, err := s.Obtain(context.Background(), "app-1", &fakeQuery{values: map[string]string{"nic": "FL-1"}}, fields)

		assert.Same(t, unavailable, err, "the error is returned as the client reported it")
		assert.Equal(t, 1, auditor.calls)
		assert.Same(t, unavailable, auditor.err)
	})

	t.Run("reports an answer without a consent", func(t *testing.T) {
		s, auditor := newService(t, &fakeClient{})

		_, err := s.Obtain(context.Background(), "app-1", &fakeQuery{values: map[string]string{"nic": "FL-1"}}, fields)

		assert.ErrorIs(t, err, ErrNoResponse)
		assert.Equal(t, 1, auditor.calls)
	})
}

func TestNotConfigured(t *testing.T) {
	query := &fakeQuery{err: errors.New("data owner ID argument is missing or empty")}

	_, err := NotConfigured{}.Obtain(context.Background(), "app-1", query,
		[]ConsentField{{FieldName: "person.fullName", SchemaID: "identity-registry", Owner: OwnerCitizen}})

	assert.ErrorIs(t, err, ErrNotConfigured)
	assert.Empty(t, query.asked, "a missing consent engine is reported before the owner ID is looked for")
}
