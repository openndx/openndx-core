// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package query

import (
	stderrors "errors"
	"fmt"

	"github.com/openndx/openndx-core/internal/oe/consent"
	"github.com/openndx/openndx-core/internal/oe/federator/operation"
	"github.com/openndx/openndx-core/internal/oe/internals/errors"
	"github.com/openndx/openndx-core/internal/oe/pkg/graphql"
	"github.com/openndx/openndx-core/internal/oe/policy"
)

// The functions below turn the access steps' errors and outcomes into the
// consumer's error responses and their codes.

// policyErrorResponse reports an error from the policy decision.
func policyErrorResponse(err error) graphql.Response {
	var denied *policy.DeniedError
	var expired *policy.ExpiredError
	switch {
	case stderrors.As(err, &denied):
		return errorResponse("Access denied", map[string]interface{}{
			"code":               errors.CodePDPNotAllowed,
			"unauthorizedFields": denied.Fields,
		})
	case stderrors.As(err, &expired):
		return errorResponse("Access expired", map[string]interface{}{
			"code":          errors.CodePDPNotAllowed,
			"expiredFields": expired.Fields,
		})
	case stderrors.Is(err, policy.ErrNoDecision):
		return errorResponseWithCode("No response from authorization service", errors.CodePDPNoResponse)
	default:
		// The PDP couldn't be asked.
		return errorResponseWithCode(fmt.Sprintf("Authorization check failed: %v", err), errors.CodePDPError)
	}
}

// consentErrorResponse reports an error from obtaining the data owner's consent.
func consentErrorResponse(err error) graphql.Response {
	switch {
	case stderrors.Is(err, consent.ErrNotConfigured):
		return errorResponseWithCode("Consent required but consent engine not available", errors.CodeCEError)
	case stderrors.Is(err, operation.ErrMissingIdentifier):
		return errorResponseWithCode("Data Owner ID argument is missing or invalid", errors.CodeMissingEntityIdentifier)
	case stderrors.Is(err, operation.ErrAmbiguousIdentifier):
		return errorResponseWithCode("Conflicting Data Owner ID values in query", errors.CodeAmbiguousEntityIdentifier)
	case stderrors.Is(err, consent.ErrNoFields):
		// The policy decision required consent without naming the fields.
		return errorResponseWithCode("Invalid PDP response: consent required but no fields specified", errors.CodePDPError)
	case stderrors.Is(err, consent.ErrNoResponse):
		return errorResponseWithCode("Failed to get response from CE", errors.CodeCENoResponse)
	default:
		// The Consent Engine couldn't be asked.
		return errorResponseWithCode("CE request failed", errors.CodeCEError)
	}
}

// notApprovedResponse reports consent the data owner hasn't given: pending,
// rejected, expired or revoked. A pending consent comes with the portal URL
// where the owner decides.
func notApprovedResponse(outcome consent.Outcome) graphql.Response {
	return errorResponse("Consent not approved", map[string]interface{}{
		"code":             errors.CodeCENotApproved,
		"consentPortalUrl": outcome.PortalURL,
		"consentStatus":    outcome.Status,
	})
}

// errorResponse returns a response with one error with message and, when they
// aren't nil, extensions.
func errorResponse(message string, extensions map[string]interface{}) graphql.Response {
	reported := map[string]interface{}{"message": message}
	if extensions != nil {
		reported["extensions"] = extensions
	}
	return graphql.Response{Data: nil, Errors: []interface{}{reported}}
}

// errorResponseWithCode returns a response with one error with message and code.
func errorResponseWithCode(message, code string) graphql.Response {
	return errorResponse(message, map[string]interface{}{"code": code})
}
