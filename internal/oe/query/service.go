// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

// Package query answers consumer GraphQL queries. Its Service runs each query
// in four steps: the federator prepares it, the policy decides whether the
// application may read the fields it reads, the data owner's consent is
// obtained when the decision requires it, and the federator executes it.
//
// Access control runs between preparing and executing because its inputs come
// from preparing: the policy needs the fields of the query plan, and consent
// needs the data owner's ID from the normalized operation.
package query

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/openndx/openndx-core/internal/monitoring"
	"github.com/openndx/openndx-core/internal/oe/auth"
	"github.com/openndx/openndx-core/internal/oe/consent"
	"github.com/openndx/openndx-core/internal/oe/federator"
	"github.com/openndx/openndx-core/internal/oe/pkg/graphql"
	"github.com/openndx/openndx-core/internal/oe/policy"
)

// Policy decides whether an application may read provider fields.
// *policy.Service asks the PDP; policy.AllowAll stands in when there is none.
type Policy interface {
	Decide(ctx context.Context, appID string, fields []policy.RequiredField) (policy.Decision, error)
}

// Consent obtains a data owner's consent for an application to read fields.
// *consent.Service asks the Consent Engine; consent.NotConfigured stands in
// when there is none.
type Consent interface {
	Obtain(ctx context.Context, appID string, query consent.Query, fields []consent.ConsentField) (consent.Outcome, error)
}

// Auditor records the queries a Service receives.
type Auditor interface {
	RequestReceived(ctx context.Context, appID, query string)
}

// Service answers consumer queries. Build one with NewService.
type Service struct {
	federator *federator.Federator
	policy    Policy
	consent   Consent
	auditor   Auditor
}

// NewService returns a Service that prepares and executes queries with f,
// decides access with p and obtains consent with c. Each of them audits its own
// calls; auditor records the queries received, and a nil auditor records nothing.
func NewService(f *federator.Federator, p Policy, c Consent, auditor Auditor) (*Service, error) {
	switch {
	case f == nil:
		return nil, errors.New("fatal configuration error: a federator is required")
	case p == nil:
		return nil, errors.New("fatal configuration error: a policy is required (policy.AllowAll when no PDP is configured)")
	case c == nil:
		return nil, errors.New("fatal configuration error: a consent step is required (consent.NotConfigured when no Consent Engine is configured)")
	}
	if auditor == nil {
		auditor = noopAuditor{}
	}
	return &Service{federator: f, policy: p, consent: c, auditor: auditor}, nil
}

// Answer answers request for consumer: it prepares the query, decides whether
// the consumer's application may read the fields it reads, obtains the data
// owner's consent when the decision requires it, and then fetches and merges
// the data. A query rejected at any step gets an error response.
func (s *Service) Answer(ctx context.Context, consumer *auth.ConsumerAssertion, request graphql.Request) graphql.Response {
	// Every audit event and outbound request for the query carries one trace ID.
	// monitoring.TraceIDMiddleware normally sets it.
	if monitoring.GetTraceIDFromContext(ctx) == "" {
		ctx = monitoring.WithTraceID(ctx, uuid.New().String())
	}

	appID := consumer.ApplicationID
	s.auditor.RequestReceived(ctx, appID, request.Query)

	plan, rejected := s.federator.Prepare(ctx, request)
	if rejected != nil {
		return *rejected
	}

	decision, err := s.policy.Decide(ctx, appID, requiredFields(plan))
	if err != nil {
		return policyErrorResponse(err)
	}

	if decision.ConsentRequired {
		outcome, err := s.consent.Obtain(ctx, appID, plan.Operation(), consentFields(decision.ConsentRequiredFields))
		if err != nil {
			return consentErrorResponse(err)
		}
		if !outcome.Approved() {
			return notApprovedResponse(outcome)
		}
	}

	return s.federator.Execute(ctx, appID, plan)
}

// requiredFields returns the provider fields plan reads, as the policy names them.
func requiredFields(plan *federator.Plan) []policy.RequiredField {
	var fields []policy.RequiredField
	for _, field := range plan.RequiredFields() {
		fields = append(fields, policy.RequiredField{FieldName: field.FieldName, SchemaID: field.SchemaID})
	}
	return fields
}

// consentFields returns the fields the policy decision requires consent to, as
// the Consent Engine names them. A field without an owner belongs to the citizen.
func consentFields(fields []policy.ConsentRequiredField) []consent.ConsentField {
	out := make([]consent.ConsentField, len(fields))
	for i, field := range fields {
		out[i] = consent.ConsentField{
			FieldName:   field.FieldName,
			SchemaID:    field.SchemaID,
			DisplayName: field.DisplayName,
			Description: field.Description,
			Owner:       consent.OwnerCitizen,
		}
		if field.Owner != nil {
			out[i].Owner = consent.OwnerType(*field.Owner)
		}
	}
	return out
}

type noopAuditor struct{}

func (noopAuditor) RequestReceived(context.Context, string, string) {}
