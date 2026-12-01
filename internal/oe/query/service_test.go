// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package query

import (
	"context"
	"encoding/json"
	stderrors "errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/openndx/openndx-core/internal/monitoring"
	"github.com/openndx/openndx-core/internal/oe/auth"
	"github.com/openndx/openndx-core/internal/oe/consent"
	"github.com/openndx/openndx-core/internal/oe/federator"
	"github.com/openndx/openndx-core/internal/oe/federator/operation"
	"github.com/openndx/openndx-core/internal/oe/federator/schema"
	"github.com/openndx/openndx-core/internal/oe/internals/errors"
	"github.com/openndx/openndx-core/internal/oe/pkg/graphql"
	"github.com/openndx/openndx-core/internal/oe/policy"
	"github.com/openndx/openndx-core/internal/oe/provider"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const personSchemaSDL = `
	directive @sourceInfo(providerField: String!, schemaId: String!) on FIELD_DEFINITION
	type Query {
		personInfo(nic: String!): PersonInfo @sourceInfo(providerField: "person", schemaId: "identity-registry-schema")
	}
	type PersonInfo {
		fullName: String @sourceInfo(providerField: "person.fullName", schemaId: "identity-registry-schema")
	}
`

var personArgMapping = []*graphql.ArgMapping{
	{SchemaID: "identity-registry-schema", TargetArgName: "nic", SourceArgPath: "personInfo-nic", TargetArgPath: "person"},
}

// staticSchema is a SchemaSource that always serves the same SDL.
type staticSchema string

func (s staticSchema) Active(context.Context) (*schema.CompiledSchema, error) {
	return schema.Compile(string(s))
}

// failingSchemaSource is a SchemaSource whose lookup always fails.
type failingSchemaSource struct{}

func (failingSchemaSource) Active(context.Context) (*schema.CompiledSchema, error) {
	return nil, fmt.Errorf("could not find schema.graphql file in any expected location")
}

// fakeProvider is an in-memory provider client that records the requests it receives.
type fakeProvider struct {
	resp graphql.Response

	mu  sync.Mutex
	got []graphql.Request
}

func (p *fakeProvider) Execute(_ context.Context, req graphql.Request) (graphql.Response, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.got = append(p.got, req)
	return p.resp, nil
}

// fakeRegistry is a provider registry keyed by schema ID.
type fakeRegistry map[string]*fakeProvider

func (r fakeRegistry) Get(schemaID string) (federator.ProviderClient, bool) {
	p, ok := r[schemaID]
	if !ok {
		return nil, false
	}
	return p, true
}

// fakePDP is a policy.Client that records the request it receives.
type fakePDP struct {
	resp *policy.PdpResponse
	got  *policy.PdpRequest
}

func (p *fakePDP) MakePdpRequest(_ context.Context, req *policy.PdpRequest) (*policy.PdpResponse, error) {
	p.got = req
	return p.resp, nil
}

// fakeCE is a consent.Client that records the request it receives.
type fakeCE struct {
	resp *consent.ConsentResponseInternalView
	got  *consent.CreateConsentRequest
}

func (c *fakeCE) CreateConsent(_ context.Context, req *consent.CreateConsentRequest) (*consent.ConsentResponseInternalView, error) {
	c.got = req
	return c.resp, nil
}

// stubPolicy is a Policy with a fixed decision that records how it was asked.
type stubPolicy struct {
	decision policy.Decision
	err      error

	called  bool
	appID   string
	fields  []policy.RequiredField
	traceID string
}

func (p *stubPolicy) Decide(ctx context.Context, appID string, fields []policy.RequiredField) (policy.Decision, error) {
	p.called = true
	p.appID, p.fields = appID, fields
	p.traceID = monitoring.GetTraceIDFromContext(ctx)
	return p.decision, p.err
}

// stubConsent is a Consent with a fixed outcome that records how it was asked.
type stubConsent struct {
	outcome consent.Outcome
	err     error

	called bool
	appID  string
	query  consent.Query
	fields []consent.ConsentField
}

func (c *stubConsent) Obtain(_ context.Context, appID string, query consent.Query, fields []consent.ConsentField) (consent.Outcome, error) {
	c.called = true
	c.appID, c.query, c.fields = appID, query, fields
	return c.outcome, c.err
}

// recordingAuditor is an Auditor that records the trace ID of each query received.
type recordingAuditor struct {
	traceIDs []string
}

func (a *recordingAuditor) RequestReceived(ctx context.Context, _, _ string) {
	a.traceIDs = append(a.traceIDs, monitoring.GetTraceIDFromContext(ctx))
}

// newFederator returns a Federator over providers and schemas with personArgMapping.
func newFederator(t *testing.T, providers federator.ProviderRegistry, schemas federator.SchemaSource) *federator.Federator {
	t.Helper()
	f, err := federator.New(federator.Deps{Providers: providers, Schemas: schemas}, federator.Options{ArgMapping: personArgMapping})
	require.NoError(t, err)
	return f
}

// newConsentService returns a consent.Service that asks client, with "nic" as
// the owner ID argument.
func newConsentService(t *testing.T, client consent.Client) *consent.Service {
	t.Helper()
	s, err := consent.NewService(client, "nic", nil)
	require.NoError(t, err)
	return s
}

// newService returns a Service with f, p and c that records nothing.
func newService(t *testing.T, f *federator.Federator, p Policy, c Consent) *Service {
	t.Helper()
	s, err := NewService(f, p, c, nil)
	require.NoError(t, err)
	return s
}

type testConfig struct {
	ArgMapping []*graphql.ArgMapping
	PdpURL     string
	CeURL      string
	Providers  []provider.Config
}

// newTestService builds a Service from cfg and schemas with the real PDP,
// consent and provider clients, the way cmd/oe/main.go does.
func newTestService(t *testing.T, cfg *testConfig, schemas federator.SchemaSource) *Service {
	t.Helper()

	registry, err := provider.NewRegistry(cfg.Providers...)
	require.NoError(t, err)
	f, err := federator.New(federator.Deps{
		Providers: federator.ProviderLookup(registry.Get),
		Schemas:   schemas,
	}, federator.Options{ArgMapping: cfg.ArgMapping})
	require.NoError(t, err)

	var p Policy = policy.AllowAll{}
	if cfg.PdpURL != "" {
		p = policy.NewService(policy.NewPdpClient(cfg.PdpURL), nil)
	}
	var c Consent = consent.NotConfigured{}
	if cfg.CeURL != "" {
		c = newConsentService(t, consent.NewCEServiceClient(cfg.CeURL))
	}
	return newService(t, f, p, c)
}

func TestNewService(t *testing.T) {
	f := newFederator(t, fakeRegistry{}, staticSchema(personSchemaSDL))

	for name, tc := range map[string]struct {
		federator *federator.Federator
		policy    Policy
		consent   Consent
		want      string
	}{
		"fails without a federator":    {nil, policy.AllowAll{}, consent.NotConfigured{}, "a federator is required"},
		"fails without a policy":       {f, nil, consent.NotConfigured{}, "a policy is required"},
		"fails without a consent step": {f, policy.AllowAll{}, nil, "a consent step is required"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := NewService(tc.federator, tc.policy, tc.consent, nil)
			require.Error(t, err)
			assert.Contains(t, err.Error(), tc.want)
		})
	}

	t.Run("succeeds without an auditor", func(t *testing.T) {
		s, err := NewService(f, policy.AllowAll{}, consent.NotConfigured{}, nil)
		require.NoError(t, err)
		assert.NotNil(t, s.auditor, "a nil Auditor should default to one that records nothing")
	})
}

func TestAnswer_WithMockSchema(t *testing.T) {
	// 1. Mock Provider
	providerServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		resp := graphql.Response{
			Data: map[string]interface{}{
				"person": map[string]interface{}{
					"fullName": "John Doe",
				},
			},
		}
		_ = json.NewEncoder(w).Encode(resp)
	}))
	defer providerServer.Close()

	// 2. Mock PDP
	pdpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		resp := policy.PdpResponse{
			AppAuthorized:           true,
			AppRequiresOwnerConsent: false,
		}
		_ = json.NewEncoder(w).Encode(resp)
	}))
	defer pdpServer.Close()

	// 3. Setup Config
	cfg := &testConfig{
		Providers: []provider.Config{
			{
				ID:  "identity-registry-schema",
				URL: providerServer.URL,
			},
		},
		PdpURL:     pdpServer.URL,
		ArgMapping: personArgMapping,
	}

	// 4. Setup Service
	s := newTestService(t, cfg, staticSchema(personSchemaSDL))

	// 5. Answer Query
	req := graphql.Request{
		Query: `query {
			personInfo(nic: "123") {
				fullName
			}
		}`,
	}

	resp := s.Answer(context.Background(), &auth.ConsumerAssertion{
		Subscriber: "sub-123",
		ClientID:   "app-123",
	}, req)

	// 6. Assertions
	require.Empty(t, resp.Errors)
	require.NotNil(t, resp.Data)

	data := resp.Data
	personInfo, ok := data["personInfo"].(map[string]interface{})
	require.True(t, ok)

	assert.Equal(t, "John Doe", personInfo["fullName"])
}

// TestAnswer_DataOwnerIdentification verifies that the Data Owner ID is matched
// by the consent step's ownerIdArgName rather than by argument position, and
// that several fields carrying the same value don't trigger a false conflict.
// Conflicting values are pinned by the conflicting_data_owner_ids_via_aliases
// golden case.
func TestAnswer_DataOwnerIdentification(t *testing.T) {
	// sessionInfo's "requestId" argument comes before personInfo's "nic"
	// argument, so a positional implementation would pick the wrong value.
	// personInfo's "nic" argument is also matched by two separate mappings
	// (one targeting "person", one targeting the "person.fullName" subfield).
	schemaSDL := `
		directive @sourceInfo(providerField: String!, schemaId: String!) on FIELD_DEFINITION
		type Query {
			personInfo(nic: String!): PersonInfo @sourceInfo(providerField: "person", schemaId: "identity-registry-schema")
			sessionInfo(requestId: String!): SessionInfo @sourceInfo(providerField: "session", schemaId: "identity-registry-schema")
		}
		type PersonInfo {
			fullName: String @sourceInfo(providerField: "person.fullName", schemaId: "identity-registry-schema")
		}
		type SessionInfo {
			status: String @sourceInfo(providerField: "session.status", schemaId: "identity-registry-schema")
		}
	`
	argMapping := []*graphql.ArgMapping{
		{SchemaID: "identity-registry-schema", TargetArgName: "nic", SourceArgPath: "personInfo-nic", TargetArgPath: "person"},
		{SchemaID: "identity-registry-schema", TargetArgName: "nic", SourceArgPath: "fullName-nic", TargetArgPath: "person.fullName"},
		{SchemaID: "identity-registry-schema", TargetArgName: "requestId", SourceArgPath: "sessionInfo-requestId", TargetArgPath: "session"},
	}

	// setupService wires a Service whose PDP mock always requires consent and
	// whose CE mock captures the OwnerID it receives, then leaves the consent
	// pending. This lets the test assert on the resolved Data Owner ID without
	// needing a full multi-provider round trip.
	setupService := func(t *testing.T) (*Service, *string) {
		var capturedOwnerID string

		pdpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			resp := policy.PdpResponse{
				AppAuthorized:           true,
				AppRequiresOwnerConsent: true,
				ConsentRequiredFields: []policy.ConsentRequiredField{
					{FieldName: "fullName", SchemaID: "identity-registry-schema"},
				},
			}
			_ = json.NewEncoder(w).Encode(resp)
		}))
		t.Cleanup(pdpServer.Close)

		ceServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var req consent.CreateConsentRequest
			_ = json.NewDecoder(r.Body).Decode(&req)
			capturedOwnerID = req.ConsentRequirement.OwnerID

			resp := consent.ConsentResponseInternalView{
				ConsentID: "consent-1",
				Status:    "pending",
			}
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(resp)
		}))
		t.Cleanup(ceServer.Close)

		cfg := &testConfig{
			PdpURL:     pdpServer.URL,
			CeURL:      ceServer.URL,
			ArgMapping: argMapping,
		}

		return newTestService(t, cfg, staticSchema(schemaSDL)), &capturedOwnerID
	}

	assertion := &auth.ConsumerAssertion{Subscriber: "sub-123", ClientID: "app-123"}

	t.Run("matches identifier by name, not position", func(t *testing.T) {
		s, capturedOwnerID := setupService(t)

		req := graphql.Request{
			Query: `query {
				sessionInfo(requestId: "req-999") { status }
				personInfo(nic: "123") { fullName }
			}`,
		}

		resp := s.Answer(context.Background(), assertion, req)

		require.NotEmpty(t, resp.Errors)
		extensions := resp.Errors[0].(map[string]interface{})["extensions"].(map[string]interface{})
		assert.Equal(t, errors.CodeCENotApproved, extensions["code"])
		assert.Equal(t, "123", *capturedOwnerID)
	})

	t.Run("allows repeated equal identifiers", func(t *testing.T) {
		s, capturedOwnerID := setupService(t)

		// The single "nic" argument below is matched by both the "person" and
		// "person.fullName" mappings.
		req := graphql.Request{
			Query: `query {
				personInfo(nic: "123") { fullName }
			}`,
		}

		resp := s.Answer(context.Background(), assertion, req)

		require.NotEmpty(t, resp.Errors)
		extensions := resp.Errors[0].(map[string]interface{})["extensions"].(map[string]interface{})
		assert.Equal(t, errors.CodeCENotApproved, extensions["code"])
		assert.Equal(t, "123", *capturedOwnerID)
	})
}

func TestAnswer_PDPDeny(t *testing.T) {
	// Mock PDP to deny
	pdpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		resp := policy.PdpResponse{
			AppAuthorized: false,
		}
		_ = json.NewEncoder(w).Encode(resp)
	}))
	defer pdpServer.Close()

	cfg := &testConfig{
		PdpURL:     pdpServer.URL,
		ArgMapping: personArgMapping,
	}
	s := newTestService(t, cfg, staticSchema(personSchemaSDL))

	req := graphql.Request{
		Query: `query { personInfo(nic: "123") { fullName } }`,
	}
	consumerInfo := &auth.ConsumerAssertion{
		Subscriber: "sub-123",
		ClientID:   "app-123",
	}

	resp := s.Answer(context.Background(), consumerInfo, req)

	require.NotEmpty(t, resp.Errors)
	assert.Contains(t, resp.Errors[0].(map[string]interface{})["message"], "Access denied")
}

func TestAnswer_InjectedDeps(t *testing.T) {
	req := graphql.Request{Query: `query { personInfo(nic: "123") { fullName } }`}
	assertion := &auth.ConsumerAssertion{ApplicationID: "app-123"}
	consentRequired := &policy.PdpResponse{
		AppAuthorized:           true,
		AppRequiresOwnerConsent: true,
		ConsentRequiredFields:   []policy.ConsentRequiredField{{FieldName: "person.fullName", SchemaID: "identity-registry-schema"}},
	}

	t.Run("calls the injected PDP and consent engine clients", func(t *testing.T) {
		pdp := &fakePDP{resp: consentRequired}
		ce := &fakeCE{resp: &consent.ConsentResponseInternalView{ConsentID: "consent-1", Status: "pending"}}
		s := newService(t, newFederator(t, fakeRegistry{}, staticSchema(personSchemaSDL)),
			policy.NewService(pdp, nil), newConsentService(t, ce))

		resp := s.Answer(context.Background(), assertion, req)

		require.NotEmpty(t, resp.Errors)
		extensions := resp.Errors[0].(map[string]interface{})["extensions"].(map[string]interface{})
		assert.Equal(t, errors.CodeCENotApproved, extensions["code"])
		require.NotNil(t, pdp.got)
		assert.Equal(t, "app-123", pdp.got.AppId)
		require.NotNil(t, ce.got)
		assert.Equal(t, "123", ce.got.ConsentRequirement.OwnerID)
	})

	t.Run("rejects consent-required queries without a consent engine", func(t *testing.T) {
		s := newService(t, newFederator(t, fakeRegistry{}, staticSchema(personSchemaSDL)),
			policy.NewService(&fakePDP{resp: consentRequired}, nil), consent.NotConfigured{})

		resp := s.Answer(context.Background(), assertion, req)

		require.NotEmpty(t, resp.Errors)
		extensions := resp.Errors[0].(map[string]interface{})["extensions"].(map[string]interface{})
		assert.Equal(t, errors.CodeCEError, extensions["code"])
	})

	t.Run("rejects the query when no schema is available", func(t *testing.T) {
		pdp := &fakePDP{resp: &policy.PdpResponse{AppAuthorized: true}}
		s := newService(t, newFederator(t, fakeRegistry{}, failingSchemaSource{}),
			policy.NewService(pdp, nil), consent.NotConfigured{})

		resp := s.Answer(context.Background(), assertion, req)

		assert.Nil(t, pdp.got, "the query should not reach the PDP without a schema")
		require.NotEmpty(t, resp.Errors)
		assert.Contains(t, resp.Errors[0].(*graphql.JSONError).Message, "No active schema found")
	})
}

func TestAnswer_ValidatesAgainstSchema(t *testing.T) {
	schemaSDL := `
		type Query {
			personInfo(nic: String!): PersonInfo
		}
		type PersonInfo {
			fullName: String @sourceInfo(providerField: "person.fullName", schemaId: "identity-registry-schema")
		}
	`

	tests := []struct {
		name    string
		query   string
		message string
	}{
		{"unknown field", `query { personInfo(nic: "123") { age } }`, `Cannot query field "age" on type "PersonInfo".`},
		{"wrong argument type", `query { personInfo(nic: 123) { fullName } }`, `String cannot represent a non string value: 123`},
		{"missing required argument", `query { personInfo { fullName } }`, `Field "personInfo" argument "nic" of type "String!" is required, but it was not provided.`},
		{"syntax error", `query { personInfo(nic: "123" { fullName } }`, `Expected Name, found {`},
	}
	for _, tt := range tests {
		t.Run("rejects a query with a "+tt.name, func(t *testing.T) {
			pdp := &fakePDP{resp: &policy.PdpResponse{AppAuthorized: true}}
			identityRegistry := &fakeProvider{}
			s := newService(t, newFederator(t, fakeRegistry{"identity-registry-schema": identityRegistry}, staticSchema(schemaSDL)),
				policy.NewService(pdp, nil), consent.NotConfigured{})

			resp := s.Answer(context.Background(), &auth.ConsumerAssertion{ApplicationID: "app-123"}, graphql.Request{Query: tt.query})

			require.Len(t, resp.Errors, 1)
			reported := resp.Errors[0].(map[string]interface{})
			assert.Equal(t, tt.message, reported["message"])
			assert.Equal(t, map[string]interface{}{"code": errors.CodeBadRequest}, reported["extensions"])
			assert.NotEmpty(t, reported["locations"])
			assert.Nil(t, pdp.got, "an invalid query must not reach the PDP")
			assert.Empty(t, identityRegistry.got, "an invalid query must not reach a provider")
		})
	}
}

// TestAnswer_ErrorResponses pins the response and error code for each way the
// policy and consent steps can reject a query.
func TestAnswer_ErrorResponses(t *testing.T) {
	fields := []policy.ConsentRequiredField{{SchemaID: "identity-registry-schema", FieldName: "person.fullName"}}
	consentRequired := policy.Decision{ConsentRequired: true, ConsentRequiredFields: fields}
	portal := "https://consent.example/consents/consent-1"

	tests := []struct {
		name    string
		policy  *stubPolicy
		consent *stubConsent
		message string
		// extensions of the error, beyond its code.
		code       string
		extensions map[string]interface{}
	}{
		{
			name:       "access denied",
			policy:     &stubPolicy{err: &policy.DeniedError{Fields: fields}},
			message:    "Access denied",
			code:       errors.CodePDPNotAllowed,
			extensions: map[string]interface{}{"unauthorizedFields": fields},
		},
		{
			name:       "access expired",
			policy:     &stubPolicy{err: &policy.ExpiredError{Fields: fields}},
			message:    "Access expired",
			code:       errors.CodePDPNotAllowed,
			extensions: map[string]interface{}{"expiredFields": fields},
		},
		{
			name:    "no policy decision",
			policy:  &stubPolicy{err: policy.ErrNoDecision},
			message: "No response from authorization service",
			code:    errors.CodePDPNoResponse,
		},
		{
			name:    "policy request failed",
			policy:  &stubPolicy{err: stderrors.New("PDP request failed, status code: 500, response: pdp unavailable")},
			message: "Authorization check failed: PDP request failed, status code: 500, response: pdp unavailable",
			code:    errors.CodePDPError,
		},
		{
			name:    "no consent engine",
			policy:  &stubPolicy{decision: consentRequired},
			consent: &stubConsent{err: consent.ErrNotConfigured},
			message: "Consent required but consent engine not available",
			code:    errors.CodeCEError,
		},
		{
			name:    "missing data owner ID",
			policy:  &stubPolicy{decision: consentRequired},
			consent: &stubConsent{err: fmt.Errorf("read the owner: %w", operation.ErrMissingIdentifier)},
			message: "Data Owner ID argument is missing or invalid",
			code:    errors.CodeMissingEntityIdentifier,
		},
		{
			name:    "conflicting data owner IDs",
			policy:  &stubPolicy{decision: consentRequired},
			consent: &stubConsent{err: operation.ErrAmbiguousIdentifier},
			message: "Conflicting Data Owner ID values in query",
			code:    errors.CodeAmbiguousEntityIdentifier,
		},
		{
			name:    "consent required without fields",
			policy:  &stubPolicy{decision: policy.Decision{ConsentRequired: true}},
			consent: &stubConsent{err: consent.ErrNoFields},
			message: "Invalid PDP response: consent required but no fields specified",
			code:    errors.CodePDPError,
		},
		{
			name:    "no consent response",
			policy:  &stubPolicy{decision: consentRequired},
			consent: &stubConsent{err: consent.ErrNoResponse},
			message: "Failed to get response from CE",
			code:    errors.CodeCENoResponse,
		},
		{
			name:    "consent request failed",
			policy:  &stubPolicy{decision: consentRequired},
			consent: &stubConsent{err: stderrors.New("connection refused")},
			message: "CE request failed",
			code:    errors.CodeCEError,
		},
		{
			name:       "consent pending",
			policy:     &stubPolicy{decision: consentRequired},
			consent:    &stubConsent{outcome: consent.Outcome{Status: consent.StatusPending, PortalURL: &portal}},
			message:    "Consent not approved",
			code:       errors.CodeCENotApproved,
			extensions: map[string]interface{}{"consentPortalUrl": &portal, "consentStatus": consent.StatusPending},
		},
		{
			name:       "consent revoked",
			policy:     &stubPolicy{decision: consentRequired},
			consent:    &stubConsent{outcome: consent.Outcome{Status: consent.StatusRevoked}},
			message:    "Consent not approved",
			code:       errors.CodeCENotApproved,
			extensions: map[string]interface{}{"consentPortalUrl": (*string)(nil), "consentStatus": consent.StatusRevoked},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.consent == nil {
				tt.consent = &stubConsent{}
			}
			identityRegistry := &fakeProvider{}
			s := newService(t, newFederator(t, fakeRegistry{"identity-registry-schema": identityRegistry}, staticSchema(personSchemaSDL)),
				tt.policy, tt.consent)

			resp := s.Answer(context.Background(), &auth.ConsumerAssertion{ApplicationID: "app-123"},
				graphql.Request{Query: `query { personInfo(nic: "123") { fullName } }`})

			extensions := map[string]interface{}{"code": tt.code}
			for key, value := range tt.extensions {
				extensions[key] = value
			}
			assert.Nil(t, resp.Data)
			assert.Equal(t, []interface{}{map[string]interface{}{"message": tt.message, "extensions": extensions}}, resp.Errors)
			assert.Equal(t, tt.policy.decision.ConsentRequired, tt.consent.called, "consent is asked only when the decision requires it")
			assert.Empty(t, identityRegistry.got, "a rejected query must not reach a provider")
		})
	}
}

func TestAnswer_Consent(t *testing.T) {
	req := graphql.Request{Query: `query { personInfo(nic: "123") { fullName } }`}
	consumer := &auth.ConsumerAssertion{ApplicationID: "app-123"}
	newRegistry := func() fakeRegistry {
		return fakeRegistry{"identity-registry-schema": &fakeProvider{resp: graphql.Response{Data: map[string]interface{}{
			"person": map[string]interface{}{"fullName": "Jane Doe"},
		}}}}
	}

	t.Run("serves the data without asking for consent when none is required", func(t *testing.T) {
		p := &stubPolicy{}
		c := &stubConsent{}
		s := newService(t, newFederator(t, newRegistry(), staticSchema(personSchemaSDL)), p, c)

		resp := s.Answer(context.Background(), consumer, req)

		require.Empty(t, resp.Errors)
		assert.Equal(t, map[string]interface{}{"fullName": "Jane Doe"}, resp.Data["personInfo"])
		assert.Equal(t, "app-123", p.appID)
		assert.Equal(t, []policy.RequiredField{{FieldName: "person.fullName", SchemaID: "identity-registry-schema"}}, p.fields)
		assert.False(t, c.called)
	})

	t.Run("asks the query's data owner to consent to the decision's fields", func(t *testing.T) {
		displayName := "Full name"
		organization := policy.OwnerType("organization")
		p := &stubPolicy{decision: policy.Decision{ConsentRequired: true, ConsentRequiredFields: []policy.ConsentRequiredField{
			{FieldName: "person.fullName", SchemaID: "identity-registry-schema", DisplayName: &displayName},
			{FieldName: "person.photo", SchemaID: "identity-registry-schema", Owner: &organization},
		}}}
		c := &stubConsent{outcome: consent.Outcome{Status: consent.StatusApproved}}
		s := newService(t, newFederator(t, newRegistry(), staticSchema(personSchemaSDL)), p, c)

		resp := s.Answer(context.Background(), consumer, req)

		require.Empty(t, resp.Errors)
		assert.Equal(t, map[string]interface{}{"fullName": "Jane Doe"}, resp.Data["personInfo"], "approved consent serves the data")
		require.True(t, c.called)
		assert.Equal(t, "app-123", c.appID)
		ownerID, err := c.query.DataOwnerID("nic")
		require.NoError(t, err)
		assert.Equal(t, "123", ownerID, "consent reads the owner ID from the query's operation")
		assert.Equal(t, []consent.ConsentField{
			{FieldName: "person.fullName", SchemaID: "identity-registry-schema", DisplayName: &displayName, Owner: consent.OwnerCitizen},
			{FieldName: "person.photo", SchemaID: "identity-registry-schema", Owner: consent.OwnerType("organization")},
		}, c.fields, "a field without an owner belongs to the citizen")
	})
}

func TestAnswer_TraceID(t *testing.T) {
	req := graphql.Request{Query: `query { personInfo(nic: "123") { fullName } }`}
	consumer := &auth.ConsumerAssertion{ApplicationID: "app-123"}
	newTracedService := func(t *testing.T) (*Service, *stubPolicy, *recordingAuditor) {
		t.Helper()
		p := &stubPolicy{err: &policy.DeniedError{}}
		auditor := &recordingAuditor{}
		s, err := NewService(newFederator(t, fakeRegistry{}, staticSchema(personSchemaSDL)), p, &stubConsent{}, auditor)
		require.NoError(t, err)
		return s, p, auditor
	}

	t.Run("gives a query without a trace ID one that its steps share", func(t *testing.T) {
		s, p, auditor := newTracedService(t)

		s.Answer(context.Background(), consumer, req)

		require.Len(t, auditor.traceIDs, 1)
		assert.NotEmpty(t, auditor.traceIDs[0])
		assert.Equal(t, auditor.traceIDs[0], p.traceID)
	})

	t.Run("keeps the trace ID the request carries", func(t *testing.T) {
		s, p, auditor := newTracedService(t)

		s.Answer(monitoring.WithTraceID(context.Background(), "trace-1"), consumer, req)

		assert.Equal(t, []string{"trace-1"}, auditor.traceIDs)
		assert.Equal(t, "trace-1", p.traceID)
	})
}
