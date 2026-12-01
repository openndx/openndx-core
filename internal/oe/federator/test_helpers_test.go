// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Lanka Software Foundation

package federator

import (
	"context"

	"github.com/openndx/openndx-core/internal/oe/federator/schema"
)

// staticSchema is a SchemaSource that always serves the same SDL.
type staticSchema string

func (s staticSchema) Active(context.Context) (*schema.CompiledSchema, error) {
	return schema.Compile(string(s))
}
