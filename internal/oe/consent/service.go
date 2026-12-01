// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package consent

import (
	"context"
	"errors"
	"log/slog"
)

var (
	// ErrNotConfigured reports that consent is required but no Consent Engine is configured.
	ErrNotConfigured = errors.New("consent is required but no consent engine is configured")
	// ErrNoFields reports a request for consent to no fields.
	ErrNoFields = errors.New("no fields to ask consent for")
	// ErrNoResponse reports that the Consent Engine answered without a consent.
	ErrNoResponse = errors.New("no response from the consent engine")
)

// Query is the consumer query whose data owner is asked for consent.
// *operation.Operation is one.
type Query interface {
	// DataOwnerID returns the value of the argument argName in the query, or an
	// error when the query has no value or conflicting values for it.
	DataOwnerID(argName string) (string, error)
}

// Outcome is the Consent Engine's answer to a request for consent.
type Outcome struct {
	Status ConsentStatus
	// PortalURL is where the data owner decides on a pending consent.
	PortalURL *string
}

// Approved reports whether the data owner has consented.
func (o Outcome) Approved() bool {
	return o.Status == StatusApproved
}

// Client sends requests to the Consent Engine. *CEServiceClient is one.
type Client interface {
	CreateConsent(ctx context.Context, request *CreateConsentRequest) (*ConsentResponseInternalView, error)
}

// Auditor records the requests a Service sends to the Consent Engine.
type Auditor interface {
	ConsentCheck(ctx context.Context, appID, ownerID string, req *CreateConsentRequest, resp *ConsentResponseInternalView, err error)
}

// Service obtains data owners' consent from the Consent Engine.
type Service struct {
	client Client
	// ownerIDArgName names the query argument that identifies the data owner.
	ownerIDArgName string
	auditor        Auditor
}

// NewService returns a Service that asks client for consent, identifies the data
// owner by the query argument ownerIDArgName (for example "nic"), recognized by
// name rather than by position, and records each request with auditor. A nil
// auditor records nothing.
func NewService(client Client, ownerIDArgName string, auditor Auditor) (*Service, error) {
	if client == nil {
		return nil, errors.New("fatal configuration error: a consent engine client is required")
	}
	// Without ownerIDArgName every query that needs consent would be rejected.
	if ownerIDArgName == "" {
		return nil, errors.New("fatal configuration error: ownerIdArgName is not configured - cannot identify the Data Owner ID argument for consent")
	}
	if auditor == nil {
		auditor = noopAuditor{}
	}
	return &Service{client: client, ownerIDArgName: ownerIDArgName, auditor: auditor}, nil
}

// Obtain asks the data owner's consent for appID to read fields. The owner is
// identified by the value of the owner ID argument in query, which is read only
// here, so a query that needs no consent may be keyed by any argument.
//
// It returns query's error when the owner ID is missing or conflicting,
// ErrNoFields when fields is empty, ErrNoResponse when the Consent Engine
// answers without a consent, and the client's error when the Consent Engine
// can't be asked.
func (s *Service) Obtain(ctx context.Context, appID string, query Query, fields []ConsentField) (Outcome, error) {
	ownerID, err := query.DataOwnerID(s.ownerIDArgName)
	if err != nil {
		slog.InfoContext(ctx, "Data Owner ID argument is missing or conflicting",
			"ownerIdArgName", s.ownerIDArgName, "error", err)
		return Outcome{}, err
	}

	slog.InfoContext(ctx, "Consent required for fields",
		"fieldsCount", len(fields),
		"fields", fields)
	if len(fields) == 0 {
		slog.ErrorContext(ctx, "Consent required but no fields specified")
		return Outcome{}, ErrNoFields
	}

	typeRealTime := TypeRealtime
	request := &CreateConsentRequest{
		AppID: appID,
		ConsentRequirement: ConsentRequirement{
			Owner:   OwnerCitizen,
			OwnerID: ownerID,
			Fields:  fields,
		},
		ConsentType: &typeRealTime,
	}
	response, err := s.client.CreateConsent(ctx, request)
	s.auditor.ConsentCheck(ctx, appID, ownerID, request, response, err)

	if err != nil {
		slog.InfoContext(ctx, "CE request failed", "error", err)
		return Outcome{}, err
	}
	if response == nil {
		slog.ErrorContext(ctx, "Failed to get response from CE")
		return Outcome{}, ErrNoResponse
	}

	slog.InfoContext(ctx, "Consent Response", "response", response)
	outcome := Outcome{Status: response.Status, PortalURL: response.ConsentPortalURL}
	if outcome.Approved() {
		slog.InfoContext(ctx, "Consent approved, proceeding with query execution")
	} else {
		// Pending, or rejected, expired or revoked.
		slog.InfoContext(ctx, "Consent not approved", "status", response.Status)
	}
	return outcome, nil
}

// NotConfigured is the consent step when no Consent Engine is configured: it
// fails every request for consent with ErrNotConfigured. A deployment without
// consent is not the query's fault, so it fails before the data owner's ID is
// looked for.
type NotConfigured struct{}

// Obtain returns ErrNotConfigured.
func (NotConfigured) Obtain(ctx context.Context, _ string, _ Query, _ []ConsentField) (Outcome, error) {
	slog.WarnContext(ctx, "Consent required but no consent engine is configured")
	return Outcome{}, ErrNotConfigured
}

type noopAuditor struct{}

func (noopAuditor) ConsentCheck(context.Context, string, string, *CreateConsentRequest, *ConsentResponseInternalView, error) {
}
