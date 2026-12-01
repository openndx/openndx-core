// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package federator

import (
	"context"
	"errors"
	"fmt"

	"github.com/openndx/openndx-core/internal/oe/federator/schema"
	"github.com/openndx/openndx-core/internal/oe/pkg/graphql"
)

// SchemaSource supplies the active consumer schema.
type SchemaSource interface {
	// Active returns the compiled schema consumer queries are validated and federated against.
	Active(ctx context.Context) (*schema.CompiledSchema, error)
}

// ProviderRegistry looks up the provider that serves a schema.
type ProviderRegistry interface {
	Get(schemaID string) (ProviderClient, bool)
}

// ProviderClient sends a sub-query to one provider.
type ProviderClient interface {
	Execute(ctx context.Context, request graphql.Request) (graphql.Response, error)
}

// ProviderLookup adapts lookup, which returns a concrete client type, to a ProviderRegistry.
func ProviderLookup[C ProviderClient](lookup func(schemaID string) (C, bool)) ProviderRegistry {
	return providerLookup[C](lookup)
}

type providerLookup[C ProviderClient] func(schemaID string) (C, bool)

func (l providerLookup[C]) Get(schemaID string) (ProviderClient, bool) {
	client, ok := l(schemaID)
	if !ok {
		// Avoid returning a typed nil as a non-nil ProviderClient.
		return nil, false
	}
	return client, true
}

// ProviderFetch describes a sub-query sent to a provider, for auditing.
type ProviderFetch struct {
	ApplicationID string
	SchemaID      string
	Query         string
	// RequestedFields are the provider field paths the consumer asked this provider for.
	RequestedFields []string
}

// Auditor records the provider fetches Execute makes.
type Auditor interface {
	ProviderFetch(ctx context.Context, fetch ProviderFetch, resp *graphql.Response, err error)
}

// Deps are the collaborators the Federator calls out to. Providers and Schemas are required.
type Deps struct {
	Providers ProviderRegistry
	Schemas   SchemaSource
	// Auditor defaults to one that records nothing.
	Auditor Auditor
}

// Options configure how queries are federated.
type Options struct {
	// ArgMapping maps consumer query arguments to provider query arguments.
	ArgMapping []*graphql.ArgMapping
}

// New returns a Federator that uses deps and opts.
// It fails fast on configuration that would reject every request.
func New(deps Deps, opts Options) (*Federator, error) {
	if deps.Providers == nil {
		return nil, errors.New("fatal configuration error: a provider registry is required")
	}
	if deps.Schemas == nil {
		return nil, errors.New("fatal configuration error: a schema source is required")
	}
	targetTypes, err := targetArgTypes(opts.ArgMapping)
	if err != nil {
		return nil, fmt.Errorf("fatal configuration error: %w", err)
	}
	if deps.Auditor == nil {
		deps.Auditor = noopAuditor{}
	}
	return &Federator{deps: deps, opts: opts, targetTypes: targetTypes}, nil
}

type noopAuditor struct{}

func (noopAuditor) ProviderFetch(context.Context, ProviderFetch, *graphql.Response, error) {}
