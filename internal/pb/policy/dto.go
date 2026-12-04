// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package policy

import (
	"bytes"
	"encoding/json"
	"fmt"
	"time"
)

// Request and Response DTOs for Field Policy and Allow List Management

// FieldPolicyCreateRequestRecord represents the request to create one field policy
type FieldPolicyCreateRequestRecord struct {
	FieldName   string  `json:"fieldName" validate:"required"`
	DisplayName *string `json:"displayName,omitempty"`
	Description *string `json:"description,omitempty"`
	Source      Source  `json:"source" validate:"required,source_enum"`
	// The flags are pointers so that a missing flag reaches the PDP as null,
	// which it rejects, rather than as false, which would open the field.
	RequiresAllowlist *bool  `json:"requiresAllowlist" validate:"required"`
	RequiresConsent   *bool  `json:"requiresConsent" validate:"required"`
	Owner             *Owner `json:"owner,omitempty" validate:"omitempty,owner_enum"`
}

// FieldPolicyCreateRequest represents the request to create field policies
type FieldPolicyCreateRequest struct {
	SchemaID string                           `json:"schemaId" validate:"required"`
	Records  []FieldPolicyCreateRequestRecord `json:"records" validate:"required,dive"`
}

// FieldPolicyResponse represents the response from field policy operations
type FieldPolicyResponse struct {
	ID                string    `json:"id"`
	SchemaID          string    `json:"schemaId"`
	FieldName         string    `json:"fieldName"`
	DisplayName       *string   `json:"displayName,omitempty"`
	Description       *string   `json:"description,omitempty"`
	Source            Source    `json:"source"`
	RequiresAllowlist bool      `json:"requiresAllowlist"`
	RequiresConsent   bool      `json:"requiresConsent"`
	AllowList         AllowList `json:"allowList"`
	Owner             *Owner    `json:"owner,omitempty"`
	CreatedAt         string    `json:"createdAt"`
	UpdatedAt         string    `json:"updatedAt"`
}

// FieldPolicyCreateResponse represents the response from field policy creation
type FieldPolicyCreateResponse struct {
	Records []FieldPolicyResponse `json:"records"`
}

// FieldPolicyListResponse represents the field policies of a schema
type FieldPolicyListResponse struct {
	Records []FieldPolicyResponse `json:"records"`
}

// OptionalPatchField distinguishes between an omitted JSON property and a
// property explicitly set to null, so a PATCH body can be forwarded to the
// PDP without changing its meaning.
//
// Examples:
// {}                         -> Set is false
// {"displayName": null}      -> Set is true, Value is nil
// {"displayName": "Email"}   -> Set is true, Value points to "Email"
type OptionalPatchField[T any] struct {
	Set   bool
	Value *T
}

// UnmarshalJSON implements custom PATCH field decoding.
func (o *OptionalPatchField[T]) UnmarshalJSON(data []byte) error {
	o.Set = true

	if bytes.Equal(bytes.TrimSpace(data), []byte("null")) {
		o.Value = nil
		return nil
	}

	var value T
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}

	o.Value = &value
	return nil
}

// MarshalJSON encodes the field as its value, or null when it was set to null.
// Omitted fields are dropped by the omitzero tag on the containing struct.
func (o OptionalPatchField[T]) MarshalJSON() ([]byte, error) {
	if o.Value == nil {
		return []byte("null"), nil
	}
	return json.Marshal(*o.Value)
}

// FieldPolicyPatchRequest contains the fields that can be changed
// independently on one field policy.
type FieldPolicyPatchRequest struct {
	DisplayName       OptionalPatchField[string] `json:"displayName,omitzero"`
	Description       OptionalPatchField[string] `json:"description,omitzero"`
	RequiresAllowlist OptionalPatchField[bool]   `json:"requiresAllowlist,omitzero"`
	RequiresConsent   OptionalPatchField[bool]   `json:"requiresConsent,omitzero"`
}

// IsEmpty reports whether the PATCH request contains no editable properties.
func (r FieldPolicyPatchRequest) IsEmpty() bool {
	return !r.DisplayName.Set &&
		!r.Description.Set &&
		!r.RequiresAllowlist.Set &&
		!r.RequiresConsent.Set
}

// AccessGrantCreateRequest grants one application access to fields for a
// duration. The PDP renews a field's existing active grant of the same kind.
// With ConsentBypass set and a LegalBasis, the grants are consent bypass grants.
// The PDP records ApplicationName as the application's name and returns it
// with decisions that need the owner's consent, for the owner to see.
type AccessGrantCreateRequest struct {
	ApplicationID   string                `json:"applicationId" validate:"required"`
	ApplicationName string                `json:"applicationName,omitempty"`
	Records         []SelectedFieldRecord `json:"records" validate:"required,dive"`
	GrantDuration   GrantDurationType     `json:"grantDuration" validate:"required,grant_duration_type_enum"`
	ConsentBypass   bool                  `json:"consentBypass,omitempty"`
	LegalBasis      string                `json:"legalBasis,omitempty"`
}

// Access grant statuses
const (
	GrantStatusActive  = "active"
	GrantStatusRevoked = "revoked"
)

// AccessGrant is one application's access to one field in the PDP.
type AccessGrant struct {
	ID            string `json:"id"`
	SchemaID      string `json:"schemaId"`
	FieldName     string `json:"fieldName"`
	ApplicationID string `json:"applicationId"`
	ExpiresAt     string `json:"expiresAt"`
	Status        string `json:"status"`
	// ConsentBypass marks a grant that lets the application skip the owner's consent.
	ConsentBypass bool    `json:"consentBypass"`
	LegalBasis    *string `json:"legalBasis,omitempty"`
	CreatedAt     string  `json:"createdAt"`
	UpdatedAt     string  `json:"updatedAt"`
}

// AllowListEntry returns the grant as an allow-list entry.
func (g AccessGrant) AllowListEntry() (AllowListEntry, error) {
	expiresAt, err := time.Parse(time.RFC3339, g.ExpiresAt)
	if err != nil {
		return AllowListEntry{}, fmt.Errorf("access grant %s: invalid expiresAt: %w", g.ID, err)
	}
	updatedAt, err := time.Parse(time.RFC3339, g.UpdatedAt)
	if err != nil {
		return AllowListEntry{}, fmt.Errorf("access grant %s: invalid updatedAt: %w", g.ID, err)
	}
	return AllowListEntry{ExpiresAt: expiresAt, UpdatedAt: updatedAt}, nil
}

// AccessGrantListResponse holds access grants, for both creating and listing them.
type AccessGrantListResponse struct {
	Records []AccessGrant `json:"records"`
}

// AccessGrantFilter narrows a grant listing. Empty fields match every grant.
type AccessGrantFilter struct {
	ApplicationID string
	SchemaID      string
	Status        string
	// ConsentBypass, when set, matches only bypass (true) or plain (false) grants.
	ConsentBypass *bool
}
