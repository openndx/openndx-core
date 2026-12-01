// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package federator

import (
	"context"
	"fmt"
	"sync"
	"testing"

	"github.com/openndx/openndx-core/internal/oe/federator/schema"
	"github.com/openndx/openndx-core/internal/oe/internals/errors"
	"github.com/openndx/openndx-core/internal/oe/pkg/graphql"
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

var personOptions = Options{
	ArgMapping: []*graphql.ArgMapping{
		{SchemaID: "identity-registry-schema", TargetArgName: "nic", SourceArgPath: "personInfo-nic", TargetArgPath: "person"},
	},
}

// federate prepares request and executes the plan, as query.Service does once
// access is allowed.
func federate(ctx context.Context, f *Federator, request graphql.Request) graphql.Response {
	plan, rejected := f.Prepare(ctx, request)
	if rejected != nil {
		return *rejected
	}
	return f.Execute(ctx, "app-123", plan)
}

// TestNew tests that New fails fast on configuration that would reject every request.
func TestNew(t *testing.T) {
	providers := fakeRegistry{}
	schemas := staticSchema("type Query { a: String }")

	t.Run("fails without a provider registry", func(t *testing.T) {
		_, err := New(Deps{Schemas: schemas}, Options{})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "provider registry is required")
	})

	t.Run("fails without a schema source", func(t *testing.T) {
		_, err := New(Deps{Providers: providers}, Options{})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "schema source is required")
	})

	t.Run("fails when a targetArgType isn't a GraphQL type", func(t *testing.T) {
		_, err := New(Deps{Providers: providers, Schemas: schemas}, Options{
			ArgMapping: []*graphql.ArgMapping{{SchemaID: "identity-registry", SourceArgPath: "a-nic", TargetArgPath: "person", TargetArgName: "nic", TargetArgType: "[ID"}},
		})
		assert.EqualError(t, err, `fatal configuration error: argMappings[0].targetArgType: "[ID" is not a GraphQL type`)
	})

	t.Run("succeeds without optional dependencies", func(t *testing.T) {
		f, err := New(Deps{Providers: providers, Schemas: schemas}, Options{})
		require.NoError(t, err)
		assert.NotNil(t, f.deps.Auditor, "a nil Auditor should default to one that records nothing")
	})
}

// failingSchemaSource is a SchemaSource whose lookup always fails.
type failingSchemaSource struct{}

func (failingSchemaSource) Active(context.Context) (*schema.CompiledSchema, error) {
	return nil, fmt.Errorf("could not find schema.graphql file in any expected location")
}

// fakeProvider is an in-memory ProviderClient that records the request it receives.
type fakeProvider struct {
	resp graphql.Response
	err  error

	mu  sync.Mutex
	got []graphql.Request
}

func (p *fakeProvider) Execute(_ context.Context, req graphql.Request) (graphql.Response, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.got = append(p.got, req)
	return p.resp, p.err
}

// fakeRegistry is a ProviderRegistry keyed by schema ID.
type fakeRegistry map[string]*fakeProvider

func (r fakeRegistry) Get(schemaID string) (ProviderClient, bool) {
	p, ok := r[schemaID]
	if !ok {
		return nil, false
	}
	return p, true
}

// recordingAuditor is an Auditor that records provider fetches.
type recordingAuditor struct {
	mu      sync.Mutex
	fetches []ProviderFetch
	errs    []error
}

func (a *recordingAuditor) ProviderFetch(_ context.Context, fetch ProviderFetch, _ *graphql.Response, err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.fetches = append(a.fetches, fetch)
	a.errs = append(a.errs, err)
}

func TestPrepare(t *testing.T) {
	req := graphql.Request{Query: `query { personInfo(nic: "123") { fullName } }`}

	t.Run("plans the provider fields the query reads and keeps its operation", func(t *testing.T) {
		f, err := New(Deps{Providers: fakeRegistry{}, Schemas: staticSchema(personSchemaSDL)}, personOptions)
		require.NoError(t, err)

		plan, rejected := f.Prepare(context.Background(), req)

		require.Nil(t, rejected)
		assert.Equal(t, []ProviderField{{SchemaID: "identity-registry-schema", FieldName: "person.fullName"}}, plan.RequiredFields())
		ownerID, err := plan.Operation().DataOwnerID("nic")
		require.NoError(t, err)
		assert.Equal(t, "123", ownerID, "the operation holds the query's arguments")
	})

	t.Run("rejects the query when no schema is available", func(t *testing.T) {
		f, err := New(Deps{Providers: fakeRegistry{}, Schemas: failingSchemaSource{}}, personOptions)
		require.NoError(t, err)

		plan, rejected := f.Prepare(context.Background(), req)

		assert.Nil(t, plan)
		require.NotNil(t, rejected)
		require.NotEmpty(t, rejected.Errors)
		assert.Contains(t, rejected.Errors[0].(*graphql.JSONError).Message, "No active schema found")
	})
}

func TestPrepare_ValidatesAgainstSchema(t *testing.T) {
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
			f, err := New(Deps{Providers: fakeRegistry{}, Schemas: staticSchema(schemaSDL)}, personOptions)
			require.NoError(t, err)

			plan, rejected := f.Prepare(context.Background(), graphql.Request{Query: tt.query})

			assert.Nil(t, plan, "an invalid query must not be planned")
			require.NotNil(t, rejected)
			require.Len(t, rejected.Errors, 1)
			reported := rejected.Errors[0].(map[string]interface{})
			assert.Equal(t, tt.message, reported["message"])
			assert.Equal(t, map[string]interface{}{"code": errors.CodeBadRequest}, reported["extensions"])
			assert.NotEmpty(t, reported["locations"])
		})
	}
}

func TestExecute(t *testing.T) {
	req := graphql.Request{Query: `query { personInfo(nic: "123") { fullName } }`}

	t.Run("sends sub-queries through the provider client and audits them", func(t *testing.T) {
		identityRegistry := &fakeProvider{resp: graphql.Response{Data: map[string]interface{}{
			"person": map[string]interface{}{"fullName": "Jane Doe"},
		}}}
		auditor := &recordingAuditor{}
		f, err := New(Deps{
			Providers: fakeRegistry{"identity-registry-schema": identityRegistry},
			Schemas:   staticSchema(personSchemaSDL),
			Auditor:   auditor,
		}, personOptions)
		require.NoError(t, err)

		resp := federate(context.Background(), f, req)

		require.Empty(t, resp.Errors)
		assert.Equal(t, map[string]interface{}{"fullName": "Jane Doe"}, resp.Data["personInfo"])
		require.Len(t, identityRegistry.got, 1)
		assert.Contains(t, identityRegistry.got[0].Query, `person(nic: $nic)`)
		assert.Equal(t, map[string]interface{}{"nic": "123"}, identityRegistry.got[0].Variables)
		require.Len(t, auditor.fetches, 1)
		assert.Equal(t, ProviderFetch{
			ApplicationID:   "app-123",
			SchemaID:        "identity-registry-schema",
			Query:           identityRegistry.got[0].Query,
			RequestedFields: []string{"person.fullName"},
		}, auditor.fetches[0])
		assert.NoError(t, auditor.errs[0])
	})

	t.Run("audits a failed provider fetch and reports its fields as null", func(t *testing.T) {
		auditor := &recordingAuditor{}
		f, err := New(Deps{
			Providers: fakeRegistry{"identity-registry-schema": &fakeProvider{err: fmt.Errorf("connection refused")}},
			Schemas:   staticSchema(personSchemaSDL),
			Auditor:   auditor,
		}, personOptions)
		require.NoError(t, err)

		resp := federate(context.Background(), f, req)

		assert.Equal(t, map[string]interface{}{"fullName": nil}, resp.Data["personInfo"])
		assert.Equal(t, []interface{}{map[string]interface{}{
			"message":    "Failed to fetch data from provider for schema identity-registry-schema",
			"path":       []any{"personInfo", "fullName"},
			"extensions": map[string]interface{}{"code": errors.CodeProviderError},
		}}, resp.Errors)
		require.Len(t, auditor.errs, 1)
		assert.EqualError(t, auditor.errs[0], "connection refused")
	})

	t.Run("rejects a plan without fetches", func(t *testing.T) {
		identityRegistry := &fakeProvider{}
		f, err := New(Deps{
			Providers: fakeRegistry{"identity-registry-schema": identityRegistry},
			Schemas:   staticSchema(personSchemaSDL),
		}, personOptions)
		require.NoError(t, err)
		plan, rejected := f.Prepare(context.Background(), graphql.Request{Query: `query { personInfo(nic: "123") { __typename } }`})
		require.Nil(t, rejected)

		resp := f.Execute(context.Background(), "app-123", plan)

		assert.Nil(t, resp.Data)
		assert.Equal(t, []interface{}{map[string]interface{}{"message": "No valid service queries found in the request"}}, resp.Errors)
		assert.Empty(t, identityRegistry.got)
	})
}

// TestFederate_SharedSchemaConcurrently runs queries in parallel against one
// cached compiled schema; run with -race to check the schema is only read.
func TestFederate_SharedSchemaConcurrently(t *testing.T) {
	compiled, err := schema.Compile(`
		type Query {
			personInfo(nic: String!): PersonInfo
		}
		type PersonInfo {
			fullName: String @sourceInfo(providerField: "person.fullName", schemaId: "identity-registry-schema")
			address: String @sourceInfo(providerField: "person.address", schemaId: "identity-registry-schema")
		}
	`)
	require.NoError(t, err)
	identityRegistry := &fakeProvider{resp: graphql.Response{Data: map[string]interface{}{
		"person": map[string]interface{}{"fullName": "Jane Doe", "address": "Central City"},
	}}}
	f, err := New(Deps{
		Providers: fakeRegistry{"identity-registry-schema": identityRegistry},
		Schemas:   fixedSchema{compiled},
	}, personOptions)
	require.NoError(t, err)

	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			resp := federate(context.Background(), f, graphql.Request{Query: `query { personInfo(nic: "123") { fullName address } }`})
			assert.Empty(t, resp.Errors)
			assert.Equal(t, map[string]interface{}{"fullName": "Jane Doe", "address": "Central City"}, resp.Data["personInfo"])
		}()
	}
	wg.Wait()
}

// fixedSchema is a SchemaSource that serves one compiled schema.
type fixedSchema struct{ compiled *schema.CompiledSchema }

func (s fixedSchema) Active(context.Context) (*schema.CompiledSchema, error) { return s.compiled, nil }

func TestProviderLookup(t *testing.T) {
	p := &fakeProvider{}
	registry := ProviderLookup(func(schemaID string) (*fakeProvider, bool) {
		if schemaID == "identity-registry-schema" {
			return p, true
		}
		return nil, false
	})

	got, ok := registry.Get("identity-registry-schema")
	require.True(t, ok)
	assert.Same(t, p, got)

	got, ok = registry.Get("unknown")
	assert.False(t, ok)
	assert.Nil(t, got, "a missing provider must be an untyped nil ProviderClient")
}
