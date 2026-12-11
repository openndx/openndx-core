/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The sidebar of the current docs (main), built from the documentation index.
// scripts/generate-versions.ts builds each released version's sidebar the
// same way, from that release's index.

import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {buildSidebar} from './src/lib/sidebar.ts';
import {docsVersions, readCurrentIndex, urlsOf} from './src/lib/versions.ts';

const sidebars: SidebarsConfig = {
  docs: buildSidebar(readCurrentIndex().sections, urlsOf(docsVersions().get('current')!)),
};

export default sidebars;
