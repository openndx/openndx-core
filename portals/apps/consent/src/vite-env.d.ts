/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

/// <reference types="vite/client" />

interface ImportMetaEnv {
  // The version the image was built as (BUILD_VERSION in the Dockerfile).
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
