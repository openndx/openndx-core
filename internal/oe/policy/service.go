// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package policy

import (
	"context"
	"errors"
	"log/slog"
)

// ErrNoDecision reports that the PDP answered without a decision.
var ErrNoDecision = errors.New("no response from the policy decision point")

// DeniedError reports that the application may not read Fields.
type DeniedError struct {
	Fields []ConsentRequiredField
}

func (e *DeniedError) Error() string { return "access denied" }

// ExpiredError reports that the application's access to Fields has expired.
type ExpiredError struct {
	Fields []ConsentRequiredField
}

func (e *ExpiredError) Error() string { return "access expired" }

// Decision is the decision on fields an application may read.
type Decision struct {
	// ConsentRequired reports that the fields may be read only with the data
	// owner's consent to ConsentRequiredFields.
	ConsentRequired       bool
	ConsentRequiredFields []ConsentRequiredField
}

// Client asks the PDP for a decision. *PdpClient is one.
type Client interface {
	MakePdpRequest(ctx context.Context, request *PdpRequest) (*PdpResponse, error)
}

// Auditor records the requests a Service sends to the PDP.
type Auditor interface {
	PolicyCheck(ctx context.Context, appID string, req *PdpRequest, resp *PdpResponse, err error)
}

// Service decides an application's access to fields by asking the PDP.
type Service struct {
	client  Client
	auditor Auditor
}

// NewService returns a Service that asks client for decisions and records each
// request with auditor. A nil auditor records nothing.
func NewService(client Client, auditor Auditor) *Service {
	if auditor == nil {
		auditor = noopAuditor{}
	}
	return &Service{client: client, auditor: auditor}
}

// Decide asks the PDP whether appID may read fields. It returns a *DeniedError
// when the application may not read some of them, an *ExpiredError when its
// access to some has expired, ErrNoDecision when the PDP answers without a
// decision, and the client's error when the PDP can't be asked.
func (s *Service) Decide(ctx context.Context, appID string, fields []RequiredField) (Decision, error) {
	request := &PdpRequest{
		AppId:          appID,
		RequiredFields: fields,
	}
	response, err := s.client.MakePdpRequest(ctx, request)
	s.auditor.PolicyCheck(ctx, appID, request, response, err)

	if err != nil {
		slog.ErrorContext(ctx, "PDP request failed", "error", err)
		return Decision{}, err
	}
	if response == nil {
		slog.ErrorContext(ctx, "Failed to get response from PDP")
		return Decision{}, ErrNoDecision
	}

	slog.InfoContext(ctx, "PDP decision received",
		"authorized", response.AppAuthorized,
		"consentRequired", response.AppRequiresOwnerConsent,
		"unauthorizedFieldsCount", len(response.UnauthorizedFields),
		"expiredFieldsCount", len(response.ExpiredFields))

	if !response.AppAuthorized {
		slog.InfoContext(ctx, "Request not authorized by PDP",
			"unauthorizedFields", response.UnauthorizedFields)
		return Decision{}, &DeniedError{Fields: response.UnauthorizedFields}
	}
	if response.AppAccessExpired {
		slog.InfoContext(ctx, "Application access expired",
			"expiredFields", response.ExpiredFields)
		return Decision{}, &ExpiredError{Fields: response.ExpiredFields}
	}

	return Decision{
		ConsentRequired:       response.AppRequiresOwnerConsent,
		ConsentRequiredFields: response.ConsentRequiredFields,
	}, nil
}

// AllowAll is the policy when no PDP is configured: it allows every field and
// never requires consent, so queries are served without access control.
type AllowAll struct{}

// Decide allows the fields without asking anyone.
func (AllowAll) Decide(ctx context.Context, _ string, _ []RequiredField) (Decision, error) {
	slog.WarnContext(ctx, "No PDP is configured, skipping the policy and consent checks")
	return Decision{}, nil
}

type noopAuditor struct{}

func (noopAuditor) PolicyCheck(context.Context, string, *PdpRequest, *PdpResponse, error) {}
